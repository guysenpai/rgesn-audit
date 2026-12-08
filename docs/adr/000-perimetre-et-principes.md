# ADR-000 — Périmètre et principes fondateurs de rgesn-audit

- **Statut** : accepté
- **Date** : 2026-11-25
- **Portée** : toute décision ultérieure doit être compatible avec cet ADR, ou le modifier explicitement.

## Contexte

rgesn-audit est un outil qui audite une application web déployée au regard du RGESN 2024 (78 critères, 9 familles) et indique la marche à suivre pour se mettre en conformité.

Les outils existants se rangent en deux familles :

- **Mesure** (EcoIndex, GreenIT-Analysis, Lighthouse, EcoSonar). Ils produisent des métriques de page, pas des verdicts par critère RGESN, et segmentent mal les parcours d'une SPA.
- **Questionnaire** (NumEcoDiag, tableur officiel, lcocault/rgesn). Ils sont purement déclaratifs.

Ce que rgesn-audit apporte : relier une preuve mesurée sur un parcours SPA authentifié à une exigence RGESN, puis à un verdict et à une remédiation localisée, le tout en CI.

## Décisions

### D1 — Finalité : un moteur de preuves, pas un score automatique

**Décision.** Pour chaque critère, rgesn-audit produit un verdict, les preuves qui le fondent, une remédiation et la déclaration d'écoconception.

**Pourquoi.** Seule une minorité des exigences du RGESN peut être tranchée en observant l'application de l'extérieur : même le critère 3.3, très technique, contient une exigence déclarative. Le décompte exact sera fait par exigence au sujet 2. Par ailleurs :
- le référentiel considère qu'un critère partiellement validé n'est pas validé ;
- toute communication publique est soumise aux règles sur les allégations environnementales.

**Écarté.** Un « score RGESN » calculé sur les seuls critères mesurables : il serait trompeur et juridiquement exposé.

### D2 — Référentiel en données : critère → exigences → checks

**Décision.**
- Les critères sont des données versionnées, identifiées par la clé `(version, id)`.
- Chaque critère est décomposé en exigences, tirées de la section « Moyen de test ou de contrôle » de sa fiche.
- Chaque exigence est vérifiée par un ou plusieurs checks. Un check est une fonction déterministe qui reçoit des preuves et renvoie des constats : pour un périmètre donné, une issue (`conforme`, `non_conforme`, `sans_objet`), les preuves citées et un modèle de remédiation.
- Le moteur calcule le verdict de l'exigence à partir des constats, en appliquant les règles de D6.
- Un critère n'est `conforme` que si toutes ses exigences applicables le sont.
- Source des données : les fiches du PDF officiel, recoupées avec le jeu de données publié sur data.gouv.fr.

**Pourquoi.**
- La numérotation change d'une version du référentiel à l'autre : le critère « référent » était le 1.8 en v1, il est le 1.3 en 2024.
- Un même critère mélange souvent des exigences de natures différentes. Exemple, le 3.3 :

| Exigence du 3.3 | Nature |
|---|---|
| IPv6, sans service tiers uniquement IPv4 | mesurable |
| HTTPS | mesurable |
| Prise en charge de TLS 1.3 | mesurable |
| Adéquation du protocole au contenu échangé | déclarative |

**Écarté.** Une association directe critère → checks : elle ne permet pas de représenter une validation partielle.

### D3 — État d'évaluation, verdict et provenance

**Décision.** Trois dimensions distinctes :

| Dimension | S'applique à | Valeurs |
|---|---|---|
| État | l'exigence et le critère | `non_evalue`, `a_confirmer`, `evalue`, `erreur` |
| Verdict | l'exigence et le critère, uniquement si l'état est `evalue` | `conforme`, `non_conforme`, `na` (avec justification) |
| Provenance | chaque preuve | `mesure`, `configuration`, `declaration` |

- `a_confirmer` porte un verdict proposé, accompagné de ses preuves. Un humain le confirme ou l'infirme.
- Un verdict affiche la provenance de la preuve qui l'a déterminé.
- Une preuve ne porte pas de conclusion : c'est le check qui conclut.
- Une contradiction se représente par deux constats de la même exigence, dont les périmètres se recouvrent et dont les issues sont opposées.

**Écarté.**
- Un statut `declare` : il mélange l'origine d'une preuve et l'issue d'une évaluation.
- Un verdict `indetermine` : il ferait doublon avec l'état `erreur`.

