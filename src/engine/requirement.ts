// The verdict of one requirement on one evidence set (ADR-001 D1, D4 and D6): a pure function of its input.
import type { Check } from "../checks/registry.ts";
import { contentId } from "../evidence/canonical.ts";
import { covers, REFERENCE_PROFILE } from "../evidence/records.ts";
import type { Configuration, Evidence, EvidenceSet, Plan, Releve, Scope } from "../evidence/records.ts";
import { evidenceType } from "../evidence/types.ts";
import type { Provenance, Requirement } from "../referential/types.ts";
import type { Cell, CheckOutcome, Contradiction, Finding, Issue, Motif, RequirementResult } from "./types.ts";

export type RequirementInput = { jeu: EvidenceSet; checks: readonly Check[]; configuration: Configuration; date_evaluation: string };

type CellOutcome = { cell: Cell; retained: Finding | undefined; failed: boolean };

const PROVENANCE_RANK: Record<Provenance, number> = { declaration: 1, configuration: 2, mesure: 3 };
const ISSUE_RANK: Record<Issue, number> = { sans_objet: 1, conforme: 2, non_conforme: 3 };
const OPPOSED: Partial<Record<Issue, Issue>> = { conforme: "non_conforme", non_conforme: "conforme" };

const iterationsOf = (plan: Plan) => Array.from({ length: plan.iterations }, (_, index) => index + 1);

// UTF-16 code units, no locale: the same order on every machine.
const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const compareSujet = (a: string | null, b: string | null) => (a === null || b === null ? (a === null ? 0 : 1) - (b === null ? 0 : 1) : compareText(a, b));
const compareMotif = (a: Motif, b: Motif) => compareText(a.code, b.code) || compareSujet(a.sujet, b.sujet);

// Cells

export function cellsOf(requirement: Requirement, plan: Plan): Cell[] {
  if (requirement.maille === "service") {
    if (requirement.checks.length > 0) throw new Error(`${requirement.id}: a requirement of maille service cannot cite a check (${requirement.checks.join(", ")})`);
    return [{ profil: null, parcours: null, etape: null, critique: true }];
  }
  // A required profile missing from the plan still has its cells: they stay without finding.
  return (requirement.profils ?? [REFERENCE_PROFILE]).flatMap((profil) => plan.parcours.flatMap((journey) =>
    journey.etapes.map((etape) => ({ profil, parcours: journey.id, etape: etape.id, critique: journey.critique }))));
}

const scopeOf = (cell: Cell): Scope =>
  (cell.parcours === null || cell.etape === null ? { niveau: "service" } : { niveau: "etape", parcours: cell.parcours, etape: cell.etape });

// Relevés

// At the cell's step and profile, in this iteration of the measure pass.
const atCell = (record: Releve | Evidence, cell: Cell, iteration: number) =>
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
  for (const { code } of outcome.motifs) if (!check.motifs.includes(code)) throw refuse(`motif ${JSON.stringify(code)} is not one of its motifs`);
  const ids = new Set(received.map((evidence) => evidence.id));
  for (const id of outcome.preuves) if (!ids.has(id)) throw refuse(`cites evidence ${id}, which it did not receive`);
}

function callCheck(check: Check, cell: Cell, iteration: number, input: RequirementInput): CheckOutcome {
  const preuves = evidenceFor(check, input.jeu, cell, iteration);
  const outcome = check.run({ cellule: cell, preuves, configuration: input.configuration });
  refuseOutcome(check, outcome, preuves);
  return outcome;
}

function findingOf(requirement: Requirement, check: Check, cell: Cell, iteration: number, outcome: CheckOutcome): Finding {
  const finding: Omit<Finding, "id"> = {
    exigence: requirement.id, check: check.id, profil: cell.profil, iteration, perimetre: scopeOf(cell),
    issue: outcome.issue, force: outcome.force, provenance: check.provenance, preuves: [...outcome.preuves].sort(), motifs: [...outcome.motifs].sort(compareMotif),
    remediation: outcome.issue === "non_conforme" || outcome.force === "propose" ? { modele: check.id.replace(/@\d+$/, "") } : null,
  };
  return { ...finding, id: contentId(finding) };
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
        findings.push(findingOf(requirement, check, cell, iteration, callCheck(check, cell, iteration, input)));
      }
    }
  }
  return { findings, failedCells };
}

