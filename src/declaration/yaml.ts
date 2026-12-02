import { parse, YAMLError } from "yaml";
import { isPlainObject } from "../evidence/canonical.ts";
import type { RawEvidence } from "../evidence/records.ts";
import { evidenceType } from "../evidence/types.ts";
import type { FieldSpec } from "../evidence/types.ts";
import type { Mapping, Requirement } from "../referential/types.ts";

const ROOT_FIELDS = ["version", "reponses", "confirmations"];
const DATES = ["le", "expire_le"];
const quoted = JSON.stringify;

// The fields of an entry are the fields of its evidence type, and the expiry, which goes to validite and not to the charge.
function fieldsOf(type: string): [string, FieldSpec][] {
  return [...Object.entries(evidenceType(type).champs), ["expire_le", { classe: "enum" }]];
}

const KINDS = [
  { list: "reponses", type: "declaration.reponse", repeated: "already answered" },
  { list: "confirmations", type: "declaration.confirmation", repeated: "already confirmed" },
].map((kind) => ({ ...kind, fields: fieldsOf(kind.type) }));
type Kind = (typeof KINDS)[number];

// A date is AAAA-MM-JJ and exists: Date.parse rolls 2026-02-30 over to March, so the date has to come back as it went in.
const isRealDate = (value: string) => {
  const time = Date.parse(value);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
};

/** Why a non-empty string is outside its field, or undefined. */
function refusal(name: string, value: string, spec: FieldSpec): string | undefined {
  if (name === "exigence") return undefined; // the mapping says which requirements exist
  if (DATES.includes(name)) return isRealDate(value) ? undefined : "expected a real date AAAA-MM-JJ";
  if (spec.valeurs && !spec.valeurs.includes(value)) return `expected one of ${spec.valeurs.join(", ")}`;
  if (spec.motif && !spec.motif.test(value)) return `expected a value matching ${spec.motif}`;
  return undefined;
}

function readEntry(kind: Kind, entry: Record<string, unknown>, seq: number, requirements: Map<string, Requirement>, seen: Set<string>) {
  const problems: string[] = [];
  for (const key of Object.keys(entry)) if (!kind.fields.some(([name]) => name === key)) problems.push(`unknown field ${quoted(key)}`);

  const values: Record<string, string> = {};
  for (const [name, spec] of kind.fields) {
    const value = entry[name];
    if (value === undefined) {
      if (!spec.optionnel) problems.push(`missing field ${quoted(name)}`);
      continue;
    }
    if (typeof value !== "string" || value === "") {
      problems.push(`field ${quoted(name)}: expected a non-empty string`);
      continue;
    }
    const reason = refusal(name, value, spec);
    if (reason === undefined) values[name] = value;
    else problems.push(`field ${quoted(name)}: ${reason}`);
  }

  const id = values.exigence;
  const requirement = id === undefined ? undefined : requirements.get(id);
  if (id !== undefined) {
    if (requirement === undefined) problems.push("unknown requirement");
    if (seen.has(id)) problems.push(kind.repeated);
    seen.add(id);
  }
  const { le, expire_le, ...charge } = values;
  if (le !== undefined && expire_le !== undefined && expire_le < le) problems.push(`field "expire_le": must not be before "le"`);
  // What a service publishes is its own words: a conforme answer to a published requirement carries them.
  if (requirement?.publication && values.decision === "conforme" && entry.publication === undefined && kind.fields.some(([name]) => name === "publication")) {
    problems.push(`missing field "publication" (required to publish a conforme requirement)`);
  }

  if (problems.length > 0 || le === undefined || expire_le === undefined) return { id, problems };
  const evidence: RawEvidence = { type: kind.type, perimetre: { niveau: "service" }, coord: { profil: null, passe: null, iteration: null, seq }, validite: { expire_le }, charge: { ...charge, le } };
  return { id, problems, evidence };
}

/** Reads the text of ecoconception.yaml: every valid entry as a raw declaration, every fault as an error that names its entry. Any error empties `preuves`. */
export function parseDeclarations(text: string, mapping: Mapping): { preuves: RawEvidence[]; erreurs: string[] } {
  let root: unknown;
  try {
    root = parse(text);
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    const position = error instanceof YAMLError ? error.linePos?.[0] : undefined;
    const where = position === undefined ? "" : ` at line ${position.line}, column ${position.col}`;
    // The parser's message ends with the position and a quote of the source: both come back in our own words.
    return { preuves: [], erreurs: [`invalid YAML${where}: ${error.message.replace(/ at line \d+, column \d+:[^]*$/, "")}`] };
  }
  if (!isPlainObject(root)) return { preuves: [], erreurs: ["root: expected a mapping with the keys version, reponses and confirmations"] };

  const erreurs: string[] = [];
  if (root.version !== 1) erreurs.push("version: expected 1");
  for (const key of Object.keys(root)) if (!ROOT_FIELDS.includes(key)) erreurs.push(`root: unknown field ${quoted(key)}`);

  const requirements = new Map<string, Requirement>(Object.values(mapping.exigences).flat().map((requirement) => [requirement.id, requirement]));
  const preuves: RawEvidence[] = [];
  let seq = 0;
  for (const kind of KINDS) {
    const list = root[kind.list];
    if (list === undefined) continue;
    if (!Array.isArray(list)) {
      erreurs.push(`${kind.list}: expected a list`);
      continue;
    }
    const seen = new Set<string>();
    list.forEach((entry: unknown, index) => {
      seq += 1;
      const name = `${kind.list}[${index}]`;
      if (!isPlainObject(entry)) {
        erreurs.push(`${name}: expected a mapping`);
        return;
      }
      const { id, problems, evidence } = readEntry(kind, entry, seq, requirements, seen);
      for (const problem of problems) erreurs.push(`${name}${id === undefined ? "" : ` (${id})`}: ${problem}`);
      if (evidence !== undefined) preuves.push(evidence);
    });
  }
  return { preuves: erreurs.length === 0 ? preuves : [], erreurs };
}
