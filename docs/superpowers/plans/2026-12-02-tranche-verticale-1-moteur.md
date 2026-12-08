# Tranche verticale, partie 1 : du jeu de preuves au rapport — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** à partir d'un jeu de preuves stocké, produire l'évaluation et le rapport des critères 6.3, 3.3, 6.2 et 1.3, sans navigateur, avec la commande `rgesn-audit rejouer`.

**Architecture :**
- `src/evidence/` porte le modèle d'ADR-001 : forme canonique, identifiants, masquage, noyau d'écriture, lecture d'un jeu.
- `src/declaration/` lit `ecoconception.yaml` et en fait des preuves.
- `src/engine/` est la fonction pure `evaluate` : cellules, constats, exigences, critères, indicateurs.
- `src/checks/` contient les cinq checks, `src/report/` le rapport en Markdown.
- La frontière avec la partie 2 est le jeu de preuves stocké (ADR-001 D10) : la partie 2 ajoute le navigateur et l'application témoin, sans toucher au moteur.

**Tech Stack :** Node 24 (fichiers `.ts` exécutés sans compilation), `node:test`, TypeScript 7 pour `tsc --noEmit`, et une seule dépendance d'exécution : `yaml`.

**Spec :** `docs/adr/000-perimetre-et-principes.md`, `docs/adr/001-modele-de-preuves.md`, `docs/adr/002-referentiel-en-donnees.md` (acceptés), complétés par la section « Décisions de la tranche » ci-dessous. Suite : `docs/superpowers/plans/2026-12-02-tranche-verticale-2-collecte.md`.

## Décisions de la tranche

Les ADR laissent ces points aux sujets 3 à 8, qui « s'écrivent à partir de ce qu'elle apprend » (ADR-002, Conséquences, sujet 9). Ce plan les tranche pour avancer. Ils sont provisoires et ne modifient aucun ADR.

| N° | Décision | Raison |
|---|---|---|
| T1 | Deux profils : `chromium-froid` (profil de référence, contexte de navigation neuf pour chaque parcours) et `chromium-chaud` (le parcours est déroulé une première fois sans enregistrement, puis rejoué sur une nouvelle page du même contexte). | ADR-002 demande une session chaude pour 6.2. Le profil sans IPv4 n'est pas produit : `3.3/ipv6` reste au mieux `a_confirmer` (ADR-002, Points ouverts). |
| T2 | Une seule passe, `mesure`. N itérations, 1 par défaut. | Aucun des quatre critères n'a besoin de la passe de diagnostic. |
| T3 | Cinq types de preuve : `reseau.requete`, `hote.dns`, `hote.tls`, `declaration.reponse`, `declaration.confirmation`. Tous exportables. Ni blob, ni preuve interne, ni avis. | Ce que lisent les cinq checks et les réponses déclarées. |
| T4 | Les preuves `hote.*` sont de périmètre service et collectées une fois par profil. Une cellule du profil P reçoit les preuves de service du profil P. Les déclarations n'ont pas de profil et atteignent toutes les cellules. | Les exigences mesurées du 3.3 gardent la maille `etape` du mapping, sans cas particulier dans le moteur. |
| T5 | Les hôtes sous contrôle du service sont dans `configuration.hotes_controles`, instantané porté par le contexte (ADR-001 D10). Le moteur passe la configuration aux checks. | 6.2 et 6.3 ne jugent que ce dont le service « a le contrôle ». Une analyse « et si » reste possible. |
| T6 | Une réponse déclarée devient un constat du check interne `declaration@1`, produit par le moteur. Il n'est pas dans le registre. | La règle 13 exige que chaque check du registre vise une exigence. |
| T7 | Un check est appelé une fois par cellule et par itération. Il renvoie un seul résultat pour la cellule ; les ressources fautives sont nommées dans les motifs. | Un constat de périmètre ressource ne couvrirait pas la cellule (ADR-001 D4, étape 2). |
| T8 | Aucun nombre à virgule dans un enregistrement haché. Les indicateurs sont des fractions `{ numerateur, denominateur }`. Le score se compte en quarts de point : 6, 5 ou 4 par critère, 401 au total. La médiane est la médiane basse. | ADR-001 D2 : entiers uniquement, pour qu'un tiers recalcule les hash. |
| T9 | `ecoconception.yaml`, `version: 1`, a deux listes : `reponses` et `confirmations`. Pas d'entrée `na` autonome : le cas d d'ADR-001 D4 n'est pas implémenté. | Aucun des quatre critères n'en a besoin sur l'application témoin. |
| T10 | Deux lectures de rgesn-audit sont inscrites dans le mapping comme seuils `interprete`, sans valeur chiffrée : les contenus jugés par 6.2 et les types MIME jugés par 6.3. | ADR-002 D5 : un réglage de rgesn-audit ne doit pas passer pour une exigence du RGESN. |
| T11 | Le rapport est un fichier Markdown. | Il se lit dans un terminal et dans un résumé de job CI. Sa forme définitive relève du sujet 7. |
| T12 | Un seul contexte par jeu. Le moteur refuse un jeu qui en a plusieurs. | La fusion de jobs parallèles relève du sujet 8. |
| T13 | Le dossier d'un jeu porte les 64 caractères hexadécimaux de son identifiant, sans le préfixe `sha256:`. Les rapports vont dans `.rgesn-audit/rapports/`. | Le caractère `:` est mal accepté dans un nom de dossier. |
| T14 | Une déclaration est valide jusqu'au jour de `expire_le` inclus. | ADR-000 D6 ne précise pas la borne. |
| T15 | Une exigence de maille `service` qui cite un check est refusée par le moteur. | Aucun check de la tranche n'est dans ce cas. |

## Hors de ce plan

- Le navigateur, l'application témoin, la commande `auditer`, le jeu de référence versionné et la CI avec Chromium : partie 2.
- Entrées `na` du yaml, durée maximale de validité, commande `rgesn-audit confirmer` (sujet 6).
- Agrégats autres que requêtes et octets ; nœuds DOM, temps CPU, JavaScript inutilisé (sujet 3).
- Gabarits de route et paramètres laissés en clair, nombre et taille des cookies (sujet 3).
- JSON Schema publiés, commandes `fusionner`, `exporter`, `migrer` (sujet 8).
- Déclaration générée et gate CI (sujet 7).
- Adresses des liens du PDF : le rapport cite le texte des fiches tel qu'il est extrait, donc le titre d'un lien sans son adresse (fiche 6.3).
- `CLAUDE.md`, `docs/architecture.md`, `docs/plan.md` (ADR-000 D21).

## Global Constraints

- **Langues.** Identifiants, noms de fichiers, commentaires et messages d'erreur du code en anglais. Noms de champs et valeurs des données en français, tels que les ADR les fixent (`perimetre`, `parcours`, `etape`, `releve`, `non_conforme`, `a_confirmer`…). Le rapport et la documentation sont en français.
- **Exécution.** Node ≥ 24 exécute les `.ts`. Syntaxe effaçable uniquement : ni `enum`, ni `namespace`, ni propriétés de paramètres. Les imports relatifs portent l'extension `.ts`.
- **Dépendances.** Une seule dépendance d'exécution dans cette partie : `yaml`. En développement : `typescript`, `@types/node`.
- **Séparation.** Rien dans `src/` n'importe depuis `scripts/`. `src/testing/` n'est importé que par des tests.
- **Entiers.** Tout enregistrement haché (plan, contexte, relevé, preuve, constat, évaluation) ne contient que des entiers, des chaînes, des booléens et `null` (ADR-001 D2).
- **Moteur pur.** Rien dans `src/engine/` ni dans `src/checks/` n'importe `node:fs`, `node:dns`, `node:tls` ou `node:net`, ni ne lit l'horloge (`Date.now()`, `new Date()` sans argument) (ADR-001 D10).
- **Point d'écriture unique.** Seul `src/evidence/kernel.ts` écrit dans un jeu. Rien de brut n'est persisté (ADR-001 D9).
- **Seuils.** Aucun seuil numérique dans le code d'un check (ADR-002 D5).
- **Texte du RGESN.** Il n'est jamais retapé dans le code : le rapport le lit dans `docs/rgesn/rgesn-2024.json`. Les citations du mapping passent la règle 9.
- **Versions.** `package.json` : `0.1.0`. Schémas : `evidence/v1` et `evaluation/v1`. `mapping_rev` vaut 2 pour toute la tranche. Checks : `compression-texte@1`, `cache-nouvel-acces@1`, `https@1`, `tls-1-3@1`, `ipv6@1`.
- **Tests.** `node:test`, fichiers `*.test.ts` à côté du code. `npm test` et `npm run typecheck` passent à chaque commit. `npm run verify:referential` passe à chaque commit qui touche le mapping ou le registre.

## Review Focus

