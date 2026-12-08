# Tri des 78 critères du RGESN : d'où vient la preuve

Ce document classe chaque critère du RGESN 2024 selon l'endroit où se trouve ce qui permet de le juger. Il répond à une question :
combien de critères `rgesn-audit` pourrait-il juger à partir de la seule adresse d'un site, et lesquels demandent autre chose ?

C'est une **lecture des fiches**, pas une preuve : aucun des contrôles envisagés ici n'a été écrit ni essayé, sauf ceux des quatre
critères déjà jugés par l'outil (1.3, 3.3, 6.2, 6.3).

## Les trois sources

- **La page** — ce qu'un navigateur voit en visitant le service déployé : requêtes et réponses, page affichée, comportement pendant
  un parcours, et ce qui se sonde de l'extérieur sur ses hôtes (DNS, TLS).
- **Le projet** — ce qui est entre les mains de l'équipe et invisible de l'extérieur : code source, dépendances, configuration des
  serveurs, bases de données, chaîne de livraison.
- **La déclaration** — ce que seule l'équipe peut dire ou produire : stratégie, mesures et revues faites, choix justifiés,
  engagements des fournisseurs et de l'hébergeur, contenu de la déclaration d'écoconception. Vérifier qu'un document existe ou dit
  quelque chose relève de la déclaration, même si ce document est public.

Pour chaque source, trois réponses : **oui** (le critère s'y décide), **en partie** (elle en couvre une part, ou permet seulement
d'établir un manquement), **non**.

Deux règles de lecture :

1. Quand la fiche demande d'écrire quelque chose dans la déclaration d'écoconception (55 critères), la page
   répond au mieux « en partie » : elle ne suffit jamais à conclure « conforme ». C'est déjà ce que fait l'outil pour le 3.3 et le 6.2.
2. « Jugeable sur la page » ne veut pas dire « jugeable par l'outil seul ». Certaines fiches donnent une règle nette (un seuil, un
   fait) ; d'autres demandent une appréciation (« pertinent », « proportionné », « clair ») : l'outil peut alors montrer ce qu'il a
   vu, et une personne tranche.

## En chiffres

| | Critères |
|---|---|
| Se décident entièrement sur la page | 13 |
| Se décident en partie sur la page | 28 |
| Rien d'utile à observer sur la page | 37 |

| Source où le critère se décide surtout | Critères |
|---|---|
| La page | 33 |
| La déclaration de l'équipe | 37 |
| Le projet (code, configuration) | 8 |

Le reste ne se trouve donc pas « dans le code » : pour 37 critères sur 78, c'est l'équipe qui doit répondre ou produire un
document ; la lecture du projet n'est la source principale que de 8 critères (3.2, 3.5, 3.6, 3.7, 7.1, 7.2, 7.4, 8.8).

### Entièrement sur la page (13)

Règle nette, jugeable à partir de la seule adresse (4) :

- **4.8** (modéré) — Le service numérique limite-t-il le nombre des polices de caractères téléchargées ?
- **5.1** (recommandé) — Le service numérique utilise-t-il un format de fichier adapté au contenu et au contexte de visualisation de chaque image ?
- **6.3** (modéré) — Le service numérique a-t-il mis en place des techniques de compression pour les ressources transférées dont il a le contrôle ?
- **6.7** (modéré) — Le service numérique héberge-t-il toutes les ressources statiques transférées dont il est l’émetteur sur un même domaine ?

Règle nette, mais il faut un scénario écrit pour le site (2) :

- **6.6** (modéré) — Le service numérique restreint-il l’usage des capteurs des terminaux utilisateurs au besoin du service ?
- **7.3** (modéré) — Le service numérique informe-t-il l’utilisateur d’un traitement en cours en arrière-plan ?

Visible sur la page, mais une personne tranche (7) :

- **1.9** (prioritaire) — Le service numérique a-t-il été conçu avec des technologies standard interopérables plutôt que des technologies spécifiques et fermées ?
- **4.2** (prioritaire) — Le service numérique affiche-t-il uniquement des contenus sans défilement infini ?
- **4.4** (recommandé) — Le service numérique permet-il à l’utilisateur de décider de l’activation d’un service tiers ?
- **4.10** (modéré) — Le service numérique informe-t-il l’utilisateur du format de saisie attendu, en évitant les requêtes serveur inutiles pour la soumission d’un formulaire ?
- **4.11** (modéré) — Le service numérique informe-t-il l’utilisateur, avant le transfert, des poids et formats de fichier attendus ?
- **4.14** (recommandé) — Le service numérique évite-t-il le recours à des procédés manipulatoires dans son interface utilisateur ?
- **6.5** (recommandé) — Le service numérique évite-t-il de déclencher le chargement de ressources et de contenus inutilisés pour chaque fonctionnalité ?

### En partie sur la page (28)

La page en montre une part, le reste vient de la déclaration ou du projet : 1.6, 2.2, 2.3, 2.4, 2.5, 2.9, 2.10, 3.3, 4.1, 4.3, 4.5, 4.6, 4.7, 4.9, 4.12, 4.13, 4.15, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 6.1, 6.2, 6.4, 7.1, 8.6.

### Rien sur la page (37)

1.1, 1.2, 1.3, 1.4, 1.5, 1.7, 1.8, 1.10, 2.1, 2.6, 2.7, 2.8, 3.1, 3.2, 3.4, 3.5, 3.6, 3.7, 5.8, 7.2, 7.4, 8.1, 8.2, 8.3, 8.4, 8.5, 8.7, 8.8, 8.9, 8.10, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7.

## Ce que l'outil pourrait juger, par ordre d'effort

Aujourd'hui l'outil relève les requêtes de chaque étape (hôte, protocole, type de ressource, type de contenu, poids, cache,
compression) et sonde les hôtes (DNS, TLS). Il ne lit pas encore la page affichée.

1. **Déjà jugés** (4) : 1.3, 3.3, 6.2, 6.3. Seul le 6.3 se décide entièrement sur la page ; le 3.3 et le 6.2 pour leur
   part mesurable ; le 1.3 repose uniquement sur la déclaration.
2. **Avec les requêtes déjà relevées, sans rien collecter de plus** (4) : 4.8, 5.1, 6.1, 6.7. Le 6.1 a besoin en plus d'une
   réponse de l'équipe : les limites de poids et de requêtes par écran qu'elle s'est fixées. Pour le 4.8, les requêtes suffisent
   tant que la page charge deux fichiers de police au plus, ou moins de 400 Ko de polices ; au-delà, distinguer police et variante demande de lire les
   feuilles de style.
