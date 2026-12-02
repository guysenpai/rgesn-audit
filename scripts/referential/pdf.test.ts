import { test } from "node:test";
import assert from "node:assert/strict";
import { readPdfPages, skipUnlessReferencePoppler } from "./pdf.ts";
import { parseNote7, parsePriorityLists } from "./lists.ts";

const PDF = "docs/rgesn/referentiel_general_ecoconception_des_services_numeriques_version_2024.pdf";
const skip = skipUnlessReferencePoppler();
const pages = skip ? [] : readPdfPages(PDF);

test("reads 131 pages, page 20 starts fiche 1.1", { skip }, () => {
  assert.equal(pages.length, 131);
  assert.match(pages[19]!, /^1\.1 Le service numérique/m);
});
test("note 7 lists 55 criteria", { skip }, () => {
  const ids = parseNote7(pages);
  assert.equal(ids.length, 55);
  assert.equal(ids[0], "1.1");
  assert.equal(ids.at(-1), "9.7");
  assert.ok(ids.includes("3.5") && ids.includes("6.2") && !ids.includes("6.3"));
});
test("priority lists: 78 entries, 4.3 twice, no 4.13", { skip }, () => {
  const entries = parsePriorityLists(pages);
  assert.equal(entries.length, 78);
  assert.deepEqual(entries.filter((e) => e.id === "4.3").map((e) => e.priorite), ["Prioritaire", "Recommandé"]);
  assert.equal(entries.some((e) => e.id === "4.13"), false);
  const count = (p: string) => entries.filter((e) => e.priorite === p).length;
  assert.deepEqual([count("Prioritaire"), count("Recommandé"), count("Modéré")], [30, 29, 19]);
});
test("explains a missing pdftotext", () => {
  const saved = process.env.PATH;
  process.env.PATH = "";
  try {
    assert.throws(() => readPdfPages(PDF), /pdftotext not found: install poppler-utils/);
  } finally {
    process.env.PATH = saved;
  }
});
