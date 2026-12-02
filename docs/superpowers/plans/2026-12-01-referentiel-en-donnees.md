# Référentiel en données — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** produire `docs/rgesn/rgesn-2024.json` à partir des deux publications officielles, écrire le mapping initial et faire tourner les contrôles 1 à 13 d'ADR-002, en local et dans GitHub Actions.

**Architecture :**
- Des scripts de développement dans `scripts/referential/` lisent le PDF (avec `pdftotext -layout`) et le tableur (avec `unzip`), puis écrivent le fichier versionné.
- Les fichiers écrits à la main sont `docs/rgesn/ecarts-connus.json` et `docs/rgesn-mapping.json`.
- Les types du référentiel et du mapping, ainsi que le registre des checks, vivent dans `src/`, la future partie livrée de l'outil.
- `npm run verify:referential` exécute les règles 7 à 13 et affiche le décompte de D6.

**Tech Stack :**
- Node 24, qui exécute les fichiers `.ts` sans compilation ;
- le runner de tests intégré `node:test` ;
- TypeScript 7, uniquement pour `tsc --noEmit` ;
- les outils système `pdftotext` (poppler-utils) et `unzip` ;
- GitHub Actions.

**Spec :** `docs/adr/002-referentiel-en-donnees.md` (accepté). Contexte : `docs/adr/000-perimetre-et-principes.md`, `docs/adr/001-modele-de-preuves.md`.

**Hors de ce plan :**
- La tranche verticale (6.3, 3.3, 6.2, 1.3 du mapping au rapport) aura son propre plan, écrit après celui-ci. Elle dépend de la collecte, du moteur et du rapport, qui ne sont pas encore conçus.
- Restent aussi hors du plan :
  - le découpage de 6.2 et 1.3, et des autres critères ;
  - le calcul du niveau atteignable (sujet 5) ;
  - les noms des profils (sujet 3) ;
  - `CLAUDE.md` et `docs/plan.md` (ADR-000 D21).

## Global Constraints

- **Texte.**
  - Le texte du RGESN n'est jamais corrigé ni reformulé.
  - Les seules transformations permises sont celles du tableau d'ADR-002 D2 : retirer pieds de page et libellés de pictogrammes, sortir les introductions de famille, recoller les lignes (sans espace après un trait d'union en fin de ligne), réduire les blancs et normaliser en NFC, garder les puces comme éléments de liste.
  - Les fautes restent : « Pour être valider ce critère » (6.4), « SSLProtocol al » (3.3).
- **Sources.**
  - Les fichiers de `docs/rgesn/` listés dans `docs/rgesn/README.md` ne sont jamais modifiés.
  - Leurs empreintes sha256 sont celles de ce README.
- **Langues.**
  - Les identifiants, noms de fichiers, commentaires et messages du code sont en anglais.
  - Les noms de champs et les valeurs des fichiers JSON sont en français, tels qu'ADR-002 D3 et D4 les fixent : `id`, `famille`, `intitule`, `priorite`, `difficulte`, `cible`, `applicable_a_tous`, `metiers`, `sections`, `objectif`, `mise_en_oeuvre`, `moyen_de_test`, `pour_aller_plus_loin`, `note_7`, `pages`, `paragraphe`, `liste`, `tableau`, `citations`, `portee`, `nature`, `profils`, `maille`, `publication`, `seuils`, `checks`, `mapping_rev`, `retires`, `a_decouper`.
  - La documentation est en français.
- **Exécution.**
  - Node ≥ 24 exécute directement les `.ts`. Seule la syntaxe effaçable est permise : ni `enum`, ni `namespace`, ni propriétés de paramètres.
  - Les imports relatifs portent l'extension `.ts`.
- **Dépendances.**
  - Seulement deux, en développement : `typescript` et `@types/node`. Aucune dépendance d'exécution.
  - Côté système : `pdftotext`, avec la version de référence **26.10.0**, et `unzip`.
- **Séparation.** Rien dans `src/` n'importe depuis `scripts/`. L'outil livré ne lit jamais ni le PDF ni le tableur (ADR-002 D2).
- **Format du fichier produit.**
  - `JSON.stringify(valeur, null, 2) + "\n"`, sans date ni valeur variable.
  - Critères dans l'ordre du PDF (1.1, 1.2 … 1.10, 2.1 …).
- **Chiffres pinnés.**
  - 78 critères, répartis en 30 « Prioritaire », 29 « Recommandé » et 19 « Modéré ».
  - Pondérations 1,5 / 1,25 / 1, pour un total de 100,25.
  - 18 critères applicables à tous.
  - 55 critères dans la note 7.
  - 3.5 est exempté de la règle 11.

## Review Focus

1. **Une autre version de poppler**, celle de la CI notamment : ligatures, espacements et sauts de ligne différents. La règle 8 doit nommer le bloc introuvable. Les tests qui analysent le PDF doivent être ignorés, pas échouer. Testé dans la tâche 3 (mécanisme de skip) et la tâche 11 (exécution sous un autre poppler).
2. **Une faute de frappe dans le mapping écrit à la main**, par exemple un champ inconnu `publiction`, une valeur `"mesures"` ou une `maille` absente. Le contrôle doit nommer l'exigence et le champ, sans planter et sans laisser passer. Testé dans la tâche 9.
3. **Une apostrophe droite `'` tapée à la main dans une citation, là où le PDF a `’`.** La règle 9 doit échouer et proposer la forme `’`. Testé dans la tâche 10.
4. **Une régénération qui ne redonne pas le même fichier**, à cause de l'ordre ou d'une date. La régénération avec le poppler de référence doit être identique octet pour octet. Testé dans la tâche 7.
5. **Un tableau d'empreintes du README modifié ou incomplet.** La règle 1 doit échouer avec « no pinned sha256 », pas passer faute de comparaison. Testé dans la tâche 6.

---

### Tâche 1 : Socle du projet, types du référentiel, normalisation du texte

**Files :**
- Create: `package.json`, `tsconfig.json`, `.gitignore`
- Create: `src/referential/types.ts`
- Create: `scripts/referential/text.ts`
- Test: `scripts/referential/text.test.ts`

**Interfaces :**
- Produces, dans `src/referential/types.ts` :
  ```ts
  export type Priority = "Prioritaire" | "Recommandé" | "Modéré";
  export type Difficulty = "Faible" | "Moyen" | "Fort";
  export type SectionName = "objectif" | "mise_en_oeuvre" | "moyen_de_test" | "pour_aller_plus_loin";
  export type Block =
    | { type: "paragraphe"; texte: string }
    | { type: "liste"; elements: string[] }
    | { type: "tableau"; lignes: string[] };
  export type Criterion = {
    id: string; famille: number; intitule: string; priorite: Priority; difficulte: Difficulty;
    cible: string; applicable_a_tous: boolean; metiers: string[];
    sections: Record<SectionName, Block[]>; // pour_aller_plus_loin: [] quand la fiche n'en a pas
    note_7: boolean; pages: [number, number];
  };
  export type Family = { numero: number; intitule: string; introduction: Block[] };
  export type Referential = {
    rgesn: "rgesn@2024"; poppler: string;
    sources: { fichier: string; sha256: string }[];
    familles: Family[]; criteres: Criterion[];
  };
  export const WEIGHTS: Record<Priority, number> = { Prioritaire: 1.5, "Recommandé": 1.25, "Modéré": 1 };
  ```
- Produces, dans `scripts/referential/text.ts` :
  - `normalizeText(s: string): string` ;
  - `joinLines(lines: string[]): string` ;
  - `compareIds(a: string, b: string): number` (ordre officiel : `"1.9" < "1.10" < "2.1"`).

- [ ] **Étape 1 : écrire le socle**

  - `package.json` :
    - `"name": "rgesn-audit"`, `"private": true`, `"type": "module"`, `"engines": { "node": ">=24" }` ;
    - scripts : `"test": "node --test"`, `"typecheck": "tsc --noEmit"`, `"extract:referential": "node scripts/referential/extract.ts"`, `"verify:referential": "node scripts/referential/verify.ts"`.
  - Lancer `npm install --save-dev typescript@^7 @types/node@^24`.
  - `tsconfig.json` :
    - `target` et `module` : `esnext` et `nodenext` ; `moduleResolution: nodenext` ;
    - `strict`, `noEmit`, `allowImportingTsExtensions`, `erasableSyntaxOnly`, `verbatimModuleSyntax`, `noUncheckedIndexedAccess`, `skipLibCheck` ;
    - `types: ["node"]`, `include: ["src", "scripts"]`.
  - `.gitignore` : `node_modules/`.
  - Écrire `src/referential/types.ts` tel que ci-dessus.

- [ ] **Étape 2 : écrire les tests qui échouent**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { compareIds, joinLines, normalizeText } from "./text.ts";

