# Collectibles hooks

`collectibles-api/` exposes one named hook per supported read endpoint. Pass the
API options explicitly; responses keep their original field names and base units.
Screens choose filters, sort, time windows and page size. All reads support an
activation option. Paginated endpoints expose their cursor or next-page controls.
Authenticated observers use `useCollectiblesQueryOptions`: queries and polling
pause while locked, and focus/reconnect refetches are disabled to avoid requesting
a bearer token before React processes an auto-lock. Unlock re-enables queries;
screens can explicitly refresh. Offline collection snapshots remain readable when
the wallet is unlocked.

Online reads with a single request object share `useCollectiblesApiQuery` for
query keys, network gating and optional foreground polling. Public hooks remain
named after their endpoint; snapshot and pagination policies stay in their
specialized hooks.

Use `useCollectiblesPackTypes` for catalogue sorting (including volume/epic ratio),
`useCollectiblesPacks` for public openings or greatest hits, and the wallet/card
hooks for ownership, balance and statistics. Keep supported endpoint hooks even
when their replacement screen is not connected yet.

`providers/pack-partner/hooks/` exposes current operations and purchase commands,
without localized feedback or toasts.

### USDC balance reads

`useUsdcBalance` reads Mainnet and Devnet through the existing MetaMask Accounts
API client, without the portfolio's token exclusions. It deliberately does not
use `AssetsController.getAssets()`: hidden tokens can be removed from its snapshot,
and a failed refresh can silently return the previous controller balance. The
portfolio itself still uses AssetsController; this hook never writes to it.

The shared `services/usdcBalance.ts` reader bypasses the client result cache and
server HTTP cache. This requests a new API response, not an on-chain finality or
indexer freshness guarantee. It accepts the observed Mainnet asset-ID prefix for
Devnet only after matching the requested account and exact settlement mint.

The hook exposes `loading`, `ready` and `unavailable`. `baseUnits`/`formatted` may
retain the last successful value for display during a refresh or failure. Before
buying, call `refresh()` and require its `{ status: 'ready', baseUnits }` result;
an unavailable refresh never returns that previous value. Product decision: trust
a successfully processed API portfolio as complete, so an absent USDC mint means
zero. An unresolved network, explicitly incomplete response or failed request
remains unavailable; never convert those failures into an insufficient balance.

The transport retries a transient network failure, timeout, HTTP 408/429 or 5xx
once, using the client's backoff. Cancellation, authentication errors and malformed
responses are not retried. The hook adds no retries and reads only while unlocked
and online; focus/reconnect refetches are disabled. Failed reads leave sanitized
`Logger.log` breadcrumbs, never standalone Sentry reports, even after retrying.

Social hooks and presentation adapters, including the recent-openings queue,
remain in `collectibles-rest`. Do not add a mapper or screen-specific default to a
generic endpoint hook. Additional behavior belongs in a presentation hook.

## Validation

Read-only checks on 2026-12-07 used the installed MetaMask client against the
production Accounts API: a positive Mainnet USDC balance matched a confirmed
Solana RPC read exactly, and an empty portfolio returned zero. The current
production API rejects Devnet with HTTP 400, both with and without the network
filter (unsupported account chain). Devnet therefore remains unavailable until
backend support or an explicitly agreed alternative is available. The historical
asset-prefix workaround does not fix that rejection. These checks do not replace
an authenticated device run or the full CI suite.

Hook contract tests verify endpoint options and query descriptors. Provider-hook
tests cover selected accounts, operation state and settlement balance refresh.
Service integration tests own cache, pagination and offline snapshot behavior.
Balance reader and hook contracts have focused unit tests with the Accounts API
boundary substituted: no product screen consumes this hook on this branch and no
controller is involved in this read. They cover both networks, hidden USDC,
missing/partial responses, explicit zero, stale-data failures, read gates and retry
classification. No device boundary requires an E2E test here.
