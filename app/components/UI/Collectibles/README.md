# Collectibles

Start with the [source index and ADR status](../../../../docs/collectibles/README.md), [module ownership](../../../../docs/collectibles/architecture.md) and [PackPartner business rules](../../../../docs/collectibles/pack-partner-business-rules.md). Replit remains the reference for presentation and authored animations. This README covers the implementation's screens and local operation; contract status lives in [data sources](../../../../docs/collectibles/data-sources.md).

First-party Collectibles and Social responses are trusted; see the [response and session policy](../../../../docs/collectibles/data-sources.md#trusted-api-responses).

The mock clients support the [indexed catalogue and Social contracts](services/data-services/README.md). Their Devnet capture includes the three machines with matching [pack artwork](mocks/artwork.ts). Provider command hooks expose purchase and sale results to their callers. Pack Partner reads, indexed aggregates and Social commands have separate cache and recovery policies.

## Naming convention

The feature is **Collectibles**, always plural. Use `Collectibles` for class,
component and type prefixes (`CollectiblesController`, `CollectiblesApiDataService`),
`collectibles` for functions, paths, query keys and feature-owned identifiers,
and `COLLECTIBLES` for constants, routes and environment-variable prefixes
(`MM_COLLECTIBLES_*`). The remote feature flag is `collectiblesEnabled`.
Apply this convention to controllers, services, clients, hooks, tests, translations
and documentation. Do not introduce singular feature aliases.

Existing platform NFT terminology and external package, provider or design-source
contracts retain their original names; a module rename must not alter those APIs.
This is a coordinated rename of an unreleased module, not a second controller or
compatibility layer.

## PR stack

The module initialization (#41012), API client (#41167), data service (#41229)
and execution provider (#41281) are on `main`. The remaining stack starts with 6.4 on `main`;
each following branch contains one commit based on its predecessor:

| Order | Branch suffix                            | Scope                                                         |
| ----- | ---------------------------------------- | ------------------------------------------------------------- |
| 6.4   | `collectibles-6.4-controller`            | Workflow actions, current-session state and Engine activation |
| 6.5   | `collectibles-6.5-hooks`                 | Endpoint query hooks, provider command hooks and USDC balance |
| 6.6   | `collectibles-6.6-engine-lifecycle`      | Wallet reset, cache cleanup and Engine destruction            |
| 7.1   | `collectibles-7.1-epic-interval-history` | Epic interval history endpoint, cache and query hook          |
| Rest  | `collectibles-rest`                      | Social implementation, presentation and remaining integration |

Every branch has the `0xEdouardEth/` prefix. PR descriptions are stored in commit
bodies. Tests ship with their owning block. The existing Social Engine
registration remains in place; Social implementation is deferred to `rest`.
Module registration stays with each module. Engine reset/destruction and their
tests are reviewed separately in `collectibles-6.6-engine-lifecycle`.
Legacy deletions accompany the replacement that makes them obsolete and can make
the total diff larger than the new code being reviewed.

When a lower branch merges, rebase descendants successively on `main` and retain
only each branch's own change. Compare PRs against their immediate parent, not
against `main`. `rest` must sit above the latest extracted branch and contain only unextracted work. Never
replay the original POC commit above the extracted blocks.

## Presentation boundary

The Pack Partner PR contains the client, DataService, provider, controller actions,
registration and provider read/operation hooks. UI feedback stays in the remainder:
`hooks/useSellCollectiblesCard` calls the controller and presents its result; `utils/toasts`
uses the existing MetaMask Design System `toast()` and app-root `ToasterOverlay`.
It owns no renderer, context or toast queue. Toast display failure must not change
a completed sale result. Localized errors, USD display formatting, portfolio
valuation, browser links, token artwork and onboarding state also belong to this
presentation layer.

Collectibles uses stack navigation and home shortcuts. Shared wallet floating-tab
components stay identical to `main`; do not restore the old shared navigator or
layout extraction for a feature bottom bar.

### Test layer placement

The sale adapter and its toast-failure contract have narrow hook/unit coverage;
existing card/reveal component-view tests cover the user flows with real app state.
Provider integration tests verify purchases, sales and persistence without UI
feedback or onboarding state. No device test is needed for these boundary moves.

## Module boundary

Code outside `app/components/UI/Collectibles/` imports only the module's public
API, [`index.ts`](index.ts). It exports exactly what callers are supported in
depending on; everything else is private. When a caller needs something new,
add a named export to that file rather than reaching inside.

These rules follow from it:

- **`index.ts` is a boundary, never a file name.** A module carries its own
  name (`routes/CollectiblesLayout.tsx`, `selectors/featureFlags.ts`): a lone file does not
  become `index.ts` just because it sits in its own directory, because that
  makes it unsearchable by name. `index.ts` is reserved for the module entry
  point above and for component directories, where the
  [component scaffold](../../../../.agents/skills/mms-component-scaffold/SKILL.md)
  requires one. Never use `export *` in either: Metro does not tree-shake
  barrels, so importing one symbol evaluates the whole file at startup.
- **Internal files have explicit names and direct imports.** Use
  `selectors/account.ts`, `selectors/packPartner.ts`, `types/packPartner.ts`,
  `constants/packPartner.ts` and
  `constants/environment.ts` inside the provider. Import `PackPartnerProvider`
  from `PackPartnerProvider.ts` and session helpers from `state.ts`; there is no
  provider barrel. Application type aliases live in `types/collectibles.ts`;
  this compile-time contract is the deliberate alias boundary, not a runtime
  aggregator. Do not replace a deleted barrel with a differently named one.
- **Composition wiring is listed, not re-exported.** Engine init, its
  messenger, `Engine.types` and the navigation param list have to reach inside
  the module. They are named in the fence's composition allowlist, so the
  dependency stays visible instead of being hidden behind an export that
  product code could then use by accident.

## Data and operations

Collectibles API supplies discovery, live ownership, indexed history, and payment receipts. `CollectiblesApiDataService` owns every Collectibles read and invalidation. `CollectiblesApiClient` is shared by this service and the provider; provider commands call it directly, bypassing read cache/retry policies. Social retains its separate client and data service. The Pack Partner provider coordinates the user's reviewed intent with the Solana Snap and submits the signed transaction once. Social has a separate client for profiles, feeds, and social actions. See the [data boundaries](services/data-services/README.md) and [payment recovery](../../../../docs/collectibles/recovery-persistence.md).

Card screens, cache keys, social posts and buyback requests carry the full `cardId` (`<provider>:<chainId>:<partnerCardId>`). The API also returns `external_id` on each card. Mobile verifies it against the public ID when loading ownership or card details. The Solana Snap and partner website use the native reference.

## Collection loading and valuation

The collection and the homepage use the same balance from `GET /v1/wallets/{address}/cards/balance`. Collectibles API totals current insured values in USD base units. Mobile converts the result to the selected display currency. Search and filters do not change this total.

Ma collection shows the last complete ownership snapshot immediately after restart, online or offline; online it revalidates in the background without replacing existing cards with skeletons. First loads use MetaMask skeletons, including the total. Cache ownership, account/network isolation, reset ordering and storage limits are defined in the [DataService policy](services/data-services/README.md#owned-collection-offline-snapshot). Discovery lists are transient, reload from Collectibles API, and are hidden offline. Reusable `PackCard` / `PackList` components own consistent horizontal tiles and loading/empty states. Collectibles API applies machine visibility and category policy before returning the catalogue.

Collectibles API follows partner pagination using `step=500` and opaque `nextCursor` values until an explicit `null`. Each load/refresh follows all pages automatically before publishing the complete collection. There is no user-driven pagination or scroll-triggered fetching; scrolling only virtualizes rendering. This deliberately favors a stable offline snapshot over incremental display; the API computes the total. A later-page failure preserves the previous complete collection. Cursor-cycle/non-progress guards replace the previous arbitrary page cap.

The integration owner's private Solana holder census, dated 2026-11-12, supports this choice. After excluding identified inventory, internal and custody wallets, **17,694 wallets held 83,452 cards**. These are addresses, not unique users.

Mean: **4.72 cards**. **85.9%** of wallets held at most 4 cards.

Percentiles use nearest rank. P99 means at least 99% of these wallets hold no more than the listed number of cards.

| Percentile     | Cards held |
| -------------- | ---------: |
| P50 (median)   |          1 |
| P90            |          6 |
| P95            |         14 |
| P99            |         66 |
| P99.9          |        342 |
| P100 (maximum) |      1,267 |

| Collection size       | Wallets | Share of card-holding wallets |
| --------------------- | ------: | ----------------------------: |
| More than 50 cards    |     220 |                         1.24% |
| More than 100 cards   |      98 |                         0.55% |
| More than 500 cards   |       9 |                        0.051% |
| More than 1,000 cards |       1 |                        0.006% |

API pagination counts all returned objects, including non-card collectibles. Across 20,643 retained wallets with collectibles, **99.93% fit in one 500-object response**. Only 14 need more than one call; 4 need more than two.

Pack-opening history cannot establish current holdings. Secondary purchases, transfers in or out, and buybacks change ownership; insured values can also change. Collectibles API reads the partner’s current inventory to calculate the balance. Mobile saves the last complete wallet response, including its total, for offline display. This is a pragmatic choice for the observed collection sizes.

A separate eight-wallet measurement (410–539 objects) averaged 1.33 seconds for all HTTP responses, with a 1.93-second maximum, excluding images and native rendering. These are dated observations, not a latency guarantee. The source CSV and benchmark remain with the private ADR discussion. Reassess if collection sizes or the endpoint contract change.

**Ma collection** converts the total and each card's `insuredValue` from USD into the MetaMask-selected display currency, using the shared fiat normalizer and formatter. The homepage Collectibles balance slice and My collection read the same API `totalInsuredValue`, converted once; it contributes to the homepage total without counting USDC again. Its [shared cache and refresh contract](services/data-services/README.md#api-shaped-reads) also covers offline snapshots and updates after opening or selling. Animated totals receive the same converted values, currency and locale. Missing values or conversion rates display an em dash rather than a dollar amount mislabeled as another currency. Pack prices, wallet-home previews, card-detail/result screens and USDC settlement base units remain unchanged.

## Environment and access

Set `MM_COLLECTIBLES_API_URL` in the ignored `.js.env` to the origin of the Collectibles API deployment. The client adds `/v1` and uses the MetaMask authentication bearer token. For example, use `http://localhost:3000` on an iOS simulator or `http://10.0.2.2:3000` on an Android emulator when the API listens on port 3000. Use HTTPS on a physical device. Restart Metro after editing the build-time environment.

Each catalogue pack identifies its payment token with a CAIP-19 `assetId`. Mobile reads the balance for that token. Each prepared purchase or buyback identifies its signing scope with a CAIP-2 `chainId`. Mobile checks it against the reviewed asset and passes it to the Solana Snap. The API origin also isolates cached wallet reads.

Leaving the origin empty selects static JSON for development. Demo transactions never request a signature. A configured server returns its actual success or error. Partner API keys belong to the backend.

## Screens

Collectibles follows the reviewed Replit home-entry design (`91a2d0c9`): the home carousel is followed by three shortcuts, Packs, Collection and Market. Each shortcut pushes a native stack entry. There is no Collectibles bottom navigation. Back pops the actual previous screen: direct wallet-to-pack/card entries return to the wallet, including after first-visit onboarding, while a subsection opened from Collectibles returns to its hub. A devnet-only header button opens development tools. Wallet pack previews open detail; the separate Open action opens purchase review.

- **Popular:** Replit pack wheel, public Just Opened, Greatest Hits, friends and rankings. Each section reads its owning data service.
- **Packs:** virtualized two-column catalogue, search, category, price filtering and sorting; a full tile opens its detail.
- **Pack detail:** real odds and cursor-paginated inventory, Just Opened, batched insights and social previews, related packs and purchase review. Pull-to-refresh reloads both the inventory and the public opening snapshot.
- **Collection:** real holdings and total insured value, search/filter/sort and buyback availability. Sales history and Pokédex use Collectibles API. No historical chart or invented profit/loss.
- **Market:** Replit's two-scene marketplace teaser, with an explicit action opening PackPartner's marketplace in the MetaMask browser. The animated sale is an illustration and does not sell an owned card.
- **Explore:** history with cursor pagination, nine Pokédex generations, four leaderboard metrics, feed, comments, profiles and merged profile Pokédex.
- **Card/result:** interactive front/back scans, card information, reviewed sale, sold state, replay and sharing. Shipping/redemption remains a provider Marketplace link.

Card titles prefer metadata Set and fall back to the API name when absent. Live provider codes, prices, probabilities and purchase data are not replaced by presentation assets or mock statistics.

Greatest Hits shows the twenty highest insured values among eligible openings in the last seven days. Repeat pulls of the same NFT have distinct opening IDs. The catalogue, category assignment and rankings share the [Collectibles API discovery contract](../../../../docs/collectibles/data-sources.md#pack-discovery).

Public openings use the DataService's REST snapshots, with a bounded queue in `useCollectiblesOpenings`. The first snapshot is immediate; later wins are inserted one at a time. Default list/queue size is 20 and default poll/insert intervals are 1000 ms; each view can override those options. Scrolling away from the start pauses insertions but keeps polling; returning resumes without a burst. Focus, section visibility, app foreground and network availability control polling. These discovery rows are not historical pagination screens. See the [recent openings specification](../../../../docs/collectibles/recent-openings.md).

## Purchase and payment

The review sheet has one Buy button, a quantity capped by `MAX_MULTIPACK_COUNT = 5` and an independent Turbo switch. It authorizes the exact displayed total. The review is bound to the selected account at the time it opens; changing account closes it on every entry surface. A new account must start a new review rather than inherit the previous account’s intent. The alternate-token selector is disabled until MetaMask Pay supports this Solana USDC destination. An insufficient USDC balance disables buying; selecting a different token or automatically funding and buying is unavailable in this flow. The former QuickBuy hook, sheets and background callbacks are removed, including their unused extensions to the shared QuickBuy module. Collectibles does not modify QuickBuy; alternate-token funding is deferred until MetaMask Pay supports Solana. The old balance/add-funds header is removed. The Dev faucet opens in the MetaMask browser and never initiates a purchase.

Collectibles API prepares one transaction per payment. Mobile trusts the prepared response, passes the user-reviewed intent to the Solana Snap and submits each signed transaction once. The server persists a receipt before forwarding a payment or buyback. On unlock, the provider refreshes only pending operations in the current session. Historical purchases remain in API queries. Wallet history supplies the original memo and pack ID for a deferred opening. Revealing a card is a presentation action. See [recovery and persistence](../../../../docs/collectibles/recovery-persistence.md).

Results use virtualized rows, keep sold cards as the operations' results, show statistics, and offer a reviewed buy-again sheet. Manual sales require confirmation of the selected card IDs and their quoted amounts. They are separate transactions, not an atomic bulk sale: a failure stops later sales while completed cards remain sold. Sharing opens a review composer. The sharing hook sends a command to the Social API DataService after explicit confirmation. While publication is pending, both the close button and the native modal back action are blocked so the same in-flight review cannot be reopened as a new draft. A retry keeps its original draft ID. The comment editor is disabled while sending to avoid erasing text entered after the submitted comment.

## Artwork and animation source

`constants/packArtwork.ts` contains one explicit map from `provider:pack-code` to display name and CDN illustration, for example `pack_partner:pokemon_50` → `Pokémon Charged Pack`. All screens and search use that same map. Names and illustrations do not depend on the live price or on a catalogue snapshot. Unknown packs keep their API name and use the current Core illustration as a fallback. The map only decorates eligible packs returned by the catalogue; it does not add saleable products or override their price, odds or availability.

The `collectibles-assets` repository publishes the Replit WebP exports at `https://static.cx.metamask.io/collectibles/packs/pack_partner/<packId>.webp`. Pack images preserve the complete artwork, including transparent margins, using containment in a stable frame. There is no generated crop table or automatic pixel-boundary correction; designers can replace these files when new artwork is ready. `NativePackFoil` and the motion renderer follow the same containment rule. The reviewed Replit 12-second continuous pack float and orientation-driven foil lighting are reused; artwork sampling for lighting never crops or reshapes the image.

`components/CollectiblesDiscovery/PackGalaxy.tsx` owns the transparent hero halo copied from Replit's `PackGalaxy` subtle variant: center 50%/36%, radii 65%/48%, 16% opacity and a fade to transparency at 85%. The existing artwork registry stores the dominant hue sampled with Replit's 48px palette algorithm; unknown packs use the theme accent. No runtime sampling, video, blur or WebView is needed. The halo stays inside the scrolling hero, with no solid rectangle or page-fixed overlay. The backend supplies the discovery category. `utils/packClassification.ts` handles numbered price badges and hero titles.

Onboarding uses the bundled Replit MP4s and posters. Card detail and reveal use `CollectiblesMotion`: an isolated WebView containing bundled copies of Replit's React, Framer Motion, JavaScript and CSS. The previous native card/reveal animations are removed. The presentation bridge accepts public artwork/card metadata, translated copy, theme/motion flags, measured artwork coordinates and already-confirmed insured totals for NumberFlow. It emits validated readiness/reveal/completion, per-card landing and pack-pose notifications; it has no wallet access and cannot execute transactions. There are no remote scripts, frames or API requests in the scene; the scene can load pack and card images.

Replit remains the source of truth for animation changes. The repository contains `collectiblesMotion.generated.ts`, including its bundled license notices. The recent reveal/card-effect import has been reverted: there is no CanvasKit payload or Skia dependency in Mobile. The previous reviewed reveal remains in place until the separate reveal Replit is supplied. The latest pack float CSS is retained independently. One-time extraction and generation tools are local-only and are not required to build or run Mobile. Future animation updates must be reimported from the appropriate reviewed source; do not invent a second animation timeline in the native component.

Home and pack detail share a native gesture adapter so list items do not each allocate a WebView. A horizontal pan blocks the owning list's native scroll gesture until release or cancellation. A vertical intent fails the horizontal recognizer before activation and allows page scrolling. Gesture ownership stays native rather than toggling the parent's `scrollEnabled` after JavaScript detects a drag. `ReplitPackWheel.motion.ts` keeps the original Replit geometry, spring and velocity projection with parity tests. The continuous 12-second floating orbit stays in the copied CSS scene. Sheets retain platform behavior. Shared tiles use design-system surfaces, compact grading tags and labels below the artwork. Purchase review follows the amount-first Replit layout while retaining the five-pack cap and unavailable cross-token payment state.

## Capability and media policy

Follow the shared [device-capability UX matrix](../../../util/deviceCapability/README.md); hardware and transport remain separate inputs. The upstream rules were checked at `origin/main` commit `82149847e1ad74c3ebe731581ae8f89cb550d3bb`: [AGENTS.md, line 124](https://github.com/MetaMask/metamask-mobile/blob/82149847e1ad74c3ebe731581ae8f89cb550d3bb/AGENTS.md#L124) and [device-capability.mdc](https://github.com/MetaMask/metamask-mobile/blob/82149847e1ad74c3ebe731581ae8f89cb550d3bb/.cursor/rules/device-capability.mdc).

- **MetaMask rule — unknown uses the product default.** A `null` network tier keeps the default presentation budget, including on LOW hardware. `useCollectiblesPresentation` therefore applies the reduced budget only for `hardware === 'LOW' && network !== null`, matching [PredictNext's EventMarketList](https://github.com/MetaMask/metamask-mobile/blob/82149847e1ad74c3ebe731581ae8f89cb550d3bb/app/components/UI/PredictNext/views/PredictEvent/internal/EventMarketList.tsx#L296). Unknown is neither LOW nor known offline (`NONE`); it must not disable content while classification resolves.
- **Collectibles product decision — keep the whole Popular carousel.** Every pack supplied to the carousel remains reachable at every tier. A tier change alone must not trim that list or reset the selected pack. Rendering windows, prefetch and decorative work are separate budgets; reducing them does not reduce the product catalogue.
- **Collectibles product decision — onboarding is bundled video.** Playback is independent of hardware/network tiers and the generic `animate` flag: this local authored content needs no download. Route focus and AppState control pausing; Reduce Motion and playback errors retain the poster fallback. This does not exempt remote reads or other animated scenes from their own capability policy.

These are policy and behavior corrections, not measured performance gains. Follow [mms-performance](../../../../.agents/skills/mms-performance/SKILL.md): measure the target interaction, change it, then repeat the measurement before claiming an improvement. Native WebView rendering, video playback and gestures still require device validation beyond Jest.

Regression entrypoints: [useCollectiblesPresentation.test.ts](hooks/presentation/useCollectiblesPresentation.test.ts) for unknown tiers and defaults, [OverviewTab.view.test.tsx](views/CollectiblesHome/OverviewTab.view.test.tsx) for the complete pack list and selection across network changes, and [CollectiblesOnboardingVideo.test.tsx](views/CollectiblesOnboarding/CollectiblesOnboardingVideo.test.tsx) for offline/LOW playback, lifecycle and poster fallback. These tests verify behavior, not native performance.

## Persistence and prototype limits

The API owns the durable transaction journal. Mobile keeps the current review, reveal and pending UI state in memory. It persists onboarding and the last complete collection per wallet and network. Static responses illustrate the API contract and never simulate a new purchase.

Signing uses the local Solana Snap dependency in `../internal-snaps` on the `0xEdouardEth/pack-partner-guarded-signing` branch. Its package README owns the signing contract and guard invariants. Mobile confirms the intent and supplies the selected account, explicit network scope, exact USDC base units and, for buyback, asset ID/standard. The Snap verifies the provider presignature, transaction and simulated effects, then returns signed bytes without submitting them. Mobile distinguishes an absent client method (`SNAP_UNSUPPORTED`) from an unsupported NFT/network or another guard rejection (`SIGNING_REJECTED`), and never falls back to another signer. This dependency still needs Solana-team review and a published portable release before production. Enable the configured API to exercise server-backed recovery.

For compressed cards, Mobile preserves PackPartner's explicit `cnft-core` standard from `/openPack.nft.nft_standard` or `/cards.nftStandard`, together with the asset ID. The buyback forwards that same ID, the fresh refund in USDC base units and the selected environment's Solana scope to the Snap. Ambiguous labels such as `cnft`, `compressed` or `CompressedCoreAsset` remain `unknown`; neither the UI nor provider guesses an on-chain format. A Snap rejection removes the unsigned pending sale and never calls `/submitTransaction`.

The companion Snap's `cnft-core` implementation is limited to the ordinary, two-signature Bubblegum V2 `TransferV2` buyback, matching the partner's reviewed supported-standard mapping (source shared privately). Mainnet and devnet use the same signer/validators with network-specific payment authorities, USDC mint and NFT profiles selected inside the Snap. That format is configured on both networks. Devnet has no Core, pNFT or classic NFT profile yet; those buybacks fail closed until their own cluster-specific fixtures and anchors are reviewed. Asset derivation, user ownership/authority, the provider presignature and transaction proof validation remain in the Snap; Mobile adds no DAS client or alternate signer.

Mobile integration tests mock Snap execution and prove the intent reaches it unchanged and rejection stops submission. Snap regressions additionally replay the recorded ordinary [devnet cNFT buyback](https://explorer.solana.com/tx/GWqYLJgJxmhK9jb1zKm9wSKp4sSLv25UK5u1QxxVfy33CmFjSfzmoeWzvXdf66igfMMAjNzWkno5bUdhTewk1wG?cluster=devnet), alongside synthetic adversarial cases. Historical transaction replay establishes compatibility with that observed format; it does not mean a live purchase or sale was performed during validation, and it does not replace Solana-team review.

## Validation

Use Yarn and select the existing suite for the boundary being changed. Representative focused entrypoints:

```sh
yarn jest app/core/Engine/Engine.test.ts app/store/persistConfig --runInBand --coverage=false --watchman=false
yarn jest app/components/UI/Collectibles/constants/packArtwork.test.ts --runInBand --coverage=false --watchman=false
yarn jest -c jest.config.view.js app/components/UI/Collectibles/views/CollectiblesPack/CollectiblesPublicCard.view.test.tsx --runInBand --coverage=false --watchman=false
yarn jest -c jest.config.integration.js app/components/UI/Collectibles/controllers/CollectiblesController.integration.test.ts --runInBand --coverage=false --watchman=false
yarn jest -c jest.config.integration.js app/components/UI/Collectibles/services/data-services/ --runInBand --coverage=false --watchman=false
yarn lint:tsc
```

Use `tests/component-view/renderers/collectibles.tsx` for screens and `tests/integration/harnesses/collectibles-discovery/` for the data-service/messenger boundary. [Core business rules](../../../../docs/collectibles/pack-partner-business-rules.md) maps other behaviors to their suites; the repository [testing index](../../../../tests/AGENTS.md) owns test conventions. Broaden to the feature suites when affected boundaries justify it, rather than copying historical pass counts into a new review.

Core integration tests mock network, signing and broadcasting. No real purchase or sale is necessary. View tests cover selection, disabled payment, navigation and subscription cleanup. Motion tests cover the bridge and source contract, not native GPU output. Native storage termination, WebView rendering, videos and gestures need separately reported device evidence when their guarantees are being assessed.

The Dev header button is available when the loaded catalogue uses a devnet payment token. It keeps Reset onboarding and provides the selected account's Solana address to copy and a button to open the USDC-Dev faucet from the partner's test-funds reference (source shared privately) inside MetaMask's in-app browser. Opening the site does not request tokens or sign a transaction. Fake reveal previews have been removed; replaying an actual collected card remains available. A real-account simulator must not be used to sign, buy, sell or swap without the account owner's explicit agreement.

### Design refresh verification

The reference is the rendered source, especially `TradeCollectiblesTop`, `HomePackSpinner`, `PopularPackCard`, `CollectionCard`, `PackQuickBuySheet`, `InteractiveCardSlab` and the reveal scene. Older Replit design notes may still describe the removed bottom menu. Intentional product differences remain: metadata Set titles with API-name fallback, stable tile geometry, no Collection PnL/chart, real provider availability and amounts, and a maximum of five packs.

Test layer placement: existing component-view journeys cover shortcut navigation, direct wallet entry/back, onboarding continuation, filters, loading and preserved carousel selection. Pure wheel math and narrow component contracts remain unit tests. These checks do not establish pixel parity or native WebView/GPU behavior; device validation is still required for that boundary.

### Test conventions

Start with the repository's [mobile testing guide](../../../../.agents/skills/mms-mobile-testing/SKILL.md)
and [component-view conventions](../../../../docs/testing/component-view-tests.md).
Apply these rules to Collectibles tests, including its homepage entry outside
the module directory:

- **Translated copy:** use `strings('collectibles.title')`
  from `locales/i18n` when querying localized text, rather than repeating the
  English copy. This keeps tests aligned with translation keys when copy changes.
  Use exported test-ID constants for structural queries.
- **Fresh elements after transitions:** do not hold a `findBy*` result across
  navigation, loading or a state change that can remount the element. Await the
  relevant readiness marker, then press a fresh `getByTestId(...)`. For assertions
  after navigation, use `waitFor(() => expect(screen.getByTestId(...)).toBeOnTheScreen())`.
- **Isolated Engine updates:** use the [Collectibles renderer helpers](../../../../tests/component-view/renderers/collectibles.tsx)
  for simulated controller updates. Preserve other flags and controller fields
  such as `cacheTimestamp`; save the previous Engine state and restore it in
  `finally`, even if an assertion fails. `jest.clearAllMocks()` does not undo
  assignments to `Engine.state`. Isolation must hold between iOS and Android runs.
- **Distinct coverage:** selector logic and the initial flag gate have unit
  coverage. Keep the live kill-switch scenario in component-view tests: first
  show the section, then disable the flag through the Engine-to-Redux update
  path and assert that it disappears without remounting the homepage. Explain
  this distinction rather than duplicating a static visibility test.
- **Accurate test names:** name only conditions explicitly established by the
  fixture and behavior asserted by the test. Do not claim an account or network
  scenario merely because the fixture happens to default to it.

The [homepage entry tests](../../Views/Homepage/Sections/Collectibles/CollectiblesSection.view.test.tsx)
demonstrate these conventions. The [testing skill's component-view rules](../../../../.agents/skills/mms-mobile-testing/references/component-view.md)
also cover localized labels and mock isolation.

### Review evidence

Follow the repository's [Definition of Ready for Review](../../../../docs/readme/ready-for-review.md).
Keep PR descriptions and Gherkin aligned with the actual plural identifiers,
especially `collectiblesEnabled`, `MM_COLLECTIBLES_ENABLED` and `CollectiblesController`.
Document the platform, build type and exact flag setup, including remote-flag
precedence. Report commands and results actually obtained on the reviewed code;
component-view runs for Android are not Android device tests. State unperformed
or non-applicable performance checks explicitly, and provide screenshots for
visible changes from the branch under review, not from the full POC.

### API-native Mobile models

Cards, pack types and indexed openings keep their API fields from client to UI:
`external_id`, `imageUrl`, nullable metadata, ISO dates and base-unit amounts.
Mobile no longer maps these responses back into the former partner models.
Presentation converts values and dates; Social share snapshots use their own
sanitized contract. The provider/controller retain only the current transaction
and reveal sessions. See [data sources](../../../../docs/collectibles/data-sources.md)
for ownership and historical-value boundaries.
