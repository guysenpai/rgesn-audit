# Tranche verticale, partie 2 : de l'application au jeu de preuves — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** la commande `rgesn-audit auditer` déroule les parcours d'une application dans Chromium, écrit le jeu de preuves et produit le rapport. Une application témoin aux défauts connus sert de critère d'acceptation, et un jeu de référence versionné garde les résultats.

**Architecture :**
- `witness/` est l'application témoin : un serveur HTTP Node, ses parcours et son `ecoconception.yaml`.
- `src/journey/` décrit un audit : l'URL, les parcours découpés en étapes, les canaris.
- `src/collect/` observe : le réseau par CDP, les hôtes par `dns` et `tls`, et un orchestrateur qui déroule les parcours. Tout ce qui est observé passe par le noyau d'écriture de la partie 1.
- `src/audit.ts` enchaîne la collecte et `replay` de la partie 1. Le moteur, les checks et le rapport ne changent pas.

**Tech Stack :** celle de la partie 1, plus `playwright` (dépendance d'exécution) et le Chromium qu'il installe.

**Spec :** `docs/adr/000-perimetre-et-principes.md`, `docs/adr/001-modele-de-preuves.md`, `docs/adr/002-referentiel-en-donnees.md`, et les « Décisions de la tranche » de `docs/superpowers/plans/2026-12-02-tranche-verticale-1-moteur.md`, que la section ci-dessous complète. Ce plan s'exécute après la partie 1.

## Décisions de la tranche (suite)

Provisoires, comme celles de la partie 1 : les sujets 3 et 8 les reprendront.

| N° | Décision | Raison |
|---|---|---|
| T16 | Profil chaud : dans un contexte neuf, le parcours est déroulé une fois sans enregistrement, la page est fermée, puis le parcours est rejoué et enregistré sur une nouvelle page du même contexte. | C'est ce que la fiche 6.2 appelle « accéder à plusieurs reprises au service ». Faits 1 et 2 ci-dessous. |
| T17 | Une requête appartient à l'étape pendant laquelle elle a commencé. Une étape se termine quand sa fonction a rendu la main, qu'aucune requête de l'étape n'est en cours et que le réseau est calme depuis 500 ms, avec un plafond de 10 s. Une requête encore en cours, ou en échec, est comptée dans `ignorees` et ne donne pas de preuve. | ADR-000 D8 : mesures par étape. Les deux durées sont des réglages du collecteur, pas des seuils de check. |
| T18 | Chaque saut d'une redirection est une requête à part. | `https@1` doit voir un premier saut en HTTP. |
| T19 | Une étape en échec donne un relevé `echec` sans preuve ; les étapes suivantes du parcours ont un relevé `ignore`. Le texte de l'erreur va sur la console, jamais dans le jeu. | ADR-001 D1. Un message d'erreur peut contenir une donnée personnelle. |
| T20 | Hôtes : un littéral IP n'est pas cherché dans le DNS ; pour un nom, on compte ses enregistrements A et AAAA (`resolve4`, `resolve6`). Un nom sans aucune adresse dans le DNS fait échouer le relevé. La sonde TLS lit la version négociée, ne vérifie pas le certificat et n'envoie aucune donnée. | ADR-002 D4, exemple 1. Un hôte connu du seul fichier `hosts` ne doit pas passer pour « IPv4 seulement ». |
| T21 | Aucune option pour ignorer les erreurs de certificat. L'application témoin est servie en HTTP. | Fait 6 : sans certificat valide, le cache disque est coupé et 6.2 serait non conforme à tort. |
| T22 | Le collecteur n'utilise jamais `page.route`. | Fait 5 : l'interception coupe le cache HTTP. |
| T23 | `ancrage.commit` vaut la variable `GITHUB_SHA`, sinon `null`. | L'ancrage complet relève du sujet 8. |
| T24 | Un jeu capturé sur l'application témoin est versionné avec son évaluation attendue. L'évaluation attendue ne se réécrit que si une version a changé : celle d'un check, `mapping_rev` ou celle de l'outil. | ADR-000 D19 : un résultat ne change pas sans changement de version. |

## Faits vérifiés

Vérifiés le 2026-12-02 par des essais jetables, hors du dépôt : Chromium 147 (headless shell), playwright-core 1.65.2, Node 24.15.0, macOS arm64. Ce plan installe la version courante de `playwright`, donc un Chromium plus récent, et la CI tourne sous Linux : les tests de la Task 3 vérifient de nouveau les faits 1 à 4 et 9. Si l'un d'eux ne tient plus, corriger le tableau de correspondance de la Task 3, pas les tests des checks.

1. Ressource relue dans le cache lors d'un second `goto` dans la même page : événement `Network.requestServedFromCache`, `response.fromDiskCache` à `false`, `loadingFinished.encodedDataLength` à 0. `response.encodedDataLength` n'est pas nul dans ce cas : il n'est pas fiable.
2. Ressource relue dans le cache sur une nouvelle page du même contexte : `response.fromDiskCache` à `true`, pas d'événement `requestServedFromCache`, `loadingFinished.encodedDataLength` à 0. Une réponse de `fetch()` mise en cache se comporte de même.
3. Revalidation : `Network.responseReceivedExtraInfo.statusCode` vaut 304. `responseReceived.response.status` vaut 304 dans la même page, mais 200 sur une nouvelle page. Le statut réel est donc `extraInfo.statusCode`, à défaut `response.status`.
4. Octets transférés : `loadingFinished.encodedDataLength`, en-têtes compris. Octets décodés : somme des `Network.dataReceived.dataLength`, encore renseignée pour une ressource relue dans le cache.
5. `page.route` coupe le cache HTTP : au second accès, tout est téléchargé de nouveau.
6. Derrière un certificat auto-signé accepté par `ignoreHTTPSErrors`, le cache disque ne sert pas : sur une nouvelle page, tout est téléchargé de nouveau.
7. `dns.promises.resolve4("localhost")` rend `["127.0.0.1"]` et `resolve6("localhost")` échoue avec `ENODATA` sur cette machine ; ce n'est pas garanti ailleurs. L'application témoin est donc auditée par son adresse `127.0.0.1`.
8. `tls.connect` puis `getProtocol()` rend `"TLSv1.2"` face à un serveur limité à TLS 1.2 et `"TLSv1.3"` sinon. Un port fermé donne `ECONNREFUSED`.
9. Une requête qui ne reçoit jamais de réponse n'émet que `requestWillBeSent`. Une réponse 404 est signalée comme les autres. Une URL `data:` n'émet aucun événement `Network`. Les noms d'en-têtes arrivent avec leur casse d'origine.

Non vérifié : les événements d'une redirection (`requestWillBeSent.redirectResponse`, documenté par le protocole CDP). Le test de la Task 3 le fixe.

## Hors de ce plan

- Passe de diagnostic, source maps, couverture JavaScript, nœuds DOM, temps CPU (sujet 3).
- Profil sans IPv4 : `3.3/ipv6` reste au mieux `a_confirmer`.
- Iframes, workers, service workers, WebSocket : seule la cible principale de la page est observée.
- Authentification des parcours, état de session fourni (`storageState`), autres navigateurs que Chromium.
- Image Docker de référence, bridage CPU et réseau (ADR-000, Points ouverts).
- Paquet npm publié : `rgesn-audit.config.ts` importe le SDK par un chemin relatif.
- Gate CI et code de sortie selon les verdicts (sujet 7).
- Fusion de jeux, plusieurs contextes (sujet 8).

## Global Constraints

Celles de la partie 1 restent valables. S'y ajoutent :

- **Dépendances.** `playwright` est la seule nouvelle dépendance d'exécution. Chromium s'installe avec `npx playwright install chromium` (environ 150 Mo, téléchargés une fois).
- **Point d'écriture unique.** Les collecteurs ne touchent pas au disque : ils remettent des valeurs brutes au noyau (`openSet`, `emit`, `record`), qui masque puis écrit.
- **Rien de brut hors du noyau.** Ni URL brute, ni en-tête, ni texte d'erreur dans un fichier. La console reçoit une ligne par étape en échec.
- **Pas d'interception.** Ni `page.route`, ni `ignoreHTTPSErrors`, ni modification des requêtes.
- **Tests avec navigateur.** Ils sont ignorés quand Chromium n'est pas installé, et échouent dans ce cas si `RGESN_AUDIT_REQUIRE_BROWSER=1`, ce que fait la CI. Ils comparent des verdicts, des motifs et des lignes de preuve, jamais des identifiants.
- **Application témoin.** Elle écoute sur `127.0.0.1` uniquement, en HTTP. Ses trois canaris sont l'identifiant, l'adresse et le nom du compte de test.

## Review Focus

- **Une étape qui lève une erreur ou ne rend jamais la main** (bouton absent, application arrêtée). Attendu : relevé `echec`, critères en `erreur`, jamais `conforme`, et le texte de l'erreur absent du jeu. Test : Task 5.
- **Un `ecoconception.yaml` fautif**. Attendu : l'audit s'arrête avant de lancer le navigateur, en nommant l'entrée. Test : Task 6.
- **Une requête qui ne finit jamais** (flux d'événements, sondage long). Attendu : l'étape se termine au plafond, la requête est comptée dans `ignorees`. Test : Task 3.
- **Un hôte que le DNS ne connaît pas** (fichier `hosts`, réseau interne). Attendu : relevé `echec`, donc `erreur` pour IPv6 et TLS, jamais « non conforme ». Tests : Tasks 4 et 5.
- **Chromium absent**. Attendu : une ligne qui donne la commande d'installation. Test : Task 5.

## Critères d'acceptation

Sur l'application témoin, `rgesn-audit auditer` donne :

| Critère | Résultat | Par quoi |
|---|---|---|
| 1.3 | conforme (déclaration) | deux réponses déclarées |
| 3.3 | non conforme (mesure) | `hote_sans_ipv6` sur `127.0.0.1`, `requete_en_http`, `origine_sans_tls` ; `3.3/adequation-protocoles` à confirmer (réponse échue) ; `3.3/protocoles-documentes` conforme |
| 6.2 | non conforme (mesure) | `ressource_retelechargee` sur `/static/suivi.js`, étape `liste`, profil chaud ; stratégie de cache déclarée |
| 6.3 | non conforme (mesure) | `texte_non_compresse` sur `/static/liste.js` et sur la réponse d'API, étape `liste` ; contradiction avec la réponse déclarée « conforme » |

Indicateurs : 4 critères évalués sur 78, 1 évalué automatiquement, score de 1,25 sur 100,25 points (5 sur 401 en quarts de point). Aucun canari sous le dossier de sortie. Rejouer le jeu produit donne le même identifiant d'évaluation.

---

### Task 1: Application témoin

**Files :**
- Create: `witness/server.ts`
- Modify: `tsconfig.json` (`include` : ajouter `"witness"`), `package.json` (script `"witness": "node witness/server.ts"`)
- Test: `witness/server.test.ts`

**Interfaces :**
- Produces :
  ```ts
  export const ACCOUNT = { id: "4821300977", email: "camille.martin@temoin.test", nom: "Camille Martin" } as const; // the three canaries
  export function startWitness(port?: number): Promise<{ url: string; close(): Promise<void> }>; // 127.0.0.1; port 0 or absent: any free port
  ```
  Lancé comme point d'entrée (`import.meta.main`), le module écoute sur le port 8787 et affiche son URL.

**Routes.** Toutes en `GET`. « gzip » : corps compressé par `zlib.gzipSync` et en-tête `content-encoding: gzip`, quel que soit `accept-encoding`.

| Route | Réponse | Compression | Cache | Rôle |
|---|---|---|---|---|
| `/` | 200 `text/html; charset=utf-8` | gzip | `no-store` | titre `<h1>Accueil</h1>`, lien `<a href="/liste">Salariés</a>` ; charge `app.css` et `app.js` |
| `/liste` | 200 `text/html; charset=utf-8` | gzip | `no-store` | `<h1>Salariés</h1>`, `<p id="salarie"></p>`, lien `<a href="/fiche/4821300977">Voir la fiche</a>` ; charge `app.css`, `app.js`, `liste.js`, `suivi.js` |
| `/fiche/4821300977` | 302, `location: /salaries/4821300977`, sans corps | — | — | redirection |
| `/salaries/4821300977` | 200 `text/html; charset=utf-8` | gzip | `no-store` | `<h1>Camille Martin</h1>` ; charge `app.css` et `app.js` |
| `/static/app.css` | 200 `text/css`, `etag: "v1"` ; 304 sans corps si `if-none-match` vaut `"v1"` | gzip | `no-cache` | ressource revalidée |
| `/static/app.js` | 200 `text/javascript` | gzip | `max-age=3600` | ressource mise en cache |
| `/static/liste.js` | 200 `text/javascript` | **aucune** | `max-age=3600` | défaut 6.3. Le script appelle `fetch("/api/salaries/4821300977?email=camille.martin%40temoin.test")` et écrit le nom reçu dans `#salarie` |
| `/static/suivi.js` | 200 `text/javascript` | gzip | `no-store` | défaut 6.2 |
| `/api/salaries/4821300977` | 200 `application/json` : `{"id":"4821300977","nom":"Camille Martin"}`, avec `set-cookie: session=s-4821300977; HttpOnly` et `x-user-email: camille.martin@temoin.test` | **aucune** | `no-store` | défaut 6.3 ; en-têtes à masquer |
| `/api/attente` | ne répond jamais | — | — | requête sans fin, pour le test du collecteur |
| autre | 404 `text/plain` | — | — | |

Chaque page est un document HTML complet (`<!doctype html>`, `<html lang="fr">`, `<title>`), avec `<link rel="icon" href="data:,">` pour qu'aucune icône ne soit demandée (fait 9). `close()` appelle `closeAllConnections()` avant `close()` : `/api/attente` garde sa connexion ouverte.

- [ ] **Étape 1 : écrire les tests qui échouent** (sans navigateur, avec `fetch` de Node)

```ts
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { ACCOUNT, startWitness } from "./server.ts";

let witness: Awaited<ReturnType<typeof startWitness>>;
before(async () => { witness = await startWitness(); });
after(() => witness.close());
const get = (path: string, init: RequestInit = {}) => fetch(witness.url + path, { redirect: "manual", ...init });

test("listens on 127.0.0.1 only", () => assert.match(witness.url, /^http:\/\/127\.0\.0\.1:\d+$/));

const routes: [path: string, status: number, type: string | null, encoding: string | null, cache: string | null][] = [
  ["/", 200, "text/html; charset=utf-8", "gzip", "no-store"],
  ["/liste", 200, "text/html; charset=utf-8", "gzip", "no-store"],
  ["/salaries/4821300977", 200, "text/html; charset=utf-8", "gzip", "no-store"],
  ["/static/app.css", 200, "text/css", "gzip", "no-cache"],
  ["/static/app.js", 200, "text/javascript", "gzip", "max-age=3600"],
  ["/static/liste.js", 200, "text/javascript", null, "max-age=3600"],
  ["/static/suivi.js", 200, "text/javascript", "gzip", "no-store"],
  ["/api/salaries/4821300977?email=camille.martin%40temoin.test", 200, "application/json", null, "no-store"],
  ["/inconnu", 404, "text/plain", null, null],
];
for (const [path, status, type, encoding, cache] of routes) {
  test(`GET ${path}`, async () => {
    const response = await get(path);
    assert.deepEqual([response.status, response.headers.get("content-type"), response.headers.get("content-encoding"), response.headers.get("cache-control")], [status, type, encoding, cache]);
    assert.ok((await response.text()).length > 0);
  });
}
test("the pages link to each other and ask for no icon", async () => {
  const [home, list, record] = await Promise.all(["/", "/liste", "/salaries/4821300977"].map(async (path) => (await get(path)).text()));
  assert.ok(home!.includes('<h1>Accueil</h1>') && home!.includes('<a href="/liste">Salariés</a>'));
  assert.ok(list!.includes('<a href="/fiche/4821300977">Voir la fiche</a>') && list!.includes('<p id="salarie"></p>') && list!.includes("/static/suivi.js"));
  assert.ok(record!.includes(`<h1>${ACCOUNT.nom}</h1>`));
  for (const page of [home, list, record]) assert.ok(page!.includes('<link rel="icon" href="data:,">'));
});
test("the API answer carries what must be masked", async () => {
  const response = await get(`/api/salaries/${ACCOUNT.id}`);
  assert.deepEqual(await response.json(), { id: ACCOUNT.id, nom: ACCOUNT.nom });
  assert.equal(response.headers.get("x-user-email"), ACCOUNT.email);
  assert.match(response.headers.get("set-cookie")!, /4821300977/);
});
test("the style sheet is revalidated, the record is behind a redirect", async () => {
  const fresh = await get("/static/app.css");
  assert.equal(fresh.headers.get("etag"), '"v1"');
  const again = await get("/static/app.css", { headers: { "if-none-match": '"v1"' } });
  assert.deepEqual([again.status, await again.text()], [304, ""]);
  const redirect = await get("/fiche/4821300977");
  assert.deepEqual([redirect.status, redirect.headers.get("location")], [302, "/salaries/4821300977"]);
});
test("one route never answers, and does not keep the server from closing", async () => {
  const other = await startWitness();
  await assert.rejects(fetch(other.url + "/api/attente", { signal: AbortSignal.timeout(200) }), { name: "TimeoutError" });
  void fetch(other.url + "/api/attente").catch(() => {});
  await other.close();
});
```

- [ ] **Étape 2 : vérifier l'échec.** `npm test`. Attendu : FAIL (module introuvable).
- [ ] **Étape 3 : implémenter** `witness/server.ts` avec `node:http` et `node:zlib`, pages et scripts en chaînes dans le module. Ajouter `"witness"` à `include` et le script `witness`.
- [ ] **Étape 4 : vérifier.** `npm test` et `npm run typecheck`. Attendu : PASS. Puis `npm run witness` : la ligne `http://127.0.0.1:8787` s'affiche et la page s'ouvre dans un navigateur.
- [ ] **Étape 5 : commit**

```bash
git add witness/server.ts witness/server.test.ts tsconfig.json package.json
git commit -m "feat(witness): witness application with known defects"
```

---

### Task 2: Description d'un audit et parcours de l'application témoin

**Files :**
- Modify: `package.json`, `package-lock.json` (`npm install playwright`)
- Create: `src/journey/config.ts`, `witness/audit.ts`, `witness/rgesn-audit.config.ts`, `witness/ecoconception.yaml`
- Test: `src/journey/config.test.ts`

**Interfaces :**
- Consumes : `ACCOUNT` (Task 1) ; `parseDeclarations` et `loadMapping` (partie 1), dans le test seulement.
- Produces, dans `src/journey/config.ts` :
  ```ts
  import type { Page } from "playwright";
  export type Step = { id: string; run(page: Page): Promise<void> };
  export type Journey = { id: string; critique: boolean; etapes: Step[] };
  export type AuditConfig = {
    url: string;                // absolute http(s) URL of the audited service
    hotes_controles?: string[]; // default: the host of `url`
    parcours: Journey[];
    iterations?: number;        // default 1
    canaris?: string[];         // values that must never reach the set
    declarations?: string;      // path of the yaml file, relative to the config file; default "ecoconception.yaml"
  };
  export function defineAudit(config: AuditConfig): AuditConfig; // throws on an invalid config
  /** Imports the default export of a config file. `yaml` is the text of the declarations file, null when the default file does not exist. */
  export function loadConfig(path: string): Promise<{ config: AuditConfig; yaml: string | null }>;
  ```
- Produces, dans `witness/audit.ts` : `export function witnessAudit(url: string): AuditConfig;`
- Produces, dans `witness/rgesn-audit.config.ts` : `export default witnessAudit("http://127.0.0.1:8787");`

**Règles de `defineAudit`.** Le message d'une erreur commence par le chemin du champ (`parcours[0].etapes[1].id: …`) et ne cite jamais la valeur d'un canari.
- Champs inconnus refusés, à tous les niveaux (`unknown field "parcour"`).
- `url` : URL absolue en `http:` ou `https:`.
- `parcours` : au moins un parcours ; `critique` est un booléen ; `etapes` a au moins une étape ; `run` est une fonction.
- Identifiants de parcours et d'étape : `/^[a-z0-9]+(-[a-z0-9]+)*$/`, uniques (les parcours entre eux, les étapes dans leur parcours).
- `iterations` : entier supérieur ou égal à 1.
- `canaris` : chaînes d'au moins 8 caractères, comme l'exige le noyau.
- `hotes_controles` : noms d'hôte en minuscules, sans schéma ni chemin.

**Règles de `loadConfig`.** Le fichier est importé par son URL `file:`. Son export par défaut passe par `defineAudit`. Si `declarations` est donné et que le fichier manque, c'est une erreur ; s'il n'est pas donné et que `ecoconception.yaml` manque à côté de la configuration, `yaml` vaut `null`.

**Parcours de l'application témoin** (`witnessAudit`). Un parcours critique, `consulter-salaries`, `canaris: [ACCOUNT.id, ACCOUNT.email, ACCOUNT.nom]`, et trois étapes :

| Étape | Ce qu'elle fait |
|---|---|
| `accueil` | `page.goto(url)`, puis attend le titre « Accueil » |
| `liste` | clique le lien « Salariés », puis attend que `#salarie` contienne « Camille Martin » |
| `fiche` | clique le lien « Voir la fiche », puis attend le titre « Camille Martin » |

**`witness/ecoconception.yaml`**, tel quel :

```yaml
version: 1
reponses:
  - exigence: "1.3/referent-identifie"
    decision: conforme
    justification: "Une référente écoconception est nommée dans l'équipe produit."
    par: "équipe produit"
    le: 2026-11-20
    expire_le: 2027-11-20
  - exigence: "1.3/contact-publie"
    decision: conforme
    justification: "Le contact figure dans la déclaration d'écoconception."
    publication: "Contact écoconception : ecoconception@temoin.test"
    par: "équipe produit"
    le: 2026-11-20
    expire_le: 2027-11-20
  # Échue : l'exigence repasse « à confirmer ».
  - exigence: "3.3/adequation-protocoles"
    decision: conforme
    justification: "HTTP/1.1 suffit pour le trafic de l'application."
    par: "équipe infra"
    le: 2025-06-30
    expire_le: 2026-06-30
  - exigence: "3.3/protocoles-documentes"
    decision: conforme
    justification: "Les protocoles sont listés dans la déclaration."
    publication: "Protocoles utilisés : HTTP/1.1 sans TLS, IPv4 uniquement."
    par: "équipe infra"
    le: 2026-11-20
    expire_le: 2027-11-20
  - exigence: "6.2/strategie-cache-documentee"
    decision: conforme
    justification: "La stratégie de cache est décrite dans la déclaration."
    publication: "Scripts et styles : cache d'une heure ou revalidation. Réponses d'API : pas de cache."
    par: "équipe produit"
    le: 2026-11-20
    expire_le: 2027-11-20
  # Contradiction voulue : la mesure montre deux réponses non compressées.
  - exigence: "6.3/compression-texte"
    decision: conforme
    justification: "La compression est activée sur le serveur."
    par: "équipe infra"
    le: 2026-11-20
    expire_le: 2027-11-20
```

- [ ] **Étape 1 : installer.** `npm install playwright`, puis `npx playwright install chromium`.
- [ ] **Étape 2 : écrire les tests qui échouent**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDeclarations } from "../declaration/yaml.ts";
import { loadMapping } from "../referential/load.ts";
import { type AuditConfig, defineAudit, loadConfig } from "./config.ts";

const run = async () => {};
const valid = (): AuditConfig => ({ url: "https://app.test", parcours: [{ id: "p", critique: true, etapes: [{ id: "a", run }, { id: "b", run }] }] });
const broken = (change: (config: any) => void) => { const config = valid(); change(config); return () => defineAudit(config); };

test("a valid description is returned as it is", () => {
  const config = valid();
  assert.equal(defineAudit(config), config);
});
const refusals: [string, (config: any) => void, RegExp][] = [
  ["a typo in a field", (c) => { c.parcour = []; }, /unknown field "parcour"/],
  ["a relative URL", (c) => { c.url = "/app"; }, /^url/],
  ["another scheme", (c) => { c.url = "ftp://app.test"; }, /^url/],
  ["no journey", (c) => { c.parcours = []; }, /^parcours/],
  ["no step", (c) => { c.parcours[0].etapes = []; }, /^parcours\[0\]\.etapes/],
  ["an id that is not kebab-case", (c) => { c.parcours[0].etapes[1].id = "Liste"; }, /^parcours\[0\]\.etapes\[1\]\.id/],
  ["the same step twice", (c) => { c.parcours[0].etapes[1].id = "a"; }, /^parcours\[0\]\.etapes\[1\]\.id.*twice/],
  ["a step that is not a function", (c) => { c.parcours[0].etapes[0].run = "goto"; }, /^parcours\[0\]\.etapes\[0\]\.run/],
  ["a missing critique", (c) => { delete c.parcours[0].critique; }, /^parcours\[0\]\.critique/],
  ["half an iteration", (c) => { c.iterations = 1.5; }, /^iterations/],
  ["zero iteration", (c) => { c.iterations = 0; }, /^iterations/],
  ["a host with a scheme", (c) => { c.hotes_controles = ["https://app.test"]; }, /^hotes_controles\[0\]/],
];
for (const [name, change, pattern] of refusals) test(`refuses: ${name}`, () => assert.throws(broken(change), (error: Error) => pattern.test(error.message)));
test("a canary that is too short is refused without being quoted", () => {
  assert.throws(broken((c) => { c.canaris = ["4821300977", "zq"]; }), (error: Error) => /^canaris\[1\]/.test(error.message) && !error.message.includes("zq"));
});

test("the witness description loads, with its declarations", async () => {
  const { config, yaml } = await loadConfig("witness/rgesn-audit.config.ts");
  assert.equal(config.url, "http://127.0.0.1:8787");
  assert.deepEqual(config.parcours.map((p) => [p.id, p.critique, p.etapes.map((e) => e.id)]), [["consulter-salaries", true, ["accueil", "liste", "fiche"]]]);
  assert.deepEqual(config.canaris, ["4821300977", "camille.martin@temoin.test", "Camille Martin"]);
  const { preuves, erreurs } = parseDeclarations(yaml!, loadMapping());
  assert.deepEqual(erreurs, []);
  assert.deepEqual(preuves.map((p) => p.charge.exigence), ["1.3/referent-identifie", "1.3/contact-publie", "3.3/adequation-protocoles", "3.3/protocoles-documentes", "6.2/strategie-cache-documentee", "6.3/compression-texte"]);
});
test("declarations: the default file may be absent, a named one may not", async () => {
  const directory = mkdtempSync(join(tmpdir(), "rgesn-audit-"));
  const source = (extra: string) => `export default { url: "https://app.test", parcours: [{ id: "p", critique: true, etapes: [{ id: "a", run: async () => {} }] }]${extra} };\n`;
  writeFileSync(join(directory, "sans.config.ts"), source(""));
  assert.equal((await loadConfig(join(directory, "sans.config.ts"))).yaml, null);
  writeFileSync(join(directory, "avec.config.ts"), source(', declarations: "absent.yaml"'));
  await assert.rejects(loadConfig(join(directory, "avec.config.ts")), /absent\.yaml/);
  await assert.rejects(loadConfig(join(directory, "rien.config.ts")), /rien\.config\.ts/);
});
```

- [ ] **Étape 3 : vérifier l'échec.** `npm test`. Attendu : FAIL.
- [ ] **Étape 4 : implémenter** `src/journey/config.ts`, `witness/audit.ts`, `witness/rgesn-audit.config.ts`, `witness/ecoconception.yaml`. Les étapes utilisent `getByRole` et `locator(..., { hasText })` de Playwright.
- [ ] **Étape 5 : vérifier.** `npm test` et `npm run typecheck`. Attendu : PASS.
- [ ] **Étape 6 : commit**

```bash
git add package.json package-lock.json src/journey witness
git commit -m "feat(journey): audit description, and the journey of the witness application"
```

---

### Task 3: Collecteur réseau

**Files :**
- Create: `src/collect/network.ts`, `src/testing/browser.ts`
- Test: `src/collect/network.test.ts`

**Interfaces :**
- Consumes : `startWitness` (Task 1) ; `prepare` (partie 1, Task 4), dans le test seulement.
- Produces, dans `src/collect/network.ts` :
  ```ts
  /** The charge of a reseau.requete before masking: every field of the type except url_jetons. */
  export type RawRequest = Record<string, unknown>;
  export type NetworkRecorder = {
    startStep(): void;
    stopStep(): Promise<{ requetes: RawRequest[]; ignorees: number }>; // waits for the network to be quiet (T17)
  };
  export function attachNetwork(page: Page, options?: { quietMs?: number; capMs?: number }): Promise<NetworkRecorder>; // defaults: 500 and 10000
  ```
- Produces, dans `src/testing/browser.ts` :
  ```ts
  /** false when Chromium is installed; otherwise the reason to skip. Throws at import when RGESN_AUDIT_REQUIRE_BROWSER is "1" and Chromium is missing. */
  export const SKIP_BROWSER: string | false;
  ```

**Règles.**
- `attachNetwork` ouvre une session CDP sur la page (`page.context().newCDPSession(page)`) et envoie `Network.enable`. Il n'utilise ni `page.route` ni `page.on("request")`.
- Une requête appartient à l'étape ouverte quand son `requestWillBeSent` arrive. Hors étape, elle est abandonnée.
- `stopStep()` attend que deux conditions soient vraies ensemble : aucune requête de l'étape en cours, et aucun événement `Network` depuis `quietMs`. Il n'attend pas plus de `capMs`. Il rend les requêtes terminées (`loadingFinished`) dans l'ordre de leur début. Les requêtes encore en cours ou en échec (`loadingFailed`) sont comptées dans `ignorees`.
- Correspondance entre les événements CDP et la charge :

| Champ | Source |
|---|---|
| `methode` | `requestWillBeSent.request.method` |
| `url` | `requestWillBeSent.request.url` |
| `type_ressource` | `requestWillBeSent.type` ; `"Other"` s'il manque ou si le registre des types de preuve ne le connaît pas (un Chromium plus récent peut en ajouter) |
| `statut` | `responseReceivedExtraInfo.statusCode`, à défaut `responseReceived.response.status` (fait 3). Les deux événements arrivent dans un ordre quelconque |
| `protocole` | `response.protocol` en minuscules, `"inconnu"` s'il manque |
| `type_mime` | `response.mimeType` en minuscules, `null` s'il est vide |
| `encodage` | l'en-tête `content-encoding` de `response.headers` (nom cherché sans tenir compte de la casse), en minuscules, `null` s'il manque |
| `origine` | `"revalidation"` si le statut vaut 304 ; sinon `"cache"` si `requestServedFromCache` a été reçu ou si `response.fromDiskCache` est vrai (faits 1 et 2) ; sinon `"reseau"` |
| `octets_transferes` | `loadingFinished.encodedDataLength`, arrondi (fait 4) |
| `octets_decodes` | somme des `dataReceived.dataLength` |
| `entetes` | `response.headers`, tels quels : le noyau les filtre |

- Redirection : un `requestWillBeSent` qui porte `redirectResponse` termine le saut précédent, avec `statut`, `type_mime`, `protocole` et `entetes` lus dans `redirectResponse`, `octets_transferes` égal à `redirectResponse.encodedDataLength`, `octets_decodes` à 0 et `origine` à `"reseau"`. Le saut suivant est une nouvelle requête de la même étape.
- `SKIP_BROWSER` regarde si le fichier `chromium.executablePath()` existe.

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { type Browser, type Page, chromium } from "playwright";
import { startWitness } from "../../witness/server.ts";
import { prepare } from "../evidence/types.ts";
import { SKIP_BROWSER } from "../testing/browser.ts";
import { type RawRequest, attachNetwork } from "./network.ts";

describe("network recorder", { skip: SKIP_BROWSER }, () => {
  let browser: Browser, witness: Awaited<ReturnType<typeof startWitness>>;
  before(async () => { browser = await chromium.launch(); witness = await startWitness(); });
  after(async () => { await browser.close(); await witness.close(); });

  const path = (request: RawRequest) => new URL(request.url as string).pathname;
  const rows = (requests: RawRequest[]) => requests.map((r) => [r.type_ressource, path(r), r.statut, r.origine]).sort((a, b) => String(a[1]).localeCompare(String(b[1])));
  /** Runs `action` as one step on a page and returns what was recorded. Every request must be accepted by the kernel. */
  async function record(page: Page, action: () => Promise<unknown>, options = { quietMs: 200, capMs: 5000 }) {
    const recorder = await attachNetwork(page, options);
    recorder.startStep();
    await action();
    const result = await recorder.stopStep();
    for (const charge of result.requetes) prepare({ type: "reseau.requete", charge, perimetre: { niveau: "etape", parcours: "p", etape: "a" },
      coord: { profil: "chromium-froid", passe: "mesure", iteration: 1, seq: 1 } }, () => "t");
    return result;
  }

  test("a first visit downloads everything, and says how much", async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const { requetes, ignorees } = await record(page, () => page.goto(witness.url));
    assert.deepEqual(rows(requetes), [["Document", "/", 200, "reseau"], ["Stylesheet", "/static/app.css", 200, "reseau"], ["Script", "/static/app.js", 200, "reseau"]]);
    assert.equal(ignorees, 0);
    for (const request of requetes) {
      assert.deepEqual([request.methode, request.protocole, request.encodage], ["GET", "http/1.1", "gzip"]);
      assert.ok(Number.isInteger(request.octets_transferes) && (request.octets_transferes as number) > 0);
      assert.ok(Number.isInteger(request.octets_decodes) && (request.octets_decodes as number) > 0);
    }
    assert.deepEqual(requetes.map((r) => r.type_mime).sort(), ["text/css", "text/html", "text/javascript"]);
    await context.close();
  });
  test("a new page of the same context reads the cache, or revalidates", async () => {
    const context = await browser.newContext();
    const first = await context.newPage();
    await first.goto(witness.url, { waitUntil: "networkidle" });
    await first.close();
    const second = await context.newPage();
    const { requetes } = await record(second, () => second.goto(witness.url));
    assert.deepEqual(rows(requetes), [["Document", "/", 200, "reseau"], ["Stylesheet", "/static/app.css", 304, "revalidation"], ["Script", "/static/app.js", 200, "cache"]]);
    const script = requetes.find((r) => path(r) === "/static/app.js")!;
    assert.equal(script.octets_transferes, 0);
    assert.ok((script.octets_decodes as number) > 0);
    await context.close();
  });
  test("a second visit in the same page reads the cache too", async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(witness.url, { waitUntil: "networkidle" });
    const { requetes } = await record(page, () => page.goto(witness.url));
    assert.deepEqual(rows(requetes).map((row) => row[3]), ["reseau", "revalidation", "cache"]);
    await context.close();
  });
  test("each hop of a redirect is a request", async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const { requetes } = await record(page, () => page.goto(witness.url + "/fiche/4821300977"));
    assert.deepEqual(rows(requetes).filter((row) => row[0] === "Document"), [["Document", "/fiche/4821300977", 302, "reseau"], ["Document", "/salaries/4821300977", 200, "reseau"]]);
    assert.equal(requetes.find((r) => path(r) === "/fiche/4821300977")!.octets_decodes, 0);
    await context.close();
  });
  test("a request that never ends is counted, not recorded, and the step still ends", async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(witness.url, { waitUntil: "networkidle" });
    const started = Date.now();
    const result = await record(page, () => page.evaluate(() => { void fetch("/api/attente"); }), { quietMs: 100, capMs: 600 });
    assert.deepEqual(result, { requetes: [], ignorees: 1 });
    assert.ok(Date.now() - started >= 600 && Date.now() - started < 3000);
    await context.close();
  });
  test("an API answer is handed over raw: the kernel masks it", async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const { requetes } = await record(page, async () => { await page.goto(witness.url + "/liste"); await page.locator("#salarie", { hasText: "Camille Martin" }).waitFor(); });
    const api = requetes.find((r) => r.type_ressource === "Fetch")!;
    assert.deepEqual([path(api), api.statut, api.origine, api.type_mime, api.encodage], ["/api/salaries/4821300977", 200, "reseau", "application/json", null]);
    assert.ok(Object.keys(api.entetes as object).some((name) => name.toLowerCase() === "x-user-email"));
    const masked = prepare({ type: "reseau.requete", charge: api, perimetre: { niveau: "etape", parcours: "p", etape: "a" }, coord: { profil: "chromium-froid", passe: "mesure", iteration: 1, seq: 1 } }, () => "t");
    assert.equal(masked.charge.url, `${witness.url}/api/salaries/{id}?email={v}`);
    assert.deepEqual(Object.keys(masked.charge.entetes as object).sort(), ["cache-control", "content-type"]);
    await context.close();
  });
});
```

- [ ] **Étape 2 : vérifier l'échec.** `npm test`. Attendu : FAIL (module introuvable). Si la suite est ignorée, Chromium manque : relancer `npx playwright install chromium`.
- [ ] **Étape 3 : implémenter** `src/testing/browser.ts` puis `src/collect/network.ts`. Les requêtes se rangent dans une `Map` par `requestId`.
- [ ] **Étape 4 : vérifier.** `RGESN_AUDIT_REQUIRE_BROWSER=1 npm test` et `npm run typecheck`. Attendu : PASS, aucun test ignoré.
- [ ] **Étape 5 : commit**

```bash
git add src/collect/network.ts src/collect/network.test.ts src/testing/browser.ts
git commit -m "feat(collect): network recorder over CDP, per step"
```

---

### Task 4: Collecteur d'hôtes

**Files :**
- Create: `src/collect/hosts.ts`
- Test: `src/collect/hosts.test.ts`

**Interfaces :**
- Produces :
  ```ts
  export type HostEvidence = { type: "hote.dns" | "hote.tls"; charge: Record<string, unknown> };
  export type Resolver = { resolve4(host: string): Promise<string[]>; resolve6(host: string): Promise<string[]> };
  /** Rejects when one host cannot be probed: half a picture would pass for a full one. */
  export function probeHosts(urls: readonly string[], options?: { resolver?: Resolver; timeoutMs?: number }): Promise<HostEvidence[]>; // defaults: dns.promises, 10000
  ```

**Règles (T20).**
- Un hôte est le `hostname` de l'URL, tel que `URL` le donne (`"[::1]"` garde ses crochets) : c'est la valeur que `hostOf` rend aux checks.
- Une preuve `hote.dns` par hôte distinct, triées par hôte :
  - littéral IPv4 (`net.isIP`) : `{ hote, litteral: true, adresses_ipv4: 1, adresses_ipv6: 0 }` ; littéral IPv6 : `0` et `1`. Le résolveur n'est pas appelé ;
  - nom : `resolve4` et `resolve6`. `ENODATA` et `ENOTFOUND` valent zéro adresse. Toute autre erreur fait échouer la sonde, avec l'hôte et le code de l'erreur ;
  - un nom sans adresse des deux côtés fait échouer la sonde : `<hote>: not found in DNS`.
- Une preuve `hote.tls` par origine `https:` distincte (hôte et port, 443 par défaut), triées par hôte puis par port : `{ hote, port, protocole }`.
  - `tls.connect({ host, port, servername, rejectUnauthorized: false })`, `servername` omis pour un littéral IP. À `secureConnect`, lire `getProtocol()` puis fermer.
  - Une erreur ou un dépassement de `timeoutMs` fait échouer la sonde, avec `<hote>:<port>` et le code de l'erreur.
- Aucune origine `http:` n'est sondée en TLS.

- [ ] **Étape 1 : écrire les tests qui échouent.** Le certificat de test est créé par `openssl`, présent sur macOS et sur l'image `ubuntu-24.04`.

```ts
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import type { AddressInfo, Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer as createTlsServer } from "node:tls";
import { type Resolver, probeHosts } from "./hosts.ts";

const dnsError = (code: string) => Object.assign(new Error(code), { code });
/** A resolver over a table: an array is the answer, a string is the error code. */
const resolver = (table: Record<string, [string[] | string, string[] | string]>): Resolver => {
  const answer = (family: 0 | 1) => async (host: string) => {
    const entry = table[host]?.[family] ?? "ENOTFOUND";
    if (typeof entry === "string") throw dnsError(entry);
    return entry;
  };
  return { resolve4: answer(0), resolve6: answer(1) };
};
const dns = (hote: string, litteral: boolean, adresses_ipv4: number, adresses_ipv6: number) => ({ type: "hote.dns", charge: { hote, litteral, adresses_ipv4, adresses_ipv6 } });

test("IP literals are not looked up", async () => {
  assert.deepEqual(await probeHosts(["http://127.0.0.1:8787/a", "http://[::1]:8787/b", "http://127.0.0.1:8787/c"], { resolver: resolver({}) }),
    [dns("127.0.0.1", true, 1, 0), dns("[::1]", true, 0, 1)]);
});
test("names: A and AAAA records are counted, each host once", async () => {
  const table = resolver({ "app.test": [["192.0.2.1"], ["2001:db8::1", "2001:db8::2"]], "cdn.test": [["192.0.2.2"], "ENODATA"], "v6.test": ["ENODATA", ["2001:db8::3"]] });
  assert.deepEqual(await probeHosts(["http://cdn.test/x", "http://app.test/a", "http://v6.test/", "http://app.test/b"], { resolver: table }),
    [dns("app.test", false, 1, 2), dns("cdn.test", false, 1, 0), dns("v6.test", false, 0, 1)]);
});
test("a name the DNS does not know fails the probe instead of passing for IPv4-only", async () => {
  await assert.rejects(probeHosts(["http://intranet.test/"], { resolver: resolver({}) }), /intranet\.test: not found in DNS/);
});
test("any other DNS error fails the probe", async () => {
  await assert.rejects(probeHosts(["http://app.test/"], { resolver: resolver({ "app.test": ["ESERVFAIL", ["2001:db8::1"]] }) }), /app\.test.*ESERVFAIL/);
});
test("nothing to probe", async () => assert.deepEqual(await probeHosts([]), []));

let servers: Server[] = [];
const listen = (server: Server) => new Promise<number>((resolve) => server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port)));
let tls12 = 0, tls13 = 0, plain = 0, closed = 0;
before(async () => {
  const directory = mkdtempSync(join(tmpdir(), "rgesn-audit-tls-"));
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", join(directory, "key.pem"), "-out", join(directory, "cert.pem"), "-days", "2", "-subj", "/CN=localhost"], { stdio: "ignore" });
  const credentials = { key: readFileSync(join(directory, "key.pem")), cert: readFileSync(join(directory, "cert.pem")) };
  const gone = createHttpServer();
  servers = [createTlsServer({ ...credentials, maxVersion: "TLSv1.2" }), createTlsServer(credentials), createHttpServer()];
  [tls12, tls13, plain] = await Promise.all(servers.map(listen)) as [number, number, number];
  closed = await listen(gone);
  await new Promise((resolve) => gone.close(resolve));
});
after(() => { for (const server of servers) server.close(); });

test("the negotiated TLS version of each https origin, without checking the certificate", async () => {
  const evidence = await probeHosts([`https://127.0.0.1:${tls12}/a`, `https://127.0.0.1:${tls13}/b`, `https://127.0.0.1:${tls13}/c`, `http://127.0.0.1:${plain}/`]);
  const versions = evidence.filter((e) => e.type === "hote.tls").map((e) => [e.charge.hote, e.charge.port, e.charge.protocole]);
  assert.deepEqual(versions, [["127.0.0.1", tls12, "TLSv1.2"], ["127.0.0.1", tls13, "TLSv1.3"]].sort((a, b) => (a[1] as number) - (b[1] as number)));
  assert.equal(evidence.filter((e) => e.type === "hote.dns").length, 1);
});
test("a handshake that fails names the origin", async () => {
  await assert.rejects(probeHosts([`https://127.0.0.1:${closed}/`]), new RegExp(`127\\.0\\.0\\.1:${closed}.*ECONNREFUSED`));
  await assert.rejects(probeHosts([`https://127.0.0.1:${plain}/`]), new RegExp(`127\\.0\\.0\\.1:${plain}`));
});
```

- [ ] **Étape 2 : vérifier l'échec.** `npm test`. Attendu : FAIL.
- [ ] **Étape 3 : implémenter** `probeHosts` avec `node:dns`, `node:net` et `node:tls`.
- [ ] **Étape 4 : vérifier.** `npm test` et `npm run typecheck`. Attendu : PASS.
- [ ] **Étape 5 : commit**

```bash
git add src/collect/hosts.ts src/collect/hosts.test.ts
git commit -m "feat(collect): DNS records and negotiated TLS version of each host"
```

---

### Task 5: Déroulement des parcours

**Files :**
- Create: `src/collect/runner.ts`
- Test: `src/collect/runner.test.ts`

**Interfaces :**
- Consumes : `openSet`, `readSet`, `RawEvidence`, `hashOf` (partie 1) ; `AuditConfig` (Task 2) ; `attachNetwork` (Task 3) ; `probeHosts`, `HostEvidence` (Task 4) ; `witnessAudit`, `startWitness`.
- Produces :
  ```ts
  export type CollectOptions = {
    sortie: string;                 // the .rgesn-audit directory
    outil: string;                  // version of the tool
    declarations?: RawEvidence[];   // from parseDeclarations
    stepTimeoutMs?: number;         // default 60000
    quietMs?: number; capMs?: number; // passed to attachNetwork
    probe?: (urls: readonly string[]) => Promise<HostEvidence[]>; // default probeHosts
  };
  export function assertBrowserInstalled(executable?: string): void; // default chromium.executablePath()
  export function collect(config: AuditConfig, options: CollectOptions): Promise<{ id: Id; directory: string }>;
  ```

**Règles (T16 à T19, T23).**
1. `assertBrowserInstalled` lève `Chromium is not installed: run "npx playwright install chromium"` si le fichier manque. `collect` l'appelle en premier.
2. `openSet({ directory: sortie, canaries: config.canaris })`. Toute erreur après ce point appelle `abort()`, ferme le navigateur, puis est relancée.
3. Plan : les profils `{ nom: "chromium-froid", navigateur: "chromium", session: "froide" }` et `{ nom: "chromium-chaud", navigateur: "chromium", session: "chaude" }` ; les parcours de la configuration, chaque étape avec `definition: hashOf(step.run.toString())` ; `iterations`.
4. Contexte, après `chromium.launch()` : `debut` (heure courante, ISO, UTC), `ancrage: { commit: process.env.GITHUB_SHA ?? null }`, `outil`, `collecteurs: { declaration: 1, hote: 1, reseau: 1 }`, `navigateur: { nom: "chromium", version: browser.version() }`, `environnement: { plateforme: process.platform, arch: process.arch, node: process.versions.node }`, `configuration: { hotes_controles, canaris }`. `hotes_controles` vaut par défaut le `hostname` de `config.url` ; `canaris` est le nombre de canaris.
5. Pour chaque profil (froid, puis chaud), chaque itération, chaque parcours : un `browser.newContext()` neuf, fermé à la fin quoi qu'il arrive.
   - Profil chaud : sur une première page, dérouler toutes les étapes sans enregistrer, puis fermer la page. Si ce premier passage échoue, la première étape reçoit un relevé `echec` et les autres `ignore`.
   - Sur une page neuve : `attachNetwork`, puis pour chaque étape `startStep()`, la fonction de l'étape, `stopStep()`.
   - Étape réussie : une preuve `reseau.requete` par requête (`perimetre` de l'étape, `coord: { profil, passe: "mesure", iteration, seq }`, `seq` à partir de 1), puis le relevé `reseau` version 1, `ok`, avec `preuves` et `ignorees`.
   - Étape en échec (erreur, ou `stepTimeoutMs` dépassé) : une ligne sur `console.error` (`step <parcours>/<etape> (<profil>, iteration <n>) failed: <message>`), un relevé `echec` avec `preuves: 0` et `ignorees: 0`, puis un relevé `ignore` pour chaque étape restante du parcours.
6. À la fin de chaque profil : `probe` sur les URL brutes des requêtes du profil. Chaque preuve rendue est émise (`perimetre: { niveau: "service" }`, `coord: { profil, passe: "mesure", iteration: null, seq }`), puis le relevé `hote` version 1 de périmètre service est `ok`. Si `probe` échoue : une ligne sur `console.error`, relevé `echec`, aucune preuve.
7. Déclarations : chaque preuve est émise telle quelle, puis un relevé `declaration` version 1, périmètre service, `coord` aux trois champs `null`, `ok`.
8. Fermer le navigateur, puis `close()`. Une fuite de canari (`CanaryLeak`) remonte telle quelle : le noyau a déjà supprimé le jeu.

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { witnessAudit } from "../../witness/audit.ts";
import { startWitness } from "../../witness/server.ts";
import { CHECKS } from "../checks/registry.ts";
import { parseDeclarations } from "../declaration/yaml.ts";
import { evaluate } from "../engine/evaluate.ts";
import { CanaryLeak } from "../evidence/kernel.ts";
import type { EvidenceSet } from "../evidence/records.ts";
import { readSet } from "../evidence/store.ts";
import type { AuditConfig } from "../journey/config.ts";
import { loadMapping, loadReferential } from "../referential/load.ts";
import { SKIP_BROWSER } from "../testing/browser.ts";
import { type CollectOptions, assertBrowserInstalled, collect } from "./runner.ts";

test("a missing browser is said in one line, with the command", () => {
  assert.throws(() => assertBrowserInstalled("/nowhere/chrome"), { message: 'Chromium is not installed: run "npx playwright install chromium"' });
});

describe("collecting the witness", { skip: SKIP_BROWSER }, () => {
  const referentiel = loadReferential(), mapping = loadMapping();
  let witness: Awaited<ReturnType<typeof startWitness>>, jeu: EvidenceSet;
  const run = async (config: AuditConfig, options: Partial<CollectOptions> = {}) => {
    const sortie = mkdtempSync(join(tmpdir(), "rgesn-audit-"));
    const declarations = parseDeclarations(readFileSync("witness/ecoconception.yaml", "utf8"), mapping).preuves;
    const { directory } = await collect(config, { sortie, outil: "0.1.0", declarations, quietMs: 200, ...options });
    return { sortie, jeu: readSet(directory).jeu };
  };
  const conclude = (set: EvidenceSet) => evaluate({ jeu: set, referentiel, mapping, checks: CHECKS, outil: "0.1.0" });
  const withStep = (id: string, step: () => Promise<void>): AuditConfig => {
    const config = witnessAudit(witness.url);
    config.parcours[0]!.etapes.find((etape) => etape.id === id)!.run = step;
    return config;
  };
  const releves = (set: EvidenceSet, collecteur: string) => set.releves.filter((r) => r.collecteur === collecteur)
    .map((r) => [r.coord.profil, r.perimetre.niveau === "etape" ? r.perimetre.etape : "service", r.statut].join(" "));
  before(async () => { witness = await startWitness(); ({ jeu } = await run(witnessAudit(witness.url))); });
  after(() => witness.close());

  test("plan, context and one relevé per step, profile and collector", () => {
    assert.deepEqual(jeu.plan.profils.map((p) => [p.nom, p.session]), [["chromium-froid", "froide"], ["chromium-chaud", "chaude"]]);
    assert.deepEqual(jeu.plan.parcours.map((p) => [p.id, p.critique, p.etapes.map((e) => e.id)]), [["consulter-salaries", true, ["accueil", "liste", "fiche"]]]);
    const context = jeu.contextes[0]!;
    assert.deepEqual([context.navigateur!.nom, context.configuration, context.collecteurs], ["chromium", { hotes_controles: ["127.0.0.1"], canaris: 3 }, { declaration: 1, hote: 1, reseau: 1 }]);
    assert.deepEqual(releves(jeu, "reseau"), ["chromium-froid", "chromium-chaud"].flatMap((profil) => ["accueil", "liste", "fiche"].map((etape) => `${profil} ${etape} ok`)));
    assert.deepEqual(releves(jeu, "hote"), ["chromium-froid service ok", "chromium-chaud service ok"]);
    assert.deepEqual(releves(jeu, "declaration"), [" service ok"]);
  });
  test("the requests of each step, cold then warm", () => {
    // A revalidated resource counts as read from the cache here; the network recorder tests tell them apart.
    const rows = (profil: string, etape: string) => jeu.preuves
      .filter((p) => p.type === "reseau.requete" && p.coord.profil === profil && p.perimetre.niveau === "ressource" && p.perimetre.etape === etape)
      .map((p) => `${p.charge.type_ressource} ${(p.charge.url as string).slice(witness.url.length)} ${p.charge.origine === "reseau" ? "reseau" : "cache"}`).sort();
    const shared = ["Script /static/app.js cache", "Stylesheet /static/app.css cache"];
    const record = ["Document /fiche/{id} reseau", "Document /salaries/{id} reseau", ...shared];
    assert.deepEqual(rows("chromium-froid", "accueil"), ["Document / reseau", "Script /static/app.js reseau", "Stylesheet /static/app.css reseau"]);
    assert.deepEqual(rows("chromium-froid", "liste"), ["Document /liste reseau", "Fetch /api/salaries/{id}?email={v} reseau", "Script /static/app.js cache", "Script /static/liste.js reseau", "Script /static/suivi.js reseau", "Stylesheet /static/app.css cache"]);
    assert.deepEqual(rows("chromium-froid", "fiche"), record);
    assert.deepEqual(rows("chromium-chaud", "accueil"), ["Document / reseau", ...shared]);
    assert.deepEqual(rows("chromium-chaud", "liste"), ["Document /liste reseau", "Fetch /api/salaries/{id}?email={v} reseau", "Script /static/app.js cache", "Script /static/liste.js cache", "Script /static/suivi.js reseau", "Stylesheet /static/app.css cache"]);
    assert.deepEqual(rows("chromium-chaud", "fiche"), record);
    assert.deepEqual(jeu.preuves.filter((p) => p.type === "hote.dns").map((p) => [p.coord.profil, p.charge]),
      ["chromium-froid", "chromium-chaud"].map((profil) => [profil, { hote: "127.0.0.1", litteral: true, adresses_ipv4: 1, adresses_ipv6: 0 }]));
    assert.equal(jeu.preuves.filter((p) => p.type === "declaration.reponse").length, 6);
  });
  test("what the engine concludes on the witness", () => {
    const evaluation = conclude(jeu);
    const requirements = evaluation.criteres.flatMap((c) => c.exigences);
    assert.deepEqual(requirements.map((e) => [e.exigence, e.etat, e.verdict ?? e.verdict_propose, e.provenance]), [
      ["1.3/referent-identifie", "evalue", "conforme", "declaration"], ["1.3/contact-publie", "evalue", "conforme", "declaration"],
      ["3.3/ipv6", "evalue", "non_conforme", "mesure"], ["3.3/https", "evalue", "non_conforme", "mesure"], ["3.3/tls-1-3", "evalue", "non_conforme", "mesure"],
      ["3.3/adequation-protocoles", "a_confirmer", "conforme", null], ["3.3/protocoles-documentes", "evalue", "conforme", "declaration"],
      ["6.2/cache-navigateur", "evalue", "non_conforme", "mesure"], ["6.2/strategie-cache-documentee", "evalue", "conforme", "declaration"],
      ["6.3/compression-texte", "evalue", "non_conforme", "mesure"]]);
    const faults = (exigence: string) => evaluation.constats.filter((c) => c.exigence === exigence && c.issue === "non_conforme" && c.provenance === "mesure")
      .map((c) => [c.profil, c.perimetre.niveau === "etape" ? c.perimetre.etape : null, c.motifs.map((m) => `${m.code} ${m.sujet!.replace(witness.url, "")}`)]);
    assert.deepEqual(faults("6.2/cache-navigateur"), [["chromium-chaud", "liste", ["ressource_retelechargee GET /static/suivi.js"]]]);
    assert.deepEqual(faults("6.3/compression-texte"), [["chromium-froid", "liste", ["texte_non_compresse GET /api/salaries/{id}?email={v}", "texte_non_compresse GET /static/liste.js"]]]);
    assert.deepEqual(faults("3.3/ipv6").map((fault) => fault[2]), [["hote_sans_ipv6 127.0.0.1"], ["hote_sans_ipv6 127.0.0.1"], ["hote_sans_ipv6 127.0.0.1"]]);
    assert.deepEqual(faults("3.3/tls-1-3")[0]![2], ["origine_sans_tls "]); // the subject is the origin itself, removed by faults()
    assert.deepEqual(requirements.find((e) => e.exigence === "6.3/compression-texte")!.contradictions.map((c) => [c.nature, c.cellule.etape]), [["inter_provenance", "liste"]]);
    assert.deepEqual(evaluation.criteres.filter((c) => c.exigences.length > 0).map((c) => `${c.id} ${c.verdict}`), ["1.3 conforme", "3.3 non_conforme", "6.2 non_conforme", "6.3 non_conforme"]);
    assert.deepEqual(evaluation.indicateurs, { couverture_evaluation: { numerateur: 4, denominateur: 78 },
      couverture_automatique: { numerateur: 1, denominateur: 78 }, score: { numerateur: 5, denominateur: 401 } });
  });
  test("a step that throws: echec, then ignore, an error and never conforme", async () => {
    const { sortie, jeu: failed } = await run(withStep("liste", async () => { throw new Error("secret-detail camille.martin@temoin.test"); }));
    assert.deepEqual(releves(failed, "reseau"), ["chromium-froid accueil ok", "chromium-froid liste echec", "chromium-froid fiche ignore",
      "chromium-chaud accueil echec", "chromium-chaud liste ignore", "chromium-chaud fiche ignore"]);
    const states = Object.fromEntries(conclude(failed).criteres.flatMap((c) => c.exigences).map((e) => [e.exigence, e.etat]));
    assert.deepEqual([states["6.3/compression-texte"], states["6.2/cache-navigateur"]], ["erreur", "erreur"]);
    const files = readdirSync(sortie, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
    for (const file of files) assert.ok(!readFileSync(join(file.parentPath, file.name), "utf8").includes("secret-detail"));
  });
  test("a step that never ends is cut", async () => {
    const { jeu: stuck } = await run(withStep("fiche", () => new Promise(() => {})), { stepTimeoutMs: 1500 });
    assert.deepEqual(releves(stuck, "reseau").filter((line) => line.startsWith("chromium-froid")), ["chromium-froid accueil ok", "chromium-froid liste ok", "chromium-froid fiche echec"]);
  });
  test("hosts that cannot be probed: IPv6 and TLS are in error, HTTPS is still judged", async () => {
    const { jeu: blind } = await run(witnessAudit(witness.url), { probe: async () => { throw new Error("app.test: ESERVFAIL"); } });
    assert.deepEqual(releves(blind, "hote"), ["chromium-froid service echec", "chromium-chaud service echec"]);
    const states = Object.fromEntries(conclude(blind).criteres.flatMap((c) => c.exigences).map((e) => [e.exigence, e.etat]));
    assert.deepEqual([states["3.3/ipv6"], states["3.3/tls-1-3"], states["3.3/https"]], ["erreur", "erreur", "evalue"]);
  });
  test("a canary that masking cannot hide fails the run and leaves no set", async () => {
    const config = witnessAudit(witness.url);
    config.canaris = ["equipe-camille"];
    config.parcours[0]!.etapes.push({ id: "equipe", run: async (page) => { await page.goto(`${witness.url}/equipe-camille`); } });
    const sortie = mkdtempSync(join(tmpdir(), "rgesn-audit-"));
    await assert.rejects(collect(config, { sortie, outil: "0.1.0", quietMs: 200 }), (error: unknown) => error instanceof CanaryLeak && error.canari === 0);
    assert.deepEqual(readdirSync(join(sortie, "jeux")), []);
  });
});
```

