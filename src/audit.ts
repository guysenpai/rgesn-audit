// `rgesn-audit auditer`: reads the description of an audit (a configuration file, or a single page), checks its declarations, collects the evidence set, then evaluates it as `rejouer` would.
import { collect } from "./collect/runner.ts";
import { parseDeclarations } from "./declaration/yaml.ts";
import type { EvidenceSet } from "./evidence/records.ts";
import { readSet } from "./evidence/store.ts";
import { reseauRequete } from "./evidence/types.ts";
import { loadConfig, pageAudit } from "./journey/config.ts";
import { loadMapping } from "./referential/load.ts";
import { type ReplayResult, replay, toolVersion } from "./replay.ts";

/** Whether the audit took place: a step of a critical journey was measured. Without one (the application down, say), no verdict rests on a measure. */
export function tookPlace({ plan, releves }: EvidenceSet): boolean {
  const critical = plan.parcours.filter((journey) => journey.critique).map((journey) => journey.id);
  return releves.some((releve) => releve.collecteur === reseauRequete.collecteur && releve.statut === "ok" && releve.perimetre.niveau === "etape" && critical.includes(releve.perimetre.parcours));
}

/** The audit described in a configuration file, or of the single page at an address: one or the other, never both. */
type AuditSource = { config: string; url?: never } | { url: string; config?: never };

/** Returns what `replay` returns, `jeu`, the directory of the set it wrote, and whether the audit took place. */
export async function audit(options: AuditSource & { sortie: string }): Promise<ReplayResult & { jeu: string; tookPlace: boolean }> {
  const { config, yaml } = options.url === undefined ? await loadConfig(options.config) : pageAudit(options.url);
  const { preuves, erreurs } = yaml === null ? { preuves: [], erreurs: [] } : parseDeclarations(yaml, loadMapping());
  // Before the browser starts: a fault of the declarations would otherwise be found after the whole collection.
  if (erreurs.length > 0) throw new Error(erreurs.join("\n"));
  const { directory } = await collect(config, { sortie: options.sortie, outil: toolVersion(), declarations: preuves,
    stepTimeoutMs: config.delais?.etape_ms, quietMs: config.delais?.calme_ms, capMs: config.delais?.plafond_ms });
  return { ...replay({ jeu: directory, sortie: options.sortie }), jeu: directory, tookPlace: tookPlace(readSet(directory).jeu) };
}
