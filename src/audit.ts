// `constat auditer`: reads the description of an audit, checks its declarations, collects the evidence set, then evaluates it as `rejouer` would.
import { collect } from "./collect/runner.ts";
import { parseDeclarations } from "./declaration/yaml.ts";
import { loadConfig } from "./journey/config.ts";
import { loadMapping } from "./referential/load.ts";
import { type ReplayResult, replay, toolVersion } from "./replay.ts";

/** Returns what `replay` returns, and `jeu`, the directory of the set it wrote. */
export async function audit(options: { config: string; sortie: string }): Promise<ReplayResult & { jeu: string }> {
  const { config, yaml } = await loadConfig(options.config);
  const { preuves, erreurs } = yaml === null ? { preuves: [], erreurs: [] } : parseDeclarations(yaml, loadMapping());
  // Before the browser starts: a fault of the declarations would otherwise be found after the whole collection.
  if (erreurs.length > 0) throw new Error(erreurs.join("\n"));
  const { directory } = await collect(config, { sortie: options.sortie, outil: toolVersion(), declarations: preuves });
  return { ...replay({ jeu: directory, sortie: options.sortie }), jeu: directory };
}
