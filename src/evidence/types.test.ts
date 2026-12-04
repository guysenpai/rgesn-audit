import { test } from "node:test";
import assert from "node:assert/strict";
import { covers } from "./records.ts";
import { defineType, EVIDENCE_TYPES, EvidenceRefused, prepare } from "./types.ts";

const tokenize = () => "t";
const blank = { type: "t.x", provenance: "mesure", collecteur: "t", version: 1, niveau: "service", diffusion: "exportable", identite: [] } as const;
const step = { niveau: "etape", parcours: "p", etape: "a" } as const;
const coord = { profil: "chromium-froid", passe: "mesure", iteration: 1, seq: 1 } as const;
const requete = { methode: "GET", url: "https://app.test/salaries/4821300977?email=a%40b.fr", type_ressource: "Fetch", statut: 200, protocole: "h2",
  type_mime: "application/json", encodage: null, origine: "reseau", octets_transferes: 412338, octets_decodes: 412017,
  entetes: { "Cache-Control": "no-store", Cookie: "sid=1" } };

test("a request is masked and scoped to its resource", () => {
  const { perimetre, charge } = prepare({ type: "reseau.requete", coord, perimetre: step, charge: requete }, tokenize);
  assert.deepEqual(perimetre, { ...step, niveau: "ressource", ressource: "GET https://app.test/salaries/{id}?email={v}" });
  assert.equal(charge.url, "https://app.test/salaries/{id}?email={v}");
  assert.deepEqual(charge.url_jetons, ["t", "t"]);
  assert.deepEqual(charge.entetes, { "cache-control": "no-store" });
});
test("errors name the type and the field, never the value", () => {
  const bad = (charge: object, pattern: RegExp) => assert.throws(() => prepare({ type: "reseau.requete", coord, perimetre: step, charge: { ...requete, ...charge } }, tokenize), pattern);
  bad({ statut: 200.5 }, /reseau\.requete.*statut/);
  bad({ methode: "TRACE" }, /reseau\.requete.*methode/);
  bad({ corps: "secret-body" }, /reseau\.requete.*corps/);
  assert.throws(() => prepare({ type: "reseau.requete", coord, perimetre: step, charge: { ...requete, type_mime: "secret value" } }, tokenize), (error: Error) => !error.message.includes("secret value"));
  assert.throws(() => prepare({ type: "x.y", coord, perimetre: step, charge: {} }, tokenize), /unknown evidence type "x\.y"/);
  assert.throws(() => prepare({ type: "hote.dns", coord, perimetre: step, charge: { hote: "app.test", litteral: false, adresses_ipv4: 1, adresses_ipv6: 0 } }, tokenize), /hote\.dns.*service/);
});
test("a type cannot leave a string field without a class", () => {
  assert.throws(() => defineType({ ...blank, champs: { libre: { classe: "enum" } } }), /libre/);
  assert.throws(() => defineType({ ...blank, champs: { note: { classe: "texte_libre" } } }), /texte_libre/);
});
test("the slice has five types", () => {
  assert.deepEqual(Object.keys(EVIDENCE_TYPES).sort(), ["declaration.confirmation", "declaration.reponse", "hote.dns", "hote.tls", "reseau.requete"]);
});
test("scopes nest", () => {
  const resource = { ...step, niveau: "ressource", ressource: "GET x" } as const;
  assert.ok(covers({ niveau: "service" }, resource) && covers(step, resource) && covers({ niveau: "parcours", parcours: "p" }, step));
  assert.ok(!covers(resource, step) && !covers({ niveau: "etape", parcours: "p", etape: "b" }, resource));
});

// Beyond the brief.
const service = { niveau: "service" } as const;
const dns = { hote: "app.test", litteral: false, adresses_ipv4: 1, adresses_ipv6: 0 };
const reponse = { exigence: "6.3/compression-texte", decision: "conforme", justification: "j", par: "p", le: "2026-12-02" };
const confirmation = { ...reponse, decision: "na", proposition: `sha256:${"a".repeat(64)}` };
const request = (charge: object, perimetre: typeof step | typeof service = step) =>
  prepare({ type: "reseau.requete", coord, perimetre, charge: { ...requete, ...charge } }, tokenize);
const dnsRecord = (charge: object) => prepare({ type: "hote.dns", coord, perimetre: service, charge: { ...dns, ...charge } }, tokenize);
const declaration = (type: string, charge: Record<string, unknown>) => prepare({ type, coord, perimetre: service, charge }, tokenize);