3. **En lisant la page affichée** (1) : 4.1.
4. **En lisant le contenu des fichiers audio et vidéo**, que l'outil ne conserve pas (2) : 5.4, 5.6.
5. **En rejouant la visite dans d'autres conditions** — autre taille d'écran, débit réduit, autre navigateur (4) : 2.3, 2.4, 2.5, 6.4.
6. **Avec un scénario écrit pour le site** — formulaire, compte, lecteur vidéo (4) : 4.9, 5.5, 6.6, 7.3.
7. **Avec une donnée extérieure** (1) : 8.6 — le lieu d'hébergement que l'équipe déclare, comparé à l'intensité
   carbone de l'électricité du pays.
8. **L'outil montre, une personne tranche** (22) : 1.6, 1.9, 2.2, 2.9, 2.10, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.10, 4.11, 4.12, 4.13, 4.14, 4.15, 5.2, 5.3, 5.7, 6.5, 7.1.

## Méthode et limites

- Les textes viennent de `docs/rgesn/rgesn-2024.json` ; les intitulés et les extraits de fiche sont recopiés tels quels, et chaque
  extrait a été vérifié mot pour mot contre la fiche.
- Deux lectures indépendantes des 78 fiches ont été faites avec la même grille, puis comparées : elles concordent sur 69 critères
  pour la colonne « page ». Les écarts ont été tranchés en relisant les fiches. Sur les 41 critères observables, 38 fiches ont été
  relues, dans leur seule rubrique « Moyen de test ou de contrôle » ; le 3.3, le 6.2 et le 6.3 s'appuient sur la correspondance
  déjà en place dans l'outil.
- La distinction entre « règle nette » et « une personne tranche », et ce qu'il faut pour observer, viennent d'une seule lecture :
  elles n'ont pas été recoupées.
- *à discuter* (25 critères) signale un critère où les deux lectures ont divergé ou hésité : 1.6, 1.9, 2.2, 2.4, 2.9, 2.10, 3.1, 3.6, 4.1, 4.3, 4.5, 4.6, 4.7, 4.9, 4.12, 4.13, 5.2, 5.3, 5.5, 5.6, 5.7, 6.4, 6.5, 7.1, 8.6.
- Pour les critères sans rien à observer, le classement repose sur l'accord des deux lectures ; neuf fiches seulement ont été relues.
- Le classement vaut pour un service web atteint par son adresse. Il ne dit rien des cas « non applicable », que chaque fiche
  définit et que l'outil ne sait pas tous reconnaître.

## Détail par famille

### 1. Stratégie

#### 1.1 — Le service numérique a-t-il été évalué favorablement en termes d’utilité en tenant compte de ses impacts environnementaux ?

- Page : **non** · Projet : **non** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : Rien à observer sur le site : le critère repose sur une étude d'utilité et d'impacts que l'équipe mène et rapporte dans la déclaration d'écoconception.
- Fiche : « Un service numérique valide ce critère s’il fait l’objet d’une étude visant à évaluer et justifier les impacts environnementaux et sociaux. »

#### 1.2 — Le service numérique a-t-il défini ses cibles utilisatrices, les besoins métiers et les attentes réelles des utilisateurs-cibles ?

- Page : **non** · Projet : **non** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : Le site ne montre pas la recherche utilisateur : il faut les documents de la phase de recherche et la déclaration qui décrit cibles et besoins.
- Fiche : « Donner accès à ces documents de référence de la phase de recherche : entretiens utilisateurs, étude UX, benchmark, personas, étude marketing, etc., permettant de définir précisément les utilisateurs-cibles. »

#### 1.3 — Le service numérique a-t-il au moins un référent identifié en écoconception numérique ?

- Page : **non** · Projet : **non** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : Le site ne dit rien d'un référent ; il faut un contact nommé ou générique dans la déclaration ou un autre document public, ce qui relève du déclaratif.
- Fiche : « Le critère est validé si un contact (nominal ou générique) est précisé dans la déclaration d’écoconception du service ou tout autre document public aisément accessible. »

#### 1.4 — Le service numérique réalise-t-il régulièrement des revues pour s’assurer du respect de sa démarche d’écoconception ?

- Page : **non** · Projet : **non** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : Les revues, audits de performance et tests de charge sont des pratiques de l'équipe ; seul leur compte rendu dans la déclaration permet de juger.
- Fiche : « Pour valider ce critère, il convient de mettre en œuvre une revue ou autoévaluation régulière appliquant ce référentiel et d’en rendre compte dans la déclaration d’écoconception du service. »

#### 1.5 — Le service numérique s’est-il fixé des objectifs en matière de réduction ou de limitation de ses propres impacts environnementaux ?

- Page : **non** · Projet : **non** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : Les indicateurs d'empreinte, leur méthode et les objectifs de réduction sont des documents de l'équipe ; rien ne s'observe en visitant le site.
- Fiche : « des objectifs de réduction d’impacts environnementaux sont fixés pour le service dans le cadre des indicateurs environnementaux suivis. »

#### 1.6 — Le service numérique collecte-t-il la donnée de façon responsable et raisonnée ?

- Page : **en partie** · Projet : **en partie** · Déclaration : **oui** · Se décide surtout sur : **la déclaration** · *à discuter*
- Sur la page : l'outil montre, une personne tranche ; il faut les requêtes (déjà relevées), la page affichée.
- Pourquoi : La visite montre traceurs, cookies et champs de formulaire et peut prouver un profilage sans consentement ; la justification de la collecte et la conservation lui échappent.
- Fiche : « Contrôler le type et la quantité de données collectées, traitées et stockées par le service. »

#### 1.7 — Le service numérique a-t-il recours à un niveau de chiffrement adapté à ses besoins ?

- Page : **non** · Projet : **en partie** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : Le TLS se voit, mais le test demande de justifier dans la déclaration le choix des mécanismes cryptographiques au regard des risques et de l'empreinte.
- Fiche : « Si le service repose sur des mécanismes de chiffrement, documenter dans la déclaration d’écoconception du service la pertinence du choix de mise en œuvre des mécanismes cryptographiques »

#### 1.8 — Le service numérique a-t-il mis en place des efforts d’open source ?

- Page : **non** · Projet : **en partie** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : Le critère se juge sur la publication du code sous licence libre ou sur la justification des choix dans la déclaration ; la visite du site n'apporte rien.
- Fiche : « Le critère est validé si le code du service est publié en licence libre ou si les choix et efforts effectués en la matière sont justifiés dans la déclaration d’écoconception du service numérique. »

#### 1.9 — Le service numérique a-t-il été conçu avec des technologies standard interopérables plutôt que des technologies spécifiques et fermées ?

- Page : **oui** · Projet : **en partie** · Déclaration : **non** · Se décide surtout sur : **la page** · *à discuter*
- Sur la page : l'outil montre, une personne tranche ; il faut d'autres conditions (écran, débit, navigateur).
- Pourquoi : Une visite sur plusieurs navigateurs et tailles d'écran montre si une même interface web standard sert partout ; la question de l'application native ne se pose pas pour un service atteint par son adresse.
- Fiche : « Vérifier que le service numérique est utilisable par une même interface sur l’ensemble des terminaux pertinents (par exemple : une Web App). »

