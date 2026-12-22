# PredictNext architecture

PredictNext is a Kalshi-first replacement architecture developed beside the legacy Polymarket implementation. This document records stable layer boundaries, trust boundaries, state ownership, and failure boundaries.

Accepted PredictNext Architecture Decision Records live in [`docs/adr/`](./adr/). [`../CONTEXT.md`](../CONTEXT.md) owns domain vocabulary, and [`../AGENTS.md`](../AGENTS.md) lists the sources of truth.

## Scope and lanes

```text
Legacy lane
Existing Predict UI -> legacy PredictController -> PolymarketProvider -> Polymarket

New lane
Kalshi UI
  -> PredictNext React integration
    -> PredictNext product services
      -> Kalshi remote Venue adapter
        -> MetaMask Predict backend
          -> Kalshi
```

The lanes stay independent during Kalshi delivery. A Kalshi rollback must not alter Polymarket. Polymarket migrates onto the PredictNext lane only when an explicit Polymarket backend migration (`PRED-1356`) moves the Polymarket adapter to the MetaMask Predict backend.

Code outside Predict reaches both lanes through one PredictNext public API ([ADR-0002](./adr/0002-permanent-public-api-private-legacy.md)):

```text
External wallet code (Homepage, Trending, Activity, wallet actions)
  -> PredictNext public API (Venue-neutral, consumer-shaped)
    -> Kalshi: PredictNext lane
    -> Polymarket: legacy lane, passed through unchanged
```

Execution wiring (confirmations, transaction-pay, Engine) stays outside this API until the Polymarket migration removes the legacy lane. See [the public API contract](./public-api-contract.md).

## Principles

### Deep modules, small interfaces

Operational complexity stays below the UI:

- adapters translate protocol and transport details,
- services own caching and workflows,
- hooks connect React to one service operation,
- UI renders canonical state and expresses intent.

Do not add a forwarding layer that only repeats another module's interface. Do not add a generic abstraction until at least two real consumers need it.

### Canonical domain above Venue protocols

Product-facing modules use the language in [`../CONTEXT.md`](../CONTEXT.md): Event, Market, Outcome, Order, Position, Predict User, Funding Wallet, and Venue Account. Venue DTO names and protocol mechanics remain inside the adapter and backend boundary.

Every root Feed, Event, query, route, and operation is Venue-qualified. A canonical Event has one parent Venue Event. Feeds combine discovery results without merging Markets from multiple Venue Events. An immutable Game detail read may append validated sibling Markets while keeping the requested parent identity. Nested Category, Series, Market, and Outcome IDs inherit Venue and parent scope through containment, because raw Venue IDs are not globally unique.

The public read-model contract lives in [`canonical-read-model-and-api.md`](./canonical-read-model-and-api.md). Feed and detail reads share the complete Event model.

### Identity is not a wallet

PredictNext separates three identities:

- **Predict User.** The authenticated person.
- **Funding Wallet.** The selected MetaMask account for wallet-side execution.
- **Venue Account.** The account holding Balance and Positions at a Venue.

A wallet can be an operation parameter, never authorization. The backend derives the authoritative Predict User from authenticated MetaMask identity.

### Capabilities are structural

A Venue exposes only supported capability modules. Unsupported operations are absent rather than stubbed with methods that throw. Product metadata may describe capabilities for rendering, and tests keep that metadata consistent with the adapter's structure.

## Layers

### 1. Venue adapters and trust boundary

A Venue adapter translates canonical calls for one Venue. Capabilities group by product concern: `marketData`, `account`, `portfolio`, `trading`, optional `funding`, and optional `liveData`. Public reads are Venue-scoped. Account capabilities bind to authenticated account context without exposing credentials or sessions to product modules.

Adapters call a Venue or the MetaMask Predict backend, validate and map responses, and prepare protocol-specific artifacts. They do not own UI state, product workflows, cache policy, analytics, or blind write retry. The backend is not a Venue, so canonical entities keep `venueId: 'kalshi'` rather than `'metamask'`.

