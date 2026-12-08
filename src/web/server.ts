// The server of `rgesn-audit ouvrir`: the page, and the audits it asks for, on 127.0.0.1 only. It runs an audit on request,
// so it answers only its own page: the Host, the Origin and the content type of a request are checked before anything else.
import { ok } from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { audit, tookPlace } from "../audit.ts";
import { ofType } from "../checks/network.ts";
import type { Evaluation } from "../engine/types.ts";
import { compareText, hexOf } from "../evidence/canonical.ts";
import { type EvidenceSet, REFERENCE_PROFILE } from "../evidence/records.ts";
import { readSet } from "../evidence/store.ts";
import { reseauRequete } from "../evidence/types.ts";
import { isHttpUrl } from "../journey/config.ts";
import { loadReferential } from "../referential/load.ts";
import { stateLabel } from "../report/markdown.ts";
import { reportHtml } from "./html.ts";
import { PAGE, SCRIPT, STYLE } from "./page.ts";

const SECURITY_HEADERS = { "content-security-policy": "default-src 'self'; frame-ancestors 'none'", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };
const JSON_TYPE = "application/json; charset=utf-8";
const ASSETS = new Map([
  ["/", { type: "text/html; charset=utf-8", body: PAGE }],
  ["/app.css", { type: "text/css; charset=utf-8", body: STYLE }],
  ["/app.js", { type: "text/javascript; charset=utf-8", body: SCRIPT }],
]);
const MAX_BODY = 4096; // an address, in a JSON object
const AUDIT_PATH = /^\/audits\/([0-9a-f]{64})$/; // the name of an evaluation's files: nothing else reaches the disk

/** What the page shows of an audit; what comes from its set (start, address, hosts, whether it took place) is null when the set is no longer there. */
type Summary = {
  id: string; date: string; debut: string | null; adresse: string | null; hotes: string[] | null; a_eu_lieu: boolean | null;
  criteres: { id: string; titre: string; etat: string }[];
};

function send(response: ServerResponse, status: number, type: string, body: string): void {
  response.writeHead(status, { ...SECURITY_HEADERS, "content-type": type }).end(body);
}
const answer = (response: ServerResponse, value: unknown) => send(response, 200, JSON_TYPE, JSON.stringify(value));
const refuse = (response: ServerResponse, status: number, erreur: string) => send(response, status, JSON_TYPE, JSON.stringify({ erreur }));

// Read to the end, so that the answer reaches the client, but kept only up to the limit.
async function readBody(request: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= MAX_BODY) chunks.push(chunk);
  }
  return size > MAX_BODY ? null : Buffer.concat(chunks).toString("utf8");
}

/** The page audited: the masked address of the first document the cold profile loaded in the first step, as the set holds it; null if it holds none. */
function addressOf({ plan, preuves }: EvidenceSet): string | null {
  const journey = plan.parcours[0];
  const step = journey?.etapes[0];
  const [first] = ofType(preuves, reseauRequete.type)
    .filter(({ coord, perimetre, charge }) => coord.profil === REFERENCE_PROFILE && perimetre.niveau === "ressource" && perimetre.parcours === journey?.id
      && perimetre.etape === step?.id && charge.type_ressource === "Document")
    .sort((a, b) => (a.coord.iteration ?? 0) - (b.coord.iteration ?? 0) || a.coord.seq - b.coord.seq);
  return typeof first?.charge.url === "string" ? first.charge.url : null;
}

function fail(message: string): never {
  throw new Error(message);
}

function urlOf(body: string): string | null {
  try {
    const { url } = JSON.parse(body) as { url?: unknown };
    return isHttpUrl(url) ? url : null;
  } catch {
    return null;
  }
}