#### 1.10 — Le service numérique repose-t-il sur des API documentées et ouvertes pour interagir avec le matériel ?

- Page : **non** · Projet : **en partie** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : Les API du périphérique et leur documentation libre se vérifient dans la documentation et le code du fournisseur, pas en visitant le service.
- Fiche : « Les API du périphérique doivent être documentées et d’usage libre, afin qu’un programme ou pilote alternatif puisse être créé pour prolonger la durée de vie de l’objet ou du périphérique. »

### 2. Spécifications

#### 2.1 — Le service numérique a-t-il défini la liste des profils de matériels que les utilisateurs vont pouvoir employer pour y accéder ?

- Page : **non** · Projet : **non** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : Le profil matériel minimum doit être établi et affiché dans la déclaration ; la visite du site ne le révèle pas.
- Fiche : « le profil minimum matériel est affiché dans la déclaration d’écoconception du service. »

#### 2.2 — Le service numérique est-il utilisable sur d’anciens modèles de terminaux ?

- Page : **en partie** · Projet : **non** · Déclaration : **en partie** · Se décide surtout sur : **la page** · *à discuter*
- Sur la page : l'outil montre, une personne tranche ; il faut d'autres conditions (écran, débit, navigateur), un scénario écrit pour le site.
- Pourquoi : Un navigateur peut brider le processeur et dérouler les fonctions critiques, mais ce n'est qu'une approximation d'un portable de dix ans ; l'équipement testé se déclare.
- Fiche : « les fonctionnalités critiques doivent fonctionner sur un PC portable »

#### 2.3 — Le service numérique est-il utilisable via une connexion bas débit ou hors connexion ?

- Page : **en partie** · Projet : **non** · Déclaration : **en partie** · Se décide surtout sur : **la page**
- Sur la page : règle nette, l'outil peut l'appliquer seul ; il faut d'autres conditions (écran, débit, navigateur).
- Pourquoi : Le bridage réseau à 3G ou 512 kbit/s, ou le mode hors ligne, se rejoue sur le site déployé ; le débit minimum doit en plus être présenté dans la déclaration.
- Fiche : « Le critère est validé si le service numérique est utilisable sans connexion au réseau ou avec une connexion bas débit. »

#### 2.4 — Le service numérique est-il utilisable sur d’anciennes versions de système d’exploitation et de navigateurs web ?

- Page : **en partie** · Projet : **en partie** · Déclaration : **en partie** · Se décide surtout sur : **la page** · *à discuter*
- Sur la page : règle nette, l'outil peut l'appliquer seul ; il faut d'autres conditions (écran, débit, navigateur).
- Pourquoi : Rejouer les fonctions critiques sur des navigateurs vieux de deux ans se fait de l'extérieur ; la liste des versions minimales doit en plus figurer dans la déclaration.
- Fiche : « fonctionnalités critiques fonctionnent sur les principaux navigateurs web dans une version datée d’au moins deux ans »

#### 2.5 — Le service numérique s’adapte-t-il à différents types de terminaux d’affichage ?

- Page : **en partie** · Projet : **non** · Déclaration : **en partie** · Se décide surtout sur : **la page**
- Sur la page : règle nette, l'outil peut l'appliquer seul ; il faut d'autres conditions (écran, débit, navigateur), la page affichée.
- Pourquoi : Tailles d'écran (mobile, tablette, 1 200 px) et menus au clavier ou au toucher se testent en visite ; les tests faits doivent en plus être documentés dans la déclaration.
- Fiche : « Tester les fonctionnalités critiques du service numérique sur différentes tailles d’affichage (ordinateur de bureau, tablette et mobile) »

#### 2.6 — Le service numérique a-t-il été conçu avec une revue de conception et une revue de code comprenant parmi ses objectifs la réduction des impacts environnementaux de chaque fonctionnalité ?

- Page : **non** · Projet : **en partie** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : Les revues de conception et de code sont un processus de l'équipe ; on les vérifie dans ses outils et sa déclaration, rien ne se voit sur le site.
- Fiche : « Une revue de code visant à minimiser le coût environnemental du service a été produite en aval de la conception pour les services reposant sur du code informatique. »

#### 2.7 — Le service numérique a-t-il prévu une stratégie de maintenance et de décommissionnement ?

- Page : **non** · Projet : **en partie** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : La stratégie de maintenance et de décommissionnement et l'inventaire des environnements sont internes ; la visite n'en montre rien.
- Fiche : « Le critère est validé si une stratégie de maintenance et de décommissionnement est définie pour le service »

#### 2.8 — Le service numérique impose-t-il à ses fournisseurs de garantir une démarche de réduction de leurs impacts environnementaux ?

- Page : **non** · Projet : **non** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : La prise en compte de l'environnement dans la politique d'achat se lit dans les contrats et la déclaration, pas sur le site.
- Fiche : « Le critère est validé si les caractéristiques environnementales des fournisseurs pour la conception du service numérique sont prises en compte dans la politique d’achat ou de partenariat du service »

#### 2.9 — Le service numérique a-t-il pris en compte les impacts environnementaux des composants d’interface prêts à l’emploi utilisés ?

- Page : **en partie** · Projet : **en partie** · Déclaration : **oui** · Se décide surtout sur : **la déclaration** · *à discuter*
- Sur la page : l'outil montre, une personne tranche ; il faut les requêtes (déjà relevées).
- Pourquoi : On mesure le poids et la compression des composants d'interface chargés, mais les mesures comparatives et le choix documenté viennent de l'équipe.
- Fiche : « prendre en compte ou effectuer, le cas échéant, des mesures comparatives entre les différents composants similaires et choisir ceux qui présentent les meilleures performances environnementales. »

#### 2.10 — Le service numérique a-t-il pris en compte les impacts environnementaux des services tiers utilisés lors de leur sélection ?

- Page : **en partie** · Projet : **non** · Déclaration : **oui** · Se décide surtout sur : **la déclaration** · *à discuter*
- Sur la page : l'outil montre, une personne tranche ; il faut les requêtes (déjà relevées).
- Pourquoi : La visite liste les services tiers appelés et teste sur eux certains critères d'interface ; leurs démarches (1.4, 1.5) et la liste commentée relèvent du déclaratif.
- Fiche : « Pour tous les services tiers fournis, validation des critères 1.4 et 1.5 »

### 3. Architecture

#### 3.1 — Le service numérique repose-t-il sur une architecture, des ressources ou des composants conçus pour réduire leurs propres impacts environnementaux ?

