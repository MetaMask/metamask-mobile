# Collectibles background data service

`CollectiblesApiDataService` owns Collectibles API reads through
`BaseDataService`, TanStack Query and the Messenger query bridge. The existing
Social service registration is retained as an empty scaffold; its implementation
belongs to `collectibles-rest`.

Endpoint parameters and responses remain unchanged. Query keys include the API
scope, requested wallet and request options. Current reads do not depend on the
JWT identity: catalogue/card reads and address-parameterized statistics may share
cache entries between viewers. `:public` names that shared namespace, not an
authentication bypass. Add a viewer scope before caching any personalized response. Queries deduplicate concurrent reads; explicit
invalidation refreshes the affected families. Each read endpoint can retry a
transient failure twice. Cancelling a read stops retries. Financial commands
use the client directly and are never retried by the data service.

Epic interval history uses `getPackTypeEpicIntervals`, keyed by API scope,
pack type and limit. Its two-second in-memory freshness matches pack statistics;
explicit invalidation refetches the same request through the Messenger bridge.
Like the other API reads, it uses the shared retry and circuit-breaker policy;
client errors such as an invalid limit are not retried.
The API owns the durable aggregate. Mobile neither persists nor recalculates it.
The wire contract is documented in
[Collectibles API PR #2](https://github.com/consensys-vertical-apps/va-mmcx-collectibles-api/pull/2).

Only complete wallet-card responses persist to StorageService, including the
API-provided balance. Filtered reads, catalogues and buyback offers are not disk
snapshots. An unfiltered response with a continuation cursor cannot replace
the last complete collection or its balance. Offline reads prefer a complete
snapshot from the current namespace and then try the legacy PackPartner namespace.
`clearCache()` clears both namespaces and awaits pending snapshot writes. Wallet
reset calls it in the existing Collectibles reset block, without changing
Engine's controller order or teardown lifecycle. Storage access uses the injected
`StorageService` instance directly, so cleanup still works after the data service
messenger is destroyed. As with Predict, cleanup failures are reported without
blocking wallet reset. State and cache cleanup have separate error boundaries:
a failure to clear the controller must not skip deleting persisted snapshots.
Do not reorder Engine's global lifecycle for this feature.
Stored snapshot versions are validated; HTTP payloads remain trusted API types.

## Test layer placement

Integration suites exercise the real client, service, Messenger, query bridge
and StorageService with mocked HTTP/disk boundaries. They cover pagination,
filtered reads, invalidation, offline restoration and wallet reset. Unit tests
cover query descriptors and concurrency helpers. The Engine lifecycle PR owns
cleanup-order tests; the domain harness deliberately does not emulate Engine.
