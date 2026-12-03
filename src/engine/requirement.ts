// The verdict of one requirement on one evidence set (ADR-001 D1, D4 to D6): a pure function of its input.
import type { Check } from "../checks/registry.ts";
import { contentId, hashOf } from "../evidence/canonical.ts";
import { covers, REFERENCE_PROFILE } from "../evidence/records.ts";
import type { Configuration, Evidence, EvidenceSet, Plan, Releve, Scope } from "../evidence/records.ts";
import { evidenceType } from "../evidence/types.ts";
import type { Provenance, Requirement } from "../referential/types.ts";
import { answersOf, confirmationOf } from "./declared.ts";
import type { Confirmation, FindingFields } from "./declared.ts";
import type { Cell, CheckOutcome, Contradiction, Finding, Issue, Motif, RequirementResult, State, Verdict } from "./types.ts";

export type RequirementInput = { jeu: EvidenceSet; checks: readonly Check[]; configuration: Configuration; date_evaluation: string };

// complete: every check cited has a finding of any force in the cell at every iteration. It gates a proposed conforme and the cover
// of a critical cell by a proposal, nothing else.
type CellOutcome = { cell: Cell; retained: Finding | undefined; failed: boolean; complete: boolean };
type Decision = Pick<RequirementResult, "etat" | "verdict" | "provenance" | "verdict_propose" | "empreinte_proposition" | "motifs_proposition">;

const PROVENANCE_RANK: Record<Provenance, number> = { declaration: 1, configuration: 2, mesure: 3 };
const ISSUE_RANK: Record<Issue, number> = { sans_objet: 1, conforme: 2, non_conforme: 3 };
const OPPOSED: Partial<Record<Issue | Verdict, Issue>> = { conforme: "non_conforme", non_conforme: "conforme" };

const atLeast = (provenance: Provenance, level: Provenance) => PROVENANCE_RANK[provenance] >= PROVENANCE_RANK[level];

/** The weakest of a non-empty list of provenances (ADR-001 D4 rule 6): what a conforme verdict shows. */
export const weakestOf = (provenances: readonly Provenance[]) => provenances.reduce((a, b) => (PROVENANCE_RANK[a] <= PROVENANCE_RANK[b] ? a : b));

export const iterationsOf = (plan: Plan) => Array.from({ length: plan.iterations }, (_, index) => index + 1);

// UTF-16 code units, no locale: the same order on every machine.
export const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const compareSujet = (a: string | null, b: string | null) => (a === null || b === null ? (a === null ? 0 : 1) - (b === null ? 0 : 1) : compareText(a, b));
const compareMotif = (a: Motif, b: Motif) => compareText(a.code, b.code) || compareSujet(a.sujet, b.sujet);
// The motifs of a finding or of a proposal are a set: the same code and sujet is kept once.
const uniqueMotifs = (motifs: readonly Motif[]) => [...new Map(motifs.map((motif) => [JSON.stringify([motif.code, motif.sujet]), motif])).values()].sort(compareMotif);

// Cells

export function cellsOf(requirement: Requirement, plan: Plan): Cell[] {
  // The mapping's reader refuses a requirement of maille service that cites a check (T15).
  if (requirement.maille === "service") return [{ profil: null, parcours: null, etape: null, critique: true }];
  // A required profile missing from the plan still has its cells: they stay without finding.
  return (requirement.profils ?? [REFERENCE_PROFILE]).flatMap((profil) => plan.parcours.flatMap((journey) =>
    journey.etapes.map((etape) => ({ profil, parcours: journey.id, etape: etape.id, critique: journey.critique }))));
}

const scopeOf = (cell: Pick<Cell, "parcours" | "etape">): Scope =>
  (cell.parcours === null || cell.etape === null ? { niveau: "service" } : { niveau: "etape", parcours: cell.parcours, etape: cell.etape });

// Relevés

