// The evaluation of a set (ADR-001 D4, D7, D10; ADR-000 D4, D5): requirements, criteria, aggregates, indicators. A pure function of its input.
import type { Check } from "../checks/registry.ts";
import { contentId, hashOf } from "../evidence/canonical.ts";
import { covers, isRealDate } from "../evidence/records.ts";
import type { Configuration, Evidence, EvidenceSet, Releve } from "../evidence/records.ts";
import { WEIGHTS } from "../referential/types.ts";
import type { Criterion, Mapping, Provenance, Referential } from "../referential/types.ts";
import { evaluateRequirement, weakestOf } from "./requirement.ts";
import type { Aggregate, CriterionResult, Evaluation, Finding, Ratio, RequirementResult, Verdict } from "./types.ts";

export type EvaluateInput = { jeu: EvidenceSet; referentiel: Referential; mapping: Mapping; checks: readonly Check[]; outil: string; date_evaluation?: string; configuration?: Configuration };

// From the weakest to the strongest (ADR-001 D4): the worst requirement decides.
const RANK = ["na", "conforme", "a_confirmer", "non_evalue", "erreur", "non_conforme"] as const;
type Standing = (typeof RANK)[number];

// UTF-16 code units, no locale: the same order on every machine.
const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

// Criteria

function standingOf({ exigence, etat, verdict }: RequirementResult): Standing {
  if (etat !== "evalue") return etat;
  if (verdict === null) throw new Error(`${exigence}: evalue without a verdict`);
  return verdict;
}

// ADR-001 D4 rule 6: for non_conforme, what establishes it, the first in the mapping's order; for conforme and na, the weakest.
function provenanceOf(standing: Standing, exigences: readonly RequirementResult[]): Provenance | null {
  if (standing === "non_conforme") return exigences.find(({ verdict }) => verdict === "non_conforme")?.provenance ?? null;
  // Every requirement of a conforme or na criterion is evalue, so each has a provenance.
  if (standing === "conforme" || standing === "na") return weakestOf(exigences.flatMap(({ provenance }) => provenance ?? []));
  return null;
}

// What the criterion would get if every proposal were confirmed as proposed (refines ADR-001 D4, which did not consider na).
function proposedVerdict(exigences: readonly RequirementResult[]): Verdict {
  if (exigences.some(({ verdict_propose }) => verdict_propose === "non_conforme")) return "non_conforme";
  return exigences.every(({ verdict, verdict_propose }) => (verdict ?? verdict_propose) === "na") ? "na" : "conforme";
}

function criterionOf(criterion: Criterion, exigences: RequirementResult[]): CriterionResult {
  // Without a requirement (not yet split), nothing is judged: non_evalue, never na.
  const worst = exigences.map(standingOf).reduce<Standing>((a, b) => (RANK.indexOf(a) >= RANK.indexOf(b) ? a : b), exigences.length === 0 ? "non_evalue" : "na");
  const standing = worst === "na" && criterion.applicable_a_tous ? "erreur" : worst; // ADR-000 D4: na is refused for these
  const evaluated = standing === "na" || standing === "conforme" || standing === "non_conforme";
  return {
    id: criterion.id, etat: evaluated ? "evalue" : standing, verdict: evaluated ? standing : null,
    verdict_propose: standing === "a_confirmer" ? proposedVerdict(exigences) : null,
    provenance: provenanceOf(standing, exigences), exigences,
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
  const iterations = Array.from({ length: plan.iterations }, (_, index) => index + 1);
  const cells = plan.profils.flatMap(({ nom }) => plan.parcours.flatMap((journey) => journey.etapes.map((etape) => ({ profil: nom, parcours: journey.id, etape: etape.id }))));
  return cells.flatMap((cell) => {
    const scope = { niveau: "etape", parcours: cell.parcours, etape: cell.etape } as const;
    const at = (record: Releve | Evidence, iteration: number) =>
      record.coord.profil === cell.profil && record.coord.passe === "mesure" && record.coord.iteration === iteration && covers(scope, record.perimetre);
    const requests = iterations
      .filter((iteration) => jeu.releves.some((releve) => releve.collecteur === "reseau" && releve.statut === "ok" && at(releve, iteration)))
      .map((iteration) => jeu.preuves.filter((evidence) => evidence.type === "reseau.requete" && at(evidence, iteration)));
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
  if (!isRealDate(date_evaluation)) throw new Error(`date_evaluation: expected a real date AAAA-MM-JJ, got ${JSON.stringify(date_evaluation)}`);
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
