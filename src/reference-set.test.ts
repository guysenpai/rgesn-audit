import { after, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Evaluation } from "./engine/types.ts";
import { canonicalize, isPlainObject } from "./evidence/canonical.ts";
import { replay } from "./replay.ts";

const SET = "test/sets/witness", EXPECTED = "test/sets/witness.evaluation.json";
const HINT = "the result changed without a version change: bump the check version, mapping_rev or the package version, then run RGESN_AUDIT_UPDATE_EXPECTED=1 npm test";
const sortie = mkdtempSync(join(tmpdir(), "rgesn-audit-"));
after(() => rmSync(sortie, { recursive: true, force: true }));

/** The evaluation an expected file holds; one that does not hold an evaluation is named, so that it is found and not taken for a change. */
function readExpected(file: string): Record<string, unknown> & { entrees: Record<string, unknown> } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new Error(`${file}: not an evaluation (${error instanceof Error ? error.message : String(error)})`, { cause: error });
  }
  if (!isPlainObject(parsed) || !isPlainObject(parsed.entrees)) throw new Error(`${file}: not an evaluation (no entrees)`);
  return { ...parsed, entrees: parsed.entrees };
}

/** Compares an evaluation with the expected file, which is rewritten only under `update` and a changed version (T24). */
function checkExpected(evaluation: Evaluation, file: string, update: boolean): void {
  const expected = existsSync(file) ? readExpected(file) : null;
  if (expected !== null && canonicalize(expected) === canonicalize(evaluation)) return;
  const versions = (entrees: Record<string, unknown>) => canonicalize([entrees.checks, entrees.mapping_rev, entrees.outil]);
  const mayRewrite = update && (expected === null || versions(expected.entrees) !== versions(evaluation.entrees));
  assert.ok(mayRewrite, expected === null ? `${file}: the expected file is missing: run RGESN_AUDIT_UPDATE_EXPECTED=1 npm test to write it` : HINT);
  writeFileSync(file, canonicalize(evaluation) + "\n");
}

test("the reference set still gives the committed evaluation (ADR-000 D19)", () => {
  const { evaluation, avertissements } = replay({ jeu: SET, sortie });
  assert.deepEqual(avertissements, []);
  assert.deepEqual(evaluation.criteres.filter((c) => c.exigences.length > 0).map((c) => `${c.id} ${c.verdict}`), ["1.3 conforme", "3.3 non_conforme", "6.2 non_conforme", "6.3 non_conforme"]);
  checkExpected(evaluation, EXPECTED, process.env.RGESN_AUDIT_UPDATE_EXPECTED === "1");
});
test("an expected file that is missing is said to be missing, and one that is not an evaluation is named", () => {
  const { evaluation } = replay({ jeu: SET, sortie });
  const missing = join(sortie, "absent.evaluation.json");
  assert.throws(() => checkExpected(evaluation, missing, false), { message: `${missing}: the expected file is missing: run RGESN_AUDIT_UPDATE_EXPECTED=1 npm test to write it` });
  assert.ok(!existsSync(missing));
  const malformed = join(sortie, "malformed.evaluation.json");
  for (const text of ["{", "[]", "{}", '{"entrees":null}']) {
    writeFileSync(malformed, text);
    assert.throws(() => checkExpected(evaluation, malformed, true), (error: Error) => error.message.startsWith(`${malformed}: not an evaluation`), text);
    assert.equal(readFileSync(malformed, "utf8"), text); // not rewritten
  }
  // A result that changed while the versions did not is still refused, even under RGESN_AUDIT_UPDATE_EXPECTED, and the file is kept.
  const changed = join(sortie, "changed.evaluation.json");
  const text = canonicalize({ ...evaluation, id: `sha256:${"0".repeat(64)}` }) + "\n";
  writeFileSync(changed, text);
  assert.throws(() => checkExpected(evaluation, changed, true), { message: HINT });
  assert.equal(readFileSync(changed, "utf8"), text);
});
