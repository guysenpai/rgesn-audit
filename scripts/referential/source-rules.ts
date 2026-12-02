// Automatic controls on the sources and on the produced file (ADR-002 D7, rules 1 to 8).
// Every rule returns its errors; an empty list means the rule passes.
import { WEIGHTS, type Criterion, type Priority, type Referential } from "../../src/referential/types.ts";
import { blockTexts } from "./blocks.ts";
import { familySequence, ficheSequence, plainText, type Segment } from "./fiches.ts";
import type { PriorityListEntry } from "./lists.ts";
import { REFERENCE_POPPLER } from "./pdf.ts";
import type { SheetCriterion } from "./spreadsheet.ts";
import { compareIds, describeMissing, firstDivergence } from "./text.ts";

export type KnownGaps = {
  cibles: { id: string; fiche: string; tableur: string }[];
  priorites: { id: string; listes: Priority[]; tableur: Priority | null }[];
};

const PRIORITY_ORDER: readonly Priority[] = ["Prioritaire", "Recommandé", "Modéré"];
const EXPECTED_COUNTS: Record<Priority, number> = { Prioritaire: 30, "Recommandé": 29, "Modéré": 19 };
const EXPECTED_TOTAL_WEIGHT = 100.25;
const EXPECTED_CRITERIA = 78;
const EXPECTED_APPLICABLE_TO_ALL = 18;
// How the reference extraction cuts the text. To update with the produced file when the extraction changes.
const EXPECTED_STRUCTURE = { paragraphe: 471, liste: 58, elements: 196, tableau: 4, lignes: 42, metiers: 220 };

