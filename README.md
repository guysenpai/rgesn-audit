# rgesn-audit

rgesn-audit vérifie un site web au regard du RGESN 2024, le référentiel général d'écoconception de services numériques (78 critères). Il ouvre votre site dans le navigateur Chromium, garde ce qu'il y observe (les requêtes, les serveurs qui répondent) et y ajoute les réponses que votre équipe déclare. Il en tire un verdict par critère et un rapport qui dit, pour chaque défaut, comment le corriger.

Aujourd'hui, il juge 4 critères sur 78 : 1.3 (un référent écoconception), 3.3 (les protocoles : IPv6, HTTPS, TLS 1.3), 6.2 (le cache du navigateur) et 6.3 (la compression). Le rapport liste les 74 autres, qu'il ne sait pas encore juger.

## Installer dans votre projet

Il faut Node 24 ou plus récent. L'outil n'est pas publié sur npm : on l'installe depuis un clone de ce dépôt. Ici, le clone s'appelle `rgesn-audit` et se trouve à côté de votre projet.

Dans le clone, installez ses dépendances, puis fabriquez le paquet :

```bash
npm ci
npm pack
```

`npm pack` crée le fichier `rgesn-audit-0.1.0.tgz`. Dans votre projet :

```bash
npm install --no-audit ../rgesn-audit/rgesn-audit-0.1.0.tgz
npx playwright install chromium
```

La première commande installe l'outil et ce dont il a besoin : Playwright, qui pilote le navigateur, et yaml. L'option `--no-audit` évite d'envoyer au registre npm le nom de l'outil, qui n'y est pas publié. La seconde télécharge Chromium ; s'il est déjà là, elle ne fait rien. Sous Linux, ajoutez `--with-deps` : Chromium a besoin de bibliothèques du système, et cette option les installe avec lui.

## Premier audit

Dans votre projet, donnez l'adresse d'une page :

```bash
npx rgesn-audit auditer --url https://votre-site.example
```

L'outil ouvre la page dans Chromium, puis affiche une ligne par critère jugé et trois chemins. Sur la page d'accueil de l'application témoin de ce dépôt, il affiche :

```text
1.3  non évalué
3.3  non conforme (mesure)
6.2  non évalué
6.3  conforme (mesure)
.rgesn-audit/jeux/5c75640da51d36ab6125bfccf371b58293b00fff24bd5808a5a25bbc81457561
.rgesn-audit/evaluations/1ec924fb41d219174cabcf3e643cd59ae3d6b3b27f65be1a6fa419b1c025c7bd.json
.rgesn-audit/rapports/1ec924fb41d219174cabcf3e643cd59ae3d6b3b27f65be1a6fa419b1c025c7bd.md
```

Chaque ligne donne un numéro de critère, puis son état : `conforme` ou `non conforme`, suivi de ce qui fonde le verdict (`mesure` : ce que l'outil a observé ; `déclaration` : ce que votre équipe a déclaré). `non évalué` veut dire que l'outil n'a rien pour juger : ni mesure, ni déclaration. `à confirmer` attend une réponse de votre équipe (voir « Ce que vous déclarez »).

Le premier chemin est le jeu de preuves : ce que l'outil a observé, gardé tel quel. Le dernier est le rapport, en Markdown : c'est le fichier à ouvrir. Chaque critère y est découpé en exigences, des points que l'on vérifie un à un. Pour chacune, le rapport dit ce qui a été mesuré ou déclaré, et comment atteindre la conformité.

## Une visite plus longue

Pour auditer plusieurs pages, ou une page qui demande une action (un clic, une connexion), décrivez la visite dans un fichier `rgesn-audit.config.ts`, à la racine de votre projet :

```ts
import { defineAudit } from "rgesn-audit";

const url = "https://votre-site.example";

export default defineAudit({
  url,
  parcours: [{
    id: "decouverte",
    critique: true,
    etapes: [
      { id: "accueil", run: async (page) => { await page.goto(url); } },
      { id: "contact", run: async (page) => { await page.getByRole("link", { name: "Contact" }).click(); } },
    ],
  }],
});
```

Puis, dans votre projet (sans option, la commande lit `rgesn-audit.config.ts` dans le dossier courant) :

```bash
npx rgesn-audit auditer
```

- `url` est l'adresse du site. Son hôte (ici `votre-site.example`) est sous votre contrôle : l'outil juge ce qu'il sert, et voit les autres hôtes comme des services tiers. Si votre service en a plusieurs (une API, un serveur d'images), listez-les tous dans `hotes_controles`, celui de `url` compris.
- Un parcours est une visite : une suite d'étapes. `critique: true` marque une visite essentielle au service ; il en faut au moins une.
- Une étape a un nom (`id`, en minuscules, chiffres et tirets) et une fonction `run`. Cette fonction reçoit l'onglet du navigateur, une [page Playwright](https://playwright.dev/docs/api/class-page) : `page.goto`, `page.getByRole(…).click()`, `page.getByLabel(…).fill(…)`.