test("normalizeText collapses all whitespace, NBSP included, and trims", () => {
  assert.equal(normalizeText("  N/A si  le\tservice   numérique "), "N/A si le service numérique");
});
test("normalizeText applies NFC", () => {
  assert.equal(normalizeText("été"), "été");
});
test("joinLines trims lines, skips blank ones and joins with one space", () => {
  assert.equal(joinLines(["   Le critère est validé si", "  ", "  le choix  "]), "Le critère est validé si le choix");
});
test("joinLines adds no space after a line-end hyphen", () => {
  assert.equal(joinLines(["vis-", "   à-vis"]), "vis-à-vis");
});
test("compareIds follows the official numbering", () => {
  assert.deepEqual(["2.1", "1.10", "1.9"].sort(compareIds), ["1.9", "1.10", "2.1"]);
});
```

- [ ] **Étape 3 : vérifier l'échec.** `npm test`. Attendu : FAIL, module `./text.ts` introuvable.

- [ ] **Étape 4 : implémenter `text.ts`**
  - `normalizeText` : NFC, puis `\s+` → une espace (le `\s` de JavaScript couvre NBSP et espace fine insécable), puis `trim`.
  - `joinLines` : trim de chaque ligne, lignes vides retirées, jonction par une espace sauf après une ligne qui finit par `-`, puis `normalizeText`.

- [ ] **Étape 5 : vérifier.** `npm test` et `npm run typecheck`. Attendu : PASS, aucune erreur de type.

- [ ] **Étape 6 : commit**

```bash
git add package.json package-lock.json tsconfig.json .gitignore src/referential/types.ts scripts/referential/text.ts scripts/referential/text.test.ts
git commit -m "feat(referential): project scaffold, referential types, text normalization"
```

---

### Tâche 2 : Lecture du tableur

**Files :**
- Create: `scripts/referential/spreadsheet.ts`
- Test: `scripts/referential/spreadsheet.test.ts`

**Interfaces :**
- Consumes : `normalizeText`, `Priority`, `Difficulty`.
- Produces :
  - `export type SheetCriterion = { id: string; intitule: string; priorite: Priority; difficulte: Difficulty; cible: string }` ;
  - `readSheetCriteria(xlsxPath: string): SheetCriterion[]` ;
  - `decodeXmlEntities(s: string): string`.

**Faits sur le fichier,** vérifiés le 2026-12-01 :
- Le tableur a 14 feuilles : `xl/worksheets/sheet1.xml` (« Score d'avancement », sans critère), puis `sheet2.xml` à `sheet14.xml`, qui sont les familles.
- Une ligne de critère est une ligne dont la cellule de la colonne **B** vaut `^\d\.\d+$`. La colonne **C** donne l'intitulé, **D** la priorité, **H** la difficulté et **N** la cible.
- Les textes sont des chaînes partagées (`t="s"`), parfois en texte riche : il faut concaténer tous les `<t>` d'un `<si>`.
- Les cellules vides sont auto-fermantes (`<c r="E3" s="5"/>`).
- Les cibles contiennent des espaces insécables.

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeXmlEntities, readSheetCriteria } from "./spreadsheet.ts";

const XLSX = "docs/rgesn/rgesn_2024_outil_declaration_ecoconception.xlsx";

test("reads the 78 criterion rows in sheet order", () => {
  const rows = readSheetCriteria(XLSX);
  assert.equal(rows.length, 78);
  assert.equal(new Set(rows.map((r) => r.id)).size, 78);
  assert.equal(rows[0]!.id, "1.1");
  assert.equal(rows.at(-1)!.id, "9.7");
});
test("reads priority, difficulty and the normalized cible", () => {
  const byId = new Map(readSheetCriteria(XLSX).map((r) => [r.id, r]));
  assert.equal(byId.get("6.3")!.priorite, "Modéré");
  assert.equal(byId.get("6.3")!.difficulte, "Faible");
  assert.equal(byId.get("4.13")!.priorite, "Prioritaire");
  assert.equal(byId.get("4.3")!.priorite, "Recommandé");
  assert.equal(byId.get("2.5")!.cible, "N/A si le service numérique ne propose d’interface utilisateur sur écran");
  assert.equal(byId.get("4.1")!.cible, "Applicable à tous les services");
});
test("decodes XML entities", () => {
  assert.equal(decodeXmlEntities("a &amp; b &lt;c&gt; &quot;&apos; &#233;&#xE9;"), "a & b <c> \"' éé");
});
```

- [ ] **Étape 2 : vérifier l'échec.** `npm test`. Attendu : FAIL, module introuvable.

- [ ] **Étape 3 : implémenter `readSheetCriteria`**
  - Lister les entrées avec `execFileSync("unzip", ["-Z1", path])`, garder `xl/worksheets/sheetN.xml` triées par N croissant, et lire chaque entrée avec `unzip -p`.
  - Analyse par expressions régulières :
    - `<si>…</si>` pour les chaînes partagées ;
    - `<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)` pour les cellules, avec l'alternative `\/>` en premier ;
    - `<v>` pour la valeur.
  - Tous les textes passent par `normalizeText`.
  - Lever une erreur si la priorité ou la difficulté n'est pas une valeur connue.
  - Si `unzip` est absent (`ENOENT`), lever `Error("unzip not found: install unzip")`.

- [ ] **Étape 4 : vérifier.** `npm test`. Attendu : PASS.

- [ ] **Étape 5 : commit**

```bash
git add scripts/referential/spreadsheet.ts scripts/referential/spreadsheet.test.ts
git commit -m "feat(referential): read criteria metadata from the official spreadsheet"
```

---

### Tâche 3 : Lecture du PDF, note 7, listes par priorité

**Files :**
- Create: `scripts/referential/pdf.ts`, `scripts/referential/lists.ts`
- Test: `scripts/referential/pdf.test.ts`

**Interfaces :**
- Produces, dans `pdf.ts` :
  - `export const REFERENCE_POPPLER = "26.10.0"` ;
  - `popplerVersion(): string | null` (lit `pdftotext -v` sur stderr, `null` si l'outil est absent) ;
  - `skipUnlessReferencePoppler(): string | false` ;
  - `readPdfPages(pdfPath: string): string[]` : sortie de `pdftotext -layout <pdf> -` découpée sur `\f`, l'élément vide final retiré. L'index 0 correspond à la page 1.
- Produces, dans `lists.ts` :
  - `export type PriorityListEntry = { id: string; priorite: Priority }` ;
  - `parseNote7(pages: string[]): string[]` ;
  - `parsePriorityLists(pages: string[]): PriorityListEntry[]`.

**Faits sur le PDF :**
- **Pagination.** Il a 131 pages, et chaque pied de page a la forme `Page N sur 131`.
- **Note 7.** Elle est en page 7 : du début de la ligne `7 Voir les fiches pratiques` jusqu'au pied de page. Les identifiants y sont écrits `1.1.`, `1.2.`, `1.3` … `9.6 et 9.7.`.
- **Listes par priorité.** Elles occupent les pages 9 à 13.
  - L'en-tête de priorité est la seule ligne en majuscules qui contient `«\s*(PRIORITAIRE|RECOMMANDÉ|MODÉRÉ)\s*»`. L'en-tête « Modéré » est sur deux lignes, et le guillemet est sur la seconde.
  - Le texte courant écrit « Prioritaire » en casse mixte : la recherche est sensible à la casse.
  - Une entrée est une ligne qui commence en colonne 0 par `\d\.\d+\s`. L'identifiant est seul sur sa ligne quand l'intitulé tient sur deux lignes, par exemple `1.1` suivi d'espaces puis de `Fort`.

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readPdfPages, skipUnlessReferencePoppler } from "./pdf.ts";
import { parseNote7, parsePriorityLists } from "./lists.ts";

const PDF = "docs/rgesn/referentiel_general_ecoconception_des_services_numeriques_version_2024.pdf";
const skip = skipUnlessReferencePoppler();
const pages = skip ? [] : readPdfPages(PDF);