- [ ] **Étape 2 : vérifier l'échec.** `npm test`. Attendu : FAIL.
- [ ] **Étape 3 : implémenter** `src/collect/runner.ts`. Le délai d'une étape est une course entre la fonction de l'étape et un minuteur, annulé dans tous les cas.
- [ ] **Étape 4 : vérifier.** `RGESN_AUDIT_REQUIRE_BROWSER=1 npm test` et `npm run typecheck`. Attendu : PASS, aucun test ignoré. Les lignes `step … failed` des tests d'échec apparaissent sur la console : c'est attendu.
- [ ] **Étape 5 : commit**

```bash
git add src/collect/runner.ts src/collect/runner.test.ts
git commit -m "feat(collect): run the journeys, cold then warm, into an evidence set"
```

---

### Task 6: Commande `auditer`, jeu de référence, CI

**Files :**
- Create: `src/audit.ts`, `test/sets/witness/` (jeu capturé), `test/sets/witness.evaluation.json`, `README.md`
- Modify: `src/cli.ts`, `.github/workflows/referential.yml`
- Test: `src/audit.test.ts`, `src/reference-set.test.ts`

**Interfaces :**
- Consumes : `loadConfig` (Task 2), `collect` (Task 5), `parseDeclarations`, `replay`, `ReplayResult`, `main` (partie 1).
- Produces : `export function audit(options: { config: string; sortie: string }): Promise<ReplayResult & { jeu: string }>;` où `jeu` est le dossier du jeu écrit.

