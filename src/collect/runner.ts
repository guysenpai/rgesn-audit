// The runner: plays the journeys of an audit in Chromium, cold then warm, and hands what the collectors observe to the kernel, which
// alone writes the set. The text of an error goes to the console, never into the set: it may hold personal data (T19).
import { existsSync } from "node:fs";
import { type Browser, type Page, chromium } from "playwright";
import { hashOf } from "../evidence/canonical.ts";
import type { Id } from "../evidence/canonical.ts";
import { openSet } from "../evidence/kernel.ts";
import type { SetWriter } from "../evidence/kernel.ts";
import { REFERENCE_PROFILE, WARM_PROFILE } from "../evidence/records.ts";
import type { Plan, RawEvidence } from "../evidence/records.ts";
import { EVIDENCE_TYPES, EvidenceRefused, reseauRequete } from "../evidence/types.ts";
import type { AuditConfig, Journey, Step } from "../journey/config.ts";
import { type HostEvidence, probeHosts } from "./hosts.ts";
import { type NetworkRecorder, attachNetwork } from "./network.ts";
import { within } from "./within.ts";

export type CollectOptions = {
  sortie: string;                 // the .rgesn-audit directory
  outil: string;                  // version of the tool
  declarations?: RawEvidence[];   // from parseDeclarations
  stepTimeoutMs?: number;         // default 60000
  quietMs?: number; capMs?: number; // passed to attachNetwork
  probe?: (urls: readonly string[]) => Promise<HostEvidence[]>; // default probeHosts
  now?: () => Date;               // default: the real clock; gives the context's debut, and the kernel its observe_le
};

// Each collector at the version of its evidence types, as the kernel requires of the context; a collector of no type is none.
const COLLECTORS: Record<string, number> = Object.fromEntries(Object.values(EVIDENCE_TYPES).map(({ collecteur, version }) => [collecteur, version]));
const versionOf = (collecteur: "declaration" | "hote" | "reseau"): number => COLLECTORS[collecteur]!;
const PROFILES: Plan["profils"] = [
  { nom: REFERENCE_PROFILE, navigateur: "chromium", session: "froide" },
  { nom: WARM_PROFILE, navigateur: "chromium", session: "chaude" },
];

export function assertBrowserInstalled(executable = chromium.executablePath()): void {
  if (!existsSync(executable)) throw new Error('Chromium is not installed: run "npx playwright install chromium"');
}

const COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

/** The commit the run is anchored to (T23): GITHUB_SHA, or null. It comes from outside into a hashed record, so anything but a full hash is refused, unquoted. */
export function commitOf(env: Record<string, string | undefined>): string | null {
  const sha = env.GITHUB_SHA;
  if (sha === undefined || sha === "") return null;
  if (!COMMIT.test(sha)) throw new Error("GITHUB_SHA: expected 40 or 64 lowercase hexadecimal characters");
  return sha;
}

/**
 * Whether the kernel refused the request itself, one of the fields of its type (an exotic method, say): the step counts it in ignorees.
 * A refusal of the type, the scope, the coordinates or the expiry is of the envelope the runner builds, a defect of the tool; so is a
 * charge key the type does not declare, which only the recorder could have added.
 */
export function isRefusedRequest(error: unknown): boolean {
  return error instanceof EvidenceRefused && error.type === reseauRequete.type && Object.hasOwn(reseauRequete.champs, error.field);
}

/** The console gets one line per failure. */
const firstLine = (error: unknown) => (error instanceof Error ? error.message : String(error)).split("\n")[0] ?? "";

// halt throws what was thrown outside any promise during the run, if anything was: the run ends at the next step.
type Settings = { writer: SetWriter; stepTimeoutMs: number; quietMs?: number; capMs?: number; halt: () => void };

