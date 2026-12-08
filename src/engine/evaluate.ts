// The evaluation of a set (ADR-001 D4, D7, D10; ADR-000 D4, D5): requirements, criteria, aggregates, indicators. A pure function of its input.
import type { Check } from "../checks/registry.ts";
import { compareText, contentId, hashOf } from "../evidence/canonical.ts";
import { isRealDate, REAL_DATE_HINT } from "../evidence/records.ts";
import type { Configuration, Evidence, EvidenceSet } from "../evidence/records.ts";
import { WEIGHTS } from "../referential/types.ts";
import type { Criterion, Mapping, Provenance, Referential } from "../referential/types.ts";
import { reseauRequete } from "../evidence/types.ts";
import { atCell, evaluateRequirement, iterationsOf, weakestOf } from "./requirement.ts";
import type { Aggregate, CriterionResult, Evaluation, Finding, Ratio, RequirementResult, Verdict } from "./types.ts";

export type EvaluateInput = { jeu: EvidenceSet; referentiel: Referential; mapping: Mapping; checks: readonly Check[]; outil: string; date_evaluation?: string; configuration?: Configuration };

// From the weakest to the strongest (ADR-001 D4): the worst requirement decides.
const RANK = ["na", "conforme", "a_confirmer", "non_evalue", "erreur", "non_conforme"] as const;
type Standing = (typeof RANK)[number];

// Criteria

/** What a criterion reads of a requirement: its standing, and its provenance when it is evalue. */
type Judged = { standing: Standing; provenance: Provenance | null };

// An evaluated requirement always has a verdict and a provenance: one without is an engine bug, not something to judge.
function judgedOf({ exigence, etat, verdict, provenance }: RequirementResult): Judged {
  if (etat !== "evalue") return { standing: etat, provenance: null };
  if (verdict === null) throw new Error(`${exigence}: evalue without a verdict`);
  if (provenance === null) throw new Error(`${exigence}: evalue without a provenance`);
  return { standing: verdict, provenance };
}

// ADR-001 D4 rule 6: for non_conforme, what establishes it, the first in the mapping's order; for conforme and na, the weakest.
// The fallbacks only satisfy the types: such a criterion's requirements are evalue, and judgedOf has checked their provenance.
function provenanceOf(standing: Standing, judged: readonly Judged[]): Provenance | null {
  if (standing === "non_conforme") return judged.find((requirement) => requirement.standing === "non_conforme")?.provenance ?? null;
  if (standing === "conforme" || standing === "na") return weakestOf(judged.flatMap(({ provenance }) => provenance ?? []));
  return null;
}

// The verdict the requirements reach together if every proposal is confirmed as proposed (refines ADR-001 D4, which did not consider na).
// For a criterion applicable to all, that verdict may be na; what is proposed is still na, and ADR-000 D4 turns it into erreur once confirmed.
function proposedVerdict(exigences: readonly RequirementResult[]): Verdict {
  if (exigences.some(({ verdict_propose }) => verdict_propose === "non_conforme")) return "non_conforme";
  return exigences.every(({ verdict, verdict_propose }) => (verdict ?? verdict_propose) === "na") ? "na" : "conforme";
}

function criterionOf(criterion: Criterion, exigences: RequirementResult[]): CriterionResult {
  const judged = exigences.map(judgedOf);
  // Without a requirement (not yet split), nothing is judged: non_evalue, never na.
  const worst = judged.map(({ standing }) => standing).reduce<Standing>((a, b) => (RANK.indexOf(a) >= RANK.indexOf(b) ? a : b), judged.length === 0 ? "non_evalue" : "na");
  const standing = worst === "na" && criterion.applicable_a_tous ? "erreur" : worst; // ADR-000 D4: na is refused for these
  const evaluated = standing === "na" || standing === "conforme" || standing === "non_conforme";
  return {
    id: criterion.id, etat: evaluated ? "evalue" : standing, verdict: evaluated ? standing : null,
    verdict_propose: standing === "a_confirmer" ? proposedVerdict(exigences) : null,
    provenance: provenanceOf(standing, judged), exigences,
  };
}

// Indicators (ADR-000 D4, D5): a criterion is applicable unless na, validated when evalue and conforme.