**Règles.**
- `audit` : `loadConfig`, puis `parseDeclarations` si un yaml existe. S'il a des erreurs, `audit` échoue avant de lancer le navigateur, avec une erreur par ligne. Puis `collect` (avec la version de `package.json` comme `outil`) et `replay({ jeu, sortie })`.
- `rgesn-audit auditer [--config <fichier>] [--sortie <dossier>]`. Par défaut : `rgesn-audit.config.ts` et `.rgesn-audit`. La commande affiche ce qu'affiche `rejouer`, plus le dossier du jeu. Elle rend 0 quand l'audit a eu lieu, quels que soient les verdicts (le gate relève du sujet 7), et 1 sur une erreur, affichée sur une ligne.
- **Jeu de référence (T24).** `test/sets/witness/` est le dossier d'un jeu capturé sur l'application témoin, sur le port 8787. `test/sets/witness.evaluation.json` est son évaluation, en forme canonique. Le test :
  1. lit le jeu, exige qu'il n'y ait aucun avertissement, et l'évalue avec `replay` dans un dossier temporaire ;
  2. si l'évaluation est égale au fichier attendu : succès ;
  3. sinon, si `RGESN_AUDIT_UPDATE_EXPECTED=1` et que le fichier attendu manque, ou que `entrees.checks`, `entrees.mapping_rev` ou `entrees.outil` diffèrent des siens : il réécrit le fichier et réussit ;
  4. sinon : échec, avec le message `the result changed without a version change: bump the check version, mapping_rev or the package version, then run RGESN_AUDIT_UPDATE_EXPECTED=1 npm test`.