- **Un `ecoconception.yaml` fautif** (faute de frappe dans un champ, exigence inconnue, exigence répondue deux fois, YAML invalide). Attendu : une erreur qui nomme l'entrée, et aucune réponse prise en compte en silence. Test : Task 6.
- **Un jeu altéré ou tronqué** (ligne modifiée, ligne retirée, index absent). Attendu : `rejouer` refuse le jeu et nomme le fichier et la ligne. Test : Task 5.
- **Une ressource servie par un tiers** (CDN, outil de mesure d'audience) non compressée ou non mise en cache. Attendu : elle ne rend ni 6.3 ni 6.2 non conforme, mais reste jugée par 3.3. Tests : Tasks 10 et 11.
- **Une réponse sans corps ou lue dans le cache** (204, 304, redirection, ressource servie par le cache). Attendu : jamais comptée comme texte non compressé. Test : Task 10.
- **Une collecte incomplète** (étape en échec, profil chaud absent, itération manquante). Attendu : `erreur` ou `non_evalue`, jamais `conforme`. Test : Task 7.

---

### Task 1: Découpage de 6.2 et de 1.3, socle de la tranche

**Files :**
- Modify: `docs/rgesn-mapping.json`, `package.json`, `.gitignore`

**Interfaces :**
- Produces : les identifiants d'exigence `1.3/referent-identifie`, `1.3/contact-publie`, `6.2/cache-navigateur`, `6.2/strategie-cache-documentee` ; les noms de seuil `contenus-juges` (6.2) et `fichiers-texte` (6.3) ; le profil `chromium-chaud` requis par `6.2/cache-navigateur`.

- [ ] **Étape 1 : modifier `docs/rgesn-mapping.json`**
  - `mapping_rev` passe à `2`. `"1.3"` et `"6.2"` sortent de `a_decouper` (74 identifiants restent).
  - Les clés de `exigences` sont dans l'ordre officiel : `1.3`, `3.3`, `6.2`, `6.3`.
  - Ajouter, mot pour mot (apostrophes typographiques `’`) :

```json
"1.3": [
  {
    "id": "1.3/referent-identifie",
    "citations": [
      { "section": "moyen_de_test", "texte": "Vérifier les noms du ou des référents et les certifications ou qualifications obtenues." }
    ],
    "portee": [], "nature": "declaration", "maille": "service", "publication": false, "seuils": [], "checks": []
  },
  {
    "id": "1.3/contact-publie",
    "citations": [
      { "section": "moyen_de_test", "texte": "Le critère est validé si un contact (nominal ou générique) est précisé dans la déclaration d’écoconception du service ou tout autre document public aisément accessible." }
    ],
    "portee": [], "nature": "declaration", "maille": "service", "publication": true, "seuils": [], "checks": []
  }
],
"6.2": [
  {
    "id": "6.2/cache-navigateur",
    "citations": [
      { "section": "moyen_de_test", "texte": "Pour valider ce critère, un mécanisme de cache côté utilisateur est mis en place, quand la solution est pertinente." },
      { "section": "moyen_de_test", "texte": "accéder à plusieurs reprises au service et vérifier si les contenus sont récupérés à partir du cache plutôt que du serveur." }
    ],
    "portee": [
      { "section": "intitule", "texte": "dont il a le contrôle" },
      { "section": "mise_en_oeuvre", "texte": "Le critère 6.2 traite du cache côté client." }
    ],
    "nature": "mesure", "profils": ["chromium-chaud"], "maille": "etape", "publication": false,
    "seuils": [
      { "nom": "contenus-juges", "nature": "interprete", "justification": "La fiche demande un cache « quand la solution est pertinente », sans dire pour quels contenus. rgesn-audit juge les feuilles de style, les scripts, les images et les polices servis par un hôte sous contrôle du service : lors d'un nouvel accès, ils doivent venir du cache du navigateur, au besoin après revalidation. Les documents HTML et les réponses d'API ne sont pas jugés." }
    ],
    "checks": []
  },
  {
    "id": "6.2/strategie-cache-documentee",
    "citations": [
      { "section": "moyen_de_test", "texte": "Expliciter dans la déclaration d’écoconception du service la stratégie de cache frontend, y compris son optimisation au regard du type de contenu, du contexte d’application et des scénarios d’usage." },
      { "section": "mise_en_oeuvre", "texte": "La stratégie de cache doit être adaptée au contexte d’application, au type de contenus (images, fichiers CSS, JavaScript, etc.) qui sont transférés fréquemment depuis le serveur vers le client et au scénario d’usage." }
    ],
    "portee": [], "nature": "declaration", "maille": "service", "publication": true, "seuils": [], "checks": []
  }
]
```

  - Dans `6.3/compression-texte`, `seuils` devient :

```json
[
  { "nom": "fichiers-texte", "nature": "interprete", "justification": "La fiche cite « HTML, CSS, JavaScript par exemple », sans liste fermée. rgesn-audit juge toute réponse textuelle servie par un hôte sous contrôle du service : types MIME text/*, JavaScript, JSON, XML et SVG. Une réponse sans corps, ou lue dans le cache, n'est pas jugée." }
]
```

  - Les listes `checks` restent vides : les Tasks 10 et 11 les remplissent en même temps que le registre (règle 13).
- [ ] **Étape 2 : socle.** Dans `package.json` : `"version": "0.1.0"` et le script `"rgesn-audit": "node src/cli.ts"`. Dans `.gitignore` : la ligne `.rgesn-audit/`.
- [ ] **Étape 3 : vérifier.** `npm run verify:referential`. Attendu : `rule 9: ok` à `rule 13: ok`, et `a_decouper: 74 criteria`. Puis `npm test` et `npm run typecheck`. Attendu : PASS.
- [ ] **Étape 4 : commit**

```bash
git add docs/rgesn-mapping.json package.json .gitignore
git commit -m "feat(mapping): split 6.2 and 1.3 into requirements (mapping_rev 2)"
```

---

### Task 2: Forme canonique et identifiants

**Files :**
- Create: `src/evidence/canonical.ts`
- Test: `src/evidence/canonical.test.ts`

**Interfaces :**
- Produces :
  ```ts
  export type Id = string; // "sha256:" + 64 hex characters
  export function canonicalize(value: unknown): string; // RFC 8785, integers only
  export function hashOf(value: unknown): Id;           // sha256 of the canonical form, UTF-8
  export function contentId(record: object): Id;        // hashOf(record without its "id" field)
  export function rootOf(ids: readonly Id[]): Id;       // hashOf(sorted ids)
  ```

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { canonicalize, contentId, hashOf, rootOf } from "./canonical.ts";

test("sorts keys, keeps arrays in order, drops undefined", () => {
  assert.equal(canonicalize({ b: 1, a: [true, null, "é\n"], "€": { z: 0 }, skipped: undefined }), '{"a":[true,null,"é\\n"],"b":1,"€":{"z":0}}');
});
test("refuses anything that is not an integer, a string, a boolean, null, an array or a plain object", () => {
  for (const bad of [1.5, NaN, Infinity, 2 ** 53, 10n, () => 0, new Date(0), undefined]) assert.throws(() => canonicalize({ x: [bad] }), /x/);
});
test("hashes the canonical form", () => {
  assert.equal(hashOf({ a: 1 }), "sha256:015abd7f5cc57a2dd94b7590f04ad8084273905ee33ec5cebeae62276a97f862");
  assert.equal(hashOf([]), "sha256:4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945");
});
test("an id does not depend on the id field or on key order", () => {
  assert.equal(contentId({ id: "x", a: 1 }), hashOf({ a: 1 }));
  assert.equal(contentId({ b: 2, a: 1 }), contentId({ a: 1, b: 2 }));
});
test("a root does not depend on the order of the ids", () => {
  assert.equal(rootOf(["sha256:bb", "sha256:aa"]), "sha256:68b063b4168c6759edc61a789c9c2ecc2b8e75570c077ad770623e9c462066d2");
});
```

- [ ] **Étape 2 : vérifier l'échec.** `npm test`. Attendu : FAIL (module introuvable).
- [ ] **Étape 3 : implémenter.** Les chaînes et les clés se sérialisent avec `JSON.stringify` ; les clés se trient avec le tri par défaut des chaînes (unités UTF-16, comme le demande la RFC 8785). L'erreur d'une valeur refusée nomme son chemin (`x[0]`). Un objet qui n'est pas un objet simple (`Date`, `Map`…) est refusé.
- [ ] **Étape 4 : vérifier.** `npm test` et `npm run typecheck`. Attendu : PASS.
- [ ] **Étape 5 : commit**

```bash
git add src/evidence/canonical.ts src/evidence/canonical.test.ts
git commit -m "feat(evidence): canonical form and content ids"
```

---

### Task 3: Masquage

**Files :**
- Create: `src/evidence/masking.ts`
- Test: `src/evidence/masking.test.ts`

**Interfaces :**
- Produces :
  ```ts
  export const HEADER_WHITELIST: readonly string[]; // "age", "cache-control", "content-encoding", "content-length", "content-type", "expires", "vary"
  export function createTokenizer(key: Buffer): (value: string) => string; // first 8 hex characters of HMAC-SHA256(key, value)
  export function maskUrl(raw: string, tokenize: (value: string) => string): { url: string; jetons: string[] };
  export function maskHeaders(raw: Record<string, string>): Record<string, string>;
  export function findCanaries(text: string, canaries: readonly string[]): number[]; // indexes of the canaries found
  ```

**Règles (ADR-001 D9).**
- `maskUrl` garde le schéma, l'hôte et le port. Il retire `userinfo` et le fragment.
- Un segment de chemin, une fois décodé, est remplacé par `{id}` s'il a la forme d'un identifiant :
  - numérique : `/^\d+$/` ;
  - UUID : `/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i` ;
  - hexadécimal long : `/^[0-9a-f]{16,}$/i` ;
  - e-mail : `/^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/` ;
  - JWT : `/^eyJ[\w-]+\.[\w-]+\.[\w-]*$/`.
- La valeur non vide d'un paramètre devient `{v}` ; son nom est gardé. Un paramètre sans valeur reste tel quel.
- `jetons` liste un jeton par valeur remplacée, dans l'ordre de l'URL.
- `maskHeaders` met les noms en minuscules et ne garde que ceux de la liste blanche.
- `findCanaries` cherche chaque canari et sa forme `encodeURIComponent`, sans tenir compte de la casse.

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { createTokenizer, findCanaries, maskHeaders, maskUrl } from "./masking.ts";

const tokenize = createTokenizer(Buffer.alloc(32, 1));
const url = (raw: string) => maskUrl(raw, tokenize).url;

test("the example of ADR-001 D9", () => {
  assert.deepEqual(maskUrl("https://api.exemple.fr/entreprises/4521/salaries?email=a.martin%40acme.fr&page=2", tokenize), {
    url: "https://api.exemple.fr/entreprises/{id}/salaries?email={v}&page={v}",
    jetons: ["45ea779d", "10f0166e", "e132270b"],
  });
});
test("a token depends on the key of the run", () => {
  assert.equal(createTokenizer(Buffer.alloc(32, 2))("4521"), "1ffd5447");
});
test("removes userinfo and fragment, keeps the port", () => {
  assert.equal(url("https://user:pw@h.fr:8443/a?debug#frag"), "https://h.fr:8443/a?debug");
});
test("id-shaped segments", () => {
  for (const segment of ["4821300977", "3f2b8c1e-9a4d-4e2b-8c1e-9a4d4e2b8c1e", "0123456789abcdef0123", "a.martin%40acme.fr", "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc"])
    assert.equal(url(`https://h.fr/x/${segment}/y`), "https://h.fr/x/{id}/y", segment);
});
test("ordinary segments are kept", () => {
  for (const path of ["/static/app.3f9a2b1c.js", "/v2/salaries", "/2024-rapport", "/"]) assert.equal(url(`https://h.fr${path}`), `https://h.fr${path}`);
});
test("headers: lower-case names, whitelist only", () => {
  assert.deepEqual(maskHeaders({ "Cache-Control": "no-store", Authorization: "Bearer x", "Set-Cookie": "sid=1", "x-user-email": "a@b.fr", "content-type": "text/html" }),
    { "cache-control": "no-store", "content-type": "text/html" });
});
test("canaries are found raw, encoded and in any case", () => {
  assert.deepEqual(findCanaries("…/salaries/Camille-Martin?e=camille.martin%40temoin.test", ["4821300977", "camille-martin", "camille.martin@temoin.test"]), [1, 2]);
});
```

- [ ] **Étape 2 : vérifier l'échec.** `npm test`. Attendu : FAIL.
- [ ] **Étape 3 : implémenter** avec `URL`, `URLSearchParams` et `createHmac` de `node:crypto`.
- [ ] **Étape 4 : vérifier.** `npm test` et `npm run typecheck`. Attendu : PASS.
- [ ] **Étape 5 : commit**

```bash
git add src/evidence/masking.ts src/evidence/masking.test.ts
git commit -m "feat(evidence): URL and header masking, tokens, canary search"
```

---

### Task 4: Enregistrements et types de preuve

**Files :**
- Create: `src/evidence/records.ts`, `src/evidence/types.ts`
- Test: `src/evidence/types.test.ts`

**Interfaces :**
- Consumes : `Id` (Task 2) ; `maskUrl`, `maskHeaders` (Task 3) ; `Provenance`, `REQUIREMENT_ID` (`src/referential/`).
- Produces, dans `src/evidence/records.ts` :
  ```ts
  export const SCHEMA = "evidence/v1";
  export const REFERENCE_PROFILE = "chromium-froid";
  export const WARM_PROFILE = "chromium-chaud";
  export type Scope =
    | { niveau: "service" }
    | { niveau: "parcours"; parcours: string }
    | { niveau: "etape"; parcours: string; etape: string }
    | { niveau: "ressource"; parcours: string; etape: string; ressource: string };
  export function covers(outer: Scope, inner: Scope): boolean; // service ⊇ parcours ⊇ etape ⊇ ressource
  export type Coord = { profil: string | null; passe: "mesure" | null; iteration: number | null; seq: number };
  export type Plan = {
    schema: typeof SCHEMA; id: Id;
    profils: { nom: string; navigateur: string; session: "froide" | "chaude" }[];
    parcours: { id: string; critique: boolean; etapes: { id: string; definition: Id }[] }[];
    iterations: number;
  };
  export type Configuration = { hotes_controles: string[]; canaris: number }; // canaris: how many, never their values
  export type Context = {
    schema: typeof SCHEMA; id: Id; plan: Id; debut: string; // UTC ISO timestamp
    ancrage: { commit: string | null };
    outil: string; collecteurs: Record<string, number>;
    navigateur: { nom: string; version: string } | null;
    environnement: { plateforme: string; arch: string; node: string };
    configuration: Configuration;
  };
  export type Releve = {
    schema: typeof SCHEMA; id: Id; contexte: Id; collecteur: string; version: number;
    coord: { profil: string | null; passe: "mesure" | null; iteration: number | null };
    perimetre: Extract<Scope, { niveau: "service" | "etape" }>;
    statut: "ok" | "echec" | "ignore"; preuves: number; ignorees: number;
  };
  export type Evidence = {
    schema: typeof SCHEMA; id: Id; type: string; provenance: Provenance; contexte: Id; coord: Coord; perimetre: Scope;
    methode: { collecteur: string; version: number }; observe_le: string; validite?: { expire_le: string };
    diffusion: "exportable" | "interne"; charge: Record<string, unknown>;
  };
  export type EvidenceSet = { id: Id; plan: Plan; contextes: Context[]; releves: Releve[]; preuves: Evidence[] };
  /** What a collector hands to the kernel: nothing here is masked yet. */
  export type RawEvidence = {
    type: string; coord: Coord; perimetre: Extract<Scope, { niveau: "service" | "etape" }>;
    charge: Record<string, unknown>; validite?: { expire_le: string };
  };
  ```
- Produces, dans `src/evidence/types.ts` :
  ```ts
  export type FieldClass = "enum" | "hote" | "url" | "entetes" | "texte_libre" | "entier" | "booleen" | "jetons";
  export type FieldSpec = { classe: FieldClass; valeurs?: readonly string[]; motif?: RegExp; nullable?: boolean; optionnel?: boolean };
  export type EvidenceType = {
    type: string; provenance: Provenance; collecteur: string; version: number; niveau: "service" | "ressource";
    diffusion: "exportable"; champs: Record<string, FieldSpec>; identite: readonly string[];
    ressource?: (charge: Record<string, unknown>) => string; // required when niveau is "ressource"
  };
  export function defineType(spec: EvidenceType): EvidenceType;
  export const EVIDENCE_TYPES: Readonly<Record<string, EvidenceType>>;
  export function prepare(raw: RawEvidence, tokenize: (value: string) => string): { perimetre: Scope; charge: Record<string, unknown> };
  ```

**Les cinq types.**

| Type | Provenance, collecteur, niveau | Identité | Champs (classe) |
|---|---|---|---|
| `reseau.requete` | mesure, `reseau@1`, ressource | `methode`, `url` | `methode` (enum : GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS) ; `url` (url) ; `url_jetons` (jetons) ; `type_ressource` (enum : Document, Stylesheet, Image, Media, Font, Script, TextTrack, XHR, Fetch, Prefetch, EventSource, WebSocket, Manifest, SignedExchange, Ping, CSPViolationReport, Preflight, FedCM, Other) ; `statut` (entier) ; `protocole` (enum, motif `/^[a-z0-9.\/+-]+$/`) ; `type_mime` (enum, motif `/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/`, nullable) ; `encodage` (enum, motif `/^[a-z0-9, -]+$/`, nullable) ; `origine` (enum : reseau, revalidation, cache) ; `octets_transferes`, `octets_decodes` (entier) ; `entetes` (entetes) |
| `hote.dns` | mesure, `hote@1`, service | `hote` | `hote` (hote) ; `litteral` (booleen) ; `adresses_ipv4`, `adresses_ipv6` (entier) |
| `hote.tls` | mesure, `hote@1`, service | `hote`, `port` | `hote` (hote) ; `port` (entier) ; `protocole` (enum : TLSv1.2, TLSv1.3) |
| `declaration.reponse` | declaration, `declaration@1`, service | `exigence` | `exigence` (enum, motif `REQUIREMENT_ID`) ; `decision` (enum : conforme, non_conforme) ; `justification`, `par` (texte_libre) ; `publication` (texte_libre, optionnel) ; `le` (enum, motif `/^\d{4}-\d{2}-\d{2}$/`) |
| `declaration.confirmation` | declaration, `declaration@1`, service | `exigence` | `exigence`, `justification`, `par`, `le` comme ci-dessus ; `decision` (enum : conforme, non_conforme, na) ; `proposition` (enum, motif `/^sha256:[0-9a-f]{64}$/`) |

**Règles.**
- `defineType` refuse un champ `enum` sans `valeurs` ni `motif`, un champ `texte_libre` hors provenance `declaration`, et un type de niveau `ressource` sans fonction `ressource` (ADR-001 D9, point 3).
- `prepare` valide puis masque :
  - type inconnu, champ inconnu, champ manquant, valeur hors de sa classe : une erreur qui nomme le type et le champ, sans jamais citer la valeur ;
  - `url` est masquée par `maskUrl`, qui produit aussi `url_jetons` : le collecteur ne fournit pas ce champ ;
  - `entetes` passe par `maskHeaders` ; un `hote` est mis en minuscules ;
  - pour un type de niveau `ressource`, le périmètre reçu est une étape, et le périmètre rendu ajoute `ressource`, calculée sur la charge masquée (`"GET https://…/{id}"`) ;
  - pour un type de niveau `service`, le périmètre reçu doit être `{ niveau: "service" }`.

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { covers } from "./records.ts";
import { defineType, EVIDENCE_TYPES, prepare } from "./types.ts";

const tokenize = () => "t";
const step = { niveau: "etape", parcours: "p", etape: "a" } as const;
const coord = { profil: "chromium-froid", passe: "mesure", iteration: 1, seq: 1 } as const;
const requete = { methode: "GET", url: "https://app.test/salaries/4821300977?email=a%40b.fr", type_ressource: "Fetch", statut: 200, protocole: "h2",
  type_mime: "application/json", encodage: null, origine: "reseau", octets_transferes: 412338, octets_decodes: 412017,
  entetes: { "Cache-Control": "no-store", Cookie: "sid=1" } };

test("a request is masked and scoped to its resource", () => {
  const { perimetre, charge } = prepare({ type: "reseau.requete", coord, perimetre: step, charge: requete }, tokenize);
  assert.deepEqual(perimetre, { ...step, niveau: "ressource", ressource: "GET https://app.test/salaries/{id}?email={v}" });
  assert.equal(charge.url, "https://app.test/salaries/{id}?email={v}");
  assert.deepEqual(charge.url_jetons, ["t", "t"]);
  assert.deepEqual(charge.entetes, { "cache-control": "no-store" });
});
test("errors name the type and the field, never the value", () => {
  const bad = (charge: object, pattern: RegExp) => assert.throws(() => prepare({ type: "reseau.requete", coord, perimetre: step, charge: { ...requete, ...charge } }, tokenize), pattern);
  bad({ statut: 200.5 }, /reseau\.requete.*statut/);
  bad({ methode: "TRACE" }, /reseau\.requete.*methode/);
  bad({ corps: "secret-body" }, /reseau\.requete.*corps/);
  assert.throws(() => prepare({ type: "reseau.requete", coord, perimetre: step, charge: { ...requete, type_mime: "secret value" } }, tokenize), (error: Error) => !error.message.includes("secret value"));
  assert.throws(() => prepare({ type: "x.y", coord, perimetre: step, charge: {} }, tokenize), /unknown evidence type "x\.y"/);
  assert.throws(() => prepare({ type: "hote.dns", coord, perimetre: step, charge: { hote: "app.test", litteral: false, adresses_ipv4: 1, adresses_ipv6: 0 } }, tokenize), /hote\.dns.*service/);
});
test("a type cannot leave a string field without a class", () => {
  const base = { type: "t.x", provenance: "mesure", collecteur: "t", version: 1, niveau: "service", diffusion: "exportable", identite: [] } as const;
  assert.throws(() => defineType({ ...base, champs: { libre: { classe: "enum" } } }), /libre/);
  assert.throws(() => defineType({ ...base, champs: { note: { classe: "texte_libre" } } }), /texte_libre/);
});
test("the slice has five types", () => {
  assert.deepEqual(Object.keys(EVIDENCE_TYPES).sort(), ["declaration.confirmation", "declaration.reponse", "hote.dns", "hote.tls", "reseau.requete"]);
});
test("scopes nest", () => {
  const resource = { ...step, niveau: "ressource", ressource: "GET x" } as const;
  assert.ok(covers({ niveau: "service" }, resource) && covers(step, resource) && covers({ niveau: "parcours", parcours: "p" }, step));
  assert.ok(!covers(resource, step) && !covers({ niveau: "etape", parcours: "p", etape: "b" }, resource));
});
```

