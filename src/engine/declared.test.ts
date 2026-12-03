import { test } from "node:test";
import assert from "node:assert/strict";
import type { Check } from "../checks/registry.ts";
import { contentId, hashOf } from "../evidence/canonical.ts";
import type { EvidenceSet } from "../evidence/records.ts";
import type { Requirement } from "../referential/types.ts";
import { makeSet, requirement, stubCheck } from "../testing/sets.ts";
import { evaluateRequirement } from "./requirement.ts";
import type { Finding, Issue } from "./types.ts";

const MEASURED = requirement("9.1/stub", { nature: "mesure", maille: "etape", checks: ["stub@1"] });
const DECLARED = requirement("9.2/declare", { nature: "declaration", maille: "service" });
const A = { parcours: "p", etape: "a" }, B = { parcours: "p", etape: "b" };
const run = (req: Requirement, jeu: EvidenceSet, date = "2026-12-02") =>
  evaluateRequirement(req, { jeu, checks: [stubCheck], configuration: jeu.contextes[0]!.configuration, date_evaluation: date });
const summary = (req: Requirement, jeu: EvidenceSet, date?: string) => { const { resultat } = run(req, jeu, date); return [resultat.etat, resultat.verdict, resultat.provenance]; };
const STUB_FINGERPRINT = "sha256:0437ea4ef201747f5d7358a918c6cc8d03f5d57c91c217489ea974593acb7a9a";

