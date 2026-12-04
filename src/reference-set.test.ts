import { after, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { canonicalize } from "./evidence/canonical.ts";
import { replay } from "./replay.ts";

const SET = "test/sets/witness", EXPECTED = "test/sets/witness.evaluation.json";
const HINT = "the result changed without a version change: bump the check version, mapping_rev or the package version, then run CONSTAT_UPDATE_EXPECTED=1 npm test";
const sortie = mkdtempSync(join(tmpdir(), "constat-"));
after(() => rmSync(sortie, { recursive: true, force: true }));

test("the reference set still gives the committed evaluation (ADR-000 D19)", () => {
  const { evaluation, avertissements } = replay({ jeu: SET, sortie });
  assert.deepEqual(avertissements, []);
  assert.deepEqual(evaluation.criteres.filter((c) => c.exigences.length > 0).map((c) => `${c.id} ${c.verdict}`), ["1.3 conforme", "3.3 non_conforme", "6.2 non_conforme", "6.3 non_conforme"]);
  const expected = existsSync(EXPECTED) ? JSON.parse(readFileSync(EXPECTED, "utf8")) : null;
  if (expected !== null && canonicalize(expected) === canonicalize(evaluation)) return;
  const versions = (entrees: { checks: string[]; mapping_rev: number; outil: string }) => canonicalize([entrees.checks, entrees.mapping_rev, entrees.outil]);
  const mayRewrite = process.env.CONSTAT_UPDATE_EXPECTED === "1" && (expected === null || versions(expected.entrees) !== versions(evaluation.entrees));
  assert.ok(mayRewrite, HINT);
  writeFileSync(EXPECTED, canonicalize(evaluation) + "\n");
});