- [ ] **Étape 2 : vérifier l'échec.** `npm test`. Attendu : FAIL.
- [ ] **Étape 3 : implémenter** `records.ts` puis `types.ts`.
- [ ] **Étape 4 : vérifier.** `npm test` et `npm run typecheck`. Attendu : PASS.
- [ ] **Étape 5 : commit**

```bash
git add src/evidence/records.ts src/evidence/types.ts src/evidence/types.test.ts
git commit -m "feat(evidence): records and the five evidence types of the slice"
```

---

### Task 5: Noyau d'écriture et lecture d'un jeu

**Files :**
- Create: `src/evidence/kernel.ts`, `src/evidence/store.ts`
- Test: `src/evidence/kernel.test.ts`

**Interfaces :**
- Consumes : Tasks 2, 3 et 4.
- Produces, dans `src/evidence/kernel.ts` :
  ```ts
  export type KernelOptions = { directory: string; canaries?: readonly string[]; now?: () => Date; tokenKey?: Buffer };
  export class CanaryLeak extends Error { canari: number; fichier: string; ligne: number }
  export type SetWriter = {
    writePlan(plan: Omit<Plan, "schema" | "id">): Id;
    writeContext(context: Omit<Context, "schema" | "id" | "plan">): Id; // after writePlan
    emit(raw: RawEvidence): Id;                                          // after writeContext
    record(releve: Omit<Releve, "schema" | "id" | "contexte">): Id;
    close(): { id: Id; directory: string };
    abort(): void; // deletes the working directory: a run that fails leaves nothing behind
  };
  export function openSet(options: KernelOptions): SetWriter;
  ```
- Produces, dans `src/evidence/store.ts` :
  ```ts
  export function readSet(directory: string): { jeu: EvidenceSet; avertissements: string[] };
  ```

**Règles (ADR-001 D8 et D9).**
- `options.directory` est la racine `.rgesn-audit`. Le noyau écrit dans `<directory>/jeux/.en-cours-<8 hex>/`. `close()` renomme ce dossier en `<directory>/jeux/<64 hex de l'identifiant du jeu>/` et rend ce chemin.
- Fichiers : `plan.json`, `contextes.jsonl`, `releves.jsonl`, `preuves.jsonl`, `preuves.interne.jsonl` (vide dans la tranche), `index.json`. Chaque enregistrement est sa forme canonique sur une ligne.
- `index.json` vaut `{ schema, plan, contextes: [ids], racines: { releves, preuves, preuves_internes } }`. L'identifiant du jeu est `hashOf(index)`.
- `emit` : `prepare`, puis l'enveloppe (`schema`, `type`, `provenance`, `contexte`, `coord`, `perimetre`, `methode` et `diffusion` du type, `observe_le` = `now().toISOString()`, `validite`, `charge`), puis `contentId`, puis l'ajout au fichier. Une preuve déjà écrite (même identifiant) n'est pas réécrite.
- La clé des jetons est tirée au hasard (32 octets) si `tokenKey` est absent. Elle n'est jamais écrite.
- `openSet` refuse un canari de moins de 8 caractères : un canari court se retrouve par hasard dans un identifiant hexadécimal ou dans un nombre d'octets, et ferait échouer des audits sains. Le message donne son rang, pas sa valeur (`canary 0 is shorter than 8 characters`).
- `abort()` supprime le dossier de travail.
- `close()` cherche les canaris dans tous les fichiers du jeu. À la première occurrence, il supprime le dossier de travail et lève `CanaryLeak`. Le message donne le rang du canari, le fichier et la ligne, jamais la valeur.
- `readSet` :
  - refuse un dossier sans `index.json` (`set not closed`) et un `schema` autre que `evidence/v1` ;
  - recalcule l'identifiant de chaque enregistrement et les trois racines ; un écart lève une erreur qui nomme le fichier et la ligne (`preuves.jsonl line 2: id does not match content`, `preuves.jsonl: root does not match index.json`) ;
  - calcule `jeu.id` par `hashOf(index)` : le dossier peut avoir été renommé ;
  - rend les enregistrements dans l'ordre des fichiers ;
  - écarte les preuves d'un type inconnu, avec un avertissement par type : `unknown evidence type "x.y": 2 records ignored` (ADR-001 D3).

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { CanaryLeak, openSet } from "./kernel.ts";
import { readSet } from "./store.ts";

const step = { niveau: "etape", parcours: "p", etape: "a" } as const;
const requete = (url: string, seq = 1) => ({ type: "reseau.requete", perimetre: step, coord: { profil: "chromium-froid", passe: "mesure", iteration: 1, seq } as const,
  charge: { methode: "GET", url, type_ressource: "Script", statut: 200, protocole: "h2", type_mime: "text/javascript", encodage: "gzip", origine: "reseau",
    octets_transferes: 100, octets_decodes: 300, entetes: { "Cache-Control": "max-age=60", Authorization: "Bearer x" } } });
function write(options: { canaries?: string[]; urls?: string[]; tokenKey?: Buffer } = {}) {
  const directory = mkdtempSync(join(tmpdir(), "rgesn-audit-"));
  const set = openSet({ directory, canaries: options.canaries, now: () => new Date("2026-12-02T10:00:00.000Z"), tokenKey: options.tokenKey ?? Buffer.alloc(32, 1) });
  set.writePlan({ profils: [{ nom: "chromium-froid", navigateur: "chromium", session: "froide" }], iterations: 1,
    parcours: [{ id: "p", critique: true, etapes: [{ id: "a", definition: "sha256:" + "0".repeat(64) }] }] });
  set.writeContext({ debut: "2026-12-02T10:00:00.000Z", ancrage: { commit: null }, outil: "0.1.0", collecteurs: { reseau: 1 }, navigateur: null,
    environnement: { plateforme: "test", arch: "test", node: "24" }, configuration: { hotes_controles: ["app.test"], canaris: options.canaries?.length ?? 0 } });
  (options.urls ?? ["https://app.test/salaries/4821300977?email=a%40b.fr", "https://app.test/app.js"]).forEach((url, index) => set.emit(requete(url, index + 1)));
  set.record({ collecteur: "reseau", version: 1, coord: { profil: "chromium-froid", passe: "mesure", iteration: 1 }, perimetre: step, statut: "ok", preuves: 2, ignorees: 0 });
  return { directory, set };
}

test("a written set reads back whole, under the name of its id", () => {
  const { set } = write();
  const closed = set.close();
  const { jeu, avertissements } = readSet(closed.directory);
  assert.equal(closed.id, "sha256:" + basename(closed.directory));
  assert.equal(jeu.id, closed.id);
  assert.deepEqual([jeu.preuves.length, jeu.releves.length, jeu.contextes.length, avertissements.length], [2, 1, 1, 0]);
  assert.deepEqual(readdirSync(closed.directory).sort(), ["contextes.jsonl", "index.json", "plan.json", "preuves.interne.jsonl", "preuves.jsonl", "releves.jsonl"]);
});
test("nothing raw reaches the disk", () => {
  const closed = write().set.close();
  const text = readdirSync(closed.directory).map((file) => readFileSync(join(closed.directory, file), "utf8")).join("\n");
  for (const raw of ["4821300977", "a%40b.fr", "a@b.fr", "Bearer", "authorization"]) assert.ok(!text.toLowerCase().includes(raw.toLowerCase()), raw);
  assert.ok(text.includes("GET https://app.test/salaries/{id}?email={v}"));
});
test("same inputs, same set id; another token key, another id", () => {
  assert.equal(write().set.close().id, write().set.close().id);
  assert.notEqual(write().set.close().id, write({ tokenKey: Buffer.alloc(32, 2) }).set.close().id);
});
test("a canary that masking missed fails the run and deletes the set", () => {
  const { directory, set } = write({ canaries: ["4821300977", "camille-martin"], urls: ["https://app.test/salaries/camille-martin"] });
  assert.throws(() => set.close(), (error: unknown) => error instanceof CanaryLeak && error.canari === 1 && !error.message.includes("camille"));
  assert.deepEqual(readdirSync(join(directory, "jeux")), []);
});
test("a modified or missing line is refused, with its file and line", () => {
  const closed = write().set.close();
  const file = join(closed.directory, "preuves.jsonl");
  const lines = readFileSync(file, "utf8").trimEnd().split("\n");
  writeFileSync(file, [lines[0], lines[1]!.replace('"statut":200', '"statut":201')].join("\n") + "\n");
  assert.throws(() => readSet(closed.directory), /preuves\.jsonl line 2: id does not match content/);
  writeFileSync(file, lines[0] + "\n");
  assert.throws(() => readSet(closed.directory), /preuves\.jsonl: root does not match index\.json/);
});
test("a set that was never closed is refused", () => {
  const { directory } = write();
  const working = join(directory, "jeux", readdirSync(join(directory, "jeux"))[0]!);
  assert.ok(existsSync(working));
  assert.throws(() => readSet(working), /set not closed/);
});
test("a canary too short to be searched is refused; an aborted set leaves nothing", () => {
  assert.throws(() => openSet({ directory: mkdtempSync(join(tmpdir(), "rgesn-audit-")), canaries: ["4821300977", "4821300"] }), /canary 1 is shorter than 8 characters/);
  const { directory, set } = write();
  set.abort();
  assert.deepEqual(readdirSync(join(directory, "jeux")), []);
});
```

  Ajouter un dernier test, `an unknown evidence type is ignored with a warning` : il écrit un jeu à la main (un plan, un contexte, deux preuves de type `x.y` aux identifiants et à la racine justes, calculés avec `contentId` et `rootOf`), puis vérifie `jeu.preuves.length === 0` et `avertissements` égal à `['unknown evidence type "x.y": 2 records ignored']`.

- [ ] **Étape 2 : vérifier l'échec.** `npm test`. Attendu : FAIL.
- [ ] **Étape 3 : implémenter** `kernel.ts` puis `store.ts`, avec les fonctions synchrones de `node:fs`.
- [ ] **Étape 4 : vérifier.** `npm test` et `npm run typecheck`. Attendu : PASS.
- [ ] **Étape 5 : commit**

```bash
git add src/evidence/kernel.ts src/evidence/store.ts src/evidence/kernel.test.ts
git commit -m "feat(evidence): kernel as the single write point, reading a set back"
```

---

### Task 6: `ecoconception.yaml`

**Files :**
- Modify: `package.json`, `package-lock.json` (`npm install yaml`)
- Create: `src/declaration/yaml.ts`
- Test: `src/declaration/yaml.test.ts`

**Interfaces :**
- Consumes : `RawEvidence` (Task 4), `Mapping` (`src/referential/types.ts`).
- Produces : `parseDeclarations(text: string, mapping: Mapping): { preuves: RawEvidence[]; erreurs: string[] }`.

**Format, `version: 1` (T9).**

```yaml
version: 1
reponses:
  - exigence: "1.3/contact-publie"
    decision: conforme            # conforme | non_conforme
    justification: "Le contact figure dans la déclaration publiée."
    publication: "Référente écoconception : ecoconception@exemple.fr"
    par: "équipe produit"
    le: 2026-11-20
    expire_le: 2027-11-20
confirmations:
  - exigence: "3.3/ipv6"
    decision: conforme            # conforme | non_conforme | na
    proposition: "sha256:db296d73efc543366a0b2e5cc550043fe9b77d8ff98d1287b9bfee3c807ea1d2"
    justification: "Parcours déroulés depuis un poste sans IPv4."
    par: "équipe infra"
    le: 2026-11-20
    expire_le: 2027-05-20
```

**Règles.**
- Racine : `version` vaut `1` ; seules les clés `version`, `reponses` et `confirmations` existent. Les deux listes sont facultatives.
- Tous les champs montrés sont obligatoires et non vides, sauf `publication`. Un champ inconnu est une erreur.
- `publication` est obligatoire quand l'exigence a `publication: true` dans le mapping et que la décision est `conforme` : c'est le texte à publier (ADR-002, vocabulaire).
- `le` et `expire_le` sont des dates réelles au format `AAAA-MM-JJ`, avec `expire_le >= le`. Le schéma par défaut de `yaml` les lit comme des chaînes.
- Une exigence inconnue du mapping est une erreur. Une exigence répondue deux fois dans `reponses`, ou confirmée deux fois, aussi.
- Chaque erreur nomme son entrée : `reponses[1] (6.3/compression-texte): unknown field "decison"`. Un YAML invalide donne une seule erreur, avec la ligne signalée par l'analyseur.
- À la moindre erreur, `preuves` est vide.
- Chaque entrée valide devient une preuve `declaration.reponse` ou `declaration.confirmation` : périmètre `{ niveau: "service" }`, `coord` `{ profil: null, passe: null, iteration: null, seq }` (`seq` : rang dans le fichier, à partir de 1, réponses puis confirmations), `validite.expire_le`, et les autres champs dans `charge`.

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseDeclarations } from "./yaml.ts";

const mapping = JSON.parse(readFileSync("docs/rgesn-mapping.json", "utf8"));
const entry = (overrides: Record<string, string | null> = {}) => {
  const fields: Record<string, string | null> = { exigence: '"1.3/contact-publie"', decision: "conforme", justification: '"Contact publié."',
    publication: '"ecoconception@exemple.fr"', par: '"équipe produit"', le: "2026-11-20", expire_le: "2027-11-20", ...overrides };
  return "  - " + Object.entries(fields).filter(([, value]) => value !== null).map(([key, value]) => `${key}: ${value}`).join("\n    ");
};
const parse = (...entries: string[]) => parseDeclarations(`version: 1\nreponses:\n${entries.join("\n")}\n`, mapping);

test("a valid answer becomes a service-level declaration", () => {
  const { preuves, erreurs } = parse(entry());
  assert.deepEqual(erreurs, []);
  assert.deepEqual(preuves, [{ type: "declaration.reponse", perimetre: { niveau: "service" }, coord: { profil: null, passe: null, iteration: null, seq: 1 },
    validite: { expire_le: "2027-11-20" },
    charge: { exigence: "1.3/contact-publie", decision: "conforme", justification: "Contact publié.", publication: "ecoconception@exemple.fr", par: "équipe produit", le: "2026-11-20" } }]);
});
const cases: [string, string[], RegExp][] = [
  ["typo in a field", [entry({ decison: "conforme" })], /reponses\[0\] \(1\.3\/contact-publie\): unknown field "decison"/],
  ["unknown requirement", [entry({ exigence: '"1.3/inconnue"' })], /reponses\[0\] \(1\.3\/inconnue\): unknown requirement/],
  ["answered twice", [entry(), entry()], /reponses\[1\] \(1\.3\/contact-publie\): already answered/],
  ["missing expiry", [entry({ expire_le: null })], /reponses\[0\].*expire_le/],
  ["expiry before the date", [entry({ expire_le: "2026-01-01" })], /reponses\[0\].*expire_le/],
  ["not a real date", [entry({ le: "2026-02-30" })], /reponses\[0\].*\ble\b/],
  ["text to publish is missing", [entry({ publication: null })], /reponses\[0\].*publication/],
  ["a decision outside the list", [entry({ decision: "na" })], /reponses\[0\].*decision/],
];
for (const [name, entries, pattern] of cases) {
  test(`refuses: ${name}`, () => {
    const { preuves, erreurs } = parse(...entries);
    assert.match(erreurs.join("\n"), pattern);
    assert.deepEqual(preuves, []);
  });
}
test("invalid YAML is one error with its line", () => {
  assert.match(parseDeclarations("version: 1\nreponses:\n  - exigence: [", mapping).erreurs.join(), /line 3/);
});
test("root: version 1 and known keys only", () => {
  assert.match(parseDeclarations("version: 2\n", mapping).erreurs.join(), /version/);
  assert.match(parseDeclarations("version: 1\nna: []\n", mapping).erreurs.join(), /unknown field "na"/);
});
test("a confirmation carries the fingerprint it confirms", () => {
  const text = `version: 1\nconfirmations:\n  - exigence: "3.3/ipv6"\n    decision: na\n    proposition: "sha256:${"a".repeat(64)}"\n    justification: "x"\n    par: "y"\n    le: 2026-11-20\n    expire_le: 2027-05-20\n`;
  const { preuves, erreurs } = parseDeclarations(text, mapping);
  assert.deepEqual(erreurs, []);
  assert.equal(preuves[0]!.type, "declaration.confirmation");
  assert.equal(preuves[0]!.charge.proposition, "sha256:" + "a".repeat(64));
  assert.match(parseDeclarations(text.replace("sha256:", "sha1:"), mapping).erreurs.join(), /confirmations\[0\].*proposition/);
});
```

