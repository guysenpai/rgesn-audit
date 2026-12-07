import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync as makeTemporary, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDeclarations } from "./declaration/yaml.ts";
import { canonicalize } from "./evidence/canonical.ts";
import { openSet } from "./evidence/kernel.ts";
import { readSet } from "./evidence/store.ts";
import { loadMapping, loadReferential } from "./referential/load.ts";
import { renderReport } from "./report/markdown.ts";
import { writeSetByHand } from "./testing/hand-written-set.ts";
import { main } from "./cli.ts";
import { replay } from "./replay.ts";

// Every temporary directory is removed once the tests are over, as in kernel.test.ts (final wave, C8). The name stays mkdtempSync,
// so that the brief's tests read as written.
const made: string[] = [];
const mkdtempSync = (prefix: string) => {
  const directory = makeTemporary(prefix);
  made.push(directory);
  return directory;
};
after(() => { for (const directory of made) rmSync(directory, { recursive: true, force: true }); });

const BASE = "http://127.0.0.1:8787";
const CANARIES = ["4821300977", "camille.martin@temoin.test"];
const YAML = `version: 1
reponses:
  - { exigence: "1.3/referent-identifie", decision: conforme, justification: "Référente nommée.", par: "équipe produit", le: 2026-11-20, expire_le: 2027-11-20 }
  - { exigence: "1.3/contact-publie", decision: conforme, justification: "Contact publié.", publication: "ecoconception@temoin.test", par: "équipe produit", le: 2026-11-20, expire_le: 2027-11-20 }
  - { exigence: "3.3/adequation-protocoles", decision: conforme, justification: "HTTP/1.1 suffit.", par: "équipe infra", le: 2025-06-30, expire_le: 2026-06-30 }
  - { exigence: "6.3/compression-texte", decision: conforme, justification: "Tout est compressé.", par: "équipe infra", le: 2026-11-20, expire_le: 2027-11-20 }
`;
function writeSet(sortie: string) {
  const set = openSet({ directory: sortie, canaries: CANARIES, now: () => new Date("2026-12-02T10:00:00.000Z"), tokenKey: Buffer.alloc(32, 1) });
  const profils = ["chromium-froid", "chromium-chaud"];
  set.writePlan({ profils: [{ nom: profils[0]!, navigateur: "chromium", session: "froide" }, { nom: profils[1]!, navigateur: "chromium", session: "chaude" }], iterations: 1,
    parcours: [{ id: "consulter", critique: true, etapes: ["accueil", "liste"].map((id) => ({ id, definition: "sha256:" + "0".repeat(64) })) }] });
  set.writeContext({ debut: "2026-12-02T10:00:00.000Z", ancrage: { commit: null }, outil: "0.1.0", collecteurs: { reseau: 1, hote: 1, declaration: 1 },
    navigateur: { nom: "chromium", version: "147" }, environnement: { plateforme: "test", arch: "test", node: "24" }, configuration: { hotes_controles: ["127.0.0.1"], canaris: 2 } });
  const request = (path: string, charge: Record<string, unknown>) => ({ methode: "GET", url: BASE + path, type_ressource: "Script", statut: 200, protocole: "http/1.1",
    type_mime: "text/javascript", encodage: "gzip", origine: "reseau", octets_transferes: 500, octets_decodes: 2000, entetes: { "x-user-email": CANARIES[1]! }, ...charge });
  const steps: Record<string, Record<string, [string, Record<string, unknown>][]>> = {
    "chromium-froid": {
      accueil: [["/", { type_ressource: "Document", type_mime: "text/html" }], ["/static/app.js", {}]],
      liste: [["/static/liste.js", { encodage: null }], ["/api/salaries/4821300977?email=camille.martin%40temoin.test", { type_ressource: "Fetch", type_mime: "application/json", encodage: null }]] },
    "chromium-chaud": {
      accueil: [["/", { type_ressource: "Document", type_mime: "text/html" }], ["/static/app.js", { origine: "cache", octets_transferes: 0 }]],
      liste: [["/static/liste.js", { encodage: null, origine: "cache", octets_transferes: 0 }], ["/static/suivi.js", {}]] } };
  for (const profil of profils) {
    for (const [etape, requests] of Object.entries(steps[profil]!)) {
      const perimetre = { niveau: "etape", parcours: "consulter", etape } as const;
      requests.forEach(([path, charge], index) => set.emit({ type: "reseau.requete", perimetre, coord: { profil, passe: "mesure", iteration: 1, seq: index + 1 }, charge: request(path, charge) }));
      set.record({ collecteur: "reseau", version: 1, coord: { profil, passe: "mesure", iteration: 1 }, perimetre, statut: "ok", preuves: requests.length, ignorees: 0 });
    }
    set.emit({ type: "hote.dns", perimetre: { niveau: "service" }, coord: { profil, passe: "mesure", iteration: null, seq: 1 }, charge: { hote: "127.0.0.1", litteral: true, adresses_ipv4: 1, adresses_ipv6: 0 } });
    set.record({ collecteur: "hote", version: 1, coord: { profil, passe: "mesure", iteration: null }, perimetre: { niveau: "service" }, statut: "ok", preuves: 1, ignorees: 0 });
  }
  const declarations = parseDeclarations(YAML, loadMapping());
  assert.deepEqual(declarations.erreurs, []);
  declarations.preuves.forEach((raw) => set.emit(raw));
  set.record({ collecteur: "declaration", version: 1, coord: { profil: null, passe: null, iteration: null }, perimetre: { niveau: "service" }, statut: "ok", preuves: declarations.preuves.length, ignorees: 0 });
  return set.close();
}
const EXPECTED = [
  ["1.3/referent-identifie", "evalue", "conforme", "declaration"], ["1.3/contact-publie", "evalue", "conforme", "declaration"],
  ["3.3/ipv6", "evalue", "non_conforme", "mesure"], ["3.3/https", "evalue", "non_conforme", "mesure"], ["3.3/tls-1-3", "evalue", "non_conforme", "mesure"],
  ["3.3/adequation-protocoles", "a_confirmer", "conforme", null], ["3.3/protocoles-documentes", "non_evalue", null, null],
  ["6.2/cache-navigateur", "evalue", "non_conforme", "mesure"], ["6.2/strategie-cache-documentee", "non_evalue", null, null],
  ["6.3/compression-texte", "evalue", "non_conforme", "mesure"]];

