# ADR-002 — Référentiel en données

- **Statut** : accepté
- **Date** : 2026-12-01
- **Portée** : sources du référentiel, extraction, structure des données, découpage en exigences, seuils, checks de la V1. Modifie ADR-000 D2, ADR-000 D9 pour le critère 6.5, un point ouvert et une conséquence d'ADR-000, l'exemple d'ADR-001 D4, et définit le niveau atteignable qu'ADR-001 D4 attend du mapping (voir D8).
- **Convention** : « Dn » désigne une décision de cet ADR. Les décisions des autres ADR sont écrites « ADR-000 Dn », « ADR-001 Dn ». Les citations du RGESN sont reproduites mot pour mot, fautes comprises.

## Contexte

ADR-000 D2 pose le principe : critère → exigences → checks, avec des critères en données versionnées sous la clé `(version, id)`. Les conséquences d'ADR-001 (sujet 2) listent ce que chaque exigence et chaque check doivent porter. Cet ADR fixe d'où vient le texte, comment on l'extrait, comment on le découpe et comment on le contrôle.

Trois contraintes :

1. **Fidélité.** La numérotation est l'officielle. Le texte français est cité mot pour mot, jamais reformulé ni traduit.
2. **Traçabilité.** Chaque exigence renvoie à un passage précis de sa fiche. Une déclaration publiée doit pouvoir être vérifiée, « en particulier en termes de fiabilité, de transparence et de vérifiabilité » (PDF p. 2).
3. **Contrôle automatique.** Une erreur d'extraction ou de saisie fait échouer un test. Elle ne doit pas se découvrir dans un rapport.

Constats sur les sources, vérifiés le 2026-12-01 :

| Constat | Conséquence |
|---|---|
| Le PDF est publié à deux adresses, ecoresponsable.numerique.gouv.fr et arcep.fr, avec la même empreinte sha256. | Une seule copie, dans `docs/rgesn/`. |
| Le jeu de données de data.gouv.fr ne contient que la v1. Son lien JSON renvoie une erreur 404. | Inutilisable pour 2024, contrairement à ce que prévoyait ADR-000 D2. |
| Dans les fiches, la difficulté et la priorité sont des pictogrammes. `pdftotext` n'extrait que les libellés « Niveau de difficulté : » et « Niveau de priorité : ». | La priorité, donc la pondération, ne peut pas venir des fiches. |
| Les listes par priorité (p. 9 à 13) numérotent 4.3 le critère sur les notifications, que sa fiche numérote 4.13. Leurs intitulés diffèrent de ceux des fiches au moins pour 2.4 et 4.14. Leurs en-têtes annoncent 28 critères « Recommandé » et 20 « Modéré », alors que les listes en contiennent 29 et 19. | Les listes ne servent pas de source. |
| Le tableur officiel de l'Arcep a 78 lignes : identifiant, intitulé, priorité, difficulté, cible, synthèse du moyen de test, exemple de texte de déclaration. Ses 78 intitulés sont identiques à ceux des fiches, espaces normalisés. Ses priorités sont celles des listes, avec 4.13 correctement numéroté. Ses pondérations totalisent 100,25 (30 × 1,5 + 29 × 1,25 + 19 × 1). | Source des priorités et des difficultés. |
| Les cibles du tableur et des fiches diffèrent sur trois critères : 2.5 (« ne propose d’interface » dans le tableur, « ne propose pas d’interface » dans la fiche), 4.1 (« Applicables à tous les services » dans la fiche) et 5.4 (« ne propose pas de vidéos » dans le tableur, « ne repose pas de vidéos » dans la fiche). | Le PDF fait foi. Les trois écarts sont connus et contrôlés (D7). |
| La page HTML de l'Arcep reprend les fiches complètes, avec de petits écarts : titre de 5.5 sans tiret, « Moyens de test et de contrôle » en 9.7, « Applicables à tous les services » en 4.1. | Non utilisée (D1). |
| Les 78 fiches du PDF ont les sections « OBJECTIF », « MISE EN ŒUVRE » et « MOYEN DE TEST OU DE CONTRÔLE ». Huit ont en plus « POUR ALLER PLUS LOIN ». L'introduction de chaque famille suit la dernière fiche de la famille précédente. | Le découpage mécanique est fiable. |
| La note 7 (p. 7) liste 55 critères : « Certains critères appellent spécifiquement à renseigner des éléments dans la déclaration d’écoconception ». Dans leur « Mise en œuvre » ou leur « Moyen de test », 54 d'entre eux mentionnent la déclaration ; l'exception est 3.5. Aucun autre critère ne la mentionne. | Au moins 55 critères sur 78 demandent un texte écrit par l'équipe. La note 7 sert de contrôle du découpage (D7). |
| La page 8 précise : « Les conditions pour déclarer un critère « Validé » ou non-applicable, ci-après « N/A », sont décrites dans les parties « Mise en œuvre » et « Moyen de test ou de contrôle » des fiches pratiques de chacun des critères ». | ADR-000 D2 ne retenait que la seconde section. Corrigé en D4. |

