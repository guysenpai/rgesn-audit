// The witness application: a small HTTP server with known defects, audited by the tests of the collection.
// It starts nothing when imported; witness/start.ts is the entry file.
import { ok } from "node:assert/strict";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { gzipSync } from "node:zlib";

// Fake test data on a reserved domain: the three canaries of the audit.
export const ACCOUNT = { id: "4821300977", email: "camille.martin@temoin.test", nom: "Camille Martin" } as const;

type Answer = { type: string; body: string; cache: string; gzip: boolean; headers?: Record<string, string> };

const ETAG = '"v1"';
const HTML = "text/html; charset=utf-8";
// Plausible repeated lines (rules, functions, list items): real text compresses well, so a gzip body must be smaller than its decoded form.
const lines = (count: number, line: (n: number) => string) => Array.from({ length: count }, (_, index) => line(index + 1)).join("\n");
const FOOTER = `<footer><ul>${lines(8, (n) => `<li class="legal">Information ${n} : cette application de démonstration ne conserve aucune donnée réelle.</li>`)}</ul></footer>`;
const page = (title: string, body: string, scripts: string[]) =>
  `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${title}</title><link rel="icon" href="data:,">` +
  `<link rel="stylesheet" href="/static/app.css">${scripts.map((name) => `<script src="/static/${name}.js" defer></script>`).join("")}</head>` +
  `<body>${body}${FOOTER}</body></html>`;
const CSS = `body { font-family: sans-serif; margin: 2rem; }\n${lines(12, (n) => `.col-${n} { width: ${((n * 100) / 12).toFixed(2)}%; padding: 0 1rem; }`)}\n${lines(8, (n) => `.m-${n} { margin: ${n * 0.25}rem; }`)}`;
const APP_JS = `document.documentElement.classList.add("js");\n${lines(8, (n) => `function show${n}(element) { element.hidden = false; element.dataset.step = "${n}"; }`)}`;
const SUIVI_JS = `window.suivi = location.pathname;\n${lines(8, (n) => `function track${n}(detail) { window.suivi = [location.pathname, "event-${n}", detail].join(" "); }`)}`;

const answers = new Map<string, Answer>([
  ["/", { type: HTML, cache: "no-store", gzip: true, body: page("Accueil", '<h1>Accueil</h1><a href="/liste">Salariés</a>', ["app"]) }],
  ["/liste", { type: HTML, cache: "no-store", gzip: true, body: page("Salariés", `<h1>Salariés</h1><p id="salarie"></p><a href="/fiche/${ACCOUNT.id}">Voir la fiche</a>`, ["app", "liste", "suivi"]) }],
  [`/salaries/${ACCOUNT.id}`, { type: HTML, cache: "no-store", gzip: true, body: page(ACCOUNT.nom, `<h1>${ACCOUNT.nom}</h1>`, ["app"]) }],
  ["/static/app.css", { type: "text/css", cache: "no-cache", gzip: true, headers: { etag: ETAG }, body: CSS }],
  ["/static/app.js", { type: "text/javascript", cache: "max-age=3600", gzip: true, body: APP_JS }],
  // Defect 6.3: a text resource sent without compression.
  ["/static/liste.js", { type: "text/javascript", cache: "max-age=3600", gzip: false, body: `fetch("/api/salaries/${ACCOUNT.id}?email=${encodeURIComponent(ACCOUNT.email)}").then((response) => response.json()).then((salarie) => { document.getElementById("salarie").textContent = salarie.nom; });` }],
  // Defect 6.2: a static resource that is downloaded again on every visit.
  ["/static/suivi.js", { type: "text/javascript", cache: "no-store", gzip: true, body: SUIVI_JS }],
  // Defect 6.3, and the headers to mask.
  [`/api/salaries/${ACCOUNT.id}`, { type: "application/json", cache: "no-store", gzip: false, headers: { "set-cookie": `session=s-${ACCOUNT.id}; HttpOnly`, "x-user-email": ACCOUNT.email }, body: JSON.stringify({ id: ACCOUNT.id, nom: ACCOUNT.nom }) }],
]);

function handle(request: IncomingMessage, response: ServerResponse) {
  const [path = ""] = (request.url ?? "").split("?");
  if (request.method === "GET" && path === "/api/attente") return; // never answers: a request without end, for the collector's test
  if (request.method === "GET" && path === `/fiche/${ACCOUNT.id}`) return void response.writeHead(302, { location: `/salaries/${ACCOUNT.id}`, "content-length": 0 }).end();
  const answer = request.method === "GET" ? answers.get(path) : undefined;
  if (!answer) return void response.writeHead(404, { "content-type": "text/plain" }).end("Not found");
  const headers: Record<string, string> = { "cache-control": answer.cache, ...answer.headers };
  if (headers.etag && request.headers["if-none-match"] === headers.etag) return void response.writeHead(304, headers).end();
  const body = answer.gzip ? gzipSync(answer.body) : Buffer.from(answer.body);
  response.writeHead(200, { ...headers, "content-type": answer.type, ...(answer.gzip && { "content-encoding": "gzip" }), "content-length": body.length }).end(body);
}

export async function startWitness(port = 0): Promise<{ url: string; close(): Promise<void> }> {
  const server = createServer(handle);
  await new Promise<void>((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));
  const address = server.address();
  ok(address && typeof address === "object");
  return {
    url: `http://${address.address}:${address.port}`, // the address the server is bound to, not the one it was asked for
    close() {
      server.closeAllConnections(); // the route that never answers keeps its connection open
      return new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    },
  };
}