test("reads 131 pages, page 20 starts fiche 1.1", { skip }, () => {
  assert.equal(pages.length, 131);
  assert.match(pages[19]!, /^1\.1 Le service numérique/m);
});
test("note 7 lists 55 criteria", { skip }, () => {
  const ids = parseNote7(pages);
  assert.equal(ids.length, 55);
  assert.equal(ids[0], "1.1");
  assert.equal(ids.at(-1), "9.7");
  assert.ok(ids.includes("3.5") && ids.includes("6.2") && !ids.includes("6.3"));
});
test("priority lists: 78 entries, 4.3 twice, no 4.13", { skip }, () => {
  const entries = parsePriorityLists(pages);
  assert.equal(entries.length, 78);
  assert.deepEqual(entries.filter((e) => e.id === "4.3").map((e) => e.priorite), ["Prioritaire", "Recommandé"]);
  assert.equal(entries.some((e) => e.id === "4.13"), false);
  const count = (p: string) => entries.filter((e) => e.priorite === p).length;
  assert.deepEqual([count("Prioritaire"), count("Recommandé"), count("Modéré")], [30, 29, 19]);
});
test("explains a missing pdftotext", () => {
  const saved = process.env.PATH;
  process.env.PATH = "";
  try {
    assert.throws(() => readPdfPages(PDF), /pdftotext not found: install poppler-utils/);
  } finally {
    process.env.PATH = saved;
  }
});
```

- [ ] **Étape 2 : vérifier l'échec.** `npm test`. Attendu : FAIL, module introuvable.

- [ ] **Étape 3 : implémenter `pdf.ts` et `lists.ts`**
  - `skipUnlessReferencePoppler` renvoie `false` quand `popplerVersion() === REFERENCE_POPPLER`, sinon le message `requires pdftotext 26.10.0 (found X)`.
  - `parseNote7` garde les identifiants uniques, dans l'ordre d'apparition.

- [ ] **Étape 4 : vérifier.** `npm test`. Attendu : PASS avec poppler 26.10.0. Sinon, les trois tests sur le PDF sont ignorés et le message le dit.

- [ ] **Étape 5 : commit**

```bash
git add scripts/referential/pdf.ts scripts/referential/lists.ts scripts/referential/pdf.test.ts
git commit -m "feat(referential): read PDF pages, note 7 and priority lists"
```

---

### Tâche 4 : Découpage d'une section en blocs

**Files :**
- Create: `scripts/referential/blocks.ts`
- Test: `scripts/referential/blocks.test.ts`

**Interfaces :**
- Consumes : `joinLines`, `normalizeText`, `Block`.
- Produces :
  - `parseBlocks(lines: string[]): Block[]` (lignes brutes, indentation comprise) ;
  - `blockTexts(block: Block): string[]` (le texte du paragraphe, les éléments de la liste ou les lignes du tableau) ;
  - `sectionText(blocks: Block[]): string` (textes des paragraphes et des listes joints par une espace ; les tableaux sont exclus, car on ne les cite pas).

**Algorithme.** La signature et les tests ne suffisent pas à le déterminer. Les lignes sont traitées dans l'ordre, et les lignes vides sont ignorées.
1. **Puce.** Une ligne qui correspond à `^\s*[•-]\s+\S` ouvre un élément de liste. Sa **colonne de texte** est la position du premier caractère après la puce et les espaces.
2. **Tableau.**
   - Une ligne qui n'est pas une puce et qui contient, après son indentation, `\S {3,}\S` ouvre un tableau.
   - Le tableau continue tant que la ligne est indentée (au moins une espace) et n'est pas une puce.
   - Chaque ligne du tableau devient une ligne `normalizeText(ligne)`.
3. **Suite d'élément.** Dans une liste, une ligne qui n'est pas une puce et dont l'indentation est supérieure ou égale à la colonne de texte de l'élément courant prolonge cet élément.
4. **Paragraphe.** Toute autre ligne est une ligne de paragraphe. Elle prolonge le paragraphe courant, sauf si la ligne précédente de ce paragraphe finit par `.`, `:`, `?` ou `!`.
5. Les textes des paragraphes et des éléments s'obtiennent avec `joinLines`.

Une erreur de cette heuristique ne fait que couper ou fusionner des blocs. Les citations et la règle 8 restent justes, car elles cherchent des sous-chaînes dans un texte joint.

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Block } from "../../src/referential/types.ts";
import { blockTexts, parseBlocks, sectionText } from "./blocks.ts";

test("paragraph lines join until a line ends with . : ? or !", () => {
  assert.deepEqual(parseBlocks([
    "Le critère est validé si les requêtes utilisent un mécanisme",
    "au niveau du frontend. Brotli ou GZIP sont",
    "conseillés.",
    "",
    "Second paragraphe :",
  ]), [
    { type: "paragraphe", texte: "Le critère est validé si les requêtes utilisent un mécanisme au niveau du frontend. Brotli ou GZIP sont conseillés." },
    { type: "paragraphe", texte: "Second paragraphe :" },
  ]);
});
test("bullets open items; a continuation must reach the item text column", () => {
  assert.deepEqual(parseBlocks([
    "Vérifier la mise en œuvre en s’assurant :",
    "     • Que la dernière version de TLS est bien",
    "         supportée.",
    "              - En HTTPS et non en HTTP.",
    "   Le critère est validé si le choix des protocoles",
    "   en assure sa pérennité.",
  ]), [
    { type: "paragraphe", texte: "Vérifier la mise en œuvre en s’assurant :" },
    { type: "liste", elements: ["Que la dernière version de TLS est bien supportée.", "En HTTPS et non en HTTP."] },
    { type: "paragraphe", texte: "Le critère est validé si le choix des protocoles en assure sa pérennité." },
  ]);
});
test("a 3+ space gap opens a table; rows run until an unindented line", () => {
  assert.deepEqual(parseBlocks([
    "AVIF : (source industrialempathy.com)",
    "                 JPEG                     WebP (compression avec perte)",
    "          50 (qualité faible)                    55 (qualité faible)",
    " inconnu",
    "Les formats sans perte.",
  ]), [
    { type: "paragraphe", texte: "AVIF : (source industrialempathy.com)" },
    { type: "tableau", lignes: ["JPEG WebP (compression avec perte)", "50 (qualité faible) 55 (qualité faible)", "inconnu"] },
    { type: "paragraphe", texte: "Les formats sans perte." },
  ]);
});
test("blockTexts and sectionText; tables are not quotable", () => {
  const blocks: Block[] = [
    { type: "paragraphe", texte: "A :" },
    { type: "liste", elements: ["b", "c"] },
    { type: "tableau", lignes: ["x y"] },
  ];
  assert.deepEqual(blockTexts(blocks[1]!), ["b", "c"]);
  assert.equal(sectionText(blocks), "A : b c");
});
```

- [ ] **Étape 2 : vérifier l'échec.** `npm test`. Attendu : FAIL, module introuvable.
- [ ] **Étape 3 : implémenter `blocks.ts`** selon l'algorithme ci-dessus.
- [ ] **Étape 4 : vérifier.** `npm test`. Attendu : PASS.
- [ ] **Étape 5 : commit**

```bash
git add scripts/referential/blocks.ts scripts/referential/blocks.test.ts
git commit -m "feat(referential): split fiche sections into paragraph, list and table blocks"
```

---

### Tâche 5 : Fiches et familles

**Files :**
- Create: `scripts/referential/fiches.ts`
- Test: `scripts/referential/fiches.test.ts`

**Interfaces :**
- Consumes : `readPdfPages`, `skipUnlessReferencePoppler`, `parseBlocks`, `joinLines`, `normalizeText`, `Block`, `Family`, `SectionName`.
- Produces :
  ```ts
  export type Segment =
    | { kind: "fiche"; id: string; pages: [number, number]; lines: string[] }
    | { kind: "famille"; numero: number; page: number; lines: string[] };
  export type ParsedFiche = Pick<Criterion, "id" | "famille" | "intitule" | "cible" | "metiers" | "sections" | "pages">;
  export function segmentPages(pages: string[]): Segment[];
  export function parseFiche(segment: Extract<Segment, { kind: "fiche" }>): ParsedFiche;
  export function parseFamily(segment: Extract<Segment, { kind: "famille" }>): Family;
  export function plainText(segment: Segment): string; // joinLines(segment.lines)
  ```

**Faits sur le PDF :**
- **Pages lues.** Seules les pages 19 à 130 le sont. La page 131 (« Publication ») est exclue.
- **Début de fiche.** Il est en haut de page : la première ligne non vide commence en colonne 0 par `\d\.\d+ `. Il y en a 78.
- **Page de famille.**
  - Sa première ligne non vide correspond à `^\s*[1-9]\s+\S` sans être un début de fiche.
  - Il y en a 9, aux pages 19, 35, 49, 60, 78, 92, 101, 107 et 122. Exemples : `7   Backend`, `   5 Contenus`.
  - Une fiche couvre les pages de son début jusqu'à la page qui précède le début de fiche suivant ou la page de famille suivante.
- **Lignes retirées des segments.** Les pieds de page (`^\s*Page \d+ sur \d+\s*$`) et les libellés de pictogrammes (`^\s*Niveau de (difficulté|priorité) :\s*$`).
- **En-tête d'une fiche.**
  - L'intitulé couvre les lignes qui précèdent la ligne `^\s*Cible :`, sans le préfixe `\d\.\d+ `.
  - La cible couvre la ligne `Cible :`, après l'étiquette, et ses lignes de suite jusqu'à `^\s*Métiers concernés :`.
  - Les métiers couvrent cette ligne, après l'étiquette, et ses suites jusqu'au premier titre de section. On découpe sur `,` et on trim chaque élément.
- **Titres de section.** Une ligne dont le texte trimé vaut exactement l'un des titres suivants :
  - `OBJECTIF` → `objectif` ;
  - `MISE EN ŒUVRE` → `mise_en_oeuvre` ;
  - `MOYEN DE TEST OU DE CONTRÔLE` → `moyen_de_test` ;
  - `POUR ALLER PLUS LOIN` → `pour_aller_plus_loin`.
- **Pages de famille.** La ligne d'en-tête donne `numero` et `intitule` ; les lignes suivantes passent par `parseBlocks`.

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readPdfPages, skipUnlessReferencePoppler } from "./pdf.ts";
import { parseFamily, parseFiche, segmentPages, type Segment } from "./fiches.ts";

