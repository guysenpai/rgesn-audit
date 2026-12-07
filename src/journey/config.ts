import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Page } from "playwright";
import { isPlainObject } from "../evidence/canonical.ts";
import { canaryDefect } from "../evidence/kernel.ts";
import { NAME } from "../evidence/records.ts";
import { asHost, quoted } from "../evidence/types.ts";

export type Step = { id: string; run(page: Page): Promise<void> };
export type Journey = { id: string; critique: boolean; etapes: Step[] };
export type AuditConfig = {
  url: string;                // absolute http(s) URL of the audited service
  hotes_controles?: string[]; // default: the host of `url`; when given, it holds that host
  parcours: Journey[];
  iterations?: number;        // default 1
  canaris?: string[];         // values that must never reach the set
  declarations?: string;      // path of the yaml file, relative to the config file; default "ecoconception.yaml"
  // The durations of a collection: a step's time-out (default 60000), the quiet that ends a step (500) and its cap (10000).
  delais?: { etape_ms?: number; calme_ms?: number; plafond_ms?: number };
};

const DEFAULT_DECLARATIONS = "ecoconception.yaml";
const DELAYS = ["etape_ms", "calme_ms", "plafond_ms"] as const;

// The message starts with the path of the field and says why. It holds no value that was written (a canary above all), except the name of an unknown field.
function fail(path: string, reason: string): never {
  throw new Error(path === "" ? reason : `${path}: ${reason}`);
}

function checkFields(path: string, value: Record<string, unknown>, known: readonly string[]) {
  for (const key of Object.keys(value)) if (!known.includes(key)) fail(path, `unknown field ${quoted(key)}`);
}

function checkObject(path: string, value: unknown): Record<string, unknown> {
  if (!isPlainObject(value)) fail(path, "expected an object");
  return value;
}

/** An absolute http or https URL: the only kind of address an audit opens. */
export const isHttpUrl = (value: unknown): value is string => typeof value === "string" && URL.canParse(value) && /^https?:$/.test(new URL(value).protocol);

const isAtLeastOne = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 1;

// Array.from visits a hole as undefined, which each element check then refuses; forEach and map would skip it.
function checkList(path: string, value: unknown): unknown[] {
  if (!Array.isArray(value)) fail(path, "expected a list");
  return Array.from(value);
}

// An identifier is a name that no other item of the same list bears.
function checkId(path: string, value: unknown, seen: Set<string>) {
  if (typeof value !== "string" || !NAME.test(value)) fail(path, "expected a name in lowercase letters and digits, joined by hyphens");
  if (seen.has(value)) fail(path, "appears twice in the list");
  seen.add(value);
}

function checkStep(path: string, value: unknown, seen: Set<string>) {
  const step = checkObject(path, value);
  checkFields(path, step, ["id", "run"]);
  checkId(`${path}.id`, step.id, seen);
  if (typeof step.run !== "function") fail(`${path}.run`, "expected a function");
}

function checkJourney(path: string, value: unknown, seen: Set<string>): boolean {
  const journey = checkObject(path, value);
  checkFields(path, journey, ["id", "critique", "etapes"]);
  checkId(`${path}.id`, journey.id, seen);
  if (typeof journey.critique !== "boolean") fail(`${path}.critique`, "expected true or false");
  const steps = checkList(`${path}.etapes`, journey.etapes);
  if (steps.length === 0) fail(`${path}.etapes`, "expected at least one step");
  const names = new Set<string>();
  steps.forEach((step, index) => checkStep(`${path}.etapes[${index}]`, step, names));
  return journey.critique;
}