- [ ] **Étape 2 : vérifier l'échec.** `npm install yaml`, puis `npm test`. Attendu : FAIL.
- [ ] **Étape 3 : implémenter** avec `parse` du paquet `yaml` (options par défaut).
- [ ] **Étape 4 : vérifier.** `npm test` et `npm run typecheck`. Attendu : PASS.
- [ ] **Étape 5 : commit**

```bash
git add package.json package-lock.json src/declaration
git commit -m "feat(declaration): read ecoconception.yaml into declaration evidence"
```

---

### Task 7: Moteur — cellules, relevés et constats de mesure

**Files :**
- Create: `src/engine/types.ts`, `src/engine/requirement.ts`, `src/testing/sets.ts`
- Modify: `src/checks/registry.ts`
- Test: `src/engine/requirement.test.ts`

**Interfaces :**
- Consumes : Tasks 2 et 4 ; `Requirement`, `Provenance` (`src/referential/types.ts`) ; `CheckDefinition` (`src/checks/registry.ts`).
- Produces, dans `src/engine/types.ts` :
  ```ts
  export type Issue = "conforme" | "non_conforme" | "sans_objet";
  export type Verdict = "conforme" | "non_conforme" | "na";
  export type State = "non_evalue" | "a_confirmer" | "evalue" | "erreur";
  export type Motif = { code: string; sujet: string | null }; // sujet: comparison key of what the reason is about
  export type Cell = { profil: string | null; parcours: string | null; etape: string | null; critique: boolean }; // all null: the service cell
  export type CheckInput = { cellule: Cell; preuves: readonly Evidence[]; configuration: Configuration };
  export type CheckOutcome = { issue: Issue; force: "etabli" | "propose"; preuves: Id[]; motifs: Motif[] };
  export type Finding = {
    id: Id; exigence: string; check: string; profil: string | null; iteration: number | null; perimetre: Scope;
    issue: Issue; force: "etabli" | "propose"; provenance: Provenance; preuves: Id[]; motifs: Motif[];
    remediation: { modele: string } | null; // the check name, for a non_conforme or proposed finding
  };
  export type Contradiction = {
    nature: "inter_provenance" | "instabilite" | "proposition_contredite";
    cellule: { profil: string | null; parcours: string | null; etape: string | null }; retenu: Id; ecarte: Id;
  };
  export type RequirementResult = {
    exigence: string; etat: State; verdict: Verdict | null; verdict_propose: Verdict | null; provenance: Provenance | null;
    empreinte_proposition: Id | null; motifs_proposition: Motif[];
    couverture: { cellules_critiques: number; couvertes: number };
    constats: Id[]; contradictions: Contradiction[];
    confirmation: { preuve: Id; statut: "retenue" | "proposition_modifiee" | "echue" } | null;
  };
  ```
- Produces, dans `src/checks/registry.ts` : `export type Check = CheckDefinition & { run(input: CheckInput): CheckOutcome };` et `export const CHECKS: readonly Check[] = [];`.
- Produces, dans `src/engine/requirement.ts` :
  ```ts
  export type RequirementInput = { jeu: EvidenceSet; checks: readonly Check[]; configuration: Configuration; date_evaluation: string };
  export function cellsOf(requirement: Requirement, plan: Plan): Cell[];
  export function evaluateRequirement(requirement: Requirement, input: RequirementInput): { resultat: RequirementResult; constats: Finding[] };
  ```
- Produces, dans `src/testing/sets.ts` (utilitaire de test) :
  ```ts
  export type CellRef = { profil?: string; parcours: string; etape: string; iteration?: number }; // defaults: "chromium-froid", 1
  export type SetSpec = { iterations?: number; profils?: string[]; hotes_controles?: string[]; debut?: string;
    parcours?: { id: string; critique: boolean; etapes: string[] }[] };
  // defaults: 1 iteration; ["chromium-froid"]; ["app.test"]; "2026-12-02T10:00:00.000Z";
  // parcours "p" (critique, étapes "a" et "b") et "q" (non critique, étape "c")
  export function makeSet(spec?: SetSpec): {
    requete(cell: CellRef, charge?: Record<string, unknown>): Evidence; // already masked; seq counts per cell and iteration
    hote(type: "hote.dns" | "hote.tls", charge: Record<string, unknown>, profil?: string): Evidence;
    declaration(type: "declaration.reponse" | "declaration.confirmation", charge: Record<string, unknown>, expire_le: string): Evidence;
    releve(collecteur: string, statut: "ok" | "echec" | "ignore", cell?: CellRef | { profil: string }): Releve; // no parcours: service level
    relevesOk(): void; // "reseau" ok on every cell and iteration, "hote" ok for every profile
    build(): EvidenceSet; // can be called again after more evidence was added
  };
  export function requirement(id: string, overrides?: Partial<Requirement>): Requirement; // citations [{ moyen_de_test, "x" }], no check
  export function criterion(id: string, priorite: Priority, applicable_a_tous: boolean): Criterion;
  export const stubCheck: Check;
  ```
  - Charge par défaut d'une requête : `{ methode: "GET", url: "https://app.test/x", url_jetons: [], type_ressource: "Script", statut: 200, protocole: "h2", type_mime: "text/javascript", encodage: "gzip", origine: "reseau", octets_transferes: 100, octets_decodes: 300, entetes: {} }`. Son périmètre est la ressource `"<methode> <url>"`.
  - Charge par défaut d'une réponse : `{ decision: "conforme", justification: "j", par: "p", le: "2026-11-20" }` ; d'une confirmation : la même, plus `proposition`.
  - Les identifiants sont calculés par `contentId`.
  - `stubCheck` : `id: "stub@1"`, provenance `mesure`, `reads: ["reseau.requete"]`, `motifs: ["ko", "a_verifier"]`, `canEstablishConforme: true`. Il rend :
    - `sans_objet` établi s'il ne reçoit aucune preuve ;
    - `non_conforme` établi si une preuve a `statut: 500`, avec un motif `{ code: "ko", sujet: <ressource> }` par preuve fautive ;
    - sinon `conforme` proposé, motif `{ code: "a_verifier", sujet: null }`, si une preuve a `statut: 202` ;
    - sinon `conforme` établi.
    Dans tous les cas, `preuves` liste les identifiants reçus.

**Règles (ADR-001 D1 et D4, lus avec T4, T7 et T15).**
1. **Cellules.** Maille `etape` : une cellule par étape du plan et par profil requis (`requirement.profils`, sinon `REFERENCE_PROFILE`), critique si son parcours l'est. Un profil requis absent du plan donne quand même ses cellules. Maille `service` : une seule cellule, critique, aux trois champs `null`. Une exigence de maille `service` qui cite un check lève une erreur.
2. **Appel d'un check.** Pour chaque cellule et chaque itération de 1 à `plan.iterations`, le moteur regarde d'abord les relevés des collecteurs des types lus (`check.reads`, collecteur donné par `EVIDENCE_TYPES`) :
   - type de niveau `ressource` : le relevé de la cellule pour ce profil, la passe `mesure` et cette itération ;
   - type de niveau `service` : le relevé de périmètre service du même profil.

   Un relevé `echec` marque la cellule en échec. Un relevé absent ou `ignore` laisse l'itération sans constat. Si tous sont `ok`, le check est appelé.
3. **Preuves passées au check.** Seulement les types de `check.reads` : les preuves de la cellule pour cette itération, et les preuves de périmètre service dont le profil est celui de la cellule ou `null`.
4. **Constat.** Le résultat du check devient un `Finding` : `exigence`, `check`, `profil`, `iteration`, périmètre de l'étape, provenance du check, `remediation: { modele: <nom du check sans @n> }` si l'issue est `non_conforme` ou si la force est `propose`, sinon `null`. `preuves` et `motifs` sont triés.
5. **Constat retenu par cellule.** Parmi les constats établis qui couvrent la cellule (`covers`, et même profil ou profil `null`) : la provenance la plus forte (`mesure` > `configuration` > `declaration`), puis `non_conforme` > `conforme` > `sans_objet`. Un constat de mesure `conforme` ou `sans_objet` ne compte que si la cellule a un constat établi pour chacune de ses itérations.
6. **Résultat, premier cas qui s'applique** (cette tâche : a, b, c, f) :
   - a. une cellule, critique ou non, a un constat retenu `non_conforme` : `evalue`, `non_conforme`, provenance de ce constat ;
   - b. une cellule critique est en échec : `erreur` ;
   - c. toutes les cellules critiques ont un constat retenu, dont au moins un `conforme` : `evalue`, `conforme`, avec la plus faible des provenances retenues ;
   - f. sinon : `non_evalue`.
7. **Instabilité.** Dans une même cellule, un constat de mesure établi d'issue opposée au constat retenu (`conforme` contre `non_conforme`) donne une contradiction `instabilite` (ADR-001 D6).
8. `couverture.couvertes` compte les cellules critiques qui ont un constat retenu. `resultat.constats` liste, triés, les identifiants de tous les constats de l'exigence. Le tableau `constats` rendu à côté du résultat suit l'ordre des cellules, puis des itérations.

- [ ] **Étape 1 : écrire l'utilitaire `src/testing/sets.ts`** tel que décrit dans Interfaces.
- [ ] **Étape 2 : écrire les tests qui échouent**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Check } from "../checks/registry.ts";
import type { EvidenceSet } from "../evidence/records.ts";
import { makeSet, requirement, stubCheck } from "../testing/sets.ts";
import { cellsOf, evaluateRequirement } from "./requirement.ts";

const R = requirement("9.1/stub", { nature: "mesure", maille: "etape", checks: ["stub@1"] });
const A = { parcours: "p", etape: "a" }, B = { parcours: "p", etape: "b" }, C = { parcours: "q", etape: "c" };
const run = (jeu: EvidenceSet, checks: readonly Check[] = [stubCheck], req = R) =>
  evaluateRequirement(req, { jeu, checks, configuration: jeu.contextes[0]!.configuration, date_evaluation: "2026-12-02" });
const summary = (jeu: EvidenceSet) => { const { resultat } = run(jeu); return [resultat.etat, resultat.verdict, resultat.provenance]; };

