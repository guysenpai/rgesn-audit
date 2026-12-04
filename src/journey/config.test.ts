import { test } from "node:test";
import type { TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseDeclarations } from "../declaration/yaml.ts";
import { loadMapping } from "../referential/load.ts";
import { type AuditConfig, defineAudit, loadConfig } from "./config.ts";

const run = async () => {};
const valid = (): AuditConfig => ({ url: "https://app.test", parcours: [{ id: "p", critique: true, etapes: [{ id: "a", run }, { id: "b", run }] }] });
const broken = (change: (config: any) => void) => { const config = valid(); change(config); return () => defineAudit(config); };
const scratch = (t: TestContext) => {
  const directory = mkdtempSync(join(tmpdir(), "constat-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
};

test("a valid description is returned as it is", () => {
  const config = valid();
  assert.equal(defineAudit(config), config);
});
test("a valid description comes back with no default written into it", () => {
  const config = defineAudit(valid());
  assert.deepEqual(config, valid()); // no iterations, no hotes_controles, no canaris, no declarations: the consumer applies the defaults
});
const refusals: [string, (config: any) => void, RegExp][] = [
  ["a typo in a field", (c) => { c.parcour = []; }, /unknown field "parcour"/],
  ["a relative URL", (c) => { c.url = "/app"; }, /^url/],
  ["another scheme", (c) => { c.url = "ftp://app.test"; }, /^url/],
  ["no journey", (c) => { c.parcours = []; }, /^parcours/],
  ["no step", (c) => { c.parcours[0].etapes = []; }, /^parcours\[0\]\.etapes/],
  ["an id that is not kebab-case", (c) => { c.parcours[0].etapes[1].id = "Liste"; }, /^parcours\[0\]\.etapes\[1\]\.id/],
  ["the same step twice", (c) => { c.parcours[0].etapes[1].id = "a"; }, /^parcours\[0\]\.etapes\[1\]\.id.*twice/],
  ["a step that is not a function", (c) => { c.parcours[0].etapes[0].run = "goto"; }, /^parcours\[0\]\.etapes\[0\]\.run/],
  ["a missing critique", (c) => { delete c.parcours[0].critique; }, /^parcours\[0\]\.critique/],
  ["half an iteration", (c) => { c.iterations = 1.5; }, /^iterations/],
  ["zero iteration", (c) => { c.iterations = 0; }, /^iterations/],
  ["a host with a scheme", (c) => { c.hotes_controles = ["https://app.test"]; }, /^hotes_controles\[0\]/],
];
for (const [name, change, pattern] of refusals) test(`refuses: ${name}`, () => assert.throws(broken(change), (error: Error) => pattern.test(error.message)));
test("a canary that is too short is refused without being quoted", () => {
  assert.throws(broken((c) => { c.canaris = ["4821300977", "zq"]; }), (error: Error) => /^canaris\[1\]/.test(error.message) && !error.message.includes("zq"));
});

test("the witness description loads, with its declarations", async () => {
  const { config, yaml } = await loadConfig("witness/constat.config.ts");
  assert.equal(config.url, "http://127.0.0.1:8787");
  assert.deepEqual(config.parcours.map((p) => [p.id, p.critique, p.etapes.map((e) => e.id)]), [["consulter-salaries", true, ["accueil", "liste", "fiche"]]]);
  assert.deepEqual(config.canaris, ["4821300977", "camille.martin@temoin.test", "Camille Martin"]);
  const { preuves, erreurs } = parseDeclarations(yaml!, loadMapping());
  assert.deepEqual(erreurs, []);
  assert.deepEqual(preuves.map((p) => p.charge.exigence), ["1.3/referent-identifie", "1.3/contact-publie", "3.3/adequation-protocoles", "3.3/protocoles-documentes", "6.2/strategie-cache-documentee", "6.3/compression-texte"]);
});
test("declarations: the default file may be absent, a named one may not", async (t) => {
  const directory = scratch(t);
  const source = (extra: string) => `export default { url: "https://app.test", parcours: [{ id: "p", critique: true, etapes: [{ id: "a", run: async () => {} }] }]${extra} };\n`;
  writeFileSync(join(directory, "sans.config.ts"), source(""));
  assert.equal((await loadConfig(join(directory, "sans.config.ts"))).yaml, null);
  writeFileSync(join(directory, "avec.config.ts"), source(', declarations: "absent.yaml"'));
  await assert.rejects(loadConfig(join(directory, "avec.config.ts")), /absent\.yaml/);
  await assert.rejects(loadConfig(join(directory, "rien.config.ts")), /rien\.config\.ts/);
});

// What the brief states without a test of its own, and the decisions that complete it.
const twoJourneys = (c: any) => { c.parcours.push({ id: "q", critique: false, etapes: [{ id: "a", run }] }); };
const more: [string, (config: any) => void, RegExp][] = [
  ["a typo in a journey", (c) => { c.parcours[0].etape = []; }, /^parcours\[0\]: unknown field "etape"/],
  ["a typo in a step", (c) => { c.parcours[0].etapes[0].lance = run; }, /^parcours\[0\]\.etapes\[0\]: unknown field "lance"/],
  ["a journey id that is not kebab-case", (c) => { c.parcours[0].id = "Consulter_Salaries"; }, /^parcours\[0\]\.id/],
  ["the same journey twice", (c) => { twoJourneys(c); c.parcours[1].id = "p"; }, /^parcours\[1\]\.id.*twice/],
  ["the same step twice in a later journey", (c) => { twoJourneys(c); c.parcours[1].etapes.push({ id: "a", run }); }, /^parcours\[1\]\.etapes\[1\]\.id.*twice/],
  ["no critical journey", (c) => { c.parcours[0].critique = false; }, /^parcours: /],
  ["a critique that is not a boolean", (c) => { c.parcours[0].critique = "oui"; }, /^parcours\[0\]\.critique/],
  ["journeys that are not a list", (c) => { c.parcours = {}; }, /^parcours: /],
  ["a journey that is not an object", (c) => { c.parcours[0] = "p"; }, /^parcours\[0\]: /],
  ["a step that is not an object", (c) => { c.parcours[0].etapes[1] = run; }, /^parcours\[0\]\.etapes\[1\]: /],
  ["a url that is not a string", (c) => { c.url = 8787; }, /^url/],
  ["a missing url", (c) => { delete c.url; }, /^url/],
  ["an iteration count that is not a number", (c) => { c.iterations = "3"; }, /^iterations/],
  ["a canary that is not a string", (c) => { c.canaris = ["4821300977", 4821300977]; }, /^canaris\[1\]/],
  ["canaries that are not a list", (c) => { c.canaris = "4821300977"; }, /^canaris/],
  ["a canary of more than 30 combining marks", (c) => { c.canaris = ["4821300977", `secret-name${"́".repeat(31)}`]; }, /^canaris\[1\]: .*combining marks/],
  ["a host in capitals", (c) => { c.hotes_controles = ["app.test", "App.Test"]; }, /^hotes_controles\[1\]/],
  ["a host with a port", (c) => { c.hotes_controles = ["app.test:8080"]; }, /^hotes_controles\[0\]/],
  ["a host with a path", (c) => { c.hotes_controles = ["app.test/salaries"]; }, /^hotes_controles\[0\]/],
  ["an empty host", (c) => { c.hotes_controles = [""]; }, /^hotes_controles\[0\]/],
  ["a host that is not a string", (c) => { c.hotes_controles = [8787]; }, /^hotes_controles\[0\]/],
  ["hosts that are not a list", (c) => { c.hotes_controles = "app.test"; }, /^hotes_controles/],
  ["hosts without the host of the url", (c) => { c.hotes_controles = ["cdn.test"]; }, /^hotes_controles: .*host of url/],
  ["no controlled host", (c) => { c.hotes_controles = []; }, /^hotes_controles: .*host of url/],
  // A list with a hole: forEach and map skip it, so each list is walked by index and the hole is refused like any wrong element.
  ["a hole among the journeys", (c) => { c.parcours.length = 2; }, /^parcours\[1\]: /],
  ["a hole among the steps", (c) => { c.parcours[0].etapes.length = 3; }, /^parcours\[0\]\.etapes\[2\]: /],
  ["a hole among the canaries", (c) => { c.canaris = ["4821300977"]; c.canaris.length = 2; }, /^canaris\[1\]: /],
  ["a hole among the hosts", (c) => { c.hotes_controles = ["app.test"]; c.hotes_controles.length = 2; }, /^hotes_controles\[1\]: /],
  ["declarations that are not a path", (c) => { c.declarations = 3; }, /^declarations/],
  ["empty declarations", (c) => { c.declarations = ""; }, /^declarations/],
  // Final wave of part 2, C1.
  ["delais that are not an object", (c) => { c.delais = 5000; }, /^delais: expected an object/],
  ["a typo in delais", (c) => { c.delais = { etape: 5000 }; }, /^delais: unknown field "etape"/],
  ["a zero step time-out", (c) => { c.delais = { etape_ms: 0 }; }, /^delais\.etape_ms: expected an integer of at least 1/],
  ["half a millisecond of quiet", (c) => { c.delais = { calme_ms: 0.5 }; }, /^delais\.calme_ms: expected an integer of at least 1/],
  ["a cap written as text", (c) => { c.delais = { plafond_ms: "10000" }; }, /^delais\.plafond_ms: expected an integer of at least 1/],
];
for (const [name, change, pattern] of more) test(`refuses: ${name}`, () => assert.throws(broken(change), (error: Error) => pattern.test(error.message)));
test("refuses what is not an object", () => {
  for (const nothing of [undefined, null, "audit", []]) assert.throws(() => defineAudit(nothing as unknown as AuditConfig), (error: Error) => /^expected an object/.test(error.message));
});

test("accepts what the rules allow", () => {
  for (const change of [
    (c: any) => { c.hotes_controles = ["127.0.0.1", "[::1]", "app.test"]; },
    (c: any) => { c.iterations = 3; c.canaris = ["4821300977", `secret-name${"́".repeat(30)}`]; c.declarations = "audit/ecoconception.yaml"; },
    (c: any) => { twoJourneys(c); },
    (c: any) => { c.url = "http://[::1]:8787"; c.hotes_controles = ["[::1]"]; },
    (c: any) => { c.url = "https://App.Test:8443/salaries"; c.hotes_controles = ["cdn.test", "app.test"]; }, // the host of a URL is lower-cased, with no port
    (c: any) => { c.delais = {}; },
    (c: any) => { c.delais = { etape_ms: 1, calme_ms: 500, plafond_ms: 120_000 }; },
  ]) assert.doesNotThrow(broken(change));
});

test("a refusal says where and why, never what was written", () => {
  const written: [value: unknown, put: (config: any, value: unknown) => void][] = [
    ["ftp://marker-url.test", (c, value) => { c.url = value; }],
    ["Marker_Journey", (c, value) => { c.parcours[0].id = value; }],
    ["Marker_Step", (c, value) => { c.parcours[0].etapes[1].id = value; }],
    ["https://marker-host.test/path", (c, value) => { c.hotes_controles = [value]; }],
    ["marker", (c, value) => { c.canaris = [value]; }], // too short
    [`marker-name${"\u0301".repeat(31)}`, (c, value) => { c.canaris = [value]; }], // a run of combining marks
    [4821300977, (c, value) => { c.canaris = [value]; }], // not a string
  ];
  for (const [value, put] of written) assert.throws(broken((c) => put(c, value)), (error: Error) => !error.message.includes("marker") && !error.message.includes(String(value)));
});

test("the missing host of the url is said without quoting it, nor the hosts that were given", () => {
  assert.throws(broken((c) => { c.url = "https://marker-app.test"; c.hotes_controles = ["marker-cdn.test"]; }), (error: Error) => !error.message.includes("marker"));
});

test("loadConfig names the file in front of what is wrong with its description", async (t) => {
  const directory = scratch(t);
  const typo = join(directory, "typo.config.ts");
  writeFileSync(typo, 'export default { url: "https://app.test", parcours: [{ id: "p", critique: true, etapes: [{ id: "a", run: async () => {} }, { id: "Liste", run: async () => {} }] }] };\n');
  await assert.rejects(loadConfig(typo), (error: Error) => error.message.startsWith(`${typo}: parcours[0].etapes[1].id: `));
  const undefinedExport = join(directory, "undefined.config.ts");
  writeFileSync(undefinedExport, "export default undefined;\n");
  await assert.rejects(loadConfig(undefinedExport), (error: Error) => error.message === `${undefinedExport}: expected an object`);
});
test("loadConfig says that a file has no default export", async (t) => {
  const nothing = join(scratch(t), "nothing.config.ts");
  writeFileSync(nothing, "export const config = {};\n");
  await assert.rejects(loadConfig(nothing), (error: Error) => error.message === `no default export in ${nothing}`);
});
test("loadConfig reads the declarations next to the configuration file, wherever it is run from", async (t) => {
  const directory = scratch(t);
  mkdirSync(join(directory, "audit"));
  const source = (extra: string) => `export default { url: "https://app.test", parcours: [{ id: "p", critique: true, etapes: [{ id: "a", run: async () => {} }] }]${extra} };\n`;
  writeFileSync(join(directory, "audit", "constat.config.ts"), source(', declarations: "../autre.yaml"'));
  writeFileSync(join(directory, "autre.yaml"), "version: 1\n");
  assert.equal((await loadConfig(join(directory, "audit", "constat.config.ts"))).yaml, "version: 1\n");
  writeFileSync(join(directory, "audit", "ecoconception.yaml"), "version: 1\nreponses: []\n");
  writeFileSync(join(directory, "audit", "defaut.config.ts"), source(""));
  assert.equal((await loadConfig(join(directory, "audit", "defaut.config.ts"))).yaml, "version: 1\nreponses: []\n");
});
test("loadConfig names the declarations file it cannot read", async (t) => {
  const directory = scratch(t);
  mkdirSync(join(directory, "sub"));
  writeFileSync(join(directory, "dossier.config.ts"), 'export default { url: "https://app.test", parcours: [{ id: "p", critique: true, etapes: [{ id: "a", run: async () => {} }] }], declarations: "sub" };\n');
  await assert.rejects(loadConfig(join(directory, "dossier.config.ts")), (error: Error) => error.message === `declarations: cannot read ${join(directory, "sub")} (EISDIR)`);
});

// Final wave of part 2, B5.
test("loadConfig says when there is no configuration file, and names the file in front of any error raised while it is imported", async (t) => {
  const directory = scratch(t);
  const absent = join(directory, "absent.config.ts");
  await assert.rejects(loadConfig(absent), { message: `no configuration file at ${absent}` });
  const defineAuditUrl = JSON.stringify(pathToFileURL(resolve("src/journey/config.ts")).href);
  const cases: [name: string, source: string, rest: RegExp][] = [
    ["syntax.config.ts", "export default {\n", /^.+$/],
    ["throws.config.ts", 'throw new Error("from the file");\n', /^from the file$/],
    ["defines.config.ts", `import { defineAudit } from ${defineAuditUrl};\nexport default defineAudit({ url: "ftp://app.test", parcours: [] });\n`, /^url: expected an absolute http or https URL$/],
    ["imports.config.ts", 'import "./missing.ts";\nexport default {};\n', /missing\.ts/], // a module the file imports is missing, not the file
  ];
  for (const [name, source, rest] of cases) {
    const file = join(directory, name);
    writeFileSync(file, source);
    await assert.rejects(loadConfig(file), (error: Error) => error.message.startsWith(`${file}: `) && rest.test(error.message.slice(file.length + 2)) && error.cause instanceof Error, name);
  }
});
test("loadConfig names the default declarations file it cannot read, without a field the user did not write", async (t) => {
  const directory = scratch(t);
  mkdirSync(join(directory, "ecoconception.yaml"));
  writeFileSync(join(directory, "defaut.config.ts"), 'export default { url: "https://app.test", parcours: [{ id: "p", critique: true, etapes: [{ id: "a", run: async () => {} }] }] };\n');
  await assert.rejects(loadConfig(join(directory, "defaut.config.ts")), { message: `cannot read ${join(directory, "ecoconception.yaml")} (EISDIR)` });
});
test("the missing host of the url says which form to write", () => {
  assert.throws(broken((c) => { c.hotes_controles = ["cdn.test"]; }), { message: "hotes_controles: does not hold the host of url, as `new URL(url).hostname` writes it" });
});