/** Plays a journey in a new context and records each step; returns the URLs of the requests the kernel accepted. */
async function playJourney(browser: Browser, journey: Journey, profile: Plan["profils"][number], iteration: number, settings: Settings): Promise<string[]> {
  const { writer, stepTimeoutMs } = settings;
  const coord = { profil: profile.nom, passe: "mesure" as const, iteration };
  const scope = (step: Step) => ({ niveau: "etape" as const, parcours: journey.id, etape: step.id });
  const play = (step: Step, page: Page) => within(stepTimeoutMs, step.run(page));
  // The step at `from` failed and those after it are not played (T19). The console says which step failed, and in which pass.
  const fail = (from: number, failed: Step, error: unknown, pass = "") => {
    console.error(`step ${journey.id}/${failed.id} (${profile.nom}, iteration ${iteration}${pass}) failed: ${firstLine(error)}`);
    journey.etapes.slice(from).forEach((step, rank) => writer.record({
      collecteur: "reseau", version: versionOf("reseau"), coord, perimetre: scope(step), statut: rank === 0 ? "echec" : "ignore", preuves: 0, ignorees: 0,
    }));
  };
  const context = await browser.newContext();
  try {
    let page: Page, recorder: NetworkRecorder;
    let played = journey.etapes[0]!; // the last step the warm-up pass played, which the console names if the pass fails
    try {
      const network = { quietMs: settings.quietMs, capMs: settings.capMs };
      if (profile.session === "chaude") {
        // T16: a first visit fills the cache of the context, unrecorded; the visit that is recorded comes back on a new page.
        // Each step waits for the network as a recorded one does, so what a page asks for after its step returned is cached too.
        const first = await context.newPage();
        const warmUp = await attachNetwork(first, network);
        for (const step of journey.etapes) {
          played = step;
          warmUp.startStep();
          await play(step, first);
          await warmUp.stopStep(); // what it recorded is discarded
          settings.halt();
        }
        await first.close();
      }
      page = await context.newPage();
      recorder = await attachNetwork(page, network);
    } catch (error) {
      settings.halt();
      // In the warm profile, what the steps of the first pass did can break what follows them (a step that closes its context, say).
      if (profile.session !== "chaude") throw error;
      fail(0, played, error, ", warm-up pass");
      return [];
    }
    const urls: string[] = [];
    for (const [index, step] of journey.etapes.entries()) {
      recorder.startStep();
      try {
        await play(step, page);
      } catch (error) {
        settings.halt();
        fail(index, step, error);
        break;
      }
      // The evidence of a step is handed over once it succeeded: a relevé echec vouches for none.
      const { requetes, ignorees } = await recorder.stopStep();
      settings.halt();
      let preuves = 0;
      for (const charge of requetes) {
        try {
          writer.emit({ type: "reseau.requete", charge, perimetre: scope(step), coord: { ...coord, seq: preuves + 1 } });
        } catch (error) {
          if (isRefusedRequest(error)) continue; // a request outside its type (an exotic method, say) is counted, not recorded
          throw error;
        }
        preuves += 1;
        urls.push(String(charge.url));
      }
      writer.record({ collecteur: "reseau", version: versionOf("reseau"), coord, perimetre: scope(step), statut: "ok", preuves, ignorees: ignorees + requetes.length - preuves });
    }
    return urls;
  } finally {
    await context.close();
  }
}

/** Probes the hosts of the requests of a profile, measured once, outside the iterations. */
async function probeProfile(writer: SetWriter, profil: string, urls: readonly string[], probe: NonNullable<CollectOptions["probe"]>) {
  const coord = { profil, passe: "mesure" as const, iteration: null };
  const record = (statut: "ok" | "echec", preuves: number) =>
    writer.record({ collecteur: "hote", version: versionOf("hote"), coord, perimetre: { niveau: "service" }, statut, preuves, ignorees: 0 });
  let evidence: HostEvidence[];
  try {
    evidence = await probe(urls);
  } catch (error) {
    console.error(`host probe (${profil}) failed: ${firstLine(error)}`);
    return record("echec", 0);
  }
  evidence.forEach(({ type, charge }, rank) => writer.emit({ type, charge, perimetre: { niveau: "service" }, coord: { ...coord, seq: rank + 1 } }));
  return record("ok", evidence.length);
}

