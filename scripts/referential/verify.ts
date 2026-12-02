// CI command: checks the committed referential (ADR-002 D7). Run with `npm run verify:referential`.
import { readFileSync } from "node:fs";
import { CHECKS } from "../../src/checks/registry.ts";
import type { Referential } from "../../src/referential/types.ts";
import { PATHS } from "./build.ts";
import { popplerVersion } from "./pdf.ts";
import { readSourceFacts, verifyMapping, verifySources, type RuleReport } from "./verification.ts";

const referential = JSON.parse(readFileSync(PATHS.referential, "utf8")) as Referential;
console.log(`pdftotext ${popplerVersion()}`);

const mapping: unknown = JSON.parse(readFileSync(PATHS.mapping, "utf8"));
const { reports: mappingReports, coverage } = verifyMapping(mapping, referential, CHECKS);
const reports: RuleReport[] = [...verifySources(referential, readSourceFacts()), ...mappingReports];
for (const report of reports) {
  if (report.errors.length === 0) console.log(`rule ${report.rule}: ok`);
  for (const error of report.errors) console.log(`rule ${report.rule}: ${error}`);
}
// The count of ADR-002 D6: requirements by nature and by tooling.
for (const row of coverage ?? []) console.log(`${row.nature} / ${row.outillage}: ${row.exigences}`);
if (coverage !== null) console.log(`a_decouper: ${(mapping as { a_decouper: string[] }).a_decouper.length} criteria`);
if (reports.some((report) => report.errors.length > 0)) process.exit(1);
