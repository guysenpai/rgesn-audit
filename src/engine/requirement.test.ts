import { test } from "node:test";
import assert from "node:assert/strict";
import type { Check } from "../checks/registry.ts";
import { contentId } from "../evidence/canonical.ts";
import type { EvidenceSet } from "../evidence/records.ts";
import { makeSet, requirement, stubCheck } from "../testing/sets.ts";
import { cellsOf, evaluateRequirement } from "./requirement.ts";
import type { CheckOutcome, Issue } from "./types.ts";

const R = requirement("9.1/stub", { nature: "mesure", maille: "etape", checks: ["stub@1"] });
const A = { parcours: "p", etape: "a" }, B = { parcours: "p", etape: "b" }, C = { parcours: "q", etape: "c" };
const run = (jeu: EvidenceSet, checks: readonly Check[] = [stubCheck], req = R) =>
  evaluateRequirement(req, { jeu, checks, configuration: jeu.contextes[0]!.configuration, date_evaluation: "2026-12-02" });
const summary = (jeu: EvidenceSet) => { const { resultat } = run(jeu); return [resultat.etat, resultat.verdict, resultat.provenance]; };

test("cells: one per step and required profile, critical like their journey", () => {
  const plan = makeSet().build().plan;
  assert.deepEqual(cellsOf(R, plan), [
    { profil: "chromium-froid", parcours: "p", etape: "a", critique: true },
    { profil: "chromium-froid", parcours: "p", etape: "b", critique: true },
    { profil: "chromium-froid", parcours: "q", etape: "c", critique: false }]);
  assert.deepEqual(cellsOf(requirement("9.2/d", { maille: "service" }), plan), [{ profil: null, parcours: null, etape: null, critique: true }]);
  assert.throws(() => cellsOf(requirement("9.2/d", { maille: "service", checks: ["stub@1"] }), plan), /service.*check/);
});
test("every critical cell conforme: evalue, conforme, mesure", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B);
  const { resultat, constats } = run(s.build());
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.provenance], ["evalue", "conforme", "mesure"]);
  assert.deepEqual(resultat.couverture, { cellules_critiques: 2, couvertes: 2 });
  assert.deepEqual(constats.map((c) => [c.perimetre, c.issue, c.remediation]), [A, B, C].map((cell, i) => [{ niveau: "etape", ...cell }, i < 2 ? "conforme" : "sans_objet", null]));
});
test("one counter-example is enough, even on a non-critical cell", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B); s.requete(C, { statut: 500 });
  const { resultat, constats } = run(s.build());
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.provenance], ["evalue", "non_conforme", "mesure"]);
  const finding = constats.find((c) => c.issue === "non_conforme")!;
  assert.deepEqual(finding.motifs, [{ code: "ko", sujet: "GET https://app.test/x" }]);
  assert.deepEqual(finding.remediation, { modele: "stub" });
});
test("a failed relevé is an error on a critical cell only", () => {
  const s = makeSet(); s.releve("reseau", "ok", A); s.releve("reseau", "echec", B); s.releve("reseau", "ok", C); s.requete(A);
  assert.deepEqual(summary(s.build()), ["erreur", null, null]);
  const t = makeSet(); t.releve("reseau", "ok", A); t.releve("reseau", "ok", B); t.releve("reseau", "echec", C); t.requete(A); t.requete(B);
  assert.deepEqual(summary(t.build()), ["evalue", "conforme", "mesure"]);
});
test("a counter-example wins over a failed relevé", () => {
  const s = makeSet(); s.releve("reseau", "ok", A); s.releve("reseau", "echec", B); s.requete(A, { statut: 500 });
  assert.deepEqual(summary(s.build()), ["evalue", "non_conforme", "mesure"]);
});
test("a missing or ignored relevé never gives conforme", () => {
  const s = makeSet(); s.releve("reseau", "ok", A); s.releve("reseau", "ignore", B); s.requete(A); s.requete(B);
  assert.deepEqual(summary(s.build()), ["non_evalue", null, null]);
  const t = makeSet(); t.releve("reseau", "ok", A); t.requete(A); t.requete(B);
  assert.deepEqual(summary(t.build()), ["non_evalue", null, null]);
});
test("a cell that lacks one iteration is not conforme", () => {
  const s = makeSet({ iterations: 2 });
  for (const cell of [A, B, C]) s.releve("reseau", "ok", cell);
  s.releve("reseau", "ok", { ...A, iteration: 2 }); s.requete(A); s.requete(B); s.requete({ ...A, iteration: 2 });
  assert.deepEqual(summary(s.build()), ["non_evalue", null, null]);
});
test("two iterations that disagree: non_conforme, with an instabilite contradiction", () => {
  const s = makeSet({ iterations: 2 }); s.relevesOk();
  s.requete(A); s.requete({ ...A, iteration: 2 }, { statut: 500 }); s.requete(B); s.requete({ ...B, iteration: 2 });
  const { resultat, constats } = run(s.build());
  assert.deepEqual([resultat.etat, resultat.verdict], ["evalue", "non_conforme"]);
  const of = (iteration: number) => constats.find((c) => c.perimetre.niveau === "etape" && c.perimetre.etape === "a" && c.iteration === iteration)!.id;
  assert.deepEqual(resultat.contradictions, [{ nature: "instabilite", cellule: { profil: "chromium-froid", ...A }, retenu: of(2), ecarte: of(1) }]);
});
test("a required profile that was not collected: non_evalue", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B);
  const warm = requirement("9.1/stub", { nature: "mesure", maille: "etape", checks: ["stub@1"], profils: ["chromium-chaud"] });
  assert.equal(run(s.build(), [stubCheck], warm).resultat.etat, "non_evalue");
});
test("a check sees only the types it reads, and service evidence of its own profile", () => {
  const seen: string[][] = [];
  const spy: Check = { ...stubCheck, reads: ["reseau.requete", "hote.dns"], run: (input) => { seen.push(input.preuves.map((p) => `${p.type}/${p.coord.profil}`)); return stubCheck.run(input); } };
  const s = makeSet({ profils: ["chromium-froid", "chromium-chaud"] }); s.relevesOk(); s.requete(A);
  s.hote("hote.dns", { hote: "app.test", litteral: false, adresses_ipv4: 1, adresses_ipv6: 1 }, "chromium-froid");
  s.hote("hote.dns", { hote: "app.test", litteral: false, adresses_ipv4: 1, adresses_ipv6: 1 }, "chromium-chaud");
  s.hote("hote.tls", { hote: "app.test", port: 443, protocole: "TLSv1.3" }, "chromium-froid");
  s.declaration("declaration.reponse", { exigence: "9.1/stub" }, "2027-01-01");
  run(s.build(), [spy]);
  assert.deepEqual(seen[0]!.sort(), ["hote.dns/chromium-froid", "reseau.requete/chromium-froid"]);
});
test("a check is not called when the relevé of a service-level collector failed", () => {
  let calls = 0;
  const spy: Check = { ...stubCheck, reads: ["reseau.requete", "hote.dns"], run: (input) => { calls++; return stubCheck.run(input); } };
  const s = makeSet(); for (const cell of [A, B, C]) s.releve("reseau", "ok", cell); s.releve("hote", "echec", { profil: "chromium-froid" });
  assert.equal(run(s.build(), [spy]).resultat.etat, "erreur");
  assert.equal(calls, 0);
});

