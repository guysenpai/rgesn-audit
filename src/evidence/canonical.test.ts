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

test("a refusal starts with the path of the value", () => {
  assert.throws(() => canonicalize({ x: [1.5] }), { message: /^x\[0\]: / });
  assert.throws(() => canonicalize({ a: { b: [0, new Date(0)] } }), { message: /^a\.b\[1\]: / });
  assert.throws(() => canonicalize(1.5), { message: /^\(root\): / });
});
test("a refusal names its reason", () => {
  assert.throws(() => canonicalize({ x: [1.5] }), { message: /: 1\.5 is not a safe integer/ });
  assert.throws(() => canonicalize([NaN]), { message: /: NaN is not a safe integer/ });
  assert.throws(() => canonicalize([2 ** 53]), { message: /: 9007199254740992 is not a safe integer/ });
  assert.throws(() => canonicalize({ x: new Map() }), { message: /: not a plain object \(Map\)/ });
  assert.throws(() => canonicalize({ x: [new Date(0)] }), { message: /: not a plain object \(Date\)/ });
  assert.throws(() => canonicalize([undefined]), { message: /: undefined is only allowed as an object member/ });
  assert.throws(() => canonicalize({ x: 10n }), { message: /: unsupported type bigint/ });
  assert.throws(() => canonicalize({ x: () => 0 }), { message: /: unsupported type function/ });
});
test("refuses an ill-formed string or key and names where", () => {
  assert.throws(() => canonicalize({ x: ["\ud800"] }), { message: /^x\[0\]: string is not well-formed UTF-16/ });
  assert.throws(() => canonicalize({ a: { "\udc00": 1 } }), { message: /^a: object key is not well-formed UTF-16/ });
  assert.equal(canonicalize({ x: "\ud83d\ude00" }), JSON.stringify({ x: "\ud83d\ude00" }));
});
test("orders keys by UTF-16 code unit, not by code point", () => {
  // U+10000 is the surrogate pair D800 DC00, so it sorts before U+E000 although its code point is larger.
  assert.equal(canonicalize({ "\uE000": 2, "\u{10000}": 1 }), '{"\u{10000}":1,"\uE000":2}');
});
test("a hole in an array is refused and -0 is written 0", () => {
  assert.throws(() => canonicalize([1, , 3]), { message: /^\[1\]: undefined/ });
  assert.equal(canonicalize({ n: -0 }), '{"n":0}');
});
test("a record that is not a plain object has no id", () => {
  for (const bad of [new Date(0), [1], new Map()]) assert.throws(() => contentId(bad), { message: /^\(root\): not a plain object/ });
});