/** File name → sha256, from the table of docs/rgesn/README.md. */
export function readPinnedHashes(readme: string): Map<string, string> {
  const pinned = new Map<string, string>();
  for (const line of readme.split("\n")) {
    const row = /^\|\s*`([^`]+)`\s*\|.*\|\s*`([0-9a-f]{64})`\s*\|\s*$/.exec(line);
    if (row) pinned.set(row[1]!, row[2]!);
  }
  return pinned;
}

/** Rule 1: every source has a pinned hash and matches it. */
export function checkSourceHashes(pinned: Map<string, string>, actual: Map<string, string>): string[] {
  const errors: string[] = [];
  for (const [file, hash] of actual) {
    const expected = pinned.get(file);
    if (expected === undefined) errors.push(`${file}: no pinned sha256 in docs/rgesn/README.md`);
    else if (expected !== hash) errors.push(`${file}: sha256 ${hash} differs from pinned ${expected}`);
  }
  return errors;
}

/** Rule 1 replayed in CI: the sources are still the pinned ones, and the produced file records them as they are. */
export function checkRecordedSources(recorded: Referential["sources"], actual: Referential["sources"], pinned: Map<string, string>): string[] {
  const errors = checkSourceHashes(pinned, new Map(actual.map((source) => [source.fichier, source.sha256])));
  if (JSON.stringify(recorded) !== JSON.stringify(actual)) errors.push("sources: the produced file does not record the sha256 of the files in docs/rgesn/");
  return errors;
}

/** Rule 2: the fiches and the spreadsheet have the same set of 78 ids. */
export function checkSameIds(ficheIds: string[], sheetIds: string[]): string[] {
  const fiches = new Set(ficheIds);
  const sheet = new Set(sheetIds);
  const errors: string[] = [];
  for (const id of fiches) if (!sheet.has(id)) errors.push(`${id}: only in the fiches`);
  for (const id of sheet) if (!fiches.has(id)) errors.push(`${id}: only in the spreadsheet`);
  for (const [label, ids, distinct] of [["fiches", ficheIds, fiches], ["spreadsheet", sheetIds, sheet]] as const) {
    if (ids.length !== EXPECTED_CRITERIA || distinct.size !== EXPECTED_CRITERIA) {
      errors.push(`${label}: ${ids.length} ids (${distinct.size} distinct), expected ${EXPECTED_CRITERIA}`);
    }
  }
  return errors;
}

/** Rule 3: titles are identical in the fiches and in the spreadsheet (both already normalized). */
export function checkTitles(fiches: { id: string; intitule: string }[], sheet: SheetCriterion[]): string[] {
  const sheetTitles = new Map(sheet.map((row) => [row.id, row.intitule]));
  return fiches
    .filter((fiche) => sheetTitles.has(fiche.id) && sheetTitles.get(fiche.id) !== fiche.intitule)
    .map((fiche) => `${fiche.id}: title differs: fiche "${fiche.intitule}", spreadsheet "${sheetTitles.get(fiche.id)}"`);
}

/** Gaps between the publications: cibles (fiche vs spreadsheet) and priorities (lists p. 9-13 vs spreadsheet). */
export function computeGaps(fiches: { id: string; cible: string }[], sheet: SheetCriterion[], lists: PriorityListEntry[]): KnownGaps {
  const sheetById = new Map(sheet.map((row) => [row.id, row]));
  const cibles = fiches
    .filter((fiche) => sheetById.has(fiche.id) && sheetById.get(fiche.id)!.cible !== fiche.cible)
    .map((fiche) => ({ id: fiche.id, fiche: fiche.cible, tableur: sheetById.get(fiche.id)!.cible }))
    .sort((a, b) => compareIds(a.id, b.id));

  const listed = new Map<string, Priority[]>();
  for (const entry of lists) listed.set(entry.id, [...(listed.get(entry.id) ?? []), entry.priorite]);
  const ids = [...new Set([...sheetById.keys(), ...listed.keys()])].sort(compareIds);
  const priorites: KnownGaps["priorites"] = [];
  for (const id of ids) {
    const listes = (listed.get(id) ?? []).sort((a, b) => PRIORITY_ORDER.indexOf(a) - PRIORITY_ORDER.indexOf(b));
    const tableur = sheetById.get(id)?.priorite ?? null;
    if (listes.length !== 1 || listes[0] !== tableur) priorites.push({ id, listes, tableur });
  }
  return { cibles, priorites };
}

const describeGaps = (gaps: KnownGaps): string[] => [
  ...gaps.cibles.map((gap) => `cible of ${gap.id}: fiche "${gap.fiche}", spreadsheet "${gap.tableur}"`),
  ...gaps.priorites.map((gap) => `priority of ${gap.id}: lists [${gap.listes.join(", ")}], spreadsheet ${gap.tableur ?? "none"}`),
];

/** Rule 4: the gaps found are exactly the hand-written known gaps. */
export function checkKnownGaps(actual: KnownGaps, known: KnownGaps): string[] {
  const found = describeGaps(actual);
  const expected = describeGaps(known);
  return [
    ...found.filter((gap) => !expected.includes(gap)).map((gap) => `new gap, not in docs/rgesn/ecarts-connus.json: ${gap}`),
    ...expected.filter((gap) => !found.includes(gap)).map((gap) => `known gap no longer present: ${gap}`),
  ];
}

/** Rule 5: 30 / 29 / 19 criteria by priority, total weight 100.25. */
export function checkPriorityCounts(criteria: { priorite: Priority }[]): string[] {
  const count = (priority: Priority) => criteria.filter((criterion) => criterion.priorite === priority).length;
  const counts = PRIORITY_ORDER.map(count);
  const expected = PRIORITY_ORDER.map((priority) => EXPECTED_COUNTS[priority]);
  const total = criteria.reduce((sum, criterion) => sum + WEIGHTS[criterion.priorite], 0);
  const errors: string[] = [];
  if (counts.join("/") !== expected.join("/")) errors.push(`priorities: ${counts.join("/")}, expected ${expected.join("/")}`);
  if (total !== EXPECTED_TOTAL_WEIGHT) errors.push(`total weight: ${total}, expected ${EXPECTED_TOTAL_WEIGHT}`);
  return errors;
}

/** A cible that excludes no service. The prefix also covers the typo of fiche 4.1. */
export const isApplicableToAll = (cible: string): boolean => cible.startsWith("Applicable");

/** Rule 6: exactly 18 criteria are applicable to all services. */
export function checkApplicableToAll(criteria: { applicable_a_tous: boolean }[]): string[] {
  const count = criteria.filter((criterion) => criterion.applicable_a_tous).length;
  return count === EXPECTED_APPLICABLE_TO_ALL ? [] : [`${count} criteria applicable to all, expected ${EXPECTED_APPLICABLE_TO_ALL}`];
}

/** Rule 7: priority and difficulty of the produced file are those of the spreadsheet. */
export function checkSheetMetadata(criteria: Criterion[], sheet: SheetCriterion[]): string[] {
  const sheetById = new Map(sheet.map((row) => [row.id, row]));
  const errors: string[] = [];
  for (const criterion of criteria) {
    const row = sheetById.get(criterion.id);
    if (row === undefined) continue; // a missing id is reported by rule 2
    for (const field of ["priorite", "difficulte"] as const) {
      if (criterion[field] !== row[field]) {
        errors.push(`${criterion.id}: ${field} "${criterion[field]}" differs from the spreadsheet "${row[field]}"`);
      }
    }
  }
  return errors;
}

/** Rule 7: the fields the extraction derives still follow from the id and the cible. */
export function checkDerivedFields(criteria: Criterion[]): string[] {
  const errors: string[] = [];
  for (const criterion of criteria) {
    if (criterion.famille !== Number(criterion.id.split(".")[0])) {
      errors.push(`${criterion.id}: famille ${criterion.famille} does not match the id`);
    }
    if (criterion.applicable_a_tous !== isApplicableToAll(criterion.cible)) {
      errors.push(`${criterion.id}: applicable_a_tous is ${criterion.applicable_a_tous}, the cible is "${criterion.cible}"`);
    }
  }
  return errors;
}

/**
 * A hand edit can give a block a shape that TypeScript rules out, and the rules that read the
 * blocks would then crash. Only blocks are checked: any other malformed field still throws.
 */
export function checkBlockShapes(referential: Referential): string[] {
  const errors: string[] = [];
  const check = (where: string, blocks: unknown[]) => blocks.forEach((block, index) => {
    const fields = (block ?? {}) as Record<string, unknown>;
    const texts = fields.type === "paragraphe" ? [fields.texte] : fields.type === "liste" ? fields.elements : fields.type === "tableau" ? fields.lignes : undefined;
    if (!Array.isArray(texts) || texts.some((text) => typeof text !== "string")) {
      errors.push(`${where}[${index}]: malformed block ${JSON.stringify(block).slice(0, 80)}`);
    }
  });
  for (const criterion of referential.criteres) {
    for (const [name, blocks] of Object.entries(criterion.sections)) check(`${criterion.id}: ${name}`, blocks);
  }
  for (const family of referential.familles) check(`family ${family.numero}: introduction`, family.introduction);
  return errors;
}

/**
 * Rule 7: the produced file is cut as the reference extraction cut it. Another poppler cuts blocks
 * differently, so the cutting is counted on the file and not compared with a fresh extraction.
 */
export function checkStructure(referential: Referential): string[] {
  const count = { paragraphe: 0, liste: 0, elements: 0, tableau: 0, lignes: 0, metiers: 0 };
  for (const criterion of referential.criteres) count.metiers += criterion.metiers.length;
  const blocks = [...referential.familles.flatMap((family) => family.introduction), ...referential.criteres.flatMap((criterion) => Object.values(criterion.sections).flat())];
  for (const block of blocks) {
    count[block.type]++;
    if (block.type === "liste") count.elements += block.elements.length;
    if (block.type === "tableau") count.lignes += block.lignes.length;
  }
  const errors: string[] = [];
  if (JSON.stringify(count) !== JSON.stringify(EXPECTED_STRUCTURE)) {
    errors.push(`structure: ${JSON.stringify(count)}, expected ${JSON.stringify(EXPECTED_STRUCTURE)}`);
  }
  if (referential.rgesn !== "rgesn@2024") errors.push(`rgesn: "${referential.rgesn}", expected "rgesn@2024"`);
  if (referential.poppler !== REFERENCE_POPPLER) errors.push(`poppler: "${referential.poppler}", expected "${REFERENCE_POPPLER}"`);
  return errors;
}

/**
 * Rule 8: the produced file holds the text of every fiche and family page of the PDF, in order,
 * all of it and nothing else. The loops follow the PDF, so an entry missing from the file is seen.
 */
export function checkTextInPdf(referential: Referential, segments: Segment[]): string[] {
  const errors: string[] = [];
  const sameList = (what: string, inFile: (string | number)[], inPdf: (string | number)[]) => {
    if (inFile.join() !== inPdf.join()) errors.push(`${what}: the file has [${inFile.join(", ")}], the PDF has [${inPdf.join(", ")}]`);
  };
  const compare = (where: string, segment: Segment, texts: string[], sequence: string[]) => {
    const plain = plainText(segment);
    // Inclusion sees an altered text, hyphens included.
    for (const text of texts) {
      if (!plain.includes(text)) errors.push(`${where}: text not found in the PDF: ${describeMissing(text, plain)}`);
    }
    // The comparison in order sees a removed, moved or repeated text.
    const divergence = firstDivergence(plain, sequence.join(" "));
    if (divergence !== null) errors.push(`${where}: differs from the PDF: ${divergence}`);
  };

  const fiches = segments.filter((segment) => segment.kind === "fiche");
  const families = segments.filter((segment) => segment.kind === "famille");
  sameList("criteria", referential.criteres.map((criterion) => criterion.id), fiches.map((segment) => segment.id));
  sameList("families", referential.familles.map((family) => family.numero), families.map((segment) => segment.numero));
  for (const segment of fiches) {
    const criterion = referential.criteres.find((c) => c.id === segment.id);
    if (criterion === undefined) continue; // reported by sameList
    if (criterion.pages.join() !== segment.pages.join()) {
      errors.push(`${segment.id}: pages ${criterion.pages.join("-")}, the PDF has ${segment.pages.join("-")}`);
    }
    const sectionTexts = Object.values(criterion.sections).flat().flatMap(blockTexts);
    compare(segment.id, segment, [criterion.intitule, criterion.cible, ...criterion.metiers, ...sectionTexts], ficheSequence(criterion));
  }
  for (const segment of families) {
    const family = referential.familles.find((f) => f.numero === segment.numero);
    if (family === undefined) continue; // reported by sameList
    compare(`family ${segment.numero}`, segment, [family.intitule, ...family.introduction.flatMap(blockTexts)], familySequence(family));
  }
  return errors;
}

/** Rule 8: `note_7` of the produced file follows note 7 of the PDF. */
export function checkNote7(criteria: Criterion[], note7: string[]): string[] {
  return criteria
    .filter((criterion) => criterion.note_7 !== note7.includes(criterion.id))
    .map((criterion) => `${criterion.id}: note_7 is ${criterion.note_7}, note 7 of the PDF says ${!criterion.note_7}`);
}