### D4 — Correspondance avec le score officiel

**Décision.**

| Situation du critère | Compte comme |
|---|---|
| état `evalue` et verdict `conforme` | validé |
| verdict `na` | exclu du calcul |
| tous les autres cas (`non_conforme`, `a_confirmer`, `non_evalue`, `erreur`) | applicable non validé |

Le verdict `na` est refusé pour les critères marqués « Applicable à tous les services ».

**Pourquoi.** La formule officielle ne connaît que trois cas : validé, non validé, N/A. Et une validation partielle ne vaut pas validation (PDF p. 8).

**Écarté.** Retirer les critères non évalués du calcul : cela gonflerait le score.

### D5 — Indicateurs : couverture et score

**Décision.** Trois indicateurs distincts :

| Indicateur | Définition |
|---|---|
| Couverture d'évaluation | critères applicables à l'état `evalue` / critères applicables |
| Couverture automatique | critères `evalue` dont toutes les exigences sont tranchées par mesure ou configuration / critères applicables |
| Score d'avancement | formule officielle, avec la correspondance de D4 |

La déclaration générée ne contient le score que si la couverture d'évaluation est de 100 %. C'est plus strict que le référentiel, qui demande seulement que toute communication du score soit accompagnée du détail par critère (« devrait », PDF p. 8).

**Écarté.** Une couverture calculée sur « les critères ayant un statut » : elle permettrait d'afficher 100 % alors que l'audit n'est pas terminé.

### D6 — Une preuve ne prime que dans son périmètre

**Décision.** Chaque preuve porte :
- un **périmètre** : service, parcours, étape ou ressource ;
- un **ancrage** : commit, digest de l'image Docker, empreinte de l'environnement d'exécution ;
- une **méthode** : le collecteur qui l'a produite et sa version ;
- pour une déclaration, une **date de validité**.

Règles :
1. Une non-conformité mesurée sur un parcours de l'échantillon déclaré suffit à établir `non_conforme`. Un seul contre-exemple suffit.
2. Pour établir `conforme`, tous les chemins critiques déclarés doivent avoir été couverts. Le référentiel exige que les fonctionnalités principales fassent partie de l'échantillon évalué (PDF p. 7).
3. Quand les périmètres de deux preuves se recouvrent, l'ordre de priorité mesure > configuration > déclaration s'applique sur leur intersection, et nulle part ailleurs.
4. Quand une déclaration atteint sa date de validité, l'exigence qu'elle tranchait repasse à `a_confirmer`, avec la réponse échue comme verdict proposé. L'état du critère en découle par agrégation.

**Écarté.**
- Une hiérarchie absolue entre provenances, quel que soit le périmètre.
- La signature des preuves en V1.

### D7 — Deux modes d'exécution

| Mode | Contexte | Ce qui est collecté | Comment on relie la mesure au code |
|---|---|---|---|
| **Intégré** (cible principale) | CI, sur un environnement de preview | mesures + repo + source maps | même commit SHA |
| **Externe** | prod ou application tierce | mesures seules | identifiant de build exposé par l'application (endpoint `/version` ou balise `meta`) |

En mode externe, si l'application n'expose pas d'identifiant de build, aucune preuve issue du repo n'est rattachée.

### D8 — Collecte runtime : parcours scriptés, deux passes

**Décision.**
- Les parcours sont écrits en Playwright et découpés en **étapes**. Pour chaque étape, on mesure les octets, les requêtes, les nœuds DOM et le temps CPU.
- Chaque parcours est exécuté en deux passes :
  1. **Passe de mesure**, sans débogueur ni couverture de code. C'est la seule source des métriques temporelles.
  2. **Passe de diagnostic** : couverture de code par étape (relevée puis remise à zéro entre deux étapes), piles d'appels à l'origine de chaque requête (piles asynchrones activées), attribution au code source via les source maps.
- Les métriques non temporelles des deux passes sont comparées. Un écart signale une étape non déterministe.

**Pourquoi.**
- Le RGESN évalue des chemins critiques, pas des pages isolées.
- Les applications B2B sont derrière une authentification.
- Dans une SPA, la page n'est pas l'unité pertinente : l'étape l'est.
- L'instrumentation de la passe de diagnostic fausse les métriques CPU.

**Écarté.** Un crawl d'URL ; une passe unique instrumentée.