Vocabulaire. Deux notions portent le mot « déclaration » et ne doivent pas être confondues :

| Terme | Sens |
|---|---|
| Réponse déclarée | Une entrée de `ecoconception.yaml`. Sa provenance est `declaration` (ADR-000 D3). |
| Élément à publier | Ce qu'une fiche demande d'écrire dans la déclaration d'écoconception publiée, par exemple « Documenter les protocoles utilisés dans la déclaration d’écoconception. » |

## Décisions

### D1 — Sources : le PDF pour le texte, le tableur pour les métadonnées

**Décision.**

| Source | Ce qu'on en tire | Statut |
|---|---|---|
| PDF officiel | Intitulé, cible, métiers concernés, Objectif, Mise en œuvre, Moyen de test ou de contrôle, Pour aller plus loin, pages, note 7 | Fait foi |
| Tableur officiel (`.xlsx`) | Priorité, difficulté | Fait foi pour ces deux champs. Ses intitulés et ses cibles servent de contrôle. |
| Listes par priorité (PDF p. 9 à 13) | Rien | Contrôlées ; écarts documentés |
| Page HTML de l'Arcep, data.gouv.fr | Rien | — |

- Les deux fichiers sont versés dans `docs/rgesn/` avec leur URL, leur date de téléchargement et leur sha256 (`docs/rgesn/README.md`). Ils ne sont jamais modifiés.
- La pondération n'est pas saisie. Elle se déduit de la priorité : 1,5, 1,25 ou 1 (PDF p. 8).

**Pourquoi.** Le PDF est la référence désignée et le seul document complet. Le tableur vient du même auteur, a été publié le même mois, et c'est le seul qui donne la priorité en texte avec la bonne numérotation.

**Écarté.**
- La page HTML comme source de la structure (approche B) : il faudrait deux extracteurs, la page peut changer, et son texte s'écarte du PDF.
- Les listes par priorité comme source des priorités : 4.13 y est numéroté 4.3.
- data.gouv.fr : il n'a que la v1, et son lien est mort.

### D2 — Extraction : un script de développement qui ne fait que retirer

**Décision.**
- Un script de développement en TypeScript (ADR-000 D16) produit `docs/rgesn/rgesn-2024.json` à partir des deux fichiers. Le fichier produit est versionné. L'outil livré ne lit jamais ni le PDF ni le tableur.
- Le PDF est lu avec `pdftotext -layout` (poppler). La version de poppler est enregistrée dans le fichier produit. Le tableur est lu directement dans son XML.
- Le script refuse de tourner si l'empreinte d'une source diffère de celle de `docs/rgesn/README.md`.
- Seules les transformations suivantes sont autorisées :

| Transformation | Exemple |
|---|---|
| Retirer les pieds de page et les sauts de page | « Page 93 sur 131 » |
| Retirer les libellés des pictogrammes | « Niveau de difficulté : », « Niveau de priorité : » |
| Sortir de la fiche l'introduction de famille qui la suit, et la ranger avec sa famille | « 7 Backend » et son paragraphe, à la fin de 6.7 |
| Recoller les lignes d'un même paragraphe ou d'un même élément de liste, avec une espace ; sans espace après un trait d'union collé à un mot en fin de ligne | « vis- » / « à-vis » donne « vis-à-vis ». Trois lignes des fiches finissent par « - » : deux vrais traits d'union (p. 62 et 126), et un tiret séparateur précédé d'une espace (fiche 7.4, p. 106), après lequel l'espace est gardée. |
| Réduire toute suite de blancs, espaces insécables comprises, à une espace ; normaliser en NFC | — |
| Garder les puces comme éléments de liste | « • », « - » |

- Le texte n'est jamais corrigé, même fautif : « Pour être valider ce critère » (6.4) et « SSLProtocol al » (3.3) restent tels quels.
- Les tableaux insérés dans les fiches, par exemple en 5.1 et 5.2, sont gardés ligne par ligne. On ne peut pas les citer (D4).

**Pourquoi.**
- Un fichier produit et versionné se relit en PR. Il retire aussi poppler des dépendances de l'outil.
- Comme on ne fait que retirer, une citation trouvée dans le texte extrait se trouve aussi dans le PDF, aux blancs près.

**Compromis.** Une autre version de poppler peut découper les lignes autrement. La règle 8 de D7 est écrite pour le tolérer : elle ne tient compte ni des blancs ni du découpage en blocs. Elle passe avec poppler 24.02.0, celui de la CI (première exécution, le 2026-12-02, PR 1). Son inclusion seule a aussi été essayée avec la version 22.12.0. On ne régénère le fichier qu'avec la version de poppler qu'il enregistre.

