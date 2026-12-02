import { test } from "node:test";
import assert from "node:assert/strict";
import type { Block } from "../../src/referential/types.ts";
import { blockTexts, parseBlocks, sectionText } from "./blocks.ts";

test("after a colon the paragraph goes on in lower case or inside a parenthesis, and stops otherwise", () => {
  assert.deepEqual(parseBlocks([
    "Publier un bilan visant a minima les indicateurs suivants :",
    "émissions de GES, consommation d’eau.",
  ]), [{ type: "paragraphe", texte: "Publier un bilan visant a minima les indicateurs suivants : émissions de GES, consommation d’eau." }]);
  assert.deepEqual(parseBlocks([
    "Choisir un pays avec une électricité bas carbone (source :",
    "Electricity Maps). Dans la mesure du possible.",
  ]), [{ type: "paragraphe", texte: "Choisir un pays avec une électricité bas carbone (source : Electricity Maps). Dans la mesure du possible." }]);
  assert.deepEqual(parseBlocks([
    "Support des formats d’image (WebP, AVIF) selon les navigateurs web :",
    "Une étude de Greenspector compare les formats.",
  ]), [
    { type: "paragraphe", texte: "Support des formats d’image (WebP, AVIF) selon les navigateurs web :" },
    { type: "paragraphe", texte: "Une étude de Greenspector compare les formats." },
  ]);
});
test("paragraph lines join until a line ends with . ? or !, or with a colon before a new sentence", () => {
  assert.deepEqual(parseBlocks([
    "Le critère est validé si les requêtes utilisent un mécanisme",
    "au niveau du frontend. Brotli ou GZIP sont",
    "conseillés.",
    "",
    "Second paragraphe :",
  ]), [
    { type: "paragraphe", texte: "Le critère est validé si les requêtes utilisent un mécanisme au niveau du frontend. Brotli ou GZIP sont conseillés." },
    { type: "paragraphe", texte: "Second paragraphe :" },
  ]);
});
test("bullets open items; a continuation must reach the item text column", () => {
  assert.deepEqual(parseBlocks([
    "Vérifier la mise en œuvre en s’assurant :",
    "     • Que la dernière version de TLS est bien",
    "         supportée.",
    "              - En HTTPS et non en HTTP.",
    "   Le critère est validé si le choix des protocoles",
    "   en assure sa pérennité.",
  ]), [
    { type: "paragraphe", texte: "Vérifier la mise en œuvre en s’assurant :" },
    { type: "liste", elements: ["Que la dernière version de TLS est bien supportée.", "En HTTPS et non en HTTP."] },
    { type: "paragraphe", texte: "Le critère est validé si le choix des protocoles en assure sa pérennité." },
  ]);
});
test("a 3+ space gap opens a table; rows run until an unindented line", () => {
  assert.deepEqual(parseBlocks([
    "AVIF : (source industrialempathy.com)",
    "                 JPEG                     WebP (compression avec perte)",
    "          50 (qualité faible)                    55 (qualité faible)",
    " inconnu",
    "Les formats sans perte.",
  ]), [
    { type: "paragraphe", texte: "AVIF : (source industrialempathy.com)" },
    { type: "tableau", lignes: ["JPEG WebP (compression avec perte)", "50 (qualité faible) 55 (qualité faible)", "inconnu"] },
    { type: "paragraphe", texte: "Les formats sans perte." },
  ]);
});
test("blockTexts and sectionText; tables are not quotable", () => {
  const blocks: Block[] = [
    { type: "paragraphe", texte: "A :" },
    { type: "liste", elements: ["b", "c"] },
    { type: "tableau", lignes: ["x y"] },
  ];
  assert.deepEqual(blockTexts(blocks[1]!), ["b", "c"]);
  assert.equal(sectionText(blocks), "A : b c");
});