test("the charge is a new object holding only the declared fields, url_jetons included", () => {
  const raw = { type: "reseau.requete", coord, perimetre: step, charge: requete };
  const { charge } = prepare(raw, tokenize);
  assert.notEqual(charge, requete);
  assert.deepEqual(charge, { methode: "GET", url: "https://app.test/salaries/{id}?email={v}", url_jetons: ["t", "t"], type_ressource: "Fetch", statut: 200,
    protocole: "h2", type_mime: "application/json", encodage: null, origine: "reseau", octets_transferes: 412338, octets_decodes: 412017, entetes: { "cache-control": "no-store" } });
  assert.equal(requete.url, "https://app.test/salaries/4821300977?email=a%40b.fr");
});
test("an error reads <type>: field \"<name>\" <reason>", () => {
  assert.throws(() => request({ statut: 200.5 }), { message: 'reseau.requete: field "statut" is outside its class (entier)' });
  assert.throws(() => request({ corps: "secret-body" }), { message: 'reseau.requete: field "corps" is not declared' });
  assert.throws(() => request({ statut: undefined }), { message: 'reseau.requete: field "statut" is missing' });
  assert.throws(() => request({ statut: null }), { message: 'reseau.requete: field "statut" is outside its class (entier)' });
});
test("an optional field may be absent or undefined, and then is not in the charge", () => {
  for (const charge of [reponse, { ...reponse, publication: undefined }]) assert.deepEqual(declaration("declaration.reponse", charge).charge, reponse);
  assert.equal(declaration("declaration.reponse", { ...reponse, publication: "https://x.test/p" }).charge.publication, "https://x.test/p");
  assert.throws(() => declaration("declaration.reponse", { ...reponse, justification: undefined }), { message: 'declaration.reponse: field "justification" is missing' });
});
test("a name of Object.prototype is neither a known type nor a declared field", () => {
  assert.throws(() => prepare({ type: "constructor", coord, perimetre: step, charge: {} }, tokenize), /unknown evidence type "constructor"/);
  assert.throws(() => request({ toString: 1 }), { message: 'reseau.requete: field "toString" is not declared' });
  assert.throws(() => request(JSON.parse('{"__proto__": 1}')), { message: 'reseau.requete: field "__proto__" is not declared' });
});
test("a collector cannot supply the tokens of a url", () => {
  assert.throws(() => request({ url_jetons: ["t"] }), { message: 'reseau.requete: field "url_jetons" is outside its class (jetons)' });
  assert.deepEqual(request({ url_jetons: undefined }).charge.url_jetons, ["t", "t"]);
});
test("a url that is not http(s) is refused by prepare itself, naming nothing of the value", () => {
  for (const url of ["data:text/plain,secret", "not a url secret"]) {
    assert.throws(() => request({ url }), (error: Error) => error.message === 'reseau.requete: field "url" is not an http(s) URL' && error.cause === undefined);
  }
  assert.throws(() => request({ url: 5 }), { message: 'reseau.requete: field "url" is outside its class (url)' });
  assert.throws(() => prepare({ type: "reseau.requete", coord, perimetre: step, charge: requete }, () => { throw new RangeError("boom"); }), RangeError);
});
test("a host is lower-cased and must look like a host or a bracketed IPv6 literal", () => {
  assert.equal(dnsRecord({ hote: "App.Test" }).charge.hote, "app.test");
  assert.equal(dnsRecord({ hote: "[::1]" }).charge.hote, "[::1]");
  assert.equal(dnsRecord({ hote: "dev_api.example.com" }).charge.hote, "dev_api.example.com");
  for (const hote of ["app.test/x", "a b", "app.test:443", "[::1", "café.fr", 5]) assert.throws(() => dnsRecord({ hote }), { message: 'hote.dns: field "hote" is outside its class (hote)' });
});
test("headers must be a plain object of strings and go through the whitelist", () => {
  for (const entetes of [["no-store"], "no-store", new Map(), { "cache-control": 5 }]) assert.throws(() => request({ entetes }), { message: 'reseau.requete: field "entetes" is outside its class (entetes)' });
  assert.deepEqual(request({ entetes: {} }).charge.entetes, {});
});
test("integers, booleans and free text refuse any other kind of value", () => {
  assert.throws(() => request({ octets_decodes: 2 ** 53 }), /octets_decodes/);
  assert.throws(() => request({ statut: "200" }), /statut/);
  assert.throws(() => dnsRecord({ litteral: "false" }), /litteral/);
  assert.throws(() => declaration("declaration.reponse", { ...reponse, par: 5 }), /"par"/);
  assert.equal(declaration("declaration.reponse", { ...reponse, justification: "" }).charge.justification, "");
});
test("an enum with a pattern accepts what the pattern matches", () => {
  assert.throws(() => declaration("declaration.reponse", { ...reponse, exigence: "no requirement" }), /"exigence"/);
  assert.throws(() => declaration("declaration.reponse", { ...reponse, le: "2026-1-2" }), /"le"/);
  assert.throws(() => declaration("declaration.confirmation", { ...confirmation, proposition: "sha256:xyz" }), /"proposition"/);
  assert.throws(() => request({ type_mime: "text" }), /type_mime/);
  assert.throws(() => request({ encodage: "gzip;q=1" }), /encodage/);
});
test("a MIME type is accepted with every character RFC 6838 allows in a type and a subtype name, and refused with any other", () => {
  for (const type_mime of ["text/x_y", "application/vnd.ms-excel", "application/x-www-form-urlencoded", "image/svg+xml", "a!#$&^_.+-/b!#$&^_.+-", "application/3gpdash-qoe-report+xml"]) {
    assert.equal(request({ type_mime }).charge.type_mime, type_mime);
  }
  for (const type_mime of ["text", "text/x y", "text/x@y", "text/x;y", "text/html; charset=utf-8", "Text/HTML", "text/x/y", "/x", "text/", "text/x*y"]) {
    assert.throws(() => request({ type_mime }), /type_mime/, type_mime);
  }
});
test("na is a confirmation, not an answer", () => {
  assert.throws(() => declaration("declaration.reponse", { ...reponse, decision: "na" }), /"decision"/);
  assert.equal(declaration("declaration.confirmation", confirmation).charge.decision, "na");
  assert.throws(() => declaration("declaration.confirmation", { ...confirmation, publication: "x" }), { message: 'declaration.confirmation: field "publication" is not declared' });
});
test("TLS names its protocol", () => {
  const tls = { hote: "app.test", port: 443, protocole: "TLSv1.3" };
  assert.deepEqual(prepare({ type: "hote.tls", coord, perimetre: service, charge: tls }, tokenize), { perimetre: service, charge: tls });
  assert.throws(() => prepare({ type: "hote.tls", coord, perimetre: service, charge: { ...tls, protocole: "TLSv1.1" } }, tokenize), /protocole/);
});
test("a service type gets a service scope and returns a new one; a resource type needs a step", () => {
  const { perimetre } = dnsRecord({});
  assert.deepEqual(perimetre, { niveau: "service" });
  assert.notEqual(perimetre, service);
  assert.throws(() => request({}, service), { message: "reseau.requete: expected a step scope" });
});
test("the five types are as the table of the slice says", () => {
  const row = (name: string) => {
    const type = EVIDENCE_TYPES[name];
    return type && [type.provenance, `${type.collecteur}@${type.version}`, type.niveau, type.identite, type.diffusion];
  };
  assert.deepEqual(row("reseau.requete"), ["mesure", "reseau@1", "ressource", ["methode", "url"], "exportable"]);
  assert.deepEqual(row("hote.dns"), ["mesure", "hote@1", "service", ["hote"], "exportable"]);
  assert.deepEqual(row("hote.tls"), ["mesure", "hote@1", "service", ["hote", "port"], "exportable"]);
  assert.deepEqual(row("declaration.reponse"), ["declaration", "declaration@1", "service", ["exigence"], "exportable"]);
  assert.deepEqual(row("declaration.confirmation"), ["declaration", "declaration@1", "service", ["exigence"], "exportable"]);
});
test("defineType refuses what prepare could not honour", () => {
  assert.throws(() => defineType({ ...blank, niveau: "ressource", champs: {} }), /ressource/);
  assert.throws(() => defineType({ ...blank, champs: { adresse: { classe: "url" } } }), /adresse_jetons/);
  assert.throws(() => defineType({ ...blank, champs: { adresse: { classe: "url" }, adresse_jetons: { classe: "entier" } } }), /adresse_jetons/);
  const accepted = { ...blank, provenance: "declaration", niveau: "ressource", ressource: () => "r",
    champs: { adresse: { classe: "url" }, adresse_jetons: { classe: "jetons" }, note: { classe: "texte_libre" }, kind: { classe: "enum", valeurs: ["a"] } } } as const;
  const defined = defineType(accepted);
  assert.deepEqual(defined, accepted);
  assert.ok(Object.isFrozen(defined) && Object.isFrozen(defined.champs) && !Object.isFrozen(accepted));
});
test("defineType refuses a motif that is not anchored or that remembers its last match", () => {
  const withMotif = (motif: RegExp) => defineType({ ...blank, champs: { code: { classe: "enum", motif } } });
  for (const motif of [/foo/, /^foo/, /foo$/]) assert.throws(() => withMotif(motif), { message: 't.x: field "code" has a motif that is not anchored with ^ and $' });
  for (const motif of [/^foo$/g, /^foo$/y]) assert.throws(() => withMotif(motif), { message: 't.x: field "code" has a motif with the g or y flag' });
  assert.doesNotThrow(() => withMotif(/^foo$/i));
});
test("defineType refuses an identity that names an undeclared field", () => {
  const champs = { hote: { classe: "hote" } } as const;
  assert.throws(() => defineType({ ...blank, identite: ["ghost"], champs }), { message: 't.x: identite names "ghost", which is not a declared field' });
  assert.doesNotThrow(() => defineType({ ...blank, identite: ["hote"], champs }));
});
test("defineType refuses a url that is nullable or optional, since it would come without its tokens", () => {
  for (const flag of [{ nullable: true }, { optionnel: true }]) {
    assert.throws(() => defineType({ ...blank, champs: { adresse: { classe: "url", ...flag }, adresse_jetons: { classe: "jetons" } } }),
      { message: 't.x: field "adresse" is a url, which can be neither nullable nor optionnel' });
  }
});
test("the registry and the five types in it are frozen", () => {
  assert.ok(Object.isFrozen(EVIDENCE_TYPES));
  for (const type of Object.values(EVIDENCE_TYPES)) assert.ok(Object.isFrozen(type) && Object.isFrozen(type.champs), type.type);
});
test("every value of type_ressource and origine is accepted, and no other", () => {
  const typesRessource = ["Document", "Stylesheet", "Image", "Media", "Font", "Script", "TextTrack", "XHR", "Fetch", "Prefetch", "EventSource",
    "WebSocket", "Manifest", "SignedExchange", "Ping", "CSPViolationReport", "Preflight", "FedCM", "Other"];
  const origines = ["reseau", "revalidation", "cache"];
  const { champs } = EVIDENCE_TYPES["reseau.requete"]!;
  assert.deepEqual([champs.type_ressource?.valeurs, champs.origine?.valeurs], [typesRessource, origines]);
  for (const type_ressource of typesRessource) assert.equal(request({ type_ressource }).charge.type_ressource, type_ressource);
  for (const origine of origines) assert.equal(request({ origine }).charge.origine, origine);
  assert.throws(() => request({ type_ressource: "document" }), /type_ressource/);
  assert.throws(() => request({ origine: "disque" }), /origine/);
});
test("a scope covers itself, and never one of another parcours or etape", () => {
  const resource = { ...step, niveau: "ressource", ressource: "GET x" } as const;
  for (const scope of [service, { niveau: "parcours", parcours: "p" }, step, resource] as const) assert.ok(covers(scope, scope));
  const elsewhere = { niveau: "etape", parcours: "q", etape: "a" } as const;
  assert.ok(!covers(elsewhere, step) && !covers(step, elsewhere));
  assert.ok(!covers({ niveau: "parcours", parcours: "q" }, step) && !covers(elsewhere, resource));
  assert.ok(!covers({ niveau: "parcours", parcours: "p" }, service) && !covers(step, { niveau: "parcours", parcours: "p" }));
});

