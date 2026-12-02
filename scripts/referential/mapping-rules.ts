// Automatic controls on the hand-written mapping (ADR-002 D7, rules 9 to 13) and the count of D6.
// Every rule returns its errors; an empty list means the rule passes. The mapping shape is validated before.
import type { CheckDefinition } from "../../src/checks/registry.ts";
import type { Excerpt, Mapping, Provenance, Referential, Requirement, SectionName } from "../../src/referential/types.ts";
import { sectionText } from "./blocks.ts";

export type CoverageRow = { nature: Provenance; outillage: "etablit" | "propose" | "aucun"; exigences: number };

const NOTE_7_EXEMPT = ["3.5"]; // in note 7, but its fiche never mentions the declaration (ADR-002, open points)
const NATURES = ["mesure", "configuration", "declaration"] as const;
const TOOLINGS = ["etablit", "propose", "aucun"] as const;

const allRequirements = (mapping: Mapping): [criterionId: string, requirement: Requirement][] =>
  Object.entries(mapping.exigences).flatMap(([criterionId, requirements]) =>
    requirements.map((requirement): [string, Requirement] => [criterionId, requirement]));

/** Rule 9: every excerpt is found word for word in the section it names. */
export function checkCitations(mapping: Mapping, referential: Referential): string[] {
  const errors: string[] = [];
  for (const [criterionId, requirement] of allRequirements(mapping)) {
    const criterion = referential.criteres.find((candidate) => candidate.id === criterionId);
    if (criterion === undefined) {
      errors.push(`${requirement.id}: criterion ${criterionId} is not in the referential`);
      continue;
    }
    const excerpts: [kind: string, excerpt: Excerpt][] = [
      ...requirement.citations.map((excerpt): [string, Excerpt] => ["citation", excerpt]),
      ...requirement.portee.map((excerpt): [string, Excerpt] => ["portee", excerpt]),
      ...requirement.seuils.flatMap((seuil): [string, Excerpt][] => (seuil.citation ? [[`seuil ${seuil.nom}`, seuil.citation]] : [])),
    ];
    for (const [kind, { section, texte }] of excerpts) {
      const source = section === "intitule" ? criterion.intitule
        : section in criterion.sections ? sectionText(criterion.sections[section as SectionName])
        : undefined;
      if (source === undefined) {
        errors.push(`${requirement.id}: ${kind} names an unknown section "${section}"`);
      } else if (!source.includes(texte)) {
        // A straight apostrophe typed by hand is the most likely slip: the PDF uses ’ almost everywhere.
        const hint = texte.includes("'") && source.includes(texte.replaceAll("'", "’")) ? " (use ’ (U+2019) instead of ')" : "";
        errors.push(`${requirement.id}: ${kind} not found in ${section}: "${texte.slice(0, 80)}"${hint}`);
      }
    }
  }
  return errors;
}

/** Rule 10: every criterion outside a_decouper has a requirement, every requirement a citation. */
export function checkCompleteness(mapping: Mapping, referential: Referential): string[] {
  const errors: string[] = [];
  for (const criterion of referential.criteres) {
    if (mapping.a_decouper.includes(criterion.id)) continue;
    if ((mapping.exigences[criterion.id] ?? []).length === 0) errors.push(`${criterion.id}: no requirement, and not listed in a_decouper`);
  }
  for (const [, requirement] of allRequirements(mapping)) {
    if (requirement.citations.length === 0) errors.push(`${requirement.id}: no citation`);
  }
  return errors;
}

/** Rule 11: every criterion of note 7 outside a_decouper asks for something to publish. */
export function checkPublication(mapping: Mapping, referential: Referential): string[] {
  return referential.criteres
    .filter((criterion) => criterion.note_7 && !mapping.a_decouper.includes(criterion.id) && !NOTE_7_EXEMPT.includes(criterion.id))
    .filter((criterion) => !(mapping.exigences[criterion.id] ?? []).some((requirement) => requirement.publication))
    .map((criterion) => `${criterion.id}: listed in note 7 but no requirement has publication: true`);
}

/** Rule 12: requirement ids are unique, never reuse a retired id, and read "<criterion>/<kebab-case-name>". */
export function checkRequirementIds(mapping: Mapping): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const [criterionId, requirement] of allRequirements(mapping)) {
    const { id } = requirement;
    if (seen.has(id)) errors.push(`${id}: duplicate id`);
    seen.add(id);
    if (mapping.retires.includes(id)) errors.push(`${id}: id is listed in retires and cannot be reused`);
    const [prefix, name, ...rest] = id.split("/");
    if (prefix !== criterionId || rest.length > 0 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name ?? "")) {
      errors.push(`${id}: expected "${criterionId}/<kebab-case-name>"`);
    }
  }
  return errors;
}

/** Rule 13: every cited check is registered, every registered check is cited. */
export function checkRegistry(mapping: Mapping, checks: readonly CheckDefinition[]): string[] {
  const errors: string[] = [];
  const registered = new Set(checks.map((check) => check.id));
  const cited = new Set<string>();
  for (const [, requirement] of allRequirements(mapping)) {
    for (const checkId of requirement.checks) {
      cited.add(checkId);
      if (!/^[a-z0-9-]+@\d+$/.test(checkId)) errors.push(`${requirement.id}: check "${checkId}" is not of the form name@n`);
      else if (!registered.has(checkId)) errors.push(`${requirement.id}: check ${checkId} is not in the registry`);
    }
  }
  for (const check of checks) {
    if (!cited.has(check.id)) errors.push(`${check.id}: registered but cited by no requirement`);
  }
  return errors;
}

/** The count of ADR-002 D6: requirements by nature and by tooling, always 9 rows in a fixed order. */
export function countCoverage(mapping: Mapping, checks: readonly CheckDefinition[]): CoverageRow[] {
  const canEstablish = new Set(checks.filter((check) => check.canEstablishConforme).map((check) => check.id));
  const tooling = (requirement: Requirement): CoverageRow["outillage"] =>
    requirement.checks.length === 0 ? "aucun" : requirement.checks.some((id) => canEstablish.has(id)) ? "etablit" : "propose";
  const requirements = allRequirements(mapping).map(([, requirement]) => requirement);
  return NATURES.flatMap((nature) => TOOLINGS.map((outillage) => ({
    nature,
    outillage,
    exigences: requirements.filter((requirement) => requirement.nature === nature && tooling(requirement) === outillage).length,
  })));
}