const PDF = "docs/rgesn/referentiel_general_ecoconception_des_services_numeriques_version_2024.pdf";
const skip = skipUnlessReferencePoppler();
const segments: Segment[] = skip ? [] : segmentPages(readPdfPages(PDF));
const fiches = segments.filter((s) => s.kind === "fiche");
const fiche = (id: string) => parseFiche(fiches.find((s) => s.id === id)!);

test("78 fiches and 9 family pages, footers and pictogram labels removed", { skip }, () => {
  assert.equal(fiches.length, 78);
  assert.deepEqual(segments.filter((s) => s.kind === "famille").map((s) => s.page), [19, 35, 49, 60, 78, 92, 101, 107, 122]);
  assert.deepEqual(fiches.find((s) => s.id === "1.1")!.pages, [20, 21]);
  assert.deepEqual(fiches.find((s) => s.id === "3.3")!.pages, [53, 54]);
  assert.deepEqual(fiches.find((s) => s.id === "6.7")!.pages, [100, 100]);
  assert.deepEqual(fiches.find((s) => s.id === "9.7")!.pages, [130, 130]);
  assert.ok(segments.every((s) => s.lines.every((l) => !/Page \d+ sur 131|Niveau de (difficulté|priorité) :/.test(l))));
});
test("3.3 header and test section", { skip }, () => {
  const f = fiche("3.3");
  assert.equal(f.famille, 3);
  assert.equal(f.intitule, "Le service numérique est-il en mesure de supporter l’évolution technique des protocoles ?");
  assert.equal(f.cible, "N/A si le service numérique n’utilise pas de connexion réseau internet");
  assert.deepEqual(f.metiers, ["Architecte Système", "Développeur", "Responsable RSE/Numérique soutenable"]);
  assert.deepEqual(f.sections.pour_aller_plus_loin, []);
  assert.deepEqual(f.sections.moyen_de_test, [
    { type: "paragraphe", texte: "Vérifier la mise en œuvre en s’assurant :" },
    { type: "liste", elements: [
      "Que les différents composants du service numérique fonctionnent bien :",
      "En IPv6 et ne font appel à aucun service tiers IPv4-only.",
      "En HTTPS et non en HTTP.",
      "Que la dernière version de TLS (au moment de la rédaction de ce référentiel : TLS v1.3) est bien supportée.",
      "De l’adéquation du protocole utilisé par rapport au contenu transféré en tenant compte de son empreinte environnementale, ce qui peut être réalisé en :",
      "Analysant les caractéristiques techniques du protocole dans le contexte des besoins du service, voire en réalisant des scénarios-tests ou des comparaisons de performances ;",
      "Prenant en compte l'impact environnemental du protocole utilisé, notamment la consommation d'énergie et les ressources informatiques sous-jacentes à son usage.",
    ] },
    { type: "paragraphe", texte: "Le critère est validé si le choix des protocoles nécessaires au fonctionnement du service en assure sa pérennité, en respectant, selon ses fonctionnalités, les conditions susmentionnées. Documenter les protocoles utilisés dans la déclaration d’écoconception." },
  ]);
});
test("cible of 2.5 spans two lines and keeps the fiche wording", { skip }, () => {
  assert.equal(fiche("2.5").cible, "N/A si le service numérique ne propose pas d’interface utilisateur sur écran");
});
test("tables only in 5.1 to 5.4, kept row by row", { skip }, () => {
  const rows = fiches.map((s) => parseFiche(s))
    .map((f) => [f.id, Object.values(f.sections).flat().filter((b) => b.type === "tableau").reduce((n, b) => n + b.lignes.length, 0)] as const)
    .filter(([, n]) => n > 0);
  assert.deepEqual(rows, [["5.1", 9], ["5.2", 5], ["5.3", 8], ["5.4", 20]]);
});
test("eight fiches have « Pour aller plus loin »", { skip }, () => {
  const ids = fiches.map((s) => parseFiche(s)).filter((f) => f.sections.pour_aller_plus_loin.length > 0).map((f) => f.id);
  assert.deepEqual(ids, ["1.6", "5.1", "5.3", "5.4", "6.3", "7.4", "8.1", "8.6"]);
});
test("families", { skip }, () => {
  const families = segments.filter((s) => s.kind === "famille").map((s) => parseFamily(s));
  assert.deepEqual(families.map((f) => [f.numero, f.intitule]), [
    [1, "Stratégie"], [2, "Spécifications"], [3, "Architecture"], [4, "Expérience et interface utilisateur (UX / UI)"],
    [5, "Contenus"], [6, "Frontend"], [7, "Backend"], [8, "Hébergement"], [9, "Algorithmie"],
  ]);
  assert.deepEqual(families[6]!.introduction, [{ type: "paragraphe", texte: "La partie s’intéresse à l’ensemble des composants en opération côté serveur pour permettre le fonctionnement d’un service numérique." }]);
});
```

- [ ] **Étape 2 : vérifier l'échec.** `npm test`. Attendu : FAIL, module introuvable.
- [ ] **Étape 3 : implémenter `fiches.ts`.** Une fiche sans ligne `Cible :` ou `Métiers concernés :` lève `Error("<id>: <label> line not found")`.
- [ ] **Étape 4 : vérifier.** `npm test`. Attendu : PASS.
- [ ] **Étape 5 : commit**

```bash
git add scripts/referential/fiches.ts scripts/referential/fiches.test.ts
git commit -m "feat(referential): segment the PDF into fiches and families and parse them"
```

---

### Tâche 6 : Règles 1 à 6 et écarts connus

**Files :**
- Create: `scripts/referential/source-rules.ts`, `docs/rgesn/ecarts-connus.json`
- Test: `scripts/referential/source-rules.test.ts`

**Interfaces :**
- Consumes : `SheetCriterion`, `PriorityListEntry`, `Criterion`, `WEIGHTS`, `compareIds`.
- Produces : les fonctions ci-dessous. Chacune renvoie la liste de ses erreurs, vide en cas de succès.
  ```ts
  export type KnownGaps = {
    cibles: { id: string; fiche: string; tableur: string }[];
    priorites: { id: string; listes: Priority[]; tableur: Priority | null }[];
  };
  export function readPinnedHashes(readme: string): Map<string, string>;               // nom de fichier → sha256
  export function checkSourceHashes(pinned: Map<string, string>, actual: Map<string, string>): string[]; // règle 1
  export function checkSameIds(ficheIds: string[], sheetIds: string[]): string[];      // règle 2 : mêmes ensembles, 78 chacun
  export function checkTitles(fiches: { id: string; intitule: string }[], sheet: SheetCriterion[]): string[]; // règle 3
  export function computeGaps(fiches: { id: string; cible: string }[], sheet: SheetCriterion[], lists: PriorityListEntry[]): KnownGaps;
  export function checkKnownGaps(actual: KnownGaps, known: KnownGaps): string[];        // règle 4
  export function checkPriorityCounts(criteria: { priorite: Priority }[]): string[];   // règle 5
  export function checkApplicableToAll(criteria: { applicable_a_tous: boolean }[]): string[]; // règle 6
  ```
- **Écarts.**
  - `computeGaps` trie par `compareIds`.
  - Un écart de cible se produit quand la cible de la fiche diffère de celle du tableur.
  - Un écart de priorité se produit quand les priorités des listes pour un identifiant ne valent pas exactement `[priorité du tableur]`. Les priorités des listes sont triées dans l'ordre Prioritaire, Recommandé, Modéré.
  - Les identifiants considérés sont l'union de ceux du tableur et de ceux des listes. `tableur` vaut `null` pour un identifiant absent du tableur.

- [ ] **Étape 1 : écrire `docs/rgesn/ecarts-connus.json` à la main.** Les apostrophes sont des `’` (U+2019), comme dans les sources.

```json
{
  "cibles": [
    { "id": "2.5", "fiche": "N/A si le service numérique ne propose pas d’interface utilisateur sur écran", "tableur": "N/A si le service numérique ne propose d’interface utilisateur sur écran" },
    { "id": "4.1", "fiche": "Applicables à tous les services", "tableur": "Applicable à tous les services" },
    { "id": "5.4", "fiche": "N/A si le service numérique ne repose pas de vidéos", "tableur": "N/A si le service numérique ne propose pas de vidéos" }
  ],
  "priorites": [
    { "id": "4.3", "listes": ["Prioritaire", "Recommandé"], "tableur": "Recommandé" },
    { "id": "4.13", "listes": [], "tableur": "Prioritaire" }
  ]
}
```

- [ ] **Étape 2 : écrire les tests qui échouent**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Criterion, Priority, Referential } from "../../src/referential/types.ts";
import type { Segment } from "./fiches.ts";
import type { SheetCriterion } from "./spreadsheet.ts";
import * as r from "./source-rules.ts";

const H = (c: string) => c.repeat(64);
const row = (id: string, priorite: Priority = "Modéré", cible = "C"): SheetCriterion =>
  ({ id, intitule: `T${id}`, priorite, difficulte: "Faible", cible });

test("rule 1 reads the real README", () => {
  const pinned = r.readPinnedHashes(readFileSync("docs/rgesn/README.md", "utf8"));
  assert.equal(pinned.size, 2);
  assert.equal(pinned.get("rgesn_2024_outil_declaration_ecoconception.xlsx"), "709b8098f51b7f90144cd037bd75c526165cb452be9a42af31d4a48ee3e37d9a");
});
test("rule 1 fails when a source has no pinned hash, and on a mismatch", () => {
  const pinned = new Map([["a.pdf", H("a")]]);
  assert.match(r.checkSourceHashes(pinned, new Map([["a.pdf", H("a")], ["b.xlsx", H("b")]])).join("\n"), /b\.xlsx: no pinned sha256/);
  assert.match(r.checkSourceHashes(pinned, new Map([["a.pdf", H("c")]])).join("\n"), /a\.pdf: sha256 c+ differs from pinned a+/);
  assert.deepEqual(r.checkSourceHashes(pinned, new Map([["a.pdf", H("a")]])), []);
});
test("rule 2 requires the same 78 ids", () => {
  const ids = Array.from({ length: 78 }, (_, i) => `${1 + Math.floor(i / 10)}.${(i % 10) + 1}`);
  assert.deepEqual(r.checkSameIds(ids, [...ids].reverse()), []);
  const errors = r.checkSameIds(ids, [...ids.slice(1), "9.99"]).join("\n");
  assert.match(errors, /1\.1.*only in the fiches/);
  assert.match(errors, /9\.99.*only in the spreadsheet/);
  assert.match(r.checkSameIds(ids.slice(1), ids.slice(1)).join("\n"), /expected 78/);
});
test("rule 3 compares titles", () => {
  assert.deepEqual(r.checkTitles([{ id: "1.1", intitule: "T1.1" }], [row("1.1")]), []);
  assert.match(r.checkTitles([{ id: "1.1", intitule: "Autre" }], [row("1.1")]).join(), /1\.1/);
});
test("rule 4 reports new and vanished gaps", () => {
  const gaps = r.computeGaps([{ id: "1.1", cible: "A" }, { id: "1.2", cible: "C" }], [row("1.1"), row("1.2", "Prioritaire")],
    [{ id: "1.1", priorite: "Modéré" }, { id: "1.2", priorite: "Modéré" }]);
  assert.deepEqual(gaps, {
    cibles: [{ id: "1.1", fiche: "A", tableur: "C" }],
    priorites: [{ id: "1.2", listes: ["Modéré"], tableur: "Prioritaire" }],
  });
  assert.deepEqual(r.checkKnownGaps(gaps, gaps), []);
  const errors = r.checkKnownGaps(gaps, { cibles: [], priorites: [{ id: "4.3", listes: [], tableur: "Modéré" }] }).join("\n");
  assert.match(errors, /new gap.*1\.1/);
  assert.match(errors, /known gap no longer present.*4\.3/);
});
test("rule 5 counts priorities and the total weight", () => {
  const make = (p: number, r_: number, m: number) => [
    ...Array(p).fill({ priorite: "Prioritaire" }), ...Array(r_).fill({ priorite: "Recommandé" }), ...Array(m).fill({ priorite: "Modéré" }),
  ];
  assert.deepEqual(r.checkPriorityCounts(make(30, 29, 19)), []);
  assert.match(r.checkPriorityCounts(make(31, 28, 19)).join("\n"), /30\/29\/19/);
});
test("rule 6 expects 18 criteria applicable to all", () => {
  const make = (n: number) => Array.from({ length: 78 }, (_, i) => ({ applicable_a_tous: i < n }));
  assert.deepEqual(r.checkApplicableToAll(make(18)), []);
  assert.match(r.checkApplicableToAll(make(17)).join(), /18/);
});
```