test("a requirement without check is established by a declared answer", () => {
  const s = makeSet(); s.declaration("declaration.reponse", { exigence: "9.2/declare" }, "2027-01-01");
  assert.deepEqual(summary(DECLARED, s.build()), ["evalue", "conforme", "declaration"]);
  const t = makeSet(); t.declaration("declaration.reponse", { exigence: "9.2/declare", decision: "non_conforme" }, "2027-01-01");
  assert.deepEqual(summary(DECLARED, t.build()), ["evalue", "non_conforme", "declaration"]);
  assert.deepEqual(summary(DECLARED, makeSet().build()), ["non_evalue", null, null]);
});
test("an answer is valid through its expiry day, then becomes a proposal", () => {
  const s = makeSet(); s.declaration("declaration.reponse", { exigence: "9.2/declare" }, "2026-12-02");
  assert.deepEqual(summary(DECLARED, s.build(), "2026-12-02"), ["evalue", "conforme", "declaration"]);
  const { resultat } = run(DECLARED, s.build(), "2026-12-03");
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.verdict_propose], ["a_confirmer", null, "conforme"]);
  assert.deepEqual(resultat.motifs_proposition, [{ code: "declaration_echue", sujet: null }]);
});
test("a declared answer does not fill a measurement gap", () => {
  const s = makeSet(); s.declaration("declaration.reponse", { exigence: "9.1/stub" }, "2027-01-01");
  assert.deepEqual(summary(MEASURED, s.build()), ["non_evalue", null, null]);
});
test("a measure that contradicts a declared answer wins, and the contradiction is reported", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A, { statut: 500 }); s.requete(B);
  const declared = s.declaration("declaration.reponse", { exigence: "9.1/stub" }, "2027-01-01");
  const { resultat, constats } = run(MEASURED, s.build());
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.provenance], ["evalue", "non_conforme", "mesure"]);
  const measured = constats.find((c) => c.issue === "non_conforme")!;
  const answer = constats.find((c) => c.check === "declaration@1")!;
  assert.deepEqual(answer.preuves, [declared.id]);
  assert.deepEqual(resultat.contradictions, [{ nature: "inter_provenance", cellule: { profil: "chromium-froid", ...A }, retenu: measured.id, ecarte: answer.id }]);
});
test("a proposal waits for a human, with a fingerprint that ignores evidence ids", () => {
  const build = (debut: string) => { const s = makeSet({ debut }); s.relevesOk(); s.requete(A, { statut: 202 }); s.requete(B, { statut: 202 }); return s; };
  const { resultat } = run(MEASURED, build("2026-12-02T10:00:00.000Z").build());
  assert.deepEqual([resultat.etat, resultat.verdict_propose, resultat.empreinte_proposition], ["a_confirmer", "conforme", STUB_FINGERPRINT]);
  assert.equal(run(MEASURED, build("2026-12-09T08:00:00.000Z").build()).resultat.empreinte_proposition, STUB_FINGERPRINT);
});
test("a proposal on one critical cell and nothing on the other: non_evalue", () => {
  const s = makeSet(); s.releve("reseau", "ok", A); s.requete(A, { statut: 202 });
  assert.equal(run(MEASURED, s.build()).resultat.etat, "non_evalue");
});
test("a confirmation with the current fingerprint establishes the verdict", () => {
  const confirm = (charge: Record<string, unknown>, expire = "2027-01-01") => {
    const s = makeSet(); s.relevesOk(); s.requete(A, { statut: 202 }); s.requete(B, { statut: 202 });
    const proof = s.declaration("declaration.confirmation", { exigence: "9.1/stub", proposition: STUB_FINGERPRINT, ...charge }, expire);
    return { ...run(MEASURED, s.build()), proof };
  };
  const kept = confirm({});
  assert.deepEqual([kept.resultat.etat, kept.resultat.verdict, kept.resultat.provenance], ["evalue", "conforme", "declaration"]);
  assert.deepEqual(kept.resultat.confirmation, { preuve: kept.proof.id, statut: "retenue" });
  const changed = confirm({ proposition: "sha256:" + "0".repeat(64) });
  assert.deepEqual([changed.resultat.etat, changed.resultat.confirmation!.statut], ["a_confirmer", "proposition_modifiee"]);
  const expired = confirm({}, "2026-12-01");
  assert.deepEqual([expired.resultat.etat, expired.resultat.confirmation!.statut], ["a_confirmer", "echue"]);
  const against = confirm({ decision: "non_conforme" });
  assert.deepEqual([against.resultat.etat, against.resultat.verdict], ["evalue", "non_conforme"]);
  assert.deepEqual(against.resultat.contradictions.map((c) => c.nature), ["proposition_contredite"]);
});
test("nothing to judge anywhere proposes na, which a confirmation can settle", () => {
  const s = makeSet(); s.relevesOk();
  const { resultat } = run(MEASURED, s.build());
  assert.deepEqual([resultat.etat, resultat.verdict_propose, resultat.motifs_proposition], ["a_confirmer", "na", [{ code: "tout_sans_objet", sujet: null }]]);
  s.declaration("declaration.confirmation", { exigence: "9.1/stub", decision: "na", proposition: resultat.empreinte_proposition }, "2027-01-01");
  assert.deepEqual(summary(MEASURED, s.build()), ["evalue", "na", "declaration"]);
});
test("a confirmation does not touch a requirement that is not waiting", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A, { statut: 500 }); s.requete(B);
  s.declaration("declaration.confirmation", { exigence: "9.1/stub", proposition: STUB_FINGERPRINT }, "2027-01-01");
  const { resultat } = run(MEASURED, s.build());
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.confirmation], ["evalue", "non_conforme", null]);
});

// Settled decisions and readings that the tests above do not exercise.

const C = { parcours: "q", etape: "c" };
const runWith = (checks: readonly Check[], req: Requirement, jeu: EvidenceSet) =>
  evaluateRequirement(req, { jeu, checks, configuration: jeu.contextes[0]!.configuration, date_evaluation: "2026-12-02" });
// stub@1, which also proposes non_conforme on a statut 203.
const proposing: Check = { ...stubCheck, run: (input) => {
  const outcome = stubCheck.run(input);
  const statuts = input.preuves.map((evidence) => evidence.charge.statut);
  if (statuts.includes(203)) return { ...outcome, issue: "non_conforme", force: "propose", motifs: [{ code: "ko", sujet: null }] };
  return outcome;
} };
const atStep = (constats: readonly Finding[], etape: string, check = "stub@1") =>
  constats.find((c) => c.check === check && c.perimetre.niveau === "etape" && c.perimetre.etape === etape)!;
const froid = (cell: { parcours: string; etape: string }) => ({ profil: "chromium-froid", ...cell });

