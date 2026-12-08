// Shapes of the engine's results (ADR-001 D1, D4 to D6). Field names and values are French by design.
import type { Id } from "../evidence/canonical.ts";
import type { Configuration, Evidence, Scope } from "../evidence/records.ts";
import type { Provenance } from "../referential/types.ts";

export type Issue = "conforme" | "non_conforme" | "sans_objet";
export type Verdict = "conforme" | "non_conforme" | "na";
export type State = "non_evalue" | "a_confirmer" | "evalue" | "erreur";
export type Motif = { code: string; sujet: string | null }; // sujet: comparison key of what the reason is about
export type Cell = { profil: string | null; parcours: string | null; etape: string | null; critique: boolean }; // all null: the service cell
export type CheckInput = { cellule: Cell; preuves: readonly Evidence[]; configuration: Configuration };
export type CheckOutcome = { issue: Issue; force: "etabli" | "propose"; preuves: Id[]; motifs: Motif[] };
export type Finding = {
  id: Id; exigence: string; check: string; profil: string | null; iteration: number | null; perimetre: Scope;
  issue: Issue; force: "etabli" | "propose"; provenance: Provenance; preuves: Id[]; motifs: Motif[];
  remediation: { modele: string } | null; // the check name, for a non_conforme or proposed finding
};
export type Contradiction = {
  nature: "inter_provenance" | "instabilite" | "proposition_contredite";
  cellule: { profil: string | null; parcours: string | null; etape: string | null }; retenu: Id; ecarte: Id;
};
export type RequirementResult = {
  exigence: string; etat: State; verdict: Verdict | null; verdict_propose: Verdict | null; provenance: Provenance | null;
  empreinte_proposition: Id | null; motifs_proposition: Motif[];
  couverture: { cellules_critiques: number; couvertes: number };
  constats: Id[]; contradictions: Contradiction[];
  confirmation: { preuve: Id; statut: "retenue" | "proposition_modifiee" | "echue" | "decision_non_admise" } | null;
};
export type CriterionResult = { id: string; etat: State; verdict: Verdict | null; verdict_propose: Verdict | null; provenance: Provenance | null; exigences: RequirementResult[] };
export type Ratio = { numerateur: number; denominateur: number };
export type Aggregate = { profil: string; parcours: string; etape: string; metrique: "requetes" | "octets_transferes"; n: number; min: number; mediane: number; max: number; instable: boolean };
export type Evaluation = {
  schema: "evaluation/v1"; id: Id;
  entrees: { jeu: Id; rgesn: string; mapping_rev: number; checks: string[]; date_evaluation: string; configuration: Id; outil: string };
  criteres: CriterionResult[]; constats: Finding[]; agregats: Aggregate[];
  indicateurs: { couverture_evaluation: Ratio; couverture_automatique: Ratio; score: Ratio };
};
