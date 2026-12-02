import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Block, Referential } from "../../src/referential/types.ts";
import { blockTexts } from "./blocks.ts";
import { PATHS } from "./build.ts";
import { popplerVersion } from "./pdf.ts";
import { CHECKS } from "../../src/checks/registry.ts";
import { readSourceFacts, verifyMapping, verifySources, type SourceFacts } from "./verification.ts";

// These tests run with any pdftotext: they are what protects the committed file in CI.
const skip = popplerVersion() === null && "pdftotext not installed";
const committed = JSON.parse(readFileSync(PATHS.referential, "utf8")) as Referential;
const facts = skip ? null : readSourceFacts();

test("the committed referential passes rules 7 and 8 with the installed pdftotext", { skip }, () => {
  assert.deepEqual(verifySources(committed, facts!), [{ rule: "7", errors: [] }, { rule: "8", errors: [] }]);
});

// Hand edits of the produced file or of what it is checked against: each must fail the named rule.
const crit = (ref: Referential, id: string) => ref.criteres.find((criterion) => criterion.id === id)!;
const paragraph = (blocks: Block[]) => blocks.find((block) => block.type === "paragraphe")!;
const ZERO = "0".repeat(64);
const HAND_EDITS: [name: string, rule: "7" | "8", edit: (ref: Referential, facts: SourceFacts) => void][] = [
  ["a list item removed (3.3)", "8", (ref) => { crit(ref, "3.3").sections.moyen_de_test.find((block) => block.type === "liste")!.elements.splice(2, 1); }],
  ["half a paragraph removed (6.4)", "8", (ref) => { const p = paragraph(crit(ref, "6.4").sections.mise_en_oeuvre); p.texte = p.texte.slice(0, Math.floor(p.texte.length / 2)); }],
  ["a block removed (1.1)", "8", (ref) => { crit(ref, "1.1").sections.mise_en_oeuvre.pop(); }],
  ["a whole section emptied (6.2)", "8", (ref) => { crit(ref, "6.2").sections.moyen_de_test = []; }],
  ["a table row removed (5.1)", "8", (ref) => { crit(ref, "5.1").sections.pour_aller_plus_loin.find((block) => block.type === "tableau")!.lignes.pop(); }],
  ["a section moved into another (6.2)", "8", (ref) => { const s = crit(ref, "6.2").sections; s.objectif.push(...s.moyen_de_test); s.moyen_de_test = []; }],
  ["blocks reversed (3.3)", "8", (ref) => { crit(ref, "3.3").sections.mise_en_oeuvre.reverse(); }],
  ["a paragraph copied into another section (6.3)", "8", (ref) => { const s = crit(ref, "6.3").sections; s.objectif.push(s.mise_en_oeuvre[0]!); }],
  ["a section replaced by another (1.2)", "8", (ref) => { const s = crit(ref, "1.2").sections; s.moyen_de_test = structuredClone(s.objectif); }],
  ["an empty title (1.1)", "7", (ref) => { crit(ref, "1.1").intitule = ""; }],
  ["a truncated title (1.1)", "8", (ref) => { const c = crit(ref, "1.1"); c.intitule = c.intitule.slice(0, 20); }],
  ["a shortened cible (2.5)", "8", (ref) => { crit(ref, "2.5").cible = "N/A"; }],
  ["no metiers (1.1)", "8", (ref) => { crit(ref, "1.1").metiers = []; }],
  ["no families", "8", (ref) => { ref.familles = []; }],
  ["an empty family introduction", "8", (ref) => { ref.familles[0]!.introduction = []; }],
  ["applicable_a_tous swapped (1.1, 1.7)", "7", (ref) => { crit(ref, "1.1").applicable_a_tous = false; crit(ref, "1.7").applicable_a_tous = true; }],
  ["a recorded sha256 changed", "7", (ref) => { ref.sources[0]!.sha256 = ZERO; }],
  ["pages changed (1.1)", "8", (ref) => { crit(ref, "1.1").pages = [20, 22]; }],
  ["famille changed (1.1)", "7", (ref) => { crit(ref, "1.1").famille = 2; }],
  ["two criteria swapped", "8", (ref) => { ref.criteres.splice(0, 2, ref.criteres[1]!, ref.criteres[0]!); }],
  ["note_7 swapped (1.1, 1.9)", "8", (ref) => { crit(ref, "1.1").note_7 = false; crit(ref, "1.9").note_7 = true; }],
  ["a known gap removed from ecarts-connus.json (5.4)", "8", (_, facts) => { facts.knownGaps.cibles = facts.knownGaps.cibles.filter((gap) => gap.id !== "5.4"); }],
  ["a pinned sha256 changed in the README", "7", (_, facts) => { facts.pinned.set(facts.sources[0]!.fichier, ZERO); }],
  ["a source file changed", "7", (_, facts) => { facts.sources[0]!.sha256 = ZERO; }],
  // Edits that keep every word in place and only change how the text is cut.
  ["two paragraphs merged (6.2)", "7", (ref) => { const blocks = crit(ref, "6.2").sections.mise_en_oeuvre; blocks.splice(0, 2, { type: "paragraphe", texte: [blocks[0]!, blocks[1]!].flatMap(blockTexts).join(" ") }); }],
  ["a list retyped as paragraphs (3.3)", "7", (ref) => { const blocks = crit(ref, "3.3").sections.moyen_de_test; blocks.splice(1, 1, ...blockTexts(blocks[1]!).map((texte): Block => ({ type: "paragraphe", texte }))); }],
  ["a table retyped as paragraphs (5.1)", "7", (ref) => { const s = crit(ref, "5.1").sections; s.pour_aller_plus_loin = s.pour_aller_plus_loin.flatMap((block): Block[] => block.type === "tableau" ? block.lignes.map((texte) => ({ type: "paragraphe", texte })) : [block]); }],
  ["two metiers merged (1.1)", "7", (ref) => { const c = crit(ref, "1.1"); c.metiers.splice(0, 2, `${c.metiers[0]}, ${c.metiers[1]}`); }],
  ["rgesn changed", "7", (ref) => { (ref as { rgesn: string }).rgesn = "rgesn@2023"; }],
  ["poppler changed", "7", (ref) => { ref.poppler = "1.0.0"; }],
  // The comparison in order ignores hyphens; the inclusion sees this one.
  ["a hyphen dropped inside a word", "8", (ref) => { const p = ref.criteres.flatMap((c) => Object.values(c.sections).flat()).filter((block) => block.type === "paragraphe").find((block) => /\p{L}-\p{L}/u.test(block.texte))!; p.texte = p.texte.replace(/(\p{L})-(\p{L})/u, "$1$2"); }],
];
for (const [name, rule, edit] of HAND_EDITS) {
  test(`rule ${rule} rejects: ${name}`, { skip }, () => {
    const ref = structuredClone(committed);
    const edited = structuredClone(facts!);
    edit(ref, edited);
    assert.notDeepEqual(verifySources(ref, edited).find((report) => report.rule === rule)!.errors, []);
  });
}