- [ ] **Étape 3 : vérifier l'échec.** `npm test`. Attendu : FAIL, module introuvable.
- [ ] **Étape 4 : implémenter `source-rules.ts`.**
  - `readPinnedHashes` lit les lignes du tableau du README de la forme ``| `fichier` | … | `sha256` |``.
  - `checkPriorityCounts` vérifie à la fois 30/29/19 et un total `WEIGHTS` de 100,25.
- [ ] **Étape 5 : vérifier.** `npm test`. Attendu : PASS.
- [ ] **Étape 6 : commit**

```bash
git add scripts/referential/source-rules.ts scripts/referential/source-rules.test.ts docs/rgesn/ecarts-connus.json
git commit -m "feat(referential): extraction rules 1 to 6 and hand-written known gaps"
```

---

### Tâche 7 : Extraction et fichier produit

**Files :**
- Create: `scripts/referential/build.ts`, `scripts/referential/extract.ts`, `docs/rgesn/rgesn-2024.json` (produit)
- Modify: `docs/rgesn/README.md`
- Test: `scripts/referential/build.test.ts`

**Interfaces :**
- Consumes : tout ce qui précède.
- Produces, dans `build.ts` :
  ```ts
  export const PATHS = {
    pdf: "docs/rgesn/referentiel_general_ecoconception_des_services_numeriques_version_2024.pdf",
    xlsx: "docs/rgesn/rgesn_2024_outil_declaration_ecoconception.xlsx",
    readme: "docs/rgesn/README.md",
    gaps: "docs/rgesn/ecarts-connus.json",
    referential: "docs/rgesn/rgesn-2024.json",
    mapping: "docs/rgesn-mapping.json",
  } as const;
  export function extractReferential(): { referential: Referential | null; errors: string[] };
  export function renderReferential(referential: Referential): string; // JSON.stringify(r, null, 2) + "\n"
  ```

**Déroulé de `extractReferential` :**
1. **Règle 1.** Les sha256 de `PATHS.pdf` et `PATHS.xlsx` sont comparés au README. En cas d'échec, `referential: null`.
2. **Version de poppler.** Elle doit valoir `REFERENCE_POPPLER`. Sinon, erreur : « regenerate only with pdftotext 26.10.0 (ADR-002 D2) ». Changer de version passe donc par une modification relue de cette constante.
3. **Lecture des sources.** Pages, segments, fiches, familles, note 7, listes, tableur.
4. **Règles 2 et 3.** En cas d'échec, `referential: null`.
5. **Assemblage.** Chaque critère suit l'ordre des fiches.
   - `priorite` et `difficulte` viennent du tableur.
   - `applicable_a_tous` vaut `cible.startsWith("Applicable")`.
   - `note_7` vaut l'appartenance à la note 7.
   - `sources` vaut `[{ fichier, sha256 }]`, le PDF puis le tableur, avec les noms de fichier sans répertoire.
   - `rgesn` vaut `"rgesn@2024"`.
6. **Règles 4, 5 et 6.** Le référentiel n'est renvoyé que si toutes les règles passent.

`extract.ts` appelle `extractReferential`. Il affiche les erreurs et sort en code 1, ou écrit `renderReferential` dans `PATHS.referential` et affiche « wrote docs/rgesn/rgesn-2024.json (78 criteria) ».

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Referential } from "../../src/referential/types.ts";
import { extractReferential, PATHS, renderReferential } from "./build.ts";
import { sectionText } from "./blocks.ts";
import { skipUnlessReferencePoppler } from "./pdf.ts";

const committed = () => JSON.parse(readFileSync(PATHS.referential, "utf8")) as Referential;
const byId = (id: string) => committed().criteres.find((c) => c.id === id)!;

