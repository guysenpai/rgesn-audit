import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Criterion, Priority, Referential } from "../../src/referential/types.ts";
import type { Segment } from "./fiches.ts";
import type { SheetCriterion } from "./spreadsheet.ts";
import * as r from "./source-rules.ts";

const H = (c: string) => c.repeat(64);
const row = (id: string, priorite: Priority = "Modéré", cible = "C"): SheetCriterion =>
  ({ id, intitule: `T${id}`, priorite, difficulte: "Faible", cible });

test("rule 1 reads the real README", () => {
  const pinned = r.readPinnedHashes(readFileSync("docs/rgesn/README.md", "utf8"));
  assert.equal(pinned.size, 2);
  assert.equal(pinned.get("rgesn_2024_outil_declaration_ecoconception.xlsx"), "709b8098f51b7f90144cd037bd75c526165cb452be9a42af31d4a48ee3e37d9a");
});
test("rule 1 fails when a source has no pinned hash, and on a mismatch", () => {
  const pinned = new Map([["a.pdf", H("a")]]);
  assert.match(r.checkSourceHashes(pinned, new Map([["a.pdf", H("a")], ["b.xlsx", H("b")]])).join("\n"), /b\.xlsx: no pinned sha256/);
  assert.match(r.checkSourceHashes(pinned, new Map([["a.pdf", H("c")]])).join("\n"), /a\.pdf: sha256 c+ differs from pinned a+/);
  assert.deepEqual(r.checkSourceHashes(pinned, new Map([["a.pdf", H("a")]])), []);
});
test("rule 2 requires the same 78 ids", () => {
  const ids = Array.from({ length: 78 }, (_, i) => `${1 + Math.floor(i / 10)}.${(i % 10) + 1}`);
  assert.deepEqual(r.checkSameIds(ids, [...ids].reverse()), []);
  const errors = r.checkSameIds(ids, [...ids.slice(1), "9.99"]).join("\n");
  assert.match(errors, /1\.1.*only in the fiches/);
  assert.match(errors, /9\.99.*only in the spreadsheet/);
  assert.match(r.checkSameIds(ids.slice(1), ids.slice(1)).join("\n"), /expected 78/);
});
test("rule 3 compares titles", () => {
  assert.deepEqual(r.checkTitles([{ id: "1.1", intitule: "T1.1" }], [row("1.1")]), []);
  assert.match(r.checkTitles([{ id: "1.1", intitule: "Autre" }], [row("1.1")]).join(), /1\.1/);
});
test("rule 4 reports new and vanished gaps", () => {
  const gaps = r.computeGaps([{ id: "1.1", cible: "A" }, { id: "1.2", cible: "C" }], [row("1.1"), row("1.2", "Prioritaire")],
    [{ id: "1.1", priorite: "Modéré" }, { id: "1.2", priorite: "Modéré" }]);
  assert.deepEqual(gaps, {
    cibles: [{ id: "1.1", fiche: "A", tableur: "C" }],
    priorites: [{ id: "1.2", listes: ["Modéré"], tableur: "Prioritaire" }],
  });
  assert.deepEqual(r.checkKnownGaps(gaps, gaps), []);
  const errors = r.checkKnownGaps(gaps, { cibles: [], priorites: [{ id: "4.3", listes: [], tableur: "Modéré" }] }).join("\n");
  assert.match(errors, /new gap.*1\.1/);
  assert.match(errors, /known gap no longer present.*4\.3/);
});
test("rule 5 counts priorities and the total weight", () => {
  const make = (p: number, r_: number, m: number) => [
    ...Array(p).fill({ priorite: "Prioritaire" }), ...Array(r_).fill({ priorite: "Recommandé" }), ...Array(m).fill({ priorite: "Modéré" }),
  ];
  assert.deepEqual(r.checkPriorityCounts(make(30, 29, 19)), []);
  assert.match(r.checkPriorityCounts(make(31, 28, 19)).join("\n"), /30\/29\/19/);
});
test("rule 6 expects 18 criteria applicable to all", () => {
  const make = (n: number) => Array.from({ length: 78 }, (_, i) => ({ applicable_a_tous: i < n }));
  assert.deepEqual(r.checkApplicableToAll(make(18)), []);
  assert.match(r.checkApplicableToAll(make(17)).join(), /18/);
});
test("rule 7 compares priority and difficulty with the spreadsheet", () => {
  const crit = { id: "1.1", priorite: "Modéré", difficulte: "Faible" } as unknown as Criterion;
  assert.deepEqual(r.checkSheetMetadata([crit], [row("1.1")]), []);
  assert.match(r.checkSheetMetadata([{ ...crit, priorite: "Prioritaire" }], [row("1.1")]).join(), /1\.1.*priorite/);
});
test("rule 8 finds every text in the fresh PDF text and reports a hand edit", () => {
  const segment: Segment = { kind: "fiche", id: "1.1", pages: [20, 20], lines: ["1.1 Titre ?", "   Cible : Tous", "Métiers concernés : Dev", "OBJECTIF", "Un texte", "sur deux lignes."] };
  const crit = { id: "1.1", intitule: "Titre ?", cible: "Tous", metiers: ["Dev"], pages: [20, 20],
    sections: { objectif: [{ type: "paragraphe", texte: "Un texte sur deux lignes." }], mise_en_oeuvre: [], moyen_de_test: [], pour_aller_plus_loin: [] } } as unknown as Criterion;
  const ref = { criteres: [crit], familles: [] } as unknown as Referential;
  assert.deepEqual(r.checkTextInPdf(ref, [segment]), []);
  const edited = { ...crit, sections: { ...crit.sections, objectif: [{ type: "paragraphe", texte: "Un texte corrigé." }] } } as Criterion;
  assert.match(r.checkTextInPdf({ ...ref, criteres: [edited] }, [segment]).join(), /1\.1: text not found in the PDF: "Un texte corrigé\." \(differs after "Un texte "\)/);
});