test("each answer is a finding of declaration@1 over the whole service, with a remediation when non_conforme or proposed", () => {
  const s = makeSet();
  const ok = s.declaration("declaration.reponse", { exigence: "9.2/declare" }, "2027-01-01");
  const ko = s.declaration("declaration.reponse", { exigence: "9.2/declare", decision: "non_conforme" }, "2027-01-01");
  const old = s.declaration("declaration.reponse", { exigence: "9.2/declare", justification: "old" }, "2026-01-01");
  const { resultat, constats } = run(DECLARED, s.build());
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.provenance], ["evalue", "non_conforme", "declaration"]);
  for (const c of constats) {
    assert.equal(c.id, contentId(c));
    assert.deepEqual([c.check, c.perimetre, c.profil, c.iteration, c.provenance, c.preuves.length], ["declaration@1", { niveau: "service" }, null, null, "declaration", 1]);
  }
  const of = (id: string) => constats.find((c) => c.preuves[0] === id)!;
  assert.deepEqual([ok, ko, old].map(({ id }) => [of(id).issue, of(id).force, of(id).motifs, of(id).remediation]), [
    ["conforme", "etabli", [], null],
    ["non_conforme", "etabli", [], { modele: "declaration" }],
    ["conforme", "propose", [{ code: "declaration_echue", sujet: null }], { modele: "declaration" }]]);
  assert.deepEqual(resultat.contradictions, []); // two answers that disagree: an instabilite is between measures only
});
test("an expired answer below the attainable level is no proposal: it neither fills a measurement gap nor changes a measured proposal", () => {
  const s = makeSet(); s.declaration("declaration.reponse", { exigence: "9.1/stub", decision: "non_conforme" }, "2026-12-01");
  assert.deepEqual(summary(MEASURED, s.build()), ["non_evalue", null, null]);
  s.relevesOk(); s.requete(A, { statut: 202 }); s.requete(B, { statut: 202 });
  const { resultat, constats } = run(MEASURED, s.build());
  assert.deepEqual([resultat.etat, resultat.verdict_propose, resultat.motifs_proposition, resultat.empreinte_proposition],
    ["a_confirmer", "conforme", [{ code: "a_verifier", sujet: null }], STUB_FINGERPRINT]);
  assert.deepEqual(constats.filter((c) => c.force === "propose").map((c) => c.check), ["stub@1", "stub@1", "declaration@1"]); // still recorded
});
test("a configuration non_conforme below the level is not retained, but opposes the retained measure in each cell", () => {
  const configured: Check = { ...stubCheck, id: "reglage@1", provenance: "configuration", reads: [], run: () => ({ issue: "non_conforme", force: "etabli", preuves: [], motifs: [] }) };
  const both = requirement("9.1/stub", { nature: "mesure", maille: "etape", checks: ["stub@1", "reglage@1"] });
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B);
  const { resultat, constats } = runWith([stubCheck, configured], both, s.build());
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.provenance], ["evalue", "conforme", "mesure"]);
  assert.deepEqual(resultat.contradictions, [A, B].map((cell) =>
    ({ nature: "inter_provenance", cellule: froid(cell), retenu: atStep(constats, cell.etape).id, ecarte: atStep(constats, cell.etape, "reglage@1").id })));
});
test("in one cell, an opposed measure is an instabilite and an opposed declaration an inter_provenance", () => {
  const s = makeSet({ iterations: 2 }); s.relevesOk();
  s.requete(A); s.requete({ ...A, iteration: 2 }, { statut: 500 }); s.requete(B); s.requete({ ...B, iteration: 2 });
  s.declaration("declaration.reponse", { exigence: "9.1/stub" }, "2027-01-01");
  const { resultat, constats } = run(MEASURED, s.build());
  const of = (iteration: number) => constats.find((c) => c.perimetre.niveau === "etape" && c.perimetre.etape === "a" && c.iteration === iteration)!.id;
  const answer = constats.find((c) => c.check === "declaration@1")!.id;
  assert.deepEqual(resultat.contradictions, [
    { nature: "instabilite", cellule: froid(A), retenu: of(2), ecarte: of(1) },
    { nature: "inter_provenance", cellule: froid(A), retenu: of(2), ecarte: answer }]);
});
test("na is proposed only when every retained finding, critical or not, is sans_objet", () => {
  const s = makeSet(); s.relevesOk(); s.requete(C); // a and b have nothing to judge, c is conforme
  const { resultat } = run(MEASURED, s.build());
  assert.deepEqual([resultat.etat, resultat.verdict_propose, resultat.couverture], ["non_evalue", null, { cellules_critiques: 2, couvertes: 2 }]);
});
test("with no finding retained anywhere, nothing is sans_objet: no na proposal", () => {
  const s = makeSet({ parcours: [{ id: "q", critique: false, etapes: ["c"] }] });
  assert.deepEqual(run(MEASURED, s.build()).resultat.etat, "non_evalue");
});
test("proposals come from every cell, critical or not; their motifs are merged without duplicates", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A, { statut: 202 }); s.requete(B, { statut: 202 }); s.requete(C, { statut: 203 });
  const { resultat } = runWith([proposing], MEASURED, s.build());
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.verdict_propose, resultat.motifs_proposition],
    ["a_confirmer", null, "non_conforme", [{ code: "a_verifier", sujet: null }, { code: "ko", sujet: null }]]);
  assert.equal(resultat.empreinte_proposition, hashOf({ exigence: "9.1/stub", verdict: "non_conforme", motifs: resultat.motifs_proposition }));
});
test("a contradicted proposal points at the first proposal of the proposed verdict; a retained confirmation clears the proposal", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A, { statut: 202 }); s.requete(B, { statut: 203 });
  const waiting = runWith([proposing], MEASURED, s.build()).resultat;
  assert.equal(waiting.verdict_propose, "non_conforme");
  const proof = s.declaration("declaration.confirmation", { exigence: "9.1/stub", proposition: waiting.empreinte_proposition }, "2027-01-01");
  const { resultat, constats } = runWith([proposing], MEASURED, s.build());
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.provenance], ["evalue", "conforme", "declaration"]);
  assert.deepEqual([resultat.verdict_propose, resultat.empreinte_proposition, resultat.motifs_proposition], [null, null, []]);
  const confirmed = constats.at(-1)!;
  assert.deepEqual([confirmed.check, confirmed.preuves, confirmed.issue, confirmed.force, confirmed.remediation], ["declaration@1", [proof.id], "conforme", "etabli", null]);
  assert.deepEqual(resultat.contradictions, [{ nature: "proposition_contredite", cellule: froid(B), retenu: confirmed.id, ecarte: atStep(constats, "b").id }]);
});
test("a check may not propose sans_objet: nothing to judge is not a verdict to confirm", () => {
  const empty: Check = { ...stubCheck, run: (input) => ({ ...stubCheck.run(input), issue: "sans_objet", force: "propose" }) };
  const s = makeSet(); s.relevesOk(); s.requete(A);
  assert.throws(() => runWith([empty], MEASURED, s.build()), /stub@1.*proposed sans_objet/);
});
test("a confirmation adds its one contradiction after those of the cells, takes no part in them, and leaves the coverage alone", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B, { statut: 202 });
  s.declaration("declaration.reponse", { exigence: "9.1/stub", decision: "non_conforme" }, "2027-01-01");
  s.declaration("declaration.confirmation", { exigence: "9.1/stub", decision: "non_conforme", proposition: STUB_FINGERPRINT }, "2027-01-01");
  const { resultat, constats } = run(MEASURED, s.build());
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.couverture], ["evalue", "non_conforme", { cellules_critiques: 2, couvertes: 1 }]);
  const [answer, confirmation] = constats.slice(-2).map((c) => c.id);
  assert.deepEqual(resultat.contradictions, [
    { nature: "inter_provenance", cellule: froid(A), retenu: atStep(constats, "a").id, ecarte: answer },
    { nature: "proposition_contredite", cellule: froid(B), retenu: confirmation, ecarte: atStep(constats, "b").id }]);
});
test("a confirmation both stale and expired is a modified proposal; it is no finding, and the requirement keeps its proposal", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A, { statut: 202 }); s.requete(B, { statut: 202 });
  const proof = s.declaration("declaration.confirmation", { exigence: "9.1/stub" }, "2026-12-01"); // another fingerprint, and expired
  const { resultat, constats } = run(MEASURED, s.build());
  assert.deepEqual([resultat.etat, resultat.confirmation, resultat.verdict_propose, resultat.empreinte_proposition],
    ["a_confirmer", { preuve: proof.id, statut: "proposition_modifiee" }, "conforme", STUB_FINGERPRINT]);
  assert.equal(constats.some((c) => c.check === "declaration@1"), false);
});
test("a confirmation of na is a sans_objet finding", () => {
  const s = makeSet(); s.relevesOk();
  s.declaration("declaration.confirmation", { exigence: "9.1/stub", decision: "na", proposition: run(MEASURED, s.build()).resultat.empreinte_proposition }, "2027-01-01");
  const confirmed = run(MEASURED, s.build()).constats.at(-1)!;
  assert.deepEqual([confirmed.check, confirmed.issue, confirmed.remediation], ["declaration@1", "sans_objet", null]);
});
test("two confirmations of one requirement are an error naming it", () => {
  const s = makeSet();
  s.declaration("declaration.confirmation", { exigence: "9.1/stub" }, "2027-01-01");
  s.declaration("declaration.confirmation", { exigence: "9.1/stub", justification: "again" }, "2027-01-01");
  assert.throws(() => run(MEASURED, s.build()), /9\.1\/stub.*confirmation/);
});
test("an answer or a confirmation without validite, or with a decision outside its type, is an error naming it", () => {
  for (const [type, req, outside] of [["declaration.reponse", DECLARED, "na"], ["declaration.confirmation", MEASURED, "peut-etre"]] as const) {
    const s = makeSet(); const declared = s.declaration(type, { exigence: req.id }, "2027-01-01");
    const { validite, ...unbounded } = declared;
    assert.ok(validite);
    assert.throws(() => run(req, { ...s.build(), preuves: [unbounded] }), new RegExp(`${declared.id}.*validite`));
    const t = makeSet(); const odd = t.declaration(type, { exigence: req.id, decision: outside }, "2027-01-01");
    assert.throws(() => run(req, t.build()), new RegExp(`${odd.id}.*decision`));
  }
});
test("declared findings do not depend on the order of the records: the answers by evidence id, then the confirmation", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B, { statut: 202 });
  const answers = [
    s.declaration("declaration.reponse", { exigence: "9.1/stub", justification: "first" }, "2027-01-01"),
    s.declaration("declaration.reponse", { exigence: "9.1/stub", decision: "non_conforme" }, "2027-01-01"),
    s.declaration("declaration.reponse", { exigence: "9.1/stub", justification: "expired" }, "2026-01-01")];
  s.declaration("declaration.reponse", { exigence: "9.2/declare" }, "2027-01-01"); // another requirement's answer and confirmation
  s.declaration("declaration.confirmation", { exigence: "9.2/declare" }, "2027-01-01");
  const confirmation = s.declaration("declaration.confirmation", { exigence: "9.1/stub", proposition: STUB_FINGERPRINT }, "2027-01-01");
  const jeu = s.build();
  const first = run(MEASURED, jeu);
  assert.deepEqual(run(MEASURED, { ...jeu, preuves: [...jeu.preuves].reverse(), releves: [...jeu.releves].reverse() }), first);
  assert.deepEqual(first.resultat.confirmation, { preuve: confirmation.id, statut: "retenue" });
  assert.deepEqual(first.constats.slice(3).map((c) => c.preuves), [...answers.map(({ id }) => id).sort(), confirmation.id].map((id) => [id]));
  assert.deepEqual(first.resultat.constats, first.constats.map((c) => c.id).sort());
});
test("on a requirement without check, a confirmation settles an expired answer; against it, the contradiction is in the service cell", () => {
  const confirm = (decision: string) => {
    const s = makeSet(); const answer = s.declaration("declaration.reponse", { exigence: "9.2/declare" }, "2026-12-01");
    s.declaration("declaration.confirmation", { exigence: "9.2/declare", decision, proposition: run(DECLARED, s.build()).resultat.empreinte_proposition }, "2027-01-01");
    return { ...run(DECLARED, s.build()), answer };
  };
  const kept = confirm("conforme");
  assert.deepEqual([kept.resultat.etat, kept.resultat.verdict, kept.resultat.provenance, kept.resultat.contradictions], ["evalue", "conforme", "declaration", []]);
  assert.deepEqual(kept.constats.map((c) => [c.check, c.force]), [["declaration@1", "propose"], ["declaration@1", "etabli"]]);
  const against = confirm("non_conforme");
  const [expired, confirmed] = against.constats;
  assert.deepEqual(expired!.preuves, [against.answer.id]);
  assert.deepEqual(against.resultat.contradictions, [{ nature: "proposition_contredite", cellule: { profil: null, parcours: null, etape: null }, retenu: confirmed!.id, ecarte: expired!.id }]);
});
test("only critical cells must be covered: nothing on a non-critical cell still lets a proposal wait", () => {
  const s = makeSet(); s.releve("reseau", "ok", A); s.releve("reseau", "ok", B); s.requete(A, { statut: 202 }); s.requete(B, { statut: 202 });
  const { resultat } = run(MEASURED, s.build());
  assert.deepEqual([resultat.etat, resultat.empreinte_proposition], ["a_confirmer", STUB_FINGERPRINT]);
});