### D9 — Ce qu'on lit dans le repo, et localisation des problèmes

**Décision.**
- **Lu :** la configuration (`angular.json`, `browserslist`, `package.json` et lockfile), l'infrastructure as code (Terraform, Kubernetes), la configuration CI, les artefacts de build et les source maps.
- **Rattachement des scripts.** Un script servi par l'application est rattaché à son fichier de build par empreinte de contenu, pas par URL ni par l'en-tête `SourceMap` public. Cela fonctionne avec des source maps cachées, par exemple l'option Angular `sourceMap.hidden`.
- **Niveaux d'attribution affichés.**

| Niveau | Ce qui est identifié |
|---|---|
| 0 | la ressource |
| 1 | le bundle |
| 2 | le fichier source |
| 3 | la fonction |
| 4 | la cause fonctionnelle |

  rgesn-audit produit au plus le niveau 3. Le niveau 4 n'est jamais déduit automatiquement.
- **Initiateur.** On retient le premier frame applicatif de la pile d'appels, hors `node_modules` et hors framework. Il est présenté comme « initiateur applicatif », pas comme la cause du problème.
- **Critère 6.5.** Il porte sur les ressources inutilisées « pour chaque fonctionnalité ». Du code chargé mais inutilisé dans une étape est donc concerné, même s'il sert ailleurs. La remédiation proposée est le chargement différé, pas la suppression.
- La localisation par source maps fait partie de la V1.

**Écarté.** L'analyse du code applicatif et les règles de type « green code smells » : leur lien avec l'impact réel est faible et non mesuré, elles exigent un parseur par stack et produisent du bruit.

### D10 — Checks mesurables sans Lighthouse

| Critère | Source de la preuve |
|---|---|
| 5.1 format d'image | type MIME et analyse de l'image |
| 5.2 compression d'image | ré-encodage avec sharp (libvips) pour estimer le gain possible |
| 6.2 cache | en-têtes de réponse, via CDP |
| 6.3 compression | en-tête `content-encoding`, tailles transférée et décodée |
| 6.4 dimensions d'image | dimensions naturelles comparées aux dimensions rendues × DPR, lues dans le DOM |
| 6.5 ressources inutilisées | couverture de code CDP, par étape |

**Pourquoi.** Lighthouse impose son propre cycle de vie, son propre cache et sa propre limitation réseau et CPU. Tout cela est incompatible avec des parcours authentifiés découpés en étapes. Son seul apport non trivial ici, l'estimation du gain de compression des images, se remplace par un ré-encodage.

**Écarté.** Lighthouse en V1.

### D11 — Critère 2.4 (anciens navigateurs)

**Décision.**
- Pour un service web, 2.4 porte sur les principaux navigateurs dans une version d'au moins deux ans. L'exigence de cinq ans sur les systèmes d'exploitation ne concerne que les applications natives (PDF p. 40).
- Chromium et Firefox anciens sont exécutés réellement : la preuve est une mesure.
- Safari ne s'exécute pas sous Linux. L'analyse statique du bundle peut seulement établir `non_conforme` (syntaxe incompatible prouvée), jamais `conforme`.
- Sans preuve fournie pour Safari, 2.4 reste au mieux `a_confirmer`.

### D12 — Rôle du LLM

**Décision.**
- Aucun verdict n'est rendu par un LLM.
- Le LLM est **désactivé par défaut**. On l'active explicitement dans la configuration ; il ne reçoit alors que des preuves exportables (D17), ou bien il s'agit d'un modèle exécuté localement.
- Usages autorisés une fois activé :
  - suggérer un verdict `a_confirmer` sur les critères à évaluation humaine (4.14 dark patterns, 4.6 médias informatifs) ;
  - adapter le texte de remédiation à la stack détectée.
- Le moteur et les remédiations déterministes fonctionnent entièrement sans LLM.

**Pourquoi.**
- Le gate CI exige qu'une même entrée donne toujours le même résultat, et les preuves doivent être auditables.
- Adapter une remédiation suppose d'envoyer des extraits de code au LLM, alors que le code ne doit pas sortir de la CI (D17).

### D13 — Indicateurs affichés

**Décision.**
- **En tête du rapport : des mesures physiques.** Octets, requêtes, nœuds DOM, temps CPU du thread principal, pourcentage de JS inutilisé.
- **Pas de gCO₂e en tête.** Les modèles d'émissions par page sont fragiles.
- **Pas de réimplémentation d'EcoIndex sans validation juridique préalable.** EcoIndex est sous licence CC BY-NC-ND, et les facteurs d'impact de GreenIT-Analysis ne sont pas sous licence libre.