Le fichier est un module JavaScript moderne (il utilise `import`). Il se lit tel quel si le `package.json` de votre projet contient `"type": "module"`. Sinon, nommez-le `rgesn-audit.config.mts` et lancez :

```bash
npx rgesn-audit auditer --config rgesn-audit.config.mts
```

Ce qu'il faut savoir en écrivant les étapes :

- Chaque parcours est joué trois fois. D'abord, enregistré, dans un navigateur neuf au cache vide. Puis deux fois dans un second navigateur neuf : une première fois sans rien enregistrer, pour remplir son cache, et une seconde fois enregistrée, avec ce cache. Un parcours doit donc supporter d'être rejoué : une session déjà ouverte, un formulaire déjà envoyé. Le champ `iterations` (1 par défaut) répète le tout.
- N'utilisez pas `page.route` : intercepter les requêtes coupe le cache du navigateur, et le cache est ce que juge le critère 6.2.
- Un site dont le navigateur refuse le certificat ne peut pas être audité. Aucune option n'ignore les erreurs de certificat : sans certificat valide, le navigateur n'utilise pas son cache.
- Une connexion s'écrit comme une étape : sa fonction remplit le formulaire et l'envoie. Lisez le mot de passe dans une variable d'environnement (`process.env`), pas dans le fichier. Mettez dans le champ `canaris` ce qui désigne le compte (son identifiant, son e-mail, son nom ; 8 caractères au moins) : si l'une de ces valeurs se retrouve dans le jeu de preuves, l'outil s'arrête en erreur et ne le garde pas.
- Le champ `delais` règle les attentes, en millisecondes : `etape_ms`, le temps laissé à la fonction d'une étape (60000 par défaut) ; `calme_ms`, le silence du réseau qui termine une étape (500) ; `plafond_ms`, la durée maximale de cette attente (10000). Une page qui garde une connexion ouverte attend le plafond à chaque étape. Par exemple : `delais: { calme_ms: 1000 }`.

## Ce que vous déclarez

Une page ne dit pas tout : qui est le référent écoconception, où le contact est publié, si les protocoles sont documentés. Votre équipe le déclare dans un fichier `ecoconception.yaml`, à côté du fichier de configuration (avec `--url`, dans le dossier où vous lancez la commande) :

```yaml
version: 1
reponses:
  - { exigence: "1.3/referent-identifie", decision: conforme, justification: "Une référente écoconception est nommée.", par: "équipe produit", le: 2026-12-07, expire_le: 2027-12-07 }
```

Une réponse nomme une exigence (son nom figure dans le rapport), donne la décision (`conforme` ou `non_conforme`), sa justification, qui la donne, quand, et jusqu'à quand elle vaut. Passé sa date `expire_le`, une réponse ne compte plus. Si une réponse contredit la mesure, le rapport le signale et retient la mesure.

Parfois l'outil propose un verdict sans pouvoir l'établir seul : par exemple quand une réponse a expiré. Le rapport marque alors l'exigence « à confirmer » et donne l'entrée à ajouter sous `confirmations:` dans `ecoconception.yaml`. Il reste à y écrire la justification (`justification`) et votre nom (`par`).

## Rejouer

