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

// Part 2, Task 0: whatever an earlier version of the search found, this one finds. Each rewrite lost a spelling, so the earlier ways
// of searching are copied here from the history of masking.ts, as oracles, and kept in this file only.
const decodeOrNull = (text: string) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
};
const EARLIER_SEARCHES: Record<string, (text: string, canaries: readonly string[]) => number[]> = {
  // 5b1f7e3: the canary as written, percent-encoded, or form-encoded, looked up in the text as written.
  "5b1f7e3": (text, canaries) => {
    const haystack = text.toLowerCase();
    return canaries.flatMap((canary, index) => {
      const encoded = encodeURIComponent(canary).toLowerCase();
      return [canary.toLowerCase(), encoded, encoded.replaceAll("%20", "+")].some((form) => haystack.includes(form)) ? [index] : [];
    });
  },
  // ea93897, the version before 23bb71f: the text as written and decoded once, a run that is not UTF-8 left as written, no normalization.
  "ea93897": (text, canaries) => {
    const decoded = text.replace(/(?:%[0-9a-f]{2})+/gi, (run) => decodeOrNull(run) ?? run);
    const haystacks = [text, decoded, decoded.replaceAll("+", " ")].map((form) => form.toLowerCase());
    return canaries.flatMap((canary, index) => (haystacks.some((haystack) => haystack.includes(canary.toLowerCase())) ? [index] : []));
  },
  // d6483ab, the search before this task (it contains 23bb71f): decoded once with an invalid run read as Latin-1, and decoded until it
  // stops changing, compared in NFC and NFD. Two losses are allowed: a canary encoded more than five times (point 1), and what only
  // normalizing a run of more than 30 combining marks brings out (fix round 1, the run is left as written). No row of the table needs either.
  "d6483ab": (text, canaries) => {
    const latin1 = (run: string) => run.replace(/%([0-9a-f]{2})/gi, (_escape, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
    const decodeRuns = (text: string) => text.replace(/(?:%[0-9a-f]{2})+/gi, (run) => decodeOrNull(run) ?? latin1(run));
    const decodeOnce = (text: string) => decodeRuns(text.replace(/%(?:25)+(?=[0-9a-f]{2})/gi, "%"));
    let fully = text;
    for (let next = decodeOnce(fully); next !== fully; next = decodeOnce(fully)) fully = next;
    const forms = [text, ...[decodeRuns(text), fully].flatMap((decoded) => [decoded, decoded.replaceAll("+", " ")])].map((form) => form.toLowerCase());
    return canaries.flatMap((canary, index) =>
      (["NFC", "NFD"] as const).some((normal) => forms.some((form) => form.normalize(normal).includes(canary.toLowerCase().normalize(normal)))) ? [index] : []);
  },
};
// An earlier search that threw (encodeURIComponent on a lone surrogate) found nothing.
const foundBefore = (search: (text: string, canaries: readonly string[]) => number[], text: string, canary: string) => {
  try {
    return search(text, [canary]).length > 0;
  } catch {
    return false;
  }
};

const encodeOrSelf = (text: string) => (text.isWellFormed() ? encodeURIComponent(text) : text);
const latin1Escapes = (text: string) => [...text].map((char) => (char === " " || (char > "\u007f" && char <= "\u00ff") ? `%${char.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}` : char)).join("");
const SPELLINGS: readonly ((canary: string) => string)[] = [
  (canary) => canary,
  (canary) => canary.toUpperCase(),
  (canary) => [...canary].map((char, rank) => (rank % 2 === 0 ? char.toUpperCase() : char.toLowerCase())).join(""),
  (canary) => canary.normalize("NFC"),
  (canary) => canary.normalize("NFD"),
  (canary) => encodeOrSelf(canary),
  (canary) => encodeOrSelf(canary).replace(/%[0-9A-F]{2}/g, (escape) => escape.toLowerCase()),
  (canary) => encodeOrSelf(canary).replaceAll("%20", "+"),
  (canary) => encodeOrSelf(canary.normalize("NFD")),
  (canary) => encodeOrSelf(encodeOrSelf(canary)),
  (canary) => encodeOrSelf(encodeOrSelf(encodeOrSelf(canary))),
  (canary) => encodeEveryByte(canary),
  (canary) => encodeEveryByte(encodeEveryByte(canary)),
  (canary) => latin1Escapes(canary),
  (canary) => JSON.stringify(canary).slice(1, -1),
];
// Every loss so far was at a boundary: invalid or cut escapes, a lone %, combining marks, before and after the canary.
const BEFORE = ["", "?n=", "%", "%FF", "%C3", "%E0%A4", "x\u0301", "\u0323", "+"];
const AFTER = ["", "&x=1", "%", "%2", "%FF", "%C3", "%C3%A", "%E0%A4", "\u0301", "\u0323", "+"];
const PLAIN_CANARIES = ["camille.martin@temoin.test", "Zo\u00e9", "Zo\u00e9-Martin", "Zoe\u0301-Martin", "\u00c9lodie Dupont", "Camille Martin", "O'Brien-Smith",
  "4821300977", "a%20b-canari", "x%FFy z", "Ann \"Zo\u00e9\" Lee", "back\\slash-canari", "\ud800"];
// The kernel also searches each canary as JSON writes it, a quote or a backslash escaped.
const TABLE_CANARIES = [...PLAIN_CANARIES, ...PLAIN_CANARIES.map((canary) => JSON.stringify(canary).slice(1, -1)).filter((form) => !PLAIN_CANARIES.includes(form))];
// The cases written elsewhere in this file, and the two of the brief.
const WRITTEN_CASES: readonly [string, readonly string[]][] = [
  ["…/salaries/Camille-Martin?e=camille.martin%40temoin.test", ["4821300977", "camille-martin", "camille.martin@temoin.test"]],
  ["?nom=Camille+Martin&x=1", ["Camille Martin", "Jean Dupont"]], ["?n=O%27Brien", ["O'Brien"]], ["?n=zo%c3%a9-martin", ["Zo\u00e9-Martin"]],
  ["?a=100%&b=%E0%A4%A&n=O%27Brien", ["O'Brien", "Jean"]], ["abc", ["\ud800", "abc"]], ["?n=Zo%E9-Martin", ["Zo\u00e9-Martin", "Jean-Dupont"]],
  ["?a=%E0%A4&n=O%27Brien", ["O'Brien"]], ["?e=camille.martin%2540temoin.test", ["camille.martin@temoin.test"]], ["?n=Camille%252BMartin", ["Camille Martin"]],
  ["?n=Zoe\u0301-Martin", ["Zo\u00e9-Martin"]], ["?n=Zo\u00e9-Martin", ["Zoe\u0301-Martin"]], ["?n=Zoe%CC%81-Martin", ["Zo\u00e9-Martin"]],
  ["?n=a%2520b-canari", ["a%20b-canari"]], ["Zo\u00e9\u0323-x", ["Zo\u00e9"]], ["x%FFy%20z", ["x%FFy z"]],
];

test("the search finds every spelling that an earlier version of it found, and never throws", () => {
  const rows: [string, string][] = WRITTEN_CASES.flatMap(([text, canaries]) => canaries.map((canary): [string, string] => [text, canary]));
  for (const canary of TABLE_CANARIES) for (const spell of SPELLINGS) for (const before of BEFORE) for (const after of AFTER) rows.push([before + spell(canary) + after, canary]);
  const missed = rows.flatMap(([text, canary]) => {
    const lostFrom = Object.keys(EARLIER_SEARCHES).filter((version) => foundBefore(EARLIER_SEARCHES[version]!, text, canary));
    return lostFrom.length > 0 && findCanaries(text, [canary]).length === 0 ? [`${JSON.stringify(text)} ${JSON.stringify(canary)} (found by ${lostFrom.join(", ")})`] : [];
  });
  assert.ok(rows.length > 19_000, `${rows.length} rows`);  assert.deepEqual(missed.slice(0, 20), [], `${missed.length} of ${rows.length} rows missed`);
});
test("the spellings that the rewrites lost are found again", () => {
  assert.deepEqual(findCanaries("Zo\u00e9\u0323-x", ["Zo\u00e9"]), [0]); // followed by a combining mark that composes and reorders
  assert.deepEqual(findCanaries("x%FFy%20z", ["x%FFy z"]), [0]); // holds an escape that is not UTF-8, while another part is encoded
  assert.deepEqual(findCanaries("?n=Zo%C3%A9%C3%A", ["Zo\u00e9"]), [0]); // encoded, then cut in the middle of the next character
  assert.deepEqual(findCanaries("?n=%FF%C3%89lodie%20Dupont", ["\u00c9lodie Dupont"]), [0]); // encoded, right after a byte that is not UTF-8
});

// Part 2, Task 0, follow-up: normalizing reorders a run of combining marks in a time that grows with the square of its length.
// Two marks of different classes (acute 230, dot below 220), so that every pair is reordered: a run of one mark alone is fast.
const MARK_PAIR = "\u0301\u0323";
test("a canary written plainly among 200,000 combining marks is found without the test timing out", { timeout: 2_000 }, async () => {
  const run = MARK_PAIR.repeat(50_000); // 100,000 marks on each side
  assert.deepEqual(findCanaries(`${run}camille.martin@temoin.test${run}`, ["camille.martin@temoin.test", "4821300977"]), [0]);
  await setTimeout(0); // a timeout cannot stop synchronous code: yielding to the timers lets an expired one fail the test
});
test("the same with the marks percent-encoded", { timeout: 2_000 }, async () => {
  const run = encodeURIComponent(MARK_PAIR).repeat(50_000); // %CC%81%CC%A3
  assert.deepEqual(findCanaries(`${run}camille.martin@temoin.test${run}`, ["camille.martin@temoin.test", "4821300977"]), [0]);
  await setTimeout(0);
});
test("a run of more than 30 combining marks is left as written; the text around it is still normalized", () => {
  // After Zoe, an acute (class 230) then a dot below (class 220): normalizing puts the dot below first, next to the e.
  const marks = (count: number) => "\u0301\u0323" + "\u0301".repeat(count - 2);
  const withDot = "Martin-Zo\u1eb9", withAcute = "Martin-Zoe\u0301";
  // A run of 30 is normalized with the rest: the dot below reaches the e; the acute next to the e as written is found too.
  assert.deepEqual(findCanaries(`?n=Martin-Zoe${marks(30)}`, [withDot, withAcute]), [0, 1]);
  // A run of 31 is left as written: the e keeps the acute next to it, and the dot below never reaches it.
  assert.deepEqual(findCanaries(`?n=Martin-Zoe${marks(31)}`, [withDot, withAcute]), [1]);
  // What stands next to the run is still normalized: a canary in the other normal form, before or after the run, is found.
  const composed = "Zo\u00e9-Martin", decomposed = "Zoe\u0301-Martin";
  assert.deepEqual(findCanaries(`?n=${composed}&x=${"\u0301".repeat(31)}`, [decomposed]), [0]);
  assert.deepEqual(findCanaries(`x${"\u0301".repeat(31)} ?n=${decomposed}`, [composed]), [0]);
});
test("a run of more than 30 marks elsewhere in a line does not stop the normalization of a canary", () => {
  // The review's line: a path segment the masking keeps, and a whitelisted header that holds 31 marks.
  const line = JSON.stringify({ url: "https://app.test/profil/Zoe%CC%81-Martin/", entetes: { "content-type": `text/html; x=${"\u0301".repeat(31)}` } });
  assert.deepEqual(findCanaries(line, ["Zo\u00e9-Martin"]), [0]);
});
test("a run of 4,000,000 combining marks is searched without throwing", () => {
  assert.deepEqual(findCanaries(`camille.martin@temoin.test${MARK_PAIR.repeat(2_000_000)}`, ["camille.martin@temoin.test", "4821300977"]), [0]);
});
