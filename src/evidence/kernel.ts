import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { canonicalize, hashOf, hexOf, ID, rootOf, withId } from "./canonical.ts";
import type { Id } from "./canonical.ts";
import { createTokenizer, findCanaries, holdsLongMarkRun, MAX_MARK_RUN } from "./masking.ts";
import { DATE, FILES, NAME, SCHEMA, vouchesFor } from "./records.ts";
import type { Configuration, Context, Evidence, Index, Plan, RawEvidence, Releve } from "./records.ts";
import { asHost, EVIDENCE_TYPES, EvidenceRefused, evidenceType, placementOf, placementOfReleve, prepare } from "./types.ts";
import type { Placement } from "./types.ts";

export type KernelOptions = { directory: string; canaries?: readonly string[]; now?: () => Date; tokenKey?: Buffer };

export class CanaryLeak extends Error {
  canari: number; fichier: string; ligne: number;
  constructor(canari: number, fichier: string, ligne: number) {
    super(`canary ${canari} found in ${fichier} line ${ligne}`); // the message never holds the canary
    this.name = "CanaryLeak";
    this.canari = canari;
    this.fichier = fichier;
    this.ligne = ligne;
  }
}

export type SetWriter = {
  writePlan(plan: Omit<Plan, "schema" | "id">): Id;
  writeContext(context: Omit<Context, "schema" | "id" | "plan">): Id; // after writePlan
  emit(raw: RawEvidence): Id;                                          // after writeContext
  record(releve: Omit<Releve, "schema" | "id" | "contexte">): Id;
  close(): { id: Id; directory: string };
  abort(): void; // deletes the working directory: a run that fails leaves nothing behind
};

// A shorter canary turns up by chance in a hexadecimal id or in a byte count, and would fail sound audits.
const MIN_CANARY_LENGTH = 8;

/** What is wrong with a canary, as a reason that follows its name ("canary 1 is shorter…"), or undefined. It never holds the canary. */
export function canaryDefect(canary: string): string | undefined {
  if ([...canary].length < MIN_CANARY_LENGTH) return `is shorter than ${MIN_CANARY_LENGTH} characters`;
  // The search normalizes each canary whole: a run longer than real text holds would make it slow (masking.ts).
  if (holdsLongMarkRun(canary)) return `holds a run of more than ${MAX_MARK_RUN} combining marks`;
  return undefined;
}

const STATUSES: readonly Releve["statut"][] = ["ok", "echec", "ignore"];

