# rgesn-audit

rgesn-audit vérifie un site web au regard du RGESN 2024, le référentiel général d'écoconception de services numériques (78 critères). Il ouvre votre site dans le navigateur Chromium, garde ce qu'il y observe (les requêtes, les serveurs qui répondent) et y ajoute les réponses que votre équipe déclare. Il en tire un verdict par critère et un rapport qui dit, pour chaque défaut, comment le corriger.

Aujourd'hui, il juge 4 critères sur 78 : 1.3 (un référent écoconception), 3.3 (les protocoles : IPv6, HTTPS, TLS 1.3), 6.2 (le cache du navigateur) et 6.3 (la compression). Le rapport liste les 74 autres, qu'il ne sait pas encore juger. [Le tri des 78 critères](docs/tri-des-criteres.md) dit, pour chacun, d'où vient la preuve : la page, le projet ou la déclaration de l'équipe.

## Installer dans votre projet

Il faut Node 24 ou plus récent, et git. L'outil n'est pas publié sur npm : on fabrique son paquet à partir d'un clone de ce dépôt. Placez-vous dans le dossier qui contient votre projet (ici `mon-projet` ; s'il n'existe pas encore, le bloc le crée), puis lancez :

```bash
git clone https://github.com/guysenpai/rgesn-audit.git
(cd rgesn-audit && npm ci)
mkdir -p mon-projet && cd mon-projet
npm install "$(npm pack ../rgesn-audit | tail -n 1)"
npx playwright install chromium
```

- La deuxième ligne installe ce dont le clone a besoin.
- La quatrième fabrique l'archive de l'outil dans votre projet (`rgesn-audit-<version>.tgz`), puis l'installe avec ce dont il a besoin : Playwright, qui pilote le navigateur, et une bibliothèque qui lit le fichier de vos déclarations. Elle écrit dans le `package.json` de votre projet la ligne `"rgesn-audit": "file:rgesn-audit-<version>.tgz"` : gardez l'archive avec le projet, un coéquipier en a besoin pour son propre `npm install`.
- `npx playwright install chromium` télécharge Chromium ; s'il est déjà là, elle ne fait rien. Sous Linux, ajoutez `--with-deps` : Chromium a besoin de bibliothèques du système, et cette option les installe avec lui.

Pour passer à une version plus récente de l'outil : `git pull` dans le clone, `npm ci`, puis relancez la quatrième ligne dans votre projet.

Lancez ensuite les commandes `npx rgesn-audit …` dans votre projet, là où l'outil est installé : ailleurs, `npx` irait chercher un paquet de ce nom sur le registre npm. `npx rgesn-audit --help` rappelle les options des trois commandes.

## Premier audit

Dans votre projet, donnez l'adresse d'une page :

```bash
npx rgesn-audit audit --url https://votre-site.example
```

L'outil ouvre la page dans Chromium, puis affiche une ligne par critère jugé et trois chemins. Voici ce qu'il affiche sur la page d'accueil de l'application témoin, une petite application de démonstration livrée avec ce dépôt, qui a des défauts connus (voir « Développer l'outil ») :

```text
1.3  non évalué
3.3  non conforme (mesure)
6.2  non évalué
6.3  conforme (mesure)
.rgesn-audit/jeux/5c75640da51d36ab6125bfccf371b58293b00fff24bd5808a5a25bbc81457561
.rgesn-audit/evaluations/1ec924fb41d219174cabcf3e643cd59ae3d6b3b27f65be1a6fa419b1c025c7bd.json
.rgesn-audit/rapports/1ec924fb41d219174cabcf3e643cd59ae3d6b3b27f65be1a6fa419b1c025c7bd.md
```

Les identifiants de 64 caractères seront autres chez vous : ils changent à chaque audit.

Un critère est fait de plusieurs exigences, des points que l'on vérifie un à un. Sa ligne donne la pire d'entre elles :

- `non conforme` dès qu'une exigence l'est ;
- `conforme` seulement quand toutes le sont (ou sont sans objet) ;
- sinon, la ligne dit ce qui manque, du plus grave au moins grave : `erreur de collecte` quand la page n'a pas pu être mesurée (la sortie d'erreur dit pourquoi) ; `non évalué` quand au moins une exigence n'a ni mesure ni déclaration ; `à confirmer (proposé : …)` quand il ne manque que votre confirmation (voir « Ce que vous déclarez ») ;
- `sans objet (N/A)` quand aucune exigence ne s'applique à votre service.