test("committed referential: counts and metadata", () => {
  const ref = committed();
  assert.equal(ref.criteres.length, 78);
  assert.equal(ref.poppler, "26.10.0");
  assert.deepEqual(ref.sources.map((s) => s.fichier), [
    "referentiel_general_ecoconception_des_services_numeriques_version_2024.pdf",
    "rgesn_2024_outil_declaration_ecoconception.xlsx",
  ]);
  const c = byId("6.3");
  assert.deepEqual([c.famille, c.priorite, c.difficulte, c.applicable_a_tous, c.note_7, c.pages], [6, "Modéré", "Faible", false, false, [95, 96]]);
  assert.equal(byId("3.3").note_7, true);
  assert.equal(byId("4.1").cible, "Applicables à tous les services");
  assert.equal(byId("4.1").applicable_a_tous, true);
});
test("committed referential: verbatim text, typos kept", () => {
  assert.deepEqual(byId("6.3").sections.moyen_de_test, [{ type: "paragraphe", texte: "Le critère est validé si les requêtes du service numérique utilisent un mécanisme de compression des données au niveau du frontend. Pour le protocole HTTP et la compression HTML, les mécanismes de compression Brotli ou GZIP sont conseillés." }]);
  assert.ok(sectionText(byId("6.3").sections.mise_en_oeuvre).includes("Ce critère s’applique uniquement aux fichiers texte (HTML, CSS, JavaScript par exemple)."));
  assert.ok(sectionText(byId("6.4").sections.moyen_de_test).includes("Pour être valider ce critère"));
  assert.ok(sectionText(byId("3.3").sections.mise_en_oeuvre).includes("« SSLProtocol al -SSLv3 -TLSv1 -TLSv1.1 »"));
});
test("regenerating reproduces the committed file byte for byte", { skip: skipUnlessReferencePoppler() }, () => {
  const { referential, errors } = extractReferential();
  assert.deepEqual(errors, []);
  assert.equal(renderReferential(referential!), readFileSync(PATHS.referential, "utf8"));
});
```

- [ ] **Étape 2 : vérifier l'échec.** `npm test`. Attendu : FAIL, module `./build.ts` introuvable.
- [ ] **Étape 3 : implémenter `build.ts` et `extract.ts`.**
- [ ] **Étape 4 : produire le fichier.** `npm run extract:referential`. Attendu : `wrote docs/rgesn/rgesn-2024.json (78 criteria)`, code 0. Si une règle échoue, corriger l'analyse, jamais `ecarts-connus.json`. Un écart nouveau et réel se signale à l'humain avant toute modification.
- [ ] **Étape 5 : relire le fichier produit.**
  - Ouvrir 1.1, 3.3, 5.2 et 9.7 dans `docs/rgesn/rgesn-2024.json` et les comparer aux pages 20–21, 53–54, 81 et 130 du PDF.
  - Aucun mot ne doit manquer ni être ajouté. Seuls les découpages en blocs peuvent différer de la mise en page.
- [ ] **Étape 6 : vérifier.** `npm test` et `npm run typecheck`. Attendu : PASS.
- [ ] **Étape 7 : mettre à jour `docs/rgesn/README.md`.** Ajouter sous le tableau un paragraphe en français :
  - `rgesn-2024.json` est produit par `npm run extract:referential`, uniquement avec poppler 26.10.0, et ne se modifie pas à la main ;
  - `ecarts-connus.json` est écrit à la main (ADR-002 D7, règle 4).
- [ ] **Étape 8 : commit**

```bash
git add scripts/referential/build.ts scripts/referential/extract.ts scripts/referential/build.test.ts docs/rgesn/rgesn-2024.json docs/rgesn/README.md
git commit -m "feat(referential): extract rgesn-2024.json from the official sources"
```

---

### Tâche 8 : Règles 7 et 8, commande de vérification

**Files :**
- Modify: `scripts/referential/source-rules.ts`, `scripts/referential/source-rules.test.ts`
- Create: `scripts/referential/verification.ts`, `scripts/referential/verify.ts`
- Test: `scripts/referential/verification.test.ts`

**Interfaces :**
- Produces, dans `source-rules.ts` :
  ```ts
  export function checkSheetMetadata(criteria: Criterion[], sheet: SheetCriterion[]): string[]; // règle 7 : priorite et difficulte
  export function checkTextInPdf(referential: Referential, segments: Segment[]): string[];     // règle 8
  ```
- Produces, dans `verification.ts` :
  ```ts
  export type RuleReport = { rule: string; errors: string[] };
  export function verifySources(referential: Referential, sheet: SheetCriterion[], segments: Segment[]): RuleReport[]; // règles 7 et 8
  ```
- **Règle 7.** `checkSheetMetadata`, puis `checkSameIds`, `checkPriorityCounts` et `checkApplicableToAll` sur le fichier produit, le tout dans un seul rapport `"7"`.
- **Règle 8.** Pour chaque critère :
  - l'intitulé, la cible, chaque métier et chaque texte de `blockTexts` de chaque section doivent être des sous-chaînes de `plainText` du segment de fiche de même identifiant ;
  - de même pour l'intitulé et les blocs d'introduction de chaque famille dans son segment de famille.
  - Message d'erreur : `<id>: text not found in the PDF: "<80 premiers caractères>"`.

`verify.ts` :
- charge `PATHS.referential` ;
- lit le tableur et les pages du PDF avec le pdftotext installé ;
- affiche `pdftotext <version>`, puis, pour chaque rapport, `rule N: ok` ou `rule N: <erreur>` sur autant de lignes que d'erreurs ;
- sort en code 1 s'il y a au moins une erreur.

- [ ] **Étape 1 : écrire les tests qui échouent** (dans `source-rules.test.ts`)

```ts
test("rule 7 compares priority and difficulty with the spreadsheet", () => {
  const crit = { id: "1.1", priorite: "Modéré", difficulte: "Faible" } as unknown as Criterion;
  assert.deepEqual(r.checkSheetMetadata([crit], [row("1.1")]), []);
  assert.match(r.checkSheetMetadata([{ ...crit, priorite: "Prioritaire" }], [row("1.1")]).join(), /1\.1.*priorite/);
});
test("rule 8 finds every text in the fresh PDF text and reports a hand edit", () => {
  const segment: Segment = { kind: "fiche", id: "1.1", pages: [20, 20], lines: ["1.1 Titre ?", "   Cible : Tous", "Métiers concernés : Dev", "OBJECTIF", "Un texte", "sur deux lignes."] };
  const crit = { id: "1.1", intitule: "Titre ?", cible: "Tous", metiers: ["Dev"],
    sections: { objectif: [{ type: "paragraphe", texte: "Un texte sur deux lignes." }], mise_en_oeuvre: [], moyen_de_test: [], pour_aller_plus_loin: [] } } as unknown as Criterion;
  const ref = { criteres: [crit], familles: [] } as unknown as Referential;
  assert.deepEqual(r.checkTextInPdf(ref, [segment]), []);
  const edited = { ...crit, sections: { ...crit.sections, objectif: [{ type: "paragraphe", texte: "Un texte corrigé." }] } } as Criterion;
  assert.match(r.checkTextInPdf({ ...ref, criteres: [edited] }, [segment]).join(), /1\.1: text not found in the PDF: "Un texte corrigé\."/);
});
```

et dans `verification.test.ts` :

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PATHS } from "./build.ts";
import { segmentPages } from "./fiches.ts";
import { popplerVersion, readPdfPages } from "./pdf.ts";
import { readSheetCriteria } from "./spreadsheet.ts";
import { verifySources } from "./verification.ts";

test("the committed referential passes rules 7 and 8 with the installed pdftotext", { skip: popplerVersion() === null && "pdftotext not installed" }, () => {
  const ref = JSON.parse(readFileSync(PATHS.referential, "utf8"));
  const reports = verifySources(ref, readSheetCriteria(PATHS.xlsx), segmentPages(readPdfPages(PATHS.pdf)));
  assert.deepEqual(reports, [{ rule: "7", errors: [] }, { rule: "8", errors: [] }]);
});
```

- [ ] **Étape 2 : vérifier l'échec.** `npm test`. Attendu : FAIL.
- [ ] **Étape 3 : implémenter** les deux règles, `verification.ts` et `verify.ts`.
- [ ] **Étape 4 : vérifier.** `npm test`, puis `npm run verify:referential`. Attendu : `rule 7: ok`, `rule 8: ok`, code 0.
- [ ] **Étape 5 : vérifier que la règle 8 détecte une retouche.**
  - Modifier temporairement un mot d'un paragraphe de 6.3 dans `docs/rgesn/rgesn-2024.json`, puis lancer `npm run verify:referential`.
  - Attendu : `rule 8: 6.3: text not found in the PDF: …`, code 1.
  - Annuler la modification avec `git checkout docs/rgesn/rgesn-2024.json`.
- [ ] **Étape 6 : commit**

```bash
git add scripts/referential/source-rules.ts scripts/referential/source-rules.test.ts scripts/referential/verification.ts scripts/referential/verification.test.ts scripts/referential/verify.ts
git commit -m "feat(referential): CI rules 7 and 8 and the verify command"
```

---

### Tâche 9 : Types et validation du mapping, registre des checks

**Files :**
- Modify: `src/referential/types.ts`
- Create: `src/referential/mapping.ts`, `src/checks/registry.ts`
- Test: `src/referential/mapping.test.ts`

**Interfaces :**
- Produces, dans `src/referential/types.ts` :
  ```ts
  export type Provenance = "mesure" | "configuration" | "declaration";
  export type Excerpt = { section: string; texte: string };
  export type Threshold = { nom: string; nature: "cite" | "declare" | "interprete"; citation?: Excerpt; justification?: string };
  export type Requirement = {
    id: string; citations: Excerpt[]; portee: Excerpt[]; nature: Provenance; profils?: string[];
    maille: "service" | "etape"; publication: boolean; seuils: Threshold[]; checks: string[];
  };
  export type Mapping = { rgesn: "rgesn@2024"; mapping_rev: number; retires: string[]; a_decouper: string[]; exigences: Record<string, Requirement[]> };
  ```
- Produces : `validateMapping(data: unknown, criterionIds: readonly string[]): string[]`, dans `src/referential/mapping.ts`.
- Produces, dans `src/checks/registry.ts` :
  ```ts
  export type CheckDefinition = {
    id: string;                            // "compression-texte@1"
    provenance: Provenance;
    reads: readonly string[];              // types de preuve lus pour conclure, ex. "reseau.requete"
    readsForRemediation: readonly string[];
    motifs: readonly string[];
    canEstablishConforme: boolean;         // false : le check ne peut que proposer conforme
  };
  export const CHECKS: readonly CheckDefinition[] = [];
  ```

