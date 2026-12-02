import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseDeclarations } from "./yaml.ts";

const mapping = JSON.parse(readFileSync("docs/rgesn-mapping.json", "utf8"));
const entry = (overrides: Record<string, string | null> = {}) => {
  const fields: Record<string, string | null> = { exigence: '"1.3/contact-publie"', decision: "conforme", justification: '"Contact publié."',
    publication: '"ecoconception@exemple.fr"', par: '"équipe produit"', le: "2026-11-20", expire_le: "2027-11-20", ...overrides };
  return "  - " + Object.entries(fields).filter(([, value]) => value !== null).map(([key, value]) => `${key}: ${value}`).join("\n    ");
};
const parse = (...entries: string[]) => parseDeclarations(`version: 1\nreponses:\n${entries.join("\n")}\n`, mapping);

test("a valid answer becomes a service-level declaration", () => {
  const { preuves, erreurs } = parse(entry());
  assert.deepEqual(erreurs, []);
  assert.deepEqual(preuves, [{ type: "declaration.reponse", perimetre: { niveau: "service" }, coord: { profil: null, passe: null, iteration: null, seq: 1 },
    validite: { expire_le: "2027-11-20" },
    charge: { exigence: "1.3/contact-publie", decision: "conforme", justification: "Contact publié.", publication: "ecoconception@exemple.fr", par: "équipe produit", le: "2026-11-20" } }]);
});
const cases: [string, string[], RegExp][] = [
  ["typo in a field", [entry({ decison: "conforme" })], /reponses\[0\] \(1\.3\/contact-publie\): unknown field "decison"/],
  ["unknown requirement", [entry({ exigence: '"1.3/inconnue"' })], /reponses\[0\] \(1\.3\/inconnue\): unknown requirement/],
  ["answered twice", [entry(), entry()], /reponses\[1\] \(1\.3\/contact-publie\): already answered/],
  ["missing expiry", [entry({ expire_le: null })], /reponses\[0\].*expire_le/],
  ["expiry before the date", [entry({ expire_le: "2026-01-01" })], /reponses\[0\].*expire_le/],
  ["not a real date", [entry({ le: "2026-02-30" })], /reponses\[0\].*\ble\b/],
  ["text to publish is missing", [entry({ publication: null })], /reponses\[0\].*publication/],
  ["a decision outside the list", [entry({ decision: "na" })], /reponses\[0\].*decision/],
];
for (const [name, entries, pattern] of cases) {
  test(`refuses: ${name}`, () => {
    const { preuves, erreurs } = parse(...entries);
    assert.match(erreurs.join("\n"), pattern);
    assert.deepEqual(preuves, []);
  });
}
test("invalid YAML is one error with its line", () => {
  assert.match(parseDeclarations("version: 1\nreponses:\n  - exigence: [", mapping).erreurs.join(), /line 3/);
});
test("root: version 1 and known keys only", () => {
  assert.match(parseDeclarations("version: 2\n", mapping).erreurs.join(), /version/);
  assert.match(parseDeclarations("version: 1\nna: []\n", mapping).erreurs.join(), /unknown field "na"/);
});
test("a confirmation carries the fingerprint it confirms", () => {
  const text = `version: 1\nconfirmations:\n  - exigence: "3.3/ipv6"\n    decision: na\n    proposition: "sha256:${"a".repeat(64)}"\n    justification: "x"\n    par: "y"\n    le: 2026-11-20\n    expire_le: 2027-05-20\n`;
  const { preuves, erreurs } = parseDeclarations(text, mapping);
  assert.deepEqual(erreurs, []);
  assert.equal(preuves[0]!.type, "declaration.confirmation");
  assert.equal(preuves[0]!.charge.proposition, "sha256:" + "a".repeat(64));
  assert.match(parseDeclarations(text.replace("sha256:", "sha1:"), mapping).erreurs.join(), /confirmations\[0\].*proposition/);
});

