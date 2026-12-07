# ADR-001 — Modèle de preuves

- **Statut** : accepté
- **Date** : 2026-11-26
- **Portée** : schémas de la preuve et de l'évaluation, stockage, masquage, rejeu.
- **Convention** : « Dn » désigne une décision de cet ADR. Les décisions d'ADR-000 sont toujours écrites « ADR-000 Dn ».

## Contexte

ADR-000 fixe les principes : état, verdict et provenance (ADR-000 D3), correspondance avec le score (ADR-000 D4), preuve bornée à son périmètre (ADR-000 D6), masquage par le noyau (ADR-000 D17), rejeu sans navigateur (ADR-000 D18), versionnement (ADR-000 D19). Cet ADR fixe les structures de données qui les portent.

Trois contraintes dominent :

1. **Déterminisme.** Les mêmes entrées donnent la même évaluation, à l'octet près. Le gate CI et le garde-fou d'ADR-000 D19 en dépendent.
2. **Vérifiabilité.** Une déclaration publiée relève du cadre des allégations environnementales, « en particulier en termes de fiabilité, de transparence et de vérifiabilité » (PDF p. 2). Il faut pouvoir remonter d'un verdict aux observations qui le fondent.
3. **Confidentialité.** Les applications visées sont authentifiées et manipulent des données de personnes. Le jeu de preuves est le seul objet qui peut sortir de la CI (ADR-000 D17).

Vocabulaire utilisé dans la suite :

| Terme | Définition |
|---|---|
| Contexte | Ce qui est commun à un lancement de la collecte : ancrage, environnement, versions. Il identifie l'exécution. |
| Profil | Conditions de navigation nommées : navigateur et version, bridage, état de session. |
| Passe, itération | Passe de mesure ou de diagnostic (ADR-000 D8) ; numéro de répétition dans la passe. |
| Cellule | Une étape d'un parcours, pour un profil. C'est l'unité de couverture. |
| Relevé | Attestation qu'un collecteur a tourné sur une cellule, pour une passe et une itération. |
| Preuve | Une observation atomique, immuable, sans conclusion. |
| Blob | Artefact lourd stocké à part, désigné par son hash. |
| Constat | Résultat d'un check sur un périmètre : issue, preuves citées, remédiation. |
| Proposition | Constat non établi, qu'un humain doit confirmer. |
| Jeu de preuves | Plan, contextes, relevés et preuves : l'entrée du rejeu. |
| Évaluation | Sortie du moteur pour un jeu, un référentiel et une date. |

Les identifiants d'exigence des exemples (`6.3/compression`) sont illustratifs : leur format est fixé au sujet 2.

## Décisions

### D1 — La preuve est une observation atomique, immuable et sans conclusion

**Décision.**
- Une preuve décrit un fait observé sur un sujet : une requête, une image, les métriques d'une étape pour une itération, une valeur de configuration, une réponse du yaml.
- Elle ne contient ni verdict ni seuil. C'est le check qui conclut, en produisant un constat (D4).
- Elle n'est jamais modifiée après écriture. Corriger, c'est collecter à nouveau.
- Chaque collecteur émet un **relevé** par cellule, passe et itération : statut `ok`, `echec` ou `ignore`, et nombre de preuves émises. Le moteur ne laisse un check conclure `conforme` que si les relevés dont il dépend sont `ok`.

**Pourquoi.**
- *Atomique.* Un constat doit citer exactement ce qui le fonde, et ADR-000 D6 descend jusqu'à la ressource. Le gate compare deux exécutions observation par observation.
- *Sans conclusion.* Sinon, changer un seuil ou la version d'un check obligerait à recollecter, ce qui contredit ADR-000 D18.
- *Relevés.* « Aucune image non conforme » et « le collecteur d'images a planté » donnent le même ensemble vide. Seul le relevé les distingue, et la règle 2 d'ADR-000 D6 (couvrir tous les chemins critiques) en dépend.

**Exemple.** L'étape `valider-formulaire` déclenche 63 requêtes. Par itération : 63 preuves `reseau.requete`, 1 preuve `etape.metriques`, 1 relevé du collecteur `reseau` (`ok`, 63).

**Compromis.** Le nombre d'enregistrements est élevé et l'enveloppe se répète. La factorisation du contexte (D3) et la compression l'absorbent ; l'ordre de grandeur est en D8.

**Écarté.**
- Une preuve par collecteur et par étape, contenant un tableau : les citations demandent une sous-adresse, la comparaison entre exécutions oblige à ouvrir les tableaux, le hash change dès qu'une ligne change.
- Une preuve qui embarque sa conclusion (« non compressé : non conforme ») : elle mélange le fait et le jugement.

### D2 — Deux identités : adresse par contenu et clé de comparaison

**Décision.**

| Identité | Calcul | Sert à |
|---|---|---|
| `id` | `sha256` de la sérialisation canonique de l'enregistrement, champ `id` exclu | citer, dédupliquer, fusionner, détecter une altération |
| Clé de comparaison | `(type, profil, périmètre, champs d'identité déclarés par le type)` | retrouver la même observation d'une exécution, d'une passe ou d'une itération à l'autre |
| Coordonnées d'occurrence | `(contexte, passe, itération, seq)` | distinguer les occurrences d'une même clé |