### D14 — Les réponses déclaratives vivent dans le repo

**Décision.**
- Le fichier `ecoconception.yaml` est versionné dans le repo et revu en PR.
- L'outil le croise avec les mesures et signale les contradictions.

**Compromis.** Les profils non développeurs ne l'éditeront pas. Une interface web est prévue en V2.

### D15 — Gate CI

**Décision.** Quatre politiques, configurables :

| Politique | Effet |
|---|---|
| Budget absolu | bloque au-delà d'un seuil |
| Régression relative | bloque au-delà d'une tolérance |
| Perte de conformité | bloque quand un critère jusque-là `conforme` ne l'est plus |
| Dérogation tracée | laisse passer une régression, avec une justification versionnée et une date d'expiration |

Une nouvelle mesure de référence (re-baseline) est toujours un événement explicite :
- **Changement de digest de l'image Docker** : l'ancienne et la nouvelle image sont exécutées sur le même commit, et l'écart dû à l'outil est enregistré.
- **Définition d'étape modifiée** : pour la PR concernée, la comparaison de cette étape ne fait qu'avertir. La nouvelle référence est établie après la fusion.
- **Verdict qui change à cause d'une nouvelle version de check** (D19) : c'est signalé, mais ça ne bloque pas.

**Écarté.**
- Bloquer toute régression, quelle qu'elle soit.
- Refaire la référence silencieusement.

### D16 — Stack

**Décision.**
- TypeScript / Node.
- Playwright et CDP pour la collecte.
- Les modules `dns` et `tls` de Node pour vérifier IPv6 et TLS 1.3.
- sharp pour le ré-encodage d'images.

**Écarté.** Rust. Le temps d'exécution est dominé par le navigateur, l'écosystème d'instrumentation est en Node, et Rust imposerait une couche de communication inter-processus avec Playwright.

### D17 — Distribution, confidentialité, masquage

**Décision.**
- rgesn-audit est une CLI qui s'exécute dans la CI de l'équipe. Le code source n'en sort jamais. Seules les preuves marquées exportables peuvent être exportées, ce qui exclut les chemins de fichiers et les noms de fonctions.
- Le masquage est assuré par le noyau dès la V1. Il a lieu une seule fois, avant la première écriture. L'export et l'envoi à un LLM ne font que filtrer des preuves déjà masquées :
  - seuls les en-têtes d'une liste blanche sont conservés ; les en-têtes d'authentification et les cookies n'y figurent jamais ;
  - les valeurs des paramètres d'URL et les segments de chemin de forme identifiant sont masqués par défaut ; une liste blanche permet d'en laisser en clair ;
  - les corps de requête et de réponse ne sont pas conservés, sauf ceux explicitement autorisés par une liste blanche.

### D18 — Rejouer un audit

**Décision.** Le moteur de règles peut s'exécuter sur un ensemble de preuves déjà stocké, sans relancer de navigateur.

**Pourquoi.** C'est ainsi qu'on teste le moteur (avec des jeux de preuves de test), et c'est ce qui permet de faire évoluer le référentiel sans relancer les collectes.

### D19 — Versionnement

**Décision.** « V1 » et « V2 » désignent des périmètres fonctionnels, pas des numéros de version. Les numéros suivent SemVer et ne portent que sur les contrats publics.

| Objet | Version | Ce qui la fait changer |
|---|---|---|
| Release de l'outil (CLI npm, SDK, image Docker) | SemVer, une version unique pour tous (l'image porte le même tag que le paquet) | Version majeure si l'un de ces contrats casse : CLI, SDK de parcours, `ecoconception.yaml`, schéma de preuve, rapport, configuration du gate |
| Référentiel | `rgesn@2024` + `mapping_rev` (entier) | `mapping_rev` change quand on modifie le découpage en exigences, la table exigence → checks, ou une donnée |
| Check | `id@n` (entier) | Toute modification qui peut changer son résultat sur les mêmes preuves |
| Schéma de preuve | `evidence/vN` | Un champ optionnel ajouté ne change pas la version. Une rupture fait passer à vN+1, avec une migration des anciennes preuves (sans elle, D18 ne fonctionne plus) |
| `ecoconception.yaml` | champ `version: N` | Une rupture fait passer à N+1, avec une commande de migration |