// Fix round 1.

test("a proposal does not cover a cell where an iteration was never measured, even confirmed", () => {
  const s = makeSet({ iterations: 2 }); for (const cell of [A, B, C]) s.releve("reseau", "ok", cell); // iteration 1 only
  s.requete(A, { statut: 202 }); s.requete(B, { statut: 202 });
  assert.deepEqual(summary(MEASURED, s.build()), ["non_evalue", null, null]);
  s.declaration("declaration.confirmation", { exigence: "9.1/stub", proposition: STUB_FINGERPRINT }, "2027-01-01");
  const { resultat } = run(MEASURED, s.build());
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.confirmation], ["non_evalue", null, null]);
});
test("a proposal does not cover a cell where a cited check never ran, even confirmed", () => {
  const dns: Check = { ...stubCheck, id: "dns@1", reads: ["hote.dns"] };
  const both = requirement("9.1/stub", { nature: "mesure", maille: "etape", checks: ["stub@1", "dns@1"] });
  const s = makeSet(); for (const cell of [A, B, C]) s.releve("reseau", "ok", cell); // no hote relevé: dns@1 is never called
  s.requete(A, { statut: 202 }); s.requete(B, { statut: 202 });
  assert.equal(runWith([stubCheck, dns], both, s.build()).resultat.etat, "non_evalue");
  s.declaration("declaration.confirmation", { exigence: "9.1/stub", proposition: STUB_FINGERPRINT }, "2027-01-01");
  const { resultat } = runWith([stubCheck, dns], both, s.build());
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.confirmation], ["non_evalue", null, null]);
});
test("two configuration findings that disagree are no contradiction", () => {
  const configured = (id: string, issue: Issue): Check => ({ ...stubCheck, id, provenance: "configuration", reads: [], run: () => ({ issue, force: "etabli", preuves: [], motifs: [] }) });
  const both = requirement("9.1/reglage", { nature: "configuration", maille: "etape", checks: ["reglage@1", "autre@1"] });
  const { resultat } = runWith([configured("reglage@1", "non_conforme"), configured("autre@1", "conforme")], both, makeSet().build());
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.provenance, resultat.contradictions], ["evalue", "non_conforme", "configuration", []]);
});
test("case c comes before case e: a proposal on a non-critical cell stays among the findings", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B); s.requete(C, { statut: 203 });
  const { resultat, constats } = runWith([proposing], MEASURED, s.build());
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.provenance, resultat.verdict_propose], ["evalue", "conforme", "mesure", null]);
  assert.deepEqual(constats.filter((c) => c.force === "propose").map((c) => [c.issue, c.perimetre]), [["non_conforme", { niveau: "etape", ...C }]]);
});