// What follows covers the rules the brief states without a test of its own.
const fingerprint = "sha256:" + "a".repeat(64);
const confirmationEntry = (overrides: Record<string, string | null> = {}) => {
  const fields: Record<string, string | null> = { exigence: '"3.3/ipv6"', decision: "conforme", proposition: `"${fingerprint}"`, justification: '"Parcours déroulés."',
    par: '"équipe infra"', le: "2026-11-20", expire_le: "2027-05-20", ...overrides };
  return "  - " + Object.entries(fields).filter(([, value]) => value !== null).map(([key, value]) => `${key}: ${value}`).join("\n    ");
};
const parseBoth = (answers: string[], confirmations: string[]) =>
  parseDeclarations(`version: 1\nreponses:\n${answers.join("\n")}\nconfirmations:\n${confirmations.join("\n")}\n`, mapping);
const compression = '"6.3/compression-texte"';

test("a confirmation becomes a declaration.confirmation with its fingerprint in the charge", () => {
  const { preuves, erreurs } = parseDeclarations(`version: 1\nconfirmations:\n${confirmationEntry({ decision: "na" })}\n`, mapping);
  assert.deepEqual(erreurs, []);
  assert.deepEqual(preuves, [{ type: "declaration.confirmation", perimetre: { niveau: "service" }, coord: { profil: null, passe: null, iteration: null, seq: 1 },
    validite: { expire_le: "2027-05-20" },
    charge: { exigence: "3.3/ipv6", decision: "na", justification: "Parcours déroulés.", par: "équipe infra", le: "2026-11-20", proposition: fingerprint } }]);
});

test("every error of the file is reported, answers first and then confirmations", () => {
  const { preuves, erreurs } = parseBoth(
    [entry({ decison: "conforme" }), entry({ exigence: '"1.3/inconnue"' })],
    [confirmationEntry({ decision: "oui" }), confirmationEntry()],
  );
  assert.deepEqual(erreurs, [
    'reponses[0] (1.3/contact-publie): unknown field "decison"',
    "reponses[1] (1.3/inconnue): unknown requirement",
    'confirmations[0] (3.3/ipv6): field "decision": expected one of conforme, non_conforme, na',
    "confirmations[1] (3.3/ipv6): already confirmed",
  ]);
  assert.deepEqual(preuves, []);
});

test("every error of one entry is reported", () => {
  assert.deepEqual(parse(entry({ par: null, le: "hier", publication: null })).erreurs, [
    'reponses[0] (1.3/contact-publie): missing field "par"',
    'reponses[0] (1.3/contact-publie): field "le": expected a real date AAAA-MM-JJ',
    'reponses[0] (1.3/contact-publie): missing field "publication" (required to publish a conforme requirement)',
  ]);
});

test("a root that is not a mapping is one error", () => {
  for (const text of ["", "# nothing\n", "- reponses\n", "just text\n", "42\n"]) {
    const { preuves, erreurs } = parseDeclarations(text, mapping);
    assert.equal(erreurs.length, 1, text);
    assert.match(erreurs[0]!, /^root: expected a mapping/);
    assert.deepEqual(preuves, []);
  }
});

test("the lists are lists of mappings", () => {
  assert.deepEqual(parseDeclarations("version: 1\nreponses: 3\n", mapping).erreurs, ["reponses: expected a list"]);
  assert.deepEqual(parseDeclarations("version: 1\nconfirmations:\n  a: 1\n", mapping).erreurs, ["confirmations: expected a list"]);
  assert.deepEqual(parseDeclarations("version: 1\nreponses:\n  - just text\n  -\n", mapping).erreurs, ["reponses[0]: expected a mapping", "reponses[1]: expected a mapping"]);
  assert.deepEqual(parseDeclarations(`version: 1\nconfirmations:\n  - [a]\n${confirmationEntry()}\n`, mapping).erreurs, ["confirmations[0]: expected a mapping"]);
});