- **Garde-fou.** En rejouant des preuves de test, la CI de rgesn-audit échoue si le résultat d'un check change alors que sa version n'a pas changé.
- **Traçabilité.** Chaque verdict enregistre : version du référentiel, `mapping_rev`, version du check, version du schéma de preuve, version du collecteur, digest de l'image.
- **Calendrier.**
  - `0.x` pendant la tranche verticale.
  - `1.0.0` quand le périmètre V1 est livré et que les contrats sont figés.
  - Le périmètre V2 ne fait qu'ajouter des fonctions : il sort en `1.x`. On ne passe en `2.0.0` que si un contrat casse.

**Écarté.**
- La version de l'outil comme seule information de traçabilité : elle ne permet pas de savoir quel check a changé.
- Une version indépendante par paquet.

### D20 — Périmètre V1

**Inclus.**
- Web uniquement.
- Les checks mesurables retenus au sujet 2.
- Les parcours.
- La localisation par source maps.
- `ecoconception.yaml`.
- La génération de la déclaration.
- Le gate CI.

**Exclu.** Les applications natives (critères 3.5 et 3.6, mesure sur appareil réel).

**V2, en versions `1.x`.**
- Les checks assistés : hébergement, services tiers, matrice d'anciens navigateurs avec import de preuves Safari.
- La lecture d'IaC (Terraform, Kubernetes).
- L'interface web.

### D21 — Livrable pour Claude Code

Le livrable est un lot de fichiers dans le repo, pas un prompt unique :

```
CLAUDE.md                # court : invariants + commandes
docs/architecture.md
docs/adr/NNN-*.md
docs/rgesn-mapping.json  # critère → exigences → checks → niveau de preuve atteignable
docs/plan.md             # jalons + critères d'acceptation vérifiables
```

Il est accompagné d'un prompt de lancement court.

`CLAUDE.md` n'importe (`@chemin`) que les invariants, car les fichiers importés sont chargés à chaque session. Les ADR et le mapping sont seulement référencés par leur chemin et lus quand c'est nécessaire.

## Conséquences

| Sujet | Ce que cet ADR impose |
|---|---|
| 1. Modèle de preuves | Schémas de la preuve et de l'évaluation conformes à D3, D4, D6, D17, D18 et D19 : identité et granularité d'une preuve, enveloppe commune et contenu propre à chaque collecteur, agrégation exigence → critère, confirmation humaine, valeurs brutes ou agrégées, stockage, masquage, contenu minimal pour pouvoir rejouer. |
| 2. Référentiel en données | Découpage en exigences (D2) ; décompte mesurable / assisté / déclaratif ; liste des checks de la V1 ; seuils derrière le mot « majoritairement » (2.9, 4.5, 6.4). |
| 3. Collecte runtime | Deux passes (D8), sans Lighthouse (D10). Cas à traiter : requêtes qui commencent dans une étape et se terminent dans la suivante ; WebSocket, SSE et polling ; service workers ; prefetch ; workers et iframes ; données de test maîtrisées ; session froide et session chaude ; DOM maximal, DOM final, nombre de mutations. |
| 4. Collecte repo | Rattachement des scripts aux source maps par empreinte de contenu, niveaux d'attribution (D9). |
| 5. Moteur de règles et remédiation | Checks déterministes et versionnés (D2, D19) ; modèles de remédiation ; adaptateurs par stack ; LLM désactivé par défaut (D12). |
| 6. `ecoconception.yaml` | Schéma, détection des contradictions, date de validité des déclarations (D6, D14). |
| 7. Sorties et gate | Rapport, déclaration, trois indicateurs (D5), quatre politiques et re-baseline (D15). |
| 8. Packaging | Monorepo, release unique pour tous les artefacts (D19), commandes de migration, sécurité. |
| 9. Plan d'implémentation | Tranche verticale sur 3 à 5 critères ; application témoin dont les non-conformités sont connues à l'avance ; jalons et critères d'acceptation ; lot pour Claude Code (D21). |

## Points ouverts