**Ce que `validateMapping` contrôle.**
- **Messages.** Chaque erreur nomme son chemin, par exemple `exigences.3.3[0] (3.3/ipv6): unknown field "publiction"`.
- **Racine.**
  - `rgesn` vaut `"rgesn@2024"` ; `mapping_rev` est un entier ≥ 1.
  - `retires` est une liste de chaînes. `a_decouper` est une liste sans doublon d'identifiants connus.
  - Les clés de `exigences` sont des identifiants connus, et aucune ne figure dans `a_decouper`.
- **Exigence.**
  - Elle n'a que les champs du type. Un champ inconnu est une erreur.
  - `nature` et `maille` appartiennent à leurs énumérations ; `publication` est un booléen ; `checks` et `profils` sont des listes de chaînes.
- **Extraits.** Chaque section de `citations` vaut `mise_en_oeuvre` ou `moyen_de_test`. Une section de `portee` vaut en plus, au choix, `intitule`.
- **Seuils.** `cite` exige `citation`, `interprete` exige `justification`.

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { validateMapping } from "./mapping.ts";

const IDS = ["3.3", "6.3", "6.2"];
const req = { id: "6.3/compression-texte", citations: [{ section: "moyen_de_test", texte: "x" }], portee: [], nature: "mesure",
  maille: "etape", publication: false, seuils: [], checks: [] };
const base = { rgesn: "rgesn@2024", mapping_rev: 1, retires: [], a_decouper: ["3.3", "6.2"], exigences: { "6.3": [req] } };

test("a well-formed mapping has no errors", () => {
  assert.deepEqual(validateMapping(base, IDS), []);
});
test("names the requirement and the field on a typo", () => {
  const { publication, ...rest } = req;
  const errors = validateMapping({ ...base, exigences: { "6.3": [{ ...rest, publiction: false, nature: "mesures" }] } }, IDS).join("\n");
  assert.match(errors, /6\.3\/compression-texte.*unknown field "publiction"/);
  assert.match(errors, /6\.3\/compression-texte.*publication/);
  assert.match(errors, /6\.3\/compression-texte.*nature.*"mesures"/);
});
test("rejects unknown criteria and overlap with a_decouper", () => {
  assert.match(validateMapping({ ...base, a_decouper: ["3.3", "6.2", "6.3"] }, IDS).join(), /6\.3.*a_decouper/);
  assert.match(validateMapping({ ...base, exigences: { "9.99": [] } }, IDS).join(), /9\.99/);
});
test("checks citation sections and threshold requirements", () => {
  const bad = { ...req, citations: [{ section: "objectif", texte: "x" }], seuils: [{ nom: "s", nature: "cite" }] };
  const errors = validateMapping({ ...base, exigences: { "6.3": [bad] } }, IDS).join("\n");
  assert.match(errors, /citations.*objectif/);
  assert.match(errors, /seuils.*citation/);
});
```

- [ ] **Étape 2 : vérifier l'échec.** `npm test`. Attendu : FAIL.
- [ ] **Étape 3 : implémenter** les types, `validateMapping` et `registry.ts`.
- [ ] **Étape 4 : vérifier.** `npm test` et `npm run typecheck`. Attendu : PASS.
- [ ] **Étape 5 : commit**

```bash
git add src/referential/types.ts src/referential/mapping.ts src/referential/mapping.test.ts src/checks/registry.ts
git commit -m "feat(referential): mapping types and validation, empty check registry"
```

---

### Tâche 10 : Règles 9 à 13, décompte de D6, mapping initial

**Files :**
- Create: `scripts/referential/mapping-rules.ts`, `docs/rgesn-mapping.json`
- Modify: `scripts/referential/verification.ts`, `scripts/referential/verify.ts`
- Test: `scripts/referential/mapping-rules.test.ts`

**Interfaces :**
- Consumes : `Mapping`, `Requirement`, `Referential`, `CheckDefinition`, `CHECKS`, `validateMapping`, `sectionText`.
- Produces, dans `mapping-rules.ts` :
  ```ts
  export function checkCitations(mapping: Mapping, referential: Referential): string[];         // règle 9
  export function checkCompleteness(mapping: Mapping, referential: Referential): string[];      // règle 10
  export function checkPublication(mapping: Mapping, referential: Referential): string[];       // règle 11
  export function checkRequirementIds(mapping: Mapping): string[];                              // règle 12
  export function checkRegistry(mapping: Mapping, checks: readonly CheckDefinition[]): string[]; // règle 13
  export type CoverageRow = { nature: Provenance; outillage: "etablit" | "propose" | "aucun"; exigences: number };
  export function countCoverage(mapping: Mapping, checks: readonly CheckDefinition[]): CoverageRow[];
  ```
- Produces, dans `verification.ts` : `verifyMapping(mapping: unknown, referential: Referential, checks: readonly CheckDefinition[]): { reports: RuleReport[]; coverage: CoverageRow[] | null }`. Si `validateMapping` échoue, `verifyMapping` renvoie un seul rapport `"mapping"` et `coverage: null`.

**Règles.**
- **Règle 9.**
  - Chaque `texte` de `citations`, de `portee` et de `seuils[].citation` est une sous-chaîne de `sectionText` de la section désignée, ou de l'`intitule` pour `intitule`.
  - Si l'extrait contient `'` et que sa version avec `’` est trouvée, le message ajoute : `use ’ (U+2019) instead of '`.
- **Règle 10.** Chaque critère hors `a_decouper` a au moins une exigence, et chaque exigence au moins une citation.
- **Règle 11.** Chaque critère dont `note_7` est vrai et qui n'est pas dans `a_decouper` a au moins une exigence dont `publication` est vrai. 3.5 est exempté.
- **Règle 12.**
  - Les identifiants d'exigence sont uniques et absents de `retires`.
  - Chacun vaut `<critère>/<nom>`, où `<critère>` est la clé qui le contient et `<nom>` correspond à `^[a-z0-9]+(-[a-z0-9]+)*$`.
- **Règle 13.**
  - Chaque check cité correspond à `^[a-z0-9-]+@\d+$` et existe dans le registre.
  - Chaque check du registre est cité au moins une fois.
- **Décompte.**
  - Le décompte a toujours 9 lignes, dans l'ordre nature (`mesure`, `configuration`, `declaration`) × outillage (`etablit`, `propose`, `aucun`).
  - L'outillage vaut `etablit` si l'un des checks de l'exigence a `canEstablishConforme`, `propose` si elle a des checks mais qu'aucun ne peut établir, et `aucun` si elle n'en a pas.

- [ ] **Étape 1 : écrire les tests qui échouent**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Mapping, Referential, Requirement } from "../../src/referential/types.ts";
import * as m from "./mapping-rules.ts";

const crit = (id: string, extra = {}) => ({
  id, intitule: "Le service a-t-il des ressources dont il a le contrôle ?", note_7: false,
  sections: { objectif: [], mise_en_oeuvre: [{ type: "paragraphe", texte: "Ce critère s’applique uniquement aux fichiers texte." }],
    moyen_de_test: [{ type: "liste", elements: ["Documenter les protocoles dans la déclaration d’écoconception."] }], pour_aller_plus_loin: [] },
  ...extra,
});
const ref = { criteres: [crit("6.3"), crit("3.3", { note_7: true }), crit("3.5", { note_7: true })], familles: [] } as unknown as Referential;
const req = (id: string, extra: Partial<Requirement> = {}): Requirement => ({
  id, citations: [{ section: "moyen_de_test", texte: "Documenter les protocoles" }], portee: [{ section: "intitule", texte: "dont il a le contrôle" }],
  nature: "declaration", maille: "service", publication: false, seuils: [], checks: [], ...extra,
});
const mapping = (exigences: Mapping["exigences"], a_decouper = ["3.5"]): Mapping =>
  ({ rgesn: "rgesn@2024", mapping_rev: 1, retires: ["6.3/ancien"], a_decouper, exigences });

test("rule 9 finds citations and suggests the typographic apostrophe", () => {
  assert.deepEqual(m.checkCitations(mapping({ "6.3": [req("6.3/a")] }), ref), []);
  const bad = req("6.3/a", { citations: [{ section: "moyen_de_test", texte: "dans la déclaration d'écoconception" }] });
  assert.match(m.checkCitations(mapping({ "6.3": [bad] }), ref).join(), /6\.3\/a.*use ’ \(U\+2019\) instead of '/);
  const wrongSection = req("6.3/a", { citations: [{ section: "mise_en_oeuvre", texte: "Documenter les protocoles" }] });
  assert.match(m.checkCitations(mapping({ "6.3": [wrongSection] }), ref).join(), /6\.3\/a.*mise_en_oeuvre/);
});
test("rule 10: every criterion outside a_decouper has requirements with citations", () => {
  assert.match(m.checkCompleteness(mapping({ "6.3": [req("6.3/a")] }), ref).join(), /3\.3/);
  assert.match(m.checkCompleteness(mapping({ "6.3": [req("6.3/a", { citations: [] })], "3.3": [req("3.3/a")] }), ref).join(), /6\.3\/a/);
});
test("rule 11: note-7 criteria need a publication requirement, 3.5 excepted", () => {
  assert.match(m.checkPublication(mapping({ "3.3": [req("3.3/a")] }), ref).join(), /3\.3/);
  assert.deepEqual(m.checkPublication(mapping({ "3.3": [req("3.3/a", { publication: true })], "3.5": [req("3.5/a")] }, []), ref), []);
});
test("rule 12: unique ids, not retired, prefixed by their criterion, kebab-case", () => {
  const errors = m.checkRequirementIds(mapping({ "6.3": [req("6.3/a"), req("6.3/a"), req("6.3/ancien"), req("3.3/b"), req("6.3/Bad_Name")] })).join("\n");
  assert.match(errors, /6\.3\/a.*duplicate/);
  assert.match(errors, /6\.3\/ancien.*retires/);
  assert.match(errors, /3\.3\/b.*6\.3/);
  assert.match(errors, /6\.3\/Bad_Name/);
});
test("rule 13: cited checks exist and every registered check is cited", () => {
  const check = { id: "compression-texte@1", provenance: "mesure", reads: [], readsForRemediation: [], motifs: [], canEstablishConforme: true } as const;
  assert.deepEqual(m.checkRegistry(mapping({ "6.3": [req("6.3/a", { checks: ["compression-texte@1"] })] }), [check]), []);
  assert.match(m.checkRegistry(mapping({ "6.3": [req("6.3/a", { checks: ["inconnu@1"] })] }), [check]).join("\n"), /inconnu@1[\s\S]*compression-texte@1/);
});
test("coverage crosses nature and tooling, 9 rows", () => {
  const check = { id: "c@1", provenance: "mesure", reads: [], readsForRemediation: [], motifs: [], canEstablishConforme: false } as const;
  const rows = m.countCoverage(mapping({ "6.3": [req("6.3/a", { nature: "mesure", checks: ["c@1"] }), req("6.3/b")] }), [check]);
  assert.equal(rows.length, 9);
  assert.deepEqual(rows.filter((r) => r.exigences > 0), [
    { nature: "mesure", outillage: "propose", exigences: 1 },
    { nature: "declaration", outillage: "aucun", exigences: 1 },
  ]);
});
```

