# Dual-stack closure: composition allowlist and PRED-1356 deletion checklist

Every external product caller imports Predict only through the PredictNext entry point (`app/components/UI/PredictNext/index.ts`). This page supports the Polymarket backend migration (`PRED-1356`), which moves Polymarket onto PredictNext and deletes the legacy lane. It records:

1. the **composition allowlist** of files outside Predict that may still import Predict internals, and why,
2. what the **structural scans** prove about closure and what they do not,
3. the **deletion checklist** that switches `polymarket` from `legacy` to `next` and deletes legacy code without changing product callers.

[ADR-0002](./adr/0002-permanent-public-api-private-legacy.md) states the rule that named composition wiring can be deleted without changing external imports, public types, supported interactions, or visible behavior. This page is that inventory.

## The fence

`scripts/eslint-predict-boundary-zones.js` fences `app/` with `import-x/no-restricted-paths`. Outside `UI/Predict/` and `UI/PredictNext/`, files may import only `app/components/UI/PredictNext/index.ts`. Two lists control exceptions:

- `predictImportBurndownFiles` is empty and must stay empty.
- `predictCompositionFiles` holds the named composition wiring grouped below. It shrinks to the permanent PredictNext Engine group when `PRED-1356` removes legacy Polymarket.

`scripts/eslint-predict-boundary-zones.test.ts` fails if a burn-down entry returns, if a composition file stops importing Predict internals, or if a group or non-test composition file is missing from its checked fixture copy (`scripts/__fixtures__/composition-allowlist.fixture.md`). Keep this page and that fixture in sync whenever `predictCompositionGroups` changes.

## The composition allowlist

Each group matches a key of `predictCompositionGroups`. The `PRED-1356` column says what happens to each file. Tests next to a file follow that file.

Never expand `legacyController` or `legacyTransactionHooks` for Kalshi or MetaMask Pay verification. Use shared code for verification only if PredictNext cannot own the check.

### `legacyController`: legacy controller init, types, messenger, and persistence

| File                                                               | Imports                                               | PRED-1356                                                                         |
| ------------------------------------------------------------------ | ----------------------------------------------------- | --------------------------------------------------------------------------------- |
| `app/core/Engine/controllers/predict-controller/index.ts`          | `Predict/controllers/PredictController`               | Delete. Remove `PredictController: predictControllerInit` from `Engine.ts`.       |
| `app/core/Engine/messengers/predict-controller-messenger/index.ts` | `Predict/controllers/PredictController`               | Delete. Remove its `MESSENGER_FACTORIES` entry in `messengers/index.ts`.          |
| `app/core/Engine/types.ts`                                         | `PredictController` and its actions, events and state | Remove the legacy entries. The PredictNext entries stay, see `predictNextEngine`. |

Wiring outside the fence that goes with it (no Predict import, so the import scan cannot list these files):

- `app/core/Engine/Engine.ts` (`predictController` in context, `PredictController.state` in `Engine.state`, and `PredictController` reset).
- `app/core/Engine/constants.ts` (`'PredictController:stateChange'` in background-state change events).
- **Persistence.** `PredictController` persists `accountMeta` (`persist: true`). Add a store migration that deletes `engine.backgroundState.PredictController`, and remove its deletion line in `app/util/logs/index.ts`.
- `app/util/test/initial-background-state.json` (the `PredictController` fixture).

### `legacyTransactionHooks`: transaction-pay `PolymarketCallbacks`, signing, and publish hooks

