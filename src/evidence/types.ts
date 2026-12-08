import { REQUIREMENT_ID } from "../referential/mapping.ts";
import type { Provenance } from "../referential/types.ts";
import { ID, isPlainObject } from "./canonical.ts";
import { maskHeaders, maskUrl } from "./masking.ts";
import { DATE } from "./records.ts";
import type { RawEvidence, Scope } from "./records.ts";

export type FieldClass = "enum" | "hote" | "url" | "entetes" | "texte_libre" | "entier" | "booleen" | "jetons";
export type FieldSpec = { classe: FieldClass; valeurs?: readonly string[]; motif?: RegExp; nullable?: boolean; optionnel?: boolean };
export type EvidenceType = {
  type: string; provenance: Provenance; collecteur: string; version: number; niveau: "service" | "ressource";
  diffusion: "exportable"; champs: Record<string, FieldSpec>; identite: readonly string[];
  ressource?: (charge: Record<string, unknown>) => string; // required when niveau is "ressource"
};

/** A name as an error message writes it. */
export const quoted = JSON.stringify;

/** A record refused where it enters: its type and the field at fault, never a value. A collector can skip that one record and go on. */
export class EvidenceRefused extends Error {
  type: string; field: string;
  constructor(type: string, field: string, message: string) {
    super(message);
    this.name = "EvidenceRefused";
    this.type = type;
    this.field = field;
  }
}

/** Refuses a type that would let a free string, an unanchored pattern, a url without its tokens or a resource without a name into the evidence. */
export function defineType(spec: EvidenceType): EvidenceType {
  const refuse = (reason: string) => new Error(`${spec.type}: ${reason}`);
  for (const [name, field] of Object.entries(spec.champs)) {
    if (field.classe === "enum" && field.valeurs === undefined && field.motif === undefined) throw refuse(`field ${quoted(name)} is an enum with neither valeurs nor motif`);
    if (field.classe === "texte_libre" && spec.provenance !== "declaration") throw refuse(`field ${quoted(name)} is texte_libre, which only a declaration may carry`);
    if (field.classe === "url" && spec.champs[`${name}_jetons`]?.classe !== "jetons") throw refuse(`field ${quoted(name)} is a url, so ${quoted(`${name}_jetons`)} must be a jetons field`);
    // The tokens are written with the url, so a url that may be absent or null would come without them.
    if (field.classe === "url" && (field.nullable || field.optionnel)) throw refuse(`field ${quoted(name)} is a url, which can be neither nullable nor optionnel`);
    // A pattern that is not anchored lets any string that contains a match through; g and y make test() depend on its previous call.
    if (field.motif !== undefined && !(field.motif.source.startsWith("^") && field.motif.source.endsWith("$"))) throw refuse(`field ${quoted(name)} has a motif that is not anchored with ^ and $`);
    if (field.motif?.global || field.motif?.sticky) throw refuse(`field ${quoted(name)} has a motif with the g or y flag`);
    if (field.motif?.multiline) throw refuse(`field ${quoted(name)} has a motif with the m flag, whose ^ and $ match at every line`);
  }
  for (const name of spec.identite) if (!Object.hasOwn(spec.champs, name)) throw refuse(`identite names ${quoted(name)}, which is not a declared field`);
  if (spec.niveau === "ressource" && spec.ressource === undefined) throw refuse("a type of niveau ressource needs a ressource function");
  return Object.freeze({ ...spec, champs: Object.freeze({ ...spec.champs }) });
}

const entier: FieldSpec = { classe: "entier" };
const booleen: FieldSpec = { classe: "booleen" };
const hote: FieldSpec = { classe: "hote" };
const texte: FieldSpec = { classe: "texte_libre" };
const exigence: FieldSpec = { classe: "enum", motif: REQUIREMENT_ID };
const le: FieldSpec = { classe: "enum", motif: DATE };

