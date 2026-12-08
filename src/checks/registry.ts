// Registry of checks (ADR-002 D7). A TypeScript module of the tool, not data of the mapping.
import type { CheckInput, CheckOutcome } from "../engine/types.ts";
import type { Provenance } from "../referential/types.ts";
import { cacheNouvelAcces } from "./cache-nouvel-acces.ts";
import { compressionTexte } from "./compression-texte.ts";
import { https } from "./https.ts";
import { ipv6 } from "./ipv6.ts";
import { tls13 } from "./tls-1-3.ts";

export type CheckDefinition = {
  id: string; // "compression-texte@1"
  provenance: Provenance;
  reads: readonly string[]; // evidence types read to conclude, e.g. "reseau.requete"
  readsForRemediation: readonly string[];
  motifs: readonly string[]; // stable reason codes (ADR-001)
  canEstablishConforme: boolean; // false: the check can only propose "conforme"
};

export type Check = CheckDefinition & { run(input: CheckInput): CheckOutcome };

export const CHECKS: readonly Check[] = [compressionTexte, cacheNouvelAcces, https, tls13, ipv6];
