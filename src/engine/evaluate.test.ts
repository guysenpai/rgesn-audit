import { test } from "node:test";
import assert from "node:assert/strict";
import type { Check } from "../checks/registry.ts";
import { contentId, hashOf } from "../evidence/canonical.ts";
import type { Mapping, Referential } from "../referential/types.ts";
import { criterion, makeSet, requirement, stubCheck } from "../testing/sets.ts";
import { evaluate } from "./evaluate.ts";

const referentiel: Referential = { rgesn: "rgesn@2024", poppler: "x", sources: [], familles: [],
  criteres: [criterion("9.1", "Prioritaire", false), criterion("9.2", "Recommandé", true), criterion("9.3", "Modéré", false)] };
const mapping: Mapping = { rgesn: "rgesn@2024", mapping_rev: 2, retires: [], a_decouper: ["9.3"], exigences: {
  "9.1": [requirement("9.1/stub", { nature: "mesure", maille: "etape", checks: ["stub@1"] }), requirement("9.1/declare", { maille: "service" })],
  "9.2": [requirement("9.2/declare", { maille: "service" })] } };
const A = { parcours: "p", etape: "a" }, B = { parcours: "p", etape: "b" };
const run = (s: ReturnType<typeof makeSet>, overrides = {}) => evaluate({ jeu: s.build(), referentiel, mapping, checks: [stubCheck], outil: "0.1.0", ...overrides });
const answer = (s: ReturnType<typeof makeSet>, exigence: string, charge = {}, expire = "2027-01-01") => s.declaration("declaration.reponse", { exigence, ...charge }, expire);
const states = (s: ReturnType<typeof makeSet>, overrides = {}) => run(s, overrides).criteres.map((c) => [c.id, c.etat, c.verdict ?? c.verdict_propose, c.provenance]);