// Fix round 2.

// 2 iterations: a and b measured at both with nothing to judge; c only at iteration 1, with this statut.
const incompleteC = (statut: number) => {
  const s = makeSet({ iterations: 2 });
  for (const iteration of [1, 2]) for (const cell of [A, B]) s.releve("reseau", "ok", { ...cell, iteration });
  s.releve("reseau", "ok", C); s.requete(C, { statut });
  return s;
};
test("a proposed conforme of an incomplete cell, critical or not, is recorded but proposes nothing", () => {
  const s = incompleteC(202);
  const { resultat, constats } = runWith([proposing], MEASURED, s.build());
  assert.deepEqual([resultat.etat, resultat.verdict_propose, resultat.motifs_proposition], ["a_confirmer", "na", [{ code: "tout_sans_objet", sujet: null }]]);
  assert.deepEqual(constats.filter((c) => c.force === "propose").map((c) => [c.issue, c.perimetre]), [["conforme", { niveau: "etape", ...C }]]);
  s.declaration("declaration.confirmation", { exigence: "9.1/stub", proposition: STUB_FINGERPRINT }, "2027-01-01"); // what c's proposal made the fingerprint
  const confirmed = runWith([proposing], MEASURED, s.build()).resultat;
  assert.deepEqual([confirmed.etat, confirmed.verdict, confirmed.confirmation?.statut], ["a_confirmer", null, "proposition_modifiee"]);
});
test("a proposed non_conforme counts even from an incomplete cell: one counter-example is enough to propose", () => {
  const s = incompleteC(203);
  const { resultat } = runWith([proposing], MEASURED, s.build());
  assert.deepEqual([resultat.etat, resultat.verdict_propose, resultat.motifs_proposition], ["a_confirmer", "non_conforme", [{ code: "ko", sujet: null }]]);
  s.declaration("declaration.confirmation", { exigence: "9.1/stub", decision: "non_conforme", proposition: resultat.empreinte_proposition }, "2027-01-01");
  const confirmed = runWith([proposing], MEASURED, s.build()).resultat;
  assert.deepEqual([confirmed.etat, confirmed.verdict, confirmed.provenance], ["evalue", "non_conforme", "declaration"]);
});
test("a proposed non_conforme does not cover an incomplete critical cell, even confirmed", () => {
  const s = makeSet({ iterations: 2 });
  s.releve("reseau", "ok", A); s.requete(A, { statut: 203 }); // a: iteration 1 only
  for (const iteration of [1, 2]) s.releve("reseau", "ok", { ...B, iteration }); // b: complete, nothing to judge
  assert.equal(runWith([proposing], MEASURED, s.build()).resultat.etat, "non_evalue");
  const wouldBe = hashOf({ exigence: "9.1/stub", verdict: "non_conforme", motifs: [{ code: "ko", sujet: null }] });
  s.declaration("declaration.confirmation", { exigence: "9.1/stub", decision: "non_conforme", proposition: wouldBe }, "2027-01-01");
  const { resultat } = runWith([proposing], MEASURED, s.build());
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.confirmation], ["non_evalue", null, null]);
});

