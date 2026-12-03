import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { ACCOUNT, startWitness } from "./server.ts";

let witness: Awaited<ReturnType<typeof startWitness>>;
before(async () => { witness = await startWitness(); });
after(() => witness.close());
const get = (path: string, init: RequestInit = {}) => fetch(witness.url + path, { redirect: "manual", ...init });

test("listens on 127.0.0.1 only", () => assert.match(witness.url, /^http:\/\/127\.0\.0\.1:\d+$/));

const routes: [path: string, status: number, type: string | null, encoding: string | null, cache: string | null][] = [
  ["/", 200, "text/html; charset=utf-8", "gzip", "no-store"],
  ["/liste", 200, "text/html; charset=utf-8", "gzip", "no-store"],
  ["/salaries/4821300977", 200, "text/html; charset=utf-8", "gzip", "no-store"],
  ["/static/app.css", 200, "text/css", "gzip", "no-cache"],
  ["/static/app.js", 200, "text/javascript", "gzip", "max-age=3600"],
  ["/static/liste.js", 200, "text/javascript", null, "max-age=3600"],
  ["/static/suivi.js", 200, "text/javascript", "gzip", "no-store"],
  ["/api/salaries/4821300977?email=camille.martin%40temoin.test", 200, "application/json", null, "no-store"],
  ["/inconnu", 404, "text/plain", null, null],
];
for (const [path, status, type, encoding, cache] of routes) {
  test(`GET ${path}`, async () => {
    const response = await get(path);
    assert.deepEqual([response.status, response.headers.get("content-type"), response.headers.get("content-encoding"), response.headers.get("cache-control")], [status, type, encoding, cache]);
    assert.ok((await response.text()).length > 0);
  });
}
for (const [path] of routes.filter(([, , , encoding]) => encoding === "gzip")) {
  test(`GET ${path} is at least halved by the compression`, async () => {
    const response = await get(path);
    const length = response.headers.get("content-length"); // the size on the wire: the body below is already decoded
    assert.ok(length !== null, "no content-length: the compressed size cannot be measured"); // Number(null) is 0, which would pass
    const compressed = Number(length);
    const decoded = (await response.arrayBuffer()).byteLength;
    assert.ok(compressed * 2 <= decoded, `${compressed} bytes compressed, ${decoded} decoded`);
  });
}
test("the pages link to each other and ask for no icon", async () => {
  const [home, list, record] = await Promise.all(["/", "/liste", "/salaries/4821300977"].map(async (path) => (await get(path)).text()));
  assert.ok(home!.includes('<h1>Accueil</h1>') && home!.includes('<a href="/liste">Salariés</a>'));
  assert.ok(list!.includes('<a href="/fiche/4821300977">Voir la fiche</a>') && list!.includes('<p id="salarie"></p>') && list!.includes("/static/suivi.js"));
  assert.ok(record!.includes(`<h1>${ACCOUNT.nom}</h1>`));
  for (const page of [home, list, record]) assert.ok(page!.includes('<link rel="icon" href="data:,">'));
});
test("the API answer carries what must be masked", async () => {
  const response = await get(`/api/salaries/${ACCOUNT.id}`);
  assert.deepEqual(await response.json(), { id: ACCOUNT.id, nom: ACCOUNT.nom });
  assert.equal(response.headers.get("x-user-email"), ACCOUNT.email);
  assert.match(response.headers.get("set-cookie")!, /4821300977/);
});
test("the style sheet is revalidated, the record is behind a redirect", async () => {
  const fresh = await get("/static/app.css");
  assert.equal(fresh.headers.get("etag"), '"v1"');
  const again = await get("/static/app.css", { headers: { "if-none-match": '"v1"' } });
  assert.deepEqual([again.status, await again.text()], [304, ""]);
  const redirect = await get("/fiche/4821300977");
  assert.deepEqual([redirect.status, redirect.headers.get("location")], [302, "/salaries/4821300977"]);
});
test("the redirect has no body", async () => assert.equal(await (await get("/fiche/4821300977")).text(), ""));
test("the compressed routes are compressed whatever the client accepts", async () => {
  const response = await get("/", { headers: { "accept-encoding": "identity" } });
  assert.equal(response.headers.get("content-encoding"), "gzip");
  assert.ok((await response.text()).includes("<h1>Accueil</h1>"));
});
test("one route never answers, and does not keep the server from closing", async () => {
  const other = await startWitness();
  await assert.rejects(fetch(other.url + "/api/attente", { signal: AbortSignal.timeout(200) }), { name: "TimeoutError" });
  void fetch(other.url + "/api/attente").catch(() => {});
  await other.close();
});

test("each page is a complete document", async () => {
  for (const path of ["/", "/liste", "/salaries/4821300977"]) {
    const page = await (await get(path)).text();
    assert.ok(page.startsWith("<!doctype html>") && page.includes('<html lang="fr">') && /<title>[^<]+<\/title>/.test(page), path);
  }
});
test("each page loads the resources the audit expects", async () => {
  const loaded = async (path: string) => [...(await (await get(path)).text()).matchAll(/(?:href|src)="(\/static\/[^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(await loaded("/"), ["/static/app.css", "/static/app.js"]);
  assert.deepEqual(await loaded("/liste"), ["/static/app.css", "/static/app.js", "/static/liste.js", "/static/suivi.js"]);
  assert.deepEqual(await loaded("/salaries/4821300977"), ["/static/app.css", "/static/app.js"]);
});
test("the list script asks for the record with the e-mail address in the query, and writes the name it gets", async () => {
  const script = await (await get("/static/liste.js")).text();
  assert.ok(script.includes('fetch("/api/salaries/4821300977?email=camille.martin%40temoin.test")') && script.includes('getElementById("salarie").textContent'));
});
test("the session cookie is the one the audit expects", async () => assert.equal((await get(`/api/salaries/${ACCOUNT.id}`)).headers.get("set-cookie"), "session=s-4821300977; HttpOnly"));
test("only GET is answered", async () => assert.equal((await get("/", { method: "POST" })).status, 404));

const entry = fileURLToPath(new URL("./start.ts", import.meta.url));
test("the entry file serves on the port named by PORT and prints its URL", async () => {
  const child = spawn(process.execPath, [entry], { env: { ...process.env, PORT: "0" }, stdio: ["ignore", "pipe", "inherit"] });
  const exited = once(child, "exit");
  try {
    const [printed] = await Promise.race([once(child.stdout, "data"), exited.then(() => assert.fail("the entry file exited before printing its URL"))]);
    const url = String(printed).trim();
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
    assert.notEqual(new URL(url).port, "8787", "PORT=0 asks for a free port, not the default one");
    assert.equal((await fetch(url + "/")).status, 200);
  } finally {
    child.kill();
    await exited;
  }
});
const runEntry = (port: string) => spawnSync(process.execPath, [entry], { env: { ...process.env, PORT: port }, encoding: "utf8", timeout: 3000 });
test("the entry file refuses a PORT that is not a port with one line and a failure status", () => {
  const done = runEntry("abc");
  assert.deepEqual([done.status, done.stdout], [1, ""]);
  assert.match(done.stderr, /^[^\n]*PORT[^\n]*\n$/);
});
test("the entry file refuses a port that is already held with one line and a failure status", () => {
  const done = runEntry(new URL(witness.url).port);
  assert.deepEqual([done.status, done.stdout], [1, ""]);
  assert.match(done.stderr, /^[^\n]*EADDRINUSE[^\n]*\n$/);
});
