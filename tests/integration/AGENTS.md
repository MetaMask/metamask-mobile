# tests/integration/ — AGENTS.md

Agent index for **integration tests** (`app/**/*.integration.test.ts`). Jest tests that exercise real controller / provider / service code with the I/O boundary mocked. Pointers only; details live in the canonical skill, the shared strategy doc, and each domain’s `STRATEGY.md`.

---

## Scope

- **integration tests** — `app/**/*.integration.test.ts`. Tests that instantiate real controllers / providers / services and only mock the I/O boundary (SDK clients, network, native modules, keyring, websocket subscriptions). Shape B/C harnesses may also mock explicitly documented app-shell glue (Engine shim, navigation/runtime providers) when the real target chain still runs. Targeted at the bug class that today only e2e catches: bugs at the seam between controller behaviour and the app, where each piece works in isolation. Consume the [framework](#framework) (per-domain harnesses, dedicated jest config).

---

## Canonical guidance

- [Testing-layer policy](https://github.com/MetaMask/skills/blob/main/domains/testing/knowledge/testing-layers.md) — choose integration vs component-view, unit, or E2E by best fit.
- [`integration-test` skill](https://github.com/MetaMask/skills/tree/main/domains/testing/skills/integration-test) — workflow, decision tree, and golden rules.
- [`writing-tests.md`](https://github.com/MetaMask/skills/blob/main/domains/testing/skills/integration-test/references/writing-tests.md) — test structure, scenarios, and assertions.
- [`harness-extension.md`](https://github.com/MetaMask/skills/blob/main/domains/testing/skills/integration-test/references/harness-extension.md) — adding or extending a domain harness.
- [`reference.md`](https://github.com/MetaMask/skills/blob/main/domains/testing/skills/integration-test/references/reference.md) — run commands, self-review, failure diagnosis, and antipatterns.

## Framework

- Tests live beside production code as `*.integration.test.ts?(x)`.
- `jest.config.integration.js` owns suite discovery and runtime settings.
- Reusable setup lives in `tests/integration/harnesses/<domain>/`.
- **Every domain folder** should include a use-case matrix (`*-use-cases.md` or equivalent) mapping flows → primary test layer. Domain harness inventory (Real / Mocked / factory / returns / use when), rollout, and shape detail live in that folder’s `STRATEGY.md`. Shared four-layer rules stay in the root [`STRATEGY.md`](STRATEGY.md).
- Do **not** put domain Real/Mocked/factory detail in this file — open the domain `STRATEGY.md` instead.

---

## Domains

| Domain             | Folder                                                         | Strategy (harness inventory + rollout)                                               | Use-case matrix                                                                                                            |
| ------------------ | -------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| Perps              | [`harnesses/perps/`](harnesses/perps/)                         | [`harnesses/perps/STRATEGY.md`](harnesses/perps/STRATEGY.md)                         | [`harnesses/perps/perps-use-cases.md`](harnesses/perps/perps-use-cases.md)                                                 |
| Networks / Core UX | [`harnesses/networks/`](harnesses/networks/)                   | [`harnesses/networks/STRATEGY.md`](harnesses/networks/STRATEGY.md)                   | [`harnesses/networks/core-ux-use-cases.md`](harnesses/networks/core-ux-use-cases.md)                                       |
| Notifications      | [`harnesses/notifications/`](harnesses/notifications/)         | [`harnesses/notifications/STRATEGY.md`](harnesses/notifications/STRATEGY.md)         | [`harnesses/notifications/notifications-use-cases.md`](harnesses/notifications/notifications-use-cases.md)                 |
| Marketing consent  | [`harnesses/marketing-consent/`](harnesses/marketing-consent/) | [`harnesses/marketing-consent/STRATEGY.md`](harnesses/marketing-consent/STRATEGY.md) | [`harnesses/marketing-consent/marketing-consent-use-cases.md`](harnesses/marketing-consent/marketing-consent-use-cases.md) |

### PredictNext — [`harnesses/predict-next.ts`](harnesses/predict-next.ts)

- **Real:** `PredictMarketDataService`, `PredictPortfolioService`, `KalshiRemoteAdapter`, `PredictApiReadClient`, and both direct Engine service messengers
- **Mocked:** HTTP fetch and app-shell base URL/client version configuration
- **Factory:** `buildPredictNextIntegrationHarness(responder)`
- **Returns:** `{ messenger, marketDataService, portfolioService, fetchMock, getBearerTokenMock, destroy }`
- **Active Venue factory:** `buildPredictVenueIntegrationHarness({ persisted, geolocationWaitMs })`. Real `GeolocationApiService`, `GeolocationController` with its Engine-start init, and `PredictVenueController`; the geolocation HTTP fetch is mocked and stays pending until answered.
- **Returns:** `{ venueController, geolocationController, geolocationFetchMock, respondWithCountry, failGeolocation, persistedVenueState, destroy }`
- **Privacy recorder:** [`harnesses/predict-next-privacy.ts`](harnesses/predict-next-privacy.ts) `startPredictPrivacyRecorder()` records analytics, logs, traces, crash reports and local storage while a real PredictNext flow runs, then scans them for the fake values in `tests/helpers/predict/privacyCanaries.ts`. Used by `PredictNext/analytics/privacy.integration.test.ts`, which CI runs as the required `Predict privacy check` job.

### Rewards Money builder fee — [`harnesses/rewards-money-builder-fee.ts`](harnesses/rewards-money-builder-fee.ts)

- **Real:** `createMobileClientConfig` (the app's Perps client configuration, including the Hyperliquid mainnet builder address) and `RewardsController`'s trading-fee-grant matcher, including `getHyperliquidMainnetBuilderAddress`
- **Mocked:** the `RewardsControllerMessenger` stub (the `RewardsDataService:*` network boundary, injected — no module mock) and the app-shell glue the mobile infrastructure adapter imports (Engine, analytics, Sentry, trace, storage, stream manager, WebView signer bridge, formatters)
- **Factory:** `buildRewardsMoneyBuilderFeeHarness({ mainnetBuilderAddressOverride? })` — saves/restores the env it changes; builds a fresh controller per call, so tests construct it per test
- **Returns:** `{ clientConfig, configuredBuilderAddress, rewardsController, messenger, restoreEnvironment }`, plus `tradingFeeGrantResponse(builderCode)` and `TERMINAL_BUILDER_ADDRESS`
- **Use when:** asserting the RWDS-1675 seam — that the address the Perps client sends and the address the Rewards grant matcher accepts stay one configured source

---

## New domain — definition of done

When adding `harnesses/<domain>/` (or a new public harness for a domain):

1. **Harness file(s)** — Shape A (and B/C if needed) with a REAL/MOCKED header + factory. Authoring details: [`harness-extension.md`](https://github.com/MetaMask/skills/blob/main/domains/testing/skills/integration-test/references/harness-extension.md).
2. **Use-case matrix** — `*-use-cases.md` (or equivalent) mapping flows → primary test layer.
3. **Domain `STRATEGY.md`** — harness inventory (Real / Mocked / factory / returns / use when) plus any rollout / shape tables that do not fit the matrix. Update when the public harness boundary changes.
4. **Root [`STRATEGY.md`](STRATEGY.md)** — add a row to the domain table under “Domain strategy convention.”
5. **This file** — add a row to [Domains](#domains) (folder + strategy + matrix links only).

Do **not** create a separate checklist file at the integration root. Do **not** paste domain Real/Mocked detail here.

---

## Strategy documents

- [`STRATEGY.md`](STRATEGY.md) — Shared four-layer testing strategy, harness shapes (A–D), coverage targets, folder convention. Domain rollouts and harness inventories do **not** live here.
- [`coverage.svg`](coverage.svg) — Diagram showing which test type runs real code at each layer of the stack.

Domain strategy + inventory: see [Domains](#domains).
