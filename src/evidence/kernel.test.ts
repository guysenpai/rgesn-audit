import { after, test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { canonicalize, contentId, hashOf, rootOf } from "./canonical.ts";
import { CanaryLeak, openSet } from "./kernel.ts";
import { EvidenceRefused } from "./types.ts";
import type { SetWriter } from "./kernel.ts";
import type { RawEvidence } from "./records.ts";
import { readSet } from "./store.ts";
import { writeSetByHand } from "../testing/hand-written-set.ts";

const made: string[] = [];
const tmp = () => {
  const directory = mkdtempSync(join(tmpdir(), "constat-"));
  made.push(directory);
  return directory;
};
after(() => { for (const directory of made) rmSync(directory, { recursive: true, force: true }); });

const step = { niveau: "etape", parcours: "p", etape: "a" } as const;
const requete = (url: string, seq = 1) => ({ type: "reseau.requete", perimetre: step, coord: { profil: "chromium-froid", passe: "mesure", iteration: 1, seq } as const,
  charge: { methode: "GET", url, type_ressource: "Script", statut: 200, protocole: "h2", type_mime: "text/javascript", encodage: "gzip", origine: "reseau",
    octets_transferes: 100, octets_decodes: 300, entetes: { "Cache-Control": "max-age=60", Authorization: "Bearer x" } } });
function write(options: { canaries?: string[]; urls?: string[]; tokenKey?: Buffer } = {}) {
  const directory = tmp();
  const set = openSet({ directory, canaries: options.canaries, now: () => new Date("2026-12-02T10:00:00.000Z"), tokenKey: options.tokenKey ?? Buffer.alloc(32, 1) });
  set.writePlan({ profils: [{ nom: "chromium-froid", navigateur: "chromium", session: "froide" }], iterations: 1,
    parcours: [{ id: "p", critique: true, etapes: [{ id: "a", definition: "sha256:" + "0".repeat(64) }] }] });
  set.writeContext({ debut: "2026-12-02T10:00:00.000Z", ancrage: { commit: null }, outil: "0.1.0", collecteurs: { reseau: 1 }, navigateur: null,
    environnement: { plateforme: "test", arch: "test", node: "24" }, configuration: { hotes_controles: ["app.test"], canaris: options.canaries?.length ?? 0 } });
  const urls = options.urls ?? ["https://app.test/salaries/4821300977?email=a%40b.fr", "https://app.test/app.js"];
  urls.forEach((url, index) => set.emit(requete(url, index + 1)));
  // The relevé counts what was written: the kernel checks it at close (final wave, A2).
  set.record({ collecteur: "reseau", version: 1, coord: { profil: "chromium-froid", passe: "mesure", iteration: 1 }, perimetre: step, statut: "ok", preuves: urls.length, ignorees: 0 });
  return { directory, set };
}

test("a written set reads back whole, under the name of its id", () => {
  const { set } = write();
  const closed = set.close();
  const { jeu, avertissements } = readSet(closed.directory);
  assert.equal(closed.id, "sha256:" + basename(closed.directory));
  assert.equal(jeu.id, closed.id);
  assert.deepEqual([jeu.preuves.length, jeu.releves.length, jeu.contextes.length, avertissements.length], [2, 1, 1, 0]);
  assert.deepEqual(readdirSync(closed.directory).sort(), ["contextes.jsonl", "index.json", "plan.json", "preuves.interne.jsonl", "preuves.jsonl", "releves.jsonl"]);
});
test("nothing raw reaches the disk", () => {
  const closed = write().set.close();
  const text = readdirSync(closed.directory).map((file) => readFileSync(join(closed.directory, file), "utf8")).join("\n");
  for (const raw of ["4821300977", "a%40b.fr", "a@b.fr", "Bearer", "authorization"]) assert.ok(!text.toLowerCase().includes(raw.toLowerCase()), raw);
  assert.ok(text.includes("GET https://app.test/salaries/{id}?email={v}"));
});
test("same inputs, same set id; another token key, another id", () => {
  assert.equal(write().set.close().id, write().set.close().id);
  assert.notEqual(write().set.close().id, write({ tokenKey: Buffer.alloc(32, 2) }).set.close().id);
});
test("a canary that masking missed fails the run and deletes the set", () => {
  const { directory, set } = write({ canaries: ["4821300977", "camille-martin"], urls: ["https://app.test/salaries/camille-martin"] });
  assert.throws(() => set.close(), (error: unknown) => error instanceof CanaryLeak && error.canari === 1 && !error.message.includes("camille"));
  assert.deepEqual(readdirSync(join(directory, "jeux")), []);
});
test("a modified or missing line is refused, with its file and line", () => {
  const closed = write().set.close();
  const file = join(closed.directory, "preuves.jsonl");
  const lines = readFileSync(file, "utf8").trimEnd().split("\n");
  writeFileSync(file, [lines[0], lines[1]!.replace('"statut":200', '"statut":201')].join("\n") + "\n");
  assert.throws(() => readSet(closed.directory), /preuves\.jsonl line 2: id does not match content/);
  writeFileSync(file, lines[0] + "\n");
  assert.throws(() => readSet(closed.directory), /preuves\.jsonl: root does not match index\.json/);
});
test("a set that was never closed is refused", () => {
  const { directory } = write();
  const working = join(directory, "jeux", readdirSync(join(directory, "jeux"))[0]!);
  assert.ok(existsSync(working));
  assert.throws(() => readSet(working), /set not closed/);
});
test("the refusal of a set that is not closed names the directory, whether it exists or not", () => {
  const { directory } = write();
  const working = join(directory, "jeux", readdirSync(join(directory, "jeux"))[0]!);
  for (const missing of [working, join(directory, "absent")]) assert.throws(() => readSet(missing), { message: `set not closed: no index.json in ${missing}` });
});
test("a canary too short to be searched is refused; an aborted set leaves nothing", () => {
  assert.throws(() => openSet({ directory: tmp(), canaries: ["4821300977", "4821300"] }), /canary 1 is shorter than 8 characters/);
  const { directory, set } = write();
  set.abort();
  assert.deepEqual(readdirSync(join(directory, "jeux")), []);
});
// Part 2, Task 0, fix round 1: the canary search normalizes each canary whole, which a run of marks longer than real text holds would make slow.
test("a canary that holds a run of more than 30 combining marks is refused by its rank, never its text", () => {
  const marks = (count: number) => "\u0301".repeat(count);
  assert.throws(() => openSet({ directory: tmp(), canaries: ["4821300977", `secret-name${marks(31)}`] }),
    (error: Error) => error.message === "canary 1 holds a run of more than 30 combining marks");
  openSet({ directory: tmp(), canaries: [`secret-name${marks(30)}`] }).abort();
});

// ---- Everything below goes beyond the tests of the brief: one test per rule or decision they leave out.

type PlanInput = Parameters<SetWriter["writePlan"]>[0];
type ContextInput = Parameters<SetWriter["writeContext"]>[0];
type ReleveInput = Parameters<SetWriter["record"]>[0];
const now = () => new Date("2026-12-02T10:00:00.000Z");
const tokenKey = Buffer.alloc(32, 1);
const definition = "sha256:" + "0".repeat(64);
const planInput: PlanInput = { profils: [{ nom: "chromium-froid", navigateur: "chromium", session: "froide" }], iterations: 2,
  parcours: [{ id: "p", critique: true, etapes: [{ id: "a", definition }, { id: "b", definition }] }, { id: "q", critique: false, etapes: [{ id: "c", definition }] }] };
// The three collectors of the evidence types: a relevé is of a collector of the context (final wave, A3).
const contextInput: ContextInput = { debut: "2026-12-02T10:00:00.000Z", ancrage: { commit: null }, outil: "0.1.0", collecteurs: { reseau: 1, hote: 1, declaration: 1 }, navigateur: null,
  environnement: { plateforme: "test", arch: "test", node: "24" }, configuration: { hotes_controles: ["app.test"], canaris: 0 } };
const releveInput: ReleveInput = { collecteur: "reseau", version: 1, coord: { profil: "chromium-froid", passe: "mesure", iteration: 1 }, perimetre: step, statut: "ok", preuves: 0, ignorees: 0 };
const fresh = (directory = tmp(), canaries?: string[]) => openSet({ directory, canaries, now, tokenKey });
function open(directory = tmp()) {
  const set = fresh(directory);
  set.writePlan(planInput);
  set.writeContext(contextInput);
  return { directory, set };
}
const working = (directory: string) => join(directory, "jeux", readdirSync(join(directory, "jeux"))[0]!);
const lines = (file: string) => readFileSync(file, "utf8").split("\n").filter((line) => line !== "");

test("calls out of order are refused and leave the set usable", () => {
  const set = fresh();
  assert.throws(() => set.writeContext(contextInput), /writeContext: writePlan must be called first/);
  assert.throws(() => set.emit(requete("https://app.test/")), /emit: writePlan and writeContext must be called first/);
  assert.throws(() => set.record(releveInput), /record: writePlan and writeContext must be called first/);
  assert.throws(() => set.close(), /close: writePlan and writeContext must be called first/);
  set.writePlan(planInput);
  assert.throws(() => set.writePlan(planInput), /writePlan: already called/);
  assert.throws(() => set.emit(requete("https://app.test/")), /emit: writePlan and writeContext must be called first/);
  set.writeContext(contextInput);
  assert.throws(() => set.writeContext(contextInput), /writeContext: already called/);
  set.emit(requete("https://app.test/"));
  assert.equal(readSet(set.close().directory).jeu.preuves.length, 1);
});
test("after close or abort every call is refused; abort never touches a closed set", () => {
  const { set } = open();
  const closed = set.close();
  const calls = (writer: SetWriter) => [() => writer.writePlan(planInput), () => writer.writeContext(contextInput), () => writer.emit(requete("https://app.test/")),
    () => writer.record(releveInput), () => writer.close()];
  for (const call of calls(set)) assert.throws(call, /set is closed or aborted/);
  set.abort();
  set.abort();
  assert.equal(readSet(closed.directory).jeu.id, closed.id);

  const aborted = open();
  aborted.set.abort();
  aborted.set.abort();
  for (const call of calls(aborted.set)) assert.throws(call, /set is closed or aborted/);
  assert.deepEqual(readdirSync(join(aborted.directory, "jeux")), []);
});
test("a plan with a bad or duplicate name, or too few iterations, is refused with the field and never the value", () => {
  const journey = planInput.parcours[0]!;
  const profile = planInput.profils[0]!;
  const cases: [PlanInput, RegExp][] = [
    [{ ...planInput, profils: [{ ...profile, nom: "Secret Name" }] }, /plan\.profils\[0\]\.nom/],
    [{ ...planInput, profils: [profile, profile] }, /plan\.profils\[1\]\.nom: duplicate/],
    [{ ...planInput, parcours: [{ ...journey, id: "Secret_Name" }] }, /plan\.parcours\[0\]\.id/],
    [{ ...planInput, parcours: [journey, journey] }, /plan\.parcours\[1\]\.id: duplicate/],
    [{ ...planInput, parcours: [{ ...journey, etapes: [{ id: "secret--name", definition }] }] }, /plan\.parcours\[0\]\.etapes\[0\]\.id/],
    [{ ...planInput, parcours: [{ ...journey, etapes: [journey.etapes[0]!, journey.etapes[0]!] }] }, /plan\.parcours\[0\]\.etapes\[1\]\.id: duplicate/],
    [{ ...planInput, parcours: [{ ...journey, etapes: [{ id: "a", definition: "secret" }] }] }, /plan\.parcours\[0\]\.etapes\[0\]\.definition/],
    [{ ...planInput, parcours: [{ ...journey, etapes: [{ id: "a", definition: "sha256:" + "A".repeat(64) }] }] }, /plan\.parcours\[0\]\.etapes\[0\]\.definition/],
    [{ ...planInput, parcours: [{ ...journey, etapes: [{ id: "a", definition: "sha256:" + "0".repeat(63) }] }] }, /plan\.parcours\[0\]\.etapes\[0\]\.definition/],
    [{ ...planInput, iterations: 0 }, /plan\.iterations/],
    [{ ...planInput, iterations: 1.5 }, /plan\.iterations/],
  ];
  for (const [plan, pattern] of cases) {
    const set = fresh();
    assert.throws(() => set.writePlan(plan), (error: Error) => pattern.test(error.message) && !/secret/i.test(error.message), pattern.source);
    set.writePlan(planInput); // a refused plan wrote nothing and did not count as the call
  }
  const twoJourneys = fresh();
  twoJourneys.writePlan({ ...planInput, parcours: [journey, { id: "q", critique: false, etapes: [journey.etapes[0]!] }] }); // the same step id in two journeys is fine
});
test("an evidence that does not fit the plan is refused with the field and never the value, and writes nothing", () => {
  const { directory, set } = open();
  const base = requete("https://app.test/");
  const refused = (change: Record<string, unknown>, pattern: RegExp) => {
    const raw = { ...base, ...change } as RawEvidence;
    assert.throws(() => set.emit(raw), (error: Error) => pattern.test(error.message) && !error.message.includes("secret"), pattern.source);
  };
  const scope = (parcours: string, etape: string) => ({ perimetre: { niveau: "etape", parcours, etape } });
  const coord = (change: Record<string, unknown>) => ({ coord: { ...base.coord, ...change } });
  refused(scope("secret-journey", "a"), /perimetre\.parcours/);
  refused(scope("p", "secret-step"), /perimetre\.etape/);
  refused(scope("q", "a"), /perimetre\.etape/); // step a belongs to p, not to q
  refused(coord({ profil: "secret-profile" }), /coord\.profil/);
  refused(coord({ passe: "secret-pass" }), /coord\.passe/);
  for (const iteration of [0, 3, 1.5, "1"]) refused(coord({ iteration }), /coord\.iteration/);
  for (const seq of [-1, 1.5, "1", null]) refused(coord({ seq }), /coord\.seq/);
  // Only a declaration carries an expiry (final wave, A1): its form is checked on one.
  const declared = { type: "declaration.reponse", perimetre: { niveau: "service" }, coord: { profil: null, passe: null, iteration: null, seq: 1 },
    charge: { exigence: "6.3/compression-texte", decision: "conforme", justification: "j", par: "p", le: "2026-12-02" } };
  refused({ ...declared, validite: { expire_le: "secret-date" } }, /validite\.expire_le/);
  refused({ ...declared, validite: { expire_le: "2026-12-02T10:00:00Z" } }, /validite\.expire_le/);
  refused({ ...declared, validite: {} }, /validite\.expire_le/);
  refused({ charge: { ...base.charge, statut: 200.5 } }, /reseau\.requete.*statut/); // prepare's own refusal
  assert.equal(readFileSync(join(working(directory), "preuves.jsonl"), "utf8"), "");

  set.emit({ ...base, ...coord({ seq: 0 }) } as RawEvidence);
  set.emit({ ...declared, validite: { expire_le: "2026-12-31" } } as RawEvidence);
  set.emit({ type: "hote.dns", perimetre: { niveau: "service" }, coord: { profil: null, passe: "mesure", iteration: null, seq: 1 }, charge: { hote: "app.test", litteral: false, adresses_ipv4: 1, adresses_ipv6: 0 } });
  const { jeu } = readSet(set.close().directory);
  const byType = (type: string) => jeu.preuves.find((evidence) => evidence.type === type);
  assert.equal(jeu.preuves.length, 3);
  assert.deepEqual(byType("declaration.reponse")?.validite, { expire_le: "2026-12-31" });
  assert.equal(byType("reseau.requete")?.coord.seq, 0);
  assert.ok(byType("hote.dns") !== undefined && byType("hote.dns")?.validite === undefined);
});
test("an evidence and a relevé carry the envelope of their type and only their own keys", () => {
  const { set } = open();
  set.emit({ ...requete("https://app.test/"), stray: "secret", coord: { ...requete("https://app.test/").coord, stray: "secret" } } as RawEvidence);
  // Only a declaration carries an expiry (final wave, A1): its envelope is checked on one.
  set.emit({ type: "declaration.reponse", perimetre: { niveau: "service" }, coord: { profil: null, passe: null, iteration: null, seq: 1 }, validite: { expire_le: "2026-12-31", stray: "secret" },
    charge: { exigence: "6.3/compression-texte", decision: "conforme", justification: "j", par: "p", le: "2026-12-02" } } as RawEvidence);
  set.record({ ...releveInput, preuves: 1, stray: "secret", coord: { ...releveInput.coord, stray: "secret" }, perimetre: { ...step, stray: "secret" } } as ReleveInput);
  const { jeu } = readSet(set.close().directory);
  const evidence = jeu.preuves.find(({ type }) => type === "reseau.requete");
  const declared = jeu.preuves.find(({ type }) => type === "declaration.reponse");
  assert.deepEqual(Object.keys(jeu.releves[0]!).sort(), ["collecteur", "contexte", "coord", "id", "ignorees", "perimetre", "preuves", "schema", "statut", "version"]);
  assert.deepEqual(jeu.releves[0]?.coord, releveInput.coord);
  assert.deepEqual(jeu.releves[0]?.perimetre, step);
  assert.deepEqual(declared?.validite, { expire_le: "2026-12-31" });
  assert.deepEqual(Object.keys(declared!).sort(), ["charge", "contexte", "coord", "diffusion", "id", "methode", "observe_le", "perimetre", "provenance", "schema", "type", "validite"]);
  assert.deepEqual(Object.keys(evidence!).sort(), ["charge", "contexte", "coord", "diffusion", "id", "methode", "observe_le", "perimetre", "provenance", "schema", "type"]);
  assert.deepEqual(evidence?.coord, { profil: "chromium-froid", passe: "mesure", iteration: 1, seq: 1 });
  assert.deepEqual([evidence?.provenance, evidence?.diffusion, evidence?.methode, evidence?.observe_le], ["mesure", "exportable", { collecteur: "reseau", version: 1 }, "2026-12-02T10:00:00.000Z"]);
});
test("a relevé that does not fit the plan is refused with the field and never the value", () => {
  const { set } = open();
  const refused = (change: Record<string, unknown>, pattern: RegExp) => {
    const releve = { ...releveInput, ...change } as ReleveInput;
    assert.throws(() => set.record(releve), (error: Error) => pattern.test(error.message) && !error.message.includes("secret"), pattern.source);
  };
  const coord = (change: Record<string, unknown>) => ({ coord: { ...releveInput.coord, ...change } });
  refused({ collecteur: "secret collector" }, /collecteur/);
  for (const field of ["version", "preuves", "ignorees"]) for (const value of [-1, 1.5, "1"]) refused({ [field]: value }, new RegExp(field));
  refused({ statut: "secret-status" }, /statut/);
  refused(coord({ profil: "secret-profile" }), /coord\.profil/);
  refused(coord({ passe: "secret-pass" }), /coord\.passe/);
  refused(coord({ iteration: 3 }), /coord\.iteration/);
  refused({ perimetre: { niveau: "etape", parcours: "p", etape: "secret-step" } }, /perimetre\.etape/);
  refused({ perimetre: { niveau: "etape", parcours: "secret-journey", etape: "a" } }, /perimetre\.parcours/);
  refused({ perimetre: { niveau: "parcours", parcours: "p" } }, /perimetre\.niveau/);
  // A relevé without coordinates is one of the declarations (final wave, A1).
  set.record({ ...releveInput, collecteur: "declaration", ...coord({ profil: null, passe: null, iteration: null }), perimetre: { niveau: "service" }, statut: "ignore", preuves: 0, ignorees: 3 });
  const { jeu } = readSet(set.close().directory);
  assert.deepEqual(jeu.releves.map((releve) => releve.perimetre), [{ niveau: "service" }]);
  assert.deepEqual(jeu.releves[0]?.coord, { profil: null, passe: null, iteration: null });
});
test("an evidence already written is not written again", () => {
  const { directory, set } = open();
  const first = set.emit(requete("https://app.test/"));
  assert.equal(set.emit(requete("https://app.test/")), first);
  assert.notEqual(set.emit(requete("https://app.test/", 2)), first);
  assert.equal(lines(join(working(directory), "preuves.jsonl")).length, 2);
});
test("a canary is reported with the file and the line where the final content holds it", () => {
  const leakOf = (build: (set: SetWriter) => void) => {
    const directory = tmp();
    const set = fresh(directory, ["4821300977", "camille-martin"]);
    build(set);
    let leak: unknown;
    try { set.close(); } catch (error) { leak = error; }
    assert.ok(leak instanceof CanaryLeak);
    assert.deepEqual(readdirSync(join(directory, "jeux")), []);
    assert.throws(() => set.close(), /set is closed or aborted/);
    return leak;
  };
  const counted: ContextInput = { ...contextInput, configuration: { ...contextInput.configuration, canaris: 2 } }; // final wave, A3
  const plan = (id: string): PlanInput => ({ ...planInput, parcours: [{ id, critique: true, etapes: [{ id: "a", definition }] }] });
  const through = (build: (set: SetWriter) => void) => (set: SetWriter) => { set.writePlan(planInput); set.writeContext(counted); build(set); };
  const inUrl = leakOf(through((set) => { set.emit(requete("https://app.test/ok", 1)); set.emit(requete("https://app.test/x/camille-martin", 2)); }));
  assert.deepEqual([inUrl.canari, inUrl.fichier, inUrl.ligne, inUrl.message], [1, "preuves.jsonl", 2, "canary 1 found in preuves.jsonl line 2"]);
  const inPlan = leakOf((set) => { set.writePlan(plan("camille-martin")); set.writeContext(counted); });
  assert.deepEqual([inPlan.canari, inPlan.fichier, inPlan.ligne], [1, "plan.json", 1]);
  const inContext = leakOf((set) => { set.writePlan(planInput); set.writeContext({ ...counted, outil: "camille-MARTIN" }); });
  assert.deepEqual([inContext.canari, inContext.fichier, inContext.ligne], [1, "contextes.jsonl", 1]);
  const inBoth = leakOf((set) => { set.writePlan(planInput); set.writeContext({ ...counted, outil: "4821300977 and camille-martin" }); });
  assert.deepEqual([inBoth.canari, inBoth.fichier, inBoth.ligne], [0, "contextes.jsonl", 1]); // the lowest rank of the line
  // A collector is one of the context (final wave, A3): the field of a relevé left free is ignorees, which the numeric canary fits.
  const inReleve = leakOf(through((set) => { set.record(releveInput); set.record({ ...releveInput, coord: { ...releveInput.coord, iteration: 2 }, ignorees: 4821300977 }); }));
  assert.deepEqual([inReleve.canari, inReleve.fichier, inReleve.ligne], [0, "releves.jsonl", 2]);
});
test("closing a set whose id already exists keeps the existing directory and deletes the working one", () => {
  const directory = tmp();
  const build = () => { const { set } = open(directory); set.emit(requete("https://app.test/")); return set.close(); };
  const first = build();
  const second = build();
  assert.deepEqual(second, first);
  assert.deepEqual(readdirSync(join(directory, "jeux")), [basename(first.directory)]);
  assert.equal(readSet(second.directory).jeu.id, first.id);
});
test("the working directory is named at random and the jeux directory is created when missing", () => {
  const directory = join(tmp(), "nested", ".constat");
  const first = open(directory);
  assert.match(readdirSync(join(directory, "jeux"))[0]!, /^\.en-cours-[0-9a-f]{8}$/);
  const second = fresh(directory);
  assert.equal(readdirSync(join(directory, "jeux")).length, 2);
  first.set.abort();
  second.abort();
});
test("every file holds canonical records, one per line, and the index ties them together", () => {
  const closed = write().set.close();
  const read = (file: string) => readFileSync(join(closed.directory, file), "utf8");
  for (const file of readdirSync(closed.directory)) {
    const text = read(file);
    assert.ok(text === "" || text.endsWith("\n"), file);
    for (const line of lines(join(closed.directory, file))) assert.equal(canonicalize(JSON.parse(line)), line, file);
  }
  assert.equal(read("preuves.interne.jsonl"), "");
  assert.equal(lines(join(closed.directory, "plan.json")).length, 1);
  const index = JSON.parse(read("index.json"));
  const ids = (file: string) => lines(join(closed.directory, file)).map((line) => JSON.parse(line).id);
  assert.deepEqual(index, { schema: "evidence/v1", plan: ids("plan.json")[0], contextes: ids("contextes.jsonl"),
    racines: { releves: rootOf(ids("releves.jsonl")), preuves: rootOf(ids("preuves.jsonl")), preuves_internes: rootOf([]) } });
  assert.equal(hashOf(index), closed.id);
  const { jeu } = readSet(closed.directory);
  assert.equal(jeu.contextes[0]?.plan, jeu.plan.id);
  for (const record of [...jeu.preuves, ...jeu.releves]) assert.equal(record.contexte, jeu.contextes[0]?.id);
});
test("a canary written escaped in JSON (quote, backslash) is found as well", () => {
  const canaries = ['quote"canary', "back\\slash-canary"];
  for (const [rank, outil] of canaries.entries()) {
    const directory = tmp();
    const set = fresh(directory, canaries);
    set.writePlan(planInput);
    set.writeContext({ ...contextInput, outil: `tool ${canaries[rank]}`, configuration: { ...contextInput.configuration, canaris: 2 } });
    assert.throws(() => set.close(), (error: unknown) => error instanceof CanaryLeak && error.canari === rank && error.fichier === "contextes.jsonl" && error.ligne === 1);
    assert.deepEqual(readdirSync(join(directory, "jeux")), []);
  }
});
test("the token key is drawn at random when absent", () => {
  const build = () => {
    const directory = tmp();
    const set = openSet({ directory, now });
    set.writePlan(planInput);
    set.writeContext(contextInput);
    set.emit(requete("https://app.test/a/4821300977"));
    return set.close();
  };
  assert.notEqual(build().id, build().id);
});
test("the token key is never written", () => {
  const key = randomBytes(32);
  const closed = write({ tokenKey: key, urls: ["https://app.test/a/4821300977"] }).set.close();
  const text = readdirSync(closed.directory).map((file) => readFileSync(join(closed.directory, file), "utf8")).join("\n");
  for (const form of [key.toString("hex"), key.toString("base64"), key.toString("base64url")]) assert.ok(!text.includes(form), form);
});

test("readSet refuses an index of another schema or without the shape of an index", () => {
  const closed = write().set.close();
  const file = join(closed.directory, "index.json");
  const index = JSON.parse(readFileSync(file, "utf8"));
  writeFileSync(file, canonicalize({ ...index, schema: "evidence/v2" }) + "\n");
  assert.throws(() => readSet(closed.directory), /index\.json: schema is not evidence\/v1/);
  writeFileSync(file, canonicalize({ ...index, racines: null }) + "\n");
  assert.throws(() => readSet(closed.directory), /index\.json: malformed/);
  writeFileSync(file, "[]\n");
  assert.throws(() => readSet(closed.directory), /index\.json: schema is not evidence\/v1/);
});
test("readSet gives the id of the index, whatever the directory is called", () => {
  const closed = write().set.close();
  const renamed = join(closed.directory, "..", "renamed");
  renameSync(closed.directory, renamed);
  assert.equal(readSet(renamed).jeu.id, closed.id);
});
test("readSet returns the records sorted by id, whatever the order of the lines", () => {
  const { set } = open();
  ["a", "b", "c", "d"].forEach((name, index) => set.emit(requete(`https://app.test/${name}.js`, index + 1)));
  // A step's relevé has an iteration (final wave, A1): the third one is of another step.
  [1, 2, 3].forEach((iteration) => set.record(iteration === 3 ? { ...releveInput, perimetre: { ...step, etape: "b" } } : { ...releveInput, coord: { ...releveInput.coord, iteration }, preuves: iteration === 1 ? 4 : 0 }));
  const closed = set.close();
  const before = readSet(closed.directory).jeu;
  for (const records of [before.preuves, before.releves]) assert.deepEqual(records.map((record) => record.id), records.map((record) => record.id).sort());
  for (const file of ["preuves.jsonl", "releves.jsonl"]) {
    const path = join(closed.directory, file);
    const [first, second, ...rest] = lines(path);
    writeFileSync(path, [second, first, ...rest].join("\n") + "\n");
  }
  assert.deepEqual(readSet(closed.directory).jeu, before);
});
test("readSet names the file of a plan, a context or a line that does not match", () => {
  const first = write().set.close();
  const plan = join(first.directory, "plan.json");
  writeFileSync(plan, readFileSync(plan, "utf8").replace('"iterations":1', '"iterations":2'));
  assert.throws(() => readSet(first.directory), /plan\.json line 1: id does not match content/);

  const second = write().set.close();
  writeFileSync(join(second.directory, "contextes.jsonl"), "");
  assert.throws(() => readSet(second.directory), /contextes\.jsonl: ids do not match index\.json/);

  const third = write().set.close();
  const file = join(third.directory, "releves.jsonl");
  writeFileSync(file, "{not json\n");
  assert.throws(() => readSet(third.directory), /releves\.jsonl line 1: not valid JSON/);
  writeFileSync(file, "[]\n");
  assert.throws(() => readSet(third.directory), /releves\.jsonl line 1: id does not match content/);
});
test("readSet refuses a plan file that holds two records", () => {
  const closed = write().set.close();
  const file = join(closed.directory, "plan.json");
  writeFileSync(file, readFileSync(file, "utf8").repeat(2));
  assert.throws(() => readSet(closed.directory), /plan\.json: expected exactly one record/);
});
test("readSet checks the root of the internal evidence too", () => {
  const closed = write().set.close();
  const record = { schema: "evidence/v1", type: "x.y" };
  writeFileSync(join(closed.directory, "preuves.interne.jsonl"), canonicalize({ ...record, id: contentId(record) }) + "\n");
  assert.throws(() => readSet(closed.directory), /preuves\.interne\.jsonl: root does not match index\.json/);
});
test("readSet does not need the newline after the last record", () => {
  const closed = write().set.close();
  const file = join(closed.directory, "preuves.jsonl");
  writeFileSync(file, readFileSync(file, "utf8").trimEnd());
  assert.equal(readSet(closed.directory).jeu.preuves.length, 2);
});
test("readSet refuses a plan that is not the one of the index", () => {
  const closed = write().set.close();
  const file = join(closed.directory, "plan.json");
  const plan = JSON.parse(readFileSync(file, "utf8"));
  const other = { ...plan, iterations: 2 };
  writeFileSync(file, canonicalize({ ...other, id: contentId(other) }) + "\n");
  assert.throws(() => readSet(closed.directory), /plan\.json: id does not match index\.json/);
});

test("readSet checks the root of the relevés", () => {
  const closed = write().set.close();
  writeFileSync(join(closed.directory, "releves.jsonl"), "");
  assert.throws(() => readSet(closed.directory), /releves\.jsonl: root does not match index\.json/);
});
test("index.json is written only once the canary search is over", () => {
  const { directory, set } = write({ canaries: ["camille-martin"] });
  const dir = working(directory);
  unlinkSync(join(dir, "releves.jsonl")); // the search cannot read it: close fails before the end of the search
  assert.throws(() => set.close(), /releves\.jsonl/);
  assert.ok(!existsSync(join(dir, "index.json")));
  assert.throws(() => readSet(dir), /set not closed/);
});
test("a relevé for the same collector, coord and scope is written once; another content is refused", () => {
  const { directory, set } = open();
  const first = set.record(releveInput);
  assert.equal(set.record({ ...releveInput }), first);
  assert.throws(() => set.record({ ...releveInput, statut: "echec", preuves: 7 }), (error: Error) => /a relevé is already recorded for this collector, coord and scope/.test(error.message) && !/echec|7/.test(error.message));
  assert.throws(() => set.record({ ...releveInput, ignorees: 1 }), /already recorded/); // a version other than the context's is refused before (final wave, A3)
  assert.equal(lines(join(working(directory), "releves.jsonl")).length, 1);
  // Another coord, another scope or another collector is another relevé, each where its collector's evidence lives (part 2, Task 0).
  set.record({ ...releveInput, coord: { ...releveInput.coord, iteration: 2 } });
  set.record({ ...releveInput, perimetre: { ...step, etape: "b" } });
  // A collector of the context (final wave, A3), at the service, outside the iterations (final wave, A1): the same rule holds there.
  const host: ReleveInput = { ...releveInput, collecteur: "hote", coord: { ...releveInput.coord, iteration: null }, perimetre: { niveau: "service" } };
  assert.equal(set.record(host), set.record({ ...host }));
  assert.throws(() => set.record({ ...host, statut: "echec" }), /a relevé is already recorded for this collector, coord and scope/);
  assert.equal(readSet(set.close().directory).jeu.releves.length, 4);
});
test("the plan and the context are written key by key", () => {
  const set = fresh();
  const stray = { stray: "secret" };
  const plan = { ...planInput, ...stray, profils: planInput.profils.map((profile) => ({ ...profile, ...stray })),
    parcours: planInput.parcours.map((journey) => ({ ...journey, ...stray, etapes: journey.etapes.map((etape) => ({ ...etape, ...stray })) })) };
  set.writePlan(plan as PlanInput);
  set.writeContext({ ...contextInput, ...stray, ancrage: { commit: "abc", ...stray }, navigateur: { nom: "chromium", version: "1", ...stray },
    environnement: { ...contextInput.environnement, ...stray }, configuration: { ...contextInput.configuration, ...stray } } as ContextInput);
  const { jeu } = readSet(set.close().directory);
  const keys = (record: object) => Object.keys(record).sort();
  assert.deepEqual(keys(jeu.plan), ["id", "iterations", "parcours", "profils", "schema"]);
  assert.deepEqual(keys(jeu.plan.profils[0]!), ["navigateur", "nom", "session"]);
  assert.deepEqual(keys(jeu.plan.parcours[0]!), ["critique", "etapes", "id"]);
  assert.deepEqual(keys(jeu.plan.parcours[0]!.etapes[0]!), ["definition", "id"]);
  const context = jeu.contextes[0]!;
  assert.deepEqual(keys(context), ["ancrage", "collecteurs", "configuration", "debut", "environnement", "id", "navigateur", "outil", "plan", "schema"]);
  assert.deepEqual(keys(context.ancrage), ["commit"]);
  assert.deepEqual(keys(context.navigateur!), ["nom", "version"]);
  assert.deepEqual(keys(context.environnement), ["arch", "node", "plateforme"]);
  assert.deepEqual(keys(context.configuration), ["canaris", "hotes_controles"]);
});
test("the kernel validates against its own copy of the plan", () => {
  const plan = structuredClone(planInput);
  const set = fresh();
  set.writePlan(plan);
  set.writeContext(contextInput);
  plan.parcours[0]!.etapes.push({ id: "zz", definition });
  plan.profils[0]!.nom = "autre";
  plan.iterations = 9;
  const raw = requete("https://app.test/");
  assert.throws(() => set.emit({ ...raw, perimetre: { niveau: "etape", parcours: "p", etape: "zz" } }), /perimetre\.etape/);
  assert.throws(() => set.emit({ ...raw, coord: { ...raw.coord, profil: "autre" } }), /coord\.profil/);
  assert.throws(() => set.emit({ ...raw, coord: { ...raw.coord, iteration: 9 } }), /coord\.iteration/);
  set.emit(raw);
  assert.equal(readSet(set.close().directory).jeu.preuves.length, 1);
});
test("a file missing from a closed set is named, without a path", () => {
  for (const file of ["plan.json", "contextes.jsonl", "releves.jsonl", "preuves.jsonl", "preuves.interne.jsonl"]) {
    const closed = write().set.close();
    unlinkSync(join(closed.directory, file));
    assert.throws(() => readSet(closed.directory), (error: Error) => error.message === `${file}: missing`, file);
  }
});
test("an evidence of an unknown type is refused and writes nothing", () => {
  const { directory, set } = open();
  assert.throws(() => set.emit({ ...requete("https://app.test/"), type: "x.y" }), /unknown evidence type "x\.y"/);
  assert.throws(() => set.emit({ ...requete("https://app.test/"), type: "constructor" }), /unknown evidence type "constructor"/);
  assert.equal(readFileSync(join(working(directory), "preuves.jsonl"), "utf8"), "");
});
test("a set is ended even when abort cannot delete its directory", { skip: process.platform === "win32" || process.getuid?.() === 0 }, () => {
  const { directory, set } = open();
  const sets = join(directory, "jeux");
  chmodSync(sets, 0o500); // the working directory cannot be removed from a read-only parent
  try {
    assert.throws(() => set.abort());
  } finally {
    chmodSync(sets, 0o700);
  }
  assert.throws(() => set.emit(requete("https://app.test/")), /set is closed or aborted/);
});

// Final wave, A1: the coordinates and the validity follow the type.
const dnsCharge = { hote: "app.test", litteral: false, adresses_ipv4: 1, adresses_ipv6: 0 };
const answerCharge = { exigence: "6.3/compression-texte", decision: "conforme", justification: "j", par: "p", le: "2026-12-02" };
const nowhere = { profil: null, passe: null, iteration: null } as const;
const service = { niveau: "service" } as const;

test("a request is measured in a cell: its profile, its pass and its iteration are all given", () => {
  const { directory, set } = open();
  const base = requete("https://app.test/");
  for (const field of ["profil", "passe", "iteration"] as const) {
    assert.throws(() => set.emit({ ...base, coord: { ...base.coord, [field]: null } } as RawEvidence), new RegExp(`coord\\.${field}`), field);
  }
  assert.equal(readFileSync(join(working(directory), "preuves.jsonl"), "utf8"), "");
});
test("host evidence is of the measure pass and of no iteration, for a profile of the plan or for every profile", () => {
  const { set } = open();
  const dns = (coord: Record<string, unknown>) => ({ type: "hote.dns", perimetre: service, coord: { profil: "chromium-froid", passe: "mesure", iteration: null, seq: 1, ...coord }, charge: dnsCharge }) as RawEvidence;
  assert.throws(() => set.emit(dns({ passe: null })), /coord\.passe/);
  assert.throws(() => set.emit(dns({ iteration: 1 })), /coord\.iteration/);
  assert.throws(() => set.emit(dns({ profil: "secret-profile" })), (error: Error) => /coord\.profil/.test(error.message) && !error.message.includes("secret"));
  set.emit(dns({}));
  set.emit(dns({ profil: null }));
  assert.equal(readSet(set.close().directory).jeu.preuves.length, 2);
});
test("a declaration is nowhere in the plan and carries its expiry; nothing else carries one", () => {
  const { directory, set } = open();
  const answer = (change: Record<string, unknown> = {}) => ({ type: "declaration.reponse", perimetre: service, coord: { ...nowhere, seq: 1 }, charge: answerCharge, validite: { expire_le: "2027-01-01" }, ...change }) as RawEvidence;
  assert.throws(() => set.emit(answer({ coord: { ...nowhere, profil: "chromium-froid", seq: 1 } })), /coord\.profil/);
  assert.throws(() => set.emit(answer({ coord: { ...nowhere, passe: "mesure", seq: 1 } })), /coord\.passe/);
  assert.throws(() => set.emit(answer({ coord: { ...nowhere, iteration: 1, seq: 1 } })), /coord\.iteration/);
  assert.throws(() => set.emit(answer({ validite: undefined })), /validite/);
  assert.throws(() => set.emit({ ...requete("https://app.test/"), validite: { expire_le: "2027-01-01" } }), /validite/);
  assert.throws(() => set.emit({ type: "hote.dns", perimetre: service, coord: { profil: null, passe: "mesure", iteration: null, seq: 1 }, charge: dnsCharge, validite: { expire_le: "2027-01-01" } }), /validite/);
  assert.equal(readFileSync(join(working(directory), "preuves.jsonl"), "utf8"), "");
  set.emit(answer());
  assert.deepEqual(readSet(set.close().directory).jeu.preuves.map((evidence) => [evidence.coord, evidence.validite]), [[{ ...nowhere, seq: 1 }, { expire_le: "2027-01-01" }]]);
});
test("a relevé has the coordinates of what it vouches for: a step's those of a cell, the service's those of its collector's evidence", () => {
  const { directory, set } = open();
  for (const field of ["profil", "passe", "iteration"] as const) {
    assert.throws(() => set.record({ ...releveInput, coord: { ...releveInput.coord, [field]: null } } as ReleveInput), new RegExp(`coord\\.${field}`), field);
  }
  const atService = (collecteur: string, coord: ReleveInput["coord"]): ReleveInput => ({ ...releveInput, collecteur, coord, perimetre: service });
  assert.throws(() => set.record(atService("hote", { profil: "chromium-froid", passe: null, iteration: null })), /coord\.passe/);
  assert.throws(() => set.record(atService("hote", { profil: "chromium-froid", passe: "mesure", iteration: 1 })), /coord\.iteration/);
  assert.throws(() => set.record(atService("declaration", { profil: "chromium-froid", passe: null, iteration: null })), /coord\.profil/);
  assert.equal(readFileSync(join(working(directory), "releves.jsonl"), "utf8"), "");
  set.record(atService("hote", { profil: "chromium-froid", passe: "mesure", iteration: null }));
  set.record(atService("declaration", nowhere));
  assert.equal(readSet(set.close().directory).jeu.releves.length, 2);
});
// Part 2, Task 0: the engine reads a reseau relevé in a step only, a hote or declaration relevé at the service only; elsewhere it was ignored.
test("a relevé sits where its collector's evidence lives: reseau in a step, hote and declaration at the service", () => {
  const { directory, set } = open();
  const refused = (releve: ReleveInput) => assert.throws(() => set.record(releve), (error: unknown) => error instanceof EvidenceRefused && error.type === "releve"
    && error.field === "perimetre.niveau" && error.message === "perimetre.niveau: not where the evidence of this collector sits", releve.collecteur);
  refused({ ...releveInput, coord: { ...releveInput.coord, iteration: null }, perimetre: service, statut: "echec" });
  refused({ ...releveInput, collecteur: "hote" });
  refused({ ...releveInput, collecteur: "declaration" });
  assert.equal(readFileSync(join(working(directory), "releves.jsonl"), "utf8"), "");
  set.record(releveInput);
  set.record({ ...releveInput, collecteur: "hote", coord: { ...releveInput.coord, iteration: null }, perimetre: service });
  set.record({ ...releveInput, collecteur: "declaration", coord: nowhere, perimetre: service });
  assert.equal(readSet(set.close().directory).jeu.releves.length, 3);
});

// Final wave, A2: the counts of a relevé are checked at close.
test("a relevé that counts other than what its collector wrote in its cell fails the run, names the collector and the cell, and deletes the set", () => {
  const { directory, set } = open();
  set.emit(requete("https://app.test/a", 1));
  set.emit({ ...requete("https://app.test/b", 1), coord: { ...requete("https://app.test/b").coord, iteration: 2 } }); // another iteration
  set.emit({ ...requete("https://app.test/c", 1), perimetre: { ...step, etape: "b" } }); // another step
  set.emit({ type: "hote.dns", perimetre: service, coord: { profil: "chromium-froid", passe: "mesure", iteration: null, seq: 1 }, charge: dnsCharge }); // another collector
  set.record({ ...releveInput, preuves: 2 });
  assert.throws(() => set.close(), { message: "close: the relevé of reseau for profil chromium-froid, step p/a, iteration 1 counts 2 evidence, 1 written" });
  assert.deepEqual(readdirSync(join(directory, "jeux")), []);
  assert.throws(() => set.close(), /set is closed or aborted/);
});
test("a relevé of the service counts its collector's evidence of the same profile; a failed or ignored one counts none", () => {
  const dns = (profil: string | null) => ({ type: "hote.dns", perimetre: service, coord: { profil, passe: "mesure", iteration: null, seq: 1 }, charge: dnsCharge }) as RawEvidence;
  const hote = (profil: string | null, preuves: number, statut: ReleveInput["statut"] = "ok"): ReleveInput =>
    ({ collecteur: "hote", version: 1, coord: { profil, passe: "mesure", iteration: null }, perimetre: service, statut, preuves, ignorees: 0 });
  const { set } = open();
  set.emit(dns("chromium-froid"));
  set.emit(dns(null));
  set.record(hote("chromium-froid", 1));
  set.record(hote(null, 1));
  assert.equal(readSet(set.close().directory).jeu.releves.length, 2);

  const failed = open();
  failed.set.emit(dns("chromium-froid"));
  failed.set.record(hote("chromium-froid", 1, "echec"));
  assert.throws(() => failed.set.close(), { message: "close: the relevé of hote for profil chromium-froid, service is echec and counts 1 evidence" });
  const ignored = open();
  ignored.set.record(hote(null, 0, "ignore"));
  assert.equal(readSet(ignored.set.close().directory).jeu.releves[0]?.statut, "ignore");
});
test("the counts are checked before the canary search", () => {
  const set = fresh(tmp(), ["camille-martin"]);
  set.writePlan(planInput);
  set.writeContext({ ...contextInput, configuration: { ...contextInput.configuration, canaris: 1 } });
  set.emit(requete("https://app.test/x/camille-martin"));
  set.record({ ...releveInput, preuves: 2 });
  assert.throws(() => set.close(), (error: unknown) => !(error instanceof CanaryLeak) && /counts 2 evidence, 1 written/.test(String(error)));
});

// Final wave, A3: the context is checked where it is written.
test("controlled hosts go through the host class: stored lower-cased, refused by their index and never their value", () => {
  const withHosts = (hotes_controles: string[]): ContextInput => ({ ...contextInput, configuration: { ...contextInput.configuration, hotes_controles } });
  const set = fresh();
  set.writePlan(planInput);
  for (const [hosts, field] of [[["secret:443"], "[0]"], [["app.test", "secret host"], "[1]"], [["https://secret.test"], "[0]"]] as const) {
    assert.throws(() => set.writeContext(withHosts([...hosts])), (error: Error) => error.message === `configuration.hotes_controles${field}: not a host`, hosts.join());
  }
  set.writeContext(withHosts(["APP.TEST", "127.0.0.1", "[::1]"]));
  assert.deepEqual(readSet(set.close().directory).jeu.contextes[0]?.configuration.hotes_controles, ["app.test", "127.0.0.1", "[::1]"]);
});
test("the context counts the canaries given to the kernel, and names each collector at the version of its evidence types", () => {
  const set = fresh(tmp(), ["4821300977"]);
  set.writePlan(planInput);
  assert.throws(() => set.writeContext({ ...contextInput, configuration: { ...contextInput.configuration, canaris: 0 } }), { message: "configuration.canaris: not the number of canaries given to the kernel" });
  const wrong: Record<string, number>[] = [{ reseau: 2 }, { reseau: 1, secret: 1 }, { hote: 0 }];
  for (const collecteurs of wrong) {
    assert.throws(() => set.writeContext({ ...contextInput, collecteurs, configuration: { ...contextInput.configuration, canaris: 1 } }),
      (error: Error) => /^collecteurs\[\d\]: not a collector at the version of its evidence types$/.test(error.message), JSON.stringify(collecteurs));
  }
  set.writeContext({ ...contextInput, configuration: { ...contextInput.configuration, canaris: 1 } });
  assert.equal(readSet(set.close().directory).jeu.contextes[0]?.configuration.canaris, 1);
});
test("a relevé is of a collector of the context, at the context's version", () => {
  const { set } = open();
  set.record({ ...releveInput });
  assert.throws(() => set.record({ ...releveInput, version: 2, perimetre: { ...step, etape: "b" } }), { message: "version: not the version of this collector in the context" });
  const reseauOnly = fresh();
  reseauOnly.writePlan(planInput);
  reseauOnly.writeContext({ ...contextInput, collecteurs: { reseau: 1 } });
  assert.throws(() => reseauOnly.record({ ...releveInput, collecteur: "hote", coord: { ...releveInput.coord, iteration: null }, perimetre: service }), { message: "version: not the version of this collector in the context" });
});

// Final wave, A4: a plan must be auditable.
test("a plan without a journey, a journey without a step, or a plan without a critical journey is refused", () => {
  const journey = planInput.parcours[0]!;
  const cases: [PlanInput, string][] = [
    [{ ...planInput, parcours: [] }, "plan.parcours: no journey"],
    [{ ...planInput, parcours: [journey, { id: "q", critique: false, etapes: [] }] }, "plan.parcours[1].etapes: no step"],
    [{ ...planInput, parcours: planInput.parcours.map((candidate) => ({ ...candidate, critique: false })) }, "plan.parcours: no critical journey, so nothing could be conforme"],
  ];
  for (const [plan, message] of cases) {
    const set = fresh();
    assert.throws(() => set.writePlan(plan), { message });
    set.writePlan(planInput);
  }
});

// Final wave, A6: a collector can tell a refused evidence by its class, not by its message.
test("an evidence refused by the kernel is an EvidenceRefused that carries its type and the field, with the message unchanged", () => {
  const { set } = open();
  const base = requete("https://app.test/");
  const refused = (raw: RawEvidence, type: string, field: string, message: string) =>
    assert.throws(() => set.emit(raw), (error: unknown) => error instanceof EvidenceRefused && error.type === type && error.field === field && error.message === message, message);
  refused({ ...base, perimetre: { ...step, etape: "secret-step" } }, "reseau.requete", "perimetre.etape", "perimetre.etape: not in the plan");
  refused({ ...base, coord: { ...base.coord, iteration: 9 } }, "reseau.requete", "coord.iteration", "coord.iteration: not an integer from 1 to the iterations of the plan");
  refused({ ...base, coord: { ...base.coord, seq: -1 } }, "reseau.requete", "coord.seq", "coord.seq: not a non-negative integer");
  refused({ ...base, validite: { expire_le: "2027-01-01" } }, "reseau.requete", "validite", "validite: carried by an evidence that is not a declaration");
  refused({ ...base, charge: { ...base.charge, statut: -1 } }, "reseau.requete", "statut", 'reseau.requete: field "statut" is outside its class (entier)');
  refused({ ...base, type: "x.y" }, "x.y", "type", 'unknown evidence type "x.y"');
  set.emit(base); // a refused evidence leaves the set usable
  assert.equal(readSet(set.close().directory).jeu.preuves.length, 1);
});

// Final wave, A7.
test("a canary leak is still the error when the working directory cannot be removed", { skip: process.platform === "win32" || process.getuid?.() === 0 }, () => {
  const { directory, set } = write({ canaries: ["camille-martin"], urls: ["https://app.test/x/camille-martin"] });
  const sets = join(directory, "jeux");
  chmodSync(sets, 0o500); // the working directory cannot be removed from a read-only parent
  try {
    assert.throws(() => set.close(), (error: unknown) => error instanceof CanaryLeak && error.cause instanceof Error && "code" in error.cause && error.cause.code === "EACCES");
  } finally {
    chmodSync(sets, 0o700);
  }
  assert.throws(() => set.close(), /set is closed or aborted/);
});

// Part 2, Task 0, fix round 1: whatever fails while close() checks the set, not only a miscount or a leak, ends it the same way.
test("an error of any other kind while close() checks the set removes the working directory and is rethrown", () => {
  const directory = tmp();
  const set = fresh(directory, ["camille-martin"]);
  set.writePlan(planInput);
  set.writeContext({ ...contextInput, configuration: { ...contextInput.configuration, canaris: 1 } });
  unlinkSync(join(working(directory), "preuves.jsonl")); // the canary search reads it back: a disk that loses a file
  assert.throws(() => set.close(), (error: unknown) => error instanceof Error && "code" in error && error.code === "ENOENT");
  assert.deepEqual(readdirSync(join(directory, "jeux")), []);
  assert.throws(() => set.close(), /set is closed or aborted/);
});

test("an unknown evidence type is ignored with a warning", () => {
  const { jeu, avertissements } = readSet(writeSetByHand(tmp(), ["x.y", "x.y"]));
  assert.equal(jeu.preuves.length, 0);
  assert.deepEqual(avertissements, ['unknown evidence type "x.y": 2 records ignored']);
});
test("unknown evidence types are warned about in the order of their names, and known ones are kept", () => {
  const { jeu, avertissements } = readSet(writeSetByHand(tmp(), ["z.z", "hote.dns", "x.y", "toString", "x.y"]));
  assert.deepEqual(jeu.preuves.map((evidence) => evidence.type), ["hote.dns"]);
  assert.deepEqual(avertissements, ['unknown evidence type "toString": 1 record ignored', 'unknown evidence type "x.y": 2 records ignored', 'unknown evidence type "z.z": 1 record ignored']);
});

test("a set still open when its process exits is removed, and the clean-up is taken back by close and abort, whether close succeeds or fails", { timeout: 60_000 }, () => {
  const directory = tmp();
  // A process of its own, where no other set is open: it closes a set, aborts one, fails to close one, then ends with a fourth still open.
  const program = `
const [kernel, directory] = process.argv.slice(1);
const { openSet } = await import(kernel);
const { readdirSync } = await import("node:fs");
const open = (canaries = []) => {
  const set = openSet({ directory, canaries });
  set.writePlan({ profils: [{ nom: "chromium-froid", navigateur: "chromium", session: "froide" }], iterations: 1,
    parcours: [{ id: "p", critique: true, etapes: [{ id: "a", definition: "sha256:" + "0".repeat(64) }] }] });
  set.writeContext({ debut: "2026-12-02T10:00:00.000Z", ancrage: { commit: null }, outil: "0.1.0", collecteurs: { reseau: 1 }, navigateur: null,
    environnement: { plateforme: "test", arch: "test", node: "24" }, configuration: { hotes_controles: ["app.test"], canaris: canaries.length } });
  return set;
};
const listeners = [process.listenerCount("exit")];
const closed = open();
listeners.push(process.listenerCount("exit"));
closed.close();
open().abort();
const leaking = open(["camille-martin"]);
leaking.emit(${JSON.stringify(requete("https://app.test/salaries/camille-martin"))});
try { leaking.close(); } catch {}
listeners.push(process.listenerCount("exit"));
open().emit(${JSON.stringify(requete("https://app.test/app.js"))});
console.log(JSON.stringify({ listeners, jeux: readdirSync(directory + "/jeux").sort() }));
`;
  const output = execFileSync(process.execPath, ["--input-type=module", "-e", program, new URL("./kernel.ts", import.meta.url).href, directory], { encoding: "utf8", timeout: 30_000 });
  const { listeners, jeux } = JSON.parse(output) as { listeners: number[]; jeux: string[] };
  assert.deepEqual(listeners, [0, 1, 0]);
  const [closed] = jeux.filter((name) => !name.startsWith(".en-cours-"));
  assert.deepEqual(jeux.map((name) => (name === closed ? "closed" : name.replace(/[0-9a-f]+$/, "*"))).sort(), [".en-cours-*", "closed"]); // the open set was there
  assert.deepEqual(readdirSync(join(directory, "jeux")), [closed]);
});