test("cells: one per step and required profile, critical like their journey", () => {
  const plan = makeSet().build().plan;
  assert.deepEqual(cellsOf(R, plan), [
    { profil: "chromium-froid", parcours: "p", etape: "a", critique: true },
    { profil: "chromium-froid", parcours: "p", etape: "b", critique: true },
    { profil: "chromium-froid", parcours: "q", etape: "c", critique: false }]);
  assert.deepEqual(cellsOf(requirement("9.2/d", { maille: "service" }), plan), [{ profil: null, parcours: null, etape: null, critique: true }]);
  assert.throws(() => cellsOf(requirement("9.2/d", { maille: "service", checks: ["stub@1"] }), plan), /service.*check/);
});
test("every critical cell conforme: evalue, conforme, mesure", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B);
  const { resultat, constats } = run(s.build());
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.provenance], ["evalue", "conforme", "mesure"]);
  assert.deepEqual(resultat.couverture, { cellules_critiques: 2, couvertes: 2 });
  assert.deepEqual(constats.map((c) => [c.perimetre, c.issue, c.remediation]), [A, B, C].map((cell, i) => [{ niveau: "etape", ...cell }, i < 2 ? "conforme" : "sans_objet", null]));
});
test("one counter-example is enough, even on a non-critical cell", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B); s.requete(C, { statut: 500 });
  const { resultat, constats } = run(s.build());
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.provenance], ["evalue", "non_conforme", "mesure"]);
  const finding = constats.find((c) => c.issue === "non_conforme")!;
  assert.deepEqual(finding.motifs, [{ code: "ko", sujet: "GET https://app.test/x" }]);
  assert.deepEqual(finding.remediation, { modele: "stub" });
});
test("a failed relevé is an error on a critical cell only", () => {
  const s = makeSet(); s.releve("reseau", "ok", A); s.releve("reseau", "echec", B); s.releve("reseau", "ok", C); s.requete(A);
  assert.deepEqual(summary(s.build()), ["erreur", null, null]);
  const t = makeSet(); t.releve("reseau", "ok", A); t.releve("reseau", "ok", B); t.releve("reseau", "echec", C); t.requete(A); t.requete(B);
  assert.deepEqual(summary(t.build()), ["evalue", "conforme", "mesure"]);
});
test("a counter-example wins over a failed relevé", () => {
  const s = makeSet(); s.releve("reseau", "ok", A); s.releve("reseau", "echec", B); s.requete(A, { statut: 500 });
  assert.deepEqual(summary(s.build()), ["evalue", "non_conforme", "mesure"]);
});
test("a missing or ignored relevé never gives conforme", () => {
  const s = makeSet(); s.releve("reseau", "ok", A); s.releve("reseau", "ignore", B); s.requete(A); s.requete(B);
  assert.deepEqual(summary(s.build()), ["non_evalue", null, null]);
  const t = makeSet(); t.releve("reseau", "ok", A); t.requete(A); t.requete(B);
  assert.deepEqual(summary(t.build()), ["non_evalue", null, null]);
});
test("a cell that lacks one iteration is not conforme", () => {
  const s = makeSet({ iterations: 2 });
  for (const cell of [A, B, C]) s.releve("reseau", "ok", cell);
  s.releve("reseau", "ok", { ...A, iteration: 2 }); s.requete(A); s.requete(B); s.requete({ ...A, iteration: 2 });
  assert.deepEqual(summary(s.build()), ["non_evalue", null, null]);
});
test("two iterations that disagree: non_conforme, with an instabilite contradiction", () => {
  const s = makeSet({ iterations: 2 }); s.relevesOk();
  s.requete(A); s.requete({ ...A, iteration: 2 }, { statut: 500 }); s.requete(B); s.requete({ ...B, iteration: 2 });
  const { resultat, constats } = run(s.build());
  assert.deepEqual([resultat.etat, resultat.verdict], ["evalue", "non_conforme"]);
  const of = (iteration: number) => constats.find((c) => c.perimetre.niveau === "etape" && c.perimetre.etape === "a" && c.iteration === iteration)!.id;
  assert.deepEqual(resultat.contradictions, [{ nature: "instabilite", cellule: { profil: "chromium-froid", ...A }, retenu: of(2), ecarte: of(1) }]);
});
test("a required profile that was not collected: non_evalue", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B);
  const warm = requirement("9.1/stub", { nature: "mesure", maille: "etape", checks: ["stub@1"], profils: ["chromium-chaud"] });
  assert.equal(run(s.build(), [stubCheck], warm).resultat.etat, "non_evalue");
});
test("a check sees only the types it reads, and service evidence of its own profile", () => {
  const seen: string[][] = [];
  const spy: Check = { ...stubCheck, reads: ["reseau.requete", "hote.dns"], run: (input) => { seen.push(input.preuves.map((p) => `${p.type}/${p.coord.profil}`)); return stubCheck.run(input); } };
  const s = makeSet({ profils: ["chromium-froid", "chromium-chaud"] }); s.relevesOk(); s.requete(A);
  s.hote("hote.dns", { hote: "app.test", litteral: false, adresses_ipv4: 1, adresses_ipv6: 1 }, "chromium-froid");
  s.hote("hote.dns", { hote: "app.test", litteral: false, adresses_ipv4: 1, adresses_ipv6: 1 }, "chromium-chaud");
  s.hote("hote.tls", { hote: "app.test", port: 443, protocole: "TLSv1.3" }, "chromium-froid");
  s.declaration("declaration.reponse", { exigence: "9.1/stub" }, "2027-01-01");
  run(s.build(), [spy]);
  assert.deepEqual(seen[0]!.sort(), ["hote.dns/chromium-froid", "reseau.requete/chromium-froid"]);
});
test("a check is not called when the relevé of a service-level collector failed", () => {
  let calls = 0;
  const spy: Check = { ...stubCheck, reads: ["reseau.requete", "hote.dns"], run: (input) => { calls++; return stubCheck.run(input); } };
  const s = makeSet(); for (const cell of [A, B, C]) s.releve("reseau", "ok", cell); s.releve("hote", "echec", { profil: "chromium-froid" });
  assert.equal(run(s.build(), [spy]).resultat.etat, "erreur");
  assert.equal(calls, 0);
});
```

- [ ] **Étape 3 : vérifier l'échec.** `npm test`. Attendu : FAIL.
- [ ] **Étape 4 : implémenter** `types.ts`, le type `Check` dans le registre, puis `requirement.ts`.
- [ ] **Étape 5 : vérifier.** `npm test`, `npm run typecheck` et `npm run verify:referential`. Attendu : PASS.
- [ ] **Étape 6 : commit**

```bash
git add src/engine src/testing src/checks/registry.ts
git commit -m "feat(engine): cells, relevés and measured findings of a requirement"
```

---

### Task 8: Moteur — réponses déclarées, propositions, confirmations, contradictions

**Files :**
- Modify: `src/engine/requirement.ts`
- Test: `src/engine/declared.test.ts`

**Interfaces :**
- Consumes : Task 7 ; `hashOf` (Task 2).
- Produces : le même `evaluateRequirement`, complété. Le niveau atteignable et les cas restants d'ADR-001 D4 et D5.

**Règles (ADR-001 D4 à D6, ADR-000 D6, ADR-002 D4, lus avec T6, T9 et T14).**
1. **Niveau atteignable.** La provenance la plus forte parmi les checks de l'exigence, ou `declaration` si elle n'en cite aucun.
2. **Réponse déclarée.** Chaque preuve `declaration.reponse` de l'exigence devient un constat du check `declaration@1` : périmètre service, profil et itération `null`, provenance `declaration`, issue = la décision, `preuves` = la preuve.
   - Si `validite.expire_le` est antérieure à `date_evaluation`, la force est `propose` et le motif `{ code: "declaration_echue", sujet: null }`. Sinon la force est `etabli`.
3. **Niveau.** Un constat établi dont la provenance est plus faible que le niveau atteignable n'est pas retenu. Il ne sert qu'aux contradictions (règle 7).
4. **Cas e, avant le cas f.** L'exigence est `a_confirmer` si chaque cellule critique a un constat retenu ou une proposition qui la couvre, et si l'un de ces deux cas se présente :
   - il reste au moins une proposition : `verdict_propose` vaut `non_conforme` si l'une d'elles le propose, sinon `conforme` ; `motifs_proposition` réunit, sans doublon et triés, les motifs des propositions ;
   - tous les constats retenus sont `sans_objet` : `verdict_propose` vaut `na`, avec le motif `{ code: "tout_sans_objet", sujet: null }`.
5. **Empreinte.** `empreinte_proposition = hashOf({ exigence, verdict: verdict_propose, motifs: motifs_proposition })`. Elle ne contient ni identifiant de preuve ni valeur mesurée.
6. **Confirmation.** Une preuve `declaration.confirmation` de l'exigence n'agit que si l'exigence est `a_confirmer` :
   - même empreinte et non échue : `evalue`, verdict = la décision, provenance `declaration`, `confirmation.statut: "retenue"` ; elle devient un constat `declaration@1` établi (issue `sans_objet` pour une décision `na`) ;
   - autre empreinte : l'exigence reste `a_confirmer`, statut `proposition_modifiee` ;
   - échue : l'exigence reste `a_confirmer`, statut `echue`.
7. **Contradictions.** Pour chaque cellule, tout constat établi d'issue opposée au constat retenu (`conforme` contre `non_conforme`) : `inter_provenance` si les provenances diffèrent, `instabilite` sinon. Une confirmation retenue dont la décision est l'inverse du verdict proposé donne une seule contradiction `proposition_contredite` : le constat retenu est la confirmation, le constat écarté est la première proposition (ordre des cellules, puis des itérations), et la cellule est celle de cette proposition. Une contradiction ne change ni l'état ni le verdict.
8. Les constats de déclaration s'ajoutent à la fin du tableau `constats`, réponses puis confirmation.

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import type { EvidenceSet } from "../evidence/records.ts";
import type { Requirement } from "../referential/types.ts";
import { makeSet, requirement, stubCheck } from "../testing/sets.ts";
import { evaluateRequirement } from "./requirement.ts";

const MEASURED = requirement("9.1/stub", { nature: "mesure", maille: "etape", checks: ["stub@1"] });
const DECLARED = requirement("9.2/declare", { nature: "declaration", maille: "service" });
const A = { parcours: "p", etape: "a" }, B = { parcours: "p", etape: "b" };
const run = (req: Requirement, jeu: EvidenceSet, date = "2026-12-02") =>
  evaluateRequirement(req, { jeu, checks: [stubCheck], configuration: jeu.contextes[0]!.configuration, date_evaluation: date });
const summary = (req: Requirement, jeu: EvidenceSet, date?: string) => { const { resultat } = run(req, jeu, date); return [resultat.etat, resultat.verdict, resultat.provenance]; };
const STUB_FINGERPRINT = "sha256:0437ea4ef201747f5d7358a918c6cc8d03f5d57c91c217489ea974593acb7a9a";

test("a requirement without check is established by a declared answer", () => {
  const s = makeSet(); s.declaration("declaration.reponse", { exigence: "9.2/declare" }, "2027-01-01");
  assert.deepEqual(summary(DECLARED, s.build()), ["evalue", "conforme", "declaration"]);
  const t = makeSet(); t.declaration("declaration.reponse", { exigence: "9.2/declare", decision: "non_conforme" }, "2027-01-01");
  assert.deepEqual(summary(DECLARED, t.build()), ["evalue", "non_conforme", "declaration"]);
  assert.deepEqual(summary(DECLARED, makeSet().build()), ["non_evalue", null, null]);
});
test("an answer is valid through its expiry day, then becomes a proposal", () => {
  const s = makeSet(); s.declaration("declaration.reponse", { exigence: "9.2/declare" }, "2026-12-02");
  assert.deepEqual(summary(DECLARED, s.build(), "2026-12-02"), ["evalue", "conforme", "declaration"]);
  const { resultat } = run(DECLARED, s.build(), "2026-12-03");
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.verdict_propose], ["a_confirmer", null, "conforme"]);
  assert.deepEqual(resultat.motifs_proposition, [{ code: "declaration_echue", sujet: null }]);
});
test("a declared answer does not fill a measurement gap", () => {
  const s = makeSet(); s.declaration("declaration.reponse", { exigence: "9.1/stub" }, "2027-01-01");
  assert.deepEqual(summary(MEASURED, s.build()), ["non_evalue", null, null]);
});
test("a measure that contradicts a declared answer wins, and the contradiction is reported", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A, { statut: 500 }); s.requete(B);
  const declared = s.declaration("declaration.reponse", { exigence: "9.1/stub" }, "2027-01-01");
  const { resultat, constats } = run(MEASURED, s.build());
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.provenance], ["evalue", "non_conforme", "mesure"]);
  const measured = constats.find((c) => c.issue === "non_conforme")!;
  const answer = constats.find((c) => c.check === "declaration@1")!;
  assert.deepEqual(answer.preuves, [declared.id]);
  assert.deepEqual(resultat.contradictions, [{ nature: "inter_provenance", cellule: { profil: "chromium-froid", ...A }, retenu: measured.id, ecarte: answer.id }]);
});
test("a proposal waits for a human, with a fingerprint that ignores evidence ids", () => {
  const build = (debut: string) => { const s = makeSet({ debut }); s.relevesOk(); s.requete(A, { statut: 202 }); s.requete(B, { statut: 202 }); return s; };
  const { resultat } = run(MEASURED, build("2026-12-02T10:00:00.000Z").build());
  assert.deepEqual([resultat.etat, resultat.verdict_propose, resultat.empreinte_proposition], ["a_confirmer", "conforme", STUB_FINGERPRINT]);
  assert.equal(run(MEASURED, build("2026-12-09T08:00:00.000Z").build()).resultat.empreinte_proposition, STUB_FINGERPRINT);
});
test("a proposal on one critical cell and nothing on the other: non_evalue", () => {
  const s = makeSet(); s.releve("reseau", "ok", A); s.requete(A, { statut: 202 });
  assert.equal(run(MEASURED, s.build()).resultat.etat, "non_evalue");
});
test("a confirmation with the current fingerprint establishes the verdict", () => {
  const confirm = (charge: Record<string, unknown>, expire = "2027-01-01") => {
    const s = makeSet(); s.relevesOk(); s.requete(A, { statut: 202 }); s.requete(B, { statut: 202 });
    const proof = s.declaration("declaration.confirmation", { exigence: "9.1/stub", proposition: STUB_FINGERPRINT, ...charge }, expire);
    return { ...run(MEASURED, s.build()), proof };
  };
  const kept = confirm({});
  assert.deepEqual([kept.resultat.etat, kept.resultat.verdict, kept.resultat.provenance], ["evalue", "conforme", "declaration"]);
  assert.deepEqual(kept.resultat.confirmation, { preuve: kept.proof.id, statut: "retenue" });
  const changed = confirm({ proposition: "sha256:" + "0".repeat(64) });
  assert.deepEqual([changed.resultat.etat, changed.resultat.confirmation!.statut], ["a_confirmer", "proposition_modifiee"]);
  const expired = confirm({}, "2026-12-01");
  assert.deepEqual([expired.resultat.etat, expired.resultat.confirmation!.statut], ["a_confirmer", "echue"]);
  const against = confirm({ decision: "non_conforme" });
  assert.deepEqual([against.resultat.etat, against.resultat.verdict], ["evalue", "non_conforme"]);
  assert.deepEqual(against.resultat.contradictions.map((c) => c.nature), ["proposition_contredite"]);
});
test("nothing to judge anywhere proposes na, which a confirmation can settle", () => {
  const s = makeSet(); s.relevesOk();
  const { resultat } = run(MEASURED, s.build());
  assert.deepEqual([resultat.etat, resultat.verdict_propose, resultat.motifs_proposition], ["a_confirmer", "na", [{ code: "tout_sans_objet", sujet: null }]]);
  s.declaration("declaration.confirmation", { exigence: "9.1/stub", decision: "na", proposition: resultat.empreinte_proposition }, "2027-01-01");
  assert.deepEqual(summary(MEASURED, s.build()), ["evalue", "na", "declaration"]);
});
test("a confirmation does not touch a requirement that is not waiting", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A, { statut: 500 }); s.requete(B);
  s.declaration("declaration.confirmation", { exigence: "9.1/stub", proposition: STUB_FINGERPRINT }, "2027-01-01");
  const { resultat } = run(MEASURED, s.build());
  assert.deepEqual([resultat.etat, resultat.verdict, resultat.confirmation], ["evalue", "non_conforme", null]);
});
```

- [ ] **Étape 2 : vérifier l'échec.** `npm test`. Attendu : FAIL sur ces tests, PASS sur ceux de la Task 7.
- [ ] **Étape 3 : implémenter** les règles 1 à 7 dans `requirement.ts`.
- [ ] **Étape 4 : vérifier.** `npm test` et `npm run typecheck`. Attendu : PASS.
- [ ] **Étape 5 : commit**

```bash
git add src/engine
git commit -m "feat(engine): declared answers, proposals, confirmations and contradictions"
```

---

### Task 9: Moteur — critères, indicateurs, agrégats, évaluation

**Files :**
- Modify: `src/engine/types.ts`
- Create: `src/engine/evaluate.ts`
- Test: `src/engine/evaluate.test.ts`

**Interfaces :**
- Consumes : Tasks 7 et 8 ; `Referential`, `Mapping`, `WEIGHTS` (`src/referential/types.ts`).
- Produces, dans `src/engine/types.ts` :
  ```ts
  export type CriterionResult = { id: string; etat: State; verdict: Verdict | null; verdict_propose: Verdict | null; provenance: Provenance | null; exigences: RequirementResult[] };
  export type Ratio = { numerateur: number; denominateur: number };
  export type Aggregate = { profil: string; parcours: string; etape: string; metrique: "requetes" | "octets_transferes"; n: number; min: number; mediane: number; max: number; instable: boolean };
  export type Evaluation = {
    schema: "evaluation/v1"; id: Id;
    entrees: { jeu: Id; rgesn: string; mapping_rev: number; checks: string[]; date_evaluation: string; configuration: Id; outil: string };
    criteres: CriterionResult[]; constats: Finding[]; agregats: Aggregate[];
    indicateurs: { couverture_evaluation: Ratio; couverture_automatique: Ratio; score: Ratio };
  };
  ```
- Produces, dans `src/engine/evaluate.ts` :
  ```ts
  export type EvaluateInput = { jeu: EvidenceSet; referentiel: Referential; mapping: Mapping; checks: readonly Check[]; outil: string; date_evaluation?: string; configuration?: Configuration };
  export function evaluate(input: EvaluateInput): Evaluation;
  ```

**Règles (ADR-001 D4, D7 et D10, ADR-000 D4 et D5, lus avec T8 et T12).**
- Un jeu qui n'a pas exactement un contexte est refusé.
- `date_evaluation` vaut par défaut les dix premiers caractères de `contexte.debut`. `configuration` vaut par défaut celle du contexte.
- `entrees.checks` liste, triés, les identifiants des checks reçus. `entrees.configuration` est `hashOf(configuration)`.
- `criteres` contient tous les critères du référentiel, dans son ordre. Un critère de `a_decouper` est `non_evalue`, sans exigence.
- Rang d'une exigence, du plus faible au plus fort : `na`, `conforme`, `a_confirmer`, `non_evalue`, `erreur`, `non_conforme`. Le critère prend le rang le plus fort de ses exigences.
- Un critère `applicable_a_tous` dont toutes les exigences sont `na` passe en `erreur`.
- Critère `a_confirmer` : `verdict_propose` vaut `non_conforme` si une exigence le propose, sinon `conforme`.
- Provenance d'un critère `conforme` ou `na` : la plus faible de ses exigences. D'un critère `non_conforme` : celle de sa première exigence `non_conforme`, dans l'ordre du mapping. Dans les autres états : `null`.
- Indicateurs, où « applicable » désigne un critère dont le verdict n'est pas `na` :
  - `couverture_evaluation` : critères applicables à l'état `evalue` / critères applicables ;
  - `couverture_automatique` : critères applicables `evalue` dont toutes les exigences ont une provenance `mesure` ou `configuration` / critères applicables ;
  - `score` : somme de `WEIGHTS[priorite] * 4` des critères `evalue` et `conforme` / la même somme sur les critères applicables.
