# Collectibles background data service

`CollectiblesApiDataService` owns Collectibles API reads through
`BaseDataService`, TanStack Query and the Messenger query bridge. The existing
Social service registration is retained as an empty scaffold; its implementation
belongs to `collectibles-rest`.

Endpoint parameters and responses remain unchanged. Query keys include the API
scope, wallet and request options. Queries deduplicate concurrent reads; explicit
invalidation refreshes the affected families. Financial commands use the client
directly, outside read retry/cache policies.

Only complete wallet-card responses persist to StorageService, including the
API-provided balance. Filtered reads, catalogues and buyback offers are not disk
snapshots. Offline reads restore the last complete snapshot. `clearCache()` clears
both current and legacy PackPartner namespaces; the dedicated Engine lifecycle
PR after 6.5 wires this cleanup into wallet reset before messenger destruction.
Stored snapshot versions are validated; HTTP payloads remain trusted API types.

## Test layer placement

Integration suites exercise the real client, service, Messenger, query bridge
and StorageService with mocked HTTP/disk boundaries. They cover pagination,
filtered reads, invalidation, offline restoration and wallet reset. Unit tests
cover query descriptors and concurrency helpers. The Engine lifecycle PR owns
cleanup-order tests; the domain harness deliberately does not emulate Engine.
