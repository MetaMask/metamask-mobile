# PredictNext

PredictNext is the prediction-markets module for MetaMask Mobile. Its first production Venue is Kalshi. It runs beside the legacy `Predict/` implementation, which continues to serve Polymarket until the Polymarket adapter moves to the MetaMask Predict backend.

Code outside Predict imports only [`index.ts`](./index.ts), the Venue-neutral public API. During the dual-codebase period, that API routes Kalshi to PredictNext and passes Polymarket through to unchanged legacy code. See [ADR-0002](./docs/adr/0002-permanent-public-api-private-legacy.md).

```text
Product UI
  -> React integration
    -> product services
      -> Kalshi remote Venue adapter
        -> MetaMask Predict backend
          -> Kalshi
```

## Documentation

- [`AGENTS.md`](./AGENTS.md). Instructions, scope, sources of truth, and test harness paths.
- [`CONTEXT.md`](./CONTEXT.md). Canonical Predict domain glossary.
- [`docs/architecture.md`](./docs/architecture.md). Layer boundaries, trust boundaries, state ownership, and failure boundaries.
- [`docs/canonical-read-model-and-api.md`](./docs/canonical-read-model-and-api.md). Cross-repo public read model, REST routes, and live-data stream contract.
- [`docs/canonical-portfolio-activity-catalog-contract.md`](./docs/canonical-portfolio-activity-catalog-contract.md). Cross-repo Position, Portfolio Summary, Activity, and Venue catalog contract.
- [`docs/public-api-contract.md`](./docs/public-api-contract.md). External caller contract, entry intents, funding gates, and Venue-switch rules.
- [`docs/composition-allowlist.md`](./docs/composition-allowlist.md). ESLint boundary allowlist and legacy Polymarket deletion checklist.
- [`docs/active-venue.md`](./docs/active-venue.md). Active Venue resolution, controller persistence, flag semantics, and Venue-change order handling.
- [`docs/v1-deep-links.md`](./docs/v1-deep-links.md). V1 `/predict` deep link mapping, non-fallback rules, and attribution.
- [`docs/live-data-subscriptions.md`](./docs/live-data-subscriptions.md). Viewport-driven live-data subscriptions, `index` topic rules, live-game gating, and cap degradation.
- [`docs/kyc-flow.md`](./docs/kyc-flow.md). Kalshi KYC from Predict Home: verification card states, onboarding status read, wallet activation card, and Account Readiness.
- [`docs/kalshi-device-key.md`](./docs/kalshi-device-key.md). Kalshi P-256 device key in SecureKeychain and the native keystore contract that replaces it.
- [`docs/adr/`](./docs/adr/). Accepted Architecture Decision Records (`0001` through `0005`).