- `agregats` : pour chaque cellule qui a au moins un relevé `reseau` à `ok`, et pour chaque métrique. `requetes` est le nombre de preuves `reseau.requete` de l'itération, `octets_transferes` leur somme. `n` compte les itérations au relevé `ok`, `mediane` est la valeur de rang `ceil(n / 2)`, `instable` vaut `min !== max`. Tri par profil, parcours, étape, métrique.
- `constats` est trié par identifiant. `id` est `contentId` de l'évaluation.

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Mapping, Referential } from "../referential/types.ts";
import { criterion, makeSet, requirement, stubCheck } from "../testing/sets.ts";
import { evaluate } from "./evaluate.ts";

const referentiel: Referential = { rgesn: "rgesn@2024", poppler: "x", sources: [], familles: [],
  criteres: [criterion("9.1", "Prioritaire", false), criterion("9.2", "Recommandé", true), criterion("9.3", "Modéré", false)] };
const mapping: Mapping = { rgesn: "rgesn@2024", mapping_rev: 2, retires: [], a_decouper: ["9.3"], exigences: {
  "9.1": [requirement("9.1/stub", { nature: "mesure", maille: "etape", checks: ["stub@1"] }), requirement("9.1/declare", { maille: "service" })],
  "9.2": [requirement("9.2/declare", { maille: "service" })] } };
const A = { parcours: "p", etape: "a" }, B = { parcours: "p", etape: "b" };
const run = (s: ReturnType<typeof makeSet>, overrides = {}) => evaluate({ jeu: s.build(), referentiel, mapping, checks: [stubCheck], outil: "0.1.0", ...overrides });
const answer = (s: ReturnType<typeof makeSet>, exigence: string, charge = {}, expire = "2027-01-01") => s.declaration("declaration.reponse", { exigence, ...charge }, expire);
const states = (s: ReturnType<typeof makeSet>) => run(s).criteres.map((c) => [c.id, c.etat, c.verdict ?? c.verdict_propose, c.provenance]);

test("the worst requirement decides, and a criterion not yet split is non_evalue", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B); answer(s, "9.2/declare");
  assert.deepEqual(states(s), [["9.1", "non_evalue", null, null], ["9.2", "evalue", "conforme", "declaration"], ["9.3", "non_evalue", null, null]]);
  assert.deepEqual(run(s).criteres[2]!.exigences, []);
});
test("a conforme criterion shows its weakest provenance", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B); answer(s, "9.1/declare"); answer(s, "9.2/declare");
  assert.deepEqual(states(s)[0], ["9.1", "evalue", "conforme", "declaration"]);
});
test("non_conforme wins over an error, and shows the provenance of what establishes it", () => {
  const s = makeSet(); s.releve("reseau", "echec", A); s.releve("reseau", "ok", B); answer(s, "9.1/declare", { decision: "non_conforme" });
  assert.deepEqual(states(s)[0], ["9.1", "evalue", "non_conforme", "declaration"]);
});
test("a_confirmer means that only a human confirmation is missing", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A, { statut: 202 }); s.requete(B, { statut: 202 }); answer(s, "9.1/declare");
  assert.deepEqual(states(s)[0], ["9.1", "a_confirmer", "conforme", null]);
});
test("indicators are integer fractions, the score in quarter points", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B); answer(s, "9.1/declare"); answer(s, "9.2/declare");
  assert.deepEqual(run(s).indicateurs, { couverture_evaluation: { numerateur: 2, denominateur: 3 },
    couverture_automatique: { numerateur: 0, denominateur: 3 }, score: { numerateur: 11, denominateur: 15 } });
});
test("a criterion that is na leaves the calculation; na on a criterion applicable to all is an error", () => {
  const na = (s: ReturnType<typeof makeSet>, exigence: string, index: number) => {
    const fingerprint = run(s).criteres[index]!.exigences.find((e) => e.exigence === exigence)!.empreinte_proposition;
    s.declaration("declaration.confirmation", { exigence, decision: "na", proposition: fingerprint }, "2027-01-01");
  };
  const s = makeSet(); s.relevesOk(); answer(s, "9.1/declare", {}, "2026-01-01"); answer(s, "9.2/declare");
  na(s, "9.1/stub", 0); na(s, "9.1/declare", 0);
  assert.deepEqual(states(s)[0], ["9.1", "evalue", "na", "declaration"]);
  assert.deepEqual(run(s).indicateurs.score, { numerateur: 5, denominateur: 9 });
  const t = makeSet(); answer(t, "9.2/declare", {}, "2026-01-01"); na(t, "9.2/declare", 1);
  assert.deepEqual(states(t)[1], ["9.2", "erreur", null, null]);
});
test("aggregates: counts per iteration, low median, instability", () => {
  const s = makeSet({ iterations: 3 }); s.relevesOk();
  for (const [iteration, count] of [[1, 2], [2, 2], [3, 3]] as const) for (let i = 0; i < count; i++) s.requete({ ...A, iteration }, { url: `https://app.test/${i}` });
  assert.deepEqual(run(s).agregats.filter((a) => a.etape === "a"), [
    { profil: "chromium-froid", parcours: "p", etape: "a", metrique: "octets_transferes", n: 3, min: 200, mediane: 200, max: 300, instable: true },
    { profil: "chromium-froid", parcours: "p", etape: "a", metrique: "requetes", n: 3, min: 2, mediane: 2, max: 3, instable: true }]);
});
test("same inputs, same evaluation id; the date and the configuration are inputs", () => {
  const s = makeSet(); s.relevesOk(); s.requete(A); s.requete(B);
  const first = run(s);
  assert.equal(first.id, run(s).id);
  assert.match(first.id, /^sha256:[0-9a-f]{64}$/);
  assert.deepEqual([first.entrees.date_evaluation, first.entrees.checks, first.entrees.mapping_rev], ["2026-12-02", ["stub@1"], 2]);
  assert.notEqual(first.id, run(s, { date_evaluation: "2027-06-01" }).id);
  assert.notEqual(first.id, run(s, { configuration: { hotes_controles: ["autre.test"], canaris: 0 } }).id);
});
test("an evaluation holds only integers, and no timestamp", () => {
  const s = makeSet({ iterations: 2 }); s.relevesOk(); s.requete(A); s.requete(B);
  const numbers: number[] = [];
  const text = JSON.stringify(run(s), (_key, value) => { if (typeof value === "number") numbers.push(value); return value; });
  assert.ok(numbers.length > 0 && numbers.every(Number.isInteger));
  assert.doesNotMatch(text, /T\d\d:\d\d/);
});
test("a set with two contexts is refused", () => {
  const jeu = makeSet().build();
  assert.throws(() => evaluate({ jeu: { ...jeu, contextes: [jeu.contextes[0]!, jeu.contextes[0]!] }, referentiel, mapping, checks: [stubCheck], outil: "0.1.0" }), /one context/);
});
```

- [ ] **Étape 2 : vérifier l'échec.** `npm test`. Attendu : FAIL.
- [ ] **Étape 3 : implémenter** `evaluate`.
- [ ] **Étape 4 : vérifier.** `npm test` et `npm run typecheck`. Attendu : PASS.
- [ ] **Étape 5 : commit**

```bash
git add src/engine
git commit -m "feat(engine): criteria, indicators, aggregates and the evaluation record"
```

---

### Task 10: Checks 6.3 et 6.2

**Files :**
- Create: `src/checks/network.ts`, `src/checks/compression-texte.ts`, `src/checks/cache-nouvel-acces.ts`
- Modify: `src/checks/registry.ts`, `docs/rgesn-mapping.json`
- Test: `src/checks/network.test.ts`

**Interfaces :**
- Consumes : `Check`, `CheckInput`, `CheckOutcome` (Task 7).
- Produces, dans `src/checks/network.ts` :
  ```ts
  export function hostOf(url: string): string;                               // "app.test", "127.0.0.1", "[::1]"
  export function originOf(url: string): { scheme: "http" | "https"; hote: string; port: number }; // default ports 80 and 443
  export function isControlled(url: string, configuration: Configuration): boolean;
  export function isText(mime: string | null): boolean;
  export function resourceOf(evidence: Evidence): string;                    // perimetre.ressource
  ```
- Produces : `compressionTexte: Check` et `cacheNouvelAcces: Check`, ajoutés à `CHECKS`.

**Règles.**
- `isText` : `/^(text\/.+|application\/(javascript|x-javascript|json|xml)|image\/svg\+xml|.+\+(json|xml))$/`.
- `compression-texte@1` (provenance `mesure`, lit `reseau.requete`, motif `texte_non_compresse`, peut établir `conforme`) :
  - juge les requêtes d'un hôte sous contrôle dont le type MIME est textuel, `origine` vaut `reseau` et `octets_decodes > 0` ;
  - une requête jugée dont `encodage` est `null` ou `identity` donne un motif `{ code: "texte_non_compresse", sujet: <ressource> }` ;
  - `non_conforme` s'il y a un motif, `sans_objet` si rien n'est jugé, sinon `conforme`. Toujours établi.
- `cache-nouvel-acces@1` (provenance `mesure`, lit `reseau.requete`, motif `ressource_retelechargee`, peut établir `conforme`) :
  - juge les requêtes d'un hôte sous contrôle dont `type_ressource` vaut `Stylesheet`, `Script`, `Image` ou `Font` ;
  - une requête jugée dont `origine` vaut `reseau` donne un motif `{ code: "ressource_retelechargee", sujet: <ressource> }` ; `cache` et `revalidation` sont acceptés ;
  - même conclusion que ci-dessus.
- `preuves` liste les identifiants des requêtes jugées.
- Dans le mapping : `6.3/compression-texte` cite `["compression-texte@1"]` et `6.2/cache-navigateur` cite `["cache-nouvel-acces@1"]`, dans le même commit que le registre (règle 13).

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Check } from "./registry.ts";
import { makeSet } from "../testing/sets.ts";
import { cacheNouvelAcces } from "./cache-nouvel-acces.ts";
import { compressionTexte } from "./compression-texte.ts";
import { isText, originOf } from "./network.ts";

const cell = { profil: "chromium-froid", parcours: "p", etape: "a", critique: true };
const configuration = { hotes_controles: ["app.test"], canaris: 0 };
const judge = (check: Check, ...charges: Record<string, unknown>[]) => {
  const s = makeSet();
  const preuves = charges.map((charge, index) => s.requete({ parcours: "p", etape: "a" }, { url: `https://app.test/r${index}`, ...charge }));
  const outcome = check.run({ cellule: cell, preuves, configuration });
  return [outcome.issue, outcome.force, outcome.motifs.map((m) => `${m.code} ${m.sujet}`)];
};
const text = { type_mime: "text/javascript", encodage: null };

const compression: [string, Record<string, unknown>[], unknown[]][] = [
  ["uncompressed script", [text], ["non_conforme", "etabli", ["texte_non_compresse GET https://app.test/r0"]]],
  ["identity is not a compression", [{ ...text, encodage: "identity" }], ["non_conforme", "etabli", ["texte_non_compresse GET https://app.test/r0"]]],
  ["gzip and brotli", [{ ...text, encodage: "gzip" }, { ...text, encodage: "br" }], ["conforme", "etabli", []]],
  ["uncompressed JSON and SVG", [{ type_mime: "application/json", encodage: null }, { type_mime: "image/svg+xml", encodage: null }],
    ["non_conforme", "etabli", ["texte_non_compresse GET https://app.test/r0", "texte_non_compresse GET https://app.test/r1"]]],
  ["an image is not text", [{ type_mime: "image/png", encodage: null }], ["sans_objet", "etabli", []]],
  ["read from the cache", [{ ...text, origine: "cache" }], ["sans_objet", "etabli", []]],
  ["no body: 204, 304, redirect", [{ ...text, statut: 204, octets_decodes: 0 }, { ...text, statut: 304, origine: "revalidation", octets_decodes: 0 }, { ...text, statut: 302, octets_decodes: 0 }], ["sans_objet", "etabli", []]],
  ["a third party is not under control", [{ ...text, url: "https://cdn.test/lib.js" }], ["sans_objet", "etabli", []]],
  ["no MIME type", [{ type_mime: null, encodage: null }], ["sans_objet", "etabli", []]],
  ["nothing at all", [], ["sans_objet", "etabli", []]],
];
for (const [name, charges, expected] of compression) test(`compression-texte: ${name}`, () => assert.deepEqual(judge(compressionTexte, ...charges), expected));

const cache: [string, Record<string, unknown>[], unknown[]][] = [
  ["from the cache or revalidated", [{ origine: "cache" }, { origine: "revalidation", statut: 304 }], ["conforme", "etabli", []]],
  ["downloaded again", [{ origine: "cache" }, { origine: "reseau" }], ["non_conforme", "etabli", ["ressource_retelechargee GET https://app.test/r1"]]],
  ["style sheets, images and fonts are judged", ["Stylesheet", "Image", "Font"].map((type_ressource) => ({ type_ressource })),
    ["non_conforme", "etabli", [0, 1, 2].map((i) => `ressource_retelechargee GET https://app.test/r${i}`)]],
  ["documents and API answers are not judged", [{ type_ressource: "Document" }, { type_ressource: "Fetch" }, { type_ressource: "XHR" }], ["sans_objet", "etabli", []]],
  ["a third party is not under control", [{ url: "https://cdn.test/lib.js" }], ["sans_objet", "etabli", []]],
];
for (const [name, charges, expected] of cache) test(`cache-nouvel-acces: ${name}`, () => assert.deepEqual(judge(cacheNouvelAcces, ...charges), expected));