/** The requests of a step: the aggregates and the report read their type and collector from here. */
export const reseauRequete = defineType({
  type: "reseau.requete", provenance: "mesure", collecteur: "reseau", version: 1, niveau: "ressource", diffusion: "exportable",
  identite: ["methode", "url"],
  ressource: (charge) => `${charge.methode} ${charge.url}`,
  champs: {
    methode: { classe: "enum", valeurs: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] },
    url: { classe: "url" },
    url_jetons: { classe: "jetons" },
    type_ressource: { classe: "enum", valeurs: ["Document", "Stylesheet", "Image", "Media", "Font", "Script", "TextTrack", "XHR", "Fetch", "Prefetch", "EventSource",
      "WebSocket", "Manifest", "SignedExchange", "Ping", "CSPViolationReport", "Preflight", "FedCM", "Other"] },
    statut: entier,
    protocole: { classe: "enum", motif: /^[a-z0-9.\/+-]+$/ },
    // The characters RFC 6838 (4.2) allows in a type and a subtype name, lower-cased as the recorder writes them.
    type_mime: { classe: "enum", motif: /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/, nullable: true },
    encodage: { classe: "enum", motif: /^[a-z0-9, -]+$/, nullable: true },
    origine: { classe: "enum", valeurs: ["reseau", "revalidation", "cache"] },
    octets_transferes: entier,
    octets_decodes: entier,
    entetes: { classe: "entetes" },
  },
});

const hoteDns = defineType({
  type: "hote.dns", provenance: "mesure", collecteur: "hote", version: 1, niveau: "service", diffusion: "exportable",
  identite: ["hote"],
  champs: { hote, litteral: booleen, adresses_ipv4: entier, adresses_ipv6: entier },
});

const hoteTls = defineType({
  type: "hote.tls", provenance: "mesure", collecteur: "hote", version: 1, niveau: "service", diffusion: "exportable",
  identite: ["hote", "port"],
  champs: { hote, port: entier, protocole: { classe: "enum", valeurs: ["TLSv1.2", "TLSv1.3"] } },
});

const declarationReponse = defineType({
  type: "declaration.reponse", provenance: "declaration", collecteur: "declaration", version: 1, niveau: "service", diffusion: "exportable",
  identite: ["exigence"],
  champs: {
    exigence, decision: { classe: "enum", valeurs: ["conforme", "non_conforme"] },
    justification: texte, par: texte, publication: { classe: "texte_libre", optionnel: true }, le,
  },
});

const declarationConfirmation = defineType({
  type: "declaration.confirmation", provenance: "declaration", collecteur: "declaration", version: 1, niveau: "service", diffusion: "exportable",
  identite: ["exigence"],
  champs: {
    exigence, decision: { classe: "enum", valeurs: ["conforme", "non_conforme", "na"] },
    justification: texte, par: texte, le, proposition: { classe: "enum", motif: ID },
  },
});

export const EVIDENCE_TYPES: Readonly<Record<string, EvidenceType>> = Object.freeze(Object.fromEntries(
  [reseauRequete, hoteDns, hoteTls, declarationReponse, declarationConfirmation].map((type) => [type.type, type]),
));

/**
 * Where the evidence of a type sits (ADR-001 D2): a resource in a cell, at one iteration of the measure pass; a host in the measure pass,
 * outside any iteration, for one profile or for all; a declaration nowhere in the plan, and it alone carries an expiry (validite).
 */
export type Placement = "cell" | "service" | "declaration";
export const placementOf = ({ niveau, provenance }: Pick<EvidenceType, "niveau" | "provenance">): Placement =>
  (provenance === "declaration" ? "declaration" : niveau === "ressource" ? "cell" : "service");

/**
 * A relevé sits where the evidence it vouches for does, with its coordinates: in a step for a collector of resources, at the service
 * for the others. undefined when its collector has no evidence type at that scope: the engine would read the relevé nowhere.
 */
export function placementOfReleve(collecteur: string, niveau: "service" | "etape"): Placement | undefined {
  const own = Object.values(EVIDENCE_TYPES).find((type) => type.collecteur === collecteur && (type.niveau === "ressource") === (niveau === "etape"));
  return own === undefined ? undefined : placementOf(own);
}

// An underscore is not valid in a hostname by RFC 952 but is in real names that browsers accept. Non-ASCII hosts arrive in punycode.
const HOSTNAME = /^[a-z0-9._-]+$/;
const IPV6_LITERAL = /^\[[0-9a-f:.]+\]$/;

const isHeaders = (value: unknown): value is Record<string, string> => isPlainObject(value) && Object.values(value).every((header) => typeof header === "string");

