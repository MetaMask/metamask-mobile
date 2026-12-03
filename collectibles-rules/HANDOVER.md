# MetaMask Collectibles : dossier de passation pour un autre LLM

État vérifié le **2 décembre 2026** vers 11 h 30, heure de Paris, par commandes Git et `gh` en lecture seule, plus lecture de Jira et Confluence. Ce document fusionne deux passations antérieures (celle du 1er décembre et l'audit règle par règle) et intègre les décisions produit et le travail du 2 décembre. Les clones sont sous `~/Code` sur le Mac d'Édouard (`/Users/edouard/Code`). Tout numéro de PR, commit ou compteur est daté : revérifier avant d'agir.

## 0. À lire en premier

1. Produit : acheter en USDC sur Solana, dans MetaMask Mobile, des packs de cartes à collectionner gradées vendus par **Collector Crypt** (appelé **Pack Partner** dans le code), ouvrir le pack, voir la carte (reveal), la garder ou la revendre (Buyback).
2. Ordre de priorité des sources : décisions produit du 2026-12-02 (section 7) et paroles ultérieures du product owner, puis tickets Jira des sprints (un commentaire daté plus récent l'emporte sur le corps), puis Confluence, puis le prototype Replit. **Pour l'API et le relay, le dépôt `va-mmcx-collectibles-api` fait foi**, pas les tickets Jira GAC-140 à GAC-155.
3. Les règles métier vivent dans `RULES.md` (catalogue à IDs stables) et les changements à faire dans `CHANGES.md`, à côté de ce fichier dans `/Users/edouard/Code/MetaMask/metamask-mobile/collectibles-rules/` (local, jamais commité), et sur la page Confluence Rules. Voir section 9.
4. Mobile : `main` livre le shell à quatre tabs sur des mocks ; la couche de données est une pile de branches 5.1 à 5.9 ; `0xEdouardEth/collectibles-rest` est le POC complet (shell et feuille d'achat différents de main). Section 6.
5. Rien n'est commité ni poussé sans demande explicite d'Édouard. Pas de staging. Réponses de chat en français, documents en anglais, pas de tirets cadratins.
6. Unités : l'API parle en **base units USDC à six décimales** (`"25000000"` = 25 $). Mobile conserve les réponses API telles quelles et convertit seulement à l’affichage.
7. Social est hors v1. Les mocks de main sont tolérés pour le sprint 2 mais ne doivent jamais atteindre la production.
8. Le contrôleur Collectibles était inerte dans la pile 5.x jusqu'à l'étape 5.9 (activation Engine, branche locale non poussée).
9. Snap : l'achat gardé est mergé (#655) ; le buyback gardé n'est dans aucun Snap publié ; les branches Snap 3 et 4 sont périmées par rapport à la 2.
10. Environnement : `rm` est désactivé (utiliser `trash`), Node via nvm avec un préfixe obligatoire (section 11), `node_modules` Mobile périmé.

## 1. Produit

MetaMask Mobile permet d'acheter un ou plusieurs packs en USDC sur Solana, de les ouvrir, de découvrir la carte obtenue, puis de la garder ou d'accepter un buyback (rachat instantané en USDC par le partenaire). Le premier partenaire est **Collector Crypt**. Le nom neutre convenu dans le code Mobile et Snap est **Pack Partner** (`PackPartner` en TypeScript, `pack_partner` dans les identifiants), choisi pendant les négociations. La feature s'appelle **Collectibles**, au pluriel. « Gacha » subsiste dans d'anciennes branches, les maquettes, Confluence et certains noms du partenaire.

Phases Jira : **Core** (epic GAC-62, v1), **Advanced** (epic GAC-63), Social (hors v1), Analytics (epic GAC-23), Technical Foundations (epic GAC-3).

| Composant                      | Ce qu'il possède                                                                                                                                                                       |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MetaMask Mobile                | UX, confirmation de l'intention, orchestration achat, ouverture, vente ; journal de reprise ; dernier inventaire complet connu du wallet.                                              |
| Solana Wallet Snap             | Validation de la transaction présignée par le partenaire puis signature pour le compte sélectionné. Mobile soumet et reprend.                                                          |
| Pack Partner (Collector Crypt) | Machines et odds, inventaire courant, préparation des transactions, livraison de la carte, offres de rachat, remboursements automatiques.                                              |
| Collectibles API               | Historique et stats **par adresse**, catalogue et catégories MetaMask, visibilité des machines (blocklist), Greatest Hits, classements, Pokédex, relay authentifié vers le partenaire. |
| Social API                     | Identité, wallets liés à un **profil**, visibilité, modération, feed. Consomme Collectibles via HTTP et NATS. Hors v1 côté UI.                                                         |
| Segment                        | Ce que l'utilisateur a vu ou fait. Le backend atteste les ouvertures et règlements effectifs.                                                                                          |

Trois distinctions à connaître avant de toucher au code :

- **Achat, ouverture, reveal.** On peut acheter et ouvrir cinq packs puis ne regarder que deux reveals. Seul le frontend sait quels reveals ont été vus.
- **Possession actuelle et historique.** Un buyback retire la carte de la collection courante. L'ouverture reste dans l'historique et l'espèce reste débloquée dans le Pokédex.
- **Modèle, achat, carte.** `packType` = modèle commercial (ex. `pack_partner:pokemon_25`). `packId` = ID public opaque d'un achat. `cardId` = carte. Le mémo d'origine rapproche les étapes chez le partenaire. Le `pack_id` de Segment désigne le **modèle**. Une même carte (mint) peut ressortir dans plusieurs packs.

### Faits clés de la documentation partenaire

Lus le 2026-12-02 sur https://docs.collectorcrypt.com/gacha/api par résumé automatique ; relire la page avant de s'appuyer sur un chiffre exact.

- `openPack` doit être appelé **dans les 2 heures** suivant `generatePack` ; ensuite `openPack` répond 400 `No spin transaction found for memo`. Un mémo déjà attribué renvoie toujours la même carte.
- Un pack payé non ouvert devient **éligible au remboursement automatique à partir de 2 h 10**, traité au **run horaire** suivant, versé au **compte de token qui a payé** (jamais à `altPlayerAddress` ni `altFundsRecipient`). Si ce compte a été fermé, pas de remboursement automatique.
- Buyback : la carte doit avoir été envoyée par le gacha **dans les 72 heures** ; `buyback/available` renvoie `buybackExpiresAt` (ISO 8601 UTC). Le montant renvoyé est déjà ajusté du taux de la machine.
- Taux de buyback par machine : `instantBuyback` sur `/api/machines`, en **pourcentage de l'insured value** (exemple : 85).
- Payout **borné entre 0,01 et 280 000 USDC** (borne appliquée en dollars avant mise à l'échelle, identique pour `/api/buyback`).
- `generateYoloPacks` accepte **1 à 100** packs par appel.
- Transactions de buyback (section Bulk Buyback) valides **150 blocs après leur blockhash, environ 30 s** sur mainnet ; le blockhash peut déjà avoir 10 s à la réception.
- La page https://docs.collectorcrypt.com/gacha/cc-buyback décrit des quotes valides 600 s (`expiresAt` en secondes unix) avec un marker qui survit 1 800 s ; prix en base units du `paymentMint`.

## 2. Glossaire et identifiants

| Terme                                         | Sens                                                                                                                                                                                                           |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pack Partner                                  | Nom de code de Collector Crypt dans Mobile, Snap et API.                                                                                                                                                       |
| Machine                                       | Offre du partenaire (un `packType`). Champs utiles : prix, odds, stock, `instantBuyback`.                                                                                                                      |
| `packType`                                    | `pack_partner:<code>`, ex. `pack_partner:pokemon_25`.                                                                                                                                                          |
| `packId`                                      | ID public d'un achat individuel.                                                                                                                                                                               |
| Mémo                                          | Identifiant de corrélation de l'achat chez le partenaire, clé de la reprise (`pack/status`).                                                                                                                   |
| Insured Value                                 | Valeur assurée d'une carte. **C'est la valeur de la carte** (décision 7). Compte dans le solde total Home et sa variation quotidienne.                                                                         |
| Buyback                                       | Rachat instantané par le partenaire, `instantBuyback` % de l'insured value, fenêtre 72 h, expiration `buybackExpiresAt`.                                                                                       |
| Turbo                                         | Option de paiement accélérée héritée du POC (GAC-107 Turbo Commons, sprint 4, spec courte). Un Turbo payé ne crée pas de lien NFT.                                                                             |
| Yolo packs                                    | Achat multiple côté partenaire (`generateYoloPacks`).                                                                                                                                                          |
| Epic vs Odds                                  | Section Home et tri : série depuis la dernière Epic comparée à la proba. Ex. proba 0,5 %, moyenne théorique 200 tirages ; après 230 tirages l'API renvoie écart +30 et ratio 1,15. Validé Legal le 2026-12-02. |
| Greatest Hits                                 | Core GAC-84 : inventaire actuel. Advanced GAC-141 : vraies ouvertures, valeur au moment de l'ouverture.                                                                                                        |
| Pokédex (Gachadex)                            | Espèces débloquées par wallet, historique, survit à la vente. Pas d'icône Gachadex dans le header Collection Core.                                                                                             |
| Base units                                    | Entiers USDC à six décimales, en chaîne côté HTTP.                                                                                                                                                             |
| `sortOrder`                                   | Ordre de popularité des catégories, stocké en base et renvoyé par l'API.                                                                                                                                       |
| Formats NFT                                   | `cnft-core` = Bubblegum V2 compressé, `core` = Metaplex Core, `nft` = classique, `pnft` = programmable. `unknown` doit échouer.                                                                                |
| MAIN, PENDING-MAIN, STACK-5X, REST, API, SNAP | Cibles de l'audit (section 6).                                                                                                                                                                                 |
| IDs de règles                                 | Préfixe + 3 chiffres (`BB-010`), suffixe `-X` pour les règles trouvées seulement dans le code. IDs de changements `CHG-<lettre><n>-<n>`.                                                                       |

## 3. Dépôts et liens

| Dépôt                             | Rôle                                                                                                            | GitHub                                                                                                                                                         | Chemin local                                                                    | Branche de travail                                                                                               |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| metamask-mobile                   | App, module `app/components/UI/Collectibles/`                                                                   | https://github.com/MetaMask/metamask-mobile                                                                                                                    | `/Users/edouard/Code/MetaMask/metamask-mobile`                                  | `0xEdouardEth/collectibles-rest` (POC), pile `0xEdouardEth/collectibles-5.1-...` à `5.9-...`                     |
| internal-snaps                    | Solana Wallet Snap, `packages/solana-wallet-snap/src/core/services/pack-partner/`                               | https://github.com/MetaMask/internal-snaps                                                                                                                     | `/Users/edouard/Code/MetaMask/internal-snaps`                                   | `main`, `0xEdouardEth/collectibles-2-pack-partner-cnft-core`, `-3-pack-partner-core`, `-4-pack-partner-nft-pnft` |
| va-mmcx-collectibles-api          | API, workers, Lambda, relay                                                                                     | https://github.com/consensys-vertical-apps/va-mmcx-collectibles-api                                                                                            | `/Users/edouard/Code/consensys-vertical-apps/va-mmcx-collectibles-api`          | `0xEdouardEth/collectibles-pack-discovery`                                                                       |
| va-mmcx-collectibles-api-infra    | Terraform, Aurora, Redis, webhook Lambda, rôles AWS, monitoring                                                 | https://github.com/consensys-vertical-apps/va-mmcx-collectibles-api-infra                                                                                      | `/Users/edouard/Code/consensys-vertical-apps/va-mmcx-collectibles-api-infra`    | `0xEdouardEth/collectibles-pack-discovery`                                                                       |
| va-mmcx-collectibles-api-workload | Helm, Argo, valeurs par env, job migration et restauration, dashboards                                          | https://github.com/consensys-vertical-apps/va-mmcx-collectibles-api-workload                                                                                   | `/Users/edouard/Code/consensys-vertical-apps/va-mmcx-collectibles-api-workload` | `0xEdouardEth/collectibles-pack-discovery`                                                                       |
| va-mmcx-social-api                | Social, `docs/collectibles.md`, `packages/collectibles-api/`                                                    | https://github.com/consensys-vertical-apps/va-mmcx-social-api                                                                                                  | `/Users/edouard/Code/consensys-vertical-apps/va-mmcx-social-api`                | `0xEdouardEth/collectibles-social-integration`                                                                   |
| va-mmcx-social-api-infra          | Credentials Social pour Collectibles                                                                            | https://github.com/consensys-vertical-apps/va-mmcx-social-api-infra                                                                                            | `/Users/edouard/Code/consensys-vertical-apps/va-mmcx-social-api-infra`          | `0xEdouardEth/collectibles-social-integration`                                                                   |
| va-mmcx-social-api-workload       | Lectures Collectibles opt-in et projection feed                                                                 | https://github.com/consensys-vertical-apps/va-mmcx-social-api-workload                                                                                         | `/Users/edouard/Code/consensys-vertical-apps/va-mmcx-social-api-workload`       | `0xEdouardEth/collectibles-social-integration`                                                                   |
| collectibles-assets               | Illustrations (`assets/packs/pack_partner/`, `assets/collection/`, `assets/onboarding/`)                        | https://github.com/MetaMask/collectibles-assets                                                                                                                | `/Users/edouard/Code/MetaMask/collectibles-assets`                              | `init`                                                                                                           |
| gacha-pack-artwork                | Atelier local de création d'art                                                                                 | aucun remote                                                                                                                                                   | `/Users/edouard/Code/MetaMask/gacha-pack-artwork`                               | `main`                                                                                                           |
| segment-schema                    | Événements `libraries/events/metamask-collectibles/`, `libraries/properties/metamask-collectibles-globals.yaml` | https://github.com/Consensys/segment-schema                                                                                                                    | `/Users/edouard/Code/Consensys/segment-schema`                                  | `eb/gac-23-collectibles-events`                                                                                  |
| decisions                         | ADR 0068, 0069, 0070                                                                                            | https://github.com/MetaMask/decisions                                                                                                                          | `/Users/edouard/Code/MetaMask/decisions`                                        | `0xEdouardEth/collectorcrypt-social-indexing` (tête `2d8fd19`)                                                   |
| collectibles-api-benchmark        | Benchmark Bun contre Rust, local                                                                                | https://github.com/consensys-vertical-apps/collectibles-api-benchmark                                                                                          | `/Users/edouard/Code/consensys-vertical-apps/collectibles-api-benchmark`        | `0xEdouardEth/bun-rust-benchmark` (aucun commit)                                                                 |
| va-mmcx-template-api              | Template MMCX NestJS de référence                                                                               | https://github.com/consensys-vertical-apps/va-mmcx-template-api/tree/0ac9d4120323ed611cb51473d0cf3038a354b393                                                  |                                                                                 |                                                                                                                  |
| va-mmcx-rewards-money             | Méthode spec-first de référence                                                                                 | https://github.com/consensys-vertical-apps/va-mmcx-rewards-money/blob/6b21c9498bf944f94638280c9eb575c8e9fcdc21/.claude/skills/writing-high-level-spec/SKILL.md |                                                                                 |                                                                                                                  |

Remarques vérifiées :

- Les checkouts API, infra et workload n'ont **aucun remote configuré**, et `gh repo view` ne résout pas `consensys-vertical-apps/va-mmcx-collectibles-api`, `-infra`, `-workload` ni `collectibles-api-benchmark` (dépôts non créés sur GitHub ou sans accès). Les URL ci-dessus sont les URL prévues, pas encore vérifiées. Rien n'est déployé.
- Le checkout API est à `2983dda`, 12 commits au-dessus de son `main` local (`b52f51f`).

ADR (statut _Proposed_) :

- 0068 intégration Mobile et reprise : https://github.com/MetaMask/decisions/blob/2d8fd19359927d081e8c6d9b235fb84702c13c8a/decisions/mobile/0068-collectible-core-integration.md
- 0069 Social : https://github.com/MetaMask/decisions/blob/24fbfb66fead09392c092baa1e457aead0860b07/decisions/platform/0069-collectible-social-integration.md (sur une autre révision)
- 0070 Collectibles API : https://github.com/MetaMask/decisions/blob/2d8fd19359927d081e8c6d9b235fb84702c13c8a/decisions/platform/0070-collectible-api.md
- L'ancien lien de la page Confluence pointe encore vers `0068-collector-crypt-solana-integration` : https://github.com/MetaMask/decisions/blob/mobile/0068-collector-crypt-solana-integration/decisions/mobile/0068-collector-crypt-solana-integration.md

Certains passages des ADR gardent des choix antérieurs (QuickBuy, questions ouvertes sur le Pokédex). La décision produit la plus récente l'emporte.

Prototype Replit (design de référence, jamais source de règles financières) :

- `/Users/edouard/Code/external/replit/20261116 - Gacha-North-Star`
- `/Users/edouard/Code/external/replit/20261201 - SUNSET-Gacha-North-Star` (version active, code sous `artifacts/figma-design/src`, composants sous `artifacts/figma-design/src/components/gacha`)
- En ligne : https://replit.com/t/metamask/repls/MetaMask-RWA-Gacha-and-Collectibles (v0) et https://replit.com/t/metamask/repls/Social-North-Star

Documentation dans Mobile (sur `collectibles-rest`) : `docs/collectibles/README.md`, `architecture.md`, `data-sources.md`, `pack-partner-business-rules.md`, `data-services-review.md`, `replit-parity-review.md` ; `app/components/UI/Collectibles/AGENTS.md` ; `docs/collectibles/recovery-persistence.md`.

Documentation dans l'API : `README.md` (visite guidée et `#todo-before-production`), `AGENTS.md`, `docs/superpowers/{specs,plans}/`, `contracts/openapi.json`, `contracts/asyncapi.yaml`, `contracts/events/pack-v1.schema.json`, `docs/database.md`, `docs/api-models.md`, `docs/operations.md`, `docs/guides/history-seed.md`, `test/fixtures/README.md`, exemples Bruno dans `opencollection/`.

## 4. Jira, Confluence, sources externes

### Jira

- Projet GAC, board : https://consensyssoftware.atlassian.net/jira/software/projects/GAC/boards/6625
- URL d'un ticket : `https://consensyssoftware.atlassian.net/browse/GAC-<n>`
- Epics : GAC-3 Technical Foundations https://consensyssoftware.atlassian.net/browse/GAC-3 ; GAC-23 MetaMask Collectibles - Analytics https://consensyssoftware.atlassian.net/browse/GAC-23 ; GAC-62 MetaMask Collectibles - Core https://consensyssoftware.atlassian.net/browse/GAC-62 ; GAC-63 MetaMask Collectibles - Advanced https://consensyssoftware.atlassian.net/browse/GAC-63
- Sprints : Sprint 1 clos (10 au 17 novembre 2026) ; Sprint 2 actif (18 novembre au 1er décembre, 39 tickets) ; Sprint 3 (2 au 15 décembre, 9 tickets) ; Sprint 4 (16 décembre 2026 au 12 janvier 2027, 15 tickets). Le backlog (54 cartes) et le sprint 5 vide ne sont pas des exigences.
- Tickets repères : GAC-111 flag, GAC-67 Home packs, GAC-71 quick action, GAC-72 quatre tabs, GAC-73 Epic vs Odds, GAC-74 catalogue Packs, GAC-75 Collection, GAC-77 achat (commentaires correctifs récents), GAC-78 carte révélée, GAC-79 carte vendue, GAC-64 valorisation Home, GAC-83 Just opened et Card List Item, GAC-29 intégration et reprise, GAC-32 garde Snap, GAC-109 services et hooks, GAC-110 analytics, GAC-114 assets et CDN, GAC-113 retrait Social sous les packs. API : GAC-140 à GAC-155 (remplacés par le dépôt API ; GAC-155 relay, « In Review »). Annulés, à ne pas réimplémenter : GAC-26 (ancien proxy), GAC-33 (écrans vides). Sprint 3 : GAC-81, 84, 85, 87, 88, 90, 97, 98, 101. Sprint 4 : GAC-86, 89, 91 à 96, 99, 100, 102, 103, 106, 107, 108.
- Texte Jira extrait : `/Users/edouard/Code/MetaMask/metamask-mobile/collectibles-rules/sources/jira-sprint-tickets.md` (66 tickets, 982 règles).

### Confluence (espace EO)

- Accueil Collectibles, source de vérité de l'équipe : https://consensyssoftware.atlassian.net/wiki/spaces/EO/pages/401718411274/MetaMask+Collectibles (pageId 401718411274, cloudId `consensyssoftware.atlassian.net`)
- Page Rules, futur emplacement des règles pour LLM (vide au 2 décembre) : https://consensyssoftware.atlassian.net/wiki/spaces/EO/pages/402207997955/Rules
- Business Rules and Data Sources : https://consensyssoftware.atlassian.net/wiki/spaces/EO/pages/402113134598/Business+Rules+and+Data+Sources
- Collectibles features by layer (Core, Social, Advanced) : https://consensyssoftware.atlassian.net/wiki/spaces/EO/pages/402128109686/Collectibles+features+by+layer+Core+Social+Advanced
- DOR / DOD : https://consensyssoftware.atlassian.net/wiki/spaces/EO/pages/402142822401/DOR+DOD
- Gacha x CS : https://consensyssoftware.atlassian.net/wiki/spaces/EO/pages/402120278019/Gacha+x+CS
- Renaiss SDK Documentation (discovery) : https://consensyssoftware.atlassian.net/wiki/spaces/EO/pages/401898176576/Renaiss+SDK+Documentation
- Autres références citées : _Data-Measurement-Plan, Gacha & Collectibles_ (plan analytics), _MM Auth: Architecture and User Data Review_ et _Unified Identity and Authorization_ (authentification). URL non relevées.

Équipe (page d'accueil) : BD Noel Chan ; Customer Success Christian Eck ; Design Amanda Mahoney-Fernandes, Corey Janssen, Javier Oliver ; EM Edouard Bougon ; Legal Megan Au ; Marketing Saskia Starck ; PM Benoit Mulocher ; Product Ops Chaima Khiari ; Strategy Casey Barr, Tivas Gupta ; UXR Raphaela Schiefersteiner ; QA Ramon Acitores.

Liens de la page d'accueil (non modifiée) :

- Design : analyse UX concurrence Figma https://www.figma.com/design/lCJTFdlIirsgzNdIwasRFp/MetaMask-Gacha?node-id=1-2&p=f&t=aN0RDnTeeKDjQYdh-0 ; Replit v0 https://replit.com/t/metamask/repls/MetaMask-RWA-Gacha-and-Collectibles
- Documents de travail : Weekly sync Tracker https://docs.google.com/document/d/1bg7bmSCwxBbE8X4UN5j3arY-DjlXEEZMKausHju8lns/edit?tab=t.0 ; Gacha Delivery Runbook https://docs.google.com/document/d/1xIi_R5tJOhgIEd6zkBb_Qq9A0nL1Kx0eXI9i62xD588/edit?tab=t.0 ; Gacha opportunity Thesis https://docs.google.com/document/d/1mfjQxONloATFmwdd9nsHERRCM3LHyiMcC53x1cguJ8w/edit?tab=t.fcf2fjiri6c#heading=h.oqs7v5krrzun ; PRD https://docs.google.com/document/d/1woTijCAS6YBQ0IGdT-B1NHKxMkuHiZrVx96mc-L1Cgo/edit?tab=t.0 ; document sans titre https://docs.google.com/document/d/1ImtyhYLj55urweUPwh6sAc_26hH1XPWzT2jLtVOgMQw/edit?tab=t.0#heading=h.z22s1mu8il2u ; Partner selection alignment https://docs.google.com/presentation/d/1tDDpxI73XMVFfijregfM682ZOWBg96c73eQl4iSCVoI/edit?slide=id.g3f9fe3d8160_0_6#slide=id.g3f9fe3d8160_0_6 ; Legal Agreement https://docs.google.com/document/d/11a7L6aO5YeyfTyjD1wA_Fzaa5jiOGiiEwcRrH7gf82w/edit?tab=t.0#heading=h.47gqxdij3hfh
- Inputs : https://docs.google.com/document/d/12oO6XW835OeFOWODtsGF_Ga3LtbyFAE8/edit?rtpof=true&tab=t.0 ; https://docs.google.com/document/d/1vE1PVI_trKzoMzKxzWMlbha32vsrymfaSv2Wvlthr_A/edit?tab=t.0#heading=h.wcinlrklzalq ; https://docs.google.com/document/d/1feZJ1EcozcZDWHGRmgJmP9ENehWf2hpy4OVCV2VN6AY/edit?tab=t.0#heading=h.czvbrqi378xc (obsolète) ; https://docs.google.com/document/d/1rGKh838rfr_mA0Lxc8K-cdQw_iEOe7FT6zJV6wgHPOo/edit?tab=t.0 ; https://docs.google.com/spreadsheets/d/1WTeRe8tYsvnSUBMwMn4Z4YY13KxuyauH/edit?gid=1224258580#gid=1224258580 ; https://docs.google.com/document/d/15tVts3PX7ZDO4UlxcWFjm5npy_qA_bPnWuhMLPCK8NU/edit?tab=t.0#heading=h.6g9m47lmztmq
- Legacy Inputs : https://docs.google.com/document/d/1srp5OaE20OLMgKJ19NjatJ98fkEWVp4eGYXdgamB-Co/edit?tab=t.0 ; https://docs.google.com/document/d/1nejhb1bX7XADTZONJfU58SSvBlwnHtON7ytvzVFD850/edit?tab=t.0#heading=h.ta06ocxw0g5k
- Engineering : ADR (lien ancien ci-dessus) ; page brouillon https://consensyssoftware.atlassian.net/wiki/spaces/401705238543/pages/402036129793/?draftShareId=427b7b86-a3c2-4960-afc1-156cee18ecf4 ; Production readiness checklist https://consensyssoftware.atlassian.net/wiki/pages/resumedraft.action?draftId=402073223169&draftShareId=fd69df67-9bd0-4abb-a625-2783877ad91b ; QA https://consensyssoftware.atlassian.net/wiki/spaces/401705238543/pages/402198331441/?draftShareId=3f351653-5bb8-4051-ac06-e6001d2788d5
- Comptes rendus de réunions (brouillons partagés, espace 401705238543) : pages 402023284802, 402023907337, 402027315203, 402035671050, 402035867667, 402036588545, 402059427865, 402060050440 et entretiens internes 402044452871, toutes de la forme `https://consensyssoftware.atlassian.net/wiki/spaces/401705238543/pages/<id>/` (le `draftShareId` est sur la page d'accueil).
- Discovery Collector Crypt : marketplace https://collectorcrypt.com/marketplace/cards ; note interne https://consensyssoftware.atlassian.net/wiki/spaces/401705238543/pages/401931665544/?draftShareId=f18ccb05-d537-47ad-a9a7-be6902968cf0 ; documents partagés https://docs.google.com/document/d/1YuFNCF4GdTyyKROvpclnn7jB1ljma7hQPVVoRT-WuNo/edit?tab=t.0#heading=h.91gqqrqtoosx et https://docs.google.com/document/d/1G3arlaRGGUxjnlzQeaeJ6xcPpgKuAqzv5gr2nne5Ls0/edit?tab=t.0 ; fourni par Collector Crypt https://docs.google.com/document/d/1JKgL2_H14kZljKbez2yBf0fY89uSDsNm/edit#heading=h.t3rqjd5lvcy2
- Discovery Courtyard (non retenu) : https://courtyard.io/ ; notes 401932124200 et 401957289989 (espace 401705238543) ; doc Courtyard https://docs.google.com/document/d/1yuAqksLVxY7sl73yAdU8Mx0PdXQTDmwO34etTngVpuY/edit?tab=t.0#bookmark=id.mqny6m1kb5my
- Discovery Renaiss : https://www.renaiss.xyz/

### Collector Crypt

- API gacha : https://docs.collectorcrypt.com/gacha/api
- Buyback CC : https://docs.collectorcrypt.com/gacha/cc-buyback
- VRF : https://docs.collectorcrypt.com/gacha/vrf
- API EVM : https://docs.collectorcrypt.com/gacha/evm-api
- API facturée : https://docs.collectorcrypt.com/gacha/invoiced-api
- Pour les cas historiques, croiser la doc avec les réponses enregistrées dans `test/fixtures/` de l'API.

### Autres

- Incident Undici HTTP/2 : https://github.com/nodejs/undici/issues/6143
- Art CDN prévu : `https://static.cx.metamask.io/collectibles/packs/pack_partner/<code>.webp`, ex. `https://static.cx.metamask.io/collectibles/packs/pack_partner/pokemon_25.webp` (nom = ID fournisseur, sans dossier catégorie).

## 5. Historique et architecture

1. **POC Mobile.** Provider intégré à Mobile, PredictNext et Perps comme références, contrôleur local à Mobile. Le design est passé d'une barre flottante à une home Collectibles ouvrant des sous-sections (le POC), puis Jira a décidé le 25 novembre d'un shell **à quatre tabs** (Popular, Packs, Collection, Marketplace), changement au tap seulement, titre « Collectibles » constant. main suit les quatre tabs ; le POC garde son ancien shell.
2. **Backend dédié.** Listes triées, meilleures ouvertures sur sept jours, catégories MetaMask, exclusions de machines et lectures par wallet ont justifié Collectibles API. Le proxy séparé (GAC-26, annulé) est devenu un relay dans l'API (GAC-155). Décision 4 du 2 décembre : **tout le trafic partenaire passe par le relay**, appels directs tolérés jusqu'au déploiement.
3. **Réduction du périmètre des reviews.** Les changements Engine et store demandent des approbations externes : une PR minimale a enregistré classes et services, puis le métier a été extrait en branches empilées dans `app/components/UI/Collectibles/`. `collectibles-rest` garde le POC complet. Les branches 2.x, 3.x et `collectibles-5-data-layer` expliquent l'historique.
4. **Snap.** Quatre étapes, une par format NFT, avec tests par format : 1 achat (mergé), 2 buyback cNFT et Core Bubblegum, 3 Metaplex Core, 4 NFT et pNFT.
5. **API.** NestJS et Fastify, TypeScript, Zod et DTO Nest pour validation et OpenAPI, Drizzle ORM sur PostgreSQL 16, Redis et BullMQ pour la file d'ingestion et le quota, NATS JetStream pour les événements. L'API, trois workers (`live`, `history`, `publisher`) et une Lambda partagent un projet avec des points d'entrée séparés. (Ce choix suit le template MMCX, il prime sur les préférences personnelles génériques d'Édouard pour ce dépôt.)

### Couches Mobile

- **Hooks** : exposent données et commandes à l'UI.
- **Data Services** : lectures, cache, invalidation (`CollectiblesApiDataService`, `CollectiblesSocialApiDataService`).
- **Provider Pack Partner** : achat et vente, appelle directement le client. Un retry automatique de lecture ne doit jamais rejouer un paiement.
- **Contrôleur** (`CollectiblesController`) : journal de reprise persistant, workflow durable. Activé dans Engine seulement à l'étape 5.9.
- **Clients** : `PackPartnerApiClient` (HTTP réel, direct partenaire aujourd'hui), `CollectiblesApiClient` et client Social (interfaces, **seuls des clients mock existent**, injectés par `collectibles-data-services-init.ts` dans tous les builds).

### API : routes métier

| Route                                                                             | Usage                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /v1/pack-types`, `GET /v1/pack-categories`                                   | Catalogue éligible, catégories MetaMask avec `sortOrder`, tris prix, volume, ouvertures, featured, ratio Epic. Tri obligatoire, fenêtre de sept jours par défaut. Départage : prix puis ordre de catégorie (changement local du 2 décembre). |
| `GET /v1/pack-types/{packType}/stats`, `GET /v1/cards/{cardId}/stats`             | Activité et série depuis la dernière Epic, stats d'une carte.                                                                                                                                                                                |
| `GET /v1/packs`, `GET /v1/packs/{packId}`                                         | Greatest Hits (ouvertures, période, catégorie, type, rareté, tri par insured value historique). Même objet Pack partout.                                                                                                                     |
| `GET /v1/wallets/{address}/packs`, `GET /v1/wallets/{address}/stats`              | Historique paginé et stats d'une adresse.                                                                                                                                                                                                    |
| `GET /v1/wallets/stats`, `GET /v1/wallets/pokedex`, `GET /v1/wallets/leaderboard` | Multi-adresses et classement.                                                                                                                                                                                                                |
| `POST /v1/wallets/stats/batch`, `POST /v1/wallets/pokedex`                        | Lectures groupées réservées au client Social.                                                                                                                                                                                                |

**Relay** `/v1/relay/pack-partner/` (liste blanche dans le code) : GET `machines`, `status`, `getAllWinners`, `getNfts`, `pack/status`, `buyback/available`, `buyback/check`, `cards/{wallet}` ; POST `generatePack`, `generateYoloPacks`, `submitTransaction`, `openPack`, `buyback`. Le serveur injecte les credentials partenaire. Les workers appellent le client partagé directement.

**Catalogue et cache.** Rafraîchissement des machines et odds sous verrou PostgreSQL, fraîcheur 5 min, dernière observation valide utilisable 15 min après échec, cache mémoire par réplique de 2 s (256 entrées). Catégories, associations et machines bloquées se modifient par migration ; un modèle nouveau arrive dans `others`. LaunchDarkly plus tard.

**Chemin d'écriture.** Webhook Helius vers Lambda, file Redis, worker `live` ; worker `history` lit le RPC Helius (passé et rattrapage) ; écriture atomique de la révision du pack, des projections et de l'outbox ; worker `publisher` vers JetStream (`collectible.v1.pack.opened`, `collectible.v1.pack.buyback`, déduplication `packId:revision`). Événements en double ou dans le désordre (buyback, open, buy) : un rejeu préserve les faits vérifiés et compte chaque ouverture une fois.

| Donnée                       | Règle                                                                                                                                                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packs.snapshot` et colonnes | JSONB typé ; `purchase_amount_base_units`, `insured_value_base_units`, `buyback_amount_base_units`, `realized_pnl_base_units`, IDs de transaction, `stage_signers`. Nouvelle projection = migration de remplissage. |
| Montants                     | Base units en base, chaînes d'entiers à six décimales en HTTP. PnL réalisé utilisateur = rachat confirmé moins achat vérifié, sinon null. NATS v1 garde des décimaux historiques.                                   |
| Carte et cadeau              | `asset_metadata` = dernier document NFT complet ; insured value et rareté du tirage historiques ; gift relié par `gift_transaction_id` à `pack_gifts.transaction_id`.                                               |
| Pokédex                      | Zéro, une ou plusieurs espèces par carte ; `aggregate_wallet_pokedex_species` ; classement sur `aggregate_wallet_stats.pokedex_species_count`.                                                                      |
| Intégrateur                  | Préfixe du mémo, table `integrations` par migration, hypothèses dans `drizzle/0020_mainnet_integration_names.sql`.                                                                                                  |

**Accès.** Cible Mobile : access token MetaMask Auth via `AuthenticationController:getBearerToken`, vérifié localement par l'API via JWKS Hydra. Social a un credential de service. Quota Redis après authentification : 300 req/min par wallet, 3 000/min pour Social. La clé partenaire directe dans Mobile est un contournement temporaire réservé au devnet local.

**Backfill.** `./scripts/history --native prod status` (ajouter `--watch`), `start` pour lancer ; `test` = devnet, `prod` = mainnet ; `--native prod` cible une base PostgreSQL **locale** de données mainnet. Profils `~/.local/share/collectibles-history/{test,prod}/worker.env`. Dernier réglage prod : 25 enrichissements, pages de 200, intervalle 0 ms. Relevé du 1er décembre 23 h 22 : 8 510 102 packs, 4 signers historiques sur 6 terminés. Migrations immuables, ajouter en avant. Seed devnet : 92 658 packs (30 novembre), archive sous `va-mmcx-collectibles-api-infra/envs/dev/seeds/` (ignoré par Git). Édouard relance généralement lui-même le worker.

**Analytics.** Branche Segment : _Collectibles Entry Viewed_, _Screen Viewed_, _Pack Interaction_, _Pull Shared_, _Error Encountered_ ; `source` = surface (`wallet_home`, `collectibles_home`), `entry_point` = entrée initiale, `purchase_id` et `pull_id` proposés. Aucun événement Collectibles n'est encore émis par Mobile.

**Flag.** Flag distant versionné `collectiblesEnabled`. Intégration des services, disponibilité du backend et ouverture du flag sont trois jalons distincts.

## 6. État des branches et PR (vérifié le 2026-12-02)

### MetaMask Mobile

`origin/main` à `9433cfa9f88` (2 décembre, 09 h 51 UTC). L'audit règle par règle a été fait sur `9cd86d64fc3` (ancêtre). Checkout courant : `0xEdouardEth/collectibles-rest`.

| PR                                                     | Titre                                                        | État                                                                 | Branche                                                   |
| ------------------------------------------------------ | ------------------------------------------------------------ | -------------------------------------------------------------------- | --------------------------------------------------------- |
| https://github.com/MetaMask/metamask-mobile/pull/39936 | initialize module and controller (GAC-26 à l'époque)         | Mergée                                                               | `0xEdouardEth/gacha-module-init`                          |
| https://github.com/MetaMask/metamask-mobile/pull/40110 | add Pack Partner API client                                  | Mergée                                                               | `0xEdouardEth/collectibles-2.1-pack-partner-client`       |
| https://github.com/MetaMask/metamask-mobile/pull/40748 | wire the Pack Partner provider and three data services       | Mergée                                                               | `0xEdouardEth/collectibles-3.1-pack-partner`              |
| https://github.com/MetaMask/metamask-mobile/pull/41019 | buy sheet tweaks (mock cap 20)                               | **Mergée le 2 décembre 00 h 29 UTC**                                 | `n3ps/buy-sheet-tweaks`                                   |
| https://github.com/MetaMask/metamask-mobile/pull/41047 | hook up Pay With sheet                                       | **Mergée le 2 décembre 08 h 55 UTC**                                 | `n3ps/collectibles-pay-with-sheet`                        |
| https://github.com/MetaMask/metamask-mobile/pull/40550 | add collection tab                                           | Ouverte                                                              | `n3ps/collectibles-collection-tab`                        |
| https://github.com/MetaMask/metamask-mobile/pull/40774 | add pack detail screen                                       | Ouverte                                                              | `n3ps/collectibles-pack-detail`                           |
| https://github.com/MetaMask/metamask-mobile/pull/41012 | 5.1 implement Pack Partner data service                      | Ouverte sur main                                                     | `0xEdouardEth/collectibles-5.1-pack-partner-data-service` |
| https://github.com/MetaMask/metamask-mobile/pull/40929 | cover Engine registration and provider wiring                | Draft sur main                                                       | `0xEdouardEth/collectibles-4-registration-tests`          |
| https://github.com/MetaMask/metamask-mobile/pull/40984 | activate durable Pack Partner workflows in Engine            | Draft, base `0xEdouardEth/collectibles-5-data-layer` (ancienne base) | `0xEdouardEth/collectibles-6-engine-activation`           |
| https://github.com/MetaMask/metamask-mobile/pull/40982 | implement data services, provider and hooks (grande PR data) | Fermée                                                               | `0xEdouardEth/collectibles-5-data-layer`                  |

Conséquence : les entrées de `CHANGES.md` sur PR 41047 (Pay With par défaut sur le plus gros solde au lieu de USDC Solana, chip « No fees » pour tout token) et PR 41019 (mock cap 20 alors que le client rejetait plus de 5) portent désormais sur du code **présent sur main**.

Pile locale (préfixe `0xEdouardEth/`), linéaire, basée sur `f7e3c5e2b2d` (56 commits derrière `origin/main`) :

| Étape | Branche                                      | Tête                                                                  | Remote                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----- | -------------------------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 5.1   | `collectibles-5.1-pack-partner-data-service` | `85c6f31df95`                                                         | Le remote (PR 41012) a en plus un merge de main (`655f4cc590e`) : la locale est derrière son remote.                                                                                                                                                                                                                                                                                                      |
| 5.2   | `collectibles-5.2-pack-partner-provider`     | `5ecbfdd3e6a`                                                         | Non poussée                                                                                                                                                                                                                                                                                                                                                                                               |
| 5.3   | `collectibles-5.3-controller`                | `445757d3056`                                                         | Non poussée                                                                                                                                                                                                                                                                                                                                                                                               |
| 5.4   | `collectibles-5.4-pack-partner-hooks`        | `645d554a06c`                                                         | Non poussée                                                                                                                                                                                                                                                                                                                                                                                               |
| 5.5   | `collectibles-5.5-api-client`                | `1c0bb01aa65`                                                         | Non poussée                                                                                                                                                                                                                                                                                                                                                                                               |
| 5.6   | `collectibles-5.6-api-data-service-hooks`    | `eee14520488`                                                         | Non poussée                                                                                                                                                                                                                                                                                                                                                                                               |
| 5.7   | `collectibles-5.7-social-client`             | `5b84e51098d`                                                         | Non poussée                                                                                                                                                                                                                                                                                                                                                                                               |
| 5.8   | `collectibles-5.8-social-data-service-hooks` | `10298046671`                                                         | Non poussée                                                                                                                                                                                                                                                                                                                                                                                               |
| 5.9   | `collectibles-5.9-engine-activation`         | **`b7a14b8c662`**, créée le 2 décembre                                | **Non poussée.** Cherry-pick du commit d'activation de la PR 40984 sur 5.8 : persistance du contrôleur (`app/store/persistConfig/collectiblesPersistence.ts`), workflow, état initial ; 17 fichiers, dont `package.json` et `yarn.lock` (2 lignes chacun). 6 suites sur 7 passent (98 tests) ; `Engine.test.ts` ne charge pas faute de `@metamask/mfa-recovery-controller` local. Remplacera la PR 40984. |
| REST  | `collectibles-rest`                          | `5079a98e661` (= 5.8 + 1 commit « retain remaining POC integration ») | Divergée de `origin/0xEdouardEth/collectibles-rest` (`0f422543b53`) : 29 commits d'avance, 9 de retard.                                                                                                                                                                                                                                                                                                   |

Modifications faites le 2 décembre sur `collectibles-rest`, committées dans `754be581791` (« fix: align collectibles data and display », 47 fichiers) ; le dossier `collectibles-rules/` est committé dans `1cf3d000346` :

- Exports restaurés (le POC compile de nouveau) : `getCardValue`, `getBuybackDisplay`, `BuybackDisplay`, `isOperationResumable`, `getCollectiblesCommentTarget`, ré-export `useCollectiblesFollow`.
- Valeur d'une carte = Insured Value (`getCardValue`), le libellé « Asking price » a disparu.
- `MAX_MULTIPACK_COUNT = 20` (client, provider, feuille POC), `mockMaxPackQuantity` aligné, presets 1, 5, 10.
- Contrat API au format wire : `getPackTypes` renvoie des base units, conservées jusqu’à l’affichage (le mapper `toPackCatalogue` a été supprimé le 3 décembre) ; `CatalogueCategory.sortOrder` ; `amountUsd` et `spentUsd` non nulls en base units ; `pokedexEntryIds`, `giftTransactionId` ; helper `usdFromBaseUnits` ; mock client réécrit au format wire avec les départages de l'API.
- Volume du profil collectionneur corrigé (il était un million de fois trop grand).
- Section Home placée entre Perps et Predict (`Homepage.tsx`), tabs au tap seulement (`HomeView.tsx`), prix « $25 », « $28.50 », « $1,000 » (`utils/packPrice.ts`, `packPriceFormatOptions`).
- Buyback : `buybackExpiresAt` parsé et porté en `expiresAt` sur l'offre ; `utils/buybackCountdown.ts` (`getBuybackTimeLeft` : « 72h left » arrondi au supérieur, minutes sous une heure, jamais zéro) ; `hooks/useBuybackTimeLeft.ts` (rafraîchi chaque minute et au retour au premier plan) ; zone buyback du reveal et de la page carte : « [n]h left » ou « [n]m left », libellé « [time] to accept buyback », remplacé par « This card can't be sold back anymore. » quand la fenêtre se ferme à l'écran.
- `locales/languages/en.json` modifié. ESLint et Prettier passent sur les 47 fichiers. 1 310 tests passent ; les suites Home order et tabs sont écrites mais ne chargent pas localement.
- Plusieurs de ces changements appartiennent à des étapes de la pile : plafond et `expiresAt` en 5.1, contrat et mock en 5.5 et 5.6. Ils devront y être déplacés.

Branches locales `n3ps/*` : `collectibles-buy-sheet`, `collectibles-home-states`, `collectibles-landing-route`, `collectibles-pack-data`, `collectibles-routes` (travail d'un autre développeur, ne pas modifier).

### internal-snaps

| PR                                                  | Titre                                                  | État                           |
| --------------------------------------------------- | ------------------------------------------------------ | ------------------------------ |
| https://github.com/MetaMask/internal-snaps/pull/655 | add guarded Pack Partner purchase signing              | Mergée (main `dc9bb736`)       |
| https://github.com/MetaMask/internal-snaps/pull/729 | add guarded Pack Partner compressed NFT buybacks       | Ouverte (branche 2)            |
| https://github.com/MetaMask/internal-snaps/pull/609 | add guarded Pack Partner signing (ancienne PR globale) | Ouverte, à fermer ou remplacer |

Branches : 2 `collectibles-2-pack-partner-cnft-core` (`949bef2e`, 0 derrière main, 1 devant, poussée) ; 3 `collectibles-3-pack-partner-core` (`ea192380`, 51 derrière main, 3 devant, locale) ; 4 `collectibles-4-pack-partner-nft-pnft` (`2ce555f0`, 51 derrière, 4 devant, locale). Les 3 et 4 partent d'une base du 19 novembre avec l'ancienne version des commits achat et cNFT : reporter leur contenu sur la branche 2 actuelle sans réintroduire l'ancien signer. Sauvegarde locale `backup/collectibles-1-before-rebase-20261201`. Mobile main pine `@metamask/solana-wallet-snap` `^7.3.0` ; `collectibles-rest` utilise `file:../internal-snaps/packages/solana-wallet-snap` (à ne jamais pousser).

### API, infra, workload

- `va-mmcx-collectibles-api` sur `0xEdouardEth/collectibles-pack-discovery` (`2983dda`). Non commité, antérieur au 2 décembre : correctif HTTP/1.1 du worker history contre l'idle timeout HTTP/2 d'Undici sur Node 26.13.1 (`src/workers/history/http-dispatcher.ts` nouveau, `main.ts`, `compose.history.yml`, `scripts/check-history-network.cjs`, `docs/guides/history-seed.md`, `package.json`, `yarn.lock`). Non commité, du 2 décembre : relay `count` 1 à 20 (`src/shared/pack-partner/partner-request.schema.ts`) ; migration `drizzle/0023_category_popularity_order.sql` et snapshot (Pokémon 1, One Piece 2, Disney Lorcana 3, Dragon Ball Z 4, Riftbound 5, Anime 6, Sports 7, Baseball 8, Basketball 9, Football 10, Soccer 11, Watches 12, Others 99 ; l'ordre après Pokémon est une proposition à valider par le propriétaire du mapping) ; `sortOrder` dans `GET /v1/pack-types` et `GET /v1/pack-categories` ; départage prix puis ordre de catégorie sur tous les tris ; `resources/categories.json`, `contracts/openapi.json` régénéré, tests. Suite d'intégration : 29 suites, 449 tests verts.
- infra (`019a5e8`) et workload (`c4fbb5d`) sur la même branche, propres, sans remote.
- Social : `va-mmcx-social-api` sur `0xEdouardEth/collectibles-social-integration` (`177b3787`) avec modifications locales de `docs/collectibles.md` et `packages/collectibles-api/index.ts` et `.spec.ts` ; infra `e5fea3e` et workload `e9e991a` propres.
- `collectibles-assets` sur `init` (`2320a1e`) ; `segment-schema` sur `eb/gac-23-collectibles-events` (`ed69e19c`).

## 7. Décisions produit

### Décisions du 2026-12-02 (priment sur toute spec antérieure)

| #   | Sujet                       | Décision                                                                                                                                                                                           | Effet                                                                                                                                                                                                                                                                              |
| --- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Packs listés                | Tous les packs d'une machine publique (machines MetaMask dans une version ultérieure), sauf machine sur liste de blocage, en code ou en base par migration pour l'instant, LaunchDarkly plus tard. | Le comportement API (public, ouvert, en stock, moins blocklist) est la règle ; pas de liste approuvée. Un pack bloqué doit aussi être refusé à l'achat. Mobile ne doit pas lister les packs directement depuis le partenaire. Règles FND-028, FND-029, FND-038, PACK-004, API-007. |
| 2   | Offre et fenêtre de buyback | Offre figée à l'ouverture, 72 h à partir de l'ouverture. À confirmer avec Collector Crypt.                                                                                                         | Utiliser `buybackExpiresAt` de `buyback/available`, jamais `lastTransferredAt` ni l'horloge du téléphone. La doc ne dit pas si le montant est figé. Fait côté POC (section 6). Règles BB-004, BB-010, CARD-012, API-068.                                                           |
| 3   | Packs payés non ouverts     | Indexés par l'API. Dans Mobile, ouvrables tant qu'ils ont moins de 2 h ; ensuite l'utilisateur attend le remboursement Collector Crypt (éligible à 2 h 10, run horaire, vers le compte payeur).    | Il faut un état « remboursement en cours » et un état final pour un achat soumis jamais arrivé. Règles ERR-018, API-091, PROV-024.                                                                                                                                                 |
| 4   | Transport partenaire        | Toujours via le relay MetaMask (`/v1/relay/pack-partner/*`). Appels directs tolérés jusqu'au déploiement de l'API.                                                                                 | Le client Mobile doit recevoir la base URL du relay et le bearer MetaMask, et cesser de lire un 404 du relay comme un résultat métier. Règles RELAY-021, ADR-002, BUY-037, BUY-044.                                                                                                |
| 5   | Maximum par achat           | 20 packs, à revoir selon la performance : chaque transaction présignée doit être signée et soumise avant expiration.                                                                               | Passé de 5 à 20 dans le client, le provider et le schéma relay (fait localement). Le partenaire accepte 100. Règles BUY-017, API-088, RELAY-014, SNAP-019.                                                                                                                         |
| 6   | « Add Funds »               | Jira a raison : solde insuffisant affiche « Add Funds » via MetaMask Pay.                                                                                                                          | MetaMask Pay ne sait pas encore livrer d'USDC sur Solana (epic CONF-1882) : mis de côté. En attendant, achat désactivé si fonds insuffisants. Règles FUND-007 à FUND-012.                                                                                                          |
| 7   | Holds Legal                 | Validés (Epic vs Odds, Insured Value dans le solde Home, libellés). La valeur d'une carte est son Insured Value.                                                                                   | « Epic vs Odds » peut être construit en design complet (jauge, couleurs, tri). L'Insured Value compte dans le solde total Home et sa variation quotidienne. Règles EPIC-022, FND-042, PACK-048, PORT-011, PORT-012, VAL-005.                                                       |

Également décidé le 2 décembre : les catégories portent un ordre de popularité stocké en base et renvoyé en `sortOrder` ; les types Mobile suivent le format wire de l'API (base units USD, six décimales).

### Décisions antérieures toujours valides

- 25 novembre (GAC-72) : quatre tabs en haut, tap uniquement, titre constant, changement de tab sans entrée d'historique, Back quitte le module.
- GAC-77 (commentaires récents) : quantité 1, 5, 10, Max avec slider, pas de +/- ; « Max » sans nombre, calculé ; « Total » souligné en pointillés ouvre « Price details » ; chip « No Fees » seulement pour USDC sur Solana ; MetaMask Pay inclus dans la cible.
- GAC-74, GAC-113 : pas de recherche ni de Social dans l'onglet Packs ; nom et prix sous les packs.
- GAC-75 : pas de graphique ni de PnL en Core ; icône History visible mais inerte ; pas d'icône Gachadex.
- GAC-79 : après vente, bouton « Open again ».
- GAC-90 : sections réduites du détail carte ; ne pas réintroduire l'ancien Pricing de GAC-85.
- 1er décembre (product owner) : pour l'API, le dépôt fait foi ; les écarts de chemins avec Jira ne sont pas des défauts (l'entrée CHG-E1-1 est retirée).

### Points encore ouverts

Issus de l'audit 2 (D-01 à D-10) et non tranchés le 2 décembre : méthode de la variation quotidienne en présence d'achats, transferts et ventes ; devise de « Market value » sur reveal et détail ; fenêtre par défaut de Greatest Hits Advanced et traitement d'un catalogue retiré ; durées et animations (See more, slash, zoom) ; contenu de History, historique de valeur, Explore, leaderboard UI, onboarding, Turbo, résumé batch, redeem, transfert, marketplace ; âge, régions, disclaimer partenaire, lien Provably fair ; effet d'un transfert sur l'offre de buyback ; ordre des catégories après Pokémon ; confirmation par Collector Crypt du point de départ de la fenêtre et du caractère figé de l'offre. Les règles correspondantes sont marquées « Decision needed » dans `RULES.md`.

## 8. Invariants Mobile, Snap et API

- **Paiement et buyback.** Avant d'envoyer, écrire durablement le mémo original, le marqueur de soumission et la signature si disponible, séparément pour chaque pack d'un multipack. Une erreur disque arrête l'envoi. Les octets signés restent en mémoire.
- **Reprise.** Interroger `pack/status` avec le mémo original et vérifier la signature sur Solana. La reprise ne signe ni ne soumet jamais une seconde fois. Un pack payé reste en attente jusqu'à livraison, paiement Turbo ou remboursement confirmé. Persister le lien mémo et mint avant de retirer l'opération ; il survit au reveal et au reçu de 24 h tant que le rachat est possible. Journal isolé par provider, réseau et compte, effacé au reset du wallet. Offres de buyback en mémoire seulement. La reprise ne tourne aujourd'hui qu'au déverrouillage du wallet.
- **Collection et soldes.** Persister le dernier inventaire **complet** (pages de 500, déduplication par mint, remplacement après la dernière page valide). La somme des insured values en USD alimente la part Collectibles du portefeuille ; _My Collection_ convertit dans la devise MetaMask ; les prix de packs restent en dollars. Inconnu n'est pas zéro (affiché `-`) ; une lecture échouée ne vaut pas zéro. Une carte vendue doit disparaître de la collection et de sa valeur à la confirmation.
- **Signature Snap.** `signPackPartnerBuy` et, sur les branches suivantes, `signPackPartnerBuyback` sont réservées au client MetaMask via `onClientRequest`. Paramètres requis, montant positif en base units, réseau autorisé, présignature partenaire, simulation et vérification des effets avant signature. Achat : legacy et v0 acceptés, v1 rejetée ; débit USDC et bénéficiaire conformes à l'intention ; frais plafonnés à 100 000 lamports si l'utilisateur paie, débit SOL nul si le partenaire sponsorise. Le caller indique le standard NFT attendu au buyback ; `unknown` échoue.
- **Unités.** Montants signés et réglés en entiers base units. Aucune valeur d'affichage ne doit reconstruire un montant signé.
- **Isolation.** Identités et caches isolés par réseau, compte, fournisseur ; aucune donnée devnet ne doit alimenter mainnet.
- **API.** Migrations immuables ; dériver les types de Zod et Drizzle ; JSDoc multiligne ; tester rejeu, double comptage, ordre inversé, panne et reprise, isolation, montants, pagination stable. Si le contrat change, synchroniser OpenAPI et AsyncAPI, exemples Bruno, tests, mocks Mobile, client Social.
- **UX.** Skeletons pendant le chargement, état vide si aucune machine, état d'erreur hors ligne (pas de skeletons sans fin). Flux des ouvertures publiques en polling (une seconde, 20 dernières cartes). Sélection en test par testID dédié ou clé de traduction.
- **Conventions Mobile.** Changements de feature dans `app/components/UI/Collectibles/` ; isoler Engine et store (reviews externes) ; patterns PredictNext et Perps ; composants du design system ; pas de barrels `index.ts` hors composants ; lire le skill `mms-mobile-testing` pour les tests ; appliquer la matrice device capability (`app/util/deviceCapability/README.md`).

## 9. Règles et modifications : où et comment

### Fichiers

| Fichier       | Contenu                                                                                                                                                                                                                                                                                                                                              | Emplacement                                                                                                                                                   |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HANDOVER.md` | Ce document.                                                                                                                                                                                                                                                                                                                                         | `/Users/edouard/Code/MetaMask/metamask-mobile/collectibles-rules/`                                                                                            |
| `RULES.md`    | Catalogue fusionné des règles : une entrée `#### <ID> <titre>` par règle avec `Rule`, `Where`, `Sources` (tickets Jira en URL complète), `Spec status`, `Phase`, `Data needed`, `Conflict`, `Notes`. Environ 1 423 règles de l'audit 1 plus les règles de l'audit 2 rattachées ou numérotées à la suite, plus les règles `-X` trouvées dans le code. | même dossier, et copie sur https://consensyssoftware.atlassian.net/wiki/spaces/EO/pages/402207997955/Rules (source de vérité lue et tenue à jour par les LLM) |
| `CHANGES.md`  | Changements requis par dépôt et cible (MAIN et PR ouvertes, pile 5.x, REST, API, Snap, Replit), entrées `CHG-...` avec priorité (P0 sprint 2 ou défaut d'argent ou de sécurité, P1 sprint 3, P2 sprint 4, Decision first), section Progress (fait, à faire, plus tard).                                                                              | même dossier                                                                                                                                                  |
| Ancien état   | `business-rules.md`, `required-changes.md`, `chapters/A` à `F`, `audits/`, `sources/`                                                                                                                                                                                                                                                                | même dossier, remplacés par la fusion                                                                                                                         |

Le dossier `collectibles-rules/` est committé sur la branche `0xEdouardEth/collectibles-rest` et sert de **bible** des règles métier. Il ne fait pas partie des PR de la pile 5.x ni des PR vers main : ne l'y ajouter que sur demande explicite.

Préfixes de règles par chapitre : A Fondations et packs (FND, NAV, HOME, ONB, PACK, PDET, POP, EPIC) ; B Découverte et social (LIVE, HITS, LEAD, DEX, BADGE, EXPL, SRCH, SOC) ; C Achat et reveal (BUY, FUND, FEE, OPEN, REV, RES, SKIP, BATCH, AUTO, SEL, ERR, RPL) ; D Collection et cartes (COLL, CARD, CFS, BB, SOLD, PORT, VAL, HIST, PUB, SPIN, XFER, RDM, MKT) ; E Données et sécurité (API, RELAY, PROV, DATA, ADR, SNAP, FLAG, ASSET, ANA). L'audit 2 utilisait des IDs à deux chiffres (`NAV-01`, `BUY-05`, D-01 à D-10, M-01 à M-15, A-01 à A-06, S-01, S-02, R-01 à R-03, X-01, X-02) : ils sont mappés vers nos IDs, l'ancien ID est cité dans l'entrée.

### Ordre de priorité

1. Décisions produit du 2026-12-02 et déclarations ultérieures du product owner.
2. Tickets Jira des sprints, commentaire daté le plus récent d'abord. Pour l'API et le relay, le dépôt API prime sur GAC-140 à GAC-155.
3. Confluence, puis le prototype Replit (règles marquées `Replit only`).
4. Désaccord de faits : vérifier la source citée, garder ce qu'elle soutient, consigner l'autre en `Conflict:` (« Audit 2 said ... »). Ne jamais supprimer un désaccord en silence.

### Mise à jour

- Ne jamais renuméroter ni réutiliser un ID ; une règle retirée garde son ID avec le statut `Withdrawn` et la raison.
- Nouvelle règle : prochain numéro libre après le dernier ID du préfixe dans son chapitre. Règle trouvée seulement dans le code : suffixe `-X` jusqu'à confirmation.
- Nouvelle décision : l'ajouter avec sa date, mettre à jour le `Spec status` des règles concernées et citer la décision.
- Conflit : ligne `Conflict:` avec les deux positions et leurs sources ; si une décision est nécessaire, statut `Decision needed`.
- Changement fait : déplacer l'entrée dans Progress de `CHANGES.md` (où, commit ou « non commité », vérification), sans supprimer l'entrée.
- Reporter sur la page Confluence Rules toute modification de `RULES.md`, dans la même session.

## 10. Ce qui est fait, ce qui reste

### Fait

- main : shell quatre tabs, section Home, carrousel de packs populaires, section Epic, onglet Packs, buy sheet (slider, presets), Pay With sheet (#41047), plafond mock 20 (#41019). Tout sur mocks (packs « Lorem ipsum », solde « USDC ($950.22) », bouton principal sans handler).
- Pile 5.1 à 5.8 : client, provider, contrôleur et journal, hooks Pack Partner, contrats et mocks Collectibles API et Social, data services et hooks. Solide sur l'idempotence, la réconciliation avant retry et la conservation des opérations payées.
- 5.9 : activation Engine (locale).
- POC : boucle complète (achat, ouverture, reveal, résultat, buyback, collection, pages carte, recherche, onboarding) ; travail du 2 décembre listé section 6.
- API : toutes les lectures et les 13 opérations relayées, auth, quotas ; travail du 2 décembre listé section 6.
- Snap : achat gardé publié sur main (pas encore dans une release consommée par Mobile).

### À faire ensuite (ordre de `CHANGES.md`)

1. Pill de compte à rebours sur les tuiles Collection (« Buyback · [n]h left ») et bascule du bouton principal de la page carte à l'expiration ; la pill de PR 40550 arrondit à l'inférieur et doit utiliser `getBuybackTimeLeft` et `offer.expiresAt`.
2. Remplacer tap plus feuille de confirmation par un swipe unique (« Accept buyback · [amount] ») sur la carte révélée et la page carte. Aucun composant swipe n'existe encore.
3. Garder le loader jusqu'à confirmation d'une vente lente au lieu d'afficher un échec (5.2, REST).
4. Packs payés non ouverts : état « remboursement en cours » après 2 h, état final pour un achat soumis jamais arrivé, visibilité API pour l'acheteur (5.2, 5.3, REST, API).
5. Brancher la buy sheet de main sur le flux d'achat et retirer `PackPurchaseSheet` du POC.
6. Pousser `collectibles-5.9-engine-activation` et ouvrir sa PR (remplace 40984) ; rebaser `collectibles-rest` dessus ; déplacer les changements de niveau pile dans 5.1, 5.5 et 5.6. Toute poussée attend l'accord d'Édouard.
7. `yarn install` pour faire charger les cinq suites manquantes.
8. Snap : reconstruire 3 et 4 sur la branche 2 ; publier une release avec les méthodes gardées ; protéger ou interdire `signAndSendTransactionWithoutConfirmation` et `signAndSendTransaction` pour les transactions présignées par le partenaire ; ne jamais envoyer un standard NFT inconnu.
9. Main : remplacer les mocks par les hooks data service (clé de requête par compte), retirer le Social des surfaces v1, art servi depuis le CDN MetaMask avec fallback neutre, « Just opened » et ligne Portfolio (arrivent avec la pile).
10. API : rendre l'achat d'un pack bloqué impossible via le relay ; restreindre la lecture des montants et PnL d'un wallet tiers ; compteurs since-Epic par rareté ; `maxValue` (aujourd'hui borne de la bande Epic, pas la meilleure carte) ; nom structuré, année, grader et image dos des cartes indexées.

### Plus tard

- Client Pack Partner via le relay avec bearer MetaMask et fin du 404 lu comme résultat (quand le relay est déployé).
- Vrai client HTTP Collectibles API (contrat déjà aligné) et Social.
- « Add Funds » via MetaMask Pay (non publié pour Solana).
- Analytics Collectibles dans Mobile (aucun événement défini en Jira).
- Mise en production API : `README.md#todo-before-production`, rôles cibles, artefacts S3 (placeholders dans les charts), couverture historique partenaire, droits d'usage des données et images du Pokédex, ouverture du flag.

## 11. Environnement et commandes

- **Node Mobile** : les fonctions zsh `node`, `yarn`, `npm`, `npx` cassent dans Bash. Préfixer : `unset -f node yarn npm npx; export PATH="$HOME/.nvm/versions/node/v24.22.1/bin:$PATH"`.
- **Node API** : Node 26 (`/opt/homebrew/bin/node`, v26.13.1 aussi sous nvm).
- **`rm` est désactivé** : utiliser `trash`.
- **Mobile** : `yarn` uniquement. Tests : `node_modules/.bin/jest --coverage=false --maxWorkers=3 <fichiers>`. Lint : `yarn lint`, `yarn lint:tsc`, `yarn format:check`. Avant commit : `yarn lint-staged` sur les fichiers indexés ; avant le premier push : Prettier, oxlint et ESLint sur les fichiers changés (voir `AGENTS.md`). iOS : `yarn install:ios:dev` puis `yarn watch`, ne pas compiler en natif.
- **`node_modules` Mobile périmé** : `@metamask/mfa-recovery-controller` et `react-native-reanimated-carousel` manquent, cinq suites (dont `Engine.test.ts`, ordre Home, tabs) ne chargent pas avant `yarn install`.
- **API** : `yarn typecheck`, `yarn lint`, `yarn test:integration` (Docker requis), `yarn docs:api` pour régénérer `contracts/openapi.json`. L'étape de build d'image Docker échoue sur un token JFrog expiré (sans lien avec le code).
- **Backfill** : `./scripts/history --native prod status|start` depuis la racine de l'API ; PostgreSQL natif persistant sur le Mac.
- **Vérification de l'état** : `git -C <repo> status --short`, `git -C <repo> log --oneline -3 <branche>`, `git -C <repo> branch -a | grep collectibles`, `gh pr list --repo MetaMask/metamask-mobile --search collectibles --state open --json number,title,headRefName,url`, `gh pr list --repo MetaMask/internal-snaps --search "pack partner" --state all --json number,title,state,url`.
- **Atlassian** : outils MCP Atlassian (`getConfluencePage`, `searchJiraIssuesUsingJql`), cloudId `consensyssoftware.atlassian.net`. Lecture seule sauf demande explicite.

### Préférences de travail du product owner

- Aucun commit, push ou staging sans demande explicite.
- Réponses de chat en français ; documents et code en anglais ; pas de tirets cadratins ; pas d'emojis.
- Portée minimale : changer le strict nécessaire, signaler les divergences entre branches plutôt que les « corriger » au passage.
- Pour un changement local seulement, ne jamais toucher `ios/`, la ligne `expo` de `package.json`, `yarn.lock`, ni `.yarn/`.
- Il veut des critiques franches et des verdicts honnêtes, pas une confirmation de ses hypothèses.

## 12. Pièges

1. **Deux shells, deux feuilles d'achat.** main a quatre tabs (`HomeView`) et `BuySheetView` ; le POC a un hub à trois raccourcis (`routes.tsx`, `CollectiblesHome`) et `PackPurchaseSheet`. Ne pas merger `collectibles-rest` comme une couche de plus : assembler les données de la pile avec l'UI de main et supprimer les parcours concurrents.
2. **Mocks.** Autorisés sur main au sprint 2, remplacés à la frontière client (hooks data service), jamais copiés depuis Replit, et jamais visibles en production (le flag ne doit pas s'ouvrir sur des mocks). Le catalogue mock est vide sur mainnet.
3. **Unités.** API en base units à six décimales en chaînes ; convertir seulement à l’affichage (`usdFromBaseUnits`). Un écran affichait déjà une valeur un million de fois trop grande.
4. **Contrôleur inerte.** Jusqu'à 5.9, Engine ne passait ni persistance ni workflow : toute commande levait `CONFIGURATION_ERROR` et la reprise ne tournait jamais. La PR 40984 vise une base morte ; utiliser 5.9.
5. **Snap.** Branches 3 et 4 périmées par rapport à la 2 ; méthodes gardées absentes de toute release ; Mobile main pine `^7.3.0` ; `collectibles-rest` pointe un chemin `file:` local ; `signAndSendTransactionWithoutConfirmation` et `signAndSendTransaction` signeraient une transaction présignée sans contrôle ; l'intention d'achat ne porte qu'un montant, pas le pack.
6. **Social hors v1.** Les services Social existent dans la pile ; cela ne justifie pas d'afficher une surface Social (cue, « Popular with your friends », ligne sociale du détail pack, partage).
7. **Chemins API.** Les anciens tickets Jira (`/v1/pack-partner/*`, `/v1/greatest-hits`) diffèrent du dépôt (`/v1/relay/pack-partner/*`, `/v1/packs`, etc.) : le dépôt gagne. Certaines entrées de `CHANGES.md` citent encore les chemins Jira.
8. **Fenêtre de buyback.** Utiliser `buybackExpiresAt` ; ne pas recalculer depuis `lastTransferredAt` ou l'horloge locale ; ne pas inventer une offre « insured value x taux » côté client.
9. **2 heures.** Passé 2 h après `generatePack`, `openPack` échoue : ne pas proposer d'ouvrir, afficher le remboursement en cours. Le remboursement va au compte de token payeur, pas forcément au compte affiché.
10. **20 packs et expiration.** Chaque transaction présignée vit environ 150 blocs : signer et soumettre les 20 avant expiration, sans jamais re-signer en reprise.
11. **Comptes.** Achats, ouvertures et volume sont trois mesures différentes ; Home et la roue demandent des achats, le compteur affiche des ouvertures. Insured value actuelle, valeur à l'ouverture, offre de buyback et produit reçu ne sont pas substituables.
12. **Pokédex historique.** Il survit à la vente et ne se reconstruit pas depuis les holdings.
13. **Divergence locale.** `collectibles-rest` local et son remote ont divergé ; la 5.1 locale est derrière son remote ; ne pas pousser en force sans accord.
14. **Dépôts backend sans remote.** Ne pas supposer qu'un `git push` ou une URL GitHub fonctionne pour l'API, l'infra ou le workload.
15. **Tickets annulés** (GAC-26, GAC-33) et backlog : pas des exigences.
16. **Faits partenaire** lus par résumé automatique : relire https://docs.collectorcrypt.com/gacha/api avant de figer un chiffre dans le code.

## Mobile source navigation

The active hook and service paths are indexed in
`app/components/UI/Collectibles/hooks/README.md` and
`app/components/UI/Collectibles/services/README.md`. Audit reports retain their
historical filenames and line references; do not treat them as current import paths.
