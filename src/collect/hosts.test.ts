import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { promises as dnsPromises } from "node:dns";
import { lookup } from "node:dns/promises";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { type AddressInfo, type Server, type Socket, createServer as createNetServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createSecureContext, createServer as createTlsServer } from "node:tls";
import { prepare } from "../evidence/types.ts";
import { type HostEvidence, type Resolver, probeHosts, targetsOf } from "./hosts.ts";

const dnsError = (code: string) => Object.assign(new Error(code), { code });
/** A resolver over a table: an array is the answer, a string is the error code. */
const resolver = (table: Record<string, [string[] | string, string[] | string]>): Resolver => {
  const answer = (family: 0 | 1) => async (host: string) => {
    const entry = table[host]?.[family] ?? "ENOTFOUND";
    if (typeof entry === "string") throw dnsError(entry);
    return entry;
  };
  return { resolve4: answer(0), resolve6: answer(1) };
};
const dns = (hote: string, litteral: boolean, adresses_ipv4: number, adresses_ipv6: number) => ({ type: "hote.dns", charge: { hote, litteral, adresses_ipv4, adresses_ipv6 } });

test("IP literals are not looked up", async () => {
  assert.deepEqual(await probeHosts(["http://127.0.0.1:8787/a", "http://[::1]:8787/b", "http://127.0.0.1:8787/c"], { resolver: resolver({}) }),
    [dns("127.0.0.1", true, 1, 0), dns("[::1]", true, 0, 1)]);
});
test("names: A and AAAA records are counted, each host once", async () => {
  const table = resolver({ "app.test": [["192.0.2.1"], ["2001:db8::1", "2001:db8::2"]], "cdn.test": [["192.0.2.2"], "ENODATA"], "v6.test": ["ENODATA", ["2001:db8::3"]] });
  assert.deepEqual(await probeHosts(["http://cdn.test/x", "http://app.test/a", "http://v6.test/", "http://app.test/b"], { resolver: table }),
    [dns("app.test", false, 1, 2), dns("cdn.test", false, 1, 0), dns("v6.test", false, 0, 1)]);
});
test("a name the DNS does not know fails the probe instead of passing for IPv4-only", async () => {
  await assert.rejects(probeHosts(["http://intranet.test/"], { resolver: resolver({}) }), /intranet\.test: not found in DNS/);
});
test("any other DNS error fails the probe", async () => {
  await assert.rejects(probeHosts(["http://app.test/"], { resolver: resolver({ "app.test": ["ESERVFAIL", ["2001:db8::1"]] }) }), /app\.test.*ESERVFAIL/);
});
test("nothing to probe", async () => assert.deepEqual(await probeHosts([]), []));

let servers: Server[] = [];
const listen = (server: Server) => new Promise<number>((resolve) => server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port)));
let tls12 = 0, tls13 = 0, plain = 0, closed = 0;
let directory: string | undefined; // holds a private key: removed in after
let credentials: { key: Buffer; cert: Buffer };
before(async () => {
  directory = mkdtempSync(join(tmpdir(), "constat-tls-"));
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", join(directory, "key.pem"), "-out", join(directory, "cert.pem"), "-days", "2", "-subj", "/CN=localhost"], { stdio: "ignore" });
  credentials = { key: readFileSync(join(directory, "key.pem")), cert: readFileSync(join(directory, "cert.pem")) };
  const gone = createHttpServer();
  servers = [createTlsServer({ ...credentials, maxVersion: "TLSv1.2" }), createTlsServer(credentials), createHttpServer()];
  [tls12, tls13, plain] = await Promise.all(servers.map(listen)) as [number, number, number];
  closed = await listen(gone);
  await new Promise((resolve) => gone.close(resolve));
});
after(() => {
  for (const server of servers) server.close();
  if (directory !== undefined) rmSync(directory, { recursive: true, force: true });
});

