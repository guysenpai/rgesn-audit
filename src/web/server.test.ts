import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { type ChildProcessWithoutNullStreams, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright";
import { startWitness } from "../../witness/server.ts";
import { hexOf } from "../evidence/canonical.ts";
import { loadReferential } from "../referential/load.ts";
import { replay } from "../replay.ts";
import { SKIP_BROWSER } from "../testing/browser.ts";
import { startWeb } from "./server.ts";

// Each child is killed after CHILD_MS; each test waits longer, so that a child that hangs fails with its own message.
const CHILD_MS = 60_000;
const directories: string[] = [];
after(() => { for (const directory of directories) rmSync(directory, { recursive: true, force: true }); });
const temporary = () => { const directory = mkdtempSync(join(tmpdir(), "rgesn-audit-")); directories.push(directory); return directory; };

type Answer = { status: number; headers: IncomingHttpHeaders; body: string };
/** A request with whatever headers a test gives, Host included, which fetch would not send. */
function send(base: string, path: string, options: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const request = httpRequest(new URL(path, base), { method: options.method ?? "GET", headers: options.headers }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk: string) => { body += chunk; });
      response.on("end", () => resolve({ status: response.statusCode ?? 0, headers: response.headers, body }));
    });
    request.on("error", reject);
    request.end(options.body);
  });
}
const post = (base: string, body: unknown) => send(base, "/audits", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

const SECURITY = { "content-security-policy": "default-src 'self'; frame-ancestors 'none'", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };
function assertSafeHeaders({ headers }: Answer, what: string): void {
  for (const [name, value] of Object.entries(SECURITY)) assert.equal(headers[name], value, `${what}: ${name}`);
  assert.deepEqual(Object.keys(headers).filter((name) => name.startsWith("access-control-")), [], what);
}

describe("the server, without a browser", () => {
  const sortie = join(temporary(), ".rgesn-audit");
  let web: Awaited<ReturnType<typeof startWeb>>;
  before(async () => { web = await startWeb({ sortie, port: 0 }); });
  after(() => web.close());

  test("it listens on 127.0.0.1 and serves the page, its style and its script, with the security headers", async () => {
    assert.match(web.url, /^http:\/\/127\.0\.0\.1:\d+$/);
    const page = await send(web.url, "/");
    assert.deepEqual([page.status, page.headers["content-type"]], [200, "text/html; charset=utf-8"]);
    assert.match(page.body, /<label for="adresse">Adresse de la page<\/label>/);
    // Under the criteria table, what « non évalué » waits for.
    assert.match(page.body, /<\/table>\n<p>Un critère prend l'état de la pire de ses exigences\. « non évalué » [^<]*<code>ecoconception\.yaml<\/code>[^<]*exigence par exigence[^<]*<\/p>/);
    assert.match(page.body, /<form [^>]*>[^]*<input id="adresse"[^]*<button type="submit">Auditer<\/button>[^]*<\/form>/);
    assertSafeHeaders(page, "/");
    for (const [path, type] of [["/app.css", "text/css; charset=utf-8"], ["/app.js", "text/javascript; charset=utf-8"]]) {
      const asset = await send(web.url, path!);
      assert.deepEqual([asset.status, asset.headers["content-type"]], [200, type], path);
      assertSafeHeaders(asset, path!);
    }
    // No other asset, and nothing from another origin.
    assert.equal((await send(web.url, "/favicon.ico")).status, 404);
    assert.deepEqual([...page.body.matchAll(/(?:src|href)="([^"#][^"]*)"/g)].map(([, link]) => link), ["/app.css", "/app.js"]); // a link within the page loads nothing
  });

  test("the address the page is opened at: 127.0.0.1 or localhost with the port, and nothing else", async () => {
    const port = new URL(web.url).port;
    for (const host of [`127.0.0.1:${port}`, `localhost:${port}`]) assert.equal((await send(web.url, "/", { headers: { host } })).status, 200, host);
    for (const host of ["evil.test", `evil.test:${port}`, "127.0.0.1", `127.0.0.1:${Number(port) + 1}`, `localhost.evil.test:${port}`]) {
      const answer = await send(web.url, "/", { headers: { host } });
      assert.equal(answer.status, 403, host);
      assertSafeHeaders(answer, host);
    }
  });

  test("a request from another origin, a POST that is not JSON, an oversized body, a bad address and an id that is not one are refused, and nothing is written", async () => {
    const cases: [string, Promise<Answer>, number][] = [
      ["foreign origin", send(web.url, "/audits", { headers: { origin: "http://evil.test" } }), 403],
      ["foreign origin on POST", send(web.url, "/audits", { method: "POST", headers: { origin: "http://evil.test", "content-type": "application/json" }, body: '{"url":"http://127.0.0.1:1"}' }), 403],
      ["origin null", send(web.url, "/audits", { headers: { origin: "null" } }), 403],
      ["preflight", send(web.url, "/audits", { method: "OPTIONS", headers: { origin: "http://evil.test", "access-control-request-method": "POST" } }), 403],
      ["text/plain", send(web.url, "/audits", { method: "POST", headers: { "content-type": "text/plain" }, body: '{"url":"http://127.0.0.1:1"}' }), 415],
      ["form", send(web.url, "/audits", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "url=http://127.0.0.1:1" }), 415],
      ["oversized", post(web.url, { url: `http://127.0.0.1:1/${"a".repeat(10_000)}` }), 413],
      ["not JSON", send(web.url, "/audits", { method: "POST", headers: { "content-type": "application/json" }, body: "{" }), 400],
      ["no url", post(web.url, {}), 400],
      ["relative address", post(web.url, { url: "/accueil" }), 400],
      ["ftp", post(web.url, { url: "ftp://127.0.0.1/" }), 400],
      ["javascript", post(web.url, { url: "javascript:alert(1)" }), 400],
      ["short id", send(web.url, `/audits/${"a".repeat(63)}`), 404],
      ["path", send(web.url, `/audits/..%2F..%2F${"a".repeat(58)}`), 404],
      ["unknown id", send(web.url, `/audits/${"a".repeat(64)}`), 404],
    ];
    for (const [what, answer, status] of cases) {
      const done = await answer;
      assert.equal(done.status, status, what);
      assertSafeHeaders(done, what);
      assert.match(JSON.parse(done.body).erreur, /^[A-ZÀ-Ü].* [a-zà-ü]+.*\.$/, what); // a French sentence
    }
    assert.match(JSON.parse((await post(web.url, { url: "/accueil" })).body).erreur, /adresse/);
    assert.ok(!existsSync(sortie));
  });

  test("an audit that cannot start answers 500 with a sentence, says why on the console, and frees the server for the next one", async (t) => {
    const directory = temporary();
    writeFileSync(join(directory, "ecoconception.yaml"), 'version: 1\nreponses:\n  - exigence: "1.3/inconnue"\n'); // read from the current directory, as with --url
    const error = t.mock.method(console, "error", () => {});
    const cwd = process.cwd();
    process.chdir(directory);
    try {
      for (const attempt of ["first", "second"]) {
        const answer = await post(web.url, { url: "http://127.0.0.1:1" });
        assert.equal(answer.status, 500, attempt);
        assert.match(JSON.parse(answer.body).erreur, /terminal/, attempt);
      }
    } finally { process.chdir(cwd); }
    assert.equal(error.mock.callCount(), 2);
    assert.match(String(error.mock.calls[0]!.arguments[0]), /1\.3\/inconnue/);
    assert.ok(!existsSync(sortie));
  });
  test("a stored audit that cannot be read is left out of the list with one console line that names its file; the others are listed", async (t) => {
    const stored = join(temporary(), ".rgesn-audit");
    const { evaluation } = replay({ jeu: "test/sets/witness", sortie: stored }); // a real audit, without a browser
    const broken = join(stored, "evaluations", `${"b".repeat(64)}.json`);
    writeFileSync(broken, "pas du json");
    const error = t.mock.method(console, "error", () => {});
    const other = await startWeb({ sortie: stored, port: 0 });
    try {
      const list = await send(other.url, "/audits");
      assert.equal(list.status, 200);
      assert.deepEqual(JSON.parse(list.body).map(({ id }: { id: string }) => id), [hexOf(evaluation.id)]);
    } finally { await other.close(); }
    assert.equal(error.mock.callCount(), 1);
    assert.ok(String(error.mock.calls[0]!.arguments[0]).includes(broken), String(error.mock.calls[0]!.arguments[0]));
  });
  test("with nothing audited yet, the list of audits is empty, and no audit is running", async () => {
    const list = await send(web.url, "/audits");
    assert.deepEqual([list.status, list.headers["content-type"], JSON.parse(list.body)], [200, "application/json; charset=utf-8", []]);
    assert.deepEqual(JSON.parse((await send(web.url, "/audits/en-cours")).body), { en_cours: false });
    assert.ok(!existsSync(sortie));
  });
});

const IDS = ["1.3", "3.3", "6.2", "6.3"];
const STATES = ["non évalué", "non conforme (mesure)", "non évalué", "conforme (mesure)"];
const TITLES = IDS.map((id) => loadReferential().criteres.find((criterion) => criterion.id === id)!.intitule);

describe("the server, with the browser, against the witness", { skip: SKIP_BROWSER, timeout: 300_000 }, () => {
  const sortie = join(temporary(), ".rgesn-audit");
  let witness: Awaited<ReturnType<typeof startWitness>>;
  let web: Awaited<ReturnType<typeof startWeb>>;
  before(async () => { witness = await startWitness(); web = await startWeb({ sortie, port: 0 }); });
  after(async () => { await web.close(); await witness.close(); });

  test("an audit on request, one at a time; then listed, most recent first, and read back by its id; a page that answers 404 did not take place", async (t) => {
    let ended = false;
    const first = post(web.url, { url: witness.url }).finally(() => { ended = true; });
    // The set's directory appears once the audit runs: a second request then finds it busy. An audit that ends without it ends the wait.
    while (!existsSync(join(sortie, "jeux"))) {
      if (ended) assert.fail(`the first audit ended before its set's directory appeared: ${JSON.stringify(await first)}`);
      await sleep(20);
    }
    const second = await post(web.url, { url: witness.url });
    assert.equal(second.status, 409);
    assert.match(JSON.parse(second.body).erreur, /^Un audit est déjà en cours/);
    assert.deepEqual(JSON.parse((await send(web.url, "/audits/en-cours")).body), { en_cours: true });

    const answer = await first;
    assert.deepEqual(JSON.parse((await send(web.url, "/audits/en-cours")).body), { en_cours: false });
    assert.deepEqual([answer.status, answer.headers["content-type"]], [200, "application/json; charset=utf-8"]);
    assertSafeHeaders(answer, "POST /audits");
    const done = JSON.parse(answer.body);
    assert.deepEqual(Object.keys(done), ["id", "date", "debut", "adresse", "hotes", "a_eu_lieu", "criteres", "html"]);
    assert.match(done.id, /^[0-9a-f]{64}$/);
    assert.match(done.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(done.debut, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    assert.equal(done.adresse, `${witness.url}/`); // the first document of the visit, as the set holds it
    assert.deepEqual([done.hotes, done.a_eu_lieu], [["127.0.0.1"], true]);
    assert.deepEqual(done.criteres, IDS.map((id, index) => ({ id, titre: TITLES[index], etat: STATES[index] })));
    for (const section of ["<h2>rgesn-audit — rapport d&#39;audit</h2>", "<h3>Mesures</h3>", "<h3>Indicateurs</h3>", "<h3>Critères</h3>", "<h4>6.3 — "]) assert.ok(done.html.includes(section), section);

    const error = t.mock.method(console, "error", () => {}); // the step that fails says why on the console, as auditer does
    const missing = JSON.parse((await post(web.url, { url: `${witness.url}/inconnu` })).body);
    assert.equal(missing.a_eu_lieu, false);
    assert.equal(missing.adresse, null); // a failed step keeps no request
    assert.ok(missing.debut > done.debut);
    assert.ok(error.mock.calls.some((call) => String(call.arguments[0]).includes("the page answered 404")));
    error.mock.restore();

    const list = JSON.parse((await send(web.url, "/audits")).body);
    assert.deepEqual(list.map((entry: { id: string }) => entry.id), [missing.id, done.id]);
    assert.deepEqual(list[1], { id: done.id, date: done.date, debut: done.debut, adresse: done.adresse, hotes: ["127.0.0.1"], a_eu_lieu: true, criteres: done.criteres });
    assert.deepEqual(JSON.parse((await send(web.url, `/audits/${done.id}`)).body), done);
  });
});

describe("the page, driven in Chromium", { skip: SKIP_BROWSER, timeout: 300_000 }, () => {
  let witness: Awaited<ReturnType<typeof startWitness>>;
  let web: Awaited<ReturnType<typeof startWeb>>;
  let browser: Awaited<ReturnType<typeof chromium.launch>>;
  before(async () => { witness = await startWitness(); web = await startWeb({ sortie: join(temporary(), ".rgesn-audit"), port: 0 }); browser = await chromium.launch(); });
  after(async () => { await browser.close(); await web.close(); await witness.close(); });

  test("type the address, press Enter: the result, focused, and the audit under « Audits précédents »; choosing it shows it again", async () => {
    const page = await browser.newPage();
    const errors: string[] = [], foreign: string[] = [];
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => { if (new URL(request.url()).origin !== web.url) foreign.push(request.url()); });
    await page.goto(web.url);
    assert.equal(await page.getByRole("heading", { level: 1 }).textContent(), "rgesn-audit");
    assert.match((await page.locator("main > p").first().textContent())!, /4 critères sur 78/);
    const status = page.getByRole("status");
    assert.equal(await status.getAttribute("aria-live"), "polite");

    const field = page.getByLabel("Adresse de la page");
    await field.fill(witness.url);
    await field.press("Enter");
    const button = page.getByRole("button", { name: "Auditer" });
    assert.ok(await button.isDisabled());
    assert.match((await status.textContent())!, /trois fois.*quelques secondes à une minute/);

    const heading = page.getByRole("heading", { name: "Résultat de l'audit" });
    await heading.waitFor();
    const rows = async () => page.locator("#criteres tr").evaluateAll((trs) => trs.map((tr) => [...tr.children].map((cell) => cell.textContent)));
    assert.deepEqual(await rows(), IDS.map((id, index) => [id, TITLES[index], STATES[index]]));
    assert.ok(await heading.evaluate((element) => element === document.activeElement));
    assert.ok(!(await button.isDisabled()));
    assert.ok((await page.locator("#resume").textContent())!.includes(`Page auditée : ${witness.url}/`));
    assert.ok(await page.locator("#non-lieu").isHidden());
    for (const name of ["rgesn-audit — rapport d'audit", "Mesures", "Indicateurs", "Critères"]) assert.ok(await page.locator("#rapport").getByRole("heading", { name, exact: true }).isVisible(), name);
    const earlier = page.locator("#precedents li");
    await earlier.first().waitFor();
    assert.equal(await earlier.count(), 1);
    assert.match((await earlier.first().textContent())!, /127\.0\.0\.1[^]*1\.3 non évalué[^]*3\.3 non conforme \(mesure\)[^]*6\.2 non évalué[^]*6\.3 conforme \(mesure\)/);

    // A second audit of another page: the two entries differ, each by its time and its address.
    await field.fill(`${witness.url}/static/app.css`);
    await field.press("Enter");
    await earlier.nth(1).waitFor();
    const names = await page.locator("#precedents button").allTextContents();
    assert.equal(new Set(names).size, 2, names.join(" | "));
    assert.ok(names[0]!.endsWith(`${witness.url}/static/app.css`) && names[1]!.endsWith(`${witness.url}/`), names.join(" | "));

    // A new visit: the result is empty until an earlier audit is chosen, with the keyboard.
    await page.reload();
    assert.ok(await heading.isHidden());
    await page.locator("#precedents button").last().focus();
    await page.keyboard.press("Enter");
    await heading.waitFor();
    assert.deepEqual(await rows(), IDS.map((id, index) => [id, TITLES[index], STATES[index]]));
    assert.ok(await heading.evaluate((element) => element === document.activeElement));

    assert.deepEqual(errors, []);
    assert.deepEqual(foreign, []);
    await page.close();
  });

  test("an audit that did not take place: the status line says so, as the result does", async (t) => {
    t.mock.method(console, "error", () => {}); // the step that fails says why on the console
    const page = await browser.newPage();
    try {
      await page.goto(web.url);
      await page.getByLabel("Adresse de la page").fill(`${witness.url}/inconnu`);
      await page.getByLabel("Adresse de la page").press("Enter");
      await page.locator("#non-lieu").waitFor();
      const said = (await page.getByRole("status").textContent())!;
      assert.match(said, /n'a pas eu lieu/);
      assert.ok(!said.includes("Audit terminé"), said);
    } finally { await page.close(); }
  });

  test("after a minute of waiting, the status line says the audit takes longer than expected, goes on, and that the terminal may say why", async () => {
    const page = await browser.newPage();
    try {
      await page.clock.install(); // the page's timers only: the audit runs in real time
      await page.goto(web.url);
      await page.getByLabel("Adresse de la page").fill(witness.url);
      await page.getByLabel("Adresse de la page").press("Enter");
      const status = page.getByRole("status");
      await page.clock.fastForward("00:59");
      assert.match((await status.textContent())!, /trois fois/);
      await page.clock.fastForward("00:02");
      assert.match((await status.textContent())!, /plus de temps que prévu.*continue.*terminal/);
      await status.filter({ hasText: "Audit terminé." }).waitFor();
    } finally { await page.close(); }
  });

  test("the field is described by a hint under its label: the address starts with https:// or http://", async () => {
    const page = await browser.newPage();
    try {
      await page.goto(web.url);
      const [order, description] = await page.evaluate(() => {
        const field = document.getElementById("adresse")!;
        const hints = (field.getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id));
        return [hints.map((hint) => hint?.previousElementSibling?.tagName === "LABEL" && hint.nextElementSibling === field), hints.map((hint) => hint?.textContent).join(" ")];
      });
      assert.deepEqual(order, [true]);
      assert.match(description as string, /commence par https:\/\/ ou http:\/\//);
    } finally { await page.close(); }
  });

  test("at phone width, a link under the form jumps to the list, whose entries are at least 44 px tall", async () => {
    const stored = join(temporary(), ".rgesn-audit");
    replay({ jeu: "test/sets/witness", sortie: stored }); // a stored audit, without a browser
    const own = await startWeb({ sortie: stored, port: 0 });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      await page.goto(own.url);
      await page.locator("#precedents li").first().waitFor();
      const link = page.locator("form + p a");
      assert.equal(await link.textContent(), "Aller aux audits précédents");
      await link.click();
      assert.equal(await page.evaluate(() => location.hash), "#titre-precedents");
      assert.ok(await page.getByRole("heading", { name: "Audits précédents" }).isVisible());
      const heights = await page.locator("#precedents button").evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().height));
      assert.ok(heights.length > 0 && heights.every((height) => height >= 44), heights.join(", "));
    } finally { await page.close(); await own.close(); }
  });

  test("an audit already running, found on load or by a 409: the page says so, checks every two seconds, then refreshes the list", async () => {
    const own = await startWeb({ sortie: join(temporary(), ".rgesn-audit"), port: 0 });
    const page = await browser.newPage();
    /** An audit started by another client; resolved once the server says it runs. */
    async function elsewhere(): Promise<{ done: Promise<Answer> }> {
      let ended = false;
      const done = post(own.url, { url: witness.url }).finally(() => { ended = true; });
      while (!JSON.parse((await send(own.url, "/audits/en-cours")).body).en_cours) {
        if (ended) assert.fail(`the audit ended before the server said it runs: ${JSON.stringify(await done)}`);
        await sleep(20);
      }
      return { done };
    }
    try {
      const status = page.getByRole("status");
      const entries = page.locator("#precedents li");
      const running = elsewhere();
      const { done: first } = await running;
      await page.goto(own.url);
      await status.filter({ hasText: "Un audit est déjà en cours" }).waitFor();
      assert.ok(await page.getByRole("button", { name: "Auditer" }).isDisabled());
      await status.filter({ hasText: "L'audit qui était en cours est terminé" }).waitFor();
      assert.equal(await entries.count(), 1);
      await first;

      const { done: second } = await elsewhere();
      await page.getByLabel("Adresse de la page").fill(witness.url);
      await page.getByLabel("Adresse de la page").press("Enter");
      await status.filter({ hasText: "Un audit est déjà en cours" }).waitFor();
      assert.ok(await page.getByRole("button", { name: "Auditer" }).isDisabled());
      await status.filter({ hasText: "L'audit qui était en cours est terminé" }).waitFor();
      assert.equal(await entries.count(), 2);
      assert.ok(!(await page.getByRole("button", { name: "Auditer" }).isDisabled()));
      await second;
    } finally {
      await page.close();
      await own.close();
    }
  });
});

/** The command as a person starts it, from the sources, in a directory of its own. */
function ouvrir(...args: string[]) {
  const child: ChildProcessWithoutNullStreams = spawn(process.execPath, [resolve("src/rgesn-audit.ts"), "ouvrir", "--sans-ouvrir", ...args], { cwd: temporary(), timeout: CHILD_MS });
  let out = "", err = "";
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => { out += chunk; });
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => { err += chunk; });
  const exited = new Promise<number | null>((resolve) => child.once("exit", (code) => resolve(code)));
  const address = new Promise<string>((resolve, reject) => {
    child.stdout.on("data", () => { if (out.includes("\n")) resolve(out.split("\n")[0]!); });
    void exited.then((code) => reject(new Error(`exited with ${code} before printing an address: ${err}`)));
  });
  return { child, address, exited, output: () => ({ out, err }) };
}

describe("the command ouvrir", { timeout: 3 * CHILD_MS }, () => {
  test("it prints the address, which answers; a second one on the same port says so in one line and returns 1; Ctrl-C ends the first with 0", async () => {
    const first = ouvrir("--port", "0");
    try {
      const url = await first.address;
      assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
      assert.equal((await fetch(url)).status, 200);
      const port = new URL(url).port;
      const second = spawnSync(process.execPath, [resolve("src/rgesn-audit.ts"), "ouvrir", "--sans-ouvrir", "--port", port], { cwd: temporary(), encoding: "utf8", timeout: CHILD_MS });
      assert.deepEqual([second.status, second.stdout], [1, ""], String(second.error));
      assert.equal(second.stderr, `port ${port} is already taken: choose another one with --port <port>\n`);
    } finally {
      first.child.kill("SIGINT");
    }
    assert.equal(await first.exited, 0);
    const { out, err } = first.output();
    assert.deepEqual([out.split("\n").length, err], [2, ""]); // one line, then the end of the output
  });
});