**Écarté.**
- Extraire à la volée dans l'outil : dépendance système lourde, et un résultat qui varierait selon l'environnement.
- pdf.js : il renvoie des fragments positionnés, et il faudrait reconstruire lignes et colonnes.
- La saisie manuelle : on ne pourrait pas la revérifier.

### D3 — Structure d'un critère

**Décision.** Pour chaque critère, `docs/rgesn/rgesn-2024.json` contient :

| Champ | Contenu | Source |
|---|---|---|
| `id` | Numéro officiel, en chaîne (`"6.3"`) | fiche |
| `famille` | Numéro de la famille | fiche |
| `intitule` | La question, mot pour mot | fiche |
| `priorite` | `Prioritaire`, `Recommandé` ou `Modéré` | tableur |
| `difficulte` | `Faible`, `Moyen` ou `Fort` | tableur |
| `cible` | Texte de la cible, mot pour mot | fiche |
| `applicable_a_tous` | Vrai si la cible commence par « Applicable » | dérivé |
| `metiers` | Liste des métiers concernés | fiche |
| `sections` | `objectif`, `mise_en_oeuvre`, `moyen_de_test`, `pour_aller_plus_loin` : chacune est une liste de blocs `paragraphe`, `liste` ou `tableau` | fiche |
| `note_7` | Vrai si le critère figure dans la note 7 (p. 7) | PDF |
| `pages` | Première et dernière page de la fiche | PDF |

- Le fichier porte aussi les familles (numéro, intitulé, introduction), les empreintes des sources et la version de poppler. Les écarts connus entre les sources ne sont pas produits par le script : ils sont écrits à la main (D7).
- La clé d'identité d'un critère est `("rgesn@2024", id)` (ADR-000 D2, ADR-000 D19).
- La pondération se calcule ; elle n'est pas stockée.
- `applicable_a_tous` est vrai pour 18 critères : 1.1 à 1.6, 1.8, 1.9, 2.1, 2.2, 2.3, 2.6, 2.7, 4.1, 4.5, 4.6, 4.7 et 9.1. Tester le préfixe « Applicable » couvre la faute de la fiche 4.1.

**Pourquoi.** Le texte complet des sections a trois usages : les citations des exigences (D4), les remédiations tirées de « Mise en œuvre » (sujet 5), la déclaration générée (sujet 7).

### D4 — Exigences : découpage, citation, identifiant

**Décision.**
- Une exigence est une condition nécessaire à la validation d'un critère. Elle vient de « Mise en œuvre » ou de « Moyen de test ou de contrôle » (PDF p. 8). Cela modifie ADR-000 D2.
- Le découpage s'écrit à la main dans `docs/rgesn-mapping.json` (ADR-000 D21) et se relit en PR. Il porte `rgesn`, `mapping_rev`, les exigences par critère, la liste `retires` et la liste `a_decouper`.
- **Découpage progressif.** `a_decouper` liste les critères pas encore découpés. Le moteur les traite comme `non_evalue`, donc comme applicables non validés (ADR-000 D4). Les contrôles de complétude (D7, règles 10 et 11) les ignorent. La liste doit être vide pour la version 1.0.0.
- Une exigence porte :

| Champ | Contenu |
|---|---|
| `id` | `<critère>/<nom>`, en kebab-case français : `6.3/compression-texte` |
| `citations` | Au moins une paire (section, extrait exact) qui fonde la condition |
| `portee` | Paires (section, extrait exact) qui restreignent ce qui est jugé sans être une condition. La section peut être l'intitulé. |
| `nature` | La preuve que le texte appelle : `mesure`, `configuration` ou `declaration`. Au besoin, par profil (2.4). |
| `profils` | Profils requis pour couvrir l'exigence (ADR-001 D4, étape 1). Facultatif ; par défaut, le profil de référence. Les noms sont fixés au sujet 3. |
| `maille` | `service` ou `etape` (ADR-001 D4) |
| `publication` | Vrai si l'exigence demande un élément à publier |
| `seuils` | Paramètres chiffrés, avec leur nature (D5) |
| `checks` | Checks qui la vérifient (`id@n`). Vide si aucun check n'existe dans la version courante. |

- **Règle de découpage.** Chaque phrase des deux sections est classée ainsi :

