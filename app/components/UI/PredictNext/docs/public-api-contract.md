# PredictNext public API during the dual-codebase period

This document defines how code outside Predict uses PredictNext while production Polymarket stays on the legacy `Predict/` codebase. [ADR-0002](./adr/0002-permanent-public-api-private-legacy.md) records the decision. Jira epic [PRED-1340](https://consensyssoftware.atlassian.net/browse/PRED-1340) tracked delivery.

External callers depend on a thin, Venue-neutral PredictNext API. Inside it, the Kalshi branch uses PredictNext and the Polymarket branch passes through legacy code unchanged. Canonical Polymarket mapping belongs to the MetaMask Predict backend under `PRED-1356`.

## Target and transition

```text
Target (after PRED-1356)
External wallet code -> PredictNext public API -> PredictNext services -> Predict API service -> Kalshi / Polymarket

Transition
External wallet code -> PredictNext public API -> Kalshi:     PredictNext services -> Predict API service -> Kalshi
                                               -> Polymarket: legacy Predict code, unchanged -> Polymarket APIs
```

The public API is the same in both states. Only the Polymarket branch changes.

## External consumers today

| Group                                  | Examples                                                                                                                                                                                                 | Direction                                                              |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Availability and analytics constants   | `selectPredictEnabledFlag`, `PredictEventValues` across Wallet, Trending, Activity, and Homepage                                                                                                         | Venue-neutral availability and analytics exports                       |
| Entry points and navigation            | Wallet and TradeWallet actions, Homepage buttons and pills, deep links, Rewards campaign CTA, Activity empty state, `usePredictNavigation`, direct `Routes.PREDICT.*` navigation, navigation param types | Intent-based `openPredict`; callers never pass legacy routes or params |
| Shared surfaces rendering Predict data | Homepage Predictions section, Trending feeds and search rows, Browser URL autocomplete, UI slot widgets, built from `PredictMarket`/`PredictPosition`                                                    | Predict-owned components; existing code moves behind them              |
| Narrow projections                     | BalanceBreakdown `usePredictSlice` (portfolio value), ActivityList and ActivityDetails (`usePredictActivity`)                                                                                            | Hooks returning the consumer's own type                                |
| Execution and composition wiring       | Confirmations pay-with and withdraw hooks, proxy-address helpers, Polygon constants, Engine messengers, transaction-pay callbacks, toast registration                                                    | Unchanged until PRED-1356                                              |

Rewards campaign data comes from the Rewards backend (`PredictThePitchPositionsDto`), not from Predict, so only its navigation couples to Predict. Reverify this inventory when each surface migrates; import scans miss route-name coupling.

## Public surface

Every surface that shows Polymarket today also shows Kalshi at launch, so every caller group above is in launch scope.

Code outside PredictNext imports only from one curated entry point, `app/components/UI/PredictNext/index.ts`. That file exports only the public surface below. It is not a catch-all barrel that re-exports modules. Internal modules keep using their own module-root `index.ts` files with each other. The only exception is named composition wiring, such as Engine service initialization and messengers, and navigator registration, which stays on a small explicit allowlist.

The entry point exports `PredictRoot`, the root router `MainNavigator` registers for the `Predict` route. It is a permanent, Venue-neutral component; after `PRED-1356` it renders only the PredictNext stack so that import never changes. `MainNavigator`'s legacy imports (`PredictModalStack`, `PredictPreviewSheetProvider`) stay named composition wiring.

Wallet reset is named composition wiring. It calls `PredictDeviceAuthService:reset` through the Engine messenger, so `Authentication` never imports PredictNext key or session internals.

The implemented exports live in `app/components/UI/PredictNext/index.ts`. Add a new export only when migrating a real caller.

| Public API                                                                                                            | Polymarket branch (transition)                                                                            | Kalshi branch                                | After PRED-1356                            |
| --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------ |
| `selectPredictAvailability`, `usePredictAvailability()` (see [Active Venue](./active-venue.md))                       | Existing legacy flag and eligibility logic                                                                | Kalshi flags, eligibility, kill switch       | Venue availability from the API service    |
| `openPredict(intent)`, `usePredictEntryActions()`                                                                     | Legacy `usePredictNavigation` and routes                                                                  | PredictNext routes                           | PredictNext routes                         |
| `PredictHomeSection`, `PredictTrending*`, slot widgets, autocomplete results                                          | Existing Homepage, Trending, and Browser Predict code, moved as-is                                        | PredictNext UI                               | PredictNext UI                             |
| `usePredictPortfolioValue()`                                                                                          | `usePredictPortfolio().portfolioValue` (returns `unavailable` if restricted with $0 or edge-blocked read) | Kalshi Portfolio Summary `totalValue`        | PredictNext Portfolio Summary `totalValue` |
| `usePredictActivityItems()` returning `ActivityListItem`, `usePredictActivityDetailsItem()`, `PredictActivityDetails` | Existing `usePredictActivity`, `mapPredictActivity`, and `PredictDetails` templates                       | Kalshi Activity mapped to `ActivityListItem` | PredictNext Activity mapped the same way   |
| `PredictEventProperties`, `PredictEventValues`                                                                        | Existing values, re-exported unchanged                                                                    | Same values                                  | Same values                                |

Public inputs are intents, consumer-owned types, and callbacks with Venue-neutral arguments. Public outputs never include legacy objects (`PredictMarket`, `PredictPosition`, `PredictActivity`), Venue DTOs, proxy-wallet data, or provider IDs. Canonical PredictNext domain types and data hooks become public only when a consumer needs domain data and every supported Venue can supply it truthfully.

## Entry actions

Code outside Predict opens Predict with an intent, never with a route, route params, or `usePredictNavigation`. Components use `usePredictEntryActions()`, which returns `openPredict(intent)` and `canOpenPredict(intent)` bound to their own navigation. Non-UI callers (deep-link handlers, sagas) call `openPredict(intent)` from the entry point, which resolves the Active Venue from the store at call time. Both return whether they navigated.

| Intent                     | Legacy branch (unchanged)                                                                                                                                                                 | Next branch                                                                                              |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `home`                     | `Predict` to `PredictMarketList` with `entryPoint` and non-empty `transactionActiveAbTests`                                                                                               | `Predict` to `PredictNextHome`                                                                           |
| `feed` (`category`)        | `Predict` to `PredictMarketList` with `entryPoint` and `tab: category`                                                                                                                    | `Predict` to `PredictNextHome`                                                                           |
| `event` (`eventRef`)       | `usePredictNavigation().navigateToMarketDetails({ marketId, providerId, entryPoint, title, image }, { throughRoot: true })`, `title` and `image` from `titleSnapshot` and `imageSnapshot` | `Predict` to `PredictNextEvent` with `venueId`, `eventId`, `titleSnapshot`                               |
| `portfolio` (`tab`)        | `Predict` to `PredictPositions` with `entryPoint` and `initialTab` (`activity` to `history`)                                                                                              | `Predict` to `PredictNextPortfolio` with `venueId`, `initialTab`                                         |
| `addFunds` (`autoDeposit`) | `PredictModals` to `PredictAddFundsSheet` with `autoDeposit`                                                                                                                              | Unavailable (next Venues open deposits from PredictNext Home and the order sheet, not this modal intent) |

Empty params are omitted, as callers did before. While the Active Venue is resolving, `home` and `feed` take legacy navigation, which the root router hands to the Active Venue's stack; every other intent is unavailable until the Venue is known.

Entity IDs are `PredictEventRef<Venue>` values, opaque, Venue-qualified, and minted only by Predict. A Polymarket reference is not assignable where a Kalshi reference is expected, and an intent naming an inactive Venue opens nothing. `createLegacyPredictEventRef` mints legacy references for Predict's own legacy branches and is deleted in `PRED-1356`.

### Deep links

`handlePredictUrl` is a thin parser calling `parsePredictLink` and `resolvePredictLinkFromStore` from the entry point and wrapping the returned navigation. A link's identifiers belong to the Venue named by `venue=`, or to Polymarket when omitted. A link for an inactive Venue opens the bounded "Market unavailable" sheet and never falls back. Two intents exist only for links (`linkList` and `feedScreen`). See [V1 deep links](./v1-deep-links.md).

### Campaign entry points

A Rewards campaign runs on one Venue, and Predict owns which (`campaigns/campaignVenues.ts`; Predict The Pitch runs on Polymarket). Rewards names the campaign, never the Venue:

- A `home` intent with `campaign` opens only while the campaign's Venue is the Active Venue. On another Venue, or while the Active Venue is resolving, it is unavailable (`venueMismatch`, `resolving`), so the campaign's "Predict now" is hidden.
- `createPredictCampaignEventRef(campaign, eventId)` mints the reference for an Event the campaign's backend names. Its type is the campaign's Venue (`PredictEventRef<'polymarket'>`), and no public minter produces a Kalshi reference, so a campaign identifier cannot become a Kalshi Event in the types. At runtime the Kalshi branch refuses it as `venueMismatch`.
- `usePredictCampaignEligibility(campaign)` is the campaign Venue's region eligibility, which gates the campaign's opt-in. For Polymarket it is the legacy eligibility, whichever Venue is active.

Campaign data, statistics, leaderboards and the Rewards controller stay Rewards-owned. Only navigation and eligibility come from Predict.

A surface hides an action its intent cannot open. `NavigationService` types take Predict's root-navigator routes from `PredictAppRouteParamList`. `MainNavigator` registers the `Predict` routes while `selectPredictAvailability` is true and keeps the legacy modal stack and preview-sheet provider as named composition wiring.

### Identity data deletion

Settings deletes the user's encrypted identity data from one button, including Kalshi's. After a successful deletion it calls `clearRecordedKalshiOnboardingStatus()` so Predict reads Kalshi's onboarding state again instead of trusting an answer recorded before the deletion. The Kalshi vendor state itself is reset by the KYC feature.

### Funding entry points

Money's Predictions-account transfer, pay-with's Predict source (the Predict balance row and its Add button), and the Predict deposit Money starts are legacy Polymarket funding. They stay legacy execution until `PRED-1356`; PredictNext decides only whether they may appear.

- `usePredictLegacyDeposit()` returns `isAvailable` and `isAvailableNow()`. It is true only when Predict is available for the Active Venue (`selectPredictAvailability`), the Active Venue's implementation is `legacy`, and that Venue's descriptor lists `deposit`. While Kalshi is active, or while the Active Venue is resolving, it is false and the surface renders no entry point.
- `isAvailableNow()` re-reads the store. Deferred deposits check it when they run so an Active Venue change in between drops the action instead of starting the legacy deposit on the wrong implementation.
- `usePredictLegacyDepositEligibility()` returns Polymarket's region eligibility, which Money requires before offering the transfer.

Kalshi funding needs both halves: the Venue catalog's `actions` (what the deployment supports) and `PREDICT_FUNDING_IMPLEMENTATIONS` (`funding/fundingImplementations.ts`, what this client implements). The `next` entry lists `deposit` and `withdraw`, with no bundled fallback and no mobile rollout flag. `usePredictNextDepositAvailable(venueId)` gates the Kalshi deposit entry points: Add funds on PredictNext Home and the Add funds link under an `insufficient_balance` quote in the order sheet. It is true only when `resolvePredictFunding('deposit')` is ready with the `next` implementation for that Venue. Because the legacy gate is false for every `next` Venue, a Kalshi deposit can never start the Polymarket flow.

Home and the order sheet call `usePredictDepositLauncher`. A production catalog, a selected EVM account and a Base mainnet network client open MetaMask Pay on the PredictNext stack (`Confirmations`, `ConfirmationPayWithModal`, `ConfirmationPayWithBottomSheet`). The order sheet passes `stack: Routes.PREDICT.ROOT` because its provider sits above the stack. Sandbox deposits use `PredictDepositScreen` because MetaMask Pay has no testnet tokens.

If setup is incomplete, `PredictDepositScreen` explains which account or network is needed and disables Continue before signing. If the catalog resolves to production while this fallback is open, it asks the user to go back and tap Add funds again. Try again checks the current wallet, catalog, deposit availability and location before starting and after any wait for earlier approvals. A transfer with an uncertain publish outcome keeps its deposit open for tracking and reconciliation.

PredictNext verifies the signed wallet-transfer step in `deposit.next` against the configured Kalshi keys, audience and MetaMask Auth profile before using its destination. This applies to new and resumed deposits, including sandbox. Add funds verifies the refreshed plan again before handing it to Pay. The wallet owns signing and execution. See the [Kalshi deposit key rotation runbook](./runbooks/kalshi-key-rotation.md).

A Kalshi deposit paid through MetaMask Pay (PRED-1622) runs on the shared custom amount confirmation. `funding/payDeposit/` adds a placeholder USDC transfer with the transaction type and exact output that the Venue's MetaMask Pay config names (`findPayDepositVenue`), and tracks it in a session. Confirmations uses these exports:

- `preparePredictDepositTransfer(transactionMeta, amountHuman)` runs on Continue, as the `commitAmount` that `PredictNextDepositInfo` passes to `CustomAmountInfo`. A transfer with no session throws the `dismissed` copy. It signs the deposit request with the device key, waits for the venue's address, checks the Funding Plan, and writes `transfer(depositAddress, amount)` with a gas limit and the `predict-deposit:<operationId>` request ID that the resume matchers read. It throws with the copy to show. It answers `{ superseded: true }` when a later Continue replaced it: that Continue owns the transfer, so the caller must commit nothing (no calldata, no gas reset). `commitAmount` answers `true` for a written transfer and `false` for a superseded one, so the screen does not record a superseded Continue as the last amount. Superseded cannot happen from the deposit screen today, since `CustomAmountInfo` ignores Continue while an amount update runs.
- `usePredictDepositConfirmation(transactionMeta)`, read by `PredictNextDepositInfo` and `useConfirmationAlerts`, exposes `isAccountSupported`, the minimum, `depositToken` from the session's network, and `submit`. Add funds is ready only while the transfer pays the plan with more than two minutes left. The hook updates at that cutoff and when the app returns to the foreground. The cutoff uses server time anchored when the reply arrived, or device time when server time is absent. A plan rejected by Add funds is `invalidated`, not `not_ready` as on initial entry.
- `usePredictDepositMinimumUsd(transactionMeta)`, read by `usePendingAmountAlerts`, gives the tracked deposit's catalog minimum without watching the plan cutoff or MFA state.
- `confirmPredictDepositSubmit(transactionMeta)` runs through `usePredictDepositSubmitCheck`, which `PredictNextDepositInfo` passes to `CustomAmountInfo` as `beforeConfirm`. The shared confirm button runs `beforeConfirm` on press and has no transaction type checks; other confirmation flows pass none and keep their press path. The check returns `allow` when the venue still awaits the transfer, `block` without a toast for an untracked deposit transfer, an overlapping check, or a transfer that closed or left the wallet during the read, and `not_predict_deposit` for a non-deposit transaction. Submission goes ahead only on `allow` or `not_predict_deposit`, and only while the screen is mounted: `block` stops it, and so does a thrown error, which also shows a toast if the confirmation is still mounted. When the deposit is no longer payable the check drops the plan, so Continue must prepare a new one. It throws without touching the session when a Continue runs during the read or changed the plan or transfer. Once a check allows the transfer, the hook blocks further checks while the confirmation is submitting, so a tap during the submit cannot submit twice; a failed submit clears that latch. The hook also blocks when submission was blocked at the press, or when, by the end of the read, submission became blocked, the pay token changed, or a new quote arrived.

The PredictNext deposit keypad uses the catalog's optional `funding.deposit` USD minimum and request precision. Invalid or missing hints fall back to $1 and two decimals. MetaMask Pay keeps its standard USD keypad and percentage shortcuts. On Continue, PredictNext validates the amount against the catalog before reading, creating or replacing a deposit. It rejects unsupported fractions rather than rounding them. The Kalshi signing request still requires integer cents and a 100-cent minimum; USDC settles at six decimals.

The parser retains the original Kalshi signature on the wallet-transfer step alongside lifecycle hints. In PredictNext, `runDeposit` and `payDepositTransfer` both call `checkDepositPlan` to verify the [Kalshi signature](./adr/0006-kalshi-deposit-response-keys.md) and claims. If the signature or trusted subject is missing or invalid, verification fails and the transfer stops. PredictNext writes the Pay transfer only from the verified Funding Plan. Shared execution hooks, including `PredictController:publish`, do not perform this check.

Pay amount alerts should read `usePredictDepositMinimumUsd(transactionMeta)` rather than a fixed floor. Compare the unrounded amount and display the full minimum (up to six decimal places); rounding `$2.125` to `$2.13` would show a different threshold from Continue.

Continue reads a known operation by its exact ID. Only an ambiguous create without an operation ID can replay a client key. While `address_pending` is resumable, Continue polls within its address-read budget; a stale request, an unknown reason, or a transfer in progress does not start a new operation. A closed plan can be replaced at most once per Continue after a fresh cancellable response, no persisted wallet dispatch for `predict-deposit:<operationId>`, and a confirmed cancel. A lost or raced cancel is followed by a read of that exact operation and no replacement on that tap. The wallet check runs again immediately before replacement. Older replies without lifecycle hints still use status and next-step checks.

Confirmations keeps no `predictKalshiDeposit` checks in the shared custom amount code. `info-root` routes the transaction to `PredictNextDepositInfo`, which sets the deposit's behaviour on `CustomAmountInfo` through props:

- `beforeConfirm`: `usePredictDepositSubmitCheck`'s `check`, described above. The check also holds the one-submit latch: after it allows the transfer, it blocks every later check while the confirmation is submitting, so a tap during `onConfirm` cannot run it again.
- `commitAmount`: `preparePredictDepositTransfer`, described above. It replaces the MetaMask Pay amount update on Continue and is the only writer of the amount: with it, amount prefetch and the first deposit clamp stay off, so nothing but the user's Continue creates a deposit. Continue creates the deposit again even for an unchanged amount, so `Loading` holds until a `commitAmount` settles. Other flows settle a no-op re-commit at once. For every flow the no-op check compares the amount, as a number, with the last Continue that succeeded.
- `exactOutputAtPar`: the transfer asks for exact output, so `$10` is 10 USDC with no fiat rate, and the typed amount is normalized (`10.` is `10`).
- `disableDepositPrefill`: a prefill would run Continue on its own, and Continue signs with the device key. Only the user's tap may run it.
- `amountUpdateErrorPrefix={null}`: a failed Continue throws the copy to show, so its toast carries no MetaMask Pay prefix.

Confirmations registers three blocking alerts for a tracked Kalshi deposit. An MFA account shows an account-switch message on the keypad and review, ahead of amount errors. `PredictDepositMinimum` checks the amount being typed, independently of any fiat buy limit. When the Funding Plan has two minutes or less left, or Add funds rejects the plan, the review shows an alert on the amount row and disables Add funds. Reopening the keypad lets the user tap Continue to get a new plan.

Kalshi withdrawals have no mobile rollout flag: `resolvePredictFunding` treats the Kalshi withdrawal as implemented when Predict is available, this client implements `withdraw`, and the API catalog's `actions` list it. The entry-point gate does not gate the funding service, which runs whenever a flow reaches it. The API catalog advertises withdrawals only when its demo-environment fence and ISV admin credential checks pass.

Withdraw's public gate is `usePredictWithdrawAvailable()`, which composes `selectPredictAvailability`, the Active Venue, and that Venue's capabilities through `resolvePredictFunding('withdraw', …)`. Surfaces render their entry point only while it returns `ready`; the execution itself lives in `PredictFundingService` (quote and commit by `previewId`, both bearer-only) and never in the entry point. Receipt observation belongs to the mounted Withdraw screen (`useWithdrawReceipt`), which polls while it is open and stops when the receipt is terminal, manual review is requested, or the screen unmounts.

## Rules for the Venue switch

- Each public API resolves the Active Venue internally. Callers do not pass, read, or branch on a Venue. Under PRED-1340, a known US location defaults to Kalshi, a known non-US location defaults to Polymarket, and a valid explicit Venue Selection Preference takes precedence. PRED-1377 implements that resolution as `selectActiveVenue`; see [Active Venue and availability](./active-venue.md). The Active Venue can change during a session, but only when the preference or the rollout config changes.
- On an Active Venue change, the public API remounts the newly active branch. Kalshi cancels its own unsubmitted previews. Legacy Polymarket keeps its existing behavior, including toast registration and observation of submitted operations, which stay mounted regardless of Active Venue.
- A surface whose action has no implementation for the Active Venue hides that action. For example, while Kalshi is active, Money and pay-with must not offer the Polymarket deposit or add-funds flow. That is an availability gate, not a wrapper around legacy execution.
- Every public API resolves its branch through `implementation/`. `usePredictImplementation()` returns `{ status: 'resolving' }`, `{ status: 'ready', implementation: 'legacy' }`, or `{ status: 'ready', implementation: 'next', venueId }`. One internal map sends each Venue to an implementation (`polymarket → legacy`, `kalshi → next`); PRED-1356 changes only that map.
- Prefer switching at component level with `<PredictImplementationSwitch legacy={…} next={…} resolving={…} />`. It mounts only the active branch, keyed by implementation and Venue, so an Active Venue change remounts it.
- Hooks follow the Rules of Hooks. A projection hook calls both implementations' hooks, passes `enabled: false` to the inactive one, and returns the active result. The inactive hook must run no side effects: legacy `usePredictActivity`, for example, calls `ensurePolygonNetworkExists` only while enabled. Prove it with `expectInactiveHookHasNoSideEffects` (`implementation/inactiveHook.testUtils.ts`). If a legacy hook cannot be disabled cleanly, use the component switch or a small provider that mounts only the active implementation instead.
- With Kalshi disabled, every public API is behaviorally identical to today's production path. Test that explicitly for each migrated surface.
- Each public API's legacy pass-through lives under its owning PredictNext module, for example `portfolio/internal/legacy/`. PredictNext may import legacy `UI/Predict/` to render the legacy branch. Legacy code never imports PredictNext public wrappers, so dependencies stay one-way.

## Protecting production Polymarket

1. The legacy branch is existing code, moved and not edited: `git mv`, move colocated tests, change only import paths. Keep behavior changes in separate PRs.
2. Do not change the legacy controller, providers, confirmations, pay-with integration, transaction-pay callbacks, or Engine wiring before PRED-1356.
3. Do not add Kalshi branches to legacy code.
4. Migrate one surface per PR, cheapest first: availability and analytics constants, entry points, narrow projections, then Predict-owned Homepage, Trending, and autocomplete components.
5. The boundary is fenced with `import-x/no-restricted-paths` (PRED-1399, `scripts/eslint-predict-boundary-zones.js`). Code outside Predict and PredictNext may import neither legacy `UI/Predict/` nor PredictNext internals. It may import only the PredictNext entry point. The named composition wiring stays on `predictCompositionGroups` until PRED-1356 removes the legacy parts; [the composition allowlist](./composition-allowlist.md) documents every file and the deletion checklist.
6. **The burn-down list, `predictImportBurndownFiles`, is empty since PRED-1394 and stays empty.** `scripts/eslint-predict-boundary-zones.test.ts` fails if an entry is added, if a composition file is not documented, or if a listed file no longer imports Predict internals. `node scripts/predict-closure-scan.js` re-runs the closure scans.

## Homepage Predictions section

The Homepage Predictions section is a Predict-owned component, `PredictHomeSection`, exported from the PredictNext entry point. Homepage renders it like other feature sections:

- **Clear ownership.** CODEOWNERS assigns `app/components/UI/Predict/` and `app/components/UI/PredictNext/` to `@MetaMask/predict`, while `@MetaMask/mobile-core-ux` owns `Homepage.tsx`. Moving the legacy section into `Predict/homeSection/` behind `PredictHomeSection` keeps prediction-market changes out of Homepage files while Homepage keeps control of placement, ordering, visibility, and refresh.
- **Preserved interface.** `PredictHomeSection` keeps the `sectionIndex`, `totalSectionsLoaded`, `mode`, and `SectionRefreshHandle` ref contract so `Homepage.tsx` depends on one import.

The BalanceBreakdown Predict slice stays Homepage code and calls `usePredictPortfolioValue()`.

For a next Venue, the section matches the Polymarket layout over canonical reads. With open Positions it lists the top ones by value under the Summary PnL. Without them, or when they fail to load, it shows discovery in the trending-carousel layout using the `homepageSlots` rows in `capabilities/surfaceFeedKeys.ts` whose Feed key the Venue catalog serves. A slot without a key is omitted, and pinned championship Events are Polymarket-only. Card presses open an `event` intent, and outcome presses open the PredictNext Order flow over Homepage. Discovery renders through the `wallet-home.predict-empty-state` UI Slot; under a next Venue, the widget keeps only assignment items a Feed can fill and falls back to the Venue's default slots without joining the Polymarket empty-state A/B test.

## Explore (TrendingView) prediction sections

PRED-1385 moved Explore's Predict code to legacy `Predict/trending/` as-is: the feed hooks, the carousel section, the market rows, the skeleton and the Predictions Fuse options. PRED-1408 filled the next branch. Explore renders both through `trending/`:

- `usePredictTrendingFeed({ tab, query })` (sections and search) and `usePredictSportsMarketsFeed` (the Sports tab's All Sports list) are projection hooks. Both implementations' hooks always run, and only the active one is enabled, so a Venue change swaps the markets on the same render. While the Active Venue resolves they return nothing.
- A tab (`now`, `rwas`, `crypto`, `sports`) names a Feed key through `PREDICT_SURFACE_FEED_KEYS.exploreTabs`. On the legacy lane that key is the legacy feed category, passed through unchanged. A next Venue reads the Feed its descriptor maps the key to, and nothing when the descriptor lacks it: the section is left out, never filled from another Feed or Venue. Kalshi V1 maps `sports` and `politics`, so the Sports tab and the RWAs tab, which reads `politics`, have a Predictions section.
- A query searches. A next Venue searches with `useSearchEvents` when its descriptor supports search. That search is unpaginated (no `fetchMore`, `total` is the result count); Polymarket's paginated search is unchanged.
- An Explore refresh refetches only the active read. The next branch invalidates through the data service, so it reads the backend, and records triggers while inactive, so a Venue change never replays one.
- `usePredictTrendingSupported(surface)` tells a caller to leave a surface out rather than render it empty. `search` (the search Predictions pill) follows the descriptor's search support. `allSports` (the Sports tab's All Sports list) is legacy-only: its sports are Polymarket tags, not Feed keys. Predict availability stays the caller's own gate, as before.
- `PredictTrendingCarousel`, `PredictTrendingMarketCard`, `PredictTrendingSearchRow` and `PredictTrendingSkeleton` render the markets those hooks return, and `getPredictTrendingMarketAnalyticsProperties` gives a market's search analytics identity. Markets are the opaque `PredictTrendingMarket`: callers read `id` and hand the rest back. These components render the market they are given rather than switching on the Active Venue, because only the hooks mint markets. A next Venue's market renders the PredictNext Event card in the Polymarket layout: a card press opens the `event` intent, and a buy press opens the PredictNext Order Flow, which the carousel or card hosts. Both are refused for a market whose Venue is no longer the Active Venue. Explore's analytics are unchanged; a next Event reports its id and title, as it has no slug or tags.

## Browser URL autocomplete

Browser autocomplete reads from `searchResults/` instead of casting Explore markets back to `PredictMarket`:

- `usePredictSearchResults(query)` returns `PredictSearchResult` items with venue-neutral display fields (`id`, `title`, `subtitle`, `imageUrl`) and the `intent` that opens the result. It debounces the query to match Explore and reports loading while debouncing.
- The legacy branch uses Polymarket's `usePredictionsFeed` search, sharing Explore's query key, and maps each item in `internal/legacy/` to keep existing Browser params.
- A next Venue searches with `useSearchEvents` when its catalog supports search, keyed by Venue so a Venue change drops prior results on the same render. While the Active Venue resolves, or when search is unsupported, it returns no results and never loads so Browser omits its Predictions section.
- `PredictSearchResultRow` renders each result row, and Browser opens `result.intent` through `openPredict`.

`UrlAutocomplete`'s `PredictionsSearchResult` is `PredictSearchResult` plus its autocomplete category.

## Canonical decisions that remain

These apply to PredictNext's own contract and to the eventual Polymarket backend mapping:

- **Displayed Probability is not a quote.** A Venue-provided probability or mark is distinct from executable Ask and Bid Prices. An absent quote stays absent and never becomes zero.
- **Decimal share quantities.** Positions and sell intents use decimal-string shares. Kalshi's whole-contract sell restriction stays in Kalshi's implementation (see [ADR-0001](./adr/0001-unified-action-discriminated-order-contract.md)). Never round holdings at the public boundary.
- **Authoritative Trade direction.** Canonical `trade` Activity entries take their buy or sell Action from the backend's Order records rather than Kalshi's `outcomeSide`. See [the portfolio, Activity, and catalog contract](./canonical-portfolio-activity-catalog-contract.md).
- **Durable Order recovery references.** Before mutation dispatch, mobile writes a minimal safe dispatch journal (no credentials, approvals, or signed bodies) so relaunch, foreground, and reconnect can resume GET-only observation of unresolved Orders (see [ADR-0004](./adr/0004-signed-venue-profiles.md)).
- **Account caches clear on platform reset.** Kalshi account query keys stay Venue-only. `Engine.resetState` cancels in-flight account reads, removes cached results, and abandons in-flight Order commits. Lock/unlock, account switches, and sign-out/sign-in keep the cache. No raw identity, token, or PII enters a query key.

## Inputs for PRED-1356 (Polymarket backend adapter)

PRED-1374 found these legacy client-mapping issues. They belong to the backend adapter, not to client work during the transition:

- Gamma `outcomePrices` and `token.price` are displayed probability, not executable quotes. True Bid and Ask come from price or book data.
- Custom outcomes have no authoritative Yes/No mapping in the legacy code. Array position or label must not define the canonical side.
- Identifier meanings differ across mappers: Gamma Event ID, condition ID, CLOB token ID, and an outcome index that is sometimes named a token ID.
- The legacy Activity mapper drops transaction hashes and condition identity from claims, defaults missing time to now, and defaults missing money to zero. Read upstream records before that mapping.
- Legacy position traversal stops at a page cap without reporting completeness, so totals built from it are not complete for large portfolios.
- The legacy WebSocket price path turns missing or failed prices into zero.
- Activity row identity uses the `getPolymarketActivityId` composite. Decide whether to preserve it or replace it with an authoritative per-execution identifier.
- Redemption history can lack a resolution result. Decide whether the backend can join it authoritatively before relaxing the canonical Settlement contract.
- Existing filters, such as zero-payout redemption exclusion, are current product behavior.

The per-field sources and risks for the canonical Position, Portfolio Summary, and Activity fields are in [the Polymarket feasibility table](./canonical-portfolio-activity-catalog-contract.md#polymarket-feasibility-pred-1356).

## Resolved questions

- Launch scope: every surface that shows Polymarket today shows Kalshi at launch.
- Homepage: Homepage renders the Predict-owned `PredictHomeSection` from the entry point (PRED-1382). The UI Slots widget and contract registries are composition wiring. Engine init loads the contract registry and must not load the Predict UI. The section renders a UI Slot, so the widget registry loads while the entry point is still loading, and importing the entry point back from it would form a cycle.
- Venue descriptors: under PRED-1376, the Polymarket descriptor comes from client configuration and implemented behavior during staged delivery. The backend descriptor covers Kalshi until PRED-1356. Its wire shape is the [Venue catalog](./canonical-portfolio-activity-catalog-contract.md#venue-catalog).