export async function startWeb({ sortie, port }: { sortie: string; port: number }): Promise<{ url: string; close(): Promise<void> }> {
  const titles = new Map(loadReferential().criteres.map(({ id, intitule }) => [id, intitule]));
  // As in the report: a criterion missing from the referential is an error, never a blank.
  const titleOf = (id: string): string => titles.get(id) ?? fail(`criterion ${id} is not in the referential`);
  const evaluations = join(sortie, "evaluations");
  let running = false;
  let hosts: string[] = []; // known once the server listens: the port may be 0

  // shortcut: each summary reads its whole set (every id checked) for its hosts; if hundreds of audits make the list slow, keep the hosts beside the evaluation.
  function summaryOf(id: string): Summary {
    const evaluation = JSON.parse(readFileSync(join(evaluations, `${id}.json`), "utf8")) as Evaluation;
    const set = join(sortie, "jeux", hexOf(evaluation.entrees.jeu));
    const jeu = existsSync(set) ? readSet(set).jeu : null;
    return {
      id, date: evaluation.entrees.date_evaluation,
      debut: jeu?.contextes[0]?.debut ?? null,
      adresse: jeu === null ? null : addressOf(jeu),
      hotes: jeu === null ? null : jeu.contextes.flatMap(({ configuration }) => configuration.hotes_controles),
      a_eu_lieu: jeu === null ? null : tookPlace(jeu),
      criteres: evaluation.criteres.filter(({ exigences }) => exigences.length > 0).map((criterion) => ({ id: criterion.id, titre: titleOf(criterion.id), etat: stateLabel(criterion) })),
    };
  }
  const auditOf = (id: string) => ({ ...summaryOf(id), html: reportHtml(readFileSync(join(sortie, "rapports", `${id}.md`), "utf8")) });

  // The most recently written evaluation first. Each is read on its own: one that cannot be read is left out, and the console names its file.
  function list(): Summary[] {
    if (!existsSync(evaluations)) return [];
    return readdirSync(evaluations).filter((name) => /^[0-9a-f]{64}\.json$/.test(name)).map((name) => ({ id: name.slice(0, 64), time: statSync(join(evaluations, name)).mtimeMs }))
      .sort((a, b) => b.time - a.time || compareText(a.id, b.id)).flatMap(({ id }) => {
        try {
          return [summaryOf(id)];
        } catch (error) {
          console.error(`${join(evaluations, `${id}.json`)} left out of the list: ${error instanceof Error ? error.message : String(error)}`);
          return [];
        }
      });
  }

  async function run(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const type = (request.headers["content-type"] ?? "").split(";")[0]?.trim().toLowerCase();
    // A page of another origin cannot send this type without a preflight, which is never granted.
    if (type !== "application/json") return refuse(response, 415, "La demande doit être envoyée en JSON (application/json).");
    const body = await readBody(request);
    if (body === null) return refuse(response, 413, "La demande est trop longue : elle ne doit contenir qu'une adresse.");
    const url = urlOf(body);
    if (url === null) return refuse(response, 400, "L'adresse doit être une adresse http ou https complète, par exemple https://votre-site.example.");
    if (running) return refuse(response, 409, "Un audit est déjà en cours : attendez qu'il se termine.");
    running = true;
    try {
      // A failed step says why on the console, as auditer does; the answer says only whether the audit took place.
      const { evaluation } = await audit({ url, sortie });
      answer(response, auditOf(hexOf(evaluation.id)));
    } finally {
      running = false;
    }
  }

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const host = request.headers.host ?? "";
    if (!hosts.includes(host)) return refuse(response, 403, "Ce serveur ne répond qu'à l'adresse que rgesn-audit ouvrir a affichée.");
    const { origin } = request.headers;
    if (origin !== undefined && origin !== `http://${host}`) return refuse(response, 403, "Ce serveur ne répond qu'à sa propre page.");
    const path = (request.url ?? "").split("?")[0] ?? "";
    if (request.method === "POST" && path === "/audits") return run(request, response);
    if (request.method === "GET") {
      const asset = ASSETS.get(path);
      if (asset !== undefined) return send(response, 200, asset.type, asset.body);
      if (path === "/audits") return answer(response, list());
      if (path === "/audits/en-cours") return answer(response, { en_cours: running }); // for a page that finds an audit it did not start
      const id = AUDIT_PATH.exec(path)?.[1];
      if (id !== undefined && existsSync(join(evaluations, `${id}.json`))) return answer(response, auditOf(id));
      if (id !== undefined) return refuse(response, 404, "Cet audit n'existe pas, ou plus.");
    }
    refuse(response, 404, "Cette page n'existe pas.");
  }

  const server = createServer((request, response) => {
    handle(request, response).catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : String(error));
      if (!response.headersSent) refuse(response, 500, "La demande a échoué : le terminal où tourne rgesn-audit ouvrir en donne la raison.");
    });
  });
  await new Promise<void>((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));
  const address = server.address();
  ok(address !== null && typeof address === "object");
  hosts = [`127.0.0.1:${address.port}`, `localhost:${address.port}`];
  return {
    url: `http://127.0.0.1:${address.port}`,
    close() {
      server.closeAllConnections();
      return new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    },
  };
}