| Phrase | Traitement | Exemple |
|---|---|---|
| Dans « Moyen de test ou de contrôle », une condition de validation ou une vérification : « Le critère est validé si », « Pour valider », « Vérifier que », « s’assurer que », « doit », « devrait », ou un impératif qui demande un élément à publier | Condition | 6.3 : « Le critère est validé si les requêtes du service numérique utilisent un mécanisme de compression des données au niveau du frontend. » ; 3.3 : « Documenter les protocoles utilisés dans la déclaration d’écoconception. » |
| Dans « Mise en œuvre », une phrase qui restreint ce qui est jugé | Portée | 6.3 : « Ce critère s’applique uniquement aux fichiers texte (HTML, CSS, JavaScript par exemple). » |
| Dans « Mise en œuvre », une phrase qui précise comment vérifier une condition du moyen de test | Citation complémentaire de cette condition | 3.3 : « définir une stratégie de test IPv6 incluant des tests depuis un équipement où la connectivité IPv4 est désactivée » |
| Dans « Mise en œuvre », une obligation (« doit », « doivent », « devra », « Il faut ») que le moyen de test ne couvre pas | Condition | À recenser au découpage |
| Tout le reste : moyens (« Mettre en place », « Veiller à »), recommandations (« Favoriser », « Privilégier », « peut »), exemples (« par exemple ») | Guidage, repris dans la remédiation, jamais une condition | 6.3 : « Mettre en place la compression, minification (réduction la taille du code) des fichiers de scripts. » |

  Avec cette règle, 6.3 n'a qu'une exigence : la minification relève du guidage, et « Il faudra faire appel à des mécanismes de compression de flux » est déjà couvert par le moyen de test.
- **Citation.** Un extrait est une sous-chaîne exacte de la section citée, après la normalisation de D2. Un test le vérifie (D7). Un tableau ne se cite pas.
- **Identifiant.** Il est stable et ne change pas quand on corrige une citation. Un identifiant retiré va dans `retires` et n'est jamais réutilisé. Toute modification du découpage incrémente `mapping_rev` (ADR-000 D19).
- **Granularité.** Une exigence correspond à une condition qu'on peut juger seule. Des conditions cumulatives font autant d'exigences. Des conditions alternatives (« au moins l’une de ces conditions », 4.8) font une seule exigence, dont le check évalue l'alternative.
- **Nature.** Elle se lit dans le texte :
  - `mesure` si une observation de l'application suffit à trancher ;
  - `configuration` si la lecture du repo suffit ;
  - `declaration` sinon.

  Un élément à publier est toujours de nature `declaration`.
- **Niveau atteignable** (ADR-001 D4, règle 4). Il n'est pas saisi : il se déduit des checks de l'exigence. C'est la provenance la plus forte parmi ses checks, ou `declaration` si elle n'en a aucun. Exemple : 4.1 est de nature `mesure` (« Vérifier que le service n’inclut pas de lecture automatique de contenu par défaut »), mais n'a pas de check en V1. Une réponse déclarée peut donc l'établir. Quand un check 4.1 arrivera, le niveau montera à `mesure` avec la nouvelle `mapping_rev`. Les verdicts qui changent alors sont signalés sans bloquer (ADR-000 D15).

**Exemple 1.** Le critère 3.3 (PDF p. 53–54) a cinq exigences, et non les quatre d'ADR-000 D2.

| Exigence | Citations | Nature | Publication |
|---|---|---|---|
| `3.3/ipv6` | Moyen de test : « En IPv6 et ne font appel à aucun service tiers IPv4-only. » Mise en œuvre : « définir une stratégie de test IPv6 incluant des tests depuis un équipement où la connectivité IPv4 est désactivée » | mesure | non |
| `3.3/https` | « En HTTPS et non en HTTP. » | mesure | non |
| `3.3/tls-1-3` | « Que la dernière version de TLS (au moment de la rédaction de ce référentiel : TLS v1.3) est bien supportée. » | mesure | non |
| `3.3/adequation-protocoles` | « De l’adéquation du protocole utilisé par rapport au contenu transféré en tenant compte de son empreinte environnementale » | declaration | non |
| `3.3/protocoles-documentes` | « Documenter les protocoles utilisés dans la déclaration d’écoconception. » | declaration | oui |

Pour `3.3/ipv6`, la fiche demande que les composants « fonctionnent bien » en IPv6. Un enregistrement AAAA ne le prouve pas. Le check :
- établit `non_conforme` si un hôte du service ou d'un tiers n'a pas d'enregistrement AAAA ;
- établit `conforme` si les parcours critiques ont été exécutés avec un profil sans connectivité IPv4 ;
- dans les autres cas, propose `conforme`, et un humain confirme (ADR-001 D5).

**Exemple 2.** Le critère 6.3 a une seule exigence et ne figure pas dans la note 7.

```json
{
  "id": "6.3/compression-texte",
  "citations": [
    { "section": "moyen_de_test", "texte": "Le critère est validé si les requêtes du service numérique utilisent un mécanisme de compression des données au niveau du frontend." }
  ],
  "portee": [
    { "section": "intitule", "texte": "dont il a le contrôle" },
    { "section": "mise_en_oeuvre", "texte": "Ce critère s’applique uniquement aux fichiers texte (HTML, CSS, JavaScript par exemple)." }
  ],
  "nature": "mesure",
  "maille": "etape",
  "publication": false,
  "seuils": [],
  "checks": ["compression-texte@1"]
}
```

