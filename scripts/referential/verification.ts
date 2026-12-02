// Groups the CI rules of ADR-002 D7 into reports, one per rule.
import type { CheckDefinition } from "../../src/checks/registry.ts";
import { validateMapping } from "../../src/referential/mapping.ts";
import type { Mapping, Referential } from "../../src/referential/types.ts";
import type { Segment } from "./fiches.ts";
import * as mappingRules from "./mapping-rules.ts";
import * as rules from "./source-rules.ts";
import type { SheetCriterion } from "./spreadsheet.ts";

export type RuleReport = { rule: string; errors: string[] };

/** Rules 7 and 8: the committed referential against the spreadsheet and the freshly extracted PDF text. */
export function verifySources(referential: Referential, sheet: SheetCriterion[], segments: Segment[]): RuleReport[] {
  const criteria = referential.criteres;
  return [
    {
      rule: "7",
      errors: [
        ...rules.checkSheetMetadata(criteria, sheet),
        ...rules.checkSameIds(criteria.map((criterion) => criterion.id), sheet.map((row) => row.id)),
        ...rules.checkPriorityCounts(criteria),
        ...rules.checkApplicableToAll(criteria),
      ],
    },
    { rule: "8", errors: rules.checkTextInPdf(referential, segments) },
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
