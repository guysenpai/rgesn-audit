import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMapping, loadReferential, parseMapping } from "./load.ts";

test("the two data files load, and the mapping passes its own validation", () => {
  assert.equal(loadReferential().criteres.length, 78);
  const mapping = loadMapping();
  assert.equal(mapping.rgesn, "rgesn@2024");
  assert.ok(Object.keys(mapping.exigences).length > 0);
});
test("a mapping that fails its validation is refused, and the error carries every message", () => {
  const ids = loadReferential().criteres.map(({ id }) => id);
  const bad = { rgesn: "rgesn@2024", mapping_rev: 0, retires: [], a_decouper: ["9.9"], exigences: {} };
  assert.throws(() => parseMapping(bad, ids), (error) =>
    error instanceof Error && error.message.includes("mapping_rev: expected an integer >= 1") && error.message.includes("a_decouper: unknown criterion 9.9"));
  assert.throws(() => parseMapping("not a mapping", ids), /mapping: expected an object/);
});
test("a valid mapping is returned as it is", () => {
  const ok = { rgesn: "rgesn@2024", mapping_rev: 1, retires: [], a_decouper: ["1.1"], exigences: {} };
  assert.deepEqual(parseMapping(ok, ["1.1"]), ok);
});
