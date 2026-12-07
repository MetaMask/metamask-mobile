# PredictNext agent instructions

These instructions apply under `app/components/UI/PredictNext/`. Treat this directory as the root for PredictNext work.

## Start here

Read, in order:

1. `CONTEXT.md` for canonical Predict domain language.
2. `docs/adr/` for accepted PredictNext Architecture Decision Records.
3. `docs/architecture.md` for module boundaries, trust boundaries, and invariants.
4. `docs/canonical-read-model-and-api.md` and `docs/canonical-portfolio-activity-catalog-contract.md` for cross-repo API contracts.
5. The Jira issue being implemented. When migrating a caller outside Predict, also read `docs/adr/0002-permanent-public-api-private-legacy.md` and `docs/public-api-contract.md`.

## Scope

- Build the new architecture for Kalshi first.
- Keep production Polymarket on the legacy `Predict/` stack with unchanged behavior.
- Do not add Kalshi branches to legacy Predict controllers or providers.
- External callers use the PredictNext public API (`index.ts`) and never branch on Venue. Its Polymarket branch passes through to legacy code moved as-is. Do not convert legacy Polymarket data into canonical types on the client, and do not expose legacy objects publicly.
- Do not build Polymarket adapters or migration code beyond that pass-through until an explicit ticket starts the Polymarket backend migration (`PRED-1356`).
- Implement only what the current vertical slice requires. Do not add unused services, UI tiers, or optional adapter capabilities.

## Sources of truth

1. Accepted ADRs in `docs/adr/` govern durable architecture and security decisions.
2. Jira governs current scope and acceptance criteria.
3. `CONTEXT.md` governs domain vocabulary.
4. `docs/architecture.md` governs module boundaries and invariants.
5. `docs/canonical-read-model-and-api.md` and `docs/canonical-portfolio-activity-catalog-contract.md` govern cross-repo API contracts.
6. Code and tests are the executable truth for implemented interfaces.

Proposed ADRs and doc examples are working direction, not accepted contracts. Report conflicts instead of silently choosing a side.

## Working conventions

- Issues and PRDs live in Consensys Jira (`https://consensyssoftware.atlassian.net`, project `PRED`).
- Use terms from `CONTEXT.md` in code, tests, issues, and docs.
- Create Predict-local ADRs under `docs/adr/` only for durable, non-obvious decisions not governed elsewhere.
- Never put credentials, bearer tokens, OTPs, PII/KYC values, or transfer-authorization material in Redux, persisted mobile storage, logs, analytics, traces, or fixtures. See `docs/architecture.md` for the SecureKeychain exception for the Kalshi device key.
- Follow repository TypeScript, testing, design-system, and security guidance.
- For core UI, prefer explicit variants and children-based composition, avoid boolean mode props, and use compound components only when independently useful parts or shared state justify them. When a Kalshi slice has no Figma designs, use legacy `../Predict/` as a visual reference only and rebuild it as composable PredictNext components on canonical contracts.
- For placement and imports, organize product UI by owning feature or domain, import across modules through deliberate `index.ts` APIs, and keep private implementation under the owner's `internal/` directory.
- Work one behavior at a time (red, green, refactor).

## Testing locations and boundaries

PredictNext test support also lives outside this directory:

- `tests/component-view/renderers/predictNext.tsx` owns the shared screen renderer and registered routes.
- `tests/component-view/fixtures/predictNext.ts` owns reusable Event fixtures, Feed messenger setup, and card assertions.
- `tests/integration/harnesses/predict-next.ts` owns the Engine-root-to-service integration harness.
- `analytics/privacy.integration.test.ts` is the privacy check: fake personal data and secrets pushed through each flow must never reach analytics, logs, traces, crash reports or local storage. A new flow or event belongs in it as it lands. Run it with `yarn test:predict-privacy`.

Keep screen loading, error, empty, cached-data, and navigation journeys in colocated `*.view.test.tsx` files. Reuse the shared component-view fixture instead of recreating Event builders or Feed messenger setup. Keep Feed contracts, pagination, retry, and circuit-breaker behavior in the integration harness. Do not add a separate rendered-Home integration harness.

## Agent readiness

`Selected for Development` is reserved for work with explicit acceptance criteria, verification instructions, relevant context, and no unresolved product, design, or architecture questions.