test("the negotiated TLS version of each https origin, without checking the certificate", async () => {
  const evidence = await probeHosts([`https://127.0.0.1:${tls12}/a`, `https://127.0.0.1:${tls13}/b`, `https://127.0.0.1:${tls13}/c`, `http://127.0.0.1:${plain}/`]);
  const versions = evidence.filter((e) => e.type === "hote.tls").map((e) => [e.charge.hote, e.charge.port, e.charge.protocole]);
  assert.deepEqual(versions, [["127.0.0.1", tls12, "TLSv1.2"], ["127.0.0.1", tls13, "TLSv1.3"]].sort((a, b) => (a[1] as number) - (b[1] as number)));
  assert.equal(evidence.filter((e) => e.type === "hote.dns").length, 1);
});
test("a handshake that fails names the origin", async () => {
  await assert.rejects(probeHosts([`https://127.0.0.1:${closed}/`]), new RegExp(`127\\.0\\.0\\.1:${closed}.*ECONNREFUSED`));
  await assert.rejects(probeHosts([`https://127.0.0.1:${plain}/`]), new RegExp(`127\\.0\\.0\\.1:${plain}`));
});

// What the brief states without testing it, and the decisions that complete it.

/** The kernel takes every evidence the way the collector hands it, and changes nothing. */
function acceptedByKernel(evidence: HostEvidence[]) {
  const charges = evidence.map(({ type, charge }) => prepare({ type, charge, perimetre: { niveau: "service" }, coord: { profil: "chromium-froid", passe: "mesure", iteration: null, seq: 1 } }, () => "t").charge);
  assert.deepEqual(charges, evidence.map((e) => e.charge));
  return evidence;
}
const protocols = (evidence: HostEvidence[]) => evidence.filter((e) => e.type === "hote.tls").map((e) => e.charge.protocole).sort();

test("every evidence is accepted by the kernel: literals, names, TLS 1.2 and 1.3", async () => {
  const table = resolver({ "app.test": [["192.0.2.1"], ["2001:db8::1"]] });
  const evidence = await probeHosts(["http://[::1]:1/", "http://app.test/", `https://127.0.0.1:${tls12}/`, `https://127.0.0.1:${tls13}/`], { resolver: table });
  assert.deepEqual(evidence.map((e) => e.type), ["hote.dns", "hote.dns", "hote.dns", "hote.tls", "hote.tls"]);
  assert.deepEqual(protocols(acceptedByKernel(evidence)), ["TLSv1.2", "TLSv1.3"]);
});
test("ENOTFOUND on one side only is zero addresses there", async () => {
  assert.deepEqual(await probeHosts(["http://half.test/"], { resolver: resolver({ "half.test": [["192.0.2.9"], "ENOTFOUND"] }) }), [dns("half.test", false, 1, 0)]);
});
test("no address on either side fails the probe, whichever way the DNS says it", async () => {
  await assert.rejects(probeHosts(["http://a.test/"], { resolver: resolver({ "a.test": ["ENODATA", "ENODATA"] }) }), /a\.test: not found in DNS/);
  await assert.rejects(probeHosts(["http://b.test/"], { resolver: resolver({ "b.test": [[], []] }) }), /b\.test: not found in DNS/);
});
test("the host is the hostname of the URL, as URL gives it", async () => {
  const urls = ["http://App.TEST/a", "http://app.test/b", "http://app.test./c", "http://bücher.test/"];
  const asked: string[] = [];
  const spy: Resolver = { resolve4: async (host) => { asked.push(host); return ["192.0.2.1"]; }, resolve6: async () => [] };
  const evidence = await probeHosts(urls, { resolver: spy });
  const hostnames = ["app.test", "app.test.", "xn--bcher-kva.test"];
  assert.deepEqual(hostnames, [...new Set(urls.map((url) => new URL(url).hostname))].sort());
  assert.deepEqual(evidence.map((e) => e.charge.hote), hostnames);
  assert.deepEqual(asked.sort(), hostnames);
  acceptedByKernel(evidence);
});
test("hosts come out in code unit order, not in the order of a locale", async () => {
  const sorted = await probeHosts(["http://b.test/", "http://[::1]/", "http://10.0.0.2/", "http://127.0.0.1/", "http://2.0.0.1/"], { resolver: resolver({ "b.test": [["192.0.2.1"], "ENODATA"] }) });
  assert.deepEqual(sorted.map((e) => e.charge.hote), ["10.0.0.2", "127.0.0.1", "2.0.0.1", "[::1]", "b.test"]);
});