| Point | Sujet | Orientation |
|---|---|---|
| Calibration du bridage CPU pour 2.2 (machine de 10 ans) | 3 | Rester `a_confirmer` tant qu'il n'y a pas de test sur matériel réel. |
| Mode de distribution | 8 | Image Docker comme environnement d'exécution de référence en CI ; paquet npm pour le SDK et la CLI locale ; les mesures locales sont marquées « hors référence ». |
| Runtime de conteneur | 8 | Docker Engine. Kiri (libracoder/kiri) sera réévalué quand il sera mature. Dans sa v0.2.2 : `IpcMode` est ignoré sans avertissement ; dans la version non encore publiée, `--cpus` est ignoré sans erreur si le contrôleur cgroup v2 est indisponible. |
| Options de lancement portables | 3, 8 | `--shm-size=2g` plutôt que `--ipc=host`. En mode externe : utilisateur non-root, profil seccomp de Playwright, sandbox Chromium activé. |
| Limites effectives dans l'empreinte | 3, 7 | Lire depuis l'intérieur du conteneur les limites réellement appliquées (`cpu.max`, `memory.max`, taille de `/dev/shm`), ne jamais se fier aux options passées au lancement. |
| Comparabilité des métriques | 3, 7 | Les métriques indépendantes de l'hôte sont comparables si le digest est le même. Les métriques CPU ne sont comparables que si l'empreinte d'environnement est aussi la même ; sinon elles sont signalées, sans bloquer. |
| Mode externe renforcé (sites tiers non fiables) | 9 | En `1.x`, après la V1. |
| Signature des preuves | — | À reconsidérer si rgesn-audit sert à des audits menés par des tiers. |
| Incohérence de numérotation dans le PDF | 2 | « Notifications » est numéroté 4.3 dans la liste par priorité et 4.13 dans sa fiche. Construire les données à partir des fiches. |
| Nom définitif | 8 | `rgesn-audit`, le nom du dépôt, retenu le 2026-12-07 à la place du nom de travail « Constat ». Sa disponibilité sur npm reste à vérifier avant toute publication. |

## Sources consultées

- RGESN 2024, PDF officiel : https://ecoresponsable.numerique.gouv.fr/docs/2024/rgesn-mai2024/referentiel_general_ecoconception_des_services_numeriques_version_2024.pdf
  - p. 2 : allégations environnementales
  - p. 7 : déclaration d'écoconception, échantillon évalué
  - p. 8 : score, validation partielle, communication du score
  - p. 9 à 13 : listes par niveau de priorité
  - p. 17 : titres des fiches de la famille 6
  - p. 37–38 : fiche 2.2
  - p. 40–41 : fiche 2.4
  - p. 42–43 : fiche 2.5
  - p. 53–54 : fiche 3.3
- RGESN v1.0.1, pour l'ancienne numérotation : https://ecoresponsable.numerique.gouv.fr/docs/2023/rgesn-referentiel-general-ecoconception-v1.0.1.pdf
- Arcep, page RGESN : https://www.arcep.fr/la-regulation/grands-dossiers-thematiques-transverses/lempreinte-environnementale-du-numerique/referentiel-general-de-lecoconception-des-services-numeriques.html
- Jeu de données RGESN : https://www.data.gouv.fr/datasets/referentiel-general-decoconception-de-services-numeriques/informations
- Acteurs publics, sur le statut non obligatoire du RGESN : https://acteurspublics.fr/articles/une-nouvelle-instance-de-dialogue-pour-evaluer-ladoption-du-referentiel-decoconception-des-services-numerique/
- Maire-info, décret sur la stratégie numérique responsable : https://www.maire-info.com/numerique/strategie-numerique-responsable-un-decret-precise-ce-que-la-loi-exige-collectivites-article-26669
- GreenIT-Analysis (limite sur les SPA) : https://github.com/GChapel/GreenIT-Analysis
- GreenIT-Analysis, cnumr (licence des facteurs d'impact) : https://www.github.com/cnumr/GreenIT-Analysis
- EcoSonar (licence EcoIndex) : https://github.com/accenture/ecosonar
- lcocault/rgesn : https://github.com/lcocault/rgesn
- Ferpection, sur NumEcoDiag : https://blog.ferpection.com/fr/referentiel-general-ecoconception-services-numeriques-rgesn
- Code source de Kiri, commit `d81e51c` et tag `v0.2.2` : https://github.com/libracoder/kiri
- Documentation Playwright sur Docker : https://playwright.dev/docs/docker
- Documentation Claude Code sur CLAUDE.md : https://code.claude.com/docs/en/memory
- Relectures d'ADR-000 par Gemini et GPT, fournies par l'utilisateur.