test("both lists are optional, but the version is not", () => {
  assert.deepEqual(parseDeclarations("version: 1\n", mapping), { preuves: [], erreurs: [] });
  assert.deepEqual(parseDeclarations("version: 1\nreponses: []\nconfirmations: []\n", mapping), { preuves: [], erreurs: [] });
  assert.match(parseDeclarations("reponses: []\n", mapping).erreurs.join(), /version/);
  assert.match(parseDeclarations("version: \"1\"\n", mapping).erreurs.join(), /version/);
});

test("a field is a non-empty string once YAML is read", () => {
  for (const value of ["5", "true", "[a]", '""', "~"]) {
    assert.deepEqual(parse(entry({ par: value })).erreurs, ['reponses[0] (1.3/contact-publie): field "par": expected a non-empty string'], value);
  }
  assert.deepEqual(parse(entry({ le: "20261120" })).erreurs.length, 1);
  assert.match(parse(entry({ publication: '""' })).erreurs.join(), /reponses\[0\].*field "publication": expected a non-empty string/);
  assert.match(parseDeclarations(`version: 1\nconfirmations:\n${confirmationEntry({ proposition: "5" })}\n`, mapping).erreurs.join(), /confirmations\[0\].*field "proposition": expected a non-empty string/);
});

test("without a usable exigence the entry is named without a parenthesis", () => {
  assert.deepEqual(parse(entry({ exigence: null })).erreurs, ['reponses[0]: missing field "exigence"']);
  assert.deepEqual(parse(entry({ exigence: "13" })).erreurs, ['reponses[0]: field "exigence": expected a non-empty string']);
  assert.deepEqual(parse(entry({ exigence: '""' })).erreurs, ['reponses[0]: field "exigence": expected a non-empty string']);
  assert.deepEqual(parse(entry({ exigence: "foo" })).erreurs, ["reponses[0] (foo): unknown requirement"]); // no second error about its shape
});

test("proposition belongs to confirmations and publication to answers", () => {
  assert.match(parse(entry({ proposition: `"${fingerprint}"` })).erreurs.join(), /reponses\[0\] \(1\.3\/contact-publie\): unknown field "proposition"/);
  assert.match(parseDeclarations(`version: 1\nconfirmations:\n${confirmationEntry({ publication: '"x"' })}\n`, mapping).erreurs.join(), /confirmations\[0\] \(3\.3\/ipv6\): unknown field "publication"/);
});

test("a requirement is confirmed once, and may be both answered and confirmed", () => {
  assert.deepEqual(parseDeclarations(`version: 1\nconfirmations:\n${confirmationEntry()}\n${confirmationEntry()}\n`, mapping).erreurs, ["confirmations[1] (3.3/ipv6): already confirmed"]);
  const { preuves, erreurs } = parseBoth([entry()], [confirmationEntry({ exigence: '"1.3/contact-publie"' })]);
  assert.deepEqual(erreurs, []);
  assert.deepEqual(preuves.map((preuve) => preuve.type), ["declaration.reponse", "declaration.confirmation"]);
});

test("dates are real dates, in the calendar and in the order", () => {
  const dates = (le: string, expire_le: string) => parse(entry({ le, expire_le })).erreurs;
  assert.deepEqual(dates("2028-02-29", "2028-03-01"), []);
  assert.deepEqual(dates("2026-11-20", "2026-11-20"), []);
  assert.deepEqual(dates('"2026-11-20"', '"2027-11-20"'), []);
  assert.match(dates("2026-13-01", "2027-01-01").join(), /field "le"/);
  assert.match(dates("2027-02-29", "2028-01-01").join(), /field "le"/);
  assert.match(dates("2026-01-01", "2026-02-30").join(), /field "expire_le"/);
  assert.match(dates("2026-1-5", "2027-01-01").join(), /field "le"/);
  assert.match(dates("2026-11-20", "2026-11-19").join(), /field "expire_le"/);
});