- Page : **non** · Projet : **en partie** · Déclaration : **oui** · Se décide surtout sur : **la déclaration** · *à discuter*
- Pourquoi : Le choix des frameworks et composants selon leur empreinte, comparé aux autres options, se documente dans la déclaration ; détecter un framework ne juge rien.
- Fiche : « Le critère est validé si le choix de frameworks et composants de l’architecture a été fait en prenant en compte leur empreinte environnementale et l’écoconception, et qu’il est documenté dans la déclaration »

#### 3.2 — Le service numérique fonctionne-t-il sur une architecture pouvant adapter la quantité de ressources utilisées à la consommation du service ?

- Page : **non** · Projet : **oui** · Déclaration : **en partie** · Se décide surtout sur : **le projet**
- Pourquoi : L'adaptation des ressources à la charge (auto-scaling, ratio alloué/consommé) se lit dans l'infrastructure et la supervision, invisibles de l'extérieur.
- Fiche : « Le service numérique fonctionne sur une architecture qui peut adapter les ressources allouées à la demande. »

#### 3.3 — Le service numérique est-il en mesure de supporter l’évolution technique des protocoles ?

- Page : **en partie** · Projet : **en partie** · Déclaration : **en partie** · Se décide surtout sur : **la page**
- Sur la page : règle nette, l'outil peut l'appliquer seul ; il faut les requêtes (déjà relevées).
- Pourquoi : IPv6, HTTPS et TLS 1.3 se sondent de l'extérieur sur les hôtes appelés ; les appels du serveur vers des tiers et l'adéquation des protocoles échappent à la visite.
- Fiche : « En IPv6 et ne font appel à aucun service tiers IPv4-only. »

#### 3.4 — Le service numérique garantit-il la mise à disposition de mises à jour correctives pendant toute la durée de vie prévue des équipements et des logiciels liés au service ?

- Page : **non** · Projet : **en partie** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : La durée de maintenance s'annonce dans la déclaration et la disponibilité des mises à jour se vérifie dans l'historique des versions, pas sur le site.
- Fiche : « indiquer la durée de maintenance du service dans la déclaration d’écoconception et vérifier que les mises à jour sont effectivement disponibles tout au long de la durée de vie des équipements associés. »

#### 3.5 — Le service numérique propose-t-il d’installer des mises à jour correctives indépendamment des mises à jour évolutives de façon transparente ?

- Page : **non** · Projet : **oui** · Déclaration : **en partie** · Se décide surtout sur : **le projet**
- Pourquoi : La séparation des mises à jour correctives et évolutives, le journal des modifications et les versions LTS relèvent du processus de livraison de l'équipe.
- Fiche : « Garantir, lorsque cela est possible, la possibilité d’installer de façon dissociée les mises à jour essentielles à la conformité et à la sécurité du service numérique »

#### 3.6 — Le service numérique propose-t-il les mises à jour incrémentielles, afin de ne pas remplacer tout le code à chaque mise à jour ?

- Page : **non** · Projet : **oui** · Déclaration : **non** · Se décide surtout sur : **le projet** · *à discuter*
- Pourquoi : La façon de livrer les mises à jour se décide dans le build et le déploiement ; une visite ne voit qu'un état du site, pas ce qui change d'une version à l'autre.
- Fiche : « Il faut utiliser, lorsque cela est possible, un mécanisme de mise à jour qui ne nécessite pas de remplacer tout le code du programme à chaque mise à jour. »

#### 3.7 — Le service numérique optimise-t-il la sollicitation des environnements de développement, de préproduction ou de test en fonction de ses besoins ?

- Page : **non** · Projet : **oui** · Déclaration : **en partie** · Se décide surtout sur : **le projet**
- Pourquoi : La mutualisation ou l'extinction des environnements de développement et de test est interne ; seule l'infrastructure ou l'équipe peut en témoigner.
- Fiche : « Le critère est validé si le service s’appuie sur des environnements de développement / préproduction / tests mutualisés, ou bien si ces environnements sont désactivés sur les plages horaires où ils sont inutilisés. »

### 4. Expérience et interface utilisateur (UX / UI)

#### 4.1 — Le service numérique comporte-t-il uniquement des animations, vidéos et sons dont la lecture automatique est désactivée ?

- Page : **en partie** · Projet : **non** · Déclaration : **en partie** · Se décide surtout sur : **la page** · *à discuter*
- Sur la page : règle nette, l'outil peut l'appliquer seul ; il faut la page affichée.
- Pourquoi : La lecture automatique, les animations et leurs commandes de pause s'observent ; les objectifs chiffrés d'animations que demande le test viennent de l'équipe.
- Fiche : « Il conviendra également de limiter au strict nécessaire le nombre d’animations visuelles non contrôlables et de fixer des objectifs quantitatifs à ne pas dépasser. »

#### 4.2 — Le service numérique affiche-t-il uniquement des contenus sans défilement infini ?

- Page : **oui** · Projet : **non** · Déclaration : **non** · Se décide surtout sur : **la page**
- Sur la page : l'outil montre, une personne tranche ; il faut la page affichée, un geste simple (défiler, changer d'onglet).
- Pourquoi : Faire défiler la page montre s'il y a défilement infini, ou un bouton « Voir plus » ou une pagination ; rien d'autre n'est requis.
- Fiche : « Le critère est validé si le design du service numérique repose sur un chargement à la demande du contenu proportionné au contexte »

#### 4.3 — Le service numérique optimise-t-il le parcours de navigation pour chaque fonctionnalité principale ?

- Page : **en partie** · Projet : **non** · Déclaration : **oui** · Se décide surtout sur : **la déclaration** · *à discuter*
- Sur la page : l'outil montre, une personne tranche ; il faut les requêtes (déjà relevées).
- Pourquoi : On voit les marqueurs d'audience et on mesure un parcours, mais l'optimisation fondée sur les outils UX et les indicateurs suivis relève de l'équipe.
- Fiche : « Contrôler la mise en place de marqueurs destinés à collecter des informations pour alimenter des statistiques d’usage et à suivre les parcours de navigation des utilisateurs »

#### 4.4 — Le service numérique permet-il à l’utilisateur de décider de l’activation d’un service tiers ?

- Page : **oui** · Projet : **non** · Déclaration : **non** · Se décide surtout sur : **la page**
- Sur la page : l'outil montre, une personne tranche ; il faut les requêtes (déjà relevées), la page affichée.
- Pourquoi : On vérifie qu'aucun service tiers ne se charge avant un consentement explicite et qu'une information sur son coût environnemental est donnée.
- Fiche : « Le critère est validé si l’activation des services tiers intégrés au service numérique est conditionnée au consentement clair et explicite »

#### 4.5 — Le service numérique utilise-t-il majoritairement des composants fonctionnels natifs du système d’exploitation, du navigateur ou du langage utilisé ?

