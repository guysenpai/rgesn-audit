import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { ACCOUNT, startWitness } from "../witness/server.ts";
import { audit, tookPlace } from "./audit.ts";
import { main } from "./cli.ts";
import { parseDeclarations } from "./declaration/yaml.ts";
import { readSet } from "./evidence/store.ts";
import { loadMapping } from "./referential/load.ts";
import { replay } from "./replay.ts";
import { SKIP_BROWSER } from "./testing/browser.ts";
import { makeSet } from "./testing/sets.ts";

const directories: string[] = [];
after(() => { for (const directory of directories) rmSync(directory, { recursive: true, force: true }); });

// The verdicts asserted here rest on declared answers that expire on 2027-11-20: pushed far ahead, no test fails on a calendar date.
// The answer that is expired on purpose (2026-06-30) stays as it is.
const WITNESS_YAML = readFileSync("witness/ecoconception.yaml", "utf8").replaceAll("expire_le: 2027-11-20", "expire_le: 2999-11-20");

/** A config file for the witness at `url`, with its declarations next to it. */
function project(url: string, yaml = WITNESS_YAML) {
  const directory = mkdtempSync(join(tmpdir(), "constat-"));
  directories.push(directory);
  writeFileSync(join(directory, "constat.config.ts"), `import { witnessAudit } from ${JSON.stringify(pathToFileURL(resolve("witness/audit.ts")).href)};\nexport default witnessAudit(${JSON.stringify(url)});\n`);
  writeFileSync(join(directory, "ecoconception.yaml"), yaml);
  return { config: join(directory, "constat.config.ts"), sortie: join(directory, ".constat") };
}

test("a faulty ecoconception.yaml stops the audit before the browser starts", async () => {
  const { config, sortie } = project("http://127.0.0.1:1", 'version: 1\nreponses:\n  - exigence: "6.3/compression-texte"\n    decison: conforme\n');
  await assert.rejects(audit({ config, sortie }), /reponses\[0\] \(6\.3\/compression-texte\)/);
  assert.ok(!existsSync(sortie));
});
test("the command fails in one line on a missing config", async () => {
  const errors: string[] = [];
  const original = console.error;
  console.error = (line: string) => { errors.push(line); };
  try { assert.equal(await main(["auditer", "--config", join(tmpdir(), "absent.config.ts")]), 1); } finally { console.error = original; }
  assert.equal(errors.length, 1);
});

