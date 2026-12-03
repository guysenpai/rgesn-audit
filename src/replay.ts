// Replays a stored evidence set: reads it, evaluates it, writes the evaluation and the report. Writes only under <sortie>/evaluations and <sortie>/rapports.
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { CHECKS } from "./checks/registry.ts";
import { evaluate } from "./engine/evaluate.ts";
import type { Evaluation } from "./engine/types.ts";
import { canonicalize } from "./evidence/canonical.ts";
import { readSet } from "./evidence/store.ts";
import { loadMapping, loadReferential } from "./referential/load.ts";
import { renderReport } from "./report/markdown.ts";

export type ReplayResult = { evaluation: Evaluation; fichiers: { evaluation: string; rapport: string }; avertissements: string[] };

const toolVersion = (): string => JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;

// Where a path really is, though it may not exist yet: its deepest existing ancestor with the symlinks resolved, then the rest.
function placeOf(path: string): string {
  const absolute = resolve(path);
  try {
    return realpathSync(absolute);
  } catch {
    const parent = dirname(absolute);
    return parent === absolute ? absolute : join(placeOf(parent), basename(absolute));
  }
}

// Only the kernel writes into a set: the output directory may hold the set, never be the set or inside it.
function refuseOutputInside(jeu: string, sortie: string): void {
  const path = relative(placeOf(jeu), placeOf(sortie));
  if (path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path)) throw new Error("the output directory may not be inside the evidence set");
}

export function replay(options: { jeu: string; sortie: string; date?: string }): ReplayResult {
  refuseOutputInside(options.jeu, options.sortie);
  const { jeu, avertissements } = readSet(options.jeu);
  const referentiel = loadReferential();
  const mapping = loadMapping();
  const evaluation = evaluate({ jeu, referentiel, mapping, checks: CHECKS, outil: toolVersion(), date_evaluation: options.date });
  const name = evaluation.id.slice("sha256:".length);
  const fichiers = { evaluation: join(options.sortie, "evaluations", `${name}.json`), rapport: join(options.sortie, "rapports", `${name}.md`) };
  mkdirSync(join(options.sortie, "evaluations"), { recursive: true });
  mkdirSync(join(options.sortie, "rapports"), { recursive: true });
  writeFileSync(fichiers.evaluation, canonicalize(evaluation));
  writeFileSync(fichiers.rapport, renderReport(evaluation, jeu, referentiel, mapping));
  return { evaluation, fichiers, avertissements };
}
