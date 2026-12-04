// The host collector: from the URLs seen in a run, counts the DNS records of each host and reads the TLS version each https origin
// negotiates (T20). It writes nothing and prints nothing: an error names a host (and a port) and an error code, never a URL.
import { promises as dnsPromises } from "node:dns";
import { isIP } from "node:net";
import { connect } from "node:tls";
import { originOf } from "../checks/network.ts";
import { asHost } from "../evidence/types.ts";

export type HostEvidence = { type: "hote.dns" | "hote.tls"; charge: Record<string, unknown> };
export type Resolver = { resolve4(host: string): Promise<string[]>; resolve6(host: string): Promise<string[]>; cancel?(): void };

/** The code of an error, which is all an error message here says about it: an error text may quote a host, an address or a URL. */
const codeOf = (error: unknown) => (error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : "unknown");

/** An IPv6 literal without its brackets, the way sockets and net.isIP want it. The host itself keeps them: it is the key the checks look evidence up by. */
const unbracketed = (host: string) => host.replace(/^\[(.*)\]$/, "$1");

const byCodeUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0); // not localeCompare: the order must not depend on a locale

type Origin = { hote: string; port: number };

const timedOut = () => Object.assign(new Error("timed out"), { code: "ETIMEDOUT" });

/** The result of `work`, or an ETIMEDOUT error once timeoutMs has passed. The timer is cleared whichever comes first; `work` itself is abandoned, not stopped. */
export function within<T>(timeoutMs: number, work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(timedOut()), timeoutMs); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** Every distinct host, and every distinct https origin, of the URLs, in order. Validates them all before anything is probed. */
export function targetsOf(urls: readonly string[]): { hosts: string[]; origins: Origin[] } {
  const hosts = new Set<string>();
  const origins = new Map<string, Origin>();
  urls.forEach((url, index) => {
    // originOf's own errors quote the scheme, and URL's carries the input: the message here says only which URL.
    const origin = (() => { try { return originOf(url); } catch { throw new Error(`urls[${index}]: not an http(s) URL`); } })();
    // The kernel stores a host only in its own class: refuse the others here, before any lookup, rather than hand it evidence it throws on.
    if (asHost(origin.hote) !== origin.hote) throw new Error(`${origin.hote}: not a host name the kernel accepts`);
    hosts.add(origin.hote);
    if (origin.scheme === "https") origins.set(`${origin.hote}:${origin.port}`, { hote: origin.hote, port: origin.port });
  });
  return { hosts: [...hosts].sort(byCodeUnit), origins: [...origins.values()].sort((a, b) => byCodeUnit(a.hote, b.hote) || a.port - b.port) };
}

async function dnsEvidence(host: string, resolver: Resolver, timeoutMs: number): Promise<HostEvidence> {
  const family = isIP(unbracketed(host));
  if (family !== 0) return { type: "hote.dns", charge: { hote: host, litteral: true, adresses_ipv4: family === 4 ? 1 : 0, adresses_ipv6: family === 6 ? 1 : 0 } };
  const count = async (lookup: () => Promise<string[]>) => {
    try {
      return (await within(timeoutMs, lookup())).length;
    } catch (error) {
      const code = codeOf(error);
      if (code === "ENODATA" || code === "ENOTFOUND") return 0; // no record of that kind
      throw new Error(`${host}: ${code}`);
    }
  };
  const a = count(() => resolver.resolve4(host));
  const aaaa = count(() => resolver.resolve6(host));
  await allOrFirstFailure([a, aaaa]); // both settled, and the A failure first, whatever the timings
  const [adresses_ipv4, adresses_ipv6] = [await a, await aaaa];
  if (adresses_ipv4 + adresses_ipv6 === 0) throw new Error(`${host}: not found in DNS`); // IPv4-only would be a finding, a name nobody knows is not
  return { type: "hote.dns", charge: { hote: host, litteral: false, adresses_ipv4, adresses_ipv6 } };
}

function tlsEvidence({ hote, port }: Origin, timeoutMs: number): Promise<HostEvidence> {
  return new Promise((resolve, reject) => {
    const address = unbracketed(hote);
    // The server name has no trailing dot (RFC 6066), as a browser sends it; the host, in the evidence and in the messages, keeps it.
    // rejectUnauthorized is off: the probe only reads the version negotiated and sends nothing (T20). It is the one place a certificate is not checked.
    const socket = connect({ host: address, port, ...(isIP(address) === 0 ? { servername: hote.replace(/\.$/, "") } : {}), rejectUnauthorized: false });
    const timer = setTimeout(() => socket.destroy(timedOut()), timeoutMs);
    // The timer is cleared and the socket destroyed before the promise settles, whatever the way out: nothing outlives the probe.
    const end = () => { clearTimeout(timer); socket.destroy(); };
    socket.on("error", (error) => { end(); reject(new Error(`${hote}:${port}: ${codeOf(error)}`)); }); // on, not once: an error after the first would be thrown uncaught
    socket.once("secureConnect", () => {
      const protocole = socket.getProtocol();
      end();
      resolve({ type: "hote.tls", charge: { hote, port, protocole } });
    });
  });
}

/**
 * Every task has settled, by its own end or by its time-out, when the first failure in order is thrown: none is awaited for ever or left
 * running behind a failure (a lookup abandoned at its time-out runs until the probe cancels its resolver), and which error is thrown is not a race.
 */
async function allOrFirstFailure<T>(tasks: Promise<T>[]): Promise<T[]> {
  return (await Promise.allSettled(tasks)).map((outcome) => {
    if (outcome.status === "rejected") throw outcome.reason;
    return outcome.value;
  });
}

/**
 * Rejects when one host cannot be probed: half a picture would pass for a full one. `timeoutMs` bounds each DNS lookup and each TLS
 * handshake; the lookups run together, then the handshakes together, so a probe takes at worst about twice `timeoutMs`.
 */
export async function probeHosts(urls: readonly string[], options: { resolver?: Resolver; timeoutMs?: number } = {}): Promise<HostEvidence[]> {
  const { resolver = new dnsPromises.Resolver(), timeoutMs = 10_000 } = options;
  try {
    const { hosts, origins } = targetsOf(urls);
    const dns = await allOrFirstFailure(hosts.map((host) => dnsEvidence(host, resolver, timeoutMs)));
    const tls = await allOrFirstFailure(origins.map((origin) => tlsEvidence(origin, timeoutMs)));
    return [...dns, ...tls];
  } finally {
    // A lookup abandoned at its time-out would keep the process alive until the resolver library gives up (12 to 22 s measured).
    resolver.cancel?.();
  }
}
