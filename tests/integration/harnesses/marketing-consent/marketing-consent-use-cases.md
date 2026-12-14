# Marketing consent use-case matrix

What the marketing-consent flows look like, and which test layer is responsible
for proving them. Main happy paths first; edge cases live inside those tests.

Layer notation: **U** = Unit, **I** = Integration (Shape A = controller/service
harness, B = app-flow harness), **CV** = Component view. Primary layer is
**bold**.

Shared four-layer model: [`../../STRATEGY.md`](../../STRATEGY.md). Domain
rollout and shape detail: [`STRATEGY.md`](STRATEGY.md).

---

## Marketing consent wiring

`AnalyticsController` is the sole persisted local consent state
(`optedInToMarketing` / `marketingConsentDecisionMade` /
`marketingConsentSyncPending`). `MarketingConsentSyncService` reconciles local
consent with Authenticated User Storage (AUS), turns off AUS marketing
notification channels before writing an opt-out, and reverts local consent to
AUS when a write fails. The `marketingAttribution` sagas route UI Redux
consent actions through `MarketingConsentSyncService` and clear persisted
attribution when consent is revoked. The `has_marketing_consent` identify trait
is gated on MetaMetrics being opted in (the AND rule).

| ID              | Use case                                                                                                                                   | U   | I     | CV                                                                                           | Coverage notes                                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --- | ----- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| MC-CONSENT-ON   | Marketing toggle on → consent persists in AnalyticsController and syncs to AUS through the real saga                                       |     | **✓** | Toggle rendering + sheet flow (existing `MetaMetricsAndDataCollectionSection.view.test.tsx`) | Shape B: real redux → saga → `MarketingConsentSyncService` → `AnalyticsController` / AUS; Engine mirror kept in sync. |
| MC-CONSENT-OFF  | Marketing toggle off → opt-out persists, syncs to AUS, and clears persisted attribution                                                    |     | **✓** | Toggle rendering + data-collection sheet (existing CV coverage)                              | Shape B; pins the controller-consent watcher's `clearAttribution` on opt-out.                                         |
| MC-TRAIT-AND    | `has_marketing_consent` identify trait follows MetaMetrics (the AND rule): suppressed while opted out, delivered once opted in             |     | **✓** |                                                                                              | Shape A at the controller seam: `identify` is gated on the product opt-in; trait + consent context asserted.          |
| MC-AUS-CHANNELS | Opting out turns off AUS marketing notification channels before writing `marketingConsentEnabled: false` to AUS                            |     | **✓** |                                                                                              | Shape A on real `MarketingConsentSyncService`; pins notification-channel disable before consent write.                |
| MC-AUS-REVERT   | AUS consent write fails → rejects and reverts local `AnalyticsController` consent back to the value held by AUS                            |     | **✓** |                                                                                              | Shape A: failed `putMarketingConsent` triggers revert/re-read so AUS stays authoritative.                             |
| MC-OAUTH-WRITE  | Social-login opt-in/opt-out → `OAuthService.updateMarketingOptInStatus` POSTs with seedless token; failed write keeps local consent intact |     | **✓** | `ChoosePassword.view.test.tsx`, `MetaMetricsAndDataCollectionSection.view.test.tsx`          | Shape A on real `OAuthService` + mocked `fetch`; pins HubSpot sync write and non-reverting failure behavior.          |
| MC-REHYDRATE    | Restart → consent rehydrates from persisted controller state and the AND rule still applies                                                |     | **✓** |                                                                                              | Shape A: fresh controller from persisted state + synced AUS record; identify flows post-restart.                      |

---

## Deliberately not in this matrix (owned elsewhere)

| Concern                                                                                      | Owner                                                                              |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Settings screen composition, switch states, data-collection sheet flow                       | CV — `MetaMetricsAndDataCollectionSection.view.test.tsx`                           |
| The `analytics` helper's queue wrapper details (enrichment, error swallowing)                | Unit — `app/util/analytics/analytics.test.ts`                                      |
| Saga effect ordering with mocked Engine messenger                                            | Unit — `app/store/sagas/marketingAttribution.test.ts`                              |
| `MarketingConsentSyncService` init & messenger delegation                                    | Unit — `app/core/Engine/controllers/marketing-consent-sync-service-init.test.ts`   |
| `withMobileAnalyticsControllerState` rehydration normalization (MMKV analyticsId preference) | Unit — `app/core/Engine/wallet-init/instance-options/analytics-controller.test.ts` |
| Consent prompts during onboarding (OptinMetrics / ExperienceEnhancer screens)                | CV — existing screen tests                                                         |