- Page : **en partie** · Projet : **en partie** · Déclaration : **en partie** · Se décide surtout sur : **la page** · *à discuter*
- Sur la page : l'outil montre, une personne tranche ; il faut la page affichée.
- Pourquoi : Le DOM montre si listes, dates et menus sont natifs ou recréés en script ; la nécessité des composants non natifs se justifie par l'équipe dans la déclaration.
- Fiche : « Le critère est validé si le service favorise le recours à des composants fonctionnels natifs lorsque cela est possible. »

#### 4.6 — Le service numérique utilise-t-il uniquement du contenu vidéo, audio et animé porteur d’informations ?

- Page : **en partie** · Projet : **non** · Déclaration : **en partie** · Se décide surtout sur : **la page** · *à discuter*
- Sur la page : l'outil montre, une personne tranche ; il faut la page affichée.
- Pourquoi : On repère à la visite les vidéos, sons et animations décoratifs ; le motif de chaque média doit être documenté dans la déclaration.
- Fiche : « Le critère est validé si le service ne contient pas de contenu vidéo, audio ou d’animation à but purement décoratif »

#### 4.7 — Le service numérique opte-t-il pour les choix les plus sobres entre le texte, l’image, l’audio ou la vidéo, selon les besoins utilisateurs ?

- Page : **en partie** · Projet : **non** · Déclaration : **oui** · Se décide surtout sur : **la déclaration** · *à discuter*
- Sur la page : l'outil montre, une personne tranche ; il faut la page affichée.
- Pourquoi : L'absence de média se constate, mais le choix de la solution la plus sobre doit être justifié dans un document public selon les besoins des cibles.
- Fiche : « Les choix effectués sont à justifier dans un document public (par exemple, dans la déclaration d’écoconception). »

#### 4.8 — Le service numérique limite-t-il le nombre des polices de caractères téléchargées ?

- Page : **oui** · Projet : **non** · Déclaration : **non** · Se décide surtout sur : **la page**
- Sur la page : règle nette, l'outil peut l'appliquer seul ; il faut les requêtes (déjà relevées).
- Pourquoi : Le nombre de familles, de variantes et le poids des polices téléchargées se mesurent sur chaque page chargée.
- Fiche : « Le nombre de polices téléchargées est limité à deux (avec au maximum quatre variantes au total) »

#### 4.9 — Le service numérique limite-t-il les requêtes serveur lors de la saisie utilisateur ?

- Page : **en partie** · Projet : **non** · Déclaration : **en partie** · Se décide surtout sur : **la page** · *à discuter*
- Sur la page : règle nette, l'outil peut l'appliquer seul ; il faut un scénario écrit pour le site, les requêtes (déjà relevées).
- Pourquoi : Saisir dans un champ montre le délai et le seuil de l'autocomplétion et les requêtes redondantes ; sa justification et le suivi dans le temps viennent de l'équipe.
- Fiche : « dans le cas contraire, vérifier que l’autocomplétion est justifiée du point de vue de l’utilisateur »

#### 4.10 — Le service numérique informe-t-il l’utilisateur du format de saisie attendu, en évitant les requêtes serveur inutiles pour la soumission d’un formulaire ?

- Page : **oui** · Projet : **en partie** · Déclaration : **non** · Se décide surtout sur : **la page**
- Sur la page : l'outil montre, une personne tranche ; il faut un scénario écrit pour le site, la page affichée.
- Pourquoi : Remplir un formulaire avec des données fausses ou manquantes montre les formats annoncés et la validation côté client avant tout envoi.
- Fiche : « Le critère est validé si l’utilisateur est informé des formats de saisie attendus avant la soumission du formulaire. »

#### 4.11 — Le service numérique informe-t-il l’utilisateur, avant le transfert, des poids et formats de fichier attendus ?

- Page : **oui** · Projet : **non** · Déclaration : **non** · Se décide surtout sur : **la page**
- Sur la page : l'outil montre, une personne tranche ; il faut un scénario écrit pour le site, la page affichée.
- Pourquoi : On lit les poids et formats annoncés avant téléchargement et on tente l'envoi de fichiers de types et tailles variés pour voir les limites appliquées.
- Fiche : « Contrôler la mise en œuvre en vérifiant que les limites de poids et de formats de fichiers sont spécifiées puis correctement appliquées lors de la soumission du formulaire. »

#### 4.12 — Le service numérique indique-t-il à l’utilisateur que l’utilisation d’une fonctionnalité a des impacts environnementaux importants ?

- Page : **en partie** · Projet : **non** · Déclaration : **en partie** · Se décide surtout sur : **la page** · *à discuter*
- Sur la page : l'outil montre, une personne tranche ; il faut la page affichée.
- Pourquoi : On voit si les fonctions lourdes (fichiers, vidéo HD, exports) annoncent leur coût, mais le repérage des fonctions à fort impact vient de l'analyse de l'équipe.
- Fiche : « Le critère est validé si le service ne comprend pas de fonctionnalités ayant un impact environnemental significatif ou si les informations relatives aux impacts environnementaux sont correctement affichées »

#### 4.13 — Le service numérique limite-t-il le recours aux notifications, tout en laissant la possibilité à l’utilisateur de les désactiver ?

- Page : **en partie** · Projet : **en partie** · Déclaration : **en partie** · Se décide surtout sur : **la page** · *à discuter*
- Sur la page : l'outil montre, une personne tranche ; il faut la page affichée, un scénario écrit pour le site.
- Pourquoi : Les demandes d'autorisation et le réglage pour couper les notifications s'observent ; leur fréquence par jour et les objectifs chiffrés viennent de l'équipe.
- Fiche : « Suivre la fréquence et la quantité des notifications, en se fixant des objectifs chiffrés en la matière. »

#### 4.14 — Le service numérique évite-t-il le recours à des procédés manipulatoires dans son interface utilisateur ?

- Page : **oui** · Projet : **non** · Déclaration : **non** · Se décide surtout sur : **la page**
- Sur la page : l'outil montre, une personne tranche ; il faut la page affichée.
- Pourquoi : Cases pré-cochées, faux comptes à rebours ou parcours labyrinthe se constatent en parcourant l'interface.
- Fiche : « Le critère est validé si l'interface utilisateur ne contient pas de dark patterns. »

#### 4.15 — Le service numérique fournit-il à l’utilisateur un moyen de contrôle sur ses usages afin de suivre et de réduire les impacts environnementaux associés ?

- Page : **en partie** · Projet : **non** · Déclaration : **en partie** · Se décide surtout sur : **la page**
- Sur la page : l'outil montre, une personne tranche ; il faut la page affichée.
- Pourquoi : L'information d'empreinte et le mode sobre s'observent dans l'interface, mais documenter ce mode et ses gains dans la déclaration est une condition du critère.
- Fiche : « Documenter les actions mises en place dans la déclaration d’écoconception, en particulier l’information environnementale délivrée »