| File                                                                             | Imports                                                                 | PRED-1356                                                                                                                                                                                            |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/core/Engine/controllers/transaction-pay-controller/polymarket-callbacks.ts` | `Predict/providers/polymarket/depositWallet`, `Predict/providers/types` | Replace with callbacks backed by the PredictNext Polymarket funding flow, or delete if that flow no longer uses transaction-pay. `transaction-pay-controller-init.ts` registers it as `polymarket:`. |
| `app/core/Engine/wallet-init/messengers/transaction-controller-messenger.ts`     | `Predict/controllers/PredictController-method-action-types`             | Remove the `PredictController:beforePublish`, `:beforeSign`, and `:publish` delegations.                                                                                                             |

Outside the fence, `app/util/transactions/hooks/index.ts` calls those three actions in `beforePublishHook`, `beforeSignHook`, and `publishHook`. Remove the calls together with the delegations or the hooks throw on unregistered actions. `get-balance-callback.ts` reads `Engine.context.PredictController.state.balances` for `predictWithdraw` and must move with the withdraw flow.

### `legacyConfirmations`: legacy Polymarket confirmations and the pay-with Predict source

Deposit, withdraw, and claim confirmations, the pay-with Predict section and modal, Money's Predict deposit, the Polymarket sub-account and post-quote hooks, and their metrics. Their only PredictNext dependency is the legacy availability gate (`usePredictLegacyDeposit`).

| File                                                                                                                        |
| --------------------------------------------------------------------------------------------------------------------------- |
| `app/components/Views/confirmations/components/modals/pay-with-modal/pay-with-modal.tsx`                                    |
| `app/components/Views/confirmations/components/predict-confirmations/predict-claim-amount/predict-claim-amount.tsx`         |
| `app/components/Views/confirmations/components/predict-confirmations/predict-claim-footer/predict-claim-footer.tsx`         |
| `app/components/Views/confirmations/components/predict-confirmations/predict-withdraw-balance/predict-withdraw-balance.tsx` |
| `app/components/Views/confirmations/components/rows/predict-account-picker-row/predict-account-picker-row.tsx`              |
| `app/components/Views/confirmations/hooks/gas/usePredictWithdrawGasFeeToken.ts`                                             |
| `app/components/Views/confirmations/hooks/metrics/usePredictClaimConfirmationMetrics.ts`                                    |
| `app/components/Views/confirmations/hooks/pay/sections/usePayWithCryptoSection.ts`                                          |
| `app/components/Views/confirmations/hooks/pay/sections/usePayWithPredictSection.tsx`                                        |
| `app/components/Views/confirmations/hooks/pay/useMoneyPredictDeposit.ts`                                                    |
| `app/components/Views/confirmations/hooks/pay/usePaySectionSourceMetrics.ts`                                                |
| `app/components/Views/confirmations/hooks/pay/useTransactionPayBalance.ts`                                                  |
| `app/components/Views/confirmations/hooks/pay/useTransactionPayPostQuote.ts`                                                |
| `app/components/Views/confirmations/hooks/transactions/usePredictSubAccounts.ts`                                            |

Tests that mock legacy hooks for those files: `pay-with-modal.test.tsx`, `predict-claim-amount.test.tsx`, `predict-withdraw-balance.test.tsx`, `usePayWithCryptoSection.test.tsx`, `usePayWithPredictSection.test.tsx`, `useMoneyPredictDeposit.test.ts`, `usePaySectionSourceMetrics.test.ts`, `useTransactionPayBalance.test.ts`, `useTransactionPayMetrics.test.ts`, `useTransactionPayPostQuote.test.ts`, `usePredictSubAccounts.test.ts`, and `useTransactionCustomAmount.test.ts`.

In `PRED-1356`, these move to canonical funding and operation contracts (`PRED-1389` criteria). Confirmations render from a Funding Plan rather than Polymarket proxy addresses, Polygon constants, or legacy account state. This is the one group whose removal edits code outside Predict, because confirmations are the composition layer of a money flow. Whether `predict-confirmations/` moves into PredictNext or remains a renderer for a canonical plan is a `PRED-1356` call.

### `toastRegistration`: legacy toast registration

| File                             | Imports                                                                                                                                                | PRED-1356                                                                                                                                                 |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/components/Nav/App/App.tsx` | `Predict/hooks/usePredictToastRegistrations`, `PredictNext/notifications` (`usePredictOrderToastRegistrations`, `usePredictDepositToastRegistrations`) | Remove `usePredictToastRegistrations` and its spread. Keep `usePredictOrderToastRegistrations` and `usePredictDepositToastRegistrations` for both Venues. |

Both registrations stay mounted outside the Predict navigator regardless of Active Venue. The PredictNext import uses `PredictNext/notifications` instead of the entry point because `App.tsx` loads with the Engine.

### `navigatorRegistration`: navigator registration