Mobile owns user intent and confirmation, Funding Wallet selection, wallet transaction signing, the device signature over each Kalshi request, canonical rendering, and runtime validation of backend responses. The backend owns MetaMask identity validation, Predict User and Venue Account resolution, Kalshi credential custody, byte-exact relay to Kalshi, durable operation records, DTO normalization, and protocol reconciliation.

### 2. Product services

Services own shared behavior below React:

- server-read caching and request deduplication,
- bounded read retry and circuit breaking,
- Account Readiness and workflow projections,
- prepare, confirm, commit, and reconcile orchestration,
- direct cache invalidation or updates after writes,
- subscription lifecycles.

Composition roots build the enabled graph and own initialization and teardown. They stay stateless, expose no forwarding workflow proxies, and stay off read and write hot paths.

`PredictDeviceAuthService` is an Engine-owned stateless capability service. It owns the unlocked P-256 key and in-memory A2T lifecycle, delegates only the Authentication, Keyring, and feature-flag dependencies it needs, and exposes no generic signing action. PredictNext can ask it to prepare credentials without blocking rendering. Lock, identity replacement, flag disable, and wallet reset invalidate credentials independently of React mount state. The service binds a bundled authentication profile to an allowlisted key implementation. Configuration can select a bundled profile ID, never supply cryptographic instructions. Profile IDs version protocol behavior, and stable key slots define key rotation.

For Kalshi request signing, Predict API supplies the profile bytes and LaunchDarkly independently pins their hash per release. The phone checks the current pin, version floor and build limits before signing. Unsigned reads do not require a profile. See [ADR-0007](./adr/0007-release-pinned-signing-profiles.md).

### 3. React integration

A query hook runs one Venue-qualified query. A component needing only Balance must not also fetch Positions or Activity.

Imperative hooks wrap service-owned workflows without recreating state machines, retry rules, or reconciliation. View-local presentation state stays in React.

### 4. Product UI

UI uses the MetaMask design system first and may reuse existing venue-neutral presentation. It consumes canonical models and user-meaningful states, not Venue DTOs, credentials, transport errors, or protocol steps.

Product UI is organized by owning feature or domain. Extract shared primitives and views only when two real callers need them. Do not introduce a generic `widgets` tier. Cross-module consumers import from module-root `index.ts` files, and private composition stays under the owner's `internal/` directory.

## Data flows

### Public read

```text
View
  -> one query hook(venueId, params)
    -> market-data service
      -> Kalshi marketData adapter
        -> MetaMask Predict backend
          -> Kalshi market API
```

- `venueId` is explicit and part of every cache key.
- No selected wallet or Venue Session is required. Every Predict API read sends a fresh MetaMask bearer token.
- Feed and immutable Event responses share the complete canonical Event shape, including initial Outcome Bid Price and Ask Price snapshots.
- Rolling Series reads return the backend-selected current Event, while immutable Event reads preserve the requested Event ID.
- Event and Market Volume are independent decimal-string projections, and image URLs come from backend-approved HTTPS sources.
- Optional Sports and Game snapshots are normalized by the backend, and Game status stays independent of Market lifecycle.
- Responses are validated at runtime and unknown fields are discarded.
- The service owns caching, deduplication, and bounded retry for safe reads. The adapter and transport make one network attempt per call.

### Account-scoped read

```text
View
  -> account query hook(scope)
    -> account or portfolio service
      -> Kalshi remote adapter
        -> authenticated backend route
```

The mobile scope selects local state and intent. The backend independently derives and authorizes the Predict User from authentication.

### Financial write

```text
View expresses intent
  -> workflow service prepares operation
    -> adapter and backend return opaque plan or preview with expiry
      -> UI shows exact user confirmation
        -> service commits stable operation identity
          -> backend relays and reconciles Venue operation
            -> service refreshes canonical read models
```

Rules:

- preparation never moves funds or places an Order,
- mobile validates prepared details against local intent before signing or confirmation,
- commit uses an opaque server-issued reference rather than a mutable client echo,
- writes retry only with Venue-verified idempotency or lookup semantics,
- ambiguous results stay observable and reconcile or block safely,
- durable remote operation state lives on the backend, and mobile persists only safe references needed to resume observation.

