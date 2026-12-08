import { test } from "node:test";
import assert from "node:assert/strict";
import { CHECKS } from "../checks/registry.ts";
import { evaluate } from "../engine/evaluate.ts";
import { parseDeclarations } from "../declaration/yaml.ts";
import type { Block, Mapping, Referential } from "../referential/types.ts";
import { loadMapping, loadReferential } from "../referential/load.ts";
import { criterion, makeSet, requirement, stubCheck } from "../testing/sets.ts";
import { renderReport, stateLabel } from "./markdown.ts";

const referentiel = loadReferential(), mapping = loadMapping();
const A = { parcours: "p", etape: "a" }, B = { parcours: "p", etape: "b" }, C = { parcours: "q", etape: "c" };
function report() {
  const s = makeSet({ profils: ["chromium-froid", "chromium-chaud"] }); s.relevesOk();
  for (const cell of [A, B, C]) for (const profil of ["chromium-froid", "chromium-chaud"]) s.requete({ ...cell, profil }, { url: "https://app.test/app.js", origine: profil === "chromium-chaud" ? "cache" : "reseau" });
  s.requete(A, { url: "https://app.test/r0", type_mime: "application/json", encodage: null, type_ressource: "Fetch" });
  for (const profil of ["chromium-froid", "chromium-chaud"]) {
    s.hote("hote.dns", { hote: "app.test", litteral: false, adresses_ipv4: 1, adresses_ipv6: 1 }, profil);
    s.hote("hote.tls", { hote: "app.test", port: 443, protocole: "TLSv1.3" }, profil);
  }
  s.declaration("declaration.reponse", { exigence: "6.3/compression-texte" }, "2027-01-01");
  s.declaration("declaration.reponse", { exigence: "1.3/referent-identifie" }, "2027-01-01");
  s.declaration("declaration.reponse", { exigence: "1.3/contact-publie", publication: "ecoconception@exemple.fr" }, "2027-01-01");
  const jeu = s.build();
  const evaluation = evaluate({ jeu, referentiel, mapping, checks: CHECKS, outil: "0.1.0" });
  return { evaluation, text: renderReport(evaluation, jeu, referentiel, mapping) };
}