export async function collect(config: AuditConfig, options: CollectOptions): Promise<{ id: Id; directory: string }> {
  assertBrowserInstalled();
  const commit = commitOf(process.env);
  // While the run lasts, a rejection nobody handles is almost always a promise a step left behind (a waitForResponse, a floating
  // waitFor), rejected when its context closed. Without a listener it would end the process and leave the working set on disk.
  // The listener hears every rejection of the process, so its line does not claim where the promise came from.
  const leftover = (reason: unknown) => console.error(`unhandled promise rejection during the collection: ${firstLine(reason)}`);
  // An exception thrown outside any promise (by a page's event handler, say) would end the process and leave the working set unchecked
  // on disk. The first one ends the run instead: the set is removed, the browser closed, and collect rejects with it.
  let thrown: { error: unknown } | undefined;
  const uncaught = (error: unknown) => { thrown ??= { error }; };
  process.on("unhandledRejection", leftover);
  process.on("uncaughtException", uncaught);
  try {
    return await collectInto(config, options, commit, () => { if (thrown !== undefined) throw thrown.error; });
  } finally {
    process.off("unhandledRejection", leftover);
    process.off("uncaughtException", uncaught);
  }
}

async function collectInto(config: AuditConfig, options: CollectOptions, commit: string | null, halt: () => void): Promise<{ id: Id; directory: string }> {
  const canaris = config.canaris ?? [];
  const iterations = config.iterations ?? 1; // defineAudit fills no default
  const now = options.now ?? (() => new Date());
  const writer = openSet({ directory: options.sortie, canaries: canaris, now });
  try {
    writer.writePlan({
      profils: PROFILES, iterations,
      parcours: config.parcours.map((journey) => ({
        id: journey.id, critique: journey.critique, etapes: journey.etapes.map((step) => ({ id: step.id, definition: hashOf(step.run.toString()) })),
      })),
    });
    const browser = await chromium.launch();
    try {
      writer.writeContext({
        debut: now().toISOString(), ancrage: { commit }, outil: options.outil, collecteurs: COLLECTORS,
        navigateur: { nom: "chromium", version: browser.version() },
        environnement: { plateforme: process.platform, arch: process.arch, node: process.versions.node },
        configuration: { hotes_controles: config.hotes_controles ?? [new URL(config.url).hostname], canaris: canaris.length },
      });
      const settings: Settings = { writer, stepTimeoutMs: options.stepTimeoutMs ?? 60_000, quietMs: options.quietMs, capMs: options.capMs, halt };
      for (const profile of PROFILES) {
        const urls: string[] = [];
        for (let iteration = 1; iteration <= iterations; iteration += 1) {
          for (const journey of config.parcours) urls.push(...await playJourney(browser, journey, profile, iteration, settings));
        }
        await probeProfile(writer, profile.nom, urls, options.probe ?? probeHosts);
      }
      const declarations = options.declarations ?? [];
      for (const declaration of declarations) writer.emit(declaration);
      writer.record({ collecteur: "declaration", version: versionOf("declaration"), coord: { profil: null, passe: null, iteration: null }, perimetre: { niveau: "service" },
        statut: "ok", preuves: declarations.length, ignorees: 0 });
    } finally {
      await browser.close(); // before close(): a canary leak ends the run with the browser already shut
    }
    halt();
    return writer.close();
  } catch (error) {
    // A removal that fails must not hide why the run failed: it becomes the cause, as in the kernel's own close.
    try {
      writer.abort();
    } catch (removal) {
      if (error instanceof Error) error.cause = removal;
    }
    throw error;
  }
}
