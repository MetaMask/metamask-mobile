# Marketing consent integration strategy

Domain rollout and shape detail for **marketing consent** (Engagement). Shared
four-layer rules live in [`../../STRATEGY.md`](../../STRATEGY.md). Use-case →
layer assignments live in [`marketing-consent-use-cases.md`](marketing-consent-use-cases.md).

## TL;DR

Integration for marketing consent proves the full client consent chain —
the `AnalyticsController` consent state machine, `MarketingConsentSyncService`
reconciliation and writes to Authenticated User Storage (AUS), the
`marketingAttribution` sagas, and the `has_marketing_consent` identify trait
gated on MetaMetrics (the AND rule) — as one chain, with only the
network/storage boundaries mocked.

## What is wired

- **Wired for real** — `AnalyticsController` consent state machine and its
  `identify` / `trackEvent` consent gating; `MarketingConsentSyncService`
  (AUS reconciliation, pending-write flushing, disabling AUS marketing
  notification channels on opt-out, reverting to AUS on write failure) on its
  production messenger layout (`getMarketingConsentSyncServiceMessenger`);
  the app `analytics` entry point and its queue manager; the
  `marketingAttribution` sagas (`watchMarketingAttributionOnConsentChange` +
  `watchMarketingAttributionOnControllerConsent`); and the real `security` /
  `engine` / `attribution` reducers with Engine → Redux state sync
  (`updateBgState`).
- **Mocked boundaries** — `platformAdapter` (Segment/Braze HTTP),
  `AuthenticatedUserStorageService` messenger actions,
  `AuthenticationController:getState`, `KeyringController:getState`, and the
  documented app-shell shims (`Engine`, `store`, `analyticsId`).

## Marketing consent harness shapes

Shape B (app-flow) is the primary shape: the bug surface IS the seam between
the store, the sagas, `MarketingConsentSyncService`, and `AnalyticsController`.
A Shape A slice (controller + sync service) covers the consent machine and AUS
reconciliation directly.

| Layer of the stack                                                                                     | Shape B: app flow | Shape A: controller + sync service |
| ------------------------------------------------------------------------------------------------------ | ----------------- | ---------------------------------- |
| `@metamask/analytics-controller` (`AnalyticsController` + selectors)                                   | ✓ real            | ✓ real                             |
| `@metamask/marketing-consent-sync-service` (`MarketingConsentSyncService` + production messenger)      | ✓ real            | ✓ real                             |
| Production messenger layout (`AnalyticsController` + `MarketingConsentSyncService` on root messenger)  | ✓ real            | ✓ real                             |
| `app/util/analytics/analytics.ts` (queue manager + consent mapping)                                    | ✓ real            | ✗ (the singleton is unit-covered)  |
| `marketingAttribution` sagas (`watchMarketingAttributionOnConsentChange` + controller-consent watcher) | ✓ real            | ✗                                  |
| Real Redux reducers (`security`, `engine`, `attribution`) + real selectors                             | ✓ real            | ✓ real (security slice)            |
| Engine → Redux state sync (`updateBgState` mechanism)                                                  | ✓ real            | ✓ real                             |
| `platformAdapter` (Segment/Braze HTTP)                                                                 | mocked            | mocked                             |
| `AuthenticatedUserStorageService` / `AuthenticationController` / `KeyringController` messenger actions | mocked            | mocked                             |
| Engine module (controller messenger, state read)                                                       | shimmed           | shimmed                            |
| `app/store` singleton + `analyticsId` MMKV storage                                                     | shimmed           | n/a                                |
| Settings screen / hooks                                                                                | ✗ (CV owns)       | ✗ (CV owns)                        |

The Engine / store / `analyticsId` shims are the documented app-shell glue:
the real target chain (saga → `MarketingConsentSyncService` →
`AnalyticsController` / AUS, and `analytics` → queue → messenger → controller →
adapter) still runs.

## Harness inventory

