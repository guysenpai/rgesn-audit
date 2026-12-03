// Hand-made evidence sets for tests: the records the kernel would write, without the disk. Imported by tests only.
import type { Check } from "../checks/registry.ts";
import { contentId, hashOf, rootOf } from "../evidence/canonical.ts";
import type { Id } from "../evidence/canonical.ts";
import { REFERENCE_PROFILE, SCHEMA, vouchesFor, WARM_PROFILE } from "../evidence/records.ts";
import type { Context, Coord, Evidence, EvidenceSet, Index, Plan, Releve, Scope } from "../evidence/records.ts";
import { evidenceType, placementOfReleve } from "../evidence/types.ts";
import type { Criterion, Priority, Requirement } from "../referential/types.ts";

export type CellRef = { profil?: string; parcours: string; etape: string; iteration?: number }; // defaults: "chromium-froid", 1
export type SetSpec = { iterations?: number; profils?: string[]; hotes_controles?: string[]; debut?: string;
  parcours?: { id: string; critique: boolean; etapes: string[] }[] };

const REQUEST = { methode: "GET", url: "https://app.test/x", url_jetons: [], type_ressource: "Script", statut: 200, protocole: "h2", type_mime: "text/javascript",
  encodage: "gzip", origine: "reseau", octets_transferes: 100, octets_decodes: 300, entetes: {} };
const ANSWER = { decision: "conforme", justification: "j", par: "p", le: "2026-11-20" };
const CONFIRMATION = { ...ANSWER, proposition: `sha256:${"0".repeat(64)}` };

const withId = <T extends object>(record: T): T & { id: Id } => ({ ...record, id: contentId(record) });

export function makeSet(spec: SetSpec = {}) {
  const iterations = spec.iterations ?? 1;
  const profils = spec.profils ?? [REFERENCE_PROFILE];
  const debut = spec.debut ?? "2026-12-02T10:00:00.000Z";
  const journeys = spec.parcours ?? [{ id: "p", critique: true, etapes: ["a", "b"] }, { id: "q", critique: false, etapes: ["c"] }];
  // Sealed at once: requete() and hote() return finished evidence that a test may hand straight to a check.
  const plan = withId<Omit<Plan, "id">>({
    schema: SCHEMA, iterations,
    profils: profils.map((nom) => ({ nom, navigateur: "chromium", session: nom === WARM_PROFILE ? "chaude" : "froide" })),
    parcours: journeys.map((journey) => ({
      id: journey.id, critique: journey.critique, etapes: journey.etapes.map((id) => ({ id, definition: hashOf(`${journey.id}/${id}`) })),
    })),
  });
  const context = withId<Omit<Context, "id">>({
    schema: SCHEMA, plan: plan.id, debut, ancrage: { commit: null }, outil: "test", collecteurs: { reseau: 1, hote: 1, declaration: 1 },
    navigateur: { nom: "chromium", version: "test" }, environnement: { plateforme: "test", arch: "test", node: "test" },
    configuration: { hotes_controles: spec.hotes_controles ?? ["app.test"], canaris: 0 },
  });
  // By content, like the kernel: the same content twice is one record. A relevé gets its count when the set is built.
  const preuves = new Map<Id, Evidence>();
  const releves = new Map<string, Omit<Releve, "id" | "preuves">>();
  const seqs = new Map<string, number>();
  const nextSeq = (...key: unknown[]) => {
    const name = JSON.stringify(key);
    const seq = (seqs.get(name) ?? 0) + 1;
    seqs.set(name, seq);
    return seq;
  };

  function add(type: string, coord: Coord, perimetre: Scope, charge: Record<string, unknown>, validite?: { expire_le: string }): Evidence {
    const { provenance, collecteur, version, diffusion } = evidenceType(type);
    const evidence = withId<Omit<Evidence, "id">>({
      schema: SCHEMA, type, provenance, contexte: context.id, coord, perimetre, methode: { collecteur, version }, observe_le: debut,
      ...(validite && { validite }), diffusion, charge,
    });
    preuves.set(evidence.id, evidence);
    return evidence;
  }

  // At the service, the coordinates of the collector's evidence, as the kernel requires: a declaration's are null, a host's are of the measure pass.
  function releve(collecteur: string, statut: Releve["statut"], cell: CellRef | { profil: string } = { profil: REFERENCE_PROFILE }, ignorees = 0): void {
    const where: Pick<Releve, "coord" | "perimetre"> = "parcours" in cell
      ? { coord: { profil: cell.profil ?? REFERENCE_PROFILE, passe: "mesure", iteration: cell.iteration ?? 1 }, perimetre: { niveau: "etape", parcours: cell.parcours, etape: cell.etape } }
      : { coord: placementOfReleve(collecteur, "service") === "declaration" ? { profil: null, passe: null, iteration: null } : { profil: cell.profil, passe: "mesure", iteration: null },
        perimetre: { niveau: "service" } };
    const draft: Omit<Releve, "id" | "preuves"> = { schema: SCHEMA, contexte: context.id, collecteur, version: 1, ...where, statut, ignorees };
    releves.set(JSON.stringify(draft), draft);
  }

  return {
    requete(cell: CellRef, charge: Record<string, unknown> = {}): Evidence {
      const profil = cell.profil ?? REFERENCE_PROFILE, iteration = cell.iteration ?? 1;
      const full = { ...REQUEST, ...charge };
      return add("reseau.requete", { profil, passe: "mesure", iteration, seq: nextSeq(profil, cell.parcours, cell.etape, iteration) },
        { niveau: "ressource", parcours: cell.parcours, etape: cell.etape, ressource: `${full.methode} ${full.url}` }, full);
    },
    hote(type: "hote.dns" | "hote.tls", charge: Record<string, unknown>, profil = REFERENCE_PROFILE): Evidence {
      return add(type, { profil, passe: "mesure", iteration: null, seq: nextSeq(profil) }, { niveau: "service" }, charge);
    },
    declaration(type: "declaration.reponse" | "declaration.confirmation", charge: Record<string, unknown>, expire_le: string): Evidence {
      const defaults = type === "declaration.reponse" ? ANSWER : CONFIRMATION;
      return add(type, { profil: null, passe: null, iteration: null, seq: nextSeq(null) }, { niveau: "service" }, { ...defaults, ...charge }, { expire_le });
    },
    releve,
    relevesOk(): void {
      for (const profil of profils) {
        for (const journey of journeys) {
          for (const etape of journey.etapes) for (let iteration = 1; iteration <= iterations; iteration++) releve("reseau", "ok", { profil, parcours: journey.id, etape, iteration });
        }
        releve("hote", "ok", { profil });
      }
    },
    build(): EvidenceSet {
      // The counts the kernel checks at close: what the relevé vouches for when ok, none otherwise.
      const sealed = [...releves.values()].map((draft) =>
        withId<Omit<Releve, "id">>({ ...draft, preuves: draft.statut === "ok" ? [...preuves.values()].filter((evidence) => vouchesFor(draft, evidence)).length : 0 }));
      const index: Index = {
        schema: SCHEMA, plan: plan.id, contextes: [context.id],
        racines: { releves: rootOf(sealed.map(({ id }) => id)), preuves: rootOf([...preuves.keys()]), preuves_internes: rootOf([]) },
      };
      return { id: hashOf(index), plan, contextes: [context], releves: sealed, preuves: [...preuves.values()] };
    },
  };
}