/** At the cell's step and profile, in this iteration of the measure pass: what a check reads for the cell, and what an aggregate counts. */
export const atCell = (record: Releve | Evidence, cell: Pick<Cell, "profil" | "parcours" | "etape">, iteration: number) =>
  covers(scopeOf(cell), record.perimetre) && record.coord.profil === cell.profil && record.coord.passe === "mesure" && record.coord.iteration === iteration;

// At service scope, for the cell's profile or for every profile; passe and iteration do not matter.
const atService = (record: Releve | Evidence, cell: Cell) =>
  record.perimetre.niveau === "service" && (record.coord.profil === cell.profil || record.coord.profil === null);

type Status = "ok" | "failed" | "missing";

function collectorStatus(releves: readonly Releve[], collecteur: string, where: (releve: Releve) => boolean): Status {
  const found = releves.filter((releve) => releve.collecteur === collecteur && where(releve));
  if (found.some((releve) => releve.statut === "echec")) return "failed";
  return found.length > 0 && found.every((releve) => releve.statut === "ok") ? "ok" : "missing";
}

/** failed if a collector of the types the check reads failed; otherwise ok only if each of them has relevés, all ok. */
function relevesStatus(check: Check, jeu: EvidenceSet, cell: Cell, iteration: number): Status {
  const statuses = check.reads.map((name) => {
    const type = evidenceType(name);
    return collectorStatus(jeu.releves, type.collecteur, type.niveau === "ressource"
      ? (releve) => atCell(releve, cell, iteration)
      : (releve) => atService(releve, cell));
  });
  if (statuses.includes("failed")) return "failed";
  return statuses.every((status) => status === "ok") ? "ok" : "missing";
}

// Calling a check

function checksOf(requirement: Requirement, given: readonly Check[]): Check[] {
  return requirement.checks.map((id) => {
    const check = given.find((candidate) => candidate.id === id);
    if (check === undefined) throw new Error(`${requirement.id}: check ${id} is not among the checks given`);
    // With nothing to read, no relevé vouches for it: it would be called on every cell with no collection behind it.
    if (check.provenance === "mesure" && check.reads.length === 0) throw new Error(`${check.id}: a check of provenance mesure must read at least one evidence type`);
    return check;
  });
}

// A set read from disk comes sorted by id, not in the order of collection: the check gets the order of collection back.
function evidenceFor(check: Check, jeu: EvidenceSet, cell: Cell, iteration: number): Evidence[] {
  return jeu.preuves
    .filter((evidence) => check.reads.includes(evidence.type) && (atCell(evidence, cell, iteration) || atService(evidence, cell)))
    .sort((a, b) => a.coord.seq - b.coord.seq || compareText(a.id, b.id));
}

// A bug in a check must not become a verdict.
function refuseOutcome(check: Check, outcome: CheckOutcome, received: readonly Evidence[]) {
  const refuse = (reason: string) => new Error(`${check.id}: ${reason}`);
  if (outcome.issue === "conforme" && outcome.force === "etabli" && !check.canEstablishConforme) throw refuse("established conforme, which this check can only propose");
  // sans_objet says there is nothing to judge: it is not a verdict a human could confirm.
  if (outcome.issue === "sans_objet" && outcome.force === "propose") throw refuse("proposed sans_objet, which is never a proposal");
  for (const { code } of outcome.motifs) if (!check.motifs.includes(code)) throw refuse(`motif ${JSON.stringify(code)} is not one of its motifs`);
  const ids = new Set(received.map((evidence) => evidence.id));
  for (const id of outcome.preuves) if (!ids.has(id)) throw refuse(`cites evidence ${id}, which it did not receive`);
}

