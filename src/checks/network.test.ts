import { test } from "node:test";
import assert from "node:assert/strict";
import type { Check } from "./registry.ts";
import { makeSet } from "../testing/sets.ts";
import { cacheNouvelAcces } from "./cache-nouvel-acces.ts";
import { compressionTexte } from "./compression-texte.ts";
import { hostOf, isControlled, isText, originOf } from "./network.ts";

const cell = { profil: "chromium-froid", parcours: "p", etape: "a", critique: true };
const configuration = { hotes_controles: ["app.test"], canaris: 0 };
const judge = (check: Check, ...charges: Record<string, unknown>[]) => {
  const s = makeSet();
  const preuves = charges.map((charge, index) => s.requete({ parcours: "p", etape: "a" }, { url: `https://app.test/r${index}`, ...charge }));
  const outcome = check.run({ cellule: cell, preuves, configuration });
  return [outcome.issue, outcome.force, outcome.motifs.map((m) => `${m.code} ${m.sujet}`)];
};
const text = { type_mime: "text/javascript", encodage: null };

const compression: [string, Record<string, unknown>[], unknown[]][] = [
  ["uncompressed script", [text], ["non_conforme", "etabli", ["texte_non_compresse GET https://app.test/r0"]]],
  ["identity is not a compression", [{ ...text, encodage: "identity" }], ["non_conforme", "etabli", ["texte_non_compresse GET https://app.test/r0"]]],
  ["gzip and brotli", [{ ...text, encodage: "gzip" }, { ...text, encodage: "br" }], ["conforme", "etabli", []]],
  ["uncompressed JSON and SVG", [{ type_mime: "application/json", encodage: null }, { type_mime: "image/svg+xml", encodage: null }],
    ["non_conforme", "etabli", ["texte_non_compresse GET https://app.test/r0", "texte_non_compresse GET https://app.test/r1"]]],
  ["an image is not text", [{ type_mime: "image/png", encodage: null }], ["sans_objet", "etabli", []]],
  ["read from the cache", [{ ...text, origine: "cache" }], ["sans_objet", "etabli", []]],
  ["no body: 204, 304, redirect", [{ ...text, statut: 204, octets_decodes: 0 }, { ...text, statut: 304, origine: "revalidation", octets_decodes: 0 }, { ...text, statut: 302, octets_decodes: 0 }], ["sans_objet", "etabli", []]],
  ["a third party is not under control", [{ ...text, url: "https://cdn.test/lib.js" }], ["sans_objet", "etabli", []]],
  ["no MIME type", [{ type_mime: null, encodage: null }], ["sans_objet", "etabli", []]],
  ["nothing at all", [], ["sans_objet", "etabli", []]],
];
for (const [name, charges, expected] of compression) test(`compression-texte: ${name}`, () => assert.deepEqual(judge(compressionTexte, ...charges), expected));

const cache: [string, Record<string, unknown>[], unknown[]][] = [
  ["from the cache or revalidated", [{ origine: "cache" }, { origine: "revalidation", statut: 304 }], ["conforme", "etabli", []]],
  ["downloaded again", [{ origine: "cache" }, { origine: "reseau" }], ["non_conforme", "etabli", ["ressource_retelechargee GET https://app.test/r1"]]],
  ["style sheets, images and fonts are judged", ["Stylesheet", "Image", "Font"].map((type_ressource) => ({ type_ressource })),
    ["non_conforme", "etabli", [0, 1, 2].map((i) => `ressource_retelechargee GET https://app.test/r${i}`)]],
  ["documents and API answers are not judged", [{ type_ressource: "Document" }, { type_ressource: "Fetch" }, { type_ressource: "XHR" }], ["sans_objet", "etabli", []]],
  ["a third party is not under control", [{ url: "https://cdn.test/lib.js" }], ["sans_objet", "etabli", []]],
];
for (const [name, charges, expected] of cache) test(`cache-nouvel-acces: ${name}`, () => assert.deepEqual(judge(cacheNouvelAcces, ...charges), expected));

test("helpers", () => {
  assert.deepEqual(["text/html", "application/json", "application/ld+json", "image/svg+xml", "image/png", "font/woff2", null].map(isText), [true, true, true, true, false, false, false]);
  assert.deepEqual(originOf("https://app.test/a/{id}?x={v}"), { scheme: "https", hote: "app.test", port: 443 });
  assert.deepEqual(originOf("http://127.0.0.1:8787/"), { scheme: "http", hote: "127.0.0.1", port: 8787 });
});
test("hosts and origins", () => {
  assert.deepEqual(["http://[::1]:8080/x", "http://127.0.0.1/", "https://APP.test/a/{id}"].map(hostOf), ["[::1]", "127.0.0.1", "app.test"]);
  assert.deepEqual([originOf("http://app.test/"), originOf("https://app.test:443/")], [{ scheme: "http", hote: "app.test", port: 80 }, { scheme: "https", hote: "app.test", port: 443 }]);
  assert.throws(() => originOf("ws://app.test/socket"), /not an http\(s\) URL/);
  assert.deepEqual(["https://app.test/a/{id}?x={v}", "https://APP.test:8443/", "https://cdn.test/lib.js"].map((url) => isControlled(url, configuration)), [true, true, false]);
});
test("the registry declares what the checks read", () => {
  for (const check of [compressionTexte, cacheNouvelAcces]) assert.deepEqual([check.provenance, check.reads, check.canEstablishConforme], ["mesure", ["reseau.requete"], true]);
});

// preuves lists the judged requests only, and the motifs are among those the check declares.
test("an outcome cites the requests it judged, with motifs the check declares", () => {
  const cases: [Check, Record<string, unknown>[], number[]][] = [
    [compressionTexte, [text, { ...text, encodage: "gzip" }, { type_mime: "image/png" }, { ...text, url: "https://cdn.test/lib.js" }, { ...text, origine: "cache" }], [0, 1]],
    [cacheNouvelAcces, [{}, { origine: "cache" }, { type_ressource: "Document" }, { url: "https://cdn.test/lib.js" }], [0, 1]],
  ];
  for (const [check, charges, judged] of cases) {
    const s = makeSet();
    const preuves = charges.map((charge, index) => s.requete({ parcours: "p", etape: "a" }, { url: `https://app.test/r${index}`, ...charge }));
    const outcome = check.run({ cellule: cell, preuves, configuration });
    assert.deepEqual(outcome.preuves, judged.map((index) => preuves[index]!.id));
    assert.deepEqual(outcome.motifs.filter(({ code }) => !check.motifs.includes(code)), []);
    assert.equal(outcome.motifs.length, 1);
  }
});

// A set read back from disk is not checked field by field: a charge of the wrong shape is a bug to report, not a verdict.
test("a request whose charge has the wrong shape is refused", () => {
  for (const check of [compressionTexte, cacheNouvelAcces]) assert.throws(() => judge(check, { octets_decodes: "300" }), /not a reseau\.requete charge/);
});
