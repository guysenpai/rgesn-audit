// Registry of checks (ADR-002 D7). A TypeScript module of the tool, not data of the mapping.
import type { CheckInput, CheckOutcome } from "../engine/types.ts";
import type { Provenance } from "../referential/types.ts";
import { cacheNouvelAcces } from "./cache-nouvel-acces.ts";
import { compressionTexte } from "./compression-texte.ts";

export type CheckDefinition = {
  id: string; // "compression-texte@1"
  provenance: Provenance;
  reads: readonly string[]; // evidence types read to conclude, e.g. "reseau.requete"
  readsForRemediation: readonly string[];
  motifs: readonly string[]; // stable reason codes (ADR-001)
  canEstablishConforme: boolean; // false: the check can only propose "conforme"
};

export type Check = CheckDefinition & { run(input: CheckInput): CheckOutcome };

export const CHECKS: readonly Check[] = [compressionTexte, cacheNouvelAcces];