test("a URL that is not http(s), or does not parse, fails the probe without being quoted", async () => {
  const secret = /hunter2|secret|token|john/;
  for (const url of ["ftp://user:hunter2@secret.test/path?token=abc", "john.doe:secret", "not a url secret-token"]) {
    // The bad URL comes last: it fails before any probe starts, even though a good one precedes it.
    const error = await probeHosts(["http://app.test/", url], { resolver: resolver({}) }).then(() => undefined, (rejection: unknown) => rejection);
    assert.ok(error instanceof Error);
    assert.match(error.message, /^urls\[1\]: not an http\(s\) URL$/);
    assert.doesNotMatch(error.message, secret);
    assert.equal(error.cause, undefined);
    assert.equal("input" in error, false);
  }
});

/** Resolves once every connection `server` accepts from now on has closed, which only happens when the client side destroyed its socket (a socket that is read, so that the server sees the client leave). */
function watch(server: Server) {
  const sockets: Promise<void>[] = [];
  const onConnection = (socket: Socket) => sockets.push(new Promise((resolve) => socket.once("close", () => resolve())));
  server.on("connection", onConnection);
  return async () => {
    server.off("connection", onConnection);
    assert.ok(sockets.length > 0, "the probe never reached the server");
    await Promise.all(sockets);
  };
}
const timers = () => process.getActiveResourcesInfo().filter((resource) => resource === "Timeout").length;
const OWN_TIMEOUT = { timeout: 30_000 }; // a socket the probe left open would hang here, not for ever; generous for a slow machine

test("on success the socket is destroyed and no timer stays pending", OWN_TIMEOUT, async () => {
  const closedAll = watch(servers[1] as Server);
  const timersBefore = timers();
  await probeHosts([`https://127.0.0.1:${tls13}/`], { timeoutMs: 600_000 });
  assert.ok(timers() <= timersBefore, "a timer is still pending");
  await closedAll();
});
test("on a failed handshake the socket is destroyed and no timer stays pending", OWN_TIMEOUT, async () => {
  const garbage = createNetServer((socket) => { socket.resume(); socket.write("HTTP/1.1 400 Bad Request\r\n\r\n"); }); // answers, and keeps the connection open
  servers.push(garbage);
  const port = await listen(garbage);
  const closedAll = watch(garbage);
  const timersBefore = timers();
  await assert.rejects(probeHosts([`https://127.0.0.1:${port}/`], { timeoutMs: 600_000 }), new RegExp(`^Error: 127\\.0\\.0\\.1:${port}: \\w+$`));
  assert.ok(timers() <= timersBefore, "a timer is still pending");
  await closedAll();
});
test("a TLS handshake that never answers times out, and leaves nothing behind", OWN_TIMEOUT, async () => {
  const silent = createNetServer((socket) => { socket.resume(); }); // accepts the connection, says nothing
  servers.push(silent);
  const port = await listen(silent);
  const closedAll = watch(silent);
  const timersBefore = timers();
  await assert.rejects(probeHosts([`https://127.0.0.1:${port}/`], { timeoutMs: 200 }), new RegExp(`^Error: 127\\.0\\.0\\.1:${port}: ETIMEDOUT$`));
  assert.ok(timers() <= timersBefore, "a timer is still pending");
  await closedAll();
});
test("every probe settles before the first failure in order is thrown", OWN_TIMEOUT, async () => {
  const silent = createNetServer((socket) => { socket.resume(); });
  servers.push(silent);
  const port = await listen(silent);
  const closedAll = watch(silent);
  // The refused origin fails at once and the silent one only at the time-out. The lower port is the first in order, whichever fails first.
  const [lower, code] = closed < port ? [closed, "ECONNREFUSED"] : [port, "ETIMEDOUT"];
  const started = Date.now();
  await assert.rejects(probeHosts([`https://127.0.0.1:${closed}/`, `https://127.0.0.1:${port}/`], { timeoutMs: 300 }), new RegExp(`^Error: 127\\.0\\.0\\.1:${lower}: ${code}$`));
  assert.ok(Date.now() - started >= 250, "rejected before the silent origin had settled");
  await closedAll();
});

