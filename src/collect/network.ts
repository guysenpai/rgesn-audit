// The network recorder: listens to one page over CDP and hands the requests of each step, raw, to its caller, which gives them to the
// kernel. It writes nothing and prints nothing: a URL, a header or an error text may hold personal data.
import type { Page } from "playwright";
import { evidenceType } from "../evidence/types.ts";
import type { EvidenceType } from "../evidence/types.ts";

/** The charge of a reseau.requete before masking: every field of the type except url_jetons. */
export type RawRequest = Record<string, unknown>;
export type NetworkRecorder = {
  startStep(): void;
  stopStep(): Promise<{ requetes: RawRequest[]; ignorees: number }>; // waits for the network to be quiet (T17)
};

/** The values of type_ressource, read from the type. A type without its list is a broken registry, not "Other" for every request. */
export function resourceTypes(type: EvidenceType): readonly string[] {
  const valeurs = type.champs.type_ressource?.valeurs;
  if (valeurs === undefined) throw new Error(`${type.type}: type_ressource has no list of values`);
  return valeurs;
}
const RESOURCE_TYPES = resourceTypes(evidenceType("reseau.requete"));

/** The part of a CDP Network.Response that the charge reads. */
type CdpResponse = { status: number; headers: Record<string, string>; mimeType: string; protocol?: string; fromDiskCache?: boolean; encodedDataLength: number };

/** One hop of a request of the open step, as its events arrive. */
type Hop = {
  methode: string; url: string; type_ressource: string;
  // Every responseReceivedExtraInfo status of its requestId, in arrival order (a redirect's hops share the id), and the index of its own.
  statuses: number[]; statusIndex: number;
  response?: CdpResponse; servedFromCache: boolean; decoded: number; received: number; // received: dataReceived.encodedDataLength, summed
  end?: "finished" | "failed"; transferred: number;
  redirect?: RawRequest; // a hop that ended in a redirect, whose charge comes from the redirect response
};

const headerOf = (headers: Record<string, string>, name: string) => Object.entries(headers).find(([key]) => key.toLowerCase() === name)?.[1];
/** The content-encoding, lower-cased; null when the header is missing, empty or blank, which is no encoding. */
const encodingOf = (headers: Record<string, string>) => {
  const encoding = headerOf(headers, "content-encoding");
  return encoding === undefined || encoding.trim() === "" ? null : encoding.toLowerCase();
};
// The response says 200 for a revalidation on a new page; the extra info has the 304 (fact 3).
const statusOf = (hop: Hop, response: CdpResponse) => hop.statuses[hop.statusIndex] ?? response.status;

function charge(hop: Hop, response: CdpResponse, statut: number, origine: string, transferred: number, decoded: number): RawRequest {
  return {
    methode: hop.methode, url: hop.url, type_ressource: hop.type_ressource, statut,
    protocole: response.protocol?.toLowerCase() ?? "inconnu",
    type_mime: response.mimeType.toLowerCase() || null,
    encodage: encodingOf(response.headers),
    origine, octets_transferes: Math.round(transferred), octets_decodes: decoded, entetes: response.headers,
  };
}

/** The same rule for a redirect response and any other. */
const origineOf = (statut: number, servedFromCache: boolean, response: CdpResponse) =>
  (statut === 304 ? "revalidation" : servedFromCache || response.fromDiskCache ? "cache" : "reseau");

/**
 * Evidence never carries partial sizes, and Chromium does not say when a page abandons a body. So a hop is complete when its loading
 * finished, or when it has its response and either cannot have a body (204, 304, content-length 0) or has no content-encoding and has
 * received, decoded, the bytes its content-length announces. Only an uncompressed body is its own decoded bytes on every protocol: the
 * encoded counts may include HTTP/2 or HTTP/3 framing. A hop that is neither complete nor failed holds its step open, up to the cap.
 */
function isComplete(hop: Hop): boolean {
  if (hop.end !== undefined) return hop.end === "finished";
  if (!hop.response) return false;
  const statut = statusOf(hop, hop.response);
  // A chunked body ignores its content-length (RFC 9112), whatever it says.
  const length = headerOf(hop.response.headers, "transfer-encoding") === undefined ? headerOf(hop.response.headers, "content-length") : undefined;
  const declared = length !== undefined && /^\d+$/.test(length) ? Number(length) : undefined;
  if (statut === 204 || statut === 304 || declared === 0) return true;
  return declared !== undefined && encodingOf(hop.response.headers) === null && hop.decoded >= declared;
}

