import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { contentId, hashOf, isPlainObject, rootOf } from "./canonical.ts";
import type { Id } from "./canonical.ts";
import { FILES, SCHEMA } from "./records.ts";
import type { Context, Evidence, EvidenceSet, Index, Plan, Releve } from "./records.ts";
import { EVIDENCE_TYPES } from "./types.ts";

function readText(directory: string, file: string): string {
  const path = join(directory, file);
  if (!existsSync(path)) throw new Error(`${file}: missing`);
  return readFileSync(path, "utf8");
}

function parse<T>(file: string, text: string, line: number): T {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${file} line ${line}: not valid JSON`);
  }
}

const isString = (value: unknown): value is string => typeof value === "string";
function isIndex(value: Record<string, unknown>): value is Index {
  const { plan, contextes, racines } = value;
  return isString(plan) && Array.isArray(contextes) && contextes.every(isString)
    && isPlainObject(racines) && isString(racines.releves) && isString(racines.preuves) && isString(racines.preuves_internes);
}

// A line that is not an object, or whose floats cannot be hashed, has no id that matches its content.
function idMatches(record: { id: Id }): boolean {
  try {
    return contentId(record) === record.id;
  } catch {
    return false;
  }
}

// A matching id proves the content is the one that was written, not that it has the shape of T: the shape is not validated here.
// Sorted by id, like the roots: the id of a set does not depend on the order of the lines, so neither does what is read.
function readRecords<T extends { id: Id }>(directory: string, file: string): T[] {
  const lines = readText(directory, file).split("\n");
  if (lines.at(-1) === "") lines.pop();
  const records = lines.map((text, index) => {
    const record = parse<T>(file, text, index + 1);
    if (!idMatches(record)) throw new Error(`${file} line ${index + 1}: id does not match content`);
    return record;
  });
  return records.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function readChecked<T extends { id: Id }>(directory: string, file: string, root: Id): T[] {
  const records = readRecords<T>(directory, file);
  if (rootOf(records.map((record) => record.id)) !== root) throw new Error(`${file}: root does not match index.json`);
  return records;
}

/** Reads a closed set back and checks every id and root: the id of the set is the hash of its index, whatever the directory is called. */
export function readSet(directory: string): { jeu: EvidenceSet; avertissements: string[] } {
  if (!existsSync(join(directory, FILES.index))) throw new Error(`set not closed: no ${FILES.index} in ${directory}`);
  const index = parse<unknown>(FILES.index, readText(directory, FILES.index), 1);
  if (!isPlainObject(index) || index.schema !== SCHEMA) throw new Error(`${FILES.index}: schema is not ${SCHEMA}`);
  if (!isIndex(index)) throw new Error(`${FILES.index}: malformed`);

  const [plan, ...otherPlans] = readRecords<Plan>(directory, FILES.plan);
  if (plan === undefined || otherPlans.length > 0) throw new Error(`${FILES.plan}: expected exactly one record`);
  if (plan.id !== index.plan) throw new Error(`${FILES.plan}: id does not match index.json`);
  const contextes = readRecords<Context>(directory, FILES.contextes);
  if (rootOf(contextes.map((context) => context.id)) !== rootOf(index.contextes)) throw new Error(`${FILES.contextes}: ids do not match index.json`);
  const releves = readChecked<Releve>(directory, FILES.releves, index.racines.releves);
  const all = readChecked<Evidence>(directory, FILES.preuves, index.racines.preuves);
  readChecked<{ id: Id }>(directory, FILES.preuves_internes, index.racines.preuves_internes);

  // An unknown type is a record of a later version: ignored, and said once per type.
  const preuves: Evidence[] = [];
  const ignored = new Map<string, number>();
  for (const evidence of all) {
    if (Object.hasOwn(EVIDENCE_TYPES, evidence.type)) preuves.push(evidence);
    else ignored.set(evidence.type, (ignored.get(evidence.type) ?? 0) + 1);
  }
  const avertissements = [...ignored.keys()].sort().map((type) => `unknown evidence type ${JSON.stringify(type)}: ${ignored.get(type)} ${ignored.get(type) === 1 ? "record" : "records"} ignored`);
  return { jeu: { id: hashOf(index), plan, contextes, releves, preuves }, avertissements };
}
