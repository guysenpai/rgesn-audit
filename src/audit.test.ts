import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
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
const temporary = () => { const directory = mkdtempSync(join(tmpdir(), "rgesn-audit-")); directories.push(directory); return directory; };

// The verdicts asserted here rest on declared answers that expire on 2027-11-20: pushed far ahead, no test fails on a calendar date.
// The answer that is expired on purpose (2026-06-30) stays as it is.
const WITNESS_YAML = readFileSync("witness/ecoconception.yaml", "utf8").replaceAll("expire_le: 2027-11-20", "expire_le: 2999-11-20");

/** A config file for the witness at `url`, with its declarations next to it. */
function project(url: string, yaml = WITNESS_YAML) {
  const directory = temporary();
  writeFileSync(join(directory, "rgesn-audit.config.ts"), `import { witnessAudit } from ${JSON.stringify(pathToFileURL(resolve("witness/audit.ts")).href)};\nexport default witnessAudit(${JSON.stringify(url)});\n`);
  writeFileSync(join(directory, "ecoconception.yaml"), yaml);
  return { config: join(directory, "rgesn-audit.config.ts"), sortie: join(directory, ".rgesn-audit") };
}

/** Runs the command as the user does, and keeps what it prints on each stream. */
async function run(argv: string[]) {
  const out: string[] = [], err: string[] = [];
  const { log, error } = { log: console.log, error: console.error };
  console.log = (line: string) => { out.push(line); };
  console.error = (line: string) => { err.push(line); };
  try { return { code: await main(argv), out, err }; } finally { console.log = log; console.error = error; }
}

/** Runs the command with `directory` as the current directory. */
async function runIn(directory: string, argv: string[]) {
  const cwd = process.cwd();
  process.chdir(directory);
  try { return await run(argv); } finally { process.chdir(cwd); }
}

test("a faulty ecoconception.yaml stops the audit before the browser starts", async () => {
  const { config, sortie } = project("http://127.0.0.1:1", 'version: 1\nreponses:\n  - exigence: "6.3/compression-texte"\n    decison: conforme\n');
  await assert.rejects(audit({ config, sortie }), /reponses\[0\] \(6\.3\/compression-texte\)/);
  assert.ok(!existsSync(sortie));
});
test("the command fails in one line on a missing config", async () => {
  const { code, err } = await run(["auditer", "--config", join(tmpdir(), "absent.config.ts")]);
  assert.deepEqual([code, err.length], [1, 1]);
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
    const { code, out: lines } = await run(["auditer", "--config", config, "--sortie", sortie]);
    assert.equal(code, 0);
    assert.ok(lines.includes("6.2  non conforme (mesure)") && lines.includes("1.3  conforme (déclaration)"));
    assert.ok(lines.some((line) => line.includes(join(sortie, "jeux"))));
  });
});

// What the brief states without a test of its own, and the decisions added to it.

test("no command, an unknown command and an unknown option or argument print one line that names the three commands", async () => {
  const cases: [string[], RegExp][] = [
    [[], /^no command/], [["inconnue"], /inconnue/],
    [["auditer", "--inconnue"], /--inconnue/], [["rejouer", "--jeu", "x", "--inconnue"], /--inconnue/], [["auditer", "x"], /positional|argument/i],
    [["ouvrir", "--inconnue"], /--inconnue/], [["ouvrir", "x"], /positional|argument/i],
  ];
  for (const [argv, message] of cases) {
    const { code, out, err } = await run(argv);
    assert.deepEqual([code, out, err.length], [1, [], 1], argv.join(" "));
    assert.match(err[0]!, message);
    assert.ok(!err[0]!.includes("\n") && ["auditer", "rejouer", "ouvrir"].every((name) => err[0]!.includes(`rgesn-audit ${name}`)), err[0]);
    assert.ok(err[0]!.includes("--url <adresse>"), err[0]); // the usage of auditer shows the option
  }
});
test("ouvrir refuses a port that is not an integer from 0 to 65535, in one line, before it listens", async () => {
  for (const port of ["abc", "65536", "-1", "1.5", "", "0x10"]) {
    assert.deepEqual(await run(["ouvrir", "--sans-ouvrir", `--port=${port}`]),
      { code: 1, out: [], err: [`--port: expected an integer from 0 to 65535, got ${JSON.stringify(port)}`] }, port);
  }
});
test("--help and -h print the usage of the three commands on the output; --version prints the version of the package; all return 0", async () => {
  const usage = ["rgesn-audit auditer [--config <fichier> | --url <adresse>] [--sortie <dossier>]", "rgesn-audit rejouer --jeu <dossier> [--date AAAA-MM-JJ] [--sortie <dossier>]",
    "rgesn-audit ouvrir [--port <port>] [--sortie <dossier>] [--sans-ouvrir]"];
  for (const flag of ["--help", "-h"]) assert.deepEqual(await run([flag]), { code: 0, out: usage, err: [] }, flag);
  const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.deepEqual(await run(["--version"]), { code: 0, out: [version], err: [] });
});