// Final wave, A5.
test("an integer of a charge is never negative: bytes, ports, statuses and counts", () => {
  for (const field of ["statut", "octets_transferes", "octets_decodes"]) {
    assert.throws(() => request({ [field]: -1 }), { message: `reseau.requete: field "${field}" is outside its class (entier)` });
    assert.equal(request({ [field]: 0 }).charge[field], 0);
  }
  assert.throws(() => dnsRecord({ adresses_ipv6: -1 }), { message: 'hote.dns: field "adresses_ipv6" is outside its class (entier)' });
  assert.throws(() => prepare({ type: "hote.tls", coord, perimetre: service, charge: { hote: "app.test", port: -443, protocole: "TLSv1.3" } }, tokenize), /"port"/);
});

// Final wave, A6.
test("a refusal of prepare is an EvidenceRefused that carries the type and the field, with the message unchanged", () => {
  const refused = (run: () => unknown, type: string, field: string, message: string) =>
    assert.throws(run, (error: unknown) => error instanceof EvidenceRefused && error.type === type && error.field === field && error.message === message, message);
  refused(() => request({ statut: 200.5 }), "reseau.requete", "statut", 'reseau.requete: field "statut" is outside its class (entier)');
  refused(() => request({ corps: "secret-body" }), "reseau.requete", "corps", 'reseau.requete: field "corps" is not declared');
  refused(() => request({ url: "data:text/plain,secret" }), "reseau.requete", "url", 'reseau.requete: field "url" is not an http(s) URL');
  refused(() => request({}, service), "reseau.requete", "perimetre", "reseau.requete: expected a step scope");
  refused(() => prepare({ type: "x.y", coord, perimetre: step, charge: {} }, tokenize), "x.y", "type", 'unknown evidence type "x.y"');
});

// Final wave, B5.
test("defineType refuses a motif with the m flag, whose ^ and $ match at every line", () => {
  assert.throws(() => defineType({ ...blank, champs: { code: { classe: "enum", motif: /^foo$/m } } }), { message: 't.x: field "code" has a motif with the m flag, whose ^ and $ match at every line' });
});