// Final wave, B2: a confirmation decides only what the proposal allows.
test("a confirmation decides only what the proposal allows: the table of each proposed verdict and each decision", () => {
  // A proposed conforme (202 in both critical cells), non_conforme (203 in one) or na (nothing to judge).
  const proposals = { conforme: [202, 202], non_conforme: [202, 203], na: [] } as const;
  const confirm = (proposed: keyof typeof proposals, decision: string) => {
    const s = makeSet(); s.relevesOk();
    proposals[proposed].forEach((statut, index) => s.requete(index === 0 ? A : B, { statut }));
    const waiting = runWith([proposing], MEASURED, s.build()).resultat;
    assert.equal(waiting.verdict_propose, proposed);
    const proof = s.declaration("declaration.confirmation", { exigence: "9.1/stub", decision, proposition: waiting.empreinte_proposition }, "2027-01-01");
    const { resultat, constats } = runWith([proposing], MEASURED, s.build());
    assert.equal(resultat.confirmation?.preuve, proof.id);
    return [resultat.etat, resultat.verdict ?? resultat.verdict_propose, resultat.confirmation?.statut, resultat.contradictions.map((c) => c.nature),
      constats.some((c) => c.preuves.includes(proof.id))];
  };
  const admitted = [["conforme", "conforme", false], ["conforme", "non_conforme", true], ["non_conforme", "non_conforme", false],
    ["non_conforme", "conforme", true], ["na", "na", false], ["na", "non_conforme", false]] as const;
  for (const [proposed, decision, contradicted] of admitted) {
    assert.deepEqual(confirm(proposed, decision), ["evalue", decision, "retenue", contradicted ? ["proposition_contredite"] : [], true], `${proposed} confirmed ${decision}`);
  }
  for (const [proposed, decision] of [["conforme", "na"], ["non_conforme", "na"], ["na", "conforme"]] as const) {
    assert.deepEqual(confirm(proposed, decision), ["a_confirmer", proposed, "decision_non_admise", [], false], `${proposed} confirmed ${decision}`);
  }
});