// Rules of the brief and settled decisions that the tests above do not exercise.

const DNS = { hote: "app.test", litteral: false, adresses_ipv4: 1, adresses_ipv6: 1 };

test("a required profile missing from the plan still has its cells, and a finding covers only its own profile", () => {
  const both = requirement("9.1/stub", { nature: "mesure", maille: "etape", checks: ["stub@1"], profils: ["chromium-froid", "chromium-chaud"] });
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B);
  const jeu = s.build();
  assert.deepEqual(cellsOf(both, jeu.plan).map((c) => `${c.profil} ${c.parcours}/${c.etape} ${c.critique}`), [
    "chromium-froid p/a true", "chromium-froid p/b true", "chromium-froid q/c false", "chromium-chaud p/a true", "chromium-chaud p/b true", "chromium-chaud q/c false"]);
  const { resultat } = run(jeu, [stubCheck], both);
  assert.deepEqual([resultat.etat, resultat.couverture], ["non_evalue", { cellules_critiques: 4, couvertes: 2 }]);
});
test("a service requirement without check has one critical cell and no finding", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A);
  const { resultat, constats } = run(s.build(), [stubCheck], requirement("9.2/declare", { maille: "service" }));
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.couverture, constats], ["non_evalue", null, { cellules_critiques: 1, couvertes: 0 }, []]);
});
test("in a cell the strongest provenance is retained before the worst issue; a verdict carries the provenance of its finding", () => {
  const configured: Check = { ...stubCheck, id: "reglage@1", provenance: "configuration", reads: [], run: () => ({ issue: "non_conforme", force: "etabli", preuves: [], motifs: [] }) };
  const both = requirement("9.1/stub", { nature: "mesure", maille: "etape", checks: ["stub@1", "reglage@1"] });
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B);
  const jeu = s.build();
  const { resultat } = run(jeu, [stubCheck, configured], both);
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.provenance], ["evalue", "conforme", "mesure"]);
  const alone = run(jeu, [configured], requirement("9.1/reglage", { nature: "configuration", maille: "etape", checks: ["reglage@1"] })).resultat;
  assert.deepEqual([alone.etat, alone.verdict, alone.provenance], ["evalue", "non_conforme", "configuration"]);
});
test("a relevé of a step counts only for the measure pass", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B);
  const jeu = s.build();
  const unmeasured = jeu.releves.map((r) => (r.perimetre.niveau === "etape" ? { ...r, coord: { ...r.coord, passe: null } } : r));
  assert.deepEqual(summary({ ...jeu, releves: unmeasured }), ["non_evalue", null, null]);
});
test("several relevés of one collector for one cell: any echec fails, any ignore leaves no finding", () => {
  const second = (statut: "echec" | "ignore") => { const s = makeSet(); s.relevesOk(); s.releve("reseau", statut, A); s.requete(A); s.requete(B); return summary(s.build()); };
  assert.deepEqual(second("echec"), ["erreur", null, null]);
  assert.deepEqual(second("ignore"), ["non_evalue", null, null]);
});
test("a service-level relevé is found by collector and profile, whatever its passe and iteration", () => {
  const reader: Check = { ...stubCheck, reads: ["reseau.requete", "hote.dns"] };
  const s = makeSet({ profils: ["chromium-froid", "chromium-chaud"] });
  for (const cell of [A, B, C]) s.releve("reseau", "ok", cell);
  s.releve("hote", "ok", { profil: "chromium-froid" }); s.releve("hote", "echec", { profil: "chromium-chaud" }); s.requete(A); s.requete(B);
  const jeu = s.build();
  assert.deepEqual(run(jeu, [reader]).resultat.etat, "evalue");
  const moved = jeu.releves.map((r) => (r.perimetre.niveau === "service" ? { ...r, coord: { ...r.coord, passe: "mesure" as const, iteration: 1 } } : r));
  assert.deepEqual(run({ ...jeu, releves: moved }, [reader]).resultat.etat, "evalue");
});
test("a proposed finding is recorded, with its remediation, but establishes nothing", () => {
  const s = makeSet(); s.releve("reseau", "ok", A); s.requete(A, { statut: 202 });
  const { resultat, constats } = run(s.build());
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.couverture.couvertes], ["non_evalue", null, 0]);
  assert.deepEqual(constats.map((c) => [c.issue, c.force, c.motifs, c.remediation]), [["conforme", "propose", [{ code: "a_verifier", sujet: null }], { modele: "stub" }]]);
  assert.deepEqual(resultat.constats, constats.map((c) => c.id));
});
test("the order of the records changes nothing: a check gets its evidence by seq, then id", () => {
  const seen: [number, string][][] = [];
  const spy: Check = { ...stubCheck, reads: ["reseau.requete", "hote.dns"], run: (input) => { seen.push(input.preuves.map((p) => [p.coord.seq, p.id])); return stubCheck.run(input); } };
  const s = makeSet({ iterations: 2 }); s.relevesOk(); s.hote("hote.dns", DNS);
  s.requete(A, { url: "https://app.test/1", statut: 500 }); s.requete(A, { url: "https://app.test/2", statut: 500 }); s.requete(A);
  s.requete({ ...A, iteration: 2 }); s.requete(B); s.requete({ ...B, iteration: 2 });
  const jeu = s.build();
  const first = run(jeu, [spy]);
  const inOrder = seen.splice(0);
  assert.deepEqual(run({ ...jeu, preuves: [...jeu.preuves].reverse(), releves: [...jeu.releves].reverse() }, [spy]), first);
  assert.deepEqual(seen, inOrder);
  assert.deepEqual(inOrder[0]!.map(([seq]) => seq), [1, 1, 2, 3]); // the host evidence and three requests of p/a, iteration 1
  for (const finding of first.constats) assert.equal(finding.id, contentId(finding));
  assert.deepEqual(first.constats.map((c) => `${c.perimetre.niveau === "etape" && c.perimetre.etape} ${c.iteration}`), ["a 1", "a 2", "b 1", "b 2", "c 1", "c 2"]);
  assert.deepEqual(first.resultat.constats, first.constats.map((c) => c.id).sort());
});
test("motifs are sorted by code then sujet, null first, in UTF-16 code units; evidence ids are sorted", () => {
  const mixed: Check = { ...stubCheck, run: ({ preuves }) => ({ issue: "non_conforme", force: "etabli", preuves: preuves.map((p) => p.id).sort().reverse(),
    motifs: [{ code: "ko", sujet: "a" }, { code: "ko", sujet: null }, { code: "a_verifier", sujet: "z" }, { code: "ko", sujet: "B" }] }) };
  const s = makeSet(); s.relevesOk(); s.requete(A, { url: "https://app.test/1" }); s.requete(A, { url: "https://app.test/2" });
  const finding = run(s.build(), [mixed]).constats[0]!;
  assert.deepEqual(finding.motifs, [{ code: "a_verifier", sujet: "z" }, { code: "ko", sujet: null }, { code: "ko", sujet: "B" }, { code: "ko", sujet: "a" }]);
  assert.equal(finding.preuves.length, 2);
  assert.deepEqual(finding.preuves, [...finding.preuves].sort());
});
test("the motifs of a finding are a set: the same code and sujet twice is kept once", () => {
  const twice: Check = { ...stubCheck, run: ({ preuves }) => ({ issue: "non_conforme", force: "etabli", preuves: preuves.map((p) => p.id),
    motifs: [{ code: "ko", sujet: "a" }, { code: "ko", sujet: null }, { code: "ko", sujet: "a" }, { code: "a_verifier", sujet: "a" }, { code: "ko", sujet: null }] }) };
  const s = makeSet(); s.relevesOk(); s.requete(A);
  const finding = run(s.build(), [twice]).constats[0]!;
  assert.deepEqual(finding.motifs, [{ code: "a_verifier", sujet: "a" }, { code: "ko", sujet: null }, { code: "ko", sujet: "a" }]);
});
test("a requirement that cites a check not given is an error naming both", () => {
  assert.throws(() => run(makeSet().build(), []), /9\.1\/stub.*stub@1/);
});
test("what a check returns is checked where it enters", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B); s.requete(C); // conforme everywhere: forced to propose, it proposes no sans_objet
  const dns = s.hote("hote.dns", DNS); // a type the check does not read: it never receives it
  const jeu = s.build();
  const returning = (outcome: Partial<CheckOutcome>, canEstablishConforme = true): Check =>
    ({ ...stubCheck, id: "faux@1", canEstablishConforme, run: (input) => ({ ...stubCheck.run(input), ...outcome }) });
  const faux = requirement("9.1/faux", { nature: "mesure", maille: "etape", checks: ["faux@1"] });
  assert.throws(() => run(jeu, [returning({}, false)], faux), /faux@1.*conforme/);
  assert.doesNotThrow(() => run(jeu, [returning({ force: "propose" }, false)], faux));
  assert.throws(() => run(jeu, [returning({ motifs: [{ code: "inconnu", sujet: null }] })], faux), /faux@1.*inconnu/);
  assert.throws(() => run(jeu, [returning({ preuves: [dns.id] })], faux), new RegExp(`faux@1.*${dns.id}`));
});

