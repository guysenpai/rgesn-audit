// CI command: checks the committed referential (ADR-002 D7). Run with `npm run verify:referential`.
import { readFileSync } from "node:fs";
import type { Referential } from "../../src/referential/types.ts";
import { PATHS } from "./build.ts";
import { segmentPages } from "./fiches.ts";
import { popplerVersion, readPdfPages } from "./pdf.ts";
import { readSheetCriteria } from "./spreadsheet.ts";
import { verifySources, type RuleReport } from "./verification.ts";

const referential = JSON.parse(readFileSync(PATHS.referential, "utf8")) as Referential;
const segments = segmentPages(readPdfPages(PATHS.pdf));
console.log(`pdftotext ${popplerVersion()}`);

const reports: RuleReport[] = verifySources(referential, readSheetCriteria(PATHS.xlsx), segments);
for (const report of reports) {
  if (report.errors.length === 0) console.log(`rule ${report.rule}: ok`);
  for (const error of report.errors) console.log(`rule ${report.rule}: ${error}`);
}
if (reports.some((report) => report.errors.length > 0)) process.exit(1);
