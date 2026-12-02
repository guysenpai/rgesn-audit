import { test } from "node:test";
import assert from "node:assert/strict";
import { validateMapping } from "./mapping.ts";

const IDS = ["3.3", "6.3", "6.2"];
const req = { id: "6.3/compression-texte", citations: [{ section: "moyen_de_test", texte: "x" }], portee: [], nature: "mesure",
  maille: "etape", publication: false, seuils: [], checks: [] };
const base = { rgesn: "rgesn@2024", mapping_rev: 1, retires: [], a_decouper: ["3.3", "6.2"], exigences: { "6.3": [req] } };

test("a well-formed mapping has no errors", () => {
  assert.deepEqual(validateMapping(base, IDS), []);
});
test("names the requirement and the field on a typo", () => {
  const { publication, ...rest } = req;
  const errors = validateMapping({ ...base, exigences: { "6.3": [{ ...rest, publiction: false, nature: "mesures" }] } }, IDS).join("\n");
  assert.match(errors, /6\.3\/compression-texte.*unknown field "publiction"/);
  assert.match(errors, /6\.3\/compression-texte.*publication/);
  assert.match(errors, /6\.3\/compression-texte.*nature.*"mesures"/);
});
test("rejects unknown criteria and overlap with a_decouper", () => {
  assert.match(validateMapping({ ...base, a_decouper: ["3.3", "6.2", "6.3"] }, IDS).join(), /6\.3.*a_decouper/);
  assert.match(validateMapping({ ...base, exigences: { "9.99": [] } }, IDS).join(), /9\.99/);
});
test("checks citation sections and threshold requirements", () => {
  const bad = { ...req, citations: [{ section: "objectif", texte: "x" }], seuils: [{ nom: "s", nature: "cite" }] };
  const errors = validateMapping({ ...base, exigences: { "6.3": [bad] } }, IDS).join("\n");
  assert.match(errors, /citations.*objectif/);
  assert.match(errors, /seuils.*citation/);
});
test("names a missing maille", () => {
  const { maille, ...rest } = req;
  assert.match(validateMapping({ ...base, exigences: { "6.3": [rest] } }, IDS).join("\n"), /6\.3\/compression-texte.*maille/);
});
test("a citation needs at least one word", () => {
  for (const texte of ["", " ", ".", "« »"]) {
    const bad = { ...req, citations: [{ section: "moyen_de_test", texte }] };
    assert.match(validateMapping({ ...base, exigences: { "6.3": [bad] } }, IDS).join("\n"), /citations\[0\]\.texte/, JSON.stringify(texte));
  }
});
test("something to publish is always a declaration", () => {
  const published = { ...req, publication: true };
  assert.match(validateMapping({ ...base, exigences: { "6.3": [published] } }, IDS).join("\n"), /6\.3\/compression-texte.*publication.*declaration/);
  assert.deepEqual(validateMapping({ ...base, exigences: { "6.3": [{ ...published, nature: "declaration" }] } }, IDS), []);
});
test("rejects a threshold name used twice, a malformed retired id and an empty profile", () => {
  const seuil = { nom: "max", nature: "declare" };
  const edited = { ...base, retires: ["6.3/ancien", "n'importe quoi"], exigences: { "6.3": [{ ...req, seuils: [seuil, seuil], profils: [""] }] } };
  const errors = validateMapping(edited, IDS).join("\n");
  assert.match(errors, /seuils\[1\].*"max".*twice/);
  assert.match(errors, /retires.*"n'importe quoi"/);
  assert.doesNotMatch(errors, /6\.3\/ancien/);
  assert.match(errors, /profils/);
});
test("rejects a check listed twice in a requirement", () => {
  const twice = { ...req, checks: ["compression-texte@1", "https@1", "compression-texte@1"] };
  const errors = validateMapping({ ...base, exigences: { "6.3": [twice] } }, IDS);
  assert.deepEqual(errors, ["exigences.6.3[0] (6.3/compression-texte): checks: compression-texte@1 is listed twice"]);
});