// Retaining

const coversCell = (finding: Finding, cell: Cell) => covers(finding.perimetre, scopeOf(cell)) && (finding.profil === null || finding.profil === cell.profil);

const stronger = (a: Finding, b: Finding) =>
  (PROVENANCE_RANK[a.provenance] - PROVENANCE_RANK[b.provenance] || ISSUE_RANK[a.issue] - ISSUE_RANK[b.issue]) > 0;

/**
 * The strongest established finding that covers the cell. A measure clears the cell only if every check of the requirement
 * has an established finding there at every iteration: the findings of one check do not stand for another's missing iteration.
 */
function retain(cell: Cell, findings: readonly Finding[], plan: Plan, checkIds: readonly string[]): Finding | undefined {
  const established = findings.filter((finding) => finding.force === "etabli" && coversCell(finding, cell));
  const complete = checkIds.every((id) => iterationsOf(plan).every((iteration) => established.some((finding) => finding.check === id && finding.iteration === iteration)));
  const counted = established.filter((finding) => complete || finding.provenance !== "mesure" || finding.issue === "non_conforme");
  return counted.reduce<Finding | undefined>((best, finding) => (best === undefined || stronger(finding, best) ? finding : best), undefined);
}

// Within one provenance (ADR-001 D6): the same means of proof giving opposite issues in one cell.
function instabilities({ cell, retained }: CellOutcome, findings: readonly Finding[]): Contradiction[] {
  if (retained === undefined) return [];
  return findings
    .filter((finding) => finding.force === "etabli" && coversCell(finding, cell) && finding.provenance === retained.provenance && finding.issue === OPPOSED[retained.issue])
    .map((finding) => ({ nature: "instabilite", cellule: { profil: cell.profil, parcours: cell.parcours, etape: cell.etape }, retenu: retained.id, ecarte: finding.id }));
}

// Deciding

function decide(outcomes: readonly CellOutcome[]): Pick<RequirementResult, "etat" | "verdict" | "provenance"> {
  const against = outcomes.find(({ retained }) => retained?.issue === "non_conforme")?.retained;
  if (against !== undefined) return { etat: "evalue", verdict: "non_conforme", provenance: against.provenance };
  const critical = outcomes.filter(({ cell }) => cell.critique);
  if (critical.some(({ failed }) => failed)) return { etat: "erreur", verdict: null, provenance: null };
  const found = critical.flatMap(({ retained }) => retained ?? []);
  if (found.length === critical.length && found.some(({ issue }) => issue === "conforme")) {
    const weakest = found.map(({ provenance }) => provenance).reduce((a, b) => (PROVENANCE_RANK[a] <= PROVENANCE_RANK[b] ? a : b));
    return { etat: "evalue", verdict: "conforme", provenance: weakest };
  }
  return { etat: "non_evalue", verdict: null, provenance: null };
}

export function evaluateRequirement(requirement: Requirement, input: RequirementInput): { resultat: RequirementResult; constats: Finding[] } {
  const cells = cellsOf(requirement, input.jeu.plan);
  const checks = checksOf(requirement, input.checks);
  const { findings, failedCells } = measure(requirement, checks, cells, input);
  const outcomes = cells.map((cell) => ({ cell, retained: retain(cell, findings, input.jeu.plan, requirement.checks), failed: failedCells.has(cell) }));
  const critical = outcomes.filter(({ cell }) => cell.critique);
  return {
    resultat: {
      exigence: requirement.id, ...decide(outcomes), verdict_propose: null, empreinte_proposition: null, motifs_proposition: [],
      couverture: { cellules_critiques: critical.length, couvertes: critical.filter(({ retained }) => retained !== undefined).length },
      constats: findings.map(({ id }) => id).sort(), contradictions: outcomes.flatMap((outcome) => instabilities(outcome, findings)), confirmation: null,
    },
    constats: findings,
  };
}