| File                                        | Imports                                                                                                                  | PRED-1356                                                                                                                                                            |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/components/Nav/Main/MainNavigator.tsx` | `Predict` (`PredictModalStack`, `PredictPreviewSheetProvider`), entry point (`PredictRoot`, `selectPredictAvailability`) | Replace `PredictModalStack` and `PredictPreviewSheetProvider` with their PredictNext counterparts, or drop them. `PredictRoot` and `selectPredictAvailability` stay. |

Outside the fence, `Routes.PREDICT.*` (`app/constants/navigation/Routes.ts`) and the `Predict*` entries in `app/core/NavigationService/types.ts` name legacy routes. Delete them once `PredictAppRouteParamList` no longer lists them.

### `uiSlotsRegistries`: UI Slots contract and widget registries

| File                                            | Imports                                                  | PRED-1356                                                                                                                                                                                                  |
| ----------------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/components/UI/UiSlots/contractRegistry.ts` | `Predict/uiSlots/contracts/v1`                           | Point at the contracts' new home if they move under PredictNext. Engine init loads this file, so it must never import the entry point, which loads legacy routes, confirmations, and back into the Engine. |
| `app/components/UI/UiSlots/registry.ts`         | `PredictNext/homeSection/PredictDiscoveryListSlotWidget` | Unchanged. The widget already switches on the Active Venue.                                                                                                                                                |

### `kalshiKycSigning`: Kalshi KYC request signer

| File                                                        | Imports                                                                                                                      |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `app/components/UI/KYC/Kalshi/kalshiVendorRequestSigner.ts` | `PredictNext/adapters/remote/kalshiOnboardingSigner`, `PredictNext/auth/p256DeviceKey`, `PredictNext/auth/venueAuthProfiles` |

`VendorOnboardingController` asks this signer for the `Venue-Authorization` values kyc-api forwards to the relay. Engine init injects it, so the file imports the signing modules directly. The PredictNext entry point loads the Predict UI and would cycle through Engine init.

### `predictNextEngine`: PredictNext Engine services and their messengers

| File                                                                  | Wires                                                                          |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `app/core/Engine/controllers/predict-service-init.ts`                 | Market data, live data, portfolio, order and funding services, Kalshi adapters |
| `app/core/Engine/controllers/predict-device-auth-service-init.ts`     | Kalshi device auth (A2T) and the bundled auth profile                          |
| `app/core/Engine/controllers/predict-venue-controller-init.ts`        | `PredictVenueController` (Active Venue, persisted preference)                  |
| `app/core/Engine/messengers/predict-market-data-service-messenger.ts` | Market data messenger                                                          |
| `app/core/Engine/messengers/predict-live-data-service-messenger.ts`   | Live data messenger                                                            |
| `app/core/Engine/messengers/predict-portfolio-service-messenger.ts`   | Portfolio messenger                                                            |
| `app/core/Engine/messengers/predict-order-service-messenger.ts`       | Order messenger                                                                |
| `app/core/Engine/messengers/predict-funding-service-messenger.ts`     | Funding messenger                                                              |
| `app/core/Engine/messengers/predict-device-auth-service-messenger.ts` | Device auth messenger                                                          |
| `app/core/Engine/messengers/predict-venue-controller-messenger.ts`    | Venue controller messenger                                                     |

`PRED-1356` keeps this permanent composition root and adds the Polymarket adapter beside `KalshiRemoteAdapter` in `predict-service-init.ts`.

### `predictLegacyRelayFiles`: legacy imports of PredictNext

Legacy Predict cannot import PredictNext, including its entry point. These exceptions cover only the listed files, not their directories. ESLint checks imports, including type imports, but not `jest.mock` calls. Delete each exception with its legacy screen or test in `PRED-1356`.

| File                                                                                       | Imports                                                                              | Reason                                                                                                 |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `app/components/UI/Predict/components/PredictHeaderStacked/PredictHeaderStacked.tsx`       | `PredictNext/venueSelection/index.ts`                                                | The Venue picker bypasses the entry point to avoid a cycle through `PredictRoot` and `Predict/routes`. |
| `app/components/UI/Predict/views/PredictFeed/PredictFeed.tsx`                              | `PredictNext/venueSelection/index.ts`                                                | The Feed header avoids the same picker cycle.                                                          |
| `app/components/UI/Predict/components/PredictUnavailable/PredictUnavailable.tsx`           | `PredictNext/venueSelection/index.ts`                                                | The region-block sheet uses the Venue selector's switch API.                                           |
| `app/components/UI/Predict/components/PredictUnavailable/PredictUnavailable.view.test.tsx` | `PredictNext/views/PredictHome/PredictHome.testIds.ts`                               | The region-block journey asserts the Kalshi home opens.                                                |
| `app/components/UI/Predict/views/PredictHome/PredictHome.view.test.tsx`                    | `PredictNext/venueSelection/index.ts`                                                | The Home journey uses the picker test IDs.                                                             |
| `app/components/UI/Predict/routes/PredictMarketListRoute.tsx`                              | `PredictNext/navigation/PredictNextStack.tsx`, `PredictNext/implementation/index.ts` | The route switches between the legacy and PredictNext stacks.                                          |
| `app/components/UI/Predict/routes/PredictMarketListRoute.test.tsx`                         | `PredictNext/config/predictConfig.ts`                                                | The route test imports the config type.                                                                |

