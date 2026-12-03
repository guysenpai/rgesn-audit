import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createServer } from "node:http";
import type { ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { type Browser, type Page, chromium } from "playwright";
import { startWitness } from "../../witness/server.ts";
import { prepare } from "../evidence/types.ts";
import { SKIP_BROWSER } from "../testing/browser.ts";
import { type RawRequest, attachNetwork } from "./network.ts";

describe("network recorder", { skip: SKIP_BROWSER }, () => {
  let browser: Browser, witness: Awaited<ReturnType<typeof startWitness>>;
  before(async () => { browser = await chromium.launch(); witness = await startWitness(); });
  after(async () => { await browser.close(); await witness.close(); });

  const path = (request: RawRequest) => new URL(request.url as string).pathname;
  const rows = (requests: RawRequest[]) => requests.map((r) => [r.type_ressource, path(r), r.statut, r.origine]).sort((a, b) => String(a[1]).localeCompare(String(b[1])));
  /** Runs `action` as one step on a page and returns what was recorded. Every request must be accepted by the kernel. */
  async function record(page: Page, action: () => Promise<unknown>, options = { quietMs: 200, capMs: 5000 }) {
    const recorder = await attachNetwork(page, options);
    recorder.startStep();
    await action();
    const result = await recorder.stopStep();
    for (const charge of result.requetes) prepare({ type: "reseau.requete", charge, perimetre: { niveau: "etape", parcours: "p", etape: "a" },
      coord: { profil: "chromium-froid", passe: "mesure", iteration: 1, seq: 1 } }, () => "t");
    return result;
  }

  test("a first visit downloads everything, and says how much", async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const { requetes, ignorees } = await record(page, () => page.goto(witness.url));
    assert.deepEqual(rows(requetes), [["Document", "/", 200, "reseau"], ["Stylesheet", "/static/app.css", 200, "reseau"], ["Script", "/static/app.js", 200, "reseau"]]);
    assert.equal(ignorees, 0);
    for (const request of requetes) {
      assert.deepEqual([request.methode, request.protocole, request.encodage], ["GET", "http/1.1", "gzip"]);
      assert.ok(Number.isInteger(request.octets_transferes) && (request.octets_transferes as number) > 0);
      assert.ok(Number.isInteger(request.octets_decodes) && (request.octets_decodes as number) > 0);
    }
    assert.deepEqual(requetes.map((r) => r.type_mime).sort(), ["text/css", "text/html", "text/javascript"]);
    await context.close();
  });
  test("a new page of the same context reads the cache, or revalidates", async () => {
    const context = await browser.newContext();
    const first = await context.newPage();
    await first.goto(witness.url, { waitUntil: "networkidle" });
    await first.close();
    const second = await context.newPage();
    const { requetes } = await record(second, () => second.goto(witness.url));
    assert.deepEqual(rows(requetes), [["Document", "/", 200, "reseau"], ["Stylesheet", "/static/app.css", 304, "revalidation"], ["Script", "/static/app.js", 200, "cache"]]);
    const script = requetes.find((r) => path(r) === "/static/app.js")!;
    assert.equal(script.octets_transferes, 0);
    assert.ok((script.octets_decodes as number) > 0);
    await context.close();
  });
  test("a second visit in the same page reads the cache too", async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(witness.url, { waitUntil: "networkidle" });
    const { requetes } = await record(page, () => page.goto(witness.url));
    assert.deepEqual(rows(requetes).map((row) => row[3]), ["reseau", "revalidation", "cache"]);
    await context.close();
  });
  test("each hop of a redirect is a request", async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const { requetes } = await record(page, () => page.goto(witness.url + "/fiche/4821300977"));
    assert.deepEqual(rows(requetes).filter((row) => row[0] === "Document"), [["Document", "/fiche/4821300977", 302, "reseau"], ["Document", "/salaries/4821300977", 200, "reseau"]]);
    assert.equal(requetes.find((r) => path(r) === "/fiche/4821300977")!.octets_decodes, 0);
    await context.close();
  });
  test("a request that never ends is counted, not recorded, and the step still ends", async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(witness.url, { waitUntil: "networkidle" });
    const started = Date.now();
    const result = await record(page, () => page.evaluate(() => { void fetch("/api/attente"); }), { quietMs: 100, capMs: 600 });
    assert.deepEqual(result, { requetes: [], ignorees: 1 });
    assert.ok(Date.now() - started >= 600 && Date.now() - started < 3000);
    await context.close();
  });
  test("an API answer is handed over raw: the kernel masks it", async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const { requetes } = await record(page, async () => { await page.goto(witness.url + "/liste"); await page.locator("#salarie", { hasText: "Camille Martin" }).waitFor(); });
    const api = requetes.find((r) => r.type_ressource === "Fetch")!;
    assert.deepEqual([path(api), api.statut, api.origine, api.type_mime, api.encodage], ["/api/salaries/4821300977", 200, "reseau", "application/json", null]);
    assert.ok(Object.keys(api.entetes as object).some((name) => name.toLowerCase() === "x-user-email"));
    const masked = prepare({ type: "reseau.requete", charge: api, perimetre: { niveau: "etape", parcours: "p", etape: "a" }, coord: { profil: "chromium-froid", passe: "mesure", iteration: 1, seq: 1 } }, () => "t");
    assert.equal(masked.charge.url, `${witness.url}/api/salaries/{id}?email={v}`);
    // The witness sends an explicit content-length, which the kernel keeps.
    assert.deepEqual(Object.keys(masked.charge.entetes as object).sort(), ["cache-control", "content-length", "content-type"]);
    await context.close();
  });

  test("a data: or blob: URL is not a network request: neither recorded nor counted", async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(witness.url, { waitUntil: "networkidle" });
    const result = await record(page, () => page.evaluate(async () => {
      await (await fetch(URL.createObjectURL(new Blob(["x"])))).text();
      await (await fetch("data:text/plain,x")).text();
    }));
    assert.deepEqual(result, { requetes: [], ignorees: 0 });
    await context.close();
  });
  test("a fetch whose body is never read is recorded, and its step ends on quiet", async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(witness.url, { waitUntil: "networkidle" });
    const started = Date.now();
    // Chromium 159 sends no loadingFinished for a body the page never reads, unless the cache reads it: suivi.js is not cacheable.
    const { requetes, ignorees } = await record(page, () => page.evaluate(() => fetch("/static/suivi.js").then((response) => response.ok)), { quietMs: 100, capMs: 3000 });
    assert.ok(Date.now() - started < 1500);
    assert.deepEqual([rows(requetes), requetes.map((r) => r.encodage), ignorees], [[["Fetch", "/static/suivi.js", 200, "reseau"]], ["gzip"], 0]);
    await context.close();
  });
  test("a request is handed over by the step it started in, and by that one only", async (t) => {
    // A server that sends its headers and the start of its body at once and holds the end back: a request answered in the first step
    // ends during the second.
    const held = Promise.withResolvers<ServerResponse>();
    const server = createServer((_request, response) => {
      response.writeHead(200, { "access-control-allow-origin": "*", "content-type": "text/plain" }).write("o");
      held.resolve(response);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => { server.closeAllConnections(); server.close(); });
    const heldUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
    const context = await browser.newContext();
    const page = await context.newPage();
    const recorder = await attachNetwork(page, { quietMs: 100, capMs: 600 });
    await page.goto(witness.url, { waitUntil: "networkidle" }); // outside any step

    recorder.startStep();
    const inFlight = await page.evaluateHandle((url) => {
      const abort = new AbortController();
      const answered = fetch(url);
      return { abort, answered, held: answered.then((response) => response.text()), waiting: fetch("/api/attente", { signal: abort.signal }).catch(() => "aborted") };
    }, heldUrl);
    await inFlight.evaluate(({ answered }) => answered.then(() => undefined));
    const first = await recorder.stopStep();
    assert.deepEqual([first.requetes.map((r) => [r.url, r.statut]), first.ignorees], [[[heldUrl, 200]], 1]);

    recorder.startStep();
    (await held.promise).end("k");
    assert.deepEqual(await inFlight.evaluate(({ abort, held, waiting }) => { abort.abort(); return Promise.all([held, waiting]); }), ["ok", "aborted"]);
    await page.evaluate(() => fetch("/static/app.css").then((response) => response.text()));
    const { requetes, ignorees } = await recorder.stopStep();
    assert.deepEqual([requetes.map(path), ignorees], [["/static/app.css"], 0]);
    await context.close();
  });
  test("a closed page ends the step without waiting for its cap", async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(witness.url, { waitUntil: "networkidle" });
    const recorder = await attachNetwork(page, { quietMs: 100, capMs: 5000 });
    recorder.startStep();
    await page.evaluate(() => { void fetch("/api/attente"); });
    await page.close();
    const started = Date.now();
    assert.deepEqual(await recorder.stopStep(), { requetes: [], ignorees: 1 });
    assert.ok(Date.now() - started < 1000);
    await context.close();
  });
});