**Compromis.** Découper 78 critères à la main est long, et le jugement du rédacteur y entre. La relecture en PR, les citations obligatoires et le contrôle par la note 7 (D7) encadrent ce jugement sans le supprimer.

**Écarté.**
- Des exigences tirées du seul « Moyen de test » : la portée de 6.3 et la condition IPv6 du 3.3 seraient perdues.
- Une exigence sans citation : on ne pourrait plus remonter du verdict au texte.
- Des identifiants numérotés (`3.3/1`) : un nouveau découpage les décalerait.
- Un niveau atteignable saisi d'après le texte : 4.1, observable mais sans check en V1, ne quitterait jamais `non_evalue`. Comme il est applicable à tous et ne peut pas être `na`, la couverture d'évaluation n'atteindrait jamais 100 %, et la déclaration ne publierait jamais de score (ADR-000 D5).

### D5 — Seuils : cités, déclarés ou interprétés

**Décision.** Tout seuil numérique d'un check vient du mapping, jamais du code. Un seuil a l'une de trois natures :

| Nature | Origine de la valeur | Exemples | Qui peut la changer |
|---|---|---|---|
| `cite` | La fiche donne la valeur. | 5.1 : « plus de 75 % des images matricielles utilisées pour le service numérique sont dans un format efficace ». 4.8 : « Le nombre de polices téléchargées est limité à deux (avec au maximum quatre variantes au total) », « La taille des polices téléchargées ne dépasse pas 400 Ko par page ou « unité d’affichage ». » | Personne. Une autre valeur, ce n'est plus le RGESN. |
| `declare` | La fiche demande au service de fixer sa propre limite. La valeur vient de `ecoconception.yaml`. | 6.1 : « Le poids maximum par écran défini et proportionné, et respecter cette limite » ; « Le nombre de requêtes maximum par écran défini » | L'équipe, dans le yaml |
| `interprete` | La fiche emploie un mot non chiffré, et rgesn-audit fixe une valeur. | 6.4 : « significativement supérieure à celle du contexte d’affichage ». 6.5 : « il ne doit pas y avoir de ressources chargées inutilement ». | Une nouvelle `mapping_rev` seulement |

- Un seuil `cite` porte sa citation, vérifiée comme les autres (D7).
- La valeur d'un seuil `declare` est lue par le moteur dans la réponse déclarée, puis passée au check comme paramètre. Le check ne lit que des preuves de mesure, et sa provenance reste `mesure` : un check ne lit qu'une provenance (ADR-001 D4). Le constat cite la réponse qui a fixé le seuil. Sans réponse, le check ne tourne pas et l'exigence reste `non_evalue`.
- Un seuil `interprete` porte sa justification. Le rapport et la déclaration générée signalent tout verdict qui en dépend, avec la valeur retenue.

**Pourquoi.** Sans cette distinction, un réglage de rgesn-audit passerait pour une exigence du RGESN dans une déclaration publique (PDF p. 2).

**Le mot « majoritairement ».** ADR-000 renvoyait ici le seuil de trois critères. Un seul en demande un :
- 2.9 (« Le critère est validé si la majorité des composants d’interfaces utilisés par le service sont estimés performants écologiquement ») et 4.5 (« Le critère est validé si le service favorise le recours à des composants fonctionnels natifs lorsque cela est possible. ») relèvent du jugement humain, au niveau `declaration`. Aucun seuil chiffré n'est nécessaire.
- Pour 6.4, l'intitulé dit « majoritairement », mais le moyen de test classe chaque image : « Pour être valider ce critère, les images du service numérique doivent entrer dans une des trois catégories suivantes ». Le moyen de test l'emporte (PDF p. 8) : chaque image est jugée. Le seuil à fixer porte sur « significativement supérieure » (Mise en œuvre), pas sur « majoritairement ».

**Le mot « inutilement » (6.5).** Le moyen de test parle de ressources : « il ne doit pas y avoir de ressources chargées inutilement ». rgesn-audit juge donc chaque ressource en entier, étape par étape :
- Une ressource est chargée inutilement si rien n'en sert dans l'étape : un script dont aucun code ne s'exécute, une image qui n'entre jamais dans la fenêtre. Exemples : le code d'une autre page chargé par avance, une image de bas de page chargée alors que le parcours ne défile pas jusqu'à elle.
- Une ressource qui sert dans une autre étape reste concernée (ADR-000 D9).
- Du code inutilisé à l'intérieur d'une ressource qui sert ne rend pas le critère non conforme. Sa part en octets reste un indicateur en tête du rapport (ADR-000 D13).

Cette lecture est un seuil `interprete` : le rapport et la déclaration signalent les verdicts 6.5 qui en dépendent.

**Pourquoi.** Lu à l'octet, le critère rendrait non conforme presque toute application monopage, quelle que soit sa conception, alors qu'il pèse 1,25.