test("the worst requirement decides, and a criterion not yet split is non_evalue", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B); answer(s, "9.2/declare");
  assert.deepEqual(states(s), [["9.1", "non_evalue", null, null], ["9.2", "evalue", "conforme", "declaration"], ["9.3", "non_evalue", null, null]]);
  assert.deepEqual(run(s).criteres[2]!.exigences, []);
});
test("a conforme criterion shows its weakest provenance", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B); answer(s, "9.1/declare"); answer(s, "9.2/declare");
  assert.deepEqual(states(s)[0], ["9.1", "evalue", "conforme", "declaration"]);
});
test("non_conforme wins over an error, and shows the provenance of what establishes it", () => {
  const s = makeSet(); s.releve("reseau", "echec", A); s.releve("reseau", "ok", B); answer(s, "9.1/declare", { decision: "non_conforme" });
  assert.deepEqual(states(s)[0], ["9.1", "evalue", "non_conforme", "declaration"]);
});
test("a_confirmer means that only a human confirmation is missing", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A, { statut: 202 }); s.requete(B, { statut: 202 }); answer(s, "9.1/declare");
  assert.deepEqual(states(s)[0], ["9.1", "a_confirmer", "conforme", null]);
});
test("indicators are integer fractions, the score in quarter points", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B); answer(s, "9.1/declare"); answer(s, "9.2/declare");
  assert.deepEqual(run(s).indicateurs, { couverture_evaluation: { numerateur: 2, denominateur: 3 },
    couverture_automatique: { numerateur: 0, denominateur: 3 }, score: { numerateur: 11, denominateur: 15 } });
});
test("a criterion that is na leaves the calculation; na on a criterion applicable to all is an error", () => {
  // Only a proposed na may be confirmed na (final wave, B2): the criteria confirmed na here have only measured requirements with nothing to judge.
  const measured = (id: string, names: string[]): Mapping =>
    ({ ...mapping, exigences: { ...mapping.exigences, [id]: names.map((name) => requirement(`${id}/${name}`, { nature: "mesure", maille: "etape", checks: ["stub@1"] })) } });
  const na = (s: ReturnType<typeof makeSet>, exigence: string, index: number, overrides: { mapping: Mapping }) => {
    const fingerprint = run(s, overrides).criteres[index]!.exigences.find((e) => e.exigence === exigence)!.empreinte_proposition;
    s.declaration("declaration.confirmation", { exigence, decision: "na", proposition: fingerprint }, "2027-01-01");
  };
  // Two requirements, both confirmed na.
  const twoNa = { mapping: measured("9.1", ["stub", "autre"]) };
  const s = makeSet(); s.relevesOk(); answer(s, "9.2/declare");
  na(s, "9.1/stub", 0, twoNa); na(s, "9.1/autre", 0, twoNa);
  assert.deepEqual(run(s, twoNa).criteres[0]!.exigences.map((e) => [e.exigence, e.etat, e.verdict]), [["9.1/stub", "evalue", "na"], ["9.1/autre", "evalue", "na"]]);
  assert.deepEqual(states(s, twoNa)[0], ["9.1", "evalue", "na", "declaration"]);
  assert.deepEqual(run(s, twoNa).indicateurs.score, { numerateur: 5, denominateur: 9 });
  const t = makeSet(); t.relevesOk(); na(t, "9.2/stub", 1, { mapping: measured("9.2", ["stub"]) });
  assert.deepEqual(states(t, { mapping: measured("9.2", ["stub"]) })[1], ["9.2", "erreur", null, null]);
});
test("aggregates: counts per iteration, low median, instability", () => {
  const s = makeSet({ iterations: 3 }); s.relevesOk();
  for (const [iteration, count] of [[1, 2], [2, 2], [3, 3]] as const) for (let i = 0; i < count; i++) s.requete({ ...A, iteration }, { url: `https://app.test/${i}` });
  assert.deepEqual(run(s).agregats.filter((a) => a.etape === "a"), [
    { profil: "chromium-froid", parcours: "p", etape: "a", metrique: "octets_transferes", n: 3, min: 200, mediane: 200, max: 300, instable: true },
    { profil: "chromium-froid", parcours: "p", etape: "a", metrique: "requetes", n: 3, min: 2, mediane: 2, max: 3, instable: true }]);
});
test("same inputs, same evaluation id; the date and the configuration are inputs", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B);
  const first = run(s);
  assert.equal(first.id, run(s).id);
  assert.match(first.id, /^sha256:[0-9a-f]{64}$/);
  assert.deepEqual([first.entrees.date_evaluation, first.entrees.checks, first.entrees.mapping_rev], ["2026-12-02", ["stub@1"], 2]);
  assert.notEqual(first.id, run(s, { date_evaluation: "2027-06-01" }).id);
  assert.notEqual(first.id, run(s, { configuration: { hotes_controles: ["autre.test"], canaris: 0 } }).id);
});
test("an evaluation holds only integers, and no timestamp", () => {
  const s = makeSet({ iterations: 2 }); s.relevesOk(); s.requete(A); s.requete(B);
  const numbers: number[] = [];
  const text = JSON.stringify(run(s), (_key, value) => { if (typeof value === "number") numbers.push(value); return value; });
  assert.ok(numbers.length > 0 && numbers.every(Number.isInteger));
  assert.doesNotMatch(text, /T\d\d:\d\d/);
});
test("a set with two contexts is refused", () => {
  const jeu = makeSet().build();
  assert.throws(() => evaluate({ jeu: { ...jeu, contextes: [jeu.contextes[0]!, jeu.contextes[0]!] }, referentiel, mapping, checks: [stubCheck], outil: "0.1.0" }), /one context/);
});

// Beyond the brief's examples: one test per stated rule they leave open, and the two decisions added at dispatch.

const confirm = (s: ReturnType<typeof makeSet>, exigence: string, decision: string, overrides = {}) => {
  const proposition = run(s, overrides).criteres.flatMap((c) => c.exigences).find((e) => e.exigence === exigence)!.empreinte_proposition;
  s.declaration("declaration.confirmation", { exigence, decision, proposition }, "2027-01-01");
};