/** A TLS server that records the server names the clients send (none is recorded when a client sends none). */
async function listenRecordingNames(names: string[]) {
  const context = createSecureContext(credentials);
  const server = createTlsServer({ ...credentials, SNICallback: (name, callback) => { names.push(name); callback(null, context); } });
  servers.push(server);
  return listen(server);
}
test("the server name is sent for a name and left out for an IP literal", OWN_TIMEOUT, async () => {
  const names: string[] = [];
  const port = await listenRecordingNames(names);
  await probeHosts([`https://localhost:${port}/`], { resolver: resolver({ localhost: [["127.0.0.1"], "ENODATA"] }) });
  await probeHosts([`https://127.0.0.1:${port}/`]);
  assert.deepEqual(names, ["localhost"]);
});
test("an https origin on an IPv6 literal is reached without its brackets, and kept with them", OWN_TIMEOUT, async (t) => {
  const server = createTlsServer(credentials);
  servers.push(server);
  const port = await new Promise<number>((resolve, reject) => { server.once("error", reject); server.listen(0, "::1", () => resolve((server.address() as AddressInfo).port)); })
    .catch((error: NodeJS.ErrnoException) => { if (error.code === "EADDRNOTAVAIL" || error.code === "EAFNOSUPPORT") return undefined; throw error; });
  if (port === undefined) return t.skip("no IPv6 loopback on this machine");
  const evidence = acceptedByKernel(await probeHosts([`https://[::1]:${port}/`]));
  assert.deepEqual(evidence, [dns("[::1]", true, 0, 1), { type: "hote.tls", charge: { hote: "[::1]", port, protocole: "TLSv1.3" } }]);
});

// Fix round 1.

test("both lookups of a host settle before its result is decided, and the A failure is reported first", OWN_TIMEOUT, async () => {
  for (const slow of ["resolve4", "resolve6"] as const) {
    let slowEnded = false;
    const failing = (family: "resolve4" | "resolve6", code: string): Resolver[typeof family] => async () => {
      await delay(family === slow ? 60 : 0);
      if (family === slow) slowEnded = true;
      throw dnsError(code);
    };
    const both: Resolver = { resolve4: failing("resolve4", "ESERVFAIL"), resolve6: failing("resolve6", "ECONNREFUSED") };
    await assert.rejects(probeHosts(["http://a.test/"], { resolver: both }), /^Error: a\.test: ESERVFAIL$/, `${slow} slow`);
    assert.equal(slowEnded, true, `${slow} is slow: a lookup is still running behind the failure`);
  }
});

test("what is probed: hosts by code unit, origins by host then by port as a number, http origins not at all", () => {
  const urls = ["https://b.test:443/", "https://a.test:10/", "https://b.test:9/", "http://c.test:1/", "https://a.test:9/", "https://a.test/x", "https://b.test:10/", "https://a.test:443/y"];
  assert.deepEqual(targetsOf(urls), {
    hosts: ["a.test", "b.test", "c.test"],
    origins: [["a.test", 9], ["a.test", 10], ["a.test", 443], ["b.test", 9], ["b.test", 10], ["b.test", 443]].map(([hote, port]) => ({ hote, port })),
  });
});
test("the hote.tls evidence come out by host, then by port", OWN_TIMEOUT, async () => {
  const [low, high] = [tls12, tls13].sort((a, b) => a - b) as [number, number];
  const evidence = await probeHosts([`https://localhost:${low}/`, `https://127.0.0.1:${high}/`, `https://127.0.0.1:${low}/`], { resolver: resolver({ localhost: [["127.0.0.1"], "ENODATA"] }) });
  assert.deepEqual(evidence.filter((e) => e.type === "hote.tls").map((e) => [e.charge.hote, e.charge.port]), [["127.0.0.1", low], ["127.0.0.1", high], ["localhost", low]]);
});

