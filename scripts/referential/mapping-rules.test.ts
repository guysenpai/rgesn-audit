import { test } from "node:test";
import assert from "node:assert/strict";
import type { Mapping, Referential, Requirement } from "../../src/referential/types.ts";
import * as m from "./mapping-rules.ts";

const crit = (id: string, extra = {}) => ({
  id, intitule: "Le service a-t-il des ressources dont il a le contrôle ?", note_7: false,
  sections: { objectif: [], mise_en_oeuvre: [{ type: "paragraphe", texte: "Ce critère s’applique uniquement aux fichiers texte." }],
    moyen_de_test: [{ type: "liste", elements: ["Documenter les protocoles dans la déclaration d’écoconception."] }], pour_aller_plus_loin: [] },
  ...extra,
});
const ref = { criteres: [crit("6.3"), crit("3.3", { note_7: true }), crit("3.5", { note_7: true })], familles: [] } as unknown as Referential;
const req = (id: string, extra: Partial<Requirement> = {}): Requirement => ({
  id, citations: [{ section: "moyen_de_test", texte: "Documenter les protocoles" }], portee: [{ section: "intitule", texte: "dont il a le contrôle" }],
  nature: "declaration", maille: "service", publication: false, seuils: [], checks: [], ...extra,
});
const mapping = (exigences: Mapping["exigences"], a_decouper = ["3.5"]): Mapping =>
  ({ rgesn: "rgesn@2024", mapping_rev: 1, retires: ["6.3/ancien"], a_decouper, exigences });

test("rule 9 finds citations and suggests the typographic apostrophe", () => {
  assert.deepEqual(m.checkCitations(mapping({ "6.3": [req("6.3/a")] }), ref), []);
  const bad = req("6.3/a", { citations: [{ section: "moyen_de_test", texte: "dans la déclaration d'écoconception" }] });
  assert.match(m.checkCitations(mapping({ "6.3": [bad] }), ref).join(), /6\.3\/a.*the section has: "dans la déclaration d’écoconception"/);
  const wrongSection = req("6.3/a", { citations: [{ section: "mise_en_oeuvre", texte: "Documenter les protocoles" }] });
  assert.match(m.checkCitations(mapping({ "6.3": [wrongSection] }), ref).join(), /6\.3\/a.*mise_en_oeuvre/);
});
test("rule 9 shows the text of the section when only apostrophes, spaces or accent encoding differ", () => {
  const citing = (texte: string, section = "moyen_de_test") => m.checkCitations(mapping({ "6.3": [req("6.3/a", { citations: [{ section, texte }] })] }), ref).join();
  assert.match(citing("Documenter  les protocoles"), /the section has: "Documenter les protocoles"/);
  assert.match(citing(`Documenter${String.fromCharCode(0xa0)}les protocoles`), /the section has: "Documenter les protocoles"/);
  assert.match(citing("dans la déclaration".normalize("NFD")), /the section has: "dans la déclaration"/);
  // The other way round: the PDF sometimes has a straight apostrophe where a writer types the typographic one.
  const straight = { criteres: [crit("6.3", { intitule: "N/A si le service n'inclut pas de phase d’inférence" })], familles: [] } as unknown as Referential;
  const typed = req("6.3/a", { portee: [{ section: "intitule", texte: "le service n’inclut pas" }] });
  assert.match(m.checkCitations(mapping({ "6.3": [typed] }), straight).join(), /the section has: "le service n'inclut pas"/);
});
test("rule 9 says where a citation stops matching, and rejects one that cuts a word", () => {
  const citing = (texte: string) => m.checkCitations(mapping({ "6.3": [req("6.3/a", { citations: [{ section: "moyen_de_test", texte }] })] }), ref).join();
  assert.match(citing("Documenter les protocoles utilisés"), /not found in moyen_de_test: "Documenter les protocoles utilisés" \(differs after "Documenter les protocoles "\)/);
  assert.match(citing("Documenter les proto"), /6\.3\/a: citation cuts a word in moyen_de_test: "Documenter les proto"/);
  assert.match(citing("ocumenter les protocoles"), /cuts a word/);
  assert.equal(citing("les protocoles dans la déclaration d’écoconception."), "");
});
test("rule 10: every criterion outside a_decouper has requirements with citations", () => {
  assert.match(m.checkCompleteness(mapping({ "6.3": [req("6.3/a")] }), ref).join(), /3\.3/);
  assert.match(m.checkCompleteness(mapping({ "6.3": [req("6.3/a", { citations: [] })], "3.3": [req("3.3/a")] }), ref).join(), /6\.3\/a/);
});
test("rule 11: note-7 criteria need a publication requirement, 3.5 excepted", () => {
  assert.match(m.checkPublication(mapping({ "3.3": [req("3.3/a")] }), ref).join(), /3\.3/);
  assert.deepEqual(m.checkPublication(mapping({ "3.3": [req("3.3/a", { publication: true })], "3.5": [req("3.5/a")] }, []), ref), []);
});
test("rule 12: unique ids, not retired, prefixed by their criterion, kebab-case", () => {
  const errors = m.checkRequirementIds(mapping({ "6.3": [req("6.3/a"), req("6.3/a"), req("6.3/ancien"), req("3.3/b"), req("6.3/Bad_Name")] })).join("\n");
  assert.match(errors, /6\.3\/a.*duplicate/);
  assert.match(errors, /6\.3\/ancien.*retires/);
  assert.match(errors, /3\.3\/b.*6\.3/);
  assert.match(errors, /6\.3\/Bad_Name/);
});
test("rule 13: cited checks exist and every registered check is cited", () => {
  const check = { id: "compression-texte@1", provenance: "mesure", reads: [], readsForRemediation: [], motifs: [], canEstablishConforme: true } as const;
  assert.deepEqual(m.checkRegistry(mapping({ "6.3": [req("6.3/a", { checks: ["compression-texte@1"] })] }), [check]), []);
  assert.match(m.checkRegistry(mapping({ "6.3": [req("6.3/a", { checks: ["inconnu@1"] })] }), [check]).join("\n"), /inconnu@1[\s\S]*compression-texte@1/);
});
test("coverage crosses nature and tooling, 9 rows", () => {
  const check = { id: "c@1", provenance: "mesure", reads: [], readsForRemediation: [], motifs: [], canEstablishConforme: false } as const;
  const rows = m.countCoverage(mapping({ "6.3": [req("6.3/a", { nature: "mesure", checks: ["c@1"] }), req("6.3/b")] }), [check]);
  assert.equal(rows.length, 9);
  assert.deepEqual(rows.filter((r) => r.exigences > 0), [
    { nature: "mesure", outillage: "propose", exigences: 1 },
    { nature: "declaration", outillage: "aucun", exigences: 1 },
  ]);
});