**Compromis.** Un bundle chargé d'office, dont le code de démarrage s'exécute, n'est pas signalé par 6.5, même s'il contient surtout le code d'autres pages. Seul l'indicateur le montre.

### D6 — Checks de la V1

**Décision.** La V1 retient les checks dont toutes les preuves viennent des types de preuve de la V1 (ADR-001 D3). Le découpage ci-dessous est indicatif ; il est fixé dans le mapping.

| Critère | Exigences vérifiées par un check de la V1 | Exigences laissées aux réponses déclarées | Types lus | Seuils |
|---|---|---|---|---|
| 3.3 | `ipv6` (D4), `https`, `tls-1-3` | `adequation-protocoles`, `protocoles-documentes` | `hote.dns`, `hote.tls`, `reseau.requete` | — |
| 4.8 | nombre et variantes des polices, ou leur poids | — | `reseau.requete` | cités |
| 5.1 | format des images matricielles | — | `image.analyse` | cité |
| 5.2 | qualité et poids des images | politique de qualité (à publier) | `image.analyse` | interprété |
| 6.1 | respect des limites par étape | limites définies et proportionnées (à publier) | `etape.metriques` | déclarés (D5) |
| 6.2 | contenus servis depuis le cache lors d'un nouvel accès (« accéder à plusieurs reprises au service et vérifier si les contenus sont récupérés à partir du cache plutôt que du serveur ») | stratégie de cache (à publier) | `reseau.requete` | — |
| 6.3 | `compression-texte` | — | `reseau.requete` | — |
| 6.4 | dimensions des images | redimensionnement côté serveur des images ajoutées par un contributeur | `image.rendu` | interprété |
| 6.5 | ressources dont rien ne sert dans l'étape (D5) | — | `script.couverture`, `reseau.requete`, `image.rendu` | interprété |
| 6.7 | HTTP/2 ou HTTP/3 ; un seul nom de domaine pour les ressources statiques hors tiers (« conditions cumulatives ») | — | `reseau.requete` | — |

- Sur ces dix critères, selon la règle de découpage de D4, cinq peuvent être validés par la mesure seule : 4.8, 5.1, 6.3, 6.5 et 6.7. Les cinq autres figurent dans la note 7 ou ont une exigence qu'aucune mesure ne tranche.
- Le décompte complet se calcule à partir du mapping et du registre des checks (D7). Pour chaque exigence, il croise sa nature et son outillage : un check qui peut établir `conforme`, un check qui ne peut que le proposer, ou aucun check. Il n'est pas figé dans cet ADR.

**Pourquoi.** Ajouter 3.3, 4.8, 6.1 et 6.7 aux six checks d'ADR-000 D10 ne demande aucun nouveau collecteur. 4.8 et 6.7 ont des seuils cités, et 6.1 compare la mesure à une valeur déclarée.

**Écarté pour la V1.**
- 2.4, alors que `navigateur.execution` est un type de la V1 (ADR-001 D3) : ADR-000 D20 range la matrice d'anciens navigateurs en V2, tandis qu'ADR-000 D11, ADR-001 D2 et ADR-001 D5 supposent qu'on exécute d'anciens navigateurs. Cet ADR tranche pour la V2, sur un critère prioritaire.
- 4.1 : détecter la lecture automatique demande un nouveau type de preuve sur l'état des médias.

### D7 — Contrôles automatiques

**Décision.** Les contrôles ont lieu à deux moments.

**À l'extraction.** L'empreinte des sources est figée : leurs propriétés se vérifient donc une fois, quand le script tourne. Il échoue si l'une de ces conditions n'est pas remplie :

1. Les empreintes du PDF et du tableur sont celles de `docs/rgesn/README.md`.
2. Les fiches et le tableur ont le même ensemble de 78 identifiants.
3. Les 78 intitulés sont identiques entre fiches et tableur, espaces normalisés.
4. Les écarts de cibles entre fiches et tableur, et de priorités entre tableur et listes p. 9 à 13, sont exactement ceux de `docs/rgesn/ecarts-connus.json`. Ce fichier est écrit à la main. Il contient aujourd'hui 2.5, 4.1 et 5.4 pour les cibles, et 4.3 / 4.13 pour les priorités. Un nouvel écart, ou un écart connu qui disparaît, fait échouer.
5. Les effectifs sont 30, 29 et 19, et le total des pondérations est 100,25.
6. `applicable_a_tous` est vrai pour exactement 18 critères.

**Dans la CI de rgesn-audit, à chaque PR :**

