import { test } from "node:test";
import assert from "node:assert/strict";
import { CHECKS } from "../checks/registry.ts";
import { motifText } from "./texts.ts";

test("every motif a check declares, and the two of the engine, has a label and a remediation", () => {
  const codes = [...CHECKS.flatMap(({ motifs }) => motifs), "tout_sans_objet", "declaration_echue"];
  assert.ok(codes.length >= 9);
  for (const code of codes) {
    const { libelle, remediation } = motifText(code);
    assert.ok(libelle !== "" && remediation !== "", code);
  }
});
test("a code that has no text is an error that names it", () => {
  assert.throws(() => motifText("inconnu"), /"inconnu"/);
  assert.throws(() => motifText("toString"), /"toString"/);
});