/** A page whose CDP session the test drives: the events come in the order the test writes them. */
async function scripted(options: { quietMs: number; capMs: number }) {
  const session = Object.assign(new EventEmitter(), { send: async () => ({}) });
  const page = { context: () => ({ newCDPSession: async () => session }) } as unknown as Page;
  const recorder = await attachNetwork(page, options);
  const emit = (name: string, params: object) => { session.emit("event", { method: `Network.${name}`, params }); session.emit(`Network.${name}`, params); };
  const sent = (requestId: string, url: string, more: object = {}) => emit("requestWillBeSent", { requestId, request: { method: "GET", url }, ...more });
  return { recorder, emit, sent };
}
const response = (status: number, more: object = {}) => ({ status, protocol: "http/1.1", mimeType: "text/css", headers: {}, fromDiskCache: false, encodedDataLength: 0, ...more });

describe("network recorder, on events in any order", () => {
  test("what Chromium may leave out or spell otherwise gets the value the type expects", async () => {
    const { recorder, emit, sent } = await scripted({ quietMs: 0, capMs: 1000 });
    recorder.startStep();
    sent("1", "https://app.test/a");
    sent("2", "https://app.test/b", { type: "NotYetKnown" });
    emit("responseReceived", { requestId: "1", response: response(200, { protocol: undefined, mimeType: "", headers: { "Content-Encoding": "GZIP" } }) });
    emit("responseReceived", { requestId: "2", response: response(200, { protocol: "H2", mimeType: "Text/HTML" }) });
    for (const requestId of ["1", "2"]) emit("loadingFinished", { requestId, encodedDataLength: 10.6 });
    const { requetes } = await recorder.stopStep();
    assert.deepEqual(requetes.map((r) => [r.type_ressource, r.protocole, r.type_mime, r.encodage, r.octets_transferes]),
      [["Other", "inconnu", null, "gzip", 11], ["Other", "h2", "text/html", null, 11]]);
  });
  test("a status is read whichever event comes first, hop by hop, and requests come back in the order they started", async () => {
    const { recorder, emit, sent } = await scripted({ quietMs: 0, capMs: 1000 });
    recorder.startStep();
    // A revalidation on a new page: the real 304 comes before the request itself, and the response says 200 (fact 3).
    emit("responseReceivedExtraInfo", { requestId: "css", statusCode: 304 });
    sent("css", "https://app.test/app.css", { type: "Stylesheet" });
    // A redirect to a page read from the cache: the 302 has its extra info, the cached hop has none.
    sent("doc", "https://app.test/old", { type: "Document" });
    emit("responseReceivedExtraInfo", { requestId: "doc", statusCode: 302 });
    sent("doc", "https://app.test/new", { type: "Document", redirectHasExtraInfo: true, redirectResponse: response(302, { mimeType: "", encodedDataLength: 150 }) });
    emit("responseReceived", { requestId: "doc", response: response(200, { mimeType: "text/html", fromDiskCache: true }) });
    emit("dataReceived", { requestId: "doc", dataLength: 700, encodedDataLength: 0 });
    emit("loadingFinished", { requestId: "doc", encodedDataLength: 0 });
    emit("responseReceived", { requestId: "css", response: response(200) });
    emit("loadingFinished", { requestId: "css", encodedDataLength: 150 });
    // The same revalidation, its 304 coming after the request has finished (seen once in 40 runs on Chromium 159).
    sent("late", "https://app.test/late.css", { type: "Stylesheet" });
    emit("responseReceived", { requestId: "late", response: response(200) });
    emit("loadingFinished", { requestId: "late", encodedDataLength: 150 });
    emit("responseReceivedExtraInfo", { requestId: "late", statusCode: 304 });
    const { requetes } = await recorder.stopStep();
    assert.deepEqual(requetes.map((r) => [r.url, r.statut, r.origine, r.type_mime, r.octets_transferes, r.octets_decodes]), [
      ["https://app.test/app.css", 304, "revalidation", "text/css", 150, 0],
      ["https://app.test/old", 302, "reseau", null, 150, 0],
      ["https://app.test/new", 200, "cache", "text/html", 0, 700],
      ["https://app.test/late.css", 304, "revalidation", "text/css", 150, 0],
    ]);
  });
  test("a redirect read from the cache is a hop of the cache", async () => {
    const { recorder, emit, sent } = await scripted({ quietMs: 0, capMs: 1000 });
    recorder.startStep();
    // A cached 301 on a second visit, as Chromium 159 sends it: fromDiskCache, nothing transferred, no extra info.
    sent("disk", "https://app.test/r1", { type: "Document" });
    sent("disk", "https://app.test/r2", { type: "Document", redirectHasExtraInfo: false, redirectResponse: response(301, { mimeType: "", fromDiskCache: true }) });
    emit("responseReceived", { requestId: "disk", response: response(200, { mimeType: "text/html" }) });
    emit("loadingFinished", { requestId: "disk", encodedDataLength: 300 });
    // The same redirect read from the memory cache: requestServedFromCache, and fromDiskCache false.
    sent("memory", "https://app.test/m1", { type: "Document" });
    emit("requestServedFromCache", { requestId: "memory" });
    sent("memory", "https://app.test/m2", { type: "Document", redirectHasExtraInfo: false, redirectResponse: response(301, { mimeType: "" }) });
    emit("responseReceived", { requestId: "memory", response: response(200, { mimeType: "text/html" }) });
    emit("loadingFinished", { requestId: "memory", encodedDataLength: 300 });
    const { requetes } = await recorder.stopStep();
    assert.deepEqual(requetes.map((r) => [r.url, r.statut, r.origine, r.octets_transferes]), [
      ["https://app.test/r1", 301, "cache", 0], ["https://app.test/r2", 200, "reseau", 300],
      ["https://app.test/m1", 301, "cache", 0], ["https://app.test/m2", 200, "reseau", 300],
    ]);
  });
  test("a request answered but never finished is recorded with the bytes received so far", async () => {
    const { recorder, emit, sent } = await scripted({ quietMs: 10, capMs: 5000 });
    recorder.startStep();
    // As Chromium 159 sends them for a fetch whose body the page never reads: the response counts the headers, dataReceived the body.
    sent("net", "https://app.test/suivi.js", { type: "Fetch" });
    emit("responseReceived", { requestId: "net", response: response(200, { encodedDataLength: 204 }) });
    emit("dataReceived", { requestId: "net", dataLength: 777, encodedDataLength: 159 });
    // The same read from the cache, where response.encodedDataLength is no transfer (fact 1).
    sent("disk", "https://app.test/app.js", { type: "Fetch" });
    emit("responseReceived", { requestId: "disk", response: response(200, { encodedDataLength: 370, fromDiskCache: true }) });
    emit("dataReceived", { requestId: "disk", dataLength: 685, encodedDataLength: 0 });
    const started = Date.now();
    const { requetes, ignorees } = await recorder.stopStep();
    assert.ok(Date.now() - started < 1000);
    assert.deepEqual([requetes.map((r) => [r.url, r.statut, r.origine, r.octets_transferes, r.octets_decodes]), ignorees],
      [[["https://app.test/suivi.js", 200, "reseau", 363, 777], ["https://app.test/app.js", 200, "cache", 0, 685]], 0]);
  });
  test("a failed or unfinished request is counted, and a step leaves no timer behind", async () => {
    const timers = () => process.getActiveResourcesInfo().filter((name) => name === "Timeout").length;
    const before = timers();
    // A step that ends at its cap, a request still open.
    const capped = await scripted({ quietMs: 10, capMs: 50 });
    capped.recorder.startStep();
    capped.sent("1", "https://app.test/a");
    assert.deepEqual(await capped.recorder.stopStep(), { requetes: [], ignorees: 1 });
    assert.equal(timers(), before);
    // A step that ends on quiet, long before its cap: a failed request is over, though it had a response.
    const quiet = await scripted({ quietMs: 10, capMs: 5000 });
    quiet.recorder.startStep();
    quiet.sent("1", "https://app.test/a");
    quiet.emit("responseReceived", { requestId: "1", response: response(200) });
    quiet.emit("loadingFailed", { requestId: "1" });
    const started = Date.now();
    assert.deepEqual(await quiet.recorder.stopStep(), { requetes: [], ignorees: 1 });
    assert.ok(Date.now() - started < 1000);
    assert.equal(timers(), before);
  });
});