### 5. Contenus

#### 5.1 — Le service numérique utilise-t-il un format de fichier adapté au contenu et au contexte de visualisation de chaque image ?

- Page : **oui** · Projet : **non** · Déclaration : **non** · Se décide surtout sur : **la page**
- Sur la page : règle nette, l'outil peut l'appliquer seul ; il faut les requêtes (déjà relevées).
- Pourquoi : Le format réel de chaque image matricielle chargée se lit dans les réponses ; on calcule la part en WebP, AVIF ou JPEG XL.
- Fiche : « Le critère est validé si plus de 75 % des images matricielles utilisées pour le service numérique sont dans un format efficace (WebP, AVIF, JPEG XL ou un format d’image plus performant). »

#### 5.2 — Le service numérique propose-t-il des images dont le niveau de compression est adapté au contenu et au contexte de visualisation ?

- Page : **en partie** · Projet : **en partie** · Déclaration : **en partie** · Se décide surtout sur : **la page** · *à discuter*
- Sur la page : l'outil montre, une personne tranche ; il faut les requêtes (déjà relevées), d'autres conditions (écran, débit, navigateur).
- Pourquoi : Le poids et la qualité des images se mesurent sur plusieurs tailles d'écran, mais la politique de qualité de compression doit être documentée.
- Fiche : « Pour le mode de compression avec perte, documenter dans la déclaration d’écoconception la politique de paramétrage de la qualité lors de la génération ou conversion des images. »

#### 5.3 — Le service numérique utilise-t-il, pour chaque vidéo, une définition adaptée au contenu et au contexte de visualisation ?

- Page : **en partie** · Projet : **non** · Déclaration : **en partie** · Se décide surtout sur : **la page** · *à discuter*
- Sur la page : l'outil montre, une personne tranche ; il faut un scénario écrit pour le site, d'autres conditions (écran, débit, navigateur).
- Pourquoi : On lit la définition servie selon le terminal émulé et l'accès au mode sobriété ; la validation exige aussi de documenter ces choix dans la déclaration.
- Fiche : « Pour valider ce critère, documenter dans la déclaration d’écoconception les définitions proposées selon les types de terminaux »

#### 5.4 — Le service numérique propose-t-il des vidéos dont le mode de compression est efficace et adapté au contenu et au contexte de visualisation ?

- Page : **en partie** · Projet : **en partie** · Déclaration : **en partie** · Se décide surtout sur : **la page**
- Sur la page : règle nette, l'outil peut l'appliquer seul ; il faut le contenu des fichiers audio et vidéo (codec, définition).
- Pourquoi : Codec et définition se lisent dans les flux vidéo et le débit variable s'estime ; la documentation des codecs et de l'encodage dans la déclaration reste requise.
- Fiche : « Les vidéos disponibles sur le service numérique ont une définition inférieure à 720p ou sont proposées avec un codec vidéo efficace, à date AV1, VP9 ou HEVC »

#### 5.5 — Le service numérique propose-t-il un mode « écoute seule » pour ses vidéos ?