- **Sérialisation canonique :** RFC 8785 (JCS), UTF-8.
- **Nombres :** entiers uniquement (octets, compteurs, microsecondes). Ni flottant ni ratio : les ratios se calculent à l'évaluation.
- **Même adressage** pour le plan, le contexte, le relevé, la preuve, le constat et l'évaluation. Un blob est désigné par le `sha256` de ses octets.
- **Chaînage sans cycle :** la preuve référence son contexte, le contexte référence le plan, l'index du jeu référence le tout.
- **Par rapport au découpage de départ** (exécution, passe, parcours, étape, collecteur, observation) :
  - l'exécution est identifiée par son contexte ; le collecteur par `type` et `methode` ; l'observation par les champs d'identité et `seq` ;
  - deux coordonnées s'ajoutent. `profil`, parce qu'ADR-000 D11 impose d'exécuter d'anciens Chromium et Firefox et qu'une mesure ne se compare qu'à profil égal. `iteration`, pour la variance (D7).
- **Limite.** Le hash garantit l'intégrité, pas l'authenticité : un jeu entièrement fabriqué reste cohérent. L'authenticité relève de la signature, écartée en V1 (ADR-000 D6).

**Pourquoi.**
- Avec un identifiant par contenu, le jeu est un ensemble : fusionner les sorties de plusieurs jobs CI parallèles est une union, et importer deux fois ne duplique rien.
- Le rejeu devient vérifiable : même jeu et même moteur donnent le même identifiant d'évaluation. C'est ce que compare le garde-fou d'ADR-000 D19.
- Cet identifiant change à chaque exécution (horodatage, contexte). Il ne peut donc pas servir à comparer deux exécutions. La clé de comparaison ne contient que des éléments stables.
- JCS délègue la sérialisation des nombres à l'algorithme d'ECMAScript sur des doubles IEEE 754. C'est la partie difficile à reproduire hors JavaScript. Avec des entiers, un tiers qui recalcule les hash en Python ou en SQL obtient le même résultat.

**Exemple.**

```
clé        : (reseau.requete, chromium-courant, creer-contrat / valider-formulaire,
              "GET https://api.exemple.fr/contrats/{id}")
occurrence : (contexte sha256:41ab…, mesure, itération 2, seq 17)  →  id sha256:9f2c…
occurrence : (contexte sha256:41ab…, mesure, itération 3, seq 17)  →  id sha256:c07e…
```

Le gate rapproche deux exécutions par la clé. Un constat cite les `id`.

**Compromis.** Une migration de schéma (`evidence/vN` vers `vN+1`, ADR-000 D19) réécrit les enregistrements, donc change les `id`. Le jeu migré reçoit un nouvel identifiant et conserve `migre_de`. Les évaluations ne se migrent pas : elles se recalculent par rejeu.

**Écarté.**
- UUID ou ULID : ni déduplication, ni contrôle d'intégrité, ni fusion idempotente.
- Le hash comme seule identité : aucune comparaison possible entre deux exécutions.
- Un hash calculé sur le fichier : il dépendrait de l'ordre des lignes et de la compression.

### D3 — Schéma : enveloppe mince, contexte factorisé, charge typée

**Décision.** Quatre genres d'enregistrement, plus les blobs.

```
        ┌────────┐
        │  plan  │   échantillon déclaré : profils, parcours, étapes (hash de leur
        └───▲────┘   définition), chemins critiques, nombre d'itérations
            │
       ┌────┴─────┐
       │ contexte │  ancrage (commit, image, environnement), limites effectives,
       └────▲─────┘  versions de l'outil et des collecteurs, configuration d'audit
     ┌──────┴───────┐
┌────┴───┐     ┌────┴───┐      ┌──────┐
│ relevé │     │ preuve │─────►│ blob │
└────────┘     └────────┘      └──────┘
```

Enveloppe de la preuve :

| Champ | Contenu | Origine |
|---|---|---|
| `schema` | `evidence/v1` | ADR-000 D19 |
| `id` | adresse par contenu | D2 |
| `type` | `collecteur.objet` ; détermine la forme de `charge` | — |
| `provenance` | `mesure`, `configuration` ou `declaration` | ADR-000 D3 |
| `contexte` | identifiant du contexte | ADR-000 D6, ADR-000 D19 |
| `coord` | `profil`, `passe`, `iteration`, `seq` | D2 |
| `perimetre` | `niveau`, puis `parcours`, `etape`, `ressource` selon le niveau | ADR-000 D6 |
| `methode` | collecteur et version (`reseau@3`) | ADR-000 D6 |
| `observe_le` | horodatage UTC | — |
| `validite` | `expire_le`, pour une déclaration uniquement | ADR-000 D6 |
| `diffusion` | `exportable` ou `interne` | D9 |
| `charge` | contenu propre au type | — |
| `pieces` | références de blobs : rôle, hash, taille | D8 |

- **Ancrage par référence.** Le commit, le digest de l'image, l'empreinte d'environnement et les versions vivent dans le contexte. La preuve les porte par l'identifiant du contexte, qui entre dans son propre hash.
- **Plusieurs contextes par jeu**, un par job parallèle. Tous doivent partager le même commit et le même digest d'image, sinon la fusion est refusée.
- **Registre de types.** Chaque type déclare le schéma de sa charge, ses champs d'identité (D2), sa diffusion et la classe de masquage de chacun de ses champs (D9). Le contrat normatif est un JSON Schema publié avec l'outil.
- **Évolution.** Un nouveau type ou un champ optionnel ne change pas `evidence/vN`. Un lecteur ignore un type qu'il ne connaît pas, avec un avertissement.