/** The host class: a host as it is stored (lower-cased), or undefined when the value is not a host. */
export const asHost = (value: unknown): string | undefined => {
  const lowered = typeof value === "string" ? value.toLowerCase() : "";
  return HOSTNAME.test(lowered) || IPV6_LITERAL.test(lowered) ? lowered : undefined;
};

// Each class returns the value to store, or undefined when the value is outside the class (no stored value is undefined).
const ACCEPT: Record<Exclude<FieldClass, "url" | "jetons">, (value: unknown, field: FieldSpec) => unknown> = {
  enum: (value, { valeurs, motif }) => (typeof value === "string" && (valeurs?.includes(value) || motif?.test(value)) ? value : undefined),
  hote: asHost,
  entetes: (value) => (isHeaders(value) ? maskHeaders(value) : undefined),
  texte_libre: (value) => (typeof value === "string" ? value : undefined),
  entier: (value) => (typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined), // bytes, ports, statuses, counts
  booleen: (value) => (typeof value === "boolean" ? value : undefined),
};

/** The registered type of that name; own properties only, so that "constructor" is not a type. */
export function evidenceType(name: string): EvidenceType {
  const type = Object.hasOwn(EVIDENCE_TYPES, name) ? EVIDENCE_TYPES[name] : undefined;
  if (type === undefined) throw new EvidenceRefused(name, "type", `unknown evidence type ${quoted(name)}`);
  return type;
}

const refuseField = (type: string, field: string, reason: string) => new EvidenceRefused(type, field, `${type}: field ${quoted(field)} ${reason}`);
const outsideClass = (type: string, field: string, classe: FieldClass) => refuseField(type, field, `is outside its class (${classe})`);

// maskUrl's refusal is rethrown as ours: its error carries nothing, and ours names the type and the field.
function maskUrlField(type: string, field: string, value: unknown, tokenize: (value: string) => string) {
  if (typeof value !== "string") throw outsideClass(type, field, "url");
  try {
    return maskUrl(value, tokenize);
  } catch (error) {
    if (error instanceof Error && error.message === "not an http(s) URL") throw refuseField(type, field, "is not an http(s) URL");
    throw error;
  }
}

function prepareField(type: string, name: string, field: FieldSpec, value: unknown, tokenize: (value: string) => string): [string, unknown][] {
  if (field.classe === "jetons") {
    if (value !== undefined) throw outsideClass(type, name, field.classe);
    return []; // written together with its url
  }
  if (value === undefined) {
    if (field.optionnel) return [];
    throw refuseField(type, name, "is missing");
  }
  if (value === null && field.nullable) return [[name, null]];
  if (field.classe === "url") {
    const masked = maskUrlField(type, name, value, tokenize);
    return [[name, masked.url], [`${name}_jetons`, masked.jetons]];
  }
  const accepted = ACCEPT[field.classe](value, field);
  if (accepted === undefined) throw outsideClass(type, name, field.classe);
  return [[name, accepted]];
}

/** Validates a raw record against its type, then masks it: the scope and the charge that the kernel may write. */
export function prepare(raw: RawEvidence, tokenize: (value: string) => string): { perimetre: Scope; charge: Record<string, unknown> } {
  const type = evidenceType(raw.type);
  const scope = raw.perimetre;
  if (type.niveau === "service" && scope.niveau !== "service") throw new EvidenceRefused(type.type, "perimetre", `${type.type}: expected a service scope`);
  if (type.niveau === "ressource" && scope.niveau !== "etape") throw new EvidenceRefused(type.type, "perimetre", `${type.type}: expected a step scope`);

  for (const name of Object.keys(raw.charge)) if (!Object.hasOwn(type.champs, name)) throw refuseField(type.type, name, "is not declared");
  const charge = Object.fromEntries(Object.entries(type.champs).flatMap(([name, field]) => prepareField(type.type, name, field, raw.charge[name], tokenize)));

  if (scope.niveau === "service") return { perimetre: { niveau: "service" }, charge };
  if (type.ressource === undefined) throw new Error(`${type.type}: no ressource function`);
  return { perimetre: { niveau: "ressource", parcours: scope.parcours, etape: scope.etape, ressource: type.ressource(charge) }, charge };
}