Un jeu de preuves se réévalue sans navigateur ni site, à la date où il a été capturé. Donnez le chemin du jeu que l'audit a affiché :

```bash
npx rgesn-audit rejouer --jeu .rgesn-audit/jeux/<id>
```

`--date AAAA-MM-JJ` réévalue à une autre date : une réponse déclarée peut avoir expiré entre-temps. Avec la même version de l'outil, un même jeu donne toujours la même évaluation.

## Où vont les résultats

Tout est écrit dans le dossier `.rgesn-audit/` du dossier où vous lancez la commande, ou dans celui que donne `--sortie <dossier>` :

- `jeux/<id>/` : le jeu de preuves, ce que l'outil a observé et ce que vous avez déclaré ;
- `evaluations/<id>.json` : l'évaluation, les verdicts sous forme de données ;
- `rapports/<id>.md` : le rapport.

La sortie standard ne donne que les résultats : les lignes des critères et les chemins. La sortie d'erreur donne une ligne par étape qui a échoué, et par serveur que l'outil n'a pas pu examiner.

`auditer` rend 0 quand l'audit a eu lieu, c'est-à-dire quand au moins une étape d'un parcours critique a été mesurée, quels que soient les verdicts. Sinon (le site ne répond pas, par exemple), il écrit et affiche tout de même ce qu'il a, le dit sur la sortie d'erreur et rend 1. Une erreur (un fichier de configuration faux, une option inconnue) rend 1 aussi, avec une ligne qui la décrit. `rejouer` rend 0, ou 1 sur une erreur.

## Ce que l'outil ne voit pas

Le rapport le rappelle : l'outil n'observe pas

- les autres pages qu'un parcours ouvre (un nouvel onglet, une fenêtre) ;
- les workers et les service workers ;
- les WebSocket.

Il ne mesure pas encore le nombre de nœuds de la page, le temps de calcul ni le JavaScript inutilisé.

Et certaines réponses ne se lisent sur aucune page : qui est le référent, où le contact est publié, si les protocoles ou la stratégie de cache sont documentés. Seule votre déclaration les apporte. Sans elle, ces exigences restent « non évalué ».

## Développer l'outil

Clonez ce dépôt, puis, dans le clone :

```bash
npm ci
npx playwright install chromium
```

`npm ci` compile aussi la commande dans `dist/` (c'est `npm run build`) : c'est ce dossier qu'un autre projet installe. Pendant le développement, la commande se lance depuis les sources, par `npm run rgesn-audit --`.

Le dépôt contient une petite application, dite témoin, faite pour être auditée : elle a des défauts connus. Elle écoute sur `127.0.0.1`, sur le port 8787 par défaut ; la variable `PORT` en choisit un autre. Dans un premier terminal :

```bash
PORT=8790 npm run witness
```

Ctrl-C l'arrête. Dans un second terminal :

```bash
npm run rgesn-audit -- auditer --url http://127.0.0.1:8790
```

Les tests et la vérification des types :

```bash
npm test
npm run typecheck
RGESN_AUDIT_REQUIRE_BROWSER=1 npm test
```

Les tests qui ont besoin du navigateur démarrent eux-mêmes l'application témoin. Sans Chromium, ils sont sautés ; avec `RGESN_AUDIT_REQUIRE_BROWSER=1`, ils échouent à la place (c'est ainsi que les lance l'intégration continue).

Le jeu de référence : `test/sets/witness` est un jeu de preuves capturé sur l'application témoin, et `test/sets/witness.evaluation.json` l'évaluation qu'il doit donner. À chaque `npm test`, `src/reference-set.test.ts` vérifie que l'outil la donne toujours, exactement ; si un changement voulu la modifie, le test dit quoi faire. Pour le rejouer à la main :

```bash
npm run rgesn-audit -- rejouer --jeu test/sets/witness
```

Les décisions du projet :

- [ADR-000 — Périmètre et principes fondateurs](docs/adr/000-perimetre-et-principes.md)
- [ADR-001 — Modèle de preuves](docs/adr/001-modele-de-preuves.md)
- [ADR-002 — Référentiel en données](docs/adr/002-referentiel-en-donnees.md)
