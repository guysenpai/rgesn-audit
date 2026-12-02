// Automatic controls on the sources and on the produced file (ADR-002 D7, rules 1 to 8).
// Every rule returns its errors; an empty list means the rule passes.
import { WEIGHTS, type Criterion, type Priority, type Referential } from "../../src/referential/types.ts";
import { blockTexts } from "./blocks.ts";
import { plainText, type Segment } from "./fiches.ts";
import type { PriorityListEntry } from "./lists.ts";
import type { SheetCriterion } from "./spreadsheet.ts";
import { compareIds } from "./text.ts";

export type KnownGaps = {
  cibles: { id: string; fiche: string; tableur: string }[];
  priorites: { id: string; listes: Priority[]; tableur: Priority | null }[];
};

const PRIORITY_ORDER: readonly Priority[] = ["Prioritaire", "Recommandé", "Modéré"];
const EXPECTED_COUNTS: Record<Priority, number> = { Prioritaire: 30, "Recommandé": 29, "Modéré": 19 };
const EXPECTED_TOTAL_WEIGHT = 100.25;
const EXPECTED_CRITERIA = 78;
const EXPECTED_APPLICABLE_TO_ALL = 18;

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

/** Rule 8: every text of the produced file is found in the freshly extracted text of its fiche or family page. */
export function checkTextInPdf(referential: Referential, segments: Segment[]): string[] {
  const errors: string[] = [];
  const check = (where: string, segment: Segment | undefined, texts: string[]) => {
    if (segment === undefined) {
      errors.push(`${where}: not found in the PDF`);
      return;
    }
    const plain = plainText(segment);
    for (const text of texts) {
      if (!plain.includes(text)) errors.push(`${where}: text not found in the PDF: "${text.slice(0, 80)}"`);
    }
  };
  for (const criterion of referential.criteres) {
    const segment = segments.find((s) => s.kind === "fiche" && s.id === criterion.id);
    const sectionTexts = Object.values(criterion.sections).flat().flatMap(blockTexts);
    check(criterion.id, segment, [criterion.intitule, criterion.cible, ...criterion.metiers, ...sectionTexts]);
  }
  for (const family of referential.familles) {
    const segment = segments.find((s) => s.kind === "famille" && s.numero === family.numero);
    check(`family ${family.numero}`, segment, [family.intitule, ...family.introduction.flatMap(blockTexts)]);
  }
  return errors;
}
