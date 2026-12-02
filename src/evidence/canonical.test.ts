import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalize, contentId, hashOf, rootOf } from "./canonical.ts";

test("sorts keys, keeps arrays in order, drops undefined", () => {
  assert.equal(canonicalize({ b: 1, a: [true, null, "é\n"], "€": { z: 0 }, skipped: undefined }), '{"a":[true,null,"é\\n"],"b":1,"€":{"z":0}}');
});
test("refuses anything that is not an integer, a string, a boolean, null, an array or a plain object", () => {
  for (const bad of [1.5, NaN, Infinity, 2 ** 53, 10n, () => 0, new Date(0), undefined]) assert.throws(() => canonicalize({ x: [bad] }), /x/);
});
test("hashes the canonical form", () => {
  assert.equal(hashOf({ a: 1 }), "sha256:015abd7f5cc57a2dd94b7590f04ad8084273905ee33ec5cebeae62276a97f862");
  assert.equal(hashOf([]), "sha256:4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945");
});
test("an id does not depend on the id field or on key order", () => {
  assert.equal(contentId({ id: "x", a: 1 }), hashOf({ a: 1 }));
  assert.equal(contentId({ b: 2, a: 1 }), contentId({ a: 1, b: 2 }));
});
test("a root does not depend on the order of the ids", () => {
  assert.equal(rootOf(["sha256:bb", "sha256:aa"]), "sha256:68b063b4168c6759edc61a789c9c2ecc2b8e75570c077ad770623e9c462066d2");
});
