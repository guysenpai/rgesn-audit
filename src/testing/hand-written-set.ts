// A closed set written by hand, as the kernel would write it, with records of the types it is given: what the kernel refuses to emit,
// such as a type of a later version. It has no relevé; imported by tests only.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { canonicalize, contentId, rootOf } from "../evidence/canonical.ts";

/** Writes the files of the set into `directory`, which must exist, and returns it. */
export function writeSetByHand(directory: string, types: string[]): string {
  const sealed = <T extends object>(record: T) => ({ ...record, id: contentId(record) });
  const plan = sealed({ schema: "evidence/v1", profils: [], parcours: [], iterations: 1 });
  const context = sealed({ schema: "evidence/v1", plan: plan.id, debut: "2026-12-02T10:00:00.000Z", ancrage: { commit: null }, outil: "0.1.0", collecteurs: {}, navigateur: null,
    environnement: { plateforme: "test", arch: "test", node: "24" }, configuration: { hotes_controles: [], canaris: 0 } });
  const preuves = types.map((type, seq) => sealed({ schema: "evidence/v1", type, provenance: "mesure", contexte: context.id, coord: { profil: null, passe: null, iteration: null, seq },
    perimetre: { niveau: "service" }, methode: { collecteur: "x", version: 1 }, observe_le: "2026-12-02T10:00:00.000Z", diffusion: "exportable", charge: {} }));
  const index = { schema: "evidence/v1", plan: plan.id, contextes: [context.id], racines: { releves: rootOf([]), preuves: rootOf(preuves.map((evidence) => evidence.id)), preuves_internes: rootOf([]) } };
  const jsonl = (records: object[]) => records.map((record) => canonicalize(record) + "\n").join("");
  writeFileSync(join(directory, "plan.json"), jsonl([plan]));
  writeFileSync(join(directory, "contextes.jsonl"), jsonl([context]));
  writeFileSync(join(directory, "releves.jsonl"), "");
  writeFileSync(join(directory, "preuves.jsonl"), jsonl(preuves));
  writeFileSync(join(directory, "preuves.interne.jsonl"), "");
  writeFileSync(join(directory, "index.json"), jsonl([index]));
  return directory;
}