// Fix round 1.

// Two iterations, the reseau relevé at iteration 1 only; the hote relevé of the profile is ok.
const firstIterationOnly = () => {
  const s = makeSet({ iterations: 2 }); for (const cell of [A, B, C]) s.releve("reseau", "ok", cell); s.releve("hote", "ok"); s.requete(A); s.requete(B);
  return s.build();
};
const stubAnd = (other: string) => requirement("9.1/stub", { nature: "mesure", maille: "etape", checks: ["stub@1", other] });
const configurationCheck = (issue: Issue): Check => ({ ...stubCheck, id: "reglage@1", provenance: "configuration", reads: [], run: () => ({ issue, force: "etabli", preuves: [], motifs: [] }) });

test("another check's findings do not fill an iteration a measuring check missed: configuration", () => {
  const { resultat } = run(firstIterationOnly(), [stubCheck, configurationCheck("sans_objet")], stubAnd("reglage@1"));
  assert.deepEqual([resultat.etat, resultat.verdict], ["non_evalue", null]);
});
test("another check's findings do not fill an iteration a measuring check missed: measure", () => {
  const dns: Check = { ...stubCheck, id: "dns@1", reads: ["hote.dns"] }; // called at both iterations, sans_objet without hote.dns evidence
  const { resultat } = run(firstIterationOnly(), [stubCheck, dns], stubAnd("dns@1"));
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.couverture], ["non_evalue", null, { cellules_critiques: 2, couvertes: 0 }]);
});
// Task 8, rule 3: with stub@1 cited, the level is mesure, so a configuration finding is never retained.
test("a configuration conforme below the attainable level does not cover a cell", () => {
  const s = makeSet(); s.releve("reseau", "ok", A); s.requete(A); // b has no relevé: only the configuration check speaks there
  const { resultat } = run(s.build(), [stubCheck, configurationCheck("conforme")], stubAnd("reglage@1"));
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.provenance, resultat.couverture], ["non_evalue", null, null, { cellules_critiques: 2, couvertes: 1 }]);
});
test("a configuration non_conforme below the attainable level is not retained", () => {
  const { resultat } = run(firstIterationOnly(), [stubCheck, configurationCheck("non_conforme")], stubAnd("reglage@1"));
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.provenance, resultat.contradictions], ["non_evalue", null, null, []]);
});
test("service evidence without a profile is handed to the check of every profile", () => {
  const seen: string[][] = [];
  const spy: Check = { ...stubCheck, reads: ["reseau.requete", "declaration.reponse"], run: (input) => { seen.push(input.preuves.map((p) => `${p.type}/${p.coord.profil}`)); return stubCheck.run(input); } };
  const s = makeSet(); s.relevesOk(); s.releve("declaration", "ok"); s.requete(A);
  s.declaration("declaration.reponse", { exigence: "9.1/stub" }, "2027-01-01");
  run(s.build(), [spy]);
  assert.deepEqual(seen[0]!.sort(), ["declaration.reponse/null", "reseau.requete/chromium-froid"]);
});
test("a service-level relevé without a profile counts for every profile", () => {
  let calls = 0;
  const reader: Check = { ...stubCheck, reads: ["reseau.requete", "hote.dns"], run: (input) => { calls++; return stubCheck.run(input); } };
  const s = makeSet(); for (const cell of [A, B, C]) s.releve("reseau", "ok", cell); s.releve("hote", "ok"); s.requete(A); s.requete(B);
  const jeu = s.build();
  const unprofiled = jeu.releves.map((r) => (r.perimetre.niveau === "service" ? { ...r, coord: { ...r.coord, profil: null } } : r));
  assert.deepEqual([run({ ...jeu, releves: unprofiled }, [reader]).resultat.etat, calls], ["evalue", 3]);
});
test("a measuring check must read something; a configuration check may read nothing", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B);
  const jeu = s.build();
  assert.throws(() => run(jeu, [{ ...stubCheck, reads: [] }]), /stub@1.*mesure.*read/);
  assert.doesNotThrow(() => run(jeu, [configurationCheck("conforme")], requirement("9.1/reglage", { nature: "configuration", maille: "etape", checks: ["reglage@1"] })));
});

// Final wave, B3.
test("a check that throws ends the evaluation with the requirement, the check, the cell and the iteration in front of its message", () => {
  const boom = new TypeError("no hote.dns evidence for cdn.test");
  const throwing: Check = { ...stubCheck, run: (input) => { if (input.cellule.etape === "b") throw boom; return stubCheck.run(input); } };
  const s = makeSet({ iterations: 2 }); s.relevesOk(); s.requete(A); s.requete(B);
  assert.throws(() => run(s.build(), [throwing]), (error: unknown) => error instanceof Error && error.cause === boom
    && error.message === "9.1/stub, check stub@1, profil chromium-froid, parcours p, etape b, iteration 1: no hote.dns evidence for cdn.test");
});
