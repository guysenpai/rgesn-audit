// The two data files of the referential, read relative to this module: the only place that reads them.
import { readFileSync } from "node:fs";
import { validateMapping } from "./mapping.ts";
import type { Mapping, Referential } from "./types.ts";

const readJson = (path: string): unknown => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

export function loadReferential(): Referential {
  return readJson("../../docs/rgesn/rgesn-2024.json") as Referential;
}

/** The mapping is written by hand: it is checked where it enters, and every message of the check goes into the error. */
export function parseMapping(data: unknown, criterionIds: readonly string[]): Mapping {
  const errors = validateMapping(data, criterionIds);
  if (errors.length > 0) throw new Error(`docs/rgesn-mapping.json is invalid:\n${errors.map((message) => `- ${message}`).join("\n")}`);
  return data as Mapping;
}

export function loadMapping(): Mapping {
  return parseMapping(readJson("../../docs/rgesn-mapping.json"), loadReferential().criteres.map(({ id }) => id));
}