export function requirement(id: string, overrides: Partial<Requirement> = {}): Requirement {
  return { id, citations: [{ section: "moyen_de_test", texte: "x" }], portee: [], nature: "declaration", maille: "service", publication: false, seuils: [], checks: [], ...overrides };
}

export function criterion(id: string, priorite: Priority, applicable_a_tous: boolean): Criterion {
  return {
    id, famille: Number.parseInt(id, 10), intitule: "x", priorite, difficulte: "Faible", cible: "x", applicable_a_tous, metiers: [],
    sections: { objectif: [], mise_en_oeuvre: [], moyen_de_test: [], pour_aller_plus_loin: [] }, note_7: false, pages: [1, 1],
  };
}

const resourceOf = (evidence: Evidence) => (evidence.perimetre.niveau === "ressource" ? evidence.perimetre.ressource : null);

/** sans_objet without evidence, non_conforme on a statut 500, a proposed conforme on a statut 202, otherwise conforme. */
export const stubCheck: Check = {
  id: "stub@1", provenance: "mesure", reads: ["reseau.requete"], readsForRemediation: [], motifs: ["ko", "a_verifier"], canEstablishConforme: true,
  run({ preuves }) {
    const ids = preuves.map((evidence) => evidence.id);
    if (preuves.length === 0) return { issue: "sans_objet", force: "etabli", preuves: ids, motifs: [] };
    const failing = preuves.filter((evidence) => evidence.charge.statut === 500);
    if (failing.length > 0) return { issue: "non_conforme", force: "etabli", preuves: ids, motifs: failing.map((evidence) => ({ code: "ko", sujet: resourceOf(evidence) })) };
    if (preuves.some((evidence) => evidence.charge.statut === 202)) return { issue: "conforme", force: "propose", preuves: ids, motifs: [{ code: "a_verifier", sujet: null }] };
    return { issue: "conforme", force: "etabli", preuves: ids, motifs: [] };
  },
};
