// Groups the CI rules of ADR-002 D7 into reports, one per rule.
import { readFileSync } from "node:fs";
import type { CheckDefinition } from "../../src/checks/registry.ts";
import { validateMapping } from "../../src/referential/mapping.ts";
import type { Mapping, Referential } from "../../src/referential/types.ts";
import { PATHS, readSources } from "./build.ts";
import { segmentPages, type Segment } from "./fiches.ts";
import { parseNote7, parsePriorityLists, type PriorityListEntry } from "./lists.ts";
import * as mappingRules from "./mapping-rules.ts";
import { readPdfPages } from "./pdf.ts";
import * as rules from "./source-rules.ts";
import { readSheetCriteria, type SheetCriterion } from "./spreadsheet.ts";

export type RuleReport = { rule: string; errors: string[] };

/** What the committed referential is compared with: the sources as they are now. */
export type SourceFacts = {
  sources: Referential["sources"];
  pinned: Map<string, string>;
  sheet: SheetCriterion[];
  knownGaps: rules.KnownGaps;
  segments: Segment[];
  note7: string[];
  priorityLists: PriorityListEntry[];
};

/** Reads the sources with the installed pdftotext, whatever its version. */
export function readSourceFacts(): SourceFacts {
  const pages = readPdfPages(PATHS.pdf);
  return {
    sources: readSources(),
    pinned: rules.readPinnedHashes(readFileSync(PATHS.readme, "utf8")),
    sheet: readSheetCriteria(PATHS.xlsx),
    knownGaps: JSON.parse(readFileSync(PATHS.gaps, "utf8")) as rules.KnownGaps,
    segments: segmentPages(pages),
    note7: parseNote7(pages),
    priorityLists: parsePriorityLists(pages),
  };
}

/**
 * Rules 7 and 8: the committed referential against the sources. Rules 1 to 6 are replayed on it,
 * because CI never runs the extraction. Rule 7 needs no pdftotext; rule 8 reads the PDF with the installed one.
 */
export function verifySources(referential: Referential, facts: SourceFacts): RuleReport[] {
  const criteria = referential.criteres;
  const sheet = facts.sheet;
  // The rules below read the blocks: malformed ones stop at a single report, as a malformed mapping does.
  const malformed = rules.checkBlockShapes(referential);
  if (malformed.length > 0) return [{ rule: "7", errors: malformed }];
  return [
    {
      rule: "7",
      errors: [
        ...rules.checkRecordedSources(referential.sources, facts.sources, facts.pinned),
        ...rules.checkSameIds(criteria.map((criterion) => criterion.id), sheet.map((row) => row.id)),
        ...rules.checkTitles(criteria, sheet),
        ...rules.checkSheetMetadata(criteria, sheet),
        ...rules.checkPriorityCounts(criteria),
        ...rules.checkApplicableToAll(criteria),
        ...rules.checkDerivedFields(criteria),
        ...rules.checkStructure(referential),
      ],
    },
    {
      rule: "8",
      errors: [
        ...rules.checkTextInPdf(referential, facts.segments),
        ...rules.checkNote7(criteria, facts.note7),
        ...rules.checkKnownGaps(rules.computeGaps(criteria, sheet, facts.priorityLists), facts.knownGaps),
      ],
    },
  ];
}

/** Rules 9 to 13 on the hand-written mapping. A malformed mapping stops at a single "mapping" report. */
export function verifyMapping(
  mapping: unknown,
  referential: Referential,
  checks: readonly CheckDefinition[],
): { reports: RuleReport[]; coverage: mappingRules.CoverageRow[] | null } {
  const shapeErrors = validateMapping(mapping, referential.criteres.map((criterion) => criterion.id));
  if (shapeErrors.length > 0) return { reports: [{ rule: "mapping", errors: shapeErrors }], coverage: null };
  const valid = mapping as Mapping;
  return {
    reports: [
      { rule: "9", errors: mappingRules.checkCitations(valid, referential) },
      { rule: "10", errors: mappingRules.checkCompleteness(valid, referential) },
      { rule: "11", errors: mappingRules.checkPublication(valid, referential) },
      { rule: "12", errors: mappingRules.checkRequirementIds(valid) },
      { rule: "13", errors: mappingRules.checkRegistry(valid, checks) },
    ],
    coverage: mappingRules.countCoverage(valid, checks),
  };
}
