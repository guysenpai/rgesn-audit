// Groups the CI rules of ADR-002 D7 into reports, one per rule.
import type { Referential } from "../../src/referential/types.ts";
import type { Segment } from "./fiches.ts";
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
