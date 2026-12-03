import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout } from "node:timers/promises";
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
test("a parameter name that cannot be decoded is hidden like a segment", () => {
  assert.deepEqual(maskUrl("https://h.fr/a?100%=1;x", tokenize), { url: "https://h.fr/a?{id}={v}", jetons: [tokenize("100%"), tokenize("1;x")] });
});
test("a URL that is not http(s), or not a URL, is refused without echoing the input", () => {
  for (const raw of ["data:text/plain,secret", "blob:https://h.fr/3f2b8c1e-9a4d-4e2b-8c1e-9a4d4e2b8c1e", "mailto:a@b.fr", "not a url"])
    assert.throws(
      () => maskUrl(raw, tokenize),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.equal(error.message, "not an http(s) URL");
        assert.equal("cause" in error, false);
        assert.equal("input" in error, false);
        return true;
      },
      raw,
    );
});
test("http and https are both accepted", () => {
  assert.equal(url("http://h.fr/a"), "http://h.fr/a");
  assert.equal(url("https://h.fr/a"), "https://h.fr/a");
});
test("a parameter name that has the shape of an id is replaced, with or without a value", () => {
  assert.deepEqual(maskUrl("https://h.fr/a?4821300977&jean.dupont%40acme.fr=1&debug&eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc=", tokenize), {
    url: "https://h.fr/a?{id}&{id}={v}&debug&{id}=",
    jetons: [tokenize("4821300977"), tokenize("jean.dupont@acme.fr"), tokenize("1"), tokenize("eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc")],
  });
});
test("path parameters are masked like query parameters", () => {
  assert.deepEqual(maskUrl("https://h.fr/app/page.jsp;jsessionid=5A3B9C/x", tokenize), { url: "https://h.fr/app/page.jsp;jsessionid={v}/x", jetons: [tokenize("5A3B9C")] });
  assert.deepEqual(maskUrl("https://h.fr/users/4521;v=2;flag;empty=;4821300977=z", tokenize), {
    url: "https://h.fr/users/{id};v={v};flag;empty=;{id}={v}",
    jetons: [tokenize("4521"), tokenize("2"), tokenize("4821300977"), tokenize("z")],
  });
  // The whole segment is tested first: an e-mail followed by parameters is one id.
  assert.deepEqual(maskUrl("https://h.fr/a.martin%40acme.fr;x=1", tokenize), { url: "https://h.fr/{id}", jetons: [tokenize("a.martin@acme.fr;x=1")] });
});
test("an id-shaped path parameter without a value is replaced", () => {
  assert.equal(url("https://h.fr/a;4821300977/x"), "https://h.fr/a;{id}/x");
});
test("+ is a space in a query parameter and a literal plus in a path parameter", () => {
  const identity = (value: string) => value;
  assert.deepEqual(maskUrl("https://h.fr/a;k=x+y/b", identity).jetons, ["x+y"]);
  assert.deepEqual(maskUrl("https://h.fr/a?k=x+y", identity).jetons, ["x y"]);
});
test("an e-mail with an encoded slash is still an e-mail", () => {
  assert.equal(url("https://h.fr/x/a%2Fb%40c.fr/y"), "https://h.fr/x/{id}/y");
});
test("a hostile segment does not make the e-mail shape slow", () => {
  const hostile = `a@${".".repeat(40_000)}@`;
  const start = performance.now();
  const masked = url(`https://h.fr/x/${hostile}/y`);
  assert.ok(performance.now() - start < 100, "took 100 ms or more");
  assert.equal(masked, `https://h.fr/x/${hostile}/y`);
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
test("a canary with a space is found form-encoded", () => {
  assert.deepEqual(findCanaries("?nom=Camille+Martin&x=1", ["Camille Martin", "Jean Dupont"]), [0]);
});
test("a canary is found under any percent-encoding, in any case", () => {
  assert.deepEqual(findCanaries("?n=O%27Brien", ["O'Brien"]), [0]);
  assert.deepEqual(findCanaries("?n=zo%c3%a9-martin", ["Zoé-Martin"]), [0]);
});
test("a malformed percent sequence in the text neither throws nor hides a real hit", () => {
  assert.deepEqual(findCanaries("?a=100%&b=%E0%A4%A&n=O%27Brien", ["O'Brien", "Jean"]), [0]);
});
test("a canary with a lone surrogate is not found and does not throw", () => {
  assert.deepEqual(findCanaries("abc", ["\ud800", "abc"]), [1]);
});

// Final wave, A8.
test("a percent run that is not UTF-8 is read byte by byte, as Latin-1", () => {
  assert.deepEqual(findCanaries("?n=Zo%E9-Martin", ["Zoé-Martin", "Jean-Dupont"]), [0]);
  assert.deepEqual(findCanaries("?a=%E0%A4&n=O%27Brien", ["O'Brien"]), [0]); // a truncated sequence next to a real hit
});
test("a canary encoded twice or more is found", () => {
  assert.deepEqual(findCanaries("?e=camille.martin%2540temoin.test", ["camille.martin@temoin.test"]), [0]);
  let encoded = "camille.martin@temoin.test";
  for (let pass = 0; pass < 20; pass++) encoded = encodeURIComponent(encoded);
  assert.deepEqual(findCanaries(`?e=${encoded}`, ["camille.martin@temoin.test"]), [0]);
  assert.deepEqual(findCanaries("?n=Camille%252BMartin", ["Camille Martin"]), [0]); // + read as a space once decoded
});
test("a canary is found whatever the Unicode normalization of the text or of the canary", () => {
  const composed = "Zo\u00e9-Martin", decomposed = "Zoe\u0301-Martin";
  assert.deepEqual(findCanaries(`?n=${decomposed}`, [composed]), [0]);
  assert.deepEqual(findCanaries(`?n=${composed}`, [decomposed]), [0]);
  assert.deepEqual(findCanaries("?n=Zoe%CC%81-Martin", [composed]), [0]);
});
test("the search never throws and ends, whatever the text", () => {
  for (const text of ["%", "%%%", "%25%", "%E0%A4%A", "%25E9", "a\ud800b%ED%A0%80", "%".repeat(10_000), "%25".repeat(10_000)]) {
    assert.doesNotThrow(() => findCanaries(text, ["Zoé-Martin", "\ud800"]), JSON.stringify(text.slice(0, 20)));
  }
  // A long chain encoded once per 25, plain or with its digits encoded too: decoded at once, not one 25 per round.
  for (const chain of ["%" + "25".repeat(50_000) + "41zz", "%25" + "%32%35".repeat(20_000) + "%34%31zz"]) {
    const start = performance.now();
    assert.deepEqual(findCanaries(chain, ["Azz"]), [0]);
    assert.ok(performance.now() - start < 500, "took 500 ms or more");
  }
});

// Final wave, A9: stricter than the list of ADR-001 D9.
test("an id followed by an extension is masked and keeps its extension; the token is the id's", () => {
  const avatar = "3f2b8c1e9a4d4e2b8c1e9a4d4e2b8c1e";
  assert.deepEqual(maskUrl("https://h.fr/factures/4521.pdf", tokenize), { url: "https://h.fr/factures/{id}.pdf", jetons: [tokenize("4521")] });
  assert.deepEqual(maskUrl(`https://h.fr/avatars/${avatar}.png`, tokenize), { url: "https://h.fr/avatars/{id}.png", jetons: [tokenize(avatar)] });
  assert.equal(url("https://h.fr/r/1985-03-12.json"), "https://h.fr/r/{id}.json");
});
test("digits with separators are an id: phone numbers, dates, dotted numbers", () => {
  for (const segment of ["+33612345678", "1985-03-12", "12.345.678", "06%2012%2034%2056%2078", "1_2", "7"]) assert.equal(url(`https://h.fr/x/${segment}/y`), "https://h.fr/x/{id}/y", segment);
});
test("sixteen letters and digits or more, one digit at least, are an id: IBAN, ULID, opaque tokens", () => {
  for (const segment of ["FR7630006000011234567890189", "01ARZ3NDEKTSV4RRFFQ69G5FAV", "aB3dE5gH7jK9mN1p"]) assert.equal(url(`https://h.fr/x/${segment}/y`), "https://h.fr/x/{id}/y", segment);
});
test("what has none of these shapes is still kept", () => {
  for (const path of ["/static/app.3f9a2b1c.js", "/v2/salaries", "/2024-rapport", "/release-notes", "/abcdefghijklmnopqrstuvwxyz", "/fichier.tar.gz",
    "/4521.extension", "/aB3dE5gH7jK9mN1", "/-12", "/12-", "/.pdf"]) assert.equal(url(`https://h.fr${path}`), `https://h.fr${path}`, path);
});
test("a hostile segment of 100,000 characters does not make the shapes slow", () => {
  for (const hostile of ["1".repeat(100_000) + "x", "1 ".repeat(50_000) + "x", "a".repeat(100_000) + "1-", "1".repeat(100_000) + ".x-y", "+" + "1.".repeat(50_000)]) {
    const start = performance.now();
    url(`https://h.fr/x/${hostile}/y`);
    assert.ok(performance.now() - start < 100, "took 100 ms or more");
  }
});
test("a canary that holds an escape is still found in the text decoded once", () => {
  assert.deepEqual(findCanaries("?n=a%2520b-canari", ["a%20b-canari"]), [0]);
});

// Part 2, Task 0: the decoding is bounded. One level encodes every byte of the level below, so that no chain of %25 can collapse it.
const encodeEveryByte = (text: string) => [...Buffer.from(text, "utf8")].map((byte) => `%${byte.toString(16).toUpperCase().padStart(2, "0")}`).join("");
test("a canary encoded five times is found, six times is not", () => {
  const canary = "camille.martin@temoin.test";
  let encoded = canary;
  for (let level = 1; level <= 6; level++) {
    encoded = encodeEveryByte(encoded);
    assert.deepEqual(findCanaries(`?e=${encoded}`, [canary]), level <= 5 ? [0] : [], `level ${level}`);
  }
});
test("a text that loses one escape per decoding round is searched without the test timing out", { timeout: 2_000 }, async () => {
  const hostile = "%4" + "%3".repeat(99_999) + "1"; // 200,001 characters: %4%3%31 → %4%31 → %41 → A
  assert.deepEqual(findCanaries(`${hostile}?e=camille.martin%40temoin.test`, ["camille.martin@temoin.test", "4821300977"]), [0]);
  await setTimeout(0); // a timeout cannot stop synchronous code: yielding to the timers lets an expired one fail the test
});
