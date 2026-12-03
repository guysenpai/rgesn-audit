import { test } from "node:test";
import assert from "node:assert/strict";
import type { Check } from "./registry.ts";
import type { Evidence } from "../evidence/records.ts";
import { evaluateRequirement } from "../engine/requirement.ts";
import { makeSet, requirement } from "../testing/sets.ts";
import { https } from "./https.ts";
import { ipv6 } from "./ipv6.ts";
import { tls13 } from "./tls-1-3.ts";

const cell = { profil: "chromium-froid", parcours: "p", etape: "a", critique: true };
const configuration = { hotes_controles: ["app.test"], canaris: 0 };
const dns = (hote: string, adresses_ipv6: number) => ["hote.dns", { hote, litteral: false, adresses_ipv4: 1, adresses_ipv6 }] as const;
const tls = (hote: string, protocole: string, port = 443) => ["hote.tls", { hote, port, protocole }] as const;
const judge = (check: Check, urls: string[], hosts: (readonly ["hote.dns" | "hote.tls", Record<string, unknown>])[] = []) => {
  const s = makeSet();
  const preuves = [...urls.map((url) => s.requete({ parcours: "p", etape: "a" }, { url })), ...hosts.map(([type, charge]) => s.hote(type, charge))];
  const outcome = check.run({ cellule: cell, preuves, configuration });
  return [outcome.issue, outcome.force, outcome.motifs.map((m) => `${m.code} ${m.sujet}`)];
};

test("https: one request in clear is enough, third parties included", () => {
  assert.deepEqual(judge(https, ["https://app.test/a", "http://cdn.test/lib.js"]), ["non_conforme", "etabli", ["requete_en_http GET http://cdn.test/lib.js"]]);
  assert.deepEqual(judge(https, ["https://app.test/a"]), ["conforme", "etabli", []]);
  assert.deepEqual(judge(https, []), ["sans_objet", "etabli", []]);
});
test("tls-1-3: every origin must negotiate TLS 1.3", () => {
  assert.deepEqual(judge(tls13, ["https://app.test/a", "https://app.test/b"], [tls("app.test", "TLSv1.3")]), ["conforme", "etabli", []]);
  assert.deepEqual(judge(tls13, ["https://app.test/a", "https://old.test:8443/b"], [tls("app.test", "TLSv1.3"), tls("old.test", "TLSv1.2", 8443)]),
    ["non_conforme", "etabli", ["tls_1_3_non_negocie old.test:8443"]]);
  assert.deepEqual(judge(tls13, ["http://127.0.0.1:8787/a"]), ["non_conforme", "etabli", ["origine_sans_tls http://127.0.0.1:8787"]]);
  assert.throws(() => judge(tls13, ["https://app.test/a"]), /hote\.tls.*app\.test/);
});
test("ipv6: a host without an IPv6 address is non conforme; otherwise conforme is only proposed", () => {
  assert.deepEqual(judge(ipv6, ["https://app.test/a", "https://cdn.test/b"], [dns("app.test", 1), dns("cdn.test", 0)]), ["non_conforme", "etabli", ["hote_sans_ipv6 cdn.test"]]);
  assert.deepEqual(judge(ipv6, ["https://app.test/a", "https://cdn.test/b"], [dns("app.test", 2), dns("cdn.test", 1)]), ["conforme", "propose", ["sans_test_ipv4_desactive app.test", "sans_test_ipv4_desactive cdn.test"]]);
  assert.deepEqual(judge(ipv6, []), ["sans_objet", "etabli", []]);
  assert.throws(() => judge(ipv6, ["https://app.test/a"]), /hote\.dns.*app\.test/);
});
test("the registry declares what the checks read", () => {
  assert.deepEqual([https, tls13, ipv6].map((check) => [check.id, check.reads, check.canEstablishConforme]), [
    ["https@1", ["reseau.requete"], true], ["tls-1-3@1", ["reseau.requete", "hote.tls"], true], ["ipv6@1", ["reseau.requete", "hote.dns"], false]]);
});

