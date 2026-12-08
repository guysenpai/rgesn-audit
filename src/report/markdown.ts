// The Markdown report of an evaluation: a pure function of its four arguments, with no clock and no file. Everything it prints
// is already masked in the evaluation and in the set, so it prints what is there and never rebuilds a URL.
import { hostOf, ofType, requestOf } from "../checks/network.ts";
import type { Contradiction, CriterionResult, Evaluation, Finding, Issue, Motif, RequirementResult, Verdict } from "../engine/types.ts";
import { compareText } from "../evidence/canonical.ts";
import type { Id } from "../evidence/canonical.ts";
import { isRealDate } from "../evidence/records.ts";
import type { EvidenceSet, Scope } from "../evidence/records.ts";
import { reseauRequete } from "../evidence/types.ts";
import type { Block, Criterion, Mapping, Provenance, Referential, Requirement } from "../referential/types.ts";
import { motifText } from "./texts.ts";

const VERDICT_LABELS: Record<Issue | Verdict, string> = { conforme: "conforme", non_conforme: "non conforme", sans_objet: "sans objet (N/A)", na: "sans objet (N/A)" };
const PROVENANCE_LABELS: Record<Provenance, string> = { mesure: "mesure", configuration: "configuration", declaration: "déclaration" };
const SOURCES: Record<Provenance, string> = { mesure: "la mesure", configuration: "la configuration", declaration: "une réponse déclarée" };
// Why a pasted confirmation has no effect.
const NOT_RETAINED: Record<Exclude<NonNullable<RequirementResult["confirmation"]>["statut"], "retenue">, string> = {
  proposition_modifiee: "la proposition a changé depuis.", echue: "elle est échue.", decision_non_admise: "sa décision ne s'applique pas à cette proposition.",
};

// unjudged: the requests the network collector left out of the set, which no requirement of nature mesure could judge.
type Context = { jeu: EvidenceSet; mapping: Mapping; date: string; findings: Map<Id, Finding>; order: (a: Finding, b: Finding) => number; unjudged: number };

// A gap means that the four arguments do not belong together, or a bug of the engine: an error, never a blank in the report.
function required<T>(value: T | null | undefined, message: string): T {
  if (value === null || value === undefined) throw new Error(message);
  return value;
}

const findingOf = (id: Id, { findings }: Context): Finding => required(findings.get(id), `finding ${id} is not in the evaluation`);

/** The label of a state, with its provenance when it has one: the report and the command line say the same thing. */
export function stateLabel({ etat, verdict, verdict_propose, provenance }: Pick<CriterionResult, "etat" | "verdict" | "verdict_propose" | "provenance">): string {
  switch (etat) {
    case "non_evalue": return "non évalué";
    case "erreur": return "erreur de collecte";
    case "a_confirmer": return `à confirmer (proposé : ${VERDICT_LABELS[required(verdict_propose, "an a_confirmer state has no verdict_propose")]})`;
    case "evalue": {
      const label = VERDICT_LABELS[required(verdict, "an evalue state has no verdict")];
      return provenance === null ? label : `${label} (${PROVENANCE_LABELS[provenance]})`;
    }
  }
}

// Markdown