test("helpers", () => {
  assert.deepEqual(["text/html", "application/json", "application/ld+json", "image/svg+xml", "image/png", "font/woff2", null].map(isText), [true, true, true, true, false, false, false]);
  assert.deepEqual(originOf("https://app.test/a/{id}?x={v}"), { scheme: "https", hote: "app.test", port: 443 });
  assert.deepEqual(originOf("http://127.0.0.1:8787/"), { scheme: "http", hote: "127.0.0.1", port: 8787 });
});
test("the registry declares what the checks read", () => {
  for (const check of [compressionTexte, cacheNouvelAcces]) assert.deepEqual([check.provenance, check.reads, check.canEstablishConforme], ["mesure", ["reseau.requete"], true]);
});
```

- [ ] **Étape 2 : vérifier l'échec.** `npm test`. Attendu : FAIL.
- [ ] **Étape 3 : implémenter** les trois modules, ajouter les deux checks à `CHECKS`, modifier les deux listes `checks` du mapping.
- [ ] **Étape 4 : vérifier.** `npm test`, `npm run typecheck` et `npm run verify:referential`. Attendu : PASS, règles 9 à 13 `ok`.
- [ ] **Étape 5 : commit**

```bash
git add src/checks docs/rgesn-mapping.json
git commit -m "feat(checks): compression-texte@1 for 6.3 and cache-nouvel-acces@1 for 6.2"
```

---

### Task 11: Checks 3.3

**Files :**
- Create: `src/checks/https.ts`, `src/checks/tls-1-3.ts`, `src/checks/ipv6.ts`
- Modify: `src/checks/registry.ts`, `docs/rgesn-mapping.json`
- Test: `src/checks/protocols.test.ts`

**Interfaces :**
- Consumes : Task 7 ; `hostOf`, `originOf`, `resourceOf` (Task 10).
- Produces : `https: Check`, `tls13: Check`, `ipv6: Check`, ajoutés à `CHECKS`.

**Règles.** Ces trois checks jugent toutes les requêtes de la cellule, tiers compris : la fiche demande que le service ne fasse « appel à aucun service tiers IPv4-only ».
- `https@1` (lit `reseau.requete`, motif `requete_en_http`, peut établir `conforme`) : une requête dont le schéma est `http` donne `{ code: "requete_en_http", sujet: <ressource> }`.
- `tls-1-3@1` (lit `reseau.requete` et `hote.tls`, motifs `origine_sans_tls` et `tls_1_3_non_negocie`, peut établir `conforme`). Pour chaque origine distincte de la cellule :
  - schéma `http` : `{ code: "origine_sans_tls", sujet: "http://<hote>:<port>" }` ;
  - schéma `https` : la preuve `hote.tls` du même hôte et du même port ; un protocole autre que `TLSv1.3` donne `{ code: "tls_1_3_non_negocie", sujet: "<hote>:<port>" }` ;
  - une origine `https` sans preuve `hote.tls` lève une erreur : le relevé `hote` était `ok`, la preuve doit exister.
- `ipv6@1` (lit `reseau.requete` et `hote.dns`, motifs `hote_sans_ipv6` et `sans_test_ipv4_desactive`, `canEstablishConforme: false`). Pour chaque hôte distinct de la cellule :
  - `adresses_ipv6` vaut 0 : `{ code: "hote_sans_ipv6", sujet: <hote> }`, et le résultat est `non_conforme` établi ;
  - sinon le résultat est `conforme` **proposé**, motif `{ code: "sans_test_ipv4_desactive", sujet: null }` (ADR-002 D4, exemple 1) ;
  - un hôte sans preuve `hote.dns` lève une erreur.
- Sans requête : `sans_objet` établi. `preuves` liste les requêtes et les preuves d'hôte lues.
- Dans le mapping : `3.3/https` cite `["https@1"]`, `3.3/tls-1-3` cite `["tls-1-3@1"]`, `3.3/ipv6` cite `["ipv6@1"]`.

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Check } from "./registry.ts";
import { makeSet } from "../testing/sets.ts";
import { https } from "./https.ts";
import { ipv6 } from "./ipv6.ts";
import { tls13 } from "./tls-1-3.ts";

const cell = { profil: "chromium-froid", parcours: "p", etape: "a", critique: true };
const configuration = { hotes_controles: ["app.test"], canaris: 0 };
const dns = (hote: string, adresses_ipv6: number) => ["hote.dns", { hote, litteral: false, adresses_ipv4: 1, adresses_ipv6 }] as const;
const tls = (hote: string, protocole: string, port = 443) => ["hote.tls", { hote, port, protocole }] as const;
const judge = (check: Check, urls: string[], hosts: (readonly ["hote.dns" | "hote.tls", Record<string, unknown>])[] = []) => {
  const s = makeSet();
  const preuves = [...urls.map((url) => s.requete({ parcours: "p", etape: "a" }, { url })), ...hosts.map(([type, charge]) => s.hote(type, charge))];
  const outcome = check.run({ cellule: cell, preuves, configuration });
  return [outcome.issue, outcome.force, outcome.motifs.map((m) => `${m.code} ${m.sujet}`)];
};

test("https: one request in clear is enough, third parties included", () => {
  assert.deepEqual(judge(https, ["https://app.test/a", "http://cdn.test/lib.js"]), ["non_conforme", "etabli", ["requete_en_http GET http://cdn.test/lib.js"]]);
  assert.deepEqual(judge(https, ["https://app.test/a"]), ["conforme", "etabli", []]);
  assert.deepEqual(judge(https, []), ["sans_objet", "etabli", []]);
});
test("tls-1-3: every origin must negotiate TLS 1.3", () => {
  assert.deepEqual(judge(tls13, ["https://app.test/a", "https://app.test/b"], [tls("app.test", "TLSv1.3")]), ["conforme", "etabli", []]);
  assert.deepEqual(judge(tls13, ["https://app.test/a", "https://old.test:8443/b"], [tls("app.test", "TLSv1.3"), tls("old.test", "TLSv1.2", 8443)]),
    ["non_conforme", "etabli", ["tls_1_3_non_negocie old.test:8443"]]);
  assert.deepEqual(judge(tls13, ["http://127.0.0.1:8787/a"]), ["non_conforme", "etabli", ["origine_sans_tls http://127.0.0.1:8787"]]);
  assert.throws(() => judge(tls13, ["https://app.test/a"]), /hote\.tls.*app\.test/);
});
test("ipv6: a host without an IPv6 address is non conforme; otherwise conforme is only proposed", () => {
  assert.deepEqual(judge(ipv6, ["https://app.test/a", "https://cdn.test/b"], [dns("app.test", 1), dns("cdn.test", 0)]), ["non_conforme", "etabli", ["hote_sans_ipv6 cdn.test"]]);
  assert.deepEqual(judge(ipv6, ["https://app.test/a", "https://cdn.test/b"], [dns("app.test", 2), dns("cdn.test", 1)]), ["conforme", "propose", ["sans_test_ipv4_desactive null"]]);
  assert.deepEqual(judge(ipv6, []), ["sans_objet", "etabli", []]);
  assert.throws(() => judge(ipv6, ["https://app.test/a"]), /hote\.dns.*app\.test/);
});
test("the registry declares what the checks read", () => {
  assert.deepEqual([https, tls13, ipv6].map((check) => [check.id, check.reads, check.canEstablishConforme]), [
    ["https@1", ["reseau.requete"], true], ["tls-1-3@1", ["reseau.requete", "hote.tls"], true], ["ipv6@1", ["reseau.requete", "hote.dns"], false]]);
});
```

- [ ] **Étape 2 : vérifier l'échec.** `npm test`. Attendu : FAIL.
- [ ] **Étape 3 : implémenter** les trois checks, les ajouter à `CHECKS`, modifier les trois listes `checks` du mapping.
- [ ] **Étape 4 : vérifier.** `npm test`, `npm run typecheck` et `npm run verify:referential`. Attendu : PASS. Le décompte affiché compte quatre exigences de nature `mesure` qu'un check peut établir, et une qu'un check ne peut que proposer.
- [ ] **Étape 5 : commit**

```bash
git add src/checks docs/rgesn-mapping.json
git commit -m "feat(checks): https@1, tls-1-3@1 and ipv6@1 for 3.3"
```

---

### Task 12: Rapport

**Files :**
- Create: `src/referential/load.ts`, `src/report/texts.ts`, `src/report/markdown.ts`
- Test: `src/report/markdown.test.ts`

**Interfaces :**
- Consumes : `Evaluation` (Task 9), `EvidenceSet` (Task 4), `Referential`, `Mapping`, `CHECKS` (Tasks 10 et 11).
- Produces :
  ```ts
  // src/referential/load.ts — the two data files, read relative to this module
  export function loadReferential(): Referential;
  export function loadMapping(): Mapping;
  // src/report/markdown.ts
  // the set gives the plan (order of the steps) and the text of the declared answers
  export function renderReport(evaluation: Evaluation, jeu: EvidenceSet, referentiel: Referential, mapping: Mapping): string;
  ```

**Forme du rapport.** Dans l'ordre :

````markdown
# rgesn-audit — rapport d'audit

- Jeu de preuves : `sha256:…`
- Évaluation : `sha256:…`
- Référentiel : rgesn@2024, découpage 2
- Date d'évaluation : 2026-12-02

## Mesures

| Parcours | Étape | Profil | Requêtes | Octets transférés |
|---|---|---|---|---|
| p | a | chromium-froid | 2 | 200 |

Nœuds DOM, temps CPU et JavaScript inutilisé : pas encore mesurés.

## Indicateurs

- Couverture d'évaluation : 2 critères sur 78
- Couverture automatique : 1 critère sur 78
- Score d'avancement : 1,25 % (1,25 sur 100,25 points). Il ne se publie que si la couverture d'évaluation est complète.

## Critères

### 6.3 — Le service numérique a-t-il mis en place … ? : non conforme (mesure)

#### 6.3/compression-texte : non conforme (mesure)

> Le critère est validé si les requêtes du service numérique utilisent un mécanisme de compression des données au niveau du frontend.

- Parcours `p`, étape `a`, profil `chromium-froid` : texte non compressé
  - `GET https://app.test/r0`
- Contradiction : une réponse déclarée dit « conforme », la mesure dit « non conforme ». La mesure est retenue.
- Lecture de rgesn-audit : La fiche cite « HTML, CSS, JavaScript par exemple », sans liste fermée. …

**Remédiation.** Activer la compression (Brotli ou GZIP) pour ces réponses textuelles.

Mise en œuvre, fiche 6.3 :

> Mettre en place la compression, minification … (tous les blocs de la section, mot pour mot)

## Critères pas encore découpés

74 critères ne sont pas encore découpés en exigences. Ils comptent comme applicables non validés : 1.1, 1.2, …
````

**Règles.**
- Le tableau des mesures a une ligne par étape du plan et par profil, dans l'ordre du plan. Ses valeurs sont les médianes des agrégats. Quand `instable` est vrai, la cellule affiche `2 (de 2 à 3)`.
- Le pourcentage du score a deux décimales et une virgule. Les points s'affichent en points du référentiel, soit les quarts de point divisés par 4, avec une virgule et sans zéro inutile : `1,25`, `100,25`, `6`. Les nombres n'ont pas de séparateur de milliers.
- Libellés d'état : `conforme`, `non conforme`, `sans objet (N/A)`, `à confirmer (proposé : conforme)`, `non évalué`, `erreur de collecte`. La provenance suit entre parenthèses quand elle existe : `mesure`, `configuration` ou `déclaration`.
- Sous chaque exigence, dans cet ordre :
  1. ses citations en bloc de citation, mot pour mot ;
  2. une puce par constat à montrer : les constats `non_conforme` établis et, quand l'exigence est `a_confirmer`, les propositions. La puce commence par « Parcours `p`, étape `a`, profil `chromium-froid` » (ou « Service » pour un constat de périmètre service), ajoute « , itération N » quand le plan a plusieurs itérations, puis « : » et les libellés des motifs séparés par des virgules. Les sujets des motifs suivent en sous-puces, entre accents graves, triés et sans doublon ;
  3. une puce par contradiction :
     - `inter_provenance` : « Contradiction : une réponse déclarée dit « conforme », la mesure dit « non conforme ». La mesure est retenue. » La source se nomme « la mesure », « la configuration » ou « une réponse déclarée » ; le constat écarté est cité en premier ;
     - `instabilite` : « Instabilité : les itérations de cette étape ne donnent pas le même résultat. Le résultat non conforme est retenu. » ;
     - `proposition_contredite` : « La confirmation contredit la proposition de rgesn-audit. » ;
  4. quand l'exigence a un verdict ou un verdict proposé, une puce « Lecture de rgesn-audit : » suivie de la justification, pour chacun de ses seuils `interprete` (ADR-002, Conséquences, sujet 7).
- Une exigence qui a un texte à publier l'affiche : « À publier dans la déclaration : … ». Ce texte est le champ `charge.publication` de la preuve citée par le constat de déclaration retenu ; le rapport la retrouve dans le jeu par son identifiant.
- Une exigence `a_confirmer` affiche l'entrée à coller dans `ecoconception.yaml`, dans un bloc de code `yaml` :

  ```yaml
  confirmations:
    - exigence: "3.3/ipv6"
      decision: conforme
      proposition: "sha256:db296d73efc543366a0b2e5cc550043fe9b77d8ff98d1287b9bfee3c807ea1d2"
      justification: ""
      par: ""
      le: 2026-12-02
      expire_le: 2027-12-02
  ```

  `decision` est le verdict proposé, `proposition` l'empreinte, `le` la date d'évaluation et `expire_le` la même date un an plus tard. Dans le rapport, le bloc n'est pas indenté.
- La remédiation et la « Mise en œuvre » de la fiche ne s'affichent que pour une exigence `non_conforme` ou `a_confirmer`. La fiche est citée une fois par critère. Un bloc `liste` se rend en puces, un bloc `tableau` ligne par ligne.
- Textes de `src/report/texts.ts`, par code de motif :

| Code | Libellé | Remédiation |
|---|---|---|
| `texte_non_compresse` | texte non compressé | Activer la compression (Brotli ou GZIP) pour ces réponses textuelles. |
| `ressource_retelechargee` | ressource téléchargée à nouveau | Servir ces ressources avec un en-tête de cache qui permet de les réutiliser, par exemple `Cache-Control: max-age` et un nom de fichier versionné. |
| `requete_en_http` | requête en HTTP | Servir ces ressources en HTTPS. |
| `origine_sans_tls` | origine sans TLS | Activer TLS 1.3 sur ces origines. |
| `tls_1_3_non_negocie` | TLS 1.3 non négocié | Activer TLS 1.3 sur ces hôtes. |
| `hote_sans_ipv6` | hôte sans adresse IPv6 | Publier un enregistrement AAAA pour ces hôtes, ou remplacer le service tiers qui n'est joignable qu'en IPv4. |
| `sans_test_ipv4_desactive` | parcours non rejoués sans IPv4 | Tous les hôtes ont une adresse IPv6. Rejouer les parcours depuis un équipement où IPv4 est désactivé, puis confirmer. |
| `declaration_echue` | réponse déclarée échue | Renouveler la réponse dans `ecoconception.yaml`. |
| `tout_sans_objet` | rien à juger dans les parcours audités | Confirmer que l'exigence est sans objet pour ce service. |

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { CHECKS } from "../checks/registry.ts";
import { evaluate } from "../engine/evaluate.ts";
import { loadMapping, loadReferential } from "../referential/load.ts";
import { makeSet } from "../testing/sets.ts";
import { renderReport } from "./markdown.ts";

const referentiel = loadReferential(), mapping = loadMapping();
const A = { parcours: "p", etape: "a" }, B = { parcours: "p", etape: "b" }, C = { parcours: "q", etape: "c" };
function report() {
  const s = makeSet({ profils: ["chromium-froid", "chromium-chaud"] }); s.relevesOk();
  for (const cell of [A, B, C]) for (const profil of ["chromium-froid", "chromium-chaud"]) s.requete({ ...cell, profil }, { url: "https://app.test/app.js", origine: profil === "chromium-chaud" ? "cache" : "reseau" });
  s.requete(A, { url: "https://app.test/r0", type_mime: "application/json", encodage: null, type_ressource: "Fetch" });
  for (const profil of ["chromium-froid", "chromium-chaud"]) {
    s.hote("hote.dns", { hote: "app.test", litteral: false, adresses_ipv4: 1, adresses_ipv6: 1 }, profil);
    s.hote("hote.tls", { hote: "app.test", port: 443, protocole: "TLSv1.3" }, profil);
  }
  s.declaration("declaration.reponse", { exigence: "6.3/compression-texte" }, "2027-01-01");
  s.declaration("declaration.reponse", { exigence: "1.3/referent-identifie" }, "2027-01-01");
  s.declaration("declaration.reponse", { exigence: "1.3/contact-publie", publication: "ecoconception@exemple.fr" }, "2027-01-01");
  const jeu = s.build();
  const evaluation = evaluate({ jeu, referentiel, mapping, checks: CHECKS, outil: "0.1.0" });
  return { evaluation, text: renderReport(evaluation, jeu, referentiel, mapping) };
}