test("a host the kernel would refuse fails the probe before any lookup", async () => {
  for (const host of ["a$b.test", "a+b.test"]) {
    assert.deepEqual([new URL(`http://${host}/`).hostname], [host]); // a valid URL: URL does not refuse it
    const asked: string[] = [];
    const spy: Resolver = { resolve4: async (name) => { asked.push(name); return ["192.0.2.1"]; }, resolve6: async () => [] };
    await assert.rejects(probeHosts(["http://app.test/", `http://${host}/`], { resolver: spy }), new RegExp(`^Error: ${host.replace(/[$+.]/g, "\\$&")}: not a host name the kernel accepts$`));
    assert.deepEqual(asked, [], "a host was looked up before the others were checked");
  }
});

test("a DNS lookup is bounded by timeoutMs, and its timer is cleared whatever the way out", OWN_TIMEOUT, async () => {
  const never: Resolver = { resolve4: () => new Promise(() => {}), resolve6: async () => ["2001:db8::1"] }; // holds no handle: the process can end
  const timersBefore = timers();
  await assert.rejects(probeHosts(["http://a.test/"], { resolver: never, timeoutMs: 100 }), /^Error: a\.test: ETIMEDOUT$/);
  assert.ok(timers() <= timersBefore, "a timer is pending after a time-out");
  await probeHosts(["http://a.test/"], { resolver: resolver({ "a.test": [["192.0.2.1"], "ENODATA"] }), timeoutMs: 600_000 });
  assert.ok(timers() <= timersBefore, "a timer is pending after an answer");
  await assert.rejects(probeHosts(["http://a.test/"], { resolver: resolver({ "a.test": ["ESERVFAIL", "ENODATA"] }), timeoutMs: 600_000 }), /^Error: a\.test: ESERVFAIL$/);
  assert.ok(timers() <= timersBefore, "a timer is pending after an error");
});

// Carried from the review of Task 4: a lookup abandoned at its time-out kept the process alive until the resolver library gave up.

test("the probe's own resolver is cancelled when the probe ends, on success and on failure", async (t) => {
  const cancel = t.mock.method(dnsPromises.Resolver.prototype, "cancel");
  await probeHosts(["http://127.0.0.1/"]);
  assert.equal(cancel.mock.callCount(), 1);
  await assert.rejects(probeHosts(["ftp://127.0.0.1/"]), /^Error: urls\[0\]: not an http\(s\) URL$/);
  assert.equal(cancel.mock.callCount(), 2);
});
test("an injected resolver that can be cancelled is cancelled once its lookups have settled, whatever the way out", OWN_TIMEOUT, async () => {
  const events: string[] = [];
  const cancellable = (resolve4: Resolver["resolve4"]): Resolver => ({ resolve4, resolve6: async () => [], cancel: () => events.push("cancel") });
  await probeHosts(["http://a.test/"], { resolver: cancellable(async () => { events.push("answer"); return ["192.0.2.1"]; }) });
  await assert.rejects(probeHosts(["http://a.test/"], { resolver: cancellable(async () => { events.push("error"); throw dnsError("ESERVFAIL"); }) }), /ESERVFAIL/);
  await assert.rejects(probeHosts(["http://a.test/"], { resolver: cancellable(() => { events.push("never"); return new Promise(() => {}); }), timeoutMs: 100 }), /ETIMEDOUT/);
  assert.deepEqual(events, ["answer", "cancel", "error", "cancel", "never", "cancel"]);
});

test("the server name has no trailing dot, and the host of the evidence keeps it", OWN_TIMEOUT, async (t) => {
  if (await lookup("localhost.").then(() => false, () => true)) return t.skip("this machine does not resolve a name with a trailing dot");
  const names: string[] = [];
  const port = await listenRecordingNames(names);
  const evidence = await probeHosts([`https://localhost.:${port}/`], { resolver: resolver({ "localhost.": [["127.0.0.1"], "ENODATA"] }) });
  assert.deepEqual(names, ["localhost"]);
  assert.deepEqual(evidence.map((e) => [e.type, e.charge.hote]), [["hote.dns", "localhost."], ["hote.tls", "localhost."]]);
});