function indicatorsOf(results: readonly { criterion: Criterion; result: CriterionResult }[]): Evaluation["indicateurs"] {
  const ratio = (numerateur: number, denominateur: number): Ratio => ({ numerateur, denominateur });
  // Weights times four are whole quarter points: the score stays a fraction of integers.
  const points = (list: typeof results) => list.reduce((sum, { criterion }) => sum + WEIGHTS[criterion.priorite] * 4, 0);
  const applicable = results.filter(({ result }) => result.verdict !== "na");
  const evaluated = applicable.filter(({ result }) => result.etat === "evalue");
  const automatic = evaluated.filter(({ result }) => result.exigences.every(({ provenance }) => provenance === "mesure" || provenance === "configuration"));
  return {
    couverture_evaluation: ratio(evaluated.length, applicable.length),
    couverture_automatique: ratio(automatic.length, applicable.length),
    score: ratio(points(evaluated.filter(({ result }) => result.verdict === "conforme")), points(applicable)),
  };
}

// Aggregates (ADR-001 D7)

function bytesOf(evidence: Evidence): number {
  const bytes = evidence.charge.octets_transferes;
  // The kernel checked it on the way in; a set read back is not checked field by field.
  if (typeof bytes !== "number") throw new Error(`${evidence.id}: octets_transferes is not a number`);
  return bytes;
}

function aggregateOf(cell: Pick<Aggregate, "profil" | "parcours" | "etape">, metrique: Aggregate["metrique"], values: readonly number[]): Aggregate {
  const sorted = values.toSorted((a, b) => a - b);
  // The low median: the value of rank ceil(n / 2), always one of the measured values.
  const mediane = Math.max(...sorted.slice(0, Math.ceil(sorted.length / 2)));
  const min = Math.min(...sorted), max = Math.max(...sorted);
  return { ...cell, metrique, n: sorted.length, min, mediane, max, instable: min !== max };
}

/** Per step and profile, over the iterations whose network relevé is ok: the number of requests and the bytes transferred. */
function aggregatesOf(jeu: EvidenceSet): Aggregate[] {
  const { plan } = jeu;
  const cells = plan.profils.flatMap(({ nom }) => plan.parcours.flatMap((journey) => journey.etapes.map((etape) => ({ profil: nom, parcours: journey.id, etape: etape.id }))));
  return cells.flatMap((cell) => {
    const requests = iterationsOf(plan)
      .filter((iteration) => jeu.releves.some((releve) => releve.collecteur === reseauRequete.collecteur && releve.statut === "ok" && atCell(releve, cell, iteration)))
      .map((iteration) => jeu.preuves.filter((evidence) => evidence.type === reseauRequete.type && atCell(evidence, cell, iteration)));
    if (requests.length === 0) return [];
    return [
      aggregateOf(cell, "octets_transferes", requests.map((list) => list.reduce((sum, evidence) => sum + bytesOf(evidence), 0))),
      aggregateOf(cell, "requetes", requests.map((list) => list.length)),
    ];
  }).sort((a, b) => compareText(a.profil, b.profil) || compareText(a.parcours, b.parcours) || compareText(a.etape, b.etape) || compareText(a.metrique, b.metrique));
}

export function evaluate(input: EvaluateInput): Evaluation {
  const { jeu, referentiel, mapping, checks } = input;
  const [contexte, ...others] = jeu.contextes;
  if (contexte === undefined || others.length > 0) throw new Error(`a set must have exactly one context, this one has ${jeu.contextes.length}`);
  const date_evaluation = input.date_evaluation ?? contexte.debut.slice(0, 10);
  // Expiries compare with it as strings (T14), so only a real date in this exact form may enter.
  if (!isRealDate(date_evaluation)) throw new Error(`date_evaluation: ${REAL_DATE_HINT}, got ${JSON.stringify(date_evaluation)}`);
  const configuration = input.configuration ?? contexte.configuration;

  const constats: Finding[] = [];
  const results = referentiel.criteres.map((criterion) => {
    const exigences = (mapping.exigences[criterion.id] ?? []).map((requirement) => {
      const { resultat, constats: found } = evaluateRequirement(requirement, { jeu, checks, configuration, date_evaluation });
      constats.push(...found);
      return resultat;
    });
    return { criterion, result: criterionOf(criterion, exigences) };
  });
  const record = {
    schema: "evaluation/v1" as const,
    entrees: {
      jeu: jeu.id, rgesn: referentiel.rgesn, mapping_rev: mapping.mapping_rev, checks: checks.map(({ id }) => id).sort(compareText),
      date_evaluation, configuration: hashOf(configuration), outil: input.outil,
    },
    criteres: results.map(({ result }) => result),
    constats: constats.sort((a, b) => compareText(a.id, b.id)),
    agregats: aggregatesOf(jeu),
    indicateurs: indicatorsOf(results),
  };
  return { ...record, id: contentId(record) };
}
