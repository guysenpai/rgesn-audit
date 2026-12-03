import type { Provenance } from "../referential/types.ts";
import type { Id } from "./canonical.ts";

export const SCHEMA = "evidence/v1";
export const REFERENCE_PROFILE = "chromium-froid";
export const WARM_PROFILE = "chromium-chaud";

/** What a journey, a step, a profile or a collector may be called: it reaches the disk through no field class. */
export const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** How a date is written: AAAA-MM-JJ. Dates of that form compare as strings. */
export const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A real calendar date written AAAA-MM-JJ. Date.parse rolls 2026-02-30 over to March, so the date has to come back as it went in;
 * the shape is checked too, since an expanded year such as +020000-01 also comes back unchanged.
 */
export const REAL_DATE_HINT = "expected a real date AAAA-MM-JJ";
export const isRealDate = (value: string) => {
  const time = Date.parse(value);
  return DATE.test(value) && !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
};

// The six files of a set, in the order the kernel searches them for canaries.
export const FILES = {
  plan: "plan.json", contextes: "contextes.jsonl", releves: "releves.jsonl",
  preuves: "preuves.jsonl", preuves_internes: "preuves.interne.jsonl", index: "index.json",
} as const;

export type Scope =
  | { niveau: "service" }
  | { niveau: "parcours"; parcours: string }
  | { niveau: "etape"; parcours: string; etape: string }
  | { niveau: "ressource"; parcours: string; etape: string; ressource: string };

// A scope is a path (parcours, etape, ressource) and its niveau is the length of that path.
const path = (scope: Scope): string[] => {
  switch (scope.niveau) {
    case "service": return [];
    case "parcours": return [scope.parcours];
    case "etape": return [scope.parcours, scope.etape];
    case "ressource": return [scope.parcours, scope.etape, scope.ressource];
  }
};

/** service ⊇ parcours ⊇ etape ⊇ ressource, along the same path; a scope covers itself. */
export function covers(outer: Scope, inner: Scope): boolean {
  const innerPath = path(inner);
  // An outer scope deeper than the inner one meets undefined, which no part equals.
  return path(outer).every((part, index) => part === innerPath[index]);
}

/** The evidence a relevé vouches for: written by its collector, at its coordinates, in its scope. */
export const vouchesFor = (releve: Pick<Releve, "collecteur" | "coord" | "perimetre">, evidence: Pick<Evidence, "methode" | "coord" | "perimetre">): boolean =>
  evidence.methode.collecteur === releve.collecteur && evidence.coord.profil === releve.coord.profil && evidence.coord.passe === releve.coord.passe
  && evidence.coord.iteration === releve.coord.iteration && covers(releve.perimetre, evidence.perimetre);

export type Coord = { profil: string | null; passe: "mesure" | null; iteration: number | null; seq: number };

export type Plan = {
  schema: typeof SCHEMA; id: Id;
  profils: { nom: string; navigateur: string; session: "froide" | "chaude" }[];
  parcours: { id: string; critique: boolean; etapes: { id: string; definition: Id }[] }[];
  iterations: number;
};

export type Configuration = { hotes_controles: string[]; canaris: number }; // canaris: how many, never their values

export type Context = {
  schema: typeof SCHEMA; id: Id; plan: Id; debut: string; // UTC ISO timestamp
  ancrage: { commit: string | null };
  outil: string; collecteurs: Record<string, number>;
  navigateur: { nom: string; version: string } | null;
  environnement: { plateforme: string; arch: string; node: string };
  configuration: Configuration;
};

export type Releve = {
  schema: typeof SCHEMA; id: Id; contexte: Id; collecteur: string; version: number;
  coord: { profil: string | null; passe: "mesure" | null; iteration: number | null };
  perimetre: Extract<Scope, { niveau: "service" | "etape" }>;
  statut: "ok" | "echec" | "ignore"; preuves: number; ignorees: number;
};

export type Evidence = {
  schema: typeof SCHEMA; id: Id; type: string; provenance: Provenance; contexte: Id; coord: Coord; perimetre: Scope;
  methode: { collecteur: string; version: number }; observe_le: string; validite?: { expire_le: string };
  diffusion: "exportable" | "interne"; charge: Record<string, unknown>;
};

/** index.json: the id of a set is the hash of this record. */
export type Index = { schema: typeof SCHEMA; plan: Id; contextes: Id[]; racines: { releves: Id; preuves: Id; preuves_internes: Id } };

export type EvidenceSet = { id: Id; plan: Plan; contextes: Context[]; releves: Releve[]; preuves: Evidence[] };

/** What a collector hands to the kernel: nothing here is masked yet. */
export type RawEvidence = {
  type: string; coord: Coord; perimetre: Extract<Scope, { niveau: "service" | "etape" }>;
  charge: Record<string, unknown>; validite?: { expire_le: string };
};
