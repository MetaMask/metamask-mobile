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

Only complete wallet-card responses persist to StorageService, including the
API-provided balance. Filtered reads, catalogues and buyback offers are not disk
snapshots. An unfiltered response with a continuation cursor cannot replace
the last complete collection or its balance. Offline reads prefer a complete
snapshot from the current namespace and then try the legacy PackPartner namespace.
`clearCache()` clears both namespaces. The Engine lifecycle PR after 6.5 wires
this cleanup into wallet reset before messenger destruction.
Stored snapshot versions are validated; HTTP payloads remain trusted API types.

## Test layer placement

Integration suites exercise the real client, service, Messenger, query bridge
and StorageService with mocked HTTP/disk boundaries. They cover pagination,
filtered reads, invalidation, offline restoration and wallet reset. Unit tests
cover query descriptors and concurrency helpers. The Engine lifecycle PR owns
cleanup-order tests; the domain harness deliberately does not emulate Engine.