// A check that throws ends the evaluation, saying where: which requirement, check, cell and iteration.
function callCheck(requirement: Requirement, check: Check, cell: Cell, iteration: number, input: RequirementInput): CheckOutcome {
  const preuves = evidenceFor(check, input.jeu, cell, iteration);
  let outcome: CheckOutcome;
  try {
    outcome = check.run({ cellule: cell, preuves, configuration: input.configuration });
  } catch (error) {
    const where = `${requirement.id}, check ${check.id}, profil ${cell.profil}, parcours ${cell.parcours}, etape ${cell.etape}, iteration ${iteration}`;
    throw new Error(`${where}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
  refuseOutcome(check, outcome, preuves);
  return outcome;
}

/** Measured or declared, a finding gets here its remediation (its check's name, when non_conforme or proposed) and its id. */
function seal(fields: FindingFields): Finding {
  const finding = { ...fields, remediation: fields.issue === "non_conforme" || fields.force === "propose" ? { modele: fields.check.replace(/@\d+$/, "") } : null };
  return { ...finding, id: contentId(finding) };
}

function findingOf(requirement: Requirement, check: Check, cell: Cell, iteration: number, outcome: CheckOutcome): Finding {
  return seal({
    exigence: requirement.id, check: check.id, profil: cell.profil, iteration, perimetre: scopeOf(cell),
    issue: outcome.issue, force: outcome.force, provenance: check.provenance, preuves: [...outcome.preuves].sort(), motifs: uniqueMotifs(outcome.motifs),
  });
}

/** The findings of the checks, in the order of the cells, then of the iterations; and the cells where a collector failed. */
function measure(requirement: Requirement, checks: readonly Check[], cells: readonly Cell[], input: RequirementInput) {
  const findings: Finding[] = [];
  const failedCells = new Set<Cell>();
  for (const cell of cells) {
    for (const iteration of iterationsOf(input.jeu.plan)) {
      for (const check of checks) {
        const status = relevesStatus(check, input.jeu, cell, iteration);
        if (status === "failed") failedCells.add(cell);
        if (status !== "ok") continue;
        findings.push(findingOf(requirement, check, cell, iteration, callCheck(requirement, check, cell, iteration, input)));
      }
    }
  }
  return { findings, failedCells };
}

// Retaining

const coversCell = (finding: Finding, cell: Cell) => covers(finding.perimetre, scopeOf(cell)) && (finding.profil === null || finding.profil === cell.profil);

const stronger = (a: Finding, b: Finding) =>
  (PROVENANCE_RANK[a.provenance] - PROVENANCE_RANK[b.provenance] || ISSUE_RANK[a.issue] - ISSUE_RANK[b.issue]) > 0;

/** The level a requirement can reach (ADR-002 D4): the strongest provenance among its checks, or declaration if it cites none. */
const levelOf = (checks: readonly Check[]): Provenance =>
  checks.reduce<Provenance>((level, check) => (atLeast(check.provenance, level) ? check.provenance : level), "declaration");

/**
 * Every check the requirement cites has one of these findings in the cell at every iteration: the findings of one check do
 * not stand for another's missing iteration. True for a requirement without a check.
 */
const complete = (cell: Cell, findings: readonly Finding[], plan: Plan, checkIds: readonly string[]) =>
  checkIds.every((id) => iterationsOf(plan).every((iteration) => findings.some((finding) => finding.check === id && finding.iteration === iteration && coversCell(finding, cell))));

/**
 * The strongest established finding that covers the cell, among those at or above the level; one below it only serves
 * contradictions. A measure clears the cell only if the cell is complete in established findings.
 */
function retain(cell: Cell, findings: readonly Finding[], plan: Plan, checkIds: readonly string[], level: Provenance): Finding | undefined {
  const established = findings.filter((finding) => finding.force === "etabli" && coversCell(finding, cell));
  const measured = complete(cell, established, plan, checkIds);
  const counted = established.filter((finding) => atLeast(finding.provenance, level) && (measured || finding.provenance !== "mesure" || finding.issue === "non_conforme"));
  return counted.reduce<Finding | undefined>((best, finding) => (best === undefined || stronger(finding, best) ? finding : best), undefined);
}

// Contradictions (ADR-001 D6)

const placeOf = (cell: Cell): Contradiction["cellule"] => ({ profil: cell.profil, parcours: cell.parcours, etape: cell.etape });

// The cell a finding was made for: its step, or the service cell.
const placeOfFinding = (finding: Finding): Contradiction["cellule"] => (finding.perimetre.niveau === "etape"
  ? { profil: finding.profil, parcours: finding.perimetre.parcours, etape: finding.perimetre.etape }
  : { profil: finding.profil, parcours: null, etape: null });

/**
 * Every established finding of the cell whose issue opposes the retained one, those below the level included: across
 * provenances an inter_provenance, between two measures an instabilite. Two declarations or two configuration findings
 * that disagree are no contradiction.
 */
function cellContradictions({ cell, retained }: CellOutcome, findings: readonly Finding[]): Contradiction[] {
  if (retained === undefined) return [];
  return findings
    .filter((finding) => finding.force === "etabli" && coversCell(finding, cell) && finding.issue === OPPOSED[retained.issue])
    .filter((finding) => finding.provenance !== retained.provenance || finding.provenance === "mesure")
    .map((finding) => ({ nature: finding.provenance === retained.provenance ? "instabilite" : "inter_provenance", cellule: placeOf(cell), retenu: retained.id, ecarte: finding.id }));
}

// Deciding

const settled = (etat: State, verdict: Verdict | null, provenance: Provenance | null): Decision =>
  ({ etat, verdict, provenance, verdict_propose: null, empreinte_proposition: null, motifs_proposition: [] });

/** What a human is asked to confirm: the proposals of every cell, or na when everything retained, critical or not, is sans_objet. */
function proposedVerdict(outcomes: readonly CellOutcome[], proposals: readonly Finding[]): { verdict: Verdict; motifs: Motif[] } | undefined {
  if (proposals.length > 0) {
    return { verdict: proposals.some(({ issue }) => issue === "non_conforme") ? "non_conforme" : "conforme", motifs: uniqueMotifs(proposals.flatMap(({ motifs }) => motifs)) };
  }
  const retained = outcomes.flatMap(({ retained }) => retained ?? []);
  // Nothing retained at all is nothing judged, not nothing to judge.
  if (retained.length > 0 && retained.every(({ issue }) => issue === "sans_objet")) return { verdict: "na", motifs: [{ code: "tout_sans_objet", sujet: null }] };
  return undefined;
}

function decide(requirement: Requirement, outcomes: readonly CellOutcome[], proposals: readonly Finding[]): Decision {
  const against = outcomes.find(({ retained }) => retained?.issue === "non_conforme")?.retained;
  if (against !== undefined) return settled("evalue", "non_conforme", against.provenance);
  const critical = outcomes.filter(({ cell }) => cell.critique);
  if (critical.some(({ failed }) => failed)) return settled("erreur", null, null);
  const found = critical.flatMap(({ retained }) => retained ?? []);
  if (found.length === critical.length && found.some(({ issue }) => issue === "conforme")) {
    return settled("evalue", "conforme", weakestOf(found.map(({ provenance }) => provenance)));
  }
  // Case e, before f: only a human confirmation is missing. Unlike counting, covering needs a complete cell even for a proposed
  // non_conforme: a confirmation may decide against it, and must never stand in for a missing measure.
  const covered = critical.every(({ cell, retained, complete }) => retained !== undefined || (complete && proposals.some((proposal) => coversCell(proposal, cell))));
  const proposed = covered ? proposedVerdict(outcomes, proposals) : undefined;
  if (proposed === undefined) return settled("non_evalue", null, null);
  return {
    etat: "a_confirmer", verdict: null, provenance: null, verdict_propose: proposed.verdict, motifs_proposition: proposed.motifs,
    empreinte_proposition: hashOf({ exigence: requirement.id, verdict: proposed.verdict, motifs: proposed.motifs }),
  };
}

// Confirming (ADR-001 D5)

type Confirmed = { decision: Decision; confirmation: RequirementResult["confirmation"]; finding?: Finding; contradictions: Contradiction[] };

/**
 * The decisions a confirmation may take over each proposed verdict, and whether each contradicts the proposal. A decision absent
 * from the row is not admitted: na only over a proposed na, and nothing confirms conforme where nothing was there to judge.
 */
const ADMITTED: Record<Verdict, Partial<Record<Verdict, "follows" | "contradicts">>> = {
  conforme: { conforme: "follows", non_conforme: "contradicts" },
  non_conforme: { non_conforme: "follows", conforme: "contradicts" },
  na: { na: "follows", non_conforme: "follows" },
};

/**
 * A confirmation acts only on a requirement waiting for one. With the current fingerprint, in date and with a decision the
 * proposal admits, it settles the verdict and becomes a finding; a decision that contradicts the proposal says which one.
 */
function confirm(decision: Decision, proposals: readonly Finding[], confirmation: Confirmation | undefined): Confirmed {
  if (confirmation === undefined || decision.etat !== "a_confirmer") return { decision, confirmation: null, contradictions: [] };
  const preuve = confirmation.evidence.id;
  if (confirmation.proposition !== decision.empreinte_proposition) return { decision, confirmation: { preuve, statut: "proposition_modifiee" }, contradictions: [] };
  if (confirmation.expired) return { decision, confirmation: { preuve, statut: "echue" }, contradictions: [] };
  // A requirement waits for a confirmation only with a proposed verdict.
  const admitted = decision.verdict_propose === null ? undefined : ADMITTED[decision.verdict_propose][confirmation.decision];
  if (admitted === undefined) return { decision, confirmation: { preuve, statut: "decision_non_admise" }, contradictions: [] };
  const finding = seal(confirmation.finding);
  // The discarded finding is one the confirmation contradicts: the first proposal of the proposed verdict.
  const overridden = proposals.find(({ issue }) => issue === decision.verdict_propose);
  const contradicted = overridden !== undefined && admitted === "contradicts";
  return {
    decision: settled("evalue", confirmation.decision, "declaration"), confirmation: { preuve, statut: "retenue" }, finding,
    contradictions: contradicted ? [{ nature: "proposition_contredite", cellule: placeOfFinding(overridden), retenu: finding.id, ecarte: overridden.id }] : [],
  };
}

export function evaluateRequirement(requirement: Requirement, input: RequirementInput): { resultat: RequirementResult; constats: Finding[] } {
  const cells = cellsOf(requirement, input.jeu.plan);
  const checks = checksOf(requirement, input.checks);
  const level = levelOf(checks);
  const measured = measure(requirement, checks, cells, input);
  const findings = [...measured.findings, ...answersOf(requirement, input.jeu, input.date_evaluation).map(seal)];
  const outcomes = cells.map((cell) => ({
    cell, retained: retain(cell, findings, input.jeu.plan, requirement.checks, level), failed: measured.failedCells.has(cell),
    complete: complete(cell, findings, input.jeu.plan, requirement.checks),
  }));
  // A proposal counts at or above the level (ADR-001 D4 rule 4, ADR-000 D6 rule 4). Like retain, completeness gates a proposed
  // conforme only: a proposed non_conforme is a counter-example wherever it was seen. Any other one is recorded but proposes nothing.
  const proposals = findings.filter((finding) => finding.force === "propose" && atLeast(finding.provenance, level)
    && (finding.issue === "non_conforme" || outcomes.every(({ cell, complete }) => complete || !coversCell(finding, cell))));
  const confirmed = confirm(decide(requirement, outcomes, proposals), proposals, confirmationOf(requirement, input.jeu, input.date_evaluation));
  const constats = confirmed.finding === undefined ? findings : [...findings, confirmed.finding];
  const critical = outcomes.filter(({ cell }) => cell.critique);
  return {
    resultat: {
      exigence: requirement.id, ...confirmed.decision,
      couverture: { cellules_critiques: critical.length, couvertes: critical.filter(({ retained }) => retained !== undefined).length },
      constats: constats.map(({ id }) => id).sort(),
      contradictions: [...outcomes.flatMap((outcome) => cellContradictions(outcome, findings)), ...confirmed.contradictions],
      confirmation: confirmed.confirmation,
    },
    constats,
  };
}
