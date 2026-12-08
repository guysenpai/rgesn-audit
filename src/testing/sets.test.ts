import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openSet } from "../evidence/kernel.ts";
import type { Evidence, EvidenceSet, Releve } from "../evidence/records.ts";
import { readSet } from "../evidence/store.ts";
import { criterion, makeSet, requirement } from "./sets.ts";

const made: string[] = [];
after(() => { for (const directory of made) rmSync(directory, { recursive: true, force: true }); });
const byId = <T extends { id: string }>(records: T[]) => [...records].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
const sorted = (jeu: EvidenceSet) => ({ ...jeu, releves: byId<Releve>(jeu.releves), preuves: byId<Evidence>(jeu.preuves) });

/** Writes the records of a hand-made set through the kernel and reads the set back. */
function throughKernel(jeu: EvidenceSet) {
  const [context] = jeu.contextes;
  assert.ok(context);
  const directory = mkdtempSync(join(tmpdir(), "rgesn-audit-"));
  made.push(directory);
  const writer = openSet({ directory, now: () => new Date(context.debut), tokenKey: Buffer.alloc(32, 1) });
  const { schema, id, ...plan } = jeu.plan;
  writer.writePlan(plan);
  const { schema: _schema, id: _id, plan: _plan, ...contextInput } = context;
  writer.writeContext(contextInput);
  for (const evidence of jeu.preuves) {
    const { url_jetons, ...charge } = evidence.charge; // the kernel writes the tokens with the url
    const scope = evidence.perimetre;
    writer.emit({ type: evidence.type, coord: evidence.coord, charge, ...(evidence.validite && { validite: evidence.validite }),
      perimetre: scope.niveau === "ressource" ? { niveau: "etape", parcours: scope.parcours, etape: scope.etape } : { niveau: "service" } });
  }
  for (const { schema, id, contexte, ...releve } of jeu.releves) writer.record(releve);
  return readSet(writer.close().directory);
}

test("a hand-made set is the set the kernel writes from the same records", () => {
  const profils = ["chromium-froid", "chromium-chaud"];
  const s = makeSet({ iterations: 2, profils });
  // The relevés of relevesOk(), but one cell without evidence is ignored: the kernel refuses evidence under a relevé that is not ok (final wave, A2).
  for (const profil of profils) {
    for (const [parcours, etape] of [["p", "a"], ["p", "b"], ["q", "c"]] as const) for (const iteration of [1, 2]) {
      s.releve("reseau", profil === "chromium-froid" && etape === "b" && iteration === 2 ? "ignore" : "ok", { profil, parcours, etape, iteration });
    }
    s.releve("hote", "ok", { profil });
  }
  s.releve("declaration", "ok"); // it vouches for the two declarations below
  s.requete({ parcours: "p", etape: "a" }); s.requete({ parcours: "p", etape: "a" }, { url: "https://app.test/y", statut: 500 });
  s.requete({ profil: "chromium-chaud", parcours: "q", etape: "c", iteration: 2 }, { origine: "cache" });
  s.hote("hote.dns", { hote: "app.test", litteral: false, adresses_ipv4: 1, adresses_ipv6: 1 });
  s.hote("hote.tls", { hote: "app.test", port: 443, protocole: "TLSv1.3" }, "chromium-chaud");
  s.declaration("declaration.reponse", { exigence: "9.2/declare" }, "2027-01-01");
  s.declaration("declaration.confirmation", { exigence: "9.1/stub", decision: "na" }, "2027-01-01");
  const jeu = s.build();
  const read = throughKernel(jeu);
  assert.deepEqual(read.avertissements, []);
  assert.deepEqual(read.jeu, sorted(jeu));
  assert.equal(s.build().id, jeu.id); // build() can be called again
});
test("the relevés of relevesOk() are written by the kernel as they are", () => {
  const s = makeSet({ iterations: 2, profils: ["chromium-froid", "chromium-chaud"] });
  s.relevesOk();
  const jeu = s.build();
  assert.deepEqual(throughKernel(jeu).jeu, sorted(jeu));
});

test("requirement and criterion fill what a test does not name with neutral values", () => {
  assert.deepEqual(requirement("9.1/x", { maille: "etape" }), {
    id: "9.1/x", citations: [{ section: "moyen_de_test", texte: "x" }], portee: [], nature: "declaration", maille: "etape", publication: false, seuils: [], checks: [] });
  const c = criterion("12.3", "Modéré", true);
  assert.deepEqual([c.id, c.famille, c.priorite, c.applicable_a_tous, c.metiers, c.sections.moyen_de_test], ["12.3", 12, "Modéré", true, [], []]);
});

test("requests sit in a step and an iteration; host and declaration evidence at service level, outside any iteration", () => {
  const s = makeSet();
  const request = s.requete({ parcours: "p", etape: "a" });
  assert.deepEqual([request.coord, request.perimetre, request.validite, request.charge], [
    { profil: "chromium-froid", passe: "mesure", iteration: 1, seq: 1 }, { niveau: "ressource", parcours: "p", etape: "a", ressource: "GET https://app.test/x" }, undefined,
    { methode: "GET", url: "https://app.test/x", url_jetons: [], type_ressource: "Script", statut: 200, protocole: "h2", type_mime: "text/javascript", encodage: "gzip",
      origine: "reseau", octets_transferes: 100, octets_decodes: 300, entetes: {} }]);
  const host = s.hote("hote.tls", { hote: "app.test", port: 443, protocole: "TLSv1.3" });
  assert.deepEqual([host.coord, host.perimetre, host.validite], [{ profil: "chromium-froid", passe: "mesure", iteration: null, seq: 1 }, { niveau: "service" }, undefined]);
  const answer = s.declaration("declaration.reponse", { exigence: "9.2/declare" }, "2027-01-01");
  const confirmation = s.declaration("declaration.confirmation", { exigence: "9.2/declare" }, "2027-02-01");
  const declared = { exigence: "9.2/declare", decision: "conforme", justification: "j", par: "p", le: "2026-11-20" };
  assert.deepEqual([answer.coord, answer.perimetre, answer.validite, answer.charge],
    [{ profil: null, passe: null, iteration: null, seq: 1 }, { niveau: "service" }, { expire_le: "2027-01-01" }, declared]);
  assert.deepEqual([confirmation.coord.seq, confirmation.validite, confirmation.charge], [2, { expire_le: "2027-02-01" }, { ...declared, proposition: `sha256:${"0".repeat(64)}` }]);
});
