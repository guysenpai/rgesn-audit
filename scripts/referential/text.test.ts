import { test } from "node:test";
import assert from "node:assert/strict";
import { compareIds, joinLines, normalizeText } from "./text.ts";

// Built from code points so the invisible characters cannot be lost in an editor.
const NBSP = String.fromCharCode(0xa0);
const NARROW_NBSP = String.fromCharCode(0x202f);
const COMBINING_ACUTE = String.fromCharCode(0x301);

test("normalizeText collapses all whitespace, NBSP included, and trims", () => {
  assert.equal(normalizeText(`  N/A${NBSP}si  le\tservice ${NARROW_NBSP} numérique `), "N/A si le service numérique");
});
test("normalizeText applies NFC", () => {
  const decomposed = `e${COMBINING_ACUTE}te${COMBINING_ACUTE}`;
  assert.equal(decomposed.length, 5);
  assert.equal(normalizeText(decomposed), "été");
  assert.equal(normalizeText(decomposed).length, 3);
});
test("joinLines trims lines, skips blank ones and joins with one space", () => {
  assert.equal(joinLines(["   Le critère est validé si", "  ", "  le choix  "]), "Le critère est validé si le choix");
});
test("joinLines adds no space after a line-end hyphen", () => {
  assert.equal(joinLines(["vis-", "   à-vis"]), "vis-à-vis");
});
test("compareIds follows the official numbering", () => {
  assert.deepEqual(["2.1", "1.10", "1.9"].sort(compareIds), ["1.9", "1.10", "2.1"]);
});
test("joinLines keeps the space after a dash that stands alone at a line end", () => {
  assert.equal(joinLines(["(Dossier législatif en version repliée) -", "   Assemblée nationale"]), "(Dossier législatif en version repliée) - Assemblée nationale");
});