Entre parenthèses, ce qui fonde le verdict : `mesure`, ce que l'outil a observé, ou `déclaration`, ce que votre équipe a déclaré.

Le premier chemin est le jeu de preuves : ce que l'outil a observé, gardé tel quel. Le dernier est le rapport, en Markdown : c'est le fichier à ouvrir. Il donne l'état de chaque exigence, ce qui a été mesuré ou déclaré, et comment atteindre la conformité : c'est là qu'il faut regarder quand une ligne surprend. Dans l'exemple ci-dessus, `6.2  non évalué` vient de ce que `6.2/cache-navigateur` est conforme par la mesure, alors que `6.2/strategie-cache-documentee` attend une déclaration.

## Depuis une page web

Le même audit se lance depuis une page web, que l'outil sert sur votre machine. Dans votre projet :

```bash
npx rgesn-audit web
```

La commande affiche l'adresse de la page, `http://127.0.0.1:8730`, et l'ouvre dans votre navigateur. Tapez l'adresse de la page à auditer, puis « Auditer » : l'audit prend de quelques secondes à une minute. La page montre ensuite l'adresse auditée et l'heure, un tableau des critères jugés avec leur état, puis le rapport. En dessous, « Audits précédents » liste les audits du dossier de résultats, chacun avec son heure et son adresse ; un clic en rouvre un.

Tout reste sur votre machine : la page n'est servie que sur `127.0.0.1`, et le serveur ne répond qu'à elle. Les résultats s'écrivent au même endroit qu'avec `audit` (voir « Où vont les résultats »), les déclarations se lisent dans le fichier `ecoconception.yaml` du dossier où vous lancez la commande, comme avec `--url`, et la raison d'une étape qui échoue s'affiche dans le terminal. Ctrl-C arrête la commande.

Les options : `--port <port>` choisit le port (8730 par défaut, 0 en prend un libre ; un port déjà pris est refusé), `--out <dossier>` le dossier des résultats, et `--no-open` laisse le navigateur fermé, sur une machine distante par exemple : l'adresse reste affichée.

## Une visite plus longue

Pour auditer plusieurs pages, ou une page qui demande une action (un clic, une connexion), décrivez la visite dans un fichier `rgesn-audit.config.mts`, à la racine de votre projet :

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

Puis, dans votre projet (sans option, la commande lit `rgesn-audit.config.mts` dans le dossier courant) :

```bash
npx rgesn-audit audit
```

L'extension `.mts` fait lire le fichier comme un module JavaScript (il utilise `import`), quel que soit votre projet. Le nom `rgesn-audit.config.ts` convient aussi, dans un projet dont le `package.json` contient `"type": "module"`.

- `url` est l'adresse du site. Son hôte (ici `votre-site.example`) est sous votre contrôle : l'outil juge ce qu'il sert, et voit les autres hôtes comme des services tiers. Si votre service en a plusieurs (une API, un serveur d'images), listez-les tous dans `hotes_controles`, celui de `url` compris.
- Un parcours est une visite : une suite d'étapes. `critique: true` marque une visite essentielle au service ; il en faut au moins une.
- Une étape a un nom (`id`, en minuscules, chiffres et tirets) et une fonction `run`. Cette fonction reçoit l'onglet du navigateur, une [page Playwright](https://playwright.dev/docs/api/class-page) : `page.goto`, `page.getByRole(…).click()`, `page.getByLabel(…).fill(…)`.

Ce qu'il faut savoir en écrivant les étapes :

- Chaque parcours est joué trois fois. D'abord, mesuré, dans un navigateur neuf au cache vide. Puis deux fois dans un second navigateur neuf : une première fois sans mesure, pour remplir son cache, et une seconde fois mesurée, avec ce cache. Un parcours doit donc supporter d'être rejoué : une session déjà ouverte, un formulaire déjà envoyé. Le champ `iterations` (1 par défaut) répète le tout.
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

