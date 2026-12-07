# RGESN 2024 — publications officielles

Ces fichiers font foi pour rgesn-audit. Ils ne sont jamais modifiés. Leur rôle est fixé par ADR-002 D1.

| Fichier | Rôle | Source | Téléchargé le | sha256 |
|---|---|---|---|---|
| `referentiel_general_ecoconception_des_services_numeriques_version_2024.pdf` | Texte des fiches | https://ecoresponsable.numerique.gouv.fr/docs/2024/rgesn-mai2024/referentiel_general_ecoconception_des_services_numeriques_version_2024.pdf (même empreinte à https://www.arcep.fr/uploads/tx_gspublication/referentiel_general_ecoconception_des_services_numeriques_version_2024.pdf) | 2026-12-01 | `b5dc0def13b829e59947728e88481c59e8c091ae6d676979996217b244d85752` |
| `rgesn_2024_outil_declaration_ecoconception.xlsx` | Priorité et difficulté de chaque critère | https://www.arcep.fr/fileadmin/user_upload/nos-sujets/environnement/rgesn_2024_outil_declaration_ecoconception.xlsx | 2026-12-01 | `709b8098f51b7f90144cd037bd75c526165cb452be9a42af31d4a48ee3e37d9a` |

Les écarts constatés entre ces publications sont décrits dans le contexte d'ADR-002.

## Fichiers dérivés

Deux autres fichiers de ce dossier ne sont pas des publications officielles :

- `rgesn-2024.json` est produit par `npm run extract:referential`, uniquement avec poppler 26.10.0 (ADR-002 D2). Il ne se modifie pas à la main.
- `ecarts-connus.json` est écrit à la main. Il liste les écarts connus entre les publications (ADR-002 D7, règle 4).