test("the header names the set, the evaluation and the mapping", () => {
  const { evaluation, text } = report();
  assert.ok(text.startsWith("# rgesn-audit — rapport d'audit\n"));
  for (const line of [`- Jeu de preuves : \`${evaluation.entrees.jeu}\``, `- Évaluation : \`${evaluation.id}\``, "- Référentiel : rgesn@2024, découpage 2", "- Date d'évaluation : 2026-12-02"]) assert.ok(text.includes(line), line);
});
test("the header says which hosts are under control, then the other hosts the requests went to, sorted and once each", () => {
  const header = (text: string) => text.slice(0, text.indexOf("## Mesures"));
  const own = header(report().text);
  assert.ok(own.includes("- Date d'évaluation : 2026-12-02\n- Hôtes sous contrôle : `app.test`\n\n"), own);
  assert.ok(!own.includes("Autres hôtes"));
  const s = makeSet({ hotes_controles: ["app.test", "static.app.test"] }); s.relevesOk();
  for (const url of ["https://static.app.test/a.css", "https://cdn.test/lib.js", "https://cdn.test/other.js", "http://api.other.test:8080/x", "https://app.test/"]) s.requete(A, { url });
  hostsOf(s, ["app.test", "static.app.test", "cdn.test", "api.other.test"]);
  assert.ok(header(render(s).text).includes(["- Date d'évaluation : 2026-12-02", "- Hôtes sous contrôle : `app.test`, `static.app.test`",
    "- Autres hôtes rencontrés (jugés par 3.3 seulement) : `api.other.test`, `cdn.test`", ""].join("\n")), header(render(s).text));
});
test("physical measures come first, then the three indicators", () => {
  const { text } = report();
  assert.ok(text.indexOf("## Mesures") < text.indexOf("## Indicateurs") && text.indexOf("## Indicateurs") < text.indexOf("## Critères"));
  assert.ok(text.includes("| p | a | chromium-froid | 2 | 200 |"));
  assert.ok(text.includes("- Couverture d'évaluation : 2 critères sur 78"));
  assert.ok(text.includes("- Score d'avancement : 1,25 % (1,25 sur 100,25 points)."));
});
test("a non-conformity shows its citation, its resources, the contradiction, the reading and the remediation", () => {
  const { text } = report();
  const section = text.slice(text.indexOf("### 6.3 —"), text.indexOf("\n### ", text.indexOf("### 6.3 —") + 1));
  assert.match(section, /^### 6\.3 — Le service numérique a-t-il mis en place des techniques de compression .* \? : non conforme \(mesure\)/);
  for (const line of ["#### 6.3/compression-texte : non conforme (mesure)",
    "> Le critère est validé si les requêtes du service numérique utilisent un mécanisme de compression des données au niveau du frontend.",
    "- Parcours `p`, étape `a`, profil `chromium-froid` : texte non compressé", "  - `GET https://app.test/r0`",
    "- Contradiction : une réponse déclarée dit « conforme », la mesure dit « non conforme ». La mesure est retenue.",
    "- Lecture de rgesn-audit : La fiche cite « HTML, CSS, JavaScript par exemple », sans liste fermée.",
    "**Remédiation.** Activer la compression (Brotli ou GZIP) pour ces réponses textuelles.", "Mise en œuvre, fiche 6.3 :",
    "> Ne pas confondre avec le critère 5.2 sur la compression des images (qui n’aborde pas la compression lors du transfert)."]) assert.ok(section.includes(line), line);
});
test("a proposal shows the entry to paste, with its fingerprint", () => {
  const { text } = report();
  for (const line of ["#### 3.3/ipv6 : à confirmer (proposé : conforme)", '  - exigence: "3.3/ipv6"', "    decision: conforme",
    '    proposition: "sha256:5c090fce0899052384dcd50975ccfc30abdeb171f217b82aa9fcd615b33f4624"', "    le: 2026-12-02", "    expire_le: 2027-12-02"]) assert.ok(text.includes(line), line);
});
test("a conforme criterion stays short, and shows what is to be published", () => {
  const { text } = report();
  const section = text.slice(text.indexOf("### 1.3 —"), text.indexOf("\n### ", text.indexOf("### 1.3 —") + 1));
  assert.match(section, /: conforme \(déclaration\)/);
  assert.ok(section.includes("À publier dans la déclaration : ecoconception@exemple.fr"));
  assert.ok(!section.includes("Remédiation") && !section.includes("Mise en œuvre"));
});
test("a declared publication is printed on one line: its line breaks cannot open a code block or a table", () => {
  const cases: [string, string][] = [
    ["Contact :\n```\nfin", "À publier dans la déclaration : Contact : ``` fin"],
    ["Contact\n\n| a | b |\n|---|---|\n| c | d |", "À publier dans la déclaration : Contact | a | b | |---|---| | c | d |"],
  ];
  for (const [publication, line] of cases) {
    const s = makeSet(); s.relevesOk();
    s.declaration("declaration.reponse", { exigence: "1.3/referent-identifie" }, "2027-01-01");
    s.declaration("declaration.reponse", { exigence: "1.3/contact-publie", publication }, "2027-01-01");
    const { text } = render(s);
    assert.ok(text.includes(`\n\n${line}\n\n`), text);
    assert.ok(!text.includes("\n```\nfin") && !text.includes("\n|---|---|\n"), text);
  }
});
test("criteria not yet split are listed once", () => {
  const { text } = report();
  assert.match(text, /## Critères pas encore découpés\n\n74 critères ne sont pas encore découpés en exigences\. Ils comptent comme applicables non validés : 1\.1, 1\.2, 1\.4, /);
});

// What the brief states without a test of its own, and the decisions added to it.

type Set = ReturnType<typeof makeSet>;
function render(s: Set) {
  const jeu = s.build();
  const evaluation = evaluate({ jeu, referentiel, mapping, checks: CHECKS, outil: "0.1.0" });
  return { jeu, evaluation, text: renderReport(evaluation, jeu, referentiel, mapping) };
}
/** From the heading of a requirement to the next heading. */
function requirementSection(text: string, id: string): string {
  const start = text.indexOf(`#### ${id} `);
  assert.ok(start >= 0, `no section for ${id}`);
  const next = text.slice(start + 1).search(/\n#{2,4} /);
  return next === -1 ? text.slice(start) : text.slice(start, start + 1 + next);
}
/** The blocks of code of the sections, filled in the way a person would and added under one confirmations: key: what the reader of ecoconception.yaml sees. */
function pastedErrors(...sections: string[]): string[] {
  const entries = sections.map((section) => {
    const entry = section.match(/```yaml\n([^]*?)\n```/)?.[1];
    assert.ok(entry !== undefined, "no yaml block");
    return entry.replace('justification: ""', 'justification: "vérifié"').replace('par: ""', 'par: "équipe"');
  });
  return parseDeclarations(`version: 1\nconfirmations:\n${entries.join("\n")}\n`, mapping).erreurs;
}
/** What the host checks ask of every host a set calls: an AAAA record, and the protocol of its TLS handshake. */
function hostsOf(s: Set, hosts: string[], protocole = "TLSv1.3"): void {
  for (const hote of hosts) {
    s.hote("hote.dns", { hote, litteral: false, adresses_ipv4: 1, adresses_ipv6: 1 });
    s.hote("hote.tls", { hote, port: 443, protocole });
  }
}
/** The text the mapping cites for a requirement: the RGESN is quoted from the data, never retyped here. */
const citationOf = (id: string): string => Object.values(mapping.exigences).flat().find((candidate) => candidate.id === id)!.citations[0]!.texte;
function ipv6Set(): Set {
  const s = makeSet(); s.relevesOk();
  for (const cell of [A, B, C]) s.requete(cell, { url: "https://app.test/app.js" });
  hostsOf(s, ["app.test"]);
  return s;
}

test("a state label gives the verdict then its provenance, or what is proposed", () => {
  const label = (etat: Parameters<typeof stateLabel>[0]["etat"], verdict: Parameters<typeof stateLabel>[0]["verdict"], verdict_propose: Parameters<typeof stateLabel>[0]["verdict_propose"], provenance: Parameters<typeof stateLabel>[0]["provenance"]) =>
    stateLabel({ etat, verdict, verdict_propose, provenance });
  assert.deepEqual([
    label("evalue", "conforme", null, "mesure"), label("evalue", "non_conforme", null, "mesure"), label("evalue", "conforme", null, "configuration"),
    label("evalue", "conforme", null, "declaration"), label("evalue", "na", null, "declaration"),
    label("a_confirmer", null, "conforme", null), label("a_confirmer", null, "non_conforme", null), label("a_confirmer", null, "na", null),
    label("non_evalue", null, null, null), label("erreur", null, null, null),
  ], [
    "conforme (mesure)", "non conforme (mesure)", "conforme (configuration)", "conforme (déclaration)", "sans objet (N/A) (déclaration)",
    "à confirmer (proposé : conforme)", "à confirmer (proposé : non conforme)", "à confirmer (proposé : sans objet (N/A))", "non évalué", "erreur de collecte",
  ]);
});
test("a state label refuses a state that lacks its verdict", () => {
  assert.throws(() => stateLabel({ etat: "evalue", verdict: null, verdict_propose: null, provenance: "mesure" }), /verdict/);
  assert.throws(() => stateLabel({ etat: "a_confirmer", verdict: null, verdict_propose: null, provenance: null }), /verdict_propose/);
});

test("the table of measures has a row per step and profile in the order of the plan, and says when nothing was measured", () => {
  const s = makeSet({ profils: ["chromium-froid", "chromium-chaud"], parcours: [{ id: "q", critique: true, etapes: ["b", "a"] }, { id: "p", critique: false, etapes: ["c"] }] });
  s.releve("reseau", "ok", { parcours: "q", etape: "a" }); s.requete({ parcours: "q", etape: "a" });
  const { text } = render(s);
  const table = text.slice(text.indexOf("| Parcours"), text.indexOf("\n\nNe sont pas observés"));
  assert.equal(table, [
    "| Parcours | Étape | Profil | Requêtes | Octets transférés |", "|---|---|---|---|---|",
    "| q | b | chromium-froid | non mesuré | non mesuré |", "| q | b | chromium-chaud | non mesuré | non mesuré |",
    "| q | a | chromium-froid | 1 | 100 |", "| q | a | chromium-chaud | non mesuré | non mesuré |",
    "| p | c | chromium-froid | non mesuré | non mesuré |", "| p | c | chromium-chaud | non mesuré | non mesuré |",
  ].join("\n"));
  assert.ok(text.includes("\n\nNœuds DOM, temps CPU et JavaScript inutilisé : pas encore mesurés.\n"));
});

test("iterations: the bullet names its iteration, the subjects are sorted and safe, an unstable step shows its range, and the instability is told", () => {
  const s = makeSet({ iterations: 2 }); s.relevesOk();
  s.requete({ ...A, iteration: 1 }, { url: "http://app.test/z" }); s.requete({ ...A, iteration: 1 }, { url: "http://app.test/a`b" });
  s.requete({ ...A, iteration: 2 }, { url: "https://app.test/ok" }); hostsOf(s, ["app.test"]);
  const { text } = render(s);
  assert.ok(text.includes("| p | a | chromium-froid | 1 (de 1 à 2) | 100 (de 100 à 200) |"));
  assert.equal(requirementSection(text, "3.3/https"), [
    "#### 3.3/https : non conforme (mesure)", "", `> ${citationOf("3.3/https")}`, "",
    "- Parcours `p`, étape `a`, profil `chromium-froid`, itération 1 : requête en HTTP",
    "  - ``GET http://app.test/a`b``", "  - `GET http://app.test/z`",
    "- Instabilité : les itérations d'au moins une étape ne donnent pas le même résultat. Le résultat non conforme est retenu.", "",
    "**Remédiation.** Servir ces ressources en HTTPS.", "",
  ].join("\n"));
});
test("one iteration: the bullet does not name it", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A, { url: "http://app.test/z" }); hostsOf(s, ["app.test"]);
  assert.ok(render(s).text.includes("- Parcours `p`, étape `a`, profil `chromium-froid` : requête en HTTP\n"));
});

test("identical contradiction bullets of a requirement are printed once, in the order of first appearance", () => {
  const s = makeSet({ iterations: 2 }); s.relevesOk();
  for (const cell of [A, B]) { s.requete({ ...cell, iteration: 1 }, { url: "http://app.test/x" }); s.requete({ ...cell, iteration: 2 }, { url: "https://app.test/ok" }); }
  hostsOf(s, ["app.test"]);
  s.declaration("declaration.reponse", { exigence: "3.3/https" }, "2027-01-01"); // conforme, against the measure: a contradiction in each step
  const { evaluation, text } = render(s);
  assert.equal(evaluation.criteres.flatMap(({ exigences }) => exigences).find(({ exigence }) => exigence === "3.3/https")!.contradictions.length, 4);
  const told = requirementSection(text, "3.3/https").split("\n").filter((line) => line.startsWith("- Instabilité") || line.startsWith("- Contradiction"));
  assert.deepEqual(told, [
    "- Instabilité : les itérations d'au moins une étape ne donnent pas le même résultat. Le résultat non conforme est retenu.",
    "- Contradiction : une réponse déclarée dit « conforme », la mesure dit « non conforme ». La mesure est retenue.",
  ]);
});

test("a requirement that is not evaluated has no reading of rgesn-audit, since it has no verdict to read", () => {
  const section = requirementSection(render(makeSet()).text, "6.3/compression-texte");
  assert.equal(section, ["#### 6.3/compression-texte : non évalué", "", `> ${citationOf("6.3/compression-texte")}`, ""].join("\n"));
});
test("the bullets of a requirement come in this order: findings, contradictions, readings of rgesn-audit", () => {
  const s = makeSet(); s.relevesOk();
  s.requete(A, { url: "https://app.test/r0", type_mime: "application/json", encodage: null, type_ressource: "Fetch" }); hostsOf(s, ["app.test"]);
  s.declaration("declaration.reponse", { exigence: "6.3/compression-texte" }, "2027-01-01"); // conforme, against the measure
  const told = requirementSection(render(s).text, "6.3/compression-texte").split("\n").filter((line) => line.startsWith("- ")).map((line) => line.split(" : ")[0]);
  assert.deepEqual(told, ["- Parcours `p`, étape `a`, profil `chromium-froid`", "- Contradiction", "- Lecture de rgesn-audit"]);
});

test("the bullets follow the plan, steps then iterations, not the order of the hashes", () => {
  const s = makeSet({ iterations: 2, parcours: [{ id: "q", critique: true, etapes: ["b", "a"] }, { id: "p", critique: false, etapes: ["c"] }] }); s.relevesOk();
  for (const [parcours, etape, iterations] of [["p", "c", [1]], ["q", "a", [1, 2]], ["q", "b", [1, 2]]] as const) for (const iteration of iterations) s.requete({ parcours, etape, iteration }, { url: "http://app.test/x" });
  hostsOf(s, ["app.test"]);
  const bullets = requirementSection(render(s).text, "3.3/https").split("\n").filter((line) => line.startsWith("- Parcours"));
  assert.deepEqual(bullets, [
    "- Parcours `q`, étape `b`, profil `chromium-froid`, itération 1 : requête en HTTP", "- Parcours `q`, étape `b`, profil `chromium-froid`, itération 2 : requête en HTTP",
    "- Parcours `q`, étape `a`, profil `chromium-froid`, itération 1 : requête en HTTP", "- Parcours `q`, étape `a`, profil `chromium-froid`, itération 2 : requête en HTTP",
    "- Parcours `p`, étape `c`, profil `chromium-froid`, itération 1 : requête en HTTP",
  ]);
});

test("the subjects of a bullet are sorted together across its reasons, and several remediations follow one another", () => {
  const s = makeSet(); s.relevesOk();
  s.requete(A, { url: "http://other.test/x" }); s.requete(A, { url: "https://app.test/y" });
  hostsOf(s, ["app.test", "other.test"], "TLSv1.2");
  const section = requirementSection(render(s).text, "3.3/tls-1-3");
  assert.ok(section.includes("- Parcours `p`, étape `a`, profil `chromium-froid` : origine sans TLS, TLS 1.3 non négocié\n  - `app.test:443`\n  - `http://other.test:80`\n"));
  assert.ok(section.includes("**Remédiation.** Activer TLS 1.3 sur ces origines. Activer TLS 1.3 sur ces hôtes.\n"));
});

test("a declared non-conformity has no reason: no bullet, no remediation, but its criterion still cites the fiche", () => {
  const s = makeSet(); s.relevesOk(); s.declaration("declaration.reponse", { exigence: "1.3/referent-identifie", decision: "non_conforme" }, "2027-01-01");
  const { text } = render(s);
  const section = requirementSection(text, "1.3/referent-identifie");
  assert.equal(section, ["#### 1.3/referent-identifie : non conforme (déclaration)", "", `> ${citationOf("1.3/referent-identifie")}`, ""].join("\n"));
  assert.ok(text.slice(text.indexOf("### 1.3 —"), text.indexOf("\n### ", text.indexOf("### 1.3 —") + 1)).includes("Mise en œuvre, fiche 1.3 :"));
});

test("a confirmation that decides the inverse of the proposal says so", () => {
  const s = ipv6Set();
  const fingerprint = render(s).evaluation.criteres.flatMap(({ exigences }) => exigences).find(({ exigence }) => exigence === "3.3/ipv6")!.empreinte_proposition;
  s.declaration("declaration.confirmation", { exigence: "3.3/ipv6", decision: "non_conforme", proposition: fingerprint }, "2027-01-01");
  const section = requirementSection(render(s).text, "3.3/ipv6");
  assert.ok(section.startsWith("#### 3.3/ipv6 : non conforme (déclaration)\n"));
  assert.ok(section.includes("\n- La confirmation contredit la proposition de rgesn-audit.\n"));
});

test("an expired answer is a proposal: its reason, its remediation and the entry to renew it", () => {
  const s = makeSet(); s.relevesOk(); s.declaration("declaration.reponse", { exigence: "1.3/referent-identifie" }, "2026-01-01");
  const section = requirementSection(render(s).text, "1.3/referent-identifie");
  assert.ok(section.startsWith("#### 1.3/referent-identifie : à confirmer (proposé : conforme)\n"));
  assert.ok(section.includes("\n- Service : réponse déclarée échue\n"));
  assert.ok(section.includes("**Remédiation.** Renouveler la réponse dans `ecoconception.yaml`.\n"));
  assert.ok(section.includes("    decision: conforme\n"));
});

test("a proposed na has its remediation and its entry says na; the entries pasted are accepted by the reader of the file", () => {
  const s = makeSet(); s.relevesOk();
  const { evaluation, text } = render(s);
  const section = requirementSection(text, "3.3/https");
  assert.ok(section.startsWith("#### 3.3/https : à confirmer (proposé : sans objet (N/A))\n"));
  assert.ok(section.includes("**Remédiation.** Confirmer que l'exigence est sans objet pour ce service.\n"));
  assert.ok(section.includes("    decision: na\n"));
  const fingerprint = evaluation.criteres.flatMap(({ exigences }) => exigences).find(({ exigence }) => exigence === "3.3/https")!.empreinte_proposition;
  assert.ok(section.includes(`    proposition: "${fingerprint}"\n`));
  assert.deepEqual(pastedErrors(section, requirementSection(render(ipv6Set()).text, "3.3/ipv6")), []); // two entries under one key
});

test("a proposed na has no finding behind it: its reason gets a bullet of its own, and a reason a finding already shows does not", () => {
  const s = makeSet(); s.relevesOk();
  const section = requirementSection(render(s).text, "3.3/https");
  assert.ok(section.includes("\n\n- Service : rien à juger dans les parcours audités\n\n**Remédiation.**"), section);
  const proposed = requirementSection(render(ipv6Set()).text, "3.3/ipv6");
  assert.equal(proposed.split("\n").filter((line) => line.startsWith("- ")).length, 3);
  assert.ok(!proposed.includes("- Service"));
});

test("the entry to paste is introduced by a line that says where it goes and what to fill in, after the remediation; it holds the list item only", () => {
  const section = requirementSection(render(ipv6Set()).text, "3.3/ipv6");
  assert.ok(section.includes("puis confirmer.\n\nEntrée à ajouter sous `confirmations:` dans `ecoconception.yaml`, après avoir renseigné `justification` et `par` :\n\n```yaml\n  - exigence: \"3.3/ipv6\"\n"), section);
  assert.equal(section.split("Entrée à ajouter").length, 2);
  assert.ok(!section.includes("confirmations:\n"));
});

test("the entry to paste expires a year after the evaluation, and the 29th of February gives the 28th", () => {
  const s = makeSet({ debut: "2028-02-29T10:00:00.000Z" }); s.relevesOk();
  const section = requirementSection(render(s).text, "3.3/https");
  assert.ok(section.includes("    le: 2028-02-29\n    expire_le: 2029-02-28\n"));
  assert.deepEqual(pastedErrors(section), []);
});

test("a report of an evaluation with another set is refused, not completed with blanks", () => {
  const s = makeSet(); s.relevesOk(); s.declaration("declaration.reponse", { exigence: "1.3/contact-publie", publication: "ecoconception@exemple.fr" }, "2027-01-01");
  const { jeu, evaluation } = render(s);
  assert.throws(() => renderReport(evaluation, { ...jeu, preuves: jeu.preuves.filter(({ type }) => type !== "declaration.reponse") }, referentiel, mapping), /is not in the set/);
});

test("a motif that has no text is an error that names it, not an empty bullet", () => {
  const stubReferentiel: Referential = { rgesn: "rgesn@2024", poppler: "x", sources: [], familles: [], criteres: [criterion("9.1", "Prioritaire", false)] };
  const stubMapping: Mapping = { rgesn: "rgesn@2024", mapping_rev: 1, retires: [], a_decouper: [], exigences: { "9.1": [requirement("9.1/stub", { nature: "mesure", maille: "etape", checks: ["stub@1"] })] } };
  const s = makeSet(); s.relevesOk(); s.requete(A, { statut: 500 });
  const jeu = s.build();
  const evaluation = evaluate({ jeu, referentiel: stubReferentiel, mapping: stubMapping, checks: [stubCheck], outil: "0.1.0" });
  assert.throws(() => renderReport(evaluation, jeu, stubReferentiel, stubMapping), /"ko"/);
});

// A small referential: four criteria of 1,5 point, to tell a percentage from points and to reach the counts of one.
const paragraph = (texte: string): Block => ({ type: "paragraphe", texte });
const fiche: Block[] = [paragraph("Intro."), { type: "liste", elements: ["un", "deux"] }, { type: "tableau", lignes: ["ligne 1", "ligne 2"] }];
const small: Referential = { rgesn: "rgesn@2024", poppler: "x", sources: [], familles: [],
  criteres: ["9.1", "9.2", "9.3", "9.4"].map((id) => ({ ...criterion(id, "Prioritaire", false), intitule: `Critère ${id} ?`, sections: { ...criterion(id, "Prioritaire", false).sections, mise_en_oeuvre: id === "9.1" ? fiche : [paragraph("Fiche.")] } })) };
const smallMapping = (split: string[], twice: string[] = []): Mapping => ({ rgesn: "rgesn@2024", mapping_rev: 2, retires: [],
  a_decouper: small.criteres.map(({ id }) => id).filter((id) => !split.includes(id)),
  exigences: Object.fromEntries(split.map((id) => [id, [requirement(`${id}/a`), ...(twice.includes(id) ? [requirement(`${id}/b`)] : [])]])) });
function renderSmall(mapping: Mapping, answers: [string, string][]): string {
  const s = makeSet();
  for (const [exigence, decision] of answers) s.declaration("declaration.reponse", { exigence, decision }, "2027-01-01");
  const jeu = s.build();
  const evaluation = evaluate({ jeu, referentiel: small, mapping, checks: [], outil: "0.1.0" });
  return renderReport(evaluation, jeu, small, mapping);
}

test("the percentage and the points are told apart, points without a useless zero, one criterion unsplit in the singular", () => {
  const text = renderSmall(smallMapping(["9.1", "9.2", "9.3"]), [["9.1/a", "conforme"]]);
  assert.ok(text.includes("- Couverture d'évaluation : 1 critère sur 4\n- Couverture automatique : 0 critère sur 4\n"));
  assert.ok(text.includes("- Score d'avancement : 25,00 % (1,5 sur 6 points). Il ne se publie que si la couverture d'évaluation est complète.\n"));
  assert.ok(text.endsWith("## Critères pas encore découpés\n\n1 critère n'est pas encore découpé en exigences. Il compte comme applicable non validé : 9.4.\n"));
});
test("when no criterion is applicable, the percentage is 0,00 and not NaN", () => {
  const alone: Referential = { ...small, criteres: [small.criteres[0]!] };
  // Only a proposed na may be confirmed na (final wave, B2): 9.1/a is measured and has nothing to judge.
  const only: Mapping = { rgesn: "rgesn@2024", mapping_rev: 2, retires: [], a_decouper: [], exigences: { "9.1": [requirement("9.1/a", { nature: "mesure", maille: "etape", checks: ["stub@1"] })] } };
  const s = makeSet(); s.relevesOk();
  const proposed = evaluate({ jeu: s.build(), referentiel: alone, mapping: only, checks: [stubCheck], outil: "0.1.0" });
  s.declaration("declaration.confirmation", { exigence: "9.1/a", decision: "na", proposition: proposed.criteres[0]!.exigences[0]!.empreinte_proposition }, "2027-01-01");
  const jeu = s.build();
  const evaluation = evaluate({ jeu, referentiel: alone, mapping: only, checks: [stubCheck], outil: "0.1.0" });
  assert.deepEqual(evaluation.indicateurs.score, { numerateur: 0, denominateur: 0 });
  assert.ok(renderReport(evaluation, jeu, alone, only).includes("- Score d'avancement : 0,00 % (0 sur 0 points)."));
});
test("without a criterion left to split, the section is not there", () => {
  assert.ok(!renderSmall(smallMapping(["9.1", "9.2", "9.3", "9.4"]), []).includes("pas encore découpés"));
});

test("the fiche is cited once per criterion, after its requirements, with its lists and tables line by line", () => {
  const text = renderSmall(smallMapping(["9.1"], ["9.1"]), [["9.1/a", "non_conforme"], ["9.1/b", "non_conforme"]]);
  const cited = "Mise en œuvre, fiche 9.1 :\n\n> Intro.\n>\n> - un\n> - deux\n>\n> ligne 1\n>\n> ligne 2\n";
  assert.equal(text.split("Mise en œuvre, fiche 9.1 :").length, 2);
  assert.ok(text.includes(cited));
  assert.ok(text.indexOf("#### 9.1/b") < text.indexOf(cited));
});

test("a confirmation that is not retained says why, after the contradictions; a retained one says nothing of the kind", () => {
  const confirmed = (charge: Record<string, unknown>, expire_le = "2027-01-01") => {
    const s = ipv6Set();
    const fingerprint = render(s).evaluation.criteres.flatMap(({ exigences }) => exigences).find(({ exigence }) => exigence === "3.3/ipv6")!.empreinte_proposition;
    s.declaration("declaration.confirmation", { exigence: "3.3/ipv6", proposition: fingerprint, ...charge }, expire_le);
    return requirementSection(render(s).text, "3.3/ipv6").split("\n");
  };
  const cases: [string[], string][] = [
    [confirmed({ proposition: `sha256:${"0".repeat(64)}` }), "- Confirmation non retenue : la proposition a changé depuis."],
    [confirmed({}, "2026-12-01"), "- Confirmation non retenue : elle est échue."],
    [confirmed({ decision: "na" }), "- Confirmation non retenue : sa décision ne s'applique pas à cette proposition."],
  ];
  for (const [lines, said] of cases) {
    const at = lines.indexOf(said);
    assert.ok(at > 0, said);
    assert.ok(lines.slice(0, at).some((line) => line.startsWith("- Parcours")) && lines.findIndex((line) => line.startsWith("**Remédiation.**")) > at, said);
  }
  assert.ok(!confirmed({}).some((line) => line.startsWith("- Confirmation non retenue")));
});

test("a proposed verdict has its reading of rgesn-audit too: 6.3 with nothing under control proposes na", () => {
  const s = makeSet(); s.relevesOk();
  for (const cell of [A, B, C]) s.requete(cell, { url: "https://cdn.test/lib.js", encodage: null }); // a third party's text: not judged by 6.3
  hostsOf(s, ["cdn.test"]);
  const section = requirementSection(render(s).text, "6.3/compression-texte");
  assert.ok(section.startsWith("#### 6.3/compression-texte : à confirmer (proposé : sans objet (N/A))\n"), section);
  assert.ok(section.includes("\n- Lecture de rgesn-audit : La fiche cite « HTML, CSS, JavaScript par exemple », sans liste fermée. "), section);
});

test("ignored requests are listed after the table of measures, per step and profile in the order of the plan, with the largest count over the iterations", () => {
  const profils = ["chromium-froid", "chromium-chaud"];
  const ignored: Record<string, number> = { "chromium-froid p a 1": 2, "chromium-froid p a 2": 1, "chromium-chaud q c 2": 3 };
  const s = makeSet({ iterations: 2, profils });
  for (const profil of profils) {
    for (const [parcours, etape] of [["p", "a"], ["p", "b"], ["q", "c"]] as const) {
      for (const iteration of [1, 2]) s.releve("reseau", "ok", { profil, parcours, etape, iteration }, ignored[`${profil} ${parcours} ${etape} ${iteration}`] ?? 0);
    }
    s.releve("hote", "ok", { profil }, 5); // not a request of a step
  }
  const { text } = render(s);
  const measures = text.slice(text.indexOf("## Mesures"), text.indexOf("## Indicateurs"));
  assert.ok(measures.includes(["| q | c | chromium-chaud | 0 | 0 |", "", "Requêtes ignorées (sans réponse complète à la fin de l'étape, en échec, ou refusées à l'enregistrement) :",
    "- Parcours `p`, étape `a`, profil `chromium-froid` : 2", "- Parcours `q`, étape `c`, profil `chromium-chaud` : 3", "", NOT_OBSERVED, "",
    "Nœuds DOM, temps CPU et JavaScript inutilisé : pas encore mesurés."].join("\n")), measures);
  const none = render(ipv6Set()).text;
  assert.ok(!none.includes("Requêtes ignorées"));
  assert.ok(none.includes(`| q | c | chromium-froid | 1 | 100 |\n\n${NOT_OBSERVED}\n\nNœuds DOM`), none); // after the table when none was ignored
});

const NOT_OBSERVED = "Ne sont pas observés : les autres pages qu'un parcours ouvre (nouvel onglet, fenêtre), les workers, les service workers et les WebSocket.";
test("under every requirement of nature mesure, the requests not judged: over steps and profiles, the sum of the largest count over the iterations", () => {
  const profils = ["chromium-froid", "chromium-chaud"];
  const ignored: Record<string, number> = { "chromium-froid p a 1": 2, "chromium-froid p a 2": 1, "chromium-chaud q c 2": 3 };
  const s = makeSet({ iterations: 2, profils });
  for (const profil of profils) {
    for (const [parcours, etape] of [["p", "a"], ["p", "b"], ["q", "c"]] as const) {
      for (const iteration of [1, 2]) s.releve("reseau", "ok", { profil, parcours, etape, iteration }, ignored[`${profil} ${parcours} ${etape} ${iteration}`] ?? 0);
    }
    s.releve("hote", "ok", { profil }, 4); // not a request of a step
  }
  for (const iteration of [1, 2]) s.requete({ ...A, iteration }, { url: "http://app.test/x" });
  hostsOf(s, ["app.test"]);
  s.declaration("declaration.reponse", { exigence: "3.3/https" }, "2027-01-01"); // conforme, against the measure
  const { text } = render(s);
  const said = "- Requêtes non jugées : 5 (voir « Mesures »).";
  assert.deepEqual(requirementSection(text, "3.3/https").split("\n").filter((line) => line.startsWith("- ")).map((line) => line.split(" : ")[0]), [
    "- Parcours `p`, étape `a`, profil `chromium-froid`, itération 1", "- Parcours `p`, étape `a`, profil `chromium-froid`, itération 2", said.split(" : ")[0], "- Contradiction",
  ]);
  const requirements = Object.values(mapping.exigences).flat();
  assert.ok(requirements.some(({ nature }) => nature !== "mesure"));
  for (const { id, nature } of requirements) assert.equal(requirementSection(text, id).includes(`\n${said}\n`), nature === "mesure", id);
  assert.ok(!render(ipv6Set()).text.includes("Requêtes non jugées"));
});

test("a failed collection says where: the relevés in échec after what is not observed, the service first, then the steps, profiles and iterations of the plan", () => {
  const profils = ["chromium-froid", "chromium-chaud"];
  const s = makeSet({ iterations: 2, profils });
  for (const profil of profils) {
    for (const iteration of [1, 2]) {
      s.releve("reseau", "ok", { profil, parcours: "p", etape: "a", iteration });
      s.releve("reseau", profil === "chromium-chaud" ? "echec" : "ok", { profil, parcours: "p", etape: "b", iteration });
      s.releve("reseau", profil === "chromium-froid" && iteration === 2 ? "echec" : "ignore", { profil, parcours: "q", etape: "c", iteration });
    }
  }
  s.releve("hote", "ok", { profil: "chromium-froid" }); s.releve("hote", "echec", { profil: "chromium-chaud" }); s.releve("declaration", "echec");
  const { text } = render(s);
  const measures = text.slice(text.indexOf("## Mesures"), text.indexOf("## Indicateurs"));
  assert.ok(measures.includes([NOT_OBSERVED, "", "Relevés en échec :", "- déclarations", "- hôtes : profil `chromium-chaud`",
    "- réseau : parcours `p`, étape `b`, profil `chromium-chaud`, itération 1", "- réseau : parcours `p`, étape `b`, profil `chromium-chaud`, itération 2",
    "- réseau : parcours `q`, étape `c`, profil `chromium-froid`, itération 2", "", "Nœuds DOM"].join("\n")), measures);
  const once = makeSet(); once.releve("reseau", "echec", A); once.releve("hote", "ok");
  assert.ok(render(once).text.includes("Relevés en échec :\n- réseau : parcours `p`, étape `a`, profil `chromium-froid`\n\n"));
  assert.ok(!render(ipv6Set()).text.includes("Relevés en échec"));
});
