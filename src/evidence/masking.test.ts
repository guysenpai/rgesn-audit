import { test } from "node:test";
import assert from "node:assert/strict";
import { HEADER_WHITELIST, createTokenizer, findCanaries, maskHeaders, maskUrl } from "./masking.ts";

const tokenize = createTokenizer(Buffer.alloc(32, 1));
const url = (raw: string) => maskUrl(raw, tokenize).url;

test("the example of ADR-001 D9", () => {
  assert.deepEqual(maskUrl("https://api.exemple.fr/entreprises/4521/salaries?email=a.martin%40acme.fr&page=2", tokenize), {
    url: "https://api.exemple.fr/entreprises/{id}/salaries?email={v}&page={v}",
    jetons: ["45ea779d", "10f0166e", "e132270b"],
  });
});
test("a token depends on the key of the run", () => {
  assert.equal(createTokenizer(Buffer.alloc(32, 2))("4521"), "1ffd5447");
});
test("removes userinfo and fragment, keeps the port", () => {
  assert.equal(url("https://user:pw@h.fr:8443/a?debug#frag"), "https://h.fr:8443/a?debug");
});
test("id-shaped segments", () => {
  for (const segment of ["4821300977", "3f2b8c1e-9a4d-4e2b-8c1e-9a4d4e2b8c1e", "0123456789abcdef0123", "a.martin%40acme.fr", "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc"])
    assert.equal(url(`https://h.fr/x/${segment}/y`), "https://h.fr/x/{id}/y", segment);
});
test("ordinary segments are kept", () => {
  for (const path of ["/static/app.3f9a2b1c.js", "/v2/salaries", "/2024-rapport", "/"]) assert.equal(url(`https://h.fr${path}`), `https://h.fr${path}`);
});
test("kept segments and parameter names stay as written in the URL", () => {
  assert.equal(url("https://h.fr/caf%C3%A9/a%20b?x%5B%5D=1&y+z=2"), "https://h.fr/caf%C3%A9/a%20b?x%5B%5D={v}&y+z={v}");
});
test("a parameter without a value or with an empty value is kept as written", () => {
  assert.deepEqual(maskUrl("https://h.fr/a?debug&a=&b=1", tokenize), { url: "https://h.fr/a?debug&a=&b={v}", jetons: [tokenize("1")] });
});
test("a token is computed on the decoded value", () => {
  assert.deepEqual(maskUrl("https://h.fr/a.martin%40acme.fr?q=a+b%21", tokenize).jetons, [tokenize("a.martin@acme.fr"), tokenize("a b!")]);
});
test("a segment or a value that cannot be decoded is masked on its raw text", () => {
  assert.deepEqual(maskUrl("https://h.fr/100%?q=%E0%A4%A", tokenize), { url: "https://h.fr/{id}?q={v}", jetons: [tokenize("100%"), tokenize("%E0%A4%A")] });
});
test("a string that is not a URL is refused", () => {
  assert.throws(() => maskUrl("not a url", tokenize), TypeError);
});
test("headers: lower-case names, whitelist only", () => {
  assert.deepEqual(maskHeaders({ "Cache-Control": "no-store", Authorization: "Bearer x", "Set-Cookie": "sid=1", "x-user-email": "a@b.fr", "content-type": "text/html" }),
    { "cache-control": "no-store", "content-type": "text/html" });
});
test("the header whitelist is the seven names of ADR-001 D9", () => {
  assert.deepEqual(HEADER_WHITELIST, ["age", "cache-control", "content-encoding", "content-length", "content-type", "expires", "vary"]);
});
test("canaries are found raw, encoded and in any case", () => {
  assert.deepEqual(findCanaries("…/salaries/Camille-Martin?e=camille.martin%40temoin.test", ["4821300977", "camille-martin", "camille.martin@temoin.test"]), [1, 2]);
});
