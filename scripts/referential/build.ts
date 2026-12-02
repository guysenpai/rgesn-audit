// Builds docs/rgesn/rgesn-2024.json from the two official publications (ADR-002 D1 to D3)
// and applies the extraction-time rules 1 to 6 (ADR-002 D7). Paths are relative to the repository root.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import type { Criterion, Referential } from "../../src/referential/types.ts";
import { parseFamily, parseFiche, segmentPages } from "./fiches.ts";
import { parseNote7, parsePriorityLists } from "./lists.ts";
import { popplerVersion, readPdfPages, REFERENCE_POPPLER } from "./pdf.ts";
import * as rules from "./source-rules.ts";
import { readSheetCriteria } from "./spreadsheet.ts";

export const PATHS = {
  pdf: "docs/rgesn/referentiel_general_ecoconception_des_services_numeriques_version_2024.pdf",
  xlsx: "docs/rgesn/rgesn_2024_outil_declaration_ecoconception.xlsx",
  readme: "docs/rgesn/README.md",
  gaps: "docs/rgesn/ecarts-connus.json",
  referential: "docs/rgesn/rgesn-2024.json",
  mapping: "docs/rgesn-mapping.json",
} as const;

const NOTE_7_CRITERIA = 55;

const sha256 = (path: string): string => createHash("sha256").update(readFileSync(path)).digest("hex");

/** The two official files with their sha256, as the produced file records them. */
export function readSources(): Referential["sources"] {
  return [PATHS.pdf, PATHS.xlsx].map((path) => ({ fichier: basename(path), sha256: sha256(path) }));
}

/** Reads both sources and returns the referential, or the errors of the first failing group of rules. */
export function extractReferential(): { referential: Referential | null; errors: string[] } {
  const failed = (errors: string[]) => ({ referential: null, errors });

  // Rule 1: the sources are the pinned ones.
  const sources = readSources();
  const pinned = rules.readPinnedHashes(readFileSync(PATHS.readme, "utf8"));
  const hashErrors = rules.checkSourceHashes(pinned, new Map(sources.map((source) => [source.fichier, source.sha256])));
  if (hashErrors.length > 0) return failed(hashErrors);

  const poppler = popplerVersion();
  if (poppler !== REFERENCE_POPPLER) {
    return failed([`regenerate only with pdftotext ${REFERENCE_POPPLER} (ADR-002 D2), found ${poppler ?? "none"}`]);
  }

  const pages = readPdfPages(PATHS.pdf);
  const segments = segmentPages(pages);
  const fiches = segments.filter((segment) => segment.kind === "fiche").map(parseFiche);
  const familles = segments.filter((segment) => segment.kind === "famille").map(parseFamily);
  const sheet = readSheetCriteria(PATHS.xlsx);

  // Rules 2 and 3: without the same ids and titles the two sources cannot be merged.
  const mergeErrors = [
    ...rules.checkSameIds(fiches.map((fiche) => fiche.id), sheet.map((row) => row.id)),
    ...rules.checkTitles(fiches, sheet),
  ];
  if (mergeErrors.length > 0) return failed(mergeErrors);

  const note7 = parseNote7(pages);
  const sheetById = new Map(sheet.map((row) => [row.id, row]));
  const criteres: Criterion[] = fiches.map((fiche) => {
    const row = sheetById.get(fiche.id)!;
    return {
      id: fiche.id,
      famille: fiche.famille,
      intitule: fiche.intitule,
      priorite: row.priorite,
      difficulte: row.difficulte,
      cible: fiche.cible,
      applicable_a_tous: rules.isApplicableToAll(fiche.cible),
      metiers: fiche.metiers,
      sections: fiche.sections,
      note_7: note7.includes(fiche.id),
      pages: fiche.pages,
    };
  });

  // Rules 4, 5 and 6, plus the size of note 7.
  const known = JSON.parse(readFileSync(PATHS.gaps, "utf8")) as rules.KnownGaps;
  const errors = [
    ...rules.checkKnownGaps(rules.computeGaps(fiches, sheet, parsePriorityLists(pages)), known),
    ...rules.checkPriorityCounts(criteres),
    ...rules.checkApplicableToAll(criteres),
    ...note7.filter((id) => !sheetById.has(id)).map((id) => `note 7: unknown criterion ${id}`),
    ...(note7.length === NOTE_7_CRITERIA ? [] : [`note 7: ${note7.length} criteria, expected ${NOTE_7_CRITERIA}`]),
  ];
  if (errors.length > 0) return failed(errors);

  return { referential: { rgesn: "rgesn@2024", poppler, sources, familles, criteres }, errors: [] };
}

/** The exact bytes of the versioned file: stable key order, no date, trailing newline. */
export function renderReferential(referential: Referential): string {
  return `${JSON.stringify(referential, null, 2)}\n`;
}
