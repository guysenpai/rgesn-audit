import { after, before, describe, test } from "node:test";
import type { TestContext } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createServer } from "node:http";
import type { ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { type Browser, type Page, chromium } from "playwright";
import { startWitness } from "../../witness/server.ts";
import { evidenceType, prepare } from "../evidence/types.ts";
import { SKIP_BROWSER } from "../testing/browser.ts";
import { type RawRequest, attachNetwork, resourceTypes } from "./network.ts";

// A duration is asserted by a lower bound, or relative to a cap far above it, never by an absolute upper bound: a loaded machine is slow
// without a defect. A step that should end at its cap and hangs instead is caught by the test's own time-out, generous for a slow machine.
const HELD = { timeout: 30_000 };
const FAR_CAP = 30_000; // for a step that must end on quiet: ending in less than half of it cannot be the cap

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
  test("a request that never ends is counted, not recorded, and the step still ends", HELD, async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(witness.url, { waitUntil: "networkidle" });
    const started = Date.now();
    const result = await record(page, () => page.evaluate(() => { void fetch("/api/attente"); }), { quietMs: 100, capMs: 600 });
    assert.deepEqual(result, { requetes: [], ignorees: 1 });
    assert.ok(Date.now() - started >= 600);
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
  /** A server of the test's own on 127.0.0.1, closed when the test ends. Its answers allow any origin. */
  async function serve(t: TestContext, handle: (response: ServerResponse) => unknown) {
    const server = createServer((_request, response) => { response.setHeader("access-control-allow-origin", "*"); handle(response); });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => { server.closeAllConnections(); server.close(); });
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  }

  test("a fetch never read whose answer is uncompressed with a content-length is recorded as if read, and its step ends on quiet", async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(witness.url, { waitUntil: "networkidle" });
    const charges = (requests: RawRequest[]) => requests.map((r) => [r.type_ressource, path(r), r.statut, r.origine, r.encodage, r.octets_transferes, r.octets_decodes]);
    const read = await record(page, () => page.evaluate(() => fetch("/api/salaries/4821300977").then((response) => response.text())));
    // Chromium 159 sends no loadingFinished for this body when the page never reads it: its content-length makes it complete.
    const started = Date.now();
    const unread = await record(page, () => page.evaluate(() => fetch("/api/salaries/4821300977").then((response) => response.ok)), { quietMs: 100, capMs: FAR_CAP });
    assert.ok(Date.now() - started < FAR_CAP / 2);
    assert.deepEqual([charges(unread.requetes), unread.ignorees], [charges(read.requetes), 0]);
    assert.deepEqual(charges(read.requetes).map((row) => row.slice(0, 5)), [["Fetch", "/api/salaries/4821300977", 200, "reseau", null]]);
    await context.close();
  });
  test("a fetch never read whose answer is compressed waits for loadingFinished, so it is counted at the cap", HELD, async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(witness.url, { waitUntil: "networkidle" });
    // suivi.js is gzip and not cacheable: on Chromium 159 its unread body gets no loadingFinished (none within 5 s, three tries of three).
    const started = Date.now();
    const result = await record(page, () => page.evaluate(() => fetch("/static/suivi.js").then((response) => response.ok)), { quietMs: 100, capMs: 600 });
    assert.deepEqual(result, { requetes: [], ignorees: 1 });
    assert.ok(Date.now() - started >= 600);
    await context.close();
  });
  test("a body the page reads is waited for, whatever the pauses between its chunks", async (t) => {
    const options = { quietMs: 100, capMs: 5000 };
    const chunk = "x".repeat(1000);
    // Four chunks without a content-length, each after a pause twice as long as the quiet that ends a step.
    const url = await serve(t, async (response) => {
      response.writeHead(200, { "content-type": "text/plain" });
      for (let sent = 1; sent < 4; sent += 1) {
        response.write(chunk);
        await delay(2 * options.quietMs);
      }
      response.end(chunk);
    });
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(witness.url, { waitUntil: "networkidle" });
    const { requetes, ignorees } = await record(page, () => page.evaluate((url) => { void fetch(url).then((response) => response.text()); }, url), options);
    assert.deepEqual([requetes.map((r) => [r.url, r.statut, r.octets_decodes]), ignorees], [[[url, 200, 4 * chunk.length]], 0]);
    await context.close();
  });
  test("an answer whose body never arrives is counted, not recorded, and holds the step to its cap", HELD, async (t) => {
    const url = await serve(t, (response) => response.writeHead(200, { "content-type": "text/plain", "content-length": 10 }).flushHeaders());
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(witness.url, { waitUntil: "networkidle" });
    const started = Date.now();
    const result = await record(page, () => page.evaluate((url) => fetch(url).then((response) => response.ok), url), { quietMs: 100, capMs: 600 });
    assert.deepEqual(result, { requetes: [], ignorees: 1 });
    assert.ok(Date.now() - started >= 600);
    await context.close();
  });
  test("a 204 never read is recorded", async (t) => {
    const url = await serve(t, (response) => response.writeHead(204).end());
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(witness.url, { waitUntil: "networkidle" });
    const { requetes, ignorees } = await record(page, () => page.evaluate((url) => fetch(url).then((response) => response.ok), url));
    assert.deepEqual([requetes.map((r) => [r.url, r.statut, r.origine, r.octets_decodes]), ignorees], [[[url, 204, "reseau", 0]], 0]);
    await context.close();
  });
  test("a request that started in one step and ends in the next is handed over by neither", async (t) => {
    // Headers and the start of a body at once, the end held back: answered in the first step, ended during the second.
    const held = Promise.withResolvers<ServerResponse>();
    const heldUrl = await serve(t, (response) => {
      response.writeHead(200, { "content-type": "text/plain" }).write("o");
      held.resolve(response);
    });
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
    assert.deepEqual(await recorder.stopStep(), { requetes: [], ignorees: 2 });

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
    const recorder = await attachNetwork(page, { quietMs: 100, capMs: FAR_CAP });
    recorder.startStep();
    await page.evaluate(() => { void fetch("/api/attente"); });
    await page.close();
    const started = Date.now();
    assert.deepEqual(await recorder.stopStep(), { requetes: [], ignorees: 1 });
    assert.ok(Date.now() - started < FAR_CAP / 2);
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
  test("the resource types are read from the type, and a type without them is refused", () => {
    const type = evidenceType("reseau.requete");
    assert.deepEqual(resourceTypes(type), type.champs.type_ressource?.valeurs);
    const withoutList = { ...type, champs: { ...type.champs, type_ressource: { classe: "enum" as const, motif: /^[A-Za-z]+$/ } } };
    assert.throws(() => resourceTypes(withoutList), { message: "reseau.requete: type_ressource has no list of values" });
  });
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
  test("an answered request that has not finished is handed over only when its sizes are whole", async () => {
    // Complete without loadingFinished: the step ends on quiet, long before its cap.
    const whole = await scripted({ quietMs: 10, capMs: FAR_CAP });
    whole.recorder.startStep();
    // Uncompressed, as Chromium 159 sends the witness API answer when the page never reads it: its decoded bytes reach its content-length.
    whole.sent("length", "https://app.test/api", { type: "Fetch" });
    whole.emit("responseReceived", { requestId: "length", response: response(200, { encodedDataLength: 266, headers: { "Content-Length": "42" } }) });
    whole.emit("dataReceived", { requestId: "length", dataLength: 42, encodedDataLength: 42 });
    // Answers that cannot have a body: a 204, a 304 (its real status in the extra info, fact 3), a content-length of 0, compressed or not.
    whole.sent("empty", "https://app.test/ping", { type: "Fetch" });
    whole.emit("responseReceived", { requestId: "empty", response: response(204, { mimeType: "", encodedDataLength: 143 }) });
    whole.emit("responseReceivedExtraInfo", { requestId: "revalidated", statusCode: 304 });
    whole.sent("revalidated", "https://app.test/app.css", { type: "Stylesheet" });
    whole.emit("responseReceived", { requestId: "revalidated", response: response(200, { encodedDataLength: 150 }) });
    whole.sent("zero", "https://app.test/zero", { type: "Fetch" });
    whole.emit("responseReceived", { requestId: "zero", response: response(200, { encodedDataLength: 100, headers: { "content-encoding": "gzip", "content-length": "0" } }) });
    const started = Date.now();
    const handed = await whole.recorder.stopStep();
    assert.ok(Date.now() - started < FAR_CAP / 2);
    assert.deepEqual([handed.requetes.map((r) => [r.url, r.statut, r.origine, r.octets_transferes, r.octets_decodes]), handed.ignorees], [[
      ["https://app.test/api", 200, "reseau", 308, 42], ["https://app.test/ping", 204, "reseau", 143, 0],
      ["https://app.test/app.css", 304, "revalidation", 150, 0], ["https://app.test/zero", 200, "reseau", 100, 0],
    ], 0]);

    // Not complete: each holds the step to its cap, then is counted.
    const partial = await scripted({ quietMs: 10, capMs: 50 });
    partial.recorder.startStep();
    partial.sent("short", "https://app.test/short", { type: "Fetch" }); // part of its content-length
    partial.emit("responseReceived", { requestId: "short", response: response(200, { encodedDataLength: 204, headers: { "content-length": "159" } }) });
    partial.emit("dataReceived", { requestId: "short", dataLength: 60, encodedDataLength: 60 });
    // HTTP/2 or HTTP/3 framing counted in the encoded bytes: they reach the content-length before the body is whole.
    partial.sent("framed", "https://app.test/framed", { type: "Fetch" });
    partial.emit("responseReceived", { requestId: "framed", response: response(200, { protocol: "h2", encodedDataLength: 120, headers: { "content-length": "42" } }) });
    partial.emit("dataReceived", { requestId: "framed", dataLength: 30, encodedDataLength: 45 });
    // Compressed, as Chromium 159 sends suivi.js when the page never reads it: all its encoded bytes, and still no loadingFinished.
    partial.sent("gzip", "https://app.test/suivi.js", { type: "Fetch" });
    partial.emit("responseReceived", { requestId: "gzip", response: response(200, { encodedDataLength: 204, headers: { "content-encoding": "gzip", "content-length": "159" } }) });
    partial.emit("dataReceived", { requestId: "gzip", dataLength: 777, encodedDataLength: 159 });
    partial.sent("chunked", "https://app.test/chunked", { type: "Fetch" }); // no content-length: only loadingFinished can end it
    partial.emit("responseReceived", { requestId: "chunked", response: response(200, { encodedDataLength: 204 }) });
    partial.emit("dataReceived", { requestId: "chunked", dataLength: 777, encodedDataLength: 777 });
    partial.sent("odd", "https://app.test/odd", { type: "Fetch" }); // a content-length that is not a plain integer
    partial.emit("responseReceived", { requestId: "odd", response: response(200, { encodedDataLength: 204, headers: { "content-length": "+159" } }) });
    partial.emit("dataReceived", { requestId: "odd", dataLength: 159, encodedDataLength: 159 });
    assert.deepEqual(await partial.recorder.stopStep(), { requetes: [], ignorees: 5 });
  });
  test("a chunked answer that also announces a length is complete only when its loading finished", async () => {
    // Transfer-Encoding overrides Content-Length (RFC 9112): the length says nothing of the body, even a length of 0.
    const { recorder, emit, sent } = await scripted({ quietMs: 10, capMs: 50 });
    recorder.startStep();
    sent("both", "https://app.test/both", { type: "Fetch" });
    emit("responseReceived", { requestId: "both", response: response(200, { encodedDataLength: 204, headers: { "Transfer-Encoding": "chunked", "Content-Length": "42" } }) });
    emit("dataReceived", { requestId: "both", dataLength: 42, encodedDataLength: 42 });
    sent("zero", "https://app.test/zero", { type: "Fetch" });
    emit("responseReceived", { requestId: "zero", response: response(200, { encodedDataLength: 204, headers: { "transfer-encoding": "chunked", "content-length": "0" } }) });
    assert.deepEqual(await recorder.stopStep(), { requetes: [], ignorees: 2 });
  });
  test("an empty or blank content-encoding is no encoding: the field is null, and a body that reached its length is complete", async () => {
    const { recorder, emit, sent } = await scripted({ quietMs: 10, capMs: FAR_CAP });
    recorder.startStep();
    for (const [requestId, encoding] of [["empty", ""], ["blank", "  "]] as const) {
      sent(requestId, `https://app.test/${requestId}`, { type: "Fetch" });
      emit("responseReceived", { requestId, response: response(200, { encodedDataLength: 100, headers: { "Content-Encoding": encoding, "Content-Length": "42" } }) });
      emit("dataReceived", { requestId, dataLength: 42, encodedDataLength: 42 }); // no loadingFinished
    }
    const started = Date.now();
    const { requetes, ignorees } = await recorder.stopStep();
    assert.ok(Date.now() - started < FAR_CAP / 2);
    assert.deepEqual([requetes.map((r) => [r.url, r.encodage, r.octets_decodes]), ignorees], [[["https://app.test/empty", null, 42], ["https://app.test/blank", null, 42]], 0]);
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
    const quiet = await scripted({ quietMs: 10, capMs: FAR_CAP });
    quiet.recorder.startStep();
    quiet.sent("1", "https://app.test/a");
    quiet.emit("responseReceived", { requestId: "1", response: response(200) });
    quiet.emit("loadingFailed", { requestId: "1" });
    const started = Date.now();
    assert.deepEqual(await quiet.recorder.stopStep(), { requetes: [], ignorees: 1 });
    assert.ok(Date.now() - started < FAR_CAP / 2);
    assert.equal(timers(), before);
  });
});