type Refuse = (field: string, reason: string) => Error;
const refuse: Refuse = (field, reason) => new Error(`${field}: ${reason}`);
const isName = (value: unknown): value is string => typeof value === "string" && NAME.test(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const line = (record: unknown) => `${canonicalize(record)}\n`;

function checkNames(path: string, key: string, items: readonly Record<string, unknown>[]) {
  const seen = new Set<unknown>();
  items.forEach((item, index) => {
    const name = item[key];
    if (!isName(name)) throw refuse(`${path}[${index}].${key}`, "not a valid name");
    if (seen.has(name)) throw refuse(`${path}[${index}].${key}`, "duplicate");
    seen.add(name);
  });
}

function checkPlan(plan: Omit<Plan, "schema" | "id">) {
  checkNames("plan.profils", "nom", plan.profils);
  checkNames("plan.parcours", "id", plan.parcours);
  if (plan.parcours.length === 0) throw refuse("plan.parcours", "no journey");
  plan.parcours.forEach((journey, index) => {
    if (journey.etapes.length === 0) throw refuse(`plan.parcours[${index}].etapes`, "no step");
    checkNames(`plan.parcours[${index}].etapes`, "id", journey.etapes);
    journey.etapes.forEach((etape, rank) => {
      if (typeof etape.definition !== "string" || !ID.test(etape.definition)) throw refuse(`plan.parcours[${index}].etapes[${rank}].definition`, "not a sha256 id");
    });
  });
  // A requirement is conforme only when every critical cell is: without one, none ever is.
  if (!plan.parcours.some((journey) => journey.critique === true)) throw refuse("plan.parcours", "no critical journey, so nothing could be conforme");
  if (!Number.isSafeInteger(plan.iterations) || plan.iterations < 1) throw refuse("plan.iterations", "not an integer of at least 1");
}

// What a collector says about where and when must match the plan: these strings reach the disk through no field class.
function checkScope(plan: Plan, scope: Releve["perimetre"], refuse: Refuse) {
  if (scope.niveau === "service") return;
  if (scope.niveau !== "etape") throw refuse("perimetre.niveau", "not service or etape");
  const journey = plan.parcours.find((candidate) => candidate.id === scope.parcours);
  if (journey === undefined) throw refuse("perimetre.parcours", "not in the plan");
  if (!journey.etapes.some((candidate) => candidate.id === scope.etape)) throw refuse("perimetre.etape", "not in the plan");
}

// A controlled host the checks cannot match judges nothing: each goes through the host class. The canaries are counted, never written.
function checkConfiguration(configuration: Configuration, canaries: number): Configuration {
  const hotes_controles = configuration.hotes_controles.map((value, index) => {
    const host = asHost(value);
    if (host === undefined) throw refuse(`configuration.hotes_controles[${index}]`, "not a host");
    return host;
  });
  if (configuration.canaris !== canaries) throw refuse("configuration.canaris", "not the number of canaries given to the kernel");
  return { hotes_controles, canaris: configuration.canaris };
}

// A collector is named at the version of its evidence types, which is what its relevés must carry. By index: a key the caller wrote is no name to echo.
function checkCollectors(collecteurs: Context["collecteurs"]): Context["collecteurs"] {
  Object.entries(collecteurs).forEach(([name, version], index) => {
    const types = Object.values(EVIDENCE_TYPES).filter((type) => type.collecteur === name);
    if (types.length === 0 || !types.every((type) => type.version === version)) throw refuse(`collecteurs[${index}]`, "not a collector at the version of its evidence types");
  });
  return { ...collecteurs };
}

// An evidence the engine cannot place in a cell would be in the set and judged nowhere: the placement of its type says which coordinates it needs.
function checkCoord(plan: Plan, coord: Releve["coord"], placement: Placement, refuse: Refuse) {
  if (placement === "declaration") {
    for (const field of ["profil", "passe", "iteration"] as const) if (coord[field] !== null) throw refuse(`coord.${field}`, "not null, as a declaration is nowhere in the plan");
    return;
  }
  const isProfile = plan.profils.some((profile) => profile.nom === coord.profil);
  if (!isProfile && !(placement === "service" && coord.profil === null)) throw refuse("coord.profil", placement === "service" ? "not null or in the plan" : "not in the plan");
  if (coord.passe !== "mesure") throw refuse("coord.passe", 'not "mesure"');
  if (placement === "service" && coord.iteration !== null) throw refuse("coord.iteration", "not null, as the service is measured outside the iterations");
  const { iteration } = coord;
  if (placement === "cell" && !(typeof iteration === "number" && Number.isSafeInteger(iteration) && iteration >= 1 && iteration <= plan.iterations)) {
    throw refuse("coord.iteration", "not an integer from 1 to the iterations of the plan");
  }
}

/** Why a relevé does not vouch for what its collector wrote where and when it says, or undefined: a count nobody checks could claim anything. */
function miscount(releve: Releve, written: readonly Evidence[]): Error | undefined {
  const { collecteur, coord, perimetre, statut, preuves } = releve;
  const count = written.filter((evidence) => vouchesFor(releve, evidence)).length;
  const cell = [...(coord.profil === null ? [] : [`profil ${coord.profil}`]), perimetre.niveau === "etape" ? `step ${perimetre.parcours}/${perimetre.etape}` : "service",
    ...(coord.iteration === null ? [] : [`iteration ${coord.iteration}`])].join(", ");
  if (preuves !== count) return new Error(`close: the relevé of ${collecteur} for ${cell} counts ${preuves} evidence, ${count} written`);
  if (statut !== "ok" && preuves !== 0) return new Error(`close: the relevé of ${collecteur} for ${cell} is ${statut} and counts ${preuves} evidence`);
  return undefined;
}

function findLeak(read: (file: string) => string, canaries: readonly string[]): CanaryLeak | undefined {
  if (canaries.length === 0) return undefined;
  // The files hold JSON text, where a quote, a backslash or a control character is written escaped: search both forms.
  const forms = [...canaries, ...canaries.map((canary) => JSON.stringify(canary).slice(1, -1))];
  for (const file of Object.values(FILES)) {
    for (const [index, text] of read(file).split("\n").entries()) {
      const found = findCanaries(text, forms).map((form) => form % canaries.length);
      if (found.length > 0) return new CanaryLeak(Math.min(...found), file, index + 1);
    }
  }
  return undefined;
}

// The working directories of the sets still open, removed if the process exits before they are closed or aborted (an uncaught exception,
// process.exit): an interruption leaves no unchecked records behind. One listener for them all, there only while one is open.
const openDirectories = new Set<string>();
const removeOpen = () => { for (const dir of openDirectories) rmSync(dir, { recursive: true, force: true }); };
function track(dir: string) {
  if (openDirectories.size === 0) process.on("exit", removeOpen);
  openDirectories.add(dir);
}
function untrack(dir: string) {
  openDirectories.delete(dir);
  if (openDirectories.size === 0) process.off("exit", removeOpen);
}

export function openSet(options: KernelOptions): SetWriter {
  const canaries = options.canaries ?? [];
  canaries.forEach((canary, rank) => {
    const defect = canaryDefect(canary);
    if (defect !== undefined) throw new Error(`canary ${rank} ${defect}`);
  });
  const now = options.now ?? (() => new Date());
  const tokenize = createTokenizer(options.tokenKey ?? randomBytes(32));
  const sets = join(options.directory, "jeux");
  const dir = join(sets, `.en-cours-${randomBytes(4).toString("hex")}`);
  mkdirSync(sets, { recursive: true });
  mkdirSync(dir); // not recursive: a name that is already taken must fail, not reuse the files of another run
  track(dir);
  for (const file of [FILES.contextes, FILES.releves, FILES.preuves, FILES.preuves_internes]) writeFileSync(join(dir, file), "");

  let plan: Plan | undefined;
  let context: Context | undefined;
  let ended = false;
  const releves = new Map<string, Releve>(); // by collector, coord and scope
  const written = new Map<Id, Evidence>();

  const end = () => {
    ended = true;
    untrack(dir);
  };

  const alive = (method: string) => {
    if (ended) throw new Error(`${method}: set is closed or aborted`);
  };
  const started = (method: string) => {
    alive(method);
    if (plan === undefined || context === undefined) throw new Error(`${method}: writePlan and writeContext must be called first`);
    return { plan, context };
  };
  const abort = () => {
    end(); // first: a removal that fails must not leave the set usable
    rmSync(dir, { recursive: true, force: true }); // after close the working directory is gone: a closed set is never touched
  };
  // A close that fails ends the set. A removal that fails too must not hide why (a canary leak above all): it becomes the cause.
  const fail = (error: unknown): never => {
    try {
      abort();
    } catch (removal) {
      if (error instanceof Error) error.cause = removal;
    }
    throw error;
  };

  return {
    writePlan(input) {
      alive("writePlan");
      if (plan !== undefined) throw new Error("writePlan: already called");
      checkPlan(input);
      // Built key by key, so that a key the caller slipped in is not written and the kernel holds a copy the caller cannot change.
      const sealed = withId<Omit<Plan, "id">>({
        schema: SCHEMA, iterations: input.iterations,
        profils: input.profils.map((profile) => ({ nom: profile.nom, navigateur: profile.navigateur, session: profile.session })),
        parcours: input.parcours.map((journey) => ({
          id: journey.id, critique: journey.critique,
          etapes: journey.etapes.map((etape) => ({ id: etape.id, definition: etape.definition })),
        })),
      });
      writeFileSync(join(dir, FILES.plan), line(sealed));
      plan = sealed;
      return sealed.id;
    },
    writeContext(input) {
      alive("writeContext");
      if (plan === undefined) throw new Error("writeContext: writePlan must be called first");
      if (context !== undefined) throw new Error("writeContext: already called");
      const sealed = withId<Omit<Context, "id">>({
        schema: SCHEMA, plan: plan.id, debut: input.debut, ancrage: { commit: input.ancrage.commit }, outil: input.outil,
        collecteurs: checkCollectors(input.collecteurs),
        navigateur: input.navigateur === null ? null : { nom: input.navigateur.nom, version: input.navigateur.version },
        environnement: { plateforme: input.environnement.plateforme, arch: input.environnement.arch, node: input.environnement.node },
        configuration: checkConfiguration(input.configuration, canaries.length),
      });
      appendFileSync(join(dir, FILES.contextes), line(sealed));
      context = sealed;
      return sealed.id;
    },
    emit(raw) {
      const state = started("emit");
      const type = evidenceType(raw.type);
      const { perimetre, charge } = prepare(raw, tokenize);
      // A refused evidence says so by its class: the collector may skip it and go on.
      const refused: Refuse = (field, reason) => new EvidenceRefused(type.type, field, `${field}: ${reason}`);
      const placement = placementOf(type);
      checkScope(state.plan, raw.perimetre, refused);
      checkCoord(state.plan, raw.coord, placement, refused);
      if (!isCount(raw.coord.seq)) throw refused("coord.seq", "not a non-negative integer");
      // The engine refuses a declaration without an expiry: such a set must not close.
      if ((placement === "declaration") !== (raw.validite !== undefined)) {
        throw refused("validite", placement === "declaration" ? "missing, which a declaration must carry" : "carried by an evidence that is not a declaration");
      }
      if (raw.validite !== undefined && !(typeof raw.validite?.expire_le === "string" && DATE.test(raw.validite.expire_le))) {
        throw refused("validite.expire_le", "not a date written YYYY-MM-DD");
      }
      // Built key by key: a key that the collector slipped into the envelope must not reach the disk.
      const evidence = withId<Omit<Evidence, "id">>({
        schema: SCHEMA, type: raw.type, provenance: type.provenance, contexte: state.context.id,
        coord: { profil: raw.coord.profil, passe: raw.coord.passe, iteration: raw.coord.iteration, seq: raw.coord.seq },
        perimetre, methode: { collecteur: type.collecteur, version: type.version }, observe_le: now().toISOString(),
        ...(raw.validite && { validite: { expire_le: raw.validite.expire_le } }),
        diffusion: type.diffusion, charge,
      });
      if (!written.has(evidence.id)) {
        appendFileSync(join(dir, FILES.preuves), line(evidence));
        written.set(evidence.id, evidence);
      }
      return evidence.id;
    },
    record(input) {
      const state = started("record");
      if (!isName(input.collecteur)) throw refuse("collecteur", "not a valid name");
      for (const field of ["version", "preuves", "ignorees"] as const) {
        if (!isCount(input[field])) throw refuse(field, "not a non-negative integer");
      }
      if (!STATUSES.includes(input.statut)) throw refuse("statut", "not ok, echec or ignore");
      if (!Object.hasOwn(state.context.collecteurs, input.collecteur) || state.context.collecteurs[input.collecteur] !== input.version) {
        throw refuse("version", "not the version of this collector in the context");
      }
      checkScope(state.plan, input.perimetre, refuse);
      const placement = placementOfReleve(input.collecteur, input.perimetre.niveau);
      if (placement === undefined) throw new EvidenceRefused("releve", "perimetre.niveau", "perimetre.niveau: not where the evidence of this collector sits");
      checkCoord(state.plan, input.coord, placement, refuse);
      const releve = withId<Omit<Releve, "id">>({
        schema: SCHEMA, contexte: state.context.id, collecteur: input.collecteur, version: input.version,
        coord: { profil: input.coord.profil, passe: input.coord.passe, iteration: input.coord.iteration },
        perimetre: input.perimetre.niveau === "service" ? { niveau: "service" } : { niveau: "etape", parcours: input.perimetre.parcours, etape: input.perimetre.etape },
        statut: input.statut, preuves: input.preuves, ignorees: input.ignorees,
      });
      // The same content again is the same relevé; another content for the same collector, coord and scope is a contradiction.
      const key = canonicalize({ collecteur: releve.collecteur, coord: releve.coord, perimetre: releve.perimetre });
      const known = releves.get(key);
      if (known !== undefined) {
        if (known.id === releve.id) return known.id;
        throw new Error("record: a relevé is already recorded for this collector, coord and scope");
      }
      appendFileSync(join(dir, FILES.releves), line(releve));
      releves.set(key, releve);
      return releve.id;
    },
    close() {
      const state = started("close");
      // Whatever fails before the index is written, not only a count or a leak, ends the set: nothing unchecked stays on disk.
      let index: Index, indexLine: string;
      try {
        const evidence = [...written.values()];
        for (const releve of releves.values()) {
          const error = miscount(releve, evidence);
          if (error !== undefined) throw error;
        }
        index = {
          schema: SCHEMA, plan: state.plan.id, contextes: [state.context.id],
          racines: { releves: rootOf([...releves.values()].map(({ id }) => id)), preuves: rootOf([...written.keys()]), preuves_internes: rootOf([]) },
        };
        indexLine = line(index);
        const leak = findLeak((file) => (file === FILES.index ? indexLine : readFileSync(join(dir, file), "utf8")), canaries);
        if (leak !== undefined) throw leak;
      } catch (error) {
        return fail(error);
      }
      // Written once the search is over: an index.json on disk means the set passed it.
      writeFileSync(join(dir, FILES.index), indexLine);
      const id = hashOf(index);
      const directory = join(sets, hexOf(id));
      // The same id is the same content: keep what is there.
      if (existsSync(directory)) rmSync(dir, { recursive: true, force: true });
      else renameSync(dir, directory);
      end();
      return { id, directory };
    },
    abort,
  };
}
