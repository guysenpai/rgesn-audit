# Constat

Constat audite une application web déployée au regard du référentiel général d'écoconception de services numériques (RGESN 2024). Il joue dans Chromium les parcours que vous décrivez, garde ce qu'il observe dans un jeu de preuves, puis en tire un verdict par critère et un rapport qui dit comment atteindre la conformité.

## Installation

Il faut Node 24 ou plus récent.

```bash
npm ci
npx playwright install chromium
```

## Essai sur l'application témoin

Le dépôt contient une petite application, dite témoin, faite pour être auditée. Dans un premier terminal :

```bash
npm run witness
```

Elle répond sur `http://127.0.0.1:8787`. Dans un second terminal :

```bash
npm run constat -- auditer --config witness/constat.config.ts
```

La commande affiche une ligne par critère évalué, puis le dossier du jeu de preuves, le fichier de l'évaluation et celui du rapport. Elle rend 0 quand l'audit a eu lieu, quels que soient les verdicts, et 1 sur une erreur.

Un audit se décrit dans un fichier `constat.config.ts` (voir `witness/constat.config.ts` et `witness/audit.ts`). Les réponses que l'équipe déclare vont dans un fichier `ecoconception.yaml` placé à côté (voir `witness/ecoconception.yaml`). Sans `--config`, la commande lit `constat.config.ts` dans le dossier courant.

## Rejouer un jeu de preuves

Un jeu enregistré s'évalue de nouveau sans navigateur, à la date où il a été capturé :

```bash
npm run constat -- rejouer --jeu test/sets/witness
```

`test/sets/witness` est un jeu capturé sur l'application témoin. Avec la même version de l'outil, un même jeu donne toujours la même évaluation.

## Sorties

Tout est écrit sous `.constat/`, ou sous le dossier donné par `--sortie` :

- `.constat/jeux/<id>/` : le jeu de preuves ;
- `.constat/evaluations/<id>.json` : l'évaluation ;
- `.constat/rapports/<id>.md` : le rapport, en Markdown.

## Décisions

- [ADR-000 — Périmètre et principes fondateurs](docs/adr/000-perimetre-et-principes.md)
- [ADR-001 — Modèle de preuves](docs/adr/001-modele-de-preuves.md)
- [ADR-002 — Référentiel en données](docs/adr/002-referentiel-en-donnees.md)