7. Le script relit le tableur et les empreintes, sans poppler. La priorité et la difficulté de chaque critère de `rgesn-2024.json` sont celles du tableur. Les règles 1, 2, 3, 5 et 6 sont rejouées sur le fichier produit, qui doit enregistrer les empreintes réelles des sources. `famille` découle de l'identifiant, et `applicable_a_tous` de la cible. Le nombre de blocs de chaque type, d'éléments de liste, de lignes de tableau et de métiers est celui de l'extraction de référence : le découpage en blocs varie d'un poppler à l'autre, on le compte donc sur le fichier au lieu de le ré-extraire. Une retouche des priorités changerait les pondérations du score : elle ne doit pas passer.
8. Le script ré-extrait le PDF avec le poppler de la CI, et compare chaque fiche et chaque page de famille au fichier produit, de deux façons :
   - **Inclusion.** Chaque bloc de `rgesn-2024.json` se retrouve dans le texte normalisé de sa fiche. Elle détecte un texte modifié ou ajouté. Elle passe avec les versions 22.12.0 (Debian 12) et 24.02.0 (Ubuntu 24.04, celle de la CI), essayées le 2026-12-02.
   - **Comparaison dans l'ordre.** Sans les blancs ni les puces, le texte de la fiche est exactement la suite des textes du fichier produit. Elle détecte un texte retiré, déplacé ou répété. Elle passe avec poppler 26.10.0 et avec la version 24.02.0 de la CI (première exécution, le 2026-12-02, PR 1). Elle n'a pas été essayée avec la version 22.12.0.

   Les critères et les familles du fichier sont ceux du PDF, dans le même ordre. `pages` et `note_7` sont ceux du PDF, et la règle 4 est rejouée. Poppler doit être présent dans la CI de rgesn-audit, pas dans l'outil livré.
9. Chaque citation, de condition, de portée ou de seuil, se trouve mot pour mot dans la section qu'elle désigne.
10. Chaque critère hors `a_decouper` a au moins une exigence, et chaque exigence au moins une citation de condition.
11. Chaque critère de la note 7 hors `a_decouper` a au moins une exigence avec `publication` à vrai, sauf 3.5 (Points ouverts).
12. Les identifiants d'exigence sont uniques, et aucun ne figure dans `retires`.
13. Chaque check cité par le mapping existe dans le registre des checks, et chaque check du registre vise au moins une exigence.

**Registre des checks.** C'est un module TypeScript de l'outil, pas une donnée du mapping. Chaque check y déclare :
- son identifiant et sa version (`id@n`) ;
- sa provenance ;
- les types qu'il lit pour conclure, et ceux qu'il lit pour la remédiation ;
- ses codes de motif (ADR-001, Conséquences) ;
- s'il peut établir `conforme` ou seulement le proposer.

Le registre est vide tant qu'aucun check n'existe. La commande de contrôle publie le décompte de D6.

**Pourquoi.**
- Appliquée à la main le 2026-12-01, la règle 4 a fait apparaître les écarts de cibles et de priorités listés dans le contexte.
- La liste des écarts connus est écrite à la main. Si le script la produisait lui-même, la règle 4 ne vérifierait rien.
- Les règles 7 et 8 protègent le fichier produit. La CI ne lance jamais l'extraction : les règles 1 à 6 y sont donc rejouées sur le fichier produit. Sans cela, un texte retiré ou une métadonnée retouchée à la main passerait avec un poppler autre que celui de référence, puisque le test de régénération est alors ignoré.
- Les règles 9 à 11 rendent vérifiables la fidélité et la traçabilité du découpage.

### D8 — Modifications d'ADR-000 et d'ADR-001

| Où | Avant | Après |
|---|---|---|
| ADR-000 D2, source des données | Fiches du PDF, recoupées avec data.gouv.fr | PDF et tableur de l'Arcep (D1) |
| ADR-000 D2, origine des exigences | « Moyen de test ou de contrôle » | « Mise en œuvre » et « Moyen de test ou de contrôle » (D4) |
| ADR-000 D2, tableau du 3.3 | Quatre exigences | Cinq exigences (D4, exemple 1) |
| ADR-000 D9, critère 6.5 | « Du code chargé mais inutilisé dans une étape est donc concerné, même s'il sert ailleurs. » | Une ressource est jugée en entier : elle est concernée si rien n'en sert dans l'étape, même si elle sert ailleurs. Le code inutilisé d'une ressource qui sert devient un indicateur (D5). La remédiation reste le chargement différé. |
| ADR-000, Points ouverts, numérotation 4.3 / 4.13 | Construire à partir des fiches | Les fiches donnent le texte et le tableur la priorité ; les deux numérotent 4.13 (D1). Point clos. |
| ADR-000, Conséquences, sujet 2 | Seuils derrière « majoritairement » (2.9, 4.5, 6.4) | Un seul seuil, celui de 6.4, qui porte sur « significativement » (D5) |
| ADR-001 D4, exemple du 3.3 | AAAA sur tous les hôtes : `evalue` / `conforme` (mesure) | AAAA sur tous les hôtes, sans parcours sans connectivité IPv4 : proposition `conforme`, donc `a_confirmer`. Une absence d'AAAA établit toujours `non_conforme`. |
| ADR-001 D4, « niveau de preuve atteignable » fourni par le mapping | Non défini | Déduit des checks de l'exigence, `declaration` si elle n'en a aucun (D4). La règle 4 d'ADR-001 D4 est inchangée. |