When a harness is added or its public boundary changes, update this section.
Follow the central [`harness-extension.md`](https://github.com/MetaMask/skills/blob/main/domains/testing/skills/integration-test/references/harness-extension.md) workflow rather than
documenting authoring rules here. Shared agent index: [`../../AGENTS.md`](../../AGENTS.md).

### Marketing consent — [`marketing-consent.ts`](marketing-consent.ts)

- **Shape:** A + B — controller/service harness plus the real app flow (sagas)
- **Real:** `AnalyticsController` (from `@metamask/analytics-controller`) and
  `MarketingConsentSyncService` (from `@metamask/marketing-consent-sync-service`)
  on their production messenger layouts; the app `analytics` singleton and its
  queue manager (required fresh per build via `jest.isolateModulesAsync` so the
  singleton binds to this build's messenger);
  `watchMarketingAttributionOnConsentChange` and
  `watchMarketingAttributionOnControllerConsent` mounted on the store's saga
  middleware; real `security` / `engine` / `attribution` reducers; real
  `OAuthService.updateMarketingOptInStatus`
- **Mocked:** `platformAdapter` (Segment/Braze); `global fetch` (auth-server
  marketing opt-in POST API);
  `AuthenticatedUserStorageService` messenger actions (`invalidateQueries`,
  `getMarketingConsent`, `putMarketingConsent`, `getNotificationPreferences`,
  `putNotificationPreferences`); `AuthenticationController:getState` and
  `KeyringController:getState`; the `app/core/Engine/Engine` module (+ its index
  re-export) — seedless `getAccessToken`, `controllerMessenger`, `state`; the
  `app/store` singleton (`getState` → this build's store);
  `app/util/analytics/analyticsId` (MMKV)
- **Factory:** `await buildMarketingConsentHarness({ persistedControllerState?, persistedSecurityState?, remoteMarketingConsent?, isSignedIn?, isUnlocked?, seedlessAccessToken? })`
- **Returns:** `{ analyticsController, marketingConsentSyncService, controllerMessenger, rootMessenger, analytics, oauthService, store, marketingOptInCalls(), setAuthServerResponse(override), waitFor(condition, timeoutMs?), mocks: { platformAdapter, aus, fetch, getAccessToken } }`
- **Constants:** `HARNESS_ANALYTICS_ID` (UUIDv4), `HARNESS_SEEDLESS_ACCESS_TOKEN`, `AUTH_SERVER_MARKETING_OPT_IN_URL`
- **Singleton handling:** the analytics singleton is re-required per build
  inside `jest.isolateModulesAsync`, so every build gets a fresh queue bound
  to its own messenger — no cross-test leak. The Engine → Redux mirror
  (`updateBgState`) keeps selectors honest inside the sagas.
- **Use when:** proving a consent decision survives the store → saga →
  `MarketingConsentSyncService` → `AnalyticsController` / AUS chain, and that
  the trait honours the AND rule.
  Smoke: [`marketing-consent.integration.test.ts`](marketing-consent.integration.test.ts)
- **Use cases:** see [`marketing-consent-use-cases.md`](marketing-consent-use-cases.md) (`MC-*`)

## Coverage plan (summary)

Driven by [`marketing-consent-use-cases.md`](marketing-consent-use-cases.md):
(see the matrix file for the authoritative list):

| Area                                                      |   E2E | Integration |    CV |  Unit | Total |
| --------------------------------------------------------- | ----: | ----------: | ----: | ----: | ----: |
| Consent persistence (security slice ↔ controller ↔ AUS) |       |           2 |       |       |     2 |
| `has_marketing_consent` trait (AND rule)                  |       |           1 |       |       |     1 |
| Remote consent sync (AUS channels + failure revert)       |       |           2 |       |       |     2 |
| Restart rehydration                                       |       |           1 |       |       |     1 |
| **Total (current matrix)**                                | **0** |       **6** | **0** | **0** | **6** |

Integration owns the consent chain end to end; CV owns the screens and sheets
that drive the toggles; no E2E is justified — there is no device or native
boundary in the consent flows.

## Optional follow-on (not in current matrix)

- `resetMarketingConsentDecision` driven from wallet reset / account deletion
  journeys once those flows expose a seam to drive.

## How to add a marketing-consent integration test

```ts
import { buildMarketingConsentHarness } from '../../../../../tests/integration/harnesses/marketing-consent/marketing-consent';
import { setDataCollectionForMarketing } from '../../../../../app/actions/security';

describe('My consent flow', () => {
  it('drives the real chain', async () => {
    const harness = await buildMarketingConsentHarness();

    harness.store.dispatch(setDataCollectionForMarketing(false));
    await harness.waitFor(
      () =>
        harness.analyticsController.state.marketingConsentDecisionMade === true,
    );

    expect(harness.mocks.aus.putMarketingConsent).toHaveBeenCalledWith(
      { marketingConsentEnabled: false },
      'mobile',
    );
  });
});
```

The harness mocks the network / storage / Engine-shell boundary; the rest runs
real. See [Harness inventory](#harness-inventory) above and the central
[`integration-test` skill](https://github.com/MetaMask/skills/tree/main/domains/testing/skills/integration-test)
for authoring rules.

## Files in this folder

```
harnesses/marketing-consent/
├── marketing-consent.ts                       Shape A+B: controller + app-flow harness
├── marketing-consent.integration.test.ts      consent-chain integration tests
├── marketing-consent-use-cases.md             every marketing-consent use case → primary layer
└── STRATEGY.md                                this file
```