describe("auditing one page with --url", { skip: SKIP_BROWSER, timeout: 300_000 }, () => {
  let witness: Awaited<ReturnType<typeof startWitness>>;
  before(async () => { witness = await startWitness(); });
  after(() => witness.close());
  const declared = (set: string) => readSet(set).jeu.preuves.filter((preuve) => preuve.type.startsWith("declaration.")).length;

  test("without a file: one critical journey visite with one step page, the host of the address controlled, no declaration", async () => {
    const directory = temporary();
    const { code, out } = await runIn(directory, ["auditer", "--url", witness.url]);
    assert.equal(code, 0);
    assert.deepEqual(out.slice(0, 4), ["1.3  non évalué", "3.3  non conforme (mesure)", "6.2  non évalué", "6.3  conforme (mesure)"]);
    assert.equal(out.length, 7); // then the set, the evaluation and the report
    const set = join(directory, out[4]!);
    const { plan, contextes } = readSet(set).jeu;
    assert.deepEqual(plan.parcours.map((journey) => [journey.id, journey.critique, journey.etapes.map((step) => step.id)]), [["visite", true, ["page"]]]);
    assert.deepEqual(contextes.map((context) => context.configuration.hotes_controles), [[new URL(witness.url).hostname]]);
    assert.equal(declared(set), 0);
  });
  test("with ecoconception.yaml in the current directory, the declared answers are taken", async () => {
    const directory = temporary();
    writeFileSync(join(directory, "ecoconception.yaml"), WITNESS_YAML);
    const { code, out } = await runIn(directory, ["auditer", "--url", witness.url]);
    assert.equal(code, 0);
    assert.ok(out.includes("1.3  conforme (déclaration)"), out.join("\n"));
    assert.ok(declared(join(directory, out[4]!)) > 0);
  });
  test("a page that answers with an error status fails its step: the audit did not take place, as for a site that does not answer", async () => {
    const directory = temporary();
    const { code, out, err } = await runIn(directory, ["auditer", "--url", `${witness.url}/inconnu`]);
    assert.equal(code, 1);
    assert.ok(err.includes("step visite/page (chromium-froid, iteration 1) failed: the page answered 404"), err.join("\n"));
    assert.equal(err.at(-1), "no critical step could be measured: the audit did not take place");
    // 1.3 has nothing to measure: without a declaration it stays non évalué.
    assert.deepEqual(out.slice(0, 4), ["1.3  non évalué", "3.3  erreur de collecte", "6.2  erreur de collecte", "6.3  erreur de collecte"]);
    const { releves } = readSet(join(directory, out[4]!)).jeu;
    assert.deepEqual([...new Set(releves.filter((releve) => releve.collecteur === "reseau").map((releve) => releve.statut))], ["echec"]);
  });
});
test("--url with --config is refused in one line that names both, and nothing is written", async () => {
  const { config, sortie } = project("http://127.0.0.1:1");
  const { code, out, err } = await run(["auditer", "--url", "http://127.0.0.1:1", "--config", config, "--sortie", sortie]);
  assert.deepEqual({ code, out, err }, { code: 1, out: [], err: ["--url and --config cannot be given together: --url audits one page without a configuration file"] });
  assert.ok(!existsSync(sortie));
});
test("an address --url refuses is named by its option, with an example, before the browser starts; a file keeps its own message", async () => {
  for (const url of ["/accueil", "ftp://127.0.0.1/", "localhost:58278"]) {
    const { config, sortie } = project(url);
    assert.deepEqual(await run(["auditer", "--url", url, "--sortie", sortie]),
      { code: 1, out: [], err: ["--url: expected an absolute http or https address, for instance https://votre-site.example"] }, url);
    assert.deepEqual((await run(["auditer", "--config", config, "--sortie", sortie])).err, [`${config}: url: expected an absolute http or https URL`], url);
    assert.ok(!existsSync(sortie), url); // the set is opened only once the browser is found
  }
});
describe("without --url or --config, the configuration file of the current directory", () => {
  // A description whose url is refused: the line names the file that was read, and no browser is needed.
  const REFUSED = 'export default { url: "/accueil" };\n';
  const URL_REFUSED = "url: expected an absolute http or https URL";
  /** Runs `auditer` in a directory holding these files, package.json as `npm init -y` writes it unless one is given; nothing may be written. */
  async function auditerIn(files: Record<string, string>) {
    const directory = temporary();
    for (const [name, text] of Object.entries({ "package.json": '{ "type": "commonjs" }\n', ...files })) writeFileSync(join(directory, name), text);
    const result = await runIn(directory, ["auditer"]);
    assert.ok(!existsSync(join(directory, ".rgesn-audit")));
    return result;
  }

  test("rgesn-audit.config.mts is read, as a module even in a CommonJS project", async () => {
    assert.deepEqual(await auditerIn({ "rgesn-audit.config.mts": REFUSED }), { code: 1, out: [], err: [`rgesn-audit.config.mts: ${URL_REFUSED}`] });
  });
  test("rgesn-audit.config.ts is read when it is the only one", async () => {
    assert.deepEqual(await auditerIn({ "package.json": '{ "type": "module" }\n', "rgesn-audit.config.ts": REFUSED }),
      { code: 1, out: [], err: [`rgesn-audit.config.ts: ${URL_REFUSED}`] });
  });
  test("rgesn-audit.config.ts read as CommonJS: the line says what to do", async () => {
    const hint = 'rename it rgesn-audit.config.mts, or put "type": "module" in the package.json of the project';
    const cases: [string, string][] = [[REFUSED, "Unexpected token 'export'"], [`import { defineAudit } from "rgesn-audit";\n${REFUSED}`, "Cannot use import statement outside a module"]];
    for (const [text, message] of cases) {
      const { code, out, err } = await auditerIn({ "rgesn-audit.config.ts": text }); // Node's own warning comes first
      assert.deepEqual([code, out, err.at(-1)], [1, [], `rgesn-audit.config.ts: ${message}: ${hint}`], message);
    }
  });
  test("both are refused in one line that names both", async () => {
    assert.deepEqual(await auditerIn({ "rgesn-audit.config.mts": REFUSED, "rgesn-audit.config.ts": REFUSED }),
      { code: 1, out: [], err: ["rgesn-audit.config.mts and rgesn-audit.config.ts are both in the current directory: keep one, or name the one to read with --config"] });
  });
  test("with neither, the line names rgesn-audit.config.mts as the file to write, and --url", async () => {
    assert.deepEqual(await auditerIn({}),
      { code: 1, out: [], err: ["no rgesn-audit.config.mts in the current directory: write one, or audit a single page without a file with --url <adresse>"] });
  });
});
test("audit takes a configuration file or an address, never both", () => {
  // @ts-expect-error: the two together cannot be written; npm run typecheck fails if they ever can
  const both: Parameters<typeof audit>[0] = { config: "rgesn-audit.config.ts", url: "https://app.test", sortie: ".rgesn-audit" };
  assert.ok(both);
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
  test("rgesn-audit.config.ts and .rgesn-audit by default; without ecoconception.yaml and with every step failing, the command prints what it has, says the audit did not take place and returns 1", async () => {
    const { config } = project("http://127.0.0.1:1"); // a port the browser refuses: every step fails at once
    rmSync(join(dirname(config), "ecoconception.yaml"));
    const cwd = process.cwd();
    process.chdir(dirname(config));
    try {
      const { code, out, err } = await run(["auditer"]);
      assert.deepEqual([code, err.at(-1)], [1, "no critical step could be measured: the audit did not take place"]);
      const [jeu, ...others] = readdirSync(join(".rgesn-audit", "jeux"));
      assert.deepEqual(others, []);
      const set = join(".rgesn-audit", "jeux", jeu!);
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