// What the brief states and its tests above leave out.
test("one reason per distinct origin or host, in the order of first appearance", () => {
  // http://b.test and http://b.test:80 are one origin; app.test:443 and app.test:8443 are two.
  assert.deepEqual(judge(tls13, ["http://b.test/1", "http://a.test:8080/2", "http://b.test/3", "http://b.test:80/4", "https://app.test/x", "https://app.test:8443/y"],
    [tls("app.test", "TLSv1.2"), tls("app.test", "TLSv1.2", 8443)]),
  ["non_conforme", "etabli", ["origine_sans_tls http://b.test:80", "origine_sans_tls http://a.test:8080", "tls_1_3_non_negocie app.test:443", "tls_1_3_non_negocie app.test:8443"]]);
  assert.deepEqual(judge(ipv6, ["https://b.test/1", "https://a.test/2", "https://b.test:8443/3", "http://a.test/4"], [dns("a.test", 0), dns("b.test", 0)]),
    ["non_conforme", "etabli", ["hote_sans_ipv6 b.test", "hote_sans_ipv6 a.test"]]);
});
test("tls-1-3: no request, no origin, sans_objet", () => {
  assert.deepEqual(judge(tls13, []), ["sans_objet", "etabli", []]);
});
test("tls-1-3: the TLS evidence is that of the same host and the same port", () => {
  // app.test:443 is TLS 1.3, app.test:8443 is not: a lookup by host alone would mix them up.
  assert.deepEqual(judge(tls13, ["https://app.test/a", "https://app.test:8443/b"], [tls("app.test", "TLSv1.3"), tls("app.test", "TLSv1.2", 8443)]),
    ["non_conforme", "etabli", ["tls_1_3_non_negocie app.test:8443"]]);
  // The evidence of another port of the same host does not stand in for a missing one.
  assert.throws(() => judge(tls13, ["https://app.test:8443/a"], [tls("app.test", "TLSv1.3")]), /hote\.tls.*app\.test:8443/);
});
test("every evidence about a host or an origin is judged: one counter-example is enough, in whichever order", () => {
  const at = { parcours: "p", etape: "a" };
  const run = (check: Check, hosts: (readonly ["hote.dns" | "hote.tls", Record<string, unknown>])[]) => {
    const s = makeSet();
    const request = s.requete(at, { url: "https://app.test/a" });
    const proofs = hosts.map(([type, charge]) => s.hote(type, charge));
    const outcome = check.run({ cellule: cell, preuves: [request, ...proofs], configuration });
    return [outcome.issue, outcome.force, outcome.motifs.map((m) => `${m.code} ${m.sujet}`), outcome.preuves.length];
  };
  for (const order of [[0, 2], [2, 0]]) {
    assert.deepEqual(run(ipv6, order.map((n) => dns("app.test", n))), ["non_conforme", "etabli", ["hote_sans_ipv6 app.test"], 3]);
    assert.deepEqual(run(tls13, order.map((n) => tls("app.test", n === 0 ? "TLSv1.2" : "TLSv1.3"))), ["non_conforme", "etabli", ["tls_1_3_non_negocie app.test:443"], 3]);
  }
  // Two faulty evidence about one host are still one reason; two good ones are still a proposed conforme.
  assert.deepEqual(run(ipv6, [dns("app.test", 0), dns("app.test", 0)]), ["non_conforme", "etabli", ["hote_sans_ipv6 app.test"], 3]);
  assert.deepEqual(run(ipv6, [dns("app.test", 1), dns("app.test", 2)]), ["conforme", "propose", ["sans_test_ipv4_desactive app.test"], 3]);
});
test("an outcome cites the requests and the host evidence it read, with motifs the check declares", () => {
  const s = makeSet();
  const at = { parcours: "p", etape: "a" };
  const hosts = (...list: (readonly ["hote.dns" | "hote.tls", Record<string, unknown>])[]) => list.map(([type, charge]) => s.hote(type, charge));
  const requests = ["https://app.test/a", "https://cdn.test/b"].map((url) => s.requete(at, { url }));
  const tlsProofs = hosts(tls("app.test", "TLSv1.3"), tls("cdn.test", "TLSv1.2"));
  const dnsProofs = hosts(dns("app.test", 1), dns("cdn.test", 0));
  // Evidence about a host the cell never calls is handed over too, and stays unread.
  const unread = hosts(tls("other.test", "TLSv1.3"), dns("other.test", 1));
  const cases: [Check, Evidence[]][] = [[tls13, tlsProofs], [ipv6, dnsProofs]];
  for (const [check, proofs] of cases) {
    const outcome = check.run({ cellule: cell, preuves: [...requests, ...tlsProofs, ...dnsProofs, ...unread], configuration });
    assert.deepEqual(outcome.preuves, [...requests, ...proofs].map(({ id }) => id));
    assert.deepEqual(outcome.motifs.filter(({ code }) => !check.motifs.includes(code)), []);
  }
  const clear = s.requete(at, { url: "http://cdn.test/lib.js" });
  const outcome = https.run({ cellule: cell, preuves: [...requests, clear], configuration });
  assert.deepEqual(outcome.preuves, [...requests, clear].map(({ id }) => id));
  assert.deepEqual(outcome.motifs.filter(({ code }) => !https.motifs.includes(code)), []);
  // A proposed conforme carries a declared motif as well.
  const proposed = ipv6.run({ cellule: cell, preuves: [...requests, ...hosts(dns("app.test", 1), dns("cdn.test", 1))], configuration });
  assert.deepEqual([proposed.issue, proposed.force, proposed.motifs.filter(({ code }) => !ipv6.motifs.includes(code))], ["conforme", "propose", []]);
});

// Final wave, B1: the proposal of ipv6 names the hosts it covers, so its fingerprint follows them (ADR-001 D5).
test("ipv6: a confirmation retained for one host is a modified proposal once a second host appears", () => {
  const IPV6 = requirement("3.3/ipv6", { nature: "mesure", maille: "etape", checks: ["ipv6@1"] });
  const build = (hosts: string[], fingerprint?: string | null) => {
    const s = makeSet(); s.relevesOk();
    for (const etape of ["a", "b"]) for (const hote of hosts) s.requete({ parcours: "p", etape }, { url: `https://${hote}/x` });
    for (const hote of hosts) s.hote(...dns(hote, 1));
    if (fingerprint) s.declaration("declaration.confirmation", { exigence: "3.3/ipv6", proposition: fingerprint }, "2027-01-01");
    const jeu = s.build();
    return evaluateRequirement(IPV6, { jeu, checks: [ipv6], configuration: jeu.contextes[0]!.configuration, date_evaluation: "2026-12-02" }).resultat;
  };
  const proposed = build(["app.test"]);
  assert.deepEqual([proposed.etat, proposed.verdict_propose, proposed.motifs_proposition], ["a_confirmer", "conforme", [{ code: "sans_test_ipv4_desactive", sujet: "app.test" }]]);
  assert.deepEqual([build(["app.test"], proposed.empreinte_proposition).etat, build(["app.test"], proposed.empreinte_proposition).confirmation?.statut], ["evalue", "retenue"]);
  const widened = build(["app.test", "cdn.test"], proposed.empreinte_proposition);
  assert.deepEqual([widened.etat, widened.confirmation?.statut], ["a_confirmer", "proposition_modifiee"]);
});
