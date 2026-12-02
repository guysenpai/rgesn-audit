import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PATHS } from "./build.ts";
import { segmentPages } from "./fiches.ts";
import { popplerVersion, readPdfPages } from "./pdf.ts";
import { readSheetCriteria } from "./spreadsheet.ts";
import { CHECKS } from "../../src/checks/registry.ts";
import { verifyMapping, verifySources } from "./verification.ts";

test("the committed referential passes rules 7 and 8 with the installed pdftotext", { skip: popplerVersion() === null && "pdftotext not installed" }, () => {
  const ref = JSON.parse(readFileSync(PATHS.referential, "utf8"));
  const reports = verifySources(ref, readSheetCriteria(PATHS.xlsx), segmentPages(readPdfPages(PATHS.pdf)));
  assert.deepEqual(reports, [{ rule: "7", errors: [] }, { rule: "8", errors: [] }]);
});

test("the committed mapping passes rules 9 to 13 and counts its 6 requirements", () => {
  const ref = JSON.parse(readFileSync(PATHS.referential, "utf8"));
  const mapping = JSON.parse(readFileSync(PATHS.mapping, "utf8"));
  const { reports, coverage } = verifyMapping(mapping, ref, CHECKS);
  assert.deepEqual(reports, ["9", "10", "11", "12", "13"].map((rule) => ({ rule, errors: [] })));
  assert.equal(coverage?.reduce((total, row) => total + row.exigences, 0), 6);
  assert.equal(mapping.a_decouper.length, 76);
});
test("a malformed mapping yields a single 'mapping' report and no coverage", () => {
  const ref = JSON.parse(readFileSync(PATHS.referential, "utf8"));
  const { reports, coverage } = verifyMapping({ rgesn: "rgesn@2024" }, ref, CHECKS);
  assert.equal(reports.length, 1);
  assert.equal(reports[0]!.rule, "mapping");
  assert.ok(reports[0]!.errors.length > 0);
  assert.equal(coverage, null);
});
