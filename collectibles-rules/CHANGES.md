# MetaMask Collectibles: required changes

What must change in each repository so that the code respects the business rules. This document merges two independent audits of 2026-12-01: Audit 1 (a rule-by-rule audit of 1,364 rules against the code, 269 entries `CHG-<audit>-<n>`, one of them withdrawn) and Audit 2 (a French plan of 30 items M-01 to M-15, A-01 to A-06, S-01 and S-02, R-01 to R-03, X-01 and X-02). Audit 1 entry IDs are kept; Audit 2 items are folded into them or became the new entries CHG-N1 to CHG-N8. The statuses reflect the decisions of 2026-12-02 and the work done that day. Every entry names its target, rules, current behaviour with file references, required behaviour, where and how to change it, its dependencies and, where an audit gave them, acceptance scenarios.

Rule IDs: Audit 1 entries cite the rule IDs of the merged catalogue (prefix plus three digits, for example `BB-010`). References to Audit 2 rules were resolved to merged rule IDs; the former Audit 2 ID follows in parentheses. Earlier drafts wrote them as tokens `<Audit 2 ID>` (for example `FUND-001, FUND-002, FUND-003, FUND-004, FUND-007, FUND-010 (Audit 2 BUY-05)`) until they are replaced by the merged rule IDs. Audit 2 open decisions are named "Audit 2 decision D-nn" and are listed in "Decisions to take first".

## Mobile simplification — 2026-12-03

The rest branch now consumes API cards, pack types and openings without legacy
partner response mappers. Money stays in base units until display; collection
balance comes from the API total, including the complete offline snapshot.
Opening context stays separate from card identity, and reveal state uses session
memos. Stored pre-API POC collection snapshots are discarded rather than migrated;
this does not delete API receipts or history. Signing guards remain in the Snap.
These are implementation changes, not changes to FND-020/021/023/057/059/060/061
or the API receipt/recovery rules. Behavioral checks cover the provider, read
cache, offline restoration and screen journeys.

## How to use this document

For an LLM or an engineer picking up work:

1. Find entries by repository: each group below ("MetaMask Mobile: main and the open pull requests", "the 5.x stack", "the proof of concept", "Collectibles API", "Solana Snap", "Replit prototype", "Cross-cutting validation") starts with an index table `| Entry | Status | Priority | Change | Rules |`, then the entries ordered by status (To do first, by priority P0, Decision first, P1, P2; then Partly done, Later, Done, Withdrawn).
2. Find entries by status: every entry has a line `- Status:` with one of `To do`, `Partly done (...)`, `Later (<reason>)`, `Done (<date>, <where>, uncommitted | branch <name>)`, `Withdrawn (<reason>)`. "Progress" lists what is done, what to do next in the recommended order, and what waits.
3. Before implementing, read "Decisions taken on 2026-12-02" (they outrank earlier specs), "Do not fix by mistake", and the rules the entry cites (search the rule ID in the catalogue). For an Audit 2 item, the table "Audit 2 plan items" lists all entries that cover it.
4. Cite rule IDs in commits and reviews. When work lands, update the entry's Status line with the date, the repository and the branch or "uncommitted", and update "Progress".
5. To add an entry, use the next free number `CHG-N<n>` (the last one is CHG-N8) with the same fields: Status, Target, Rules, Priority, Current behaviour, Required behaviour, Where to change, How, Depends on, Acceptance, and the audit reference. Never renumber an existing entry.
6. When two sources disagree, record the disagreement under `- Conflict:` in the entry with what each side said and which source settles it; never drop it silently.

---

## Targets and references

All references were read locally on 2026-12-01 unless dated otherwise. Neither audit checked remote SHAs or the live GitHub state of the pull requests; refresh before execution (CHG-N6).

### Targets

| Name         | What it is                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Reference                                                                                        |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| MAIN         | MetaMask Mobile `origin/main`: the Collectibles UI that ships, on temporary mocks. Audit 1 read `9cd86d64fc3`; Audit 2 read the local main `f7e3c5e2b2dbfe7526859e199714c24c719f606f`. On 2026-12-02 origin/main is at `9433cfa9f88`, which includes PR 41019 (buy sheet tweaks) and PR 41047 (Pay With sheet), merged that day: entries that targeted those two pull requests now target MAIN (their Target line says so).                                                                                                                                            | `app/components/UI/Collectibles/`                                                                |
| PENDING-MAIN | Open pull requests against main on 2026-12-02: PR 40774 pack detail, PR 40550 collection tab (branches `n3ps/*`); PR 41012 (stack step 5.1, its remote branch received a merge of main); PR 40929 (draft); PR 40984 (draft, old base, superseded by the local step 5.9).                                                                                                                                                                                                                                                                                               | GitHub                                                                                           |
| STACK-5X     | The stacked branches 5.1 to 5.8 (`0xEdouardEth/collectibles-5.1-...` to `5.8-...`): Pack Partner data service, provider, controller, hooks, Collectibles API client, data service and hooks, Social client, data service and hooks; plus step 5.9 Engine activation, a local branch created on 2026-12-02. The local stack sits on `f7e3c5e2b2d`, 56 commits behind origin/main.                                                                                                                                                                                       | branch `0xEdouardEth/collectibles-5.8-social-data-service-hooks` contains 5.1 to 5.8             |
| REST         | The proof of concept: branch `0xEdouardEth/collectibles-rest` = main + stack 5.x + every other screen and flow, with changes of 2026-12-02 committed as `754be581791`.                                                                                                                                                                                                                                                                                                                                                                                                 | `5079a98e661`                                                                                    |
| API          | `va-mmcx-collectibles-api`: main `b52f51f116f86936373ec838eb7b59bc99d9c7e8`; checkout `0xEdouardEth/collectibles-pack-discovery` `2983ddab442e2b88076d28a23a70e0292068484a` (main + 12 commits), with local uncommitted worker changes (`compose.history.yml`, `docs/guides/history-seed.md`, `package.json`, `scripts/check-history-network.cjs`, `src/workers/history/main.ts`, `yarn.lock`, untracked `src/workers/history/http-dispatcher.ts`) and the uncommitted changes of 2026-12-02. The API conclusions describe that local code, not only the clean commit. | `src/api/**`, `contracts/openapi.json`                                                           |
| SNAP         | `internal-snaps`, package `solana-wallet-snap`: `origin/main` (guarded purchase signing merged) and branches `0xEdouardEth/collectibles-2-...`, `-3-...`, `-4-...` (guarded buyback signing).                                                                                                                                                                                                                                                                                                                                                                          | `src/core/services/pack-partner/`                                                                |
| REPLIT       | The prototype "SUNSET-Gacha-North-Star": checkout `cb14160e68fbff89d643a345b26af6059abd44ac`, local main `a46a47de1e161c952d44a13df40ce6cdd9dafcc9`; untracked configuration and verification files are not treated as specification.                                                                                                                                                                                                                                                                                                                                  | `/Users/edouard/Code/external/replit/20261201 - SUNSET-Gacha-North-Star/artifacts/figma-design/` |

Because REST contains STACK-5X, a fix made in the stack reaches the proof of concept after a rebase; the data layer files of the two were byte-identical at audit time. The nine Mobile references are one linear stack (Audit 2): the functional "rest" is the delta 5.8..rest (about 336 files from main to rest), so do not count the layers as disjoint features.

### Mobile topology (Audit 2, local, 2026-12-01; branch prefix `0xEdouardEth/`)

| Branch                                                             | Commit                                     | Local position                                   |
| ------------------------------------------------------------------ | ------------------------------------------ | ------------------------------------------------ |
| main (local)                                                       | `f7e3c5e2b2dbfe7526859e199714c24c719f606f` | base                                             |
| collectibles-5.1-pack-partner-data-service                         | `85c6f31df95c5ded11b2b77bdfda9e040fee92d0` | main +1                                          |
| collectibles-5.2-pack-partner-provider                             | `5ecbfdd3e6a4b0100663c016361414ece6b71d8e` | main +2                                          |
| collectibles-5.3-controller                                        | `445757d30569a4195e14556ba41da2d65583e6dd` | main +3                                          |
| collectibles-5.4-pack-partner-hooks                                | `645d554a06c7ee03f7f6d86b0d236073a47b5ecf` | main +4                                          |
| collectibles-5.5-api-client                                        | `1c0bb01aa651bc8044152e1c599fe2ffbbc9c174` | main +5                                          |
| collectibles-5.6-api-data-service-hooks                            | `eee145204883c1c376b9614483932bbc00d813f1` | main +6                                          |
| collectibles-5.7-social-client                                     | `5b84e51098d525efe485e33f04e9691eeeb72b61` | main +7                                          |
| collectibles-5.8-social-data-service-hooks                         | `102980466710acb9e40316858810c71a061853d5` | main +8                                          |
| collectibles-rest                                                  | `5079a98e6611d4a4d184906a504259745c74fc4c` | main +9                                          |
| collectibles-5.9-engine-activation (2026-12-02, local, not pushed) | `b7a14b8c662`                              | cherry-pick of the activation commit of PR 40984 |

### Snap topology (Audit 2, local; branch prefix `0xEdouardEth/`)

| Branch                                | Commit                                     | Compared with local main              |
| ------------------------------------- | ------------------------------------------ | ------------------------------------- |
| main                                  | `dc9bb73673b84cf87f1c3fecde09ab34801b3c82` | guarded purchase already present      |
| collectibles-2-pack-partner-cnft-core | `949bef2e37dc738ef54770d68e691aac573e0199` | 0 behind, 1 ahead (pushed as PR #729) |
| collectibles-3-pack-partner-core      | `ea1923804a4cbff66ae8a95be1a55e8836ebe4b0` | 51 behind, 3 ahead                    |
| collectibles-4-pack-partner-nft-pnft  | `2ce555f0381e93452d36d7a7e9682bb46370899b` | 51 behind, 4 ahead                    |

Unlike Mobile, branches 3 and 4 do not simply extend the current branch 2: their history contains the old purchase commit (`8885d2ac`) and the old cNFT commit, on a base of 2026-11-19 (`5f8bbc3f`). Their business content must be carried onto the new base without reintroducing the old signer (CHG-E3-1).

### Audit 2 evidence index

Links point at local checkouts and may move; the commits above freeze the context. For a file absent from the current checkout of a branch, use `git show <sha>:<path>`. Paths under `/private/tmp/collectibles-audit-20261201/` are extracts made by Audit 2 and may no longer exist.

| Ref | Main files                                                                                                                                                                                          |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E01 | Mobile `C/routes.tsx:14` (POC routes), `C/views/CollectiblesHome/CollectiblesHome.tsx` (POC hub), main `C/views/HomeView.tsx:51`                                                                    |
| E02 | main `C/views/BuySheetView.tsx`, POC `C/components/PackPurchaseSheet/PackPurchaseSheet.tsx`, provider limit `C/providers/pack-partner/constants/packPartner.ts:53`                                  |
| E03 | `C/services/clients/CollectiblesApiClient.ts`, `C/services/clients/MockCollectiblesApiClient.ts`, `docs/collectibles/data-sources.md`                                                               |
| E04 | `C/components/CardTile/CardTile.tsx:17`, `C/utils/collectionValue.ts`, `C/components/CardDisplay/CardInformation.tsx:25`                                                                            |
| E05 | `C/views/CollectiblesHome/CardsTab.tsx`, `C/views/CollectiblesHome/discoveryFilters.ts:55`, `app/components/Views/Homepage/BalanceBreakdown/hooks/slices/useCollectiblesSlice.ts`                   |
| E06 | `C/views/CollectiblesCard/CollectiblesCard.tsx:323`, `C/views/CollectiblesReveal/CollectiblesReveal.tsx:623`, `C/components/CardDisplay/CardActionSheet.tsx`                                        |
| E07 | `C/views/CollectiblesHome/OverviewTab.tsx`, `C/views/CollectiblesPack/CollectiblesPackSections.tsx`, `C/components/InteractiveCard/InteractiveCard.tsx`                                             |
| E08 | API `src/api/discovery/repositories/discovery.repository.ts:114`, `src/api/packs/packs.repository.ts:83`, `src/shared/database/schema.ts:97`                                                        |
| E09 | API `src/api/discovery/discovery.controller.ts`, `src/api/packs/packs.controller.ts`, `src/api/wallets/controllers/wallets.controller.ts`                                                           |
| E10 | API `src/api/partner-relay/partner-relay.controller.ts`, `src/shared/pack-partner/partner-request.schema.ts:83` (count max 5 at audit time, now 20), `src/domains/indexing/pack-stage.utils.ts:305` |
| E11 | API `src/api/wallets/repositories/wallets.repository.ts`, `pokedex.repository.ts`, `leaderboard.repository.ts`                                                                                      |
| E12 | Snap main `packages/solana-wallet-snap/src/core/services/pack-partner/PackPartnerSigner.ts`, branch 4 extract of the same file `:298`                                                               |
| E13 | Replit `components/gacha/PackQuickBuySheet.tsx:291`, `useSlabZoom.ts`, `batchSummaryModel.ts`                                                                                                       |

---

### Path shorthand in the entries

The entries keep the shorthand of the audit they come from.

| Shorthand                                | Path                                                                                                                                                                                                                                                                 |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `C/`                                     | `app/components/UI/Collectibles/` in MetaMask Mobile                                                                                                                                                                                                                 |
| `PP/`, `SC/`, `SD/`                      | `C/providers/pack-partner/`, `C/services/clients/`, `C/services/data/`                                                                                                                                                                                               |
| `H/`                                     | `app/components/Views/Homepage/` in MetaMask Mobile                                                                                                                                                                                                                  |
| `R/` or `R:`, `M/` or `M:`, `S/` or `S:` | the Collectibles folder on the proof of concept (REST), on main, on the 5.x stack                                                                                                                                                                                    |
| `P774/`, `P550/`, `P47:`, `P19:`         | the same folder on PR 40774, PR 40550, PR 41047, PR 41019                                                                                                                                                                                                            |
| `A/`, `API/` or `API:`                   | the root of `va-mmcx-collectibles-api`                                                                                                                                                                                                                               |
| `PPS`, `CONST`, `STD/`, `CRH`, `VAL`     | in `packages/solana-wallet-snap/src/core/`: `services/pack-partner/PackPartnerSigner.ts`, `services/pack-partner/constants.ts`, `services/pack-partner/nft-standards/`, `handlers/onClientRequest/ClientRequestHandler.ts`, `handlers/onClientRequest/validation.ts` |
| `snap/<name>/`                           | a read-only export of a branch made for the audit; read it as the branch itself                                                                                                                                                                                      |

Audit 2 short paths are relative to `app/components/UI/Collectibles/` (the `C/` above) unless stated otherwise. Audit 2 evidence references E01 to E13 are listed under "Audit 2 evidence index" above.

---

### Verdicts used by Audit 1

RESPECTED, PARTIAL (implemented with a deviation), MISSING (the surface exists, the rule is not implemented), CONTRADICTED (the code does something incompatible), MOCKED (obeys the rule only against hard-coded data), NOT-BUILT (the screen or feature does not exist on that target), NOT-APPLICABLE, UNVERIFIED.

Audit 2 uses two evidence levels: "observed" (seen directly in the code or the Git structure) and "to validate" (risk or integration not demonstrated, not to be presented as a reproduced runtime bug).

---

### Priorities

| Priority       | Meaning                                                                                                                            |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| P0             | Sprint 2 scope (the P0 loop from Home to the end of buy and open), or a correctness, money or security defect whatever the sprint. |
| P1             | Sprint 3 scope, or needed before real data replaces the mocks.                                                                     |
| P2             | Sprint 4 scope, or a rule that only the prototype states.                                                                          |
| Decision first | A product, Legal or architecture decision is needed before any code.                                                               |

Audit 2 priorities map as follows: its P0 (consistency blocker or transactional flow required before real delivery) is our P0; its P1 (explicit business divergence) is our P1 or P0 when the scope is sprint 2; its P2 (phase or prototype alignment, decision or extra coverage) is our P2. Merged entries keep the Audit 1 priority.

---

### Precedence applied

Jira outranks the prototype; inside a ticket a later comment outranks the body. **For the API, the repository is the source of truth: the Jira API tickets (GAC-140 to GAC-155) are superseded** (decision of the product owner, 2026-12-01). The audits were run before that decision, so some entries mention a Jira path such as `/v1/pack-partner/*` or `/v1/greatest-hits`: read them with the repository paths (`/v1/relay/pack-partner/*`, `/v1/packs`, `/v1/pack-types/{packType}/stats`, `/v1/cards/{cardId}/stats`, `/v1/wallets/stats`, `/v1/wallets/stats/batch`, `/v1/wallets/pokedex`, `/v1/wallets/leaderboard`). Differences of path between Jira and the API are not defects; the entry that asked to align them (CHG-E1-1) is withdrawn. Conflicts between the API and a UI story remain open and are marked "Decision first".

In this merged document, the product decisions of 2026-12-02 and later statements of the product owner come first, then Jira sprint tickets (a later dated comment outranks the body; for the API and the relay the API repository outranks GAC-140 to GAC-155), then Confluence, then the Replit prototype. When the two audits disagree, the cited source was checked and the other view is kept under "Conflict:" in the entry.

---

## Decisions taken on 2026-12-02

Taken by the product owner after reading the open decisions. They outrank the "Decision needed" status of the rules they cite; the chapters have not been rewritten yet, so read those rules with the decision below.

| #   | Question                        | Decision                                                                                                                                                                                                                              | Rules settled                                            | Consequence                                                                                                                                                                                                                                                                                                                                  |
| --- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Which packs may be listed       | Every pack of a public machine (MetaMask machines in a later version), unless the machine is on a blocked list. The list lives in code or in the database (through a migration) for now; syncing it through LaunchDarkly comes later. | FND-028, FND-029, FND-038, PACK-004, API-007             | The API behaviour (public, open, stocked, minus a blocklist) is the rule. No approved list. A blocked pack must also be refused on purchase, and Mobile must not list packs from the partner directly.                                                                                                                                       |
| 2   | Buyback offer and window        | The offer is fixed when the pack is opened, and the 72 hours start at the opening time. To confirm with Collector Crypt.                                                                                                              | BB-004, BB-010, CARD-012, API-068                        | The partner documentation says the window is counted from the moment the partner sent the card, and that `buyback/available` returns `buybackExpiresAt`: use that timestamp, not `lastTransferredAt` or the device clock. The documentation does not say whether the amount is fixed.                                                        |
| 3   | Paid packs that were not opened | They are indexed by the API. In Mobile a pack younger than 2 hours can still be opened; after that the user waits for the Collector Crypt refund.                                                                                     | ERR-018, API-091, PROV-024                               | Partner documentation: a pack must be opened within 2 hours of `generatePack`; a paid, unopened pack is eligible for an automatic refund from 2 hours 10 minutes, processed by the next hourly run, to the token account that paid. Mobile needs a "refund on its way" state, and a submitted purchase that never landed needs an end state. |
| 4   | Partner transport               | Always through the MetaMask relay. Direct calls to the partner are tolerated only until the API is deployed.                                                                                                                          | RELAY-021, ADR-002, BUY-037, BUY-044                     | The Mobile client needs the relay base URL and the MetaMask bearer token, and must stop reading a relay 404 as a business outcome.                                                                                                                                                                                                           |
| 5   | Maximum packs per purchase      | 20 for now, to be revisited on performance: every presigned transaction must be signed and submitted before it expires.                                                                                                               | BUY-017, API-088, RELAY-014, SNAP-019                    | Raise the limit from 5 to 20 in the Mobile client, the provider and the relay schema. The partner accepts up to 100 per call.                                                                                                                                                                                                                |
| 6   | "Add Funds"                     | Jira is right: insufficient balance shows "Add Funds", through MetaMask Pay.                                                                                                                                                          | FUND-007 to FUND-012                                     | To check first: an earlier investigation found MetaMask Pay unable to deliver USDC on Solana (epic CONF-1882).                                                                                                                                                                                                                               |
| 7   | Legal holds                     | Validated. The value of a card is its Insured Value.                                                                                                                                                                                  | EPIC-022, FND-042, PACK-048, PORT-011, PORT-012, VAL-005 | "Epic vs Odds" can be built in its full design (gauge, colours, sort). The Insured Value counts in the Home total balance and daily change.                                                                                                                                                                                                  |

The Mobile recovery decision on 2026-12-02 supersedes the earlier 24-hour local receipt policy. On unlock, reconcile only uncertain purchase submissions and attempted buybacks. The buyer explicitly resumes an indexed purchase through the original memo. Indexed wallet history supplies completed receipts. A real purchase can be missing after restart until indexing catches up. The static discovery mock cannot index real purchases. Keep the offline mint-to-opening-memo link and the last complete owned-card snapshot. See ERR-024, ERR-026 and PROV-031.

Card identity (FND-056, FND-057, ERR-023): the API, database and Mobile use one provider-qualified `cardId`. Every API card object also carries its provider reference as `external_id`. The Solana signing adapter extracts this reference for the Snap.

Partner facts above were read on 2026-12-02 from `docs.collectorcrypt.com/gacha/api` through an automated summary; check the page before relying on an exact figure.

Also decided on 2026-12-02: categories carry a popularity order stored in the database and returned as `sortOrder` by the API (done, CHG-A2-3, CHG-E1-12); Mobile types follow the API wire format, USD base units with six decimals (done, CHG-E1-3, CHG-E2-13); the API repository is the source of truth for paths (decided 2026-12-01; CHG-E1-1 and the path part of Audit 2 A-05 withdrawn).

Effect on Audit 2: decision 7 settles Audit 2 decision D-01 (Legal for Epic vs Odds) and the inclusion part of D-02; decision 2 settles the "fixed at opening" part of D-04 (to confirm with Collector Crypt); decision 6 sets the target of D-03 but its technical capability is unproven; the path part of D-09 is settled by the API repository rule.

---

## Progress

Updated as the work goes. Nothing below is committed or pushed except where a branch is named.

### Done

| #   | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Where                                                                                   | Verification                                                                                                                               | Entries                                                  | Audit 2                                  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- | ---------------------------------------- |
| 1   | Engine activation of the Collectibles controller added to the stack as step 5.9: commit `b7a14b8c662` on the new local branch `0xEdouardEth/collectibles-5.9-engine-activation` (cherry-pick of the activation commit of PR 40984, which sat on an old base and was in neither main nor the 5.x stack).                                                                                                                                                                                                                                           | MetaMask Mobile, local branch, not pushed                                               | 6 of 7 suites pass (98 tests). `Engine.test.ts` does not load locally: `@metamask/mfa-recovery-controller` is missing from `node_modules`. | CHG-C1-14, CHG-E2-1                                      | X-01 (layer 5.9)                         |
| 2   | The proof of concept compiles again: restored `getCardValue`, `getBuybackDisplay`, `BuybackDisplay`, `isOperationResumable`, `getCollectiblesCommentTarget` and the `useCollectiblesFollow` re-export, which were dropped when `collectibles-rest` was rebuilt on the stack.                                                                                                                                                                                                                                                                      | `collectibles-rest`, commit `754be581791`                                               | `tsc`: no error left in Collectibles or Homepage, apart from modules missing from the local `node_modules`.                                | CHG-D2-1, CHG-D1-16, CHG-C1-13                           | M-01                                     |
| 3   | The value of a card is its Insured Value (decision 7): `getCardValue` returns it, an asking price never replaces it, the "Asking price" label is gone.                                                                                                                                                                                                                                                                                                                                                                                            | `collectibles-rest`, commit `754be581791`                                               | Unit tests updated and passing.                                                                                                            | CHG-D1-16                                                | M-01                                     |
| 4   | Maximum 20 packs per purchase: `MAX_MULTIPACK_COUNT = 20` (client, provider, POC sheet), `mockMaxPackQuantity` follows it, presets 1, 5, 10; API relay schema `count` 1 to 20. Not done: a separate bulk-sale cap (`sellCards` reuses the constant).                                                                                                                                                                                                                                                                                              | `collectibles-rest` (constant belongs to stack step 5.1); API; both uncommitted         | Tests updated; API suite green.                                                                                                            | CHG-C1-1, CHG-E1-7, CHG-E2-7, CHG-E3-9                   | M-05 (cap part), A-01                    |
| 5   | Category popularity order stored in the database (migration `0023_category_popularity_order`: Pokémon 1, One Piece 2, Disney Lorcana 3, Dragon Ball Z 4, Riftbound 5, Anime 6, Sports 7, Baseball 8, Basketball 9, Football 10, Soccer 11, Watches 12, Others 99), returned as `sortOrder` by `GET /v1/pack-types` and `GET /v1/pack-categories`; tie-breaks by price then category order on every sort. The order after Pokémon is a proposal for the mapping owner.                                                                             | API, uncommitted; `contracts/openapi.json` regenerated                                  | API integration suite: 29 suites, 449 tests pass (the Docker image step failed on an expired JFrog token, unrelated).                      | CHG-A2-2, CHG-A2-3, CHG-E1-12                            | A-02 (tie-breaks), A-04 (category order) |
| 6   | Mobile Collectibles API contract aligned on the API: `getPackTypes` returns the API wire format (base units), converted once in `CollectiblesApiDataService` by `toPackCatalogue`; `CatalogueCategory.sortOrder`; `amountUsd` and `spentUsd` non-null base units; `pokedexEntryIds`, `giftTransactionId`; `usdFromBaseUnits` helper; mock client rewritten in the wire format with the API tie-breaks.                                                                                                                                            | `collectibles-rest`, commit `754be581791` (contract belongs to stack steps 5.5 and 5.6) | `tsc` clean in scope; 1,310 tests pass.                                                                                                    | CHG-A1-27 (part), CHG-A2-1 (part), CHG-E1-3, CHG-E2-13   | M-04 (contract part)                     |
| 7   | Collector profile volume shown in USD (it was one million times too high).                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `collectibles-rest`, commit `754be581791`                                               | Covered by the shared converter.                                                                                                           | CHG-B13, CHG-D1-28                                       |                                          |
| 8   | Home section placed between Perps and Predict; Collectibles tabs change on tap only; pack prices print "$25" and "$28.50" (`packPriceFormatOptions`).                                                                                                                                                                                                                                                                                                                                                                                             | `collectibles-rest`, commit `754be581791` (main's files present in the POC)             | Price tests pass. The home order and tab tests are written but their suites do not load locally (missing modules).                         | CHG-A1-1, CHG-A1-2, CHG-A1-3, CHG-A2-11, CHG-E2-17       | M-02 (tap-only tabs)                     |
| 9   | Buyback window: PackPartner's `buybackExpiresAt` is parsed and carried as `expiresAt` on the offer (stack step 5.1); `getBuybackTimeLeft` implements the countdown rule ("72h left" rounded up, minutes under one hour, never zero); `useBuybackTimeLeft` refreshes it every minute and on return to the foreground; the buyback area of the reveal and card pages shows "[n]h left" / "[n]m left" with the label "[time] to accept buyback", and replaces the offer by "This card can't be sold back anymore." when the window closes on screen. | `collectibles-rest`, commit `754be581791`                                               | Unit and component tests pass (countdown, hook, offer box).                                                                                | CHG-D2-3, CHG-D2-4 (buyback area), CHG-E2-11 (offer box) | M-09 (countdown part)                    |
| 10  | ESLint and Prettier pass on the 47 changed Mobile files.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `collectibles-rest`, commit `754be581791`                                               |                                                                                                                                            |                                                          |                                          |

### To do next, in the recommended order

The order merges Audit 2's recommended order (references first, then API contracts, then the transactional Mobile flows, then discovery and collection, then sale and reveal, then cross validation, then the prototype) with the to-do list of Audit 1. Open decisions must not block independent corrections; no Jira action is needed to follow this plan.

| #   | Change                                                                                                                                                                                                                                                                                                                                                                                                                                               | Target                                        | Entries                                                                                                                                           | Audit 2                      |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| 1   | Freeze the references: push `0xEdouardEth/collectibles-5.9-engine-activation` and open its pull request (it replaces PR 40984); rebase the stack on origin/main (56 commits ahead) and `collectibles-rest` on 5.9; move the committed in `754be581791` stack-level changes (contract and mock in 5.5 and 5.6, cap and buyback expiry in 5.1) into their steps; run `yarn install` so the five suites that do not load locally can run.               | MetaMask Mobile branches; local environment   | CHG-N6                                                                                                                                            | X-01                         |
| 2   | Rebuild Snap branches 3 and 4 on branch 2 and current main, then release the Snap and pin Mobile to it; refuse presigned partner transactions on the unguarded client methods. The product owner is working on the Snap.                                                                                                                                                                                                                             | Snap, Mobile `package.json`                   | CHG-E3-1, CHG-E3-2, CHG-E3-3                                                                                                                      | S-01                         |
| 3   | API contracts and statistics: `purchasedCount` and the "most sold" ranking; Epic formula with `ceil(1/p)` and the since-last-Epic breakdown per rarity; unassigned packs in All only; blocklist removal on lists and on purchase (decision 1); paid unopened packs visible for their buyer (decision 3); batch last-opened and chain-qualified card IDs.                                                                                             | API (then client 5.5 and mock)                | CHG-E1-19, CHG-A1-23, CHG-A1-24, CHG-A2-5, CHG-A2-6, CHG-E1-10, CHG-A2-4, CHG-A1-26, CHG-E1-15, CHG-C1-22, CHG-E1-14, CHG-E1-9, CHG-D2-25, CHG-N1 | A-02, A-03, A-04, A-05       |
| 4   | One shell and one purchase: the four-tab shell in the proof of concept; wire the buy sheet shipped on main to the purchase flow (it only receives a pack name and price today) and retire the POC `PackPurchaseSheet`; separate the bulk-sale cap from the purchase cap; paid packs not opened: "refund on its way" state after the 2 hour opening window (refund from 2 h 10, hourly run), an end state for a submitted purchase that never landed. | `collectibles-rest`, stack steps 5.2 and 5.3  | CHG-A1-13, CHG-A2-21, CHG-D1-17, CHG-C1-3, CHG-C1-20, CHG-C1-12, CHG-C2-16, CHG-C1-16, CHG-E2-6, CHG-C1-25                                        | M-02, M-05                   |
| 5   | Countdown pill on Collection tiles ("Buyback · [n]h left") and the card page primary button switching state at expiry (PR 40550 has a pill that rounds hours down and must use `getBuybackTimeLeft` and `offer.expiresAt`); replace the tap plus confirmation sheet by one swipe ("Accept buyback · [amount]", tap does nothing; no swipe component exists in the repo yet); keep the loader until a slow sale confirms.                             | `collectibles-rest`, PR 40550, stack step 5.2 | CHG-D2-4, CHG-D2-5, CHG-D1-26, CHG-E2-11, CHG-C2-1, CHG-D2-2, CHG-D2-6, CHG-C2-8                                                                  | M-09, M-11                   |
| 6   | Wire main's views to the data-service hooks and remove their production fixtures; fees, copy and Turbo information of the buy sheet.                                                                                                                                                                                                                                                                                                                 | MAIN, stack 5.4 and 5.6                       | CHG-E2-2, CHG-A1-28, CHG-E2-12, CHG-C1-8, CHG-C1-9, CHG-C1-10, CHG-C1-11, CHG-C2-17, CHG-C2-18                                                    | M-04, M-06                   |
| 7   | Discovery, catalogue, Collection and values, pack detail.                                                                                                                                                                                                                                                                                                                                                                                            | MAIN, `collectibles-rest`, API                | see the index tables                                                                                                                              | M-03, M-07, M-08, M-09, M-10 |
| 8   | Sale, reveal, owner and visitor actions, gestures, Social and future screens, assets and analytics scope.                                                                                                                                                                                                                                                                                                                                            | `collectibles-rest`, MAIN                     | see the index tables                                                                                                                              | M-11, M-12, M-13, M-14, M-15 |
| 9   | Cross-cutting non-regression scenarios, signing suites on the new flows, historical aggregates; then update the internal documents.                                                                                                                                                                                                                                                                                                                  | all                                           | CHG-N7, CHG-N8, CHG-N2, CHG-E2-22, CHG-C1-27                                                                                                      | A-06, S-02, X-02             |
| 10  | Align the prototype so that it does not reintroduce superseded rules.                                                                                                                                                                                                                                                                                                                                                                                | Replit                                        | CHG-N3, CHG-N4, CHG-N5                                                                                                                            | R-01, R-02, R-03             |

### Later

| Change                                                                                                                                                                              | Why later                                                                 | Entries                                                                              | Audit 2               |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | --------------------- |
| Route the Pack Partner client, the recent pulls feed and the owned-cards read through the relay with the MetaMask bearer token, and stop reading a relay 404 as a business outcome. | The relay is not deployed yet; direct calls stay until then (decision 4). | CHG-E1-5, CHG-E1-6, CHG-C1-19, CHG-E2-4, CHG-B17, CHG-D1-31                          | M-04 (relay part)     |
| Real HTTP client for the Collectibles API.                                                                                                                                          | Once the API is deployed. The contract is already aligned.                | CHG-E1-2, CHG-E2-14, CHG-B22, CHG-D1-21, CHG-A1-27 (HTTP part), CHG-A2-1 (HTTP part) | M-04 (transport part) |
| "Add Funds" through MetaMask Pay.                                                                                                                                                   | MetaMask Pay support for this flow is not released (decision 6).          | CHG-C1-7                                                                             | M-06 (funding part)   |
| "Just opened" and the Portfolio line on main.                                                                                                                                       | They arrive with the stack merge.                                         | CHG-B1, CHG-D1-1                                                                     |                       |
| Social surfaces: post composer, social cue, collector profile and feed in MetaMask Social.                                                                                          | Social is out of v1.                                                      | CHG-B34, CHG-B36, CHG-B37                                                            | M-15                  |

---

## Entry counts

By group (an entry is filed under the first target it names; new entries CHG-N1 to CHG-N8 come from Audit 2) and by status:

| Group                                                     |   To do | Partly done |  Later |   Done | Withdrawn |   Total |
| --------------------------------------------------------- | ------: | ----------: | -----: | -----: | --------: | ------: |
| MetaMask Mobile: main and the open pull requests          |      53 |           0 |      4 |      5 |         1 |      63 |
| MetaMask Mobile: the 5.x stack (5.1 to 5.9)               |      31 |           4 |     10 |      7 |         0 |      52 |
| MetaMask Mobile: the proof of concept (collectibles-rest) |      91 |           1 |      2 |      5 |         2 |     101 |
| Collectibles API                                          |      43 |           0 |      0 |      4 |         1 |      48 |
| Solana Snap                                               |       8 |           0 |      0 |      0 |         0 |       8 |
| Replit prototype                                          |       3 |           0 |      0 |      0 |         0 |       3 |
| Cross-cutting validation                                  |       1 |           1 |      0 |      0 |         0 |       2 |
| **All**                                                   | **230** |       **6** | **16** | **21** |     **4** | **277** |

---

## Audit 2 plan items

Audit 2 (French, 2026-12-01) organised its work as 30 plan items. Each one is broad and spans several entries; this table maps every item to the entries that cover it. Items without an Audit 1 equivalent became the new entries CHG-N1 to CHG-N8. Inside an entry, the line "- Audit 2:" names the items, the Audit 2 rules (as tokens) and the precision Audit 2 adds; "- Acceptance:" carries its acceptance scenarios.

| Audit 2 item | Title                                                                   | Covered by                                                                                                                                                                                                          | Status                                                                                                                                                                            |
| ------------ | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M-01         | Restore the consistency of the value helpers                            | CHG-D2-1, CHG-D1-16, CHG-C1-13, CHG-D1-3, CHG-D1-29                                                                                                                                                                 | Done (2026-12-02, collectibles-rest, commit 754be581791); CHG-D1-3 and CHG-D1-29 remain To do                                                                                     |
| M-02         | Unify the shell and keep the tabs of main                               | CHG-A1-13, CHG-A1-2, CHG-A2-21, CHG-D1-17, CHG-A1-29, CHG-E2-24, CHG-E2-3                                                                                                                                           | Partly done (tap-only tabs done in collectibles-rest; one shell, onboarding destination and entry points To do)                                                                   |
| M-03         | Use the right rankings on Home and Popular                              | CHG-A1-23, CHG-E1-19, CHG-A1-14, CHG-A1-16, CHG-A1-7, CHG-A1-4, CHG-A1-9, CHG-A2-23                                                                                                                                 | To do (depends on A-02)                                                                                                                                                           |
| M-04         | Wire the API interfaces without carrying the simulations into the views | CHG-A1-27, CHG-A2-1, CHG-E1-3, CHG-E2-13, CHG-E1-2, CHG-E2-14, CHG-B22, CHG-D1-21, CHG-E1-4, CHG-E2-2, CHG-A1-28, CHG-E2-12, CHG-E1-5, CHG-E1-6, CHG-C1-19                                                          | Partly done (contract aligned on units and categories; HTTP transport Later, API not deployed; relay usage Later, relay not deployed; main hooks wiring To do)                    |
| M-05         | Take the checkout to 20 without breaking recovery                       | CHG-C1-1, CHG-E2-7, CHG-E3-9, CHG-E1-7, CHG-C2-16, CHG-C1-20, CHG-C1-3, CHG-C1-2, CHG-C1-6, CHG-C1-18, CHG-C1-21, CHG-C2-19                                                                                         | Partly done (cap of 20 done in provider, client and relay; separation of the purchase cap and the bulk-sale cap NOT done; one sheet wired to the provider To do)                  |
| M-06         | Align MetaMask Pay, fees, copy and Turbo with the latest GAC-77         | CHG-C1-7, CHG-C1-8, CHG-C1-9, CHG-C1-10, CHG-C1-11, CHG-C2-17, CHG-C2-18, CHG-C1-26, CHG-C1-23, CHG-C1-5                                                                                                            | Later for funding (MetaMask Pay not released); fees, copy and Turbo information To do                                                                                             |
| M-07         | Complete catalogue, filters and Epic vs Odds                            | CHG-A2-14, CHG-A2-24, CHG-B8, CHG-A2-28, CHG-A2-26, CHG-A2-25, CHG-A2-13, CHG-A2-5, CHG-A1-24, CHG-A1-6, CHG-A1-11, CHG-A2-2, CHG-A1-5, CHG-A1-18                                                                   | To do (API tie-breaks done; Legal hold lifted by decision 7, so CHG-A1-5 and CHG-A1-18 are withdrawn)                                                                             |
| M-08         | Complete the seven sorts and the Collection controls                    | CHG-D1-19, CHG-D1-11, CHG-D1-12, CHG-D1-18, CHG-B8, CHG-D1-13, CHG-D1-7, CHG-D1-17                                                                                                                                  | To do                                                                                                                                                                             |
| M-09         | Finish the values and the buyback countdown                             | CHG-D2-4, CHG-D2-5, CHG-D1-26, CHG-E2-11, CHG-D2-3, CHG-D1-4, CHG-D1-2, CHG-D1-3, CHG-D1-6, CHG-E2-10, CHG-D1-5, CHG-D2-19, CHG-D1-15, CHG-D2-8                                                                     | Partly done (live countdown of the buyback area from `buybackExpiresAt` done; Collection pill, primary button at expiry and daily change To do)                                   |
| M-10         | Fix pack detail and separate the two Greatest Hits                      | CHG-A2-6, CHG-E1-10, CHG-A2-30, CHG-A2-7, CHG-E1-23, CHG-A2-9, CHG-B11, CHG-B2, CHG-B14, CHG-E2-9, CHG-B18, CHG-B19, CHG-E2-8, CHG-B20, CHG-E1-11, CHG-A2-15, CHG-A2-32, CHG-A2-33, CHG-A2-19, CHG-A2-29, CHG-A2-34 | To do                                                                                                                                                                             |
| M-11         | Move to the buyback swipe and unify the sold result                     | CHG-C2-1, CHG-D2-2, CHG-C2-5, CHG-C2-8, CHG-D2-6, CHG-D2-7, CHG-D2-8, CHG-D1-15, CHG-D2-16, CHG-D2-27, CHG-D2-11, CHG-D2-9, CHG-E3-5                                                                                | To do                                                                                                                                                                             |
| M-12         | Align the reveal without touching the opening facts                     | CHG-C2-2, CHG-C2-4, CHG-C2-6, CHG-C2-9, CHG-C2-10, CHG-C2-12, CHG-C2-13, CHG-C2-14, CHG-C2-15, CHG-C2-7, CHG-C2-3, CHG-C2-20, CHG-C2-11, CHG-C2-23, CHG-B7                                                          | To do                                                                                                                                                                             |
| M-13         | Separate owner and visitor and compute a single primary action          | CHG-D2-15, CHG-D2-18, CHG-B23, CHG-B15, CHG-C2-22, CHG-C2-21, CHG-D2-12, CHG-D2-14, CHG-D2-17, CHG-D2-21, CHG-D2-24, CHG-E1-20, CHG-A2-35                                                                           | To do                                                                                                                                                                             |
| M-14         | Validate the card gestures on the real Mobile component                 | CHG-D2-20                                                                                                                                                                                                           | To do                                                                                                                                                                             |
| M-15         | Frame Social, future screens, assets and analytics                      | CHG-E2-16, CHG-A1-15, CHG-B6, CHG-B7, CHG-B9, CHG-B12, CHG-A2-15, CHG-A2-32, CHG-D1-10, CHG-E2-18, CHG-A1-10, CHG-A1-20, CHG-A2-27, CHG-B16, CHG-C1-28, CHG-E2-20, CHG-E2-3, CHG-E2-22, CHG-C1-27, CHG-B27          | To do                                                                                                                                                                             |
| A-01         | Harmonise the batch capacity of the relay                               | CHG-E1-7, CHG-E3-9, CHG-E2-7, CHG-C1-1                                                                                                                                                                              | Done (2026-12-02, API, uncommitted: relay `count` 1 to 20); the retry-policy acceptance scenarios are not verified                                                                |
| A-02         | Add the purchase count and the business tie-breaks                      | CHG-E1-19, CHG-A1-23, CHG-A2-2, CHG-A1-24                                                                                                                                                                           | Partly done (tie-breaks by price then category order done in the API; `purchasedCount` To do)                                                                                     |
| A-03         | Fix Epic and provide the breakdown since the last Epic                  | CHG-A1-24, CHG-A2-5, CHG-A2-6, CHG-E1-10                                                                                                                                                                            | To do                                                                                                                                                                             |
| A-04         | Review the unassigned mapping and operational removal                   | CHG-A2-4, CHG-A2-3, CHG-E1-12, CHG-A1-26, CHG-E1-15, CHG-C1-22, CHG-A2-26                                                                                                                                           | Partly done (category order with `sortOrder` in the database done; unmapped packs still go to `others`; blocklist removal on lists and purchase To do)                            |
| A-05         | Finish the compatibility of routes and IDs                              | CHG-E1-1, CHG-E1-9, CHG-D2-25, CHG-N1, CHG-E1-4                                                                                                                                                                     | Withdrawn as a path-renaming task (the API repository is the source of truth for paths); batch last-opened (CHG-E1-9) and chain-qualified card IDs (CHG-N1) To do                 |
| A-06         | Preserve and verify the existing historical aggregates                  | CHG-N2, CHG-D1-22, CHG-D1-24, CHG-E1-13                                                                                                                                                                             | To do                                                                                                                                                                             |
| S-01         | Rebuild Snap branches 3 and 4 on the current branch 2                   | CHG-E3-1, CHG-E3-2                                                                                                                                                                                                  | To do (the product owner is working on the Snap)                                                                                                                                  |
| S-02         | Check the signing invariants on the new flows                           | CHG-N8, CHG-E3-3, CHG-E3-4, CHG-E3-5, CHG-E3-7, CHG-D2-10                                                                                                                                                           | To do                                                                                                                                                                             |
| R-01         | Prototype: update the purchase and label the simulations                | CHG-N3                                                                                                                                                                                                              | To do                                                                                                                                                                             |
| R-02         | Prototype: fix the rankings and reference values                        | CHG-N4                                                                                                                                                                                                              | To do                                                                                                                                                                             |
| R-03         | Prototype: align countdown, gestures and card actions                   | CHG-N5                                                                                                                                                                                                              | To do                                                                                                                                                                             |
| X-01         | Refresh the base and attribute each correction to its layer             | CHG-N6, CHG-E2-22, CHG-C1-27                                                                                                                                                                                        | Partly done (step 5.9 created as a local branch on 2026-12-02; stack-level changes still committed in `754be581791` in collectibles-rest; references to refresh before execution) |
| X-02         | Minimal but meaningful final validation                                 | CHG-N7                                                                                                                                                                                                              | To do                                                                                                                                                                             |

Rule references cited by each Audit 2 item (tokens are replaced by the merged rule IDs):

| Audit 2 item | Audit 2 rules cited by the item                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M-01         | FND-058, DATA-026 (Audit 2 DATA-04), FND-060, DATA-020, API-130 (Audit 2 DATA-06), PORT-004, PORT-007, PORT-013, PORT-021, COLL-006, COLL-032 (Audit 2 COLL-02)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| M-02         | FND-044, FND-045, FND-046 (Audit 2 NAV-01), HOME-002, NAV-002, NAV-003 (Audit 2 NAV-02), ONB-001, ONB-002, ONB-005 (Audit 2 NAV-03), NAV-015, NAV-016, NAV-019 (Audit 2 NAV-04), NAV-018, NAV-020, NAV-021 (Audit 2 NAV-05), NAV-023, NAV-024 (Audit 2 NAV-06)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| M-03         | HOME-005, HOME-006, HOME-007, HOME-022, HOME-025 (Audit 2 PACK-04), FND-011, HOME-012, HOME-013 (Audit 2 PACK-05), HOME-009, HOME-010 (Audit 2 PACK-06), POP-004, POP-006, POP-008, POP-009, POP-010, POP-019, POP-020 (Audit 2 PACK-07), POP-016, POP-021, POP-025 (Audit 2 PACK-08), FND-011, HOME-030, API-013, API-010 (Audit 2 DATA-03)                                                                                                                                                                                                                                                                                                                                                                                                    |
| M-04         | API-010, API-111, API-117 (Audit 2 API-01), API-016 (Audit 2 API-02), API-026, API-027 (Audit 2 API-03), API-028, API-030 (Audit 2 API-04), API-032, API-117 (Audit 2 API-05), API-036, API-147 (Audit 2 API-06), API-040, API-134, API-135 (Audit 2 API-07), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09), API-051, API-052, API-053, API-056 (Audit 2 API-10), API-058, API-059, API-060, API-061 (Audit 2 API-11), RELAY-001, RELAY-002, RELAY-004, RELAY-018, RELAY-037 (Audit 2 API-12), PROV-025 (Audit 2 I-01), PROV-005, PROV-048 (Audit 2 I-02), PROV-013, PROV-037 (Audit 2 I-03), PROV-018, PROV-038 (Audit 2 I-04), PROV-031, PROV-040 (Audit 2 I-05), PROV-015, PROV-029, PROV-031 (Audit 2 I-06) |
| M-05         | BUY-001, BUY-002 (Audit 2 BUY-01), BUY-015, AUTO-002, SKIP-013, FUND-011, ERR-001 (Audit 2 BUY-02), BUY-016, BUY-017, BUY-018, BUY-020, BUY-021, BUY-022 (Audit 2 BUY-03), FEE-001, FEE-002, BUY-035 (Audit 2 BUY-04), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), ERR-001, ERR-015 (Audit 2 BUY-10)                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| M-06         | FUND-001, FUND-002, FUND-003, FUND-004, FUND-007, FUND-010 (Audit 2 BUY-05), FEE-004, FEE-005, FEE-006, FEE-007, FEE-008, FEE-009, FEE-010, FEE-011 (Audit 2 BUY-06), FEE-013, FEE-011, FEE-015 (Audit 2 BUY-07), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), BUY-031, FUND-013, FUND-007 (Audit 2 BUY-09), ERR-001, ERR-015 (Audit 2 BUY-10), BUY-038, ERR-008 (Audit 2 BUY-11), BUY-041, BUY-009 (Audit 2 BUY-12), AUTO-005, AUTO-003 (Audit 2 BUY-13)                                                                                                                                                                                                                                                                                        |
| M-07         | PACK-015, PACK-051, PACK-003, PACK-019, FND-020 (Audit 2 PACK-09), PACK-038, PACK-039 (Audit 2 PACK-10), PACK-040, PACK-041, PACK-046, PACK-047, PACK-048, PACK-050 (Audit 2 PACK-11), PACK-056, PACK-057, EPIC-006 (Audit 2 PACK-12), PACK-052, PACK-014 (Audit 2 PACK-13), EPIC-004, EPIC-005 (Audit 2 EPIC-01), EPIC-005 (Audit 2 EPIC-02), EPIC-015 (Audit 2 EPIC-03), EPIC-006, EPIC-007, EPIC-011, EPIC-017 (Audit 2 EPIC-04), PDET-016, PDET-017, PDET-018 (Audit 2 EPIC-05), EPIC-022, FND-040 (Audit 2 EPIC-06), EPIC-006 (Audit 2 EPIC-07)                                                                                                                                                                                            |
| M-08         | COLL-001, COLL-009, COLL-016, COLL-026 (Audit 2 COLL-05), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06), CFS-001, CFS-005, CFS-006 (Audit 2 COLL-07), CFS-007, CFS-015, CFS-016, CFS-018, CFS-020 (Audit 2 COLL-08), CFS-022, VAL-003 (Audit 2 COLL-09), COLL-029, CFS-024, VAL-006 (Audit 2 COLL-10)                                                                                                                                                                                                                                                                                                                                                                                                              |
| M-09         | COLL-013, PORT-005, COLL-023, COLL-024, COLL-038 (Audit 2 COLL-01), PORT-004, PORT-007, PORT-013, PORT-021, COLL-006, COLL-032 (Audit 2 COLL-02), PORT-019, PORT-020, COLL-028, COLL-029 (Audit 2 COLL-03), PORT-011, PORT-012, PORT-009 (Audit 2 COLL-04), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06)                                                                                                                                                                                                                                                                                                                                                                                                          |
| M-10         | PDET-002, PDET-006, PDET-007 (Audit 2 PACK-14), FND-019, PDET-009 (Audit 2 PACK-15), PDET-010 (Audit 2 PACK-16), PDET-024, PDET-025, PDET-026 (Audit 2 PACK-17), PDET-032, PDET-011, PDET-027 (Audit 2 PACK-18), PDET-031, FND-043 (Audit 2 PACK-19), PDET-004, PDET-012 (Audit 2 PACK-20), LIVE-003, LIVE-004, LIVE-005, LIVE-006, FND-041 (Audit 2 FEED-01), LIVE-007, LIVE-008, LIVE-011 (Audit 2 FEED-02), LIVE-013, LIVE-025 (Audit 2 FEED-03), LIVE-014, LIVE-017, LIVE-026, LIVE-027 (Audit 2 FEED-04), LIVE-021, HITS-012 (Audit 2 FEED-05), HITS-004, HITS-005 (Audit 2 FEED-06), HITS-007, HITS-008, HITS-009 (Audit 2 FEED-07)                                                                                                       |
| M-11         | BB-004, BB-005, BB-006, BB-009, RPL-004 (Audit 2 CARD-01), BB-027, BB-034, BB-037 (Audit 2 CARD-02), BB-036, BB-038, BB-042, BB-043 (Audit 2 CARD-03), SOLD-007, BB-040, BB-041, SOLD-017, SOLD-018 (Audit 2 CARD-04), SOLD-010, SOLD-011, SOLD-014, SOLD-015, SOLD-016 (Audit 2 CARD-05)                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| M-12         | RES-014, SOLD-004, REV-016, SKIP-007, RPL-006 (Audit 2 REV-01), SEL-002, SEL-004, SEL-005, SEL-008, SEL-010 (Audit 2 REV-02), SEL-012, SEL-002, SEL-006 (Audit 2 REV-03), OPEN-002, OPEN-003, OPEN-006, OPEN-008, OPEN-010 (Audit 2 REV-04), REV-001, REV-007, REV-008, REV-009, REV-014 (Audit 2 REV-05), SKIP-004, SKIP-005, SKIP-006, SKIP-009 (Audit 2 REV-06), RES-005, RES-007, RES-008, RES-009, RES-010, RES-012 (Audit 2 REV-07), RES-002, RES-003, RES-004, RES-034 (Audit 2 REV-08), RES-025, RES-027, RES-030, RES-031 (Audit 2 REV-09), RES-029, RES-033, RES-039 (Audit 2 REV-10), BATCH-006 (Audit 2 REV-11), BATCH-010, BATCH-011, BATCH-012, BATCH-013, BATCH-016 (Audit 2 REV-12), ERR-024, ERR-008, ERR-012 (Audit 2 REV-13) |
| M-13         | SOC-031, SOC-042 (Audit 2 FEED-08), SOC-013 (Audit 2 FEED-09), CARD-003, CARD-005, CARD-018, CARD-019, CARD-020 (Audit 2 CARD-06), CARD-023, CARD-024, CARD-025, CARD-026, CARD-029 (Audit 2 CARD-07), CARD-027, BB-014 (Audit 2 CARD-08), SPIN-002, SPIN-005, SPIN-007, SPIN-010, SPIN-013 (Audit 2 CARD-09), SPIN-007, SPIN-008 (Audit 2 CARD-10), RPL-001, RPL-004, RPL-006, CARD-032 (Audit 2 CARD-11), XFER-001, XFER-014, RDM-001, MKT-002 (Audit 2 CARD-12)                                                                                                                                                                                                                                                                              |
| M-14         | SPIN-002, SPIN-005, SPIN-007, SPIN-010, SPIN-013 (Audit 2 CARD-09), SPIN-007, SPIN-008 (Audit 2 CARD-10)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| M-15         | FND-049, SOC-001 (Audit 2 NAV-07), DEX-009 (Audit 2 NAV-08)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| A-01         | BUY-016, BUY-017, BUY-018, BUY-020, BUY-021, BUY-022 (Audit 2 BUY-03), RELAY-001, RELAY-002, RELAY-004, RELAY-018, RELAY-037 (Audit 2 API-12)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| A-02         | FND-011, HOME-030, API-013, API-010 (Audit 2 DATA-03), HOME-005, HOME-006, HOME-007, HOME-022, HOME-025 (Audit 2 PACK-04), PACK-040, PACK-041, PACK-046, PACK-047, PACK-048, PACK-050 (Audit 2 PACK-11), API-010, API-111, API-117 (Audit 2 API-01)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| A-03         | EPIC-004, EPIC-005 (Audit 2 EPIC-01), EPIC-005 (Audit 2 EPIC-02), EPIC-015 (Audit 2 EPIC-03), EPIC-006, EPIC-007, EPIC-011, EPIC-017 (Audit 2 EPIC-04), PDET-016, PDET-017, PDET-018 (Audit 2 EPIC-05), EPIC-022, FND-040 (Audit 2 EPIC-06), EPIC-006 (Audit 2 EPIC-07)                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| A-04         | FND-028, FND-033, FND-035 (Audit 2 PACK-01), FND-031, FND-032 (Audit 2 PACK-02), PACK-007, PACK-008, PACK-030 (Audit 2 PACK-03), API-010, API-111, API-117 (Audit 2 API-01)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| A-05         | API-016 (Audit 2 API-02), API-026, API-027 (Audit 2 API-03), API-028, API-030 (Audit 2 API-04), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| A-06         | API-032, API-117 (Audit 2 API-05), API-036, API-147 (Audit 2 API-06), API-040, API-134, API-135 (Audit 2 API-07), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09), API-051, API-052, API-053, API-056 (Audit 2 API-10), API-058, API-059, API-060, API-061 (Audit 2 API-11)                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| S-01         | SNAP-005, SNAP-015 (Audit 2 I-07), SNAP-011, SNAP-012, SNAP-020 (Audit 2 I-08), SNAP-010, SNAP-023 (Audit 2 I-09)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| S-02         | FEE-001, FEE-002, BUY-035 (Audit 2 BUY-04), FEE-013, FEE-011, FEE-015 (Audit 2 BUY-07), BUY-036, SEL-005 (Audit 2 BUY-14), BB-027, BB-034, BB-037 (Audit 2 CARD-02), BB-036, BB-038, BB-042, BB-043 (Audit 2 CARD-03)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| R-01         | none cited (rule families only, or organisation)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| R-02         | none cited (rule families only, or organisation)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| R-03         | none cited (rule families only, or organisation)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| X-01         | none cited (rule families only, or organisation)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| X-02         | none cited (rule families only, or organisation)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

The open decisions D-01 to D-10 of Audit 2 are merged in "Decisions to take first" at the end of this document.

---

## State of each target

**MAIN (what ships today).** The shell (four tabs, header "Collectibles"), the Home section, the popular packs carousel, the Epic hunt section, the Packs tab and the buy sheet exist and are closest to Jira on layout. Everything runs on mocks: packs are named "Lorem ipsum", prices, availability, Epic odds, the balance "USDC ($950.22)" and the quantity cap are constants, and the main button of the buy sheet has no handler. Defects against sprint 2 rules: the Home section sits after Predict instead of between Perps and Predict, tabs change on swipe, prices print "$25.00", the Epic section ships although its ticket holds it for Legal validation, "Just opened" and the Portfolio line are missing, pack art is served from `raw.githubusercontent.com`. Reveal, result, buyback, card details and history are not built.

**PENDING-MAIN.** PR 40774 (pack detail) is fully mocked (buyback rate constant 85, average value = price x 1.1), builds a social line although Social is out of v1, and its entry from Home lands on an error because mock pack codes differ. PR 40550 (collection tab) runs on a mock query without the account in its key, uses its own tile instead of the shared Card List Item, and its buyback pill rounds hours down. PR 41047 (Pay With) defaults to the largest holding instead of USDC on Solana and keeps the "No fees" chip for any token; it conflicts with PR 41019. PR 41019 raises the mock cap to 20 while the merged client rejects more than 5.

**STACK-5X (the data layer about to merge).** The Pack Partner client, provider and hooks are solid on idempotency, reconciliation before retry and never discarding a paid operation. Four structural gaps: the controller is registered in Engine without its persistence and workflow dependencies, so every command would fail and nothing is recovered; there is no HTTP client for the Collectibles API or the Social API (mock clients are injected in every build, and the mock catalogue is empty on mainnet); the contract types disagree with the API on units (dollars as numbers versus six-decimal base-unit strings); no production transport exists for the partner (no host, no bearer token for the relay, public Solana RPC hosts hard-coded).

**REST (the proof of concept).** It is the only place where the full loop exists (purchase, opening, reveal, result, buyback, collection, card pages, search, onboarding) and its money path is careful. It does not compile at its head commit: nine imports reference five symbols that are no longer exported. It diverges from Jira where Jira changed after the prototype: a three-shortcut shell with one title per screen instead of four tabs, buyback as tap plus confirmation sheet instead of a swipe, no pack selection wheel, no countdown, social surfaces still present, a sold card still listed and counted until the partner drops it, per-card Skip. One money display defect: the collector profile shows spent volume one million times too high.

**API.** All read endpoints and the thirteen relayed operations exist, with auth, quotas and limits. Open points against the UI stories: sort ties are broken by pack type id instead of price and category order; categories are seeded alphabetically (Pokémon eighth of thirteen) with an "Others" entry; visibility is "every public, open, stocked machine minus a blocklist" with no approved list, and removal needs a migration and a deploy; `maxValue` is the upper bound of the Epic band, not the top card; since-last-Epic is one count, not per rarity; indexed cards have no structured name, year, grader or back image; the relay caps a purchase at 5 packs; any authenticated caller can read the purchases, buybacks and realized profit of any wallet.

**SNAP.** The guard itself is sound: no input was found that makes it sign a wrong amount, mint, recipient or card. Around it: branches 3 and 4 sit on a base of 19 November and cannot merge as they are (branch 2 was rebased on main); the guarded methods are not in any released Snap and Mobile main pins `^7.3.0` (REST uses a local `file:` path); the client-only methods `signAndSendTransactionWithoutConfirmation` and `signAndSendTransaction` would sign a partner-presigned transaction with no check; the purchase intent carries only an amount, not the pack.

### Verdict totals (Audit 1)

Counts are the sums of the audits (a rule can be judged on several targets; NOT-APPLICABLE is left out).

| Target          | Respected | Partial | Missing | Contradicted | Not built |
| --------------- | --------: | ------: | ------: | -----------: | --------: |
| MAIN            |       163 |      85 |      49 |            9 |       825 |
| STACK-5X        |       208 |     138 |      29 |           10 |       198 |
| REST            |       401 |     344 |      87 |          123 |       135 |
| API             |       228 |      95 |      41 |           12 |        33 |
| SNAP (branch 4) |        14 |       6 |       0 |            0 |         0 |

For the API, 22 verdicts that were "partial, path only" against the Jira tickets are counted as respected, following the decision above. MAIN shows few contradictions because most flows are not built there yet; REST shows many because it implements everything, on a design that Jira later changed.

### Updates since the audits (2026-12-02)

REST compiles again (CHG-D2-1). The controller is activated in Engine on the local step 5.9 (CHG-C1-14, CHG-E2-1). The purchase cap is 20 in Mobile and in the relay (CHG-C1-1, CHG-E1-7). Units and categories of the Collectibles API contract match the API (CHG-E1-3, CHG-E2-13). The buyback window comes from the partner's `buybackExpiresAt` and the buyback area counts down live (CHG-D2-3, CHG-D2-4 part). PR 41019 and PR 41047 were merged into main (origin/main `9433cfa9f88`).

### Comparison of the layers (Audit 2)

Audit 2's main warning: do not merge `collectibles-rest` as a simple additional data layer. The 5.x stack brings the services; rest also brings a UI and navigation different from those already on main. The data must be assembled with the retained UI and the competing flows removed.

| Domain                | Mobile main                                                         | Stack 5.x / rest                                               | API / Snap                                                       | Verdict                                                             |
| --------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------- |
| Collectibles shell    | Four tabs through HomeView                                          | `routes.tsx` selects the POC hub, sections pushed on the stack | Not applicable                                                   | Reconcile, do not merge blindly                                     |
| Purchase UI           | BuySheetView with mocks, slider and chips, confirm button not wired | Real provider, but max 5 (now 20) and older controls           | Relay max 5 (now 20); purchase signer on main                    | Combine the recent UI with the safe execution                       |
| Collectibles data     | Mocked hooks and UI                                                 | Client interface plus static mock, service and hooks           | Real local endpoints but divergent contracts (units now aligned) | Wiring still needed                                                 |
| Social                | Removed from v1 in Jira                                             | Richer POC services and UI                                     | Social repository not in scope                                   | Do not activate the UI because the services exist                   |
| Collection            | View being integrated                                               | Provider holdings, fiat total, only four sorts                 | History is not ownership                                         | Keep the holdings source, complete the UX                           |
| Purchase and recovery | Not complete in the main shell                                      | Journal, recovery and provider guard implemented               | Controlled Snap signature; buyback extension in branches         | Foundations to keep, runtime validation remaining                   |
| Buyback               | UI not fully connected                                              | Tap plus extra confirmation                                    | NFT standards in the Snap stack                                  | UX divergence and stack integration                                 |
| Rankings              | Mocks                                                               | `openedCount` used for popular                                 | Volume and `openedCount`; Epic without `ceil`                    | Fix the semantics before connecting                                 |
| Since Epic            | Mock and presentation                                               | Streak total plus 24 h rarities                                | API 24 h rarities                                                | Per-rarity since-Epic counters missing                              |
| Reveal                | Phase planned in Jira                                               | Advanced POC with animations and recovery                      | Provider result, not a UI draw                                   | Reconcile the interactions without rewriting the transactional part |

---

## Cross-cutting issues

Twenty-two themes (twenty from Audit 1, two added from Audit 2) cover most entries. The same defect was often found by several audits: the related entries are listed together, fix them as one piece of work.

| #   | Theme                                                      | What is wrong                                                                                                                                                                                                                                              | Entries                                                                                               | Audit 2                | Status                                                      |
| --- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------- | ----------------------------------------------------------- |
| 1   | The proof of concept does not compile                      | `getCardValue`, `getBuybackDisplay`, `BuybackDisplay`, `isOperationResumable`, `getCollectiblesCommentTarget` and `useCollectiblesFollow` are imported but no longer exported (nine import sites, checked by a static scan; no compiler run).              | CHG-D2-1, CHG-D1-16, CHG-C1-13                                                                        | M-01                   | Done                                                        |
| 2   | No real client for the Collectibles API and the Social API | `CollectiblesApiClient` is an interface; `collectibles-data-services-init.ts` always injects the mock clients. No bearer token, base URL, validation or error mapping.                                                                                     | CHG-A1-27, CHG-A2-1, CHG-B22, CHG-D1-21, CHG-E1-2, CHG-E1-4, CHG-E2-14                                | M-04                   | Partly done (contract done; HTTP client Later)              |
| 3   | Units                                                      | The API returns USDC base-unit strings with six decimals ("25000000" for $25); Mobile types and mocks use dollar numbers. One screen already shows a value one million times too high.                                                                     | CHG-E1-3, CHG-E2-13, CHG-A2-1, CHG-B13, CHG-D1-28                                                     | M-04                   | Done                                                        |
| 4   | Maximum packs per purchase                                 | 5 in the Mobile client, the provider and the API relay; 10 in the mock of main; 20 in PR 41019 and in Jira.                                                                                                                                                | CHG-C1-1, CHG-E1-7, CHG-E2-7, CHG-E3-9, CHG-C2-16                                                     | M-05, A-01             | Done (bulk-sale cap separation open)                        |
| 5   | The controller is inert in the stack                       | Engine passes neither persistence nor the workflow, so commands throw `CONFIGURATION_ERROR` and recovery on unlock never runs.                                                                                                                             | CHG-C1-14, CHG-E2-1                                                                                   | X-01                   | Done (local branch 5.9)                                     |
| 6   | Partner transport                                          | No production host; the client sends no MetaMask bearer although the relay requires one; a relay 404 is read as "empty collection" or "pending"; direct partner calls versus relay is undecided.                                                           | CHG-E2-4, CHG-E1-5, CHG-E1-6, CHG-C1-19, CHG-B17, CHG-D1-31                                           | M-04                   | Later (relay not deployed)                                  |
| 7   | Snap delivery and bypass                                   | Stale branches 3 and 4, no release with the guarded methods, Mobile pinned to an older Snap, unguarded sibling methods, unknown NFT standard sent by default.                                                                                              | CHG-E3-1, CHG-E3-2, CHG-E3-3, CHG-D2-10                                                               | S-01, S-02             | To do                                                       |
| 8   | Main ships mock figures                                    | "Lorem ipsum" packs, invented prices and odds, a constant balance, an inert main button. Turning the flag on would show them.                                                                                                                              | CHG-A1-4, CHG-A2-14, CHG-C1-2, CHG-C1-3, CHG-E2-2, CHG-E2-3, CHG-D1-6, CHG-A2-19, CHG-D2-26           | M-04                   | To do                                                       |
| 9   | Legal hold on "Epic vs Odds"                               | The section ships on main in an intermediate form; the proof of concept offers the sort with amber and red escalation.                                                                                                                                     | CHG-A1-5, CHG-A1-6, CHG-A1-18, CHG-A2-5, CHG-A2-24                                                    | M-07, A-03             | To do (Legal validated)                                     |
| 10  | Social is out of v1 but still present                      | Social cue, "Popular with your friends", social line under the wheel and on pack detail, post to Social from the revealed card.                                                                                                                            | CHG-A1-15, CHG-A2-15, CHG-A2-32, CHG-B6, CHG-B7, CHG-B12, CHG-E2-16, CHG-C2-2                         | M-15                   | To do                                                       |
| 11  | Buyback gesture, window and countdown                      | Tap plus confirmation sheet instead of one swipe; the 72 hour window starts at the partner's `lastTransferredAt` or the device clock and restarts for a received card; no countdown in the proof of concept; a slow confirmation is reported as a failure. | CHG-C2-1, CHG-D2-2, CHG-D2-3, CHG-D2-4, CHG-D2-5, CHG-D2-6, CHG-C2-8, CHG-E2-11, CHG-E2-25, CHG-D1-26 | M-09, M-11             | Partly done (window source and buyback area countdown done) |
| 12  | A sold card keeps counting                                 | It stays in the Collection and in its value until the partner inventory drops it; an opened but unrevealed card is already visible.                                                                                                                        | CHG-D1-15, CHG-D2-8, CHG-C2-11                                                                        | M-09, M-11             | To do                                                       |
| 13  | Money format                                               | "$25.00" where Jira wants "$25"; whole-dollar rounding of card values; no "one format per list"; received amounts not in the "109.25 USDC" form.                                                                                                           | CHG-A1-3, CHG-A2-11, CHG-E2-17, CHG-C1-23, CHG-B5, CHG-D1-9, CHG-D2-9                                 | M-06, M-11             | Partly done (pack prices done)                              |
| 14  | Pack eligibility                                           | No approved list in the API; the relay still prepares a purchase for a blocked pack; Mobile's partner-direct list bypasses the policy; an unavailable pack cannot be shown as such.                                                                        | CHG-A1-26, CHG-E1-15, CHG-E1-16, CHG-C1-22, CHG-A2-10                                                 | A-04                   | To do (decision 1 taken)                                    |
| 15  | Shell of the proof of concept                              | One title per screen, three shortcut buttons, "Market", back to the landing, its own purchase sheet: all superseded by the four-tab decision of 25 November.                                                                                               | CHG-A1-13, CHG-A2-21, CHG-D1-17, CHG-C1-20                                                            | M-02, M-05             | Partly done (tap-only tabs done)                            |
| 16  | Card List Item                                             | Three different tiles exist (main PR 40774, PR 40550, proof of concept); none shows "[year] [card set]" and grader and grade as fields, because the data does not carry them.                                                                              | CHG-B3, CHG-B10, CHG-D1-8, CHG-D1-20, CHG-A2-17, CHG-A2-31, CHG-B21, CHG-E1-8                         | M-08, M-10             | To do                                                       |
| 17  | Operations that never end                                  | A submitted purchase that never landed stays pending for ever and cannot be dismissed; recovery runs only at wallet unlock; reconciliation depends on public Solana RPC hosts.                                                                             | CHG-C1-16, CHG-E2-6, CHG-C1-24, CHG-E2-5                                                              | M-05 (recovery), S-02  | To do (decision 3 taken)                                    |
| 18  | Other users' money data                                    | The API returns buyer, purchase, buyback and realized profit of any wallet to any authenticated caller; the proof of concept shows "Sold" and sale proceeds on other people's cards.                                                                       | CHG-B24, CHG-B23, CHG-D2-18                                                                           | M-13                   | To do                                                       |
| 19  | Pack art                                                   | Served from a pinned `raw.githubusercontent.com` URL on main; no neutral fallback on several surfaces.                                                                                                                                                     | CHG-A1-10, CHG-E2-18, CHG-A1-20, CHG-A2-27                                                            | M-15                   | To do                                                       |
| 20  | Analytics                                                  | No Collectibles event exists on any target and none is defined in Jira.                                                                                                                                                                                    | CHG-B16, CHG-C1-28, CHG-E2-20                                                                         | M-15                   | To do                                                       |
| 21  | Ranking semantics                                          | Purchases, openings and USD volume are used interchangeably: the POC ranks "popular" by `openedCount`, the API sorts by a monetary `volume`, and no purchase count exists.                                                                                 | CHG-A1-23, CHG-E1-19, CHG-A2-2, CHG-N4                                                                | M-03, A-02, R-02       | Partly done (tie-breaks done)                               |
| 22  | Validation and layer attribution                           | No suite covers the cross-layer scenarios (gifts, fiat rails, repeated events, partial batches, account switch); fixes risk landing in the wrong stack layer.                                                                                              | CHG-N2, CHG-N6, CHG-N7, CHG-N8                                                                        | A-06, X-01, X-02, S-02 | Partly done (5.9 created)                                   |

---

## Do not fix by mistake

From Audit 2 (section 10), translated:

- The mocks allowed in sprint 2 are not an architecture defect in themselves. Replace them at the client boundary, without copying the Replit into the services.
- Core Greatest Hits (inventory) and Advanced Greatest Hits (real openings) are two distinct steps.
- Recovery, ownership and signature take precedence over the Replit simulations; never weaken them for an animation.
- The historical Pokédex survives a sale; it is not rebuilt from the current holdings.
- The catalogue policy never makes a pack already paid unrecoverable (a blocked machine is refused on a new purchase, decision 1, but the open and status of a paid pack stay possible).
- Pinch and the rarity phase exist in the current local Replit; do not recycle a finding from an older version.
- The wallet and indexer endpoints already hold a large part of the rules; A-06 asks for a targeted validation (CHG-N2), not a rewrite without proof.
- The cancelled tickets GAC-26 and GAC-33 and the backlog are not requirements to reactivate.
- An open decision is not answered by Jira priority alone; do not invent an answer to an open point.

From Audit 1 and the decisions:

- Differences of path between Jira and the API are not defects: the API repository is the source of truth (CHG-E1-1 withdrawn).
- Do not restore an asking price, a listed price or a buyback amount as the value of a card: the value is the Insured Value (decision 7).
- Do not convert the Collectibles API contract back to dollar numbers: Mobile types follow the API wire format (base units, six decimals) and convert once in the data service.
- Direct calls to the partner are tolerated until the API and the relay are deployed (decision 4); do not block current work on the relay.
- Do not add an arbitrary quantity cap to the Snap signer: it signs individual transactions; the ranking and the UI quantity cap stay out of the Snap.
- The Snap guard itself is sound (no input found that makes it sign a wrong amount, mint, recipient or card); fix what is around it, not the guard.
- The stack is solid on idempotency, reconciliation before retry and never discarding a paid operation; keep those properties in every change, and never erase an uncertain operation to make a test pass.
- A fix to a data layer file belongs in the stack step that owns it, not only in `collectibles-rest`.
- Do not overwrite the uncommitted worker changes of the API working tree.
- `collectiblesMotion.generated.ts` is generated: change the animation sources.

---

## MetaMask Mobile: main and the open pull requests

### Index

| Entry     | Status    | Priority       | Change                                                                                | Rules                                                        |
| --------- | --------- | -------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| CHG-A1-4  | To do     | P0             | Replace the Lorem ipsum packs by the interim list of real pack codes (checked twice)  | HOME-007, HOME-008, HOME-021, POP-005, EPIC-018, EPIC-006,…  |
| CHG-A1-9  | To do     | P0             | Use the fill-weight flame in #fa7000                                                  | HOME-015                                                     |
| CHG-A1-10 | To do     | P0             | Serve pack art from the MetaMask CDN                                                  | HOME-020                                                     |
| CHG-A2-12 | To do     | P0             | Wire the Packs tab tile button to the Buy Bottom Sheet                                | PACK-022 (PACK-021)                                          |
| CHG-A2-13 | To do     | P0             | Give the filter and sort buttons their placeholder and the "All" chip an icon         | PACK-023, PACK-006                                           |
| CHG-A2-14 | To do     | P0             | Replace the Packs tab mocks by the catalogue read                                     | PACK-001, PACK-004, PACK-005, PACK-007, PACK-008, PACK-017,… |
| CHG-B5    | To do     | P0             | Apply one money format per list on the Card List Item                                 | LIVE-018                                                     |
| CHG-B10   | To do     | P0             | Use the shared Card List Item in the Collection grid                                  | LIVE-020                                                     |
| CHG-C1-2  | To do     | P0             | Replace the Buy sheet mocks with real pack, balance and limit data                    | BUY-010, BUY-014, BUY-044, FEE-003, FEE-016, FUND-001, FUND… |
| CHG-C1-3  | To do     | P0             | Implement the main button: purchase, "Opening..." loader and double-submit lock       | BUY-032, BUY-033, BUY-034, BUY-036, BUY-040, ERR-001, ERR-0… |
| CHG-C1-6  | To do     | P0             | Compute Max from the affordable quantity and fix quick-button selection               | BUY-018, BUY-020, BUY-024, FEE-018                           |
| CHG-C1-8  | To do     | P0             | Make "Total" tappable and add the "Price details" sheet                               | FEE-004, FEE-006, FEE-007, FEE-008, FEE-009, FEE-010         |
| CHG-C1-9  | To do     | P0             | Show the "No Fees" chip only for USDC on Solana and fix its label                     | FEE-011, FUND-005                                            |
| CHG-C1-10 | To do     | P0             | Add the age notice and the auto-buyback info icon                                     | BUY-012, BUY-041                                             |
| CHG-C1-11 | To do     | P0             | Fix the Pay With sheet before merging PR 41047                                        | FUND-001, FUND-003, FUND-004, FUND-005, FUND-013, FEE-004,…  |
| CHG-C1-12 | To do     | P0             | Wire the Packs tab "Open" button and fix entry price formatting                       | BUY-002, BUY-004, BUY-007, FEE-019                           |
| CHG-C2-18 | To do     | P0             | Auto-buyback toggle on main: add the info icon and the rate content                   | AUTO-001, AUTO-005                                           |
| CHG-C2-19 | To do     | P0             | Remember the "Skip reveals" choice on main                                            | SKIP-013, SKIP-014                                           |
| CHG-C2-20 | To do     | P0             | Build the revealed card screen on main from the corrected POC                         | RES-001 to RES-026, RES-034, RES-040 to RES-042, RES-045, R… |
| CHG-D1-6  | To do     | P0             | Replace the mock collection query with the owned-cards read                           | COLL-013, COLL-014, COLL-016, COLL-023, COLL-024, COLL-025,… |
| CHG-D1-7  | To do     | P0             | Convert the collection value and the tile values to the Portfolio currency            | COLL-006, COLL-020, PORT-007, PORT-013                       |
| CHG-D1-8  | To do     | P0             | Render the collection tiles with the shared Card List Item                            | COLL-017, COLL-018, COLL-019, COLL-032, LIVE-014, LIVE-015,… |
| CHG-D1-9  | To do     | P0             | Apply one money format per list to tile values                                        | COLL-020, LIVE-018                                           |
| CHG-D1-10 | To do     | P0             | Add the inert History icon to the Collection header                                   | COLL-002, COLL-003                                           |
| CHG-D1-11 | To do     | P0             | Lay out and pin the Collection toolbar as specified                                   | COLL-001, COLL-011, COLL-026                                 |
| CHG-D1-12 | To do     | P0             | Open a placeholder from the filter button, the sort button and a tile                 | COLL-011, COLL-022                                           |
| CHG-D1-26 | To do     | P0             | Feed the buyback pill of the tile from partner data                                   | COLL-021 (label rules BB-016 to BB-021 belong to the other…  |
| CHG-D2-5  | To do     | P0             | Fix the countdown of the pending Collection pull request and feed it with real offers | BB-016, BB-019, BB-020, BB-024, BB-009, BB-010               |
| CHG-D2-26 | To do     | P0             | Replace the mocked buyback rate of the pack detail pull request                       | BB-003, BB-002                                               |
| CHG-E2-2  | To do     | P0             | Replace the MAIN mock queries with the data-service hooks                             | DATA-001, DATA-002, DATA-006, DATA-015, DATA-020, ADR-016,…  |
| CHG-E2-12 | To do     | P0             | Key the collection query by the selected account                                      | DATA-015                                                     |
| CHG-E2-16 | To do     | P0             | Remove social elements from v1 surfaces                                               | ADR-010, ADR-018, ADR-022                                    |
| CHG-E2-18 | To do     | P0             | Serve pack art from the MetaMask CDN with a neutral fallback everywhere               | ASSET-003, ASSET-004, ASSET-006, ASSET-008                   |
| CHG-E2-24 | To do     | P0             | Show an error state instead of endless skeletons when MAIN is opened offline          | DATA-025, DATA-024                                           |
| CHG-A1-6  | To do     | Decision first | Implement the gauge colour and flame bands once Legal validates                       | EPIC-012, EPIC-013, EPIC-015, EPIC-016                       |
| CHG-A2-15 | To do     | Decision first | Remove the rotating social line from pack detail                                      | PDET-012 (FND-049)                                           |
| CHG-B12   | To do     | Decision first | Decide the pack detail activity line before it ships                                  | SOC-010, SOC-001                                             |
| CHG-B16   | To do     | Decision first | Define the analytics events of the two rows                                           | LIVE-030, HITS-018                                           |
| CHG-C1-23 | To do     | Decision first | Decide and apply one money format                                                     | FEE-019, BUY-014, FUND-003, FUND-016                         |
| CHG-C1-28 | To do     | Decision first | Add analytics events and partner attribution to the purchase flow                     | BUY-045                                                      |
| CHG-E2-3  | To do     | Decision first | Define and enforce the conditions for turning the flag on in production               | FLAG-007, FLAG-009, FLAG-010, DATA-002, PROV-010             |
| CHG-E2-20 | To do     | Decision first | Add the Collectibles analytics events once they are defined                           | ANA-001, ANA-002                                             |
| CHG-A1-7  | To do     | P1             | Give the pack wheel its loading, failure, art fallback, reload and detail behaviours  | POP-018, POP-019, POP-022, POP-023, POP-024, NAV-025, FND-0… |
| CHG-A1-8  | To do     | P1             | Open pack detail from the pack name too, and restore art after rebase                 | HOME-017, NAV-032, EPIC-023                                  |
| CHG-A2-16 | To do     | P1             | Make the cards of pack detail tappable                                                | PDET-028 (PDET-039)                                          |
| CHG-A2-17 | To do     | P1             | Fix the value and grade line of the Card List Item                                    | PDET-015 (FND-026)                                           |
| CHG-A2-18 | To do     | P1             | Make every entry point reach a working pack detail page                               | PDET-001 (PACK-036)                                          |
| CHG-A2-19 | To do     | P1             | Replace the pack detail mocks by the partner and API reads                            | PDET-008, PDET-009, PDET-010, PDET-013, PDET-014, PDET-016,… |
| CHG-B11   | To do     | P1             | Feed the pack detail "Just opened" row with real pulls and make its tiles tappable    | LIVE-031, LIVE-032, LIVE-034                                 |
| CHG-A1-11 | To do     | P2             | Show Epic odds exactly as provided                                                    | FND-019, EPIC-010                                            |
| CHG-A1-12 | To do     | P2             | Align the counter accessibility label and the wheel motion with the prototype rules   | HOME-029, FND-052                                            |
| CHG-A2-20 | To do     | P2             | Align the odds row format                                                             | PDET-021                                                     |
| CHG-D1-13 | To do     | P2             | Make the collection search ignore diacritics                                          | COLL-010                                                     |
| CHG-B1    | Later     | P0             | Build the "Just opened" section on the Popular tab                                    | LIVE-001, LIVE-003 to LIVE-009, LIVE-011, LIVE-013 to LIVE-… |
| CHG-D1-1  | Later     | P0             | Add the Collectibles line to the Home Portfolio breakdown                             | PORT-001 to PORT-017, PORT-021                               |
| CHG-C1-7  | Later     | Decision first | Show "Add Funds" on insufficient balance and decide the funding path                  | FUND-007, FUND-008, FUND-009, FUND-010, FUND-011, FUND-012   |
| CHG-E2-4  | Later     | Decision first | Provide the production partner transport: hosts, authentication, direct or relay      | PROV-023, ADR-002, PROV-005                                  |
| CHG-A1-1  | Done      | P0             | Move the Home Collectibles section between Perps and Predict (checked twice)          | HOME-002                                                     |
| CHG-A1-2  | Done      | P0             | Make the Collectibles tabs tap only (checked twice)                                   | NAV-018                                                      |
| CHG-A1-3  | Done      | P0             | Format pack prices as "$25", "$28.50", "$1,000"                                       | FND-024, FND-019, HOME-011, POP-015, EPIC-009                |
| CHG-A2-11 | Done      | P0             | Print pack prices without ".00"                                                       | PACK-019, PDET-029 (FND-024)                                 |
| CHG-E2-17 | Done      | P0             | Format price labels without ".00" on MAIN                                             | ADR-012, ADR-014                                             |
| CHG-A1-5  | Withdrawn | Decision first | Decide and apply the Legal fallback for the Epic section                              | EPIC-022, EPIC-001, EPIC-009, EPIC-010, EPIC-012, EPIC-013,… |

Entries filed under another group that also require work here:

| Entry     | Status | Priority       | Change                                                                               | Filed under |
| --------- | ------ | -------------- | ------------------------------------------------------------------------------------ | ----------- |
| CHG-D1-2  | To do  | P0             | Keep the Collectibles row visible while loading and when the value is zero           | REST        |
| CHG-D1-3  | To do  | P0             | Show "-" when a Collectibles value is missing or cannot be loaded                    | REST        |
| CHG-D1-15 | To do  | P0             | Stop counting and listing a card once its sale is complete                           | STACK-5X    |
| CHG-E1-6  | Later  | P0             | Stop reading relay-level 404 and 401 as business outcomes in the Pack Partner client | STACK-5X    |
| CHG-D1-4  | To do  | Decision first | Decide how Collectibles enters the daily change, then implement it                   | REST        |
| CHG-E1-5  | Later  | Decision first | Route the mobile Pack Partner client through the authenticated relay                 | STACK-5X    |
| CHG-E1-7  | Done   | Decision first | Settle the multi-pack limit: 5 in code, 20 in Jira                                   | API         |
| CHG-E2-7  | Done   | Decision first | Align the maximum number of packs per purchase                                       | STACK-5X    |
| CHG-E2-19 | To do  | Decision first | Define how a category gets its icon                                                  | API         |
| CHG-D1-5  | To do  | P1             | Re-read the collection each time Home is shown                                       | REST        |
| CHG-D1-29 | To do  | P2             | Sum the collection value in integer cents                                            | REST        |

### Entries

#### CHG-A1-4 Replace the Lorem ipsum packs by the interim list of real pack codes

- Status: To do
- Target: MAIN
- Rules: HOME-007, HOME-008, HOME-021, POP-005, EPIC-018, EPIC-006, FND-048, FND-030, FND-033
- Priority: P0
- Current behaviour: `C/mocks/homePacks.ts`, `popularPacks.ts`, `packsCatalog.ts` and `epicOdds.ts` invent codes (`lorem-1`, `pack-1`), names ("Lorem ipsum"), prices, availability and Epic odds. `useHomePacks` returns the Home mock unfiltered, and `HomePack` cannot express a closed machine or a missing price.
- Required behaviour: until GAC-65, GAC-68 and GAC-145 land, Home shows a hardcoded list of 10 Collector Crypt pack codes in list order, the wheel a hardcoded list longer than 10. Only the ranking, the pack counter and the pulls since the last Epic are mocked. Name, price, availability and Epic odds come from Collector Crypt. A pack whose machine is closed or whose price is missing is not shown; on the wheel the next code takes its place.
- Where to change: `C/mocks/homePacks.ts`, `C/mocks/popularPacks.ts`, `C/mocks/epicOdds.ts` (reduce to `{ code, openedCount }` and `{ code, pullsSinceEpic }` maps plus the ordered code lists); `C/queries/homePacks.ts`, `popularPacks.ts`, `epicOdds.ts` (join with live packs); `C/types/packs.ts` (`HomePack.priceUsd` optional and `isMachineOpen`, or reuse `CatalogPack`).
- How: read live packs with `usePackPartnerPacks` (stack step 5.4, `C/providers/pack-partner/hooks/usePackPartnerPacks.ts`), which already returns only public or approved, running, open machines with `name`, `price`, `odds.epic`. In each query `select`, keep the codes of the hardcoded list that are present in the live result and have a price, in list order; slice 10 for Home and the wheel. Take the 10 codes from Product (the ticket does not list them; `API/resources/categories.json` lists the known codes, for example `pokemon_25`, `pokemon_50`, `onepiece_50`). Use the curated display names of `C/constants/packArtwork.ts` on REST so that partner names containing "Gacha" never show (FND-001). Add unit tests: closed code dropped, unpriced code dropped, order preserved, fewer than 10 when fewer are open.
- Depends on: stack steps 5.1 to 5.4 merged; the list of pack codes from Product; CHG-A1-11 for art
- Verification: the defect was re-read in the code by a second pass after the audit.
- Audit: `audits/audit-A1-foundations-nav-home.md`
- Audit 2: M-03 (Audit 2 rules HOME-005, HOME-006, HOME-007, HOME-022, HOME-025 (Audit 2 PACK-04), FND-011, HOME-012, HOME-013 (Audit 2 PACK-05), HOME-009, HOME-010 (Audit 2 PACK-06), POP-004, POP-006, POP-008, POP-009, POP-010, POP-019, POP-020 (Audit 2 PACK-07), POP-016, POP-021, POP-025 (Audit 2 PACK-08), FND-011, HOME-030, API-013, API-010 (Audit 2 DATA-03)). Audit 2: filter eligibility before the top 10 in the API (decision 1: every pack of a public machine minus a blocklist).

#### CHG-A1-9 Use the fill-weight flame in #fa7000

- Status: To do
- Target: MAIN
- Rules: HOME-015
- Priority: P0
- Current behaviour: `PackOpensBadge.tsx:54-60` renders `IconName.Fire` at `IconSize.Xs` with no colour. The design-system asset `fire.svg` is the regular Phosphor glyph and the default colour is the icon default.
- Required behaviour: Phosphor "fire" icon, fill weight, colour `#fa7000` (comments by Corey Janssen, 2026-12-01).
- Where to change: `C/components/PackOpensBadge.tsx`; a local SVG asset if the design system has no filled fire icon.
- How: check whether `@metamask/design-system-react-native` exposes a filled fire icon; if not, add the Phosphor `fire-fill` path as a small `react-native-svg` component under `C/components/` and render it with `fill="#fa7000"` (ask Design for the matching token rather than a raw hex if one exists). Keep the existing `collectiblesTestIds.flame(code)` test id.
- Depends on: nothing
- Audit: `audits/audit-A1-foundations-nav-home.md`
- Audit 2: M-03 (Audit 2 rules HOME-005, HOME-006, HOME-007, HOME-022, HOME-025 (Audit 2 PACK-04), FND-011, HOME-012, HOME-013 (Audit 2 PACK-05), HOME-009, HOME-010 (Audit 2 PACK-06), POP-004, POP-006, POP-008, POP-009, POP-010, POP-019, POP-020 (Audit 2 PACK-07), POP-016, POP-021, POP-025 (Audit 2 PACK-08), FND-011, HOME-030, API-013, API-010 (Audit 2 DATA-03))

#### CHG-A1-10 Serve pack art from the MetaMask CDN

- Status: To do
- Target: MAIN
- Rules: HOME-020
- Priority: P0
- Current behaviour: `C/mocks/artwork.ts:1-2` points to `https://raw.githubusercontent.com/MetaMask/metamask-mobile/af8e62dc.../app/components/UI/Collectibles/assets/named-packs`.
- Required behaviour: pack images are served from the MetaMask CDN.
- Where to change: `C/mocks/artwork.ts`, or better a `C/constants/packArtwork.ts` copied from REST.
- How: adopt REST's `getCollectiblesPackArtwork(packType)` (`C/constants/packArtwork.ts:192-204` on REST), which builds `https://static.cx.metamask.io/collectibles/packs/pack_partner/<code>.webp` from the pack code, and use it in the queries of CHG-A1-4. For an unknown code return no image so that `ArtworkFallback` shows, instead of REST's default Pokémon art (see CHG-A1-20).
- Depends on: CHG-A1-4; GAC-114 (CDN upload, blocked by APIPLAT-2757)
- Audit: `audits/audit-A1-foundations-nav-home.md`
- Audit 2: M-15 (Audit 2 rules FND-049, SOC-001 (Audit 2 NAV-07), DEX-009 (Audit 2 NAV-08))

#### CHG-A2-12 Wire the Packs tab tile button to the Buy Bottom Sheet

- Status: To do
- Target: MAIN (the tile to pack detail half is in PR 40774)
- Rules: PACK-022 (PACK-021)
- Priority: P0
- Current behaviour: `PackListingTile` takes `onOpenDetail` and `onOpenBuy`, but `PackListingsView` renders `<PackListingTile pack={item} />` (main:C/views/PackListingsView.tsx:47-51), so both taps do nothing. PR 40774 passes `onOpenDetail` only (pr40774:C/views/PackListingsView.tsx:58-65).
- Required behaviour: tapping "Open · [price]" opens the Buy Bottom Sheet for that pack on top of the Packs tab.
- Where to change: `C/views/PackListingsView.tsx` `renderItem`.
- How: `onOpenBuy={(pack) => navigation.navigate(collectiblesRoutes.buySheet, { packCode: pack.code, name: pack.name, priceUsd: pack.priceUsd })}`, the same params the Home tile uses (main:C/components/PackTile.tsx:34-36). Add a test in `PackListingsView.test.tsx` that pressing `packsTileBuy(code)` navigates to `CollectiblesBuySheet`.
- Depends on: nothing
- Audit: `audits/audit-A2-packs-pack-detail.md`

#### CHG-A2-13 Give the filter and sort buttons their placeholder and the "All" chip an icon

- Status: To do
- Target: MAIN
- Rules: PACK-023, PACK-006
- Priority: P0 (small)
- Current behaviour: the two `ButtonIcon` have no `onPress` (main:C/views/PackListingsView.tsx:99-108). The "All" chip has no icon (main:C/components/PackCategoryFilter.tsx:37-43).
- Required behaviour: until GAC-87 ships, tapping either button opens a placeholder; every chip has an icon.
- Where to change: `PackListingsView.tsx`, `PackCategoryFilter.tsx`.
- How: open the same placeholder used for other pending destinations (NAV-033) from both buttons; add `startIconName` to the "All" chip (icon per Design). Tests: press each button, assert the placeholder.
- Depends on: Design for the "All" icon
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: M-07 (Audit 2 rules PACK-015, PACK-051, PACK-003, PACK-019, FND-020 (Audit 2 PACK-09), PACK-038, PACK-039 (Audit 2 PACK-10), PACK-040, PACK-041, PACK-046, PACK-047, PACK-048, PACK-050 (Audit 2 PACK-11), PACK-056, PACK-057, EPIC-006 (Audit 2 PACK-12), PACK-052, PACK-014 (Audit 2 PACK-13), EPIC-004, EPIC-005 (Audit 2 EPIC-01), EPIC-005 (Audit 2 EPIC-02), EPIC-015 (Audit 2 EPIC-03), EPIC-006, EPIC-007, EPIC-011, EPIC-017 (Audit 2 EPIC-04), PDET-016, PDET-017, PDET-018 (Audit 2 EPIC-05), EPIC-022, FND-040 (Audit 2 EPIC-06), EPIC-006 (Audit 2 EPIC-07))

#### CHG-A2-14 Replace the Packs tab mocks by the catalogue read

- Status: To do
- Target: MAIN
- Rules: PACK-001, PACK-004, PACK-005, PACK-007, PACK-008, PACK-017, PACK-018, PACK-027
- Priority: P0 for the partner fields (name, price, open state: GAC-74 lists them as real data); the 7-day counter may stay mocked until GAC-68
- Current behaviour: `queries/packsCatalog.ts` calls `fetchMockCatalogPacks` and `fetchMockPackCategoryMapping` (12 placeholder packs named "Lorem ipsum" and so on, 6 categories).
- Required behaviour: names and prices from Collector Crypt, categories and their order from the MetaMask mapping, closed and unpriced packs hidden.
- Where to change: `C/hooks/usePacksCatalog.ts`, `C/queries/packsCatalog.ts`, `C/types/packs.ts`; see section 6 for the field mapping.
- How: make `usePacksCatalog` a thin adapter over `useCollectiblesPackTypes({ sort: 'price', order: 'asc', window: '7d' })`: `packs = items.map(toListedPack)`, `categories = result.categories`; keep `buildPacksCatalog` only if the client must still enforce PACK-013 tie order until CHG-A2-2 lands. Keep the view and its tests; replace the query mocks in tests by the data-service test utilities of the stack.
- Depends on: stack 5.5 and 5.6 merged; CHG-A2-1; CHG-A2-2, CHG-A2-3, CHG-A2-8 for order, icons and art
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: M-07 (Audit 2 rules PACK-015, PACK-051, PACK-003, PACK-019, FND-020 (Audit 2 PACK-09), PACK-038, PACK-039 (Audit 2 PACK-10), PACK-040, PACK-041, PACK-046, PACK-047, PACK-048, PACK-050 (Audit 2 PACK-11), PACK-056, PACK-057, EPIC-006 (Audit 2 PACK-12), PACK-052, PACK-014 (Audit 2 PACK-13), EPIC-004, EPIC-005 (Audit 2 EPIC-01), EPIC-005 (Audit 2 EPIC-02), EPIC-015 (Audit 2 EPIC-03), EPIC-006, EPIC-007, EPIC-011, EPIC-017 (Audit 2 EPIC-04), PDET-016, PDET-017, PDET-018 (Audit 2 EPIC-05), EPIC-022, FND-040 (Audit 2 EPIC-06), EPIC-006 (Audit 2 EPIC-07)). Audit 2: four product sorts, default lowest price; bounded USD filters; server categories, not provider labels; no search in Packs; apply the tie-breaks, the empty state and the reset when leaving the tab.
- Acceptance: 99.99, 100, 500 and 500.01 land in the right price bands; ties are reproducible; leaving and returning to the tab restores "All prices" and "Lowest price".

#### CHG-B5 Apply one money format per list on the Card List Item

- Status: To do
- Target: PENDING-MAIN PR 40774 (`CardListItem`), PENDING-MAIN PR 40550 (`CollectionCardTile`)
- Target: REST (`CardSummary` and its callers)
- Rules: LIVE-018
- Priority: P0
- Current behaviour: the PRs format with `minimumFractionDigits: 0, maximumFractionDigits: 0` (`P774/components/CardListItem.tsx:42-45`, `P550/components/CollectionCardTile.tsx:33-36`), so cents are always rounded away. REST formats each amount on its own, no decimals when whole and two otherwise (`R/utils/format.ts:5-6`).
- Required behaviour: whole amounts drop ".00" ("$28"); cents show only when they exist ("$28.50"); if any amount of the row needs cents, every amount of the row shows cents.
- Where to change: a helper next to `R/utils/format.ts` (or `M/utils`), plus a `valueFractionDigits` prop on the tile, set by each list.
- How: `getListFractionDigits(values) = values.some(v => v !== undefined && Math.round(v * 100) % 100 !== 0) ? 2 : 0`; pass the result to `formatFiat(new BigNumber(v), 'USD', digits)` (`app/util/formatFiat.ts` already accepts fixed digits) or to `formatCurrency` with equal minimum and maximum digits. Unit test for the helper; component test for a row with 28 and 28.5 giving "$28.00" and "$28.50".
- Depends on: decision LIVE-019 (USD or user currency; the POC uses USD on discovery tiles and the user currency on the Collection grid, `R/views/CollectiblesHome/CardsTab.tsx:259-267`).
- Audit: `audits/audit-B-discovery-social.md`

#### CHG-B10 Use the shared Card List Item in the Collection grid

- Status: To do
- Target: PENDING-MAIN PR 40550 (after PR 40774)
- Rules: LIVE-020
- Priority: P0
- Current behaviour: `P550/components/CollectionCardTile.tsx:50-88` is a separate tile with two text lines (name, value), no "[year] [card set]" line, no grade and no rarity frame.
- Required behaviour: the Collection reuses the Card List Item of "Just opened" as it is, with the "Buyback · [n]h left" pill on the slab.
- Where to change: `P774/components/CardListItem.tsx` (add an optional overlay slot), `P550/views/CollectionView.tsx:62-69`.
- How: add `overlay?: ReactNode` rendered at the top left of the frame; render `<CardListItem card={item} overlay={<pill/>} onPress=... />` in the grid; delete `CollectionCardTile` and move its tests.
- Depends on: merge order of the two PRs.
- Audit: `audits/audit-B-discovery-social.md`

#### CHG-C1-2 Replace the Buy sheet mocks with real pack, balance and limit data

- Status: To do
- Target: MAIN
- Rules: BUY-010, BUY-014, BUY-044, FEE-003, FEE-016, FUND-001, FUND-002, FUND-003, FUND-006
- Priority: P0
- Current behaviour: `BSV` imports `mockPayToken` and `mockMaxPackQuantity` (M: `BSV:27`), shows 950.22 and an icon URL on example.com, and takes `name` and `priceUsd` from route params filled by mock catalogues (M: `C/routes/BuySheet.tsx:12-18`).
- Required behaviour: pack name, price and availability come from Collector Crypt, the balance is the USDC on Solana of the selected account, shown as "USDC ($950.22)" with the USDC logo.
- Where to change: `C/routes/BuySheet.tsx` (resolve the pack from `packCode`), `BSV` props, delete `C/mocks/buySheet.ts`.
- How: pass only `packCode` in the route. In the route component read the pack with `usePackPartnerPacks()` (live price `priceAmount`, availability) and its display name, the account with `usePackPartnerAccount()`, the balance with `useUsdcBalance()`. Give `BSV` the unit price in USDC base units (string) and compute amounts with bigint as `packPurchaseAmounts.ts` does. Use the `UsdcIcon` component from the POC for the logo. See section "Mock to real data mapping". Update `BSV.test.tsx` and `BuySheet.test.tsx` to mock the hooks instead of importing mocks.
- Depends on: stack 5.4 merged; CHG-C1-5 for the balance status.
- Audit: `audits/audit-C1-buy-fund-errors.md`
- Audit 2: M-05 (Audit 2 rules BUY-001, BUY-002 (Audit 2 BUY-01), BUY-015, AUTO-002, SKIP-013, FUND-011, ERR-001 (Audit 2 BUY-02), BUY-016, BUY-017, BUY-018, BUY-020, BUY-021, BUY-022 (Audit 2 BUY-03), FEE-001, FEE-002, BUY-035 (Audit 2 BUY-04), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), ERR-001, ERR-015 (Audit 2 BUY-10))

#### CHG-C1-3 Implement the main button: purchase, "Opening..." loader and double-submit lock

- Status: To do
- Target: MAIN
- Rules: BUY-032, BUY-033, BUY-034, BUY-036, BUY-040, ERR-001, ERR-005
- Priority: P0
- Current behaviour: the button has no `onPress` (M: `BSV:189-195`); the two switches hold state that nothing reads (`BSV:76-77`).
- Required behaviour: one tap buys and opens all packs. The button shows a loader labelled "Opening..." and cannot be tapped again. On failure an error message is shown on the sheet and pack, quantity and toggles are kept. On success the user goes to the reveal flow, or to the result when "Skip reveals" is on, or to a placeholder until those screens exist.
- Where to change: `BSV` (button props, error slot), `C/routes/BuySheet.tsx` (command and navigation), `locales/languages/en.json` (`collectibles.buy_sheet.opening` = "Opening...", error keys).
- How: use `usePreparePackPartnerPurchase` then `useCompletePackPartnerPurchase` (stack 5.4) with `options: { quantity, turbo: isAutoBuyback }`; keep a ref lock in addition to the hook's own; set `isLoading` and `loadingText`; set the sheet `isInteractable={false}` and disable the close button while in flight; map errors with a code to message table like `C/utils/errorMessages.ts`. Tests: tap twice gives one command; failure keeps quantity and toggles; label is "Opening...".
- Depends on: CHG-C1-2, CHG-C1-4, CHG-C1-14.
- Audit: `audits/audit-C1-buy-fund-errors.md`
- Audit 2: M-05, M-06 (Audit 2 rules BUY-001, BUY-002 (Audit 2 BUY-01), BUY-015, AUTO-002, SKIP-013, FUND-011, ERR-001 (Audit 2 BUY-02), BUY-016, BUY-017, BUY-018, BUY-020, BUY-021, BUY-022 (Audit 2 BUY-03), FEE-001, FEE-002, BUY-035 (Audit 2 BUY-04), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), ERR-001, ERR-015 (Audit 2 BUY-10), FUND-001, FUND-002, FUND-003, FUND-004, FUND-007, FUND-010 (Audit 2 BUY-05), FEE-004, FEE-005, FEE-006, FEE-007, FEE-008, FEE-009, FEE-010, FEE-011 (Audit 2 BUY-06), FEE-013, FEE-011, FEE-015 (Audit 2 BUY-07), BUY-031, FUND-013, FUND-007 (Audit 2 BUY-09), BUY-038, ERR-008 (Audit 2 BUY-11), BUY-041, BUY-009 (Audit 2 BUY-12), AUTO-005, AUTO-003 (Audit 2 BUY-13)). Audit 2: keep the synchronous lock against double submission; loader "Opening...".
- Acceptance: two taps produce one group of operations only.

#### CHG-C1-6 Compute Max from the affordable quantity and fix quick-button selection

- Status: To do. PR 41019 was merged into main on 2026-12-02: re-read the merged code before applying.
- Target: MAIN
- Target: MAIN (PR 41019, merged into main on 2026-12-02)
- Rules: BUY-018, BUY-020, BUY-024, FEE-018
- Priority: P0
- Current behaviour: Max always sets the cap (M: `BSV:41-42`); `toOption` maps the cap to the Max button, so with a cap of 10 the "10 packs" button can never look selected (M: `BSV:39-40`).
- Required behaviour: Max sets the largest number of packs the USDC balance can pay, capped at 20. The button equal to the current quantity is shown as selected.
- Where to change: `BSV` (`toOption`, `toQuantity`, slider marks, which are module constants today and must become derived values).
- How: reuse `getMaximumAffordableQuantity(balance, unitPrice)` from `C/components/PackPurchaseSheet/packPurchaseAmounts.ts` with the 20 cap; disable Max when it is below 1 or the balance is not loaded. Decide and document the selected state when the quantity equals both a number button and Max (suggestion: highlight the number button). Use one total for display, affordability, Max and the purchase. Tests: $25 pack with $50 gives 2, with $49.99 gives 1; Max disabled at 0.
- Depends on: CHG-C1-1, CHG-C1-2. Product question in BUY-020: Max on USDC only or on the selected token.
- Audit: `audits/audit-C1-buy-fund-errors.md`
- Audit 2: M-05 (Audit 2 rules BUY-001, BUY-002 (Audit 2 BUY-01), BUY-015, AUTO-002, SKIP-013, FUND-011, ERR-001 (Audit 2 BUY-02), BUY-016, BUY-017, BUY-018, BUY-020, BUY-021, BUY-022 (Audit 2 BUY-03), FEE-001, FEE-002, BUY-035 (Audit 2 BUY-04), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), ERR-001, ERR-015 (Audit 2 BUY-10))
- Acceptance: a balance enough for 7 packs gives Max 7.

#### CHG-C1-8 Make "Total" tappable and add the "Price details" sheet

- Status: To do
- Target: MAIN
- Rules: FEE-004, FEE-006, FEE-007, FEE-008, FEE-009, FEE-010
- Priority: P0
- Current behaviour: "Total" is a plain row (M: `BSV:179-186`). No price details exist.
- Required behaviour: the "Total" label has a dotted underline and opens a bottom sheet titled "Price details" with three rows: "Packs price" with "[n] pack(s) at $[x] each." and the packs price; "Bridge fees" with "Service fees for processing the conversion to USDC on Solana" and the fee ($0 with USDC on Solana); "Total" equal to the total on the Buy sheet. No network fee row and no MetaMask fee row.
- Where to change: new `C/views/PriceDetailsSheet.tsx`, `BSV` total row, `en.json` keys under `collectibles.buy_sheet.price_details`.
- How: follow the Predict fee sheet pattern named in the ticket ("same model as MetaMask Predict"); pass quantity, unit price and bridge fee as props so the sheet has no data logic. Tests: row values for 1 and 2 packs; total equals the sheet total.
- Depends on: Bridge fee source (only when another token can pay, see CHG-C1-11).
- Audit: `audits/audit-C1-buy-fund-errors.md`
- Audit 2: M-06 (Audit 2 rules FUND-001, FUND-002, FUND-003, FUND-004, FUND-007, FUND-010 (Audit 2 BUY-05), FEE-004, FEE-005, FEE-006, FEE-007, FEE-008, FEE-009, FEE-010, FEE-011 (Audit 2 BUY-06), FEE-013, FEE-011, FEE-015 (Audit 2 BUY-07), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), BUY-031, FUND-013, FUND-007 (Audit 2 BUY-09), ERR-001, ERR-015 (Audit 2 BUY-10), BUY-038, ERR-008 (Audit 2 BUY-11), BUY-041, BUY-009 (Audit 2 BUY-12), AUTO-005, AUTO-003 (Audit 2 BUY-13)). Audit 2: the dotted Total opens Price details: pack price plus conversion or bridge cost.

#### CHG-C1-9 Show the "No Fees" chip only for USDC on Solana and fix its label

- Status: To do. PR 41047 was merged into main on 2026-12-02: re-read the merged code before applying.
- Target: MAIN
- Target: MAIN (PR 41047, merged into main on 2026-12-02)
- Rules: FEE-011, FUND-005
- Priority: P0
- Current behaviour: the chip is always rendered (M: `BSV:181-183`; P47 `BSV:233-235`); the string is "No fees".
- Required behaviour: a green "No Fees" chip is shown only when the selected payment token is USDC on Solana.
- Where to change: `BSV` total row; `collectibles.buy_sheet.no_fees`.
- How: derive `isUsdcOnSolana` from the selected token (chain is Solana mainnet and address equals the USDC mint `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`); render the chip only then. Confirm the casing with content design (the ticket writes "No Fees", MetaMask copy is sentence case). Test both cases.
- Depends on: FEE-015 decision, because the user still pays the network fee when holding SOL.
- Audit: `audits/audit-C1-buy-fund-errors.md`
- Audit 2: M-06 (Audit 2 rules FUND-001, FUND-002, FUND-003, FUND-004, FUND-007, FUND-010 (Audit 2 BUY-05), FEE-004, FEE-005, FEE-006, FEE-007, FEE-008, FEE-009, FEE-010, FEE-011 (Audit 2 BUY-06), FEE-013, FEE-011, FEE-015 (Audit 2 BUY-07), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), BUY-031, FUND-013, FUND-007 (Audit 2 BUY-09), ERR-001, ERR-015 (Audit 2 BUY-10), BUY-038, ERR-008 (Audit 2 BUY-11), BUY-041, BUY-009 (Audit 2 BUY-12), AUTO-005, AUTO-003 (Audit 2 BUY-13)). Audit 2: "No Fees" only for USDC on Solana.

#### CHG-C1-10 Add the age notice and the auto-buyback info icon

- Status: To do
- Target: MAIN
- Rules: BUY-012, BUY-041
- Priority: P0 (text pending Legal)
- Current behaviour: neither exists on main (M: `BSV:145-195`).
- Required behaviour: the text "You must be 18 or older to purchase" is always shown under the main button; the "Auto-buyback for Commons" row has an info icon.
- Where to change: `BSV`; `en.json` (`collectibles.buy_sheet.age_notice`).
- How: add a centred `BodyXs` alternative text under the button as the POC does (R: `PPS:339-345`); add an info `ButtonIcon` next to the toggle label that opens the explanation defined by the AUTO rules. Test that the text is always present.
- Depends on: Legal confirmation of the text; AUTO-005 for the info content.
- Audit: `audits/audit-C1-buy-fund-errors.md`
- Audit 2: M-06 (Audit 2 rules FUND-001, FUND-002, FUND-003, FUND-004, FUND-007, FUND-010 (Audit 2 BUY-05), FEE-004, FEE-005, FEE-006, FEE-007, FEE-008, FEE-009, FEE-010, FEE-011 (Audit 2 BUY-06), FEE-013, FEE-011, FEE-015 (Audit 2 BUY-07), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), BUY-031, FUND-013, FUND-007 (Audit 2 BUY-09), ERR-001, ERR-015 (Audit 2 BUY-10), BUY-038, ERR-008 (Audit 2 BUY-11), BUY-041, BUY-009 (Audit 2 BUY-12), AUTO-005, AUTO-003 (Audit 2 BUY-13)). Audit 2: 18+ notice (exact age and regions are Legal points, Audit 2 decision D-10).

#### CHG-C1-11 Fix the Pay With sheet before merging PR 41047

- Status: To do. PR 41047 was merged into main on 2026-12-02: make these fixes on main (check origin/main `9433cfa9f88` first, the audit read the pull request branch).
- Target: MAIN (PR 41047, merged into main on 2026-12-02)
- Rules: FUND-001, FUND-003, FUND-004, FUND-005, FUND-013, FEE-004, FEE-009, FEE-011
- Priority: P0
- Current behaviour: default token is the largest holding (P47 `BSV:98-104`); the balance is `tokenFiatAmount`, an amount in the user's display currency, formatted as USD (P47 `BSV:205-210`, `PayWithSheet.tsx:105-108`); choosing a token changes nothing else; the list comes from QuickBuy's `usePayWithTokens`, not from MetaPay; `BSV.test.tsx` is unchanged and still expects the mock balance; `PayWithSheet` has no test; the file is based on main without PR 41019 and conflicts with it; one line exceeds the formatter width (P47 `BSV:96`).
- Required behaviour: default is USDC on Solana even with a zero balance; the row shows "USDC ($950.22)" in dollars; with another token the Bridge fees are added to the total and the chip is hidden; a failed balance shows "-".
- Where to change: P47 `C/views/BuySheetView.tsx`, `C/views/PayWithSheet.tsx`, tests.
- How: seed the selection with USDC on Solana and append it to the options when absent; convert to USD explicitly (USDC balance times 1, or use a USD rate) instead of relabelling a display-currency amount; until a conversion quote exists, either keep the row non-interactive or restrict the list to USDC on Solana, because the Snap signs only an exact USDC transfer; rebase on PR 41019 and express the row with `KeyValueRow`; add tests for default token, selection and the chip.
- Depends on: decision FUND-012 and MetaPay feasibility; CHG-C1-9.
- Audit: `audits/audit-C1-buy-fund-errors.md`
- Audit 2: M-06 (Audit 2 rules FUND-001, FUND-002, FUND-003, FUND-004, FUND-007, FUND-010 (Audit 2 BUY-05), FEE-004, FEE-005, FEE-006, FEE-007, FEE-008, FEE-009, FEE-010, FEE-011 (Audit 2 BUY-06), FEE-013, FEE-011, FEE-015 (Audit 2 BUY-07), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), BUY-031, FUND-013, FUND-007 (Audit 2 BUY-09), ERR-001, ERR-015 (Audit 2 BUY-10), BUY-038, ERR-008 (Audit 2 BUY-11), BUY-041, BUY-009 (Audit 2 BUY-12), AUTO-005, AUTO-003 (Audit 2 BUY-13))

#### CHG-C1-12 Wire the Packs tab "Open" button and fix entry price formatting

- Status: To do
- Target: MAIN
- Rules: BUY-002, BUY-004, BUY-007, FEE-019
- Priority: P0
- Current behaviour: `PackListingsView` renders tiles without `onOpenBuy` (M: `C/views/PackListingsView.tsx:49`), so the "Open · price" button does nothing; PR 40774 also leaves it unwired. The Packs tab label is "Open · $25.00" (M: `PackListingTile.tsx:27`); the Popular carousel rounds to whole dollars (M: `PackCarousel.tsx:244-249`).
- Required behaviour: the button opens the Buy sheet for that pack; the label is "Open · $25", cents shown only when they exist.
- Where to change: `C/views/PackListingsView.tsx`, `C/components/PackListingTile.tsx`, `C/components/PackCarousel.tsx`.
- How: pass `onOpenBuy={(pack) => navigation.navigate(collectiblesRoutes.buySheet, { packCode: pack.code, ... })}`; add one price-label helper that drops ".00" on whole amounts and keeps two decimals otherwise, and use it on every entry button. Tests: pressing the tile button navigates; "$25" and "$25.50".
- Depends on: nothing.
- Audit: `audits/audit-C1-buy-fund-errors.md`

#### CHG-C2-18 Auto-buyback toggle on main: add the info icon and the rate content

- Status: To do
- Target: MAIN; MAIN (PR 41019 and PR 41047, merged into main on 2026-12-02) (same rows of `BuySheetView.tsx`)
- Rules: AUTO-001, AUTO-005
- Priority: P0
- Current behaviour: a row "Auto-buyback for Commons" with a switch only (`snap/main` C/views/BuySheetView.tsx:146-154; PR 41019 :160-171; PR 41047 :172-179).
- Required behaviour: the toggle carries an info icon; the info states the buyback percentage of the pack, from the pack's buyback rate, not a fixed 85%.
- Where to change: C/views/BuySheetView.tsx (and its test); C/routeNames.ts `BuySheetParams` (lines 27-31) if the rate is passed by navigation.
- How: add an info icon next to the label and an info sheet. The rate is not in `BuySheetParams` (`packCode`, `name`, `priceUsd`): read the pack through the Pack Partner packs hook of stack step 5.4 (`usePackPartnerPacks`, field `instantBuybackPercent`) by `packCode`. Strings: `collectibles.buy_sheet.auto_buyback_info` with a `{{percent}}` placeholder. Tests: BuySheetView.test.tsx.
- Depends on: stack 5.4 merged; GAC-107 copy.
- Audit: `audits/audit-C2-open-reveal-batch.md`
- Audit 2: M-06 (Audit 2 rules FUND-001, FUND-002, FUND-003, FUND-004, FUND-007, FUND-010 (Audit 2 BUY-05), FEE-004, FEE-005, FEE-006, FEE-007, FEE-008, FEE-009, FEE-010, FEE-011 (Audit 2 BUY-06), FEE-013, FEE-011, FEE-015 (Audit 2 BUY-07), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), BUY-031, FUND-013, FUND-007 (Audit 2 BUY-09), ERR-001, ERR-015 (Audit 2 BUY-10), BUY-038, ERR-008 (Audit 2 BUY-11), BUY-041, BUY-009 (Audit 2 BUY-12), AUTO-005, AUTO-003 (Audit 2 BUY-13)). Audit 2: use the rate of the pack, not a fixed 95 % / 85 % rate.

#### CHG-C2-19 Remember the "Skip reveals" choice on main

- Status: To do
- Target: MAIN; MAIN (PR 41019 and PR 41047, merged into main on 2026-12-02)
- Rules: SKIP-013, SKIP-014
- Priority: P0
- Current behaviour: `const { value: isSkipReveals, setValue: setSkipReveals } = useBoolean()` (`snap/main` C/views/BuySheetView.tsx:77; PR 41019 :78; PR 41047 :90). The choice is lost when the sheet closes.
- Required behaviour: off the first time; afterwards the toggle shows the user's last choice each time the sheet opens. If the preference cannot be saved, the sheet says it applies to this purchase only.
- Where to change: C/views/BuySheetView.tsx.
- How: port `useSkipRevealsPreference` from REST (C/components/PackPurchaseSheet/useSkipRevealsPreference.ts, AsyncStorage key `collectibles.skipReveals`, serialized writes, read failure never enables skipping) with its test, and the string "Your preference could not be saved. It will apply to this purchase only." Decide first where the choice lives (device, as in the POC, or `CollectiblesController` state); note that the POC key is not cleared on wallet reset.
- Depends on: decision on the storage location (SKIP-013 notes).
- Audit: `audits/audit-C2-open-reveal-batch.md`
- Audit 2: M-05 (Audit 2 rules BUY-001, BUY-002 (Audit 2 BUY-01), BUY-015, AUTO-002, SKIP-013, FUND-011, ERR-001 (Audit 2 BUY-02), BUY-016, BUY-017, BUY-018, BUY-020, BUY-021, BUY-022 (Audit 2 BUY-03), FEE-001, FEE-002, BUY-035 (Audit 2 BUY-04), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), ERR-001, ERR-015 (Audit 2 BUY-10))

#### CHG-C2-20 Build the revealed card screen on main from the corrected POC

- Status: To do
- Target: MAIN
- Rules: RES-001 to RES-026, RES-034, RES-040 to RES-042, RES-045, RES-048
- Priority: P0
- Current behaviour: no reveal or result route exists (`snap/main` C/routeNames.ts:3-7) and the main button of the buy sheet has no handler (C/views/BuySheetView.tsx:189-195).
- Required behaviour: GAC-78 and the reveal-flow parts of GAC-79: after a confirmed single-pack purchase the user lands on the revealed card screen with real partner data, as specified by the RES rules.
- Where to change: new route and view under C/routes/ and C/views/ on main, following the colleague's structure (route component plus view component).
- How: port `CollectiblesBatchReveal` and `CollectiblesRevealContent` from REST with CHG-C2-1 to CHG-C2-8 applied, on top of the stack data layer: `generatePack` and `completePacks` (step 5.3), `usePackPartnerOperation`, `useBuybackOffers`, `usePackPartnerSellCards`, `useUsdcBalance` (step 5.4). Until the wheel, slash and reveal stories ship (sprints 3 and 4), land directly on the revealed card, which is what the POC does with `skipReveal`.
- Depends on: stack 5.1 to 5.4 merged; purchase wiring of GAC-77 (other audit); CHG-C2-1 to CHG-C2-8.
- Audit: `audits/audit-C2-open-reveal-batch.md`
- Audit 2: M-12 (Audit 2 rules RES-014, SOLD-004, REV-016, SKIP-007, RPL-006 (Audit 2 REV-01), SEL-002, SEL-004, SEL-005, SEL-008, SEL-010 (Audit 2 REV-02), SEL-012, SEL-002, SEL-006 (Audit 2 REV-03), OPEN-002, OPEN-003, OPEN-006, OPEN-008, OPEN-010 (Audit 2 REV-04), REV-001, REV-007, REV-008, REV-009, REV-014 (Audit 2 REV-05), SKIP-004, SKIP-005, SKIP-006, SKIP-009 (Audit 2 REV-06), RES-005, RES-007, RES-008, RES-009, RES-010, RES-012 (Audit 2 REV-07), RES-002, RES-003, RES-004, RES-034 (Audit 2 REV-08), RES-025, RES-027, RES-030, RES-031 (Audit 2 REV-09), RES-029, RES-033, RES-039 (Audit 2 REV-10), BATCH-006 (Audit 2 REV-11), BATCH-010, BATCH-011, BATCH-012, BATCH-013, BATCH-016 (Audit 2 REV-12), ERR-024, ERR-008, ERR-012 (Audit 2 REV-13))

#### CHG-D1-6 Replace the mock collection query with the owned-cards read

- Status: To do
- Target: PENDING-MAIN PR 40550 (needs stack 5.1 and 5.4)
- Rules: COLL-013, COLL-014, COLL-016, COLL-023, COLL-024, COLL-025, COLL-033, VAL-001, PORT-006
- Priority: P0
- Current behaviour: `PR:queries/collection.ts:4-7` uses `queryKey: ['collectibles','collection']` and `queryFn: fetchMockCollectionCards`; `PR:mocks/collection.ts:5-62` returns five lorem ipsum cards after 400 ms. Nothing depends on the account.
- Required behaviour: no mock data; every Collector Crypt card held by the selected account, loaded at once in at most 3 calls for the largest holders; switching account updates value and grid.
- Where to change: `PR:hooks/useCollectionCards.ts`, `PR:views/CollectionView.tsx`; delete `PR:queries/collection.ts` and `PR:mocks/collection.ts` (keep the builder only as a test fixture next to `testUtils/packPartnerFixtures.ts`).
- How: `useCollectionCards` wraps `usePackPartnerCards({ enabled })` and returns `{ data: hasLoaded ? cards : undefined, isPending: !hasLoaded && !error, isError: Boolean(error) && !hasLoaded, hasRefreshError: Boolean(error) && hasLoaded, refetch }`. Feed the result through `usePackPartnerCardOffers(cards, isFocused)` so `buyback.status` is real (see CHG-D1-26). The partner list is already ordered newest first then mint (`C/providers/pack-partner/utils/cards.ts:447-452`); `sortNewestFirst` can stay as a guard but must add the mint tie-breaker. Add the state "selected account group has no Solana account" (hook returns `account: undefined`): show the empty state. Tests: rewrite `CollectionView.test.tsx` on the data-service fixtures used by `usePackPartnerCards.test.ts`; add an account-switch case.
- Depends on: stack 5.1, 5.4; CHG-D1-15 for sold cards.
- Audit: `audits/audit-D1-portfolio-collection-history.md`
- Audit 2: M-09 (Audit 2 rules COLL-013, PORT-005, COLL-023, COLL-024, COLL-038 (Audit 2 COLL-01), PORT-004, PORT-007, PORT-013, PORT-021, COLL-006, COLL-032 (Audit 2 COLL-02), PORT-019, PORT-020, COLL-028, COLL-029 (Audit 2 COLL-03), PORT-011, PORT-012, PORT-009 (Audit 2 COLL-04), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06)). Audit 2: keep the complete pagination before declaring the total final.
- Acceptance: 501 holdings fetched over several pages are all counted.

#### CHG-D1-7 Convert the collection value and the tile values to the Portfolio currency

- Status: To do
- Target: PENDING-MAIN PR 40550
- Rules: COLL-006, COLL-020, PORT-007, PORT-013
- Priority: P0
- Current behaviour: `formatCurrency(getCollectionValue(cards ?? []), 'USD')` (`PR:views/CollectionView.tsx:51`) and `formatCurrency(card.insuredValue, 'USD', ...)` (`PR:components/CollectionCardTile.tsx:33`).
- Required behaviour: the collection value and each tile value in the user's Portfolio currency; the Collection value equals the Home value for the same account, currency and moment.
- Where to change: `PR:views/CollectionView.tsx`, the tile component, `PR:utils/collection.ts`.
- How: use `useFiatNormalizer()` (`H/BalanceBreakdown/hooks/useFiatNormalizer.ts`): sum in USD first, convert the sum once (same order as the Home slice, so both numbers match), format with `formatCurrency(value, userCurrency)`. When `toUserCurrency` returns undefined (no rate), show "-". Keep a single sum helper: move `getCollectionValue` to `C/utils/collectionValue.ts` and use it from both the Home slice and the tab (PORT-013 note: one implementation). Tests: value and tile in EUR with a rate, and without a rate.
- Depends on: CHG-D1-1 for the shared helper; LIVE-019 is still "Decision needed" for tiles outside the Collection, but GAC-75 and GAC-89 fix the Collection tiles to the Portfolio currency.
- Audit: `audits/audit-D1-portfolio-collection-history.md`
- Audit 2: M-08, M-09 (Audit 2 rules COLL-001, COLL-009, COLL-016, COLL-026 (Audit 2 COLL-05), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06), CFS-001, CFS-005, CFS-006 (Audit 2 COLL-07), CFS-007, CFS-015, CFS-016, CFS-018, CFS-020 (Audit 2 COLL-08), CFS-022, VAL-003 (Audit 2 COLL-09), COLL-029, CFS-024, VAL-006 (Audit 2 COLL-10), COLL-013, PORT-005, COLL-023, COLL-024, COLL-038 (Audit 2 COLL-01), PORT-004, PORT-007, PORT-013, PORT-021, COLL-006, COLL-032 (Audit 2 COLL-02), PORT-019, PORT-020, COLL-028, COLL-029 (Audit 2 COLL-03), PORT-011, PORT-012, PORT-009 (Audit 2 COLL-04))

#### CHG-D1-8 Render the collection tiles with the shared Card List Item

- Status: To do
- Target: PENDING-MAIN PR 40550 (needs `CardListItem` from PR 40774)
- Rules: COLL-017, COLL-018, COLL-019, COLL-032, LIVE-014, LIVE-015, LIVE-016, LIVE-017, LIVE-020
- Priority: P0
- Current behaviour: `PR:components/CollectionCardTile.tsx` is a separate component with a `bg-muted` frame for every rarity, the name and the value only.
- Required behaviour: the Card List Item of GAC-83, reused as it is: slab in a frame coloured by rarity (Epic, Rare, Uncommon, Common), name (one line), "[year] [card set]" (one line), "[Insured Value] · [grader] [grade]" as plain text with no chip, "-" in place of a missing value, no card number, no rarity label; the Collection only adds the buyback pill on the slab.
- Where to change: `components/CardListItem.tsx` (PR 40774), `PR:views/CollectionView.tsx`; delete `CollectionCardTile.tsx` and its test; `Collectibles.testIds.ts`.
- How: add two optional props to `CardListItem`: `overlay?: ReactNode` rendered `absolute left-2 top-2` inside the frame (the buyback `CapsuleGlass` pill), and `formattedValue?: string` so the list decides currency and decimals (CHG-D1-7, CHG-D1-9). `CardListItem` already builds `[card.year, card.set]` and `strings('collectibles.pack_detail.value_grade')` = "{{value}} · {{grade}}"; move those two strings to a neutral key (for example `collectibles.card_list_item.*`). Tests: port the pill and fallback cases of `CollectionCardTile.test.tsx` to `CardListItem.test.tsx`.
- Depends on: PR 40774; CHG-D1-14 for the rarity of owned cards.
- Audit: `audits/audit-D1-portfolio-collection-history.md`

#### CHG-D1-9 Apply one money format per list to tile values

- Status: To do
- Target: PENDING-MAIN PR 40550 and PR 40774 (`CardListItem`); REST (`C/views/CollectiblesHome/CardsTab.tsx`)
- Rules: COLL-020, LIVE-018
- Priority: P0
- Current behaviour: PR 40550 and PR 40774 force `minimumFractionDigits: 0, maximumFractionDigits: 0`, so "$72.20" is displayed "$72". REST calls `formatCurrency(value, userCurrency)` and always shows two decimals ("$55.00").
- Required behaviour: one format per list: whole amounts drop ".00" ("$55"); cents show only when they exist; if any amount in the list needs cents, every amount in the list shows cents.
- Where to change: new helper in `C/utils/format.ts`, used by `CollectionView`, `CardsTab.renderCard` and the other Card List Item lists.
- How: `getListFractionDigits(values: (number | undefined)[]): 0 | 2` returns 2 when any defined value, rounded to cents after conversion, has a non-zero cent part, else 0; the list passes `{ minimumFractionDigits: d, maximumFractionDigits: d }` to `formatCurrency` and hands the string to the item (`formattedValue`). Compute it on the cards currently listed. Unit tests: all whole, one with cents, missing values ignored, a conversion that creates cents.
- Depends on: CHG-D1-8 for the `formattedValue` prop.
- Audit: `audits/audit-D1-portfolio-collection-history.md`

#### CHG-D1-10 Add the inert History icon to the Collection header

- Status: To do
- Target: PENDING-MAIN PR 40550
- Rules: COLL-002, COLL-003
- Priority: P0
- Current behaviour: `routes/CollectiblesHomeScreen.tsx:26-31` renders `HeaderStandard` with a back button and the title only.
- Required behaviour: on the Collection tab the header shows the back arrow, the title "Collectibles" and a History icon that is visible and does nothing when tapped, until GAC-104.
- Where to change: `routes/CollectiblesHomeScreen.tsx`, `views/HomeView.tsx`, `Collectibles.testIds.ts`, `en.json`.
- How: lift the active tab out of `HomeView` (`onTabChange(tab)` prop called from `onIndexChange`), and pass `endButtonIconProps` or an `endAccessory` with `IconName.Clock` to `HeaderStandard` when the tab is `collection`. No `onPress`. Add `collectibles.collection.history: "History"` as the accessibility label. Tests: `CollectiblesHomeScreen.test.tsx` (icon present on Collection, absent on the other tabs, press is a no-op).
- Depends on: nothing
- Audit: `audits/audit-D1-portfolio-collection-history.md`
- Audit 2: M-15 (Audit 2 rules FND-049, SOC-001 (Audit 2 NAV-07), DEX-009 (Audit 2 NAV-08)). Audit 2: History stays inert until the criteria of GAC-104 exist.

#### CHG-D1-11 Lay out and pin the Collection toolbar as specified

- Status: To do
- Target: PENDING-MAIN PR 40550
- Rules: COLL-001, COLL-011, COLL-026
- Priority: P0
- Current behaviour: `PR:views/CollectionView.tsx:76-124` stacks the value, a full-width search bar, and a row with the line (left) and the two buttons (right) above the `FlashList`; all of it is fixed, so the value never scrolls away.
- Required behaviour: top to bottom: value, search bar with the filter button and the sort button to its right, the filter and sort line, the grid. On scroll the value scrolls away; the search bar, the line and both buttons stay pinned under the tabs.
- Where to change: `PR:views/CollectionView.tsx`, `PR:components/CollectionSkeleton.tsx`.
- How: put the search field (`flex-1`) and the two `ButtonIcon`s in one row, the line under it. Make the value a collapsing header: track the list offset with a Reanimated scroll handler and translate or collapse the value block over its measured height, while the toolbar block stays in normal flow above the list; the empty, no-result and error states stay in the list area. Skeleton to match. View test: after a scroll event the toolbar test ids are still on screen.
- Depends on: nothing
- Audit: `audits/audit-D1-portfolio-collection-history.md`
- Audit 2: M-08 (Audit 2 rules COLL-001, COLL-009, COLL-016, COLL-026 (Audit 2 COLL-05), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06), CFS-001, CFS-005, CFS-006 (Audit 2 COLL-07), CFS-007, CFS-015, CFS-016, CFS-018, CFS-020 (Audit 2 COLL-08), CFS-022, VAL-003 (Audit 2 COLL-09), COLL-029, CFS-024, VAL-006 (Audit 2 COLL-10))

#### CHG-D1-12 Open a placeholder from the filter button, the sort button and a tile

- Status: To do
- Target: PENDING-MAIN PR 40550
- Rules: COLL-011, COLL-022
- Priority: P0
- Current behaviour: the two `ButtonIcon`s have no `onPress` (`PR:views/CollectionView.tsx:113-122`); `renderItem` passes no `onPress` to the tile (`:62-68`).
- Required behaviour: until GAC-89, tapping either button opens a placeholder; until GAC-90, tapping a tile opens a placeholder for the Card Details page.
- Where to change: `PR:views/CollectionView.tsx`, `routeNames.ts`, `routes/CollectiblesLayout.tsx`.
- How: agree with Design what the placeholder is. Minimal version: a bottom sheet titled "Price range" and one titled "Sort cards" with the existing "Coming soon" string (`collectibles.marketplace.coming_soon`), and a pushed screen `CollectiblesCard` with a back header that receives `{ mint }` so GAC-90 only replaces the body. Tests: press opens the sheet or the route.
- Depends on: nothing
- Audit: `audits/audit-D1-portfolio-collection-history.md`
- Audit 2: M-08 (Audit 2 rules COLL-001, COLL-009, COLL-016, COLL-026 (Audit 2 COLL-05), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06), CFS-001, CFS-005, CFS-006 (Audit 2 COLL-07), CFS-007, CFS-015, CFS-016, CFS-018, CFS-020 (Audit 2 COLL-08), CFS-022, VAL-003 (Audit 2 COLL-09), COLL-029, CFS-024, VAL-006 (Audit 2 COLL-10))

#### CHG-D1-26 Feed the buyback pill of the tile from partner data

- Status: To do (feed the pill from `offer.expiresAt`, decision 2 of 2026-12-02)
- Target: PENDING-MAIN PR 40550; STACK-5X branch (step 5.1 schema, step 5.4 hooks)
- Rules: COLL-021 (label rules BB-016 to BB-021 belong to the other auditor)
- Priority: P0
- Current behaviour: `getBuybackLabel` shows the pill when `card.buyback.status === 'available'` and counts down from `card.acquiredAt + 72 h` (`PR:utils/collection.ts:24-44`). On real data the wallet read returns `buyback: { status: 'unknown' }` for a recent card (`C/providers/pack-partner/utils/cards.ts:392`) and `acquiredAt` is the partner `lastTransferredAt` (`cards.ts:391`), so the pill never shows without the offer reads, and a card received by transfer starts a fresh 72 h countdown on the device. `buyback/available` returns `available` and `amount` only (`schemas/packPartner.ts:284-288`).
- Required behaviour: the pill shows only while the card can still be sold back, with the real time left.
- Where to change: `PR:views/CollectionView.tsx`, `PR:utils/collection.ts`; `schemas/packPartner.ts` if the partner adds an expiry.
- How: enrich the cards with `usePackPartnerCardOffers` (one `buyback/available` read per card acquired in the last 72 h, at most 4 at a time) and show the pill only for `status === 'available'`. Ask Collector Crypt for the window end in `buyback/available` (for example `expiresAt`); accept it as an optional field and prefer it to `acquiredAt + 72 h`. Tests: a card with status `unknown` shows no pill; a card with an expiry uses it.
- Depends on: BB-010 (which timestamp starts the window) and BB-014 (received cards), both open.
- Audit: `audits/audit-D1-portfolio-collection-history.md`
- Audit 2: M-09 (Audit 2 rules COLL-013, PORT-005, COLL-023, COLL-024, COLL-038 (Audit 2 COLL-01), PORT-004, PORT-007, PORT-013, PORT-021, COLL-006, COLL-032 (Audit 2 COLL-02), PORT-019, PORT-020, COLL-028, COLL-029 (Audit 2 COLL-03), PORT-011, PORT-012, PORT-009 (Audit 2 COLL-04), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06)). Audit 2: `CardTile` only renders a pending sale badge, not the buyback pill.

#### CHG-D2-5 Fix the countdown of the pending Collection pull request and feed it with real offers

- Status: To do (use `getBuybackTimeLeft` and `offer.expiresAt` from CHG-D2-3 and CHG-D2-4)
- Target: PENDING-MAIN PR 40550
- Rules: BB-016, BB-019, BB-020, BB-024, BB-009, BB-010
- Priority: P0 (GAC-75, sprint 2)
- Current behaviour: `utils/collection.ts:42` rounds hours down (`Math.floor`), so a card shows "71h left" right after opening and "1h left" with exactly 60 minutes left; `hooks/useNow.ts` refreshes every 60 s but not on return to the foreground; the pill has no accessible label (`components/CollectionCardTile.tsx:41-44, 65-76`); the pill needs `card.buyback.status === 'available'`, which is true only in the mock (`mocks/collection.ts`), and the window start is the mocked `acquiredAt`.
- Required behaviour: as in CHG-D2-4.
- Where to change: pr-40550 `utils/collection.ts` (`getBuybackLabel`), `hooks/useNow.ts`, `components/CollectionCardTile.tsx`, `hooks/useCollectionCards.ts`, `queries/collection.ts`.
- How: use `Math.ceil` for hours and switch to minutes when 60 minutes or less remain; add an AppState listener to `useNow`; add the accessible label to the tile; replace the mock query with `usePackPartnerCards()` composed with `usePackPartnerCardOffers(cards, isFocused)` from stack 5.4, because the inventory read returns `buyback.status: 'unknown'` for cards inside the window and each offer is its own read; use the expiry from CHG-D2-3 instead of `acquiredAt`. Update `utils/collection.test.ts`.
- Depends on: stack 5.4 merged; CHG-D2-3
- Audit: `audits/audit-D2-cards-buyback-transfer.md`
- Audit 2: M-09 (Audit 2 rules COLL-013, PORT-005, COLL-023, COLL-024, COLL-038 (Audit 2 COLL-01), PORT-004, PORT-007, PORT-013, PORT-021, COLL-006, COLL-032 (Audit 2 COLL-02), PORT-019, PORT-020, COLL-028, COLL-029 (Audit 2 COLL-03), PORT-011, PORT-012, PORT-009 (Audit 2 COLL-04), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06))

#### CHG-D2-26 Replace the mocked buyback rate of the pack detail pull request

- Status: To do
- Target: PENDING-MAIN PR 40774
- Rules: BB-003, BB-002
- Priority: P0 (sprint 2 comment of 2026-11-23: no fixed percentage)
- Current behaviour: `mocks/packDetail.ts:99` sets `buybackRatePercent: 85` for every pack.
- Required behaviour: any percentage shown comes from the pack's own buyback rate.
- Where to change: pr-40774 `hooks/usePackDetail.ts`, `queries/packDetail.ts`.
- How: read `instantBuybackPercent` of the pack from the Pack Partner packs read (stack 5.4 `usePackPartnerPacks`, mapped from the machine field `instantBuyback`, `C/providers/pack-partner/utils/packs.ts:42`); hide the row when the pack is unknown.
- Depends on: stack 5.4 merged
- Audit: `audits/audit-D2-cards-buyback-transfer.md`

#### CHG-E2-2 Replace the MAIN mock queries with the data-service hooks

- Status: To do
- Target: MAIN; PENDING-MAIN PR 40774, PR 40550; MAIN (PR 41019, merged into main on 2026-12-02)
- Rules: DATA-001, DATA-002, DATA-006, DATA-015, DATA-020, ADR-016, ADR-017, ADR-027, ADR-033
- Priority: P0
- Current behaviour: every screen reads constants: `C/queries/homePacks.ts:9-13`, `C/queries/popularPacks.ts:16-20`, `C/queries/packsCatalog.ts:13-21`, `C/queries/epicOdds.ts:5-8`, `C/views/BuySheetView.tsx:27` (`mockPayToken`, `mockMaxPackQuantity`), plus `queries/packDetail.ts` (PR 40774) and `queries/collection.ts` (PR 40550). Partner data that must be real is mocked.
- Required behaviour: partner data is real (pack name, price, availability, Epic odds, cards, insured values, grades, buyback offer, recent pulls, slab images). Only the Collectibles API and Social API values are mocked in P0 (pack ranking, 7 day counter, pulls since the last Epic), and they go through the data service.
- Where to change: `C/hooks/useHomePacks.ts`, `usePopularPacks.ts`, `usePacksCatalog.ts`, `useEpicHuntPacks.ts`, `C/queries/*`, `C/types/packs.ts`, `C/views/BuySheetView.tsx`, `C/routes/BuySheet.tsx`, and in the PRs `hooks/usePackDetail.ts`, `usePackJustOpened.ts`, `usePackCards.ts`, `useCollectionCards.ts`.
- How: follow the mapping table of section 6 line by line. Keep the view models (`HomePack`, `ListedPack`, `EpicHuntPack`) and build them in the hooks from `usePackPartnerPacks()` (name, `price`, `priceAmount`, `odds.epic`, open state) joined by pack code with `useCollectiblesPackTypes()` (order, `openedCount`, `pulledSinceLastEpic`, category). Make `openedCount` and `pullsSinceEpic` optional or nullable in `C/types/packs.ts` so a missing value is not shown as 0. Pass `priceAmount` and the pack code in the buy sheet route params. Delete `C/mocks/*` and `C/queries/*` once unused. Update the hook unit tests to mock the Engine messenger with `testUtils/renderPackPartnerHook.tsx`, and the component view tests to use the Collectibles preset.
- Depends on: STACK-5X steps 5.1, 5.4, 5.6 merged; CHG-E2-1 for purchases; CHG-E2-13 for units.
- Audit: `audits/audit-E2-provider-data-flag.md`
- Audit 2: M-04 (Audit 2 rules API-010, API-111, API-117 (Audit 2 API-01), API-016 (Audit 2 API-02), API-026, API-027 (Audit 2 API-03), API-028, API-030 (Audit 2 API-04), API-032, API-117 (Audit 2 API-05), API-036, API-147 (Audit 2 API-06), API-040, API-134, API-135 (Audit 2 API-07), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09), API-051, API-052, API-053, API-056 (Audit 2 API-10), API-058, API-059, API-060, API-061 (Audit 2 API-11), RELAY-001, RELAY-002, RELAY-004, RELAY-018, RELAY-037 (Audit 2 API-12), PROV-025 (Audit 2 I-01), PROV-005, PROV-048 (Audit 2 I-02), PROV-013, PROV-037 (Audit 2 I-03), PROV-018, PROV-038 (Audit 2 I-04), PROV-031, PROV-040 (Audit 2 I-05), PROV-015, PROV-029, PROV-031 (Audit 2 I-06)). Audit 2: wire the recent views of main to the query hooks of steps 5.4 and 5.6 and remove their production fixtures; do not replace the holdings service by the API history.

#### CHG-E2-12 Key the collection query by the selected account

- Status: To do
- Target: PENDING-MAIN PR 40550
- Rules: DATA-015
- Priority: P0
- Current behaviour: `queries/collection.ts:4-7` uses the key `['collectibles', 'collection']`; the same cached list would be shown after an account switch.
- Required behaviour: every wallet-scoped read is keyed by the selected Solana account and never shows another account's data.
- Where to change: `C/queries/collection.ts`, `C/hooks/useCollectionCards.ts` in the PR.
- How: replace the mock query by `usePackPartnerCards()` (STACK-5X step 5.4), whose key is `['PackPartnerDataService:getOwnedCards', environment, address]`. If the PR must merge before the stack, add the address from `selectSelectedInternalAccountByScope` to the key and disable the query without an account. View test: switch account, expect a different list.
- Depends on: STACK-5X step 5.4 for the real hook.
- Audit: `audits/audit-E2-provider-data-flag.md`
- Audit 2: M-04 (Audit 2 rules API-010, API-111, API-117 (Audit 2 API-01), API-016 (Audit 2 API-02), API-026, API-027 (Audit 2 API-03), API-028, API-030 (Audit 2 API-04), API-032, API-117 (Audit 2 API-05), API-036, API-147 (Audit 2 API-06), API-040, API-134, API-135 (Audit 2 API-07), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09), API-051, API-052, API-053, API-056 (Audit 2 API-10), API-058, API-059, API-060, API-061 (Audit 2 API-11), RELAY-001, RELAY-002, RELAY-004, RELAY-018, RELAY-037 (Audit 2 API-12), PROV-025 (Audit 2 I-01), PROV-005, PROV-048 (Audit 2 I-02), PROV-013, PROV-037 (Audit 2 I-03), PROV-018, PROV-038 (Audit 2 I-04), PROV-031, PROV-040 (Audit 2 I-05), PROV-015, PROV-029, PROV-031 (Audit 2 I-06))
- Acceptance: a response for a previous account never replaces the data of the newly selected account.

#### CHG-E2-16 Remove social elements from v1 surfaces

- Status: To do
- Target: PENDING-MAIN PR 40774; REST
- Rules: ADR-010, ADR-018, ADR-022
- Priority: P0 for PR 40774 (about to be on main), P1 for REST
- Current behaviour: PR 40774 renders `PackActivityLine` from `activity: { openerName: 'Lorem', otherOpeners: 1240, pullerName: 'Ipsum', pulledRarity: 'rare' }` (`mocks/packDetail.ts:108-113`). REST renders a `friends` section and a leaderboard on the Popular tab (`OverviewTab.tsx:137-140,166-173`) and reads `usePackSocialContext` for the Home tiles (`CollectiblesSection.tsx:101-103`).
- Required behaviour: "Social is out of v1": every social element is removed or hidden and its data is not required.
- Where to change: PR 40774 `components/PackActivityLine.tsx`, `views/PackDetailView.tsx`, `types/packs.ts` (`PackActivity`), `mocks/packDetail.ts`; REST `OverviewTab.tsx`, `CollectiblesSection.tsx`.
- How: delete the activity line and its type and strings from the PR. In REST, remove the `friends` and `leaderboard` sections and the social context read from the v1 entry points, or put them behind a separate flag that defaults to off. Update the view tests that assert these sections.
- Depends on: nothing
- Audit: `audits/audit-E2-provider-data-flag.md`
- Audit 2: M-15 (Audit 2 rules FND-049, SOC-001 (Audit 2 NAV-07), DEX-009 (Audit 2 NAV-08)). Audit 2: hide Social v1, the Gachadex header entry and the actions not shipped; keep useful services (5.7, 5.8) without exposed navigation; they do not allow every button to have effects in the Core release.

#### CHG-E2-18 Serve pack art from the MetaMask CDN with a neutral fallback everywhere

- Status: To do
- Target: MAIN; REST
- Rules: ASSET-003, ASSET-004, ASSET-006, ASSET-008
- Priority: P0 once APIPLAT-2757 is unblocked (the fallback part can be done now)
- Current behaviour: MAIN loads art from `https://raw.githubusercontent.com/MetaMask/metamask-mobile/af8e62dc.../assets/named-packs` (`C/mocks/artwork.ts:1-2`). The wheel shows nothing when the image is missing or fails (`C/components/PackCarousel.tsx:100-111`). REST builds `https://static.cx.metamask.io/collectibles/packs/pack_partner/<code>.webp` for codes in a local allowlist and uses `pokemon_25.webp` for every other pack (`C/constants/packArtwork.ts:192-204`), with no `onError` handling in `C/components/PackArtwork/PackArtwork.tsx`; its mock catalogue still points at GitHub (`SC/MockCollectiblesApiClient.ts:35`).
- Required behaviour: pack images come from the MetaMask CDN, not from the bundle or another host; a pack art that fails to load is replaced by a neutral placeholder and the tile, wheel or slash screen stays usable.
- Where to change: `C/mocks/artwork.ts` (or its replacement constant), `C/components/PackCarousel.tsx`, REST `C/constants/packArtwork.ts`, `C/components/PackArtwork/PackArtwork.tsx`, `SC/MockCollectiblesApiClient.ts`.
- How: one constant for the CDN base and one function `getPackArtUrl(providerQualifiedPackType)`; agree the path convention with the `collectibles-assets` repository (ASSET-008). In the wheel and in `PackArtwork`, track a failed URL and render `ArtworkFallback` (`C/components/ArtworkFallback.tsx`). For an unknown pack return no URL so the fallback shows, not another pack's art. Tests: component tests firing `onError`.
- Depends on: APIPLAT-2757 (CDN deployment); the path convention from GAC-114.
- Audit: `audits/audit-E2-provider-data-flag.md`
- Audit 2: M-15 (Audit 2 rules FND-049, SOC-001 (Audit 2 NAV-07), DEX-009 (Audit 2 NAV-08)). Audit 2: inventory the assets of GAC-114 and their fallbacks, with no secrets.
- Acceptance: a CDN error shows the fallback.

#### CHG-E2-24 Show an error state instead of endless skeletons when MAIN is opened offline

- Status: To do
- Target: MAIN
- Rules: DATA-025, DATA-024
- Priority: P0 (GAC-71 and GAC-72 are Done)
- Current behaviour: the hooks return only `data` and `isPending` (`C/hooks/useEpicHuntPacks.ts:32`, `C/hooks/usePacksCatalog.ts:12-15`). The app query client pauses queries while offline (`app/core/ReactQueryService/ReactQueryService.ts:84`), so `isPending` stays true and the sections keep their skeletons.
- Required behaviour: offline, the main page still opens and shows its own error states; header and tabs stay usable.
- Where to change: the four hooks in `C/hooks/` and the sections that consume them.
- How: read `useNetworkTier()` and expose `isOffline` and `error`, as the stack hooks do (`PP/hooks/usePackPartnerPacks.ts:43-57`); never treat `null` as offline. Render the section's empty or error state when offline or errored. This is solved for free by CHG-E2-2 if the stack hooks are adopted. View tests with the network tier preset set to `NONE`.
- Depends on: nothing (or CHG-E2-2)
- Audit: `audits/audit-E2-provider-data-flag.md`
- Audit 2: M-02 (Audit 2 rules FND-044, FND-045, FND-046 (Audit 2 NAV-01), HOME-002, NAV-002, NAV-003 (Audit 2 NAV-02), ONB-001, ONB-002, ONB-005 (Audit 2 NAV-03), NAV-015, NAV-016, NAV-019 (Audit 2 NAV-04), NAV-018, NAV-020, NAV-021 (Audit 2 NAV-05), NAV-023, NAV-024 (Audit 2 NAV-06)). Audit 2 acceptance: offline, the user can still change tab.

#### CHG-A1-6 Implement the gauge colour and flame bands once Legal validates

- Status: To do (unblocked by decision 7 of 2026-12-02: Legal validated the full design; colour tokens still come from Design)
- Target: MAIN
- Rules: EPIC-012, EPIC-013, EPIC-015, EPIC-016
- Priority: Decision first
- Current behaviour: the badge shows only the signed number in a neutral capsule (`EpicOverdueBadge.tsx:30-34`); `EpicHuntPack` carries `pullsOverAverage` but not the ratio (`C/types/packs.ts:65-67`).
- Required behaviour: ratio below 1: green, no flame, negative number. Ratio from 1 up to 1.1: yellow, one flame ("0" at exactly the average). Ratio from 1.1 up to 1.5: orange, two flames. Ratio from 1.5: red, three flames. 1.1 is orange and 1.5 is red. These flames are independent of the 20,000 popularity threshold.
- Where to change: `C/types/packs.ts` (`EpicHuntPack.ratio`); `C/hooks/useEpicHuntPacks.ts` (pass `pack.ratio`); `C/utils/epicOdds.ts` (new pure `getEpicBand(ratio): { tone: 'green' | 'yellow' | 'orange' | 'red'; flames: 0 | 1 | 2 | 3 }`); `C/components/EpicOverdueBadge.tsx`.
- How: add `getEpicBand` with boundaries `< 1`, `< 1.1`, `< 1.5`, else. Render the flames and tone in the badge with design tokens chosen by Design (colour values are not in Jira). Unit tests at 0.99, 1, 1.0999, 1.1, 1.4999, 1.5. Add the band to the accessibility label.
- Depends on: CHG-A1-5; colour tokens from Design
- Audit: `audits/audit-A1-foundations-nav-home.md`
- Audit 2: M-07 (Audit 2 rules PACK-015, PACK-051, PACK-003, PACK-019, FND-020 (Audit 2 PACK-09), PACK-038, PACK-039 (Audit 2 PACK-10), PACK-040, PACK-041, PACK-046, PACK-047, PACK-048, PACK-050 (Audit 2 PACK-11), PACK-056, PACK-057, EPIC-006 (Audit 2 PACK-12), PACK-052, PACK-014 (Audit 2 PACK-13), EPIC-004, EPIC-005 (Audit 2 EPIC-01), EPIC-005 (Audit 2 EPIC-02), EPIC-015 (Audit 2 EPIC-03), EPIC-006, EPIC-007, EPIC-011, EPIC-017 (Audit 2 EPIC-04), PDET-016, PDET-017, PDET-018 (Audit 2 EPIC-05), EPIC-022, FND-040 (Audit 2 EPIC-06), EPIC-006 (Audit 2 EPIC-07))

#### CHG-A2-15 Remove the rotating social line from pack detail

- Status: To do
- Target: PENDING-MAIN PR 40774
- Rules: PDET-012 (FND-049)
- Priority: Decision first (expected outcome: remove)
- Current behaviour: `PackActivityLine` rotates every 4500 ms between "Opened by {{name}} and {{count}} others" and "{{name}} pulled a [rarity] card" from mock data, under the stats row (pr40774:C/components/PackActivityLine.tsx; PackDetailHeader.tsx:109).
- Required behaviour: no social element in v1; the same line was removed from the Pack Wheel on 2026-11-30 with nothing in its place.
- Where to change: `PackDetailHeader.tsx`, `PackActivityLine.tsx` and its test, `PackActivity` in `types/packs.ts`, the mock, strings `collectibles.pack_detail.opened_by` and `pulled_*`.
- How: delete the component, the type, the mock field and the five strings; update `PackDetailHeader.test.tsx`.
- Depends on: confirmation by Benoit Mulocher (PDET-012)
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: M-10, M-15 (Audit 2 rules PDET-002, PDET-006, PDET-007 (Audit 2 PACK-14), FND-019, PDET-009 (Audit 2 PACK-15), PDET-010 (Audit 2 PACK-16), PDET-024, PDET-025, PDET-026 (Audit 2 PACK-17), PDET-032, PDET-011, PDET-027 (Audit 2 PACK-18), PDET-031, FND-043 (Audit 2 PACK-19), PDET-004, PDET-012 (Audit 2 PACK-20), LIVE-003, LIVE-004, LIVE-005, LIVE-006, FND-041 (Audit 2 FEED-01), LIVE-007, LIVE-008, LIVE-011 (Audit 2 FEED-02), LIVE-013, LIVE-025 (Audit 2 FEED-03), LIVE-014, LIVE-017, LIVE-026, LIVE-027 (Audit 2 FEED-04), LIVE-021, HITS-012 (Audit 2 FEED-05), HITS-004, HITS-005 (Audit 2 FEED-06), HITS-007, HITS-008, HITS-009 (Audit 2 FEED-07), FND-049, SOC-001 (Audit 2 NAV-07), DEX-009 (Audit 2 NAV-08)). Audit 2: remove the Social v1 context.

#### CHG-B12 Decide the pack detail activity line before it ships

- Status: To do
- Target: PENDING-MAIN PR 40774
- Target: REST
- Rules: SOC-010, SOC-001
- Priority: Decision first
- Current behaviour: PR 40774 shows a line that changes every 4,500 ms between "Opened by {{name}} and {{count}} others" and "{{name}} pulled a Rare card" with static names (`P774/components/PackActivityLine.tsx:18-49`, `P774/mocks/packDetail.ts:109-114`). REST shows a static social summary beside the Open button (`R/views/CollectiblesPack/CollectiblesPackSections.tsx:197-214`, `CollectiblesPack.tsx:400-408`).
- Required behaviour: not decided. Option (a): no line, as on the wheel. Option (b): a non-social line with a data source that exists.
- Where to change: PR: `PackActivityLine.tsx`, `PackDetailHeader.tsx:109`, `types/packs.ts` (`PackActivity`), strings `collectibles.pack_detail.opened_by` and `pulled_*`. REST: `PackSocialFooter`.
- How: for (a) delete the component, the type, the mock field and the strings, and in REST delete `PackSocialFooter`. For (b) the only real figures today are `openedLast7d`, `rarityCounts24h` and `pulledSinceLastEpic` of `GET /v1/pack-types/{packType}/stats`; no source gives opener names or a view count.
- Depends on: Product (Benoit Mulocher) and Design; GAC-88 body to update.
- Audit: `audits/audit-B-discovery-social.md`
- Audit 2: M-15 (Audit 2 rules FND-049, SOC-001 (Audit 2 NAV-07), DEX-009 (Audit 2 NAV-08))

#### CHG-B16 Define the analytics events of the two rows

- Status: To do
- Target: MAIN
- Target: REST
- Rules: LIVE-030, HITS-018
- Priority: Decision first
- Current behaviour: no analytics call exists in the Collectibles folder on any target.
- Required behaviour: events must fire; names, properties and triggers are not defined (GAC-110 is empty).
- Where to change: the row components, once the Data Team has defined the events.
- How: use the `mms-analytics` skill and the existing event builder; unit tests on call sites.
- Depends on: Data Team.
- Audit: `audits/audit-B-discovery-social.md`
- Audit 2: M-15 (Audit 2 rules FND-049, SOC-001 (Audit 2 NAV-07), DEX-009 (Audit 2 NAV-08))

#### CHG-C1-23 Decide and apply one money format

- Status: To do
- Target: MAIN
- Target: REST
- Rules: FEE-019, BUY-014, FUND-003, FUND-016
- Priority: Decision first
- Current behaviour: main shows "$25.00" for amount and total; the POC shows "$25"; the POC balance shows "USDC ($950)" for a whole balance; the POC balance pill shows "1034.47" without separator and up to 6 decimals.
- Required behaviour: price labels drop ".00"; balances, totals and amounts where money moves show two decimals; the pill shows "1,034.47".
- Where to change: one shared helper pair in `C/utils/format.ts` (`formatPriceLabel`, `formatMoneyAmount`), used by `BSV`, `PPS`, `ReplitSaleWallet.tsx`, entry buttons.
- How: after the decision on whether the sheet "Total" is a price label or a total, replace the direct `formatCurrency` and `formatFiat` calls. Balances always pass `fractionDigits = 2`.
- Depends on: decision 8 of the chapter (owner Corey Janssen).
- Audit: `audits/audit-C1-buy-fund-errors.md`
- Audit 2: M-06 (Audit 2 rules FUND-001, FUND-002, FUND-003, FUND-004, FUND-007, FUND-010 (Audit 2 BUY-05), FEE-004, FEE-005, FEE-006, FEE-007, FEE-008, FEE-009, FEE-010, FEE-011 (Audit 2 BUY-06), FEE-013, FEE-011, FEE-015 (Audit 2 BUY-07), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), BUY-031, FUND-013, FUND-007 (Audit 2 BUY-09), ERR-001, ERR-015 (Audit 2 BUY-10), BUY-038, ERR-008 (Audit 2 BUY-11), BUY-041, BUY-009 (Audit 2 BUY-12), AUTO-005, AUTO-003 (Audit 2 BUY-13)). Audit 2: balance format "USDC ($...)".

#### CHG-C1-28 Add analytics events and partner attribution to the purchase flow

- Status: To do
- Target: MAIN
- Target: STACK-5X branch
- Rules: BUY-045
- Priority: Decision first
- Current behaviour: no analytics call exists in the Collectibles folders of main or the POC; the purchase request carries no attribution field and the relay schema is strict.
- Required behaviour: events on the Buy sheet and the rest of the flow; attribution preserved across purchase, opening, buyback and recovery. No event is defined yet.
- Where to change: sheet route component and provider transitions, once the event list exists.
- How: follow the `mms-analytics` skill; emit from the view layer and from controller state transitions, never from the provider's HTTP code.
- Depends on: event list from the Data Team (GAC-110).
- Audit: `audits/audit-C1-buy-fund-errors.md`
- Audit 2: M-15 (Audit 2 rules FND-049, SOC-001 (Audit 2 NAV-07), DEX-009 (Audit 2 NAV-08))

#### CHG-E2-3 Define and enforce the conditions for turning the flag on in production

- Status: To do
- Target: MAIN; STACK-5X step 5.6 and 5.8 (mock injection)
- Rules: FLAG-007, FLAG-009, FLAG-010, DATA-002, PROV-010
- Priority: Decision first
- Current behaviour: `collectiblesEnabled` is version-gated (`C/selectors/featureFlags.ts:6-11`), but the minimum version is only a remote value and nothing in the app knows whether a build still carries mock screens. MAIN would show the values listed under "FLAG-007". STACK-5X and REST inject `MockCollectiblesApiClient` and `MockCollectiblesSocialApiClient` in every build (`SD/collectibles-data-services-init.ts:35,45`); on mainnet these return empty lists.
- Required behaviour: P0 ships in production behind the flag with the two APIs mocked; no ticket says when the flag may be turned on. A user must never see placeholder pack names, prices or balances.
- Where to change: release process page (GAC-46); `tests/feature-flags/feature-flag-registry.ts` (`collectiblesEnabled.productionDefault.minimumVersion`); `SD/collectibles-data-services-init.ts`.
- How: (1) Product and engineering decide the gate: the flag is turned on only for a version in which CHG-E2-2 is done, and the LaunchDarkly minimum version is set to that version, never lower. Write this on the release page with the owner. (2) Record in the registry default the first version without placeholder data. (3) In `collectibles-data-services-init.ts`, make the choice of client explicit: keep the mock for P0 if product accepts mocked ranking and counters in production, and then give it mainnet data (the current mock is empty on mainnet), or inject a client that reports "unavailable" so sections show their empty state instead of an empty catalogue that hides every pack. (4) Add a unit test that fails if `C/mocks/` is imported by a file outside tests once CHG-E2-2 is merged.
- Depends on: product decision (Benoit Mulocher, Edouard Bougon, Francis Nepomuceno); CHG-E2-2.
- Audit: `audits/audit-E2-provider-data-flag.md`
- Audit 2: M-02, M-15 (Audit 2 rules FND-044, FND-045, FND-046 (Audit 2 NAV-01), HOME-002, NAV-002, NAV-003 (Audit 2 NAV-02), ONB-001, ONB-002, ONB-005 (Audit 2 NAV-03), NAV-015, NAV-016, NAV-019 (Audit 2 NAV-04), NAV-018, NAV-020, NAV-021 (Audit 2 NAV-05), NAV-023, NAV-024 (Audit 2 NAV-06), FND-049, SOC-001 (Audit 2 NAV-07), DEX-009 (Audit 2 NAV-08)). Audit 2 asks for a feature, phase and flag matrix for every surface; flag off hides the entry points.
- Acceptance: flags off and on verified per phase; no Core button opens a demo Social mutation.

#### CHG-E2-20 Add the Collectibles analytics events once they are defined

- Status: To do
- Target: MAIN; REST
- Rules: ANA-001, ANA-002
- Priority: Decision first
- Current behaviour: the only event is the generic Home section view (`CollectiblesSection.tsx:76-85`). No Collectibles event is declared or fired for the Trade menu tap (`TradeWalletActions.tsx:430-432`), tab changes, the buy sheet, purchase, reveal or buyback.
- Required behaviour: 25 stories require "Analytics events fire as listed below" and list nothing; events must be added to the Segment repository (GAC-110).
- Where to change: `app/core/Analytics/MetaMetrics.events.ts`; a new `C/hooks/useCollectiblesAnalytics.ts`; call sites in views.
- How: wait for the event catalogue from the Data Team, then follow the `mms-analytics` skill: declare the events, fire them from the views, never from the provider, and never include the wallet address, the memo or a signature as a property.
- Depends on: event catalogue (Edouard Bougon with the Data Team).
- Audit: `audits/audit-E2-provider-data-flag.md`
- Audit 2: M-15 (Audit 2 rules FND-049, SOC-001 (Audit 2 NAV-07), DEX-009 (Audit 2 NAV-08)). Audit 2: GAC-110 gives no approved event catalogue; define events, triggers, non-sensitive payloads and deduplication before the Data Team validates them.
- Acceptance: no event doubled on render or resume; no raw transaction logged.

#### CHG-A1-7 Give the pack wheel its loading, failure, art fallback, reload and detail behaviours

- Status: To do
- Target: MAIN
- Rules: POP-018, POP-019, POP-022, POP-023, POP-024, NAV-025, FND-034
- Priority: P1
- Current behaviour: `PackCarousel` returns `null` while loading and on failure (`:288-290`); a pack without art renders an empty pressable and there is no `onError` (`:100-111`); tapping the focused pack does nothing (`:165-169`); `usePopularPacks` never refetches.
- Required behaviour: while loading, a skeleton with a disabled "Open" button; on API failure or empty list the skeleton stays and the button stays disabled, no message; a failed art shows a neutral placeholder and the pack stays usable; the wheel reloads when the user comes back to the Popular tab; tapping the focused pack's art opens its pack detail page.
- Where to change: `C/components/PackCarousel.tsx`; `C/hooks/usePopularPacks.ts`; `C/Collectibles.testIds.ts` (`packCarouselPackArtFallback` already exists); `C/components/PackCarousel.test.tsx`.
- How: add `PackCarouselSkeleton` (wheel block, two text lines, a `Button isDisabled` with the "Open" label) and render it when `isPending`, `isError` or the list is empty. Track failed URLs as `PackArt.tsx:29-30` does and render `ArtworkFallback` with the existing fallback test id; invert the test "does not render an artwork fallback for a pack without art". Refetch on focus with the `useFocusEffect` pattern of `H/Sections/Collectibles/CollectiblesSection.tsx:59-68`; because tabs do not blur the screen, also refetch when the Popular tab becomes the active tab. In `focusPack`, when `delta === 0` navigate to `collectiblesRoutes.packDetail` with `{ packCode }` (route from PR 40774).
- Depends on: PR 40774 for the pack detail route
- Audit: `audits/audit-A1-foundations-nav-home.md`
- Audit 2: M-03 (Audit 2 rules HOME-005, HOME-006, HOME-007, HOME-022, HOME-025 (Audit 2 PACK-04), FND-011, HOME-012, HOME-013 (Audit 2 PACK-05), HOME-009, HOME-010 (Audit 2 PACK-06), POP-004, POP-006, POP-008, POP-009, POP-010, POP-019, POP-020 (Audit 2 PACK-07), POP-016, POP-021, POP-025 (Audit 2 PACK-08), FND-011, HOME-030, API-013, API-010 (Audit 2 DATA-03))

#### CHG-A1-8 Open pack detail from the pack name too, and restore art after rebase

- Status: To do
- Target: PENDING-MAIN PR 40774
- Rules: HOME-017, NAV-032, EPIC-023
- Priority: P1
- Current behaviour: in the PR, the `Pressable` with `detailLink` wraps only `PackArt` (and its badge); the name `Text` is outside. The PR snapshot also drops `imageUrl` and `imageContentFit` from the `PackArt` call and removes the `PackCarousel` test ids, because it predates the carousel and art commits on main.
- Required behaviour: tapping the pack art, the pack name or the pack counter opens the pack detail page; only the price opens the Buy Bottom Sheet.
- Where to change: `C/components/PackTile.tsx`; `C/components/PackTile.test.tsx`.
- How: move the name `Text` inside the detail `Pressable` (keep the price `Pressable` as a sibling so the two targets do not nest). After rebasing on main, keep `imageUrl={pack.imageUrl}` and `imageContentFit={pack.imageContentFit}` on `PackArt`, keep `HomePack.imageUrl`, `PopularPack` and the carousel test ids. Add a test: pressing the name navigates to `collectiblesRoutes.packDetail` with the pack code.
- Depends on: nothing
- Audit: `audits/audit-A1-foundations-nav-home.md`

#### CHG-A2-16 Make the cards of pack detail tappable

- Status: To do
- Target: PENDING-MAIN PR 40774
- Rules: PDET-028 (PDET-039)
- Priority: P1
- Current behaviour: `CardListItem` supports `onPress` but both lists render it without one (pr40774:C/views/PackDetailView.tsx:40-44; JustOpenedSection.tsx:16-18), so the tile is a plain view.
- Required behaviour: tapping a card opens its card details page (other user's card, or the user's own card in the Collection); a placeholder until GAC-85 and GAC-90 ship.
- Where to change: `PackDetailView.tsx`, `JustOpenedSection.tsx` (accept an `onCardPress` prop), `PackDetailScreen.tsx`.
- How: pass `onPress` to both lists and navigate to the placeholder destination used elsewhere (NAV-033). Tests: press a card in each section.
- Depends on: GAC-85 and GAC-90 for the real destination
- Audit: `audits/audit-A2-packs-pack-detail.md`

#### CHG-A2-17 Fix the value and grade line of the Card List Item

- Status: To do
- Target: PENDING-MAIN PR 40774
- Rules: PDET-015 (FND-026)
- Priority: P1
- Current behaviour: the Insured Value is formatted with zero decimals in every case (pr40774:C/components/CardListItem.tsx:42-45), so $72.20 prints "$72". The grade is the partner label joined to the company, "PSA GEM-MT 10" (lines 35, 88-90; CardListItem.test.tsx:39).
- Required behaviour: third line "[Insured Value] · [grader] [grade]", for example "$55 · CGC 10". Inside one list every amount uses one format: if any amount has cents all show two decimals, otherwise none.
- Where to change: `CardListItem.tsx` (accept a `showCents` prop decided by the list), `JustOpenedSection.tsx`, `PackDetailView.tsx`.
- How: compute `showCents = cards.some(c => c.insuredValue !== undefined && !Number.isInteger(c.insuredValue))` per list and pass it down; confirm with Design whether "[grade]" is the numeric grade ("10") or the full label, and map accordingly. Update `CardListItem.test.tsx`.
- Depends on: the currency decision FND-022 does not block this; Design answer on the grade text
- Audit: `audits/audit-A2-packs-pack-detail.md`

#### CHG-A2-18 Make every entry point reach a working pack detail page

- Status: To do
- Target: PENDING-MAIN PR 40774
- Rules: PDET-001 (PACK-036)
- Priority: P1
- Current behaviour: `fetchMockPackDetail` only knows the Packs tab codes `pack-1` to `pack-12` and throws for others (pr40774:C/mocks/packDetail.ts:81-85); the Home tiles carry `lorem-1` to `lorem-10`, so that entry shows "Couldn't load this pack". The PR branch predates `PackCarousel` (the Pack Wheel on main), which links only to the buy sheet (main:C/components/PackCarousel.tsx:134-135).
- Required behaviour: Home tile, Packs tab tile, Pack Wheel and Epic tile each open the page of the selected pack.
- Where to change: `mocks/packDetail.ts` or the mock code sets; after rebase `components/PackCarousel.tsx`.
- How: rebase on main, add the pack detail link to the wheel art and name, and either align the mock codes across Home, Popular and catalogue mocks or go straight to CHG-A2-19. Add a route test from each entry.
- Depends on: nothing
- Audit: `audits/audit-A2-packs-pack-detail.md`

#### CHG-A2-19 Replace the pack detail mocks by the partner and API reads

- Status: To do
- Target: PENDING-MAIN PR 40774
- Rules: PDET-008, PDET-009, PDET-010, PDET-013, PDET-014, PDET-016, PDET-020, PDET-022, PDET-024, PDET-038 (FND-009)
- Priority: P1 (GAC-88 lists price, buyback rate, average card value, odds, ranges, the pack cards and recent pulls as real data)
- Current behaviour: `queries/packDetail.ts` reads `mocks/packDetail.ts`: buyback 85 for every pack, average = price times 1.1, odds bands as multiples of the price, 30 fake cards, "Just opened" identical for every pack.
- Required behaviour: figures exactly as the partner provides them; only the since-last-Epic counts may be mocked.
- Where to change: `C/hooks/usePackDetail.ts`, `usePackCards.ts`, `usePackJustOpened.ts`, `C/types/packs.ts`; see section 6.
- How: build `PackDetail` from `usePackPartnerPacks()` (name, price, `instantBuybackPercent`, `expectedValue`, `odds` as fractions times 100, `tierRanges`) plus the catalogue item for the category; map `usePackPartnerInventory(code)` (cursor pages of 20) and `usePackPartnerOpenings({ packType: code })` to the two lists, keyed by `opening.id` for pulls because a mint can repeat; read the Epic counts from `usePackTypeStats`. Leave "Top card" as "-" until CHG-A2-7. Remove the 85 constant.
- Depends on: stack 5.1 to 5.6 merged; CHG-A2-6, CHG-A2-7, CHG-A2-8
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: M-10 (Audit 2 rules PDET-002, PDET-006, PDET-007 (Audit 2 PACK-14), FND-019, PDET-009 (Audit 2 PACK-15), PDET-010 (Audit 2 PACK-16), PDET-024, PDET-025, PDET-026 (Audit 2 PACK-17), PDET-032, PDET-011, PDET-027 (Audit 2 PACK-18), PDET-031, FND-043 (Audit 2 PACK-19), PDET-004, PDET-012 (Audit 2 PACK-20), LIVE-003, LIVE-004, LIVE-005, LIVE-006, FND-041 (Audit 2 FEED-01), LIVE-007, LIVE-008, LIVE-011 (Audit 2 FEED-02), LIVE-013, LIVE-025 (Audit 2 FEED-03), LIVE-014, LIVE-017, LIVE-026, LIVE-027 (Audit 2 FEED-04), LIVE-021, HITS-012 (Audit 2 FEED-05), HITS-004, HITS-005 (Audit 2 FEED-06), HITS-007, HITS-008, HITS-009 (Audit 2 FEED-07))

#### CHG-B11 Feed the pack detail "Just opened" row with real pulls and make its tiles tappable

- Status: To do
- Target: PENDING-MAIN PR 40774
- Rules: LIVE-031, LIVE-032, LIVE-034
- Priority: P1
- Current behaviour: `P774/hooks/usePackJustOpened.ts` reads `fetchMockJustOpened` (`P774/queries/packDetail.ts:25-29`): 8 static cards, identical for every pack, never refreshed; `JustOpenedSection.tsx:16-18` gives the tiles no `onPress`; empty copy "No cards to show yet".
- Required behaviour: the latest cards pulled from this pack only, most recent first, strictly chronological; a tap opens the card details page under the rule of LIVE-021.
- Where to change: `hooks/usePackJustOpened.ts`, `queries/packDetail.ts`, `mocks/packDetail.ts`, `components/JustOpenedSection.tsx`.
- How: replace the query by `usePackPartnerOpenings({ packType: packCode }, { enabled })`; key the list by `opening.id`; pass `onPress` (placeholder until GAC-85 and GAC-90); wire pause and resume as in CHG-B1; delete `fetchMockJustOpened` and `mockJustOpenedCards`; if the Replit empty copy is wanted, set `collectibles.pack_detail.no_cards` for this row to "No recent pulls available for this pack yet" (the POC string is "No recent openings for this pack yet."). Update `JustOpenedSection.test.tsx`.
- Depends on: stack 5.4; GAC-88 gives no row size and no polling interval for this variant (the hook defaults are 20 and 1 second).
- Audit: `audits/audit-B-discovery-social.md`
- Audit 2: M-10 (Audit 2 rules PDET-002, PDET-006, PDET-007 (Audit 2 PACK-14), FND-019, PDET-009 (Audit 2 PACK-15), PDET-010 (Audit 2 PACK-16), PDET-024, PDET-025, PDET-026 (Audit 2 PACK-17), PDET-032, PDET-011, PDET-027 (Audit 2 PACK-18), PDET-031, FND-043 (Audit 2 PACK-19), PDET-004, PDET-012 (Audit 2 PACK-20), LIVE-003, LIVE-004, LIVE-005, LIVE-006, FND-041 (Audit 2 FEED-01), LIVE-007, LIVE-008, LIVE-011 (Audit 2 FEED-02), LIVE-013, LIVE-025 (Audit 2 FEED-03), LIVE-014, LIVE-017, LIVE-026, LIVE-027 (Audit 2 FEED-04), LIVE-021, HITS-012 (Audit 2 FEED-05), HITS-004, HITS-005 (Audit 2 FEED-06), HITS-007, HITS-008, HITS-009 (Audit 2 FEED-07))

#### CHG-A1-11 Show Epic odds exactly as provided

- Status: To do
- Target: MAIN
- Rules: FND-019, EPIC-010
- Priority: P2
- Current behaviour: `C/hooks/useEpicHuntPacks.ts:23-26` formats the odds as a percent with `maximumFractionDigits: 2`, so 0.125% prints "0.13%".
- Required behaviour: Epic odds are displayed exactly as Collector Crypt provides them, without rounding.
- Where to change: `C/hooks/useEpicHuntPacks.ts`.
- How: raise `maximumFractionDigits` to the precision the partner publishes (the API accepts odds summing to 1 within 0.00001, so 3 fraction digits of a percent are safe) or format from the decimal string. Add a test with odds 0.00125.
- Depends on: nothing
- Audit: `audits/audit-A1-foundations-nav-home.md`
- Audit 2: M-07 (Audit 2 rules PACK-015, PACK-051, PACK-003, PACK-019, FND-020 (Audit 2 PACK-09), PACK-038, PACK-039 (Audit 2 PACK-10), PACK-040, PACK-041, PACK-046, PACK-047, PACK-048, PACK-050 (Audit 2 PACK-11), PACK-056, PACK-057, EPIC-006 (Audit 2 PACK-12), PACK-052, PACK-014 (Audit 2 PACK-13), EPIC-004, EPIC-005 (Audit 2 EPIC-01), EPIC-005 (Audit 2 EPIC-02), EPIC-015 (Audit 2 EPIC-03), EPIC-006, EPIC-007, EPIC-011, EPIC-017 (Audit 2 EPIC-04), PDET-016, PDET-017, PDET-018 (Audit 2 EPIC-05), EPIC-022, FND-040 (Audit 2 EPIC-06), EPIC-006 (Audit 2 EPIC-07))

#### CHG-A1-12 Align the counter accessibility label and the wheel motion with the prototype rules

- Status: To do
- Target: MAIN
- Rules: HOME-029, FND-052
- Priority: P2
- Current behaviour: labels are "{n} opens" and "{n} opens, trending" (`collectibles.home.opens`, `opens_trending`). The wheel float runs regardless of the reduced motion setting, visibility and app state (`PackCarousel.tsx:72-89`).
- Required behaviour: "Trending · {count} opened in the last 7 days" when the flame is shown, otherwise "{count} opened in the last 7 days". Animated elements stop when offscreen, in the background, under a sheet, or when reduced motion is on.
- Where to change: en.json `collectibles.home.opens.*`, `collectibles.home.opens_trending.*`; `C/components/PackCarousel.tsx`.
- How: change the four strings (keep the plural forms). In `PackCarouselItem`, add `AccessibilityInfo.isReduceMotionEnabled()` with its change listener, `useIsFocused()` and an `AppState` listener to the float condition, as REST does in `C/components/CollectiblesDiscovery/ReplitPackWheel.tsx:105-130`.
- Depends on: nothing
- Audit: `audits/audit-A1-foundations-nav-home.md`

#### CHG-A2-20 Align the odds row format

- Status: To do
- Target: PENDING-MAIN PR 40774; REST
- Rules: PDET-021
- Priority: P2 (Replit only)
- Current behaviour: PR prints "Rare · 7.5%" in regular weight and "$37.50 – $100.00" (pr40774:C/views/PackDetailView.tsx:165-186; en.json `value_range` "{{min}} – {{max}}"). REST prints "$125 – $500" and never "$min+" (rest:C/views/CollectiblesPack/CollectiblesPackSections.tsx:136-138).
- Required behaviour: rarity dot, label, dot separator, percentage in bold; on the right "$min–$max" with an en dash and no spaces, or "$min+" when the rarity has no upper bound.
- Where to change: `RarityRow.tsx` and `en.json` on the PR; `PackRarityMetrics` on REST.
- How: split label and percentage into two `Text` nodes with the percentage bold; change the string to "{{min}}–{{max}}"; format bounds with the helper of CHG-A2-11.
- Depends on: Design confirmation (the rule is prototype only)
- Audit: `audits/audit-A2-packs-pack-detail.md`

#### CHG-D1-13 Make the collection search ignore diacritics

- Status: To do
- Target: PENDING-MAIN PR 40550
- Rules: COLL-010
- Priority: P2
- Current behaviour: `PR:utils/collection.ts:15-21` lower-cases and trims only; "pokemon" does not match "Pokémon".
- Required behaviour: trimmed query matched as one substring, ignoring case and diacritics; empty query matches every card.
- Where to change: `PR:utils/collection.ts` `searchCardsByName`.
- How: normalise both sides with `normalize('NFD').replace(/[\u0300-\u036f]/gu, '').toLowerCase()` (as REST `matchesSearch`, without its "dragonball" alias). Unit test with an accented name.
- Depends on: nothing
- Audit: `audits/audit-D1-portfolio-collection-history.md`
- Audit 2: M-08 (Audit 2 rules COLL-001, COLL-009, COLL-016, COLL-026 (Audit 2 COLL-05), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06), CFS-001, CFS-005, CFS-006 (Audit 2 COLL-07), CFS-007, CFS-015, CFS-016, CFS-018, CFS-020 (Audit 2 COLL-08), CFS-022, VAL-003 (Audit 2 COLL-09), COLL-029, CFS-024, VAL-006 (Audit 2 COLL-10))

#### CHG-B1 Build the "Just opened" section on the Popular tab

- Status: Later (arrives on main with the merge of the 5.x stack)
- Target: MAIN (after STACK-5X step 5.4, Pack Partner hooks, and PENDING-MAIN PR 40774, which brings `CardListItem`)
- Rules: LIVE-001, LIVE-003 to LIVE-009, LIVE-011, LIVE-013 to LIVE-018, LIVE-020 to LIVE-028
- Priority: P0
- Current behaviour: `M/views/PopularView.tsx:18-21` renders the pack wheel and Epic Hunt only. The string `collectibles.landing.just_opened` ("Just opened") exists and is unused. No hook, no row.
- Required behaviour: a section titled "Just opened" with a horizontal row of the latest 20 pulls of all packs, newest on the left, strictly chronological, never sorted or highlighted by value or rarity; a check for new pulls every second while the tab is open; a new pull enters on the left showing the back of the slab, then flips (placeholder animation accepted until GAC-124); nothing moves while the user scrolls the row, new pulls are added once the row is back at its start; the row reloads when the user comes back to the tab; skeleton tiles while loading, on failure and on an empty feed, with no message and no retry; a failed update keeps the tiles; each tile is the Card List Item; a tap opens the card details page (placeholder until GAC-85 and GAC-90).
- Where to change: new `components/JustOpenedRow.tsx` (or generalise `JustOpenedSection` of PR 40774 with an optional `packCode`), mounted in `views/PopularView.tsx` (position owned by the Popular tab chapter); data from `usePackPartnerOpenings({}, { enabled })` (`S/providers/pack-partner/hooks/usePackPartnerOpenings.ts`).
- How: (1) call the hook with no filter and `enabled` = Popular tab is the active TabView route, the screen is focused and no sheet covers it; (2) render `data` (already capped at 20 and sorted) with `CardListItem`, keyed by `opening.id` (a mint can be pulled twice); (3) wire `onScrollBeginDrag` and `onScroll` (offset of 4 px or more) to `pause()`, and `onScrollEndDrag` and `onMomentumScrollEnd` (offset under 4 px) to `resume()`; (4) show three `CardListItemSkeleton` when `isPending`, when `isError`, or when `data` is empty; (5) reuse the arrival animation of the POC (`R/components/CollectiblesDiscovery/ReplitPullArrival.tsx`) as the placeholder, played only for a new first item whose back scan has loaded; (6) tests: a component view test `PopularView.view.test.tsx` for the 20 tiles, the order, the three skeleton cases and the fact that the other sections still render on failure; unit tests of the scroll hold wiring. The hook already has its own timer tests.
- Depends on: merge of stack 5.1 to 5.4; PR 40774; CHG-B5 (money format); decision LIVE-019 (currency).
- Audit: `audits/audit-B-discovery-social.md`

#### CHG-D1-1 Add the Collectibles line to the Home Portfolio breakdown

- Status: Later (arrives on main with the merge of the 5.x stack)
- Target: MAIN (new pull request, after stack 5.1 and 5.4 are merged)
- Rules: PORT-001 to PORT-017, PORT-021
- Priority: P0
- Current behaviour: origin/main has five slices only (`H/BalanceBreakdown/constants.ts`, `types.ts` `SliceKey = 'tokens' | 'money' | 'perps' | 'predict' | 'defi'`). No pending pull request of the colleague touches `H/BalanceBreakdown` or `H/components/HomepageBalanceBreakdown`.
- Required behaviour: a line "Collectibles" with the percent of the total and the value; value = sum of the current Insured Values of every Collector Crypt card held by the selected account's Solana address, a missing value counting 0; converted to the Portfolio currency; two decimals; hidden and excluded from the total when the feature flag is off; tap opens the Collectibles experience on the Collection tab (through onboarding the first time, once GAC-106 exists); Back returns to Home.
- Where to change: port from REST `H/BalanceBreakdown/types.ts` (add `'collectibles'`), `constants.ts` (append to `SLICE_ORDER`), `hooks/slices/useCollectiblesSlice.ts` (new), `hooks/useBalanceBreakdown.ts`, `utils/aggregateHero24hDelta.ts` (comment only), `H/components/HomepageBalanceBreakdown/homepageBalanceBreakdown.constants.ts` (label key `collectibles.title`), `useHomepageBalanceBreakdownNavigation.ts` (case `collectibles`), and from the module `C/hooks/useCollectiblesPortfolioValue.ts`, `C/utils/collectionValue.ts`.
- How: (1) export `useCollectiblesPortfolioValue` from `C/index.ts` and import it from there (module boundary rule of `C/README.md`), not from the inner path as REST does. (2) On MAIN the route param is `tab: 'collection'` (`routeNames.ts:18-20`), not `initialTab: 'cards'`: navigate with `navigation.navigate(collectiblesRoutes.root, { screen: collectiblesRoutes.home, params: { tab: 'collection' } })`. (3) Until onboarding is delivered, navigate straight to the tab; keep the `hasCompletedOnboarding` branch behind the existence of the onboarding route. (4) Apply CHG-D1-2 and CHG-D1-3 in the same pull request. (5) Tests: port `useBalanceBreakdown.test.ts` cases, `HomepageBalanceBreakdown.test.tsx` navigation case and `CollectiblesBalance.view.test.tsx` (conversion, loading, error, zero after a sale, empty collection kept after a refresh error); add a case for the flag off (row absent, total unchanged).
- Depends on: stack 5.1 (`PackPartnerDataService:getOwnedCards`) and 5.4 (`usePackPartnerCards`); Legal answer for PORT-011 (inclusion in the total is what the port does today); CHG-D1-2, CHG-D1-3.
- Audit: `audits/audit-D1-portfolio-collection-history.md`

#### CHG-C1-7 Show "Add Funds" on insufficient balance and decide the funding path

- Status: Later (decision 6 of 2026-12-02: "Add Funds" through MetaMask Pay; MetaMask Pay support for this flow is not released, and an earlier investigation found it unable to deliver USDC on Solana, epic CONF-1882)
- Target: MAIN
- Target: REST
- Rules: FUND-007, FUND-008, FUND-009, FUND-010, FUND-011, FUND-012
- Priority: Decision first (the label and the enabled state are P0 once decided)
- Current behaviour: main never compares the balance. The POC keeps "Buy n packs", disables it and shows "Not enough USDC on Solana. Add funds before buying." (R: `PPS:307-316`, `:332`). No funding flow exists. The POC documentation says alternate-token payment waits for MetaMask Pay support of a Solana USDC destination (R: `C/README.md:203`); an earlier project note records that MetaMask Pay is EVM only with Solana as a source only (epic CONF-1882) and recommends the Bridge view with a Solana USDC destination and completion through `BridgeStatusController`. The repo-root `ADR-collectibles.md` still documents Quick Buy with an automatic purchase after funding.
- Required behaviour: when the balance is below the total the main button reads "Add Funds" and stays enabled; tapping it opens the funding module; afterwards the user is back on the sheet with the same pack, quantity and toggles; the purchase is not executed automatically (pending FUND-012).
- Where to change: `BSV` or `PPS` main button; a new funding entry in the route component; `en.json` (`collectibles.buy_sheet.add_funds` = "Add Funds").
- How: once the mechanism is decided, open it with destination USDC on Solana and the shortfall, keep the sheet mounted underneath, refresh `useUsdcBalance().refresh()` on return. Do not navigate away from the sheet route in a way that unmounts its state.
- Depends on: decision FUND-012 and the feasibility answer from the MetaPay team (FUND-004 note); casing "Add Funds" versus "Add funds" from content design.
- Audit: `audits/audit-C1-buy-fund-errors.md`
- Audit 2: M-06 (Audit 2 rules FUND-001, FUND-002, FUND-003, FUND-004, FUND-007, FUND-010 (Audit 2 BUY-05), FEE-004, FEE-005, FEE-006, FEE-007, FEE-008, FEE-009, FEE-010, FEE-011 (Audit 2 BUY-06), FEE-013, FEE-011, FEE-015 (Audit 2 BUY-07), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), BUY-031, FUND-013, FUND-007 (Audit 2 BUY-09), ERR-001, ERR-015 (Audit 2 BUY-10), BUY-038, ERR-008 (Audit 2 BUY-11), BUY-041, BUY-009 (Audit 2 BUY-12), AUTO-005, AUTO-003 (Audit 2 BUY-13)). Audit 2: check that the real MetaMask Pay API can deliver USDC on Solana; keep the point blocked if it cannot and document the release difference, with no fake working sheet; wire the USDC tap and Add Funds with a quote and a return to the checkout; define how Max is computed after another currency is chosen (the latest GAC-77 comment gives no algorithm). Do not invent a MetaMask Pay integration from the Replit alone. Audit 2 decision D-03 (MetaMask Pay capability) is still open.
- Acceptance: insufficient funds is not a balance failure; cancelling the funding keeps quantity and toggles; an alternative currency shows the real quoted fees; USDC on Solana shows a bridge cost of 0; a new quote never silently changes the reviewed price; zero SOL follows the sponsoring actually supported; no transactional Turbo before the GAC-107 criteria are validated.

#### CHG-E2-4 Provide the production partner transport: hosts, authentication, direct or relay

- Status: Later (decision 4 of 2026-12-02 settled the choice: always the MetaMask relay; implementation waits for the relay deployment, then follow the "If relay" branch of How)
- Target: MAIN (`SC/PackPartnerApiClient.ts` and `PP/constants/environment.ts` are already merged); STACK-5X step 5.1
- Rules: PROV-023, ADR-002, PROV-005
- Priority: Decision first, then P0
- Current behaviour: hosts come only from `MM_PACK_PARTNER_<NET>_API_URL` and `MM_PACK_PARTNER_<NET>_CARDS_API_URL` (`PP/constants/environment.ts:77-91`); none is set in any tracked build configuration; a release build has no URL and throws `CONFIGURATION_ERROR` (`SC/PackPartnerApiClient.ts:414-416,683-685`). The only authentication is a development-only `x-api-key` (`PP/constants/environment.ts:97-115`, `SC/PackPartnerApiClient.ts:390-397`).
- Required behaviour: a production partner environment is reachable from a production build; no development or mock endpoint is reachable from it; the choice between calling Collector Crypt directly and calling the MetaMask relay is decided (RELAY-021).
- Where to change: build environment configuration (the files that define release environment variables, for example `builds.yml`); `PP/constants/environment.ts`; `SC/PackPartnerApiClient.ts` (`createPackPartnerApi`, `callCollectibles`, `getWalletCards`).
- How: after the decision. If relay: set both URLs to `<collectibles-api-host>/v1/relay/pack-partner`, add an `getAuthHeaders: () => Promise<Record<string, string>>` option to `createPackPartnerApi` and send the MetaMask bearer token on every call including the cards read, verify that `GET cards/<wallet>/?step=500&orderBy=dateDesc` with the trailing slash matches the relay route `cards/:wallet`, map the relay's own errors (401, 403, 502, 503) to `PackPartnerErrorCode` values, and remove `PACK_PARTNER_DEVNET_API_KEY`. If direct: obtain public production hosts and the partner's rate limits, and document that no MetaMask key is embedded. In both cases add the mainnet and devnet values to the release and QA build configurations and a test in `PP/constants/environment.test.ts` that a release configuration resolves non-empty mainnet URLs.
- Depends on: decision RELAY-021 / ADR-002 (Edouard Bougon); relay authentication contract (RELAY-018).
- Audit: `audits/audit-E2-provider-data-flag.md`

#### CHG-A1-1 Move the Home Collectibles section between Perps and Predict

- Status: Done (2026-12-02, collectibles-rest, commit 754be581791, in the files of main present in the POC; still has to reach main through a pull request. Price tests pass; the home order and tab tests are written but their suites do not load locally because of missing modules)
- Target: MAIN
- Target: REST
- Rules: HOME-002
- Priority: P0
- Current behaviour: Collectibles renders after Predict. `H/Homepage.tsx` on main: `enabledSections` lists PREDICT (`:227`) before COLLECTIBLES (`:231`) and the JSX renders `PredictHomeSection` (`:349-355`) before `CollectiblesSection` (`:356-361`). REST has the same order (`:358-371`).
- Required behaviour: the section sits between the Perps section and the Predict section.
- Where to change: `app/components/Views/Homepage/Homepage.tsx` (`enabledSections` array and the JSX, which must stay in the same order because the array drives `sectionIndex`); `Homepage.test.tsx` test "places Collectibles right after Predictions" (`:946-953`).
- How: move the COLLECTIBLES entry and the `<CollectiblesSection>` element directly before PREDICT in both places. When the A/B variant `showPerpsAboveTokens` renders Perps above Tokens, keep Collectibles immediately before Predict (order Perps, Tokens, Collectibles, Predict) and state that in a comment. Rename the test to "places Collectibles between Perps and Predictions" and update the expected `sectionIndex` values of both sections. No string change.
- Depends on: nothing
- Verification: the defect was re-read in the code by a second pass after the audit.
- Audit: `audits/audit-A1-foundations-nav-home.md`

#### CHG-A1-2 Make the Collectibles tabs tap only

- Status: Done (2026-12-02, collectibles-rest, commit 754be581791, in the files of main present in the POC; still has to reach main through a pull request. Price tests pass; the home order and tab tests are written but their suites do not load locally because of missing modules)
- Target: MAIN
- Rules: NAV-018
- Priority: P0
- Current behaviour: `C/views/HomeView.tsx:55-62` renders `TabView` with default swiping; `C/routes/CollectiblesLayout.test.tsx:122-133` asserts "changes tab on swipe".
- Required behaviour: tabs change only on tap; a horizontal swipe never changes tab.
- Where to change: `C/views/HomeView.tsx` (`TabView` props); `C/routes/CollectiblesLayout.test.tsx`.
- How: pass `swipeEnabled={false}` to `TabView`. Replace the swipe test by one that asserts the pager receives `swipeEnabled: false` (or `scrollEnabled: false` on the mocked pager) and that tapping each tab still selects it. Check that the wheel pan gesture in `PackCarousel` still works with the pager locked. PR 40550 touches the same file: apply on top of it.
- Depends on: nothing
- Verification: the defect was re-read in the code by a second pass after the audit.
- Audit: `audits/audit-A1-foundations-nav-home.md`
- Audit 2: M-02 (Audit 2 rules FND-044, FND-045, FND-046 (Audit 2 NAV-01), HOME-002, NAV-002, NAV-003 (Audit 2 NAV-02), ONB-001, ONB-002, ONB-005 (Audit 2 NAV-03), NAV-015, NAV-016, NAV-019 (Audit 2 NAV-04), NAV-018, NAV-020, NAV-021 (Audit 2 NAV-05), NAV-023, NAV-024 (Audit 2 NAV-06)). Audit 2: on main, `TabView` does not disable swipe explicitly; set `swipeEnabled={false}` to state the contract whatever the default of the installed version.

#### CHG-A1-3 Format pack prices as "$25", "$28.50", "$1,000"

- Status: Done (2026-12-02, collectibles-rest, commit 754be581791, in the files of main present in the POC; still has to reach main through a pull request. Price tests pass; the home order and tab tests are written but their suites do not load locally because of missing modules) (`packPriceFormatOptions`)
- Target: MAIN
- Rules: FND-024, FND-019, HOME-011, POP-015, EPIC-009
- Priority: P0
- Current behaviour: `PackTile.tsx:70` and `PackListingTile.tsx:27` call `formatCurrency(priceUsd, 'USD')`, which prints two decimals ("$25.00"). `PackCarousel.tsx:245-248` forces `minimumFractionDigits: 0, maximumFractionDigits: 0`, so "$28.50" prints "$29".
- Required behaviour: price labels drop ".00" on whole amounts and show two decimals only when cents exist; comma for thousands; always USD with a dollar sign.
- Where to change: new `formatPackPrice(priceUsd: number): string` in `C/utils/format.ts` (the file exists on REST with `formatUsd`; create it on main the same way); call sites `PackTile.tsx:70`, `PackListingTile.tsx:27`, `PackCarousel.tsx:244-249`.
- How: implement with `formatCurrency(value, 'USD', Number.isInteger(value) ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 })`. Unit test the helper with 25, 28.5, 1000 and 1234.56 (expected "$25", "$28.50", "$1,000", "$1,234.56"). Update `PackListingTile.test.tsx:43,96` and any `PackTile` expectation from "$25.00" to "$25".
- Depends on: nothing
- Audit: `audits/audit-A1-foundations-nav-home.md`

#### CHG-A2-11 Print pack prices without ".00"

- Status: Done (2026-12-02, collectibles-rest, commit 754be581791, in the files of main present in the POC; still has to reach main through a pull request. Price tests pass; the home order and tab tests are written but their suites do not load locally because of missing modules)
- Target: MAIN; PENDING-MAIN PR 40774
- Rules: PACK-019, PDET-029 (FND-024)
- Priority: P0
- Current behaviour: `formatCurrency(pack.priceUsd, 'USD')` gives "Open · $25.00" on the Packs tab tile (main:C/components/PackListingTile.tsx:27,67) and on the pack detail button (pr40774:C/views/PackDetailView.tsx:266-270). The tests assert "$25.00" (PackListingTile.test.tsx:43,96; PackDetailView.test.tsx:82).
- Required behaviour: "$28", "Open · $28", "$28.50", "$1,000"; never "$28.00" on a price label.
- Where to change: a small shared helper in `C/utils/` (for example `formatPackPrice(value)`), used by `PackListingTile.tsx`, `PackDetailView.tsx` and the other tiles that print a pack price.
- How: `formatCurrency(value, 'USD', Number.isInteger(value) ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 })`. Update the two tests and add cases 25, 28.5 and 1000.
- Depends on: nothing
- Audit: `audits/audit-A2-packs-pack-detail.md`

#### CHG-E2-17 Format price labels without ".00" on MAIN

- Status: Done (2026-12-02, collectibles-rest, commit 754be581791, in the files of main present in the POC; still has to reach main through a pull request. Price tests pass; the home order and tab tests are written but their suites do not load locally because of missing modules)
- Target: MAIN
- Rules: ADR-012, ADR-014
- Priority: P0
- Current behaviour: `C/components/PackTile.tsx:70` and `C/components/PackListingTile.tsx:27` use `formatCurrency(pack.priceUsd, 'USD')`, which prints "$25.00" and "Open · $25.00" (asserted in `C/components/PackListingTile.test.tsx:43`). `C/components/PackCarousel.tsx:245-248` forces zero decimals, so a price of 28.50 would print "$29".
- Required behaviour: price labels drop ".00" on whole amounts and show cents only when they exist: "$28", "Open · $28", "$28.50". In a list, if any amount needs cents, all show cents.
- Where to change: a shared helper in `C/utils/` (REST has `C/utils/format.ts` `formatUsd`), used by `PackTile`, `PackListingTile`, `PackCarousel`.
- How: add `formatPackPrice(value)` (whole: 0 decimals; otherwise 2) and `formatPackPrices(values)` for lists (2 decimals for all when any value has cents). Replace the three call sites. Update `PackListingTile.test.tsx`, `PackTile.test.tsx`, `PackCarousel.test.tsx` expectations and add a unit test for 28, 28.5 and a mixed list.
- Depends on: nothing
- Audit: `audits/audit-E2-provider-data-flag.md`

#### CHG-A1-5 Decide and apply the Legal fallback for the Epic section

- Status: Withdrawn (decision 7 of 2026-12-02: Legal validated "Epic vs Odds"; no neutral fallback is needed; the full design is CHG-A1-6)
- Target: MAIN
- Rules: EPIC-022, EPIC-001, EPIC-009, EPIC-010, EPIC-012, EPIC-013, EPIC-014, EPIC-019, FND-040, FND-042, FND-051
- Priority: Decision first
- Current behaviour: `C/views/PopularView.tsx:21` always mounts `EpicHuntSection`. It is titled "Epic Hunt", ranks by ratio, shows the signed distance to the average in `EpicOverdueBadge` and a three-paragraph info sheet. Nothing is validated by Legal; the ticket says the gauge, tile content and info copy must be validated before they are built.
- Required behaviour: not shipped before Legal validation. If Legal refuses, the neutral fallback applies: the tile shows only the pulls since the last Epic and the Epic odds, in one colour, with no flames.
- Where to change: `C/views/PopularView.tsx`; `C/components/EpicHuntSection.tsx`; `C/components/EpicOverdueBadge.tsx`; `C/selectors/featureFlags.ts`; en.json keys `collectibles.landing.epic_hunt`, `collectibles.epic_hunt.*`.
- How: (1) add a second remote flag, for example `collectiblesEpicSectionEnabled` (version gated, default off, same selector pattern as `selectCollectiblesEnabled`), and mount the section only when it is on, so the main flag can be turned on in production without this section. (2) Add a `variant: 'neutral' | 'gauge'` to the section, driven by a second flag value: in `neutral`, do not pass `badge` (no signed number), keep only the caption "Epic 1% · 32 pulls since last Epic", and take Product's decision on the order (ratio ranking is part of what Legal reviews). (3) Replace the title "Epic Hunt" and the label "About Epic Hunt" by the title Legal and Design confirm; use sentence case. (4) Remove "overdue" from identifiers (`EpicOverdueBadge`) to keep the concept out of the code vocabulary. Tests: section hidden when the sub-flag is off; neutral variant renders no gauge.
- Depends on: Legal decision (Megan Au) and the final title (Design)
- Audit: `audits/audit-A1-foundations-nav-home.md`
- Audit 2: M-07 (Audit 2 rules PACK-015, PACK-051, PACK-003, PACK-019, FND-020 (Audit 2 PACK-09), PACK-038, PACK-039 (Audit 2 PACK-10), PACK-040, PACK-041, PACK-046, PACK-047, PACK-048, PACK-050 (Audit 2 PACK-11), PACK-056, PACK-057, EPIC-006 (Audit 2 PACK-12), PACK-052, PACK-014 (Audit 2 PACK-13), EPIC-004, EPIC-005 (Audit 2 EPIC-01), EPIC-005 (Audit 2 EPIC-02), EPIC-015 (Audit 2 EPIC-03), EPIC-006, EPIC-007, EPIC-011, EPIC-017 (Audit 2 EPIC-04), PDET-016, PDET-017, PDET-018 (Audit 2 EPIC-05), EPIC-022, FND-040 (Audit 2 EPIC-06), EPIC-006 (Audit 2 EPIC-07))

---

## MetaMask Mobile: the 5.x stack (5.1 to 5.9)

### Layer attribution

Apply each data change at the lowest layer concerned so the stack carries no duplicates (Audit 2 X-01). Branch heads are the local SHAs of 2026-12-01 (Audit 2 topology); the local stack sits on `f7e3c5e2b2d`, 56 commits behind origin/main `9433cfa9f88` on 2026-12-02. Some Audit 1 entries from the purchase audit number the provider "5.3" and the client "5.1"; the branch names give 5.1 data service and client, 5.2 provider, 5.3 controller, 5.4 hooks: read those entries with the branch names.

| Layer       | Branch                                                              | Head           | Main work (Audit 2 X-01)                                                                          | Entries whose Target names this step                                                                                                                                                                                                            |
| ----------- | ------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 5.1         | 0xEdouardEth/collectibles-5.1-pack-partner-data-service             | `85c6f31df95c` | Partner transport, pagination and errors, relay; no UI.                                           | CHG-D1-1, CHG-D1-6, CHG-D1-26, CHG-E2-4, CHG-C1-1, CHG-C1-15, CHG-C1-19, CHG-D1-14, CHG-E1-6, CHG-E1-16, CHG-E2-11, CHG-B17, CHG-D1-30, CHG-D1-31, CHG-D2-3, CHG-E1-5, CHG-D2-13, CHG-A2-10, CHG-D2-23, CHG-E1-7, CHG-A2-7, CHG-A2-9, CHG-E1-22 |
| 5.2         | 0xEdouardEth/collectibles-5.2-pack-partner-provider                 | `5ecbfdd3e6a4` | Batch capacity of 20, commands and validation; recovery preserved.                                | CHG-C1-17, CHG-D2-6, CHG-D2-10, CHG-E2-5, CHG-E2-25, CHG-D2-3, CHG-E1-5, CHG-E2-6, CHG-E2-7, CHG-E2-21, CHG-E3-5, CHG-E3-9, CHG-C2-16, CHG-C2-8, CHG-D2-22, CHG-D2-23, CHG-E1-7, CHG-A2-7, CHG-E3-2, CHG-E3-4                                   |
| 5.3         | 0xEdouardEth/collectibles-5.3-controller                            | `445757d30569` | Injection of the real client, journal, invalidation and onboarding state.                         | CHG-C1-1, CHG-C1-15, CHG-C1-16, CHG-E2-25, CHG-E2-23, CHG-C1-24, CHG-C1-18                                                                                                                                                                      |
| 5.4         | 0xEdouardEth/collectibles-5.4-pack-partner-hooks                    | `645d554a06c7` | PackPartner hooks for the UI; no rebuild of backend rules.                                        | CHG-B1, CHG-D1-1, CHG-D1-6, CHG-D1-26, CHG-B14, CHG-C1-5, CHG-D1-15, CHG-D2-8, CHG-E1-16, CHG-E2-11, CHG-E2-21, CHG-E2-9, CHG-C1-4, CHG-C2-8, CHG-C2-11, CHG-A2-10                                                                              |
| 5.5         | 0xEdouardEth/collectibles-5.5-api-client                            | `1c0bb01aa651` | Versioned API contracts, new fields and the card batch.                                           | CHG-A1-27, CHG-A2-1, CHG-E2-13, CHG-B22, CHG-D1-21, CHG-E1-2, CHG-E1-3, CHG-E1-4, CHG-E2-14, CHG-B29, CHG-A1-24, CHG-A2-2, CHG-A2-3, CHG-A2-8, CHG-A1-23, CHG-A2-4, CHG-A2-5, CHG-B20, CHG-D1-22, CHG-D1-25, CHG-A2-6, CHG-A2-7, CHG-B21        |
| 5.6         | 0xEdouardEth/collectibles-5.6-api-data-service-hooks                | `eee145204883` | Query keys, network, filters and ranking, invalidations and real sources.                         | CHG-E2-3, CHG-A1-27, CHG-A2-1, CHG-C2-22, CHG-A1-28, CHG-B19, CHG-B22, CHG-D1-21, CHG-D1-23, CHG-E1-2, CHG-E1-4, CHG-E2-8, CHG-E2-14, CHG-B28, CHG-B32, CHG-A1-24, CHG-A1-23, CHG-A2-6                                                          |
| 5.7         | 0xEdouardEth/collectibles-5.7-social-client                         | `5b84e51098d5` | Social compatibility; no implicit UI activation.                                                  | CHG-B26, CHG-B36, CHG-B25, CHG-B35                                                                                                                                                                                                              |
| 5.8         | 0xEdouardEth/collectibles-5.8-social-data-service-hooks             | `102980466710` | Social compatibility; no implicit UI activation.                                                  | CHG-E2-3, CHG-A1-27, CHG-C2-22, CHG-A1-28, CHG-C2-16, CHG-C2-8, CHG-C2-11, CHG-A1-24, CHG-A1-23, CHG-B25                                                                                                                                        |
| 5.9         | 0xEdouardEth/collectibles-5.9-engine-activation (local, 2026-12-02) | `b7a14b8c662`  | Engine activation of the Collectibles controller (added on 2026-12-02; not in the Audit 2 table). | CHG-C1-14, CHG-E2-1                                                                                                                                                                                                                             |
| main / rest | main and 0xEdouardEth/collectibles-rest (`5079a98e661`)             |                | Merge of the interfaces, navigation, components, copy and states.                                 | see the main and proof of concept groups                                                                                                                                                                                                        |
| API         | va-mmcx-collectibles-api                                            |                | A-01 to A-06; contracts and semantics before the mocks are replaced.                              | see the API group                                                                                                                                                                                                                               |
| Snap        | internal-snaps                                                      |                | S-01 and S-02; no rewrite of product policy without need.                                         | see the Snap group                                                                                                                                                                                                                              |
| Replit      | prototype                                                           |                | R-01 to R-03; aligned reference, simulations labelled.                                            | see the Replit group                                                                                                                                                                                                                            |

### Index

| Entry     | Status      | Priority       | Change                                                                                                   | Rules                                                        |
| --------- | ----------- | -------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| CHG-B14   | To do       | P0             | Reload the live row at once when the user comes back                                                     | LIVE-013 (and LIVE-012 for reduced motion)                   |
| CHG-C1-5  | To do       | P0             | Add loading, pack error and balance error states; expose the balance status                              | BUY-030, BUY-031, FUND-013                                   |
| CHG-C1-15 | To do       | P0             | Separate "payment failed, not charged" from "refunded" and correct the failure copy                      | ERR-002, ERR-015, BUY-046                                    |
| CHG-C1-16 | To do       | P0             | Resolve submissions that never landed instead of leaving them pending for ever                           | ERR-006, ERR-007, ERR-008, ERR-017                           |
| CHG-C1-17 | To do       | P0             | Give Snap guard rejections their own code and copy                                                       | ERR-004, BUY-035, FEE-014, ERR-001                           |
| CHG-D1-14 | To do       | P0             | Supply a rarity for owned cards                                                                          | COLL-017, LIVE-016, CFS-017                                  |
| CHG-D1-15 | To do       | P0             | Stop counting and listing a card once its sale is complete                                               | VAL-001, COLL-014, PORT-004                                  |
| CHG-D2-6  | To do       | P0             | Keep the loader until a slow sale confirms and stop reporting it as a failure                            | BB-036, BB-037, SOLD-002                                     |
| CHG-D2-8  | To do       | P0             | Remove a sold card from the Collection and its value at confirmation                                     | SOLD-017, SOLD-018                                           |
| CHG-D2-10 | To do       | P0             | Never send an unknown NFT standard to the Snap, and ship the Snap buyback methods                        | BB-034, BB-042, BB-043                                       |
| CHG-E1-16 | To do       | P0             | Source every mobile pack list from the MetaMask catalogue                                                | API-008, API-009, DATA-003                                   |
| CHG-E2-5  | To do       | P0             | Stop calling public Solana RPC hosts from the provider (checked twice)                                   | PROV-013, PROV-015, PROV-023, ADR-002                        |
| CHG-E2-25 | To do       | P0             | Keep reconciling slow operations without a wallet unlock                                                 | PROV-013, PROV-014                                           |
| CHG-C2-22 | To do       | Decision first | Expose the origin of a card and the metadata a replay needs                                              | RPL-002, RPL-003, RPL-005, REV-005                           |
| CHG-D1-30 | To do       | Decision first | Confirm whether non-card collectibles of the partner inventory must be excluded                          | PORT-005, COLL-013                                           |
| CHG-E2-6  | To do       | Decision first | Give a never-landed submitted purchase a final state                                                     | PROV-013, PROV-015, PROV-018, PROV-024                       |
| CHG-E2-21 | To do       | Decision first | Complete the provider error taxonomy for the states the tickets name                                     | PROV-022, PROV-009                                           |
| CHG-E2-23 | To do       | Decision first | Decide whether the controller must route between providers                                               | PROV-002, PROV-003                                           |
| CHG-E3-5  | To do       | Decision first | Send the user-confirmed buyback amount to the Snap, not only the partner's echoed amount                 | SNAP-012, BB-034                                             |
| CHG-A1-28 | To do       | P1             | Add list hooks that match the screens main ships                                                         | HOME-005, HOME-006, POP-004, POP-016, EPIC-006, EPIC-007, E… |
| CHG-B19   | To do       | P1             | Refresh "Greatest hits" every minute                                                                     | HITS-007                                                     |
| CHG-C1-24 | To do       | P1             | Retry pending operations without waiting for the next unlock and stop using public Solana RPC hosts      | ERR-009, ERR-012, ERR-017, ERR-018                           |
| CHG-D1-23 | To do       | P1             | Stop dropping history pages after 200 rows                                                               | HIST-019                                                     |
| CHG-D2-13 | To do       | P1             | Map the missing card fields and add a card detail read                                                   | CARD-014, CARD-015, CARD-016, CARD-017, CARD-042, PUB-009,…  |
| CHG-E1-4  | To do       | P1             | Add the missing Collectibles API client methods                                                          | API-020, API-021, API-032, API-033, API-034, API-038, API-0… |
| CHG-E2-8  | To do       | P1             | Refresh "Greatest hits" every minute and keep the list on failure                                        | DATA-008, DATA-021, DATA-022                                 |
| CHG-E2-9  | To do       | P1             | Reload "Just opened" with the latest pulls when the user returns                                         | DATA-023                                                     |
| CHG-B26   | To do       | P2             | Remove zero scores from the mock leaderboard                                                             | LEAD-017                                                     |
| CHG-B28   | To do       | P2             | Let the Pokédex hook take several accounts, and fix two labels                                           | DEX-002, DEX-007, DEX-013, DEX-016                           |
| CHG-B29   | To do       | P2             | Make the mock Pokédex match the 1,025 species catalogue, or correct the document                         | DEX-010, DEX-011                                             |
| CHG-C2-16 | To do       | P2             | Bulk buyback: continue after a failed card and remove the 5 card cap                                     | BATCH-023, BATCH-024                                         |
| CHG-A1-27 | Partly done | P0             | Implement the HTTP Collectibles API client with unit conversion                                          | FND-048, FND-020, FND-019, HOME-006, HOME-012, EPIC-011      |
| CHG-A2-1  | Partly done | P0             | Add the HTTP Collectibles API client and align the catalogue contract with the API units                 | PACK-001, PACK-004, PACK-019, PACK-027, PACK-039, PDET-009,… |
| CHG-C1-1  | Partly done | P0             | Raise the per-purchase limit to 20 with one shared constant (checked twice)                              | BUY-017, BUY-020, BUY-021                                    |
| CHG-E2-11 | Partly done | P0             | Apply the end of a buyback window while a screen is open                                                 | DATA-016                                                     |
| CHG-C1-19 | Later       | P0             | Point the Pack Partner client at the relay and attach the MetaMask bearer                                | BUY-037, ERR-016                                             |
| CHG-E1-6  | Later       | P0             | Stop reading relay-level 404 and 401 as business outcomes in the Pack Partner client                     | RELAY-020, PROV-022, DATA-020                                |
| CHG-B17   | Later       | Decision first | Decide how Mobile reaches the recent pulls feed: the partner host or the API relay                       | LIVE-028                                                     |
| CHG-D1-31 | Later       | Decision first | Decide the transport of the owned-cards read: partner direct or MetaMask relay                           | COLL-033                                                     |
| CHG-E1-5  | Later       | Decision first | Route the mobile Pack Partner client through the authenticated relay                                     | RELAY-001, RELAY-018, RELAY-019, RELAY-021, ADR-002          |
| CHG-B22   | Later       | P1             | Replace the mock Collectibles API client by an HTTP client that matches the API routes                   | HITS-001, HITS-006, HITS-017, DEX-001 to DEX-004, DEX-010,…  |
| CHG-D1-21 | Later       | P1             | Give Mobile a real transport for the Collectibles API                                                    | HIST-001, HIST-003, HIST-012, HIST-015, HIST-019             |
| CHG-E1-2  | Later       | P1             | Implement the HTTP Collectibles API client in Mobile with MetaMask bearer authentication (checked twice) | API-003, API-005, API-006 to API-062 (every MOCKED row), DA… |
| CHG-E2-14 | Later       | P1             | Write the real Collectibles API client and choose how mocks are injected (checked twice)                 | DATA-001, DATA-002, ADR-016, ADR-017, ADR-023, ADR-036       |
| CHG-B36   | Later       | P2             | Redefine the social cue on buyers when Social returns                                                    | SOC-006, SOC-007, SOC-008, SOC-012                           |
| CHG-C1-14 | Done        | P0             | Activate the purchase workflow in Engine inside the stack (checked twice)                                | BUY-034, BUY-035, ERR-008, ERR-010, ERR-012, ERR-014         |
| CHG-E2-1  | Done        | P0             | Activate the Collectibles controller workflow in Engine (checked twice)                                  | PROV-001, PROV-007, PROV-008, PROV-011, PROV-013, PROV-018,… |
| CHG-E2-13 | Done        | P0             | Align the units of the pack catalogue contract between Mobile and the API                                | DATA-019, DATA-020, ADR-016                                  |
| CHG-D2-3  | Done        | Decision first | Take the buyback window from one authoritative source                                                    | BB-009, BB-010, BB-011, BB-014, BB-016, BB-021, BB-025, CAR… |
| CHG-E2-7  | Done        | Decision first | Align the maximum number of packs per purchase                                                           | PROV-022 (validation), API-088 (owned by another auditor, c… |
| CHG-E3-9  | Done        | Decision first | Align the multi-pack limit across mobile, relay and specification                                        | SNAP-019 (and the BUY rules that own the limit)              |
| CHG-E1-3  | Done        | P1             | Make the mobile contract types match OpenAPI units and nullability                                       | API-005, API-014, API-041, DATA-019                          |

Entries filed under another group that also require work here:

| Entry     | Status | Priority       | Change                                                                                                | Filed under |
| --------- | ------ | -------------- | ----------------------------------------------------------------------------------------------------- | ----------- |
| CHG-A2-2  | Done   | P0             | Order ties by price and by category order in the catalogue sorts                                      | API         |
| CHG-A2-3  | Done   | P0             | Seed the category order with Pokemon first                                                            | API         |
| CHG-A2-8  | To do  | P0             | Add pack tier, pack artwork and category icon to the catalogue                                        | API         |
| CHG-B1    | Later  | P0             | Build the "Just opened" section on the Popular tab                                                    | MAIN        |
| CHG-C2-8  | To do  | P0             | Keep the loader until a slow sale confirms and send an already sold card to the sold state            | REST        |
| CHG-D1-26 | To do  | P0             | Feed the buyback pill of the tile from partner data                                                   | MAIN        |
| CHG-E3-2  | To do  | P0             | Release the Snap with the guarded methods and pin mobile to that release                              | SNAP        |
| CHG-A2-4  | To do  | Decision first | Decide how an unassigned pack is listed, then align API and client                                    | API         |
| CHG-A2-5  | To do  | Decision first | Keep packs without Epic data at the end of the Epic sort and base the ratio on the rounded-up average | API         |
| CHG-A2-10 | To do  | Decision first | Represent an unavailable pack instead of dropping it                                                  | API         |
| CHG-C2-11 | To do  | Decision first | Hide opened but unrevealed cards from the Collection and the balances                                 | REST        |
| CHG-D1-22 | To do  | Decision first | Make the order of the wallet history explicit                                                         | API         |
| CHG-D1-25 | To do  | Decision first | Decide the source of the collection value history                                                     | API         |
| CHG-D2-23 | To do  | Decision first | Extend the card status model (transferred, redeemed, pending)                                         | API         |
| CHG-E1-7  | Done   | Decision first | Settle the multi-pack limit: 5 in code, 20 in Jira                                                    | API         |
| CHG-E2-3  | To do  | Decision first | Define and enforce the conditions for turning the flag on in production                               | MAIN        |
| CHG-E2-4  | Later  | Decision first | Provide the production partner transport: hosts, authentication, direct or relay                      | MAIN        |
| CHG-E3-4  | To do  | Decision first | Bind the operation memo in the Snap intent, and decide how pack and quantity are verified             | SNAP        |
| CHG-A2-6  | To do  | P1             | Expose the pulls since the last Epic per rarity                                                       | API         |
| CHG-A2-7  | To do  | P1             | Provide the real "Top card" value and stop presenting the band bound as a maximum card value          | API         |
| CHG-A2-9  | To do  | P1             | Order "In this pack" by Insured Value, highest first                                                  | API         |
| CHG-E1-22 | To do  | P1             | Give Mobile a bounded way to read buyback offers for a whole collection                               | API         |
| CHG-D2-22 | To do  | P2             | Batch buyback: report how many sales failed, and reset Turbo on "Buy again"                           | REST        |

### Entries

#### CHG-B14 Reload the live row at once when the user comes back

- Status: To do
- Target: STACK-5X (5.4 Pack Partner hooks)
- Target: REST
- Rules: LIVE-013 (and LIVE-012 for reduced motion)
- Priority: P0 for LIVE-013; Decision first for the reduced-motion part
- Current behaviour: when the row is enabled again, `reduceFeed` keeps the old list and sends newer pulls to the queue, which empties one pull per second (`usePackPartnerOpenings.ts:74-97,180-187`). Under reduced motion only the flip is disabled (`R/components/CollectiblesDiscovery/useRecentOpeningArrival.ts:38`); the row still updates.
- Required behaviour: when the user comes back to the Popular tab, the row reloads with the latest pulls. Replit adds that the row stops updating under reduced motion; GAC-83 is silent.
- Where to change: `providers/pack-partner/hooks/usePackPartnerOpenings.ts` (reducer and the `active` effect).
- How: add a `reset` action dispatched when `active` goes from false to true, so that the next snapshot replaces `data` (the branch `!state.data` of `reduceFeed`); add a test "a re-enabled feed shows the latest snapshot at once" in `usePackPartnerOpenings.test.ts`. If Product wants the Replit rule, call `pause()` while reduced motion is on.
- Depends on: Product answer on reduced motion and on how several new pulls from one check enter the row (LIVE-X01).
- Audit: `audits/audit-B-discovery-social.md`
- Audit 2: M-10 (Audit 2 rules PDET-002, PDET-006, PDET-007 (Audit 2 PACK-14), FND-019, PDET-009 (Audit 2 PACK-15), PDET-010 (Audit 2 PACK-16), PDET-024, PDET-025, PDET-026 (Audit 2 PACK-17), PDET-032, PDET-011, PDET-027 (Audit 2 PACK-18), PDET-031, FND-043 (Audit 2 PACK-19), PDET-004, PDET-012 (Audit 2 PACK-20), LIVE-003, LIVE-004, LIVE-005, LIVE-006, FND-041 (Audit 2 FEED-01), LIVE-007, LIVE-008, LIVE-011 (Audit 2 FEED-02), LIVE-013, LIVE-025 (Audit 2 FEED-03), LIVE-014, LIVE-017, LIVE-026, LIVE-027 (Audit 2 FEED-04), LIVE-021, HITS-012 (Audit 2 FEED-05), HITS-004, HITS-005 (Audit 2 FEED-06), HITS-007, HITS-008, HITS-009 (Audit 2 FEED-07))

#### CHG-C1-5 Add loading, pack error and balance error states; expose the balance status

- Status: To do
- Target: STACK-5X branch (5.4 hooks)
- Target: MAIN
- Target: REST
- Rules: BUY-030, BUY-031, FUND-013
- Priority: P0
- Current behaviour: `useUsdcBalance` returns `{ baseUnits, formatted, refresh }` and turns a pending or failed read into `0n` (S=R: `useUsdcBalance.ts:47-51`). No sheet has a skeleton or an error state.
- Required behaviour: while pack data and balance load, the amount and main button show a skeleton and the button is disabled. If pack data fails, an error message is shown and the button is disabled. If the balance fails, "Pay with" shows "-" and Max and the main button are disabled until it loads.
- Where to change: `C/providers/pack-partner/hooks/useUsdcBalance.ts`; `BSV`; `PPS`.
- How: add `status: 'loading' | 'ready' | 'error'` to `UsdcBalance`. On mainnet, treat a missing `AssetsController` balance entry for the account as loading until the first successful read, and as error when `refresh` fails; on devnet use the query's `isLoading` and `isError`. In the sheet use the design-system `Skeleton` for the amount and button, render "-" on error, and disable Max and the main button. Tests: hook status transitions; sheet shows "-" and disabled controls on error.
- Depends on: copy "per Design" for the pack error (state review page, not read).
- Audit: `audits/audit-C1-buy-fund-errors.md`
- Audit 2: M-06 (Audit 2 rules FUND-001, FUND-002, FUND-003, FUND-004, FUND-007, FUND-010 (Audit 2 BUY-05), FEE-004, FEE-005, FEE-006, FEE-007, FEE-008, FEE-009, FEE-010, FEE-011 (Audit 2 BUY-06), FEE-013, FEE-011, FEE-015 (Audit 2 BUY-07), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), BUY-031, FUND-013, FUND-007 (Audit 2 BUY-09), ERR-001, ERR-015 (Audit 2 BUY-10), BUY-038, ERR-008 (Audit 2 BUY-11), BUY-041, BUY-009 (Audit 2 BUY-12), AUTO-005, AUTO-003 (Audit 2 BUY-13)). Audit 2 acceptance: insufficient funds is not the same state as a balance read failure.

#### CHG-C1-15 Separate "payment failed, not charged" from "refunded" and correct the failure copy

- Status: To do
- Target: STACK-5X branch (5.1 errors, 5.3 provider)
- Target: REST
- Rules: ERR-002, ERR-015, BUY-046
- Priority: P0
- Current behaviour: `failed` is set on a confirmed refund (`PPP:969-972`) and on a finalized failed signature (`PPP:687-690`); both give `PACK_FAILED` and the copy "This pack couldn't be opened. Pack Partner has refunded the payment." The batch copy says "Expired packs weren’t charged, and Pack Partner refunded the others." The type comment says `failed` means "refund confirmed" (S=R: `types/packPartner.ts`, status comment).
- Required behaviour: a message may say the user was not charged only when no payment went through, and may say "refunded" only when the refund is confirmed. The partner is named Collector Crypt in user copy.
- Where to change: `C/providers/pack-partner/services/errors.ts` (new code, for example `PAYMENT_FAILED`), `types/packPartner.ts` (keep the reason on the operation, for example `failure: 'refunded' | 'payment_failed'`), `PPP:687-690`, `C/utils/errorMessages.ts`, `C/views/CollectiblesReveal/CollectiblesBatchReveal.tsx:498-509`, `en.json` keys `collectibles.errors.pack_failed`, `collectibles.errors.invalid_response`, `collectibles.batch.not_opened`.
- How: candidate copy, to be validated against the state review page: payment failed: "The payment didn't go through. You weren't charged."; refunded: "This pack couldn't be opened. Collector Crypt refunded your payment."; batch: count each reason separately. Replace every user-facing "Pack Partner" by "Collector Crypt" (also `collectibles.card.view_on_pack_partner`, `collectibles_discovery.market_open_partner`, `collectibles.pack_detail.published_odds`). Tests: provider tests for both paths; `errorMessages.test`.
- Depends on: exact copy from Design (state review page).
- Audit: `audits/audit-C1-buy-fund-errors.md`

#### CHG-C1-16 Resolve submissions that never landed instead of leaving them pending for ever

- Status: To do (decision 3 of 2026-12-02: a pack younger than 2 hours can still be opened; after that the user waits for the Collector Crypt automatic refund)
- Target: STACK-5X branch (5.3 provider)
- Target: REST
- Rules: ERR-006, ERR-007, ERR-008, ERR-017
- Priority: P0
- Current behaviour: after signing, the operation is `submitted` and the signed bytes exist only inside the submit call (`PPP:776-794`). If `submitTransaction` is refused (HTTP 4xx, 429, 503) the operation stays `submitted` (`PPP:828-844`); HTTP 429 and 503 are reported as "Too many requests. Wait a moment and try again." (S: `Client:257`), but a retry cannot pay: `#payPack` returns early for a non-`generated` operation (`PPP:715-717`) and only polls `openPack`. A transaction that was never broadcast has no signature status, which is read as `unknown` (S=R: `C/providers/pack-partner/services/solanaSignature.ts:55-63`), so the operation can never become `failed`. It cannot be dismissed (`PPP:469`). The user keeps a permanent "A pack needs your attention" banner for a purchase that was never charged.
- Required behaviour: a paid operation is never discarded, a retry never happens while the previous submission is unknown, and an operation that provably was not paid ends in a final "not charged" state.
- Where to change: `PPP` `#submitPack`, `#recoverSubmit`, `#recoverPack`; `types/packPartner.ts` (store the transaction blockhash on the operation at signing).
- How: (a) within the same call, when the submission is refused before broadcast, re-send the same signed bytes a bounded number of times while the blockhash is still valid; identical bytes have one signature and cannot pay twice. (b) During recovery, when the stored blockhash is no longer valid (`isBlockhashValid` false), the signature is not found with `searchTransactionHistory: true`, and the partner status shows no payment, mark the operation `expired` with the "not charged" copy. Require all three conditions and a successful RPC answer; an unavailable RPC keeps it pending. Tests: provider and integration tests for 429 on submit then success; never-landed submission becomes `expired`; RPC outage keeps `submitted`.
- Depends on: agreement with the owner of ADR 0068 section 6.5, whose principle "elapsed time alone never proves non-payment" this refines.
- Audit: `audits/audit-C1-buy-fund-errors.md`

#### CHG-C1-17 Give Snap guard rejections their own code and copy

- Status: To do
- Target: STACK-5X branch (5.2 provider services)
- Target: REST
- Target: SNAP
- Rules: ERR-004, BUY-035, FEE-014, ERR-001
- Priority: P0 for the copy, P1 for structured reasons
- Current behaviour: every Snap failure other than "method not found" becomes `SIGNING_REJECTED` (S=R: `solanaSnap.ts:84-92`) with the copy "MetaMask couldn't sign the transaction. Unlock your wallet and try again." The Snap reports reasons only as free text, for example "Pack Partner: total fee exceeds cap" (N: `Signer:100-104`).
- Required behaviour: a rejected check is a failed purchase shown on the sheet with the purchase failure message; nothing is signed or submitted.
- Where to change: `en.json` `collectibles.errors.signing_rejected`; optionally `Signer` `requireValid` and `solanaSnap.ts` `toSigningError`.
- How: change the copy to a neutral purchase failure that states no charge was made (signing is always before any payment), for example "We couldn't verify this purchase, so nothing was signed. You weren't charged. Try again." Optionally have the Snap attach a stable `data.reason` (`price_mismatch`, `fee_above_cap`, `untrusted_signer`, `simulation_failed`, `blockhash_expired`) and map `blockhash_expired` to `PACK_EXPIRED` on mobile. Do not show raw Snap messages. Retrying the same transaction after a deterministic rejection should instead start a new preparation.
- Depends on: copy from Design; Snap team for the optional part.
- Audit: `audits/audit-C1-buy-fund-errors.md`

#### CHG-D1-14 Supply a rarity for owned cards

- Status: To do
- Target: STACK-5X branch (step 5.1 `PackPartnerDataService` and `providers/pack-partner/utils/cards.ts`); API if option 2
- Rules: COLL-017, LIVE-016, CFS-017
- Priority: P0 (the rarity frame is sprint 2); Decision first on the source
- Current behaviour: `cardFromWalletCard` (`C/providers/pack-partner/utils/cards.ts:355-394`) maps no rarity and `PpWalletCardStruct` (`schemas/packPartner.ts:314-355`) declares none. Rarity exists only on an opening result (`cards.ts:220`) and on the indexed pack of the API (`src/domains/packs/pack.schema.ts:79`).
- Required behaviour: an explicit rarity tier per held card (Epic, Rare, Uncommon, Common), never derived from price; unknown stays unknown.
- Where to change: option 1 `schemas/packPartner.ts` and `cards.ts`; option 2 a new API read plus a Mobile hook.
- How: option 1: check the live `cards/{wallet}` payload for a rarity or tier field (the struct is open, unknown fields are ignored today) and map it with `toRarity`. Option 2: the API returns the rarity of the latest indexed opening per card id, for example a batch `POST /v1/cards/rarity { cardIds: string[] }` or a `rarity` field on `GET /v1/cards/{cardId}/stats` `lastOpening`; Mobile merges it by mint. With option 2 a card bought or received outside an indexed pack has no rarity: Design must give the frame colour for an unknown rarity (LIVE-016 note). Tests at the mapping layer and one view test for the frame class.
- Depends on: an answer from Collector Crypt on the field (owner: Edouard Bougon).
- Audit: `audits/audit-D1-portfolio-collection-history.md`

#### CHG-D1-15 Stop counting and listing a card once its sale is complete

- Status: To do
- Target: STACK-5X branch (step 5.4 `usePackPartnerCards`); REST; PR 40550 inherits it
- Rules: VAL-001, COLL-014, PORT-004
- Priority: P0 (displayed money)
- Current behaviour: `withCardJournal` only decorates cards with their sale (`C/providers/pack-partner/utils/operations.ts:122-135`); `getCollectionValueUsd` sums every card (`C/utils/collectionValue.ts:4-6`) and the grid lists every card. A card whose buyback is `completed` stays counted and listed until the invalidated read returns without it. `docs/collectibles/pack-partner-business-rules.md` PP-CARD-20 states this on purpose ("a sold card is not hidden locally").
- Required behaviour: a sold card contributes zero from the moment it leaves the account and is never listed.
- Where to change: `C/providers/pack-partner/hooks/usePackPartnerCards.ts`, `docs/collectibles/pack-partner-business-rules.md` (PP-CARD-20), tests.
- How: after `withCardJournal`, drop cards with `sale?.status === 'completed'` from the `cards` returned to screens (the journal entry means Collector Crypt confirmed the buyback). Keep cards with a `pending` sale listed and counted until SOLD-002 is decided. Update `usePackPartnerCards.test.ts` "keeps a sold card listed while the server snapshot still returns it" and `CollectiblesBuyback.view.test` "keeps a sold card in the collection until the owned-card read no longer returns it".
- Depends on: SOLD-002 (display of a pending sale).
- Audit: `audits/audit-D1-portfolio-collection-history.md`
- Audit 2: M-09, M-11 (Audit 2 rules COLL-013, PORT-005, COLL-023, COLL-024, COLL-038 (Audit 2 COLL-01), PORT-004, PORT-007, PORT-013, PORT-021, COLL-006, COLL-032 (Audit 2 COLL-02), PORT-019, PORT-020, COLL-028, COLL-029 (Audit 2 COLL-03), PORT-011, PORT-012, PORT-009 (Audit 2 COLL-04), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06), BB-004, BB-005, BB-006, BB-009, RPL-004 (Audit 2 CARD-01), BB-027, BB-034, BB-037 (Audit 2 CARD-02), BB-036, BB-038, BB-042, BB-043 (Audit 2 CARD-03), SOLD-007, BB-040, BB-041, SOLD-017, SOLD-018 (Audit 2 CARD-04), SOLD-010, SOLD-011, SOLD-014, SOLD-015, SOLD-016 (Audit 2 CARD-05))

#### CHG-D2-6 Keep the loader until a slow sale confirms and stop reporting it as a failure

- Status: To do
- Target: STACK-5X branch 5.2 (provider); REST
- Rules: BB-036, BB-037, SOLD-002
- Priority: P0 (GAC-79 states, sprint 2)
- Current behaviour: when `submitTransaction` answers with confirmation status "submitted", `C/providers/pack-partner/PackPartnerProvider.ts:1318-1322, 1337-1350` checks `buyback/check` once and throws `SALE_PENDING`. `C/hooks/useSellCard.ts:61-66` then shows an error toast titled "The sale didn't go through" with the body "The sale was sent but isn't confirmed yet. We'll update your cards shortly.", the loader stops, and the card shows a pending box with a manual "Check sale status" button (`C/components/BuybackOffer/BuybackOffer.tsx:63-104`). Nothing polls; the next automatic check is at wallet unlock.
- Required behaviour: the loader stays until the sale confirms, then the sold screen or sold state is shown; the sold state is never shown before confirmation; a pending sale is never signed or submitted again.
- Where to change: `PackPartnerProvider.ts` (`#recoverSale`), `C/hooks/useSellCard.ts`, `CollectiblesReveal.tsx`, `CollectiblesCard.tsx`.
- How: in `#recoverSale`, poll `checkBuyback` by memo with the same cadence as openings (1.5 s, bounded number of attempts) before giving up; in `useSellCard`, do not show the failure toast for `SALE_PENDING`; while `card.sale.status === 'pending'` keep the control in its loading state and call `CollectiblesController.checkSales` on an interval while the screen is focused and on return to the foreground. Decide with product what the user sees after a long wait and after an app restart (SOLD-002). Tests: provider test "polls until complete without signing again", view test "loader stays, then sold state".
- Depends on: decision SOLD-002 for the long wait copy
- Audit: `audits/audit-D2-cards-buyback-transfer.md`
- Audit 2: M-11 (Audit 2 rules BB-004, BB-005, BB-006, BB-009, RPL-004 (Audit 2 CARD-01), BB-027, BB-034, BB-037 (Audit 2 CARD-02), BB-036, BB-038, BB-042, BB-043 (Audit 2 CARD-03), SOLD-007, BB-040, BB-041, SOLD-017, SOLD-018 (Audit 2 CARD-04), SOLD-010, SOLD-011, SOLD-014, SOLD-015, SOLD-016 (Audit 2 CARD-05))

#### CHG-D2-8 Remove a sold card from the Collection and its value at confirmation

- Status: To do
- Target: STACK-5X branch 5.4 (hooks); REST
- Rules: SOLD-017, SOLD-018
- Priority: P0 (GAC-79 AC 8, sprint 2)
- Current behaviour: a sold card is deliberately not hidden locally (`docs/collectibles/pack-partner-business-rules.md` PP-CARD-20): it stays in the grid, with no "Sold" mark, and in the value until the refreshed partner inventory stops returning it (`C/views/CollectiblesHome/CardsTab.tsx:195-206`; `C/utils/collectionValue.ts:4-6`).
- Required behaviour: as soon as the sale is confirmed the card no longer appears in the grid and its value leaves the collection value and the Home line.
- Where to change: `C/providers/pack-partner/hooks/usePackPartnerCards.ts` (add a selector option) or the consumers `CardsTab.tsx` and `C/hooks/useCollectiblesPortfolioValue.ts`.
- How: filter out cards whose journal sale is `completed` before computing the grid and the value (keep them available to the card page and the batch summary, which show the receipt). Update PP-CARD-20 in the business rules document and the test "keeps a sold card in the collection until the owned-card read no longer returns it" in `C/views/CollectiblesBuyback.view.test.tsx`.
- Depends on: nothing
- Audit: `audits/audit-D2-cards-buyback-transfer.md`
- Audit 2: M-09, M-11 (Audit 2 rules COLL-013, PORT-005, COLL-023, COLL-024, COLL-038 (Audit 2 COLL-01), PORT-004, PORT-007, PORT-013, PORT-021, COLL-006, COLL-032 (Audit 2 COLL-02), PORT-019, PORT-020, COLL-028, COLL-029 (Audit 2 COLL-03), PORT-011, PORT-012, PORT-009 (Audit 2 COLL-04), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06), BB-004, BB-005, BB-006, BB-009, RPL-004 (Audit 2 CARD-01), BB-027, BB-034, BB-037 (Audit 2 CARD-02), BB-036, BB-038, BB-042, BB-043 (Audit 2 CARD-03), SOLD-007, BB-040, BB-041, SOLD-017, SOLD-018 (Audit 2 CARD-04), SOLD-010, SOLD-011, SOLD-014, SOLD-015, SOLD-016 (Audit 2 CARD-05))
- Acceptance: after the sale the card leaves the Collection and the wallet is credited; holdings and balance are invalidated without passing through a false zero.

#### CHG-D2-10 Never send an unknown NFT standard to the Snap, and ship the Snap buyback methods

- Status: To do
- Target: STACK-5X branch 5.2 (provider); REST; SNAP branch 0xEdouardEth/collectibles-4-pack-partner-nft-pnft
- Rules: BB-034, BB-042, BB-043
- Priority: P0 (a sale that cannot be signed)
- Current behaviour: `C/providers/pack-partner/PackPartnerProvider.ts:577` defaults `nftStandard` to `'unknown'` and passes it as `expectedStandard` (`:1277-1283`). The Snap accepts only `core`, `pnft`, `nft` and `cnft-core` (snap-branch-4 `core/services/pack-partner/PackPartnerSigner.ts:414-420`) and throws; Mobile maps that to `SIGNING_REJECTED`, shown as "MetaMask couldn't sign the transaction. Unlock your wallet and try again.". A card rebuilt from `pack/status` has no standard (`C/providers/pack-partner/utils/cards.ts:281-314`). On snap-main only `signPackPartnerBuy` exists; buyback signing is on the unmerged branch 4, and its devnet profile covers `cnft-core` only (`constants.ts:74-78`).
- Required behaviour: eligibility and quote, confirmed intent, guarded signing, submission, confirmation, for every card the partner offers to buy back.
- Where to change: `PackPartnerProvider.ts` (`#startSale`), `C/utils/errorMessages.ts`, en.json; Snap release.
- How: before preparing the sale, resolve the standard from the inventory read when the caller has none, and fail early with a dedicated code when it is still unknown instead of calling the Snap; add a distinct user message for an unsupported card type. Merge and release Snap branches 2 to 4, and gate the buyback control on a Snap version that supports `signPackPartnerBuyback` (the code already maps a missing method to `SNAP_UNSUPPORTED`). Integration test: "resolves the standard from the owned-card read before signing".
- Depends on: Snap release
- Audit: `audits/audit-D2-cards-buyback-transfer.md`
- Audit 2: S-02 (Audit 2 rules FEE-001, FEE-002, BUY-035 (Audit 2 BUY-04), FEE-013, FEE-011, FEE-015 (Audit 2 BUY-07), BUY-036, SEL-005 (Audit 2 BUY-14), BB-027, BB-034, BB-037 (Audit 2 CARD-02), BB-036, BB-038, BB-042, BB-043 (Audit 2 CARD-03))

#### CHG-E1-16 Source every mobile pack list from the MetaMask catalogue

- Status: To do (decision 1 of 2026-12-02: Mobile must not list packs from the partner directly)
- Target: STACK-5X branch (steps 5.1 and 5.4), REST
- Rules: API-008, API-009, DATA-003
- Priority: P0
- Current behaviour: `PackPartnerDataService.getPacks` builds its list from relayed `machines` and `status` with "public or in `PACK_PARTNER_PRIVATE_PACK_CODES`, running, open" (MOB:providers/pack-partner/utils/packs.ts:105-116, MOB:providers/pack-partner/constants/packPartner.ts:10-16). The MetaMask blocklist, the stock rule and the server-side private approvals do not apply there.
- Required behaviour: a withdrawn machine disappears from every list without an app release.
- Where to change: `providers/pack-partner/hooks/usePackPartnerPacks.ts` consumers, `utils/packs.ts`.
- How: use `GET /v1/pack-types` as the only source of which packs exist; keep the partner read only for live price and availability of a pack that the API lists (REST already does this on pack detail, REST:views/CollectiblesPack/CollectiblesPack.tsx:92-94), intersecting by `code`; delete the bundled private list. While the API is mocked in P0, the list of codes must come from a remote source (remote flag payload), not from the bundle. Tests: hook unit test where the partner lists a code the catalogue omits.
- Depends on: CHG-E1-2; a remote list for P0
- Audit: `audits/audit-E1-api-relay.md`

#### CHG-E2-5 Stop calling public Solana RPC hosts from the provider

- Status: To do
- Target: STACK-5X step 5.2; REST
- Rules: PROV-013, PROV-015, PROV-023, ADR-002
- Priority: P0 (a failed RPC read blocks every purchase and sale)
- Current behaviour: `PP/services/solanaSignature.ts:5-8` hard-codes `https://api.devnet.solana.com` and `https://api.mainnet-beta.solana.com` and posts `isBlockhashValid` and `getSignatureStatuses` to them. `#signPack` and `#startSale` refuse to sign when the answer is missing (`PP/PackPartnerProvider.ts:763,1262`).
- Required behaviour: reconciliation and pre-sign checks use a MetaMask-controlled Solana RPC path that is suitable for production traffic.
- Where to change: `PP/services/solanaSignature.ts`; the controller options `readSignature` and `readBlockhashValidity` (`C/controllers/CollectiblesController.ts:87-90`) already allow injection.
- How: implement the two reads through the Solana infrastructure the wallet already uses (the Solana Snap RPC connection or the MetaMask Solana RPC endpoint, to be chosen with the Solana team) and inject them from the Engine init. Keep the three-state results (`confirmed`, `failed`, `unknown`; `true`, `false`, `undefined`). Remove the public host constants. Unit tests for the mapping; integration test that an unavailable RPC leaves the operation `generated` and signs nothing.
- Depends on: Solana team (RPC access for these two methods); CHG-E2-1.
- Verification: the defect was re-read in the code by a second pass after the audit.
- Audit: `audits/audit-E2-provider-data-flag.md`

#### CHG-E2-25 Keep reconciling slow operations without a wallet unlock

- Status: To do
- Target: STACK-5X steps 5.2 and 5.3; REST
- Rules: PROV-013, PROV-014
- Priority: P0 for the buyback part (GAC-79 sprint 2), P1 for the rest
- Current behaviour: a sale whose submission is only `submitted` is checked once and then throws `SALE_PENDING` (`PP/PackPartnerProvider.ts:1318-1322,1337-1350`); the user must trigger `checkSales`. A purchase stops polling after 30 attempts of 1.5 s (860-885). Recovery of the journal runs only on `KeyringController:unlock` (`C/controllers/CollectiblesController.ts:352-355`).
- Required behaviour: "If the sale is slow to confirm, the loader stays until it confirms"; reconciliation resumes after a restart, an interruption or an uncertain response; webhook delays never create a duplicate.
- Where to change: `PP/PackPartnerProvider.ts` (`#recoverSale`), `PP/constants/packPartner.ts`, `C/controllers/CollectiblesController.ts`, `PP/hooks/useBuybackOffer.ts`.
- How: poll `/buyback/check` by memo with an interval and a bound (for example the existing 1.5 s and 30 attempts) before throwing `SALE_PENDING`, never signing again. Add a hook that calls `checkSales` and `recoverOperations` on an interval while a screen shows a pending operation, and on app foreground and connectivity regain (use `AppState` and `useNetworkTier`, as `usePackPartnerOpenings` does). Provider tests: slow confirmation resolves without a second submission; controller test: foreground triggers recovery.
- Depends on: CHG-E2-1
- Audit: `audits/audit-E2-provider-data-flag.md`

#### CHG-C2-22 Expose the origin of a card and the metadata a replay needs

- Status: To do
- Target: STACK-5X branch 0xEdouardEth/collectibles-5.8-social-data-service-hooks (step 5.6 hooks); API
- Rules: RPL-002, RPL-003, RPL-005, REV-005
- Priority: Decision first
- Current behaviour: an owned card read from the partner has no memo and no pack code (C/providers/pack-partner/types/packPartner.ts:118-123, "on an opened pack's result only"). The wallet history read exists (`getWalletHistory`, C/services/clients/CollectiblesApiClient.ts:183; API `GET /v1/wallets/:address/packs`), but no hook answers "was this card pulled by this wallet, from which pack". The indexed card of the API has `name`, `imageUrl`, `thumbnailUrl`, `rarity` (nullable), `insuredValue`, `grade` only (src/domains/packs/pack.schema.ts:73-90).
- Required behaviour: the app must know whether a card was pulled by the user from a pack (RPL-002, RPL-003) and needs the pack and the card metadata of the original pull for the replay (RPL-005). Rarity is said to be always provided (REV-005).
- Where to change: a new hook next to `useCollectiblesHistory` in C/hooks/useCollectiblesDiscovery.ts; API `cardSchema` and the enrichment step in src/domains/indexing/pack-stage.utils.ts:345-373.
- How: STACK-5X: `useCollectiblesCardOrigin(mint)` reading the wallet history filtered on the asset (`cardId` is `<chain>/asset:<mint>`), returning `{ pulledByUser, packType, openedAt }`. API, only if the replay must work from indexed data: add optional `year`, `grader`, `set`, `backImageUrl` to `cardSchema` and fill them from the same attributes the enrichment already reads for the grade. Decide whether a pack with an unknown `prize_tier` may be published with `rarity: null`.
- Depends on: RPL-001 specification (GAC-93); the open question of GAC-92 on telling a pulled card from a received one.
- Audit: `audits/audit-C2-open-reveal-batch.md`
- Audit 2: M-13 (Audit 2 rules SOC-031, SOC-042 (Audit 2 FEED-08), SOC-013 (Audit 2 FEED-09), CARD-003, CARD-005, CARD-018, CARD-019, CARD-020 (Audit 2 CARD-06), CARD-023, CARD-024, CARD-025, CARD-026, CARD-029 (Audit 2 CARD-07), CARD-027, BB-014 (Audit 2 CARD-08), SPIN-002, SPIN-005, SPIN-007, SPIN-010, SPIN-013 (Audit 2 CARD-09), SPIN-007, SPIN-008 (Audit 2 CARD-10), RPL-001, RPL-004, RPL-006, CARD-032 (Audit 2 CARD-11), XFER-001, XFER-014, RDM-001, MKT-002 (Audit 2 CARD-12))

#### CHG-D1-30 Confirm whether non-card collectibles of the partner inventory must be excluded

- Status: To do
- Target: STACK-5X branch (step 5.1 `getWalletCards`)
- Rules: PORT-005, COLL-013
- Priority: Decision first
- Current behaviour: every object of `filterNFtCard` is mapped to a card; `C/README.md:147` notes that the partner pagination "counts all returned objects, including non-card collectibles". No filter on type or status exists (`PackPartnerApiClient.ts:731-746`).
- Required behaviour: "Only Collector Crypt cards count" and are listed.
- Where to change: `PackPartnerApiClient.ts` `getWalletCards` or `cardFromWalletCard`.
- How: capture a wallet that holds such objects, identify the discriminating field (`category`, `status` or `nftStatus` are validated but unused), and filter on it if Product wants graded cards only.
- Depends on: Edouard Bougon with Collector Crypt.
- Audit: `audits/audit-D1-portfolio-collection-history.md`

#### CHG-E2-6 Give a never-landed submitted purchase a final state

- Status: To do (decision 3 of 2026-12-02: a submitted purchase that never landed needs an end state)
- Target: STACK-5X step 5.2; REST
- Rules: PROV-013, PROV-015, PROV-018, PROV-024
- Priority: Decision first (then P1)
- Current behaviour: the status becomes `submitted` as soon as the Snap has signed (`PP/PackPartnerProvider.ts:776-780`). If the transaction is never broadcast or never lands (app killed after signing, submit timeout and expired blockhash), recovery finds no payment at the partner and an unknown signature, and keeps the operation `submitted` (`#recoverPack` 684-694, `#resolveUnopenable` 1005-1008). It can never be dismissed (459-470) and shows as a processing purchase indefinitely. REST documents disagree with each other and with the code: `docs/collectibles/pack-partner-business-rules.md` PP-OPEN-04 says the purchase stays pending, `tests/integration/harnesses/pack-partner/pack-partner-use-cases.md` says it "becomes `expired`" after the 2 h window, and `PP/types/packPartner.ts:139-142` says it is recoverable until "no payment after the opening window".
- Required behaviour: a paid operation is never discarded; an operation that provably was never paid must not stay pending for ever. On Solana a transaction cannot land once its blockhash has expired, so "blockhash expired, and signature unknown with transaction history searched, and partner status shows no payment" proves non-payment.
- Where to change: `PP/types/packPartner.ts` (`PackPartnerPackOperation`), `PP/PackPartnerProvider.ts` (`#signPack`, `#recoverPack`, `#resolveUnopenable`), `PP/utils/operations.ts`, the three documents above.
- How: decide first whether this proof is accepted. If yes: store the transaction blockhash on the operation when it becomes `submitted` (it is safe to persist); in `#recoverPack`, when `/pack/status` answered without payment, the signature status is `unknown`, and `readBlockhashValidity(environment, blockhash)` returns `false`, transition to `expired`; never do it when any of the three reads failed. Add provider tests for the three inputs and for each failing read. Then align the documents.
- Depends on: product and security decision; CHG-E2-5.
- Audit: `audits/audit-E2-provider-data-flag.md`

#### CHG-E2-21 Complete the provider error taxonomy for the states the tickets name

- Status: To do
- Target: STACK-5X steps 5.2 and 5.4; REST
- Rules: PROV-022, PROV-009
- Priority: Decision first on the copy, P0 for the data (GAC-77 and GAC-79 are sprint 2)
- Current behaviour: `completePacks` rejects with the first error of the batch only (`PP/PackPartnerProvider.ts:372`); the count of bought packs must be recomputed by the UI from each operation. A card already sold surfaces as `NOT_FOUND` (1160-1162) or as the partner's `BUYBACK_UNAVAILABLE`. A purchase that succeeded but whose card data cannot be loaded has no code. Sale errors are not stored in state (`PP/state.ts:29-46`).
- Required behaviour: the UI must distinguish at least: pack data failed to load; purchase failed; only some packs of a batch were bought, with the count; sale slow to confirm; sale failed; card already sold; card data cannot be loaded after a successful purchase.
- Where to change: `PP/types/packPartner.ts` (`PackPartnerErrorCode`), `PP/services/errors.ts` (`ERROR_CODES`), `PP/selectors/packPartner.ts`, `PP/PackPartnerProvider.ts`.
- How: add a selector `selectPackPartnerBatchOutcome(state, address, batchId)` returning `{ requested, opened, pending, expired, failed }`; add code `ALREADY_SOLD` thrown when the local sale is `completed` and when `/buyback/check` reports the mint complete; keep `BUYBACK_UNAVAILABLE` for "no offer". For "card safe in the Collection", define the condition (operation `opened` with a `mint` but a card without name or image) and expose it as a flag on the operation result. Add the localized messages in `locales/languages/en.json` under `collectibles.errors.*` once the copy is decided. Provider and selector unit tests.
- Depends on: state review copy (Corey Janssen, Amanda Mahoney-Fernandes).
- Audit: `audits/audit-E2-provider-data-flag.md`

#### CHG-E2-23 Decide whether the controller must route between providers

- Status: To do
- Target: STACK-5X step 5.3; REST
- Rules: PROV-002, PROV-003
- Priority: Decision first
- Current behaviour: one provider, hard-wired; shared types are aliases of the Pack Partner types (`C/types/collectibles.ts`); no provider id on results. `docs/collectibles/architecture.md` forbids a provider registry until a second provider exists.
- Required behaviour: GAC-25 (Done) asks for shared provider interfaces and models independent of any one partner, and for routing with preserved provider identity.
- Where to change: `C/controllers/CollectiblesController.ts`, `C/types/collectibles.ts`.
- How: either amend GAC-25 and the catalogue to "single provider in v1", or add the minimum: a `providerId: 'pack_partner'` field on `CollectiblesCard`, `CollectiblesPack` and both operation types, and a `provider` parameter on controller commands that selects the provider from a map with one entry.
- Depends on: architecture decision (Edouard Bougon).
- Audit: `audits/audit-E2-provider-data-flag.md`

#### CHG-E3-5 Send the user-confirmed buyback amount to the Snap, not only the partner's echoed amount

- Status: To do
- Target: STACK-5X (step 5.2), REST; SNAP (optional floor field)
- Rules: SNAP-012, BB-034
- Priority: Decision first (then P1)
- Current behaviour: `#startSale` receives `expectedAmount` (what the user saw), fetches a fresh offer and the prepared transaction, throws `OFFER_CHANGED` if either amount is below `expectedAmount` (`PackPartnerProvider.ts:1235-1252`), then calls the Snap with `amount: buyback.amount` (`:1280`). The Snap enforces exact equality with that number. The link to the user's confirmation therefore lives only in `isBuybackBelow` (`utils/cards.ts:432-439`).
- Required behaviour: "the Snap signs only if the proceeds the user receives equal the net proceeds of the confirmed intent."
- Where to change: `PackPartnerProvider.ts` `#startSale`; `services/solanaSnap.ts` `BuybackParams`; if option b, `VAL` and `PPS`.
- How: option a (strict, matches the rule): send `amount: expectedAmount`; when the partner now offers more, the Snap rejects, mobile refreshes the offer and the user confirms the new amount. Option b (keeps "at least"): add `context.minAmount` to the buyback struct, keep `amount` as the partner's value, and have the Snap require `BigInt(amount) >= BigInt(minAmount)` before any RPC call, so the floor is part of the atomic guard and of its tests. In both cases keep the existing mobile tests (`PackPartnerProvider.test.ts:2622-2672`) and add one asserting that the Snap request carries the confirmed amount.
- Depends on: BB-004 (offer fixed or live)
- Audit: `audits/audit-E3-snap.md`
- Audit 2: M-11, S-02 (Audit 2 rules BB-004, BB-005, BB-006, BB-009, RPL-004 (Audit 2 CARD-01), BB-027, BB-034, BB-037 (Audit 2 CARD-02), BB-036, BB-038, BB-042, BB-043 (Audit 2 CARD-03), SOLD-007, BB-040, BB-041, SOLD-017, SOLD-018 (Audit 2 CARD-04), SOLD-010, SOLD-011, SOLD-014, SOLD-015, SOLD-016 (Audit 2 CARD-05), FEE-001, FEE-002, BUY-035 (Audit 2 BUY-04), FEE-013, FEE-011, FEE-015 (Audit 2 BUY-07), BUY-036, SEL-005 (Audit 2 BUY-14))

#### CHG-A1-28 Add list hooks that match the screens main ships

- Status: To do
- Target: STACK-5X branch 0xEdouardEth/collectibles-5.8-social-data-service-hooks (step 5.6)
- Rules: HOME-005, HOME-006, POP-004, POP-016, EPIC-006, EPIC-007, EPIC-017
- Priority: P1
- Current behaviour: the stack exposes only the generic `useCollectiblesPackTypes(request)`. Main's screens consume `useHomePacks`, `usePopularPacks` and `useEpicHuntPacks` with their own shapes (`HomePack`, `AvailablePopularPack`, `EpicHuntMachine`), so nothing in the stack can replace the mocks without rewriting the screens.
- Required behaviour: Home and the wheel show the first 10 of the ranked catalogue; the Epic section shows the first 10 by ratio with known odds and a known count; lists reload when the user returns.
- Where to change: `C/queries/homePacks.ts`, `popularPacks.ts`, `epicOdds.ts` (swap `queryFn`); `C/hooks/useHomePacks.ts`, `usePopularPacks.ts`, `useEpicHuntPacks.ts`.
- How: keep main's hook names and return shapes. Build them on `useCollectiblesPackTypes({ sort: <metric of CHG-A1-23>, window: '7d' })` with `slice(0, 10)`, and `useCollectiblesPackTypes({ sort: 'epicRatio' })` mapped to `{ epicOdds: odds.epic, pullsSinceEpic: pulledSinceLastEpic }`, dropping rows where `pulledSinceLastEpic` is null. Until CHG-A1-24 ships, keep computing average, ratio and delta on the client with `C/utils/epicOdds.ts`. Agree the refresh policy of EPIC-017 (polling interval or reload on focus) with Product and set `refetchInterval` accordingly.
- Depends on: CHG-A1-23, CHG-A1-24, CHG-A1-27
- Audit: `audits/audit-A1-foundations-nav-home.md`
- Audit 2: M-04 (Audit 2 rules API-010, API-111, API-117 (Audit 2 API-01), API-016 (Audit 2 API-02), API-026, API-027 (Audit 2 API-03), API-028, API-030 (Audit 2 API-04), API-032, API-117 (Audit 2 API-05), API-036, API-147 (Audit 2 API-06), API-040, API-134, API-135 (Audit 2 API-07), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09), API-051, API-052, API-053, API-056 (Audit 2 API-10), API-058, API-059, API-060, API-061 (Audit 2 API-11), RELAY-001, RELAY-002, RELAY-004, RELAY-018, RELAY-037 (Audit 2 API-12), PROV-025 (Audit 2 I-01), PROV-005, PROV-048 (Audit 2 I-02), PROV-013, PROV-037 (Audit 2 I-03), PROV-018, PROV-038 (Audit 2 I-04), PROV-031, PROV-040 (Audit 2 I-05), PROV-015, PROV-029, PROV-031 (Audit 2 I-06))

#### CHG-B19 Refresh "Greatest hits" every minute

- Status: To do
- Target: STACK-5X (5.6 Collectibles API hooks)
- Rules: HITS-007
- Priority: P1
- Current behaviour: `useCollectiblesGreatestHits` sets no interval (`S/hooks/useCollectiblesDiscovery.ts:90-103`); data is fetched when the query is enabled.
- Required behaviour: reload each time the Popular tab opens and every minute while it stays open; a card leaves the row when it falls out of the top 20.
- Where to change: `hooks/useCollectiblesDiscovery.ts`.
- How: add `refetchInterval: enabled && online ? 60_000 : false`, `refetchIntervalInBackground: false` and `refetchOnMount: 'always'`; send `{ limit: 20 }` explicitly. Add a hook test with fake timers.
- Depends on: nothing.
- Audit: `audits/audit-B-discovery-social.md`
- Audit 2: M-10 (Audit 2 rules PDET-002, PDET-006, PDET-007 (Audit 2 PACK-14), FND-019, PDET-009 (Audit 2 PACK-15), PDET-010 (Audit 2 PACK-16), PDET-024, PDET-025, PDET-026 (Audit 2 PACK-17), PDET-032, PDET-011, PDET-027 (Audit 2 PACK-18), PDET-031, FND-043 (Audit 2 PACK-19), PDET-004, PDET-012 (Audit 2 PACK-20), LIVE-003, LIVE-004, LIVE-005, LIVE-006, FND-041 (Audit 2 FEED-01), LIVE-007, LIVE-008, LIVE-011 (Audit 2 FEED-02), LIVE-013, LIVE-025 (Audit 2 FEED-03), LIVE-014, LIVE-017, LIVE-026, LIVE-027 (Audit 2 FEED-04), LIVE-021, HITS-012 (Audit 2 FEED-05), HITS-004, HITS-005 (Audit 2 FEED-06), HITS-007, HITS-008, HITS-009 (Audit 2 FEED-07))

#### CHG-C1-24 Retry pending operations without waiting for the next unlock and stop using public Solana RPC hosts

- Status: To do
- Target: STACK-5X branch (5.3)
- Target: REST
- Rules: ERR-009, ERR-012, ERR-017, ERR-018
- Priority: P1
- Current behaviour: recovery runs on `KeyringController:unlock` only (R: `CollectiblesController.ts:369-372`) or when the user opens the reveal. Signature and blockhash checks call `https://api.mainnet-beta.solana.com` and `https://api.devnet.solana.com` directly (S=R: `solanaSignature.ts:5-8`).
- Required behaviour: a delayed partner confirmation is handled without user action and without duplicates.
- Where to change: `CollectiblesController` (subscribe to app foreground or run a bounded backoff while any operation is `submitted` or `paid`), `solanaSignature.ts` (use the MetaMask Solana RPC configuration).
- How: reuse `recoverOperations`, which never signs; cap the schedule (for example 15 s, 30 s, 60 s, then every 5 minutes until the opening window ends); stop when no resumable operation remains. Tests with fake timers.
- Depends on: decision ERR-017 on what the user sees meanwhile.
- Audit: `audits/audit-C1-buy-fund-errors.md`

#### CHG-D1-23 Stop dropping history pages after 200 rows

- Status: To do
- Target: STACK-5X branch (step 5.6: `hooks/useCollectiblesDiscovery.ts`, `services/data/CollectiblesApiDataService.ts`)
- Rules: HIST-019
- Priority: P1
- Current behaviour: `useCollectiblesHistory` asks for 20 rows per page with `maxPages: 10` (`C/hooks/useCollectiblesDiscovery.ts:54-58`; same cap in the service, `CollectiblesApiDataService.ts:152`). When page 11 arrives the query discards page 1; the screen builds its list from `pages.flatMap` (`CollectiblesHistory.tsx:43-45`), so the first 20 rows vanish and the list jumps. No `getPreviousPageParam` exists to load them back.
- Required behaviour: not specified (HIST-019 is Vague); at minimum the list must not lose rows while the user scrolls.
- Where to change: the hook and the data service.
- How: remove `maxPages` for the history query (history is bounded by the user's own pulls), or implement two-way paging with `getPreviousPageParam` and `onStartReached`. Use `limit: 50`, the API default. Test: fetch 11 pages and assert the first row is still present.
- Depends on: nothing
- Audit: `audits/audit-D1-portfolio-collection-history.md`

#### CHG-D2-13 Map the missing card fields and add a card detail read

- Status: To do
- Target: STACK-5X branch 5.1 (client, schemas, card mapping); API (relay)
- Rules: CARD-014, CARD-015, CARD-016, CARD-017, CARD-042, PUB-009, PUB-017, PUB-018, PUB-020, CARD-008, CARD-039
- Priority: P1 (GAC-90 and GAC-85, sprint 3); the route is an open point of the API chapter
- Current behaviour: inventory cards map name, standard, images, grade, grading company, insured value, listing, category, year, set (`C/providers/pack-partner/utils/cards.ts:355-374`); opening results add grading ID (`cards.ts:134-143`). Not mapped anywhere: grade population, total population, parallel, authentication, vault, vault ID, location, owner, rarity of an inventory card, card number. The relay allowlist has no card detail operation (`src/shared/pack-partner/partner-request.schema.ts:36-95`), and the visitor page reads nothing.
- Required behaviour: grading, vault and token details shown exactly as Collector Crypt and the on-chain record provide them, on both versions of the page, with loading and error states.
- Where to change: API `src/shared/pack-partner/partner-request.schema.ts` (`publicReadSchemas`), `src/api/partner-relay/partner-relay.controller.ts`, `src/shared/pack-partner/pack-partner.client.ts`, `contracts/openapi.json`; Mobile `C/providers/pack-partner/schemas/packPartner.ts`, `C/services/clients/PackPartnerApiClient.ts`, `C/services/data/PackPartnerDataService.ts`, `C/services/data/packPartnerQueries.ts`, a new hook `usePackPartnerCardDetails(mint)`.
- How: add a relayed read for the partner card record (prototype source: `cards/publicNft/{nftAddress}`; reject a response whose `nftAddress` differs from the requested one), with the address validated as a Solana public key. Add a `PackPartnerCardDetails` type with `gradingId`, `gradePopulation`, `totalPopulation`, `parallel`, `authenticated`, `vault`, `vaultId`, `location`, `owner`, `nftStandard`, `rarity`, `cardNumber`, all optional. Add a data service read `getCardDetails(environment, mint)` with a stale time, and use it on the owner and visitor pages. Tests: client schema tests, data service cache test, view tests for loading, error and missing values.
- Depends on: decision on the route (API chapter); partner confirmation of the field names
- Audit: `audits/audit-D2-cards-buyback-transfer.md`

#### CHG-E1-4 Add the missing Collectibles API client methods

- Status: To do
- Target: STACK-5X branch (steps 5.5 and 5.6), REST
- Rules: API-020, API-021, API-032, API-033, API-034, API-038, API-039, API-057
- Priority: P1
- Current behaviour: the interface has seven methods and none for `GET /v1/pack-categories`, `GET /v1/packs/{packId}`, `GET /v1/wallets/{address}/stats`, `GET /v1/wallets/leaderboard`.
- Required behaviour: categories with `iconKey` and the pack-type lookup (API-021); one pack lifecycle by pack ID (API-033); per-wallet stats with buyback activity (API-039); address ranking if the leaderboard decision keeps addresses (API-061).
- Where to change: `services/clients/CollectiblesApiClient.ts`, the mock, `CollectiblesApiDataService.ts` (register four actions), `hooks/useCollectiblesDiscovery.ts`.
- How: add `getPackCategories()`, `getPack({packId})`, `getWalletStats({account})`, `getAddressLeaderboard({sort, cursor, limit})`. Add a helper `packIdFromMemo(chainId, memo)` = lowercase hex SHA-256 of `'pack_partner' + '\0' + chainId + '\0' + memo` where memo is the memo without any `:suffix` (API:src/domains/indexing/solana.utils.ts:170,228-232), with a test vector taken from the API fixtures. Unit tests for each method and for the helper.
- Depends on: CHG-E1-2, CHG-E1-24
- Audit: `audits/audit-E1-api-relay.md`
- Audit 2: M-04, A-05 (Audit 2 rules API-010, API-111, API-117 (Audit 2 API-01), API-016 (Audit 2 API-02), API-026, API-027 (Audit 2 API-03), API-028, API-030 (Audit 2 API-04), API-032, API-117 (Audit 2 API-05), API-036, API-147 (Audit 2 API-06), API-040, API-134, API-135 (Audit 2 API-07), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09), API-051, API-052, API-053, API-056 (Audit 2 API-10), API-058, API-059, API-060, API-061 (Audit 2 API-11), RELAY-001, RELAY-002, RELAY-004, RELAY-018, RELAY-037 (Audit 2 API-12), PROV-025 (Audit 2 I-01), PROV-005, PROV-048 (Audit 2 I-02), PROV-013, PROV-037 (Audit 2 I-03), PROV-018, PROV-038 (Audit 2 I-04), PROV-031, PROV-040 (Audit 2 I-05), PROV-015, PROV-029, PROV-031 (Audit 2 I-06))

#### CHG-E2-8 Refresh "Greatest hits" every minute and keep the list on failure

- Status: To do
- Target: STACK-5X step 5.6 (`useCollectiblesGreatestHits`); REST (`CollectiblesGreatestHits.tsx`, `OverviewTab.tsx`)
- Rules: DATA-008, DATA-021, DATA-022
- Priority: P1 (GAC-84 is sprint 3)
- Current behaviour: `C/hooks/useCollectiblesDiscovery.ts:90-103` has no interval; the row reloads only when the screen regains focus. REST's Greatest hits screen replaces its data with an empty list on error (`C/views/CollectiblesExplore/CollectiblesGreatestHits.tsx:39,43`). Nothing holds a refresh while the user scrolls the row.
- Required behaviour: reload each time the Popular tab opens and every minute while it stays open; top 20; a failed refresh keeps the tiles shown and tries again at the next refresh; while the user scrolls, the refresh is applied when the row is back at its start; cards reorder without animation.
- Where to change: `C/hooks/useCollectiblesDiscovery.ts`; `C/views/CollectiblesExplore/CollectiblesGreatestHits.tsx`; the row in `C/views/CollectiblesHome/OverviewTab.tsx`.
- How: add `refetchInterval: enabled && online ? 60_000 : false` and `refetchIntervalInBackground: false`; lower the service stale time of `getPacks` below 60 s or leave 10 s (`SD/CollectiblesApiDataService.ts:136`). Return a `displayed` list plus `hold()` and `release()` functions that freeze the list while the row is scrolled, as `usePackPartnerOpenings` does with `pause` and `resume`. In the screen, render `result.data` when present even if `result.isError`. Hook test with fake timers for the 60 s interval, the hold, and the kept data on error.
- Depends on: nothing
- Audit: `audits/audit-E2-provider-data-flag.md`
- Audit 2: M-10 (Audit 2 rules PDET-002, PDET-006, PDET-007 (Audit 2 PACK-14), FND-019, PDET-009 (Audit 2 PACK-15), PDET-010 (Audit 2 PACK-16), PDET-024, PDET-025, PDET-026 (Audit 2 PACK-17), PDET-032, PDET-011, PDET-027 (Audit 2 PACK-18), PDET-031, FND-043 (Audit 2 PACK-19), PDET-004, PDET-012 (Audit 2 PACK-20), LIVE-003, LIVE-004, LIVE-005, LIVE-006, FND-041 (Audit 2 FEED-01), LIVE-007, LIVE-008, LIVE-011 (Audit 2 FEED-02), LIVE-013, LIVE-025 (Audit 2 FEED-03), LIVE-014, LIVE-017, LIVE-026, LIVE-027 (Audit 2 FEED-04), LIVE-021, HITS-012 (Audit 2 FEED-05), HITS-004, HITS-005 (Audit 2 FEED-06), HITS-007, HITS-008, HITS-009 (Audit 2 FEED-07))

#### CHG-E2-9 Reload "Just opened" with the latest pulls when the user returns

- Status: To do
- Target: STACK-5X step 5.4; REST
- Rules: DATA-023
- Priority: P1
- Current behaviour: when the hook is re-enabled with the same filters, the first snapshot is merged into the queue and inserted one item per second (`PP/hooks/usePackPartnerOpenings.ts:83-97,169-187`), so the row needs up to 20 s to show the latest pulls.
- Required behaviour: "When the user comes back to the Popular tab the row reloads with the latest pulls." The row holds the latest 20.
- Where to change: `PP/hooks/usePackPartnerOpenings.ts` (`reduceFeed`, the `active` transition).
- How: add a `reset` action dispatched when `active` goes from false to true; the next snapshot then replaces `data` with the newest 20 and clears the queue, exactly like a key change (branch at lines 74-82). Hook test: disable, advance time with new winners, enable, expect the row to equal the latest snapshot at once.
- Depends on: nothing
- Audit: `audits/audit-E2-provider-data-flag.md`
- Audit 2: M-10 (Audit 2 rules PDET-002, PDET-006, PDET-007 (Audit 2 PACK-14), FND-019, PDET-009 (Audit 2 PACK-15), PDET-010 (Audit 2 PACK-16), PDET-024, PDET-025, PDET-026 (Audit 2 PACK-17), PDET-032, PDET-011, PDET-027 (Audit 2 PACK-18), PDET-031, FND-043 (Audit 2 PACK-19), PDET-004, PDET-012 (Audit 2 PACK-20), LIVE-003, LIVE-004, LIVE-005, LIVE-006, FND-041 (Audit 2 FEED-01), LIVE-007, LIVE-008, LIVE-011 (Audit 2 FEED-02), LIVE-013, LIVE-025 (Audit 2 FEED-03), LIVE-014, LIVE-017, LIVE-026, LIVE-027 (Audit 2 FEED-04), LIVE-021, HITS-012 (Audit 2 FEED-05), HITS-004, HITS-005 (Audit 2 FEED-06), HITS-007, HITS-008, HITS-009 (Audit 2 FEED-07))

#### CHG-B26 Remove zero scores from the mock leaderboard

- Status: To do
- Target: STACK-5X (5.7, `MockCollectiblesSocialApiClient`)
- Rules: LEAD-017
- Priority: P2
- Current behaviour: `S/services/clients/MockCollectiblesSocialApiClient.ts:216` drops a row only when the score is null; a profile with 0 Epic pulls is ranked.
- Required behaviour: entries with a value of zero are removed, then ranks are numbered from 1.
- Where to change: `getLeaderboard` of the mock.
- How: `return score === null || score <= 0 ? null : { profile, summary, score }`; add a case in `CollectiblesSocialApiClient.test.ts`.
- Depends on: nothing.
- Audit: `audits/audit-B-discovery-social.md`

#### CHG-B28 Let the Pokédex hook take several accounts, and fix two labels

- Status: To do
- Target: STACK-5X (5.6, `useCollectiblesPokedex`)
- Target: REST
- Rules: DEX-002, DEX-007, DEX-013, DEX-016
- Priority: P2 (DEX-007 needs a decision)
- Current behaviour: the hook takes one address (`S/hooks/useCollectiblesDiscovery.ts:66-84`); the progress card title of a generation reads "Gen n"; the detail prints the generation as a bare number and dates with `toLocaleDateString()` (`R/views/CollectiblesExplore/CollectiblesPokedex.tsx:92-105,183-187`).
- Required behaviour: progress merged across the supplied wallets, each species once; title "Generation [n]"; detail "Gen [n]"; dates like "Oct 22, 2026".
- Where to change: the hook; `CollectiblesPokedex.tsx`.
- How: signature `(accounts: CollectiblesAccount[], generation?)`, deduplicated and sorted as in `useCollectiblesWalletSummary` (`:124-134`), at most 32; new string `collectibles_discovery.generation_title` = "Generation {{count}}"; detail value `strings('collectibles_discovery.generation', { count })`; dates through `getIntlDateTimeFormatter(I18n.locale, { month: 'short', day: 'numeric', year: 'numeric' })`.
- Depends on: decision DEX-007.
- Audit: `audits/audit-B-discovery-social.md`

#### CHG-B29 Make the mock Pokédex match the 1,025 species catalogue, or correct the document

- Status: To do
- Target: STACK-5X (5.5 mock)
- Target: REST (`docs/collectibles/data-sources.md`)
- Rules: DEX-010, DEX-011
- Priority: P2
- Current behaviour: the mock catalogue has 3 species (`S/services/clients/MockCollectiblesApiClient.ts:350-354`), so every screen shows "n of 3 discovered"; the POC document says the mock uses "the same 1,025-species seed" as the API. `IndexedCard` has no `pokedexEntryIds`.
- Required behaviour: the reference list is 1,025 species over 9 generations (151, 100, 135, 107, 156, 72, 88, 96, 120); a card naming several Pokémon unlocks each of them.
- Where to change: `MockCollectiblesApiClient.ts`, `CollectiblesApiClient.ts`, the document.
- How: load the seed (id, name, generation) as a JSON fixture, or change the sentence of the document; add `pokedexEntryIds?: number[]` and count each id in the mock.
- Depends on: nothing.
- Audit: `audits/audit-B-discovery-social.md`

#### CHG-C2-16 Bulk buyback: continue after a failed card and remove the 5 card cap

- Status: To do (the cap rose to 20 as a side effect of CHG-C1-1; see Conflict)
- Target: STACK-5X branch 0xEdouardEth/collectibles-5.8-social-data-service-hooks (step 5.2, `PackPartnerProvider.sellCards`); REST (same file)
- Rules: BATCH-023, BATCH-024
- Priority: P2
- Current behaviour: `sellCards` rejects more than `MAX_MULTIPACK_COUNT` (5) cards and runs the sales one by one; the first error rejects the call and the remaining cards are not attempted (C/providers/pack-partner/PackPartnerProvider.ts:395-424; rule PP-SELL-10).
- Required behaviour: a bulk buyback sells each selected card individually and at most once; cards that sell switch to sold; cards that fail stay selected for a retry; the summary reports how many failed. The number of cards is bounded by the purchase size, which Jira sets at 20 (BUY-017, other audit).
- Where to change: `sellCards` and its tests (PackPartnerProvider.test.ts, CollectiblesController.integration.test.ts); `docs/collectibles/pack-partner-business-rules.md` rule PP-SELL-10.
- How: return a per-card result `{ mint, status: 'sold' | 'failed', code? }[]` instead of throwing. Keep the stop-on-first-failure behaviour only for failures that concern every card (signing rejected, Snap unsupported, wallet reset, offline); continue on per-card failures (`BUYBACK_UNAVAILABLE`, `OFFER_CHANGED`, `SALE_PENDING`). Replace the cap by the purchase limit constant. The API relay accepts one `buyback` per NFT, no change there.
- Depends on: BUY-017 purchase limit; BATCH-026 decision (one signature per card today).
- Audit: `audits/audit-C2-open-reveal-batch.md`
- Audit 2: M-05 (Audit 2 rules BUY-001, BUY-002 (Audit 2 BUY-01), BUY-015, AUTO-002, SKIP-013, FUND-011, ERR-001 (Audit 2 BUY-02), BUY-016, BUY-017, BUY-018, BUY-020, BUY-021, BUY-022 (Audit 2 BUY-03), FEE-001, FEE-002, BUY-035 (Audit 2 BUY-04), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), ERR-001, ERR-015 (Audit 2 BUY-10))
- Conflict: Audit 2 said (M-05): keep the bulk-sale cap separate from the purchase cap, because GAC-77 does not by itself validate raising the number of grouped sales, until GAC-103 decides. This entry says: replace the cap by the purchase limit constant; CHG-C1-1 of the same audit says the opposite (keep a separate `MAX_CARDS_PER_BULK_SALE = 5`), in line with Audit 2. Checked source: GAC-103 has an empty description and no Jira text sets a bulk-sale cap, so neither audit is supported by a written rule. Current code: `sellCards` reuses `MAX_MULTIPACK_COUNT`, now 20, so the bulk-sale cap became 20 as a side effect of CHG-C1-1. Owner to decide; until then prefer a separate constant set explicitly.

#### CHG-A1-27 Implement the HTTP Collectibles API client with unit conversion

- Status: Partly done (2026-12-02, collectibles-rest, commit 754be581791: the contract follows the API wire format and the unit conversion is done once in `CollectiblesApiDataService`; the HTTP client itself is Later, the API is not deployed)
- Target: STACK-5X branch 0xEdouardEth/collectibles-5.8-social-data-service-hooks (steps 5.5 and 5.6)
- Rules: FND-048, FND-020, FND-019, HOME-006, HOME-012, EPIC-011
- Priority: P0 for the contract alignment, P1 for the client itself
- Current behaviour: `CollectiblesApiClient` is an interface; `collectibles-data-services-init.ts:35` always injects `MockCollectiblesApiClient`. The mobile type `CataloguePack extends CollectiblesPack` has `price: number` in dollars, `tierRanges` and `maxValue` in dollars, `expectedValue` as a number, and the mock returns `volumeUsd` as a decimal USD string. The API returns `price`, `tierRanges.*.start/end`, `maxValue`, `expectedValue` and `volumeUsd` as base-unit strings at six decimals, has no `imageUrl`, and requires `sort` (`API/src/domains/packs/catalogue-details.schema.ts:46-61`, `pack-list.dto.ts:105-127`).
- Required behaviour: mocks are acceptable for P0, but the contract the UI is built against must be the real one, so that replacing the mock does not change prices by a factor of one million.
- Where to change: new `C/services/clients/HttpCollectiblesApiClient.ts` next to the mock; `C/services/clients/CollectiblesApiClient.ts` (document units per field); `C/services/data/collectibles-data-services-init.ts` (select mock or HTTP by environment); a schema file validating responses, following `C/providers/pack-partner/schemas/packPartner.ts`.
- How: implement `getPackTypes` (`GET /v1/pack-types` with `sort`, `category`, `order`, `window` or `from` and `to`), `getPackTypeStats`, `getPacks` and the wallet reads with the MetaMask bearer token the API requires (`openapi.json` security `MetaMaskBearer`). Map base units to the UI model in one mapper: `price = Number(priceAmount) / 1e6` for display only, keep `priceAmount` for signing, convert `tierRanges`, `maxValue`, `expectedValue`, and expose `volumeUsd` with a documented unit (rename to `volumeBaseUnits` or convert). Make the mock return exactly the wire shape and pass through the same mapper, so tests cover the conversion. Unit tests at the client layer with HTTP mocked, as `PackPartnerApiClient.test.ts` does.
- Depends on: GAC-140 deployment and authentication details
- Audit: `audits/audit-A1-foundations-nav-home.md`
- Audit 2: M-04 (Audit 2 rules API-010, API-111, API-117 (Audit 2 API-01), API-016 (Audit 2 API-02), API-026, API-027 (Audit 2 API-03), API-028, API-030 (Audit 2 API-04), API-032, API-117 (Audit 2 API-05), API-036, API-147 (Audit 2 API-06), API-040, API-134, API-135 (Audit 2 API-07), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09), API-051, API-052, API-053, API-056 (Audit 2 API-10), API-058, API-059, API-060, API-061 (Audit 2 API-11), RELAY-001, RELAY-002, RELAY-004, RELAY-018, RELAY-037 (Audit 2 API-12), PROV-025 (Audit 2 I-01), PROV-005, PROV-048 (Audit 2 I-02), PROV-013, PROV-037 (Audit 2 I-03), PROV-018, PROV-038 (Audit 2 I-04), PROV-031, PROV-040 (Audit 2 I-05), PROV-015, PROV-029, PROV-031 (Audit 2 I-06))

#### CHG-A2-1 Add the HTTP Collectibles API client and align the catalogue contract with the API units

- Status: Partly done (2026-12-02, collectibles-rest, commit 754be581791: the contract follows the API wire format and the unit conversion is done once in `CollectiblesApiDataService`; the HTTP client itself is Later, the API is not deployed)
- Target: STACK-5X branch, step 5.5 (Collectibles API client contract) and step 5.6 (data service and hooks); same files on REST
- Rules: PACK-001, PACK-004, PACK-019, PACK-027, PACK-039, PDET-009, PDET-020, PDET-022 (and FND-020, FND-024)
- Priority: P0
- Current behaviour: `collectiblesApiDataServiceInit` injects `new MockCollectiblesApiClient()` (C/services/data/collectibles-data-services-init.ts:29-37). `CollectiblesApiClient` is an interface only (C/services/clients/CollectiblesApiClient.ts:165-200); no class performs HTTP. `CataloguePack extends CollectiblesPack` (line 99), so `price`, `tierRanges[r].start` and `.end`, `maxValue` and `expectedValue` are whole-USD numbers (C/providers/pack-partner/types/packPartner.ts:37-52), and the mock returns `price: 25` (MockCollectiblesApiClient.ts:41). The API returns these five fields as unsigned integer strings at six decimals, `price: "25000000"` (api:contracts/openapi.json schema `CataloguePack`; api:src/domains/packs/catalogue-details.schema.ts:44-61).
- Required behaviour: the Packs tab and pack detail read the real `GET /v1/pack-types`, and a $25 pack prints "$25" and passes the "Under $100" filter.
- Where to change: new `C/services/clients/HttpCollectiblesApiClient.ts`; `CollectiblesApiClient.ts` (wire types); `collectibles-data-services-init.ts`; `MockCollectiblesApiClient.ts` (same wire shape); `C/hooks/useCollectiblesPackTypes.ts` unchanged.
- How: (1) declare a wire type for the catalogue item that mirrors the OpenAPI schema (strings for money, `odds` fractions, `instantBuybackPercent` 0 to 100, `menuOrder` number or null, `openedCount` integer, `volumeUsd` string or null, `epicDelta`, `epicRatio`, `pulledSinceLastEpic` number or null) and validate it with superstruct as `schemas/packPartner.ts` does for the partner. (2) Convert once at the client boundary to the UI model: `price = Number(new BigNumber(wire.price).shiftedBy(-6))`, same for the band bounds, `maxValue`, `expectedValue`; keep `priceAmount` as the string used for signing. (3) Implement `getPackTypes`, `getPackTypeStats`, `getCardStats`, `getPacks`, wallet reads with the authentication defined by the API chapter. (4) Tests: unit tests of the HTTP client against fixtures cut from `contracts/openapi.json` examples (`CollectiblesApiClient.test.ts`), one test that a `"25500000"` price becomes 25.5 and prints "$25.50"; update `useCollectiblesPackTypes.test.ts` and `discoveryFilters.test.ts` fixtures.
- Depends on: the authentication and base URL decisions of the API chapter (FND-055); CHG-A2-8 for the fields the API does not send yet.
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: M-04 (Audit 2 rules API-010, API-111, API-117 (Audit 2 API-01), API-016 (Audit 2 API-02), API-026, API-027 (Audit 2 API-03), API-028, API-030 (Audit 2 API-04), API-032, API-117 (Audit 2 API-05), API-036, API-147 (Audit 2 API-06), API-040, API-134, API-135 (Audit 2 API-07), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09), API-051, API-052, API-053, API-056 (Audit 2 API-10), API-058, API-059, API-060, API-061 (Audit 2 API-11), RELAY-001, RELAY-002, RELAY-004, RELAY-018, RELAY-037 (Audit 2 API-12), PROV-025 (Audit 2 I-01), PROV-005, PROV-048 (Audit 2 I-02), PROV-013, PROV-037 (Audit 2 I-03), PROV-018, PROV-038 (Audit 2 I-04), PROV-031, PROV-040 (Audit 2 I-05), PROV-015, PROV-029, PROV-031 (Audit 2 I-06))

#### CHG-C1-1 Raise the per-purchase limit to 20 with one shared constant

- Status: Partly done (2026-12-02, collectibles-rest, commit 754be581791 for the Mobile constant `MAX_MULTIPACK_COUNT = 20` in client, provider and POC sheet, `mockMaxPackQuantity` follows it, presets 1, 5, 10; API, uncommitted, for the relay schema `count` 1 to 20; the Mobile constant belongs to stack step 5.1 and must move there). Not done: the split this entry asks for (a separate `MAX_CARDS_PER_BULK_SALE` for `sellCards`), which is also the separation between the purchase cap and the bulk-sale cap that Audit 2 asks for (`sellCards` still reuses the same constant, so the bulk-sale cap rose to 20 as a side effect; see CHG-C2-16)
- Target: STACK-5X branch (5.1 client, 5.3 provider)
- Target: REST
- Target: API
- Target: MAIN (and PR 41019, merged into main on 2026-12-02)
- Rules: BUY-017, BUY-020, BUY-021
- Priority: P0
- Current behaviour: `MAX_MULTIPACK_COUNT = 5` (S=R: `C/providers/pack-partner/constants/packPartner.ts:53`; already on main at :58) is enforced by the provider (`PPP:248`), by the client (S: `Client:513`), by the POC UI (`QuantitySelector.tsx:63`, `packPurchaseAmounts.ts:19-27`) and is reused as the bulk buyback limit (`PPP:409`). The relay rejects `count` above 5 (A: `src/shared/pack-partner/partner-request.schema.ts:83`). The shipped sheet uses `mockMaxPackQuantity = 10` (M: `C/mocks/buySheet.ts:7`), 20 in PR 41019.
- Required behaviour: no control and no layer may accept more than 20 packs, and every layer must accept 20.
- Where to change: `constants/packPartner.ts` (add `MAX_PACKS_PER_PURCHASE = 20`, keep a separate `MAX_CARDS_PER_BULK_SALE = 5` for `sellCards`), `PPP:248`, `Client` `generatePacks` guard, `packPurchaseAmounts.ts`, `BSV` (replace `mockMaxPackQuantity`), API `partner-request.schema.ts:83` and `contracts/openapi.json`.
- How: split the constant so the buyback limit does not change silently; set the relay to `.max(20)` and regenerate the OpenAPI contract; update tests "rejects quantity %s before HTTP or signing", "caps the reviewed purchase at five packs", "rejects count %s before making a request" and the relay schema test to the new bound; add a provider test with 20 packs. Check the cost of 20 packs: 20 Snap signatures, each with three RPC calls, at 4 in parallel, and 20 opening polls.
- Depends on: partner confirmation of the maximum `count` accepted by `generateYoloPacks` (unknown).
- Verification: the defect was re-read in the code by a second pass after the audit.
- Audit: `audits/audit-C1-buy-fund-errors.md`
- Audit 2: M-05, A-01 (Audit 2 rules BUY-001, BUY-002 (Audit 2 BUY-01), BUY-015, AUTO-002, SKIP-013, FUND-011, ERR-001 (Audit 2 BUY-02), BUY-016, BUY-017, BUY-018, BUY-020, BUY-021, BUY-022 (Audit 2 BUY-03), FEE-001, FEE-002, BUY-035 (Audit 2 BUY-04), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), ERR-001, ERR-015 (Audit 2 BUY-10), RELAY-001, RELAY-002, RELAY-004, RELAY-018, RELAY-037 (Audit 2 API-12)). Audit 2 precision: verify the partner capacity and the batch model before changing the constant (decision 5 records that the partner accepts up to 100 per call and that every presigned transaction must be signed and submitted before it expires); keep the validation of each operation; if the partner imposes a technical partition, keep one reviewed intent, the individual memos and no double payment. Raising the limit does not by itself require an arbitrary cap in the Snap signer, which signs individual transactions. Layer: Mobile 5.2 (Audit 2) / constant in 5.1 (Audit 1).
- Acceptance: 1, 5, 10 and 20 accepted; 0, 21, a fraction and NaN rejected.

#### CHG-E2-11 Apply the end of a buyback window while a screen is open

- Status: Partly done (2026-12-02, collectibles-rest, commit 754be581791: the offer box of the reveal and card pages closes at expiry while the screen is open, from `offer.expiresAt`. Not done: the Collection pill and the card page primary button)
- Target: STACK-5X step 5.1 and 5.4; REST
- Rules: DATA-016
- Priority: P0 (GAC-75 is sprint 2)
- Current behaviour: eligibility is computed once, when the owned-cards read is mapped (`SD/PackPartnerDataService.ts:471-481`, `isInBuybackWindow` in `PP/utils/cards.ts:417-422`). An open Collection or card screen keeps showing the pill and the buyback button after the 72 h have passed, until the next read.
- Required behaviour: when the window closes while the screen is open, the pill (Collection) or the buyback area and the primary button (card details) change without a reload.
- Where to change: expose the expiry instead of a frozen status: `PP/types/packPartner.ts` (`PackPartnerCard`), `PP/utils/cards.ts`, `PP/hooks/usePackPartnerCards.ts`, `PP/hooks/usePackPartnerCardOffers.ts`.
- How: add `buybackExpiresAt?: number` (epoch ms, `acquiredAt + BUYBACK_WINDOW`, absent when `acquiredAt` is 0) to the card model and stop rewriting `buyback.status` at read time. Add a hook `useNow(intervalMs)` (PR 40550 already has `hooks/useNow.ts`) and derive "in window" in the card hooks from `now < buybackExpiresAt`. When the partner exposes a real offer expiry (API-067), replace the local computation. Tests: hook test with fake timers crossing the expiry; unit test on the mapping.
- Depends on: API-067 for the authoritative expiry (optional); merges with PR 40550 `useNow`.
- Audit: `audits/audit-E2-provider-data-flag.md`
- Audit 2: M-09 (Audit 2 rules COLL-013, PORT-005, COLL-023, COLL-024, COLL-038 (Audit 2 COLL-01), PORT-004, PORT-007, PORT-013, PORT-021, COLL-006, COLL-032 (Audit 2 COLL-02), PORT-019, PORT-020, COLL-028, COLL-029 (Audit 2 COLL-03), PORT-011, PORT-012, PORT-009 (Audit 2 COLL-04), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06))

#### CHG-C1-19 Point the Pack Partner client at the relay and attach the MetaMask bearer

- Status: Later (the MetaMask relay is not deployed; decision 4 of 2026-12-02: always through the relay, direct partner calls tolerated only until the API is deployed)
- Target: STACK-5X branch (5.1 client)
- Rules: BUY-037, ERR-016
- Priority: P0
- Current behaviour: the client calls `<base URL>/generatePack` and the other operations and sends only an optional development `x-api-key` (S: `Client:390-420`). The relay lives at `/v1/relay/pack-partner/` and requires the MetaMask bearer (A: controller :28-36; relay spec, Authentication row). Relay-specific statuses are not mapped: a disabled relay answers 404, which the client reads as "not on chain yet" for `openPack` (S: `Client:582-586`) and polls 30 times; 401 becomes a generic unknown error; a partner 401 or 403 arrives as 502 and a partner 429 as 503.
- Required behaviour: the app reaches the partner only through the relayed operations.
- Where to change: `Client` request builder, `constants/environment.ts` (relay base URL per environment), error mapping in `toHttpError`.
- How: add an `Authorization: Bearer` header from the existing MetaMask authentication service (the same token the Collectibles API client will use); remove the development key path once the relay is used; map 401 to a non-retryable configuration or session error; distinguish the relay's own 404 body `{ statusCode: 404 }` without partner fields from a partner 404 on `openPack` if the relay can add a marker header. Update the catalogue text of BUY-037 and GAC-155 to the real prefix `/v1/relay/pack-partner/` or rename the route; one of them must change.
- Depends on: devnet relay verified (relay spec, last paragraph); decision on the route name.
- Note: Read the relay prefix as `/v1/relay/pack-partner/` (API repository), which is what the entry already targets.
- Audit: `audits/audit-C1-buy-fund-errors.md`
- Audit 2: M-04 (Audit 2 rules API-010, API-111, API-117 (Audit 2 API-01), API-016 (Audit 2 API-02), API-026, API-027 (Audit 2 API-03), API-028, API-030 (Audit 2 API-04), API-032, API-117 (Audit 2 API-05), API-036, API-147 (Audit 2 API-06), API-040, API-134, API-135 (Audit 2 API-07), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09), API-051, API-052, API-053, API-056 (Audit 2 API-10), API-058, API-059, API-060, API-061 (Audit 2 API-11), RELAY-001, RELAY-002, RELAY-004, RELAY-018, RELAY-037 (Audit 2 API-12), PROV-025 (Audit 2 I-01), PROV-005, PROV-048 (Audit 2 I-02), PROV-013, PROV-037 (Audit 2 I-03), PROV-018, PROV-038 (Audit 2 I-04), PROV-031, PROV-040 (Audit 2 I-05), PROV-015, PROV-029, PROV-031 (Audit 2 I-06))

#### CHG-E1-6 Stop reading relay-level 404 and 401 as business outcomes in the Pack Partner client

- Status: Later (the MetaMask relay is not deployed; decision 4 of 2026-12-02: always through the relay, direct partner calls tolerated only until the API is deployed)
- Target: STACK-5X branch (step 5.1), REST, MAIN (same file)
- Rules: RELAY-020, PROV-022, DATA-020
- Priority: P0 (as soon as the relay is used; it touches the opening of a paid pack and the collection)
- Current behaviour: `getWalletCards` returns `[]` on a first-page 404 (MOB:services/clients/PackPartnerApiClient.ts:701-703); `openPack` maps 404 to `OPEN_PENDING`, retryable (lines 583-585); 401 maps to `UNKNOWN`, not retryable (lines 269-274); `Retry-After` is ignored. A disabled relay answers 404 on every route before any credential check (API:src/api/partner-relay/pack-partner-enabled.guard.ts:40-44) with body `{"statusCode":404,"message":"Not Found"}`.
- Required behaviour: a missing value stays distinct from zero (DATA-020); a relay that is off or an expired token must surface as an error, not as an empty collection or an endless "pending".
- Where to change: `toHttpError`, `getWalletCards`, `openPack` in `PackPartnerApiClient.ts`; optionally `API:src/api/partner-relay/pack-partner-enabled.guard.ts`.
- How: Mobile: treat a 404 whose JSON body has `statusCode: 404` and `message: 'Not Found'` and no partner fields as `CONFIGURATION_ERROR`; add an `UNAUTHENTICATED` code for 401 with one token refresh and retry for reads only; read `Retry-After` into the error. API (optional, clearer): answer 503 with a dedicated message for a disabled relay, or add a response header `X-Collectibles-Relay: disabled`. Tests: client unit tests for each status; an HTTP test on the API if the guard changes.
- Depends on: CHG-E1-5
- Audit: `audits/audit-E1-api-relay.md`
- Audit 2: M-04 (Audit 2 rules API-010, API-111, API-117 (Audit 2 API-01), API-016 (Audit 2 API-02), API-026, API-027 (Audit 2 API-03), API-028, API-030 (Audit 2 API-04), API-032, API-117 (Audit 2 API-05), API-036, API-147 (Audit 2 API-06), API-040, API-134, API-135 (Audit 2 API-07), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09), API-051, API-052, API-053, API-056 (Audit 2 API-10), API-058, API-059, API-060, API-061 (Audit 2 API-11), RELAY-001, RELAY-002, RELAY-004, RELAY-018, RELAY-037 (Audit 2 API-12), PROV-025 (Audit 2 I-01), PROV-005, PROV-048 (Audit 2 I-02), PROV-013, PROV-037 (Audit 2 I-03), PROV-018, PROV-038 (Audit 2 I-04), PROV-031, PROV-040 (Audit 2 I-05), PROV-015, PROV-029, PROV-031 (Audit 2 I-06))

#### CHG-B17 Decide how Mobile reaches the recent pulls feed: the partner host or the API relay

- Status: Later (decision 4 of 2026-12-02: the recent pulls feed goes through the MetaMask relay; waits for the relay deployment)
- Target: STACK-5X (5.1 Pack Partner client)
- Target: API
- Rules: LIVE-028
- Priority: Decision first
- Current behaviour: Mobile calls `<MM_PACK_PARTNER_*_API_URL>/getAllWinners` with no bearer token (`R/services/clients/PackPartnerApiClient.ts:405-406,451-463`). The API exposes `GET /v1/relay/pack-partner/getAllWinners` behind a MetaMask bearer token and a quota of 300 requests per minute per wallet (`A/src/api/partner-relay/partner-relay.controller.ts:35,86-92`, `A/src/api/config/schemas/http.schema.ts:23`); GAC-155 writes the path as `/v1/pack-partner/getAllWinners`.
- Required behaviour: real partner data, no mock; the route is owned by the API chapter.
- Where to change: `createPackPartnerApi` (auth header and base URL), or the route prefix in `partner-relay.controller.ts`.
- How: if the relay is the way, send `Authorization: Bearer <access token>` on every Pack Partner request, set the base URL to `<api>/v1/relay/pack-partner`, and check that a poll every second on two screens stays inside the quota (a partner 429 comes back as 503). Align the GAC-155 text or the route name.
- Depends on: the API chapter.
- Audit: `audits/audit-B-discovery-social.md`

#### CHG-D1-31 Decide the transport of the owned-cards read: partner direct or MetaMask relay

- Status: Later (decision 4 of 2026-12-02: the owned-cards read goes through the MetaMask relay; waits for the relay deployment)
- Target: STACK-5X branch (step 5.1 `PackPartnerApiClient`); API
- Rules: COLL-033
- Priority: Decision first (owned by the API chapter)
- Current behaviour: Mobile calls `{cardsApiUrl}/cards/{address}/` with no MetaMask bearer (`PackPartnerApiClient.ts:405-407,703-709`). The API exposes the same read at `GET /v1/relay/pack-partner/cards/{wallet}` behind the bearer check, with `step` capped at 500 and an 8 MB response cap (`src/api/partner-relay/partner-relay.controller.ts:28,161-167`, `src/shared/pack-partner/partner-request.schema.ts:59-63`).
- Required behaviour: Core stories say no middleware; GAC-155 says relay. Either way, no invented value.
- Where to change: `PackPartnerApiClient.ts` (base URL and auth header) if the relay is chosen.
- How: the relay accepts the same query (`step`, `orderBy`, `cursor`) and ignores the trailing slash (`src/api/server.ts:31`), so only the base URL and an `Authorization` header change on Mobile.
- Depends on: chapter E.
- Audit: `audits/audit-D1-portfolio-collection-history.md`

#### CHG-E1-5 Route the mobile Pack Partner client through the authenticated relay

- Status: Later (the MetaMask relay is not deployed; decision 4 of 2026-12-02: always through the relay, direct partner calls tolerated only until the API is deployed)
- Target: STACK-5X branch (step 5.1 Pack Partner data service and step 5.2 provider), REST, MAIN (same file)
- Rules: RELAY-001, RELAY-018, RELAY-019, RELAY-021, ADR-002
- Priority: Decision first (RELAY-021), then P0 if the partner API needs a key in production
- Current behaviour: base URLs come from `MM_PACK_PARTNER_<ENV>_API_URL` and `MM_PACK_PARTNER_<ENV>_CARDS_API_URL` with no default (MOB:providers/pack-partner/constants/environment.ts:77-91); requests carry no Authorization header; a development build on devnet may send a partner `x-api-key` (MOB:services/clients/PackPartnerApiClient.ts:390-397).
- Required behaviour: Mobile reaches the thirteen operations through the MetaMask relay with a MetaMask access token; the partner key never leaves the backend.
- Where to change: `services/clients/PackPartnerApiClient.ts` (`createPackPartnerApi`, `callCollectibles`, `getWalletCards`), `providers/pack-partner/constants/environment.ts`, `services/data/collectibles-data-services-init.ts`, the provider init that creates the second client instance, `.js.env.example`.
- How: add an injected `getAccessToken: () => Promise<string>` option; set `Authorization: Bearer` on both `callCollectibles` and the `cards` request; set both base URLs to `<collectibles-api>/v1/relay/pack-partner` per environment; delete `apiKey`, `resolvePackPartnerApiKey` and `PACK_PARTNER_DEVNET_API_KEY`; keep paths, queries and bodies unchanged (they already match). Tests: client unit tests asserting the header and the thirteen URLs; integration test with the relay contract fixtures.
- Depends on: decision RELAY-021, CHG-E1-1 (prefix), CHG-E1-6
- Note: The relay prefix is `/v1/relay/pack-partner/` (API repository).
- Audit: `audits/audit-E1-api-relay.md`
- Audit 2: M-04 (Audit 2 rules API-010, API-111, API-117 (Audit 2 API-01), API-016 (Audit 2 API-02), API-026, API-027 (Audit 2 API-03), API-028, API-030 (Audit 2 API-04), API-032, API-117 (Audit 2 API-05), API-036, API-147 (Audit 2 API-06), API-040, API-134, API-135 (Audit 2 API-07), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09), API-051, API-052, API-053, API-056 (Audit 2 API-10), API-058, API-059, API-060, API-061 (Audit 2 API-11), RELAY-001, RELAY-002, RELAY-004, RELAY-018, RELAY-037 (Audit 2 API-12), PROV-025 (Audit 2 I-01), PROV-005, PROV-048 (Audit 2 I-02), PROV-013, PROV-037 (Audit 2 I-03), PROV-018, PROV-038 (Audit 2 I-04), PROV-031, PROV-040 (Audit 2 I-05), PROV-015, PROV-029, PROV-031 (Audit 2 I-06)). Audit 2: use the relay (GAC-155) for PackPartner and keep the command schemas and correlations.

#### CHG-B22 Replace the mock Collectibles API client by an HTTP client that matches the API routes

- Status: Later (the Collectibles API is not deployed; the contract is already aligned, see CHG-E1-3 and CHG-E2-13)
- Target: STACK-5X (5.5 client, 5.6 data service and hooks)
- Rules: HITS-001, HITS-006, HITS-017, DEX-001 to DEX-004, DEX-010, LEAD-007, LEAD-008
- Priority: P1
- Current behaviour: `S/services/data/collectibles-data-services-init.ts:29-47` injects `MockCollectiblesApiClient` and `MockCollectiblesSocialApiClient`. The mocks replay a devnet capture and return empty lists on mainnet. `CollectiblesApiClient.ts` is an interface only.
- Required behaviour: real data for "Greatest hits" and for every indexed read.
- Where to change: `services/clients/CollectiblesApiClient.ts` (add `createCollectiblesApiClient`), `collectibles-data-services-init.ts`.
- How: map the methods to the routes: `getPacks` to `GET /v1/packs`; `getPackTypeStats` to `GET /v1/pack-types/{packType}/stats`; `getCardStats` to `GET /v1/cards/{cardId}/stats`; `getWalletHistory` to `GET /v1/wallets/{address}/packs`; `getPokedex` to `GET /v1/wallets/pokedex?addresses=a,b&generation=n` (Mobile holds `accounts[{ namespace, address }]`, at most 32); `getWalletSummary` to `GET /v1/wallets/stats?addresses=`. Send the MetaMask bearer token; handle 429 with `Retry-After`. Fix the type drift: `IndexedPayment.amountUsd` and `WalletSummary.spentUsd` are never null in the API, `IndexedCard.pokedexEntryIds` is missing in Mobile, monetary strings are USDC base units. Validate responses at the boundary as the Pack Partner client does. Keep the mock for tests. Extend `CollectiblesDataServices.integration.test.ts` with mocked HTTP.
- Depends on: API deployment and the token source (API chapter); CHG-B20.
- Audit: `audits/audit-B-discovery-social.md`
- Audit 2: M-04 (Audit 2 rules API-010, API-111, API-117 (Audit 2 API-01), API-016 (Audit 2 API-02), API-026, API-027 (Audit 2 API-03), API-028, API-030 (Audit 2 API-04), API-032, API-117 (Audit 2 API-05), API-036, API-147 (Audit 2 API-06), API-040, API-134, API-135 (Audit 2 API-07), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09), API-051, API-052, API-053, API-056 (Audit 2 API-10), API-058, API-059, API-060, API-061 (Audit 2 API-11), RELAY-001, RELAY-002, RELAY-004, RELAY-018, RELAY-037 (Audit 2 API-12), PROV-025 (Audit 2 I-01), PROV-005, PROV-048 (Audit 2 I-02), PROV-013, PROV-037 (Audit 2 I-03), PROV-018, PROV-038 (Audit 2 I-04), PROV-031, PROV-040 (Audit 2 I-05), PROV-015, PROV-029, PROV-031 (Audit 2 I-06))

#### CHG-D1-21 Give Mobile a real transport for the Collectibles API

- Status: Later (the Collectibles API is not deployed; the contract is already aligned, see CHG-E1-3 and CHG-E2-13)
- Target: STACK-5X branch (steps 5.5 and 5.6)
- Rules: HIST-001, HIST-003, HIST-012, HIST-015, HIST-019
- Priority: P1
- Current behaviour: `CollectiblesApiClient` is an interface (`C/services/clients/CollectiblesApiClient.ts:165-200`); Engine injects `new MockCollectiblesApiClient()` (`C/services/data/collectibles-data-services-init.ts:35`), which replays a devnet capture and returns empty lists on mainnet.
- Required behaviour: the history of the pack recipient, from the indexed API.
- Where to change: new HTTP implementation of `CollectiblesApiClient`, `collectibles-data-services-init.ts`.
- How: map `getWalletHistory` to `GET /v1/wallets/{address}/packs` with `status`, `category`, `packType`, `rarity`, `since`, `cursor`, `limit` (1 to 100, default 50); `getWalletSummary` to `GET /v1/wallets/stats?addresses=` (up to 32 addresses); add `getWalletStats` for `GET /v1/wallets/{address}/stats` (`buybackCount`, `buybackAmounts`). Send the MetaMask bearer token. Align the types with the contract: `amountUsd` and `spentUsd` are never null in the API (`src/domains/packs/pack.schema.ts:63-65`, `src/api/wallets/dto/wallets.dto.ts:112-114`), `card.pokedexEntryIds` and `opening.giftTransactionId` are missing on Mobile. Validate responses at the boundary and add integration tests like `CollectiblesDataServices.integration.test.ts`.
- Depends on: deployment and authentication of the API (chapter E).
- Audit: `audits/audit-D1-portfolio-collection-history.md`
- Audit 2: M-04 (Audit 2 rules API-010, API-111, API-117 (Audit 2 API-01), API-016 (Audit 2 API-02), API-026, API-027 (Audit 2 API-03), API-028, API-030 (Audit 2 API-04), API-032, API-117 (Audit 2 API-05), API-036, API-147 (Audit 2 API-06), API-040, API-134, API-135 (Audit 2 API-07), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09), API-051, API-052, API-053, API-056 (Audit 2 API-10), API-058, API-059, API-060, API-061 (Audit 2 API-11), RELAY-001, RELAY-002, RELAY-004, RELAY-018, RELAY-037 (Audit 2 API-12), PROV-025 (Audit 2 I-01), PROV-005, PROV-048 (Audit 2 I-02), PROV-013, PROV-037 (Audit 2 I-03), PROV-018, PROV-038 (Audit 2 I-04), PROV-031, PROV-040 (Audit 2 I-05), PROV-015, PROV-029, PROV-031 (Audit 2 I-06))

#### CHG-E1-2 Implement the HTTP Collectibles API client in Mobile with MetaMask bearer authentication

- Status: Later (the Collectibles API is not deployed; the contract is already aligned, see CHG-E1-3 and CHG-E2-13)
- Target: STACK-5X branch (step 5.5 Collectibles API client and step 5.6 data service), REST
- Rules: API-003, API-005, API-006 to API-062 (every MOCKED row), DATA-002
- Priority: P1
- Current behaviour: `CollectiblesApiClient` is an interface (MOB:services/clients/CollectiblesApiClient.ts:165-200); Engine injects `new MockCollectiblesApiClient()` (MOB:services/data/collectibles-data-services-init.ts:33-36). No request reaches the API and no token is obtained.
- Required behaviour: every product route needs `Authorization: Bearer <access token>` from `AuthenticationController:getBearerToken`; errors are `{statusCode, message}` with 400, 401, 404, 429 plus `Retry-After`, 503; money is integer strings in six-decimal base units.
- Where to change: new `services/clients/HttpCollectiblesApiClient.ts` next to the mock; `services/data/collectibles-data-services-init.ts` to pick it (mock kept behind the P0 switch); a messenger for the data service that is allowed to call `AuthenticationController:getBearerToken` (same pattern as `app/core/Engine/messengers/rewards-money-data-service-messenger.ts:28`); environment constants for the API base URL per OIDC stage (dev, uat, prod).
- How: one method per interface method, mapping: `getPackTypes` to `GET /v1/pack-types`, `getPackTypeStats` to `GET /v1/pack-types/{packType}/stats`, `getCardStats` to `GET /v1/cards/{cardId}/stats`, `getPacks` to `GET /v1/packs`, `getWalletHistory` to `GET /v1/wallets/{address}/packs`, `getPokedex` to `GET /v1/wallets/pokedex?addresses=` (comma-separated, 1 to 32), `getWalletSummary` to `GET /v1/wallets/stats?addresses=`. Validate responses with superstruct as `PackPartnerApiClient` does. Map 401 to one silent token refresh then an authentication error, 429 and 503 to a retryable rate-limit error that honours `Retry-After`, 400 to a programming error, 404 on `getPack` to "not indexed yet". Tests: unit tests of the client with a mocked `fetch` (paths, query serialisation, header, each status), and extend `CollectiblesDataServices.integration.test.ts`.
- Depends on: CHG-E1-1 (final paths), CHG-E1-3, Identity confirmation of issuer and client ID (API:README.md:119).
- Verification: the defect was re-read in the code by a second pass after the audit.
- Audit: `audits/audit-E1-api-relay.md`
- Audit 2: M-04 (Audit 2 rules API-010, API-111, API-117 (Audit 2 API-01), API-016 (Audit 2 API-02), API-026, API-027 (Audit 2 API-03), API-028, API-030 (Audit 2 API-04), API-032, API-117 (Audit 2 API-05), API-036, API-147 (Audit 2 API-06), API-040, API-134, API-135 (Audit 2 API-07), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09), API-051, API-052, API-053, API-056 (Audit 2 API-10), API-058, API-059, API-060, API-061 (Audit 2 API-11), RELAY-001, RELAY-002, RELAY-004, RELAY-018, RELAY-037 (Audit 2 API-12), PROV-025 (Audit 2 I-01), PROV-005, PROV-048 (Audit 2 I-02), PROV-013, PROV-037 (Audit 2 I-03), PROV-018, PROV-038 (Audit 2 I-04), PROV-031, PROV-040 (Audit 2 I-05), PROV-015, PROV-029, PROV-031 (Audit 2 I-06)). Audit 2 precision: concrete HTTP transport behind the existing interface, with authentication, runtime parsing of responses, cancellation of reads, typed errors and a base URL per environment; DTO to domain mapping only at the client boundary, never ranking or Pokédex computed in the screens; inject through Engine and the DataService. The mock is a devnet snapshot with an empty mainnet catalogue, neither a backend nor proof of mainnet coverage.
- Acceptance: same scenarios as CHG-E2-14.

#### CHG-E2-14 Write the real Collectibles API client and choose how mocks are injected

- Status: Later (the Collectibles API is not deployed; the contract is already aligned, see CHG-E1-3 and CHG-E2-13)
- Target: STACK-5X steps 5.5 and 5.6
- Rules: DATA-001, DATA-002, ADR-016, ADR-017, ADR-023, ADR-036
- Priority: P1 (P0 allows mocks; needed before the mock can be removed)
- Current behaviour: `SC/CollectiblesApiClient.ts` is only an interface; the single implementation is `MockCollectiblesApiClient`, injected unconditionally (`SD/collectibles-data-services-init.ts:35`).
- Required behaviour: Mobile reads the Collectibles API through the data service; in P0 it is mocked; the mock is replaced by the real endpoints without touching hooks or screens.
- Where to change: new `SC/HttpCollectiblesApiClient.ts`; `SD/collectibles-data-services-init.ts`; `PP/constants/environment.ts` or a new `C/constants/collectiblesApi.ts` for the host.
- How: implement the seven methods against `GET /v1/pack-types`, `GET /v1/pack-types/{packType}/stats`, `GET /v1/cards/{cardId}/stats`, `GET /v1/packs`, `GET /v1/wallets/{address}/packs`, `GET or POST /v1/wallets/pokedex`, `GET /v1/wallets/stats`, with response validation (superstruct, like `SC/PackPartnerApiClient.utils.ts`), a timeout, and an error type. Select the implementation at init from build configuration, not from a runtime flag. Integration tests with mocked HTTP in `SD/CollectiblesDataServices.integration.test.ts`.
- Depends on: CHG-E2-13; API authentication and host (API-005).
- Verification: the defect was re-read in the code by a second pass after the audit.
- Audit: `audits/audit-E2-provider-data-flag.md`
- Audit 2: M-04 (Audit 2 rules API-010, API-111, API-117 (Audit 2 API-01), API-016 (Audit 2 API-02), API-026, API-027 (Audit 2 API-03), API-028, API-030 (Audit 2 API-04), API-032, API-117 (Audit 2 API-05), API-036, API-147 (Audit 2 API-06), API-040, API-134, API-135 (Audit 2 API-07), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09), API-051, API-052, API-053, API-056 (Audit 2 API-10), API-058, API-059, API-060, API-061 (Audit 2 API-11), RELAY-001, RELAY-002, RELAY-004, RELAY-018, RELAY-037 (Audit 2 API-12), PROV-025 (Audit 2 I-01), PROV-005, PROV-048 (Audit 2 I-02), PROV-013, PROV-037 (Audit 2 I-03), PROV-018, PROV-038 (Audit 2 I-04), PROV-031, PROV-040 (Audit 2 I-05), PROV-015, PROV-029, PROV-031 (Audit 2 I-06))
- Acceptance: changing the injection replaces the source with no mock mode in any screen; mainnet does not return an artificially empty catalogue; 401, timeout, malformed payload and abort are distinct errors; a Social outage blocks neither the holdings read nor a PackPartner command; logs carry no secret or sensitive payload; a request of a previous account never replaces the new one.

#### CHG-B36 Redefine the social cue on buyers when Social returns

- Status: Later (Social is out of v1; to do when MetaMask Social ships)
- Target: STACK-5X (5.7, `PackSocialContext`) and REST (`PackSocialSummary`)
- Rules: SOC-006, SOC-007, SOC-008, SOC-012
- Priority: P2
- Current behaviour: the cue names followed profiles who opened the pack, else the top buyer, with the copy "Opened by {{name}} and friends", up to three tappable avatars (`R/components/CollectiblesDiscovery/PackSocialSummary.tsx:36-40,64-121`).
- Required behaviour: one followed person who bought the pack at least once, or the top buyer, shown as "[name] + [x] others" with that person's avatar; MetaMask users only; not tappable.
- Where to change: the context type, the summary component, the strings.
- How: `PackSocialContext { buyer: profile | null, otherBuyers: number }`; one avatar; no `Pressable`; string "{{name}} + {{count}} others".
- Depends on: GAC-69 and decision SOC-008.
- Audit: `audits/audit-B-discovery-social.md`

#### CHG-C1-14 Activate the purchase workflow in Engine inside the stack

- Status: Done (2026-12-02, MetaMask Mobile commit `b7a14b8c662`, branch 0xEdouardEth/collectibles-5.9-engine-activation, not pushed; cherry-pick of the activation commit of PR 40984; 6 of 7 suites pass, `Engine.test.ts` does not load locally because `@metamask/mfa-recovery-controller` is missing from node_modules)
- Target: STACK-5X branch (new step after 5.3, or moved from REST)
- Rules: BUY-034, BUY-035, ERR-008, ERR-010, ERR-012, ERR-014
- Priority: P0
- Current behaviour: the stack's Engine initializer builds the controller without `persist` and without `packPartner` (S: `app/core/Engine/controllers/collectibles-controller/index.ts:13-18`); all commands throw `CONFIGURATION_ERROR`; the journal is not persisted; unlock recovery is not subscribed; the messenger delegates nothing (S: messenger `index.ts:19-28`). The files that make it work exist only in REST: `app/store/persistConfig/collectiblesPersistence.ts`, `C/providers/pack-partner/services/solanaTransaction.ts`, the delegation in the messenger (R: :31-38) and the init wiring (R: init :16-22).
- Required behaviour: pending operations are persisted per provider and Solana account, reconciliation resumes after a restart, and a purchase can run.
- Where to change: extract those four pieces, with their tests and the `persistConfig` and migration changes listed by `git diff --stat origin/main...HEAD -- app/core/Engine app/store app/core/EngineService`, into a numbered step of the stack.
- How: keep the order: persistence writer and tests, memo decoder and tests, messenger delegation (`SnapController:handleRequest`, `PackPartnerDataService:invalidateQueries`, `KeyringController:unlock`), then the init change. Until this lands, no screen on main may call the commands.
- Depends on: Snap release that contains `signPackPartnerBuy` (on Snap origin/main).
- Verification: the defect was re-read in the code by a second pass after the audit.
- Audit: `audits/audit-C1-buy-fund-errors.md`

#### CHG-E2-1 Activate the Collectibles controller workflow in Engine

- Status: Done (2026-12-02, MetaMask Mobile commit `b7a14b8c662`, branch 0xEdouardEth/collectibles-5.9-engine-activation, not pushed; cherry-pick of the activation commit of PR 40984; 6 of 7 suites pass, `Engine.test.ts` does not load locally because `@metamask/mfa-recovery-controller` is missing from node_modules)
- Target: STACK-5X (new step after 5.8; the code exists in REST and on the remote branch `0xEdouardEth/collectibles-6-engine-activation`)
- Rules: PROV-001, PROV-007, PROV-008, PROV-011, PROV-013, PROV-018, PROV-020
- Priority: P0 (GAC-29 is sprint 2, money correctness)
- Current behaviour: on the stack, `app/core/Engine/controllers/collectibles-controller/index.ts:13-18` builds `new CollectiblesController({ messenger, state })`. Without `persist` and `packPartner`, `C/controllers/CollectiblesController.ts:234-238` makes every command throw `CONFIGURATION_ERROR`, the persistence metadata is `false` (258-293), the unlock subscription is skipped (351-355), and `app/core/Engine/messengers/collectibles-controller-messenger/index.ts` delegates nothing, so the controller could not call the Snap or the data service anyway.
- Required behaviour: the controller instantiates a working provider; pending operations are persisted per provider, network and Solana account before any broadcast; reconciliation resumes after a restart; a paid operation is never dropped.
- Where to change: `app/core/Engine/controllers/collectibles-controller/index.ts`, `app/core/Engine/messengers/collectibles-controller-messenger/index.ts`, `app/core/Engine/Engine.ts` (`resetState`, `destroyEngineInstance`), `app/core/EngineService/EngineService.ts`, `app/store/persistConfig/index.ts`, new `app/store/persistConfig/collectiblesPersistence.ts`, new `PP/services/solanaTransaction.ts`.
- How: port the REST versions of those files as they are. (1) Init passes `persist: persistCollectiblesNow` and `packPartner: { api: createPackPartnerApi(), getBlockhashForMemo: getPackPartnerBlockhash }`. (2) The messenger delegates actions `SnapController:handleRequest` and `PackPartnerDataService:invalidateQueries` and event `KeyringController:unlock`. (3) `EngineService` routes `CollectiblesController` writes to `scheduleCollectiblesWrite` and skips them while `isJournalQuarantined`. (4) `persistConfig/index.ts` reads, writes and removes `persist:CollectiblesController` through the journal helpers with the backup file. (5) `Engine.resetState` calls `CollectiblesController.clearStateAndPersist()` and the three `clearCache()` before the other controllers, and `destroyEngineInstance` resets before destroying services. Migration `166` (rename of `GachaController`) is only needed for development installs; decide whether to ship it. Tests: bring `CollectiblesController.workflow.test.ts` restart cases, `collectiblesPersistence.test.ts`, `persistConfig.test.ts` Collectibles round trip, and the Engine reset ordering test, at unit and integration layers.
- Depends on: a published Solana Snap that has `signPackPartnerBuy` and `signPackPartnerBuyback` (otherwise `SNAP_UNSUPPORTED`), CHG-E2-4 for a reachable partner host.
- Verification: the defect was re-read in the code by a second pass after the audit.
- Audit: `audits/audit-E2-provider-data-flag.md`

#### CHG-E2-13 Align the units of the pack catalogue contract between Mobile and the API

- Status: Done (2026-12-02, collectibles-rest, commit 754be581791; belongs to stack steps 5.5 and 5.6: `getPackTypes` returns the API wire format in base units, converted once in `CollectiblesApiDataService` by `toPackCatalogue`; `CatalogueCategory.sortOrder`; `amountUsd` and `spentUsd` non-null base units; `pokedexEntryIds`, `giftTransactionId`; `usdFromBaseUnits`; mock client rewritten in the wire format with the API tie-breaks; `tsc` clean in scope, 1,310 tests pass)
- Target: STACK-5X step 5.5 (`SC/CollectiblesApiClient.ts`, `SC/MockCollectiblesApiClient.ts`); API (decision on the wire format)
- Rules: DATA-019, DATA-020, ADR-016
- Priority: P0 before a real client is written (a wrong unit is a money defect)
- Current behaviour: Mobile `CataloguePack extends CollectiblesPack` (`SC/CollectiblesApiClient.ts:99-114`), so `price` is a whole-USD number, `maxValue` a number, `tierRanges[rarity].start/end` numbers, `expectedValue` a number; the mock returns `price: 25`, `maxValue: 500` (`SC/MockCollectiblesApiClient.ts:41-53`). The API schema returns `price`, `maxValue`, `expectedValue` and the tier bounds as USDC base-unit strings, for example "25500000" for 25.5 USDC (API `src/domains/packs/catalogue-details.schema.ts:16-59`).
- Required behaviour: one documented unit per field; pack prices in USD; amounts never floating point where money moves.
- Where to change: `SC/CollectiblesApiClient.ts` (type `CataloguePack`), `SC/MockCollectiblesApiClient.ts`, the consumers of `useCollectiblesPackTypes` (REST: `OverviewTab.tsx`, `PacksTab.tsx`, `CollectiblesSection.tsx`), or the API DTO.
- How: define `CataloguePack` as its own interface that mirrors the API schema exactly (strings for base units, `volumeUsd: string | null`), and convert to display values in one mapper next to the hook. Make the mock return the same strings. Add a contract test that parses a sample of `contracts/openapi.json` `CataloguePack` with the Mobile type guard.
- Depends on: API owner confirmation that base-unit strings are the final format (API-005).
- Audit: `audits/audit-E2-provider-data-flag.md`
- Audit 2: M-04 (Audit 2 rules API-010, API-111, API-117 (Audit 2 API-01), API-016 (Audit 2 API-02), API-026, API-027 (Audit 2 API-03), API-028, API-030 (Audit 2 API-04), API-032, API-117 (Audit 2 API-05), API-036, API-147 (Audit 2 API-06), API-040, API-134, API-135 (Audit 2 API-07), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09), API-051, API-052, API-053, API-056 (Audit 2 API-10), API-058, API-059, API-060, API-061 (Audit 2 API-11), RELAY-001, RELAY-002, RELAY-004, RELAY-018, RELAY-037 (Audit 2 API-12), PROV-025 (Audit 2 I-01), PROV-005, PROV-048 (Audit 2 I-02), PROV-013, PROV-037 (Audit 2 I-03), PROV-018, PROV-038 (Audit 2 I-04), PROV-031, PROV-040 (Audit 2 I-05), PROV-015, PROV-029, PROV-031 (Audit 2 I-06))

#### CHG-D2-3 Take the buyback window from one authoritative source

- Status: Done (2026-12-02, collectibles-rest, commit 754be581791: PackPartner `buybackExpiresAt` is parsed in stack step 5.1 and carried as `expiresAt` on the offer; decision 2 of 2026-12-02. The parsing belongs to step 5.1 and must move there)
- Target: STACK-5X branch 5.1 (data service, card mapping) and 5.2 (provider); REST; API
- Rules: BB-009, BB-010, BB-011, BB-014, BB-016, BB-021, BB-025, CARD-012
- Priority: Decision first (BB-010, owner Edouard Bougon), then P0 because the Collection pill is sprint 2
- Current behaviour: the window is `acquiredAt + 72 h` on the device clock. `acquiredAt` is the partner field `lastTransferredAt` for inventory cards (`C/providers/pack-partner/utils/cards.ts:391`), so any transfer into a wallet restarts it, and it is the device time at which the opening result was registered for reveal results (`cards.ts:224`). It is used to mark a card "unavailable" without asking the partner (`C/services/data/PackPartnerDataService.ts:471-480`). The partner answer `buyback/available` is modelled as `{available, amount}` only (`C/providers/pack-partner/schemas/packPartner.ts:284-288`). The pending Collection PR computes its countdown from the same `acquiredAt` (pr-40550 `utils/collection.ts:29`).
- Required behaviour: the card can be sold back while now is before opening time plus 72 hours; the expiry shown to the user must be the one the partner applies. The countdown, the pill and the buyback area all use that single expiry.
- Where to change: `C/providers/pack-partner/schemas/packPartner.ts` (`PpBuybackAvailableStruct`), `C/services/clients/PackPartnerApiClient.ts` (`BuybackAvailability`, `toBuybackAvailability`), `C/providers/pack-partner/types/packPartner.ts` (`PackPartnerBuyback`), `C/providers/pack-partner/utils/cards.ts` (`isInBuybackWindow`, `buybackFromAvailability`), `C/services/data/PackPartnerDataService.ts` (`#mapOwnedCards`).
- How: (1) ask Collector Crypt whether `buyback/available` (or the cards API) can return the expiry or the opening time of the offer; (2) add `expiresAt?: number` (epoch ms) to `PackPartnerBuyback` and fill it from the partner field; (3) if the partner cannot provide it, use the indexed opening time: `GET /v1/cards/{cardId}/stats` returns `lastOpening.openedAt` (`src/api/packs/packs.controller.ts:58-66`), expiry = openedAt + 72 h, and say in the API documentation that this is the on-chain delivery time (`src/domains/indexing/pack-stage.utils.ts:317`); (4) stop using `lastTransferredAt` as the window start and stop marking cards "unavailable" on the client clock alone: when no authoritative time is known, ask the partner. Tests: `cards.test.ts` and `PackPartnerDataService.test.ts` cases for a received card, an unknown time and a device clock ahead of real time.
- Depends on: product and partner decision BB-010; BB-014 (may a receiver sell back)
- Audit: `audits/audit-D2-cards-buyback-transfer.md`
- Audit 2: M-09 (Audit 2 rules COLL-013, PORT-005, COLL-023, COLL-024, COLL-038 (Audit 2 COLL-01), PORT-004, PORT-007, PORT-013, PORT-021, COLL-006, COLL-032 (Audit 2 COLL-02), PORT-019, PORT-020, COLL-028, COLL-029 (Audit 2 COLL-03), PORT-011, PORT-012, PORT-009 (Audit 2 COLL-04), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06))

#### CHG-E2-7 Align the maximum number of packs per purchase

- Status: Done (2026-12-02, collectibles-rest, commit 754be581791 for the Mobile constant `MAX_MULTIPACK_COUNT = 20` in client, provider and POC sheet, `mockMaxPackQuantity` follows it, presets 1, 5, 10; API, uncommitted, for the relay schema `count` 1 to 20; the Mobile constant belongs to stack step 5.1 and must move there). Not done: the separation between the purchase cap and the bulk-sale cap that Audit 2 asks for (`sellCards` still reuses the same constant, so the bulk-sale cap rose to 20 as a side effect; see CHG-C2-16)
- Target: STACK-5X step 5.2 (`MAX_MULTIPACK_COUNT`), MAIN (`mockMaxPackQuantity`), MAIN (PR 41019, merged into main on 2026-12-02)
- Rules: PROV-022 (validation), API-088 (owned by another auditor, cited for the number), DATA-002
- Priority: Decision first (the number), then P0
- Current behaviour: `PP/constants/packPartner.ts:53` sets `MAX_MULTIPACK_COUNT = 5`; `generatePack` (`PP/PackPartnerProvider.ts:245-248`) and `generatePacks` (`SC/PackPartnerApiClient.ts:510-519`) reject more with `INVALID_RESPONSE`; the same constant caps a bulk sale (409). MAIN's sheet uses `mockMaxPackQuantity = 10` (`C/mocks/buySheet.ts:7`) and PR 41019 sets 20.
- Required behaviour: Jira states "Max = 20" per purchase (GAC-77 comment of 2026-12-01); whether the partner enforces a limit is unknown.
- Where to change: `PP/constants/packPartner.ts`, `C/views/BuySheetView.tsx`, `C/mocks/buySheet.ts`.
- How: confirm the partner limit of `/generateYoloPacks`. Set one exported constant for purchases (20 if confirmed) and a separate constant for bulk sales (today both share 5). The buy sheet imports the provider constant instead of a mock. Check that 20 payments still fit the concurrency model (4 payment workers, 4 opening lanes, `PP/PackPartnerProvider.ts:339-344`) and the 45 s opening budget. Update the provider and client range tests.
- Depends on: partner answer on its batch limit; product confirmation of 20.
- Audit: `audits/audit-E2-provider-data-flag.md`
- Audit 2: M-05, A-01 (Audit 2 rules BUY-001, BUY-002 (Audit 2 BUY-01), BUY-015, AUTO-002, SKIP-013, FUND-011, ERR-001 (Audit 2 BUY-02), BUY-016, BUY-017, BUY-018, BUY-020, BUY-021, BUY-022 (Audit 2 BUY-03), FEE-001, FEE-002, BUY-035 (Audit 2 BUY-04), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), ERR-001, ERR-015 (Audit 2 BUY-10), RELAY-001, RELAY-002, RELAY-004, RELAY-018, RELAY-037 (Audit 2 API-12))

#### CHG-E3-9 Align the multi-pack limit across mobile, relay and specification

- Status: Done (2026-12-02, collectibles-rest, commit 754be581791 for the Mobile constant `MAX_MULTIPACK_COUNT = 20` in client, provider and POC sheet, `mockMaxPackQuantity` follows it, presets 1, 5, 10; API, uncommitted, for the relay schema `count` 1 to 20; the Mobile constant belongs to stack step 5.1 and must move there). Not done: the separation between the purchase cap and the bulk-sale cap that Audit 2 asks for (`sellCards` still reuses the same constant, so the bulk-sale cap rose to 20 as a side effect; see CHG-C2-16)
- Target: STACK-5X (step 5.2), REST, API
- Rules: SNAP-019 (and the BUY rules that own the limit)
- Priority: Decision first
- Current behaviour: `MAX_MULTIPACK_COUNT = 5` (`providers/pack-partner/constants/packPartner.ts:53`), enforced in `generatePack` (`PackPartnerProvider.ts:245-254`) and for batch sales (`:409`); relay `count: z.number().int().min(1).max(5)` (`partner-request.schema.ts:83`). GAC-77 comment of 2026-12-01: 20 packs per purchase.
- Required behaviour: one limit, the one of the ticket (20) unless the partner endpoint caps lower.
- Where to change: the mobile constant, the relay schema and `contracts/openapi.json`.
- How: confirm the partner's maximum for `generateYoloPacks`; set both constants to it; with 20 packs the app issues 20 silent Snap signatures, 4 at a time, so re-check the Snap's RPC budget (3 calls per signature when sponsored, 4 when the user pays) and the blockhash lifetime of the last transactions in the queue.
- Depends on: chapter C owner of the purchase limit
- Audit: `audits/audit-E3-snap.md`
- Audit 2: M-05, A-01 (Audit 2 rules BUY-001, BUY-002 (Audit 2 BUY-01), BUY-015, AUTO-002, SKIP-013, FUND-011, ERR-001 (Audit 2 BUY-02), BUY-016, BUY-017, BUY-018, BUY-020, BUY-021, BUY-022 (Audit 2 BUY-03), FEE-001, FEE-002, BUY-035 (Audit 2 BUY-04), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), ERR-001, ERR-015 (Audit 2 BUY-10), RELAY-001, RELAY-002, RELAY-004, RELAY-018, RELAY-037 (Audit 2 API-12))

#### CHG-E1-3 Make the mobile contract types match OpenAPI units and nullability

- Status: Done (2026-12-02, collectibles-rest, commit 754be581791; belongs to stack steps 5.5 and 5.6: `getPackTypes` returns the API wire format in base units, converted once in `CollectiblesApiDataService` by `toPackCatalogue`; `CatalogueCategory.sortOrder`; `amountUsd` and `spentUsd` non-null base units; `pokedexEntryIds`, `giftTransactionId`; `usdFromBaseUnits`; mock client rewritten in the wire format with the API tie-breaks; `tsc` clean in scope, 1,310 tests pass)
- Target: STACK-5X branch (step 5.5), REST
- Rules: API-005, API-014, API-041, DATA-019
- Priority: P1 (do it before more screens bind to the mock)
- Current behaviour: `CataloguePack extends CollectiblesPack` (MOB:services/clients/CollectiblesApiClient.ts:99), so `price`, `maxValue`, `tierRanges` and `expectedValue` are numbers in whole USD as in the partner payload (MOB:providers/pack-partner/types/packPartner.ts:37-53); the mock returns `price: 25`, `maxValue: 500`, `expectedValue: 27.59...` (MOB:services/clients/MockCollectiblesApiClient.ts:32-56). `amountUsd` and `spentUsd` are `string | null`.
- Required behaviour: `GET /v1/pack-types` returns `price`, `priceAmount`, `maxValue`, `expectedValue`, `tierRanges.<rarity>.start` and `.end` as integer strings in base units ("25000000" for 25 USD); `amountUsd`, `spentUsd` are never null; `volumeUsd` is the only nullable amount.
- Where to change: `services/clients/CollectiblesApiClient.ts` (stop extending the partner pack type, declare a wire type), `MockCollectiblesApiClient.ts` (fixtures in wire units), and one mapper from the wire type to the display model used by screens.
- How: declare `CataloguePackWire` with string amounts; add `toDisplayPack(wire)` that converts with BigNumber `shiftedBy(-6)`; change the mock fixtures to strings; add `giftTransactionId?` to `opening` and `pokedexEntryIds?` to `IndexedCard`; make `amountUsd` and `spentUsd` non-nullable. Tests: update `CollectiblesApiClient.test.ts`, add a fixture test that parses a real response captured from the API OpenCollection.
- Depends on: nothing
- Audit: `audits/audit-E1-api-relay.md`
- Audit 2: M-04 (Audit 2 rules API-010, API-111, API-117 (Audit 2 API-01), API-016 (Audit 2 API-02), API-026, API-027 (Audit 2 API-03), API-028, API-030 (Audit 2 API-04), API-032, API-117 (Audit 2 API-05), API-036, API-147 (Audit 2 API-06), API-040, API-134, API-135 (Audit 2 API-07), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09), API-051, API-052, API-053, API-056 (Audit 2 API-10), API-058, API-059, API-060, API-061 (Audit 2 API-11), RELAY-001, RELAY-002, RELAY-004, RELAY-018, RELAY-037 (Audit 2 API-12), PROV-025 (Audit 2 I-01), PROV-005, PROV-048 (Audit 2 I-02), PROV-013, PROV-037 (Audit 2 I-03), PROV-018, PROV-038 (Audit 2 I-04), PROV-031, PROV-040 (Audit 2 I-05), PROV-015, PROV-029, PROV-031 (Audit 2 I-06))

---

## MetaMask Mobile: the proof of concept (collectibles-rest)

### Index

| Entry     | Status      | Priority       | Change                                                                                                         | Rules                                                        |
| --------- | ----------- | -------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| CHG-A1-13 | To do       | P0             | Replace the POC shell by the four-tab shell                                                                    | NAV-014, NAV-015, NAV-016, NAV-017, NAV-018, NAV-019, NAV-0… |
| CHG-A1-14 | To do       | P0             | Rebuild the REST Home section on the GAC-67 and GAC-113 tile                                                   | HOME-003, HOME-005, HOME-006, HOME-009, HOME-010, HOME-011,… |
| CHG-A1-15 | To do       | P0             | Remove social elements from the v1 Popular tab                                                                 | FND-049, POP-002, POP-025                                    |
| CHG-A2-21 | To do       | P0             | Rebuild the REST Packs screen on the shell shipped on main                                                     | PACK-002, PACK-003, PACK-014, PACK-024, PACK-044             |
| CHG-A2-22 | To do       | P0             | Show the partner pack name                                                                                     | PACK-018, PDET-006                                           |
| CHG-A2-23 | To do       | P0             | Add the popularity flame to the REST tile                                                                      | PACK-017                                                     |
| CHG-A2-26 | To do       | P0             | Fall back to "All" when the selected category disappears                                                       | PACK-028                                                     |
| CHG-A2-27 | To do       | P0             | Show a neutral placeholder when pack art fails                                                                 | PACK-025, PDET-035 (FND-034)                                 |
| CHG-B2    | To do       | P0             | Show the latest 20 pulls in the POC row                                                                        | LIVE-006                                                     |
| CHG-B3    | To do       | P0             | Replace the POC discovery tile by the Jira Card List Item                                                      | LIVE-014, LIVE-017, LIVE-020, LIVE-022, LIVE-027, HITS-010,… |
| CHG-B4    | To do       | P0             | Use skeleton tiles for the loading, failure and empty states of the two POC rows                               | LIVE-023, LIVE-024, HITS-013, HITS-014, HITS-015             |
| CHG-B6    | To do       | P0             | Remove the social cue, "Popular with your friends" and the wheel social line from the POC                      | SOC-001, SOC-005, SOC-007, SOC-009, SOC-011                  |
| CHG-B7    | To do       | P0             | Make the reveal Share icon inactive and remove the post-to-Social entry points                                 | SOC-038, SOC-039, SOC-041 (and SOC-044 to SOC-046, out of v… |
| CHG-B8    | To do       | P0             | Remove the Packs tab search field and make the Collection search filter by card name                           | SRCH-001, SRCH-011, SRCH-012                                 |
| CHG-B9    | To do       | P0             | Remove the Pokédex icon from the Collection header                                                             | DEX-009                                                      |
| CHG-C1-4  | To do       | P0             | Keep the user on the sheet until the payment is submitted                                                      | ERR-001, ERR-003, ERR-004, BUY-032, BUY-033                  |
| CHG-C1-18 | To do       | P0             | Let an interrupted multi-pack purchase settle and let the user continue with the packs bought                  | ERR-012, ERR-015, ERR-018                                    |
| CHG-C1-20 | To do       | P0             | Retire PackPurchaseSheet in favour of the shipped Buy sheet and align the POC copy                             | BUY-001, BUY-012, BUY-018, BUY-021, BUY-022, BUY-029, BUY-0… |
| CHG-C2-1  | To do       | P0             | Replace the tap and confirmation sheet with a swipe to confirm on the revealed card (checked twice)            | RES-017, RES-018, RES-019, RES-020, RES-044                  |
| CHG-C2-2  | To do       | P0             | Remove the close icon, make Share inert at the top right and remove the Social composer from the reveal scree… | RES-002, RES-003, RES-004, SKIP-003, OPEN-001, OPEN-019, BA… |
| CHG-C2-3  | To do       | P0             | Rebuild the Card Detail Block of the revealed card as specified by GAC-78                                      | RES-005, RES-006, RES-007, RES-008, RES-009, RES-010, RES-0… |
| CHG-C2-4  | To do       | P0             | Make the system back gesture behave as "Keep card" on the revealed card                                        | RES-034                                                      |
| CHG-C2-5  | To do       | P0             | Return to the starting screen after a sale and offer "Open again" on the sold state                            | RES-045, BATCH-028                                           |
| CHG-C2-7  | To do       | P0             | Add the skeleton loading state and the "card is safe" error states                                             | RES-040, RES-041, RES-042, OPEN-015, REV-018, SKIP-010       |
| CHG-C2-8  | To do       | P0             | Keep the loader until a slow sale confirms and send an already sold card to the sold state                     | RES-021, RES-023                                             |
| CHG-C2-17 | To do       | P0             | Auto-buyback toggle in the POC: correct label, info content with the pack rate, never prefilled                | AUTO-001, AUTO-002, AUTO-003, AUTO-005                       |
| CHG-D1-2  | To do       | P0             | Keep the Collectibles row visible while loading and when the value is zero                                     | PORT-018, PORT-019                                           |
| CHG-D1-3  | To do       | P0             | Show "-" when a Collectibles value is missing or cannot be loaded                                              | PORT-020, COLL-028, COLL-032, COLL-036, LIVE-027             |
| CHG-D2-2  | To do       | P0             | Replace the tap and confirmation sheet with one swipe control (checked twice)                                  | BB-027, BB-028, BB-029, BB-030, BB-035, CARD-024             |
| CHG-D2-7  | To do       | P0             | Build the sold screen of the reveal as specified                                                               | SOLD-007, SOLD-008, SOLD-009, SOLD-010, SOLD-011, BB-041     |
| CHG-D2-9  | To do       | P0             | Use one money format for amounts received and balances                                                         | BB-005, BB-041, SOLD-008, CARD-041                           |
| CHG-D2-11 | To do       | P0             | Align buyback wording and the expired offer message                                                            | BB-001, BB-026, BB-044, MKT-003, MKT-004                     |
| CHG-E2-10 | To do       | P0             | Refresh the Home collectibles value each time Home loads                                                       | DATA-009, ADR-015                                            |
| CHG-A1-22 | To do       | Decision first | Decide the rarity colours and apply one palette                                                                | FND-016, FND-017                                             |
| CHG-A2-25 | To do       | Decision first | Use one empty and error placeholder on the Packs screen                                                        | PACK-026, PACK-055                                           |
| CHG-A2-32 | To do       | Decision first | Remove the social footer from REST pack detail                                                                 | PDET-012 (FND-049)                                           |
| CHG-B32   | To do       | Decision first | Decide the "opened" line, then use the last-opening read or remove the line                                    | SOC-013, SOC-014, SOC-015, SOC-016, SOC-017, SOC-018         |
| CHG-B33   | To do       | Decision first | Align the unified search after the decision                                                                    | SRCH-002, SRCH-004, SRCH-005, SRCH-007, SRCH-009             |
| CHG-C1-25 | To do       | Decision first | Decide what happens to paid packs that were not revealed, then align retention                                 | ERR-018, ERR-008                                             |
| CHG-C2-11 | To do       | Decision first | Hide opened but unrevealed cards from the Collection and the balances                                          | SEL-018, REV-008, RES-015                                    |
| CHG-D1-4  | To do       | Decision first | Decide how Collectibles enters the daily change, then implement it                                             | PORT-012, PORT-011                                           |
| CHG-D1-27 | To do       | Decision first | Settle the content of a history row on the POC                                                                 | HIST-004, HIST-007, HIST-008, HIST-010, HIST-011             |
| CHG-D2-21 | To do       | Decision first | Redeem and Marketplace hand-offs, and the Marketplace label                                                    | RDM-001, RDM-003, RDM-006, MKT-001, MKT-003, MKT-004         |
| CHG-A1-16 | To do       | P1             | Align the REST wheel with GAC-81                                                                               | POP-004, POP-011, POP-016, POP-021, POP-022, POP-023         |
| CHG-A1-17 | To do       | P1             | Take the pack tier from the MetaMask mapping, not from the price                                               | POP-014, FND-032, FND-012                                    |
| CHG-A1-19 | To do       | P1             | Replace "Buy pack" by "Open pack"                                                                              | FND-050                                                      |
| CHG-A1-20 | To do       | P1             | Show a neutral placeholder when pack art is missing or fails                                                   | FND-034, HOME-022                                            |
| CHG-A1-29 | To do       | P1             | Stop ending a Home purchase inside Collectibles                                                                | HOME-019                                                     |
| CHG-A2-24 | To do       | P1             | Reduce the sort sheet to the four Jira options and gate the Epic sort                                          | PACK-040, PACK-047, PACK-048, PACK-049, PACK-058 (FND-040,…  |
| CHG-A2-28 | To do       | P1             | Tidy the REST tile action and the filter controls                                                              | PACK-022, PACK-038, PACK-045, PACK-053                       |
| CHG-A2-29 | To do       | P1             | Rename the three stats of pack detail and print "-" when one is missing                                        | PDET-007, PDET-011 (PDET-010 through CHG-A2-7)               |
| CHG-A2-30 | To do       | P1             | Show the since-last-Epic rows and the "Odds by rarity" title                                                   | PDET-016, PDET-017, PDET-018, PDET-020, PDET-002             |
| CHG-A2-31 | To do       | P1             | Use the Jira Card List Item on REST pack detail                                                                | PDET-015, PDET-036                                           |
| CHG-A2-33 | To do       | P1             | Give REST pack detail the unavailable, loading and error states of GAC-88                                      | PDET-032, PDET-033, PDET-034                                 |
| CHG-A2-34 | To do       | P1             | Show "See more" after an idle delay and drop the "Show more cards" button                                      | PDET-031, PDET-025                                           |
| CHG-A2-35 | To do       | P1             | Open the right card details page from a pack detail card                                                       | PDET-028 (FND-050)                                           |
| CHG-B15   | To do       | P1             | Open the owner page when a discovery tile shows a card the user holds                                          | LIVE-021, LIVE-032, HITS-012                                 |
| CHG-B18   | To do       | P1             | Bring "Greatest hits" of the POC in line with GAC-84                                                           | HITS-002, HITS-003, HITS-009, HITS-011, EXPL-014             |
| CHG-B23   | To do       | P1             | Stop showing other users' sale status and proceeds, and show the owner on the visitor page                     | SOC-027, SOC-028, SOC-031                                    |
| CHG-C1-21 | To do       | P1             | Rename the POC repeat and visitor entries and reset the quantity to 1                                          | BUY-005, BUY-006, BUY-015, BUY-042                           |
| CHG-C2-6  | To do       | P1             | Add the keep sequence before the Collection opens                                                              | RES-027, RES-028, RES-029, RES-030, RES-038                  |
| CHG-C2-10 | To do       | P1             | Use neutral white light at the cut and keep rarity cues out of everything before the Rarity step               | OPEN-008, OPEN-013, REV-008, REV-022                         |
| CHG-C2-13 | To do       | P1             | Slash screen: add the inactivity hint, the announcements and an accessible way to open the pack                | OPEN-002, OPEN-006, OPEN-010, OPEN-017, OPEN-018, REV-027    |
| CHG-C2-14 | To do       | P1             | Build the pack selection wheel                                                                                 | SEL-001 to SEL-017, SEL-020, OPEN-011, BATCH-002             |
| CHG-C2-23 | To do       | P1             | Start the Collection value count-up from the value before the kept card                                        | RES-031, RES-047                                             |
| CHG-D1-5  | To do       | P1             | Re-read the collection each time Home is shown                                                                 | PORT-009                                                     |
| CHG-D1-17 | To do       | P1             | Align the chrome of the POC Collection with Jira                                                               | COLL-001, COLL-002, COLL-004, COLL-005, COLL-014, COLL-026,… |
| CHG-D1-18 | To do       | P1             | Search the POC collection in place, by card name only                                                          | COLL-009, COLL-010                                           |
| CHG-D1-20 | To do       | P1             | Bring the POC tile in line with the Card List Item                                                             | COLL-017, COLL-018, COLL-021, COLL-032, LIVE-014, LIVE-015   |
| CHG-D2-12 | To do       | P1             | Rebuild the Card Details page layout to GAC-90                                                                 | CARD-003, CARD-004, CARD-005, CARD-006, CARD-007, CARD-008,… |
| CHG-D2-14 | To do       | P1             | Build the buyback area of the card page to GAC-90                                                              | CARD-012, BB-005, BB-015, BB-022, BB-025                     |
| CHG-D2-15 | To do       | P1             | One sticky primary button, and the Card actions sheet with its filtering                                       | CARD-023, CARD-024, CARD-025, CARD-026, CARD-027, CARD-028,… |
| CHG-D2-17 | To do       | P1             | Loading, error, missing image and "See more" on both card pages                                                | CARD-034, CARD-036, CARD-037, CARD-038, PUB-014, PUB-017, P… |
| CHG-D2-18 | To do       | P1             | Bring the visitor page in line with GAC-85                                                                     | PUB-002, PUB-007, PUB-008, PUB-009, PUB-010, PUB-011, PUB-0… |
| CHG-D2-19 | To do       | P1             | Show "72h to accept buyback" after "Keep card"                                                                 | BB-023, BB-012                                               |
| CHG-E2-22 | To do       | P1             | Bring the REST documents back in line with the code                                                            | PROV-015, DATA-018, PROV-013                                 |
| CHG-A1-21 | To do       | P2             | Fix the onboarding copy, add the legal footer and the step transition                                          | ONB-006, ONB-009, ONB-010, ONB-014                           |
| CHG-B27   | To do       | P2             | Complete the POC leaderboard screens                                                                           | LEAD-009, LEAD-019, LEAD-022, LEAD-025, LEAD-026, LEAD-028   |
| CHG-B38   | To do       | P2             | Small presentation rules from the prototype                                                                    | EXPL-014, EXPL-015, EXPL-016                                 |
| CHG-C1-26 | To do       | P2             | Handle a balance that is no longer sufficient at confirmation                                                  | ERR-019                                                      |
| CHG-C1-27 | To do       | P2             | Update the POC documents that contradict the code or the catalogue                                             | BUY-017, ERR-002, ERR-007, FUND-012, FEE-015                 |
| CHG-C2-9  | To do       | P2             | Make "Skip" in a multi-pack purchase skip every remaining pack and open the batch summary                      | SKIP-005, SKIP-006, BATCH-001, BATCH-004                     |
| CHG-C2-12 | To do       | P2             | Reveal steps: skip a step with no value, stop parsing values from the card name, continue when an image fails… | REV-004, REV-005, REV-007, REV-012, REV-013, REV-019, REV-0… |
| CHG-C2-15 | To do       | P2             | Align the batch summary copy and actions with the catalogue                                                    | BATCH-003, BATCH-009, BATCH-015, BATCH-017, BATCH-022, BATC… |
| CHG-C2-21 | To do       | P2             | Replay: pass the back image and the pack, add the end screen, restrict the entry points                        | RPL-002, RPL-003, RPL-004, RPL-005, RPL-007                  |
| CHG-D1-19 | To do       | P2             | Rebuild the POC collection filters and sorts on the Jira model                                                 | CFS-001, CFS-004, CFS-005, CFS-007, CFS-008, CFS-011 to CFS… |
| CHG-D1-29 | To do       | P2             | Sum the collection value in integer cents                                                                      | VAL-004                                                      |
| CHG-D2-16 | To do       | P2             | Complete the sold state of the card page                                                                       | SOLD-013, SOLD-014, SOLD-015, SOLD-016, SOLD-008, CARD-035,… |
| CHG-D2-20 | To do       | P2             | Align the slab gestures with GAC-91                                                                            | SPIN-002, SPIN-005, SPIN-006, SPIN-008, SPIN-010, SPIN-014,… |
| CHG-D2-22 | To do       | P2             | Batch buyback: report how many sales failed, and reset Turbo on "Buy again"                                    | BB-031, BB-045, BB-032                                       |
| CHG-D2-27 | To do       | P2             | Block other actions during a sale on the card page, and show a missing quote as a disabled control             | BB-039, BB-008, BB-044                                       |
| CHG-D2-4  | Partly done | P0             | Add the countdown to the POC (Collection pill, buyback area, expiry while the screen is open)                  | BB-016, BB-017, BB-018, BB-019, BB-020, BB-021, BB-022, BB-… |
| CHG-B37   | Later       | Decision first | Host the collector profile and the feed in MetaMask Social when Social ships                                   | SOC-019, SOC-020, SOC-022 to SOC-026, SOC-029, SOC-032, SOC… |
| CHG-B34   | Later       | P2             | Bring the post composer to the Replit rule when Social ships                                                   | SOC-044, SOC-045, SOC-046                                    |
| CHG-B13   | Done        | P0             | Fix the unit of the spent volume on the collector profile (checked twice)                                      | LEAD-007, SOC-021                                            |
| CHG-C1-13 | Done        | P0             | Fix the recovery banner crash on pending operations (checked twice)                                            | ERR-014, ERR-018, ERR-012                                    |
| CHG-D1-16 | Done        | P0             | Restore a compiling card value on the POC (checked twice)                                                      | COLL-017, COLL-020, LIVE-027                                 |
| CHG-D2-1  | Done        | P0             | Restore the helpers the last POC commit dropped (the branch does not type-check) (checked twice)               | BB-005, BB-008, BB-015, BB-028, BB-029, CARD-010, CARD-012,… |
| CHG-D1-28 | Done        | P1             | Divide the profile Volume by 1,000,000 (checked twice)                                                         | HIST-014 (and the statistics of HIST-013)                    |
| CHG-A1-18 | Withdrawn   | Decision first | Neutralise the Epic sort wording and colours pending Legal                                                     | FND-040, FND-042                                             |
| CHG-E2-15 | Withdrawn   | Decision first | Make the Core pack lists independent of the Collectibles API                                                   | ADR-006, ADR-027, DATA-006                                   |

Entries filed under another group that also require work here:

| Entry     | Status      | Priority       | Change                                                                                       | Filed under |
| --------- | ----------- | -------------- | -------------------------------------------------------------------------------------------- | ----------- |
| CHG-A2-1  | Partly done | P0             | Add the HTTP Collectibles API client and align the catalogue contract with the API units     | STACK-5X    |
| CHG-C1-14 | Done        | P0             | Activate the purchase workflow in Engine inside the stack                                    | STACK-5X    |
| CHG-D1-9  | To do       | P0             | Apply one money format per list to tile values                                               | MAIN        |
| CHG-D1-15 | To do       | P0             | Stop counting and listing a card once its sale is complete                                   | STACK-5X    |
| CHG-D2-6  | To do       | P0             | Keep the loader until a slow sale confirms and stop reporting it as a failure                | STACK-5X    |
| CHG-D2-8  | To do       | P0             | Remove a sold card from the Collection and its value at confirmation                         | STACK-5X    |
| CHG-D2-10 | To do       | P0             | Never send an unknown NFT standard to the Snap, and ship the Snap buyback methods            | STACK-5X    |
| CHG-E1-6  | Later       | P0             | Stop reading relay-level 404 and 401 as business outcomes in the Pack Partner client         | STACK-5X    |
| CHG-E1-16 | To do       | P0             | Source every mobile pack list from the MetaMask catalogue                                    | STACK-5X    |
| CHG-E2-1  | Done        | P0             | Activate the Collectibles controller workflow in Engine                                      | STACK-5X    |
| CHG-E2-5  | To do       | P0             | Stop calling public Solana RPC hosts from the provider                                       | STACK-5X    |
| CHG-E2-11 | Partly done | P0             | Apply the end of a buyback window while a screen is open                                     | STACK-5X    |
| CHG-E2-16 | To do       | P0             | Remove social elements from v1 surfaces                                                      | MAIN        |
| CHG-E2-18 | To do       | P0             | Serve pack art from the MetaMask CDN with a neutral fallback everywhere                      | MAIN        |
| CHG-E2-25 | To do       | P0             | Keep reconciling slow operations without a wallet unlock                                     | STACK-5X    |
| CHG-E3-2  | To do       | P0             | Release the Snap with the guarded methods and pin mobile to that release                     | SNAP        |
| CHG-A2-10 | To do       | Decision first | Represent an unavailable pack instead of dropping it                                         | API         |
| CHG-D1-22 | To do       | Decision first | Make the order of the wallet history explicit                                                | API         |
| CHG-D2-3  | Done        | Decision first | Take the buyback window from one authoritative source                                        | STACK-5X    |
| CHG-D2-24 | To do       | Decision first | Transfer to another Solana wallet has no operation anywhere                                  | API         |
| CHG-E1-5  | Later       | Decision first | Route the mobile Pack Partner client through the authenticated relay                         | STACK-5X    |
| CHG-E1-7  | Done        | Decision first | Settle the multi-pack limit: 5 in code, 20 in Jira                                           | API         |
| CHG-E2-6  | To do       | Decision first | Give a never-landed submitted purchase a final state                                         | STACK-5X    |
| CHG-E2-20 | To do       | Decision first | Add the Collectibles analytics events once they are defined                                  | MAIN        |
| CHG-E2-21 | To do       | Decision first | Complete the provider error taxonomy for the states the tickets name                         | STACK-5X    |
| CHG-E2-23 | To do       | Decision first | Decide whether the controller must route between providers                                   | STACK-5X    |
| CHG-E3-4  | To do       | Decision first | Bind the operation memo in the Snap intent, and decide how pack and quantity are verified    | SNAP        |
| CHG-E3-5  | To do       | Decision first | Send the user-confirmed buyback amount to the Snap, not only the partner's echoed amount     | STACK-5X    |
| CHG-E3-9  | Done        | Decision first | Align the multi-pack limit across mobile, relay and specification                            | STACK-5X    |
| CHG-A2-7  | To do       | P1             | Provide the real "Top card" value and stop presenting the band bound as a maximum card value | API         |
| CHG-E1-2  | Later       | P1             | Implement the HTTP Collectibles API client in Mobile with MetaMask bearer authentication     | STACK-5X    |
| CHG-E1-3  | Done        | P1             | Make the mobile contract types match OpenAPI units and nullability                           | STACK-5X    |
| CHG-E1-4  | To do       | P1             | Add the missing Collectibles API client methods                                              | STACK-5X    |
| CHG-E1-22 | To do       | P1             | Give Mobile a bounded way to read buyback offers for a whole collection                      | API         |
| CHG-E2-8  | To do       | P1             | Refresh "Greatest hits" every minute and keep the list on failure                            | STACK-5X    |
| CHG-E2-9  | To do       | P1             | Reload "Just opened" with the latest pulls when the user returns                             | STACK-5X    |
| CHG-A2-20 | To do       | P2             | Align the odds row format                                                                    | MAIN        |
| CHG-B36   | Later       | P2             | Redefine the social cue on buyers when Social returns                                        | STACK-5X    |
| CHG-C2-16 | To do       | P2             | Bulk buyback: continue after a failed card and remove the 5 card cap                         | STACK-5X    |

### Entries

#### CHG-A1-13 Replace the POC shell by the four-tab shell

- Status: To do
- Target: REST
- Rules: NAV-014, NAV-015, NAV-016, NAV-017, NAV-018, NAV-019, NAV-020, NAV-021, NAV-026, POP-001
- Priority: P0
- Current behaviour: `C/views/CollectiblesHome/CollectiblesHome.tsx` shows one title per destination (`:108-114`), `CollectiblesShortcuts.tsx:13-29` shows three buttons Packs, Collection, Market, and each button pushes a new stack entry (`:125-134`), so Back returns to the landing. The label is "Market"; the screen says "Marketplace coming soon!".
- Required behaviour: one header (back arrow, title "Collectibles") on every tab; four pinned tabs Popular, Packs, Collection, Marketplace; tap only; switching tabs adds nothing to the back history; Back from any tab leaves the experience; the Marketplace tab shows "Coming soon".
- Where to change: `C/routes.tsx` (register main's `CollectiblesHomeScreen` as the `CollectiblesHome` route); `C/views/HomeView.tsx` (scenes); `C/views/CollectiblesHome/OverviewTab.tsx`, `PacksTab.tsx`, `CardsTab.tsx`, `MarketTab.tsx` (become the four scenes); delete `CollectiblesShortcuts.tsx` and `CollectiblesShortcutIcon.tsx`; `C/types/navigation.ts` (`CollectiblesHomeTab`).
- How: keep the onboarding gate of `C/routes.tsx`. Map the POC tab ids to main's: `home` to `popular`, `cards` to `collection`, `market` to `marketplace`; keep `dev` behind `isCollectiblesDevEnabled()` as a header action only. Replace every `openSection(...)` push by a tab change (`jumpTo`, as PR 40550 does). Remove the `'shortcuts'` section from `OverviewTab.tsx:166-173`. Move the history and Pokédex header buttons of the Collection destination into the Collection scene. Delete `collectibles_discovery.market`, use `collectibles.tabs.marketplace`; change `collectibles_discovery.market_coming_soon` to "Coming soon" or reuse `collectibles.marketplace.coming_soon`; rename "Open Pack Partner" to "Open Collector Crypt" if the button stays. Apply CHG-A1-2 (`swipeEnabled={false}`). Update `C/views/CollectiblesHome/*.test.tsx` and add a test that Back after two tab changes leaves the stack.
- Depends on: CHG-A1-2
- Audit: `audits/audit-A1-foundations-nav-home.md`
- Audit 2: M-02 (Audit 2 rules FND-044, FND-045, FND-046 (Audit 2 NAV-01), HOME-002, NAV-002, NAV-003 (Audit 2 NAV-02), ONB-001, ONB-002, ONB-005 (Audit 2 NAV-03), NAV-015, NAV-016, NAV-019 (Audit 2 NAV-04), NAV-018, NAV-020, NAV-021 (Audit 2 NAV-05), NAV-023, NAV-024 (Audit 2 NAV-06)). Audit 2 adds: keep one four-tab shell titled Collectibles; replace the `StackActions.push` calls that only change tab by a local selection; keep a stack only for real details and the reveal; the onboarding must replay the initial destination (pack, purchase, card or tab) with no intermediate hub screen; unify `routeNames`, the navigation types, the Home and quick action entry points and the test IDs. Do not delete the work of main to make POC tests pass. Layer: Mobile main/rest.
- Acceptance: from Home, open Packs, then Collection, then Popular: Back returns to Home once; a horizontal swipe never changes tab; opening from a card after onboarding keeps the card; no remembered last tab replaces the entry destination; offline, the user can change tab; flag off hides the entry points.

#### CHG-A1-14 Rebuild the REST Home section on the GAC-67 and GAC-113 tile

- Status: To do
- Target: REST
- Rules: HOME-003, HOME-005, HOME-006, HOME-009, HOME-010, HOME-011, HOME-013, HOME-015, HOME-024, FND-049
- Priority: P0
- Current behaviour: `H/Sections/Collectibles/CollectiblesSection.tsx` shows a "Featured packs" row of 6 packs ranked by openings (`:97-100`) with a social line (`:389-395`) and an "Open · $X" pill, then a "Your collection" row of up to 6 owned cards (`:62,397-411`); the header has no trailing icon (`:342`); the tile has no flame; errors show "We couldn't load the packs." and empty shows "No pack available right now.".
- Required behaviour: header "Collectibles >"; one horizontal row of 10 packs, the 10 most sold over 7 days, most sold first; tile = art with the pack counter (flame from 20,000), then exactly two lines, name and plain-text USD price; no social cue; empty or failed state "No packs available" with "Check back soon or browse other packs.".
- Where to change: `H/Sections/Collectibles/CollectiblesSection.tsx`; reuse main's `C/components/CollectiblesCarousel.tsx`, `PackTile.tsx`, `PackOpensBadge.tsx`, `PackArt.tsx` (already in the REST tree).
- How: request `useCollectiblesPackTypes({ sort: 'volume', window: '7d' })` (or the metric decided in CHG-A1-23) and `slice(0, 10)`. Render `CollectiblesCarousel` with `PackTile` (after CHG-A1-3 and CHG-A1-8), mapping `{ code, name: artwork.name ?? pack.name, openedCount, priceUsd: pack.price, imageUrl: artwork.image }`. Remove `PackSocialSummary`, `usePackSocialContext`, the "Featured packs" sub-header and "View all". Remove `endAccessory={<Box />}`. Use `CollectiblesCarouselEmpty` for both error and empty. Keep the onboarding routing (`:138-212`). Take a Product decision on the "Your collection" row (rule HOME-X04 below): GAC-67 does not have it and the Portfolio line of GAC-64 is the planned collection entry; remove it unless Product keeps it. Remove the unused strings `collectibles.home_section.*`. Update `CollectiblesSection.test.tsx` and `.view.test.tsx`.
- Depends on: CHG-A1-3, CHG-A1-8, CHG-A1-23
- Audit: `audits/audit-A1-foundations-nav-home.md`
- Audit 2: M-03 (Audit 2 rules HOME-005, HOME-006, HOME-007, HOME-022, HOME-025 (Audit 2 PACK-04), FND-011, HOME-012, HOME-013 (Audit 2 PACK-05), HOME-009, HOME-010 (Audit 2 PACK-06), POP-004, POP-006, POP-008, POP-009, POP-010, POP-019, POP-020 (Audit 2 PACK-07), POP-016, POP-021, POP-025 (Audit 2 PACK-08), FND-011, HOME-030, API-013, API-010 (Audit 2 DATA-03)). Audit 2: keep the name and price under the tiles (GAC-113); refresh on return to Home.

#### CHG-A1-15 Remove social elements from the v1 Popular tab

- Status: To do
- Target: REST
- Rules: FND-049, POP-002, POP-025
- Priority: P0
- Current behaviour: `PopularPackCarousel.tsx:133-137` renders `PackSocialSummary` under the wheel; `OverviewTab.tsx:278-306` renders "Popular with your friends"; `:341-364` renders a leaderboard preview.
- Required behaviour: no social element in v1; removed elements are not replaced. The slot formerly called "Popular with your friends" is the Epic section, subject to Legal (CHG-A1-5).
- Where to change: `C/components/CollectiblesDiscovery/PopularPackCarousel.tsx`; `C/views/CollectiblesHome/OverviewTab.tsx`.
- How: delete the `PackSocialSummary` block and the `social`, `socialLoading`, `onProfile` props of the wheel; remove the `'friends'` and `'leaderboard'` sections and their hooks from `OverviewTab` (or put them behind a separate social flag that is off by default); mount main's `EpicHuntSection` in the freed slot behind the sub-flag of CHG-A1-5. Keep "Just opened" and "Greatest hits" (other chapter). Update `OverviewTab.test.tsx`.
- Depends on: CHG-A1-5
- Audit: `audits/audit-A1-foundations-nav-home.md`
- Audit 2: M-15 (Audit 2 rules FND-049, SOC-001 (Audit 2 NAV-07), DEX-009 (Audit 2 NAV-08))

#### CHG-A2-21 Rebuild the REST Packs screen on the shell shipped on main

- Status: To do
- Target: REST
- Rules: PACK-002, PACK-003, PACK-014, PACK-024, PACK-044
- Priority: P0
- Current behaviour: `PacksTab` is a pushed page titled "Packs" (rest:C/views/CollectiblesHome/CollectiblesHome.tsx:108-114) with a search field and the two buttons above the chips (PacksTab.tsx:185-224), no tab row, no "[price range] · [sort]" line, and a loading state without skeleton chips.
- Required behaviour: header "Collectibles", the four tabs with Packs selected, chips, the line under the chips reading "All prices · Lowest price" by default and updating with each choice, no search bar, two-column grid, skeleton chips and tiles while loading.
- Where to change: `views/CollectiblesHome/PacksTab.tsx`, `CollectiblesHome.tsx`; reuse `views/PackListingsView.tsx`, `components/PackCategoryFilter.tsx`, `components/PackListingsSkeleton.tsx`, which are already in the REST tree and unused.
- How: keep the POC data (`useCollectiblesPackTypes`, the price filter and the sheets) and move it under main's `PackListingsView`; delete `CollectiblesSearchEntry` from this screen; drive the line from the `range` and `sort` states using `collectibles.packs.filter_sort`; mount the result as the `packs` scene of main's `HomeView`. Update `CollectiblesHome.view.test.tsx` and `PackListingsView.test.tsx`.
- Depends on: the NAV chapter decisions on the shell (other auditor)
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: M-02 (Audit 2 rules FND-044, FND-045, FND-046 (Audit 2 NAV-01), HOME-002, NAV-002, NAV-003 (Audit 2 NAV-02), ONB-001, ONB-002, ONB-005 (Audit 2 NAV-03), NAV-015, NAV-016, NAV-019 (Audit 2 NAV-04), NAV-018, NAV-020, NAV-021 (Audit 2 NAV-05), NAV-023, NAV-024 (Audit 2 NAV-06))

#### CHG-A2-22 Show the partner pack name

- Status: To do
- Target: REST
- Rules: PACK-018, PDET-006
- Priority: P0
- Current behaviour: `artwork.name ?? pack.name` on the tile (rest:C/components/PackCard/PackCard.tsx:59-60), on pack detail (CollectiblesPack.tsx:131-132) and, shortened to "[Tier] pack", on the hero (CollectiblesPackHero.tsx:60-61; utils/packClassification.ts:18-31). `PACK_METADATA` holds 44 curated names (constants/packArtwork.ts:14-189). The POC documents it as PP-CAT-05.
- Required behaviour: the name shown is the one returned by the Collector Crypt API.
- Where to change: `PackCard.tsx`, `CollectiblesPack.tsx`, `CollectiblesPackHero.tsx`, `discoveryFilters.ts:44`, `constants/packArtwork.ts`, `docs/collectibles/pack-partner-business-rules.md` (PP-CAT-05).
- How: use `pack.name` everywhere; drop `name` from `PACK_METADATA` and `packHeroTitle`; rewrite PP-CAT-05 to "artwork comes from the map, the name always from the partner"; update `PackCard.test.tsx`, `packArtwork.test.ts`, `CollectiblesPackHero.test.tsx`.
- Depends on: nothing
- Audit: `audits/audit-A2-packs-pack-detail.md`

#### CHG-A2-23 Add the popularity flame to the REST tile

- Status: To do
- Target: REST
- Rules: PACK-017
- Priority: P0
- Current behaviour: the counter badge has no flame (rest:C/components/PackCard/PackCard.tsx:81-95).
- Required behaviour: flame next to the counter when the counter is 20,000 or more, same icon as Home.
- Where to change: `PackCard.tsx`.
- How: reuse `components/PackOpensBadge.tsx` (threshold `flameThreshold = 20_000`, inclusive), which is already in the tree. Add the two threshold tests from `PackListingTile.test.tsx:54-66` to `PackCard.test.tsx`.
- Depends on: nothing
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: M-03 (Audit 2 rules HOME-005, HOME-006, HOME-007, HOME-022, HOME-025 (Audit 2 PACK-04), FND-011, HOME-012, HOME-013 (Audit 2 PACK-05), HOME-009, HOME-010 (Audit 2 PACK-06), POP-004, POP-006, POP-008, POP-009, POP-010, POP-019, POP-020 (Audit 2 PACK-07), POP-016, POP-021, POP-025 (Audit 2 PACK-08), FND-011, HOME-030, API-013, API-010 (Audit 2 DATA-03))

#### CHG-A2-26 Fall back to "All" when the selected category disappears

- Status: To do
- Target: REST
- Rules: PACK-028
- Priority: P0
- Current behaviour: `collection` keeps the id of a category that is no longer returned; no chip is selected and the grid shows "No results match your search." (PacksTab.tsx:87,226-235).
- Required behaviour: on reload, if the selected category has no open pack left, its chip disappears and "All" becomes selected.
- Where to change: `PacksTab.tsx`.
- How: derive `activeCollection = categories.some(c => c.id === collection) ? collection : ''` as main does (main:C/views/PackListingsView.tsx:33-37) and request with it. Port the test "falls back to All when the selected category loses its last pack".
- Depends on: nothing
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: M-07, A-04 (Audit 2 rules PACK-015, PACK-051, PACK-003, PACK-019, FND-020 (Audit 2 PACK-09), PACK-038, PACK-039 (Audit 2 PACK-10), PACK-040, PACK-041, PACK-046, PACK-047, PACK-048, PACK-050 (Audit 2 PACK-11), PACK-056, PACK-057, EPIC-006 (Audit 2 PACK-12), PACK-052, PACK-014 (Audit 2 PACK-13), EPIC-004, EPIC-005 (Audit 2 EPIC-01), EPIC-005 (Audit 2 EPIC-02), EPIC-015 (Audit 2 EPIC-03), EPIC-006, EPIC-007, EPIC-011, EPIC-017 (Audit 2 EPIC-04), PDET-016, PDET-017, PDET-018 (Audit 2 EPIC-05), EPIC-022, FND-040 (Audit 2 EPIC-06), EPIC-006 (Audit 2 EPIC-07), FND-028, FND-033, FND-035 (Audit 2 PACK-01), FND-031, FND-032 (Audit 2 PACK-02), PACK-007, PACK-008, PACK-030 (Audit 2 PACK-03), API-010, API-111, API-117 (Audit 2 API-01))

#### CHG-A2-27 Show a neutral placeholder when pack art fails

- Status: To do
- Target: REST
- Rules: PACK-025, PDET-035 (FND-034)
- Priority: P0
- Current behaviour: `NativePackFoil` has no `onError` (rest:C/components/CollectiblesDiscovery/NativePackFoil.tsx:33-41); an unknown pack code silently uses the Pokemon Core cover (constants/packArtwork.ts:203).
- Required behaviour: a neutral placeholder image on failure, the tile and the page staying usable.
- Where to change: `NativePackFoil.tsx`, `getCollectiblesPackArtwork`.
- How: track a failed URI and render `components/ArtworkFallback.tsx` in the same frame; return no image for an unknown code so the fallback shows instead of a Pokemon cover. Tests in `PackCard.test.tsx` and `CollectiblesPackHero.test.tsx`.
- Depends on: nothing
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: M-15 (Audit 2 rules FND-049, SOC-001 (Audit 2 NAV-07), DEX-009 (Audit 2 NAV-08))

#### CHG-B2 Show the latest 20 pulls in the POC row

- Status: To do
- Target: REST
- Rules: LIVE-006
- Priority: P0
- Current behaviour: `R/views/CollectiblesHome/OverviewTab.tsx:259` passes `limit={presentation.previewCount}`; `R/components/CollectiblesDiscovery/RecentOpeningsRow.tsx:39` renders `cards.slice(0, limit)`; `previewCount` is 8, or 4 on slow cellular or low-end devices (`R/hooks/useCollectiblesPresentation.ts:15`).
- Required behaviour: the row holds the latest 20 pulls; the oldest drops off when a new one arrives.
- Where to change: `OverviewTab.tsx:259`, the `limit` prop of `RecentOpeningsRow`.
- How: pass `PACK_PARTNER_OPENINGS_DEFAULTS.listLimit` (20) or drop the prop and render `cards` as the hook returns them. A device budget may lower `initialNumToRender`, not the length of the row. Update `RecentOpeningsRow.test.tsx` and `OverviewTab.view.test.tsx`.
- Depends on: nothing. Product should confirm whether weak devices may show fewer tiles (LIVE-X05).
- Audit: `audits/audit-B-discovery-social.md`
- Audit 2: M-10 (Audit 2 rules PDET-002, PDET-006, PDET-007 (Audit 2 PACK-14), FND-019, PDET-009 (Audit 2 PACK-15), PDET-010 (Audit 2 PACK-16), PDET-024, PDET-025, PDET-026 (Audit 2 PACK-17), PDET-032, PDET-011, PDET-027 (Audit 2 PACK-18), PDET-031, FND-043 (Audit 2 PACK-19), PDET-004, PDET-012 (Audit 2 PACK-20), LIVE-003, LIVE-004, LIVE-005, LIVE-006, FND-041 (Audit 2 FEED-01), LIVE-007, LIVE-008, LIVE-011 (Audit 2 FEED-02), LIVE-013, LIVE-025 (Audit 2 FEED-03), LIVE-014, LIVE-017, LIVE-026, LIVE-027 (Audit 2 FEED-04), LIVE-021, HITS-012 (Audit 2 FEED-05), HITS-004, HITS-005 (Audit 2 FEED-06), HITS-007, HITS-008, HITS-009 (Audit 2 FEED-07)). Audit 2: Just opened shows 20 openings in chronological order, refresh every second, deferred insertion when the user has scrolled.
- Acceptance: a cheap card opened recently appears before an older Epic in Just opened.

#### CHG-B3 Replace the POC discovery tile by the Jira Card List Item

- Status: To do
- Target: REST
- Rules: LIVE-014, LIVE-017, LIVE-020, LIVE-022, LIVE-027, HITS-010, HITS-016, SRCH-007
- Priority: P0
- Current behaviour: `R/components/CardDisplay/CardSummary.tsx:53-84` shows the Set (or the name when the Set is absent, `cardLabels.ts:8-10`) on line 1, then the value and a grading pill (`GradingBadge.tsx:20-23`); a missing value prints nothing; `RecentOpeningsRow.tsx:70-80` adds the opener address and the opening time; `CollectiblesGreatestHits.tsx:20-30` adds the opening date and the recipient address.
- Required behaviour: line 1 the card name; line 2 "[year] [card set]"; line 3 "[Insured Value] · [grader] [grade]" as plain text with no chip, for example "$55 · CGC 10"; one line each with an ellipsis; "-" in place of a missing Insured Value; no card number, no opener, no time; the slab in a frame coloured by rarity.
- Where to change: `CardSummary.tsx`, `cardLabels.ts#getCardTitle`, `DiscoveryCard.tsx`, `RecentOpeningsRow.tsx:70-80`, `CollectiblesGreatestHits.tsx:20-30,73`. The simplest route is to adopt `CardListItem` of PR 40774 once it is on main and to keep `DiscoveryCard` only as a thin wrapper for the arrival animation.
- How: render `card.name` on line 1; add `[card.year, card.set].filter(Boolean).join(' ')` on line 2; build line 3 with a string "{{value}} · {{grade}}" (key `collectibles.pack_detail.value_grade` in PR 40774; add it in REST) where grade is `[gradingCompany, grade]` joined by a space; add a key with the value "-" for a missing value (`collectibles.pack_detail.no_value` in PR 40774); remove `GradingBadge` from tiles; remove `caption` and `reserveCaption` from the two rows; update `getCardSummaryHeight` to three lines; update `CardSummary.test.tsx`, `DiscoveryCard.test.tsx`, `RecentOpeningsRow.test.tsx`, `OverviewTab.view.test.tsx`.
- Depends on: CHG-B21 for year, set and grader on indexed cards (Greatest hits); decision LIVE-029; Product confirmation that the Set-first title (LIVE-X06) is dropped.
- Audit: `audits/audit-B-discovery-social.md`

#### CHG-B4 Use skeleton tiles for the loading, failure and empty states of the two POC rows

- Status: To do
- Target: REST
- Rules: LIVE-023, LIVE-024, HITS-013, HITS-014, HITS-015
- Priority: P0 for "Just opened" (sprint 2), P1 for "Greatest hits"
- Current behaviour: one `Skeleton height={200}` block while loading (`OverviewTab.tsx:251-252,330-331`). "Just opened": a "Try again" button on failure and the text "No recent openings yet." (`:263-275`). "Greatest hits": `ErrorPanel` "This information is unavailable right now." tested before the data (`:321-329`), so a failed refresh or going offline removes tiles already shown; "No results match your search." when empty (`:335-337`).
- Required behaviour: skeleton tiles while loading; on a failure or an empty feed the row shows skeleton tiles and the rest of the Popular tab stays usable; a failed update or refresh keeps the tiles already shown and the row tries again at the next check.
- Where to change: `OverviewTab.tsx:245-277` and `:307-340`.
- How: add a `CardTileSkeleton`-style row of three 160 pt tiles; "Just opened": show it when `openings.isPending || openings.isError || !openings.data?.length`, remove the retry button and the `no_openings` text; "Greatest hits": render `hitsRow(hits.data)` whenever `hits.data?.length`, whatever `isError` or the network state, and the skeleton row otherwise; remove `ErrorPanel` and the `no_results` text from this section. Extend `OverviewTab.view.test.tsx`: failure shows skeletons, a failed refetch keeps tiles.
- Depends on: nothing.
- Audit: `audits/audit-B-discovery-social.md`

#### CHG-B6 Remove the social cue, "Popular with your friends" and the wheel social line from the POC

- Status: To do
- Target: REST
- Rules: SOC-001, SOC-005, SOC-007, SOC-009, SOC-011
- Priority: P0
- Current behaviour: `PackSocialSummary` on Home tiles (`app/components/Views/Homepage/Sections/Collectibles/CollectiblesSection.tsx:101-103,389-395`), on the friends row (`OverviewTab.tsx:294-303`) and under the focused pack of the wheel (`R/components/CollectiblesDiscovery/PopularPackCarousel.tsx:133-137`), with tappable avatars; a section "Popular with your friends" (`OverviewTab.tsx:278-306`).
- Required behaviour: no social cue on any pack tile; no "Popular with your friends" section, its slot is taken by the non-social section of GAC-73; no line under the focused pack of the wheel and nothing in its place.
- Where to change: the files above; `OverviewTab.tsx:137,149-165,166-173` (the `friends` section and `usePackSocialContext`); the props `social`, `socialLoading`, `onProfile` of `PopularPackCarousel`.
- How: either delete these usages or put them behind one selector such as `selectCollectiblesSocialEnabled` (new remote flag, false by default, following `docs/readme/version-gated-feature-flags.md`) so that the later Social release can switch them back; when deleting, remove the strings `collectibles_discovery.popular_friends`, `no_friend_activity`, `opened_by`, `friend_pulled_epic` and `collectibles.pack_detail.top_buyer`, `friend_openings`; update `OverviewTab.view.test.tsx` and `CollectiblesSection.view.test.tsx` to assert that no social element renders.
- Depends on: the Popular tab chapter for the section that replaces the friends row (Epic Hunt exists on main, `M/components/EpicHuntSection.tsx`); CHG-B12 for pack detail.
- Audit: `audits/audit-B-discovery-social.md`
- Audit 2: M-15 (Audit 2 rules FND-049, SOC-001 (Audit 2 NAV-07), DEX-009 (Audit 2 NAV-08))

#### CHG-B7 Make the reveal Share icon inactive and remove the post-to-Social entry points

- Status: To do
- Target: REST
- Rules: SOC-038, SOC-039, SOC-041 (and SOC-044 to SOC-046, out of v1)
- Priority: P0 for the revealed card (sprint 2), P1 for the owned card page (sprint 3)
- Current behaviour: the revealed card header has a Share icon on the left that opens the composer "Share on MetaMask Social" (`R/views/CollectiblesReveal/CollectiblesReveal.tsx:507-516`, same in `CollectiblesBatchReveal.tsx:462-466`); the owned card page has a "Create post" icon (`R/views/CollectiblesCard/CollectiblesCard.tsx:236-243`); each unsold card of the batch results has a Share icon that opens the composer (`R/views/CollectiblesReveal/CollectiblesBatchResults.tsx:277-284`).
- Required behaviour: revealed card: a Share icon at the top right, visible, which does nothing when tapped, and no "Post on MetaMask Social" icon. Owned card details: a Share icon that opens the share sheet (already there, `CollectiblesCard.tsx:226-235`) and no "Post on Social" icon.
- Where to change: the four places above and `R/hooks/useCollectiblesShare.tsx`.
- How: on the reveal headers move the icon to the right side and give it a no-op `onPress`; delete the `IconName.Edit` entry of `endButtonIconProps`; remove the share button of the batch results (or keep it behind the flag of CHG-B6); keep `CollectiblesShareComposer` only behind that flag. Tests: reveal view test (icon present, a press opens nothing), `CollectiblesCard.view.test.tsx` (Share and More only).
- Depends on: the reveal chapter for the header layout (the right side holds the balance and the close button today); decision SOC-043 on what the share sheet shares (the POC shares the card title and a link to the partner website, `CollectiblesCard.tsx:183-190`).
- Audit: `audits/audit-B-discovery-social.md`
- Audit 2: M-12, M-15 (Audit 2 rules RES-014, SOLD-004, REV-016, SKIP-007, RPL-006 (Audit 2 REV-01), SEL-002, SEL-004, SEL-005, SEL-008, SEL-010 (Audit 2 REV-02), SEL-012, SEL-002, SEL-006 (Audit 2 REV-03), OPEN-002, OPEN-003, OPEN-006, OPEN-008, OPEN-010 (Audit 2 REV-04), REV-001, REV-007, REV-008, REV-009, REV-014 (Audit 2 REV-05), SKIP-004, SKIP-005, SKIP-006, SKIP-009 (Audit 2 REV-06), RES-005, RES-007, RES-008, RES-009, RES-010, RES-012 (Audit 2 REV-07), RES-002, RES-003, RES-004, RES-034 (Audit 2 REV-08), RES-025, RES-027, RES-030, RES-031 (Audit 2 REV-09), RES-029, RES-033, RES-039 (Audit 2 REV-10), BATCH-006 (Audit 2 REV-11), BATCH-010, BATCH-011, BATCH-012, BATCH-013, BATCH-016 (Audit 2 REV-12), ERR-024, ERR-008, ERR-012 (Audit 2 REV-13), FND-049, SOC-001 (Audit 2 NAV-07), DEX-009 (Audit 2 NAV-08))

#### CHG-B8 Remove the Packs tab search field and make the Collection search filter by card name

- Status: To do
- Target: REST
- Rules: SRCH-001, SRCH-011, SRCH-012
- Priority: P0
- Current behaviour: a read-only "Search packs" field on the Packs tab opens the unified search (`R/views/CollectiblesHome/PacksTab.tsx:190-197`, `CollectiblesHome.tsx:274-278`). The Collection "Search cards" field is read-only too and opens the same screen with scope "cards" (`CardsTab.tsx:348-354`, `CollectiblesHome.tsx:293-297`); the inline filter that exists matches the Set-or-name title (`CardsTab.tsx:199`).
- Required behaviour: no search bar on the Packs tab. On the Collection tab, typing in "Search cards" filters the grid by card name as the user types, among the cards of the selected account only; when nothing matches, the list area shows the "no cards found" empty state.
- Where to change: `PacksTab.tsx` (remove `CollectiblesSearchEntry` and the `onSearch` prop), `CollectiblesHome.tsx:274-278,293-297`, `CardsTab.tsx:199,278-294,348-354`.
- How: stop passing `onSearch` to `CardsTab` so that the field is editable; change the predicate to `matchesSearch(card.name, query)`; when `query` is not empty and no card matches, show a new string `collectibles.cards.no_results` = "No cards found" (same copy as PR 40550) instead of the filter message. Tests: `CardsTab.test.tsx` (typing filters by name; a set or a grade does not match), `CollectiblesHome.view.test.tsx` (no search entry on Packs).
- Depends on: decision SRCH-002 for the unified search screen, which loses both of its entry points.
- Audit: `audits/audit-B-discovery-social.md`
- Audit 2: M-07, M-08 (Audit 2 rules PACK-015, PACK-051, PACK-003, PACK-019, FND-020 (Audit 2 PACK-09), PACK-038, PACK-039 (Audit 2 PACK-10), PACK-040, PACK-041, PACK-046, PACK-047, PACK-048, PACK-050 (Audit 2 PACK-11), PACK-056, PACK-057, EPIC-006 (Audit 2 PACK-12), PACK-052, PACK-014 (Audit 2 PACK-13), EPIC-004, EPIC-005 (Audit 2 EPIC-01), EPIC-005 (Audit 2 EPIC-02), EPIC-015 (Audit 2 EPIC-03), EPIC-006, EPIC-007, EPIC-011, EPIC-017 (Audit 2 EPIC-04), PDET-016, PDET-017, PDET-018 (Audit 2 EPIC-05), EPIC-022, FND-040 (Audit 2 EPIC-06), EPIC-006 (Audit 2 EPIC-07), COLL-001, COLL-009, COLL-016, COLL-026 (Audit 2 COLL-05), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06), CFS-001, CFS-005, CFS-006 (Audit 2 COLL-07), CFS-007, CFS-015, CFS-016, CFS-018, CFS-020 (Audit 2 COLL-08), CFS-022, VAL-003 (Audit 2 COLL-09), COLL-029, CFS-024, VAL-006 (Audit 2 COLL-10))

#### CHG-B9 Remove the Pokédex icon from the Collection header

- Status: To do
- Target: REST
- Rules: DEX-009
- Priority: P0
- Current behaviour: `R/views/CollectiblesHome/CollectiblesHome.tsx:230-236` shows a book icon "Pokédex" next to the history icon when the Collection is displayed.
- Required behaviour: the Collection header shows no Pokédex ("Gachadex") icon.
- Where to change: `CollectiblesHome.tsx:221-238`.
- How: delete the `ButtonIcon` with `testID="collectibles-pokedex-entry"`; keep the `pokedex` explore screen unreachable until DEX-008 is decided; update `CollectiblesHome.view.test.tsx`.
- Depends on: nothing (the history icon is owned by the Collection chapter).
- Audit: `audits/audit-B-discovery-social.md`
- Audit 2: M-15 (Audit 2 rules FND-049, SOC-001 (Audit 2 NAV-07), DEX-009 (Audit 2 NAV-08))

#### CHG-C1-4 Keep the user on the sheet until the payment is submitted

- Status: To do
- Target: REST
- Target: STACK-5X branch (5.4 hooks)
- Rules: ERR-001, ERR-003, ERR-004, BUY-032, BUY-033
- Priority: P0
- Current behaviour: `PPS` calls `generatePack`, closes, and hands the memo to the reveal screen (R: `PPS:124-137`); signing and submission run there (`CollectiblesBatchReveal.tsx:286-312`). A Snap rejection or a submission failure is shown on the reveal screen and the sheet with its choices is gone.
- Required behaviour: if the purchase fails, the message is shown on the sheet and the user stays there with the same pack, quantity and toggles; the wheel or reveal is not shown.
- Where to change: `PPS` `handleConfirm` (or `BSV` once CHG-C1-20 is done); a new provider or controller method that stops after payment.
- How: add a command that runs preparation and payment for all packs of the batch and resolves when every pack is `submitted`, `paid` or terminal, without waiting for the opening (the provider already separates `#payPack` from the opening lanes, `PPP:344-359`). Keep the sheet in the "Opening..." state during that command. If no pack was signed, stay on the sheet with the mapped error and remove the unsigned operations (`dismissOperation` already removes a whole unsigned batch, `PPP:472-479`). If at least one pack was submitted, leave the sheet and let the next screen handle opening and partial results. Tests at view level: Snap rejection keeps the sheet and its choices; partial signing leaves the sheet with the bought packs.
- Depends on: nothing.
- Audit: `audits/audit-C1-buy-fund-errors.md`

#### CHG-C1-18 Let an interrupted multi-pack purchase settle and let the user continue with the packs bought

- Status: To do
- Target: REST
- Target: STACK-5X branch (5.3 state)
- Rules: ERR-012, ERR-015, ERR-018
- Priority: P0 (inferred from code, confirm with a test first)
- Current behaviour: unsigned members of a batch are not persisted (`utils/operations.ts:175-184`) but remain in `batchMemos`. After a restart, `settled` treats a missing member as `generated` (R: `CollectiblesBatchReveal.tsx:210-213`) and `completePacks` fails with `NOT_FOUND` for it (`PPP:344-349`, `:1096-1102`). The reveal then shows "Some packs need attention" with a retry that cannot succeed, although the paid packs were opened. Separately, while one member is `generated` with a signing error, the user cannot move on with the packs already bought.
- Required behaviour: if only some packs go through, a message tells how many were bought and the user continues the flow with those packs.
- Where to change: `C/providers/pack-partner/state.ts` `restorePackPartnerState` (drop absent memos from `batchMemos`, or record them as `expired`), `PPP` `#runBatch` (skip unknown memos), `CollectiblesBatchReveal.tsx` (offer "Continue with n packs" when at least one pack is `opened` and the others are unsigned).
- How: first add an integration test: prepare 3 packs, sign 1, simulate restart, assert the batch reaches the summary with 1 card and a "2 of 3" message. Then implement. Abandoning unsigned members must use `dismissOperation` semantics so nothing paid is removed.
- Depends on: copy from Design for the partial message.
- Audit: `audits/audit-C1-buy-fund-errors.md`
- Audit 2: M-05 (Audit 2 rules BUY-001, BUY-002 (Audit 2 BUY-01), BUY-015, AUTO-002, SKIP-013, FUND-011, ERR-001 (Audit 2 BUY-02), BUY-016, BUY-017, BUY-018, BUY-020, BUY-021, BUY-022 (Audit 2 BUY-03), FEE-001, FEE-002, BUY-035 (Audit 2 BUY-04), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), ERR-001, ERR-015 (Audit 2 BUY-10))
- Acceptance: partial success 3 of 10 continues with the 3 packs bought only; resuming after signing or submission never creates a new batch.

#### CHG-C1-20 Retire PackPurchaseSheet in favour of the shipped Buy sheet and align the POC copy

- Status: To do
- Target: REST
- Rules: BUY-001, BUY-012, BUY-018, BUY-021, BUY-022, BUY-029, BUY-032, BUY-046, FEE-011, FUND-004
- Priority: P0
- Current behaviour: REST has two sheets. `PPS` has a stepper, presets 1, 2 and 5, no slider, no chip, the button "Buy 1 pack" or "Buy {{count}} packs", the loader "Preparing your pack", the toggle "Automatically sell common pulls", and a disabled payment selector. `BSV` has the agreed layout but no logic.
- Required behaviour: one Buy sheet with slider, quick buttons "1 pack", "5 packs", "10 packs", "Max", no stepper, "Open n pack(s)", "Opening...", "Auto-buyback for Commons", "No Fees" chip.
- Where to change: move the logic of `PPS` (`handleConfirm`, account binding, offline guard, error banner, `useSkipRevealsPreference`, `packPurchaseAmounts`) into the route and view of `BSV`; replace the six `PPS` mounts by navigation to `collectiblesRoutes.buySheet`; delete `PPS`, `QuantitySelector`, `PackQuantityPresets` and the unused `collectibles.purchase.*` strings ("Buy and open", "Buy", "Buy · {{amount}}", "Fund {{amount}} USDC and open").
- How: do it after CHG-C1-2 and CHG-C1-3 so the POC rebases onto the real sheet instead of maintaining a second one. Keep the POC view tests by retargeting them at `BSV`.
- Depends on: CHG-C1-2, CHG-C1-3, CHG-C1-4.
- Audit: `audits/audit-C1-buy-fund-errors.md`
- Audit 2: M-05 (Audit 2 rules BUY-001, BUY-002 (Audit 2 BUY-01), BUY-015, AUTO-002, SKIP-013, FUND-011, ERR-001 (Audit 2 BUY-02), BUY-016, BUY-017, BUY-018, BUY-020, BUY-021, BUY-022 (Audit 2 BUY-03), FEE-001, FEE-002, BUY-035 (Audit 2 BUY-04), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), ERR-001, ERR-015 (Audit 2 BUY-10)). Audit 2: do not keep two purchases with different rules; connect the retained sheet (main BuySheet) to the provider; slider 1 to 20, presets 1 / 5 / 10 / Max, no plus and minus buttons; quantity 1 at each new entry, Turbo off, skip persisted; returning from a failure keeps the current state.
- Acceptance: one purchase flow only; slider 1 to 20 with presets 1, 5, 10, Max; quantity 1 at each new entry, Turbo off, skip persisted; returning from a failure keeps the current state.

#### CHG-C2-1 Replace the tap and confirmation sheet with a swipe to confirm on the revealed card

- Status: To do
- Target: REST
- Rules: RES-017, RES-018, RES-019, RES-020, RES-044
- Priority: P0
- Current behaviour: "Accept buyback · {{amount}}" is a `CtaButton`. A tap opens the bottom sheet "Buyback" (C/views/CollectiblesReveal/CollectiblesBatchReveal.tsx:694-698 and 702-712; legacy path C/views/CollectiblesReveal/CollectiblesReveal.tsx:581-586 and 623-632). The sale starts on a second tap on "Buyback · {{amount}}" (C/components/BuybackOffer/BuybackConfirmation.tsx:133-144). After the sale the "Done" button is enabled while the coin celebration still plays.
- Required behaviour: the user accepts by swiping the primary control to the right. A tap alone does nothing. No confirmation screen: the swipe sells and the user lands on the sold state. Prototype thresholds (RES-018, Replit only): the swipe can start anywhere on the control; required travel is the larger of 30% of the control width and the distance from the touch point to the right edge minus 6% of the width; the sale commits only when the finger is released at 95% or more of that travel; taps, leftward and short swipes spring back. After the swipe the control shows a loader and cannot be swiped again; "Keep card" is disabled until the sale and its celebration end.
- Where to change: new `C/components/BuybackSwipe/BuybackSwipe.tsx` (gesture handler pan plus Reanimated, pure threshold helper in `BuybackSwipe.utils.ts`); use it in `BatchCardResult` (CollectiblesBatchReveal.tsx:115-130) and in `PurchasedPackReveal` (CollectiblesReveal.tsx:573-590); remove the single-card use of `BuybackConfirmation` from both views.
- How: on commit call `Engine.context.CollectiblesController.sellCards` (or `sellCard`) with the amount displayed on the control as `expectedAmount`, which keeps rule PP-SELL-01 (never sell below the confirmed amount). Keep `feedback.startCapture` before the call. Disable both controls while `busy` or `feedback.flight` is set. Add an accessibility action "activate" on the control with a hint string, pending the decision on an accessible alternative. Strings: add `collectibles.reveal.accept_buyback_hint` ("Swipe right to accept buyback"). Tests: unit tests for the threshold helper (tap, short swipe, left swipe, release at 94% and 95%); update the view tests "requires confirmation for selected sales" (CollectiblesBatchReveal.view.test.tsx:144) and "reveals the card before exposing the buyback and keep actions" (CollectiblesReveal.view.test.tsx:379) to assert that a tap sells nothing and a full swipe sells once.
- Depends on: BATCH-026 decision for the bulk action (keep the review screen there until decided); Design for the control; decision on the accessible alternative (RES-018 notes).
- Verification: the defect was re-read in the code by a second pass after the audit.
- Audit: `audits/audit-C2-open-reveal-batch.md`
- Audit 2: M-11 (Audit 2 rules BB-004, BB-005, BB-006, BB-009, RPL-004 (Audit 2 CARD-01), BB-027, BB-034, BB-037 (Audit 2 CARD-02), BB-036, BB-038, BB-042, BB-043 (Audit 2 CARD-03), SOLD-007, BB-040, BB-041, SOLD-017, SOLD-018 (Audit 2 CARD-04), SOLD-010, SOLD-011, SOLD-014, SOLD-015, SOLD-016 (Audit 2 CARD-05)). Audit 2: one reusable swipe component with idle, submitting, pending, confirmed and error states; the transactional guards are not the UI confirmation and must stay.
- Acceptance: same scenarios as CHG-D2-2.

#### CHG-C2-2 Remove the close icon, make Share inert at the top right and remove the Social composer from the reveal screens

- Status: To do
- Target: REST
- Rules: RES-002, RES-003, RES-004, SKIP-003, OPEN-001, OPEN-019, BATCH-005, BATCH-008, BATCH-027
- Priority: P0 for the revealed card (RES rules, sprint 2); P1 for the slash screen; P2 for the summary
- Current behaviour: `HeaderStandard` is always rendered with `onClose` in the batch component, on the slash, the reveal, the per-card screen and the summary (CollectiblesBatchReveal.tsx:432-476). Share is a `startAccessory` (top left) that opens `CollectiblesShareComposer`, titled "Share on MetaMask Social" with a "Post" button (CollectiblesBatchReveal.tsx:453-467; C/components/CollectiblesShareComposer/CollectiblesShareComposer.tsx:74, 131). Each kept tile of the summary has the same share button (C/views/CollectiblesReveal/CollectiblesBatchResults.tsx:277-284).
- Required behaviour: no close icon on the wheel, the slash screen, the reveal, the revealed card and the batch summary. The Share icon is shown at the top right of the revealed card and does nothing when tapped. No "Post on MetaMask Social" entry in v1. A multi-pack flow cannot be abandoned midway; the only shortcut is "Skip".
- Where to change: CollectiblesBatchReveal.tsx:432-476; CollectiblesReveal.tsx:485-524; CollectiblesBatchResults.tsx:258-285; remove `useCollectiblesShare` from these three files.
- How: render the close control only in the processing, error and pending-payment states, where leaving must stay possible (rule PP-REVEAL-04). On the revealed card render one `ButtonIcon` Share as `endAccessory` with no `onPress` (keep the accessibility label "Share card"). Remove the per-tile share on the summary. Tests: update "uses an unobstructed reveal and restores close on the result" (CollectiblesReveal.view.test.tsx:400) and add assertions that no close button exists on the slash, result and summary states.
- Depends on: CHG-C2-4 (back gesture) and CHG-C2-5 (completion), so that the user always has a way out.
- Audit: `audits/audit-C2-open-reveal-batch.md`
- Audit 2: M-12 (Audit 2 rules RES-014, SOLD-004, REV-016, SKIP-007, RPL-006 (Audit 2 REV-01), SEL-002, SEL-004, SEL-005, SEL-008, SEL-010 (Audit 2 REV-02), SEL-012, SEL-002, SEL-006 (Audit 2 REV-03), OPEN-002, OPEN-003, OPEN-006, OPEN-008, OPEN-010 (Audit 2 REV-04), REV-001, REV-007, REV-008, REV-009, REV-014 (Audit 2 REV-05), SKIP-004, SKIP-005, SKIP-006, SKIP-009 (Audit 2 REV-06), RES-005, RES-007, RES-008, RES-009, RES-010, RES-012 (Audit 2 REV-07), RES-002, RES-003, RES-004, RES-034 (Audit 2 REV-08), RES-025, RES-027, RES-030, RES-031 (Audit 2 REV-09), RES-029, RES-033, RES-039 (Audit 2 REV-10), BATCH-006 (Audit 2 REV-11), BATCH-010, BATCH-011, BATCH-012, BATCH-013, BATCH-016 (Audit 2 REV-12), ERR-024, ERR-008, ERR-012 (Audit 2 REV-13)). Audit 2: `routes.tsx` disables the exit gestures of the reveal and `CollectiblesReveal` intercepts Back, shows Close and an active Social share; GAC-78 wants Back = Keep, no separate Close, Share inert in this phase.

#### CHG-C2-3 Rebuild the Card Detail Block of the revealed card as specified by GAC-78

- Status: To do
- Target: REST
- Rules: RES-005, RES-006, RES-007, RES-008, RES-009, RES-010, RES-011, RES-013, REV-009
- Priority: P0
- Current behaviour: C/views/CollectiblesReveal/CollectiblesRevealContent.tsx:95-150 renders the slab, the pack name (116-123), a title that is the card set with the card name as fallback (C/components/CardDisplay/cardLabels.ts:8-10), a grading chip and a rarity chip with a colour dot (131-144), then the stats Year, "Insured value", Grade (C/components/CardDisplay/CardMetadataStats.tsx:19, 27-36). Missing values show the character U+2014. The background is plain.
- Required behaviour: in this order: slab image, card name, subtitle "[year] [card set]", plain text line "[grader] [grade] · [rarity]" (example "PSA 10 · Rare", no chips, no colour dot), stats row Year, Market value, Grade. No header line above the card name. A missing year or Insured Value shows "-". The block sits on a background glow in the colour of the rarity tier, the only colour cue of the rarity, matching the light of the Rarity step.
- Where to change: extract `C/components/CardDisplay/CardDetailBlock.tsx` (the block is reused by the sold screen and the card details page) and use it in CollectiblesRevealContent.tsx; `CardMetadataStats.tsx`; `cardLabels.ts`.
- How: title = `card.name`; subtitle = `[card.year, card.set].filter(Boolean).join(' ')`; add `getShortGradeLabel(card)` returning "[company] [numeric grade]" (the parsing already exists in C/components/CardDisplay/GradingBadge.tsx:17-18) and render `${shortGrade} · ${getRarityLabel(card.rarity)}` as body text; pass `valueLabel={strings('collectibles.reveal.market_value')}` (the key exists, locales/languages/en.json:5758); render "-" for missing values on this screen; add a radial gradient view behind the block using `RARITY_COLORS` (C/components/RarityTag/RarityTag.constants.ts:4-9), after checking the colours against the Design tier ladder. Tests: update C/components/CardDisplay/CardDisplay.test.tsx and the reveal view tests for the new order, the plain text line and the "-" fallback.
- Depends on: Legal confirmation of the label "Market value" (RES-011); currency decision (RES-012); Design tier ladder colours.
- Audit: `audits/audit-C2-open-reveal-batch.md`
- Audit 2: M-12 (Audit 2 rules RES-014, SOLD-004, REV-016, SKIP-007, RPL-006 (Audit 2 REV-01), SEL-002, SEL-004, SEL-005, SEL-008, SEL-010 (Audit 2 REV-02), SEL-012, SEL-002, SEL-006 (Audit 2 REV-03), OPEN-002, OPEN-003, OPEN-006, OPEN-008, OPEN-010 (Audit 2 REV-04), REV-001, REV-007, REV-008, REV-009, REV-014 (Audit 2 REV-05), SKIP-004, SKIP-005, SKIP-006, SKIP-009 (Audit 2 REV-06), RES-005, RES-007, RES-008, RES-009, RES-010, RES-012 (Audit 2 REV-07), RES-002, RES-003, RES-004, RES-034 (Audit 2 REV-08), RES-025, RES-027, RES-030, RES-031 (Audit 2 REV-09), RES-029, RES-033, RES-039 (Audit 2 REV-10), BATCH-006 (Audit 2 REV-11), BATCH-010, BATCH-011, BATCH-012, BATCH-013, BATCH-016 (Audit 2 REV-12), ERR-024, ERR-008, ERR-012 (Audit 2 REV-13))

#### CHG-C2-4 Make the system back gesture behave as "Keep card" on the revealed card

- Status: To do
- Target: REST
- Rules: RES-034
- Priority: P0
- Current behaviour: the reveal route disables gestures (C/routes.tsx:25-30) and swallows hardware back in every state (CollectiblesReveal.tsx:669-676).
- Required behaviour: on the revealed card the back gesture does the same as "Keep card": the keep sequence, then the Collection tab (before GAC-101: return to the starting screen).
- Where to change: C/routes.tsx `REVEAL_OPTIONS`; CollectiblesReveal.tsx:669-676; `keepAndClose` in CollectiblesBatchReveal.tsx:352-375.
- How: keep back blocked during processing, slash and reveal. When the revealed card is shown, route hardware back to `keepAndClose()` and enable the iOS back gesture with a `beforeRemove` (or `usePreventRemove`) handler that runs the same function once. Tests: view test that hardware back on the revealed card dismisses the operation and navigates to the Collection, and that it still does nothing during the reveal.
- Depends on: CHG-C2-6 for the final sequence.
- Audit: `audits/audit-C2-open-reveal-batch.md`
- Audit 2: M-12 (Audit 2 rules RES-014, SOLD-004, REV-016, SKIP-007, RPL-006 (Audit 2 REV-01), SEL-002, SEL-004, SEL-005, SEL-008, SEL-010 (Audit 2 REV-02), SEL-012, SEL-002, SEL-006 (Audit 2 REV-03), OPEN-002, OPEN-003, OPEN-006, OPEN-008, OPEN-010 (Audit 2 REV-04), REV-001, REV-007, REV-008, REV-009, REV-014 (Audit 2 REV-05), SKIP-004, SKIP-005, SKIP-006, SKIP-009 (Audit 2 REV-06), RES-005, RES-007, RES-008, RES-009, RES-010, RES-012 (Audit 2 REV-07), RES-002, RES-003, RES-004, RES-034 (Audit 2 REV-08), RES-025, RES-027, RES-030, RES-031 (Audit 2 REV-09), RES-029, RES-033, RES-039 (Audit 2 REV-10), BATCH-006 (Audit 2 REV-11), BATCH-010, BATCH-011, BATCH-012, BATCH-013, BATCH-016 (Audit 2 REV-12), ERR-024, ERR-008, ERR-012 (Audit 2 REV-13)). Audit 2: separate the transactional wait from the card actually revealed; after a single result, Back calls the same idempotent keep as "Keep"; Back during a pending payment never becomes a sale or a cancellation.
- Acceptance: Back keeps the card once; an animation failure never blocks the exit.

#### CHG-C2-5 Return to the starting screen after a sale and offer "Open again" on the sold state

- Status: To do
- Target: REST
- Rules: RES-045, BATCH-028
- Priority: P0
- Current behaviour: after a sale the only button is "Done", which calls `close()` and `navigation.popTo(Routes.COLLECTIBLES.HOME, { initialTab: 'packs' })` (CollectiblesBatchReveal.tsx:345-347, 358-361). The same happens with "Done" on a summary where every card is sold.
- Required behaviour: a sold single pack stays on the sold screen, where "Open again" reopens the Buy Bottom Sheet for the same pack without charging and the close button returns to the screen the purchase started from. "Done" on an all-sold batch closes to the screen the purchase started from.
- Where to change: `close` in CollectiblesBatchReveal.tsx:330-348; `leave` and `goHome` in CollectiblesReveal.tsx:358-386; sold footer in CollectiblesRevealContent.tsx:153-177.
- How: the reveal is a full-screen modal pushed on top of the origin, so replace `popTo(HOME, { initialTab: 'packs' })` by `navigation.goBack()` for the sold and all-sold cases, and keep `popTo(HOME, { initialTab: 'cards' })` for the kept case. Add the "Open again" button that opens `PackPurchaseSheet` for `operation.packCode` with default options. Strings: add `collectibles.reveal.open_again` ("Open again"). Tests: update "retains the confirmed sold receipt until Done is pressed" (CollectiblesReveal.view.test.tsx:456) and the batch test at :176.
- Depends on: the sold screen rules of the BB chapter (GAC-79) and BUY-006.
- Audit: `audits/audit-C2-open-reveal-batch.md`
- Audit 2: M-11 (Audit 2 rules BB-004, BB-005, BB-006, BB-009, RPL-004 (Audit 2 CARD-01), BB-027, BB-034, BB-037 (Audit 2 CARD-02), BB-036, BB-038, BB-042, BB-043 (Audit 2 CARD-03), SOLD-007, BB-040, BB-041, SOLD-017, SOLD-018 (Audit 2 CARD-04), SOLD-010, SOLD-011, SOLD-014, SOLD-015, SOLD-016 (Audit 2 CARD-05)). Audit 2: "Open again" returns to the review sheet, never a direct rebuy.
- Acceptance: pack closed: the user lands on "Discover packs"; "Open again" opens the review of the same pack.

#### CHG-C2-7 Add the skeleton loading state and the "card is safe" error states

- Status: To do
- Target: REST
- Rules: RES-040, RES-041, RES-042, OPEN-015, REV-018, SKIP-010
- Priority: P0 for RES-040 and RES-042; P1 and P2 for the slash, reveal and skip cases
- Current behaviour: loading is a spinner with "Preparing your packs" (CollectiblesBatchReveal.tsx:584-606). When a card cannot be shown the screen is "Some packs need attention" with "Close" only (572-583), or "We couldn't find this item." in the legacy path (C/views/CollectiblesReveal/CollectiblesReveal.utils.ts:59-65). "Keep card" is not offered. No copy mentions the Collection.
- Required behaviour: while the card details load, a skeleton of the Card Detail Block and of both buttons. If the slab image fails, a skeleton in its place and a usable screen. If the card details fail to load, an error message per Design and "Keep card" still available. After a cut, during the reveal or after a "Skip", a load failure shows a message per Design saying the card (or cards) is safe in the Collection.
- Where to change: CollectiblesBatchReveal.tsx:572-606; `getRevealState` in CollectiblesReveal.utils.ts; C/components/InteractiveCard/InteractiveCard.tsx:37-44.
- How: add a `CardDetailBlockSkeleton` and button skeletons for a single-pack purchase. Split the error state in two: packs that were never paid or were refunded keep today's messages (the app must never claim a card that does not exist), packs that are `paid` or `opened` whose card cannot be displayed get the new "safe in your collection" message with a "Keep card" button that navigates to the Collection. Strings: add `collectibles.reveal.card_safe` and `collectibles.batch.cards_safe`, with copy from the states review page ("collectibles-state-review"), which was not available for this audit. Tests: view tests for both error branches and for the skeleton.
- Depends on: exact copy from the states review; ERR-020 (never claim a save that did not happen).
- Audit: `audits/audit-C2-open-reveal-batch.md`
- Audit 2: M-12 (Audit 2 rules RES-014, SOLD-004, REV-016, SKIP-007, RPL-006 (Audit 2 REV-01), SEL-002, SEL-004, SEL-005, SEL-008, SEL-010 (Audit 2 REV-02), SEL-012, SEL-002, SEL-006 (Audit 2 REV-03), OPEN-002, OPEN-003, OPEN-006, OPEN-008, OPEN-010 (Audit 2 REV-04), REV-001, REV-007, REV-008, REV-009, REV-014 (Audit 2 REV-05), SKIP-004, SKIP-005, SKIP-006, SKIP-009 (Audit 2 REV-06), RES-005, RES-007, RES-008, RES-009, RES-010, RES-012 (Audit 2 REV-07), RES-002, RES-003, RES-004, RES-034 (Audit 2 REV-08), RES-025, RES-027, RES-030, RES-031 (Audit 2 REV-09), RES-029, RES-033, RES-039 (Audit 2 REV-10), BATCH-006 (Audit 2 REV-11), BATCH-010, BATCH-011, BATCH-012, BATCH-013, BATCH-016 (Audit 2 REV-12), ERR-024, ERR-008, ERR-012 (Audit 2 REV-13))
- Acceptance: an unknown result shows the loading state.

#### CHG-C2-8 Keep the loader until a slow sale confirms and send an already sold card to the sold state

- Status: To do
- Target: REST; STACK-5X branch 0xEdouardEth/collectibles-5.8-social-data-service-hooks (step 5.2 provider and step 5.4 hooks)
- Rules: RES-021, RES-023
- Priority: P0
- Current behaviour: when the partner has not confirmed, `sellCard` ends with `SALE_PENDING`; REST then shows a warning with a "Check sale status" button (CollectiblesBatchReveal.tsx:510-525). A card already sold outside this device fails with `BUYBACK_UNAVAILABLE` ("This card can't be sold back anymore.") and the user stays on the revealed card.
- Required behaviour: if the sale is slow to confirm, the loader stays until it confirms, then the user lands on the sold screen. If the card was already sold, the user goes to the sold screen.
- Where to change: `confirmSale` and `checkSales` in CollectiblesBatchReveal.tsx:380-422; `handleSell` in CollectiblesReveal.tsx:418-461; C/providers/pack-partner/hooks/useBuybackOffer.ts (`retry` already calls `checkSales`); provider `sellCard` in C/providers/pack-partner/PackPartnerProvider.ts.
- How: while a sale of the displayed card is `pending`, keep the control in its loading state and call `CollectiblesController.checkSales({ address })` on an interval (reuse 1.5 s, the opening poll interval) while the screen is focused and online; move to the sold state when the journal entry becomes `completed`. For RES-023, when the sale fails with `BUYBACK_UNAVAILABLE`, read `pack/status` for the memo: a settled buyback there (`toPackStatus`, C/services/clients/PackPartnerApiClient.ts:323-326) means the card is already sold, so show the sold state with that amount. Tests: provider and hook tests for both cases; view test replacing "keeps the pending sale banner while Check sale status finds the sale still pending" (CollectiblesBatchReveal.view.test.tsx:468).
- Depends on: a decision on a timeout (RES-021 notes say none is defined).
- Audit: `audits/audit-C2-open-reveal-batch.md`
- Audit 2: M-11 (Audit 2 rules BB-004, BB-005, BB-006, BB-009, RPL-004 (Audit 2 CARD-01), BB-027, BB-034, BB-037 (Audit 2 CARD-02), BB-036, BB-038, BB-042, BB-043 (Audit 2 CARD-03), SOLD-007, BB-040, BB-041, SOLD-017, SOLD-018 (Audit 2 CARD-04), SOLD-010, SOLD-011, SOLD-014, SOLD-015, SOLD-016 (Audit 2 CARD-05))

#### CHG-C2-17 Auto-buyback toggle in the POC: correct label, info content with the pack rate, never prefilled

- Status: To do
- Target: REST
- Rules: AUTO-001, AUTO-002, AUTO-003, AUTO-005
- Priority: P0
- Current behaviour: label "Automatically sell common pulls" (locales/languages/en.json:5708; C/components/PackPurchaseSheet/PackPurchaseSheet.tsx:216-239), no info icon. "Buy again" on the summary reopens the sheet with `turbo: operation?.turbo` (CollectiblesBatchReveal.tsx:726). The value is sent to the partner (PackPurchaseSheet.tsx:133).
- Required behaviour: toggle labelled "Auto-buyback for Commons" with an info icon; the info states the buyback percentage of the pack taken from the pack's buyback rate, never a fixed 85%; off each time the sheet opens. Until GAC-107 is delivered the toggle changes nothing in the purchase (interim rule AUTO-003).
- Where to change: PackPurchaseSheet.tsx:216-239; en.json `collectibles.purchase.auto_sell_common`; CollectiblesBatchReveal.tsx:726.
- How: rename the string; add an info `ButtonIcon` opening a small sheet whose text uses `pack.instantBuybackPercent` (C/providers/pack-partner/types/packPartner.ts:43-44); pass `turbo: false` in the "Buy again" initial options. For AUTO-003 decide whether the POC keeps sending `turbo` (it already implements GAC-107) or gates it behind a flag until GAC-107 is specified. Tests: PackPurchaseSheet.test.tsx for the label, the info content with two different rates, and the default.
- Depends on: GAC-107 copy; AUTO-009 decision (same rate as manual buyback or a Turbo rate).
- Audit: `audits/audit-C2-open-reveal-batch.md`
- Audit 2: M-06 (Audit 2 rules FUND-001, FUND-002, FUND-003, FUND-004, FUND-007, FUND-010 (Audit 2 BUY-05), FEE-004, FEE-005, FEE-006, FEE-007, FEE-008, FEE-009, FEE-010, FEE-011 (Audit 2 BUY-06), FEE-013, FEE-011, FEE-015 (Audit 2 BUY-07), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), BUY-031, FUND-013, FUND-007 (Audit 2 BUY-09), ERR-001, ERR-015 (Audit 2 BUY-10), BUY-038, ERR-008 (Audit 2 BUY-11), BUY-041, BUY-009 (Audit 2 BUY-12), AUTO-005, AUTO-003 (Audit 2 BUY-13)). Audit 2: use the rate of the pack for the Turbo information, not a fixed 95 % / 85 % rate; no transactional Turbo before the GAC-107 criteria are validated.

#### CHG-D1-2 Keep the Collectibles row visible while loading and when the value is zero

- Status: To do
- Target: REST; MAIN through CHG-D1-1
- Rules: PORT-018, PORT-019
- Priority: P0
- Current behaviour: `H/components/HomepageBalanceBreakdown/HomepageBalanceBreakdown.tsx:39-47` renders a row only when `key === 'money'`, or the slice has a non-zero value, or its status is `error`. A loading Collectibles slice and an empty collection therefore have no row. The POC test `CollectiblesBalance.view.test.tsx:26-41` mounts `HomepageBalanceBreakdownRow` directly, outside this filter, so its loading and "$0.00" cases pass while the real Home shows nothing.
- Required behaviour: while loading, a placeholder for the value and for the percentage; with no card, "$0.00" (or the zero amount in the user's currency) and "0%"; the line is not hidden.
- Where to change: `HomepageBalanceBreakdown.tsx` (`visibleSliceKeys`), `HomepageBalanceBreakdownRow.tsx` (percentage placeholder).
- How: treat `collectibles` like `money` in the filter: `slice.isVisible && (key === 'money' || key === 'collectibles' || hasBalance || slice.status === 'error')`. `isVisible` is already false when the flag is off or the account group has no Solana account. In the row, when `slice.status === 'loading'`, render a small `Skeleton` in place of the percentage (today `percentageLabel` is null unless the status is `ready`, lines 140-146). At zero, `formatWithThreshold(0, ...)` already returns "0%" and `formatCurrency(0, currency)` the zero amount. Tests: `HomepageBalanceBreakdown.test.tsx` (row present for a loading and for a zero collectibles slice, rendered through `HomepageBalanceBreakdown`, not the row alone) and `CollectiblesBalance.view.test.tsx` ("updates to zero when the shared owned-cards query is invalidated after a sale" must expect a visible "$0.00" row).
- Depends on: nothing
- Audit: `audits/audit-D1-portfolio-collection-history.md`
- Audit 2: M-09 (Audit 2 rules COLL-013, PORT-005, COLL-023, COLL-024, COLL-038 (Audit 2 COLL-01), PORT-004, PORT-007, PORT-013, PORT-021, COLL-006, COLL-032 (Audit 2 COLL-02), PORT-019, PORT-020, COLL-028, COLL-029 (Audit 2 COLL-03), PORT-011, PORT-012, PORT-009 (Audit 2 COLL-04), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06))

#### CHG-D1-3 Show "-" when a Collectibles value is missing or cannot be loaded

- Status: To do
- Target: REST; MAIN through CHG-D1-1
- Rules: PORT-020, COLL-028, COLL-032, COLL-036, LIVE-027
- Priority: P0
- Current behaviour: the Home row prints the em dash U+2014 for `error` and `ineligible` (`HomepageBalanceBreakdownRow.tsx:149-151`). The Collection tile prints U+2014 for a missing Insured Value (`C/views/CollectiblesHome/CardsTab.tsx:267`). The Collection header prints U+2014 only when the currency rate is missing (`C/components/CollectionTransfer/CollectionValue.tsx:52-55`); when the cards read fails with no earlier read, `totalValue` is 0 and the header shows a formatted zero (`CardsTab.tsx:239,339-343`). On Home, a failed refresh keeps showing and counting the last known value, including a disk snapshot of any age (`C/hooks/useCollectiblesPortfolioValue.ts:17-18`).
- Required behaviour: "-" (hyphen) for the Home value when Collector Crypt data cannot be loaded, the value not counted in the total; "-" for the Collection value on API failure and during the arrival sequence when it cannot load, without the count-up animation; "-" in place of a missing Insured Value on a tile ("- · CGC 10").
- Where to change: `locales/languages/en.json` (one key, for example `collectibles.no_value: "-"`; PR 40550 already adds `collectibles.collection.no_value: "-"`, reuse that key when both land), `CardsTab.tsx`, `CollectionValue.tsx`, `HomepageBalanceBreakdownRow.tsx`.
- How: (1) `CardsTab` passes `hasValue={!(error && cards.length === 0)}` (or the `hasLoaded` flag of `usePackPartnerCards`) to `CollectionValue`; when false render the placeholder text and skip `ReplitCollectionAmount`. (2) Replace the two U+2014 literals with `strings('collectibles.no_value')`. (3) The Home glyph is shared by every Portfolio line: either switch only the `collectibles` key to the hyphen, or ask Design whether all lines move to the hyphen; do not change the other lines silently. (4) Tests: `CardsTab.test.tsx` "shows the mapped error without cached cards" must assert the "-" value; `CollectionValue.test.tsx`; `CollectiblesBalance.view.test.tsx` "reports an initial read error instead of a zero balance".
- Depends on: a product answer on whether the last known value may be reused after a failed refresh (PORT-020 note; the code reuses it today, see PORT-X02).
- Audit: `audits/audit-D1-portfolio-collection-history.md`
- Audit 2: M-01, M-09 (Audit 2 rules FND-058, DATA-026 (Audit 2 DATA-04), FND-060, DATA-020, API-130 (Audit 2 DATA-06), PORT-004, PORT-007, PORT-013, PORT-021, COLL-006, COLL-032 (Audit 2 COLL-02), COLL-013, PORT-005, COLL-023, COLL-024, COLL-038 (Audit 2 COLL-01), PORT-019, PORT-020, COLL-028, COLL-029 (Audit 2 COLL-03), PORT-011, PORT-012, PORT-009 (Audit 2 COLL-04), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06))
- Acceptance: a missing individual value shows "-" and contributes zero to the total; a total outage shows "-" and is excluded from the balance; a true empty collection shows zero; `insuredValue` 0 shows a real zero.

#### CHG-D2-2 Replace the tap and confirmation sheet with one swipe control

- Status: To do
- Target: REST
- Rules: BB-027, BB-028, BB-029, BB-030, BB-035, CARD-024
- Priority: P0 for the revealed card (GAC-79, sprint 2); the card page part is sprint 4 (GAC-92)
- Current behaviour: on the revealed card a tap on "Accept buyback · $X" (`C/views/CollectiblesReveal/CollectiblesReveal.tsx:573-590`) opens the bottom sheet `C/components/BuybackOffer/BuybackConfirmation.tsx` (title "Buyback", card thumbnail, amount, "{amount} USDC goes to your Solana balance and this card leaves your collection.", confirm button, "Done"), and a second tap sells. The card page does the same with a button labelled "Buyback · $X" (`C/views/CollectiblesCard/CollectiblesCard.tsx:276-285, 329-345`).
- Required behaviour: one swipe to the right on the control "Accept buyback · [amount]" sells, with no confirmation screen or sheet, on both surfaces. A tap alone does nothing. Prototype thresholds (candidates, Replit only): the swipe may start anywhere on the control; required travel = the larger of 30% of the control width and (distance from the touch point to the right edge minus 6% of the width); commit only if released at 95% or more of that travel; a short or leftward swipe springs back (about 320 ms); the control commits once and re-arms only if the sale fails. After the swipe the control shows a loader and cannot be swiped again.
- Where to change: new `C/components/BuybackOffer/BuybackSwipe.tsx` (react-native-gesture-handler pan plus reanimated), used by `CollectiblesReveal.tsx` and `CollectiblesCard.tsx`; remove `BuybackConfirmation` from the single-card paths (the batch summary keeps its own decision, BB-031).
- How: keep `handleSell` as the commit callback and keep the existing guards (`actionInFlight`, provider dedupe). Label on both surfaces: `collectibles.reveal.accept_buyback` ("Accept buyback · {{amount}}"); delete `collectibles_discovery.buyback_for`. Add an accessibility action "activate" with a hint string so the sale stays reachable without a drag (not specified by Jira: confirm with Design). Tests: component view tests for "tap does nothing", "short swipe does nothing", "full swipe calls sellCard once", "loader blocks a second swipe", "re-arms after a failure".
- Depends on: CHG-D2-1
- Verification: the defect was re-read in the code by a second pass after the audit.
- Audit: `audits/audit-D2-cards-buyback-transfer.md`
- Audit 2: M-11 (Audit 2 rules BB-004, BB-005, BB-006, BB-009, RPL-004 (Audit 2 CARD-01), BB-027, BB-034, BB-037 (Audit 2 CARD-02), BB-036, BB-038, BB-042, BB-043 (Audit 2 CARD-03), SOLD-007, BB-040, BB-041, SOLD-017, SOLD-018 (Audit 2 CARD-04), SOLD-010, SOLD-011, SOLD-014, SOLD-015, SOLD-016 (Audit 2 CARD-05)). Audit 2: a complete activation calls the guarded service; one submission lock shared by all views; keep the reviewed offer until the result; report an expired or changed offer or a lost ownership; show Sold and the final proceeds only after confirmation.
- Acceptance: an incomplete swipe sells nothing; two swipes or two screens never sell twice; a lost response goes to pending and reconciliation, never a second automatic sale; the amount comes from the confirmed receipt.

#### CHG-D2-7 Build the sold screen of the reveal as specified

- Status: To do
- Target: REST
- Rules: SOLD-007, SOLD-008, SOLD-009, SOLD-010, SOLD-011, BB-041
- Priority: P0 (GAC-79, sprint 2)
- Current behaviour: after a sale the reveal shows the "Sold" banner, the text "You received" and "$109.25" (`C/views/CollectiblesReveal/CollectiblesRevealContent.tsx:163-172`), a balance pill at the top right (`CollectiblesReveal.tsx:488-507`) and one button "Done" that goes to the Packs section of the Collectibles home (`CollectiblesReveal.tsx:388, 599-608`).
- Required behaviour: USDC balance pill at the top centre showing the USDC logo and the balance with two decimals and no currency symbol, as in "1,034.47", not tappable; close button at the top right that returns to the screen the user started from; "SOLD" ribbon; text "You received 109.25 USDC" with the amount actually received and two decimals; button "Open again" that returns to the starting screen and opens the Buy Bottom Sheet for the same pack, charging nothing without a new confirmation.
- Where to change: `CollectiblesRevealContent.tsx`, `CollectiblesReveal.tsx`, `C/components/CollectiblesMotion/ReplitSaleWallet.tsx`.
- How: add strings `collectibles.reveal.received_amount` "You received {{amount}} USDC" and `collectibles.reveal.open_again` "Open again"; format the amount with a two-decimal USDC formatter (CHG-D2-9); move the pill to the header title slot; pass the origin route in the reveal params and pop back to it on close; "Open again" pops to the origin and presents `PackPurchaseSheet` for `operation.packCode` with quantity 1. In a multi-pack purchase the button stays owned by the reveal chapter. View tests for the three exits.
- Depends on: CHG-D2-9
- Audit: `audits/audit-D2-cards-buyback-transfer.md`
- Audit 2: M-11 (Audit 2 rules BB-004, BB-005, BB-006, BB-009, RPL-004 (Audit 2 CARD-01), BB-027, BB-034, BB-037 (Audit 2 CARD-02), BB-036, BB-038, BB-042, BB-043 (Audit 2 CARD-03), SOLD-007, BB-040, BB-041, SOLD-017, SOLD-018 (Audit 2 CARD-04), SOLD-010, SOLD-011, SOLD-014, SOLD-015, SOLD-016 (Audit 2 CARD-05))

#### CHG-D2-9 Use one money format for amounts received and balances

- Status: To do
- Target: REST
- Rules: BB-005, BB-041, SOLD-008, CARD-041
- Priority: P0 (sprint 2 surfaces)
- Current behaviour: the receipt and the confirmation sheet use `formatPurchaseAmount` (`C/components/PackPurchaseSheet/packPurchaseAmounts.ts:9-10`), a dollar formatter that drops ".00", giving "$109" and the sentence "$109.25 USDC goes to your Solana balance…" (`collectibles.buyback_review.destination`). The balance pill uses `formatUsdcAmount` (`C/providers/pack-partner/utils/format.ts:40-52`): no thousands separator and up to 6 decimals. The buyback tile of the card page shows a USDC icon and a bare number (`C/components/CardDisplay/CardInformation.tsx:231-247`).
- Required behaviour: the offer before the sale is in USD ("Accept buyback · $109.25"); the amount received is in USDC with two decimals ("You received 109.25 USDC"); the balance is a number with two decimals and separators ("1,034.47"); a price or label drops ".00" on whole amounts, an amount where money moves always shows two decimals.
- Where to change: `C/providers/pack-partner/utils/format.ts` (add `formatUsdcReceipt(baseUnits)`: locale grouping, exactly two decimals, rounded down), `ReplitSaleWallet.tsx`, `CollectiblesRevealContent.tsx`, `CardInformation.tsx`.
- How: replace the three call sites; show the buyback offer of the card page with `formatUsd` and no USDC icon. Unit tests in `format.test.ts`: 109250000 gives "109.25", 109000000 gives "109.00", 1034470000 gives "1,034.47".
- Depends on: nothing
- Audit: `audits/audit-D2-cards-buyback-transfer.md`
- Audit 2: M-11 (Audit 2 rules BB-004, BB-005, BB-006, BB-009, RPL-004 (Audit 2 CARD-01), BB-027, BB-034, BB-037 (Audit 2 CARD-02), BB-036, BB-038, BB-042, BB-043 (Audit 2 CARD-03), SOLD-007, BB-040, BB-041, SOLD-017, SOLD-018 (Audit 2 CARD-04), SOLD-010, SOLD-011, SOLD-014, SOLD-015, SOLD-016 (Audit 2 CARD-05))

#### CHG-D2-11 Align buyback wording and the expired offer message

- Status: To do
- Target: REST
- Rules: BB-001, BB-026, BB-044, MKT-003, MKT-004
- Priority: P0 for the wording rule (sprint 2), P2 for the expired message (Replit only)
- Current behaviour: live strings still use other words: `collectibles.batch.confirm_count` "Sell {{count}} cards back?", `collectibles.batch.confirm_description`, `collectibles.card.confirm_sale` "Confirm sale", `collectibles.purchase.auto_sell_common` "Automatically sell common pulls", `collectibles.errors.buyback_unavailable` "This card can't be sold back anymore.". A sale refused after the deadline shows "The sale didn't go through" with that last sentence. User copy names the partner "Pack Partner" (`collectibles_discovery.marketplace_description` "Browse cards on Pack Partner", `collectibles_discovery.market_open_partner` "Open Pack Partner", `collectibles.card.view_on_pack_partner`). Unused keys remain: `collectibles.reveal.sell_back`, `collectibles.reveal.buyback_value`, `collectibles.card.sell_back`, `collectibles.card.sell_for`, `collectibles_discovery.history_bought_back`, `collectibles_discovery.status_bought_back`.
- Required behaviour: "Buyback", one word, in every label and action; never "Buy back" or "Sell back". The status word is "Sold". After the deadline the user is told the offer has expired and that the card is still in the collection (prototype copy, candidate: title "Buyback offer expired", body "The 72-hour buyback window has ended. Your card is still in your collection."). The toggle reads "Auto-buyback for Commons" (already `collectibles.buy_sheet.auto_buyback` on main). Partner name in user copy: "Collector Crypt" ("Browse cards on Collector Crypt", "Open Collector Crypt").
- Where to change: en.json; `C/utils/errorMessages.ts`; `C/hooks/useSellCard.ts`.
- How: rewrite the listed strings, delete the unused keys, map `BUYBACK_UNAVAILABLE` raised during a sale to the expired copy and refresh the offer read (already done by the provider). Run the i18n key check.
- Depends on: Design copy for the expired state
- Audit: `audits/audit-D2-cards-buyback-transfer.md`
- Audit 2: M-11 (Audit 2 rules BB-004, BB-005, BB-006, BB-009, RPL-004 (Audit 2 CARD-01), BB-027, BB-034, BB-037 (Audit 2 CARD-02), BB-036, BB-038, BB-042, BB-043 (Audit 2 CARD-03), SOLD-007, BB-040, BB-041, SOLD-017, SOLD-018 (Audit 2 CARD-04), SOLD-010, SOLD-011, SOLD-014, SOLD-015, SOLD-016 (Audit 2 CARD-05))

#### CHG-E2-10 Refresh the Home collectibles value each time Home loads

- Status: To do
- Target: REST
- Rules: DATA-009, ADR-015
- Priority: P0 (GAC-64 is sprint 2)
- Current behaviour: `useCollectiblesSlice` reads `usePackPartnerCards` once; later refreshes happen only on reconnect or explicit refetch (`C/hooks/useCollectiblesPortfolioValue.ts:12-22`, `PP/hooks/usePackPartnerCards.ts:63-70`).
- Required behaviour: "Collector Crypt updates Insured Values daily, so the value refreshes each time Home loads."
- Where to change: `app/components/Views/Homepage/BalanceBreakdown/hooks/slices/useCollectiblesSlice.ts` or `C/hooks/useCollectiblesPortfolioValue.ts`.
- How: call `useRefreshPackPartnerCards(enabled)` inside a `useFocusEffect` (skip the first focus, as MAIN's `CollectiblesSection.tsx:59-67` does) and include it in the Home pull-to-refresh. Keep the previous value while the refresh runs. Unit test on the hook: focus twice, expect two owned-cards reads.
- Depends on: nothing
- Audit: `audits/audit-E2-provider-data-flag.md`
- Audit 2: M-09 (Audit 2 rules COLL-013, PORT-005, COLL-023, COLL-024, COLL-038 (Audit 2 COLL-01), PORT-004, PORT-007, PORT-013, PORT-021, COLL-006, COLL-032 (Audit 2 COLL-02), PORT-019, PORT-020, COLL-028, COLL-029 (Audit 2 COLL-03), PORT-011, PORT-012, PORT-009 (Audit 2 COLL-04), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06))

#### CHG-A1-22 Decide the rarity colours and apply one palette

- Status: To do
- Target: REST
- Target: PENDING-MAIN PR 40774
- Rules: FND-016, FND-017
- Priority: Decision first
- Current behaviour: REST `RARITY_COLORS = { common: grey400, uncommon: orange300, rare: blue300, epic: yellow100 }` and the reveal effects use their own colours (`C/components/RarityTag/RarityTag.constants.ts:3-9`). PR 40774 uses epic `accent03-normal` (lime100), rare `accent01-normal` (orange400), uncommon `accent02-normal` (purple300), common `icon-alternative` (`C/utils/rarity.ts`).
- Required behaviour: one colour per rarity from the Design tier ladder, used everywhere including the reveal. The prototype values are Epic lime100, Rare orange300, Uncommon purple300, Common grey400, to be confirmed by Design.
- Where to change: `C/components/RarityTag/RarityTag.constants.ts` (REST); `C/utils/rarity.ts` (PR 40774); the reveal effect colour tables on REST.
- How: after Design confirms, keep a single exported map in one file used by badges, frames, dots, the revealed card glow and the reveal light. With the prototype values REST changes three entries and the PR changes rare from orange400 to orange300.
- Depends on: Design confirmation of the tier ladder
- Audit: `audits/audit-A1-foundations-nav-home.md`

#### CHG-A2-25 Use one empty and error placeholder on the Packs screen

- Status: To do
- Target: REST
- Rules: PACK-026, PACK-055
- Priority: Decision first (three Jira variants)
- Current behaviour: failure shows "We couldn't load the packs." with "Try again" (PacksTab.tsx:160-168); empty shows "No pack available right now." (en.json:5659, changed from main's "No packs available right now"); offline the screen renders nothing (PacksTab.tsx:154).
- Required behaviour: for a failed read or no open pack, with or without filters, the placeholder "No packs available right now" (GAC-74, GAC-87), unless the decision picks the GAC-67 variant ("No packs available" with "Check back soon or browse other packs.").
- Where to change: `PacksTab.tsx`, `en.json` `collectibles.packs.empty`.
- How: restore main's string; show the same placeholder for error and empty; render it offline too instead of `null`; keep a retry affordance only if the decision allows one.
- Depends on: decision PACK-026 (Corey Janssen, Benoit Mulocher)
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: M-07 (Audit 2 rules PACK-015, PACK-051, PACK-003, PACK-019, FND-020 (Audit 2 PACK-09), PACK-038, PACK-039 (Audit 2 PACK-10), PACK-040, PACK-041, PACK-046, PACK-047, PACK-048, PACK-050 (Audit 2 PACK-11), PACK-056, PACK-057, EPIC-006 (Audit 2 PACK-12), PACK-052, PACK-014 (Audit 2 PACK-13), EPIC-004, EPIC-005 (Audit 2 EPIC-01), EPIC-005 (Audit 2 EPIC-02), EPIC-015 (Audit 2 EPIC-03), EPIC-006, EPIC-007, EPIC-011, EPIC-017 (Audit 2 EPIC-04), PDET-016, PDET-017, PDET-018 (Audit 2 EPIC-05), EPIC-022, FND-040 (Audit 2 EPIC-06), EPIC-006 (Audit 2 EPIC-07))

#### CHG-A2-32 Remove the social footer from REST pack detail

- Status: To do
- Target: REST
- Rules: PDET-012 (FND-049)
- Priority: Decision first (expected outcome: remove)
- Current behaviour: `PackSocialFooter` shows "Opened by {{name}} and friends", "Top MetaMask buyer · {{name}}" or "{{name}} pulled an Epic card" above the "Open" button, with links to profiles (CollectiblesPack.tsx:400-408; CollectiblesPackSections.tsx:197-215).
- Required behaviour: no social element in v1.
- Where to change: `CollectiblesPack.tsx`, `CollectiblesPackSections.tsx`.
- How: remove the footer block and the `usePackSocialContext` call from this page, or put it behind the Social flag.
- Depends on: confirmation by Benoit Mulocher (PDET-012)
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: M-10, M-15 (Audit 2 rules PDET-002, PDET-006, PDET-007 (Audit 2 PACK-14), FND-019, PDET-009 (Audit 2 PACK-15), PDET-010 (Audit 2 PACK-16), PDET-024, PDET-025, PDET-026 (Audit 2 PACK-17), PDET-032, PDET-011, PDET-027 (Audit 2 PACK-18), PDET-031, FND-043 (Audit 2 PACK-19), PDET-004, PDET-012 (Audit 2 PACK-20), LIVE-003, LIVE-004, LIVE-005, LIVE-006, FND-041 (Audit 2 FEED-01), LIVE-007, LIVE-008, LIVE-011 (Audit 2 FEED-02), LIVE-013, LIVE-025 (Audit 2 FEED-03), LIVE-014, LIVE-017, LIVE-026, LIVE-027 (Audit 2 FEED-04), LIVE-021, HITS-012 (Audit 2 FEED-05), HITS-004, HITS-005 (Audit 2 FEED-06), HITS-007, HITS-008, HITS-009 (Audit 2 FEED-07), FND-049, SOC-001 (Audit 2 NAV-07), DEX-009 (Audit 2 NAV-08))

#### CHG-B32 Decide the "opened" line, then use the last-opening read or remove the line

- Status: To do
- Target: REST
- Target: STACK-5X (5.6 hooks)
- Rules: SOC-013, SOC-014, SOC-015, SOC-016, SOC-017, SOC-018
- Priority: Decision first
- Current behaviour: the visitor page prints "Opened by {{address}} · {{date}}" with a shortened Solana address and an absolute date for any opener (`R/views/CollectiblesPack/CollectiblesPublicCard.tsx:64-89,168-177`); the opener is the winner of the event the user tapped; `getCardStats` (last opening) is in the data service and unused; no relative time format exists.
- Required behaviour: not decided (postpone, ship mocked, or ship the time only). As written: "[name] opened · [time ago]" with an avatar, only when the last puller is a MetaMask user, hidden otherwise.
- Where to change: `CollectiblesPublicCard.tsx`, a new hook `useCardLastOpening(mint)` over `CollectiblesApiDataService:getCardStats`, a relative-time helper.
- How: if postponed, remove `openingContext` and the captions. If shipped with the time only, read `lastOpening.openedAt` and format it as "Just now", "[n]s ago", "[n]m ago", "[n]d ago" with new strings. A name needs a wallet-to-profile lookup that no backend offers today.
- Depends on: Product (GAC-85 is mid-edit).
- Audit: `audits/audit-B-discovery-social.md`

#### CHG-B33 Align the unified search after the decision

- Status: To do
- Target: REST
- Rules: SRCH-002, SRCH-004, SRCH-005, SRCH-007, SRCH-009
- Priority: Decision first
- Current behaviour: see the SRCH table: pack match without sub-category, card match without parallel and with pack code instead of pack name, corpus without recent pulls, "Clear search" does not refocus the field, card tile without "set · variant".
- Required behaviour: only if a unified search is kept, the Replit rules SRCH-003 to SRCH-010, with the Jira tiles.
- Where to change: `R/views/CollectiblesSearch/`.
- How: keep or delete the screen according to the decision; if kept, define its entry point and fix the listed gaps.
- Depends on: Product and Design.
- Audit: `audits/audit-B-discovery-social.md`

#### CHG-C1-25 Decide what happens to paid packs that were not revealed, then align retention

- Status: Partly done (2026-12-02): the provider and data stack support user-initiated index recovery. Production Mobile still needs the live Collectibles API client.
- Target: REST
- Rules: ERR-018, ERR-008
- Priority: Decision first
- Current behaviour: Unlock observes uncertain submissions. The wallet purchase list supplies recent unopened packs and the partner verifies the original memo and payment before opening. Completed receipts remain in session only.
- Required behaviour: Keep purchases recoverable from the index. When a pack can no longer be opened, show verified refunds in wallet history with the actual beneficiary.
- Where to change: Pack Partner provider, controller journal projection, Collectibles API client and home purchase notices.
- How: Use the buyer-or-recipient wallet history and a three-hour query window. Offer opening only to the buyer after checking the two-hour partner generation deadline. The static-client limitation is documented in PROV-024.
- Depends on: GAC-139 and the partner's opening deadline.
- Audit: `audits/audit-C1-buy-fund-errors.md`

#### CHG-C2-11 Hide opened but unrevealed cards from the Collection and the balances

- Status: To do
- Target: REST; STACK-5X branch 0xEdouardEth/collectibles-5.8-social-data-service-hooks (step 5.4, `usePackPartnerCards`)
- Rules: SEL-018, REV-008, RES-015
- Priority: Decision first
- Current behaviour: every pack is opened at the partner right after payment, so its card is returned by the owned-cards read at once. Nothing filters cards whose operation is `opened` and not `revealCompleted` (the flag is only read in C/providers/pack-partner/utils/operations.ts:33-48 and in the reveal views). A user who leaves a multi-pack flow, or who restarts the app before the reveal, can see the card, its rarity and its value in the Collection tab and in the Collectibles balance before the reveal.
- Required behaviour: SEL-018 says only revealed cards are holdings and the rarity must not be visible before the Rarity step. The rule is "Decision needed" together with ERR-018 and SKIP-018.
- Where to change: C/providers/pack-partner/hooks/usePackPartnerCards.ts (and the balance sum that uses the same read, C/utils/collectionValue.ts callers).
- How: exclude from the displayed list the mints of the account's operations with `status === 'opened'` and no `revealCompleted`, and include them again once the reveal is completed, skipped or dismissed. Do not change the provider read itself (rule PP-CARD-01: the partner is the source of ownership). Tests: hook tests in usePackPartnerCards.test.ts for hidden, then visible after `markPackRevealed({ completed: true })`.
- Depends on: decisions SEL-018, ERR-018, SKIP-018.
- Audit: `audits/audit-C2-open-reveal-batch.md`
- Audit 2: M-12 (Audit 2 rules RES-014, SOLD-004, REV-016, SKIP-007, RPL-006 (Audit 2 REV-01), SEL-002, SEL-004, SEL-005, SEL-008, SEL-010 (Audit 2 REV-02), SEL-012, SEL-002, SEL-006 (Audit 2 REV-03), OPEN-002, OPEN-003, OPEN-006, OPEN-008, OPEN-010 (Audit 2 REV-04), REV-001, REV-007, REV-008, REV-009, REV-014 (Audit 2 REV-05), SKIP-004, SKIP-005, SKIP-006, SKIP-009 (Audit 2 REV-06), RES-005, RES-007, RES-008, RES-009, RES-010, RES-012 (Audit 2 REV-07), RES-002, RES-003, RES-004, RES-034 (Audit 2 REV-08), RES-025, RES-027, RES-030, RES-031 (Audit 2 REV-09), RES-029, RES-033, RES-039 (Audit 2 REV-10), BATCH-006 (Audit 2 REV-11), BATCH-010, BATCH-011, BATCH-012, BATCH-013, BATCH-016 (Audit 2 REV-12), ERR-024, ERR-008, ERR-012 (Audit 2 REV-13))

#### CHG-D1-4 Decide how Collectibles enters the daily change, then implement it

- Status: To do (decision 7 of 2026-12-02: the Insured Value counts in the Home total and the daily change; the baseline method of the daily change in the presence of purchases, transfers and sales is still to define)
- Target: REST; MAIN through CHG-D1-1
- Rules: PORT-012, PORT-011
- Priority: Decision first
- Current behaviour: `H/BalanceBreakdown/utils/aggregateHero24hDelta.ts:5-10,19-26` adds the token delta and the perps delta only; Collectibles is "treated as flat". The percent denominator (`prevTotal = totalFiat - amount`, line 35) contains the collectibles value, so the percent is diluted while the amount ignores it.
- Required behaviour: changes in Insured Values count in the daily change ("+$123.45 Today"), if Legal allows the value in the total at all.
- Where to change: `C/hooks/useCollectiblesPortfolioValue.ts` (expose a start-of-day value), `useCollectiblesSlice.ts` (`value1dAgoFiat` or `delta`), `useBalanceBreakdown.ts` and `aggregateHero24hDelta.ts` (new `collectiblesFiatContribution` parameter, same pattern as perps).
- How: Collector Crypt gives current values only and no backend may store the value (PORT-010), so the baseline has to be kept on the device: persist per environment and address the first value read on a given local day in `CollectiblesController` state (for example `valueBaselines[address] = { day: 'YYYY-MM-DD', valueUsd }`), and report `delta = current - baseline` only when a baseline of the same day exists. Decide first: whether a card bought, sold or received during the day is a "change" (with a naive baseline it is), and what happens on the first day and after a reinstall (no baseline: contribute nothing).
- Depends on: Megan Au (Legal) for PORT-011 and PORT-012; Edouard Bougon for the baseline rule.
- Audit: `audits/audit-D1-portfolio-collection-history.md`
- Audit 2: M-09 (Audit 2 rules COLL-013, PORT-005, COLL-023, COLL-024, COLL-038 (Audit 2 COLL-01), PORT-004, PORT-007, PORT-013, PORT-021, COLL-006, COLL-032 (Audit 2 COLL-02), PORT-019, PORT-020, COLL-028, COLL-029 (Audit 2 COLL-03), PORT-011, PORT-012, PORT-009 (Audit 2 COLL-04), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06)). Audit 2: the Collectibles slice carries no daily change and its integration into the Home change was not shown; define and feed the daily change before showing a number; never compute PnL as value minus buyback, never add USDC twice. Audit 2 decision D-02 (method of the daily change) remains open after decision 7.

#### CHG-D1-27 Settle the content of a history row on the POC

- Status: To do
- Target: REST
- Rules: HIST-004, HIST-007, HIST-008, HIST-010, HIST-011
- Priority: Decision first for HIST-008 and HIST-010; P2 for the rest
- Current behaviour: 40 pt thumbnail, name, rarity badge, pack name, `toLocaleString()` date, " · Sold" suffix, no value, no grade, not greyed (`C/views/CollectiblesExplore/CollectiblesHistory.tsx:78-116`); a tap opens a preview for every row (`:130-141`); empty copy "No pack purchases yet."; title "Purchase history".
- Required behaviour (prototype rules): large 2:3 slab, name, "[year] [card set]", value, grader and grade, pack name or "Unknown pack", date like "Nov 17, 2026, 3:42 PM", no rarity badge; sold row greyed with " · Sold"; empty state "No packs opened yet" and "Cards you pull from packs will show up here."; one name for the page.
- Where to change: `CollectiblesHistory.tsx`, `C/views/CollectiblesExplore/ExploreState.tsx`, `en.json` (`collectibles_discovery.history`, `no_history`).
- How: reuse the Card List Item lines; format the date with `Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' })`; remove `RarityTag`; grey sold rows; for a row whose mint is in the owned-cards read, open the owner card page (`Routes.COLLECTIBLES.CARD`) instead of the preview once HIST-010 is decided. Year, set and grader are not fields of the indexed card (`pack.schema.ts:73-90`): read them from `card.metadata` or ask the API to project them.
- Depends on: HIST-002, HIST-008, HIST-010.
- Audit: `audits/audit-D1-portfolio-collection-history.md`

#### CHG-D2-21 Redeem and Marketplace hand-offs, and the Marketplace label

- Status: To do
- Target: REST
- Rules: RDM-001, RDM-003, RDM-006, MKT-001, MKT-003, MKT-004
- Priority: Decision first (RDM-001, MKT-002, RDM-006); then P2 (sprint 4)
- Current behaviour: "Redeem" and "Marketplace" in the card menu both open the partner page of the card in the MetaMask browser (`C/views/CollectiblesCard/CollectiblesCard.tsx:379-383`). The Market section is labelled "Market", is opened from a home shortcut, shows "Marketplace coming soon!" and "Discover your next grail or list cards" and a button "Open Pack Partner".
- Required behaviour: the fourth tab is labelled "Marketplace" and opens a "Coming soon" screen (already so on main). The card action "Marketplace" opens exactly the same content, with Back returning to the card. If RDM-001 lands on the coming soon option: title "Redeem", a gift icon, heading "Redemption is coming soon", body "Soon you'll be able to redeem this card and get the physical slab shipped to you. For now, visit Collector Crypt to learn how redemption works.", button "Open Collector Crypt" opening https://collectorcrypt.com/. Marketplace prototype copy (to confirm with Design): headline "Market coming soon", line "Until then, buy and list cards on Collector Crypt.", button "Open Collector Crypt" opening https://collectorcrypt.com/marketplace/cards.
- Where to change: `CollectiblesCard.tsx` (`onSelect`), new `C/views/CollectiblesCard/CardComingSoon.tsx`, `C/views/CollectiblesHome/MarketTab.tsx`, en.json, and the navigation of the POC (aligned on the four tabs of main, owned by the navigation chapter).
- How: push a coming soon screen for each action instead of calling `handleOpenPackPartner`; reuse `MarketTab` for the Marketplace action; rename `collectibles_discovery.market` usages to `collectibles.tabs.marketplace`.
- Depends on: decisions RDM-001, MKT-002, RDM-006; Design copy
- Audit: `audits/audit-D2-cards-buyback-transfer.md`
- Audit 2: M-13, M-15 (Audit 2 rules SOC-031, SOC-042 (Audit 2 FEED-08), SOC-013 (Audit 2 FEED-09), CARD-003, CARD-005, CARD-018, CARD-019, CARD-020 (Audit 2 CARD-06), CARD-023, CARD-024, CARD-025, CARD-026, CARD-029 (Audit 2 CARD-07), CARD-027, BB-014 (Audit 2 CARD-08), SPIN-002, SPIN-005, SPIN-007, SPIN-010, SPIN-013 (Audit 2 CARD-09), SPIN-007, SPIN-008 (Audit 2 CARD-10), RPL-001, RPL-004, RPL-006, CARD-032 (Audit 2 CARD-11), XFER-001, XFER-014, RDM-001, MKT-002 (Audit 2 CARD-12), FND-049, SOC-001 (Audit 2 NAV-07), DEX-009 (Audit 2 NAV-08)). Audit 2: redeem and marketplace follow the "coming soon" placeholder that is retained, not a demo link validated by default (Audit 2 decision D-08).

#### CHG-A1-16 Align the REST wheel with GAC-81

- Status: To do
- Target: REST
- Rules: POP-004, POP-011, POP-016, POP-021, POP-022, POP-023
- Priority: P1
- Current behaviour: the wheel shows every pack returned, ranked by openings (`OverviewTab.tsx:129-131,148`); the caption order is category and tier, name, social line, button (`PopularPackCarousel.tsx:114-146`); there is no "Powered by Collector Crypt" line; failure shows an error panel with retry and empty shows a text (`OverviewTab.tsx:219-232`); the loading skeleton replaces the button by a skeleton bar.
- Required behaviour: 10 packs, the most sold over 7 days, next in ranking replacing a closed one; caption order: name, "[category] · Tier [n]", "Open · [price]" button, "Powered by Collector Crypt" with an external link icon that opens the partner website in the browser; loading and failure: skeleton with a disabled "Open" button, no message.
- Where to change: `C/views/CollectiblesHome/OverviewTab.tsx`; `C/components/CollectiblesDiscovery/PopularPackCarousel.tsx`.
- How: `const popular = packs.slice(0, 10)` on the list sorted as in CHG-A1-14. Swap the two `Text` blocks so the name comes first. Add the attribution row from main (`C/components/PackCarousel.tsx:252-280`, strings `collectibles.carousel.powered_by`, `collectibles.carousel.provider`), opening `PACK_PARTNER_CONFIG.websiteUrl`. In the hero branch of `OverviewTab`, render `PopularPackCarouselSkeleton` for loading, error, empty and offline; change the skeleton to show a real disabled `CtaButton` labelled "Open". Tests: caption order, attribution link, skeleton on error.
- Depends on: CHG-A1-23
- Audit: `audits/audit-A1-foundations-nav-home.md`
- Audit 2: M-03 (Audit 2 rules HOME-005, HOME-006, HOME-007, HOME-022, HOME-025 (Audit 2 PACK-04), FND-011, HOME-012, HOME-013 (Audit 2 PACK-05), HOME-009, HOME-010 (Audit 2 PACK-06), POP-004, POP-006, POP-008, POP-009, POP-010, POP-019, POP-020 (Audit 2 PACK-07), POP-016, POP-021, POP-025 (Audit 2 PACK-08), FND-011, HOME-030, API-013, API-010 (Audit 2 DATA-03)). Audit 2: on the wheel, distinguish neighbour focus, central detail and purchase; no automatic rotation; no category quota or Replit favourites.

#### CHG-A1-17 Take the pack tier from the MetaMask mapping, not from the price

- Status: To do
- Target: REST
- Rules: POP-014, FND-032, FND-012
- Priority: P1
- Current behaviour: `C/utils/packClassification.ts:5-13` maps nine prices (25, 50, 75, 100, 250, 500, 1000, 2500, 5000) to Tier 1 to 9; `PopularPackCarousel.tsx:93` uses it. A new price point or a tier change needs an app release.
- Required behaviour: the category and the pack tier come from the MetaMask pack mapping, the same one used by the Packs tab and pack detail, and can change without an app release.
- Where to change: `C/services/clients/CollectiblesApiClient.ts` (`CataloguePack.tier: number | null`); `C/components/CollectiblesDiscovery/PopularPackCarousel.tsx`; remove `packTierNumber` once unused.
- How: read `selected.tier` from the catalogue; hide the " · Tier n" part when it is null. Keep `packTierNumber` only as a temporary fallback behind a comment naming the API change. Add the field to the mock client.
- Depends on: CHG-A1-25
- Audit: `audits/audit-A1-foundations-nav-home.md`

#### CHG-A1-19 Replace "Buy pack" by "Open pack"

- Status: To do
- Target: REST
- Rules: FND-050
- Priority: P1
- Current behaviour: `C/views/CollectiblesPack/CollectiblesPublicCard.tsx:188` uses `collectibles_discovery.buy_pack` = "Buy pack".
- Required behaviour: pack actions always say "Open"; the GAC-77 comment of 2026-11-23 renames "Buy pack" to "Open pack".
- Where to change: en.json `collectibles_discovery.buy_pack`; the call site.
- How: rename the key to `open_pack` with the value "Open pack"; update the test of `CollectiblesPublicCard`.
- Depends on: nothing
- Audit: `audits/audit-A1-foundations-nav-home.md`

#### CHG-A1-20 Show a neutral placeholder when pack art is missing or fails

- Status: To do
- Target: REST
- Rules: FND-034, HOME-022
- Priority: P1
- Current behaviour: `C/constants/packArtwork.ts:203` returns the Pokémon $25 image for any unknown pack; `C/components/PackArtwork/PackTileArtwork.tsx` and `NativePackFoil.tsx` have no error handling.
- Required behaviour: a failed or missing pack art is replaced by a neutral placeholder image and the pack stays tappable and purchasable.
- Where to change: `C/constants/packArtwork.ts` (`getCollectiblesPackArtwork`); `C/components/PackArtwork/PackTileArtwork.tsx`; `C/components/CollectiblesDiscovery/NativePackFoil.tsx`.
- How: make `image` optional and return none for unknown codes; in `PackTileArtwork` render `C/components/ArtworkFallback.tsx` when there is no image or after `onError`. Update `packArtwork.test` ("leaves the API title unchanged for unmapped identity") and business rule PP-CAT-05 in `docs/collectibles/pack-partner-business-rules.md`, which currently documents "the default artwork".
- Depends on: nothing
- Audit: `audits/audit-A1-foundations-nav-home.md`
- Audit 2: M-15 (Audit 2 rules FND-049, SOC-001 (Audit 2 NAV-07), DEX-009 (Audit 2 NAV-08))

#### CHG-A1-29 Stop ending a Home purchase inside Collectibles

- Status: To do
- Target: REST
- Rules: HOME-019
- Priority: P1
- Current behaviour: after a purchase started from a Home tile, `openReveal` navigates to the Collectibles stack with `[CollectiblesHome(initialTab: 'packs'), CollectiblesReveal]` (`H/Sections/Collectibles/CollectiblesSection.tsx:119-136`), so leaving the reveal lands on the Packs tab.
- Required behaviour: when the sheet opened from a Home tile is dismissed, or the flow it starts is finished, the user is back on MetaMask Home (until GAC-101, where "Keep card" lands on the Collection).
- Where to change: `H/Sections/Collectibles/CollectiblesSection.tsx` (`openReveal`).
- How: navigate to the reveal as the only route of the Collectibles stack (`routes: [{ name: CollectiblesReveal, params }]`, `index: 0`) so that closing it returns to Home. Confirm with the reveal chapter owner that every exit of the reveal pops rather than navigates to a tab. Add a view test.
- Depends on: reveal chapter decisions (GAC-78, GAC-101)
- Audit: `audits/audit-A1-foundations-nav-home.md`
- Audit 2: M-02 (Audit 2 rules FND-044, FND-045, FND-046 (Audit 2 NAV-01), HOME-002, NAV-002, NAV-003 (Audit 2 NAV-02), ONB-001, ONB-002, ONB-005 (Audit 2 NAV-03), NAV-015, NAV-016, NAV-019 (Audit 2 NAV-04), NAV-018, NAV-020, NAV-021 (Audit 2 NAV-05), NAV-023, NAV-024 (Audit 2 NAV-06))

#### CHG-A2-24 Reduce the sort sheet to the four Jira options and gate the Epic sort

- Status: To do (decision 7 of 2026-12-02: the "Epic vs Odds" option is no longer gated by Legal)
- Target: REST
- Rules: PACK-040, PACK-047, PACK-048, PACK-049, PACK-058 (FND-040, FND-042)
- Priority: P1; the Epic option is Decision first (Pending Legal)
- Current behaviour: six options in this order: "Lowest price", "Highest price", "Featured", "Highest purchase volume (7 days)", "Most opened (7 days)", "Longest relative Epic drought" (PacksTab.tsx:286-298; en.json `collectibles_discovery.sort_*`). In the Epic sort each tile gets "{{delta}} pulls vs. the average Epic interval", amber from ratio 1.1 and red from 1.5 (PacksTab.tsx:128-148).
- Required behaviour: exactly "Most popular", "Lowest price", "Highest price", "Epic vs Odds", one selected with a check. "Epic vs Odds" must not be released before Legal validates it. Nothing may suggest that an Epic is due.
- Where to change: `PacksTab.tsx`, `discoveryFilters.ts` (`PackSort`), `locales/languages/en.json`.
- How: keep `openedCount`, `priceAsc`, `priceDesc`, `epicRatio`; remove `featured` and `volume` from the sheet; rename the labels to the four Jira strings; hide `epicRatio` behind a remote flag that is off until Legal answers; delete the coloured delta line and the string `epic_interval_delta` (the word "drought" included). Tests in `CollectiblesHome.view.test.tsx`.
- Depends on: Legal (Megan Au) for the fourth option; CHG-A2-5
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: M-07 (Audit 2 rules PACK-015, PACK-051, PACK-003, PACK-019, FND-020 (Audit 2 PACK-09), PACK-038, PACK-039 (Audit 2 PACK-10), PACK-040, PACK-041, PACK-046, PACK-047, PACK-048, PACK-050 (Audit 2 PACK-11), PACK-056, PACK-057, EPIC-006 (Audit 2 PACK-12), PACK-052, PACK-014 (Audit 2 PACK-13), EPIC-004, EPIC-005 (Audit 2 EPIC-01), EPIC-005 (Audit 2 EPIC-02), EPIC-015 (Audit 2 EPIC-03), EPIC-006, EPIC-007, EPIC-011, EPIC-017 (Audit 2 EPIC-04), PDET-016, PDET-017, PDET-018 (Audit 2 EPIC-05), EPIC-022, FND-040 (Audit 2 EPIC-06), EPIC-006 (Audit 2 EPIC-07)). Audit 2 placed the motivating Epic display behind its open decision D-01 (Legal), with a neutral version available; decision 7 of 2026-12-02 validated Legal, so the full design applies.
- Conflict: Audit 2 wanted the motivating Epic display behind Legal decision D-01 with a neutral fallback; superseded by decision 7 of 2026-12-02 (Legal validated).

#### CHG-A2-28 Tidy the REST tile action and the filter controls

- Status: To do
- Target: REST
- Rules: PACK-022, PACK-038, PACK-045, PACK-053
- Priority: P1
- Current behaviour: with no Solana account "Open · [price]" opens pack detail (CollectiblesHome.tsx:148-149); the middle price option reads "$100 – $500"; an active button turns `PrimaryDefault` (PacksTab.tsx:200-218); a sort change replaces chips and buttons by skeleton tiles (PacksTab.tsx:156-158).
- Required behaviour: the button always opens the Buy Bottom Sheet (the sheet owns the missing-account case); label "$100-$500"; active button white; during a reload only the grid shows skeleton tiles.
- Where to change: `CollectiblesHome.tsx`, `PacksTab.tsx`, `en.json` `collectibles_discovery.price_100to500`.
- How: open the sheet without the account condition and let it show its own state; change the string; use the white active style per Design; render chips and controls outside the loading branch and pass the skeleton as the list content.
- Depends on: the buy sheet rules for a user without a Solana account (purchase chapter)
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: M-07 (Audit 2 rules PACK-015, PACK-051, PACK-003, PACK-019, FND-020 (Audit 2 PACK-09), PACK-038, PACK-039 (Audit 2 PACK-10), PACK-040, PACK-041, PACK-046, PACK-047, PACK-048, PACK-050 (Audit 2 PACK-11), PACK-056, PACK-057, EPIC-006 (Audit 2 PACK-12), PACK-052, PACK-014 (Audit 2 PACK-13), EPIC-004, EPIC-005 (Audit 2 EPIC-01), EPIC-005 (Audit 2 EPIC-02), EPIC-015 (Audit 2 EPIC-03), EPIC-006, EPIC-007, EPIC-011, EPIC-017 (Audit 2 EPIC-04), PDET-016, PDET-017, PDET-018 (Audit 2 EPIC-05), EPIC-022, FND-040 (Audit 2 EPIC-06), EPIC-006 (Audit 2 EPIC-07))

#### CHG-A2-29 Rename the three stats of pack detail and print "-" when one is missing

- Status: To do
- Target: REST
- Rules: PDET-007, PDET-011 (PDET-010 through CHG-A2-7)
- Priority: P1
- Current behaviour: labels "Buyback", "Avg. value", "Max. value"; a missing average prints a long dash; the other two are always printed (CollectiblesPackHero.tsx:90-103; en.json `collectibles.pack_detail.buyback`, `average_value`, `maximum_value`).
- Required behaviour: "Buyback rate", "Avg. card value", "Top card", in that order; a stat that cannot be loaded shows "-".
- Where to change: `CollectiblesPackHero.tsx`, `en.json`.
- How: add the three strings used by PR 40774 (`buyback_rate`, `avg_card_value`, `top_card`, `no_value`); print "-" for an undefined value; until CHG-A2-7 lands show "-" for "Top card" instead of the band bound. Update `CollectiblesPackHero.test.tsx`.
- Depends on: CHG-A2-7
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: M-10 (Audit 2 rules PDET-002, PDET-006, PDET-007 (Audit 2 PACK-14), FND-019, PDET-009 (Audit 2 PACK-15), PDET-010 (Audit 2 PACK-16), PDET-024, PDET-025, PDET-026 (Audit 2 PACK-17), PDET-032, PDET-011, PDET-027 (Audit 2 PACK-18), PDET-031, FND-043 (Audit 2 PACK-19), PDET-004, PDET-012 (Audit 2 PACK-20), LIVE-003, LIVE-004, LIVE-005, LIVE-006, FND-041 (Audit 2 FEED-01), LIVE-007, LIVE-008, LIVE-011 (Audit 2 FEED-02), LIVE-013, LIVE-025 (Audit 2 FEED-03), LIVE-014, LIVE-017, LIVE-026, LIVE-027 (Audit 2 FEED-04), LIVE-021, HITS-012 (Audit 2 FEED-05), HITS-004, HITS-005 (Audit 2 FEED-06), HITS-007, HITS-008, HITS-009 (Audit 2 FEED-07))

#### CHG-A2-30 Show the since-last-Epic rows and the "Odds by rarity" title

- Status: To do
- Target: REST
- Rules: PDET-016, PDET-017, PDET-018, PDET-020, PDET-002
- Priority: P1
- Current behaviour: block "Activity" with one large total, then four counts "Pulled in the last 24h" including Epic (CollectiblesPackSections.tsx:151-193); odds block titled "Rarity metrics" with an extra "Cards per pack 1" row (lines 108-146) and a "View odds" button under it (CollectiblesPack.tsx:346-353).
- Required behaviour: block "Cards pulled since last epic" with one row per rarity below Epic (Rare, Uncommon, Common: dot, name, count), no Epic row; block "Odds by rarity" with one row per rarity. A total is an open decision (PDET-018).
- Where to change: `CollectiblesPackSections.tsx`, `CollectiblesPack.tsx`, `en.json` (`rarity_metrics`, `activity`, `pulled_24h`, `cards_per_pack`).
- How: render the three rows from the per-rarity field of CHG-A2-6 with "-" while unknown; rename the odds title; remove the 24-hour counts, the "Cards per pack" row and the "View odds" entry unless product wants to keep the sheet (see PDET-X04). Update `CollectiblesPackSections.test.tsx`.
- Depends on: CHG-A2-6; decision PDET-018; Legal review PDET-019
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: M-10 (Audit 2 rules PDET-002, PDET-006, PDET-007 (Audit 2 PACK-14), FND-019, PDET-009 (Audit 2 PACK-15), PDET-010 (Audit 2 PACK-16), PDET-024, PDET-025, PDET-026 (Audit 2 PACK-17), PDET-032, PDET-011, PDET-027 (Audit 2 PACK-18), PDET-031, FND-043 (Audit 2 PACK-19), PDET-004, PDET-012 (Audit 2 PACK-20), LIVE-003, LIVE-004, LIVE-005, LIVE-006, FND-041 (Audit 2 FEED-01), LIVE-007, LIVE-008, LIVE-011 (Audit 2 FEED-02), LIVE-013, LIVE-025 (Audit 2 FEED-03), LIVE-014, LIVE-017, LIVE-026, LIVE-027 (Audit 2 FEED-04), LIVE-021, HITS-012 (Audit 2 FEED-05), HITS-004, HITS-005 (Audit 2 FEED-06), HITS-007, HITS-008, HITS-009 (Audit 2 FEED-07)). Audit 2: `CollectiblesPackSections.tsx` shows a since-Epic total with a `rarityCounts24h` breakdown, which is not the breakdown required; consume the A-03 breakdown and never replace it by 24 hours.
- Acceptance: an opening before the last Epic is excluded from the counters even if it is less than 24 hours old.

#### CHG-A2-31 Use the Jira Card List Item on REST pack detail

- Status: To do
- Target: REST
- Rules: PDET-015, PDET-036
- Priority: P1
- Current behaviour: `DiscoveryCard` with `CardSummary`: title is the Set (name as fallback), no "[year] [card set]" line, value next to an outlined grading pill, rarity as a tinted wash, missing value omitted (rest:C/components/CardDisplay/CardSummary.tsx; cardLabels.ts:8-10; RarityArtworkSurface.tsx).
- Required behaviour: slab image in a frame coloured by rarity; card name; "[year] [card set]"; "[Insured Value] · [grader] [grade]" as plain text; "-" for a missing value; no chip.
- Where to change: `CollectiblesPackInventory.tsx`, `CollectiblesPackSections.tsx` (use one Card List Item component).
- How: adopt `CardListItem` from PR 40774 (with CHG-A2-17 applied) for both lists; keep `ReplitPullArrival` only if the flip animation is specified for pack detail (it is not, PDET-014 note). Update `DiscoveryCard.test.tsx` and `CardSummary.test.tsx` or retire them.
- Depends on: the discovery chapter owner of the Card List Item; CHG-A2-17
- Audit: `audits/audit-A2-packs-pack-detail.md`

#### CHG-A2-33 Give REST pack detail the unavailable, loading and error states of GAC-88

- Status: To do
- Target: REST
- Rules: PDET-032, PDET-033, PDET-034
- Priority: P1
- Current behaviour: loading shows a hero skeleton and a skeleton bar instead of the button (CollectiblesPack.tsx:204-254); a failed read or an unlisted pack both replace the page by a warning banner with "Try again" and no button (lines 255-267).
- Required behaviour: each block shows a skeleton and "Open" is disabled until the price has loaded; on a data failure an error message and a disabled button; on an unavailable pack the page with a message and a disabled button.
- Where to change: `CollectiblesPack.tsx`.
- How: always render the footer with the button, disabled while `isLoading`, on error, or when the pack is unavailable; add section skeletons for the lists and rows; distinguish "failed" from "unavailable" using CHG-A2-10. Update `CollectiblesPack.view.test.tsx`.
- Depends on: CHG-A2-10
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: M-10 (Audit 2 rules PDET-002, PDET-006, PDET-007 (Audit 2 PACK-14), FND-019, PDET-009 (Audit 2 PACK-15), PDET-010 (Audit 2 PACK-16), PDET-024, PDET-025, PDET-026 (Audit 2 PACK-17), PDET-032, PDET-011, PDET-027 (Audit 2 PACK-18), PDET-031, FND-043 (Audit 2 PACK-19), PDET-004, PDET-012 (Audit 2 PACK-20), LIVE-003, LIVE-004, LIVE-005, LIVE-006, FND-041 (Audit 2 FEED-01), LIVE-007, LIVE-008, LIVE-011 (Audit 2 FEED-02), LIVE-013, LIVE-025 (Audit 2 FEED-03), LIVE-014, LIVE-017, LIVE-026, LIVE-027 (Audit 2 FEED-04), LIVE-021, HITS-012 (Audit 2 FEED-05), HITS-004, HITS-005 (Audit 2 FEED-06), HITS-007, HITS-008, HITS-009 (Audit 2 FEED-07))
- Acceptance: an outage of one section leaves the rest of the page usable; missing art keeps the card with a fallback.

#### CHG-A2-34 Show "See more" after an idle delay and drop the "Show more cards" button

- Status: To do
- Target: REST
- Rules: PDET-031, PDET-025
- Priority: P1 for the button, Decision first for the delay
- Current behaviour: "See more" is visible on arrival and never returns after the first 16 px of scroll (CollectiblesPack.tsx:81,288-292,422-438); the inventory footer shows a "Show more cards" button in addition to infinite scroll (CollectiblesPackInventory.tsx:89-97).
- Required behaviour: the hint appears after a few seconds without interaction, scrolls to the next section when tapped and disappears when the user scrolls; more cards load on scroll with skeleton tiles, with no button.
- Where to change: `CollectiblesPack.tsx`, `CollectiblesPackInventory.tsx`, string `collectibles.pack_detail.inventory_more`.
- How: start hidden and show after an idle timer (PR 40774 uses 4000 ms, the prototype 6 s, a design note 2.5 s); scroll to the next section offset rather than to the hero height; delete the `hasMore` button branch.
- Depends on: decision PDET-031 on the number of seconds (Amanda Mahoney-Fernandes)
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: M-10 (Audit 2 rules PDET-002, PDET-006, PDET-007 (Audit 2 PACK-14), FND-019, PDET-009 (Audit 2 PACK-15), PDET-010 (Audit 2 PACK-16), PDET-024, PDET-025, PDET-026 (Audit 2 PACK-17), PDET-032, PDET-011, PDET-027 (Audit 2 PACK-18), PDET-031, FND-043 (Audit 2 PACK-19), PDET-004, PDET-012 (Audit 2 PACK-20), LIVE-003, LIVE-004, LIVE-005, LIVE-006, FND-041 (Audit 2 FEED-01), LIVE-007, LIVE-008, LIVE-011 (Audit 2 FEED-02), LIVE-013, LIVE-025 (Audit 2 FEED-03), LIVE-014, LIVE-017, LIVE-026, LIVE-027 (Audit 2 FEED-04), LIVE-021, HITS-012 (Audit 2 FEED-05), HITS-004, HITS-005 (Audit 2 FEED-06), HITS-007, HITS-008, HITS-009 (Audit 2 FEED-07))

#### CHG-A2-35 Open the right card details page from a pack detail card

- Status: To do
- Target: REST
- Rules: PDET-028 (FND-050)
- Priority: P1
- Current behaviour: every card opens the `CollectiblesPublicCard` modal with a "Buy pack" button (rest:C/views/CollectiblesPack/CollectiblesPublicCard.tsx:91,186-190; en.json `collectibles_discovery.buy_pack`); a card the user owns is treated like any other.
- Required behaviour: the card details page for a card the user does not own, or the card in the user's Collection when it is theirs; the pack action is worded "Open pack".
- Where to change: `CollectiblesPack.tsx` (`setSelectedCard`), `CollectiblesPublicCard.tsx`, `en.json`.
- How: compare the mint with the owned cards read (`usePackPartnerCards`) and navigate to `Routes.COLLECTIBLES.CARD` with the mint when owned; rename the string to "Open pack".
- Depends on: the card details chapter (GAC-85, GAC-90)
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: M-13 (Audit 2 rules SOC-031, SOC-042 (Audit 2 FEED-08), SOC-013 (Audit 2 FEED-09), CARD-003, CARD-005, CARD-018, CARD-019, CARD-020 (Audit 2 CARD-06), CARD-023, CARD-024, CARD-025, CARD-026, CARD-029 (Audit 2 CARD-07), CARD-027, BB-014 (Audit 2 CARD-08), SPIN-002, SPIN-005, SPIN-007, SPIN-010, SPIN-013 (Audit 2 CARD-09), SPIN-007, SPIN-008 (Audit 2 CARD-10), RPL-001, RPL-004, RPL-006, CARD-032 (Audit 2 CARD-11), XFER-001, XFER-014, RDM-001, MKT-002 (Audit 2 CARD-12))

#### CHG-B15 Open the owner page when a discovery tile shows a card the user holds

- Status: To do
- Target: REST
- Rules: LIVE-021, LIVE-032, HITS-012
- Priority: P1
- Current behaviour: every tile of "Just opened", "Greatest hits" and the pack detail row opens the visitor page (`OverviewTab.tsx:188,260,367-372`, `CollectiblesPack.tsx:322-326`).
- Required behaviour: the visitor version if the user does not own the card, the card in their Collection if the card is theirs.
- Where to change: the `onPress` handlers of the three rows.
- How: read the held cards with `usePackPartnerCards({ enabled })` as the search screen does (`R/views/CollectiblesSearch/CollectiblesSearch.tsx:88,265-270`); when `card.mint` is held, navigate to `Routes.COLLECTIBLES.CARD` with the mint, else open `DiscoveryCardDetail`. "Theirs" means the selected account until Product says otherwise. Add view tests for both branches.
- Depends on: the open point of LIVE-021 on which accounts count.
- Audit: `audits/audit-B-discovery-social.md`
- Audit 2: M-13 (Audit 2 rules SOC-031, SOC-042 (Audit 2 FEED-08), SOC-013 (Audit 2 FEED-09), CARD-003, CARD-005, CARD-018, CARD-019, CARD-020 (Audit 2 CARD-06), CARD-023, CARD-024, CARD-025, CARD-026, CARD-029 (Audit 2 CARD-07), CARD-027, BB-014 (Audit 2 CARD-08), SPIN-002, SPIN-005, SPIN-007, SPIN-010, SPIN-013 (Audit 2 CARD-09), SPIN-007, SPIN-008 (Audit 2 CARD-10), RPL-001, RPL-004, RPL-006, CARD-032 (Audit 2 CARD-11), XFER-001, XFER-014, RDM-001, MKT-002 (Audit 2 CARD-12))

#### CHG-B18 Bring "Greatest hits" of the POC in line with GAC-84

- Status: To do
- Target: REST
- Rules: HITS-002, HITS-003, HITS-009, HITS-011, EXPL-014
- Priority: P1
- Current behaviour: tappable heading with a chevron and a full-page grid (`OverviewTab.tsx:310-313`), a subtitle under the heading (`:314-320`), 8 or 4 tiles (`:177`), no scroll guard, and a caption with the opening date and the recipient address on the full page (`R/views/CollectiblesExplore/CollectiblesGreatestHits.tsx:20-30`).
- Required behaviour: plain heading, no chevron, no "see all" page, no subtitle; 20 cards, highest Insured Value first; no animation; nothing moves while the user scrolls, the refresh applies when the row is back at its start; the tile is the unmodified Card List Item.
- Where to change: `OverviewTab.tsx:174-193,307-340`; `R/views/CollectiblesExplore/CollectiblesExplore.tsx:62-64`; `CollectiblesGreatestHits.tsx`.
- How: drop `onPress` and the subtitle `Text`; render all returned items; keep a `displayed` state that copies `hits.data` only while the horizontal offset is under 4 px and applies the pending list when the row returns to its start; remove the `greatest-hits` explore screen (or leave it unreachable). Update `OverviewTab.view.test.tsx` and `CollectiblesExplore.view.test.tsx`.
- Depends on: CHG-B3, CHG-B4, CHG-B19.
- Audit: `audits/audit-B-discovery-social.md`
- Audit 2: M-10 (Audit 2 rules PDET-002, PDET-006, PDET-007 (Audit 2 PACK-14), FND-019, PDET-009 (Audit 2 PACK-15), PDET-010 (Audit 2 PACK-16), PDET-024, PDET-025, PDET-026 (Audit 2 PACK-17), PDET-032, PDET-011, PDET-027 (Audit 2 PACK-18), PDET-031, FND-043 (Audit 2 PACK-19), PDET-004, PDET-012 (Audit 2 PACK-20), LIVE-003, LIVE-004, LIVE-005, LIVE-006, FND-041 (Audit 2 FEED-01), LIVE-007, LIVE-008, LIVE-011 (Audit 2 FEED-02), LIVE-013, LIVE-025 (Audit 2 FEED-03), LIVE-014, LIVE-017, LIVE-026, LIVE-027 (Audit 2 FEED-04), LIVE-021, HITS-012 (Audit 2 FEED-05), HITS-004, HITS-005 (Audit 2 FEED-06), HITS-007, HITS-008, HITS-009 (Audit 2 FEED-07)). Audit 2: Core Greatest Hits (inventory) and Advanced Greatest Hits (real openings) are two distinct phases; the Advanced client already uses real openings, which does not mean the Core placeholder of GAC-84 had to use that source at its first merge. State the phase and the window explicitly; Advanced ranks by value at opening, refresh every 60 seconds and on return, no v1 animation, no replacement under the finger. Audit 2 decision D-06 (default window) is open.
- Acceptance: a change of current value does not change the historical ranking of Advanced Greatest Hits.

#### CHG-B23 Stop showing other users' sale status and proceeds, and show the owner on the visitor page

- Status: To do
- Target: REST
- Rules: SOC-027, SOC-028, SOC-031
- Priority: P1
- Current behaviour: on any profile, sold cards carry a "Sold" banner and the sale amount (`R/views/CollectiblesExplore/ProfileCollectibles.tsx:198-212`), and the visitor page of such a card shows "Sold" and "Sale proceeds" (`R/views/CollectiblesPack/CollectiblesPublicCard.tsx:146-166`). The visitor page passes no owner to `CardInformation` (`:179`), so the owner row is empty.
- Required behaviour: on another person's cards: name, value (the Insured Value) and grading, no status, no sold or redeemed section; nothing about what the other person paid, their buyback offer or their P&L; the owner shown as a Solana address.
- Where to change: `ProfileCollectibles.tsx:195-229`, `CollectiblesPublicCard.tsx`, `DiscoveryCardDetail.tsx`.
- How: pass `soldLabel`, `displayValue` and `saleReceipt` only when `isOwnProfile`; for other profiles show the insured value and decide with Product whether sold cards are listed at all (open point of SOC-027: holdings or pull history); pass the current owner address to `CardInformation` once a source exists. Update `CollectiblesExplore.view.test.tsx` and `CollectiblesPublicCard.view.test.tsx`.
- Depends on: a source for the current owner of a card (card chapter); CHG-B24.
- Audit: `audits/audit-B-discovery-social.md`
- Audit 2: M-13 (Audit 2 rules SOC-031, SOC-042 (Audit 2 FEED-08), SOC-013 (Audit 2 FEED-09), CARD-003, CARD-005, CARD-018, CARD-019, CARD-020 (Audit 2 CARD-06), CARD-023, CARD-024, CARD-025, CARD-026, CARD-029 (Audit 2 CARD-07), CARD-027, BB-014 (Audit 2 CARD-08), SPIN-002, SPIN-005, SPIN-007, SPIN-010, SPIN-013 (Audit 2 CARD-09), SPIN-007, SPIN-008 (Audit 2 CARD-10), RPL-001, RPL-004, RPL-006, CARD-032 (Audit 2 CARD-11), XFER-001, XFER-014, RDM-001, MKT-002 (Audit 2 CARD-12))

#### CHG-C1-21 Rename the POC repeat and visitor entries and reset the quantity to 1

- Status: To do
- Target: REST
- Rules: BUY-005, BUY-006, BUY-015, BUY-042
- Priority: P1
- Current behaviour: public card button "Buy pack" (R: `CollectiblesPublicCard.tsx:188`), targeting the cheapest pack of the category when the source pack is unknown (`discoveryPack.ts:16-26`); batch results button "Buy again" reopening the sheet with the previous quantity and Turbo (`CollectiblesBatchReveal.tsx:726`).
- Required behaviour: "Open pack" for the pack the card was pulled from, disabled when that pack is unavailable or unknown; "Open again" after a sold single result, returning to the screen the purchase started from, sheet at quantity 1; "Discover packs" opening the Packs tab when the pack is unknown or closed.
- Where to change: `en.json` (`collectibles_discovery.buy_pack`, `collectibles.batch.buy_again`), `discoveryPack.ts`, `DiscoveryCardDetail.tsx`, `CollectiblesBatchReveal.tsx`.
- How: return only `source` as the purchase target; render the button disabled when `source` is undefined; drop `initialOptions` at :726. Update the view tests "reviews buy again instead of buying immediately".
- Depends on: GAC-85 body update ("Buy pack" versus "Open pack").
- Audit: `audits/audit-C1-buy-fund-errors.md`
- Audit 2: M-05 (Audit 2 rules BUY-001, BUY-002 (Audit 2 BUY-01), BUY-015, AUTO-002, SKIP-013, FUND-011, ERR-001 (Audit 2 BUY-02), BUY-016, BUY-017, BUY-018, BUY-020, BUY-021, BUY-022 (Audit 2 BUY-03), FEE-001, FEE-002, BUY-035 (Audit 2 BUY-04), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), ERR-001, ERR-015 (Audit 2 BUY-10))

#### CHG-C2-6 Add the keep sequence before the Collection opens

- Status: To do
- Target: REST
- Rules: RES-027, RES-028, RES-029, RES-030, RES-038
- Priority: P1
- Current behaviour: "Keep card" measures the slab, starts the card flight and navigates at once (CollectiblesBatchReveal.tsx:352-375). No button state, no "72h" line, no sound, no haptic.
- Required behaviour: on tap the button shows a short loader "Keeping card..." (the catalogue writes it with a single ellipsis character), then a check mark and "Added to collection"; at the same time "Accept buyback" is replaced by the line "72h to accept buyback" (only in this sequence). About 2 seconds after "Added to collection" appears, the Collection tab opens with the kept card first. A landing sound with a soft haptic pulse plays as the card lands; a second sound without haptic plays as the collection value updates; silent mode and the haptic setting are respected. Repeated taps are ignored.
- Where to change: `BatchCardResult` and `keepAndClose` in CollectiblesBatchReveal.tsx; footer of CollectiblesRevealContent.tsx; C/components/CollectionTransfer/CollectionTransferProvider.tsx for the landing callback (`onCardLanded` exists at 137-147).
- How: add a local phase `idle`, `keeping` (600 ms in the prototype), `added` (about 2000 ms), then navigate. Use `playImpact` from `app/util/haptics` for the landing pulse (add a dedicated moment through the haptics catalogue process). Strings: `collectibles.reveal.keeping_card`, `collectibles.reveal.added_to_collection`, `collectibles.reveal.buyback_window_line` ("72h to accept buyback"). Tests: view test with fake timers for the three states and for ignored repeated taps.
- Depends on: durations and sound assets from Design (open points of GAC-101); GAC-119 and GAC-123 assets.
- Audit: `audits/audit-C2-open-reveal-batch.md`
- Audit 2: M-12 (Audit 2 rules RES-014, SOLD-004, REV-016, SKIP-007, RPL-006 (Audit 2 REV-01), SEL-002, SEL-004, SEL-005, SEL-008, SEL-010 (Audit 2 REV-02), SEL-012, SEL-002, SEL-006 (Audit 2 REV-03), OPEN-002, OPEN-003, OPEN-006, OPEN-008, OPEN-010 (Audit 2 REV-04), REV-001, REV-007, REV-008, REV-009, REV-014 (Audit 2 REV-05), SKIP-004, SKIP-005, SKIP-006, SKIP-009 (Audit 2 REV-06), RES-005, RES-007, RES-008, RES-009, RES-010, RES-012 (Audit 2 REV-07), RES-002, RES-003, RES-004, RES-034 (Audit 2 REV-08), RES-025, RES-027, RES-030, RES-031 (Audit 2 REV-09), RES-029, RES-033, RES-039 (Audit 2 REV-10), BATCH-006 (Audit 2 REV-11), BATCH-010, BATCH-011, BATCH-012, BATCH-013, BATCH-016 (Audit 2 REV-12), ERR-024, ERR-008, ERR-012 (Audit 2 REV-13)). Audit 2: Keep, then "Keeping", then "Added" for two seconds, then Collection; the initial offer is kept.

#### CHG-C2-10 Use neutral white light at the cut and keep rarity cues out of everything before the Rarity step

- Status: To do
- Target: REST
- Rules: OPEN-008, OPEN-013, REV-008, REV-022
- Priority: P1
- Current behaviour: the seam of the cut is drawn with `stroke: var(--po-gold)` and `.po-root{--po-gold: var(--rarity-epic)}` (BUNDLE `mH` and its CSS), the Epic yellow, for every card. Four reveal haptic moments scale with rarity (Soft, Medium, Rigid, Heavy: app/util/haptics/vendorPlayback.ts:34-37) and their documentation pairs them with the "opening burst" (app/util/haptics/README.md:36-39). They are not called anywhere today.
- Required behaviour: the light from the cut is neutral white whatever the card. The rarity colour, and any rarity-dependent sound, haptic or timing, may only appear from the Rarity step on.
- Where to change: Replit source of the pack opening scene (seam stroke and `--po-gold` usage), then regenerate `BUNDLE`; app/util/haptics/README.md and app/util/haptics/catalog.ts:123-137.
- How: draw the seam in white (in the forced dark theme of the reveal `var(--color-text-default)` is white; use an explicit white token to stay theme independent). In the haptics catalogue, either remove the four rarity moments until REV-022 is decided, or rename them and document that they may only fire at or after the "rarity" phase; add a `phase` message to the web bridge (C/components/CollectiblesMotion/CollectiblesMotion.types.ts `parseMotionMessage`) if native haptics must sync with that phase. Tests: bundle smoke assertion on the seam colour; a unit test that no rarity-keyed moment is played before the "rarity" phase message.
- Depends on: REV-022 decision (sound and haptic design); REV-024 (Legal review of the Rarity step).
- Audit: `audits/audit-C2-open-reveal-batch.md`
- Audit 2: M-12 (Audit 2 rules RES-014, SOLD-004, REV-016, SKIP-007, RPL-006 (Audit 2 REV-01), SEL-002, SEL-004, SEL-005, SEL-008, SEL-010 (Audit 2 REV-02), SEL-012, SEL-002, SEL-006 (Audit 2 REV-03), OPEN-002, OPEN-003, OPEN-006, OPEN-008, OPEN-010 (Audit 2 REV-04), REV-001, REV-007, REV-008, REV-009, REV-014 (Audit 2 REV-05), SKIP-004, SKIP-005, SKIP-006, SKIP-009 (Audit 2 REV-06), RES-005, RES-007, RES-008, RES-009, RES-010, RES-012 (Audit 2 REV-07), RES-002, RES-003, RES-004, RES-034 (Audit 2 REV-08), RES-025, RES-027, RES-030, RES-031 (Audit 2 REV-09), RES-029, RES-033, RES-039 (Audit 2 REV-10), BATCH-006 (Audit 2 REV-11), BATCH-010, BATCH-011, BATCH-012, BATCH-013, BATCH-016 (Audit 2 REV-12), ERR-024, ERR-008, ERR-012 (Audit 2 REV-13))

#### CHG-C2-13 Slash screen: add the inactivity hint, the announcements and an accessible way to open the pack

- Status: To do
- Target: REST
- Rules: OPEN-002, OPEN-006, OPEN-010, OPEN-017, OPEN-018, REV-027
- Priority: P1 (OPEN-017: Decision first)
- Current behaviour: no hint. "Pack {{current}} of {{total}}" is plain visible text, also for one pack (PackReveal.tsx:57-59). Nothing is announced. The web layer accepts a stroke anywhere and cuts along the first-to-last line; its keyboard handler cannot be reached on a phone.
- Required behaviour: after a few seconds without a slash a hint animation shows the swipe. "Pack {index} of {total}" is announced before each pack of a multi-pack purchase; "Opening pack" when the pack opens; "Card revealed: {name}" when the card is revealed. The cut follows the average line of the swipe across the pack. Whether a non-gesture alternative exists is undecided.
- Where to change: PackReveal.tsx; C/hooks/useAnnounce.ts (already exists); Replit slash source (bundled as `aH`, `E4`).
- How: start a timer when the slash screen becomes active and show the hint after the delay given by Design; announce through `useAnnounce`; hide the counter text when `total === 1`; fit the tear to the sampled points (least squares over the stroke) instead of the two end points; if an alternative is approved, expose `window.collectiblesOpen` next to `window.collectiblesSkip` in the bundle and call it from a native accessibility action. Strings: `collectibles.reveal.opening_pack` ("Opening pack"), `collectibles.reveal.card_revealed` ("Card revealed: {{name}}"). Tests: PackReveal unit tests with fake timers and announcement spies.
- Depends on: hint delay and design (OPEN-010); OPEN-017 decision.
- Audit: `audits/audit-C2-open-reveal-batch.md`
- Audit 2: M-12 (Audit 2 rules RES-014, SOLD-004, REV-016, SKIP-007, RPL-006 (Audit 2 REV-01), SEL-002, SEL-004, SEL-005, SEL-008, SEL-010 (Audit 2 REV-02), SEL-012, SEL-002, SEL-006 (Audit 2 REV-03), OPEN-002, OPEN-003, OPEN-006, OPEN-008, OPEN-010 (Audit 2 REV-04), REV-001, REV-007, REV-008, REV-009, REV-014 (Audit 2 REV-05), SKIP-004, SKIP-005, SKIP-006, SKIP-009 (Audit 2 REV-06), RES-005, RES-007, RES-008, RES-009, RES-010, RES-012 (Audit 2 REV-07), RES-002, RES-003, RES-004, RES-034 (Audit 2 REV-08), RES-025, RES-027, RES-030, RES-031 (Audit 2 REV-09), RES-029, RES-033, RES-039 (Audit 2 REV-10), BATCH-006 (Audit 2 REV-11), BATCH-010, BATCH-011, BATCH-012, BATCH-013, BATCH-016 (Audit 2 REV-12), ERR-024, ERR-008, ERR-012 (Audit 2 REV-13)). Audit 2: one slash per pack.

#### CHG-C2-14 Build the pack selection wheel

- Status: To do
- Target: REST
- Rules: SEL-001 to SEL-017, SEL-020, OPEN-011, BATCH-002
- Priority: P1
- Current behaviour: none. After the loading state the first slash screen shows directly.
- Required behaviour: after a confirmed purchase, once per purchase and before the first pack, a horizontal wheel titled "Tap a pack or take a spin" shows the purchased pack art repeated (decorative count). A swipe spins it; tapping the centre pack chooses it and opens the slash screen; tapping a side pack only centres it; settling never chooses. "Skip" top right, no close icon. Not shown when "Skip reveals" is on. No copy or animation suggests a luckier pack. A neutral placeholder pack if the art fails.
- Where to change: new `C/components/PackSelectionWheel/`; mount it in CollectiblesBatchReveal.tsx between the loading state and the first `BatchCardResult`.
- How: the choice must not map to a memo: whatever pack is tapped, the next pack opened is the next memo in `batchMemos` order. Show the wheel only when no operation of the batch is `revealed` yet and `skipReveal` is false, so a resumed purchase does not show it again. Strings: `collectibles.reveal.wheel_title`. Tests: view tests for once per purchase, not with "Skip reveals", side tap then centre tap.
- Depends on: GAC-129 animation; SEL-017 (sound and haptic).
- Audit: `audits/audit-C2-open-reveal-batch.md`
- Audit 2: M-12 (Audit 2 rules RES-014, SOLD-004, REV-016, SKIP-007, RPL-006 (Audit 2 REV-01), SEL-002, SEL-004, SEL-005, SEL-008, SEL-010 (Audit 2 REV-02), SEL-012, SEL-002, SEL-006 (Audit 2 REV-03), OPEN-002, OPEN-003, OPEN-006, OPEN-008, OPEN-010 (Audit 2 REV-04), REV-001, REV-007, REV-008, REV-009, REV-014 (Audit 2 REV-05), SKIP-004, SKIP-005, SKIP-006, SKIP-009 (Audit 2 REV-06), RES-005, RES-007, RES-008, RES-009, RES-010, RES-012 (Audit 2 REV-07), RES-002, RES-003, RES-004, RES-034 (Audit 2 REV-08), RES-025, RES-027, RES-030, RES-031 (Audit 2 REV-09), RES-029, RES-033, RES-039 (Audit 2 REV-10), BATCH-006 (Audit 2 REV-11), BATCH-010, BATCH-011, BATCH-012, BATCH-013, BATCH-016 (Audit 2 REV-12), ERR-024, ERR-008, ERR-012 (Audit 2 REV-13)). Audit 2: the wheel turns once.

#### CHG-C2-23 Start the Collection value count-up from the value before the kept card

- Status: To do
- Target: REST
- Rules: RES-031, RES-047
- Priority: P1
- Current behaviour: `from = Math.max(0, value - arrivalValue)` (C/components/CollectionTransfer/CollectionValue.tsx:41-45). If the owned-cards read does not yet include the kept card, `value` is the old total, the start is understated by the card value, and the animation is dropped as soon as the read refreshes (lines 48-49).
- Required behaviour: on arrival the value animates from its amount before the card was kept to its new amount; the count never adds a card or a value twice.
- Where to change: CollectionValue.tsx; C/views/CollectiblesHome/CardsTab.tsx:239 (where the total is computed).
- How: pass the arriving mints through `useCollectionTransfer` and compute `from` as the sum of the owned cards excluding those mints, and `to` as the sum including them; claim the arrival only once the read contains the mints, or fall back to no animation after a short timeout. Tests: CollectionValue.test.tsx with a stale read followed by a fresh one.
- Depends on: nothing.
- Audit: `audits/audit-C2-open-reveal-batch.md`
- Audit 2: M-12 (Audit 2 rules RES-014, SOLD-004, REV-016, SKIP-007, RPL-006 (Audit 2 REV-01), SEL-002, SEL-004, SEL-005, SEL-008, SEL-010 (Audit 2 REV-02), SEL-012, SEL-002, SEL-006 (Audit 2 REV-03), OPEN-002, OPEN-003, OPEN-006, OPEN-008, OPEN-010 (Audit 2 REV-04), REV-001, REV-007, REV-008, REV-009, REV-014 (Audit 2 REV-05), SKIP-004, SKIP-005, SKIP-006, SKIP-009 (Audit 2 REV-06), RES-005, RES-007, RES-008, RES-009, RES-010, RES-012 (Audit 2 REV-07), RES-002, RES-003, RES-004, RES-034 (Audit 2 REV-08), RES-025, RES-027, RES-030, RES-031 (Audit 2 REV-09), RES-029, RES-033, RES-039 (Audit 2 REV-10), BATCH-006 (Audit 2 REV-11), BATCH-010, BATCH-011, BATCH-012, BATCH-013, BATCH-016 (Audit 2 REV-12), ERR-024, ERR-008, ERR-012 (Audit 2 REV-13))

#### CHG-D1-5 Re-read the collection each time Home is shown

- Status: To do
- Target: REST; MAIN through CHG-D1-1
- Rules: PORT-009
- Priority: P1
- Current behaviour: the read is re-run when the hook mounts with data older than 30 s (`C/services/data/packPartnerQueries.ts:8`), when the app returns to the foreground, on pull to refresh (`H/Homepage.tsx:277-294`) and after an opening or a sale. Coming back to an already mounted Home from another screen re-reads nothing.
- Required behaviour: the value is recomputed each time the Home page loads.
- Where to change: `H/Homepage.tsx`.
- How: inside the existing `useFocusEffect` pattern (line 201), call `refreshCollectiblesCards()` when `isCollectiblesEnabled`; `useRefreshPackPartnerCards` already skips offline and the data service coalesces concurrent reads. Keep the 30 s stale time as the floor by invalidating only when `dataUpdatedAt` is older than 30 s, to avoid a request on every tab switch. Test: `Homepage.test.tsx` focus case.
- Depends on: nothing
- Audit: `audits/audit-D1-portfolio-collection-history.md`
- Audit 2: M-09 (Audit 2 rules COLL-013, PORT-005, COLL-023, COLL-024, COLL-038 (Audit 2 COLL-01), PORT-004, PORT-007, PORT-013, PORT-021, COLL-006, COLL-032 (Audit 2 COLL-02), PORT-019, PORT-020, COLL-028, COLL-029 (Audit 2 COLL-03), PORT-011, PORT-012, PORT-009 (Audit 2 COLL-04), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06))

#### CHG-D1-17 Align the chrome of the POC Collection with Jira

- Status: To do
- Target: REST
- Rules: COLL-001, COLL-002, COLL-004, COLL-005, COLL-014, COLL-026, PORT-016
- Priority: P1
- Current behaviour: title "Collection" on this section (`C/views/CollectiblesHome/CollectiblesHome.tsx:108-114`); Pokedex icon in the header (`:230-236`); no tab bar, each section is a pushed stack screen (`:125-134`); a "Sales" section under the grid (`C/views/CollectiblesHome/CardsTab.tsx:439-446`); value, search bar and buttons inside `ListHeaderComponent` (`CardsTab.tsx:326-437`).
- Required behaviour: title "Collectibles" on every tab; tabs Popular, Packs, Collection, Marketplace under the header, tab switches not added to the back history; no Pokedex or Badges entry; no sold section; value scrolls away while the search bar, the line and both buttons stay pinned.
- Where to change: `CollectiblesHome.tsx`, `CardsTab.tsx`.
- How: use `strings('collectibles.title')` for every section; remove the Pokedex `ButtonIcon`; remove `CollectiblesSales` from `ListFooterComponent` and the `onExplore('sales')` entry (HIST-002 decides whether a sales list survives elsewhere); move the toolbar out of the list header (same technique as CHG-D1-11). For the tabs, MAIN is the reference (`views/HomeView.tsx`): either adopt its `TabView`, or record that the POC navigation is not to be ported.
- Depends on: HIST-002 for the fate of the sales list.
- Audit: `audits/audit-D1-portfolio-collection-history.md`
- Audit 2: M-02, M-08 (Audit 2 rules FND-044, FND-045, FND-046 (Audit 2 NAV-01), HOME-002, NAV-002, NAV-003 (Audit 2 NAV-02), ONB-001, ONB-002, ONB-005 (Audit 2 NAV-03), NAV-015, NAV-016, NAV-019 (Audit 2 NAV-04), NAV-018, NAV-020, NAV-021 (Audit 2 NAV-05), NAV-023, NAV-024 (Audit 2 NAV-06), COLL-001, COLL-009, COLL-016, COLL-026 (Audit 2 COLL-05), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06), CFS-001, CFS-005, CFS-006 (Audit 2 COLL-07), CFS-007, CFS-015, CFS-016, CFS-018, CFS-020 (Audit 2 COLL-08), CFS-022, VAL-003 (Audit 2 COLL-09), COLL-029, CFS-024, VAL-006 (Audit 2 COLL-10))

#### CHG-D1-18 Search the POC collection in place, by card name only

- Status: To do
- Target: REST
- Rules: COLL-009, COLL-010
- Priority: P1
- Current behaviour: `CardsTab.tsx:348-355` passes `onSearch`, which makes the field read only (`C/components/CollectiblesSearchEntry/CollectiblesSearchEntry.tsx:31-40`) and opens the Search screen with scope `cards`; that screen matches name, set, grade, grader, rarity, mint, category, year, pack code and "owned", and merges public cards with owned ones (`C/views/CollectiblesSearch/CollectiblesSearch.utils.ts:13-39`). The `query` state of `CardsTab` is never set.
- Required behaviour: typing in "Search cards" filters the grid by card name as the user types; trimmed substring, case and diacritics ignored; local to the user's collection; clear button.
- Where to change: `CardsTab.tsx`.
- How: drop the `onSearch` prop on this entry so the field is editable; match `matchesSearch(card.name, query)` instead of `getCardTitle(card)` (which prefers the Set attribute). Remove the "dragonball" alias from the card path or state it as a rule. Tests: `CardsTab.test.tsx` typing case.
- Depends on: nothing
- Audit: `audits/audit-D1-portfolio-collection-history.md`
- Audit 2: M-08 (Audit 2 rules COLL-001, COLL-009, COLL-016, COLL-026 (Audit 2 COLL-05), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06), CFS-001, CFS-005, CFS-006 (Audit 2 COLL-07), CFS-007, CFS-015, CFS-016, CFS-018, CFS-020 (Audit 2 COLL-08), CFS-022, VAL-003 (Audit 2 COLL-09), COLL-029, CFS-024, VAL-006 (Audit 2 COLL-10))

#### CHG-D1-20 Bring the POC tile in line with the Card List Item

- Status: To do
- Target: REST
- Rules: COLL-017, COLL-018, COLL-021, COLL-032, LIVE-014, LIVE-015
- Priority: P1
- Current behaviour: two text rows: the Set attribute or the name (`C/components/CardDisplay/cardLabels.ts:8-10`), then the value next to an outlined grade pill (`CardSummary.tsx:63-84`, `GradingBadge.tsx`); no buyback pill on the tile (`C/components/CardTile/CardTile.tsx`).
- Required behaviour: three plain text lines (name; "[year] [card set]"; "[Insured Value] · [grader] [grade]"), no chip, and the buyback countdown pill on the slab while the card can be sold back.
- Where to change: `CardSummary.tsx`, `cardLabels.ts`, `CardTile.tsx`.
- How: line 1 `card.name`; line 2 `[card.year, card.set].filter(Boolean).join(' ')`; line 3 a `Text` built from the value and `getGradeLabel(card)` joined by " · "; keep `GradingBadge` only where another chapter still wants a chip. Add an overlay slot for the pill and feed it from `card.buyback.status === 'available'` (offers are already read by `usePackPartnerCardOffers` in `CardsTab.tsx:169`). Whether the partner name, year and set arrive as separate fields is the GAC-83 open point; the mapping already reads `itemName`, `year`, `set` separately (`cards.ts:357,372-373`).
- Depends on: CHG-D1-26 for the countdown; the other auditor's BB-016 to BB-021 for the label.
- Audit: `audits/audit-D1-portfolio-collection-history.md`

#### CHG-D2-12 Rebuild the Card Details page layout to GAC-90

- Status: To do
- Target: REST
- Rules: CARD-003, CARD-004, CARD-005, CARD-006, CARD-007, CARD-008, CARD-010, CARD-013, CARD-014, CARD-015, CARD-016, CARD-018, CARD-019, CARD-022, CARD-039, MKT-007
- Priority: P1 (GAC-90, sprint 3)
- Current behaviour: see the rule table. In short: a source pack line and chips in the block, stats in the order Year, Grade, value, the value being the higher of insured value and asking price labelled "Insured value" or "Asking price", a "Create post" icon, sections "Grade", "Details", "Metadata", "Smart contract", wrapped values, removed rows for missing data and an em dash in stats.
- Required behaviour: order slab, Card Detail Block, buyback area, "Card details", "Grading", "Vault", "Token details". Header: back, Share, "…" only. Block: card name, subtitle "[year] [card set]", plain text line "[grader] [grade] · [rarity]", stats Year, Market value, Grade, glow in the rarity colour, no header line, no chip, no dot. "Market value" is the Insured Value only. Sections: "Card details" (Market value, Year); "Grading" (Grading company, Grading ID, Grade, Grade population, Total population, Parallel, Authentication); "Vault" (Vault, Vault ID, Location); "Token details" (Token ID, Owner, Blockchain, Token standard). Long values on one line with an ellipsis. A missing value shows "-".
- Where to change: `C/components/CardDisplay/CardDisplay.tsx`, `CardInformation.tsx`, `CardMetadataStats.tsx`, `cardLabels.ts`, `C/views/CollectiblesCard/CollectiblesCard.tsx`; reuse the same block on the reveal and the sold screen.
- How: remove the "Create post" icon and `useCollectiblesShare` from the card page (keep the system share); remove the pack line and chips; set `valuePosition="middle"` and the label `collectibles.reveal.market_value` ("Market value", label pending Legal, VAL-005); always render every row with "-" when empty and `numberOfLines={1}`; add strings `collectibles.card.card_details` "Card details", `collectibles.card.grading` "Grading", `collectibles.card.vault` "Vault", `collectibles.card.vault_id` "Vault ID", `collectibles.card.location` "Location", `collectibles.card.token_details` "Token details", `collectibles.card.token_standard` "Token standard", `collectibles.card.grade_population` "Grade population", `collectibles.card.total_population` "Total population", `collectibles.card.parallel` "Parallel", `collectibles.card.authentication` "Authentication". The card name rule (subject name, CARD-039) needs structured data from the partner: keep the current title until CHG-D2-13 provides it. Update `CardDisplay.test.tsx` and `CollectiblesCard.view.test.tsx`.
- Depends on: CHG-D2-13 for the new fields; decisions CARD-011 (currency), CARD-021 (card number), VAL-005 (label)
- Audit: `audits/audit-D2-cards-buyback-transfer.md`
- Audit 2: M-13 (Audit 2 rules SOC-031, SOC-042 (Audit 2 FEED-08), SOC-013 (Audit 2 FEED-09), CARD-003, CARD-005, CARD-018, CARD-019, CARD-020 (Audit 2 CARD-06), CARD-023, CARD-024, CARD-025, CARD-026, CARD-029 (Audit 2 CARD-07), CARD-027, BB-014 (Audit 2 CARD-08), SPIN-002, SPIN-005, SPIN-007, SPIN-010, SPIN-013 (Audit 2 CARD-09), SPIN-007, SPIN-008 (Audit 2 CARD-10), RPL-001, RPL-004, RPL-006, CARD-032 (Audit 2 CARD-11), XFER-001, XFER-014, RDM-001, MKT-002 (Audit 2 CARD-12)). Audit 2: sections card details, grading, vault and token.

#### CHG-D2-14 Build the buyback area of the card page to GAC-90

- Status: To do
- Target: REST
- Rules: CARD-012, BB-005, BB-015, BB-022, BB-025
- Priority: P1 (GAC-90, sprint 3)
- Current behaviour: a tile "Instant buyback offer" with a USDC icon inside the information block, no time left, no explanatory line; when there is no offer a box says "No buyback offer for this card." (`C/views/CollectiblesCard/CollectiblesCard.tsx:307-315`).
- Required behaviour: between the Card Detail Block and "Card details", only while the window is open: label "Buyback offer", the amount in USD with the time left ("[n]h left", then "[n]m left"), and the line "Set when you opened this pack. Replaying the reveal doesn't change it.". Hidden when the window is closed or the offer is unavailable.
- Where to change: new `C/components/BuybackOffer/BuybackArea.tsx`; `CollectiblesCard.tsx`; `CardInformation.tsx` (remove the tile).
- How: strings `collectibles.card.buyback_offer` "Buyback offer" and `collectibles.card.buyback_set_at_opening` "Set when you opened this pack. Replaying the reveal doesn't change it." (only if BB-004 is decided as "fixed at opening"; today the amount is read live with a floor at the amount the user saw). Keep a retry affordance for a failed read, which the ticket does not distinguish from a negative answer: propose to Design to show nothing and retry silently. View tests: available, unavailable (hidden), read error, expiry while open.
- Depends on: CHG-D2-3, CHG-D2-4; decision BB-004
- Audit: `audits/audit-D2-cards-buyback-transfer.md`
- Audit 2: M-13 (Audit 2 rules SOC-031, SOC-042 (Audit 2 FEED-08), SOC-013 (Audit 2 FEED-09), CARD-003, CARD-005, CARD-018, CARD-019, CARD-020 (Audit 2 CARD-06), CARD-023, CARD-024, CARD-025, CARD-026, CARD-029 (Audit 2 CARD-07), CARD-027, BB-014 (Audit 2 CARD-08), SPIN-002, SPIN-005, SPIN-007, SPIN-010, SPIN-013 (Audit 2 CARD-09), SPIN-007, SPIN-008 (Audit 2 CARD-10), RPL-001, RPL-004, RPL-006, CARD-032 (Audit 2 CARD-11), XFER-001, XFER-014, RDM-001, MKT-002 (Audit 2 CARD-12))

#### CHG-D2-15 One sticky primary button, and the Card actions sheet with its filtering

- Status: To do
- Target: REST
- Rules: CARD-023, CARD-024, CARD-025, CARD-026, CARD-027, CARD-028, CARD-029, CARD-030, CARD-031
- Priority: P1 for the single button and the menu entry (GAC-90, sprint 3); P2 for the "Transfer" state and the sheet (GAC-92 and GAC-94, sprint 4)
- Current behaviour: two buttons while an offer exists; "Replay reveal" otherwise whatever the origin; a static sheet with Transfer (disabled), Redeem, Marketplace.
- Required behaviour: exactly one primary button: "Accept buyback · [amount]" while the window is open; "Replay reveal" when it is closed and the user pulled the card; "Transfer" when it is closed and the user did not pull it. Sheet "Card actions" with Transfer ("Send this card to a Solana address"), Redeem ("Get the physical slab shipped to you"), Marketplace ("Browse cards on Collector Crypt") and Replay reveal; an action that is the primary button is not repeated; with "Transfer" as primary, neither "Transfer" nor "Replay reveal" is in the menu. Each item opens its own screen, or a placeholder until delivered.
- Where to change: `CollectiblesCard.tsx` (footer), `C/components/CardDisplay/CardActionSheet.tsx` (add `replay`, add a `hidden` list), a new hook `useCardOrigin(mint)`.
- How: `useCardOrigin` returns "pulled", "received" or "unknown" by comparing the selected account with `lastOpening.recipient` from `CollectiblesApiDataService:getCardStats` (stack 5.6; needs the real HTTP client instead of the mock), with the local opening memo link (`C/providers/pack-partner/state.ts:58-59`) as a shortcut for "pulled". The fallback for "unknown" is a product decision (CARD-027). Add placeholder screens for Transfer, Redeem and Marketplace.
- Depends on: CHG-D2-2; decision CARD-027; real Collectibles API client
- Audit: `audits/audit-D2-cards-buyback-transfer.md`
- Audit 2: M-13 (Audit 2 rules SOC-031, SOC-042 (Audit 2 FEED-08), SOC-013 (Audit 2 FEED-09), CARD-003, CARD-005, CARD-018, CARD-019, CARD-020 (Audit 2 CARD-06), CARD-023, CARD-024, CARD-025, CARD-026, CARD-029 (Audit 2 CARD-07), CARD-027, BB-014 (Audit 2 CARD-08), SPIN-002, SPIN-005, SPIN-007, SPIN-010, SPIN-013 (Audit 2 CARD-09), SPIN-007, SPIN-008 (Audit 2 CARD-10), RPL-001, RPL-004, RPL-006, CARD-032 (Audit 2 CARD-11), XFER-001, XFER-014, RDM-001, MKT-002 (Audit 2 CARD-12)). Audit 2 precision: build an explicit model `{isCurrentOwner, openedBySelectedAccount, originPack, activeOffer, saleState}` from the holdings and the qualified history, with explicit unknowns. One primary action: active offer gives the swipe; otherwise a self-pulled card gives Replay; otherwise a received card gives Transfer. The overflow menu has no duplicate and no Replay for a received card. The prop `owned={card.sale?.status !== 'completed'}` does not prove current ownership or self-pulled origin.
- Acceptance: a card pulled then transferred out of the wallet gives the visitor view; a received card with no proof of own pull gives no Replay; an expired offer on a pulled card gives Replay once; a received card with an offer follows Audit 2 decision D-04 (open); an unknown origin never invents a pack; missing data shows "-". An opening history alone never certifies possession.

#### CHG-D2-17 Loading, error, missing image and "See more" on both card pages

- Status: To do
- Target: REST
- Rules: CARD-034, CARD-036, CARD-037, CARD-038, PUB-014, PUB-017, PUB-018, PUB-019, SPIN-013
- Priority: P1 (GAC-90 and GAC-85, sprint 3)
- Current behaviour: a spinner; the error panel "We couldn't refresh your cards."; a failed front image shows an English sentence and a "Retry image" button inside the slab scene; the visitor page has no loading or error state; "See more" exists only on the visitor page and from the first frame.
- Required behaviour: skeleton for the slab, the block and each section (and a disabled button on the visitor page); error message per Design, saying on the owner page that the card is safe in the Collection; neutral placeholder image when the slab image fails, page still usable, spin and zoom disabled; "See more" under the primary button after a few seconds without interaction (number undecided, prototype 3 seconds), scrolling to the next section on tap and disappearing on scroll, on both pages.
- Where to change: `C/components/CardDisplay/OwnedCardState.tsx`, `C/components/InteractiveCard/InteractiveCard.tsx`, the slab scene (see CHG-D2-20), `CollectiblesCard.tsx`, `C/views/CollectiblesPack/CollectiblesPublicCard.tsx`.
- How: add a skeleton component per page; add the error strings once Design provides them; make the scene report a front image failure to the host (a new `imageError` message handled by `InteractiveCard`, which then renders the native placeholder); extract the "See more" logic of the visitor page into a hook with a delay constant.
- Depends on: Design copy; decision CARD-034 (delay)
- Audit: `audits/audit-D2-cards-buyback-transfer.md`
- Audit 2: M-13 (Audit 2 rules SOC-031, SOC-042 (Audit 2 FEED-08), SOC-013 (Audit 2 FEED-09), CARD-003, CARD-005, CARD-018, CARD-019, CARD-020 (Audit 2 CARD-06), CARD-023, CARD-024, CARD-025, CARD-026, CARD-029 (Audit 2 CARD-07), CARD-027, BB-014 (Audit 2 CARD-08), SPIN-002, SPIN-005, SPIN-007, SPIN-010, SPIN-013 (Audit 2 CARD-09), SPIN-007, SPIN-008 (Audit 2 CARD-10), RPL-001, RPL-004, RPL-006, CARD-032 (Audit 2 CARD-11), XFER-001, XFER-014, RDM-001, MKT-002 (Audit 2 CARD-12))

#### CHG-D2-18 Bring the visitor page in line with GAC-85

- Status: To do
- Target: REST
- Rules: PUB-002, PUB-007, PUB-008, PUB-009, PUB-010, PUB-011, PUB-013, CARD-001, SOLD-024
- Priority: P1 (GAC-85, sprint 3)
- Current behaviour: the user's own card opens the visitor version from Just opened, Greatest hits and pack detail; the button falls back to the cheapest pack of the same category (`C/components/CollectiblesDiscovery/discoveryPack.ts:15-26`); no owner row; a sold pull of another profile shows "Sale proceeds $X"; the opening line shows a shortened address and an absolute date; the label is "Buy pack".
- Required behaviour: the same tile opens the owner version when the card is the user's; the button is disabled when the source pack is unavailable or unknown and the pack is never guessed; the owner shows as a Solana address in "Token details", or as "Collector Crypt" with the logo when it is a Collector Crypt wallet; nothing about what the owner paid, their buyback offer or their P&L; the opening line and the label follow the decisions PUB-008 and PUB-011.
- Where to change: `C/views/CollectiblesCard/DiscoveryCardDetail.tsx`, `discoveryPack.ts`, `CollectiblesPublicCard.tsx`, the callers in `OverviewTab.tsx` and `CollectiblesPack.tsx`.
- How: in `DiscoveryCardDetail`, look the mint up in `usePackPartnerCards()` and navigate to `Routes.COLLECTIBLES.CARD` when owned; delete the `recommended` branch of `resolveDiscoveryPack` and update `discoveryPack.test.ts`; pass the owner from the card detail read (CHG-D2-13) and map known Collector Crypt wallets (the Snap already pins them: `constants.ts:46-63`; the source of the list for the app is undecided); show the sale receipt only on the user's own history; rename the label once decided (`collectibles_discovery.buy_pack`).
- Depends on: CHG-D2-13; decisions PUB-005, PUB-008, PUB-011, SOLD-024; source of the Collector Crypt wallet list
- Audit: `audits/audit-D2-cards-buyback-transfer.md`
- Audit 2: M-13 (Audit 2 rules SOC-031, SOC-042 (Audit 2 FEED-08), SOC-013 (Audit 2 FEED-09), CARD-003, CARD-005, CARD-018, CARD-019, CARD-020 (Audit 2 CARD-06), CARD-023, CARD-024, CARD-025, CARD-026, CARD-029 (Audit 2 CARD-07), CARD-027, BB-014 (Audit 2 CARD-08), SPIN-002, SPIN-005, SPIN-007, SPIN-010, SPIN-013 (Audit 2 CARD-09), SPIN-007, SPIN-008 (Audit 2 CARD-10), RPL-001, RPL-004, RPL-006, CARD-032 (Audit 2 CARD-11), XFER-001, XFER-014, RDM-001, MKT-002 (Audit 2 CARD-12)). Audit 2: visitor sees the purchasable origin pack only when available, and no owner action or Share.

#### CHG-D2-19 Show "72h to accept buyback" after "Keep card"

- Status: To do
- Target: REST
- Rules: BB-023, BB-012
- Priority: P1 (GAC-101, sprint 3)
- Current behaviour: "Keep card" leaves the reveal immediately with the arrival animation (`C/views/CollectiblesReveal/CollectiblesReveal.tsx:389-401`).
- Required behaviour: when the user keeps the card, "Accept buyback" is replaced by the fixed line "72h to accept buyback" (lowercase h); the line is not shown on the initial revealed card nor after a sale. Keeping does not close the offer.
- Where to change: `CollectiblesReveal.tsx`, `CollectiblesRevealContent.tsx`.
- How: add `collectibles.reveal.keep_buyback_line` "72h to accept buyback"; add a short "kept" state between the tap and the navigation (layout owned by the reveal chapter).
- Depends on: reveal chapter keep sequence
- Audit: `audits/audit-D2-cards-buyback-transfer.md`
- Audit 2: M-09 (Audit 2 rules COLL-013, PORT-005, COLL-023, COLL-024, COLL-038 (Audit 2 COLL-01), PORT-004, PORT-007, PORT-013, PORT-021, COLL-006, COLL-032 (Audit 2 COLL-02), PORT-019, PORT-020, COLL-028, COLL-029 (Audit 2 COLL-03), PORT-011, PORT-012, PORT-009 (Audit 2 COLL-04), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06))

#### CHG-E2-22 Bring the REST documents back in line with the code

- Status: To do
- Target: REST
- Rules: PROV-015, DATA-018, PROV-013
- Priority: P1
- Current behaviour: `docs/collectibles/pack-partner-business-rules.md` states `GENERATED_TTL` 60 s (PP-PAY-01, PP-REC-02, section 10) while the constant was removed and the code checks the blockhash; it states recent openings "fresh for 5 seconds" (section 10, and `SD/README.md`) while `PACK_PARTNER_RECENT_OPENINGS_STALE_TIME = 0`; the use-case matrix says an unpaid submitted purchase "becomes `expired`" after 2 h while the code keeps it pending.
- Required behaviour: the documents say "This spec states what the code does today"; they are a source of rules for this catalogue.
- Where to change: `docs/collectibles/pack-partner-business-rules.md`, `C/services/data/README.md`, `tests/integration/harnesses/pack-partner/pack-partner-use-cases.md`, the JSDoc at `PP/types/packPartner.ts:133-143`.
- How: edit the four places; mark PP-PAY-01 and PP-REC-02 as changed (blockhash validity replaces the 60 s limit) without renumbering.
- Depends on: CHG-E2-6 for the final wording on unpaid submitted purchases.
- Audit: `audits/audit-E2-provider-data-flag.md`
- Audit 2: M-15, X-01 (Audit 2 rules FND-049, SOC-001 (Audit 2 NAV-07), DEX-009 (Audit 2 NAV-08)). Audit 2: after the corrections, update `docs/collectibles/data-sources.md`, `pack-partner-business-rules.md`, the README and the AGENTS file of the module where their text contradicts the new target.

#### CHG-A1-21 Fix the onboarding copy, add the legal footer and the step transition

- Status: To do
- Target: REST
- Rules: ONB-006, ONB-009, ONB-010, ONB-014
- Priority: P2
- Current behaviour: `collectibles.onboarding.pull_description` reads "Collectibles trading cards, professionally graded. See the odds before you open."; there is no footer under the button (`CollectiblesOnboarding.tsx:224-245`); changing step swaps the content in place.
- Required behaviour: screen 1 body "Collectible trading cards, professionally graded. See the odds before you open."; under the button on both screens "Must be 18+ to continue. By continuing you agree to our Terms of service and Privacy policy." with two links; forward pushes the next screen in from the right, back reverses. All of it reviewed by Legal before release.
- Where to change: en.json `collectibles.onboarding.pull_description`, new keys `collectibles.onboarding.legal`, `terms_of_service`, `privacy_policy`; `C/views/CollectiblesOnboarding/CollectiblesOnboarding.tsx`.
- How: fix the string. Add a `Text` with two nested link `Text` elements under the `Button`, opening the MetaMask Terms and Privacy URLs (take the constants already used elsewhere in the app; the prototype URLs are placeholders). Animate the step change with a horizontal translate (respect reduced motion as `CollectiblesOnboardingVideo.tsx:42-64` does). Add view tests for the footer on both steps.
- Depends on: Legal review of the copy, the 18+ text and the required age
- Audit: `audits/audit-A1-foundations-nav-home.md`

#### CHG-B27 Complete the POC leaderboard screens

- Status: To do
- Target: REST
- Rules: LEAD-009, LEAD-019, LEAD-022, LEAD-025, LEAD-026, LEAD-028
- Priority: P2
- Current behaviour: Pokédex value "n/total" (`LeaderboardRow.tsx:37-38`); "{{count}} packs" with no singular (`collectibles_discovery.packs_count`); no badge for ranks 1 to 3; empty board prints "No results match your search."; the preview prints nothing when empty; the heading opens the full page on Volume whatever metric the preview shows.
- Required behaviour: counts are integers with no currency; "[count] packs" or "1 pack"; gold, silver and orange numbered badges for ranks 1 to 3; empty board "No collectible pulls match these filters" with "Try a longer time frame or reset filters."; the same empty state on the preview; the chosen metric follows the user.
- Where to change: `LeaderboardRow.tsx`, `R/views/CollectiblesExplore/CollectiblesLeaderboard.tsx`, `OverviewTab.tsx:341-363`, `R/types/navigation.ts` (a `sort` param on the explore route).
- How: plural forms `{ "one": "1 pack", "other": "{{count}} packs" }`; new strings `collectibles_discovery.leaderboard_empty` and `leaderboard_empty_hint`; print `pokedexCompletedCount` alone; pass the sort through the route. View tests in `CollectiblesExplore.view.test.tsx`.
- Depends on: CHG-B25.
- Audit: `audits/audit-B-discovery-social.md`
- Audit 2: M-15 (Audit 2 rules FND-049, SOC-001 (Audit 2 NAV-07), DEX-009 (Audit 2 NAV-08)). Audit 2: the leaderboard is outside the Core screens; keep it hidden in Core.

#### CHG-B38 Small presentation rules from the prototype

- Status: To do
- Target: REST
- Target: MAIN
- Rules: EXPL-014, EXPL-015, EXPL-016
- Priority: P2
- Current behaviour: MAIN heading "Epic Hunt" in title case; pack tile 192 pt; no reduced-motion handling on the wheel. REST: card tiles 160 pt, pack tiles half the screen minus 14 pt.
- Required behaviour: from the prototype only: sentence case headings with no subtitle; one shared tile width of 52 percent of the row; animated elements stop when offscreen, hidden, covered or under reduced motion.
- Where to change: `collectibles.landing.epic_hunt`; tile width constants; `M/components/PackCarousel.tsx:72-88`.
- How: to confirm with Design before any change; these rules have no Jira source.
- Depends on: Design.
- Audit: `audits/audit-B-discovery-social.md`

#### CHG-C1-26 Handle a balance that is no longer sufficient at confirmation

- Status: To do
- Target: REST
- Target: MAIN
- Rules: ERR-019
- Priority: P2
- Current behaviour: the balance is read when the sheet renders and is not refreshed on tap; a shortfall discovered later surfaces as a generic generation error or a Snap rejection.
- Required behaviour: the funding path opens instead of an error.
- Where to change: sheet confirm handler.
- How: call `useUsdcBalance().refresh()` before preparing; if the total is no longer covered, switch the button to "Add Funds" (CHG-C1-7) without calling the partner.
- Depends on: CHG-C1-7.
- Audit: `audits/audit-C1-buy-fund-errors.md`
- Audit 2: M-06 (Audit 2 rules FUND-001, FUND-002, FUND-003, FUND-004, FUND-007, FUND-010 (Audit 2 BUY-05), FEE-004, FEE-005, FEE-006, FEE-007, FEE-008, FEE-009, FEE-010, FEE-011 (Audit 2 BUY-06), FEE-013, FEE-011, FEE-015 (Audit 2 BUY-07), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), BUY-031, FUND-013, FUND-007 (Audit 2 BUY-09), ERR-001, ERR-015 (Audit 2 BUY-10), BUY-038, ERR-008 (Audit 2 BUY-11), BUY-041, BUY-009 (Audit 2 BUY-12), AUTO-005, AUTO-003 (Audit 2 BUY-13))

#### CHG-C1-27 Update the POC documents that contradict the code or the catalogue

- Status: To do
- Target: REST
- Rules: BUY-017, ERR-002, ERR-007, FUND-012, FEE-015
- Priority: P2
- Current behaviour: `docs/collectibles/pack-partner-business-rules.md` PP-PAY-01, PP-REC-02 and the constants table describe a 60 second `GENERATED_TTL` that the code replaced by a blockhash validity check; PP-GEN-01 and the constants table say 5 packs; the purchase diagram says `failed` means refund confirmed while the code also uses it for an on-chain failure; `ADR-collectibles.md` sections 7.3.1 and 9.6 still choose Quick Buy with automatic purchase after funding, and section 7.3.2 says the fee payer and fee are displayed.
- Required behaviour: documents state what the code does and what the catalogue decides.
- Where to change: the two documents and `C/README.md` section "Purchase and payment".
- How: edit with the outcomes of CHG-C1-1, CHG-C1-15, CHG-C1-16 and CHG-C1-7; mark withdrawn rules instead of deleting identifiers, as the document requires.
- Depends on: the changes listed.
- Audit: `audits/audit-C1-buy-fund-errors.md`
- Audit 2: M-15, X-01 (Audit 2 rules FND-049, SOC-001 (Audit 2 NAV-07), DEX-009 (Audit 2 NAV-08))

#### CHG-C2-9 Make "Skip" in a multi-pack purchase skip every remaining pack and open the batch summary

- Status: To do
- Target: REST
- Rules: SKIP-005, SKIP-006, BATCH-001, BATCH-004
- Priority: P2
- Current behaviour: "Skip" calls the same `finish` as the end of the animation, for the current pack only (C/components/PackReveal/PackReveal.tsx:37-42, 60-67). `docs/collectibles/replit-parity-review.md:93` records this as a deliberate choice.
- Required behaviour: for a purchase of several packs, tapping "Skip" at any point skips every remaining pack, whatever pack the user is on, and opens the batch summary. There is no "skip this pack only". Cards already decided keep their choice; skipped cards arrive as kept.
- Where to change: `PackReveal` (add an `onSkip` prop distinct from `onRevealed`); `BatchCardResult` and the parent in CollectiblesBatchReveal.tsx:656-700.
- How: when `memos.length > 1`, `onSkip` marks every remaining memo with `markPackRevealed({ account, memo, completed: true })` and calls `setSummary(true)`. A single pack keeps today's behaviour. Update the parity document line 93 and the test "skips each reveal, advances in order and requires confirmation for selected sales".
- Depends on: SKIP-018 decision (already satisfied in the POC, which opens every pack before the reveal).
- Audit: `audits/audit-C2-open-reveal-batch.md`
- Audit 2: M-12 (Audit 2 rules RES-014, SOLD-004, REV-016, SKIP-007, RPL-006 (Audit 2 REV-01), SEL-002, SEL-004, SEL-005, SEL-008, SEL-010 (Audit 2 REV-02), SEL-012, SEL-002, SEL-006 (Audit 2 REV-03), OPEN-002, OPEN-003, OPEN-006, OPEN-008, OPEN-010 (Audit 2 REV-04), REV-001, REV-007, REV-008, REV-009, REV-014 (Audit 2 REV-05), SKIP-004, SKIP-005, SKIP-006, SKIP-009 (Audit 2 REV-06), RES-005, RES-007, RES-008, RES-009, RES-010, RES-012 (Audit 2 REV-07), RES-002, RES-003, RES-004, RES-034 (Audit 2 REV-08), RES-025, RES-027, RES-030, RES-031 (Audit 2 REV-09), RES-029, RES-033, RES-039 (Audit 2 REV-10), BATCH-006 (Audit 2 REV-11), BATCH-010, BATCH-011, BATCH-012, BATCH-013, BATCH-016 (Audit 2 REV-12), ERR-024, ERR-008, ERR-012 (Audit 2 REV-13)). Audit 2: skip the whole remaining batch; the batch summary (GAC-103) keeps the aggregates of real results, its UI choices are open (Audit 2 decision D-08).
- Acceptance: no generate, open or sell call is caused by replay, skip or gestures; skipping at the second result of five keeps the decision on the first and summarises the results available.

#### CHG-C2-12 Reveal steps: skip a step with no value, stop parsing values from the card name, continue when an image fails, colour the rarity name

- Status: To do
- Target: REST
- Rules: REV-004, REV-005, REV-007, REV-012, REV-013, REV-019, REV-026
- Priority: P2
- Current behaviour: a missing year, grade or rarity keeps its step and shows the character U+2014 (BUNDLE `uH`). Year, grader and grade fall back to regular expressions on the card name (BUNDLE `cH`, `iH`). When the front or back image is not "ready", which includes a card that has no back image, the phase jumps to "revealed" (BUNDLE `mH`). The rarity name is drawn in the default text colour. The card ends with a flip. The native card name falls back to the pack name (C/providers/pack-partner/utils/cards.ts:211-215).
- Required behaviour: if the year or the grade is missing, that step is skipped and the reveal continues. A value is never invented. If the card image fails to load, a neutral placeholder slab is shown and the reveal continues. The Rarity step shows the tier name in its tier colour. After the Rarity step the front appears blurred and sharpens.
- Where to change: Replit sources `packRevealPresentation` and `PackSuspenseReveal` (bundled as `cH`, `iH`, `uH`, `q4`, `mH`), then regenerate `BUNDLE`; cards.ts:211-215.
- How: build the list of steps from the fields that are present and remove the time slot of a skipped step (Year to Grade 900 ms, Grade to Rarity 1050 ms in the current timeline); delete the name-based fallbacks; on image error or missing back use a bundled neutral slab image and still enter the "tear" phase; colour the rarity value with `--rarity-dot-{tier}`; replace the flip by the blur-to-sharp entrance when the validated animation is delivered. For the card name, stop substituting the pack name. Tests: unit tests of the step builder (all present, year missing, grade missing, both missing); browser smoke for image failure.
- Depends on: GAC-128 animation handoff; decision on whether a rarity can be absent (the rule says never; the code and the API allow it).
- Audit: `audits/audit-C2-open-reveal-batch.md`
- Audit 2: M-12 (Audit 2 rules RES-014, SOLD-004, REV-016, SKIP-007, RPL-006 (Audit 2 REV-01), SEL-002, SEL-004, SEL-005, SEL-008, SEL-010 (Audit 2 REV-02), SEL-012, SEL-002, SEL-006 (Audit 2 REV-03), OPEN-002, OPEN-003, OPEN-006, OPEN-008, OPEN-010 (Audit 2 REV-04), REV-001, REV-007, REV-008, REV-009, REV-014 (Audit 2 REV-05), SKIP-004, SKIP-005, SKIP-006, SKIP-009 (Audit 2 REV-06), RES-005, RES-007, RES-008, RES-009, RES-010, RES-012 (Audit 2 REV-07), RES-002, RES-003, RES-004, RES-034 (Audit 2 REV-08), RES-025, RES-027, RES-030, RES-031 (Audit 2 REV-09), RES-029, RES-033, RES-039 (Audit 2 REV-10), BATCH-006 (Audit 2 REV-11), BATCH-010, BATCH-011, BATCH-012, BATCH-013, BATCH-016 (Audit 2 REV-12), ERR-024, ERR-008, ERR-012 (Audit 2 REV-13)). Audit 2: the sequence is year, then grade, then rarity, then card, with no tap shortcut; edit the animation sources, not `collectiblesMotion.generated.ts` directly.
- Acceptance: restarting at the second reveal never rebuys.

#### CHG-C2-15 Align the batch summary copy and actions with the catalogue

- Status: To do
- Target: REST
- Rules: BATCH-003, BATCH-009, BATCH-015, BATCH-017, BATCH-022, BATCH-024, BATCH-029, BATCH-030, BATCH-031
- Priority: P2
- Current behaviour: see the BATCH table. In short: prompt "Select cards to accept buyback", footer "Buyback · {{amount}}", section "Discover more packs" opening the pack detail, a rendered "Buy again" button, no "Pack complete" title, a generic error banner, a count-up that replays after a sale review, "Next pack" after a sale.
- Required behaviour: title "Look at that haul!" or "Pack complete" when no card was recorded; prompt "Select cards for buyback"; footer "Accept buyback · $X" disabled until a selection, with a tertiary "Done"; errors "Buyback didn't go through for 1 card. It's still selected. Try again." and "Couldn't sell {count} cards. Your unsold cards are still selected. Try again."; "Explore more packs" opens the Buy Bottom Sheet for the chosen pack with quantity 1 without charging; the total counts up once on entry and does not replay when cards are sold; after a sale inside the sequence the remaining button is "Done".
- Where to change: CollectiblesBatchResults.tsx; CollectiblesBatchReveal.tsx:137-143, 483-497, 572-583, 617, 636-641; C/components/CollectiblesMotion/ReplitAnimatedAmount.tsx:53-57; locales/languages/en.json keys `collectibles.haul.select` (5971), `collectibles.haul.buyback` (5972), `collectibles.batch.discover` (6004), `collectibles.haul.opened` (5970, add a singular form).
- How: change the strings; make `onDiscover` open `PackPurchaseSheet` with `initialOptions: { quantity: 1, turbo: false }`; remove or hide "Buy again" until a decision (the catalogue says it is not a rule); keep a "played once" latch in `ReplitAnimatedAmount` so toggling `isActive` does not restart the count; build the two error strings from the number of selected cards still unsold after `sellCards` returns. Tests: update CollectiblesBatchReveal.view.test.tsx.
- Depends on: GAC-103 specification (BATCH-006 is vague); BATCH-026 decision.
- Audit: `audits/audit-C2-open-reveal-batch.md`
- Audit 2: M-12 (Audit 2 rules RES-014, SOLD-004, REV-016, SKIP-007, RPL-006 (Audit 2 REV-01), SEL-002, SEL-004, SEL-005, SEL-008, SEL-010 (Audit 2 REV-02), SEL-012, SEL-002, SEL-006 (Audit 2 REV-03), OPEN-002, OPEN-003, OPEN-006, OPEN-008, OPEN-010 (Audit 2 REV-04), REV-001, REV-007, REV-008, REV-009, REV-014 (Audit 2 REV-05), SKIP-004, SKIP-005, SKIP-006, SKIP-009 (Audit 2 REV-06), RES-005, RES-007, RES-008, RES-009, RES-010, RES-012 (Audit 2 REV-07), RES-002, RES-003, RES-004, RES-034 (Audit 2 REV-08), RES-025, RES-027, RES-030, RES-031 (Audit 2 REV-09), RES-029, RES-033, RES-039 (Audit 2 REV-10), BATCH-006 (Audit 2 REV-11), BATCH-010, BATCH-011, BATCH-012, BATCH-013, BATCH-016 (Audit 2 REV-12), ERR-024, ERR-008, ERR-012 (Audit 2 REV-13))

#### CHG-C2-21 Replay: pass the back image and the pack, add the end screen, restrict the entry points

- Status: To do
- Target: REST
- Rules: RPL-002, RPL-003, RPL-004, RPL-005, RPL-007
- Priority: P2 (entry points: P1)
- Current behaviour: `CollectiblesCardPreview` mounts `PackReveal` without `backImage` and without `packCode` (C/views/CollectiblesReveal/CollectiblesCardPreview.tsx:41-52) and closes on `onRevealed`. Because a missing back image is treated as not ready, the web layer jumps to the end after the slash: the replay shows the slash screen with the default pack art, then closes. "Replay reveal" is always in the footer of every owned card (C/views/CollectiblesCard/CollectiblesCard.tsx:314-364).
- Required behaviour: the replay uses the same slash and reveal presentation as the opening, with the original card. It ends on two buttons, "Done" and "Replay again". "Replay reveal" is the primary button only when the buyback window is closed and the card was pulled by the user; while the window is open it sits in the "Card actions" sheet; it is not offered for a card the user did not pull. The card page states "Set when you opened this pack. Replaying the reveal doesn't change it."
- Where to change: CollectiblesCardPreview.tsx; CollectiblesCard.tsx footer; C/components/CardDisplay/CardActionSheet.tsx:40-66.
- How: pass `backImage={card.mediumBackImage ?? card.backImage}` and the pack code of the original pull; render an end state with "Done" and "Replay again" instead of closing; hide the "Pack 1 of 1" label; add a `replay` action to `CardActionSheet` and move the footer button according to the window state and the card origin. Strings: `collectibles.card.replay_again`, `collectibles.card.buyback_set_note`. Tests: CollectiblesCardPreview.test.tsx (the configuration passed to the web view contains `back`), CollectiblesCard.view.test.tsx for the three entry cases.
- Depends on: CHG-C2-12 (a missing back image must not skip the reveal); CHG-C2-22 (card origin); RPL-001 decision.
- Audit: `audits/audit-C2-open-reveal-batch.md`
- Audit 2: M-13 (Audit 2 rules SOC-031, SOC-042 (Audit 2 FEED-08), SOC-013 (Audit 2 FEED-09), CARD-003, CARD-005, CARD-018, CARD-019, CARD-020 (Audit 2 CARD-06), CARD-023, CARD-024, CARD-025, CARD-026, CARD-029 (Audit 2 CARD-07), CARD-027, BB-014 (Audit 2 CARD-08), SPIN-002, SPIN-005, SPIN-007, SPIN-010, SPIN-013 (Audit 2 CARD-09), SPIN-007, SPIN-008 (Audit 2 CARD-10), RPL-001, RPL-004, RPL-006, CARD-032 (Audit 2 CARD-11), XFER-001, XFER-014, RDM-001, MKT-002 (Audit 2 CARD-12))

#### CHG-D1-19 Rebuild the POC collection filters and sorts on the Jira model

- Status: To do
- Target: REST
- Rules: CFS-001, CFS-004, CFS-005, CFS-007, CFS-008, CFS-011 to CFS-013, CFS-016 to CFS-021, CFS-026, CFS-027, COLL-012
- Priority: P2 (GAC-89 is sprint 4); the line "All prices · Newest" (COLL-012) is sprint 2
- Current behaviour: filter button opens "Filter cards" with a fixed category list (`CardsTab.tsx:62-69,462-473`); sort sheet has four options (`:474-487`); a "Buyback available" switch filters on status (`:375-406`); the line reads "Cards (n)" (`:419-421`); buttons never change colour; `sortCollection` has no explicit tie-breaker (`C/views/CollectiblesHome/discoveryFilters.ts:56-72`).
- Required behaviour: filter button opens "Price range" with "All prices", "Under $100", "$100-$500", "Over $500" (below 100; 100 to 500 inclusive; above 500; on the Insured Value; a card with no value only under "All prices"). Sort button opens "Sort cards" with "Newest", "Oldest", "Highest value", "Lowest value", "Rarity", "Grade", "A-Z". Rarity: Epic, Rare, Uncommon, Common, unknown last. Grade: highest first, no grade last. A-Z: by name, case and accents ignored, digits numeric. Ties: newest first, then card identifier ascending. Line "[price range] · [sort]", default "All prices · Newest". Filter button white when the range is not "All prices", sort button white when the sort is not "Newest". Category: "All" then only the categories the user holds, in Packs tab order, one at a time. No filter on status, rarity, grade, grader or pack.
- Where to change: new `C/utils/collectionFilters.ts` (pure functions and their tests), `CardsTab.tsx`, `en.json`.
- How: reuse `PackPriceRange` and its boundaries (`discoveryFilters.ts:14,47-52`) for cards; add strings `sort_rarity: "Rarity"`, `sort_grade: "Grade"`, `sort_az: "A-Z"` and a hyphenated "$100-$500" (the pack label uses an en dash with spaces); remove the switch, its counter and `collectibles.cards.buyback_available`; compare names with `localeCompare(b, undefined, { sensitivity: 'base', numeric: true })`; write the tie-breakers explicitly instead of relying on the input order; scroll to the top after a choice (CFS-026).
- Depends on: CHG-D1-14 (rarity); decisions CFS-001 (placement of the category filter), CFS-003 (source of the category), CFS-006 (currency of the thresholds), CFS-018 (grade comparison; mapping the partner `gradeNum` is the obvious candidate).
- Audit: `audits/audit-D1-portfolio-collection-history.md`
- Audit 2: M-08 (Audit 2 rules COLL-001, COLL-009, COLL-016, COLL-026 (Audit 2 COLL-05), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06), CFS-001, CFS-005, CFS-006 (Audit 2 COLL-07), CFS-007, CFS-015, CFS-016, CFS-018, CFS-020 (Audit 2 COLL-08), CFS-022, VAL-003 (Audit 2 COLL-09), COLL-029, CFS-024, VAL-006 (Audit 2 COLL-10)). Audit 2 precision: derive the categories from the cards held and order them with the API mapping (`sortOrder`); price bands in the user currency; seven sorts; ties broken by date descending then a stable ID; unknown values last in both directions and excluded from the price bands; handle an unavailable conversion explicitly; remove the buyback-only filter if it is not in scope, without letting it replace the required controls; search, filters and sort stay pinned; the total always covers the whole collection. The behaviour of the Replit `collectionSort.ts` can guide the rewrite.
- Acceptance: no Sports category without a Sports card; the USD to EUR conversion is applied before the filter; unknown grades last; a null value last for both value ascending and value descending; ties broken by date; an empty filter result leaves the global total unchanged; reset when leaving the tab.

#### CHG-D1-29 Sum the collection value in integer cents

- Status: To do
- Target: REST (`C/utils/collectionValue.ts`); PENDING-MAIN PR 40550 (`PR:utils/collection.ts`)
- Rules: VAL-004
- Priority: P2 (prototype rule)
- Current behaviour: float sum of `insuredValue ?? 0`; PR 40550 does not guard against negative or non finite values.
- Required behaviour: each card value rounded to cents, summed in integer cents (0.1 + 0.2 gives 30 cents); non finite or negative values ignored.
- Where to change: the single helper of CHG-D1-7.
- How: `cards.reduce((cents, c) => cents + (Number.isFinite(c.insuredValue) && c.insuredValue > 0 ? Math.round(c.insuredValue * 100) : 0), 0) / 100`. Jira does not say whether rounding comes before or after the currency conversion; keep the USD sum in cents and convert the total.
- Depends on: nothing
- Audit: `audits/audit-D1-portfolio-collection-history.md`
- Audit 2: M-01 (Audit 2 rules FND-058, DATA-026 (Audit 2 DATA-04), FND-060, DATA-020, API-130 (Audit 2 DATA-06), PORT-004, PORT-007, PORT-013, PORT-021, COLL-006, COLL-032 (Audit 2 COLL-02)). Sum of [100, null, 0] must be 100.

#### CHG-D2-16 Complete the sold state of the card page

- Status: To do
- Target: REST
- Rules: SOLD-013, SOLD-014, SOLD-015, SOLD-016, SOLD-008, CARD-035, SOLD-023
- Priority: P2 (GAC-92, sprint 4)
- Current behaviour: banner and receipt, one button "Close", back to the previous screen; the pill appears only when the sale completed in the current session; once the partner stops listing the card its route shows "This card is no longer in your wallet.".
- Required behaviour: "SOLD" ribbon, balance pill with the updated balance, "You received [amount] USDC"; button "Open again" opening the Buy Bottom Sheet when the card's pack is known and open, otherwise "Discover packs" opening the Packs tab; back returns to the Collection. A sold card later opens in the visitor version.
- Where to change: `CollectiblesCard.tsx`, `C/components/CardDisplay/OwnedCardState.tsx`.
- How: show the pill whenever the card has a completed sale; resolve the pack with the local `packCode` of the card or with `getCardStats` then `GET /v1/packs/{packId}` and the catalogue; strings `collectibles.card.discover_packs` "Discover packs" and the "Open again" key of CHG-D2-7; `navigation.popTo` the Collection after a sale; when the mint is not in the inventory, render the visitor page instead of the "not found" text.
- Depends on: CHG-D2-7, CHG-D2-13, CHG-D2-25
- Audit: `audits/audit-D2-cards-buyback-transfer.md`
- Audit 2: M-11 (Audit 2 rules BB-004, BB-005, BB-006, BB-009, RPL-004 (Audit 2 CARD-01), BB-027, BB-034, BB-037 (Audit 2 CARD-02), BB-036, BB-038, BB-042, BB-043 (Audit 2 CARD-03), SOLD-007, BB-040, BB-041, SOLD-017, SOLD-018 (Audit 2 CARD-04), SOLD-010, SOLD-011, SOLD-014, SOLD-015, SOLD-016 (Audit 2 CARD-05))

#### CHG-D2-20 Align the slab gestures with GAC-91

- Status: To do
- Target: REST
- Rules: SPIN-002, SPIN-005, SPIN-006, SPIN-008, SPIN-010, SPIN-014, SPIN-016
- Priority: P2 (GAC-91, sprint 4)
- Current behaviour: the bundled prototype scene (`C/components/CollectiblesMotion/collectiblesMotion.generated.ts`, generated from sources that are not in the repository) snaps every release to the front, spins a full turn on a fast flick, tilts up to 32 degrees when there is no back, keeps the zoom after release, toggles 1x and 2.5x on double tap, zooms from 1x to 4x on pinch, and exposes English keyboard instructions to assistive technologies.
- Required behaviour: a horizontal swipe follows the finger and snaps to the nearest side, front or back; a second swipe returns to the front; without a back image the swipe does nothing and zoom still works; pinch zooms up to a maximum set by Design; one-finger pan while zoomed; the slab returns to its normal size when the fingers are lifted; the current image stays while a higher resolution loads; no visible hint; interactions reachable by assistive technologies.
- Where to change: the scene source (outside the repo, then regenerate the bundle) or a native reimplementation in `C/components/InteractiveCard/` with gesture-handler and reanimated.
- How: change the release rule to "nearest multiple of 180 degrees when a valid back exists, else 0"; remove the inertial spin; clamp yaw to 0 without a back; reset the scale on the last pointer up; remove the double tap unless Jira adopts it (SPIN-008); pass the localized accessibility strings through the `copy` map of `CollectiblesMotion.tsx:82-103` and replace the keyboard sentence with native accessibility actions ("Show back", "Zoom in", "Reset"). Decide SPIN-006 ("Show back" control) and SPIN-007 (maximum zoom) first.
- Depends on: decisions SPIN-006, SPIN-007; creative handoff GAC-117 and GAC-118
- Audit: `audits/audit-D2-cards-buyback-transfer.md`
- Audit 2: M-14 (Audit 2 rules SPIN-002, SPIN-005, SPIN-007, SPIN-010, SPIN-013 (Audit 2 CARD-09), SPIN-007, SPIN-008 (Audit 2 CARD-10)). Audit 2: Mobile uses a WebView scene generated from the prototype; find the source and the generation of the scene and check its version against the current Replit (the local Replit already has pinch, but its zoom stays active after release); image fallback when the front is missing or fails; no spin without a back; keep reduced motion and the hardware and network adaptation; separate gesture events from financial commands. Decide the zoom limit (Audit 2 decision D-07) before reusing the 4x limit of the prototype.
- Acceptance: without a back image, no rotation; without a front image, no interaction; pinch then release returns to normal size; pan and scroll never trigger a purchase or a sale; usable with reduced motion and a slow network. Validate on a device or simulator: the wrapper alone does not prove conformity.

#### CHG-D2-22 Batch buyback: report how many sales failed, and reset Turbo on "Buy again"

- Status: To do
- Target: REST; STACK-5X branch 5.2 (provider)
- Rules: BB-031, BB-045, BB-032
- Priority: P2 (GAC-102, GAC-103, GAC-107, sprint 4)
- Current behaviour: `sellCards` stops at the first failure and the screen shows one generic message (`C/views/CollectiblesReveal/CollectiblesBatchReveal.tsx:381-402`); "Buy again" reopens the purchase sheet with the previous Turbo choice (`:726`).
- Required behaviour: cards that sell leave the selection, cards that fail stay selected and in the collection, and the error states how many failed (prototype copy: "Buyback didn't go through for 1 card. It's still selected. Try again." and "Couldn't sell {count} cards. Your unsold cards are still selected. Try again."). The Auto-buyback toggle is off each time the Buy Bottom Sheet opens.
- Where to change: `C/providers/pack-partner/PackPartnerProvider.ts` (`sellCards` returns per card results), `CollectiblesBatchReveal.tsx`, en.json.
- How: decide whether a signing rejection must still stop the remaining signatures (today's safety rule PP-BATCH-02 and PP-SELL-10); count failed and not attempted cards for the message; pass `turbo: false` in `initialOptions`.
- Depends on: BATCH chapter decision on the batch gesture
- Audit: `audits/audit-D2-cards-buyback-transfer.md`

#### CHG-D2-27 Block other actions during a sale on the card page, and show a missing quote as a disabled control

- Status: To do
- Target: REST
- Rules: BB-039, BB-008, BB-044
- Priority: P2 (Replit only rules)
- Current behaviour: while a sale runs on the card page the header back, share and "…" stay active (`C/views/CollectiblesCard/CollectiblesCard.tsx:222-253`). On the revealed card a missing quote hides the control and shows a status box.
- Required behaviour: no other action of the screen during a sale or its celebration. If the amount is not available, the amount shows a dash and the control is disabled; if the buyback cannot be offered, a message says it is not available and that the card is safe (prototype copy: "Buyback isn't available right now. Your card is safe.").
- Where to change: `CollectiblesCard.tsx`, `CollectiblesReveal.tsx`, the swipe control of CHG-D2-2.
- How: disable the header actions while `isSelling`; give the swipe control a disabled state with "Accept buyback · -"; add the unavailable string.
- Depends on: CHG-D2-2
- Audit: `audits/audit-D2-cards-buyback-transfer.md`
- Audit 2: M-11 (Audit 2 rules BB-004, BB-005, BB-006, BB-009, RPL-004 (Audit 2 CARD-01), BB-027, BB-034, BB-037 (Audit 2 CARD-02), BB-036, BB-038, BB-042, BB-043 (Audit 2 CARD-03), SOLD-007, BB-040, BB-041, SOLD-017, SOLD-018 (Audit 2 CARD-04), SOLD-010, SOLD-011, SOLD-014, SOLD-015, SOLD-016 (Audit 2 CARD-05))

#### CHG-D2-4 Add the countdown to the POC (Collection pill, buyback area, expiry while the screen is open)

- Status: Partly done (2026-12-02, collectibles-rest, commit 754be581791: `getBuybackTimeLeft` implements the countdown rule ("72h left" rounded up, minutes under one hour, never zero), `useBuybackTimeLeft` refreshes every minute and on return to the foreground, and the buyback area of the reveal and card pages shows "[n]h left" / "[n]m left" with "[time] to accept buyback" and "This card can't be sold back anymore." when the window closes on screen. Not done: the Collection pill and the card page primary button switching state at expiry)
- Target: REST
- Rules: BB-016, BB-017, BB-018, BB-019, BB-020, BB-021, BB-022, BB-024, BB-025, CARD-012
- Priority: P0 for the Collection pill (GAC-75, sprint 2); P1 for the card page (GAC-90, sprint 3)
- Current behaviour: no countdown exists. The tile shows only "Selling" for a pending sale (`C/components/CardTile/CardTile.tsx:113-124`); the card page shows the amount without time (`C/components/CardDisplay/CardInformation.tsx:219-250`); nothing happens at the deadline until another read (`C/providers/pack-partner/hooks/useBuybackOffer.ts:56-59`).
- Required behaviour: pill "Buyback · [n]h left" with one hour or more left, "Buyback · [n]m left" under one hour, never "0h left" or "0m left", hidden when the window is closed or the card is sold, transferred, redeemed or not the user's. Hours are rounded up and clamped to 0..72 (Replit only): 72 right after opening, 71 exactly one hour later. Refresh at least every 60 seconds and when the app returns to the foreground. Accessible label "{hours} hours left to accept buyback" (Replit only). On the card page the buyback area shows the amount with the same time left, and when the window closes while the page is open the area disappears and the primary button switches to its closed state without leaving the page.
- Where to change: new `C/utils/buybackCountdown.ts` (pure: `getBuybackTimeLeft(expiresAt, now)` returning `{unit: 'h' | 'm', value}` or undefined), new `C/hooks/useNow.ts` (interval plus AppState 'active' listener), `C/components/CardTile/CardTile.tsx`, `C/components/CardDisplay/CardInformation.tsx` or the new buyback area (CHG-D2-14), `C/views/CollectiblesCard/CollectiblesCard.tsx` (derive "window open" from the countdown so the button switches at the deadline).
- How: add strings `collectibles.collection.buyback_hours` "Buyback · {{count}}h left", `collectibles.collection.buyback_minutes` "Buyback · {{count}}m left" (same keys as pr-40550 so the two branches converge), `collectibles.card.buyback_time_left_hours` "{{count}}h left", `collectibles.card.buyback_time_left_minutes` "{{count}}m left", `collectibles.collection.buyback_a11y` "{{count}} hours left to accept buyback". Unit tests for the boundaries: 72 h, 71 h 59 min, 60 min, 59 min, 1 min, 0.
- Depends on: CHG-D2-3
- Audit: `audits/audit-D2-cards-buyback-transfer.md`
- Audit 2: M-09 (Audit 2 rules COLL-013, PORT-005, COLL-023, COLL-024, COLL-038 (Audit 2 COLL-01), PORT-004, PORT-007, PORT-013, PORT-021, COLL-006, COLL-032 (Audit 2 COLL-02), PORT-019, PORT-020, COLL-028, COLL-029 (Audit 2 COLL-03), PORT-011, PORT-012, PORT-009 (Audit 2 COLL-04), COLL-021, BB-009, BB-012, BB-016, BB-017, BB-018, BB-021 (Audit 2 COLL-06)). Audit 2: show a pill based on the offer and its real deadline, in hours then minutes under one hour; refresh on return to the foreground; check the consistency of Collection, Home, total and percentage.
- Acceptance: 60 minutes left shows hours, 59 minutes shows minutes, expiry removes the pill; keep or replay never shifts the deadline.

#### CHG-B37 Host the collector profile and the feed in MetaMask Social when Social ships

- Status: Later (Social is out of v1; to do when MetaMask Social ships)
- Target: REST
- Rules: SOC-019, SOC-020, SOC-022 to SOC-026, SOC-029, SOC-032, SOC-033, SOC-037, LEAD-020
- Priority: Decision first
- Current behaviour: the POC has its own profile screen (tabs "Collectibles", "Posts", "Pokédex") and its own feed inside the Collectibles stack (`R/views/CollectiblesExplore/CollectiblesProfile.tsx`, `CollectiblesFeed.tsx`); MetaMask Social screens are untouched.
- Required behaviour: from the prototype only: a "Collectibles" tab placed last on every Social profile; collectible posts inside the normal Social feed with the attachment card and "Open this pack".
- Where to change: the Social feature of the app, not the Collectibles stack.
- How: to be designed with the Social team after GAC-31; the differences per rule are in the SOC table.
- Depends on: the Social release.
- Audit: `audits/audit-B-discovery-social.md`

#### CHG-B34 Bring the post composer to the Replit rule when Social ships

- Status: Later (Social is out of v1; to do when MetaMask Social ships)
- Target: REST
- Rules: SOC-044, SOC-045, SOC-046
- Priority: P2
- Current behaviour: caption limit 500 (`R/components/CollectiblesShareComposer/CollectiblesShareComposer.tsx:93`), toast "Post shared", no set and no source pack in the snapshot (`R/hooks/useCollectiblesShare.tsx:18-28`), no check at publish time that the card is still kept, accessible name "Share card" on the batch results.
- Required behaviour: text of up to 280 characters; "Posted to your profile."; attachment with name, set, grading, art, rarity, market value and source pack; the post is created only if the card is still kept; "Post [name]".
- Where to change: the composer, the hook, `CollectiblesBatchResults.tsx:277-284`, strings `collectibles.social_preview.*`.
- How: `maxLength={280}`; add `set` and `packCode` to `CollectiblesCardShareSnapshot`; re-read the card state before `mutateAsync`; a string "Post {{name}}".
- Depends on: the Social release and CHG-B6.
- Audit: `audits/audit-B-discovery-social.md`

#### CHG-B13 Fix the unit of the spent volume on the collector profile

- Status: Done (2026-12-02, collectibles-rest, commit 754be581791: the collector profile volume is shown in USD through the shared converter `usdFromBaseUnits`)
- Target: REST
- Rules: LEAD-007, SOC-021
- Priority: P0 (money display defect)
- Current behaviour: `R/views/CollectiblesExplore/CollectiblesProfile.tsx:113-117` prints `formatUsd(Number(summary.data.spentUsd))`, while `R/components/CollectiblesDiscovery/LeaderboardRow.tsx:30-34` prints the same field divided by 1,000,000. The API defines `spentUsd` as USDC base units with six decimals (`A/src/api/wallets/dto/wallets.dto.ts:112-114`), so the profile shows a figure one million times too high.
- Required behaviour: Volume is shown as a USD amount.
- Where to change: `CollectiblesProfile.tsx:117`; add one helper in `R/utils/format.ts`.
- How: `usdFromBaseUnits(value: string): number` = `new BigNumber(value).shiftedBy(-6).toNumber()`; use it in `CollectiblesProfile.tsx`, `LeaderboardRow.tsx:34`, `R/components/CollectiblesDiscovery/IndexedCard.ts:28-31` and `saleReceipt.ts:10`; document the unit on `WalletSummary.spentUsd` in `CollectiblesApiClient.ts`. Tests: `format.test.ts`; an Explore view test where "25000000" renders "$25".
- Depends on: nothing.
- Verification: the defect was re-read in the code by a second pass after the audit.
- Audit: `audits/audit-B-discovery-social.md`

#### CHG-C1-13 Fix the recovery banner crash on pending operations

- Status: Done (2026-12-02, collectibles-rest, commit 754be581791: `isOperationResumable` restored, the recovery banner compiles again)
- Target: REST
- Rules: ERR-014, ERR-018, ERR-012
- Priority: P0
- Current behaviour: `C/components/AttentionBanner/AttentionBanner.tsx:9` imports `isOperationResumable` from `providers/pack-partner/utils/operations`, which does not export it. `getAttentionKind` calls it for every operation that is not `opened` (:20), which throws and takes down the Collectibles home whenever a purchase is `submitted`, `paid`, `expired` or `failed`.
- Required behaviour: the banner shows "A pack is being opened" for a resumable operation without error, "You have a card to reveal" for an opened one, and "A pack needs your attention" otherwise.
- Where to change: `providers/pack-partner/utils/operations.ts` (belongs to stack 5.3) or `AttentionBanner.tsx`.
- How: export `isOperationResumable = (operation) => !isOperationTerminal(operation)` next to `isOperationTerminal` (:22-24), or inline that expression in the banner. The existing test "returns processing for a resumable operation without error" in `AttentionBanner.test.tsx` covers it; make sure the type check and that test run in CI for the remainder branch.
- Depends on: nothing.
- Verification: the defect was re-read in the code by a second pass after the audit.
- Audit: `audits/audit-C1-buy-fund-errors.md`
- Audit 2: M-01 (Audit 2 rules FND-058, DATA-026 (Audit 2 DATA-04), FND-060, DATA-020, API-130 (Audit 2 DATA-06), PORT-004, PORT-007, PORT-013, PORT-021, COLL-006, COLL-032 (Audit 2 COLL-02))

#### CHG-D1-16 Restore a compiling card value on the POC

- Status: Done (2026-12-02, collectibles-rest, commit 754be581791: `getCardValue` returns the Insured Value (decision 7), an asking price never replaces it, the "Asking price" label is gone; unit tests updated and passing)
- Target: REST
- Rules: COLL-017, COLL-020, LIVE-027
- Priority: P0 (the branch does not type-check)
- Current behaviour: `C/components/CardTile/CardTile.tsx:17,129`, `C/components/CardDisplay/CardDisplay.tsx:17,50` and `C/components/CardDisplay/CardInformation.tsx:25,136` import `getCardValue` from `C/utils/collectionValue.ts`, which at HEAD exports `getCollectionValueUsd` only (6 lines). The function existed until commit d0e6a54a88d as `max(insuredValue, listedPriceUsd)`.
- Required behaviour: the tile value is the Insured Value, with "-" when it is missing and no fallback.
- Where to change: the three components, `C/utils/collectionValue.test.ts`, `docs/collectibles/pack-partner-business-rules.md` (PP-CARD-21).
- How: do not restore the "higher of insured value and asking price" rule; pass `card.insuredValue` (`CardSummary` already defaults to it, `CardSummary.tsx:28`). For the card page, the label and value choice (`valueSource`, "Asking price") belongs to CARD-010 of the other auditor. Then run `yarn lint:tsc`.
- Depends on: nothing
- Verification: the defect was re-read in the code by a second pass after the audit.
- Audit: `audits/audit-D1-portfolio-collection-history.md`
- Audit 2: M-01 (Audit 2 rules FND-058, DATA-026 (Audit 2 DATA-04), FND-060, DATA-020, API-130 (Audit 2 DATA-06), PORT-004, PORT-007, PORT-013, PORT-021, COLL-006, COLL-032 (Audit 2 COLL-02)). Audit 2 asks to define the individual value contract explicitly; Collection and the Card List Item use the Insured Value; the POC behaviour `max(insuredValue, listedPriceUsd)` outside Collection must not be restored globally, nor an old `price` or buyback fallback that would contradict GAC-75. Decision 7 settles it: the value of a card is its Insured Value everywhere. Keep `getCollectionValueUsd` as the sum of Insured Values, unknown values counted as zero for the sum only.
- Acceptance: no import without an export (run the project TypeScript check); a card with `insuredValue` null shows "-", a card with `insuredValue` 0 shows a real zero; the sum of [100, null, 0] is 100.

#### CHG-D2-1 Restore the helpers the last POC commit dropped (the branch does not type-check)

- Status: Done (2026-12-02, collectibles-rest, commit 754be581791: `getCardValue`, `getBuybackDisplay`, `BuybackDisplay`, `isOperationResumable`, `getCollectiblesCommentTarget` and the `useCollectiblesFollow` re-export restored; `tsc` shows no error left in Collectibles or Homepage apart from modules missing from the local node_modules)
- Target: REST
- Rules: BB-005, BB-008, BB-015, BB-028, BB-029, CARD-010, CARD-012, CARD-024 (every buyback and card value display depends on them)
- Priority: P0 (correctness defect on the money path)
- Current behaviour: `C/views/CollectiblesCard/CollectiblesCard.tsx:52,115` and `C/views/CollectiblesReveal/CollectiblesReveal.tsx:77,339` import and call `getBuybackDisplay`, and `C/components/BuybackOffer/BuybackOffer.tsx:17` imports the type `BuybackDisplay`, from `C/providers/pack-partner/hooks/useBuybackOffer.ts`, which no longer exports them (the file now equals the stack 5.4 version). `C/components/CardTile/CardTile.tsx:17`, `C/components/CardDisplay/CardDisplay.tsx:17` and `C/components/CardDisplay/CardInformation.tsx:25` import `getCardValue` from `C/utils/collectionValue.ts`, which only exports `getCollectionValueUsd`. Same pattern outside this chapter: `isOperationResumable` (`C/components/AttentionBanner/AttentionBanner.tsx`), `getCollectiblesCommentTarget` (`C/views/CollectiblesExplore/CollectiblesFeed.tsx`), `useCollectiblesFollow` (`C/views/CollectiblesExplore/CollectiblesProfile.tsx`). At run time the card page and the reveal throw when they call an undefined function. Found by a static import check, not by running tsc.
- Required behaviour: the POC builds and the buyback state machine of the screens (checking, available, unavailable, error, pending) exists in one tested place.
- Where to change: `C/providers/pack-partner/hooks/useBuybackOffer.ts` (or a new `C/utils/buybackDisplay.ts` if the stack 5.4 file must stay untouched), `C/utils/collectionValue.ts`.
- How: bring back `BuybackDisplay` and `getBuybackDisplay` from commit d0e6a54a88d (same file path). For `getCardValue`, do not restore the old "max of insured value and asking price" rule: return the insured value only (see CHG-D2-12), or delete the helper and read `card.insuredValue` in the three callers. Fix the three other broken imports or remove their callers. Add unit tests for `getBuybackDisplay` (one per status) and run `yarn lint:tsc` on the branch.
- Depends on: nothing
- Verification: the defect was re-read in the code by a second pass after the audit.
- Audit: `audits/audit-D2-cards-buyback-transfer.md`
- Audit 2: M-01 (Audit 2 rules FND-058, DATA-026 (Audit 2 DATA-04), FND-060, DATA-020, API-130 (Audit 2 DATA-06), PORT-004, PORT-007, PORT-013, PORT-021, COLL-006, COLL-032 (Audit 2 COLL-02)). Audit 2 found the same static link defect (`CardTile.tsx`, `CardDisplay.tsx` and `CardInformation.tsx` import `getCardValue` from `utils/collectionValue.ts`, which only exported `getCollectionValueUsd`).
- Acceptance: no import without an export; run the project TypeScript check.

#### CHG-D1-28 Divide the profile Volume by 1,000,000

- Status: Done (2026-12-02, collectibles-rest, commit 754be581791: same fix as CHG-B13)
- Target: REST
- Rules: HIST-014 (and the statistics of HIST-013)
- Priority: P1 (wrong amount displayed; Social surface)
- Current behaviour: `C/views/CollectiblesExplore/CollectiblesProfile.tsx:117` prints `formatUsd(Number(summary.data.spentUsd))`. `spentUsd` is in USDC base units (25 USD is "25000000": `src/api/wallets/dto/wallets.dto.ts:112-114`, `docs/guides/indexing.md:29`); the leaderboard row divides by 1,000,000 (`C/components/CollectiblesDiscovery/LeaderboardRow.tsx:34`), the profile does not.
- Required behaviour: the amount in dollars.
- Where to change: `CollectiblesProfile.tsx`.
- How: add one helper `baseUnitsToUsd(value: string): number` next to `saleReceiptUsd` (`C/components/CollectiblesDiscovery/saleReceipt.ts`) and use it in the profile, the leaderboard row and `indexedCardPreview`. View test with "25000000" expecting "$25.00".
- Depends on: nothing
- Verification: the defect was re-read in the code by a second pass after the audit.
- Audit: `audits/audit-D1-portfolio-collection-history.md`

#### CHG-A1-18 Neutralise the Epic sort wording and colours pending Legal

- Status: Withdrawn (decision 7 of 2026-12-02: Legal validated "Epic vs Odds", wording and colours, so nothing has to be neutralised)
- Target: REST
- Rules: FND-040, FND-042
- Priority: Decision first
- Current behaviour: `collectibles_discovery.sort_epicRatio` = "Longest relative Epic drought"; `PacksTab.tsx:128-146` prints "{{delta}} pulls vs. the average Epic interval" in the warning colour from ratio 1.1 and the error colour from 1.5; no independence statement.
- Required behaviour: nothing may suggest an Epic is due; the "Epic vs Odds" sort must not be released before Legal validates it.
- Where to change: `C/views/CollectiblesHome/PacksTab.tsx`; `C/views/CollectiblesHome/discoveryFilters.ts`; en.json `collectibles_discovery.sort_epicRatio`, `epic_interval_delta`.
- How: hide the `epicRatio` sort option behind the Epic sub-flag of CHG-A1-5 (default off). If Legal validates, rename the option to the validated label ("Epic vs Odds" is the working title) and reuse the band helper of CHG-A1-6; drop the word "drought". The detailed sort rules are in the PACK audit (PACK-048, PACK-049).
- Depends on: CHG-A1-5
- Audit: `audits/audit-A1-foundations-nav-home.md`
- Audit 2: M-07 (Audit 2 rules PACK-015, PACK-051, PACK-003, PACK-019, FND-020 (Audit 2 PACK-09), PACK-038, PACK-039 (Audit 2 PACK-10), PACK-040, PACK-041, PACK-046, PACK-047, PACK-048, PACK-050 (Audit 2 PACK-11), PACK-056, PACK-057, EPIC-006 (Audit 2 PACK-12), PACK-052, PACK-014 (Audit 2 PACK-13), EPIC-004, EPIC-005 (Audit 2 EPIC-01), EPIC-005 (Audit 2 EPIC-02), EPIC-015 (Audit 2 EPIC-03), EPIC-006, EPIC-007, EPIC-011, EPIC-017 (Audit 2 EPIC-04), PDET-016, PDET-017, PDET-018 (Audit 2 EPIC-05), EPIC-022, FND-040 (Audit 2 EPIC-06), EPIC-006 (Audit 2 EPIC-07))

#### CHG-E2-15 Make the Core pack lists independent of the Collectibles API

- Status: Withdrawn (decision 1 of 2026-12-02: the API catalogue owns eligibility and Mobile must not list packs from the partner directly, so Core depends on the Collectibles API; what remains, recording that dependency in ADR-006 and ADR-027, is carried by CHG-E1-16)
- Target: REST
- Rules: ADR-006, ADR-027, DATA-006
- Priority: Decision first
- Current behaviour: Home, Popular and Packs take their list of packs from `useCollectiblesPackTypes` (`CollectiblesSection.tsx:92-99`, `C/views/CollectiblesHome/OverviewTab.tsx:129`, `C/views/CollectiblesHome/PacksTab.tsx:93`); pack detail reads the live partner offer only when the API lists the pack (`C/views/CollectiblesPack/CollectiblesPack.tsx:92-94`). With the mock client on mainnet the catalogue is empty, so no pack is reachable.
- Required behaviour: two sources disagree. ADR-006 and ADR-027 (Confluence): Core depends on Collector Crypt only; the packs list with names, prices and availability comes from the Collector Crypt API, and a Core screen must work with the Collectibles API absent. GAC-140 (API-007): the eligible catalogue is the Collectibles API's, built from partner machines and MetaMask's visibility policy.
- Where to change: `C/hooks/useCollectiblesPackTypes.ts` consumers; possibly a new hook `useCollectiblesPacks` in `C/hooks/`.
- How: after the decision. If Core must stand alone: list packs from `usePackPartnerPacks()` and treat the API catalogue as optional enrichment (order, counter, category), with a defined fallback order (price ascending) and the approved-machine allowlist kept in Mobile or in remote configuration. If the API owns eligibility: record that Core depends on the Collectibles API for P0 and update ADR-006 and ADR-027 in the catalogue.
- Depends on: decision API-007 (Benoit Mulocher, Edouard Bougon).
- Audit: `audits/audit-E2-provider-data-flag.md`

---

## Collectibles API

### Index

| Entry     | Status    | Priority                                | Change                                                                                                | Rules                                                                                                                                                                                                                                                                                                     |
| --------- | --------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CHG-A1-24 | To do     | P0                                      | Round the average pulls per Epic up, and break ratio ties by price                                    | EPIC-004, EPIC-005, EPIC-007, EPIC-012, EPIC-013, EPIC-014,…                                                                                                                                                                                                                                              |
| CHG-A1-25 | To do     | P0                                      | Return a curated display name and a pack tier in the catalogue                                        | FND-001, FND-032, POP-014, FND-012                                                                                                                                                                                                                                                                        |
| CHG-A2-8  | To do     | P0                                      | Add pack tier, pack artwork and category icon to the catalogue                                        | PACK-034, PACK-006, PACK-029, PDET-006 (PACK-035 if the lad…                                                                                                                                                                                                                                              |
| CHG-A1-23 | To do     | Decision first                          | Define "most sold" and expose it                                                                      | HOME-006, POP-004, HOME-030, FND-011                                                                                                                                                                                                                                                                      |
| CHG-A1-26 | To do     | Decision first                          | Decide whether eligibility is an approved list, and document the removal procedure                    | FND-028, FND-029, FND-031, FND-038, HOME-008                                                                                                                                                                                                                                                              |
| CHG-A2-4  | To do     | Decision first                          | Decide how an unassigned pack is listed, then align API and client                                    | PACK-030 (PACK-005, PACK-012)                                                                                                                                                                                                                                                                             |
| CHG-A2-5  | To do     | Decision first                          | Keep packs without Epic data at the end of the Epic sort and base the ratio on the rounded-up average | PACK-048, PACK-057 (EPIC-004, EPIC-005)                                                                                                                                                                                                                                                                   |
| CHG-A2-10 | To do     | Decision first                          | Represent an unavailable pack instead of dropping it                                                  | PDET-032, PDET-023 (FND-035, PACK-004)                                                                                                                                                                                                                                                                    |
| CHG-B20   | To do     | Decision first                          | Decide the eligibility of "Greatest hits" and make the API serve it                                   | HITS-004, HITS-005, HITS-017                                                                                                                                                                                                                                                                              |
| CHG-B24   | To do     | Decision first                          | Decide which money data of other wallets the API returns                                              | SOC-031, SOC-030                                                                                                                                                                                                                                                                                          |
| CHG-B25   | To do     | Decision first                          | Align the leaderboard contract between the API, the Social client and the screens                     | LEAD-002, LEAD-004, LEAD-011, LEAD-013, LEAD-014, LEAD-017,…                                                                                                                                                                                                                                              |
| CHG-B30   | To do     | Decision first                          | Review the species resolver against the list of variants and forms                                    | DEX-011, DEX-012                                                                                                                                                                                                                                                                                          |
| CHG-B31   | To do     | Decision first                          | Let the Social service read what the boundary says it reads, or correct the boundary                  | SOC-004, LEAD-012                                                                                                                                                                                                                                                                                         |
| CHG-B35   | To do     | Decision first                          | Add the profile statistics that the Social profile rules need                                         | SOC-021, SOC-026                                                                                                                                                                                                                                                                                          |
| CHG-C1-22 | To do     | Decision first                          | Enforce pack eligibility on the relay purchase operations                                             | BUY-009, BUY-010, ERR-016                                                                                                                                                                                                                                                                                 |
| CHG-D1-22 | To do     | Decision first                          | Make the order of the wallet history explicit                                                         | HIST-005, HIST-006                                                                                                                                                                                                                                                                                        |
| CHG-D1-24 | To do     | Decision first                          | Decide whether the history must know transferred and redeemed pulls                                   | HIST-009                                                                                                                                                                                                                                                                                                  |
| CHG-D1-25 | To do     | Decision first                          | Decide the source of the collection value history                                                     | VAL-009 to VAL-012                                                                                                                                                                                                                                                                                        |
| CHG-D2-23 | To do     | Decision first                          | Extend the card status model (transferred, redeemed, pending)                                         | SOLD-001, SOLD-002, SOLD-003, SOLD-005, XFER-009, XFER-012,…                                                                                                                                                                                                                                              |
| CHG-D2-24 | To do     | Decision first                          | Transfer to another Solana wallet has no operation anywhere                                           | XFER-001 to XFER-014, CARD-026                                                                                                                                                                                                                                                                            |
| CHG-E1-10 | To do     | Decision first                          | Decide and implement the shape of the since-last-Epic count                                           | API-027, API-086, DATA-011, DATA-012                                                                                                                                                                                                                                                                      |
| CHG-E1-11 | To do     | Decision first                          | Allow an all-time window on Greatest hits if the decision requires it                                 | API-018                                                                                                                                                                                                                                                                                                   |
| CHG-E1-13 | To do     | Decision first                          | Decide how a gift counts in spend                                                                     | API-036, API-040                                                                                                                                                                                                                                                                                          |
| CHG-E1-15 | To do     | Decision first                          | Decide the eligibility policy and make a machine removable in time, on lists and on purchase          | API-007, API-008, API-009, RELAY-004                                                                                                                                                                                                                                                                      |
| CHG-E1-18 | To do     | Decision first                          | Decide whether Social may read the address leaderboard                                                | API-004, API-061                                                                                                                                                                                                                                                                                          |
| CHG-E1-19 | To do     | Decision first                          | Add a count of packs purchased if "popular" means packs sold                                          | API-010, API-013                                                                                                                                                                                                                                                                                          |
| CHG-E2-19 | To do     | Decision first                          | Define how a category gets its icon                                                                   | ASSET-007                                                                                                                                                                                                                                                                                                 |
| CHG-A2-6  | To do     | P1                                      | Expose the pulls since the last Epic per rarity                                                       | PDET-016, PDET-017 (PDET-018)                                                                                                                                                                                                                                                                             |
| CHG-A2-7  | To do     | P1                                      | Provide the real "Top card" value and stop presenting the band bound as a maximum card value          | PDET-010 (PACK-032 option c)                                                                                                                                                                                                                                                                              |
| CHG-A2-9  | To do     | P1                                      | Order "In this pack" by Insured Value, highest first                                                  | PDET-024 (PDET-043)                                                                                                                                                                                                                                                                                       |
| CHG-B21   | To do     | P1                                      | Give the indexed Card the fields of the Card List Item                                                | HITS-010, LIVE-014, LIVE-029                                                                                                                                                                                                                                                                              |
| CHG-D2-25 | To do     | P1                                      | Return the pack type with the last opening of a card                                                  | CARD-027, PUB-008, PUB-012, PUB-013, SOLD-014, SOLD-015                                                                                                                                                                                                                                                   |
| CHG-E1-8  | To do     | P1                                      | Expose structured card fields on indexed cards                                                        | API-019, API-063, API-064, API-078, RELAY-028                                                                                                                                                                                                                                                             |
| CHG-E1-9  | To do     | P1                                      | Return the pack type in the last opening of a card, and allow several cards per call                  | API-028, API-029, API-031, API-071                                                                                                                                                                                                                                                                        |
| CHG-E1-14 | Done      | P1                                      | Make paid packs that are not opened yet visible for their buyer                                       | API-036, API-091, PROV-024                                                                                                                                                                                                                                                                                |
| CHG-E1-17 | To do     | P1                                      | Tell "no packs available" apart from "catalogue unavailable"                                          | API-024, DATA-020, DATA-024                                                                                                                                                                                                                                                                               |
| CHG-E1-20 | To do     | P1                                      | Serve the public details of a card that the user does not own                                         | API-065, RELAY-022, RELAY-027                                                                                                                                                                                                                                                                             |
| CHG-E1-22 | To do     | P1                                      | Give Mobile a bounded way to read buyback offers for a whole collection                               | API-067, DATA-013, RELAY-020                                                                                                                                                                                                                                                                              |
| CHG-E1-23 | To do     | P1                                      | Add the pack detail data the API does not have: top card, tier, partner wallet list                   | API-066, API-081, API-087                                                                                                                                                                                                                                                                                 |
| CHG-E1-24 | To do     | P1                                      | Document the pack ID derivation or accept a lookup by memo                                            | API-034, PROV-012                                                                                                                                                                                                                                                                                         |
| CHG-N1    | To do     | P1 (before the mocks are replaced)      | Qualify card identities by chain in the card reads                                                    | API-028, API-030 (Audit 2 API-04), API-043, API-044, API-045 (Audit 2 API-08)                                                                                                                                                                                                                             |
| CHG-E1-21 | To do     | P2                                      | Accept the paging parameters the partner contract uses, if they are needed                            | RELAY-023, RELAY-029                                                                                                                                                                                                                                                                                      |
| CHG-N2    | To do     | P2 (targeted validation, not a general… | Verify the historical aggregates with targeted scenarios                                              | API-032, API-117 (Audit 2 API-05), API-036, API-147 (Audit 2 API-06), API-040, API-134, API-135 (Audit 2 API-07), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09), API-051, API-052, API-053, API-056 (Audit 2 API-10), API-058, API-059, API-060, API-061 (Audit 2 API-11) |
| CHG-A2-2  | Done      | P0                                      | Order ties by price and by category order in the catalogue sorts (checked twice)                      | PACK-013, PACK-046, PACK-050                                                                                                                                                                                                                                                                              |
| CHG-A2-3  | Done      | P0                                      | Seed the category order with Pokemon first (checked twice)                                            | PACK-007 (PACK-011 for the rest of the list)                                                                                                                                                                                                                                                              |
| CHG-E1-12 | Done      | P0                                      | Order the categories by popularity with Pokémon first                                                 | API-021, API-023                                                                                                                                                                                                                                                                                          |
| CHG-E1-7  | Done      | Decision first                          | Settle the multi-pack limit: 5 in code, 20 in Jira (checked twice)                                    | API-088, RELAY-014, BUY rules on quantity (GAC-77 comment o…                                                                                                                                                                                                                                              |
| CHG-E1-1  | Withdrawn | Withdrawn                               | Align the endpoint paths of Jira and of the API                                                       | API-003, API-004, API-015, API-025, API-028, API-042, API-0…                                                                                                                                                                                                                                              |

Entries filed under another group that also require work here:

| Entry     | Status      | Priority       | Change                                                                                   | Filed under |
| --------- | ----------- | -------------- | ---------------------------------------------------------------------------------------- | ----------- |
| CHG-A2-1  | Partly done | P0             | Add the HTTP Collectibles API client and align the catalogue contract with the API units | STACK-5X    |
| CHG-D1-14 | To do       | P0             | Supply a rarity for owned cards                                                          | STACK-5X    |
| CHG-E2-13 | Done        | P0             | Align the units of the pack catalogue contract between Mobile and the API                | STACK-5X    |
| CHG-C2-22 | To do       | Decision first | Expose the origin of a card and the metadata a replay needs                              | STACK-5X    |
| CHG-D1-31 | Later       | Decision first | Decide the transport of the owned-cards read: partner direct or MetaMask relay           | STACK-5X    |
| CHG-D2-3  | Done        | Decision first | Take the buyback window from one authoritative source                                    | STACK-5X    |
| CHG-E3-9  | Done        | Decision first | Align the multi-pack limit across mobile, relay and specification                        | STACK-5X    |
| CHG-B19   | To do       | P1             | Refresh "Greatest hits" every minute                                                     | STACK-5X    |
| CHG-D2-13 | To do       | P1             | Map the missing card fields and add a card detail read                                   | STACK-5X    |
| CHG-E1-2  | Later       | P1             | Implement the HTTP Collectibles API client in Mobile with MetaMask bearer authentication | STACK-5X    |

### Entries

#### CHG-A1-24 Round the average pulls per Epic up, and break ratio ties by price

- Status: To do
- Target: API
- Target: STACK-5X branch 0xEdouardEth/collectibles-5.8-social-data-service-hooks (steps 5.5 and 5.6)
- Rules: EPIC-004, EPIC-005, EPIC-007, EPIC-012, EPIC-013, EPIC-014, EPIC-015
- Priority: P0
- Current behaviour: API `epicDelta = n - 1/p` as a float and `epicRatio = n × p` (`discovery.repository.ts:149-154`; technical spec section 3 "Keep the numeric result if the mean is fractional"); ties in the Epic sort resolve by pack type id (`:189-192`). The stack mock does the same (`MockCollectiblesApiClient.ts:703-726,735-744`) and the type doc says "expected interval 1/p" (`CollectiblesApiClient.ts:110-113`).
- Required behaviour: average pulls per Epic = 1 / Epic odds, always rounded up to the next whole number (1% gives 100, 2.75% gives 37). Ratio = pulls since the last Epic / that average. The gauge number is the integer distance to that average. Order by ratio, highest first; equal ratios by price, lowest first.
- Where to change: `API/src/api/discovery/repositories/discovery.repository.ts` (`epicDelta`, `epicRatio`, `orderBy`); `API/src/api/discovery/dto/pack-list.dto.ts` (field descriptions, add `epicAveragePulls`); `API/docs/superpowers/specs/2026-11-25-pack-discovery-technical-spec.md` section 3 and the example in the design spec section 4 ("0.5% odds and 230 later draws, display +30 and return 1.15" stays valid); `API/contracts/openapi.json`; `MockCollectiblesApiClient.ts`; `CollectiblesApiClient.ts` comments.
- How: in SQL use `ceil(1 / odds)` (guard binary noise as the client does with a 1e-9 tolerance, or compute on `numeric`), return `epicAveragePulls` (integer), `epicDelta = n - ceil(1/p)` (integer) and `epicRatio = n / ceil(1/p)`. For `sort=epicRatio`, order by ratio then by `(details->>'price')::numeric` ascending, then pack type id. Mirror in the mock. Keep MAIN's `C/utils/epicOdds.ts` as the reference and reuse its test vectors (0.01 gives 100; 0.0275 gives 37; 32 pulls on 100 gives -68; 112 gives +12). Add an API acceptance case with odds 0.0275 and 41 pulls: delta 4, ratio 41/37.
- Depends on: nothing (the rule is agreed in GAC-73 and GAC-87; the display stays under the Legal hold of CHG-A1-5)
- Audit: `audits/audit-A1-foundations-nav-home.md`
- Audit 2: M-07, A-02, A-03 (Audit 2 rules PACK-015, PACK-051, PACK-003, PACK-019, FND-020 (Audit 2 PACK-09), PACK-038, PACK-039 (Audit 2 PACK-10), PACK-040, PACK-041, PACK-046, PACK-047, PACK-048, PACK-050 (Audit 2 PACK-11), PACK-056, PACK-057, EPIC-006 (Audit 2 PACK-12), PACK-052, PACK-014 (Audit 2 PACK-13), EPIC-004, EPIC-005 (Audit 2 EPIC-01), EPIC-005 (Audit 2 EPIC-02), EPIC-015 (Audit 2 EPIC-03), EPIC-006, EPIC-007, EPIC-011, EPIC-017 (Audit 2 EPIC-04), PDET-016, PDET-017, PDET-018 (Audit 2 EPIC-05), EPIC-022, FND-040 (Audit 2 EPIC-06), EPIC-006 (Audit 2 EPIC-07), FND-011, HOME-030, API-013, API-010 (Audit 2 DATA-03), HOME-005, HOME-006, HOME-007, HOME-022, HOME-025 (Audit 2 PACK-04), API-010, API-111, API-117 (Audit 2 API-01)). Audit 2 precision: compute `expected = ceil(1/p)`, then delta and ratio; handle null, zero and invalid odds; update client and mock schemas and the documentation in the same change.
- Acceptance: p = 0.0275, n = 40 gives E = 37, delta = 3, ratio = 40/37 (about 1.0811); the thresholds 1, 1.1 and 1.5 fall in the right band.

#### CHG-A1-25 Return a curated display name and a pack tier in the catalogue

- Status: To do
- Target: API
- Rules: FND-001, FND-032, POP-014, FND-012
- Priority: P0 for the name, P1 for the tier
- Current behaviour: `/v1/pack-types` rows spread the partner `details` (`discovery.service.ts:84-88`), so `name` is the partner's name (devnet capture: "Starter Pokémon Gacha Pack", "Elite Pokémon Gacha Pack"). Curated names exist in `resources/categories.json` `packTypes[].name` ("Pokémon Core Pack") but are used only by the indexer (`API/src/domains/indexing/pack-merge.utils.ts:14-17`). There is no tier.
- Required behaviour: "Gacha" never appears in user-facing copy; category, category order and pack tier come from the MetaMask mapping and can change without an app release.
- Where to change: `API/src/shared/database/schema.ts` (`pack_types`: add `display_name text`, `tier integer`), a seed migration from `resources/categories.json`, the `discoverable_pack_types` view, `API/src/api/discovery/dto/pack-list.dto.ts` (`cataloguePackSchema`: `displayName: string | null`, `tier: number | null`), `discovery.repository.ts`, `contracts/openapi.json`.
- How: add the two columns, seed `display_name` from `packTypes[].name`, select them in the view and return them on each row. Leave `name` as the partner value for traceability. Mobile then shows `displayName ?? name` and can drop the name table of `C/constants/packArtwork.ts`. Tier values need a Product source (PACK-035 lists the prototype ladder Tier 1 to 9 by price).
- Depends on: tier definition from Product (PACK-035)
- Audit: `audits/audit-A1-foundations-nav-home.md`

#### CHG-A2-8 Add pack tier, pack artwork and category icon to the catalogue

- Status: To do
- Target: API; STACK-5X step 5.5
- Rules: PACK-034, PACK-006, PACK-029, PDET-006 (PACK-035 if the ladder is confirmed)
- Priority: P0 for artwork and icon (the tiles shipped on main need them), P1 for the tier (Sprint 3 surfaces)
- Current behaviour: `CataloguePack` on the API has no tier and no artwork (api:src/api/discovery/dto/pack-list.dto.ts:105-127); categories in `/v1/pack-types` are `{id, name}`; `iconKey` is only on `/v1/pack-categories`, is a key and is null for `others` (lines 85-99). The client has no `getPackCategories` method. REST computes the tier from the price and maps artwork and icons in app code (rest:C/utils/packClassification.ts:5-13; rest:C/constants/packArtwork.ts; rest:C/components/CategoryTabs/CategoryIcon.tsx), so a new pack or category needs an app release, against FND-032.
- Required behaviour: "[category] · Tier [n]" comes from the MetaMask pack mapping; pack art and category icons can change without an app release.
- Where to change: `pack_types` (new nullable `tier` column, migration), `discoverable_pack_types` view, `pack-list.dto.ts`, OpenAPI; `CataloguePack`, `CatalogueCategory` and the mock on the client.
- How: add `tier: number | null` (seed from the nine-step ladder $25 to $5,000 only if product confirms PACK-035, otherwise leave null and omit "· Tier [n]"); add `imageUrl` per pack type (the REST CDN layout is `https://static.cx.metamask.io/collectibles/packs/pack_partner/{code}.webp`) or agree that the client derives it from the code; add `iconKey` or `iconUrl` to the categories of `/v1/pack-types`. Tests on the DTO and one client mapping test.
- Depends on: decision on PACK-035 (who assigns tiers); asset hosting owner (HOME-020).
- Audit: `audits/audit-A2-packs-pack-detail.md`

#### CHG-A1-23 Define "most sold" and expose it

- Status: To do
- Target: API
- Target: STACK-5X branch 0xEdouardEth/collectibles-5.8-social-data-service-hooks (steps 5.5 and 5.6)
- Rules: HOME-006, POP-004, HOME-030, FND-011
- Priority: Decision first
- Current behaviour: `GET /v1/pack-types` offers `sort=volume` (sum of `purchase_amount_base_units` in the window, `discovery.repository.ts:115-132`) and `sort=openedCount`. There is no count of packs sold. A $5,000 pack sold once outranks a $25 pack sold 100 times under `volume`.
- Required behaviour: the 10 packs most sold over the past 7 days, most sold first. Jira does not say whether "most sold" is a count or a value, nor whether ranking (sold) and counter (opened) differ on purpose.
- Where to change: `API/src/api/discovery/dto/pack-list.dto.ts` (`packSortSchema`, `cataloguePackSchema`); `API/src/api/discovery/repositories/discovery.repository.ts` (`paid` subquery and `sortField`); `API/contracts/openapi.json`; `C/services/clients/CollectiblesApiClient.ts` (`PackCatalogueRequest.sort`, `CataloguePack`); `MockCollectiblesApiClient.ts`.
- How: if Product chooses a count: add `purchasedCount: count` to the row (the `paid` subquery already groups purchases per pack type in the window, add `count()`), add the sort value `purchasedCount` (descending by default, ties by pack type id), mirror both in the mobile type and mock, and use it in CHG-A1-14 and CHG-A1-16. If Product chooses USD volume, keep `sort=volume` and write that definition in the catalogue. Add an acceptance case to `API/test/discovery/discovery.test.ts`.
- Depends on: decision by Benoit Mulocher and Edouard Bougon (HOME-030)
- Audit: `audits/audit-A1-foundations-nav-home.md`
- Audit 2: M-03, A-02 (Audit 2 rules HOME-005, HOME-006, HOME-007, HOME-022, HOME-025 (Audit 2 PACK-04), FND-011, HOME-012, HOME-013 (Audit 2 PACK-05), HOME-009, HOME-010 (Audit 2 PACK-06), POP-004, POP-006, POP-008, POP-009, POP-010, POP-019, POP-020 (Audit 2 PACK-07), POP-016, POP-021, POP-025 (Audit 2 PACK-08), FND-011, HOME-030, API-013, API-010 (Audit 2 DATA-03), PACK-040, PACK-041, PACK-046, PACK-047, PACK-048, PACK-050 (Audit 2 PACK-11), API-010, API-111, API-117 (Audit 2 API-01)). Audit 2 reads "most sold" as the number of packs purchased over 7 days (not the USD volume, not the openings): purchases, openings and dollars spent are not equivalent, a 500 USD machine can lead the volume with fewer purchases than a 25 USD machine. The 2026-12-02 decisions do not settle it; confirm with the product owner.
- Acceptance: fixture A = 100 purchases and 10 openings, B = 20 purchases and 200 openings: A ranks before B on Home and on the wheel, B before A in the openings sort of Packs; removing A brings up the 11th pack; 19,999 versus 20,000 openings switches the flame; missing art keeps the tile with a fallback.
- Conflict: Audit 2 said "most sold" means the count of packs purchased; Jira GAC-67 says "most sold" and GAC-87 "most opened" without defining a count or a value (see CHG-E1-19). Not settled by the decisions of 2026-12-02.

#### CHG-A1-26 Decide whether eligibility is an approved list, and document the removal procedure

- Status: To do (decision 1 of 2026-12-02: no approved list; every pack of a public machine unless the machine is blocked, blocklist in code or in the database through a migration for now, LaunchDarkly later; record the decision under FND-029 and write the removal runbook)
- Target: API
- Rules: FND-028, FND-029, FND-031, FND-038, HOME-008
- Priority: Decision first
- Current behaviour: `pack_types.discovery_enabled` defaults to true and new types land in category "others" (`schema.ts:100-110`); a machine is listed when it is public (or `allow_private`), observed in the last 15 minutes, open and stocked (`:551-555`, `partner-catalogue.service.ts:91-110`). Blocking a machine is a reviewed data migration plus rollout (design spec section 2). The same view feeds every discovery endpoint.
- Required behaviour: only machines approved by Collector Crypt ("Approved Machines") are listed; a withdrawn machine disappears within 2 business days; the list is changeable without an app release.
- Where to change: `API/src/shared/database/schema.ts` and a migration (default of `discovery_enabled`); `API/docs/operations.md` (procedure); optionally an operator command under `API/scripts/`.
- How: if Product confirms an approved list: change the default of `pack_types.discovery_enabled` to false, set it to true only for the approved codes in a seed migration, and keep the trigger `pack_list_policy` that purges caches. Write the withdrawal runbook (who, which migration or command, target under 2 business days) in `docs/operations.md`. If Product keeps "every public open machine", record that decision in the catalogue under FND-029 and still write the runbook. One eligibility rule already applies to every surface, which answers FND-029 on the backend side.
- Depends on: decision by Benoit Mulocher (FND-029, FND-038)
- Audit: `audits/audit-A1-foundations-nav-home.md`
- Audit 2: A-04 (Audit 2 rules FND-028, FND-033, FND-035 (Audit 2 PACK-01), FND-031, FND-032 (Audit 2 PACK-02), PACK-007, PACK-008, PACK-030 (Audit 2 PACK-03), API-010, API-111, API-117 (Audit 2 API-01)). Audit 2: check cache invalidation on removal with several replicas, to meet two business days without a release; apply eligibility before ranking and pagination.

#### CHG-A2-4 Decide how an unassigned pack is listed, then align API and client

- Status: To do
- Target: API; STACK-5X step 5.5
- Rules: PACK-030 (PACK-005, PACK-012)
- Priority: Decision first
- Current behaviour: a new pack type is registered with `category_id` default `others` and `discovery_enabled` true (api:src/shared/database/schema.ts:100-112; api:src/domains/packs/pack-types.repository.ts:47-56). "Others" is a category row (sort order 13), so it is returned in `categories` and becomes a chip. `CataloguePack.categoryId` is a mandatory string on the client.
- Required behaviour (GAC-74 states AC 4): a pack with no category is shown under "All" only, has no chip, and at the same price comes after the packs of mapped categories.
- Where to change: `discovery.repository.ts` (menu and ordering), `pack-list.dto.ts` (`categoryId` and `category` nullable), OpenAPI; `CollectiblesApiClient.ts:104-105`.
- How: option A, follow Jira: exclude `others` from the `categories` array and from `/v1/pack-categories`, return `categoryId: null` and `category: null` for those items, and order them last within equal sort values (after CHG-A2-2). Option B, keep the "Others" chip: then GAC-74 states AC 4 must be rewritten and PACK-030 changed. Either way add a discovery test for an unassigned pack.
- Depends on: product decision (Benoit Mulocher, Edouard Bougon).
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: A-04 (Audit 2 rules FND-028, FND-033, FND-035 (Audit 2 PACK-01), FND-031, FND-032 (Audit 2 PACK-02), PACK-007, PACK-008, PACK-030 (Audit 2 PACK-03), API-010, API-111, API-117 (Audit 2 API-01)). Audit 2 precision: represent "not assigned" explicitly (nullable or `isMapped`); do not expose a technical bucket as a business category; do not delete a real "Others" category explicitly assigned; central order with Pokémon first (done through `sortOrder`), empty categories hidden; keep the existing mutable publication, mapping and cache architecture. GAC-74 wants an unknown pack visible in All only. Today the database default is still `others`.
- Acceptance: a new public unmapped pack appears in All only; a remote assignment moves it to its category without a release.

#### CHG-A2-5 Keep packs without Epic data at the end of the Epic sort and base the ratio on the rounded-up average

- Status: To do (decision 7 of 2026-12-02 lifted the Legal hold)
- Target: API (and the mock of STACK-5X step 5.5)
- Rules: PACK-048, PACK-057 (EPIC-004, EPIC-005)
- Priority: Decision first (Pending Legal for the sort itself); then P1
- Current behaviour: `sort=epicRatio` joins with `isNotNull(ranked.epicRatio)`, removing packs with no indexed Epic or zero Epic odds (discovery.repository.ts:186); `epicRatio = count * odds` and `epicDelta = count - 1/odds` with a fractional average (lines 149-154). The mock does the same (MockCollectiblesApiClient.ts:703-707,723-726).
- Required behaviour: ratio = pulls since the last Epic divided by the average pulls per Epic, the average being 1 divided by the Epic odds, rounded up. A pack with no Epic odds or no count comes last in this sort and is not hidden.
- Where to change: `discovery.repository.ts` `list()`; `pack-list.dto.ts` descriptions; technical spec section 3; `test/discovery/discovery.test.ts`; the mock.
- How: compute `avg = ceil(1/odds - 1e-9)` (same tolerance as main:C/utils/epicOdds.ts:4-7), `epicRatio = count::numeric / avg`, `epicDelta = count - avg`; drop the `isNotNull` condition (the `nulls last` clause already places them at the end). Test with odds 0.0275 and 41 pulls: average 37, delta 4, ratio 1.108.
- Depends on: the Legal answer on GAC-87 and GAC-73; CHG-A2-2 for ties.
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: M-07, A-03 (Audit 2 rules PACK-015, PACK-051, PACK-003, PACK-019, FND-020 (Audit 2 PACK-09), PACK-038, PACK-039 (Audit 2 PACK-10), PACK-040, PACK-041, PACK-046, PACK-047, PACK-048, PACK-050 (Audit 2 PACK-11), PACK-056, PACK-057, EPIC-006 (Audit 2 PACK-12), PACK-052, PACK-014 (Audit 2 PACK-13), EPIC-004, EPIC-005 (Audit 2 EPIC-01), EPIC-005 (Audit 2 EPIC-02), EPIC-015 (Audit 2 EPIC-03), EPIC-006, EPIC-007, EPIC-011, EPIC-017 (Audit 2 EPIC-04), PDET-016, PDET-017, PDET-018 (Audit 2 EPIC-05), EPIC-022, FND-040 (Audit 2 EPIC-06), EPIC-006 (Audit 2 EPIC-07)). Audit 2: the server drops unknown odds from the Epic sort, which does not fit the "unknown last" rule of the general catalogue: separate the eligible Epic top 10 from the full sort where unknown values stay last.
- Acceptance: p = 2.75 %, n = 40 gives E = 37 and delta 3; p null or 0 does not crash and stays last in Packs; unknown values stay last in the catalogue and are excluded from the Epic top 10.

#### CHG-A2-10 Represent an unavailable pack instead of dropping it

- Status: To do
- Target: API; STACK-5X step 5.1 and 5.4; REST
- Rules: PDET-032, PDET-023 (FND-035, PACK-004)
- Priority: Decision first (stock rule), then P1
- Current behaviour: the API omits a machine that is closed, or whose stock is under a threshold (common under `lowThreshold` or 50, another tier under 5) (partner-catalogue.service.ts:102-110). The client keeps only public, running, open machines (C/providers/pack-partner/utils/packs.ts:17-27,105-115). REST then replaces the whole detail page by "This pack isn't available right now. Try another pack." (rest:C/views/CollectiblesPack/CollectiblesPack.tsx:255-267).
- Required behaviour: the detail page of the selected pack stays visible, says the pack is unavailable (machine closed, out of balance, sold out) and disables "Open". A rarity with low or no stock is shown as reported.
- Where to change: API: a per-pack read (`GET /v1/pack-types/{packType}`) or an `availability` field for a requested pack; client: a `getPack(code)` read that keeps a closed machine with its status and stock; `CollectiblesPack.tsx`.
- How: decide whether the stock thresholds stay a listing rule (they are not in any ticket, see PACK-X01). Return `availability: 'open' | 'closed' | 'sold_out'` for a known pack type; on the page render hero, stats and sections from the last known machine data, show the message above a disabled button (as PR 40774 does, pr40774:C/views/PackDetailView.tsx:248-262). Tests: view test for each state.
- Depends on: product decision on stock thresholds; definition of "out of balance" (FND-035 note).
- Audit: `audits/audit-A2-packs-pack-detail.md`

#### CHG-B20 Decide the eligibility of "Greatest hits" and make the API serve it

- Status: To do
- Target: API (`src/api/discovery`)
- Target: STACK-5X (5.5 Collectibles API client contract)
- Rules: HITS-004, HITS-005, HITS-017
- Priority: Decision first
- Current behaviour: `GET /v1/packs` ranks indexed openings of discoverable pack types by the insured value recorded at opening, default window 7 days, window never longer than 30 days, pulls without a value excluded (`A/src/api/discovery/repositories/discovery.repository.ts:205-252`, `dto/opened-packs.dto.ts:16-39`). No endpoint ranks the partner inventory.
- Required behaviour: GAC-84 asks for the 20 highest Insured Values of the whole Collector Crypt inventory, pulled or not; the pull-based rule is the target, with an undecided window (all time or 7 days).
- Where to change: `opened-packs.dto.ts`, `discovery.service.ts:121-130`, or a new inventory endpoint.
- How: if the inventory rule is kept, a new read is needed (for example `GET /v1/cards/top?limit=20`) backed by an inventory index; the partner `getNfts` takes one pack code and 20 cards per page with no value order, so a worker would have to crawl every pool. If the pull-based rule becomes the story, update GAC-84; for an all-time list add `window=all` and remove the 30-day cap; decide whether the ranking uses the value at opening (today) or the current value.
- Depends on: Product (Benoit Mulocher) and the API owner.
- Audit: `audits/audit-B-discovery-social.md`
- Audit 2: M-10 (Audit 2 rules PDET-002, PDET-006, PDET-007 (Audit 2 PACK-14), FND-019, PDET-009 (Audit 2 PACK-15), PDET-010 (Audit 2 PACK-16), PDET-024, PDET-025, PDET-026 (Audit 2 PACK-17), PDET-032, PDET-011, PDET-027 (Audit 2 PACK-18), PDET-031, FND-043 (Audit 2 PACK-19), PDET-004, PDET-012 (Audit 2 PACK-20), LIVE-003, LIVE-004, LIVE-005, LIVE-006, FND-041 (Audit 2 FEED-01), LIVE-007, LIVE-008, LIVE-011 (Audit 2 FEED-02), LIVE-013, LIVE-025 (Audit 2 FEED-03), LIVE-014, LIVE-017, LIVE-026, LIVE-027 (Audit 2 FEED-04), LIVE-021, HITS-012 (Audit 2 FEED-05), HITS-004, HITS-005 (Audit 2 FEED-06), HITS-007, HITS-008, HITS-009 (Audit 2 FEED-07))

#### CHG-B24 Decide which money data of other wallets the API returns

- Status: To do
- Target: API
- Rules: SOC-031, SOC-030
- Priority: Decision first
- Current behaviour: any caller with a valid Mobile token can read, for any address, the pack history with buyer, purchase amount, buyback amount and `realizedPnl` (`GET /v1/wallets/{address}/packs`, `GET /v1/packs/{packId}`, and the hits of `GET /v1/packs`), and the buyback count and totals (`GET /v1/wallets/{address}/stats`) (`A/src/api/wallets/controllers/wallets.controller.ts:50-78`, `A/src/domains/packs/pack.schema.ts:96-134`). The guard checks the token, not that the address belongs to the caller (`A/src/api/auth/access.guard.ts:47-75`). The leaderboard lists every wallet with a positive score; no opt-in exists.
- Required behaviour: nothing about what another person paid, their buyback or their P&L is shown; the open point "Social profile versus on-chain address visibility" (GAC-85 comment of 2026-11-17) is not settled.
- Where to change: `src/api/packs/dto/pack.dto.ts` (a public projection), the wallet routes.
- How: options: (a) accept that on-chain facts are public and enforce the rule in Mobile only; (b) return a public projection without `purchase`, `buyback`, `realizedPnl` and `buyer` unless the caller proves ownership of the address; (c) add a leaderboard opt-in.
- Depends on: Product, Legal and the API owner.
- Audit: `audits/audit-B-discovery-social.md`

#### CHG-B25 Align the leaderboard contract between the API, the Social client and the screens

- Status: To do
- Target: API (`src/api/wallets`, leaderboard)
- Target: STACK-5X (5.7 Social client, 5.8 hooks) and REST
- Rules: LEAD-002, LEAD-004, LEAD-011, LEAD-013, LEAD-014, LEAD-017, LEAD-018
- Priority: Decision first
- Current behaviour: API: `GET /v1/wallets/leaderboard?sort=volume|epic|packs|pokedex&cursor=&limit=` returns `{ address, score }`, lifetime, scores above zero, ties by ascending address, no rank number, 50 per page by default (`A/src/api/wallets/dto/leaderboard.dto.ts`, `repositories/leaderboard.repository.ts:45-75`). Mobile: `getLeaderboard({ sort, cursor, limit })` returns `{ rank, profile, summary }` for Social profiles (`S/services/clients/CollectiblesSocialApiClient.ts:99-108,124-126`), 20 per page.
- Required behaviour: not decided: who is ranked (addresses or users), which metrics, where the board lives. Replit adds periods 24h, 7d, 30d and all time (default 7 days), a card category filter, a tie-break by name and the viewer's own rank.
- Where to change: after the decision, the DTO and repository of the API, and the two Mobile contracts.
- How: for a period, the API needs aggregates per wallet and time bucket (today `aggregate_wallet_stats` is lifetime); for the own rank, a read such as `GET /v1/wallets/{address}/rank?sort=`; if Mobile ranks addresses without Social, add a Collectibles API method and a row that shows a shortened address.
- Depends on: Product, the API owner and the Social owner.
- Audit: `audits/audit-B-discovery-social.md`

#### CHG-B30 Review the species resolver against the list of variants and forms

- Status: To do
- Target: API (`src/domains/indexing/pokedex.utils.ts`)
- Rules: DEX-011, DEX-012
- Priority: Decision first
- Current behaviour: exact match of the "Card Name" attribute after removing a fixed list of suffixes and prefixes; "Shiny" is not in the list; a card without the attributes Type = "Card" and Category = "Pokemon" is never matched; no fallback to the category of the pack (`pokedex.utils.ts:53-78`).
- Required behaviour: from the prototype only: ex, V, VMAX, VSTAR, GX and similar, and Mega, Alolan, Galarian, Hisuian, Paldean, Shiny, Dark, Radiant count as the base species; the card category decides first, then the pack category, then the name when no category exists.
- Where to change: `resolveSpecies` and its tests.
- How: add "shiny" to the prefix list; decide whether a whole-word search inside a longer title is wanted or whether the exact match is the safer rule; decide the pack-category fallback. Product must confirm the list first.
- Depends on: Product; real partner metadata samples.
- Audit: `audits/audit-B-discovery-social.md`

#### CHG-B31 Let the Social service read what the boundary says it reads, or correct the boundary

- Status: To do
- Target: API
- Rules: SOC-004, LEAD-012
- Priority: Decision first
- Current behaviour: the Social service token is accepted on wallet history, `GET /v1/wallets/pokedex`, `POST /v1/wallets/pokedex` and `POST /v1/wallets/stats/batch` only; `GET /v1/wallets/leaderboard` and `GET /v1/wallets/stats` have no `@SocialAccess` (`A/src/api/wallets/controllers/leaderboard.controller.ts:26-35`, `wallets.controller.ts:86-94`).
- Required behaviour: from Confluence only: Social builds on Collectible API data, including `GET /v1/leaderboard`.
- Where to change: the two controllers, or the Confluence page.
- How: add `@SocialAccess('mobile-or-social')` where Social must read, or state that Social uses the batch summaries and the event stream only.
- Depends on: the API owner.
- Audit: `audits/audit-B-discovery-social.md`

#### CHG-B35 Add the profile statistics that the Social profile rules need

- Status: To do
- Target: API
- Target: STACK-5X (5.7 Social client)
- Rules: SOC-021, SOC-026
- Priority: Decision first
- Current behaviour: a wallet summary holds lifetime spend, openings, Epic pulls and species counts (`A/src/api/wallets/dto/wallets.dto.ts:110-120`); no 30-day figure, no count for Rare, Uncommon and Common, no openings per pack type. The POC profile shows lifetime "Volume", "Packs opened", "Epic pulls".
- Required behaviour: from the prototype only: "Packs" opened in the last 30 days and "Slabs" as four rarity counts; "Favorite packs" ranked by openings per pack.
- Where to change: wallet aggregates and DTO; `getProfileFavoritePacks` has no backend counterpart.
- How: after the decision, add a windowed rarity breakdown and an openings-per-pack-type read for a set of addresses.
- Depends on: the Social scope decision.
- Audit: `audits/audit-B-discovery-social.md`

#### CHG-C1-22 Enforce pack eligibility on the relay purchase operations

- Status: To do (decision 1 of 2026-12-02: a blocked pack must be refused on purchase)
- Target: API
- Rules: BUY-009, BUY-010, ERR-016
- Priority: Decision first
- Current behaviour: `generatePack` and `generateYoloPacks` accept any `packType` string (A: `partner-request.schema.ts:69-84`); only the discovery catalogue filters by open state, stock and approval. The relay spec notes that prohibiting a purchase needs enforcement on the sale path.
- Required behaviour: a pack can be bought only while its machine is open and has stock; users in a blocked region must not be able to buy.
- Where to change: `src/api/partner-relay/partner-relay.controller.ts` `forward` for the two generation operations, using the catalogue snapshot service.
- How: before forwarding a generation request, check `packType` against the current eligible catalogue and answer a typed 409 or 422 with a stable code that mobile maps to `MACHINE_UNAVAILABLE`; add the region rule when Legal defines it. Keep the relay stateless otherwise.
- Depends on: product decision on whether MetaMask or only the partner enforces availability; Legal for regions.
- Audit: `audits/audit-C1-buy-fund-errors.md`
- Audit 2: A-04 (Audit 2 rules FND-028, FND-033, FND-035 (Audit 2 PACK-01), FND-031, FND-032 (Audit 2 PACK-02), PACK-007, PACK-008, PACK-030 (Audit 2 PACK-03), API-010, API-111, API-117 (Audit 2 API-01)). Audit 2 asked to check separately whether a discovery removal also forbids a new purchase (the documentation said the discovery policy alone does not); decision 1 of 2026-12-02 answers yes for a blocked machine. Never block open or status of a pack already paid because its listing was removed.

#### CHG-D1-22 Make the order of the wallet history explicit

- Status: To do
- Target: API (`src/api/wallets`); STACK-5X branch (step 5.5 contract); REST (`CollectiblesHistory.tsx`)
- Rules: HIST-005, HIST-006
- Priority: Decision first (HIST-002 decides what the history lists)
- Current behaviour: the API orders by `activity_at` descending, with `activity_at = coalesce(bought_back_at, opened_at, purchased_at)` (`drizzle/0008_card_pokedex_species.sql:45`, `src/api/wallets/repositories/wallets.repository.ts:96`): selling an old pull moves it to the top. REST then re-sorts the pages it has loaded by opening date (`C/views/CollectiblesExplore/CollectiblesHistory.tsx:24-49`), so rows jump when a new page arrives. Packs paid but not opened are rows (card null).
- Required behaviour (prototype rule): newest first by opening time; a later sale does not move the row; one row per pulled card.
- Where to change: `src/api/wallets/dto/wallets.dto.ts`, `wallets.repository.ts`, `wallets.service.ts` (cursor scope), a new index; Mobile `CollectiblesApiClient.getWalletHistory`, `CollectiblesHistory.tsx`.
- How: add `sort=activity|openedAt` (default `activity`, which Social consumes). For `openedAt`, filter `opened_at is not null`, order by `(opened_at, pack_id)` descending, add an index `(recipient, opened_at desc, pack_id desc)` and put the sort in the cursor scope array of `wallets.service.ts:38-50`. Mobile passes `sort: 'openedAt'` for the history page and `status: 'bought_back'` with `sort: 'activity'` for a sales list, and deletes the client re-sort.
- Depends on: HIST-002 (owner Benoit Mulocher).
- Audit: `audits/audit-D1-portfolio-collection-history.md`
- Audit 2: A-06 (Audit 2 rules API-032, API-117 (Audit 2 API-05), API-036, API-147 (Audit 2 API-06), API-040, API-134, API-135 (Audit 2 API-07), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09), API-051, API-052, API-053, API-056 (Audit 2 API-10), API-058, API-059, API-060, API-061 (Audit 2 API-11))

#### CHG-D1-24 Decide whether the history must know transferred and redeemed pulls

- Status: To do
- Target: API (`src/shared/database/schema.ts`, indexing); Mobile contract
- Rules: HIST-009
- Priority: Decision first
- Current behaviour: `packStatuses = ['purchased', 'opened', 'bought_back']` (`src/shared/database/schema.ts:44`). A pull whose card was later transferred or redeemed is `opened`, like a kept one.
- Required behaviour: not decided.
- Where to change: indexing of NFT transfers and redemptions, pack snapshot.
- How: if labels are wanted, the index must observe the transfer or the redemption of the mint after the opening; that is new indexing work, not a field mapping. The cheaper alternative on Mobile is to compare the history mint with the current inventory and label a non-held, non-sold pull "No longer in your collection".
- Depends on: Benoit Mulocher (HIST-009).
- Audit: `audits/audit-D1-portfolio-collection-history.md`
- Audit 2: A-06 (Audit 2 rules API-032, API-117 (Audit 2 API-05), API-036, API-147 (Audit 2 API-06), API-040, API-134, API-135 (Audit 2 API-07), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09), API-051, API-052, API-053, API-056 (Audit 2 API-10), API-058, API-059, API-060, API-061 (Audit 2 API-11))

#### CHG-D1-25 Decide the source of the collection value history

- Status: To do
- Target: API; STACK-5X branch (step 5.5 contract)
- Rules: VAL-009 to VAL-012
- Priority: Decision first (chart hidden in Core)
- Current behaviour: no endpoint, no client method, no chart. The API stores the Insured Value at opening per pack only (`insured_value_base_units`); current holdings and current values are never indexed (`C/README.md:149`).
- Required behaviour: a historical view of the total value, at most 24 months, whose last point equals the headline value.
- Where to change: to be designed.
- How: the two possible sources are (a) a server-side daily snapshot per wallet, which needs the inventory and the valuations on the backend and contradicts PORT-010 as written, or (b) a device-side series built from the values the app observes (same store as the baseline of CHG-D1-4), which starts empty and has gaps. State the choice in GAC-105 before any code.
- Depends on: Edouard Bougon (GAC-105 has no description).
- Audit: `audits/audit-D1-portfolio-collection-history.md`

#### CHG-D2-23 Extend the card status model (transferred, redeemed, pending)

- Status: To do
- Target: API; STACK-5X branch 5.1 and 5.2
- Rules: SOLD-001, SOLD-002, SOLD-003, SOLD-005, XFER-009, XFER-012, RDM-005
- Priority: Decision first (SOLD-002, HIST-009)
- Current behaviour: Mobile knows "held" plus an optional sale that is pending or completed; the API pack status is `purchased`, `opened` or `bought_back` (`src/shared/database/schema.ts:44`). Nothing records a transfer or a redemption, and the partner inventory fields `status` and `nftStatus` are ignored (`C/providers/pack-partner/schemas/packPartner.ts:321-322`).
- Required behaviour: a pulled or held card is kept, sold, redeemed or transferred; "redeemed" comes from the partner only; sold, transferred and redeemed are terminal for the record of one pull; pending states are to be decided.
- Where to change: API `src/domains/packs/pack.schema.ts`, `src/domains/indexing/pack-stage.utils.ts` and the indexer (a transfer or burn of the card after its opening), `contracts/openapi.json`; Mobile types and history rows.
- How: decide first whether history must label transferred and redeemed pulls. If yes, add a card-level field to the pack snapshot (for example `cardState: 'held' | 'transferred' | 'redeemed'` with `occurredAt` and `counterparty`) fed by the indexer or by the partner record, and expose it in `GET /v1/wallets/{address}/packs`.
- Depends on: product decisions SOLD-002, SOLD-024, HIST-009; partner data for redemption
- Audit: `audits/audit-D2-cards-buyback-transfer.md`

#### CHG-D2-24 Transfer to another Solana wallet has no operation anywhere

- Status: To do
- Target: API; SNAP; REST
- Rules: XFER-001 to XFER-014, CARD-026
- Priority: Decision first (XFER-014, XFER-008, XFER-011; GAC-94 has no acceptance criterion)
- Current behaviour: the menu item is disabled ("Transfers are not available yet."), there is no transfer flow, no relayed operation and no Snap method.
- Required behaviour (prototype, Replit only): three steps (address, review, confirmation); address trimmed and valid only if 32 to 44 characters, base58 without 0, O, I, l, decoding to exactly 32 bytes, with the error "Enter a valid Solana address." once the field was touched; refusal when the address is the current holder ("This card is already held at this address."); warning "Only send to an address you trust. Transfers can't be reversed."; mandatory checkbox "Confirm that this card will leave your collection and can't be returned." before "Confirm transfer"; confirmation "{name} was sent to {address}. You'll still see it in your history." with the address shortened to 4 and 4 characters.
- Where to change: a guarded transfer signing method per NFT standard in the Snap (next to `signPackPartnerBuyback`), a way to build the transaction (partner operation through the relay, or built locally), a `transferCard` workflow in `C/providers/pack-partner/PackPartnerProvider.ts` with the same journal and recovery rules as a sale, and the screens under `C/views/CollectiblesCard/`.
- How: write the design first (who builds the transaction, who pays the fee, behaviour during the buyback window); the address validator is a pure function with unit tests and can be written now in `C/utils/solanaAddress.ts`.
- Depends on: decisions XFER-008, XFER-011, XFER-014
- Audit: `audits/audit-D2-cards-buyback-transfer.md`
- Audit 2: M-13 (Audit 2 rules SOC-031, SOC-042 (Audit 2 FEED-08), SOC-013 (Audit 2 FEED-09), CARD-003, CARD-005, CARD-018, CARD-019, CARD-020 (Audit 2 CARD-06), CARD-023, CARD-024, CARD-025, CARD-026, CARD-029 (Audit 2 CARD-07), CARD-027, BB-014 (Audit 2 CARD-08), SPIN-002, SPIN-005, SPIN-007, SPIN-010, SPIN-013 (Audit 2 CARD-09), SPIN-007, SPIN-008 (Audit 2 CARD-10), RPL-001, RPL-004, RPL-006, CARD-032 (Audit 2 CARD-11), XFER-001, XFER-014, RDM-001, MKT-002 (Audit 2 CARD-12))

#### CHG-E1-10 Decide and implement the shape of the since-last-Epic count

- Status: To do
- Target: API
- Rules: API-027, API-086, DATA-011, DATA-012
- Priority: Decision first
- Current behaviour: one number `pulledSinceLastEpic`; per-rarity counts only for the last 24 hours (API:src/api/packs/packs.repository.ts:85-119); unknown rarity counted in the total only.
- Required behaviour (GAC-88): counts for Rare, Uncommon and Common since the last Epic plus a total, all venues, reset on an Epic, live.
- Where to change: `API:src/domains/packs/pack-types.repository.ts` (`latestEpicCount`), `API:src/api/packs/dto/pack-statistics.dto.ts`.
- How: return `sinceLastEpic: {total, rare, uncommon, common, unknown}` by grouping the same two segments (same-hour rows and hourly rollups, which already carry `rarity`) by rarity; keep `pulledSinceLastEpic` equal to `total`. State the polling interval Mobile should use (the pack list is cached 2 seconds). Tests: `test/discovery/discovery.test.ts` with an Epic followed by openings of each rarity and one of unknown rarity.
- Depends on: decision API-027 (owner Edouard Bougon)
- Audit: `audits/audit-E1-api-relay.md`
- Audit 2: M-10, A-03 (Audit 2 rules PDET-002, PDET-006, PDET-007 (Audit 2 PACK-14), FND-019, PDET-009 (Audit 2 PACK-15), PDET-010 (Audit 2 PACK-16), PDET-024, PDET-025, PDET-026 (Audit 2 PACK-17), PDET-032, PDET-011, PDET-027 (Audit 2 PACK-18), PDET-031, FND-043 (Audit 2 PACK-19), PDET-004, PDET-012 (Audit 2 PACK-20), LIVE-003, LIVE-004, LIVE-005, LIVE-006, FND-041 (Audit 2 FEED-01), LIVE-007, LIVE-008, LIVE-011 (Audit 2 FEED-02), LIVE-013, LIVE-025 (Audit 2 FEED-03), LIVE-014, LIVE-017, LIVE-026, LIVE-027 (Audit 2 FEED-04), LIVE-021, HITS-012 (Audit 2 FEED-05), HITS-004, HITS-005 (Audit 2 FEED-06), HITS-007, HITS-008, HITS-009 (Audit 2 FEED-07), EPIC-004, EPIC-005 (Audit 2 EPIC-01), EPIC-005 (Audit 2 EPIC-02), EPIC-015 (Audit 2 EPIC-03), EPIC-006, EPIC-007, EPIC-011, EPIC-017 (Audit 2 EPIC-04), PDET-016, PDET-017, PDET-018 (Audit 2 EPIC-05), EPIC-022, FND-040 (Audit 2 EPIC-06), EPIC-006 (Audit 2 EPIC-07))
- Acceptance: same scenarios as CHG-A2-6.

#### CHG-E1-11 Allow an all-time window on Greatest hits if the decision requires it

- Status: To do
- Target: API
- Rules: API-018
- Priority: Decision first
- Current behaviour: window 24h, 7d (default) or 30d, explicit bounds of at most 30 days (API:src/api/discovery/dto/opened-packs.dto.ts:23-33).
- Required behaviour: "latest pulls of all time or the last 7 days (to decide)", 20 cards.
- Where to change: `API:src/api/discovery/dto/opened-packs.dto.ts`, `API:src/api/discovery/services/discovery.service.ts` (`openedPacks`), an index on `(insured_value_base_units desc, opened_at desc, pack_id)` for the unbounded case.
- How: add `window=all`, skip the `openedAt` lower bound, verify the plan with `EXPLAIN (ANALYZE, BUFFERS)` as the contributor guide requires, add a partial index if the plan scans. Tests: discovery acceptance case with a pull older than 30 days.
- Depends on: decision API-018 (owner Benoit Mulocher)
- Audit: `audits/audit-E1-api-relay.md`
- Audit 2: M-10 (Audit 2 rules PDET-002, PDET-006, PDET-007 (Audit 2 PACK-14), FND-019, PDET-009 (Audit 2 PACK-15), PDET-010 (Audit 2 PACK-16), PDET-024, PDET-025, PDET-026 (Audit 2 PACK-17), PDET-032, PDET-011, PDET-027 (Audit 2 PACK-18), PDET-031, FND-043 (Audit 2 PACK-19), PDET-004, PDET-012 (Audit 2 PACK-20), LIVE-003, LIVE-004, LIVE-005, LIVE-006, FND-041 (Audit 2 FEED-01), LIVE-007, LIVE-008, LIVE-011 (Audit 2 FEED-02), LIVE-013, LIVE-025 (Audit 2 FEED-03), LIVE-014, LIVE-017, LIVE-026, LIVE-027 (Audit 2 FEED-04), LIVE-021, HITS-012 (Audit 2 FEED-05), HITS-004, HITS-005 (Audit 2 FEED-06), HITS-007, HITS-008, HITS-009 (Audit 2 FEED-07))

#### CHG-E1-13 Decide how a gift counts in spend

- Status: To do
- Target: API
- Rules: API-036, API-040
- Priority: Decision first
- Current behaviour: a gift payment is stored in `pack_gifts` with sender, receiver, quantity and pack type, without amount (API:src/shared/database/schema.ts:25-38); the redeemed opening has no purchase, so nobody's `spentUsd` and no pack-type `volumeUsd` include it.
- Required behaviour: "Spend is attributed to the wallet that paid"; the catalogue note says a gifted pack is in the payer's spend.
- Where to change: `API:src/domains/indexing/gift.utils.ts`, `API:src/domains/indexing/services/indexing.service.ts` (gift branch), `pack_gifts` table, trigger `apply_pack_contribution`.
- How: record the verified USDC debit of the gift transaction (`deltasByMint` of the sender) as `amount_base_units` in `pack_gifts`; add it once to the sender's `aggregate_wallet_stats.spent`; decide whether it also enters `volumeUsd` of the pack type at payment time. Document the rule in the collectibles design spec section 5. Tests: indexing test with the recorded gift receipt, wallet stats before and after.
- Depends on: product decision
- Audit: `audits/audit-E1-api-relay.md`
- Audit 2: A-06 (Audit 2 rules API-032, API-117 (Audit 2 API-05), API-036, API-147 (Audit 2 API-06), API-040, API-134, API-135 (Audit 2 API-07), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09), API-051, API-052, API-053, API-056 (Audit 2 API-10), API-058, API-059, API-060, API-061 (Audit 2 API-11))

#### CHG-E1-15 Decide the eligibility policy and make a machine removable in time, on lists and on purchase

- Status: To do (decision 1 of 2026-12-02 chose option (b) with a blocklist; a blocked pack must also be refused on purchase)
- Target: API
- Rules: API-007, API-008, API-009, RELAY-004
- Priority: Decision first, then P0
- Current behaviour: every public, open, stocked machine is listed by default (`discovery_enabled` defaults to true, API:src/shared/database/schema.ts:108); removal is a SQL migration applied by a deployment (API:docs/operations.md:81-88); the relay prepares purchases for any `packType` string; `GET /v1/pack-types/{packType}/stats` answers for blocked or unknown types.
- Required behaviour: option (a) "only Approved Machines that are open" or option (b) "every public open machine"; a withdrawn machine removed from every list within 2 business days; no app release.
- Where to change: `API:src/shared/database/schema.ts` and a migration for the default; an operator command under `API:src/commands/`; `API:src/api/partner-relay/partner-relay.controller.ts` for the purchase path; `API:src/api/packs/packs.controller.ts` for stats.
- How: if (a): migrate `pack_types.discovery_enabled` default to false and set true for the approved codes. For timely removal: add a one-shot command `node dist/commands/discovery-policy.js --block pack_partner:<code>` that updates the row (the existing trigger purges caches), so no image build is needed. For purchase: in `forward`, for `generatePack` and `generateYoloPacks`, reject with 403 when `pack_partner:<packType>` is not in `discoverable_pack_types` (this needs one indexed read; the relay design must be amended because it states the relay needs no SQL). For stats: return 404 for a type that is unknown, or apply the view. Tests: discovery acceptance (block then read), relay contract test (blocked purchase makes zero partner calls).
- Depends on: decision API-007 (owners Benoit Mulocher and Edouard Bougon)
- Audit: `audits/audit-E1-api-relay.md`
- Audit 2: A-04 (Audit 2 rules FND-028, FND-033, FND-035 (Audit 2 PACK-01), FND-031, FND-032 (Audit 2 PACK-02), PACK-007, PACK-008, PACK-030 (Audit 2 PACK-03), API-010, API-111, API-117 (Audit 2 API-01))
- Acceptance: a hidden or blocked pack leaves the discovery surfaces according to the policy without blocking the recovery of operations already paid; a blocked machine is refused on purchase.

#### CHG-E1-18 Decide whether Social may read the address leaderboard

- Status: To do
- Target: API
- Rules: API-004, API-061
- Priority: Decision first
- Current behaviour: `GET /v1/wallets/leaderboard` accepts only a Mobile access token (no `@SocialAccess`, API:src/api/wallets/controllers/leaderboard.controller.ts:26).
- Required behaviour: the layer page says Social consumes "leaderboard scores"; the API design gives Social the batch summaries instead.
- Where to change: `API:src/api/wallets/controllers/leaderboard.controller.ts`, or the rule text of API-004.
- How: if Social needs the route, add `@SocialAccess('mobile-or-social')` and a test with both credential types (required by API:AGENTS.md step 3). Otherwise reword API-004 to "scores through `POST /v1/wallets/stats/batch`".
- Depends on: decision API-061
- Audit: `audits/audit-E1-api-relay.md`

#### CHG-E1-19 Add a count of packs purchased if "popular" means packs sold

- Status: To do
- Target: API
- Rules: API-010, API-013
- Priority: Decision first
- Current behaviour: per pack type the API returns `openedCount` and `volumeUsd`; sort keys `openedCount` and `volume` (API:src/api/discovery/dto/pack-list.dto.ts:21-27).
- Required behaviour: "the top 10 Collector Crypt packs sold over the past 7 days, most sold first" (GAC-67), or "most opened" (GAC-87): to decide.
- Where to change: `API:src/api/discovery/repositories/discovery.repository.ts` (`paid` subquery), `pack-list.dto.ts`.
- How: add `purchasedCount` (count of packs with `purchased_at` in the window; gifts excluded unless CHG-E1-13 decides otherwise) and a sort key `purchasedCount`. Tests: discovery acceptance with two types whose order differs by count and by USD.
- Depends on: decision API-013 (owner Benoit Mulocher)
- Audit: `audits/audit-E1-api-relay.md`
- Audit 2: M-03, A-02 (Audit 2 rules HOME-005, HOME-006, HOME-007, HOME-022, HOME-025 (Audit 2 PACK-04), FND-011, HOME-012, HOME-013 (Audit 2 PACK-05), HOME-009, HOME-010 (Audit 2 PACK-06), POP-004, POP-006, POP-008, POP-009, POP-010, POP-019, POP-020 (Audit 2 PACK-07), POP-016, POP-021, POP-025 (Audit 2 PACK-08), FND-011, HOME-030, API-013, API-010 (Audit 2 DATA-03), PACK-040, PACK-041, PACK-046, PACK-047, PACK-048, PACK-050 (Audit 2 PACK-11), API-010, API-111, API-117 (Audit 2 API-01)). Audit 2 precision: add `purchasedCount` per pack type on `purchasedAt`, independent of opening and volume, exposed through the DTO and the schema; count packs bought, not batch checkouts; keep the network and the interval `[from, to)`; a purchase of unknown amount counts as a verified purchase without producing an invented USD volume; the requested statistics stay independent of the sort.
- Acceptance: ten packs in one batch count ten; a purchase not opened counts one purchase and zero openings; devnet and mainnet are isolated; the 7 day window is correct; a null amount never becomes a zero volume; fixtures give different orders for purchases, openings and volume.

#### CHG-E2-19 Define how a category gets its icon

- Status: To do
- Target: API; MAIN (`C/components/PackCategoryFilter.tsx`, `C/types/packs.ts`)
- Rules: ASSET-007
- Priority: Decision first
- Current behaviour: Mobile reads `category.iconUrl` and falls back to one generic icon; "All" has none (`C/components/PackCategoryFilter.tsx:37-58`). The API exposes `iconKey` in `GET /v1/pack-categories` only; the `categories` array of `GET /v1/pack-types` has `id` and `name` (API `src/api/discovery/dto/pack-list.dto.ts:86-89,133-138`); `resources/categories.json` holds keys such as "pokemon" and `null` for "others".
- Required behaviour: each chip has an icon, "All" first; where icons are hosted and what a remotely added category shows are not stated.
- Where to change: API DTO or Mobile mapping; assets repository.
- How: decide between (a) the API returns an absolute icon URL on the CDN, or (b) Mobile builds `<CDN>/collectibles/categories/<iconKey>.<ext>` and bundles a default for `null` and for load failures. Add `iconKey` to the categories of `GET /v1/pack-types` so one call is enough. Give "All" a bundled icon.
- Depends on: Design (Amanda Mahoney-Fernandes) and API owner.
- Audit: `audits/audit-E2-provider-data-flag.md`

#### CHG-A2-6 Expose the pulls since the last Epic per rarity

- Status: To do
- Target: API; STACK-5X step 5.5 (types, mock) and 5.6 (hook)
- Rules: PDET-016, PDET-017 (PDET-018)
- Priority: P1
- Current behaviour: `GET /v1/pack-types/{packType}/stats` returns `{openedLast7d, rarityCounts24h, pulledSinceLastEpic}`: one total since the last indexed Epic, null until one is indexed (api:src/api/packs/dto/pack-statistics.dto.ts:13-17; api:src/api/packs/packs.repository.ts:85-119). `PackInsights` on the client mirrors it (CollectiblesApiClient.ts:60-64) and `usePackTypeStats` reads it once (C/hooks/useCollectiblesDiscovery.ts:20-33).
- Required behaviour: for one pack type, the number of Rare, Uncommon and Common cards pulled since its last Epic, all back to 0 when an Epic is pulled, updated live. A pull of unknown rarity is not counted as Common (FND-018).
- Where to change: `api:src/domains/packs/pack-types.repository.ts` (`latestEpicCount` returns a count per rarity: the hourly aggregate already has a `rarity` column, schema.ts:383-392), `packs.repository.ts` `stats()`, the DTO and OpenAPI; `PackInsights` and the mock; `usePackTypeStats`.
- How: add `pulledSinceLastEpicByRarity: { rare, uncommon, common } | null` next to the existing total (keep the total: it answers PDET-018 and the Epic section). In the hook add a `refetchInterval` while the screen is focused; the cadence is not specified by Jira (EPIC-017), propose the same pause rules as `usePackPartnerOpenings`. Tests: repository test with openings of each rarity before and after an Epic; hook test for the interval.
- Depends on: confirmation that the source is the Collectibles API and not the partner (GAC-88 open point for Edouard Bougon).
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: M-10, A-03 (Audit 2 rules PDET-002, PDET-006, PDET-007 (Audit 2 PACK-14), FND-019, PDET-009 (Audit 2 PACK-15), PDET-010 (Audit 2 PACK-16), PDET-024, PDET-025, PDET-026 (Audit 2 PACK-17), PDET-032, PDET-011, PDET-027 (Audit 2 PACK-18), PDET-031, FND-043 (Audit 2 PACK-19), PDET-004, PDET-012 (Audit 2 PACK-20), LIVE-003, LIVE-004, LIVE-005, LIVE-006, FND-041 (Audit 2 FEED-01), LIVE-007, LIVE-008, LIVE-011 (Audit 2 FEED-02), LIVE-013, LIVE-025 (Audit 2 FEED-03), LIVE-014, LIVE-017, LIVE-026, LIVE-027 (Audit 2 FEED-04), LIVE-021, HITS-012 (Audit 2 FEED-05), HITS-004, HITS-005 (Audit 2 FEED-06), HITS-007, HITS-008, HITS-009 (Audit 2 FEED-07), EPIC-004, EPIC-005 (Audit 2 EPIC-01), EPIC-005 (Audit 2 EPIC-02), EPIC-015 (Audit 2 EPIC-03), EPIC-006, EPIC-007, EPIC-011, EPIC-017 (Audit 2 EPIC-04), PDET-016, PDET-017, PDET-018 (Audit 2 EPIC-05), EPIC-022, FND-040 (Audit 2 EPIC-06), EPIC-006 (Audit 2 EPIC-07)). Audit 2 precision: add the Common, Uncommon and Rare counts after the last Epic, the total, and an indication when the interval is unknown; do not rename a 24 hour counter without changing its query; if the index is incomplete before the last known Epic, do not claim an exhaustive history.
- Acceptance: an Epic at time t resets the counts; events before t are excluded even within 24 hours; no known Epic gives null, not zero.

#### CHG-A2-7 Provide the real "Top card" value and stop presenting the band bound as a maximum card value

- Status: To do
- Target: API; STACK-5X step 5.1 or 5.2 (Pack Partner pack model) and 5.5; REST
- Rules: PDET-010 (PACK-032 option c)
- Priority: P1
- Current behaviour: `maxValue = max(tierRanges[*].end)` on the client (C/providers/pack-partner/utils/packs.ts:51-54, documented as "Highest insured value (USD) a card from this pack can have" in types/packPartner.ts:49-50) and on the API (api:src/api/discovery/services/partner-catalogue.service.ts:152-154). REST prints it as "Max. value" (rest:C/views/CollectiblesPack/CollectiblesPackHero.tsx:99-102).
- Required behaviour: "Top card" is the highest Insured Value among the cards the pack currently contains. It is not the Epic band bound. When it cannot be loaded the stat shows "-".
- Where to change: API catalogue refresh or a dedicated read; client pack model; `CollectiblesPackHero.tsx`.
- How: pick one source: (a) ask the partner for a sort or a maximum on `getNfts`, then one call with limit 1; (b) the API computes `topCardValue` per pack type by paging the partner inventory on a slower schedule than the 5 minute catalogue refresh and stores it with the catalogue row; (c) the client pages the whole inventory (what the prototype does, slow and costly). Recommended: (a) or (b). Rename the present field to `maxBandValue` in the API schema and in `PackPartnerPack`, fix the doc comment, and never label it "Top card". Tests: `packs.test.ts` for the rename, a catalogue test for the new field.
- Depends on: partner capability; CHG-A2-9 (same question about inventory ordering).
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: M-10 (Audit 2 rules PDET-002, PDET-006, PDET-007 (Audit 2 PACK-14), FND-019, PDET-009 (Audit 2 PACK-15), PDET-010 (Audit 2 PACK-16), PDET-024, PDET-025, PDET-026 (Audit 2 PACK-17), PDET-032, PDET-011, PDET-027 (Audit 2 PACK-18), PDET-031, FND-043 (Audit 2 PACK-19), PDET-004, PDET-012 (Audit 2 PACK-20), LIVE-003, LIVE-004, LIVE-005, LIVE-006, FND-041 (Audit 2 FEED-01), LIVE-007, LIVE-008, LIVE-011 (Audit 2 FEED-02), LIVE-013, LIVE-025 (Audit 2 FEED-03), LIVE-014, LIVE-017, LIVE-026, LIVE-027 (Audit 2 FEED-04), LIVE-021, HITS-012 (Audit 2 FEED-05), HITS-004, HITS-005 (Audit 2 FEED-06), HITS-007, HITS-008, HITS-009 (Audit 2 FEED-07)). Audit 2: compute Top card from the real pool and keep the expected value of the partner.
- Acceptance: Top card is never replaced by the bound of a rarity band.

#### CHG-A2-9 Order "In this pack" by Insured Value, highest first

- Status: To do
- Target: API relay; STACK-5X step 5.1 (Pack Partner client)
- Rules: PDET-024 (PDET-043)
- Priority: P1
- Current behaviour: the client calls `/getNfts?code=&cursor=&limit=20` with no sort (C/services/clients/PackPartnerApiClient.ts:466-485) and shows pages in arrival order; the relay accepts only `code`, `cursor`, `limit` and rejects anything else (api:src/shared/pack-partner/partner-request.schema.ts:51-55).
- Required behaviour: cards ordered by Insured Value, highest first, across pages.
- Where to change: `partner-request.schema.ts` `getNfts`; `PackPartnerApiClient.getInventory`.
- How: first establish the partner default order and whether a sort parameter exists (not determinable from the code). If a parameter exists, allow it in the relay schema and send it from the client; add the optional `rarity` parameter at the same time if product wants PDET-043. If none exists, do not sort loaded pages on the client (rows would move while scrolling): raise it with the partner or serve the inventory from an API-side index. Add a client test asserting the query string.
- Depends on: partner documentation.
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: M-10 (Audit 2 rules PDET-002, PDET-006, PDET-007 (Audit 2 PACK-14), FND-019, PDET-009 (Audit 2 PACK-15), PDET-010 (Audit 2 PACK-16), PDET-024, PDET-025, PDET-026 (Audit 2 PACK-17), PDET-032, PDET-011, PDET-027 (Audit 2 PACK-18), PDET-031, FND-043 (Audit 2 PACK-19), PDET-004, PDET-012 (Audit 2 PACK-20), LIVE-003, LIVE-004, LIVE-005, LIVE-006, FND-041 (Audit 2 FEED-01), LIVE-007, LIVE-008, LIVE-011 (Audit 2 FEED-02), LIVE-013, LIVE-025 (Audit 2 FEED-03), LIVE-014, LIVE-017, LIVE-026, LIVE-027 (Audit 2 FEED-04), LIVE-021, HITS-012 (Audit 2 FEED-05), HITS-004, HITS-005 (Audit 2 FEED-06), HITS-007, HITS-008, HITS-009 (Audit 2 FEED-07)). Audit 2: pool content in two columns, paginated, highest value first, errors per section.

#### CHG-B21 Give the indexed Card the fields of the Card List Item

- Status: To do
- Target: API (`src/domains/packs/pack.schema.ts`, enrichment in `src/domains/indexing`)
- Target: STACK-5X (5.5, `IndexedCard`) and REST (`R/components/CollectiblesDiscovery/IndexedCard.ts`)
- Rules: HITS-010, LIVE-014, LIVE-029
- Priority: P1
- Current behaviour: the Card has `name`, `grade`, `rarity`, `insuredValue`, `imageUrl`, `thumbnailUrl` and a raw `metadata` document (`pack.schema.ts:73-90`); `indexedCardPreview` ignores `metadata` (`IndexedCard.ts:20-32`), so a "Greatest hits" tile cannot show the year, the card set or the grader, and has no back scan.
- Required behaviour: per card: slab image, rarity, card name, year, card set, Insured Value, grader, grade.
- Where to change: API `cardSchema` and the enrichment that writes the snapshot; `contracts/openapi.json`, `docs/api-models.md`. Or Mobile only: `IndexedCard.ts`.
- How: API route: add nullable `year`, `set`, `gradingCompany`, `backImageUrl`, read from the NFT attributes "Year", "Set", "Grading Company" and the second image file, the names Mobile already reads (`S/providers/pack-partner/utils/cards.ts:134-143,152-174`). Mobile-only route: in `indexedCardPreview` read the same attributes from `card.metadata.attributes`. Add `pokedexEntryIds` to the Mobile type at the same time. Tests: API DTO tests; `IndexedCard` unit test.
- Depends on: decision LIVE-029.
- Audit: `audits/audit-B-discovery-social.md`

#### CHG-D2-25 Return the pack type with the last opening of a card

- Status: To do
- Target: API
- Rules: CARD-027, PUB-008, PUB-012, PUB-013, SOLD-014, SOLD-015
- Priority: P1 (needed by GAC-85, sprint 3)
- Current behaviour: `GET /v1/cards/{cardId}/stats` returns `lastOpening: {packId, recipient, openedAt}` (`src/api/packs/dto/pack-statistics.dto.ts:23-31`). Knowing which pack to offer needs a second call to `GET /v1/packs/{packId}`. The catalogue and the tickets call this read `GET /v1/cards/last-opened`.
- Required behaviour: one read gives the latest opening of a card, its recorded recipient and the pack it came from, unchanged by a later transfer or sale.
- Where to change: `src/api/packs/packs.repository.ts` (`last`), `src/api/packs/dto/pack-statistics.dto.ts`, `contracts/openapi.json`; Mobile `C/services/clients/CollectiblesApiClient.ts` (`getCardStats`).
- How: add `packType` (provider-qualified, as in the pack snapshot) to `lastOpening`; settle the route name in the ticket or the code so both say the same; add a repository test.
- Depends on: nothing
- Audit: `audits/audit-D2-cards-buyback-transfer.md`
- Audit 2: A-05 (Audit 2 rules API-016 (Audit 2 API-02), API-026, API-027 (Audit 2 API-03), API-028, API-030 (Audit 2 API-04), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09))

#### CHG-E1-8 Expose structured card fields on indexed cards

- Status: To do
- Target: API
- Rules: API-019, API-063, API-064, API-078, RELAY-028
- Priority: P1
- Current behaviour: `applyMetadata` stores `name = attr('Set') || meta.name`, `grade`, `imageUrl`, `thumbnailUrl` (API:src/domains/indexing/pack-stage.utils.ts:351-375); the Card schema has no other descriptive field (API:src/domains/packs/pack.schema.ts:73-90).
- Required behaviour: Card List Item needs card name, year, card set, grader, grade, rarity, Insured Value and slab image as separate fields; the details page needs the card number and a back image.
- Where to change: `API:src/domains/packs/pack.schema.ts` (`cardSchema`), `API:src/domains/indexing/pack-stage.utils.ts` (`applyMetadata`), event schema `contracts/events/pack-v1.schema.json` only if Social needs the fields.
- How: add optional nullable fields `cardName` (attribute "Card Name"), `set` (attribute "Set"), `year` (attribute "Year"), `gradingCompany` (attribute "Grading Company"), `cardNumber`, `category` (attribute "Category"), `backImageUrl` (second content file when the document has one); keep `name` unchanged for existing consumers and mark it deprecated; older snapshots return the fields absent. Regenerate OpenAPI and `docs/api-models.md`; run `reprocess --asset` for a sample. Tests: `test/indexing` case with a recorded metadata document; HTTP contract test on `GET /v1/packs`.
- Depends on: confirmation of the partner attribute names (open point GAC-83)
- Audit: `audits/audit-E1-api-relay.md`

#### CHG-E1-9 Return the pack type in the last opening of a card, and allow several cards per call

- Status: To do
- Target: API
- Rules: API-028, API-029, API-031, API-071
- Priority: P1
- Current behaviour: `GET /v1/cards/{cardId}/stats` takes one mint and returns `lastOpening {packId, recipient, openedAt}` (API:src/api/packs/packs.repository.ts:58-76).
- Required behaviour: Jira asks for "each requested card"; the UI needs the pack the card came from to offer "Open pack".
- Where to change: `API:src/api/packs/packs.repository.ts` (`last`), `API:src/api/packs/dto/pack-statistics.dto.ts`, `API:src/api/packs/packs.controller.ts`.
- How: add `packType` and `packName` to `lastOpening` (select `packs.pack_type` and `snapshot->>'packName'`). If a batch is wanted, add `GET /v1/cards/stats?cardIds=` with `queryList(addressSchema, 32)` returning a dictionary keyed by mint, one query using the `packs_last_card` index with `DISTINCT ON (card_id)`. Regenerate OpenAPI, add the OpenCollection example, extend `test/http/read-api.test.ts`. Mobile: extend `getCardStats` result type.
- Depends on: CHG-E1-1
- Audit: `audits/audit-E1-api-relay.md`
- Audit 2: A-05 (Audit 2 rules API-016 (Audit 2 API-02), API-026, API-027 (Audit 2 API-03), API-028, API-030 (Audit 2 API-04), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09)). Audit 2 precision: for last-opened, a bounded list of identities `{chain, cardId}` or the CAIP form retained, deduplicated, with an explicit behaviour for unknown and invalid IDs; return the event and its immutable recipient; update OpenAPI, the 5.5 client, the mocks and the documentation in the same logical change. Chain qualification is CHG-N1. Audit 2 decision D-09 is settled for paths (API repository) and open for qualified batch IDs.
- Acceptance: the same local ID on two chains never collides; a missing card is represented explicitly; a transfer after opening does not change the historical recipient; old routes keep working during any migration; the contract is checked against API responses, not only an interface identical to the mock.

#### CHG-E1-14 Make paid packs that are not opened yet visible for their buyer

- Status: Implemented in the local API and Mobile mock (decision of 2026-12-02)
- Target: API, Mobile mock
- Rules: API-036, API-091, PROV-024
- Priority: P1
- Behaviour: Wallet history includes each indexed pack whose buyer or recipient matches the address, including an unopened pack whose buyer is known. A wallet matching both roles gets one row. The same filters and cursor apply to both roles.
- Refund history: a verified reimbursement removes the pack from purchased-only results. History displays the actual credited wallet, including a third-party beneficiary when the on-chain transfer establishes it. A refund creates no opening or buyback.
- Depends on: decision API-091 and PROV-024
- Audit: `audits/audit-E1-api-relay.md`

#### CHG-E1-17 Tell "no packs available" apart from "catalogue unavailable"

- Status: To do
- Target: API
- Rules: API-024, DATA-020, DATA-024
- Priority: P1
- Current behaviour: when no partner observation younger than 15 minutes exists, `GET /v1/pack-types`, `GET /v1/pack-categories` and `GET /v1/packs` return HTTP 200 with empty lists (API:src/api/discovery/services/discovery.service.ts:67-70,100-103,128). An unmapped pack is in category `others`.
- Required behaviour: the client shows "No packs available" only when there are none, shows an error state when the read failed, and shows unmapped packs under "All" only.
- Where to change: `API:src/api/discovery/services/discovery.service.ts`, DTOs in `API:src/api/discovery/dto/pack-list.dto.ts`.
- How: return 503 when `ensureFresh()` gives no usable observation (keep 200 with empty lists when the partner returned a valid empty catalogue), or add `catalogueObservedAt: string | null` to the three responses. Document that category `others` means "unmapped" or add `mapped: boolean` per item. Update the technical spec section 2. Tests: `test/discovery/catalogue-refresh.test.ts` for the expired case.
- Depends on: nothing
- Audit: `audits/audit-E1-api-relay.md`

#### CHG-E1-20 Serve the public details of a card that the user does not own

- Status: To do
- Target: API (relay)
- Rules: API-065, RELAY-022, RELAY-027
- Priority: P1
- Current behaviour: thirteen relayed operations; none reads one card by NFT address. Indexed reads return `card.metadata` only for cards that were opened and enriched.
- Required behaviour: Grading, Vault and Token details on the card details page of someone else's card.
- Where to change: `API:src/shared/pack-partner/partner-request.schema.ts` (`publicReadSchemas`), `API:src/shared/pack-partner/pack-partner.client.ts` (`destination`), `API:src/api/partner-relay/partner-relay.controller.ts`; Mobile `PackPartnerApiClient.ts`.
- How: add a fourteenth operation `GET /v1/relay/pack-partner/cards/publicNft/{nftAddress}` routed to the cards origin without key, address validated like `cards/{wallet}`, 2 MiB cap; add the OpenAPI operation, the relay contract case and the OpenCollection example together (API:AGENTS.md step 3). Mobile: `getPublicCard({mint})` that rejects an answer whose `nftAddress` differs from the request (RELAY-027). Update GAC-155.
- Depends on: partner confirmation that the endpoint is public and stable
- Audit: `audits/audit-E1-api-relay.md`
- Audit 2: M-13 (Audit 2 rules SOC-031, SOC-042 (Audit 2 FEED-08), SOC-013 (Audit 2 FEED-09), CARD-003, CARD-005, CARD-018, CARD-019, CARD-020 (Audit 2 CARD-06), CARD-023, CARD-024, CARD-025, CARD-026, CARD-029 (Audit 2 CARD-07), CARD-027, BB-014 (Audit 2 CARD-08), SPIN-002, SPIN-005, SPIN-007, SPIN-010, SPIN-013 (Audit 2 CARD-09), SPIN-007, SPIN-008 (Audit 2 CARD-10), RPL-001, RPL-004, RPL-006, CARD-032 (Audit 2 CARD-11), XFER-001, XFER-014, RDM-001, MKT-002 (Audit 2 CARD-12))

#### CHG-E1-22 Give Mobile a bounded way to read buyback offers for a whole collection

- Status: To do
- Target: API; STACK-5X branch (step 5.1); REST
- Rules: API-067, DATA-013, RELAY-020
- Priority: P1
- Current behaviour: one relayed `buyback/available` call per card, four at a time in Mobile; every call spends the caller's quota of 300 per minute, shared with the feed poll and every other read.
- Required behaviour: the whole collection in at most 3 calls (DATA-013), with offer amount and window end per card.
- Where to change: API: a new read under `src/api/wallets/` or the relay; Mobile: `PackPartnerDataService.getBuybackOffer` consumers.
- How: preferred: ask the partner for a bulk offers read and relay it. Otherwise add `GET /v1/wallets/{address}/buyback-windows` that returns, from the index, the cards the wallet opened in the last 72 hours with `openedAt` and `windowEndsAt`, so Mobile asks the partner only for those cards. Mobile must honour `Retry-After`. Tests: HTTP test of the new read; data service test with a large collection.
- Depends on: partner answer on a bulk read; decision API-068
- Audit: `audits/audit-E1-api-relay.md`

#### CHG-E1-23 Add the pack detail data the API does not have: top card, tier, partner wallet list

- Status: To do
- Target: API
- Rules: API-066, API-081, API-087
- Priority: P1
- Current behaviour: `maxValue` is the top of the Epic band; no tier; partner wallets are internal configuration.
- Required behaviour: "Top card" is the highest card value in the current pool; pack detail shows a tier from the MetaMask mapping; Token details shows "Collector Crypt" when the owner is a partner wallet.
- Where to change: `pack_types` table and `API:resources/categories.json` (tier); `API:src/api/discovery/dto/pack-list.dto.ts`; a small read for partner wallets.
- How: tier: add `pack_types.tier` seeded by migration and return it in `GET /v1/pack-types` and `GET /v1/pack-categories`. Top card: confirm whether the partner can return it (open point GAC-88); if not, state "-" in the UI rule. Partner wallets: expose `GET /v1/partner-wallets` from the configured signer and pool list, or ship the list in remote configuration.
- Depends on: owner answers (Benoit Mulocher for tier, Edouard Bougon for top card)
- Audit: `audits/audit-E1-api-relay.md`
- Audit 2: M-10 (Audit 2 rules PDET-002, PDET-006, PDET-007 (Audit 2 PACK-14), FND-019, PDET-009 (Audit 2 PACK-15), PDET-010 (Audit 2 PACK-16), PDET-024, PDET-025, PDET-026 (Audit 2 PACK-17), PDET-032, PDET-011, PDET-027 (Audit 2 PACK-18), PDET-031, FND-043 (Audit 2 PACK-19), PDET-004, PDET-012 (Audit 2 PACK-20), LIVE-003, LIVE-004, LIVE-005, LIVE-006, FND-041 (Audit 2 FEED-01), LIVE-007, LIVE-008, LIVE-011 (Audit 2 FEED-02), LIVE-013, LIVE-025 (Audit 2 FEED-03), LIVE-014, LIVE-017, LIVE-026, LIVE-027 (Audit 2 FEED-04), LIVE-021, HITS-012 (Audit 2 FEED-05), HITS-004, HITS-005 (Audit 2 FEED-06), HITS-007, HITS-008, HITS-009 (Audit 2 FEED-07))

#### CHG-E1-24 Document the pack ID derivation or accept a lookup by memo

- Status: To do
- Target: API
- Rules: API-034, PROV-012
- Priority: P1
- Current behaviour: `packId = sha256('pack_partner' NUL chain NUL memo)` (API:src/domains/indexing/solana.utils.ts:228-232); OpenAPI only says "Canonical lowercase hexadecimal pack identifier (64 characters)".
- Required behaviour: Mobile stores the memo of each operation and must be able to read the lifecycle of that purchase.
- Where to change: `API:src/domains/packs/pack.schema.ts` (description of `packIdSchema`), `API:README.md`.
- How: write the formula and a test vector in the OpenAPI description, or add `GET /v1/packs/by-memo?memo=` for the authenticated caller. The memo is treated as private (it is the correlation reference), so prefer documenting the hash.
- Depends on: nothing
- Audit: `audits/audit-E1-api-relay.md`

#### CHG-N1 Qualify card identities by chain in the card reads

- Status: To do
- Target: API (`GET /v1/cards/{cardId}/stats` and the last-opening read); STACK-5X step 5.5 (client contract and mock)
- Rules: API-028, API-030 (Audit 2 API-04), API-043, API-044, API-045 (Audit 2 API-08)
- Priority: P1 (before the mocks are replaced)
- Current behaviour: the API serves `GET /v1/cards/:cardId/stats` for one card ID with no chain qualifier (Audit 2 evidence E09: `src/api/packs/packs.controller.ts`). The same local card ID on two chains could collide, and the behaviour for an unknown or invalid ID is not stated. No Audit 1 entry covers chain qualification; CHG-E1-9 covers the batch and CHG-D2-25 the pack type.
- Required behaviour: card identities are qualified by chain (`{chain, cardId}` or the CAIP form retained), in the single and the batch read; unknown and invalid IDs have explicit representations; the returned event carries its immutable recipient.
- Where to change: API `src/api/packs/packs.controller.ts`, its repository, DTO and Zod schema; `contracts/openapi.json`; Mobile `C/services/clients/CollectiblesApiClient.ts` and `MockCollectiblesApiClient.ts` (step 5.5); `docs/collectibles/data-sources.md`.
- How: choose the identity format with the consumers (the qualified batch IDs part of Audit 2 decision D-09 is still open; the path part is settled: the API repository is the source of truth). Accept a bounded, deduplicated list; return per ID either the last opening (recipient and pack type, CHG-D2-25) or an explicit `unknown` or `invalid` marker. Keep any existing route working during a migration. Regenerate OpenAPI and update the 5.5 client, the mock and the documentation in the same logical change.
- Depends on: CHG-E1-9, CHG-D2-25
- Acceptance: the same local ID on two chains never collides; a missing card is represented explicitly; a transfer after opening does not change the historical recipient; old routes keep working during the migration; the contract is checked against real API responses, not only against an interface identical to the mock.
- Audit 2: A-05 (Audit 2 rules API-016 (Audit 2 API-02), API-026, API-027 (Audit 2 API-03), API-028, API-030 (Audit 2 API-04), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09))

#### CHG-E1-21 Accept the paging parameters the partner contract uses, if they are needed

- Status: To do
- Target: API (relay)
- Rules: RELAY-023, RELAY-029
- Priority: P2
- Current behaviour: `getNfts` allows `code`, `cursor`, `limit`; `cards` allows `step`, `orderBy`, `cursor`; `page` and `rarity` give 400 (API:src/shared/pack-partner/partner-request.schema.ts:51-63).
- Required behaviour: the observed contracts use `page` and an optional `rarity` on `getNfts` and `page=1` on the wallet cards read.
- Where to change: `publicReadSchemas` in the same file.
- How: only if a screen needs a rarity filter on "In this pack" or page-based paging: add `rarity: z.enum(['common','uncommon','rare','epic']).optional()` and `page: pageSize(1000).optional()`. Otherwise record in the catalogue that the relay contract is cursor-based.
- Depends on: a screen requirement
- Audit: `audits/audit-E1-api-relay.md`

#### CHG-N2 Verify the historical aggregates with targeted scenarios

- Status: To do
- Target: API (wallet history, wallet stats, Pokédex, leaderboard, indexer)
- Rules: API-032, API-117 (Audit 2 API-05), API-036, API-147 (Audit 2 API-06), API-040, API-134, API-135 (Audit 2 API-07), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09), API-051, API-052, API-053, API-056 (Audit 2 API-10), API-058, API-059, API-060, API-061 (Audit 2 API-11)
- Priority: P2 (targeted validation, not a general rewrite)
- Current behaviour: Audit 2 read the code as favourable (evidence E10, E11): recipient history, stable cursors, address aggregation by sets, distinct species, Pokédex with locked species and first and last pull, buyback proceeds per asset, address leaderboard; the indexer checks settlement deltas and correlated signatures. No precise defect justifying a general rewrite was shown.
- Required behaviour: the existing aggregates keep their semantics; only the gaps revealed by the scenarios below are fixed.
- Where to change: API test fixtures and HTTP tests; `src/domains/indexing/pack-stage.utils.ts` (attribution fallback); `src/api/wallets/repositories/wallets.repository.ts`, `pokedex.repository.ts`, `leaderboard.repository.ts` only if a scenario fails; documentation of the activity dates per status.
- How: write indexed fixtures in an isolated database through the project's Docker setup (no production mutation). Verify the fallback attribution for fiat rails when the opening arrives after the payment, and the absence of double counting on reprocessing. Document the activity dates per status. Keep buyback proceeds per unit and currency, never summing different assets. Do not overwrite the uncommitted worker changes of the API working tree.
- Depends on: nothing; coordinate with CHG-D1-22, CHG-D1-24 and CHG-E1-13.
- Acceptance: A pays for B gives the spend to A, the opening to B, and the same pack in both wallets’ histories; a verified fiat rail gives the recipient fallback defined by the contract; a re-emitted event creates no duplicate; two wallets with the same species give one distinct species but two pulls; a repeated address is not counted twice; overlapping batch groups are computed independently; a sale or a transfer keeps the Pokédex unlock; the current owner is distinct from the last opening recipient; a pack withdrawn from discovery stays readable for recovery.
- Audit 2: A-06

#### CHG-A2-2 Order ties by price and by category order in the catalogue sorts

- Status: Done (2026-12-02, API, uncommitted: migration `0023_category_popularity_order` (Pokémon 1, One Piece 2, Disney Lorcana 3, Dragon Ball Z 4, Riftbound 5, Anime 6, Sports 7, Baseball 8, Basketball 9, Football 10, Soccer 11, Watches 12, Others 99), `sortOrder` returned by `GET /v1/pack-types` and `GET /v1/pack-categories`, ties broken by price then category order on every sort, `contracts/openapi.json` regenerated; 29 suites, 449 tests pass. The order after Pokémon is a proposal for the mapping owner)
- Target: API (and the mock of STACK-5X step 5.5)
- Rules: PACK-013, PACK-046, PACK-050
- Priority: P0 (the default "Lowest price" order is Sprint 2 scope)
- Current behaviour: every sort ends with `ranked.id collate "C"` as the only tie-break (api:src/api/discovery/repositories/discovery.repository.ts:189-192). The specs state it as a rule ("ties use ascending pack type", docs/superpowers/specs/2026-11-25-pack-discovery-technical-spec.md section 2; "Equal values resolve by pack type", design spec section 4). The mobile mock copies it (MockCollectiblesApiClient.ts:741-742).
- Required behaviour: `sort=price` (asc or desc): packs at the same price ordered by category in chip order. `sort=openedCount` and `sort=epicRatio`: equal values ordered by price, lowest first, then by category in chip order. Pack type id may remain the last key so the order stays deterministic.
- Where to change: `discovery.repository.ts` `list()`; both spec files; `test/discovery/discovery.test.ts`; `MockCollectiblesApiClient.ts:729-744`.
- How: add the price expression `(details->>'price')::numeric` and `menu.sortOrder`, `menu.id` to the `orderBy` list: for price `[price dir nulls last, menu.sortOrder, menu.id, id]`; for openedCount and epicRatio `[value dir nulls last, price asc, menu.sortOrder, menu.id, id]`; leave featured and volume as they are unless product asks. Add acceptance cases with two packs at $50 in different categories and two packs with equal counts at different prices.
- Depends on: CHG-A2-3 (the chip order must be the product order) and CHG-A2-4 (place of unassigned packs).
- Verification: the defect was re-read in the code by a second pass after the audit.
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: M-07, A-02 (Audit 2 rules PACK-015, PACK-051, PACK-003, PACK-019, FND-020 (Audit 2 PACK-09), PACK-038, PACK-039 (Audit 2 PACK-10), PACK-040, PACK-041, PACK-046, PACK-047, PACK-048, PACK-050 (Audit 2 PACK-11), PACK-056, PACK-057, EPIC-006 (Audit 2 PACK-12), PACK-052, PACK-014 (Audit 2 PACK-13), EPIC-004, EPIC-005 (Audit 2 EPIC-01), EPIC-005 (Audit 2 EPIC-02), EPIC-015 (Audit 2 EPIC-03), EPIC-006, EPIC-007, EPIC-011, EPIC-017 (Audit 2 EPIC-04), PDET-016, PDET-017, PDET-018 (Audit 2 EPIC-05), EPIC-022, FND-040 (Audit 2 EPIC-06), EPIC-006 (Audit 2 EPIC-07), FND-011, HOME-030, API-013, API-010 (Audit 2 DATA-03), HOME-005, HOME-006, HOME-007, HOME-022, HOME-025 (Audit 2 PACK-04), API-010, API-111, API-117 (Audit 2 API-01))

#### CHG-A2-3 Seed the category order with Pokemon first

- Status: Done (2026-12-02, API, uncommitted: migration `0023_category_popularity_order` (Pokémon 1, One Piece 2, Disney Lorcana 3, Dragon Ball Z 4, Riftbound 5, Anime 6, Sports 7, Baseball 8, Basketball 9, Football 10, Soccer 11, Watches 12, Others 99), `sortOrder` returned by `GET /v1/pack-types` and `GET /v1/pack-categories`, ties broken by price then category order on every sort, `contracts/openapi.json` regenerated; 29 suites, 449 tests pass. The order after Pokémon is a proposal for the mapping owner)
- Target: API (and the mock of STACK-5X step 5.5)
- Rules: PACK-007 (PACK-011 for the rest of the list)
- Priority: P0
- Current behaviour: `sort_order` is alphabetical: anime 1, baseball 2, basketball 3, disney-lorcana 4, dragon-ball-z 5, football 6, one-piece 7, pokemon 8, riftbound 9, soccer 10, sports 11, watches 12, others 13 (api:drizzle/0001_projections_and_seeds.sql:112-125). The mobile mock lists "One Piece" before "Pokemon" (MockCollectiblesApiClient.ts:100-103).
- Required behaviour: after "All", categories by popularity with Pokemon first. Jira fixes only Pokemon; the prototype order is Pokemon, One Piece, Sports, Basketball, Baseball, Football, Soccer, Watches, Riftbound, Dragon Ball, Anime, Disney Lorcana.
- Where to change: a new data migration under `api:drizzle/` updating `categories.sort_order`; the mock `categories` constant.
- How: `UPDATE categories SET sort_order = CASE id WHEN 'pokemon' THEN 1 WHEN 'one-piece' THEN 2 WHEN 'sports' THEN 3 WHEN 'basketball' THEN 4 WHEN 'baseball' THEN 5 WHEN 'football' THEN 6 WHEN 'soccer' THEN 7 WHEN 'watches' THEN 8 WHEN 'riftbound' THEN 9 WHEN 'dragon-ball-z' THEN 10 WHEN 'anime' THEN 11 WHEN 'disney-lorcana' THEN 12 ELSE 13 END`. The existing trigger `pack_list_categories` already invalidates cached lists. Add a discovery test asserting the first category is `pokemon`.
- Depends on: product confirmation of the order after Pokemon (owner of GAC-74 Business rule 3).
- Verification: the defect was re-read in the code by a second pass after the audit.
- Audit: `audits/audit-A2-packs-pack-detail.md`
- Audit 2: A-04 (Audit 2 rules FND-028, FND-033, FND-035 (Audit 2 PACK-01), FND-031, FND-032 (Audit 2 PACK-02), PACK-007, PACK-008, PACK-030 (Audit 2 PACK-03), API-010, API-111, API-117 (Audit 2 API-01))

#### CHG-E1-12 Order the categories by popularity with Pokémon first

- Status: Done (2026-12-02, API, uncommitted: migration `0023_category_popularity_order` (Pokémon 1, One Piece 2, Disney Lorcana 3, Dragon Ball Z 4, Riftbound 5, Anime 6, Sports 7, Baseball 8, Basketball 9, Football 10, Soccer 11, Watches 12, Others 99), `sortOrder` returned by `GET /v1/pack-types` and `GET /v1/pack-categories`, ties broken by price then category order on every sort, `contracts/openapi.json` regenerated; 29 suites, 449 tests pass. The order after Pokémon is a proposal for the mapping owner)
- Target: API
- Rules: API-021, API-023
- Priority: P0
- Current behaviour: `categories.sort_order` seeded alphabetically: anime 1, baseball 2, basketball 3, disney-lorcana 4, dragon-ball-z 5, football 6, one-piece 7, pokemon 8, riftbound 9, soccer 10, sports 11, watches 12, others 13 (API:drizzle/0001_projections_and_seeds.sql:112-126).
- Required behaviour: "categories are ordered by popularity, Pokémon first. The order is part of the same mapping" (GAC-74 Business rule 3).
- Where to change: a new forward migration under `API:drizzle/` (existing migrations are immutable).
- How: `yarn db:generate --custom --name=category-order`, then `UPDATE categories SET sort_order = ...` with the order given by Product (Pokémon 1, Others last). The existing trigger on `categories` invalidates the pack list cache. Update the mock order in Mobile to the same order. Tests: discovery acceptance asserting the first category.
- Depends on: the popularity order from Product (owner Benoit Mulocher)
- Audit: `audits/audit-E1-api-relay.md`
- Audit 2: A-04 (Audit 2 rules FND-028, FND-033, FND-035 (Audit 2 PACK-01), FND-031, FND-032 (Audit 2 PACK-02), PACK-007, PACK-008, PACK-030 (Audit 2 PACK-03), API-010, API-111, API-117 (Audit 2 API-01))

#### CHG-E1-7 Settle the multi-pack limit: 5 in code, 20 in Jira

- Status: Done (2026-12-02, collectibles-rest, commit 754be581791 for the Mobile constant `MAX_MULTIPACK_COUNT = 20` in client, provider and POC sheet, `mockMaxPackQuantity` follows it, presets 1, 5, 10; API, uncommitted, for the relay schema `count` 1 to 20; the Mobile constant belongs to stack step 5.1 and must move there). Not done: the separation between the purchase cap and the bulk-sale cap that Audit 2 asks for (`sellCards` still reuses the same constant, so the bulk-sale cap rose to 20 as a side effect; see CHG-C2-16)
- Target: API; STACK-5X branch (steps 5.1 and 5.2); REST; MAIN
- Rules: API-088, RELAY-014, BUY rules on quantity (GAC-77 comment of 2026-12-01)
- Priority: P0, Decision first with the partner
- Current behaviour: relay schema `count: z.number().int().min(1).max(5)` (API:src/shared/pack-partner/partner-request.schema.ts:83; OpenAPI `maximum: 5`); Mobile `MAX_MULTIPACK_COUNT = 5` (MOB:providers/pack-partner/constants/packPartner.ts:53) checked in `generatePacks` (MOB:services/clients/PackPartnerApiClient.ts:510-519).
- Required behaviour: "Max = 20" packs per purchase.
- Where to change: `API:src/shared/pack-partner/partner-request.schema.ts`, `API:opencollection/relay-generate-yolo-packs.yml`, `MOB:providers/pack-partner/constants/packPartner.ts`, the provider batch flow, the Snap guard for several packs (SNAP-019).
- How: ask the partner for the maximum of `generateYoloPacks`. If it accepts 20, raise both constants to 20 and regenerate OpenAPI. If it accepts 5, keep the relay bound and make the provider split a purchase of n packs into ceil(n / 5) batches, each with its own confirmation and reconciliation, or lower the product limit to 5. Tests: relay input test at the boundary (API `test/http/product-inputs.test.ts`), provider unit test for a 20 pack purchase.
- Depends on: partner answer; SNAP-019
- Verification: the defect was re-read in the code by a second pass after the audit.
- Audit: `audits/audit-E1-api-relay.md`
- Audit 2: M-05, A-01 (Audit 2 rules BUY-001, BUY-002 (Audit 2 BUY-01), BUY-015, AUTO-002, SKIP-013, FUND-011, ERR-001 (Audit 2 BUY-02), BUY-016, BUY-017, BUY-018, BUY-020, BUY-021, BUY-022 (Audit 2 BUY-03), FEE-001, FEE-002, BUY-035 (Audit 2 BUY-04), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), ERR-001, ERR-015 (Audit 2 BUY-10), RELAY-001, RELAY-002, RELAY-004, RELAY-018, RELAY-037 (Audit 2 API-12)). Audit 2 precision: keep the allowlist of 13 operations, strict validation, authentication and the server secret; the 13 routes already exist, do not rebuild a general proxy; if a partition is needed, define its orchestration with an individual state per part; the relay must never blindly retry a POST that may have been processed.
- Acceptance: count = 20 accepted, 21 refused locally, a forbidden field refused; the upstream status passed through and sanitised; a submit timeout is never repeated automatically; the retry policy differs for GET reads and POST commands.

#### CHG-E1-1 Align the endpoint paths of Jira and of the API

- Status: Withdrawn (2026-12-01: the API repository is the source of truth for paths; no code change, update or close the Jira tickets instead. Audit 2 A-05 is withdrawn on the same ground for its path renaming part)
- Target: API (and Jira tickets GAC-141, GAC-145, GAC-146, GAC-150 to GAC-155, and the catalogue)
- Rules: API-003, API-004, API-015, API-025, API-028, API-042, API-046, API-050, API-055, API-057, RELAY-001, RELAY-005 to RELAY-017
- Priority: Decision first
- Current behaviour: the API serves `GET /v1/packs` (API:src/api/discovery/discovery.controller.ts:61), `GET /v1/pack-types/{packType}/stats` and `GET /v1/cards/{cardId}/stats` (API:src/api/packs/packs.controller.ts:42,58), `GET /v1/wallets/stats`, `POST /v1/wallets/stats/batch` (API:src/api/wallets/controllers/wallets.controller.ts:86,102), `GET` and `POST /v1/wallets/pokedex` (API:src/api/wallets/controllers/pokedex.controller.ts:12), `GET /v1/wallets/leaderboard` (API:src/api/wallets/controllers/leaderboard.controller.ts:11) and the relay under `/v1/relay/pack-partner/` (API:src/api/partner-relay/partner-relay.controller.ts:36).
- Required behaviour: Jira names `GET /v1/greatest-hits`, `GET /v1/pack-types/{packType}/since-last-epic`, `GET /v1/cards/last-opened`, `GET /v1/wallets/summary`, `POST /v1/wallets/summary/batch`, `GET` and `POST /v1/pokedex`, `GET /v1/leaderboard`, and `/v1/pack-partner/*`.
- Where to change: either the Jira tickets and the catalogue (recommended, since the mobile interface, OpenCollection and README already use the API paths), or the Nest controllers named above.
- How: decide which side is the reference. If Jira is kept, add alias routes with `@Get([...])` on each handler, regenerate `contracts/openapi.json` with `yarn docs:api`, add OpenCollection examples and one HTTP contract case per alias in `test/http/read-api.test.ts`. If the API is kept, edit the ticket descriptions and the rule texts of API-015, API-025, API-028, API-042, API-046, API-050, API-055, API-057 and RELAY-001.
- Depends on: a product and engineering decision (owner seems Edouard Bougon).
- Note: Withdrawn on 2026-12-01: the API repository is the source of truth for paths. No code change; update or close the Jira tickets GAC-141, GAC-145, GAC-146, GAC-150 to GAC-155 instead.
- Audit: `audits/audit-E1-api-relay.md`
- Audit 2: A-05 (Audit 2 rules API-016 (Audit 2 API-02), API-026, API-027 (Audit 2 API-03), API-028, API-030 (Audit 2 API-04), API-043, API-044, API-045 (Audit 2 API-08), API-047, API-048 (Audit 2 API-09))

---

## Solana Snap

### Index

| Entry    | Status | Priority                           | Change                                                                                     | Rules                                                                                                                                                                                                                 |
| -------- | ------ | ---------------------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CHG-E3-1 | To do  | P0                                 | Rebase branches 3 and 4 onto the reviewed purchase guard and branch 2 (checked twice)      | SNAP-006, SNAP-010, SNAP-014, SNAP-020                                                                                                                                                                                |
| CHG-E3-2 | To do  | P0                                 | Release the Snap with the guarded methods and pin mobile to that release (checked twice)   | SNAP-001, SNAP-011, SNAP-012, SNAP-016, SNAP-020                                                                                                                                                                      |
| CHG-E3-3 | To do  | P0                                 | Refuse Pack Partner presigned transactions on the unguarded client methods (checked twice) | SNAP-016                                                                                                                                                                                                              |
| CHG-N8   | To do  | P0 before real purchases and sales | Run the Snap signing suites and add the cases of the new flows                             | FEE-001, FEE-002, BUY-035 (Audit 2 BUY-04), FEE-013, FEE-011, FEE-015 (Audit 2 BUY-07), BUY-036, SEL-005 (Audit 2 BUY-14), BB-027, BB-034, BB-037 (Audit 2 CARD-02), BB-036, BB-038, BB-042, BB-043 (Audit 2 CARD-03) |
| CHG-E3-4 | To do  | Decision first                     | Bind the operation memo in the Snap intent, and decide how pack and quantity are verified  | SNAP-018, SNAP-019, SNAP-001                                                                                                                                                                                          |
| CHG-E3-6 | To do  | Decision first                     | Decide who keeps the rent of the closed card token account, and state it                   | SNAP-011, SNAP-013                                                                                                                                                                                                    |
| CHG-E3-7 | To do  | P1                                 | Pin or explicitly waive the card recipient for `nft` and `cnft-core`                       | SNAP-004                                                                                                                                                                                                              |
| CHG-E3-8 | To do  | P1                                 | Confirm and separate the devnet `cnft-core` collection                                     | SNAP-002, SNAP-004, SNAP-020                                                                                                                                                                                          |

Entries filed under another group that also require work here:

| Entry     | Status | Priority       | Change                                                                                   | Filed under |
| --------- | ------ | -------------- | ---------------------------------------------------------------------------------------- | ----------- |
| CHG-D2-10 | To do  | P0             | Never send an unknown NFT standard to the Snap, and ship the Snap buyback methods        | STACK-5X    |
| CHG-D2-24 | To do  | Decision first | Transfer to another Solana wallet has no operation anywhere                              | API         |
| CHG-E3-5  | To do  | Decision first | Send the user-confirmed buyback amount to the Snap, not only the partner's echoed amount | STACK-5X    |

### Entries

#### CHG-E3-1 Rebase branches 3 and 4 onto the reviewed purchase guard and branch 2

- Status: To do
- Target: SNAP (branches `0xEdouardEth/collectibles-3-pack-partner-core` and `0xEdouardEth/collectibles-4-pack-partner-nft-pnft`)
- Rules: SNAP-006, SNAP-010, SNAP-014, SNAP-020
- Priority: P0
- Current behaviour: both branches are based on `5f8bbc3f` (2026-11-19) and include their own commits `8885d2ac` (purchase) and `b52dc6e6` (compressed buyback), which predate the review of #655. Compared with `origin/main`: no version check (S4 `PPS:442-452` versus S1 `PPS:397-406`), so v1 messages are not rejected by name and the four v1 cases of S1 (`PackPartnerSigner.buy.test.ts:349-378`) are absent; the fee is quoted and capped for both payers and 6,000 lamports are added for compressed transfers (S4 `PPS:801-817`), whereas the reviewed behaviour quotes and caps only user-paid fees (S1 `PPS:507-523`, README S2 "When the partner pays, the Snap skips the fee quote"); instruction checks are inlined instead of using the reviewed helpers (`validatePaymentInstruction`, `validateComputeBudgetInstruction`, `validateMemoInstruction`, `validateSignerEffects`). `git diff origin/main S4 -- packages/solana-wallet-snap` also reverts unrelated main work (for example `securityProperties.ts`, `SignatureMonitor.ts`), which shows the branches cannot be merged as they are. Neither branch exists on `origin`.
- Required behaviour: one linear stack: `origin/main` (purchase, merged) then branch 2 as pushed (`949bef2e`, PR #729) then Core then NFT and pNFT. The purchase path must stay byte-for-byte the merged one. v1 rejected before any RPC call. User-paid fee cap 100,000 lamports; sponsored fee not quoted; user SOL delta exactly minus the fee or zero.
- Where to change: `PPS`, `CONST`, `STD/core.ts`, `STD/nft.ts`, `STD/pnft.ts`, `STD/tokenMetadata.ts`, `STD/programs.ts`, `VAL` (enum of `expectedStandard`), `README.md`, `CHANGELOG.md`, `snap.manifest.json` (shasum), and the test files of each standard.
- How: recreate branch 3 from branch 2 and cherry-pick only the Core additions of `ea192380` (validator, `buyback.core` policy, the `CORE_PROGRAM_ADDRESS` branch in `#validateInstructions`, the `accountAddress === nft` branch in `#validateEffects`, enum value). Recreate branch 4 from the new branch 3 with only the additions of `2ce555f0` (`CloseAccount` and unchecked `Transfer` branches, Token Metadata branch, `validateLegacyNftTokenAccount`, token record, metadata and mint checks, enum values). Drop `CNFT_CORE_TRANSFER_FEE` from the cap or decide explicitly to keep it (see SNAP-X09). Keep `compiled.version === 'legacy' || compiled.version === 0`. Port the v1 tests to each buyback suite (one rejected v1 fixture per standard). Run the package checks and regenerate the manifest shasum. Decide which logging line to keep in `CRH:112` (S1 logs the whole request, S3 and S4 log only the method; the latter is preferable).
- Depends on: nothing
- Verification: the defect was re-read in the code by a second pass after the audit.
- Audit: `audits/audit-E3-snap.md`
- Audit 2: S-01 (Audit 2 rules SNAP-005, SNAP-015 (Audit 2 I-07), SNAP-011, SNAP-012, SNAP-020 (Audit 2 I-08), SNAP-010, SNAP-023 (Audit 2 I-09)). Audit 2 precision: from an isolated base on current main, carry the current branch 2, then the Core delta of branch 3 and the NFT and pNFT delta of branch 4; resolve explicitly the purchase signer changes between the old commit `8885d2ac` and current main; do not accept the branch 4 version because it has more standards; compare diffs, RPC types, exports, handlers, manifest and the Snap version consumed by Mobile; keep the strict validation of each standard. No rebase or cherry-pick was done by either audit.
- Acceptance: the final branch descends from current main; no return to the old purchase signer; the purchase suite and the four standard suites pass.

#### CHG-E3-2 Release the Snap with the guarded methods and pin mobile to that release

- Status: To do
- Target: SNAP (release), STACK-5X (step 5.2 `collectibles-5.2-pack-partner-provider`), REST
- Rules: SNAP-001, SNAP-011, SNAP-012, SNAP-016, SNAP-020
- Priority: P0
- Current behaviour: `signPackPartnerBuy` is listed under `## [Unreleased]` of `packages/solana-wallet-snap/CHANGELOG.md` (last tag `@metamask/solana-wallet-snap@7.5.0`). Mobile `origin/main` and STACK-5X declare `^7.3.0` and lock 7.3.0 (`yarn.lock:12380-12382`), so `services/solanaSnap.ts` gets "method not found" and maps it to `SNAP_UNSUPPORTED` (`:79-92`). REST declares `"@metamask/solana-wallet-snap": "file:../internal-snaps/packages/solana-wallet-snap"` (`package.json:493`), which depends on whatever is checked out next to the repository (currently `main`, so no buyback).
- Required behaviour: a published Snap version that contains purchase and all buyback standards intended for launch, and a mobile dependency on exactly that minimum version, in the same release train as the feature flag.
- Where to change: Snap release pipeline; mobile `package.json` and `yarn.lock`; remove the `file:` link from the POC branch before any part of it is proposed for main.
- How: after CHG-E3-1 merges, cut the Snap release (minor bump), then in mobile set `"@metamask/solana-wallet-snap": "^<released version>"`, run `yarn install`, and add a unit test in `services/solanaSnap.test.ts` or a constant asserting the minimum Snap version if the app can read it. Until then keep the flag off: with the released Snap a user who confirms a purchase gets a generated operation that can never be signed.
- Depends on: CHG-E3-1
- Verification: the defect was re-read in the code by a second pass after the audit.
- Audit: `audits/audit-E3-snap.md`
- Audit 2: S-01 (Audit 2 rules SNAP-005, SNAP-015 (Audit 2 I-07), SNAP-011, SNAP-012, SNAP-020 (Audit 2 I-08), SNAP-010, SNAP-023 (Audit 2 I-09)). Audit 2 acceptance: the version installed in Mobile really exposes the handlers needed; the existence of the branches does not prove their use in the app.
- Acceptance: the Snap version installed in Mobile exposes the handlers needed.

#### CHG-E3-3 Refuse Pack Partner presigned transactions on the unguarded client methods

- Status: To do
- Target: SNAP (all states; implement on main)
- Rules: SNAP-016
- Priority: P0 (security, small change)
- Current behaviour: `CRH:118-119` routes `signAndSendTransactionWithoutConfirmation` and `CRH:123-124` routes `signAndSendTransaction`. Both call `WalletService.signAndSendTransaction(account, transaction, scope, DEFAULT_METAMASK_ORIGIN, options)` (`CRH:183-189,215-221`), which signs through `Signer.partiallySignBase64String`; for a partially signed transaction the signer adds the account's signature without altering the content (`src/core/services/signer/Signer.ts:139-143` on main) and the service broadcasts it. No dialog, no amount, recipient, fee or simulation check. Input that triggers it: an `onClientRequest` with method `signAndSendTransactionWithoutConfirmation` and params `{ transaction: <any Pack Partner presigned wire>, account: { address }, scope }`.
- Required behaviour: "No parameter, mode, flag or alternative method lets a Collectibles purchase or buyback be signed without the guard." A transaction whose required signers include a configured Pack Partner signer must be refused by every client method except `signPackPartnerBuy` and `signPackPartnerBuyback`.
- Where to change: `CRH` (`#handleSignAndSendWithoutConfirmation`, `#handleSignAndSendTransaction`) or, better, one helper in `src/core/services/pack-partner/` exported for the handler, for example `assertNotPackPartnerTransaction(base64, scope)`.
- How: decode the input with `fromUnknownBase64StringToTransaction`; collect the required signer addresses (`Object.keys(transaction.signatures)`); if any of them is in the union of `PACK_PARTNER_NETWORK_CONFIGS[*].signers`, throw `InvalidParamsError('Pack Partner transactions must be signed with signPackPartnerBuy or signPackPartnerBuyback')`. Do not apply this to the keyring and dapp path (`onKeyringRequest`), where the user sees the confirmation dialog and where Collector Crypt's own website must keep working with the wallet. Tests: in `ClientRequestHandler.packPartner.test.ts`, one case per generic client method with a presigned fixture, asserting rejection and that `walletService.signAndSendTransaction` is not called; one case with an ordinary swap transaction asserting no regression.
- Depends on: nothing
- Verification: the defect was re-read in the code by a second pass after the audit.
- Audit: `audits/audit-E3-snap.md`
- Audit 2: S-02 (Audit 2 rules FEE-001, FEE-002, BUY-035 (Audit 2 BUY-04), FEE-013, FEE-011, FEE-015 (Audit 2 BUY-07), BUY-036, SEL-005 (Audit 2 BUY-14), BB-027, BB-034, BB-037 (Audit 2 CARD-02), BB-036, BB-038, BB-042, BB-043 (Audit 2 CARD-03))

#### CHG-N8 Run the Snap signing suites and add the cases of the new flows

- Status: To do
- Target: SNAP (after CHG-E3-1), with the STACK-5X step 5.2 callers
- Rules: FEE-001, FEE-002, BUY-035 (Audit 2 BUY-04), FEE-013, FEE-011, FEE-015 (Audit 2 BUY-07), BUY-036, SEL-005 (Audit 2 BUY-14), BB-027, BB-034, BB-037 (Audit 2 CARD-02), BB-036, BB-038, BB-042, BB-043 (Audit 2 CARD-03)
- Priority: P0 before real purchases and sales
- Current behaviour: the signer checks pre-signer, accounts, amounts, fees and simulated effects, then signs the same message; the branches add adapters and tests per standard. The code reads as favourable, but runtime was not validated and no suite was run by either audit. The ranking and the UI quantity cap do not have to move into the Snap.
- Required behaviour: the suites run after S-01 (CHG-E3-1) and cover the new cases: a batch of 20 orchestrated by Mobile, sponsoring without SOL, the swipe buyback, an account or network change, MetaMask Pay funding. The reviewed amount stays exact in USDC even when the initial asset is different. Audit 2 states that the Snap neither broadcasts nor recomputes a quote on these methods; check it against the code. Any token or recipient extension follows a reviewed contract, never a trust policy supplied by the caller.
- Where to change: `packages/solana-wallet-snap/src/core/services/pack-partner/*.test.ts`, `handlers/onClientRequest/ClientRequestHandler.packPartner.test.ts`; Mobile `services/solanaSnap.test.ts` and `PackPartnerProvider.test.ts` for the caller side.
- How: add one fixture per case; keep the existing standard suites; confirm sponsoring and "no fees" with the partner, not only from the presence of a fee payer.
- Depends on: CHG-E3-1, CHG-E3-3
- Acceptance: an amount different by one unit is rejected; a wrong mint, recipient or pre-signature is rejected; the message cannot change between validation and signature; fees above the cap are rejected; a wrong NFT or insufficient proceeds are rejected; a valid case of each standard is accepted; no fallback to an arbitrary signature; no log contains a key or a signed transaction.
- Audit 2: S-02

#### CHG-E3-4 Bind the operation memo in the Snap intent, and decide how pack and quantity are verified

- Status: To do
- Target: SNAP; STACK-5X (step 5.2), REST
- Rules: SNAP-018, SNAP-019, SNAP-001
- Priority: Decision first (memo binding itself is P0 once decided)
- Current behaviour: purchase context is `{ amount }` (`VAL:119`). The Snap requires exactly one memo with non-empty data and only user or partner signer accounts (`PPS:281-294`) but never looks at its content. Mobile compares the transaction memo with the API memo before the Snap call (`services/solanaTransaction.ts:9-33`), both taken from the same response. Pack code and quantity are not sent. Quantity is enforced only by mobile issuing one Snap call per prepared transaction (`PackPartnerProvider.ts:275-286,344-349`).
- Required behaviour: GAC-77 AC 12: the purchase is checked to match "pack, number of packs, amount", and the binding check is the one made at signing time.
- Where to change: `VAL` (`SignPackPartnerBuyRequestStruct`, `SignPackPartnerBuybackRequestStruct`), `PPS` (`Intent`, `validateMemoInstruction`), mobile `services/solanaSnap.ts` (`BuyParams`, `BuybackParams`) and `PackPartnerProvider.ts` (`#signPack`, `#startSale`).
- How: step 1, add a required `context.memo` (non-empty string of bounded length) and make the Snap require that the UTF-8 bytes of the single memo instruction equal it. This moves the existing mobile check inside the atomic guard and ties the signature to the operation key that mobile persists and later opens. Step 2, product and partner decision: the pack type cannot be proven on-chain unless Collector Crypt encodes it in the memo (ANA-003) or signs a structured memo; if the memo format becomes `<slug>:<packType>:<nonce>` or similar, add `context.packType` and have the Snap parse and compare it. Step 3, quantity: either keep one transaction per pack and document that the Snap's unit is one pack (then add `context.batch: { index, count }` only for audit logs), or, if the partner moves to a single transaction for the batch, add `context.quantity` and require `amount === unitAmount * quantity` with both sent. Tests: `PackPartnerSigner.buy.test.ts` (wrong memo rejected before simulation), `ClientRequestHandler.packPartner.test.ts` (missing memo rejected), mobile `solanaSnap.test.ts` and `PackPartnerProvider.test.ts`.
- Depends on: ANA-003 (memo format), decision 69 of chapter E (SNAP-019)
- Audit: `audits/audit-E3-snap.md`
- Audit 2: S-02 (Audit 2 rules FEE-001, FEE-002, BUY-035 (Audit 2 BUY-04), FEE-013, FEE-011, FEE-015 (Audit 2 BUY-07), BUY-036, SEL-005 (Audit 2 BUY-14), BB-027, BB-034, BB-037 (Audit 2 CARD-02), BB-036, BB-038, BB-042, BB-043 (Audit 2 CARD-03))

#### CHG-E3-6 Decide who keeps the rent of the closed card token account, and state it

- Status: To do
- Target: SNAP branch 4
- Rules: SNAP-011, SNAP-013
- Priority: Decision first
- Current behaviour: for `nft` and `pnft` the guard requires exactly one SPL Token `CloseAccount` with account 0 = the user's NFT token account, account 1 (lamport destination) = the partner, account 2 = the user as signer (`PPS` S4:536-553), requires it in the shape check (`:739`), and requires the source account to be gone after simulation (`:937-945`, `validateLegacyNftTokenAccount` `:268-271`). The user's own SOL account must be unchanged, so the rent deposit of the closed account (about 2,039,280 lamports for a 165 byte token account at current rent, roughly 0.002 SOL) goes to the partner.
- Required behaviour: SNAP-013 lists the only expected effects of a buyback as the transfer of the selected NFT and the receipt of the net proceeds.
- Where to change: `PPS` (close branch), `README.md` "Reviewed NFT formats and limits", catalogue rule SNAP-013.
- How: ask Collector Crypt whether the partner funded that account at delivery (then the refund to the partner is fair and the rule text should list it as an expected effect) or whether the lamports should return to the user (then require account 1 = user and adjust `validateSignerEffects` so the user's SOL may increase by exactly the closed account's lamports). Add the chosen behaviour to the Snap README and to the catalogue.
- Depends on: Collector Crypt answer
- Audit: `audits/audit-E3-snap.md`

#### CHG-E3-7 Pin or explicitly waive the card recipient for `nft` and `cnft-core`

- Status: To do
- Target: SNAP branches 2, 3, 4
- Rules: SNAP-004
- Priority: P1 (no user loss; consistency with the rule)
- Current behaviour: `STD/cnft-core.ts:107,134-142` accepts any new leaf owner that is not the user, the partner signer, the tree, the tree configuration, the collection or one of four programs. `STD/nft.ts` S4:64-67 accepts any recipient except the user. Comments say "The provider's presignature authenticates the inventory recipient".
- Required behaviour: recipient rules are part of the Snap's configuration.
- Where to change: `CONST` (`buyback.nft.recipients`, `buyback['cnft-core'].recipients`), `STD/nft.ts`, `STD/cnft-core.ts`, and their tests.
- How: either add per-network recipient allowlists as done for `core` (`CONST` S4:49-52) and `pnft` (`:56`), fed with the vault addresses observed in the historical fixtures, or record a decision in the README and in SNAP-004 that for these two standards the rule is "any address presigned by the trusted signer". Note the operational cost: a new vault needs a Snap release (already true for `core`).
- Depends on: list of inventory addresses from Collector Crypt
- Audit: `audits/audit-E3-snap.md`
- Audit 2: S-02 (Audit 2 rules FEE-001, FEE-002, BUY-035 (Audit 2 BUY-04), FEE-013, FEE-011, FEE-015 (Audit 2 BUY-07), BUY-036, SEL-005 (Audit 2 BUY-14), BB-027, BB-034, BB-037 (Audit 2 CARD-02), BB-036, BB-038, BB-042, BB-043 (Audit 2 CARD-03)). Audit 2: any extension of token or recipient follows a reviewed contract, never a trust policy supplied by the caller.

#### CHG-E3-8 Confirm and separate the devnet `cnft-core` collection

- Status: To do
- Target: SNAP branches 2, 3, 4
- Rules: SNAP-002, SNAP-004, SNAP-020
- Priority: P1
- Current behaviour: `CONST` S2:40 (mainnet) and S2:54 (devnet) both pin `CCryptUfeFSZ3Fgc9FLeKrhLVAP67FSqi1GuVoj9CRac`. The devnet tests that claim separation ("uses the configured devnet collection instead of a mainnet validator constant", `PackPartnerSigner.buyback.cnft-core.test.ts` S4:383-419) run against a mocked configuration, not the real constants. `constants.test.ts` S4:13-45 does pin the literal value for both networks, so the duplication is at least intentional in the test; what is missing is the confirmation that it is correct.
- Required behaviour: each network pins its own reviewed anchors.
- Where to change: `CONST`, `constants.test.ts`.
- How: confirm with Collector Crypt that the same collection keypair is deployed on both clusters (possible and legitimate). If yes, add a comment and a test asserting the two literal values; if no, replace the devnet value with the collection of the devnet fixture.
- Depends on: Collector Crypt answer
- Audit: `audits/audit-E3-snap.md`

---

## Replit prototype

These entries make the prototype a useful reference without carrying its simulations into the product (Audit 2 section 8). Paths are relative to the `gacha` folder unless they name `pages/`.

### Index

| Entry  | Status | Priority                                 | Change                                                         | Rules                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------ | ------ | ---------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CHG-N3 | To do  | P1 (design alignment; the prototype mus… | Prototype: update the purchase sheet and label the simulations | BUY-001, BUY-002 (Audit 2 BUY-01), BUY-015, AUTO-002, SKIP-013, FUND-011, ERR-001 (Audit 2 BUY-02), BUY-016, BUY-017, BUY-018, BUY-020, BUY-021, BUY-022 (Audit 2 BUY-03), FEE-001, FEE-002, BUY-035 (Audit 2 BUY-04), FUND-001, FUND-002, FUND-003, FUND-004, FUND-007, FUND-010 (Audit 2 BUY-05), FEE-004, FEE-005, FEE-006, FEE-007, FEE-008, FEE-009, FEE-010, FEE-011 (Audit 2 BUY-06), FEE-013, FEE-011, FEE-015 (Audit 2 BUY-07)… |
| CHG-N4 | To do  | P1 (business alignment)                  | Prototype: fix the rankings and reference values               | HOME-005, HOME-006, HOME-007, HOME-022, HOME-025 (Audit 2 PACK-04), FND-011, HOME-012, HOME-013 (Audit 2 PACK-05), HOME-009, HOME-010 (Audit 2 PACK-06), POP-004, POP-006, POP-008, POP-009, POP-010, POP-019, POP-020 (Audit 2 PACK-07), POP-016, POP-021, POP-025 (Audit 2 PACK-08), EPIC-004, EPIC-005 (Audit 2 EPIC-01)…                                                                                                             |
| CHG-N5 | To do  | P2                                       | Prototype: align countdown, gestures and card actions          | BB-004, BB-005, BB-006, BB-009, RPL-004 (Audit 2 CARD-01), CARD-023, CARD-024, CARD-025, CARD-026, CARD-029 (Audit 2 CARD-07), CARD-027, BB-014 (Audit 2 CARD-08), SPIN-002, SPIN-005, SPIN-007, SPIN-010, SPIN-013 (Audit 2 CARD-09), SPIN-007, SPIN-008 (Audit 2 CARD-10), SOC-031, SOC-042 (Audit 2 FEED-08)                                                                                                                          |

### Entries

#### CHG-N3 Prototype: update the purchase sheet and label the simulations

- Status: To do
- Target: Replit prototype, folder `/Users/edouard/Code/external/replit/20261201 - SUNSET-Gacha-North-Star/artifacts/figma-design/src/components/gacha/` (checkout `cb14160e`, local main `a46a47de`)
- Rules: BUY-001, BUY-002 (Audit 2 BUY-01), BUY-015, AUTO-002, SKIP-013, FUND-011, ERR-001 (Audit 2 BUY-02), BUY-016, BUY-017, BUY-018, BUY-020, BUY-021, BUY-022 (Audit 2 BUY-03), FEE-001, FEE-002, BUY-035 (Audit 2 BUY-04), FUND-001, FUND-002, FUND-003, FUND-004, FUND-007, FUND-010 (Audit 2 BUY-05), FEE-004, FEE-005, FEE-006, FEE-007, FEE-008, FEE-009, FEE-010, FEE-011 (Audit 2 BUY-06), FEE-013, FEE-011, FEE-015 (Audit 2 BUY-07), BUY-032, BUY-034, ERR-005 (Audit 2 BUY-08), BUY-031, FUND-013, FUND-007 (Audit 2 BUY-09), ERR-001, ERR-015 (Audit 2 BUY-10), BUY-038, ERR-008 (Audit 2 BUY-11), BUY-041, BUY-009 (Audit 2 BUY-12), AUTO-005, AUTO-003 (Audit 2 BUY-13)
- Priority: P1 (design alignment; the prototype must not reintroduce superseded rules)
- Current behaviour: the quick buy sheet keeps the old purchase controls and copy (Audit 2 evidence E13: `PackQuickBuySheet.tsx:291`); purchase pricing uses global buyback rates of 95 % and 85 %; `PackRevealOffer.tsx`, an older offer resume variant, is still called by `pages/GachaPage.tsx`, so two variants of the same flow exist.
- Required behaviour: cap 20; slider and chips 1 / 5 / 10 / Max, no plus and minus buttons; the latest GAC-77 copy; Price details; the MetaMask Pay selector and Add Funds shown and labelled as simulated in the prototype; per-pack rates sourced in the fixtures instead of global 95 / 85 rates; no fake zero fees for a payment other than USDC; one offer resume path.
- Where to change: `PackQuickBuySheet.tsx`, `packPurchasePricing.ts`, `PackRevealOffer.tsx`, the calls in `pages/GachaPage.tsx` and `pages/HomeFeed.tsx` (pages folder outside `gacha/`).
- How: apply the Mobile target of CHG-C1-20, CHG-C1-8, CHG-C1-9 and CHG-C2-17 to the prototype; mark every simulation (funding, quote, collection mutation) in the UI or the code as a simulation; replace `PackRevealOffer` usage by the current flow.
- Depends on: CHG-C1-20 (sheet target), CHG-C1-7 (funding, Later in Mobile)
- Acceptance: English copy with no return to "Max(n)"; 20 accepted and 21 refused at the bounds; a coherent quote outside USDC; resume and new purchase aligned; a local collection mutation is never presented as on-chain proof.
- Audit 2: R-01 (Audit 2 rule family BUY)

#### CHG-N4 Prototype: fix the rankings and reference values

- Status: To do
- Target: Replit prototype, folder `/Users/edouard/Code/external/replit/20261201 - SUNSET-Gacha-North-Star/artifacts/figma-design/src/components/gacha/`
- Rules: HOME-005, HOME-006, HOME-007, HOME-022, HOME-025 (Audit 2 PACK-04), FND-011, HOME-012, HOME-013 (Audit 2 PACK-05), HOME-009, HOME-010 (Audit 2 PACK-06), POP-004, POP-006, POP-008, POP-009, POP-010, POP-019, POP-020 (Audit 2 PACK-07), POP-016, POP-021, POP-025 (Audit 2 PACK-08), EPIC-004, EPIC-005 (Audit 2 EPIC-01), EPIC-005 (Audit 2 EPIC-02), EPIC-006 (Audit 2 EPIC-07), HITS-004, HITS-005 (Audit 2 FEED-06)
- Priority: P1 (business alignment)
- Current behaviour: the Home selection applies an editorial order and a quota per category; purchases, openings and volume are not distinguished in the data; the Epic formula and Top card follow older rules; Social v1 elements and one undifferentiated Greatest Hits remain.
- Required behaviour: no editorial order or category quota when the screen represents the top 10 of purchases over 7 days; purchases, openings and volume distinguished in the data; Top card = maximum Insured Value of the real pool, expected value = the partner's; Epic formula with `ceil(1/p)` and unknown odds handled; Social v1 removed; the two Greatest Hits phases named. A design exploration mode, if kept, is clearly separated from the validated product example.
- Where to change: `homePackSelection.ts`, `packDecisionStats.ts`, `packDiscoveryModel.ts`, the Epic and Popular components, the fixtures.
- How: mirror CHG-A1-23, CHG-E1-19, CHG-A1-24, CHG-A2-7 and CHG-B18 in the prototype.
- Depends on: CHG-A1-23 (definition of "most sold")
- Acceptance: changing the purchases reorders Home without changing the openings; every eligible pack can enter the top 10; p = 2.75 % gives E = 37; Top card never comes from a rarity band bound.
- Audit 2: R-02 (Audit 2 rule families PACK, EPIC, FEED)

#### CHG-N5 Prototype: align countdown, gestures and card actions

- Status: To do
- Target: Replit prototype, folder `/Users/edouard/Code/external/replit/20261201 - SUNSET-Gacha-North-Star/artifacts/figma-design/src/components/gacha/`
- Rules: BB-004, BB-005, BB-006, BB-009, RPL-004 (Audit 2 CARD-01), CARD-023, CARD-024, CARD-025, CARD-026, CARD-029 (Audit 2 CARD-07), CARD-027, BB-014 (Audit 2 CARD-08), SPIN-002, SPIN-005, SPIN-007, SPIN-010, SPIN-013 (Audit 2 CARD-09), SPIN-007, SPIN-008 (Audit 2 CARD-10), SOC-031, SOC-042 (Audit 2 FEED-08)
- Priority: P2
- Current behaviour: the countdown does not switch to minutes under one hour; `useSlabZoom.ts` keeps the zoom after release (pinch and the rarity phase do exist in the current local Replit); the card actions do not follow the GAC-92 matrix and the visitor view is not strict; Share is active.
- Required behaviour: minutes under one hour; zoom reset on release if GAC-91 is kept; the GAC-92 primary action matrix and a strict visitor; Share inert in Core; keep, back and return after a sale as in Mobile; keep the year, grade, rarity sequence already present and the record-based aggregates; label transfer, redeem, marketplace, leaderboard and onboarding as proposals where Jira is incomplete.
- Where to change: `buybackCountdown.ts`, `useSlabZoom.ts`, `CardDetailPage.tsx`, `cardDetail/CardActionSheet.tsx`, `PackOpeningReveal.tsx`, `PackBatchSummary.tsx`.
- How: mirror CHG-D2-4, CHG-D2-20, CHG-D2-15, CHG-C2-2 and CHG-C2-4 in the prototype.
- Depends on: Audit 2 decisions D-07 (gesture and animation details) and D-08 (content of short tickets) for the remaining details
- Acceptance: replay never changes the offer; expiry is exact; a received card has no Replay; a visitor has no owner action; an incomplete batch shows no invented card or gain.
- Audit 2: R-03 (Audit 2 rule families CARD, COLL, REV)

---

## Cross-cutting validation

### Validation matrix (Audit 2 X-02)

These are checks to run, not results already obtained. Neither audit ran a test suite.

| Level                   | Scenarios and evidence expected                                                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Static                  | Imports and exports (M-01), contract types, targeted lint, production fixtures removed.                                                                      |
| Business unit           | Price and currency bounds, unknown values, Epic `ceil`, purchases versus openings ranking, primary action matrix, 72 hours, monetary units.                  |
| API and client contract | Real payloads, nulls and qualified IDs, batch last-opened, count = 20, errors and abort, route migration.                                                    |
| Data integration        | Gift, fiat rail, buyback, transfer, repeated events, more than 500 holdings, repeated addresses, equal dates and pagination.                                 |
| Transaction             | Double tap, partial success, timeout before and after broadcast, restart, account or network change, zero SOL; signature only after the intent is confirmed. |
| Mobile view             | Four tabs without swipe, origin and onboarding, offline, skeleton, error and empty, sale swipe, batch skip, keep and back, visitor.                          |
| Gestures and visual     | Wheel not automatic, slash, sequence, pinch and reset, reduced motion, lists stable under the finger. On a device or simulator.                              |
| Release                 | Flags, future actions hidden, mocks limited to the allowed phase, asset fallbacks, no partner key in the bundle or the logs.                                 |

### Index

| Entry  | Status      | Priority                                | Change                                                             | Rules                         |
| ------ | ----------- | --------------------------------------- | ------------------------------------------------------------------ | ----------------------------- |
| CHG-N7 | To do       | P1 (P0 for the transaction rows before… | Run the final validation matrix before declaring an entry done     | the rules cited by each entry |
| CHG-N6 | Partly done | P0 (organisation)                       | Refresh the references and move each fix to its lowest stack layer | none (organisation)           |

### Entries

#### CHG-N7 Run the final validation matrix before declaring an entry done

- Status: To do
- Target: every repository (Mobile, API, Snap)
- Rules: the rules cited by each entry
- Priority: P1 (P0 for the transaction rows before real purchases and sales)
- Current behaviour: no test suite was run by Audit 2; Audit 1 was a static reading too. The progress of 2026-12-02 ran the Mobile and API suites listed in "Progress", not the scenarios below.
- Required behaviour: an entry is done when the code and its consumers respect the cited rules, the relevant scenarios of the matrix above are verified, and the open decisions are resolved or turned into explicitly deferred behaviour. Add the evidence to the review. A test that repeats a mock does not establish backend conformity. No uncertain operation may be erased to make a scenario pass.
- Where to change: test files of each repository.
- How: for Mobile tests start with the `mms-mobile-testing` skill, as AGENTS.md requires; Yarn tooling for MetaMask repositories; API services and database through the project's Docker setup; no mainnet transaction is needed.
- Depends on: the entries being validated
- Acceptance: the matrix above, row by row.
- Audit 2: X-02

#### CHG-N6 Refresh the references and move each fix to its lowest stack layer

- Status: Partly done (2026-12-02: step 5.9 created as local branch 0xEdouardEth/collectibles-5.9-engine-activation, not pushed; the stack-level changes of 2026-12-02 are still committed in `754be581791` in collectibles-rest; references not refreshed)
- Target: MetaMask Mobile branches (stack 5.1 to 5.9, collectibles-rest), API working tree, Snap branches, Replit
- Rules: none (organisation)
- Priority: P0 (organisation)
- Current behaviour: the Mobile references form one linear stack, all descending from the local main `f7e3c5e2b2d`; the functional "rest" is the delta 5.8..rest (about 336 files from main to rest); counting the nine references as nine disjoint features would count the same changes several times. The local stack sits 56 commits behind origin/main (`9433cfa9f88` on 2026-12-02); the remote 5.1 (PR 41012) received a merge of main. The fixes of 2026-12-02 that belong to stack steps (cap and buyback expiry in 5.1, contract and mock in 5.5 and 5.6) are uncommitted in collectibles-rest. The API working tree has uncommitted worker changes (`compose.history.yml`, `docs/guides/history-seed.md`, `package.json`, `scripts/check-history-network.cjs`, `src/workers/history/main.ts`, `yarn.lock`, untracked `src/workers/history/http-dispatcher.ts`) plus the uncommitted changes of 2026-12-02. Five Mobile suites do not load locally (missing modules).
- Required behaviour: before execution, re-read this document and the rules, check git status and SHAs, refresh the references with the usual workflow and work from an isolated base; apply each data change at the lowest layer concerned (see the layer table at the start of the 5.x section) so that the stack carries no duplicates; keep the API worker changes intact; do not merge collectibles-rest as a mere extra data layer: it also carries another UI and navigation than main.
- Where to change: MetaMask Mobile branches; API and Snap branches; the module documents.
- How: push 0xEdouardEth/collectibles-5.9-engine-activation and open its pull request (it replaces PR 40984); rebase the stack on origin/main and collectibles-rest on 5.9; move the committed in `754be581791` stack-level changes into their 5.x steps; run `yarn install` so the five suites load; after the corrections update `docs/collectibles/data-sources.md`, `pack-partner-business-rules.md`, the README and AGENTS of the module where they contradict the target (CHG-E2-22, CHG-C1-27). No Jira status changes automatically; GAC-46 belongs to the release process.
- Depends on: nothing
- Acceptance: each stack step contains only the changes of its layer; collectibles-rest equals the stack plus the UI delta; all suites load locally; the documents no longer contradict the code.
- Audit 2: X-01

---

## Decisions to take first

The entries below waited for a product, Legal or architecture decision. The Status column shows which ones the decisions of 2026-12-02 settled. The question is in each entry under "Depends on".

| Entry     | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Target                    | Decision needed before                                                                                | Rules                                                        |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| CHG-A1-5  | Withdrawn (decision 7 of 2026-12-02: Legal validated "Epic vs Odds"; no neutral fallback is needed; the full design is CHG-A1-6)                                                                                                                                                                                                                                                                                                                                                                                                          | MAIN                      | Decide and apply the Legal fallback for the Epic section                                              | EPIC-022, EPIC-001, EPIC-009, EPIC-010, EPIC-012, EPIC-013,… |
| CHG-A1-6  | To do (unblocked by decision 7 of 2026-12-02: Legal validated the full design; colour tokens still come from Design)                                                                                                                                                                                                                                                                                                                                                                                                                      | MAIN                      | Implement the gauge colour and flame bands once Legal validates                                       | EPIC-012, EPIC-013, EPIC-015, EPIC-016                       |
| CHG-A1-18 | Withdrawn (decision 7 of 2026-12-02: Legal validated "Epic vs Odds", wording and colours, so nothing has to be neutralised)                                                                                                                                                                                                                                                                                                                                                                                                               | REST                      | Neutralise the Epic sort wording and colours pending Legal                                            | FND-040, FND-042                                             |
| CHG-A1-22 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | REST                      | Decide the rarity colours and apply one palette                                                       | FND-016, FND-017                                             |
| CHG-A1-23 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | API                       | Define "most sold" and expose it                                                                      | HOME-006, POP-004, HOME-030, FND-011                         |
| CHG-A1-26 | To do (decision 1 of 2026-12-02: no approved list; every pack of a public machine unless the machine is blocked, blocklist in code or in the database through a migration for now, LaunchDarkly later; record the decision under FND-029 and write the removal runbook)                                                                                                                                                                                                                                                                   | API                       | Decide whether eligibility is an approved list, and document the removal procedure                    | FND-028, FND-029, FND-031, FND-038, HOME-008                 |
| CHG-A2-4  | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | API, STACK-5X             | Decide how an unassigned pack is listed, then align API and client                                    | PACK-030 (PACK-005, PACK-012)                                |
| CHG-A2-5  | To do (decision 7 of 2026-12-02 lifted the Legal hold)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | API, STACK-5X             | Keep packs without Epic data at the end of the Epic sort and base the ratio on the rounded-up average | PACK-048, PACK-057 (EPIC-004, EPIC-005)                      |
| CHG-A2-10 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | API, STACK-5X, REST       | Represent an unavailable pack instead of dropping it                                                  | PDET-032, PDET-023 (FND-035, PACK-004)                       |
| CHG-A2-15 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | MAIN                      | Remove the rotating social line from pack detail                                                      | PDET-012 (FND-049)                                           |
| CHG-A2-25 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | REST                      | Use one empty and error placeholder on the Packs screen                                               | PACK-026, PACK-055                                           |
| CHG-A2-32 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | REST                      | Remove the social footer from REST pack detail                                                        | PDET-012 (FND-049)                                           |
| CHG-B12   | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | MAIN                      | Decide the pack detail activity line before it ships                                                  | SOC-010, SOC-001                                             |
| CHG-B16   | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | MAIN                      | Define the analytics events of the two rows                                                           | LIVE-030, HITS-018                                           |
| CHG-B17   | Later (decision 4 of 2026-12-02: the recent pulls feed goes through the MetaMask relay; waits for the relay deployment)                                                                                                                                                                                                                                                                                                                                                                                                                   | STACK-5X                  | Decide how Mobile reaches the recent pulls feed: the partner host or the API relay                    | LIVE-028                                                     |
| CHG-B20   | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | API                       | Decide the eligibility of "Greatest hits" and make the API serve it                                   | HITS-004, HITS-005, HITS-017                                 |
| CHG-B24   | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | API                       | Decide which money data of other wallets the API returns                                              | SOC-031, SOC-030                                             |
| CHG-B25   | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | API                       | Align the leaderboard contract between the API, the Social client and the screens                     | LEAD-002, LEAD-004, LEAD-011, LEAD-013, LEAD-014, LEAD-017,… |
| CHG-B30   | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | API                       | Review the species resolver against the list of variants and forms                                    | DEX-011, DEX-012                                             |
| CHG-B31   | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | API                       | Let the Social service read what the boundary says it reads, or correct the boundary                  | SOC-004, LEAD-012                                            |
| CHG-B32   | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | REST                      | Decide the "opened" line, then use the last-opening read or remove the line                           | SOC-013, SOC-014, SOC-015, SOC-016, SOC-017, SOC-018         |
| CHG-B33   | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | REST                      | Align the unified search after the decision                                                           | SRCH-002, SRCH-004, SRCH-005, SRCH-007, SRCH-009             |
| CHG-B35   | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | API                       | Add the profile statistics that the Social profile rules need                                         | SOC-021, SOC-026                                             |
| CHG-B37   | Later (Social is out of v1; to do when MetaMask Social ships)                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | REST                      | Host the collector profile and the feed in MetaMask Social when Social ships                          | SOC-019, SOC-020, SOC-022 to SOC-026, SOC-029, SOC-032, SOC… |
| CHG-C1-7  | Later (decision 6 of 2026-12-02: "Add Funds" through MetaMask Pay; MetaMask Pay support for this flow is not released, and an earlier investigation found it unable to deliver USDC on Solana, epic CONF-1882)                                                                                                                                                                                                                                                                                                                            | MAIN                      | Show "Add Funds" on insufficient balance and decide the funding path                                  | FUND-007, FUND-008, FUND-009, FUND-010, FUND-011, FUND-012   |
| CHG-C1-22 | To do (decision 1 of 2026-12-02: a blocked pack must be refused on purchase)                                                                                                                                                                                                                                                                                                                                                                                                                                                              | API                       | Enforce pack eligibility on the relay purchase operations                                             | BUY-009, BUY-010, ERR-016                                    |
| CHG-C1-23 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | MAIN                      | Decide and apply one money format                                                                     | FEE-019, BUY-014, FUND-003, FUND-016                         |
| CHG-C1-25 | To do (decision 3 of 2026-12-02: paid unopened packs are indexed by the API; openable in Mobile while younger than 2 hours; after that a "refund on its way" state until the Collector Crypt refund, eligible from 2 h 10, hourly run, to the paying token account)                                                                                                                                                                                                                                                                       | REST                      | Decide what happens to paid packs that were not revealed, then align retention                        | ERR-018, ERR-008                                             |
| CHG-C1-28 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | MAIN                      | Add analytics events and partner attribution to the purchase flow                                     | BUY-045                                                      |
| CHG-C2-11 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | REST, STACK-5X            | Hide opened but unrevealed cards from the Collection and the balances                                 | SEL-018, REV-008, RES-015                                    |
| CHG-C2-22 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | STACK-5X, API             | Expose the origin of a card and the metadata a replay needs                                           | RPL-002, RPL-003, RPL-005, REV-005                           |
| CHG-D1-4  | To do (decision 7 of 2026-12-02: the Insured Value counts in the Home total and the daily change; the baseline method of the daily change in the presence of purchases, transfers and sales is still to define)                                                                                                                                                                                                                                                                                                                           | REST, MAIN                | Decide how Collectibles enters the daily change, then implement it                                    | PORT-012, PORT-011                                           |
| CHG-D1-22 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | API, STACK-5X, REST       | Make the order of the wallet history explicit                                                         | HIST-005, HIST-006                                           |
| CHG-D1-24 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | API                       | Decide whether the history must know transferred and redeemed pulls                                   | HIST-009                                                     |
| CHG-D1-25 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | API, STACK-5X             | Decide the source of the collection value history                                                     | VAL-009 to VAL-012                                           |
| CHG-D1-27 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | REST                      | Settle the content of a history row on the POC                                                        | HIST-004, HIST-007, HIST-008, HIST-010, HIST-011             |
| CHG-D1-30 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | STACK-5X                  | Confirm whether non-card collectibles of the partner inventory must be excluded                       | PORT-005, COLL-013                                           |
| CHG-D1-31 | Later (decision 4 of 2026-12-02: the owned-cards read goes through the MetaMask relay; waits for the relay deployment)                                                                                                                                                                                                                                                                                                                                                                                                                    | STACK-5X, API             | Decide the transport of the owned-cards read: partner direct or MetaMask relay                        | COLL-033                                                     |
| CHG-D2-3  | Done (2026-12-02, collectibles-rest, commit 754be581791: PackPartner `buybackExpiresAt` is parsed in stack step 5.1 and carried as `expiresAt` on the offer; decision 2 of 2026-12-02. The parsing belongs to step 5.1 and must move there)                                                                                                                                                                                                                                                                                               | STACK-5X, REST, API       | Take the buyback window from one authoritative source                                                 | BB-009, BB-010, BB-011, BB-014, BB-016, BB-021, BB-025, CAR… |
| CHG-D2-21 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | REST                      | Redeem and Marketplace hand-offs, and the Marketplace label                                           | RDM-001, RDM-003, RDM-006, MKT-001, MKT-003, MKT-004         |
| CHG-D2-23 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | API, STACK-5X             | Extend the card status model (transferred, redeemed, pending)                                         | SOLD-001, SOLD-002, SOLD-003, SOLD-005, XFER-009, XFER-012,… |
| CHG-D2-24 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | API, SNAP, REST           | Transfer to another Solana wallet has no operation anywhere                                           | XFER-001 to XFER-014, CARD-026                               |
| CHG-E1-5  | Later (the MetaMask relay is not deployed; decision 4 of 2026-12-02: always through the relay, direct partner calls tolerated only until the API is deployed)                                                                                                                                                                                                                                                                                                                                                                             | STACK-5X, REST, MAIN      | Route the mobile Pack Partner client through the authenticated relay                                  | RELAY-001, RELAY-018, RELAY-019, RELAY-021, ADR-002          |
| CHG-E1-7  | Done (2026-12-02, collectibles-rest, commit 754be581791 for the Mobile constant `MAX_MULTIPACK_COUNT = 20` in client, provider and POC sheet, `mockMaxPackQuantity` follows it, presets 1, 5, 10; API, uncommitted, for the relay schema `count` 1 to 20; the Mobile constant belongs to stack step 5.1 and must move there). Not done: the separation between the purchase cap and the bulk-sale cap that Audit 2 asks for (`sellCards` still reuses the same constant, so the bulk-sale cap rose to 20 as a side effect; see CHG-C2-16) | API, STACK-5X, REST, MAIN | Settle the multi-pack limit: 5 in code, 20 in Jira                                                    | API-088, RELAY-014, BUY rules on quantity (GAC-77 comment o… |
| CHG-E1-10 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | API                       | Decide and implement the shape of the since-last-Epic count                                           | API-027, API-086, DATA-011, DATA-012                         |
| CHG-E1-11 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | API                       | Allow an all-time window on Greatest hits if the decision requires it                                 | API-018                                                      |
| CHG-E1-13 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | API                       | Decide how a gift counts in spend                                                                     | API-036, API-040                                             |
| CHG-E1-15 | To do (decision 1 of 2026-12-02 chose option (b) with a blocklist; a blocked pack must also be refused on purchase)                                                                                                                                                                                                                                                                                                                                                                                                                       | API                       | Decide the eligibility policy and make a machine removable in time, on lists and on purchase          | API-007, API-008, API-009, RELAY-004                         |
| CHG-E1-18 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | API                       | Decide whether Social may read the address leaderboard                                                | API-004, API-061                                             |
| CHG-E1-19 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | API                       | Add a count of packs purchased if "popular" means packs sold                                          | API-010, API-013                                             |
| CHG-E2-3  | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | MAIN, STACK-5X            | Define and enforce the conditions for turning the flag on in production                               | FLAG-007, FLAG-009, FLAG-010, DATA-002, PROV-010             |
| CHG-E2-4  | Later (decision 4 of 2026-12-02 settled the choice: always the MetaMask relay; implementation waits for the relay deployment, then follow the "If relay" branch of How)                                                                                                                                                                                                                                                                                                                                                                   | MAIN, STACK-5X            | Provide the production partner transport: hosts, authentication, direct or relay                      | PROV-023, ADR-002, PROV-005                                  |
| CHG-E2-6  | To do (decision 3 of 2026-12-02: a submitted purchase that never landed needs an end state)                                                                                                                                                                                                                                                                                                                                                                                                                                               | STACK-5X, REST            | Give a never-landed submitted purchase a final state                                                  | PROV-013, PROV-015, PROV-018, PROV-024                       |
| CHG-E2-7  | Done (2026-12-02, collectibles-rest, commit 754be581791 for the Mobile constant `MAX_MULTIPACK_COUNT = 20` in client, provider and POC sheet, `mockMaxPackQuantity` follows it, presets 1, 5, 10; API, uncommitted, for the relay schema `count` 1 to 20; the Mobile constant belongs to stack step 5.1 and must move there). Not done: the separation between the purchase cap and the bulk-sale cap that Audit 2 asks for (`sellCards` still reuses the same constant, so the bulk-sale cap rose to 20 as a side effect; see CHG-C2-16) | STACK-5X, MAIN            | Align the maximum number of packs per purchase                                                        | PROV-022 (validation), API-088 (owned by another auditor, c… |
| CHG-E2-15 | Withdrawn (decision 1 of 2026-12-02: the API catalogue owns eligibility and Mobile must not list packs from the partner directly, so Core depends on the Collectibles API; what remains, recording that dependency in ADR-006 and ADR-027, is carried by CHG-E1-16)                                                                                                                                                                                                                                                                       | REST                      | Make the Core pack lists independent of the Collectibles API                                          | ADR-006, ADR-027, DATA-006                                   |
| CHG-E2-19 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | API, MAIN                 | Define how a category gets its icon                                                                   | ASSET-007                                                    |
| CHG-E2-20 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | MAIN, REST                | Add the Collectibles analytics events once they are defined                                           | ANA-001, ANA-002                                             |
| CHG-E2-21 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | STACK-5X, REST            | Complete the provider error taxonomy for the states the tickets name                                  | PROV-022, PROV-009                                           |
| CHG-E2-23 | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | STACK-5X, REST            | Decide whether the controller must route between providers                                            | PROV-002, PROV-003                                           |
| CHG-E3-4  | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | SNAP, STACK-5X, REST      | Bind the operation memo in the Snap intent, and decide how pack and quantity are verified             | SNAP-018, SNAP-019, SNAP-001                                 |
| CHG-E3-5  | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | STACK-5X, REST, SNAP      | Send the user-confirmed buyback amount to the Snap, not only the partner's echoed amount              | SNAP-012, BB-034                                             |
| CHG-E3-6  | To do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | SNAP                      | Decide who keeps the rent of the closed card token account, and state it                              | SNAP-011, SNAP-013                                           |
| CHG-E3-9  | Done (2026-12-02, collectibles-rest, commit 754be581791 for the Mobile constant `MAX_MULTIPACK_COUNT = 20` in client, provider and POC sheet, `mockMaxPackQuantity` follows it, presets 1, 5, 10; API, uncommitted, for the relay schema `count` 1 to 20; the Mobile constant belongs to stack step 5.1 and must move there). Not done: the separation between the purchase cap and the bulk-sale cap that Audit 2 asks for (`sellCards` still reuses the same constant, so the bulk-sale cap rose to 20 as a side effect; see CHG-C2-16) | STACK-5X, REST, API       | Align the multi-pack limit across mobile, relay and specification                                     | SNAP-019 (and the BUY rules that own the limit)              |

### Audit 2 open decisions (D-01 to D-10), merged

Audit 2 listed ten open decisions. They are explicit dependencies; asking for them must not block independent corrections.

| Audit 2 decision | Question                                                                                                                                 | Status after 2026-12-02                                                                               | Entries                                                        |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| D-01             | Legal validation of Epic vs Odds: score, flames, sort and independence messages                                                          | Settled by decision 7 (validated)                                                                     | CHG-A1-6, CHG-A2-24, CHG-A2-5                                  |
| D-02             | Insured Value in the balance and the daily change; historical method of the daily change with purchases, transfers and sales             | Inclusion settled by decision 7; the method of the daily change is open                               | CHG-D1-4, CHG-D1-1                                             |
| D-03             | Real MetaMask Pay capability to deliver USDC on Solana, quote, resume and sponsoring                                                     | Target set by decision 6; capability unproven, Later                                                  | CHG-C1-7                                                       |
| D-04             | 72 hour offer fixed at opening; effect of a transfer and eligible ownership                                                              | "Fixed at opening" set by decision 2, to confirm with Collector Crypt; the received-card case is open | CHG-D2-3, CHG-D2-15, CHG-D2-23                                 |
| D-05             | Currency of Market value on the reveal and the card page (pack in USD and collection in user fiat are defined)                           | Open                                                                                                  | CHG-C2-3, CHG-D2-12                                            |
| D-06             | Default window of Advanced Greatest Hits; behaviour on a withdrawn catalogue for public history                                          | Open                                                                                                  | CHG-B18, CHG-B20, CHG-E1-11                                    |
| D-07             | See more durations, slash hint, animation details, zoom limit, final errors and partial states                                           | Open (design)                                                                                         | CHG-A2-34, CHG-C2-13, CHG-D2-20                                |
| D-08             | Content and criteria of History, value history, Explore, leaderboard UI, onboarding, Turbo, batch summary, redeem, transfer, marketplace | Open (short or empty tickets)                                                                         | CHG-D1-27, CHG-D1-25, CHG-B27, CHG-C2-15, CHG-D2-21, CHG-D2-24 |
| D-09             | Normalisation of HTTP contracts between Jira paths and implemented paths; qualified batch card IDs                                       | Paths settled (API repository is the source of truth); qualified batch IDs open                       | CHG-E1-1, CHG-E1-9, CHG-N1                                     |
| D-10             | Age, regions, partner disclaimer and an eventual "Provably fair" link                                                                    | Open (Legal)                                                                                          | CHG-C1-10, CHG-A1-21                                           |

---

## Where to find the rest

| Need                                                                                   | Where                                                                                                                                                                  |
| -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The verdict of each rule on each target, with file references                          | `audits/`, section "Rule by rule" of each file                                                                                                                         |
| Features that do not exist yet on a target, by Jira ticket and sprint                  | `audits/`, section "Not built yet"                                                                                                                                     |
| Which hook, endpoint or partner operation replaces each mock of main                   | `audits/`, section "Mock to real data mapping" (most complete in `audit-E2-provider-data-flag.md`)                                                                     |
| Business rules that the code implements and that neither Jira nor the prototype states | `RULES.md` (promoted ones carry `Spec status: Agreed (code)`); the others are listed in section "Rules found in code but absent from the catalogue" of each audit file |
| What each audit could not verify                                                       | last section of each audit file                                                                                                                                        |

---

## Limits of the audits

- Audit 2: static audit of 2026-12-01; no test suite was run; no application, Git or Jira change was made. The plan describes work to do, not corrections already implemented or tested. Local references only, no check of remote SHAs or of the live state of the pull requests. The delta main to rest touches about 336 files; Audit 2 targeted boundaries and business flows, not every line of generated code. The API conclusions describe the local code with its uncommitted worker changes. The Social repository was not in scope. Findings marked "to validate" are risks, not reproduced runtime bugs.
- Merge: the statuses reflect the "Progress" of 2026-12-02. Most "Done" items are uncommitted in `collectibles-rest` or the API working tree, and some suites do not load locally; a Done status means the change exists and its local tests pass, not that it is merged. PR 41019 and PR 41047 were merged after the audits: entries that read those branches must be re-read against origin/main `9433cfa9f88`.

- Audit 1: static reading only: no build, no test suite and no device run. Behaviour that depends on runtime (gestures, screen reader, animations, the live partner API) is marked as not verified in the audits.
- The partner's real responses were not observed: maximum batch size, whether rarity is always present, card fields, opening deadline and fee sponsorship are unknown.
- Error and empty-state copy that Jira defers to the "state review" page could not be compared, because that page and the ticket attachments were not readable.
- The audits ran on main at `9cd86d64fc3`, the proof of concept at `5079a98e661`, the Snap at `dc9bb736` (main) and `2ce555f0` (branch 4), and the API working tree of 2026-12-01 with its uncommitted changes.

## 2026-12-03 — Consolidate Mobile API ownership

Implemented locally on REST: one `CollectiblesApiClient` contract for reads and
commands, one `CollectiblesApiDataService` cache, plus the independent Social pair.
`PackPartnerProvider` retains transient signing/open/reveal orchestration and uses
the client directly for commands. Removed the obsolete partner DataService,
commands-client facade and unused catalogue hook. Queries, Engine registration,
reset and test harnesses use the unified service. Existing complete API-shaped
collection snapshots remain readable; reset clears both storage namespaces.
Business rules and Snap signing guards are unchanged. Historical audit paths above
identify the earlier implementation, not the current ownership map.

The follow-up cleanup moves card/inventory/opening hooks and shared concurrency
helpers out of the partner folder. Removed unused card-stat reads, legacy catalogue
hooks/screens and local Epic ranking calculations. Active catalogue rankings and
collection totals come from the API. Inventory/feed requests forward canonical
`packType` and `limit`; no partner prefix is inferred. Buyback offers remain separate
reads because the wallet collection response does not include current offers.
