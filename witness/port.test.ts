import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePort } from "./port.ts";

test("without PORT the witness takes port 8787", () => assert.equal(parsePort({}), 8787));
for (const [value, port] of [["0", 0], ["4000", 4000], ["65535", 65535]] as const) {
  test(`PORT=${value} is port ${port}`, () => assert.equal(parsePort({ PORT: value }), port));
}
for (const value of ["abc", "-1", "65536", "80.5", "", " 80", "0x50", "80\n"]) {
  test(`PORT=${JSON.stringify(value)} is refused with one line`, () =>
    assert.throws(() => parsePort({ PORT: value }), { message: /^PORT must be an integer from 0 to 65535, got [^\n]*$/ }));
}