- Page : **en partie** · Projet : **non** · Déclaration : **en partie** · Se décide surtout sur : **la page** · *à discuter*
- Sur la page : règle nette, l'outil peut l'appliquer seul ; il faut un scénario écrit pour le site, un geste simple (défiler, changer d'onglet).
- Pourquoi : On teste le mode écoute seule et la bascule au changement d'onglet en observant les requêtes ; la déclaration doit en décrire l'emplacement et le fonctionnement.
- Fiche : « Le service propose un mode « écoute seule » sur les vidéos, activable à la demande »

#### 5.6 — Le service numérique propose-t-il des contenus audios dont le mode de compression est adapté au contenu et au contexte d’écoute ?

- Page : **en partie** · Projet : **en partie** · Déclaration : **en partie** · Se décide surtout sur : **la page** · *à discuter*
- Sur la page : règle nette, l'outil peut l'appliquer seul ; il faut le contenu des fichiers audio et vidéo (codec, définition).
- Pourquoi : Le codec des contenus audio se lit dans les fichiers servis ; les codecs et le type d'encodage doivent aussi être documentés dans la déclaration.
- Fiche : « Les contenus audio disponibles sur le service numérique sont proposés avec un codec audio efficace, à date Opus, AAC ou Dolby AC-4 »

#### 5.7 — Le service numérique utilise-t-il un format de fichier adapté au contenu et au contexte d’utilisation pour chaque document ?

- Page : **en partie** · Projet : **en partie** · Déclaration : **en partie** · Se décide surtout sur : **la page** · *à discuter*
- Sur la page : l'outil montre, une personne tranche ; il faut un scénario écrit pour le site.
- Pourquoi : On télécharge les documents proposés pour juger leur poids au regard du contenu ; la stratégie de compression doit être documentée et auditable.
- Fiche : « La stratégie de compression des documents doit être documentée et auditable par un tiers »

#### 5.8 — Le service numérique a-t-il une stratégie d’archivage et de suppression, automatique ou manuelle, des contenus obsolètes ou périmés ?

- Page : **non** · Projet : **en partie** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : La stratégie d'archivage et de suppression et ses mécanismes sont internes ; un contenu ancien encore en ligne ne suffit pas à conclure.
- Fiche : « Pour valider ce critère, vérifier l’existence d’une stratégie d’archivage et de suppression clairement définie »

### 6. Frontend

#### 6.1 — Le service numérique s’astreint-il à un poids maximum et une limite de requête par écran ?

- Page : **en partie** · Projet : **non** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Sur la page : règle nette, l'outil peut l'appliquer seul ; il faut les requêtes (déjà relevées).
- Pourquoi : Le poids et le nombre de requêtes par écran se mesurent, mais le critère exige un budget défini et affiché dans la déclaration auquel les comparer.
- Fiche : « Le poids maximum par écran défini et proportionné, et respecter cette limite »

#### 6.2 — Le service numérique utilise-t-il des mécanismes de mise en cache pour la totalité des contenus transférés dont il a le contrôle ?

- Page : **en partie** · Projet : **non** · Déclaration : **en partie** · Se décide surtout sur : **la page**
- Sur la page : règle nette, l'outil peut l'appliquer seul ; il faut les requêtes (déjà relevées).
- Pourquoi : Les en-têtes de cache et une seconde visite montrent si les contenus viennent du cache du navigateur ; la stratégie de cache doit en plus être expliquée dans la déclaration.
- Fiche : « accéder à plusieurs reprises au service et vérifier si les contenus sont récupérés à partir du cache plutôt que du serveur. »

#### 6.3 — Le service numérique a-t-il mis en place des techniques de compression pour les ressources transférées dont il a le contrôle ?

- Page : **oui** · Projet : **non** · Déclaration : **non** · Se décide surtout sur : **la page**
- Sur la page : règle nette, l'outil peut l'appliquer seul ; il faut les requêtes (déjà relevées).
- Pourquoi : L'en-tête Content-Encoding des réponses texte montre si Brotli ou GZIP est utilisé.
- Fiche : « Le critère est validé si les requêtes du service numérique utilisent un mécanisme de compression des données au niveau du frontend. »

#### 6.4 — Le service numérique affiche-t-il majoritairement des images dont les dimensions d’origine correspondent aux dimensions du contexte d’affichage ?

- Page : **en partie** · Projet : **en partie** · Déclaration : **non** · Se décide surtout sur : **la page** · *à discuter*
- Sur la page : règle nette, l'outil peut l'appliquer seul ; il faut la page affichée, d'autres conditions (écran, débit, navigateur).
- Pourquoi : On compare taille d'origine et taille affichée des images et leurs variantes srcset ; le redimensionnement serveur des images de contributeurs échappe à la visite.
- Fiche : « Si le service numérique permet à un contributeur d’ajouter des images, un redimensionnement doit être réalisé côté serveur »

#### 6.5 — Le service numérique évite-t-il de déclencher le chargement de ressources et de contenus inutilisés pour chaque fonctionnalité ?

- Page : **oui** · Projet : **non** · Déclaration : **non** · Se décide surtout sur : **la page** · *à discuter*
- Sur la page : l'outil montre, une personne tranche ; il faut la page affichée, un scénario écrit pour le site.
- Pourquoi : La couverture du code et le chargement des images au défilement montrent les ressources chargées sans usage ; il faut faire défiler et utiliser les fonctions.
- Fiche : « il ne doit pas y avoir de ressources chargées inutilement. »

#### 6.6 — Le service numérique restreint-il l’usage des capteurs des terminaux utilisateurs au besoin du service ?

- Page : **oui** · Projet : **non** · Déclaration : **non** · Se décide surtout sur : **la page**
- Sur la page : règle nette, l'outil peut l'appliquer seul ; il faut la page affichée, un scénario écrit pour le site.
- Pourquoi : Déclencher les fonctions qui utilisent géolocalisation, caméra ou micro montre si une alerte et un consentement précèdent l'usage du capteur.
- Fiche : « Le critère est validé si un mécanisme d’alerte et de consentement s’enclenche pour tout déclenchement de capteur du terminal. »

#### 6.7 — Le service numérique héberge-t-il toutes les ressources statiques transférées dont il est l’émetteur sur un même domaine ?

- Page : **oui** · Projet : **non** · Déclaration : **non** · Se décide surtout sur : **la page**
- Sur la page : règle nette, l'outil peut l'appliquer seul ; il faut les requêtes (déjà relevées).
- Pourquoi : Le protocole HTTP/2 ou HTTP/3 de chaque requête et les domaines qui servent les ressources statiques se lisent dans le trafic d'une page.
- Fiche : « Les ressources statiques, hors services tiers, sont transférées via un seul nom de domaine »

### 7. Backend

#### 7.1 — Le service numérique a-t-il recours à un système de cache serveur pour les données les plus utilisées ?

- Page : **en partie** · Projet : **oui** · Déclaration : **en partie** · Se décide surtout sur : **le projet** · *à discuter*
- Sur la page : l'outil montre, une personne tranche ; il faut les requêtes (déjà relevées).
- Pourquoi : Des en-têtes comme Age ou X-Cache montrent un cache sur certaines réponses, mais la configuration, les règles d'expiration et le rafraîchissement sont côté serveur.
- Fiche : « Vérifier la configuration des systèmes de cache serveurs utilisés et s’assurer que les ressources les plus utilisées sont mises en cache »

#### 7.2 — Le service numérique met-il en place des durées de conservation sur les données et documents en vue de leur suppression ou archivage passé ce délai ?

- Page : **non** · Projet : **oui** · Déclaration : **en partie** · Se décide surtout sur : **le projet**
- Pourquoi : Les dates d'expiration des données et leur archivage ou suppression se configurent dans les bases et le code ; rien ne se voit de l'extérieur.
- Fiche : « Pour valider ce critère, définir des dates d’expiration pour les informations obsolètes et mettre en place un mécanisme d’archivage ou de suppression des données dépassant la durée de conservation définie. »

#### 7.3 — Le service numérique informe-t-il l’utilisateur d’un traitement en cours en arrière-plan ?

- Page : **oui** · Projet : **non** · Déclaration : **non** · Se décide surtout sur : **la page**
- Sur la page : règle nette, l'outil peut l'appliquer seul ; il faut un scénario écrit pour le site, la page affichée.
- Pourquoi : En lançant une action, réseau ralenti, on voit si le bouton se désactive et si un indicateur d'attente s'affiche.
- Fiche : « Réaliser des tests fonctionnels permettant de vérifier que lorsqu'une action est en cours de traitement, le bouton ou l'élément déclencheur est désactivé »

#### 7.4 — Le service numérique s’appuie-t-il sur un mécanisme de consensus qui minimise sa consommation de ressources ?

- Page : **non** · Projet : **oui** · Déclaration : **en partie** · Se décide surtout sur : **le projet**
- Pourquoi : Le mécanisme de consensus de la blockchain et ses paramètres se choisissent dans le projet ; la visite du site ne permet pas de les juger.
- Fiche : « Si le service repose sur une blockchain ayant recours à la preuve de travail ou à un algorithme de consensus reposant sur le minage »

### 8. Hébergement

#### 8.1 — Le service numérique utilise-t-il un hébergement ayant une démarche de réduction de son empreinte environnementale ?

- Page : **non** · Projet : **non** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : Les engagements et certifications environnementales de l'hébergeur sont des documents fournisseur ; l'adresse du site ne les révèle pas.
- Fiche : « Documenter dans la déclaration d’écoconception du service l’empreinte environnementale de l’hébergement et la mise en place d’engagements environnementaux pour la minimiser. »

#### 8.2 — Le service numérique utilise-t-il un hébergement qui fournit une politique de gestion durable des équipements ?

- Page : **non** · Projet : **non** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : La politique de gestion durable des équipements de l'hébergeur est un document fournisseur, à référencer dans la déclaration.
- Fiche : « Vérifier la mise en place d’un plan de gestion durable des équipements informatiques par l’hébergeur. »

#### 8.3 — Le service numérique utilise-t-il un hébergement dont le PUE (Power Usage Effectiveness) est minimisé ?

- Page : **non** · Projet : **non** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : Le PUE de l'hébergeur et sa méthode de mesure se lisent dans ses publications, pas en visitant le site.
- Fiche : « Vérifier la publication de cet indicateur de performance énergétique par l’hébergeur du service numérique. »

#### 8.4 — Le service numérique utilise-t-il un hébergement dont son WUE (Water Usage Effectiveness) est minimisé ?

- Page : **non** · Projet : **non** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : Le WUE de l'hébergeur et sa méthode se lisent dans ses publications ; la visite du site n'en dit rien.
- Fiche : « Le critère est validé si l’hébergeur du service numérique démontre une démarche de minimisation de sa consommation d’eau en suivant les indicateurs pertinents, en particulier son WUE. »

#### 8.5 — Le service numérique utilise-t-il un hébergement dont l’origine de consommation d’électricité est documentée et majoritairement d’origine renouvelable ?

- Page : **non** · Projet : **non** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : L'origine de l'électricité de l'hébergeur (PPA, garanties d'origine) se prouve par des justificatifs du fournisseur.
- Fiche : « Demander des justificatifs sur la provenance de l’électricité consommée par l’hébergeur (PPA en priorité, sinon certificat d’origine de l’électricité). »