- [ ] **Étape 2 : vérifier l'échec.** `npm test`. Attendu : FAIL.
- [ ] **Étape 3 : implémenter `mapping-rules.ts` et `verifyMapping`.** Brancher dans `verify.ts` :
  - charger `PATHS.mapping` et y appliquer `verifyMapping` avec `CHECKS` ;
  - afficher les rapports 9 à 13 ;
  - afficher ensuite le décompte, une ligne par combinaison : `mesure / aucun: 3` ;
  - afficher enfin `a_decouper: 76 criteria`.
- [ ] **Étape 4 : écrire `docs/rgesn-mapping.json` à la main.**
  - `mapping_rev` vaut 1 et `retires` vaut `[]`.
  - `a_decouper` contient les 76 identifiants de `rgesn-2024.json`, dans l'ordre officiel, sauf 3.3 et 6.3.
  - `exigences` vaut :

```json
{
  "3.3": [
    { "id": "3.3/ipv6",
      "citations": [
        { "section": "moyen_de_test", "texte": "En IPv6 et ne font appel à aucun service tiers IPv4-only." },
        { "section": "mise_en_oeuvre", "texte": "définir une stratégie de test IPv6 incluant des tests depuis un équipement où la connectivité IPv4 est désactivée" }
      ],
      "portee": [], "nature": "mesure", "maille": "etape", "publication": false, "seuils": [], "checks": [] },
    { "id": "3.3/https",
      "citations": [{ "section": "moyen_de_test", "texte": "En HTTPS et non en HTTP." }],
      "portee": [], "nature": "mesure", "maille": "etape", "publication": false, "seuils": [], "checks": [] },
    { "id": "3.3/tls-1-3",
      "citations": [{ "section": "moyen_de_test", "texte": "Que la dernière version de TLS (au moment de la rédaction de ce référentiel : TLS v1.3) est bien supportée." }],
      "portee": [], "nature": "mesure", "maille": "etape", "publication": false, "seuils": [], "checks": [] },
    { "id": "3.3/adequation-protocoles",
      "citations": [{ "section": "moyen_de_test", "texte": "De l’adéquation du protocole utilisé par rapport au contenu transféré en tenant compte de son empreinte environnementale" }],
      "portee": [], "nature": "declaration", "maille": "service", "publication": false, "seuils": [], "checks": [] },
    { "id": "3.3/protocoles-documentes",
      "citations": [{ "section": "moyen_de_test", "texte": "Documenter les protocoles utilisés dans la déclaration d’écoconception." }],
      "portee": [], "nature": "declaration", "maille": "service", "publication": true, "seuils": [], "checks": [] }
  ],
  "6.3": [
    { "id": "6.3/compression-texte",
      "citations": [{ "section": "moyen_de_test", "texte": "Le critère est validé si les requêtes du service numérique utilisent un mécanisme de compression des données au niveau du frontend." }],
      "portee": [
        { "section": "intitule", "texte": "dont il a le contrôle" },
        { "section": "mise_en_oeuvre", "texte": "Ce critère s’applique uniquement aux fichiers texte (HTML, CSS, JavaScript par exemple)." }
      ],
      "nature": "mesure", "maille": "etape", "publication": false, "seuils": [], "checks": [] }
  ]
}
```

  - **Choix de maille.**
    - Les trois exigences mesurables du 3.3 sont à la maille `etape`. Ainsi, un constat au niveau du service, comme l'AAAA d'un hôte, couvre toutes les étapes, et un constat d'étape reste possible (ADR-001 D4, recouvrement).
    - Les exigences déclaratives sont à la maille `service`.
  - **Champs laissés de côté.** `profils` est omis : le profil sans IPv4 de `3.3/ipv6` sera nommé au sujet 3. `checks` reste vide tant que le registre l'est (règle 13).
- [ ] **Étape 5 : vérifier.** `npm test`, puis `npm run verify:referential`. Attendu :
  - les règles 7 à 13 sont `ok` ;
  - le décompte affiche `mesure / aucun: 4` et `declaration / aucun: 2`, les 7 autres lignes valent 0 ;
  - la dernière ligne est `a_decouper: 76 criteria` ;
  - code 0.
- [ ] **Étape 6 : commit**

```bash
git add scripts/referential/mapping-rules.ts scripts/referential/mapping-rules.test.ts scripts/referential/verification.ts scripts/referential/verify.ts docs/rgesn-mapping.json
git commit -m "feat(referential): mapping rules 9 to 13, D6 coverage count, initial mapping for 3.3 and 6.3"
```

---

### Tâche 11 : CI GitHub Actions et tolérance de la règle 8 à une autre version de poppler

**Files :**
- Create: `.github/workflows/referential.yml`

- [ ] **Étape 1 : écrire le workflow.**
  - Déclencheurs : `pull_request` et `push` sur `main`. Un seul job, `runs-on: ubuntu-24.04`.
  - Étapes :
    - `actions/checkout@v5` ;
    - `actions/setup-node@v5` avec `node-version: 24` et `cache: npm` ;
    - `sudo apt-get update && sudo apt-get install -y poppler-utils` ;
    - `npm ci`, `npm run typecheck`, `npm test`, `npm run verify:referential`.
- [ ] **Étape 2 : tester la règle 8 sous un autre poppler (hypothèse d'ADR-002 D2).**
  - Docker doit tourner. S'il ne tourne pas, sauter cette étape et le dire dans le compte rendu : la première exécution de la CI servira de test.
  - Lancer :

```bash
docker run --rm -v "$PWD":/w -w /w node:24-bookworm sh -c \
  'apt-get update -qq && apt-get install -y -qq poppler-utils >/dev/null && pdftotext -v && node scripts/referential/verify.ts'
```

  - Attendu : une version de poppler différente de 26.10.0 (22.12 sous Debian bookworm), les règles 7 à 13 `ok`, code 0.
  - En cas d'échec de la règle 8, s'arrêter et rapporter à l'humain les blocs introuvables. Ne changer ni la normalisation ni les règles sans amender ADR-002.
- [ ] **Étape 3 : vérifier le workflow en local.** `npm ci && npm run typecheck && npm test && npm run verify:referential`. Attendu : tout passe, code 0.
- [ ] **Étape 4 : commit**

```bash
git add .github/workflows/referential.yml
git commit -m "ci: verify the referential on every pull request"
```

- [ ] **Étape 5 : rendre compte.** Le compte rendu indique :
  - la version de poppler essayée à l'étape 2 et le résultat de la règle 8, ou le fait que l'essai n'a pas eu lieu ;
  - que la CI n'a pas encore tourné si le dépôt n'a pas de remote GitHub.
