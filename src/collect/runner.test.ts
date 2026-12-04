import { after, before, describe, test } from "node:test";
import type { TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs, { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { syncBuiltinESMExports } from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { type Browser, type LaunchOptions, chromium } from "playwright";
import { witnessAudit } from "../../witness/audit.ts";
import { startWitness } from "../../witness/server.ts";
import { CHECKS } from "../checks/registry.ts";
import { parseDeclarations } from "../declaration/yaml.ts";
import { evaluate } from "../engine/evaluate.ts";
import { hashOf } from "../evidence/canonical.ts";
import { CanaryLeak, openSet } from "../evidence/kernel.ts";
import type { EvidenceSet, RawEvidence, Scope } from "../evidence/records.ts";
import { readSet } from "../evidence/store.ts";
import { EvidenceRefused } from "../evidence/types.ts";
import { type AuditConfig, defineAudit } from "../journey/config.ts";
import { loadMapping, loadReferential } from "../referential/load.ts";
import { SKIP_BROWSER } from "../testing/browser.ts";
import { type CollectOptions, assertBrowserInstalled, collect, commitOf, isRefusedRequest } from "./runner.ts";

const CHILD_TIMEOUT_MS = 60_000; // a collection run apart takes seconds; one that hangs is killed

test("a missing browser is said in one line, with the command", () => {
  assert.throws(() => assertBrowserInstalled("/nowhere/chrome"), { message: 'Chromium is not installed: run "npx playwright install chromium"' });
});

describe("collecting the witness", { skip: SKIP_BROWSER }, () => {
  const referentiel = loadReferential(), mapping = loadMapping();
  let witness: Awaited<ReturnType<typeof startWitness>>, jeu: EvidenceSet;
  // The verdicts on the witness rest on declared answers that expire: a fixed clock keeps them from changing with the calendar.
  const now = () => new Date("2026-12-02T10:00:00.000Z");
  const directories: string[] = [];
  const temporary = () => { const directory = mkdtempSync(join(tmpdir(), "constat-")); directories.push(directory); return directory; };
  const run = async (config: AuditConfig, options: Partial<CollectOptions> = {}) => {
    const sortie = temporary();
    const declarations = parseDeclarations(readFileSync("witness/ecoconception.yaml", "utf8"), mapping).preuves;
    const { directory } = await collect(config, { sortie, outil: "0.1.0", declarations, quietMs: 200, now, ...options });
    return { sortie, jeu: readSet(directory).jeu };
  };
  const conclude = (set: EvidenceSet) => evaluate({ jeu: set, referentiel, mapping, checks: CHECKS, outil: "0.1.0" });
  const withStep = (id: string, step: () => Promise<void>): AuditConfig => {
    const config = witnessAudit(witness.url);
    config.parcours[0]!.etapes.find((etape) => etape.id === id)!.run = step;
    return config;
  };
  // readSet gives the records sorted by id, an order that means nothing: the lists here follow the plan (profile, iteration, step, seq).
  const inPlanOrder = <T extends { coord: { profil: string | null; iteration: number | null; seq?: number }; perimetre: Scope }>(set: EvidenceSet, records: T[]) => {
    const profiles = set.plan.profils.map((p) => p.nom), steps = set.plan.parcours.flatMap((p) => p.etapes.map((e) => `${p.id}/${e.id}`));
    const key = (r: T) => [profiles.indexOf(r.coord.profil ?? ""), r.coord.iteration ?? 0, "etape" in r.perimetre ? steps.indexOf(`${r.perimetre.parcours}/${r.perimetre.etape}`) : -1, r.coord.seq ?? 0];
    return records.toSorted((a, b) => { const [x, y] = [key(a), key(b)]; return x.map((value, index) => value - y[index]!).find((d) => d !== 0) ?? 0; });
  };
  const releves = (set: EvidenceSet, collecteur: string) => inPlanOrder(set, set.releves.filter((r) => r.collecteur === collecteur))
    .map((r) => [r.coord.profil, r.perimetre.niveau === "etape" ? r.perimetre.etape : "service", r.statut].join(" "));
  before(async () => { witness = await startWitness(); ({ jeu } = await run(witnessAudit(witness.url))); });
  after(async () => {
    await witness.close();
    for (const directory of directories) rmSync(directory, { recursive: true, force: true });
  });

  test("plan, context and one relevé per step, profile and collector", () => {
    assert.deepEqual(jeu.plan.profils.map((p) => [p.nom, p.session]), [["chromium-froid", "froide"], ["chromium-chaud", "chaude"]]);
    assert.deepEqual(jeu.plan.parcours.map((p) => [p.id, p.critique, p.etapes.map((e) => e.id)]), [["consulter-salaries", true, ["accueil", "liste", "fiche"]]]);
    const context = jeu.contextes[0]!;
    assert.deepEqual([context.navigateur!.nom, context.configuration, context.collecteurs], ["chromium", { hotes_controles: ["127.0.0.1"], canaris: 3 }, { declaration: 1, hote: 1, reseau: 1 }]);
    assert.deepEqual(releves(jeu, "reseau"), ["chromium-froid", "chromium-chaud"].flatMap((profil) => ["accueil", "liste", "fiche"].map((etape) => `${profil} ${etape} ok`)));
    assert.deepEqual(releves(jeu, "hote"), ["chromium-froid service ok", "chromium-chaud service ok"]);
    assert.deepEqual(releves(jeu, "declaration"), [" service ok"]);
  });
  test("the requests of each step, cold then warm", () => {
    // A revalidated resource counts as read from the cache here; the network recorder tests tell them apart.
    const rows = (profil: string, etape: string) => jeu.preuves
      .filter((p) => p.type === "reseau.requete" && p.coord.profil === profil && p.perimetre.niveau === "ressource" && p.perimetre.etape === etape)
      .map((p) => `${p.charge.type_ressource} ${(p.charge.url as string).slice(witness.url.length)} ${p.charge.origine === "reseau" ? "reseau" : "cache"}`).sort();
    const shared = ["Script /static/app.js cache", "Stylesheet /static/app.css cache"];
    const record = ["Document /fiche/{id} reseau", "Document /salaries/{id} reseau", ...shared];
    assert.deepEqual(rows("chromium-froid", "accueil"), ["Document / reseau", "Script /static/app.js reseau", "Stylesheet /static/app.css reseau"]);
    assert.deepEqual(rows("chromium-froid", "liste"), ["Document /liste reseau", "Fetch /api/salaries/{id}?email={v} reseau", "Script /static/app.js cache", "Script /static/liste.js reseau", "Script /static/suivi.js reseau", "Stylesheet /static/app.css cache"]);
    assert.deepEqual(rows("chromium-froid", "fiche"), record);
    assert.deepEqual(rows("chromium-chaud", "accueil"), ["Document / reseau", ...shared]);
    assert.deepEqual(rows("chromium-chaud", "liste"), ["Document /liste reseau", "Fetch /api/salaries/{id}?email={v} reseau", "Script /static/app.js cache", "Script /static/liste.js cache", "Script /static/suivi.js reseau", "Stylesheet /static/app.css cache"]);
    assert.deepEqual(rows("chromium-chaud", "fiche"), record);
    assert.deepEqual(inPlanOrder(jeu, jeu.preuves.filter((p) => p.type === "hote.dns")).map((p) => [p.coord.profil, p.charge]),
      ["chromium-froid", "chromium-chaud"].map((profil) => [profil, { hote: "127.0.0.1", litteral: true, adresses_ipv4: 1, adresses_ipv6: 0 }]));
    assert.equal(jeu.preuves.filter((p) => p.type === "declaration.reponse").length, 6);
  });
  test("what the engine concludes on the witness", () => {
    const evaluation = conclude(jeu);
    const requirements = evaluation.criteres.flatMap((c) => c.exigences);
    assert.deepEqual(requirements.map((e) => [e.exigence, e.etat, e.verdict ?? e.verdict_propose, e.provenance]), [
      ["1.3/referent-identifie", "evalue", "conforme", "declaration"], ["1.3/contact-publie", "evalue", "conforme", "declaration"],
      ["3.3/ipv6", "evalue", "non_conforme", "mesure"], ["3.3/https", "evalue", "non_conforme", "mesure"], ["3.3/tls-1-3", "evalue", "non_conforme", "mesure"],
      ["3.3/adequation-protocoles", "a_confirmer", "conforme", null], ["3.3/protocoles-documentes", "evalue", "conforme", "declaration"],
      ["6.2/cache-navigateur", "evalue", "non_conforme", "mesure"], ["6.2/strategie-cache-documentee", "evalue", "conforme", "declaration"],
      ["6.3/compression-texte", "evalue", "non_conforme", "mesure"]]);
    const faults = (exigence: string) => evaluation.constats.filter((c) => c.exigence === exigence && c.issue === "non_conforme" && c.provenance === "mesure")
      .map((c) => [c.profil, c.perimetre.niveau === "etape" ? c.perimetre.etape : null, c.motifs.map((m) => `${m.code} ${m.sujet!.replace(witness.url, "")}`)]);
    assert.deepEqual(faults("6.2/cache-navigateur"), [["chromium-chaud", "liste", ["ressource_retelechargee GET /static/suivi.js"]]]);
    assert.deepEqual(faults("6.3/compression-texte"), [["chromium-froid", "liste", ["texte_non_compresse GET /api/salaries/{id}?email={v}", "texte_non_compresse GET /static/liste.js"]]]);
    assert.deepEqual(faults("3.3/ipv6").map((fault) => fault[2]), [["hote_sans_ipv6 127.0.0.1"], ["hote_sans_ipv6 127.0.0.1"], ["hote_sans_ipv6 127.0.0.1"]]);
    assert.deepEqual(faults("3.3/tls-1-3")[0]![2], ["origine_sans_tls "]); // the subject is the origin itself, removed by faults()
    assert.deepEqual(requirements.find((e) => e.exigence === "6.3/compression-texte")!.contradictions.map((c) => [c.nature, c.cellule.etape]), [["inter_provenance", "liste"]]);
    assert.deepEqual(evaluation.criteres.filter((c) => c.exigences.length > 0).map((c) => `${c.id} ${c.verdict}`), ["1.3 conforme", "3.3 non_conforme", "6.2 non_conforme", "6.3 non_conforme"]);
    assert.deepEqual(evaluation.indicateurs, { couverture_evaluation: { numerateur: 4, denominateur: 78 },
      couverture_automatique: { numerateur: 1, denominateur: 78 }, score: { numerateur: 5, denominateur: 401 } });
  });
  test("a step that throws: echec, then ignore, an error and never conforme", async () => {
    const { sortie, jeu: failed } = await run(withStep("liste", async () => { throw new Error("secret-detail camille.martin@temoin.test"); }));
    assert.deepEqual(releves(failed, "reseau"), ["chromium-froid accueil ok", "chromium-froid liste echec", "chromium-froid fiche ignore",
      "chromium-chaud accueil echec", "chromium-chaud liste ignore", "chromium-chaud fiche ignore"]);
    const states = Object.fromEntries(conclude(failed).criteres.flatMap((c) => c.exigences).map((e) => [e.exigence, e.etat]));
    assert.deepEqual([states["6.3/compression-texte"], states["6.2/cache-navigateur"]], ["erreur", "erreur"]);
    const files = readdirSync(sortie, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
    for (const file of files) assert.ok(!readFileSync(join(file.parentPath, file.name), "utf8").includes("secret-detail"));
  });
  // The stuck step is the first, so that no step that ends has to beat the time-out; a time-out that never fires is caught by the test's own.
  test("a step that never ends is cut", { timeout: 60_000 }, async () => {
    const { jeu: stuck } = await run(withStep("accueil", () => new Promise(() => {})), { stepTimeoutMs: 1500 });
    assert.deepEqual(releves(stuck, "reseau").filter((line) => line.startsWith("chromium-froid")), ["chromium-froid accueil echec", "chromium-froid liste ignore", "chromium-froid fiche ignore"]);
  });
  test("hosts that cannot be probed: IPv6 and TLS are in error, HTTPS is still judged", async () => {
    const { jeu: blind } = await run(witnessAudit(witness.url), { probe: async () => { throw new Error("app.test: ESERVFAIL"); } });
    assert.deepEqual(releves(blind, "hote"), ["chromium-froid service echec", "chromium-chaud service echec"]);
    const states = Object.fromEntries(conclude(blind).criteres.flatMap((c) => c.exigences).map((e) => [e.exigence, e.etat]));
    assert.deepEqual([states["3.3/ipv6"], states["3.3/tls-1-3"], states["3.3/https"]], ["erreur", "erreur", "evalue"]);
  });
  test("a canary that masking cannot hide fails the run and leaves no set", async () => {
    const config = witnessAudit(witness.url);
    config.canaris = ["equipe-camille"];
    config.parcours[0]!.etapes.push({ id: "equipe", run: async (page) => { await page.goto(`${witness.url}/equipe-camille`); } });
    const sortie = temporary();
    await assert.rejects(collect(config, { sortie, outil: "0.1.0", quietMs: 200 }), (error: unknown) => error instanceof CanaryLeak && error.canari === 0);
    assert.deepEqual(readdirSync(join(sortie, "jeux")), []);
  });

  // What the brief states without testing it, and the decisions that complete it.

  /** The process listeners collect adds while it runs. */
  const counts = () => ["unhandledRejection", "uncaughtException"].map((name) => process.listenerCount(name));
  /** Every browser the runner launches, to see whether it was closed. */
  function launched(t: TestContext): Browser[] {
    const browsers: Browser[] = [];
    const launch = chromium.launch.bind(chromium);
    t.mock.method(chromium, "launch", async (options?: LaunchOptions) => { const browser = await launch(options); browsers.push(browser); return browser; });
    return browsers;
  }

  test("the context says when, with which tool, browser and machine, and the plan names each step by its code", () => {
    const context = jeu.contextes[0]!;
    assert.deepEqual([context.debut, context.ancrage, context.outil, context.environnement], ["2026-12-02T10:00:00.000Z", { commit: commitOf(process.env) }, "0.1.0",
      { plateforme: process.platform, arch: process.arch, node: process.versions.node }]);
    assert.match(context.navigateur!.version, /^\d+(\.\d+)+$/);
    assert.ok(jeu.preuves.every((p) => p.observe_le === "2026-12-02T10:00:00.000Z"), "the kernel is given the same clock");
    assert.equal(jeu.plan.iterations, 1);
    assert.deepEqual(jeu.plan.parcours[0]!.etapes.map((e) => e.definition), witnessAudit(witness.url).parcours[0]!.etapes.map((e) => hashOf(e.run.toString())));
  });
  test("a step numbers its requests from 1, a profile its hosts, outside the iterations", () => {
    const steps = Map.groupBy(inPlanOrder(jeu, jeu.preuves.filter((p) => p.type === "reseau.requete")), (p) => `${p.coord.profil} ${p.perimetre.niveau === "ressource" ? p.perimetre.etape : ""}`);
    assert.equal(steps.size, 6);
    for (const [cell, evidence] of steps) assert.deepEqual(evidence.map((p) => [p.coord.passe, p.coord.iteration, p.coord.seq]), evidence.map((_, index) => ["mesure", 1, index + 1]), cell);
    assert.deepEqual(inPlanOrder(jeu, jeu.preuves.filter((p) => p.type === "hote.dns")).map((p) => p.coord),
      ["chromium-froid", "chromium-chaud"].map((profil) => ({ profil, passe: "mesure", iteration: null, seq: 1 })));
  });
  test("each iteration plays each journey in a new context, and controlled hosts that are given are written as given", async () => {
    const config = witnessAudit(witness.url);
    config.iterations = 2;
    config.hotes_controles = ["127.0.0.1", "cdn.example.test"];
    const { jeu: twice } = await run(config);
    assert.deepEqual([twice.plan.iterations, twice.contextes[0]!.configuration.hotes_controles], [2, ["127.0.0.1", "cdn.example.test"]]);
    assert.deepEqual(inPlanOrder(twice, twice.releves.filter((r) => r.collecteur === "reseau")).map((r) => `${r.coord.profil} ${r.coord.iteration} ${r.perimetre.niveau === "etape" ? r.perimetre.etape : ""} ${r.statut}`),
      ["chromium-froid", "chromium-chaud"].flatMap((profil) => [1, 2].flatMap((iteration) => ["accueil", "liste", "fiche"].map((etape) => `${profil} ${iteration} ${etape} ok`))));
    assert.deepEqual(releves(twice, "hote"), ["chromium-froid service ok", "chromium-chaud service ok"]);
    const secondColdVisit = twice.preuves.filter((p) => p.coord.profil === "chromium-froid" && p.coord.iteration === 2 && p.perimetre.niveau === "ressource" && p.perimetre.etape === "accueil");
    assert.deepEqual(secondColdVisit.map((p) => p.charge.origine), ["reseau", "reseau", "reseau"]);
  });
  test("a step that throws without being async fails like any other, and each failure is one line on the console", async (t) => {
    const console_ = t.mock.method(console, "error", () => {});
    const { sortie, jeu: failed } = await run(withStep("liste", () => { throw new Error("sync-detail\nsecond line"); }),
      { probe: async () => { throw new Error("app.test: ESERVFAIL\nsecond line"); } });
    assert.deepEqual(releves(failed, "reseau"), ["chromium-froid accueil ok", "chromium-froid liste echec", "chromium-froid fiche ignore",
      "chromium-chaud accueil echec", "chromium-chaud liste ignore", "chromium-chaud fiche ignore"]);
    assert.deepEqual(console_.mock.calls.map((call) => call.arguments), [
      ["step consulter-salaries/liste (chromium-froid, iteration 1) failed: sync-detail"], ["host probe (chromium-froid) failed: app.test: ESERVFAIL"],
      ["step consulter-salaries/liste (chromium-chaud, iteration 1, warm-up pass) failed: sync-detail"], ["host probe (chromium-chaud) failed: app.test: ESERVFAIL"]]);
    const files = readdirSync(sortie, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
    for (const file of files) assert.ok(!/sync-detail|ESERVFAIL/.test(readFileSync(join(file.parentPath, file.name), "utf8")));
  });
  test("a request the kernel refuses is counted in ignorees, and the collection goes on", async () => {
    const config = witnessAudit(witness.url);
    // A browser sends any method a page asks for; the type lists only the usual ones.
    config.parcours[0]!.etapes[0]!.run = async (page) => {
      await page.goto(witness.url);
      await page.evaluate(() => fetch("/", { method: "PROPFIND" }).then((response) => response.text()));
    };
    const { jeu: odd } = await run(config);
    assert.deepEqual(inPlanOrder(odd, odd.releves.filter((r) => r.collecteur === "reseau" && r.perimetre.niveau === "etape" && r.perimetre.etape === "accueil"))
      .map((r) => [r.coord.profil, r.statut, r.preuves, r.ignorees]), [["chromium-froid", "ok", 3, 1], ["chromium-chaud", "ok", 3, 1]]);
    assert.deepEqual(releves(odd, "reseau"), ["chromium-froid", "chromium-chaud"].flatMap((profil) => ["accueil", "liste", "fiche"].map((etape) => `${profil} ${etape} ok`)));
    assert.ok(!odd.preuves.some((p) => p.charge.methode === "PROPFIND"));
  });
  test("any other failure once the set is open removes it and closes the browser", async (t) => {
    const browsers = launched(t);
    const sortie = temporary();
    const listeners = counts();
    const probe = async () => [{ type: "hote.dns" as const, charge: { hote: "127.0.0.1", litteral: true } }]; // its counts are missing
    await assert.rejects(collect(witnessAudit(witness.url), { sortie, outil: "0.1.0", quietMs: 200, probe }),
      (error: unknown) => error instanceof EvidenceRefused && error.field === "adresses_ipv4");
    assert.deepEqual(readdirSync(join(sortie, "jeux")), []);
    assert.deepEqual(browsers.map((browser) => browser.isConnected()), [false]);
    assert.deepEqual(counts(), listeners);
  });
  test("a GITHUB_SHA that is not a commit fails the run before the set is opened or the browser started", async (t) => {
    const browsers = launched(t);
    const sortie = temporary();
    const saved = process.env.GITHUB_SHA, listeners = counts();
    process.env.GITHUB_SHA = "main";
    try {
      await assert.rejects(collect(witnessAudit(witness.url), { sortie, outil: "0.1.0" }), { message: "GITHUB_SHA: expected 40 or 64 lowercase hexadecimal characters" });
    } finally {
      if (saved === undefined) delete process.env.GITHUB_SHA;
      else process.env.GITHUB_SHA = saved;
    }
    assert.deepEqual([readdirSync(sortie), browsers, counts()], [[], [], listeners]);
  });

  // Fix round 1.

  /**
   * Collects the witness in a process of its own, with the step liste replaced by `variant`, and reads its set back. A process of its own:
   * node:test fails a test on any unhandled rejection, whoever handles it, while a user's process only dies of one that nobody handles.
   */
  async function collectApart(variant: "waitForResponse" | "waitFor" | "throwingHandler") {
    const sortie = temporary();
    const modules = ["./runner.ts", "../../witness/audit.ts", "../../witness/server.ts"].map((path) => new URL(path, import.meta.url).href);
    // A hung child is killed (SIGTERM, on which Playwright closes its browser) before the test's own time-out ends the test.
    const { stdout, stderr } = await execute(process.execPath, ["--input-type=module", "-e", APART, ...modules, sortie, variant], { timeout: CHILD_TIMEOUT_MS });
    const { listeners, directory, error, connected } = JSON.parse(stdout) as { listeners: number[][]; directory?: string; error?: string; connected: boolean[] };
    return { listeners, error, connected, lines: stderr.split("\n").filter((line) => line !== ""), jeux: readdirSync(join(sortie, "jeux")),
      jeu: directory === undefined ? undefined : readSet(directory).jeu };
  }
  test("a promise a failing step leaves behind, rejected when its context closes, is one console line and the run goes on", { timeout: 2 * CHILD_TIMEOUT_MS }, async () => {
    const { listeners, lines, jeu: failed } = await collectApart("waitForResponse");
    assert.deepEqual(releves(failed!, "reseau"), ["chromium-froid accueil ok", "chromium-froid liste echec", "chromium-froid fiche ignore",
      "chromium-chaud accueil echec", "chromium-chaud liste ignore", "chromium-chaud fiche ignore"]);
    assert.deepEqual(lines.filter((line) => !line.startsWith("step ")), Array(2).fill("unhandled promise rejection during the collection: page.waitForResponse: Target page, context or browser has been closed"));
    assert.deepEqual(listeners, [[0, 0], [0, 0]]);
  });
  test("a step that fails after its requests were made leaves no evidence of them", async (t) => {
    t.mock.method(console, "error", () => {});
    const config = witnessAudit(witness.url);
    const liste = config.parcours[0]!.etapes[1]!, original = liste.run;
    liste.run = async (page) => { await original(page); throw new Error("after its requests"); };
    const { jeu: late } = await run(config);
    assert.deepEqual(releves(late, "reseau"), ["chromium-froid accueil ok", "chromium-froid liste echec", "chromium-froid fiche ignore",
      "chromium-chaud accueil echec", "chromium-chaud liste ignore", "chromium-chaud fiche ignore"]);
    assert.deepEqual(late.preuves.filter((p) => p.type === "reseau.requete" && p.perimetre.niveau === "ressource" && p.perimetre.etape !== "accueil"), []);
  });
  test("a step that closes its own context fails the warm-up pass, and the collection goes on", async (t) => {
    const lines = t.mock.method(console, "error", () => {});
    const config = witnessAudit(witness.url);
    const fiche = config.parcours[0]!.etapes[2]!, original = fiche.run;
    fiche.run = async (page) => { await original(page); await page.context().close(); };
    const { jeu: closed } = await run(config);
    assert.deepEqual(releves(closed, "reseau"), ["chromium-froid accueil ok", "chromium-froid liste ok", "chromium-froid fiche ok",
      "chromium-chaud accueil echec", "chromium-chaud liste ignore", "chromium-chaud fiche ignore"]);
    assert.deepEqual(releves(closed, "hote"), ["chromium-froid service ok", "chromium-chaud service ok"]);
    const [line, ...others] = lines.mock.calls.map((call) => String(call.arguments[0]));
    assert.deepEqual(others, []);
    assert.match(line ?? "", /^step consulter-salaries\/fiche \(chromium-chaud, iteration 1, warm-up pass\) failed: [^\n]*closed$/);
  });
  test("a removal that fails in the abort keeps the error that caused it, with the removal as its cause", async (t) => {
    const sortie = temporary();
    const removal = Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" });
    // The kernel imports rmSync from node:fs: the mock reaches it once the built-in ES module bindings are synced.
    const rm = t.mock.method(fs, "rmSync", () => { throw removal; });
    syncBuiltinESMExports();
    const config = witnessAudit(witness.url);
    config.parcours[0]!.etapes[0]!.id = "Accueil"; // a name the kernel refuses in the plan, once the set is open and before the browser starts
    try {
      await assert.rejects(collect(config, { sortie, outil: "0.1.0" }),
        (error: unknown) => error instanceof Error && error.message === "plan.parcours[0].etapes[0].id: not a valid name" && error.cause === removal);
    } finally {
      rm.mock.restore();
      syncBuiltinESMExports();
    }
  });
  test("so is a floating waitFor of a step that succeeds", { timeout: 2 * CHILD_TIMEOUT_MS }, async () => {
    const { listeners, lines, jeu: floating } = await collectApart("waitFor");
    assert.deepEqual(releves(floating!, "reseau"), ["chromium-froid", "chromium-chaud"].flatMap((profil) => ["accueil", "liste", "fiche"].map((etape) => `${profil} ${etape} ok`)));
    assert.ok(lines.length > 0 && lines.every((line) => /^unhandled promise rejection during the collection: locator\.waitFor: [^\n]+$/.test(line)), lines.join("\n"));
    assert.deepEqual(listeners, [[0, 0], [0, 0]]);
  });
  test("an exception thrown outside any promise, by a page's event handler, ends the run: collect rejects with it, and no set or browser is left", { timeout: 2 * CHILD_TIMEOUT_MS }, async () => {
    const { listeners, error, connected, lines, jeux } = await collectApart("throwingHandler");
    assert.deepEqual([error, connected, jeux, lines, listeners], ["handler-detail", [false], [], [], [[0, 0], [0, 0]]]);
  });
  test("a resource a page asks for after its step returned is fetched by the warm-up pass too, so the warm pass reads it from the cache", async (t) => {
    // The witness has no such page: this one loads a cacheable script from a timer, 300 ms after its load event.
    const server = createServer((request, response) => {
      if (request.url === "/tardif.js") return void response.writeHead(200, { "content-type": "text/javascript", "cache-control": "max-age=3600" }).end("window.tardif = true;");
      response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" }).end('<!doctype html><title>t</title><link rel="icon" href="data:,">'
        + '<script>addEventListener("load", () => setTimeout(() => document.head.append(Object.assign(document.createElement("script"), { src: "/tardif.js" })), 300));</script>');
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => { server.closeAllConnections(); server.close(); });
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const config = defineAudit({ url, parcours: [{ id: "tardif", critique: true, etapes: [{ id: "accueil", run: async (page) => { await page.goto(url); } }] }] });
    const { jeu: late } = await run(config, { quietMs: 1000 }); // a quiet longer than the timer, so that the recorded passes see the script
    const rows = (profil: string) => late.preuves.filter((p) => p.type === "reseau.requete" && p.coord.profil === profil)
      .map((p) => `${p.charge.type_ressource} ${(p.charge.url as string).slice(url.length)} ${p.charge.origine}`).sort();
    assert.deepEqual([rows("chromium-froid"), rows("chromium-chaud")], [["Document / reseau", "Script /tardif.js reseau"], ["Document / reseau", "Script /tardif.js cache"]]);
    const cache = conclude(late).criteres.flatMap((c) => c.exigences).find((e) => e.exigence === "6.2/cache-navigateur")!;
    assert.deepEqual([cache.etat, cache.verdict], ["evalue", "conforme"]);
  });
});

const execute = promisify(execFile);
// The program collectApart runs: its arguments are the URLs of the runner, the witness audit and server, then the sortie and the variant.
// It prints the listener counts before and after collect, whether each browser it launched is still connected, and the set or the error.
const APART = `
const [runner, audit, server, sortie, variant] = process.argv.slice(1);
const { collect } = await import(runner);
const { witnessAudit } = await import(audit);
const { startWitness } = await import(server);
const { chromium } = await import("playwright");
const browsers = [], launch = chromium.launch.bind(chromium);
chromium.launch = async (options) => { const browser = await launch(options); browsers.push(browser); return browser; };
const witness = await startWitness();
const config = witnessAudit(witness.url);
const liste = config.parcours[0].etapes[1], original = liste.run;
liste.run = {
  waitForResponse: async (page) => { const response = page.waitForResponse("**/never"); await page.locator("#absent").click({ timeout: 500 }); await response; },
  waitFor: async (page) => { await original(page); void page.locator("#absent").waitFor(); },
  throwingHandler: async (page) => { page.on("response", () => { throw new Error("handler-detail"); }); await original(page); },
}[variant];
const counts = () => ["unhandledRejection", "uncaughtException"].map((name) => process.listenerCount(name));
const before = counts();
let outcome;
try {
  outcome = { directory: (await collect(config, { sortie, outil: "0.1.0", quietMs: 200 })).directory };
} catch (error) {
  outcome = { error: error.message };
}
console.log(JSON.stringify({ listeners: [before, counts()], connected: browsers.map((browser) => browser.isConnected()), ...outcome }));
await witness.close();
`;

test("only a refusal of a field of the request itself is counted; a refusal of the envelope the runner builds is a defect", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "constat-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const writer = openSet({ directory });
  writer.writePlan({ profils: [{ nom: "chromium-froid", navigateur: "chromium", session: "froide" }], iterations: 1,
    parcours: [{ id: "p", critique: true, etapes: [{ id: "a", definition: hashOf("a") }] }] });
  writer.writeContext({ debut: "2026-12-02T10:00:00.000Z", ancrage: { commit: null }, outil: "0.1.0", collecteurs: { reseau: 1 }, navigateur: null,
    environnement: { plateforme: "p", arch: "a", node: "n" }, configuration: { hotes_controles: ["app.test"], canaris: 0 } });
  const request: RawEvidence = {
    type: "reseau.requete", perimetre: { niveau: "etape", parcours: "p", etape: "a" }, coord: { profil: "chromium-froid", passe: "mesure", iteration: 1, seq: 1 },
    charge: { methode: "GET", url: "https://app.test/", type_ressource: "Document", statut: 200, protocole: "h2", type_mime: "text/html", encodage: null,
      origine: "reseau", octets_transferes: 1, octets_decodes: 1, entetes: {} },
  };
  writer.emit(request); // as it is, the kernel takes it
  /** What the kernel throws for the request changed by `change`, given to the function that decides. */
  const counted = (change: (raw: RawEvidence) => void) => {
    const raw = structuredClone(request);
    change(raw);
    try {
      writer.emit(raw);
    } catch (error) {
      return [error instanceof EvidenceRefused ? error.field : "not refused", isRefusedRequest(error)];
    }
    return assert.fail("the kernel took it");
  };
  assert.deepEqual([
    counted((raw) => { raw.charge.methode = "PROPFIND"; }), counted((raw) => { raw.charge.type_mime = "text/x_y"; }),
    counted((raw) => { raw.coord.seq = -1; }), counted((raw) => { raw.coord.iteration = 2; }), counted((raw) => { raw.coord.profil = "chromium-chaud"; }),
    counted((raw) => { raw.perimetre = { niveau: "etape", parcours: "p", etape: "b" }; }), counted((raw) => { raw.validite = { expire_le: "2027-01-01" }; }),
    counted((raw) => { raw.charge.ajout = 1; }), counted((raw) => { raw.type = "reseau.autre"; }),
  ], [
    ["methode", true], ["type_mime", true],
    ["coord.seq", false], ["coord.iteration", false], ["coord.profil", false], ["perimetre.etape", false], ["validite", false], ["ajout", false], ["type", false],
  ]);
  assert.equal(isRefusedRequest(new Error("methode")), false);
  writer.abort();
});

test("the commit is GITHUB_SHA when it is a full hash, null when it is absent or empty, and refused otherwise without being quoted", () => {
  const sha1 = "0123456789abcdef0123456789abcdef01234567", sha256 = "0123456789abcdef".repeat(4);
  assert.deepEqual([commitOf({}), commitOf({ GITHUB_SHA: "" }), commitOf({ GITHUB_SHA: sha1 }), commitOf({ GITHUB_SHA: sha256 })], [null, null, sha1, sha256]);
  for (const value of [sha1.toUpperCase(), sha1.slice(1), `${sha1}0`, `${sha1}\n`, ` ${sha1}`, sha1.replace("0", "g"), "secret-branch-name"]) {
    assert.throws(() => commitOf({ GITHUB_SHA: value }), { message: "GITHUB_SHA: expected 40 or 64 lowercase hexadecimal characters" }, JSON.stringify(value));
  }
});