## Conséquences

| Sujet | Ce que cet ADR impose |
|---|---|
| 3. Collecte runtime | Un profil sans connectivité IPv4 pour `3.3/ipv6`. Une session chaude pour 6.2. Les noms de famille des polices pour 4.8. La visibilité de chaque image dans la fenêtre, pour 6.5. Les noms de ces profils, que le champ `profils` du mapping reprend. |
| 5. Moteur et remédiation | Les seuils sont lus dans le mapping, et les seuils `declare` sont résolus par le moteur (D5). Le niveau atteignable se déduit du registre des checks (D4, D7). Les remédiations s'appuient sur les citations de « Mise en œuvre ». |
| 6. `ecoconception.yaml` | Les réponses sont rattachées à un identifiant d'exigence. Les valeurs des seuils `declare` (6.1) y vivent. |
| 7. Sorties et gate | Le rapport et la déclaration signalent tout verdict qui dépend d'un seuil `interprete`. La déclaration rassemble les éléments à publier. |
| 8. Packaging | `poppler-utils` dans la CI de rgesn-audit, pour la règle 8 de D7. |
| 9. Plan d'implémentation | D'abord l'extraction et ses contrôles. Ensuite une tranche verticale, du mapping au rapport, sur 6.3, 3.3, 6.2 et 1.3. Les sujets 3 à 8 s'écrivent à partir de ce qu'elle apprend. Les autres critères se découpent au fil de l'eau, en vidant `a_decouper`. |

## Points ouverts

| Point | Sujet | Orientation |
|---|---|---|
| Valeur de « significativement supérieure » (6.4) | 2, 5 | À fixer avant d'écrire le check 6.4. |
| Seuil de 5.2 | 2, 5 | La fiche ne chiffre rien. Proposition : le check ne fait que proposer, au-delà d'un gain de ré-encodage à fixer. |
| Forme de la valeur d'un seuil dans le mapping | 2, 5 | Un seuil y porte son nom, sa nature, et sa citation ou sa justification, mais aucun champ pour sa valeur : le contrôle du mapping refuse tout autre champ. À fixer au premier découpage qui a un seuil `cite` ou `interprete` (4.8, 5.1, 6.4, 6.5 ou 6.7). |
| IPv6 en CI | 3 | Les runners hébergés de GitHub Actions n'ont pas d'IPv6 (actions/runner-images#668, ouvert depuis 2020). Sans runner adapté, `3.3/ipv6` reste au mieux `a_confirmer`. |
| 3.5 figure dans la note 7, mais sa fiche ne mentionne pas la déclaration | 2 | Hors V1 (applications natives). À examiner au découpage. |
| 4.1 hors V1 | 2 | Premier candidat en 1.x : pondération 1,5, applicable à tous, lecture automatique observable. |
| Licence du texte de 2024 | 8 | Le jeu de données v1 de data.gouv.fr est sous Licence Ouverte 2.0. Le PDF de 2024 ne mentionne pas de licence. À vérifier avant de distribuer l'outil, qui embarque le texte, à d'autres entreprises. |

## Sources consultées

- RGESN 2024, PDF officiel, `docs/rgesn/referentiel_general_ecoconception_des_services_numeriques_version_2024.pdf` :
  - p. 2 : allégations environnementales
  - p. 7 : note 7
  - p. 8 : pondérations, conditions de validation et de N/A
  - p. 9 à 13 : listes par niveau de priorité
  - fiches 1.3 (p. 24), 2.4 (p. 40), 2.9 (p. 47), 3.3 (p. 53–54), 4.1 (p. 61), 4.5 (p. 67), 4.8 (p. 70), 5.1 (p. 79), 5.2 (p. 81), 6.1 (p. 93), 6.2 (p. 94), 6.3 (p. 95), 6.4 (p. 97), 6.5 (p. 98), 6.7 (p. 100)
- Tableur officiel de l'Arcep, `docs/rgesn/rgesn_2024_outil_declaration_ecoconception.xlsx` : https://www.arcep.fr/fileadmin/user_upload/nos-sujets/environnement/rgesn_2024_outil_declaration_ecoconception.xlsx
- Page RGESN de l'Arcep, version HTML des fiches : https://www.arcep.fr/demarches-et-services/professionnels/referentiel-general-ecoconception-services-numeriques.html
- Jeu de données RGESN sur data.gouv.fr : https://www.data.gouv.fr/datasets/referentiel-general-decoconception-de-services-numeriques/ (lien JSON v1 en 404 le 2026-12-01)
- actions/runner-images#668, IPv6 sur les runners hébergés : https://github.com/actions/runner-images/issues/668