## Structural scans

Run `node scripts/predict-closure-scan.js` (add `--json` for full file lists) to check four closure invariants across tracked files in `app/` and `tests/` outside the two Predict trees. The scan resolves every relative `import`, `export`, `require`, `import()`, and `jest.mock` specifier and exits non-zero if a production file outside the allowlist imports a Predict internal.

| Scan                 | Proves                                                                                                          | Does not prove                                                                                                      | Runtime coverage                                                                         |
| -------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Tracked-file imports | No production file outside the allowlist names a Predict module other than the entry point.                     | Dynamic specifiers or paths reached through the entry point. Test `jest.mock` paths still couple to file locations. | ESLint fence on every PR and the cross-surface journey test.                             |
| Route names          | No product caller navigates to a legacy Predict screen by name; every entry uses an intent.                     | Where intents and deep links resolve at runtime, or dynamically built route strings.                                | Cross-surface journey test and deep-link tests.                                          |
| Messenger names      | No product caller reaches a Predict controller or service directly through the Engine messenger.                | Computed action strings or runtime registration.                                                                    | Engine init and messenger tests, plus the journey test proving the inactive stack idles. |
| Transaction enums    | No Kalshi path reuses legacy `TransactionType.predict*` values, and lists every file to revisit in `PRED-1356`. | Whether legacy classifications fit the future PredictNext Polymarket funding flow.                                  | Existing confirmation and Activity tests.                                                |

Every public API chooses its branch at runtime from `selectActiveVenue`. The cross-surface journey (`app/components/UI/PredictNext/closure/PredictCrossSurface.view.test.tsx`, renderer `tests/component-view/renderers/predictCrossSurface.tsx`) mounts BalanceBreakdown, Homepage Predictions, Explore Sports, Browser URL autocomplete, Predictions Activity, and the root `Predict` route on one store, switches Venue through the picker from Polymarket to Kalshi and back, and asserts that every surface swaps cleanly while the inactive stack makes zero reads.

## PRED-1356 deletion checklist

Goal: change `polymarket: 'legacy'` to `polymarket: 'next'` and delete legacy code without editing any product caller outside `UI/Predict/`, `UI/PredictNext/`, and the composition allowlist.

### 0. Before

