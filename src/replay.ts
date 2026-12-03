// Replays a stored evidence set: reads it, evaluates it, writes the evaluation and the report. Writes only under <sortie>/evaluations and <sortie>/rapports.
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { CHECKS } from "./checks/registry.ts";
import { evaluate } from "./engine/evaluate.ts";
import type { Evaluation } from "./engine/types.ts";
import { canonicalize } from "./evidence/canonical.ts";
import { readSet } from "./evidence/store.ts";
import { loadMapping, loadReferential } from "./referential/load.ts";
import { renderReport } from "./report/markdown.ts";

export type ReplayResult = { evaluation: Evaluation; fichiers: { evaluation: string; rapport: string }; avertissements: string[] };

const toolVersion = (): string => JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;

const statOrNull = (path: string) => {
  try {
    return statSync(path, { bigint: true });
  } catch {
    return null;
  }
};

// Only the kernel writes into a set. What puts a destination inside it is the directory it is, not how its path is written (case, links, "..").
// So: from the deepest existing ancestor up to the root, links followed, is any of them the set itself (same device and inode)?
function refuseInsideSet(jeu: string, destinations: readonly string[]): void {
  const set = statOrNull(jeu);
  if (set === null) return; // not there: readSet refuses it
  for (const destination of destinations) {
    for (let current = resolve(destination); ; current = dirname(current)) {
      const found = statOrNull(current);
      if (found?.dev === set.dev && found.ino === set.ino) throw new Error("the output directory may not be inside the evidence set");
      if (dirname(current) === current) break;
    }
  }
}

export function replay(options: { jeu: string; sortie: string; date?: string }): ReplayResult {
  const evaluations = join(options.sortie, "evaluations");
  const rapports = join(options.sortie, "rapports");
  refuseInsideSet(options.jeu, [evaluations, rapports]);
  const { jeu, avertissements } = readSet(options.jeu);
  const referentiel = loadReferential();
  const mapping = loadMapping();
  const evaluation = evaluate({ jeu, referentiel, mapping, checks: CHECKS, outil: toolVersion(), date_evaluation: options.date });
  // Both texts are built before anything is written: an error of either leaves no file.
  const rapport = renderReport(evaluation, jeu, referentiel, mapping);
  const name = evaluation.id.slice("sha256:".length);
  const fichiers = { evaluation: join(evaluations, `${name}.json`), rapport: join(rapports, `${name}.md`) };
  mkdirSync(evaluations, { recursive: true });
  mkdirSync(rapports, { recursive: true });
  writeFileSync(fichiers.evaluation, canonicalize(evaluation));
  writeFileSync(fichiers.rapport, rapport);
  return { evaluation, fichiers, avertissements };
}