/** The charge of a complete hop that got its response; undefined for any other, which the step counts in ignorees. */
function chargeOf(hop: Hop): RawRequest | undefined {
  if (hop.redirect) return hop.redirect;
  if (!isComplete(hop) || !hop.response) return undefined;
  const statut = statusOf(hop, hop.response);
  const origine = origineOf(statut, hop.servedFromCache, hop.response);
  // Complete before loadingFinished: headers then body, the sum loadingFinished reports (observed on Chromium 159); none from the cache.
  const transferred = hop.end === "finished" ? hop.transferred : origine === "cache" ? 0 : hop.response.encodedDataLength + hop.received;
  return charge(hop, hop.response, statut, origine, transferred, hop.decoded);
}

export async function attachNetwork(page: Page, { quietMs = 500, capMs = 10_000 } = {}): Promise<NetworkRecorder> {
  const session = await page.context().newCDPSession(page);
  let lastEvent = 0;
  let closed = false;
  let step: Map<string, Hop> | undefined; // the hop in flight of each requestId of the open step
  let hops: Hop[] = []; // every hop of the open step, in the order they started
  // An extra info may come before its requestWillBeSent or after its loadingFinished, so the statuses are kept by requestId apart from
  // the hops, until the step ends.
  const statuses = new Map<string, number[]>();
  const statusesOf = (requestId: string) => {
    let list = statuses.get(requestId);
    if (list === undefined) statuses.set(requestId, (list = []));
    return list;
  };

  session.on("event", ({ method }) => { if (method.startsWith("Network.")) lastEvent = Date.now(); });
  session.on("close", () => { closed = true; });
  session.on("Network.requestWillBeSent", (event) => {
    if (step === undefined) return; // outside a step: dropped
    const previous = step.get(event.requestId);
    const redirect = event.redirectResponse;
    if (redirect) {
      if (previous === undefined) return; // a later hop of a request that started outside this step
      previous.end = "finished";
      previous.redirect = charge(previous, redirect, redirect.status, origineOf(redirect.status, previous.servedFromCache, redirect), redirect.encodedDataLength, 0);
      step.delete(event.requestId);
    }
    if (!/^https?:/i.test(event.request.url)) return; // data:, blob:…: not a network request
    const hop: Hop = {
      methode: event.request.method, url: event.request.url,
      type_ressource: event.type !== undefined && RESOURCE_TYPES.includes(event.type) ? event.type : "Other",
      statuses: statusesOf(event.requestId), statusIndex: previous ? previous.statusIndex + (event.redirectHasExtraInfo ? 1 : 0) : 0,
      servedFromCache: false, decoded: 0, received: 0, transferred: 0,
    };
    step.set(event.requestId, hop);
    hops.push(hop);
  });
  session.on("Network.responseReceivedExtraInfo", (event) => { statusesOf(event.requestId).push(event.statusCode); });
  session.on("Network.requestServedFromCache", (event) => { const hop = step?.get(event.requestId); if (hop) hop.servedFromCache = true; });
  session.on("Network.responseReceived", (event) => { const hop = step?.get(event.requestId); if (hop) hop.response = event.response; });
  session.on("Network.dataReceived", (event) => {
    const hop = step?.get(event.requestId);
    if (hop) {
      hop.decoded += event.dataLength;
      hop.received += event.encodedDataLength;
    }
  });
  session.on("Network.loadingFinished", (event) => {
    const hop = step?.get(event.requestId);
    if (hop) {
      hop.end = "finished";
      hop.transferred = event.encodedDataLength;
    }
  });
  session.on("Network.loadingFailed", (event) => { const hop = step?.get(event.requestId); if (hop) hop.end = "failed"; });
  await session.send("Network.enable");

  return {
    startStep() {
      step = new Map();
      hops = [];
    },
    stopStep() {
      const stopped = Date.now();
      const current = hops;
      return new Promise((resolve) => {
        // One timer at a time, and none once resolved.
        const check = () => {
          const now = Date.now();
          const waiting = current.some((hop) => hop.end !== "failed" && !isComplete(hop));
          const quietAt = Math.max(lastEvent, stopped) + quietMs; // quiet counts from the call, so a request the step's action just sent can still show up
          if (closed || now >= stopped + capMs || (!waiting && now >= quietAt)) {
            step = undefined;
            statuses.clear();
            const requetes = current.map(chargeOf).filter((request) => request !== undefined);
            return resolve({ requetes, ignorees: current.length - requetes.length });
          }
          setTimeout(check, Math.min(waiting ? quietMs : quietAt - now, stopped + capMs - now));
        };
        check();
      });
    },
  };
}