- **CI.** Dans `.github/workflows/referential.yml` : après `npm ci`, une étape `npx playwright install --with-deps chromium` ; l'étape `npm test` reçoit `env: RGESN_AUDIT_REQUIRE_BROWSER: "1"`. Le commentaire d'en-tête dit que le job exécute aussi les tests avec navigateur. Les permissions et la limite de 10 minutes ne changent pas.
- **`README.md`**, en français, court : ce que fait l'outil en deux phrases, l'installation (`npm ci`, `npx playwright install chromium`), l'essai sur l'application témoin (`npm run witness`, puis `npm run rgesn-audit -- auditer --config witness/rgesn-audit.config.ts`), `rejouer`, l'emplacement des sorties (`.rgesn-audit/`), et un lien vers les trois ADR.

- [ ] **Étape 1 : écrire les tests qui échouent** de `src/audit.test.ts`

```ts
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { ACCOUNT, startWitness } from "../witness/server.ts";
import { audit } from "./audit.ts";
import { main } from "./cli.ts";
import { replay } from "./replay.ts";
import { SKIP_BROWSER } from "./testing/browser.ts";

/** A config file for the witness at `url`, with its declarations next to it. */
function project(url: string, yaml = readFileSync("witness/ecoconception.yaml", "utf8")) {
  const directory = mkdtempSync(join(tmpdir(), "rgesn-audit-"));
  writeFileSync(join(directory, "rgesn-audit.config.ts"), `import { witnessAudit } from ${JSON.stringify(pathToFileURL(resolve("witness/audit.ts")).href)};\nexport default witnessAudit(${JSON.stringify(url)});\n`);
  writeFileSync(join(directory, "ecoconception.yaml"), yaml);
  return { config: join(directory, "rgesn-audit.config.ts"), sortie: join(directory, ".rgesn-audit") };
}

test("a faulty ecoconception.yaml stops the audit before the browser starts", async () => {
  const { config, sortie } = project("http://127.0.0.1:1", 'version: 1\nreponses:\n  - exigence: "6.3/compression-texte"\n    decison: conforme\n');
  await assert.rejects(audit({ config, sortie }), /reponses\[0\] \(6\.3\/compression-texte\)/);
  assert.ok(!existsSync(sortie));
});
test("the command fails in one line on a missing config", async () => {
  const errors: string[] = [];
  const original = console.error;
  console.error = (line: string) => { errors.push(line); };
  try { assert.equal(await main(["auditer", "--config", join(tmpdir(), "absent.config.ts")]), 1); } finally { console.error = original; }
  assert.equal(errors.length, 1);
});

describe("auditing the witness", { skip: SKIP_BROWSER }, () => {
  let witness: Awaited<ReturnType<typeof startWitness>>;
  before(async () => { witness = await startWitness(); });
  after(() => witness.close());

  test("from the application to the report", async () => {
    const { config, sortie } = project(witness.url);
    const result = await audit({ config, sortie });
    assert.deepEqual(result.evaluation.criteres.filter((c) => c.exigences.length > 0).map((c) => `${c.id} ${c.verdict}`), ["1.3 conforme", "3.3 non_conforme", "6.2 non_conforme", "6.3 non_conforme"]);
    assert.deepEqual(result.evaluation.indicateurs.score, { numerateur: 5, denominateur: 401 });
    const report = readFileSync(result.fichiers.rapport, "utf8");
    for (const line of ["### 6.2 — Le service numérique utilise-t-il des mécanismes de mise en cache", `  - \`GET ${witness.url}/static/suivi.js\``,
      `  - \`GET ${witness.url}/api/salaries/{id}?email={v}\``, "#### 3.3/adequation-protocoles : à confirmer (proposé : conforme)",
      "À publier dans la déclaration : Contact écoconception : ecoconception@temoin.test",
      "- Contradiction : une réponse déclarée dit « conforme », la mesure dit « non conforme ». La mesure est retenue."]) assert.ok(report.includes(line), line);
    const files = readdirSync(sortie, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
    assert.ok(files.length >= 8);
    for (const file of files) {
      const text = readFileSync(join(file.parentPath, file.name), "utf8").toLowerCase();
      for (const canary of Object.values(ACCOUNT)) for (const form of [canary, encodeURIComponent(canary)]) assert.ok(!text.includes(form.toLowerCase()), `${file.name} holds a canary`);
    }
    assert.equal(replay({ jeu: result.jeu, sortie }).evaluation.id, result.evaluation.id);
  });
  test("the command prints the criteria and the set", async () => {
    const { config, sortie } = project(witness.url);
    const lines: string[] = [];
    const original = console.log;
    console.log = (line: string) => { lines.push(line); };
    try { assert.equal(await main(["auditer", "--config", config, "--sortie", sortie]), 0); } finally { console.log = original; }
    assert.ok(lines.includes("6.2  non conforme (mesure)") && lines.includes("1.3  conforme (déclaration)"));
    assert.ok(lines.some((line) => line.includes(join(sortie, "jeux"))));
  });
});
```

- [ ] **Étape 2 : vérifier l'échec.** `npm test`. Attendu : FAIL.
- [ ] **Étape 3 : implémenter** `src/audit.ts` et la commande `auditer` dans `src/cli.ts`.
- [ ] **Étape 4 : vérifier.** `RGESN_AUDIT_REQUIRE_BROWSER=1 npm test` et `npm run typecheck`. Attendu : PASS.
- [ ] **Étape 5 : écrire le test du jeu de référence**, `src/reference-set.test.ts` :

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { canonicalize } from "./evidence/canonical.ts";
import { replay } from "./replay.ts";

const SET = "test/sets/witness", EXPECTED = "test/sets/witness.evaluation.json";
const HINT = "the result changed without a version change: bump the check version, mapping_rev or the package version, then run RGESN_AUDIT_UPDATE_EXPECTED=1 npm test";

test("the reference set still gives the committed evaluation (ADR-000 D19)", () => {
  const { evaluation, avertissements } = replay({ jeu: SET, sortie: mkdtempSync(join(tmpdir(), "rgesn-audit-")) });
  assert.deepEqual(avertissements, []);
  assert.deepEqual(evaluation.criteres.filter((c) => c.exigences.length > 0).map((c) => `${c.id} ${c.verdict}`), ["1.3 conforme", "3.3 non_conforme", "6.2 non_conforme", "6.3 non_conforme"]);
  const expected = existsSync(EXPECTED) ? JSON.parse(readFileSync(EXPECTED, "utf8")) : null;
  if (expected !== null && canonicalize(expected) === canonicalize(evaluation)) return;
  const versions = (entrees: { checks: string[]; mapping_rev: number; outil: string }) => canonicalize([entrees.checks, entrees.mapping_rev, entrees.outil]);
  const mayRewrite = process.env.RGESN_AUDIT_UPDATE_EXPECTED === "1" && (expected === null || versions(expected.entrees) !== versions(evaluation.entrees));
  assert.ok(mayRewrite, HINT);
  writeFileSync(EXPECTED, canonicalize(evaluation) + "\n");
});
```

