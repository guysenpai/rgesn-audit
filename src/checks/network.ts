// What the checks share: urls, hosts, text types, the typed reads of requests and host evidence, and the conclusion they draw.
import type { CheckOutcome, Motif } from "../engine/types.ts";
import type { Configuration, Evidence } from "../evidence/records.ts";

/** "app.test", "127.0.0.1", "[::1]": the hostname as URL gives it, which is how hotes_controles writes a host. */
export const hostOf = (url: string): string => new URL(url).hostname;

export function originOf(url: string): { scheme: "http" | "https"; hote: string; port: number } {
  const { protocol, hostname, port } = new URL(url);
  if (protocol !== "http:" && protocol !== "https:") throw new Error(`not an http(s) URL: ${protocol}`);
  const scheme = protocol === "https:" ? "https" : "http";
  // URL leaves the port empty when it is the default one.
  return { scheme, hote: hostname, port: port === "" ? (scheme === "https" ? 443 : 80) : Number(port) };
}

export const isControlled = (url: string, configuration: Configuration): boolean => configuration.hotes_controles.includes(hostOf(url));

const TEXT = /^(text\/.+|application\/(javascript|x-javascript|json|xml)|.+\+(json|xml))$/; // image/svg+xml is a +xml
export const isText = (mime: string | null): boolean => mime !== null && TEXT.test(mime);

export function resourceOf({ id, perimetre }: Evidence): string {
  if (perimetre.niveau !== "ressource") throw new Error(`${id}: not an evidence of niveau ressource`);
  return perimetre.ressource;
}

type RequestFields = { url: string; type_ressource: string; type_mime: string | null; encodage: string | null; origine: string; octets_decodes: number };

/** The fields the checks read, typed. The kernel checked them on the way in; a set read back is not checked field by field. */
export function requestOf({ id, charge }: Evidence): RequestFields {
  const { url, type_ressource, type_mime, encodage, origine, octets_decodes } = charge;
  const textOrNull = (value: unknown): value is string | null => value === null || typeof value === "string";
  if (typeof url !== "string" || typeof type_ressource !== "string" || !textOrNull(type_mime) || !textOrNull(encodage) || typeof origine !== "string" || typeof octets_decodes !== "number") {
    throw new Error(`${id}: not a reseau.requete charge`);
  }
  return { url, type_ressource, type_mime, encodage, origine, octets_decodes };
}

/** The evidence of that type, among those a check was handed: the engine hands over what the check reads, and a check that reads several types sorts them. */
export const ofType = (preuves: readonly Evidence[], type: string): Evidence[] => preuves.filter((evidence) => evidence.type === type);

type DnsFields = { hote: string; adresses_ipv6: number };
type TlsFields = { hote: string; port: number; protocole: string };

export function dnsOf({ id, charge }: Evidence): DnsFields {
  const { hote, adresses_ipv6 } = charge;
  if (typeof hote !== "string" || typeof adresses_ipv6 !== "number") throw new Error(`${id}: not a hote.dns charge`);
  return { hote, adresses_ipv6 };
}

export function tlsOf({ id, charge }: Evidence): TlsFields {
  const { hote, port, protocole } = charge;
  if (typeof hote !== "string" || typeof port !== "number" || typeof protocole !== "string") throw new Error(`${id}: not a hote.tls charge`);
  return { hote, port, protocole };
}

/** A host evidence with its fields read. */
export type Proof<Fields> = Fields & { evidence: Evidence };

// The hote relevé was ok, so there is one evidence about the host at least; none is a defect of the set, not a finding.
function proofsOf<Fields extends object>(preuves: readonly Evidence[], type: string, about: string, read: (evidence: Evidence) => Fields, isAbout: (fields: Fields) => boolean): Proof<Fields>[] {
  const found = ofType(preuves, type).map((evidence) => ({ ...read(evidence), evidence })).filter(isAbout);
  if (found.length === 0) throw new Error(`no ${type} evidence for ${about}`);
  return found;
}

/** Every hote.dns evidence about that host. */
export const dnsProofsOf = (preuves: readonly Evidence[], hote: string): Proof<DnsFields>[] => proofsOf(preuves, "hote.dns", hote, dnsOf, (dns) => dns.hote === hote);

/** Every hote.tls evidence about that host and that port. */
export const tlsProofsOf = (preuves: readonly Evidence[], hote: string, port: number): Proof<TlsFields>[] =>
  proofsOf(preuves, "hote.tls", `${hote}:${port}`, tlsOf, (tls) => tls.hote === hote && tls.port === port);

/** The conclusion from what a check read and the reasons it found: any reason is non_conforme, nothing read is sans_objet. Always established: the check measured it. */
export function concludeOf(read: readonly Evidence[], motifs: readonly Motif[]): CheckOutcome {
  const issue = motifs.length > 0 ? "non_conforme" : read.length > 0 ? "conforme" : "sans_objet";
  return { issue, force: "etabli", preuves: read.map(({ id }) => id), motifs: [...motifs] };
}

/** One reason per faulty request, among the judged ones. */
export const outcomeOf = (judged: readonly Evidence[], faulty: readonly Evidence[], code: string): CheckOutcome =>
  concludeOf(judged, faulty.map((evidence) => ({ code, sujet: resourceOf(evidence) })));