- [ ] The PredictNext Polymarket adapter serves the canonical contract (catalog, Feeds, search, Positions, Portfolio Summary, Activity, Orders) per [the feasibility table](./canonical-portfolio-activity-catalog-contract.md#polymarket-feasibility-pred-1356) and [Inputs for PRED-1356](./public-api-contract.md#inputs-for-pred-1356-polymarket-backend-adapter).
- [ ] Replace `POLYMARKET_STATIC_VENUE_CATALOG` (`config/venueCatalogs.ts`) with the backend venue catalog, including Polymarket Feed Screens and Home sections.
- [ ] The Polymarket adapter emits full-game moneyline Markets in a `choice` group under `moneyline` and `full_game` with `gameSelection` on the matching Outcomes for Game cards and dual-team charts.
- [ ] Polymarket funding (deposit, withdraw, claim) has a `next` flow and a `PREDICT_FUNDING_IMPLEMENTATIONS.next` entry.

### 1. Flip the map

- [ ] Change `polymarket: 'legacy'` to `polymarket: 'next'` in `implementation/venueImplementations.ts`.
- [ ] Run the cross-surface journey with Polymarket fixtures served through PredictNext services instead of `Engine.context.PredictController`.
- [ ] Verify `git diff --stat` touches nothing outside `UI/Predict/`, `UI/PredictNext/`, and the allowlist, and `node scripts/predict-closure-scan.js` reports zero production files outside the lists.

### 2. Delete each public API's legacy branch inside PredictNext

Each item is an `internal/legacy/` folder plus the `legacy` arm of a `PredictImplementationSwitch` or projection hook. Public signatures do not change.

| Public API                                                                                                 | Legacy branch to delete                                                                                                                              |
| ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PredictRoot`                                                                                              | `legacy={<LegacyPredictScreenStack />}` (`Predict/routes`)                                                                                           |
| `selectPredictAvailability`, `usePredictAvailability`                                                      | The `selectPredictEnabledFlag` arm, then the `predictTradingEnabled` flag ([flag semantics](./active-venue.md#flag-semantics-during-the-transition)) |
| `openPredict`, `usePredictEntryActions`, `parsePredictLink`, `resolvePredictLinkFromStore`                 | `navigation/entry/internal/legacy/` (`resolveLegacyIntent`), `createLegacyPredictEventRef`                                                           |
| `PredictHomeSection`, UI Slot widget                                                                       | `legacy={<PredictionsSection />}` and `Predict/homeSection/`                                                                                         |
| `PredictTrending*`, `usePredictTrendingFeed`, `usePredictSportsMarketsFeed`, `usePredictTrendingSupported` | `trending/internal/legacyMarkets.ts`, `Predict/trending/`, the `allSports` legacy-only surface                                                       |
| `usePredictSearchResults`, `PredictSearchResultRow`                                                        | `searchResults/internal/legacy/`                                                                                                                     |
| `usePredictPortfolioValue`                                                                                 | `portfolio/internal/legacy/`                                                                                                                         |
| `usePredictActivityItems`, `usePredictActivityDetailsItem`, `PredictActivityDetails`                       | `activity/internal/legacy/` (mappers and details templates)                                                                                          |
| `usePredictLegacyDeposit`, `usePredictLegacyDepositEligibility`                                            | Replace with the `next` funding gate under the same names, or rename at the four callers listed in step 4                                            |
| `usePredictCampaignEligibility`, `createPredictCampaignEventRef`                                           | The legacy eligibility arm; `campaignVenues.ts` keeps naming Polymarket                                                                              |
| `PredictEventProperties`, `PredictEventValues`                                                             | Keep; values are permanent                                                                                                                           |

- [ ] Delete `expectInactiveHookHasNoSideEffects` tests (`implementation/inactiveHook.testUtils.ts`) that only prove a legacy hook idles.
- [ ] Keep `PredictImplementationSwitch` (it still remounts on a Venue change) or inline it.

### 3. Delete the composition wiring

- [ ] `legacyController`: delete the init and messenger files, remove entries from `Engine.ts`, `types.ts`, `messengers/index.ts`, and `constants.ts`, add the store migration dropping `PredictController` state, and remove the state-log deletion and test fixture.
- [ ] `legacyTransactionHooks`: replace or delete `polymarket-callbacks.ts`, remove the three delegations from `transaction-controller-messenger.ts` and the three calls from `util/transactions/hooks/index.ts` together, and move `get-balance-callback.ts`'s `predictWithdraw` source.
- [ ] `toastRegistration`: remove `usePredictToastRegistrations` from `App.tsx`.
- [ ] `navigatorRegistration`: replace `PredictModalStack` and `PredictPreviewSheetProvider` in `MainNavigator.tsx`, then delete legacy `Routes.PREDICT.*` names and their `NavigationService` param types.
- [ ] `uiSlotsRegistries`: repoint `contractRegistry.ts` if the contracts move.
- [ ] `legacyConfirmations`: move to canonical funding contracts (`PRED-1389` criteria) and re-check `TransactionType.predict*` classifications.
- [ ] Delete `app/components/UI/Predict/` and remove `PREDICT_DIR` from the fence. Remove each allowlist entry from `scripts/eslint-predict-boundary-zones.js`, this page, and the test fixture as its wiring disappears.

### 4. Product callers: expected diff is empty

Run `node scripts/predict-closure-scan.js --json` (`entryPointOnly`) to inspect the current product callers. None should change unless `PRED-1356` renames `usePredictLegacyDeposit`, which touches four callers (`MoneyTransferSheet.tsx`, `usePayWithPredictSection.tsx`, `useMoneyPredictDeposit.ts`, and its test).

Test-only coupling (`testOnly` in the scan) includes unit tests that `jest.mock` internal file paths, `tests/component-view` fixtures and renderers, `tests/integration/harnesses/predict-next.ts`, and Appium page objects under `tests/page-objects/`. Expect those tests to update when files move.