Une réponse nomme une exigence (son nom figure dans le rapport) et donne la décision (`conforme` ou `non_conforme`), sa justification (`justification`), qui la donne (`par`), quand (`le`) et jusqu'à quand elle vaut (`expire_le`) : passé cette date, elle ne compte plus. Ici, 1.3 reste `non évalué` : son autre exigence, `1.3/contact-publie`, n'a pas de réponse.

Les exigences que seule une déclaration peut régler aujourd'hui :

| Exigence | Ce qu'elle demande | `publication` |
|---|---|---|
| `1.3/referent-identifie` | le nom du ou des référents écoconception, et leurs qualifications | non |
| `1.3/contact-publie` | un contact, publié dans la déclaration d'écoconception ou un autre document public | oui |
| `3.3/adequation-protocoles` | des protocoles adaptés aux contenus transférés, au regard de leur empreinte environnementale | non |
| `3.3/protocoles-documentes` | les protocoles utilisés, documentés dans la déclaration d'écoconception | oui |
| `6.2/strategie-cache-documentee` | la stratégie de cache du navigateur, expliquée dans la déclaration d'écoconception | oui |

Le champ `publication` reprend les mots que votre service publie, dans sa déclaration d'écoconception par exemple ; il est demandé pour déclarer `conforme` une exigence marquée « oui ». Les exigences mesurées peuvent aussi recevoir une réponse : si elle contredit la mesure, le rapport le signale et retient la mesure. Le fichier [`witness/ecoconception.yaml`](witness/ecoconception.yaml) de ce dépôt est un exemple complet.

Parfois l'outil propose un verdict sans pouvoir l'établir seul : par exemple quand une réponse a expiré. Le rapport marque alors l'exigence « à confirmer » et donne l'entrée à ajouter sous `confirmations:` dans `ecoconception.yaml`. Il reste à y écrire la justification (`justification`) et votre nom (`par`).

## Rejouer

Un jeu de preuves se réévalue sans navigateur ni site, à la date où il a été capturé. Donnez le chemin du jeu que l'audit a affiché :

```bash
npx rgesn-audit replay --set .rgesn-audit/jeux/<id>
```

`--date YYYY-MM-DD` réévalue à une autre date : une réponse déclarée peut avoir expiré entre-temps. Avec la même version de l'outil, un même jeu donne toujours la même évaluation.

## Où vont les résultats

Tout est écrit dans le dossier `.rgesn-audit/` du dossier où vous lancez la commande, ou dans celui que donne `--out <dossier>` :

- `jeux/<id>/` : le jeu de preuves, ce que l'outil a observé et ce que vous avez déclaré ;
- `evaluations/<id>.json` : l'évaluation, les verdicts sous forme de données ;
- `rapports/<id>.md` : le rapport.

La sortie standard ne donne que les résultats : les lignes des critères et les chemins. La sortie d'erreur donne une ligne par étape qui a échoué, et par serveur que l'outil n'a pas pu examiner.

`audit` rend 0 quand l'audit a eu lieu, c'est-à-dire quand au moins une étape d'un parcours critique a été mesurée, quels que soient les verdicts. Sinon (le site ne répond pas, par exemple), il écrit et affiche tout de même ce qu'il a, le dit sur la sortie d'erreur et rend 1. Avec `--url`, une page qui répond par une erreur (404, 500…) compte comme une page qui ne répond pas : la sortie d'erreur donne son code (`the page answered 404`), les critères mesurés lisent `erreur de collecte`, et la commande rend 1. Une erreur (un fichier de configuration faux, une option inconnue) rend 1 aussi, avec une ligne qui la décrit. `replay` rend 0, ou 1 sur une erreur.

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
npm run rgesn-audit -- audit --url http://127.0.0.1:8790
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
npm run rgesn-audit -- replay --set test/sets/witness
```

Les décisions du projet :

- [ADR-000 — Périmètre et principes fondateurs](docs/adr/000-perimetre-et-principes.md)
- [ADR-001 — Modèle de preuves](docs/adr/001-modele-de-preuves.md)
- [ADR-002 — Référentiel en données](docs/adr/002-referentiel-en-donnees.md)
