// What the checks that read reseau.requete share: urls, hosts, text types, and the conclusion they draw.
import type { CheckOutcome } from "../engine/types.ts";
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

const TEXT = /^(text\/.+|application\/(javascript|x-javascript|json|xml)|image\/svg\+xml|.+\+(json|xml))$/;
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

/** One reason per faulty request, among the judged ones; nothing judged is sans_objet. Always established: the check measured it. */
export function outcomeOf(judged: readonly Evidence[], faulty: readonly Evidence[], code: string): CheckOutcome {
  const issue = faulty.length > 0 ? "non_conforme" : judged.length > 0 ? "conforme" : "sans_objet";
  return { issue, force: "etabli", preuves: judged.map(({ id }) => id), motifs: faulty.map((evidence) => ({ code, sujet: resourceOf(evidence) })) };
}