Types de la V1, à titre indicatif (les champs sont fixés aux sujets 3, 4 et 6) :

| Provenance | Types | Périmètre | Diffusion |
|---|---|---|---|
| mesure | `etape.metriques`, `reseau.requete`, `image.analyse`, `image.rendu`, `script.couverture`, `navigateur.execution` | parcours, étape ou ressource | exportable |
| mesure | `hote.dns`, `hote.tls` | service | exportable |
| mesure | `script.attribution`, `requete.initiateur` | ressource | interne |
| configuration | `config.valeur`, `build.artefact` | service | exportable |
| declaration | `declaration.reponse`, `declaration.confirmation`, `declaration.na` | service | exportable |

**Pourquoi.**
- L'ancrage est identique pour toutes les preuves d'une exécution. Le répéter gonfle le fichier et rend possibles des incohérences entre lignes.
- Une charge typée permet de valider à l'écriture, de masquer d'après le schéma (D9) et de faire déclarer à chaque check les types qu'il lit.

**Exemple.**

```json
{
  "schema": "evidence/v1",
  "id": "sha256:9f2c…",
  "type": "reseau.requete",
  "provenance": "mesure",
  "contexte": "sha256:41ab…",
  "coord": { "profil": "chromium-courant", "passe": "mesure", "iteration": 2, "seq": 17 },
  "perimetre": {
    "niveau": "ressource",
    "parcours": "creer-contrat",
    "etape": "valider-formulaire",
    "ressource": "GET https://api.exemple.fr/contrats/{id}"
  },
  "methode": { "collecteur": "reseau", "version": 3 },
  "observe_le": "2026-11-26T09:14:03.120Z",
  "diffusion": "exportable",
  "charge": {
    "statut": 200,
    "protocole": "h2",
    "type_mime": "application/json",
    "encodage": null,
    "octets_transferes": 412338,
    "octets_decodes": 412017,
    "entetes": { "cache-control": "no-store" },
    "url_jetons": ["a3f9c2d1"]
  }
}
```

**Compromis.** Une preuve isolée ne se suffit pas : il faut son contexte. C'est accepté, l'unité d'échange étant le jeu (D10).

**Écarté.**
- L'enveloppe complète recopiée sur chaque preuve.
- Une charge libre : le masquage par le noyau devient impossible.
- Une version de schéma par type : ADR-000 D19 retient une version unique.

### D4 — Du constat à l'exigence, de l'exigence au critère

**Décision.**

Structure de l'évaluation :

```
évaluation
├─ entrées       jeu, référentiel, mapping_rev, versions des checks, date d'évaluation, configuration
├─ critères[]    état, verdict ou verdict proposé, provenance
│   └─ exigences[]   état, verdict ou verdict proposé, provenance, empreinte de proposition,
│                    couverture, constats, contradictions, confirmation
├─ constats[]
├─ agrégats[]    par clé de comparaison : n, min, médiane, max, instabilité (D7)
└─ indicateurs   couverture d'évaluation, couverture automatique, score (ADR-000 D5)
```

Un constat :

| Champ | Contenu |
|---|---|
| `exigence`, `check` | exigence visée ; check et version (`id@n`) |
| `perimetre` | là où le constat vaut |
| `issue` | `conforme`, `non_conforme` ou `sans_objet` |
| `force` | `etabli` ou `propose` |
| `provenance` | celle des preuves que le check lit pour conclure ; un check n'en lit qu'une |
| `preuves` | identifiants des preuves citées |
| `motifs` | codes de raison stables, chacun avec la clé de comparaison de son sujet |
| `remediation` | modèle et paramètres |