test("from a set written by the kernel to the evaluation and the report", () => {
  const sortie = mkdtempSync(join(tmpdir(), "rgesn-audit-"));
  const result = replay({ jeu: writeSet(sortie).directory, sortie });
  const requirements = result.evaluation.criteres.flatMap((c) => c.exigences).map((e) => [e.exigence, e.etat, e.verdict ?? e.verdict_propose, e.provenance]);
  assert.deepEqual(requirements, EXPECTED);
  const criteria = Object.fromEntries(result.evaluation.criteres.filter((c) => c.exigences.length > 0).map((c) => [c.id, `${c.etat} ${c.verdict}`]));
  assert.deepEqual(criteria, { "1.3": "evalue conforme", "3.3": "evalue non_conforme", "6.2": "evalue non_conforme", "6.3": "evalue non_conforme" });
  assert.deepEqual(result.evaluation.indicateurs, { couverture_evaluation: { numerateur: 4, denominateur: 78 },
    couverture_automatique: { numerateur: 1, denominateur: 78 }, score: { numerateur: 5, denominateur: 401 } });
  const compression = result.evaluation.criteres.find((c) => c.id === "6.3")!.exigences[0]!;
  assert.deepEqual(compression.contradictions.map((c) => [c.nature, c.cellule.etape]), [["inter_provenance", "liste"]]);
  const report = readFileSync(result.fichiers.rapport, "utf8");
  for (const line of ["  - `GET http://127.0.0.1:8787/static/liste.js`", "  - `GET http://127.0.0.1:8787/api/salaries/{id}?email={v}`", "  - `GET http://127.0.0.1:8787/static/suivi.js`",
    "#### 3.3/adequation-protocoles : à confirmer (proposé : conforme)", "- Lecture de rgesn-audit : La fiche demande un cache « quand la solution est pertinente »"]) assert.ok(report.includes(line), line);
  assert.deepEqual(JSON.parse(readFileSync(result.fichiers.evaluation, "utf8")).id, result.evaluation.id);
});
test("no canary anywhere under the output directory", () => {
  const sortie = mkdtempSync(join(tmpdir(), "rgesn-audit-"));
  replay({ jeu: writeSet(sortie).directory, sortie });
  const files = readdirSync(sortie, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
  assert.ok(files.length >= 8);
  for (const file of files) for (const canary of CANARIES) assert.ok(!readFileSync(join(file.parentPath, file.name), "utf8").includes(canary), `${file.name}: ${canary}`);
});
test("replaying twice gives the same evaluation; another date gives another one", () => {
  const sortie = mkdtempSync(join(tmpdir(), "rgesn-audit-"));
  const jeu = writeSet(sortie).directory;
  assert.equal(replay({ jeu, sortie }).evaluation.id, replay({ jeu, sortie }).evaluation.id);
  const earlier = replay({ jeu, sortie, date: "2026-06-30" });
  assert.equal(earlier.evaluation.criteres.find((c) => c.id === "3.3")!.exigences[3]!.etat, "evalue");
});
test("the command prints one line per criterion and fails cleanly", async () => {
  const sortie = mkdtempSync(join(tmpdir(), "rgesn-audit-"));
  const jeu = writeSet(sortie).directory;
  const lines: string[] = [];
  const original = console.log;
  console.log = (line: string) => { lines.push(line); };
  try { assert.equal(await main(["rejouer", "--jeu", jeu, "--sortie", sortie]), 0); } finally { console.log = original; }
  assert.ok(lines.includes("6.3  non conforme (mesure)") && lines.includes("1.3  conforme (déclaration)"));
  const errors: string[] = [];
  const originalError = console.error;
  console.error = (line: string) => { errors.push(line); };
  try {
    assert.equal(await main(["rejouer", "--jeu", join(sortie, "absent")]), 1);
    assert.equal(await main(["inconnue"]), 1);
  } finally { console.error = originalError; }
  assert.equal(errors.length, 2);
});

// What the brief states without a test of its own, and the decisions added to it.

const inTmp = () => mkdtempSync(join(tmpdir(), "rgesn-audit-"));
async function run(argv: string[]) {
  const out: string[] = [], err: string[] = [];
  const { log, error } = { log: console.log, error: console.error };
  console.log = (line: string) => { out.push(line); };
  console.error = (line: string) => { err.push(line); };
  try { return { code: await main(argv), out, err }; } finally { console.log = log; console.error = error; }
}

test("the two files are named by the evaluation id and hold the canonical evaluation and the report", () => {
  const sortie = inTmp();
  const jeu = writeSet(sortie).directory;
  const { evaluation, fichiers } = replay({ jeu, sortie });
  const hex = evaluation.id.slice("sha256:".length);
  assert.deepEqual(fichiers, { evaluation: join(sortie, "evaluations", `${hex}.json`), rapport: join(sortie, "rapports", `${hex}.md`) });
  assert.equal(readFileSync(fichiers.evaluation, "utf8"), canonicalize(evaluation));
  assert.equal(readFileSync(fichiers.rapport, "utf8"), renderReport(evaluation, readSet(jeu).jeu, loadReferential(), loadMapping()));
});
test("replay writes only under evaluations and rapports, and leaves the set as it was", () => {
  const sortie = inTmp();
  const jeu = writeSet(sortie).directory;
  const before = readdirSync(jeu, { recursive: true }).sort();
  replay({ jeu, sortie });
  assert.deepEqual(readdirSync(sortie).sort(), ["evaluations", "jeux", "rapports"]);
  assert.deepEqual(readdirSync(jeu, { recursive: true }).sort(), before);
});
test("replaying again writes the same two files with the same bytes, and no other file", () => {
  const sortie = inTmp();
  const jeu = writeSet(sortie).directory;
  const first = replay({ jeu, sortie });
  const bytes = () => [first.fichiers.evaluation, first.fichiers.rapport].map((file) => readFileSync(file, "utf8"));
  const written = bytes();
  const second = replay({ jeu, sortie });
  assert.deepEqual(second.fichiers, first.fichiers);
  assert.deepEqual(bytes(), written);
  assert.deepEqual(readdirSync(join(sortie, "evaluations")), [basename(first.fichiers.evaluation)]);
  assert.deepEqual(readdirSync(join(sortie, "rapports")), [basename(first.fichiers.rapport)]);
});
test("the tool is the version of package.json, and the date is the day the set began unless one is given", () => {
  const sortie = inTmp();
  const jeu = writeSet(sortie).directory;
  const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const { entrees } = replay({ jeu, sortie }).evaluation;
  assert.equal(entrees.outil, version);
  assert.equal(entrees.date_evaluation, "2026-12-02");
  assert.equal(replay({ jeu, sortie, date: "2026-06-30" }).evaluation.entrees.date_evaluation, "2026-06-30");
});
test("the warnings of the set are returned, and the command prints them on the error stream, the results staying on the output", async () => {
  const sortie = inTmp();
  const jeu = writeSetByHand(inTmp(), ["x.y", "x.y", "z.z"]);
  const warnings = ['unknown evidence type "x.y": 2 records ignored', 'unknown evidence type "z.z": 1 record ignored'];
  const { fichiers, avertissements } = replay({ jeu, sortie });
  assert.deepEqual(avertissements, warnings);
  const { code, out, err } = await run(["rejouer", "--jeu", jeu, "--sortie", sortie]);
  assert.equal(code, 0);
  assert.deepEqual(err, warnings); // final wave, C5: they were printed first on the output
  assert.deepEqual(out.slice(-2), [fichiers.evaluation, fichiers.rapport]);
  assert.ok(!out.some((line) => warnings.includes(line)));
});
test("the command prints the criteria that are split, in the labels of the report, then the two paths", async () => {
  const sortie = inTmp();
  const jeu = writeSet(sortie).directory;
  const { code, out, err } = await run(["rejouer", "--jeu", jeu, "--sortie", sortie]);
  const { fichiers } = replay({ jeu, sortie });
  assert.equal(code, 0);
  assert.deepEqual(err, []);
  assert.deepEqual(out, ["1.3  conforme (déclaration)", "3.3  non conforme (mesure)", "6.2  non conforme (mesure)", "6.3  non conforme (mesure)", fichiers.evaluation, fichiers.rapport]);
});
test("--sortie is .rgesn-audit by default", async () => {
  const jeu = writeSet(inTmp()).directory;
  const cwd = process.cwd();
  process.chdir(inTmp());
  try {
    const { code, out } = await run(["rejouer", "--jeu", jeu]);
    assert.equal(code, 0);
    assert.deepEqual(readdirSync(".rgesn-audit").sort(), ["evaluations", "rapports"]);
    const [evaluation, rapport] = out.slice(-2);
    assert.deepEqual([dirname(evaluation!), dirname(rapport!)], [join(".rgesn-audit", "evaluations"), join(".rgesn-audit", "rapports")]);
    assert.ok(existsSync(evaluation!) && existsSync(rapport!));
  } finally { process.chdir(cwd); }
});
test("a failure prints one line with one console.error call, shows no stack, and returns 1", async () => {
  const sortie = inTmp();
  const jeu = writeSet(sortie).directory;
  const file = join(inTmp(), "fichier");
  writeFileSync(file, "");
  const cases: [string, string[], RegExp][] = [
    ["a refused set", ["rejouer", "--jeu", join(sortie, "absent")], /set not closed: no index\.json in .*absent$/],
    ["a date that is not real", ["rejouer", "--jeu", jeu, "--date", "2026-02-30"], /2026-02-30/],
    ["no --jeu", ["rejouer"], /--jeu/],
    ["--jeu without a value", ["rejouer", "--jeu"], /--jeu/],
    ["an unknown option", ["rejouer", "--jeu", jeu, "--inconnue"], /--inconnue/],
    ["a positional argument", ["rejouer", jeu], /positional|argument/i],
    ["an unknown command", ["inconnue"], /inconnue/],
    ["no command", [], /rejouer/],
    ["an output directory that cannot be made, whose message has two lines", ["rejouer", "--jeu", jeu, "--sortie", join(file, "a\nb")], /ENOTDIR/],
  ];
  for (const [name, argv, message] of cases) {
    const { code, out, err } = await run(argv);
    assert.equal(code, 1, name);
    assert.deepEqual(out, [], name);
    assert.equal(err.length, 1, name);
    assert.match(err[0]!, message, name);
    assert.ok(!err[0]!.includes("\n") && !/\.ts:\d+/.test(err[0]!), `${name}: ${err[0]}`);
  }
});
test("a date given with --date and refused is named --date, with the value written", async () => {
  const sortie = inTmp();
  const jeu = writeSet(sortie).directory;
  assert.deepEqual(await run(["rejouer", "--jeu", jeu, "--sortie", sortie, "--date", "2026-02-30"]),
    { code: 1, out: [], err: ['--date: expected a real date AAAA-MM-JJ, got "2026-02-30"'] });
});
test("a date that is not real writes nothing", async () => {
  const sortie = inTmp();
  const jeu = writeSet(sortie).directory;
  assert.equal((await run(["rejouer", "--jeu", jeu, "--sortie", sortie, "--date", "2026-02-30"])).code, 1);
  assert.deepEqual(readdirSync(sortie), ["jeux"]);
});
test("run as the entry point, the command exits with the code of main; imported, it runs nothing", () => {
  const cli = fileURLToPath(new URL("./rgesn-audit.ts", import.meta.url)); // the entry file (final wave, C6)
  const sortie = inTmp();
  const jeu = writeSet(sortie).directory;
  const done = spawnSync(process.execPath, [cli, "rejouer", "--jeu", jeu, "--sortie", sortie], { encoding: "utf8" });
  assert.deepEqual([done.status, done.stderr], [0, ""]);
  assert.equal(done.stdout.trimEnd().split("\n").length, 6);
  const failed = spawnSync(process.execPath, [cli, "rejouer"], { encoding: "utf8" });
  assert.deepEqual([failed.status, failed.stdout], [1, ""]);
  assert.equal(failed.stderr.trimEnd().split("\n").length, 1);
});

test("an output directory that is the set or inside it is refused before anything is written, whichever way it is spelled", async () => {
  const sortie = inTmp();
  const jeu = writeSet(sortie).directory;
  const before = readdirSync(jeu, { recursive: true }).sort();
  const cwd = process.cwd();
  const outputs = [jeu, `${jeu}/`, join(jeu, "sortie"), join(jeu, "..", basename(jeu), "sortie"), join(jeu, "a", "b")];
  for (const output of outputs) {
    assert.throws(() => replay({ jeu, sortie: output }), /output directory may not be inside the evidence set/, output);
    const { code, out, err } = await run(["rejouer", "--jeu", jeu, "--sortie", output]);
    assert.deepEqual([code, out, err.length], [1, [], 1], output);
    assert.match(err[0]!, /output directory may not be inside the evidence set/, output);
    assert.deepEqual(readdirSync(jeu, { recursive: true }).sort(), before, output);
  }
  process.chdir(dirname(jeu)); // a relative path to the same place
  try {
    assert.throws(() => replay({ jeu: basename(jeu), sortie: join(basename(jeu), "sortie") }), /output directory may not be inside the evidence set/);
    assert.throws(() => replay({ jeu, sortie: "." + "/" + basename(jeu) }), /output directory may not be inside the evidence set/);
  } finally { process.chdir(cwd); }
  assert.deepEqual(readdirSync(jeu, { recursive: true }).sort(), before);
});
test("a directory next to the set whose name starts like it, or the one that holds it, is a fine output", () => {
  const sortie = inTmp();
  const jeu = writeSet(sortie).directory;
  assert.doesNotThrow(() => replay({ jeu, sortie: `${jeu}-sortie` }));
  assert.doesNotThrow(() => replay({ jeu, sortie: join(jeu, "..", "..", "..", basename(sortie)) }));
});
test("a symlink to the set is the set", () => {
  const jeu = writeSet(inTmp()).directory;
  const link = join(inTmp(), "lien");
  symlinkSync(jeu, link);
  const before = readdirSync(jeu, { recursive: true }).sort();
  for (const output of [link, join(link, "sortie")]) assert.throws(() => replay({ jeu, sortie: output }), /output directory may not be inside the evidence set/, output);
  assert.deepEqual(readdirSync(jeu, { recursive: true }).sort(), before);
});
test("the set spelled in another letter case is the set (skipped on a case-sensitive volume)", (t) => {
  const jeu = writeSet(inTmp()).directory;
  const upper = join(dirname(dirname(jeu)), "JEUX", basename(jeu).toUpperCase());
  if (!existsSync(upper)) return t.skip("the volume of the temporary directory is case-sensitive");
  const before = readdirSync(jeu, { recursive: true }).sort();
  for (const output of [upper, join(upper, "sortie")]) assert.throws(() => replay({ jeu, sortie: output }), /output directory may not be inside the evidence set/, output);
  assert.deepEqual(readdirSync(jeu, { recursive: true }).sort(), before);
});
test("a link in the output directory that leads to the set is refused, for evaluations and for rapports", () => {
  const jeu = writeSet(inTmp()).directory;
  const before = readdirSync(jeu, { recursive: true }).sort();
  for (const name of ["evaluations", "rapports"]) {
    const sortie = inTmp();
    symlinkSync(jeu, join(sortie, name));
    assert.throws(() => replay({ jeu, sortie }), /output directory may not be inside the evidence set/, name);
    assert.deepEqual(readdirSync(jeu, { recursive: true }).sort(), before, name);
  }
});
test("a path that goes up after a link is where the files really go, and the set is untouched", () => {
  const jeu = writeSet(inTmp()).directory;
  const outside = inTmp();
  const link = join(outside, "lien");
  symlinkSync(jeu, link);
  const before = readdirSync(jeu, { recursive: true }).sort();
  // Written with a template, not join(): join would take the ".." out before replay sees it.
  const { fichiers } = replay({ jeu, sortie: `${link}/../stray` });
  assert.ok(fichiers.evaluation.startsWith(join(outside, "stray")) && existsSync(fichiers.evaluation) && existsSync(fichiers.rapport));
  assert.ok(!existsSync(join(dirname(jeu), "stray")));
  assert.deepEqual(readdirSync(jeu, { recursive: true }).sort(), before);
});

// a third party and TLS evidence, end to end. The application app.test is https, compressed, cached, on TLS 1.3 with
// IPv6; the third party cdn.test serves an uncompressed script, downloaded again on a new access, over TLS 1.2 without IPv6. It also
// serves one image in clear: 3.3/https cites https@1 only, which a third party all in https cannot fail.
function writeThirdPartySet(sortie: string) {
  const set = openSet({ directory: sortie, now: () => new Date("2026-12-02T10:00:00.000Z"), tokenKey: Buffer.alloc(32, 1) });
  const profils = ["chromium-froid", "chromium-chaud"];
  set.writePlan({ profils: profils.map((nom) => ({ nom, navigateur: "chromium", session: nom === "chromium-chaud" ? "chaude" : "froide" })), iterations: 1,
    parcours: [{ id: "consulter", critique: true, etapes: [{ id: "accueil", definition: "sha256:" + "0".repeat(64) }] }] });
  set.writeContext({ debut: "2026-12-02T10:00:00.000Z", ancrage: { commit: null }, outil: "0.1.0", collecteurs: { reseau: 1, hote: 1 },
    navigateur: { nom: "chromium", version: "147" }, environnement: { plateforme: "test", arch: "test", node: "24" }, configuration: { hotes_controles: ["app.test"], canaris: 0 } });
  const request = (url: string, charge: Record<string, unknown> = {}) => ({ methode: "GET", url, type_ressource: "Script", statut: 200, protocole: "h2",
    type_mime: "text/javascript", encodage: "br", origine: "reseau", octets_transferes: 500, octets_decodes: 2000, entetes: {}, ...charge });
  const perimetre = { niveau: "etape", parcours: "consulter", etape: "accueil" } as const;
  for (const profil of profils) {
    const warm = profil === "chromium-chaud";
    const requests = [
      request("https://app.test/", { type_ressource: "Document", type_mime: "text/html" }),
      request("https://app.test/static/app.js", warm ? { origine: "cache", octets_transferes: 0 } : {}),
      request("https://cdn.test/lib.js", { encodage: null }), // re-downloaded on the warm profile too
      request("http://cdn.test/pixel.gif", { type_ressource: "Image", type_mime: "image/gif", encodage: null }),
    ];
    requests.forEach((charge, index) => set.emit({ type: "reseau.requete", perimetre, coord: { profil, passe: "mesure", iteration: 1, seq: index + 1 }, charge }));
    set.record({ collecteur: "reseau", version: 1, coord: { profil, passe: "mesure", iteration: 1 }, perimetre, statut: "ok", preuves: requests.length, ignorees: 0 });
    const hosts = [
      { type: "hote.dns", charge: { hote: "app.test", litteral: false, adresses_ipv4: 1, adresses_ipv6: 1 } }, { type: "hote.dns", charge: { hote: "cdn.test", litteral: false, adresses_ipv4: 1, adresses_ipv6: 0 } },
      { type: "hote.tls", charge: { hote: "app.test", port: 443, protocole: "TLSv1.3" } }, { type: "hote.tls", charge: { hote: "cdn.test", port: 443, protocole: "TLSv1.2" } },
    ];
    hosts.forEach(({ type, charge }, index) => set.emit({ type, perimetre: { niveau: "service" }, coord: { profil, passe: "mesure", iteration: null, seq: index + 1 }, charge }));
    set.record({ collecteur: "hote", version: 1, coord: { profil, passe: "mesure", iteration: null }, perimetre: { niveau: "service" }, statut: "ok", preuves: hosts.length, ignorees: 0 });
  }
  return set.close();
}
test("a third party fails the protocols of 3.3 with its own motifs, and neither the cache of 6.2 nor the compression of 6.3", () => {
  const sortie = inTmp();
  const { evaluation } = replay({ jeu: writeThirdPartySet(sortie).directory, sortie });
  const results = new Map(evaluation.criteres.flatMap((c) => c.exigences).map((e) => [e.exigence, e]));
  const motifsOf = (exigence: string) => evaluation.constats.filter((c) => c.exigence === exigence && c.issue === "non_conforme").flatMap((c) => c.motifs.map((m) => `${m.code} ${m.sujet}`));
  for (const exigence of ["6.2/cache-navigateur", "6.3/compression-texte"]) {
    const result = results.get(exigence)!;
    assert.deepEqual([result.etat, result.verdict, result.provenance], ["evalue", "conforme", "mesure"], exigence);
  }
  for (const exigence of ["3.3/ipv6", "3.3/https", "3.3/tls-1-3"]) {
    const result = results.get(exigence)!;
    assert.deepEqual([result.etat, result.verdict, result.provenance], ["evalue", "non_conforme", "mesure"], exigence);
  }
  assert.deepEqual([...new Set(motifsOf("3.3/ipv6"))], ["hote_sans_ipv6 cdn.test"]);
  assert.deepEqual([...new Set(motifsOf("3.3/https"))], ["requete_en_http GET http://cdn.test/pixel.gif"]);
  assert.deepEqual([...new Set(motifsOf("3.3/tls-1-3"))].sort(), ["origine_sans_tls http://cdn.test:80", "tls_1_3_non_negocie cdn.test:443"]);
});