- [ ] **Étape 6 : capturer le jeu de référence.** Dans un terminal : `npm run witness`. Dans un autre :

```bash
OUT=$(mktemp -d)
npm run rgesn-audit -- auditer --config witness/rgesn-audit.config.ts --sortie "$OUT"
mkdir -p test/sets && cp -R "$OUT"/jeux/* test/sets/witness
RGESN_AUDIT_UPDATE_EXPECTED=1 npm test
```

  Attendu : `test/sets/witness/` contient les six fichiers du jeu, `test/sets/witness.evaluation.json` existe, et la sortie de `auditer` montre les quatre lignes des critères d'acceptation. Arrêter l'application témoin. Vérifier qu'aucun canari n'est versionné : `grep -ril -e 4821300977 -e camille test/sets` ne rend rien.
- [ ] **Étape 7 : vérifier la garde.** `npm test` passe sans la variable. Puis, à titre d'essai : dans `src/checks/compression-texte.ts`, rendre provisoirement `sans_objet` dans tous les cas, lancer `RGESN_AUDIT_UPDATE_EXPECTED=1 npm test` : le test du jeu de référence échoue avec le message `the result changed without a version change` et le fichier attendu n'a pas changé (`git status`). Annuler l'essai (`git checkout src/checks/compression-texte.ts`).
- [ ] **Étape 8 : CI et README.** Modifier `.github/workflows/referential.yml` et écrire `README.md` comme décrit dans les règles.
- [ ] **Étape 9 : vérifier.** `RGESN_AUDIT_REQUIRE_BROWSER=1 npm test`, `npm run typecheck`, `npm run verify:referential`. Attendu : PASS, aucun test ignoré. Relire le rapport produit à l'étape 6 (`$OUT/rapports/`) en entier : il doit se comprendre sans connaître le code.
- [ ] **Étape 10 : commit**

```bash
git add src/audit.ts src/audit.test.ts src/reference-set.test.ts src/cli.ts test/sets README.md .github/workflows/referential.yml
git commit -m "feat(cli): rgesn-audit auditer, reference set of the witness, browser tests in CI"
```