`sans_objet` signifie « rien à juger dans ce périmètre » (aucune image dans l'étape). Ce n'est pas un verdict. `na` reste un verdict sur l'applicabilité au service, avec justification (ADR-000 D3).

**Des constats à l'exigence.** Le mapping (sujet 2) fournit pour chaque exigence sa maille (`service` ou `etape`), les profils requis et le niveau de preuve atteignable.

1. **Cellules.** Maille `etape` : une cellule par étape du plan et par profil requis. Maille `service` : une cellule unique. Une cellule est critique si son parcours est un chemin critique du plan.
2. **Recouvrement.** Un constat couvre une cellule si son périmètre la contient : service ⊇ parcours ⊇ étape ⊇ ressource.
3. **Constat retenu par cellule.** Parmi les constats établis qui la couvrent : la provenance la plus forte (ADR-000 D6, règle 3). À provenance égale : `non_conforme`, puis `conforme`, puis `sans_objet`.
4. **Niveau.** Un constat dont la provenance est plus faible que le niveau atteignable de l'exigence n'est pas retenu. Il sert seulement à détecter des contradictions (D6). Exception : une déclaration qui confirme une proposition en cours (D5).
5. **Résultat.** Le premier cas qui s'applique :

| Cas | Condition | État | Verdict |
|---|---|---|---|
| a | une cellule de l'échantillon a un constat retenu `non_conforme` | `evalue` | `non_conforme` |
| b | un relevé requis est en `echec` sur une cellule critique | `erreur` | — |
| c | toutes les cellules critiques ont un constat retenu, dont au moins un `conforme` | `evalue` | `conforme` |
| d | toutes les cellules critiques sont `sans_objet` et une déclaration `na` justifiée existe | `evalue` | `na` |
| e | il reste une proposition, y compris `na` quand tout est `sans_objet` sans déclaration | `a_confirmer` | proposé |
| f | sinon | `non_evalue` | — |

6. **Provenance affichée** (ADR-000 D3). Pour `conforme` : la plus faible des provenances retenues. Pour `non_conforme` : celle du constat qui l'établit.

**De l'exigence au critère.** Un ordre total, où le pire l'emporte :

```
non_conforme  >  erreur  >  non_evalue  >  a_confirmer  >  conforme  >  na
```

- Le critère prend le rang le plus élevé parmi ses exigences. Il n'est donc `na` que si toutes le sont.
- Un critère « Applicable à tous les services » dont toutes les exigences sont `na` passe en `erreur` (ADR-000 D4).
- Verdict proposé d'un critère `a_confirmer` : `non_conforme` si une exigence le propose, sinon `conforme`.
- Provenance affichée : même règle qu'en 6.

**Pourquoi.**
- Les règles d'ADR-000 D6 valent pour toutes les exigences. Un check de mesure ne voit pas les déclarations ; lui confier le verdict de l'exigence obligerait à recopier la logique de couverture et de priorité dans chaque check.
- `non_conforme` est absorbant : un contre-exemple suffit (ADR-000 D6, règle 1) et une validation partielle ne vaut pas validation (PDF p. 8). Aucune information ultérieure ne peut le renverser.
- `non_evalue` passe avant `a_confirmer` : un critère `a_confirmer` signifie alors exactement « il ne manque que des confirmations humaines ».
- Sans la règle 4, une ligne de yaml comblerait un trou de mesure et la règle 2 d'ADR-000 D6 serait contournable.

**Exemple.** Critère 3.3, exigences de la fiche (PDF p. 54), quatre hôtes observés :

| Exigence | Niveau atteignable | Constats | Résultat |
|---|---|---|---|
| IPv6, sans tiers uniquement IPv4 | mesure | `hote.dns` : AAAA sur les quatre hôtes | `evalue` / `conforme` (mesure) |
| HTTPS | mesure | conforme | `evalue` / `conforme` (mesure) |
| TLS 1.3 | mesure | conforme | `evalue` / `conforme` (mesure) |
| Adéquation du protocole | déclaration | aucune réponse dans le yaml | `non_evalue` |
| **Critère 3.3** | | | **`non_evalue`**, compté applicable non validé |

Une fois la réponse déclarée : `evalue` / `conforme`, provenance affichée « déclaration ». Si un hôte tiers n'a pas d'enregistrement AAAA : `non_conforme`, quel que soit le reste.

**Compromis.** Un critère `non_conforme` compte comme évalué alors que d'autres de ses exigences peuvent rester ouvertes. Le rapport affiche donc l'état de chaque exigence, pour que le plan de remédiation reste complet.

**Écarté.**
- Un check qui renvoie directement le verdict de l'exigence.
- Un vote majoritaire ou une pondération entre cellules : contraire à la règle 1 d'ADR-000 D6.
- Afficher la provenance la plus forte d'un critère conforme : 3.3 s'afficherait « mesure » alors qu'il tient à une déclaration.

### D5 — Proposition et confirmation humaine

**Décision.**
- **Origine d'une proposition** (constat de force `propose`) :
  - un check qui ne peut qu'indiquer : 2.4 sans preuve Safari, 2.2 tant que le bridage CPU n'est pas calibré ;
  - tout est `sans_objet` : proposition `na` ;
  - une déclaration arrivée à échéance : sa réponse devient une proposition (ADR-000 D6, règle 4).
- **Empreinte de proposition.** Chaque exigence `a_confirmer` expose son verdict proposé, ses motifs et `sha256(exigence, verdict proposé, motifs triés)`. Les motifs sont des codes stables et des clés de comparaison : ni identifiant de preuve, ni valeur mesurée, ni version de check.
- **Lieu.** La confirmation s'écrit dans `ecoconception.yaml` (ADR-000 D14) et nulle part ailleurs. Champs : exigence, décision (`conforme`, `non_conforme`, `na`), empreinte de la proposition, justification, `par`, `le`, `expire_le`.
- **Effet.** Elle est ingérée comme preuve `declaration.confirmation`. Elle établit le verdict si son empreinte est l'empreinte courante et si elle n'est pas échue à la date d'évaluation. Sinon l'exigence reste `a_confirmer`, avec le motif : proposition modifiée, ou confirmation échue.
- **Date d'évaluation.** C'est une entrée explicite du moteur. En collecte : le début de l'exécution. En rejeu : un paramètre, par défaut la date d'origine.
- **Auteur.** `par` (personne, rôle ou équipe) est déclaratif. La traçabilité réelle est celle de git : auteur du commit, relecteurs de la PR. Pas d'authentification en V1. Le RGESN ne demande pas de nommer l'évaluateur dans la déclaration (PDF p. 7) : ce champ sert à l'équipe.
- **Avis d'un LLM** (ADR-000 D12). Ils sont enregistrés dans `avis.jsonl`, dans le jeu mais hors des preuves. Un avis peut renseigner le verdict proposé d'une exigence à évaluation humaine. Il n'entre pas dans l'empreinte de proposition et ne détermine jamais un verdict.

**Pourquoi.**
- Le yaml est le seul canal humain déjà relu en PR et versionné. Un second canal (base locale, état de la CI) ne serait ni relu ni reproductible.
- Les identifiants de preuve changent à chaque exécution : s'y lier ferait tomber la confirmation à chaque pipeline. Ne se lier à rien la laisserait valide alors que ce qu'elle confirme a changé. L'empreinte suit le contenu de la proposition.
- Sans date explicite, le même jeu donnerait deux évaluations selon le jour du rejeu.
- Un LLM peut répondre différemment deux jours de suite. S'il entrait dans l'empreinte, les confirmations tomberaient sans raison.

**Exemple.** Critère 2.4. Proposition P1 : « conforme à confirmer : les Chromium et Firefox de deux ans passent les parcours critiques, l'analyse statique ne trouve aucune syntaxe incompatible, Safari n'est pas couvert ».

```yaml
confirmations:
  - exigence: "2.4/navigateurs"
    decision: conforme
    proposition: "sha256:7be1…"     # copiée du rapport, ou écrite par `rgesn-audit confirmer`
    justification: "Parcours critiques déroulés à la main sur Safari 17.0 (septembre 2023)."
    par: "équipe front"
    le: 2026-11-20
    expire_le: 2027-05-20
```

- Résultat : `evalue` / `conforme`, provenance « déclaration ».
- Un parcours critique est ajouté trois mois plus tard : les motifs changent, l'empreinte devient P2, l'exigence repasse à `a_confirmer` avec « proposition modifiée ».
- L'analyse statique trouve une syntaxe incompatible : constat établi `non_conforme` de provenance configuration, qui prime sur la déclaration.

**Compromis.** Toute évolution de la proposition redemande une confirmation. C'est voulu. La friction est réduite par une commande qui écrit l'entrée (sujet 6).

**Écarté.**
- Une confirmation stockée dans le jeu de preuves ou dans une base locale.
- Une confirmation liée aux identifiants de preuve, ou sans échéance.
- L'avis d'un LLM modélisé comme une preuve : il faudrait une quatrième provenance. Un avis interprète des preuves, il n'observe rien.

### D6 — Contradictions

**Décision.**
- Une contradiction oppose deux constats de la même exigence dont les périmètres se recouvrent et dont les issues sont `conforme` et `non_conforme`.
- Le moteur la calcule à l'agrégation et l'inscrit dans l'évaluation, sur l'exigence : cellule, constat retenu, constat écarté, nature.

| Nature | Cas | Constat retenu |
|---|---|---|
| `inter_provenance` | une mesure contre une configuration ou une déclaration ; une configuration contre une déclaration | la provenance la plus forte |
| `instabilite` | deux mesures de la même cellule, entre itérations ou entre passes | `non_conforme` |
| `proposition_contredite` | une déclaration établit l'inverse d'une proposition | la déclaration |

- Une contradiction ne modifie ni l'état ni le verdict. Elle est remontée au rapport et au gate (sujet 7).

**Pourquoi.** Si une contradiction faisait passer l'exigence en `a_confirmer`, une déclaration fausse suffirait à faire sortir une non-conformité mesurée des critères évalués. L'ordre de priorité d'ADR-000 D6 doit rester strict.

**Exemple.** Le yaml déclare, pour le service : « toutes les ressources textuelles sous notre contrôle sont compressées ». La mesure observe `GET /contrats/{id}` : 412 ko de JSON sans `content-encoding`, à l'étape `valider-formulaire`, aux cinq itérations.

```json
{
  "exigence": "6.3/compression",
  "etat": "evalue",
  "verdict": "non_conforme",
  "provenance": "mesure",
  "couverture": { "cellules_critiques": 38, "couvertes": 38 },
  "contradictions": [{
    "nature": "inter_provenance",
    "cellule": { "profil": "chromium-courant", "parcours": "creer-contrat", "etape": "valider-formulaire" },
    "retenu": "sha256:1c9e…",
    "ecarte": "sha256:d402…"
  }]
}
```

**Compromis.** Une déclaration erronée ne bloque rien par elle-même : elle n'est visible que dans le rapport, sauf politique de gate dédiée.

**Écarté.**
- Stocker la contradiction comme une preuve : elle se déduit, la stocker créerait une donnée dérivée à maintenir.
- Suspendre le verdict en cas de contradiction.

### D7 — Variance : toutes les valeurs brutes, agrégats calculés

**Décision.**
- Chaque itération produit ses propres preuves. Rien n'est moyenné à la collecte.
- Les agrégats (n, minimum, médiane, maximum) sont calculés par le moteur et écrits dans l'évaluation, jamais dans les preuves.
- Un écart sur une métrique non temporelle, entre itérations ou entre passes, est enregistré comme instabilité de la clé concernée (ADR-000 D8).
- Exception : les données volumineuses dont les checks n'ont pas besoin ligne à ligne, comme la couverture CDP par fonction. Le brut va dans un blob ; les preuves portent la synthèse par script et par étape.
- Le modèle accepte toute valeur de N à partir de 1. N et les états de session sont fixés au sujet 3.

**Pourquoi.**
- Le coût est négligeable (D8).
- Passer de la médiane à un autre estimateur est un rejeu, pas une nouvelle collecte.
- L'agrégat dit qu'il y a du bruit ; le brut dit lequel.
- Une non-conformité qui n'apparaît qu'à l'itération 3 reste une non-conformité (ADR-000 D6, règle 1).

**Exemple.** Étape `tableau-de-bord`, cinq itérations : 41, 41, 43, 41 et 42 requêtes. L'agrégat donne « médiane 41, étendue 2 ». Le brut montre que les requêtes en plus sont des `GET /notifications` : un polling toutes les 30 secondes, qui tombe dans la fenêtre de l'étape deux fois sur cinq. L'étape non déterministe est expliquée, et le polling identifié.

**Compromis.** La taille du fichier de preuves croît linéairement avec N.

**Écarté.**
- Les agrégats seuls.
- Le brut pour le temps CPU uniquement : on perd l'explication des écarts de requêtes et d'octets.
- Une itération de référence détaillée et les autres résumées : le choix de la référence est arbitraire, et l'itération résumée peut contenir le contre-exemple.

### D8 — Stockage : fichiers, deux archives, rétention par classe

**Décision.**

```
.rgesn-audit/
  jeux/<jeu_id>/
    index.json               plan, contextes, racines ; son hash est jeu_id
    plan.json
    contextes.jsonl
    releves.jsonl
    preuves.jsonl            diffusion exportable
    preuves.interne.jsonl    diffusion interne
    avis.jsonl               seulement si un LLM est activé
  blobs/sha256/ab/cdef…      artefacts lourds, tous de diffusion interne
  evaluations/<evaluation_id>.json
```

- **Format.** JSON Lines, un enregistrement canonique par ligne, écrit en ajout pendant la collecte.
- **Racines.** Une racine est le `sha256` de la liste triée des identifiants. L'index en porte trois : relevés, preuves exportables, preuves internes.
- **Checks et blobs.** Un check ne lit jamais un blob. Les blobs servent à l'humain et à refaire une dérivation.
- **Deux archives par exécution :**

| Archive | Contenu | Rétention |
|---|---|---|
| Preuves | index, plan, contextes, relevés, preuves exportables, avis, évaluation | Jeu de référence (branche principale, base d'une déclaration publiée) : tant que la déclaration qui s'y appuie est en ligne. Jeu de PR : durée par défaut de la CI. |
| Diagnostic | preuves internes, blobs | Courte : 14 jours par défaut. |

- L'archive de preuves suffit au rejeu (D10). L'archive de diagnostic ne sert qu'à préciser la remédiation.
- rgesn-audit n'héberge rien en V1. La rétention passe par les réglages d'artefacts de la CI et, pour les jeux de référence, par un stockage durable à choisir au sujet 8.

**Pourquoi.**
- *JSON Lines.* Un run interrompu laisse un jeu partiel lisible, avec ses relevés en échec. Le fichier se compare, se lit avec jq ou DuckDB, et le hash par ligne est naturel.
- *Deux archives.* Ce qui fonde les verdicts est petit et peu sensible. Ce qui est volumineux et sensible (chemins de fichiers, captures) doit expirer vite.
- *Rétention longue des jeux de référence.* Une déclaration publiée doit rester vérifiable (PDF p. 2). Or les artefacts de CI expirent : 90 jours par défaut sur GitHub Actions, 400 au plus pour un dépôt privé.

**Ordre de grandeur** (estimation, à mesurer sur l'application témoin). 5 parcours × 10 étapes × 60 requêtes × 6 exécutions (5 itérations de mesure et la passe de diagnostic) donnent environ 18 000 preuves `reseau.requete` : de l'ordre de 10 Mo de JSON Lines, 1 Mo une fois compressé. La couverture brute par fonction peut peser plusieurs Mo par étape : elle va en blob.

**Compromis.** Pas de requêtes SQL natives sur le stockage. Un stockage durable hors CI reste à mettre en place pour les jeux de référence.

**Écarté.**
- SQLite : fichier binaire non comparable, fusion des jobs parallèles par import plutôt que par concaténation, migrations de schéma à gérer.
- Parquet : schéma rigide, écriture en ajout malcommode, aucun gain à ce volume.
- Une archive unique : elle imposerait la rétention la plus longue aux données les plus sensibles.

### D9 — Masquage : une seule fois, avant la première écriture, d'après le schéma

**Décision.**

```
navigateur, CDP, repo, yaml
      │  données brutes, en mémoire seulement
      ▼
  collecteur      dérive : tailles, empreintes de contenu, analyse d'image, synthèse de couverture
      │  enregistrement typé
      ▼
    noyau         1. valider d'après le schéma du type
                  2. masquer d'après la classe de chaque champ
                  3. canoniser et hacher
                  4. écrire
      ▼
 jeu de preuves ──► moteur (rejeu)
               ├──► export : filtre sur `diffusion`, aucune réécriture
               └──► LLM distant : preuves exportables seulement ; LLM local : tout le jeu
```

1. **Point unique.** Les collecteurs n'écrivent pas sur disque : ils émettent vers le noyau. Rien de brut n'est persisté : ni HAR, ni trace Playwright, ni corps.
2. **Dériver puis jeter.** Un corps de réponse sert en mémoire à calculer des tailles, une empreinte, une analyse d'image. Il n'est pas conservé, sauf liste blanche d'ADR-000 D17, et alors en blob interne.
3. **Refus par défaut.** Chaque champ de type chaîne d'un schéma de charge déclare une classe. Un type dont un champ n'a pas de classe est refusé à l'enregistrement du collecteur.

| Classe | Traitement |
|---|---|
| `enum` | Vocabulaire fermé ou motif strict (méthode, type MIME, protocole). Conservé. |
| `hote` | Conservé. Un motif de masquage est configurable pour les sous-domaines par client. |
| `url` | Schéma et hôte conservés ; `userinfo` et fragment supprimés ; segments de chemin de forme identifiant (numérique, UUID, hexadécimal long, e-mail, JWT) remplacés par `{id}` ; valeurs des paramètres remplacées par un jeton, noms conservés. Des gabarits de route et des paramètres à laisser en clair se déclarent en configuration. |
| `entetes` | Liste blanche de noms (cache, encodage, type, taille). Tout le reste est supprimé, donc `Authorization`, `Cookie`, `Set-Cookie` et tout en-tête maison. Des cookies, seuls le nombre et la taille sont gardés. |
| `empreinte` | `sha256` du contenu, pour les ressources statiques uniquement (script, style, image, police). Jamais pour une réponse d'API. |
| `chemin_source`, `symbole` | Conservés ; imposent la diffusion `interne`. |
| `texte_libre` | Interdit en provenance `mesure` et `configuration`. Autorisé pour les déclarations, écrites et relues par l'équipe. |

4. **Jetons.** HMAC-SHA256 tronqué, avec une clé aléatoire par exécution qui n'est jamais écrite. Deux URL visant le même objet ont le même jeton dans une exécution ; rien ne les relie d'une exécution à l'autre. La clé de comparaison (D2) utilise le gabarit, pas le jeton.
5. **Export par filtrage.** L'export retire des enregistrements entiers selon leur `diffusion`. Il ne réécrit rien : les identifiants restent valides, et un constat qui cite une preuve interne garde une référence simplement absente de l'export.
6. **Verdicts indépendants de l'interne.** Un check déclare les types qu'il lit pour conclure, tous exportables, et ceux qu'il lit pour la remédiation.
7. **Canaris.** La configuration liste des valeurs qui ne doivent jamais apparaître : identifiant, nom, e-mail des comptes de test. En fin de collecte, le noyau les cherche dans tout le jeu. Une occurrence fait échouer l'exécution.

**Pourquoi.**
- *Avant la première écriture.* Un stockage brut « temporaire » finit en artefact ou en cache de CI. Une seule forme donne un seul hash. Les checks sont écrits contre ce qui sera exportable : aucun ne peut dépendre d'une donnée masquée.
- *Liste blanche d'en-têtes.* Une liste noire laisse passer `x-api-key`, `x-amz-security-token` ou `x-user-email`.
- *Empreinte limitée aux ressources statiques.* Le hash d'un petit corps JSON peu varié, comme `{"salaire":3000}`, se retrouve par force brute.
- *Canaris.* Une heuristique de forme ne détecte pas un chemin nominatif comme `/salaries/jean-dupont`. Le canari le détecte, parce que les données de test sont connues.

**Exemple.**

```
observé : GET https://api.exemple.fr/entreprises/4521/salaries?email=a.martin%40acme.fr&page=2
          Authorization: Bearer eyJ…    Cookie: sid=…    Cache-Control: no-store

écrit   : ressource   "GET https://api.exemple.fr/entreprises/{id}/salaries?email={v}&page={v}"
          url_jetons  ["a3f9c2d1", "b71e0b44", "09cd3e5f"]
          entetes     { "cache-control": "no-store" }
```

**Compromis.**
- La valeur réelle des paramètres est perdue : pour déboguer, il faut rejouer le parcours en local.
- `page=2` est masqué par défaut alors qu'il est inoffensif ; il faut l'inscrire en liste blanche si on y tient.
- Les chemins de fichiers et les noms de fonctions ne sont pas exportables. Un audit rejoué hors CI a donc des remédiations limitées aux niveaux 0 et 1 d'ADR-000 D9.

**Écarté.**
- Le masquage à l'export : deux formes d'une même preuve, deux hash, et du brut stocké en CI.
- Une liste noire de champs sensibles.
- Le masquage confié à chaque collecteur : un oubli devient une fuite.
- Un mode brut activable.

### D10 — Rejeu : contenu minimal et fonction pure

**Décision.**

```
évaluer(jeu, référentiel@mapping_rev, checks, date_evaluation, configuration?) → évaluation
```

- Le moteur est une fonction pure : ni réseau, ni horloge, ni fichier hors de ses entrées. Deux appels identiques donnent le même identifiant d'évaluation.
- Contenu minimal d'un jeu rejouable :

| Élément | Ce qui manque sans lui |
|---|---|
| Plan | L'échantillon déclaré et les chemins critiques, donc la couverture (ADR-000 D6, règle 2) ; le hash de définition des étapes, donc la détection d'une étape modifiée (ADR-000 D15). |
| Contextes | L'ancrage, les limites effectives de l'environnement, les versions, l'instantané de la configuration d'audit : traçabilité d'ADR-000 D19, comparabilité des métriques CPU. |
| Relevés | La différence entre « rien trouvé » et « pas collecté ». |
| Preuves exportables | Les mesures, la configuration et les déclarations. Le yaml étant ingéré, le rejeu n'a pas besoin du repo. |
| Avis | Les verdicts proposés issus d'un LLM, s'il était activé. |
| Index | Le contrôle d'intégrité. |

- **Non requis :** blobs, preuves internes, navigateur, repo, source maps.
- **Entrées hors du jeu,** versionnées à part : le référentiel et son `mapping_rev`, les checks, la date d'évaluation. Une configuration fournie remplace l'instantané, pour une analyse « et si ».
- **Traçabilité.** L'évaluation enregistre l'identifiant du jeu, la date d'évaluation, l'identifiant de la configuration et toutes les versions exigées par ADR-000 D19. Son corps haché ne contient aucun horodatage de production.

**Pourquoi.**
- ADR-000 D18 et le garde-fou d'ADR-000 D19 se réduisent à ceci : des jeux de test, des évaluations attendues, une comparaison de hash.
- Si le yaml n'était pas ingéré, rejouer un audit de mars demanderait de retrouver le yaml de mars.

**Exemple.** `mapping_rev` passe de 7 à 8 et redécoupe 6.2. `rgesn-audit rejouer --jeu sha256:ab12… --mapping 8` produit une nouvelle évaluation sans navigateur. Le gate signale les verdicts qui changent, sans bloquer (ADR-000 D15).

**Compromis.** Un rejeu ne produit pas ce que la collecte n'a pas observé. Un nouveau check qui demande un nouveau type de preuve reste `non_evalue` sur les anciens jeux.

**Écarté.**
- Un rejeu qui relit le repo ou le yaml courant.
- L'horloge système dans le moteur.

## Conséquences

| Sujet | Ce que cet ADR impose |
|---|---|
| 2. Référentiel en données | Pour chaque exigence : identifiant stable, maille (`service` ou `etape`), profils requis, niveau de preuve atteignable, au besoin par profil (2.4). Pour chaque check : provenance, types lus pour conclure, types lus pour la remédiation, codes de motif. À croiser avec la note 7 du PDF (p. 7), qui liste les critères appelant des éléments dans la déclaration, dont 5.2, 6.1 et 6.2. |
| 3. Collecte runtime | Collecteurs sans accès au disque, émission par le noyau. Un relevé par cellule, passe et itération, y compris en échec. Schémas de charge : classes de masquage, champs d'identité, entiers. Valeur de N, profils, états de session. Ni HAR ni trace persistés. Canaris dans les données de test. |
| 4. Collecte repo | `config.valeur` par liste blanche de clés, jamais de copie de fichier. Attributions au code en preuves internes, séparées des synthèses exportables. |
| 5. Moteur de règles et remédiation | Un check reçoit une cellule et ses preuves, et renvoie des constats. L'agrégation de D4 vit dans le moteur. Moteur pur, date d'évaluation en entrée, relevés vérifiés avant l'appel d'un check. Avis de LLM hors des preuves et hors de l'empreinte de proposition. |
| 6. `ecoconception.yaml` | Trois sortes d'entrée : réponse, confirmation, `na`. Chacune avec justification, `par`, `le`, `expire_le`. Empreinte de proposition pour les confirmations. Commande `rgesn-audit confirmer`. Durée maximale de validité. |
| 7. Sorties et gate | Comparaison par clé de comparaison. Agrégats et instabilités lus dans l'évaluation. Politique sur les contradictions. Déclaration générée à partir d'une évaluation désignée par son hash. |
| 8. Packaging | JSON Schema publiés. Commandes `rejouer`, `fusionner`, `exporter`, `migrer`. Stockage durable des jeux de référence. Deux artefacts de CI à rétention distincte. |
| 9. Plan d'implémentation | Jeux de test et évaluations attendues dès la tranche verticale. Application témoin avec des canaris et au moins une contradiction volontaire. |

## Points ouverts

| Point | Sujet | Orientation |
|---|---|---|
| Nombre d'itérations complètes exigé pour qu'une cellule soit couverte | 3, 5 | Toutes par défaut. Tolérance à décider après mesure sur l'application témoin. |
| Heuristique des segments de chemin de forme identifiant | 3 | Démarrer strict, ajuster grâce aux canaris. |
| Durée maximale de validité d'une déclaration | 6 | Bornée et configurable, 12 mois par défaut. Le RGESN demande une mise à jour régulière, idéalement à chaque modification significative (PDF p. 7). |
| Stockage durable des jeux de référence | 8 | Hors artefacts de CI. Options à comparer. |
| Export des preuves internes sur option explicite | 8 | Refusé en V1. |
| Volume réel d'un jeu | 9 | À mesurer. Revoir D7 si l'archive de preuves dépasse quelques dizaines de Mo. |

## Sources consultées

- ADR-000 — Périmètre et principes fondateurs de rgesn-audit.
- RGESN 2024, PDF officiel, consulté en ligne : https://ecoresponsable.numerique.gouv.fr/docs/2024/rgesn-mai2024/referentiel_general_ecoconception_des_services_numeriques_version_2024.pdf
  - p. 2 : allégations environnementales (fiabilité, transparence, vérifiabilité)
  - p. 7 : contenu de la déclaration, mise à jour, échantillon évalué, note 7
  - p. 8 : validation partielle, N/A, détail par critère
  - p. 40–41 : fiche 2.4
  - p. 53–54 : fiche 3.3
- RFC 8785, JSON Canonicalization Scheme (JCS) : https://datatracker.ietf.org/doc/html/rfc8785
- GitHub Docs, durée de rétention des artefacts : https://docs.github.com/en/organizations/managing-organization-settings/configuring-the-retention-period-for-github-actions-artifacts-and-logs-in-your-organization