// A code span the text cannot break out of: its fence is longer than any run of backticks inside it.
function codeSpan(text: string): string {
  const fence = "`".repeat(Math.max(0, ...Array.from(text.matchAll(/`+/g), ([run]) => run.length)) + 1);
  const pad = text.startsWith("`") || text.endsWith("`") ? " " : "";
  return `${fence}${pad}${text}${pad}${fence}`;
}

// A list is one paragraph of bullets, and each row of a table is a paragraph: they stay on lines of their own.
const paragraphsOf = (block: Block): string[] =>
  (block.type === "paragraphe" ? [block.texte] : block.type === "liste" ? [block.elements.map((element) => `- ${element}`).join("\n")] : block.lignes);
const quote = (paragraphs: readonly string[]): string => paragraphs.map((paragraph) => paragraph.split("\n").map((line) => `> ${line}`).join("\n")).join("\n>\n");

// The same day a year later; the 29th of February, which the next year does not have, becomes the 28th.
function oneYearLater(date: string): string {
  const year = `${Number(date.slice(0, 4)) + 1}`.padStart(4, "0");
  const same = `${year}-${date.slice(5)}`;
  return isRealDate(same) ? same : `${year}-02-28`;
}

// Header, measures, indicators

// What was audited: the hosts under control, and the others the requests went to, which only 3.3 judges.
function headerBlocks({ id, entrees }: Evaluation, jeu: EvidenceSet): string[] {
  const controlled = jeu.contextes.flatMap(({ configuration }) => configuration.hotes_controles);
  const others = [...new Set(ofType(jeu.preuves, reseauRequete.type).map((evidence) => hostOf(requestOf(evidence).url)))].filter((host) => !controlled.includes(host)).sort(compareText);
  return ["# rgesn-audit — rapport d'audit", [
    `- Jeu de preuves : \`${entrees.jeu}\``, `- Évaluation : \`${id}\``,
    `- Référentiel : ${entrees.rgesn}, découpage ${entrees.mapping_rev}`, `- Date d'évaluation : ${entrees.date_evaluation}`,
    `- Hôtes sous contrôle : ${controlled.map(codeSpan).join(", ")}`,
    ...(others.length > 0 ? [`- Autres hôtes rencontrés (jugés par 3.3 seulement) : ${others.map(codeSpan).join(", ")}`] : []),
  ].join("\n")];
}

type Cell = { parcours: string; etape: string; profil: string };
/** Each step and profile as the plan lists them. */
const cellsOf = ({ plan }: EvidenceSet): Cell[] =>
  plan.parcours.flatMap((journey) => journey.etapes.flatMap((etape) => plan.profils.map(({ nom }) => ({ parcours: journey.id, etape: etape.id, profil: nom }))));

/** The requests the network collector left out of each step and profile: the largest count over the iterations. */
function ignoredOf(jeu: EvidenceSet): (Cell & { count: number })[] {
  return cellsOf(jeu).map((cell) => ({ ...cell, count: Math.max(0, ...jeu.releves.filter((releve) => releve.collecteur === reseauRequete.collecteur
    && releve.coord.profil === cell.profil && releve.perimetre.niveau === "etape" && releve.perimetre.parcours === cell.parcours && releve.perimetre.etape === cell.etape)
    .map(({ ignorees }) => ignorees)) }));
}

// A row per step and profile as the plan lists them; the aggregates come sorted by name, not in that order.
function measureBlocks({ agregats }: Evaluation, jeu: EvidenceSet): string[] {
  const value = (profil: string, parcours: string, etape: string, metrique: "requetes" | "octets_transferes") => {
    const aggregate = agregats.find((candidate) => candidate.profil === profil && candidate.parcours === parcours && candidate.etape === etape && candidate.metrique === metrique);
    if (aggregate === undefined) return "non mesuré";
    return aggregate.instable ? `${aggregate.mediane} (de ${aggregate.min} à ${aggregate.max})` : `${aggregate.mediane}`;
  };
  const rows = cellsOf(jeu).map(({ parcours, etape, profil }) =>
    `| ${parcours} | ${etape} | ${profil} | ${value(profil, parcours, etape, "requetes")} | ${value(profil, parcours, etape, "octets_transferes")} |`);
  const ignored = ignoredOf(jeu).flatMap(({ parcours, etape, profil, count }) =>
    (count > 0 ? [`- Parcours ${codeSpan(parcours)}, étape ${codeSpan(etape)}, profil ${codeSpan(profil)} : ${count}`] : []));
  return ["## Mesures", ["| Parcours | Étape | Profil | Requêtes | Octets transférés |", "|---|---|---|---|---|", ...rows].join("\n"),
    ...(ignored.length > 0 ? [["Requêtes ignorées (sans réponse complète à la fin de l'étape, en échec, ou refusées à l'enregistrement) :", ...ignored].join("\n")] : []),
    "Ne sont pas observés : les autres pages qu'un parcours ouvre (nouvel onglet, fenêtre), les workers, les service workers et les WebSocket.",
    ...failedBlocks(jeu), "Nœuds DOM, temps CPU et JavaScript inutilisé : pas encore mesurés."];
}

const COLLECTOR_LABELS: Record<string, string> = { reseau: "réseau", hote: "hôtes", declaration: "déclarations" };

/** Where the collection failed: a bullet per relevé echec, in the order of the plan. */
function failedBlocks(jeu: EvidenceSet): string[] {
  const failed = jeu.releves.filter(({ statut }) => statut === "echec")
    .map((releve) => ({ ...releve, profil: releve.coord.profil, iteration: releve.coord.iteration })).sort(planOrder(jeu));
  if (failed.length === 0) return [];
  return [["Relevés en échec :", ...failed.map(({ collecteur, perimetre, profil, iteration }) => {
    const { parcours, etape } = stepOf(perimetre);
    const where = [...(parcours === null ? [] : [`parcours ${codeSpan(parcours)}`]), ...(etape === null ? [] : [`étape ${codeSpan(etape)}`]),
      ...(profil === null ? [] : [`profil ${codeSpan(profil)}`]), ...(iteration !== null && jeu.plan.iterations > 1 ? [`itération ${iteration}`] : [])];
    const label = required(COLLECTOR_LABELS[collecteur], `collector ${collecteur} has no label`);
    return where.length === 0 ? `- ${label}` : `- ${label} : ${where.join(", ")}`;
  })].join("\n")];
}

// The score counts in quarter points: a point of the referential is four of them. No separator of thousands, no locale.
const points = (quarters: number): string => `${quarters / 4}`.replace(".", ",");
const criteriaCount = (count: number): string => `${count} ${count > 1 ? "critères" : "critère"}`;

function indicatorBlocks({ indicateurs }: Evaluation): string[] {
  const { couverture_evaluation: evaluated, couverture_automatique: automatic, score } = indicateurs;
  // Nothing applicable: 0 points of 0, and no division.
  const percent = score.denominateur === 0 ? "0,00" : ((100 * score.numerateur) / score.denominateur).toFixed(2).replace(".", ",");
  return ["## Indicateurs", [
    `- Couverture d'évaluation : ${criteriaCount(evaluated.numerateur)} sur ${evaluated.denominateur}`,
    `- Couverture automatique : ${criteriaCount(automatic.numerateur)} sur ${automatic.denominateur}`,
    `- Score d'avancement : ${percent} % (${points(score.numerateur)} sur ${points(score.denominateur)} points). Il ne se publie que si la couverture d'évaluation est complète.`,
  ].join("\n")];
}

// Requirements

const stepOf = (scope: Scope): { parcours: string | null; etape: string | null } =>
  ({ parcours: scope.niveau === "service" ? null : scope.parcours, etape: scope.niveau === "etape" || scope.niveau === "ressource" ? scope.etape : null });

/** What sits somewhere in the plan: a finding, or a relevé with its coordinates brought up. */
type Placed = { id: Id; perimetre: Scope; profil: string | null; iteration: number | null };

/** The bullets are in the order of the plan, never of the hashes: the service first, then the steps, then the profiles, then the iterations. */
function planOrder({ plan }: EvidenceSet): (a: Placed, b: Placed) => number {
  const steps = plan.parcours.flatMap((journey) => journey.etapes.map((etape) => [journey.id, etape.id]));
  const rank = (placed: Placed): [number, number, number] => {
    const { parcours, etape } = stepOf(placed.perimetre);
    return [steps.findIndex(([journey, step]) => journey === parcours && step === etape), plan.profils.findIndex(({ nom }) => nom === placed.profil), placed.iteration ?? 0];
  };
  return (a, b) => {
    const [stepA, profileA, iterationA] = rank(a), [stepB, profileB, iterationB] = rank(b);
    return stepA - stepB || profileA - profileB || iterationA - iterationB || compareText(a.id, b.id);
  };
}

/** A bullet that says where, then the labels of the reasons, and under it their subjects, sorted and without duplicates. Without a reason there is nothing to say. */
function motifLines(where: string, motifs: readonly Motif[]): string[] {
  if (motifs.length === 0) return [];
  const labels = [...new Set(motifs.map(({ code }) => code))].map((code) => motifText(code).libelle);
  const subjects = [...new Set(motifs.flatMap(({ sujet }) => sujet ?? []))].sort(compareText);
  return [`- ${where} : ${labels.join(", ")}`, ...subjects.map((subject) => `  - ${codeSpan(subject)}`)];
}

/** The bullet of a finding. A finding without a reason (a declared answer, a confirmation) has none: the heading gives the state and the provenance. */
function findingLines(finding: Finding, iterations: number): string[] {
  const { parcours, etape } = stepOf(finding.perimetre);
  const where = parcours === null ? ["Service"] : [`Parcours ${codeSpan(parcours)}`, ...(etape === null ? [] : [`étape ${codeSpan(etape)}`]), ...(finding.profil === null ? [] : [`profil ${codeSpan(finding.profil)}`])];
  if (finding.iteration !== null && iterations > 1) where.push(`itération ${finding.iteration}`);
  return motifLines(where.join(", "), finding.motifs);
}

// The discarded finding comes first: "a declared answer says conforme, the measure says non conforme".
function contradictionLine({ nature, retenu, ecarte }: Contradiction, context: Context): string {
  if (nature === "instabilite") return "- Instabilité : les itérations d'au moins une étape ne donnent pas le même résultat. Le résultat non conforme est retenu.";
  if (nature === "proposition_contredite") return "- La confirmation contredit la proposition de rgesn-audit.";
  const kept = findingOf(retenu, context);
  const dropped = findingOf(ecarte, context);
  const source = SOURCES[kept.provenance];
  return `- Contradiction : ${SOURCES[dropped.provenance]} dit « ${VERDICT_LABELS[dropped.issue]} », ${source} dit « ${VERDICT_LABELS[kept.issue]} ». ${source.charAt(0).toUpperCase()}${source.slice(1)} est retenue.`;
}

// What the team wrote to publish: the field of the evidence the retained declared finding cites, found in the set by its id.
function publicationOf(result: RequirementResult, context: Context): string | undefined {
  if (result.verdict !== "conforme") return undefined;
  const answer = result.constats.map((id) => findingOf(id, context))
    .find(({ provenance, force, issue }) => provenance === "declaration" && force === "etabli" && issue === "conforme");
  if (answer === undefined) return undefined;
  const text = answer.preuves.map((id) => required(context.jeu.preuves.find((evidence) => evidence.id === id), `evidence ${id} is not in the set`).charge.publication).find((value) => typeof value === "string");
  return typeof text === "string" ? text : undefined;
}

const needsHelp = ({ etat, verdict }: RequirementResult): boolean => verdict === "non_conforme" || etat === "a_confirmer";

function requirementBlocks(result: RequirementResult, requirement: Requirement, context: Context): string[] {
  const { jeu } = context;
  const blocks = [`#### ${result.exigence} : ${stateLabel(result)}`, ...requirement.citations.map(({ texte }) => quote([texte]))];
  // The established non-conformities, and the proposals while the requirement waits for a confirmation.
  const shown = result.constats.map((id) => findingOf(id, context))
    .filter(({ issue, force }) => (issue === "non_conforme" && force === "etabli") || (result.etat === "a_confirmer" && force === "propose")).sort(context.order);
  const readings = result.verdict === null && result.verdict_propose === null ? []
    : requirement.seuils.flatMap(({ nature, justification }) => (nature === "interprete" && justification !== undefined ? [`- Lecture de rgesn-audit : ${justification}`] : []));
  // A proposed na has no finding behind it: the reasons of the proposal that no bullet above shows get one of their own.
  const shownMotifs = new Set(shown.flatMap(({ motifs }) => motifs.map((motif) => JSON.stringify(motif))));
  const proposalLines = motifLines("Service", result.motifs_proposition.filter((motif) => !shownMotifs.has(JSON.stringify(motif))));
  const { confirmation } = result;
  const unretained = confirmation === null || confirmation.statut === "retenue" ? [] : [`- Confirmation non retenue : ${NOT_RETAINED[confirmation.statut]}`];
  const unjudged = requirement.nature === "mesure" && context.unjudged > 0 ? [`- Requêtes non jugées : ${context.unjudged} (voir « Mesures »).`] : [];
  const bullets = [...shown.flatMap((finding) => findingLines(finding, jeu.plan.iterations)), ...proposalLines, ...unjudged,
    // The sentences name no cell, so what repeats from one step or iteration to the next is said once.
    ...new Set(result.contradictions.map((contradiction) => contradictionLine(contradiction, context))), ...unretained, ...readings];
  if (bullets.length > 0) blocks.push(bullets.join("\n"));

  const publication = publicationOf(result, context);
  // A declared text is folded onto one line: its line breaks would otherwise open a block of code or a table in the report.
  if (publication !== undefined) blocks.push(`À publier dans la déclaration : ${publication.replace(/\s+/g, " ")}`);
  if (needsHelp(result)) {
    const codes = [...new Set([...shown.flatMap(({ motifs }) => motifs), ...result.motifs_proposition].map(({ code }) => code))].sort(compareText);
    if (codes.length > 0) blocks.push(`**Remédiation.** ${codes.map((code) => motifText(code).remediation).join(" ")}`);
  }
  // The entry for ecoconception.yaml: the person fills in the justification and the name, and the file's reader refuses it until then.
  // The list item only: two entries pasted under one confirmations: key are one list, where two keys would not parse.
  if (result.etat === "a_confirmer") {
    blocks.push("Entrée à ajouter sous `confirmations:` dans `ecoconception.yaml`, après avoir renseigné `justification` et `par` :", ["```yaml", `  - exigence: ${JSON.stringify(result.exigence)}`,
      `    decision: ${required(result.verdict_propose, `${result.exigence} has no verdict_propose`)}`,
      `    proposition: ${JSON.stringify(required(result.empreinte_proposition, `${result.exigence} has no empreinte_proposition`))}`,
      '    justification: ""', '    par: ""', `    le: ${context.date}`, `    expire_le: ${oneYearLater(context.date)}`, "```"].join("\n"));
  }
  return blocks;
}

// Criteria

function criterionBlocks(criterion: Criterion, result: CriterionResult, context: Context): string[] {
  const requirements = context.mapping.exigences[criterion.id] ?? [];
  const blocks = [`### ${criterion.id} — ${criterion.intitule} : ${stateLabel(result)}`,
    ...result.exigences.flatMap((requirementResult) => requirementBlocks(requirementResult,
      required(requirements.find(({ id }) => id === requirementResult.exigence), `${requirementResult.exigence} is not in the mapping`), context))];
  const fiche = criterion.sections.mise_en_oeuvre.flatMap(paragraphsOf);
  // The fiche is cited once for the criterion, however many of its requirements need it.
  if (fiche.length > 0 && result.exigences.some(needsHelp)) blocks.push(`Mise en œuvre, fiche ${criterion.id} :`, quote(fiche));
  return blocks;
}

function unsplitBlocks(ids: readonly string[]): string[] {
  if (ids.length === 0) return [];
  const told = ids.length === 1
    ? "1 critère n'est pas encore découpé en exigences. Il compte comme applicable non validé"
    : `${ids.length} critères ne sont pas encore découpés en exigences. Ils comptent comme applicables non validés`;
  return ["## Critères pas encore découpés", `${told} : ${ids.join(", ")}.`];
}

export function renderReport(evaluation: Evaluation, jeu: EvidenceSet, referentiel: Referential, mapping: Mapping): string {
  const criteria = new Map(referentiel.criteres.map((criterion) => [criterion.id, criterion]));
  const context: Context = { jeu, mapping, date: evaluation.entrees.date_evaluation, findings: new Map(evaluation.constats.map((finding) => [finding.id, finding])), order: planOrder(jeu),
    unjudged: ignoredOf(jeu).reduce((sum, { count }) => sum + count, 0) };
  const split = evaluation.criteres.filter(({ exigences }) => exigences.length > 0);
  const unsplit = evaluation.criteres.filter(({ exigences }) => exigences.length === 0).map(({ id }) => id);
  return `${[
    ...headerBlocks(evaluation, jeu), ...measureBlocks(evaluation, jeu), ...indicatorBlocks(evaluation), "## Critères",
    ...split.flatMap((result) => criterionBlocks(required(criteria.get(result.id), `criterion ${result.id} is not in the referential`), result, context)),
    ...unsplitBlocks(unsplit),
  ].join("\n\n")}\n`;
}
