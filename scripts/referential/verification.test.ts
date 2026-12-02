import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PATHS } from "./build.ts";
import { segmentPages } from "./fiches.ts";
import { popplerVersion, readPdfPages } from "./pdf.ts";
import { readSheetCriteria } from "./spreadsheet.ts";
import { verifySources } from "./verification.ts";

test("the committed referential passes rules 7 and 8 with the installed pdftotext", { skip: popplerVersion() === null && "pdftotext not installed" }, () => {
  const ref = JSON.parse(readFileSync(PATHS.referential, "utf8"));
  const reports = verifySources(ref, readSheetCriteria(PATHS.xlsx), segmentPages(readPdfPages(PATHS.pdf)));
  assert.deepEqual(reports, [{ rule: "7", errors: [] }, { rule: "8", errors: [] }]);
});
