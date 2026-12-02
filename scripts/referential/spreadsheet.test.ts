import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeXmlEntities, readSheetCriteria } from "./spreadsheet.ts";

const XLSX = "docs/rgesn/rgesn_2024_outil_declaration_ecoconception.xlsx";

test("reads the 78 criterion rows in sheet order", () => {
  const rows = readSheetCriteria(XLSX);
  assert.equal(rows.length, 78);
  assert.equal(new Set(rows.map((r) => r.id)).size, 78);
  assert.equal(rows[0]!.id, "1.1");
  assert.equal(rows.at(-1)!.id, "9.7");
});
test("reads priority, difficulty and the normalized cible", () => {
  const byId = new Map(readSheetCriteria(XLSX).map((r) => [r.id, r]));
  assert.equal(byId.get("6.3")!.priorite, "Modéré");
  assert.equal(byId.get("6.3")!.difficulte, "Faible");
  assert.equal(byId.get("4.13")!.priorite, "Prioritaire");
  assert.equal(byId.get("4.3")!.priorite, "Recommandé");
  assert.equal(byId.get("2.5")!.cible, "N/A si le service numérique ne propose d’interface utilisateur sur écran");
  assert.equal(byId.get("4.1")!.cible, "Applicable à tous les services");
});
test("decodes XML entities", () => {
  assert.equal(decodeXmlEntities("a &amp; b &lt;c&gt; &quot;&apos; &#233;&#xE9;"), "a & b <c> \"' éé");
});
test("explains a missing unzip", () => {
  const saved = process.env.PATH;
  process.env.PATH = "";
  try {
    assert.throws(() => readSheetCriteria(XLSX), /unzip not found: install unzip/);
  } finally {
    process.env.PATH = saved;
  }
});