test("a set without a context is refused", () => {
  const jeu = makeSet().build();
  assert.throws(() => evaluate({ jeu: { ...jeu, contextes: [] }, referentiel, mapping, checks: [stubCheck], outil: "0.1.0" }), /one context/);
});
test("the rank: erreur over non_evalue, non_evalue over a_confirmer, conforme over na", () => {
  const failed = makeSet(); failed.releve("reseau", "echec", A); failed.releve("reseau", "ok", B);
  assert.deepEqual(states(failed)[0], ["9.1", "erreur", null, null]);
  const unanswered = makeSet(); unanswered.relevesOk(); unanswered.requete(A, { statut: 202 }); unanswered.requete(B, { statut: 202 });
  assert.deepEqual(states(unanswered)[0], ["9.1", "non_evalue", null, null]);
  const s = makeSet(); s.relevesOk(); answer(s, "9.1/declare"); confirm(s, "9.1/stub", "na");
  assert.deepEqual(run(s).criteres[0]!.exigences.map((e) => [e.exigence, e.verdict]), [["9.1/stub", "na"], ["9.1/declare", "conforme"]]);
  assert.deepEqual(states(s)[0], ["9.1", "evalue", "conforme", "declaration"]);
});
test("a criterion proposes non_conforme when one of its requirements does", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A, { statut: 202 }); s.requete(B, { statut: 202 });
  answer(s, "9.1/declare", { decision: "non_conforme" }, "2026-01-01");
  assert.deepEqual(states(s)[0], ["9.1", "a_confirmer", "non_conforme", null]);
});
test("a criterion proposes what confirming every proposal would give: na when every requirement is na, established or proposed", () => {
  // 9.1/stub has nothing to judge and proposes na; 9.1/autre has nothing to judge either and is confirmed na. Only a proposed na
  // may be confirmed na (final wave, B2), so the requirement established na is a measured one.
  const twoMeasured = { ...mapping, exigences: { ...mapping.exigences, "9.1": ["9.1/stub", "9.1/autre"].map((id) => requirement(id, { nature: "mesure", maille: "etape", checks: ["stub@1"] })) } };
  const s = makeSet(); s.relevesOk(); confirm(s, "9.1/autre", "na", { mapping: twoMeasured });
  assert.deepEqual(run(s, { mapping: twoMeasured }).criteres[0]!.exigences.map((e) => [e.exigence, e.etat, e.verdict ?? e.verdict_propose]), [["9.1/stub", "a_confirmer", "na"], ["9.1/autre", "evalue", "na"]]);
  assert.deepEqual(states(s, { mapping: twoMeasured })[0], ["9.1", "a_confirmer", "na", null]);
  // A sibling evalue conforme keeps it conforme.
  const t = makeSet(); t.relevesOk(); answer(t, "9.1/declare");
  assert.deepEqual(states(t)[0], ["9.1", "a_confirmer", "conforme", null]);
  // Applicable to all: the proposal still says na; a confirmation of it gives erreur, as before.
  const stubOnly = { ...mapping, exigences: { ...mapping.exigences, "9.2": [requirement("9.2/stub", { nature: "mesure", maille: "etape", checks: ["stub@1"] })] } };
  const u = makeSet(); u.relevesOk();
  const pending = run(u, { mapping: stubOnly }).criteres[1]!;
  assert.deepEqual([pending.etat, pending.verdict_propose], ["a_confirmer", "na"]);
});
test("a non_conforme criterion shows the provenance of its first non_conforme requirement; automatic coverage reads every requirement", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A, { statut: 500 }); s.requete(B); answer(s, "9.1/declare", { decision: "non_conforme" });
  const evaluation = run(s);
  assert.deepEqual(states(s)[0], ["9.1", "evalue", "non_conforme", "mesure"]);
  assert.deepEqual(evaluation.indicateurs, { couverture_evaluation: { numerateur: 1, denominateur: 3 },
    couverture_automatique: { numerateur: 0, denominateur: 3 }, score: { numerateur: 0, denominateur: 15 } });
  const measuredOnly = { ...mapping, exigences: { ...mapping.exigences, "9.1": [requirement("9.1/stub", { nature: "mesure", maille: "etape", checks: ["stub@1"] })] } };
  const t = makeSet(); t.relevesOk(); t.requete(A); t.requete(B);
  assert.deepEqual(run(t, { mapping: measuredOnly }).indicateurs, { couverture_evaluation: { numerateur: 1, denominateur: 3 },
    couverture_automatique: { numerateur: 1, denominateur: 3 }, score: { numerateur: 6, denominateur: 15 } });
});
test("a criterion without requirements is non_evalue, even when applicable to all, and stays in the calculation", () => {
  // 9.3 is not yet split; 9.4 is missing from the mapping.
  const wider: Referential = { ...referentiel, criteres: [...referentiel.criteres.slice(0, 2), criterion("9.3", "Modéré", true), criterion("9.4", "Modéré", true)] };
  const evaluation = run(makeSet(), { referentiel: wider });
  assert.deepEqual(evaluation.criteres.slice(2).map((c) => [c.id, c.etat, c.verdict, c.provenance, c.exigences]), [["9.3", "non_evalue", null, null, []], ["9.4", "non_evalue", null, null, []]]);
  assert.deepEqual(evaluation.indicateurs.score, { numerateur: 0, denominateur: 19 });
});
test("aggregates: an iteration counts only with an ok relevé, the low median of an even n, values in numeric order", () => {
  const s = makeSet({ iterations: 3 });
  s.releve("reseau", "ok", { ...A, iteration: 1 }); s.releve("reseau", "echec", { ...A, iteration: 2 }); s.releve("reseau", "ok", { ...A, iteration: 3 });
  s.releve("reseau", "echec", B);
  for (let i = 0; i < 3; i++) s.requete({ ...A, iteration: 1 }, { url: `https://app.test/${i}`, octets_transferes: 300 });
  for (let i = 0; i < 5; i++) s.requete({ ...A, iteration: 2 }, { url: `https://app.test/${i}` });
  s.requete({ ...A, iteration: 3 }, { octets_transferes: 1000 });
  s.requete(B);
  assert.deepEqual(run(s).agregats, [
    { profil: "chromium-froid", parcours: "p", etape: "a", metrique: "octets_transferes", n: 2, min: 900, mediane: 900, max: 1000, instable: true },
    { profil: "chromium-froid", parcours: "p", etape: "a", metrique: "requetes", n: 2, min: 1, mediane: 1, max: 3, instable: true }]);
});
test("aggregates: a cell without requests counts zero, stable; sorted by profile, journey, step and metric", () => {
  const s = makeSet({ profils: ["chromium-froid", "chromium-chaud"], parcours: [{ id: "z", critique: true, etapes: ["b", "a"] }, { id: "m", critique: false, etapes: ["c"] }] });
  s.relevesOk();
  const agregats = run(s).agregats;
  assert.deepEqual(agregats.map((a) => [a.profil, a.parcours, a.etape, a.metrique]), ["chromium-chaud", "chromium-froid"].flatMap((profil) =>
    [["m", "c"], ["z", "a"], ["z", "b"]].flatMap(([parcours, etape]) => ["octets_transferes", "requetes"].map((metrique) => [profil, parcours, etape, metrique]))));
  assert.deepEqual(agregats[0], { profil: "chromium-chaud", parcours: "m", etape: "c", metrique: "octets_transferes", n: 1, min: 0, mediane: 0, max: 0, instable: false });
});
test("an aggregate refuses a request whose transferred bytes are not a number", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A, { octets_transferes: "100" });
  assert.throws(() => run(s), /octets_transferes/);
});
test("the inputs are recorded: the set, the referential, the sorted checks, the configuration's hash, the tool; the id is the content's", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B);
  const jeu = s.build();
  const evaluation = evaluate({ jeu, referentiel, mapping, checks: [stubCheck, { ...stubCheck, id: "autre@1" }], outil: "0.1.0" });
  assert.deepEqual(evaluation.entrees, { jeu: jeu.id, rgesn: "rgesn@2024", mapping_rev: 2, checks: ["autre@1", "stub@1"],
    date_evaluation: "2026-12-02", configuration: hashOf(jeu.contextes[0]!.configuration), outil: "0.1.0" });
  assert.equal(evaluation.schema, "evaluation/v1");
  assert.equal(evaluation.id, contentId(evaluation));
  assert.equal(evaluation.id, evaluate({ jeu, referentiel, mapping, checks: [stubCheck, { ...stubCheck, id: "autre@1" }], outil: "0.1.0", configuration: jeu.contextes[0]!.configuration }).id);
});
test("constats holds the findings of every requirement, sorted by id", () => {
  const s = makeSet({ iterations: 2 }); s.relevesOk(); s.requete(A); s.requete(B); answer(s, "9.1/declare"); answer(s, "9.2/declare", {}, "2026-01-01");
  const evaluation = run(s);
  const ids = evaluation.constats.map((c) => c.id);
  assert.ok(ids.length > 5);
  assert.deepEqual(ids, [...ids].sort());
  assert.deepEqual(ids, evaluation.criteres.flatMap((c) => c.exigences.flatMap((e) => e.constats)).sort());
});
test("the order of the records in the set changes nothing", () => {
  const s = makeSet({ iterations: 3 }); s.relevesOk();
  for (const [iteration, count, bytes] of [[1, 1, 700], [2, 3, 100], [3, 2, 400]] as const) {
    for (let i = 0; i < count; i++) s.requete({ ...A, iteration }, { url: `https://app.test/${i}`, octets_transferes: bytes });
    s.requete({ ...B, iteration }, { statut: iteration === 2 ? 202 : 200 });
  }
  // Two iterations of step c that disagree: an instabilite.
  s.requete({ parcours: "q", etape: "c", iteration: 1 }, { statut: 500 }); s.requete({ parcours: "q", etape: "c", iteration: 2 });
  // An expired answer, confirmed: a retained confirmation.
  answer(s, "9.1/declare"); answer(s, "9.2/declare", {}, "2026-01-01"); confirm(s, "9.2/declare", "conforme");
  const jeu = s.build();
  const reversed = { ...jeu, preuves: [...jeu.preuves].reverse(), releves: [...jeu.releves].reverse() };
  const evaluation = evaluate({ jeu, referentiel, mapping, checks: [stubCheck], outil: "0.1.0" });
  const exigences = evaluation.criteres.flatMap((c) => c.exigences);
  assert.ok(evaluation.agregats.some((a) => a.instable));
  assert.ok(exigences.some((e) => e.confirmation?.statut === "retenue"));
  assert.ok(exigences.some((e) => e.contradictions.some((x) => x.nature === "instabilite")));
  assert.equal(evaluate({ jeu: reversed, referentiel, mapping, checks: [stubCheck], outil: "0.1.0" }).id, evaluation.id);
});
test("the requirements are evaluated with the given date and configuration, not only recorded with them", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B); answer(s, "9.2/declare");
  const later = run(s, { date_evaluation: "2027-06-01" }).criteres[1]!;
  assert.deepEqual([states(s)[1], [later.etat, later.verdict_propose]], [["9.2", "evalue", "conforme", "declaration"], ["a_confirmer", "conforme"]]);
  const byHost: Check = { ...stubCheck, run: ({ preuves, configuration }) =>
    ({ issue: configuration.hotes_controles.includes("app.test") ? "conforme" : "non_conforme", force: "etabli", preuves: preuves.map(({ id }) => id), motifs: [] }) };
  const verdict = (overrides = {}) => run(s, { checks: [byHost], ...overrides }).criteres[0]!.exigences[0]!.verdict;
  assert.deepEqual([verdict(), verdict({ configuration: { hotes_controles: ["autre.test"], canaris: 0 } })], ["conforme", "non_conforme"]);
});
test("the evaluation date is a real YYYY-MM-DD date, given or taken from the context", () => {
  const refusal = (value: string) => ({ message: `date_evaluation: expected a real date YYYY-MM-DD, got ${JSON.stringify(value)}` });
  const s = makeSet();
  for (const date of ["2026-02-30", "2026-12-2", "+020000-01", "2026-12-02T10:00:00.000Z"]) assert.throws(() => run(s, { date_evaluation: date }), refusal(date));
  assert.equal(run(s, { date_evaluation: "2028-02-29" }).entrees.date_evaluation, "2028-02-29");
  // Only the ten characters taken from the context are repeated, not the whole timestamp.
  assert.throws(() => run(makeSet({ debut: "2026-02-30T10:00:00.000Z" })), refusal("2026-02-30"));
});