#### 8.6 — Le service numérique utilise-t-il un hébergement dont la localisation géographique est cohérente avec ses activités et qui minimise son empreinte environnementale ?

- Page : **en partie** · Projet : **en partie** · Déclaration : **oui** · Se décide surtout sur : **la déclaration** · *à discuter*
- Sur la page : règle nette, l'outil peut l'appliquer seul ; il faut une donnée extérieure (pays d'une adresse, intensité carbone de l'électricité).
- Pourquoi : L'adresse IP des serveurs donne un pays approximatif, faussé par les CDN, mais le lieu réel du centre de données et celui des utilisateurs sont connus de l'équipe ou de l'hébergeur.
- Fiche : « Identifier la localisation des utilisateurs et celle des serveurs de l’hébergement. »

#### 8.7 — Le service numérique utilise-t-il un hébergement qui traite efficacement la chaleur produite par les serveurs ?

- Page : **non** · Projet : **non** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : La récupération de chaleur ou le PUE du centre de données se prouvent par les documents de l'hébergeur, pas par la visite.
- Fiche : « Le critère est validé si l’hébergeur a mis en place des initiatives assurant la récupération et la réutilisation de la chaleur fatale générée par son installation »

#### 8.8 — Le service numérique héberge-t-il de façon distincte les données « chaudes » et « froides » ?

- Page : **non** · Projet : **oui** · Déclaration : **en partie** · Se décide surtout sur : **le projet**
- Pourquoi : La séparation des données chaudes et froides se vérifie dans la configuration des systèmes de stockage, inaccessible de l'extérieur.
- Fiche : « Vérifier la séparation des données « chaudes » et « froides » dans l'architecture du service numérique, par exemple en examinant la configuration des systèmes »

#### 8.9 — Le service numérique duplique-t-il les données uniquement lorsque cela est nécessaire ?

- Page : **non** · Projet : **en partie** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : Le critère se juge sur un SLA ajusté aux besoins, document contractuel ; la réplication des données est invisible depuis le site.
- Fiche : « Pour valider ce critère, vérifier la présence d’un SLA (Service Level Agreement) ajusté selon les besoins. »

#### 8.10 — Le service numérique tient-il compte des contraintes externes pour minimiser l’impact environnemental des calculs et transferts de données asynchrones ?

- Page : **non** · Projet : **en partie** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : Le décalage des calculs et transferts asynchrones selon l'énergie et la charge réseau se justifie dans la déclaration ; la planification est interne.
- Fiche : « Le service numérique justifie dans la déclaration d’écoconception de la mise en œuvre de méthodes pour décaler les calculs et transferts de données asynchrones »

### 9. Algorithmie

#### 9.1 — Le service numérique a-t-il interrogé la nécessité d’une phase d’entraînement pour éviter un usage non justifié et déraisonné ?

- Page : **non** · Projet : **en partie** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : Le besoin d'une phase d'entraînement se justifie par des études et dans la déclaration ; la visite du site n'en montre rien.
- Fiche : « Justifier dans la déclaration d’écoconception le lien avec les fonctionnalités du service et les raisons expliquant la nécessité »

#### 9.2 — Le service numérique utilise-t-il une phase d’apprentissage avec un niveau de complexité minimisé et proportionné à l’usage effectif du service ?

- Page : **non** · Projet : **en partie** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : La méthode d'apprentissage et sa sobriété au regard de l'état de l'art se documentent ; elles ne s'observent pas sur le site.
- Fiche : « Le critère est validé si le choix de la méthode d’apprentissage est l’alternative la plus sobre disponible selon l’état de l’art et les caractéristiques du service »

#### 9.3 — Le service numérique a-t-il mis en place des mécanismes visant à limiter la quantité d’entraînement nécessaire à son fonctionnement ?

- Page : **non** · Projet : **en partie** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : L'usage d'un modèle pré-entraîné et le suivi d'indicateurs de consommation sont internes et déclarés, pas observables.
- Fiche : « pour valider le critère, le service devrait avoir mis en place le suivi d’indicateurs de consommation de ressources et de qualité »

#### 9.4 — Le service numérique limite-il la quantité de données utilisées pour la phase d’apprentissage au strict nécessaire ?

- Page : **non** · Projet : **en partie** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : Les données d'entraînement et leur minimisation se documentent dans la déclaration ; rien n'est visible sur le site.
- Fiche : « Le critère est validé si le service utilise, dès que cela est possible, des bases de données existantes »

#### 9.5 — Le service numérique optimise-t-il l’occurrence de mise à jour et de réentraînement des modèles en fonction de ses besoins et des cibles utilisatrices ?

- Page : **non** · Projet : **en partie** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : La fréquence de réentraînement et ses indicateurs de suivi relèvent de l'équipe et de la déclaration.
- Fiche : « Le critère est validé s’il est démontré que la fréquence de réentraînement est proportionnelle aux besoins du service et des cibles utilisatrices »

#### 9.6 — Le service numérique utilise-t-il des techniques de compression pour les modèles utilisés lors de la phase d’entraînement ?

- Page : **non** · Projet : **en partie** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : La compression des modèles et ses gains se justifient dans la déclaration ; le site n'en montre rien.
- Fiche : « Le critère est validé si le service numérique justifie de la mise en œuvre de méthodes de compression de modèles, en indiquant les gains réalisés dans la déclaration d’écoconception du service numérique. »

#### 9.7 — Le service numérique utilise-t-il une stratégie d’inférence optimisée en termes de consommation de ressources et des cibles utilisatrices ?

- Page : **non** · Projet : **en partie** · Déclaration : **oui** · Se décide surtout sur : **la déclaration**
- Pourquoi : La stratégie d'inférence et ses indicateurs de consommation se démontrent dans la déclaration ; la visite n'y donne pas accès.
- Fiche : « Le critère est validé si le service numérique démontre dans sa déclaration d’écoconception la mise en place de principes d’écoconception dans sa phase d’inférence, adaptée aux besoins des utilisateurs. »