test("seq numbers the entries of the file from 1, answers first", () => {
  const { preuves, erreurs } = parseBoth([entry(), entry({ exigence: compression, publication: null })], [confirmationEntry()]);
  assert.deepEqual(erreurs, []);
  assert.deepEqual(preuves.map((preuve) => [preuve.type, preuve.coord.seq]), [["declaration.reponse", 1], ["declaration.reponse", 2], ["declaration.confirmation", 3]]);
});

test("the charge holds the fields of the entry, and the expiry goes to validite alone", () => {
  const { preuves } = parse(entry({ exigence: compression, publication: null }));
  assert.deepEqual(Object.keys(preuves[0]!.charge).sort(), ["decision", "exigence", "justification", "le", "par"]);
  assert.deepEqual(preuves[0]!.validite, { expire_le: "2027-11-20" });
});

test("the text to publish is required only for a published requirement that is conforme", () => {
  assert.deepEqual(parse(entry({ decision: "non_conforme", publication: null })).erreurs, []);
  assert.deepEqual(parse(entry({ exigence: compression, publication: null })).erreurs, []);
  assert.equal(parse(entry({ exigence: compression, publication: '"texte"' })).preuves[0]!.charge.publication, "texte");
});

test("invalid YAML is one error, a duplicated key included", () => {
  for (const [text, line] of [["version: 1\nversion: 1\n", "line 2"], ["version: 1\nreponses:\n  - exigence: [", "line 3"], ["version: 1\n---\nversion: 1\n", "line 2"]] as const) {
    const { preuves, erreurs } = parseDeclarations(text, mapping);
    assert.equal(erreurs.length, 1, text);
    assert.match(erreurs[0]!, new RegExp(`^invalid YAML at ${line}, column \\d+: `));
    assert.deepEqual(preuves, []);
  }
});

test("a list key left empty is not a list, and a parser error without a position names no line", () => {
  assert.deepEqual(parseDeclarations("version: 1\nreponses:\n", mapping).erreurs, ["reponses: expected a list"]);
  const { erreurs } = parseDeclarations("version: 1\nx: *y\n", mapping);
  assert.equal(erreurs.length, 1);
  assert.match(erreurs[0]!, /^invalid YAML: Unresolved alias/);
});

// Fix round 1.
test("a value that is blank once trimmed is refused like an empty one, and a value that is not is kept as written", () => {
  for (const blank of ['" "', '"   "', '"\\t"', '"\\u00a0"']) {
    assert.deepEqual(parse(entry({ par: blank })).erreurs, ['reponses[0] (1.3/contact-publie): field "par": expected a non-empty string'], blank);
    assert.deepEqual(parse(entry({ justification: blank })).erreurs, ['reponses[0] (1.3/contact-publie): field "justification": expected a non-empty string'], blank);
  }
  assert.match(parse(entry({ publication: '" "' })).erreurs.join(), /field "publication": expected a non-empty string/);
  assert.deepEqual(parse(entry({ exigence: '"  "' })).erreurs, ['reponses[0]: field "exigence": expected a non-empty string']);
  assert.equal(parse(entry({ justification: '"  Contact publié. "' })).preuves[0]!.charge.justification, "  Contact publié. ");
});

test("an unknown tag is an error of the file, and nothing is printed", async () => {
  const printed: Error[] = [];
  const remember = (warning: Error) => printed.push(warning);
  process.on("warning", remember);
  try {
    const { preuves, erreurs } = parseDeclarations("version: 1\nreponses:\n  - par: !foo y\n", mapping);
    assert.equal(erreurs.length, 1);
    assert.match(erreurs[0]!, /^invalid YAML at line 3, column 10: Unresolved tag: !foo$/);
    assert.deepEqual(preuves, []);
    assert.equal(parse(entry({ par: "!foo y" })).erreurs.length, 1);
    await new Promise((resolve) => setImmediate(resolve)); // process.emitWarning delivers on a later tick
    assert.deepEqual(printed.map((warning) => warning.message), []);
  } finally {
    process.off("warning", remember);
  }
});
