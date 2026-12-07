# rgesn-audit

rgesn-audit audite une application web déployée au regard du référentiel général d'écoconception de services numériques (RGESN 2024). Il joue dans Chromium les parcours que vous décrivez, garde ce qu'il observe dans un jeu de preuves, puis en tire un verdict par critère et un rapport qui dit comment atteindre la conformité.

## Installation

Il faut Node 24 ou plus récent.

```bash
npm ci
npx playwright install chromium
```

Sous Linux, Chromium a besoin de bibliothèques du système ; cette variante les installe avec lui (c'est celle de la CI) :

```bash
npx playwright install --with-deps chromium
```

## Essai sur l'application témoin

Le dépôt contient une petite application, dite témoin, faite pour être auditée. Dans un premier terminal :

```bash
npm run witness
```

Elle répond sur `http://127.0.0.1:8787` et affiche cette adresse ; Ctrl-C l'arrête. Pour un autre port, la variable `PORT` :

```bash
PORT=8790 npm run witness
```

Dans un second terminal :

```bash
npm run rgesn-audit -- auditer --config witness/rgesn-audit.config.ts
```

`witness/rgesn-audit.config.ts` vise le port 8787 : sur un autre port, il faut une configuration qui vise celui-là (voir plus bas).

## Lire ce que la commande affiche

La sortie standard donne une ligne par critère évalué, son numéro puis son état, puis trois chemins : le dossier du jeu de preuves, le fichier de l'évaluation et le rapport. Par exemple :

```text
1.3  non évalué
3.3  non conforme (mesure)
6.2  non évalué
6.3  conforme (mesure)
.rgesn-audit/jeux/a9ad0a5a0b86f8a8e16200b0424cfc34470039a7db2d59f53ac3f927ab27c3db
.rgesn-audit/evaluations/0e20135c57f19eebd42499e9829cdd15229ef9be2bd2fbf2d485454de50ba2b2.json
.rgesn-audit/rapports/0e20135c57f19eebd42499e9829cdd15229ef9be2bd2fbf2d485454de50ba2b2.md
```

Le rapport, en Markdown, est le fichier à lire : il dit pour chaque exigence ce qui a été mesuré ou déclaré, et comment atteindre la conformité. La sortie d'erreur donne une ligne par étape en échec, et par sonde des hôtes en échec.

La commande rend 0 quand l'audit a eu lieu, c'est-à-dire quand au moins une étape d'un parcours critique a été mesurée, quels que soient les verdicts. Sinon (l'application ne répond pas, par exemple), elle écrit et affiche tout de même ce qu'elle a, le dit sur la sortie d'erreur et rend 1. Elle rend 1 aussi sur une erreur.

## Décrire un audit

Un audit se décrit dans un fichier `rgesn-audit.config.ts` (voir `witness/rgesn-audit.config.ts` et `witness/audit.ts`, qui passe par `defineAudit`). Un objet exporté tel quel est aussi une configuration valide ; celui-ci audite la page d'accueil de l'application témoin servie sur le port 8790 :

```ts
export default {
  url: "http://127.0.0.1:8790",
  parcours: [{
    id: "visite",
    critique: true,
    etapes: [{ id: "accueil", run: async (page) => { await page.goto("http://127.0.0.1:8790"); } }],
  }],
  delais: { calme_ms: 1000 },
};
```

Enregistré sous `essai.config.ts` :

```bash
npm run rgesn-audit -- auditer --config essai.config.ts
```

Les réponses que l'équipe déclare vont dans un fichier `ecoconception.yaml` placé à côté (voir `witness/ecoconception.yaml`). Sans `--config`, la commande lit `rgesn-audit.config.ts` dans le dossier courant.

Ce qu'il faut savoir en écrivant les parcours :

- Chaque parcours est joué trois fois par itération : à froid, dans un contexte de navigateur neuf ; puis, dans un autre contexte neuf, une fois sans enregistrement pour remplir le cache (la chauffe), et une fois enregistrée sur une nouvelle page de ce même contexte (le profil chaud). Un parcours doit donc supporter d'être rejoué dans le même contexte : une session déjà ouverte, un formulaire déjà envoyé.
- Une étape ne doit pas utiliser `page.route` : l'interception coupe le cache HTTP du navigateur.
- Un site dont le navigateur ne reconnaît pas le certificat ne peut pas être audité : aucune option n'ignore les erreurs de certificat, car sans certificat valide le navigateur n'utilise pas son cache.
- `delais` règle la collecte, en millisecondes, par des entiers d'au moins 1 : `etape_ms`, le temps laissé à la fonction d'une étape (60000 par défaut) ; `calme_ms`, le calme du réseau qui clôt une étape (500) ; `plafond_ms`, la durée maximale de cette attente (10000). Une page qui garde une connexion ouverte attend le plafond à chaque étape.

## Rejouer un jeu de preuves

Un jeu enregistré s'évalue de nouveau sans navigateur, à la date où il a été capturé :

```bash
npm run rgesn-audit -- rejouer --jeu test/sets/witness
```

`test/sets/witness` est un jeu capturé sur l'application témoin. Avec la même version de l'outil, un même jeu donne toujours la même évaluation.

## Sorties

Tout est écrit sous `.rgesn-audit/`, ou sous le dossier donné par `--sortie` :

- `.rgesn-audit/jeux/<id>/` : le jeu de preuves ;
- `.rgesn-audit/evaluations/<id>.json` : l'évaluation ;
- `.rgesn-audit/rapports/<id>.md` : le rapport, en Markdown.

Les deux `<id>` ne sont pas les mêmes : celui du jeu vient de son contenu, celui de l'évaluation de la sienne (le jeu, la date d'évaluation, les versions). Un même jeu rejoué à une autre date donne une autre évaluation, sous un autre nom.

## Décisions

- [ADR-000 — Périmètre et principes fondateurs](docs/adr/000-perimetre-et-principes.md)
- [ADR-001 — Modèle de preuves](docs/adr/001-modele-de-preuves.md)
- [ADR-002 — Référentiel en données](docs/adr/002-referentiel-en-donnees.md)