describe("auditing the witness", { skip: SKIP_BROWSER, timeout: 300_000 }, () => {
  let witness: Awaited<ReturnType<typeof startWitness>>;
  before(async () => { witness = await startWitness(); });
  after(() => witness.close());

  test("from the application to the report", async () => {
    const { config, sortie } = project(witness.url);
    const result = await audit({ config, sortie });
    assert.deepEqual(result.evaluation.criteres.filter((c) => c.exigences.length > 0).map((c) => `${c.id} ${c.verdict}`), ["1.3 conforme", "3.3 non_conforme", "6.2 non_conforme", "6.3 non_conforme"]);
    assert.deepEqual(result.evaluation.indicateurs.score, { numerateur: 5, denominateur: 401 });
    const report = readFileSync(result.fichiers.rapport, "utf8");
    for (const line of ["### 6.2 — Le service numérique utilise-t-il des mécanismes de mise en cache", `  - \`GET ${witness.url}/static/suivi.js\``,
      `  - \`GET ${witness.url}/api/salaries/{id}?email={v}\``, "#### 3.3/adequation-protocoles : à confirmer (proposé : conforme)",
      "À publier dans la déclaration : Contact écoconception : ecoconception@temoin.test",
      "- Contradiction : une réponse déclarée dit « conforme », la mesure dit « non conforme ». La mesure est retenue."]) assert.ok(report.includes(line), line);
    const files = readdirSync(sortie, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
    assert.ok(files.length >= 8);
    for (const file of files) {
      const text = readFileSync(join(file.parentPath, file.name), "utf8").toLowerCase();
      for (const canary of Object.values(ACCOUNT)) for (const form of [canary, encodeURIComponent(canary)]) assert.ok(!text.includes(form.toLowerCase()), `${file.name} holds a canary`);
    }
    assert.equal(replay({ jeu: result.jeu, sortie }).evaluation.id, result.evaluation.id);
  });
  test("the three durations of a collection are read from delais", { timeout: 60_000 }, async (t) => {
    // With the defaults (quiet 500 ms, cap 10 s, step 60 s) the late request would fall out of its step, and the test's time-out would end it.
    const lines = t.mock.method(console, "error", () => {});
    const { config, sortie } = project(witness.url);
    writeFileSync(config, `import { defineAudit } from ${JSON.stringify(pathToFileURL(resolve("src/journey/config.ts")).href)};
const url = ${JSON.stringify(witness.url)};
export default defineAudit({ url, delais: { etape_ms: 500, calme_ms: 1500, plafond_ms: 2000 }, parcours: [{ id: "delais", critique: true, etapes: [
  { id: "tardive", run: async (page) => { await page.goto(url); await page.evaluate(() => { setTimeout(() => void fetch("/static/app.css?tardive"), 700); }); } },
  { id: "attente", run: async (page) => { await page.evaluate(() => { void fetch("/api/attente"); }); } },
  { id: "bloquee", run: () => new Promise(() => {}) },
] }] });
`);
    const result = await audit({ config, sortie });
    const { jeu } = readSet(result.jeu);
    const cold = (etape: string) => jeu.releves.find((r) => r.collecteur === "reseau" && r.coord.profil === "chromium-froid" && r.perimetre.niveau === "etape" && r.perimetre.etape === etape)!;
    assert.deepEqual(["tardive", "attente", "bloquee"].map((etape) => [etape, cold(etape).statut, cold(etape).ignorees]), [["tardive", "ok", 0], ["attente", "ok", 1], ["bloquee", "echec", 0]]);
    assert.ok(jeu.preuves.some((p) => p.coord.profil === "chromium-froid" && p.perimetre.niveau === "ressource" && p.perimetre.etape === "tardive" && p.charge.type_ressource === "Fetch"));
    assert.ok(lines.mock.calls.some((call) => /^step delais\/bloquee \(chromium-froid, iteration 1\) failed: timed out$/.test(String(call.arguments[0]))));
  });
  test("the command prints the criteria and the set", async () => {
    const { config, sortie } = project(witness.url);
    const lines: string[] = [];
    const original = console.log;
    console.log = (line: string) => { lines.push(line); };
    try { assert.equal(await main(["auditer", "--config", config, "--sortie", sortie]), 0); } finally { console.log = original; }
    assert.ok(lines.includes("6.2  non conforme (mesure)") && lines.includes("1.3  conforme (déclaration)"));
    assert.ok(lines.some((line) => line.includes(join(sortie, "jeux"))));
  });
});

// What the brief states without a test of its own, and the decisions added to it.

async function run(argv: string[]) {
  const out: string[] = [], err: string[] = [];
  const { log, error } = { log: console.log, error: console.error };
  console.log = (line: string) => { out.push(line); };
  console.error = (line: string) => { err.push(line); };
  try { return { code: await main(argv), out, err }; } finally { console.log = log; console.error = error; }
}

test("no command, an unknown command and an unknown option or argument print one line that names both commands", async () => {
  const cases: [string[], RegExp][] = [
    [[], /^no command/], [["inconnue"], /inconnue/],
    [["auditer", "--inconnue"], /--inconnue/], [["rejouer", "--jeu", "x", "--inconnue"], /--inconnue/], [["auditer", "x"], /positional|argument/i],
  ];
  for (const [argv, message] of cases) {
    const { code, out, err } = await run(argv);
    assert.deepEqual([code, out, err.length], [1, [], 1], argv.join(" "));
    assert.match(err[0]!, message);
    assert.ok(!err[0]!.includes("\n") && err[0]!.includes("constat auditer") && err[0]!.includes("constat rejouer"), err[0]);
  }
});
test("each fault of the declarations is one line of the error, and the command prints them on one line", async () => {
  const yaml = 'version: 1\nreponses:\n  - exigence: "6.3/compression-texte"\n    decison: conforme\n  - exigence: "1.3/inconnue"\n';
  const { config, sortie } = project("http://127.0.0.1:1", yaml);
  const { erreurs } = parseDeclarations(yaml, loadMapping());
  assert.ok(erreurs.length > 1);
  await assert.rejects(audit({ config, sortie }), (error: Error) => { assert.deepEqual(error.message.split("\n"), erreurs); return true; });
  const { code, err } = await run(["auditer", "--config", config, "--sortie", sortie]);
  assert.deepEqual([code, err], [1, [erreurs.join(" ; ")]]);
  assert.ok(!existsSync(sortie));
});

describe("the defaults of the command", { skip: SKIP_BROWSER, timeout: 300_000 }, () => {
  test("constat.config.ts and .constat by default; without ecoconception.yaml and with every step failing, the command prints what it has, says the audit did not take place and returns 1", async () => {
    const { config } = project("http://127.0.0.1:1"); // a port the browser refuses: every step fails at once
    rmSync(join(dirname(config), "ecoconception.yaml"));
    const cwd = process.cwd();
    process.chdir(dirname(config));
    try {
      const { code, out, err } = await run(["auditer"]);
      assert.deepEqual([code, err.at(-1)], [1, "no critical step could be measured: the audit did not take place"]);
      const [jeu, ...others] = readdirSync(join(".constat", "jeux"));
      assert.deepEqual(others, []);
      const set = join(".constat", "jeux", jeu!);
      // What rejouer prints, plus the set, just before the two files.
      const replayed = await run(["rejouer", "--jeu", set]);
      assert.deepEqual(out, [...replayed.out.slice(0, -2), set, ...replayed.out.slice(-2)]);
      assert.equal(replayed.code, 0); // rejouer evaluates a set, whatever was measured in it
      const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
      assert.deepEqual(readSet(set).jeu.contextes.map((context) => context.outil), [version]);
      assert.equal(readSet(set).jeu.preuves.filter((preuve) => preuve.type.startsWith("declaration.")).length, 0);
    } finally { process.chdir(cwd); }
  });
});

test("the audit took place when a step of a critical journey was measured, whatever the verdicts", () => {
  // The default plan: journey p is critical (steps a and b), journey q is not (step c).
  const A = { parcours: "p", etape: "a" }, B = { parcours: "p", etape: "b" }, C = { parcours: "q", etape: "c" };
  const took = (fill: (s: ReturnType<typeof makeSet>) => void) => { const s = makeSet(); fill(s); return tookPlace(s.build()); };
  assert.deepEqual([
    took((s) => s.relevesOk()),
    took((s) => { s.releve("reseau", "echec", A); s.releve("reseau", "ok", B); }),
    took((s) => { s.releve("reseau", "echec", A); s.releve("reseau", "ignore", B); s.releve("reseau", "ok", C); s.releve("hote", "ok"); s.releve("declaration", "ok"); }),
    took(() => {}),
  ], [true, true, false, false]);
});