test("the header names the set, the evaluation and the mapping", () => {
  const { evaluation, text } = report();
  assert.ok(text.startsWith("# rgesn-audit — rapport d'audit\n"));
  for (const line of [`- Jeu de preuves : \`${evaluation.entrees.jeu}\``, `- Évaluation : \`${evaluation.id}\``, "- Référentiel : rgesn@2024, découpage 2", "- Date d'évaluation : 2026-12-02"]) assert.ok(text.includes(line), line);
});
test("physical measures come first, then the three indicators", () => {
  const { text } = report();
  assert.ok(text.indexOf("## Mesures") < text.indexOf("## Indicateurs") && text.indexOf("## Indicateurs") < text.indexOf("## Critères"));
  assert.ok(text.includes("| p | a | chromium-froid | 2 | 200 |"));
  assert.ok(text.includes("- Couverture d'évaluation : 2 critères sur 78"));
  assert.ok(text.includes("- Score d'avancement : 1,25 % (1,25 sur 100,25 points)."));
});
test("a non-conformity shows its citation, its resources, the contradiction, the reading and the remediation", () => {
  const { text } = report();
  const section = text.slice(text.indexOf("### 6.3 —"), text.indexOf("\n### ", text.indexOf("### 6.3 —") + 1));
  assert.match(section, /^### 6\.3 — Le service numérique a-t-il mis en place des techniques de compression .* \? : non conforme \(mesure\)/);
  for (const line of ["#### 6.3/compression-texte : non conforme (mesure)",
    "> Le critère est validé si les requêtes du service numérique utilisent un mécanisme de compression des données au niveau du frontend.",
    "- Parcours `p`, étape `a`, profil `chromium-froid` : texte non compressé", "  - `GET https://app.test/r0`",
    "- Contradiction : une réponse déclarée dit « conforme », la mesure dit « non conforme ». La mesure est retenue.",
    "- Lecture de rgesn-audit : La fiche cite « HTML, CSS, JavaScript par exemple », sans liste fermée.",
    "**Remédiation.** Activer la compression (Brotli ou GZIP) pour ces réponses textuelles.", "Mise en œuvre, fiche 6.3 :",
    "> Ne pas confondre avec le critère 5.2 sur la compression des images (qui n’aborde pas la compression lors du transfert)."]) assert.ok(section.includes(line), line);
});
test("a proposal shows the entry to paste, with its fingerprint", () => {
  const { text } = report();
  for (const line of ["#### 3.3/ipv6 : à confirmer (proposé : conforme)", '  - exigence: "3.3/ipv6"', "    decision: conforme",
    '    proposition: "sha256:db296d73efc543366a0b2e5cc550043fe9b77d8ff98d1287b9bfee3c807ea1d2"', "    le: 2026-12-02", "    expire_le: 2027-12-02"]) assert.ok(text.includes(line), line);
});
test("a conforme criterion stays short, and shows what is to be published", () => {
  const { text } = report();
  const section = text.slice(text.indexOf("### 1.3 —"), text.indexOf("\n### ", text.indexOf("### 1.3 —") + 1));
  assert.match(section, /: conforme \(déclaration\)/);
  assert.ok(section.includes("À publier dans la déclaration : ecoconception@exemple.fr"));
  assert.ok(!section.includes("Remédiation") && !section.includes("Mise en œuvre"));
});
test("criteria not yet split are listed once", () => {
  const { text } = report();
  assert.match(text, /## Critères pas encore découpés\n\n74 critères ne sont pas encore découpés en exigences\. Ils comptent comme applicables non validés : 1\.1, 1\.2, 1\.4, /);
});
```

- [ ] **Étape 2 : vérifier l'échec.** `npm test`. Attendu : FAIL.
- [ ] **Étape 3 : implémenter** `load.ts`, `texts.ts` puis `markdown.ts`. `load.ts` lit `docs/rgesn/rgesn-2024.json` et `docs/rgesn-mapping.json` par `new URL("../../docs/…", import.meta.url)`.
- [ ] **Étape 4 : vérifier.** `npm test` et `npm run typecheck`. Attendu : PASS.
- [ ] **Étape 5 : commit**

```bash
git add src/referential/load.ts src/report
git commit -m "feat(report): Markdown report of an evaluation"
```

---

### Task 13: Commande `rejouer`, du jeu écrit par le noyau au rapport

**Files :**
- Create: `src/replay.ts`, `src/cli.ts`
- Test: `src/replay.test.ts`

**Interfaces :**
- Consumes : `openSet`, `readSet` (Task 5), `parseDeclarations` (Task 6), `evaluate` (Task 9), `CHECKS`, `renderReport`, `loadReferential`, `loadMapping` (Task 12).
- Produces :
  ```ts
  // src/replay.ts
  export type ReplayResult = { evaluation: Evaluation; fichiers: { evaluation: string; rapport: string }; avertissements: string[] };
  export function replay(options: { jeu: string; sortie: string; date?: string }): ReplayResult;
  // src/cli.ts
  export function main(argv: string[]): Promise<number>; // exit code; async because the part 2 command drives a browser
  ```

**Règles.**
- `replay` lit le jeu, évalue avec `CHECKS`, le référentiel et le mapping versionnés, et la version de `package.json` comme `outil`. Il écrit `<sortie>/evaluations/<64 hex>.json` (forme canonique) et `<sortie>/rapports/<64 hex>.md`.
- `rgesn-audit rejouer --jeu <dossier> [--date AAAA-MM-JJ] [--sortie <dossier>]`, `--sortie` valant `.rgesn-audit` par défaut. Les arguments se lisent avec `parseArgs` de `node:util`.
- La commande affiche les avertissements, une ligne par critère découpé (`6.3  non conforme (mesure)`, avec les libellés du rapport), puis les deux chemins. Elle rend 0. Une erreur (jeu refusé, argument manquant, commande inconnue) s'affiche sur une ligne et rend 1.
- `src/cli.ts` n'appelle `main` que s'il est le point d'entrée (`import.meta.main`), et sort avec le code rendu : `process.exitCode = await main(process.argv.slice(2))`.

- [ ] **Étape 1 : écrire les tests qui échouent**

Le test écrit un jeu par le noyau, comme le fera la collecte de la partie 2, avec les défauts de l'application témoin.

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDeclarations } from "./declaration/yaml.ts";
import { openSet } from "./evidence/kernel.ts";
import { loadMapping } from "./referential/load.ts";
import { main } from "./cli.ts";
import { replay } from "./replay.ts";

const BASE = "http://127.0.0.1:8787";
const CANARIES = ["4821300977", "camille.martin@temoin.test"];
const YAML = `version: 1
reponses:
  - { exigence: "1.3/referent-identifie", decision: conforme, justification: "Référente nommée.", par: "équipe produit", le: 2026-11-20, expire_le: 2027-11-20 }
  - { exigence: "1.3/contact-publie", decision: conforme, justification: "Contact publié.", publication: "ecoconception@temoin.test", par: "équipe produit", le: 2026-11-20, expire_le: 2027-11-20 }
  - { exigence: "3.3/adequation-protocoles", decision: conforme, justification: "HTTP/1.1 suffit.", par: "équipe infra", le: 2025-06-30, expire_le: 2026-06-30 }
  - { exigence: "6.3/compression-texte", decision: conforme, justification: "Tout est compressé.", par: "équipe infra", le: 2026-11-20, expire_le: 2027-11-20 }
`;
function writeSet(sortie: string) {
  const set = openSet({ directory: sortie, canaries: CANARIES, now: () => new Date("2026-12-02T10:00:00.000Z"), tokenKey: Buffer.alloc(32, 1) });
  const profils = ["chromium-froid", "chromium-chaud"];
  set.writePlan({ profils: [{ nom: profils[0]!, navigateur: "chromium", session: "froide" }, { nom: profils[1]!, navigateur: "chromium", session: "chaude" }], iterations: 1,
    parcours: [{ id: "consulter", critique: true, etapes: ["accueil", "liste"].map((id) => ({ id, definition: "sha256:" + "0".repeat(64) })) }] });
  set.writeContext({ debut: "2026-12-02T10:00:00.000Z", ancrage: { commit: null }, outil: "0.1.0", collecteurs: { reseau: 1, hote: 1, declaration: 1 },
    navigateur: { nom: "chromium", version: "147" }, environnement: { plateforme: "test", arch: "test", node: "24" }, configuration: { hotes_controles: ["127.0.0.1"], canaris: 2 } });
  const request = (path: string, charge: Record<string, unknown>) => ({ methode: "GET", url: BASE + path, type_ressource: "Script", statut: 200, protocole: "http/1.1",
    type_mime: "text/javascript", encodage: "gzip", origine: "reseau", octets_transferes: 500, octets_decodes: 2000, entetes: { "x-user-email": CANARIES[1]! }, ...charge });
  const steps: Record<string, Record<string, [string, Record<string, unknown>][]>> = {
    "chromium-froid": {
      accueil: [["/", { type_ressource: "Document", type_mime: "text/html" }], ["/static/app.js", {}]],
      liste: [["/static/liste.js", { encodage: null }], ["/api/salaries/4821300977?email=camille.martin%40temoin.test", { type_ressource: "Fetch", type_mime: "application/json", encodage: null }]] },
    "chromium-chaud": {
      accueil: [["/", { type_ressource: "Document", type_mime: "text/html" }], ["/static/app.js", { origine: "cache", octets_transferes: 0 }]],
      liste: [["/static/liste.js", { encodage: null, origine: "cache", octets_transferes: 0 }], ["/static/suivi.js", {}]] } };
  for (const profil of profils) {
    for (const [etape, requests] of Object.entries(steps[profil]!)) {
      const perimetre = { niveau: "etape", parcours: "consulter", etape } as const;
      requests.forEach(([path, charge], index) => set.emit({ type: "reseau.requete", perimetre, coord: { profil, passe: "mesure", iteration: 1, seq: index + 1 }, charge: request(path, charge) }));
      set.record({ collecteur: "reseau", version: 1, coord: { profil, passe: "mesure", iteration: 1 }, perimetre, statut: "ok", preuves: requests.length, ignorees: 0 });
    }
    set.emit({ type: "hote.dns", perimetre: { niveau: "service" }, coord: { profil, passe: "mesure", iteration: null, seq: 1 }, charge: { hote: "127.0.0.1", litteral: true, adresses_ipv4: 1, adresses_ipv6: 0 } });
    set.record({ collecteur: "hote", version: 1, coord: { profil, passe: "mesure", iteration: null }, perimetre: { niveau: "service" }, statut: "ok", preuves: 1, ignorees: 0 });
  }
  const declarations = parseDeclarations(YAML, loadMapping());
  assert.deepEqual(declarations.erreurs, []);
  declarations.preuves.forEach((raw) => set.emit(raw));
  set.record({ collecteur: "declaration", version: 1, coord: { profil: null, passe: null, iteration: null }, perimetre: { niveau: "service" }, statut: "ok", preuves: declarations.preuves.length, ignorees: 0 });
  return set.close();
}
const EXPECTED = [
  ["1.3/referent-identifie", "evalue", "conforme", "declaration"], ["1.3/contact-publie", "evalue", "conforme", "declaration"],
  ["3.3/ipv6", "evalue", "non_conforme", "mesure"], ["3.3/https", "evalue", "non_conforme", "mesure"], ["3.3/tls-1-3", "evalue", "non_conforme", "mesure"],
  ["3.3/adequation-protocoles", "a_confirmer", "conforme", null], ["3.3/protocoles-documentes", "non_evalue", null, null],
  ["6.2/cache-navigateur", "evalue", "non_conforme", "mesure"], ["6.2/strategie-cache-documentee", "non_evalue", null, null],
  ["6.3/compression-texte", "evalue", "non_conforme", "mesure"]];

test("from a set written by the kernel to the evaluation and the report", () => {
  const sortie = mkdtempSync(join(tmpdir(), "rgesn-audit-"));
  const result = replay({ jeu: writeSet(sortie).directory, sortie });
  const requirements = result.evaluation.criteres.flatMap((c) => c.exigences).map((e) => [e.exigence, e.etat, e.verdict ?? e.verdict_propose, e.provenance]);
  assert.deepEqual(requirements, EXPECTED);
  const criteria = Object.fromEntries(result.evaluation.criteres.filter((c) => c.exigences.length > 0).map((c) => [c.id, `${c.etat} ${c.verdict}`]));
  assert.deepEqual(criteria, { "1.3": "evalue conforme", "3.3": "evalue non_conforme", "6.2": "evalue non_conforme", "6.3": "evalue non_conforme" });
  assert.deepEqual(result.evaluation.indicateurs, { couverture_evaluation: { numerateur: 4, denominateur: 78 },
    couverture_automatique: { numerateur: 1, denominateur: 78 }, score: { numerateur: 5, denominateur: 401 } });
  const compression = result.evaluation.criteres.find((c) => c.id === "6.3")!.exigences[0]!;
  assert.deepEqual(compression.contradictions.map((c) => [c.nature, c.cellule.etape]), [["inter_provenance", "liste"]]);
  const report = readFileSync(result.fichiers.rapport, "utf8");
  for (const line of ["  - `GET http://127.0.0.1:8787/static/liste.js`", "  - `GET http://127.0.0.1:8787/api/salaries/{id}?email={v}`", "  - `GET http://127.0.0.1:8787/static/suivi.js`",
    "#### 3.3/adequation-protocoles : à confirmer (proposé : conforme)", "- Lecture de rgesn-audit : La fiche demande un cache « quand la solution est pertinente »"]) assert.ok(report.includes(line), line);
  assert.deepEqual(JSON.parse(readFileSync(result.fichiers.evaluation, "utf8")).id, result.evaluation.id);
});
test("no canary anywhere under the output directory", () => {
  const sortie = mkdtempSync(join(tmpdir(), "rgesn-audit-"));
  replay({ jeu: writeSet(sortie).directory, sortie });
  const files = readdirSync(sortie, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
  assert.ok(files.length >= 8);
  for (const file of files) for (const canary of CANARIES) assert.ok(!readFileSync(join(file.parentPath, file.name), "utf8").includes(canary), `${file.name}: ${canary}`);
});
test("replaying twice gives the same evaluation; another date gives another one", () => {
  const sortie = mkdtempSync(join(tmpdir(), "rgesn-audit-"));
  const jeu = writeSet(sortie).directory;
  assert.equal(replay({ jeu, sortie }).evaluation.id, replay({ jeu, sortie }).evaluation.id);
  const earlier = replay({ jeu, sortie, date: "2026-06-30" });
  assert.equal(earlier.evaluation.criteres.find((c) => c.id === "3.3")!.exigences[3]!.etat, "evalue");
});
test("the command prints one line per criterion and fails cleanly", async () => {
  const sortie = mkdtempSync(join(tmpdir(), "rgesn-audit-"));
  const jeu = writeSet(sortie).directory;
  const lines: string[] = [];
  const original = console.log;
  console.log = (line: string) => { lines.push(line); };
  try { assert.equal(await main(["rejouer", "--jeu", jeu, "--sortie", sortie]), 0); } finally { console.log = original; }
  assert.ok(lines.includes("6.3  non conforme (mesure)") && lines.includes("1.3  conforme (déclaration)"));
  const errors: string[] = [];
  const originalError = console.error;
  console.error = (line: string) => { errors.push(line); };
  try {
    assert.equal(await main(["rejouer", "--jeu", join(sortie, "absent")]), 1);
    assert.equal(await main(["inconnue"]), 1);
  } finally { console.error = originalError; }
  assert.equal(errors.length, 2);
});
```

- [ ] **Étape 2 : vérifier l'échec.** `npm test`. Attendu : FAIL.
- [ ] **Étape 3 : implémenter** `replay.ts` puis `cli.ts`.
- [ ] **Étape 4 : vérifier.** `npm test`, `npm run typecheck`, `npm run verify:referential`. Attendu : PASS. Puis, à la main : `npm run rgesn-audit -- rejouer --jeu <un dossier de jeu écrit par le test>` affiche les quatre lignes de critère.
- [ ] **Étape 5 : commit**

```bash
git add src/replay.ts src/cli.ts src/replay.test.ts
git commit -m "feat(cli): rgesn-audit rejouer, from a stored set to the report"
```