test("a malformed block yields a rule error, not a crash", { skip }, () => {
  const ref = structuredClone(committed);
  (crit(ref, "1.1").sections.objectif[0] as { type: string }).type = "paragraph";
  (ref.familles[0]!.introduction as unknown[]).push({ type: "liste", elements: "one string" });
  const reports = verifySources(ref, facts!);
  assert.equal(reports.length, 1);
  assert.match(reports[0]!.errors.join("\n"), /1\.1: objectif\[0\]: malformed block.*"paragraph"/);
  assert.match(reports[0]!.errors.join("\n"), /family 1: introduction\[1\]: malformed block/);
});

test("the committed mapping passes rules 9 to 13 and counts its requirements", () => {
  const ref = JSON.parse(readFileSync(PATHS.referential, "utf8"));
  const mapping = JSON.parse(readFileSync(PATHS.mapping, "utf8"));
  const { reports, coverage } = verifyMapping(mapping, ref, CHECKS);
  assert.deepEqual(reports, ["9", "10", "11", "12", "13"].map((rule) => ({ rule, errors: [] })));
  assert.equal(coverage?.reduce((total, row) => total + row.exigences, 0), Object.values(mapping.exigences).flat().length);
  assert.equal(mapping.a_decouper.length + Object.keys(mapping.exigences).length, 78);
});
test("a malformed mapping yields a single 'mapping' report and no coverage", () => {
  const ref = JSON.parse(readFileSync(PATHS.referential, "utf8"));
  const { reports, coverage } = verifyMapping({ rgesn: "rgesn@2024" }, ref, CHECKS);
  assert.equal(reports.length, 1);
  assert.equal(reports[0]!.rule, "mapping");
  assert.ok(reports[0]!.errors.length > 0);
  assert.equal(coverage, null);
});