function checkAudit(value: unknown): void {
  const config = checkObject("", value);
  checkFields("", config, ["url", "hotes_controles", "parcours", "iterations", "canaris", "declarations", "delais"]);
  if (!isHttpUrl(config.url)) fail("url", "expected an absolute http or https URL");
  const journeys = checkList("parcours", config.parcours);
  if (journeys.length === 0) fail("parcours", "expected at least one journey");
  const names = new Set<string>();
  const critical = journeys.map((journey, index) => checkJourney(`parcours[${index}]`, journey, names));
  if (!critical.includes(true)) fail("parcours", "expected a critical journey: with none, nothing could be conforme"); // the kernel refuses such a plan
  const { iterations } = config;
  if (iterations !== undefined && !isAtLeastOne(iterations)) fail("iterations", "expected an integer of at least 1");
  if (config.hotes_controles !== undefined) {
    const hosts = checkList("hotes_controles", config.hotes_controles);
    hosts.forEach((host, index) => {
      if (typeof host !== "string" || asHost(host) !== host) fail(`hotes_controles[${index}]`, "expected a host name in lowercase, without scheme, port or path");
    });
    // Without it the service's own requests would count as third-party, and the criteria about third parties would judge nothing.
    if (!hosts.includes(new URL(config.url).hostname)) fail("hotes_controles", "does not hold the host of url, as `new URL(url).hostname` writes it");
  }
  if (config.canaris !== undefined) checkList("canaris", config.canaris).forEach((canary, index) => {
    if (typeof canary !== "string") fail(`canaris[${index}]`, "expected a string");
    const defect = canaryDefect(canary);
    if (defect !== undefined) fail(`canaris[${index}]`, `the canary ${defect}`);
  });
  if (config.declarations !== undefined && (typeof config.declarations !== "string" || config.declarations === "")) fail("declarations", "expected the path of a file");
  if (config.delais !== undefined) {
    const delais = checkObject("delais", config.delais);
    checkFields("delais", delais, DELAYS);
    for (const name of DELAYS) if (delais[name] !== undefined && !isAtLeastOne(delais[name])) fail(`delais.${name}`, "expected an integer of at least 1");
  }
}

/** Returns the description it is given, after checking it; throws on the first field that is wrong. */
export function defineAudit(config: AuditConfig): AuditConfig {
  checkAudit(config);
  return config;
}

// A missing file is an answer (null); any other failure to read it is not, and names the file, and the field when the user wrote one.
function readIfPresent(file: string, field: boolean): string | null {
  try {
    return readFileSync(file, "utf8");
  } catch (error) {
    const code = error instanceof Error && "code" in error ? String(error.code) : "unknown error";
    if (code === "ENOENT") return null;
    throw new Error(`${field ? "declarations: " : ""}cannot read ${file} (${code})`, { cause: error });
  }
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

// Node reads a .ts or .js file as CommonJS unless package.json says "type": "module": its `import` or `export` then fails to parse.
const readAsCommonJs = (error: unknown) => error instanceof SyntaxError && /^(Cannot use import statement outside a module|Unexpected token 'export')$/.test(error.message);

/** Imports the default export of a config file. `yaml` is the text of the declarations file, null when the default file does not exist. */
export async function loadConfig(path: string): Promise<{ config: AuditConfig; yaml: string | null }> {
  const file = resolve(path);
  // Checked first: a module the file itself imports may be missing too, which is an error of the file.
  if (!existsSync(file)) throw new Error(`no configuration file at ${path}`);
  // Whatever importing it raises (a syntax error, an error of its own code, defineAudit on a wrong description) says which file.
  const imported = await import(pathToFileURL(file).href).catch((error: unknown) => {
    const hint = readAsCommonJs(error) ? `: rename it ${basename(path).replace(/\.[cm]?([jt])s$/, ".m$1s")}, or put "type": "module" in the package.json of the project` : "";
    throw new Error(`${path}: ${messageOf(error)}${hint}`, { cause: error });
  });
  if (!("default" in imported)) throw new Error(`no default export in ${path}`);
  let config: AuditConfig;
  try {
    config = defineAudit(imported.default); // what the file exports is checked, whatever it is
  } catch (error) {
    throw new Error(`${path}: ${messageOf(error)}`, { cause: error }); // which file is wrong
  }
  const declarations = resolve(dirname(file), config.declarations ?? DEFAULT_DECLARATIONS);
  const yaml = readIfPresent(declarations, config.declarations !== undefined);
  if (yaml === null && config.declarations !== undefined) throw new Error(`declarations: no file at ${declarations}`);
  return { config, yaml };
}

/** The audit of the single page at `url`, without a configuration file: `yaml` is the text of the default declarations file of the current directory, null when it does not exist. */
export function pageAudit(url: string): { config: AuditConfig; yaml: string | null } {
  // An error page, or no answer, is not the page asked for: the step fails, as when the site does not answer.
  const run = async (page: Page) => {
    const status = (await page.goto(url))?.status();
    if (status === undefined || status >= 400) throw new Error(`the page answered ${status ?? "nothing"}`);
  };
  const config = defineAudit({ url, parcours: [{ id: "visite", critique: true, etapes: [{ id: "page", run }] }] });
  return { config, yaml: readIfPresent(resolve(DEFAULT_DECLARATIONS), false) };
}