Commit failure outcomes come from the API error body or from local transport refusal, never from guessing an error code. Every commit route can include `outcome: "not_placed"` in its error body to guarantee that the call created and sent nothing. `PredictApiReadClient` reads that field into `PredictHttpError.outcome`, and `isUnsentCommitFailure` in `errors/commitOutcome.ts` checks both `outcome: "not_placed"` and a local `requestSent: false` refusal. Any other failure, timeout, or missing body stays `unknown` and goes to reconciliation. Reads carry no `outcome`, so a read failure never resolves a submission.

Order recovery pauses on lock, offline, or background transitions without aborting a dispatched Commit. The caller receives an unknown outcome. Only identity replacement or wallet reset abandons process-local operations. Journal v2 records the backend Preview expiry. A missing-operation GET started after that expiry plus a 30-second grace resolves `not_placed`. Expiry alone, older GETs, transport failures, and migrated v1 references without expiry never prove an outcome. Restored references never authorize submission or prove a terminal status. Invalid entries are logged without payload and quarantined independently so valid references survive.

Server-confirmed `needs_manual_review` is terminal for automatic recovery. The service publishes `recoveryChanged` before removing its durable journal row, keeps the status queryable for the current identity's process lifetime, and logs the Preview reference and pruning reason once. Unknown or checking entries are never pruned on a local deadline. After restart, backend discovery can surface terminal review again without a journal marker or order scan, and no approval or mutation is restored.

## State ownership

Choose state by lifetime and authority:

| State                                               | Owner                                            |
| --------------------------------------------------- | ------------------------------------------------ |
| Server read models                                  | Shared query and data-service cache              |
| Cross-screen workflow projection                    | The service or controller that owns the workflow |
| Durable remote setup or financial operation         | MetaMask Predict backend                         |
| Transport, retry, in-flight, subscription internals | Private service fields                           |
| Form input and visual interaction                   | React local state                                |
| Kalshi device P-256 key and its salt                | SecureKeychain ciphertext, memory while unlocked |

Credentials, bearer tokens, refresh tokens, OTPs, raw Venue sessions, raw authentication subjects, plaintext PII/KYC values, and transfer-authorization material never enter Redux, persisted mobile storage, logs, analytics, traces, crash breadcrumbs, snapshots, or committed fixtures. The Kalshi device private key and salt are the single exception stored as SecureKeychain ciphertext, and their plaintext exists only while the wallet is unlocked. Query and cache keys contain no sensitive identity or payload data.

## Failure boundaries

- Invalid auth, account scope, response shape, amount, recipient, network, asset, or expiry fails closed.
- Safe reads may use bounded retry and circuit breaking.
- Writes must not be blindly retried.
- UI renders empty, unavailable, action-failed, or degraded states rather than raw transport errors.
- Required security and write modules fail feature bootstrap closed. Optional reads degrade only when policy explicitly permits it.
- Kalshi feature flags and kill switches do not replace backend authorization or eligibility enforcement.

## Testing boundary

Each vertical slice leaves focused coverage at its deep interfaces:

- runtime parser tests against synthetic canonical values,
- adapter transformation and transport tests against sanitized Venue payloads, verifying one uncached, non-retried network attempt per call,
- service tests for retry, state transitions, and reconciliation,
- component-view tests for user-visible behavior,
- cross-user authorization, secret/PII redaction, duplicate-request, lost-response, and restart tests for account and write flows,
- failure isolation tests proving a Kalshi outage or kill switch does not affect Polymarket.

See [`../AGENTS.md`](../AGENTS.md) for PredictNext test renderer, fixture, and integration harness paths.

## Module boundary

Feature and domain modules export only stable views, reusable UI, hooks, selectors, domain types, and errors through deliberate module-root `index.ts` files. Services, concrete adapters, backend DTOs, sessions, query descriptors, and private UI parts stay internal to their owners.

Do not add barrels at every directory level or a catch-all PredictNext root barrel. Code outside PredictNext imports only `app/components/UI/PredictNext/index.ts`, apart from named composition wiring listed in [`composition-allowlist.md`](./composition-allowlist.md). External consumers and public APIs live in [`public-api-contract.md`](./public-api-contract.md). Code and tests define the implemented public API.
