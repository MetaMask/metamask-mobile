# Collectibles background data services

Engine injects the authenticated HTTP client or static fixtures. UI hooks subscribe to background data through the Messenger query bridge.

Endpoint parameters and responses remain unchanged. Query keys include the API
scope, wallet and request options. Queries deduplicate concurrent reads; explicit
invalidation refreshes the affected families. Each read endpoint can retry a
transient failure twice. Cancelling a read stops retries. Financial commands
use the client directly and are never retried by the data service.

| Service                            | Responsibility                                                                                                                         |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `CollectiblesApiDataService`       | All Collectibles reads: catalogue, inventory, cards, wallet balance, buyback offers, public openings, history, statistics and Pokédex. |
| `CollectiblesSocialApiDataService` | Social reads and social actions, with their affected query invalidations.                                                              |

`CollectiblesApiClient` in `clients/CollectiblesApi.types.ts` is the single transport contract for both reads and commands.
`CollectiblesApiClient.ts` implements it with the shared authenticated request helper;
`MockCollectiblesApiClient` implements it with fixed responses. Engine chooses one
through `createCollectiblesApiClient`. There is no partner-specific DataService or
second commands client. `PackPartnerProvider` receives a `Pick` of this same client
for prepare/sign/submit/open/recovery. Those calls bypass read caching and retries.

### Owned collection offline snapshot

Mobile saves a complete wallet response, including its server-calculated total, under an environment- and wallet-specific key. On restart the service validates the stored response, publishes it and revalidates online. Failed reads preserve the previous snapshot; the API guarantees this endpoint returns the complete collection. Wallet reset clears these records. Complete version-2 snapshots from the former `PackPartnerDataService` storage namespace remain readable; new writes use `CollectiblesApiDataService`. Reset clears both namespaces before completing. Old POC snapshots without the API fields are discarded, then replaced by the next complete online response; transaction recovery remains server-owned. A wallet without a snapshot has an unknown offline balance.

An unfiltered response with a continuation cursor cannot replace the last complete
collection or its balance. Offline reads prefer the current storage namespace
before trying the legacy namespace. Engine awaits cleanup before destroying the
service messenger. Stored snapshots are validated; HTTP payloads remain trusted.

### Invalidation

The service cache has no observers in the background, so TanStack's refetch-on-invalidate is inert there. `CollectiblesApiDataService.invalidateQueries` therefore marks matching entries stale, then re-reads each matching read through the action its key names (keys are `[action, ...arguments]`, the react-data-query contract). Each re-read publishes `cacheUpdated` with newer data, which the UI client hydrates. The reads to refresh come from a bounded list of recently served read keys, most recently used last, like the cached-read registry of `PredictPortfolioService`: a read a screen still shows is refreshed even after its background entry was collected, and a frequently used read is never evicted. A read already in flight when the invalidation starts is read once more after it settles, because it began before the change. `clearCache` also advances a cache generation: an invalidation waiting across wallet reset must not start another read for the old wallet. Cancelling cached queries alone would not stop that scheduled re-read. The UI never writes the cache with `setQueryData`: ADR 0020 notes that hydration would overwrite it.

## Workflow

The Snap verifies the reviewed account and amounts. The provider requests signatures and sends the signed transactions to Collectibles API. The server owns durable receipts and indexed pack history. See [payment recovery](../../../../../../docs/collectibles/recovery-persistence.md) and the [recent-openings contract](../../../../../../docs/collectibles/recent-openings.md) for presentation polling.

## API-shaped reads

Clients and data services return API responses unchanged. Catalogue prices,
insured values and tier bounds stay in six-decimal base units; card image fields
remain `imageUrl` / `thumbnailUrl`, acquisition dates remain ISO strings, and
public openings retain their nested `card`, `opening` and `packType`. Do not add
`toCollectiblesCard`, catalogue mappers or metadata parsers to recreate the former
partner models. Convert amounts and dates only where they are displayed.

The collection total comes from `totalInsuredValue`, never a Mobile sum of cards.
The homepage balance slice and My collection share this read. Offline fallback
uses the total from the last complete wallet snapshot, never a partial list.

## Test layer placement

Service integration tests keep the real HTTP client, DataService, Messenger and UI
query bridge, substituting only HTTP/disk I/O. They cover shared reads, invalidation,
API-valued balance, offline restoration and reset ordering. Provider tests cover
command deduplication and Snap rejection; commands never pass through read policies.
Hook contract tests check parameter forwarding for endpoints without screens;
service tests check pagination and filtered-read snapshot preservation.
Component-view tests inject endpoint responses into the same service to verify
screen updates and polling. No native changes require a device test for this consolidation.

## Generic query hooks

Keep supported API reads available for the replacement screens, even without a
current consumer. `useCollectiblesPackTypes`, the hooks in
`hooks/collectibles-api/`, `useCollectiblesPackTypeCards` and the Social hooks
accept endpoint parameters; screens choose addresses, filters, sorting, date
ranges and page size. All reads support explicit activation. Cursor-paginated
history, inventory and Social lists expose TanStack's next-page controls. Public
`useCollectiblesPacks` and wallet leaderboard expose the API's cursor directly.
The packs API returns an array for `insuredValue` and a page for `openedAt`; keep
that contract visible rather than inventing another response model.

Greatest Hits is `useCollectiblesPacks({ sort: 'insuredValue', order: 'desc',
window: '7d' })`, not a separate query hook. Volume and epic-ratio sections both
use `useCollectiblesPackTypes` with their chosen sort. API keys include every
request option so different filters and page sizes cannot share an entry. Catalogue parameters
are passed unchanged to the API and used directly in query keys. Screens may
set explicit options; omitted defaults belong to the API. Mobile does not trim
search text, convert date strings or merge equivalent request representations.

Keep additional hooks only for actual behavior:

- `useCollectiblesOpenings` composes `useCollectiblesPacks` with chronological
  polling and the bounded pause/resume insertion queue.
- `useAvailableCollectiblesPackTypes` applies the purchase eligibility display
  policy: hide stale/offline catalogue entries. The raw catalogue hook remains
  available independently.
- `useOwnedCollectiblesCards` and `useOwnedCollectiblesCard` compose the explicit-wallet
  read with the selected account and current sale state. They are ownership UI
  adapters, not public card-detail reads.
- `useCollectiblesPortfolioValue` converts the API balance for the wallet slice.
- `useSellCollectiblesCard` adds localized feedback to the provider's sale mutation.

Unfiltered `getWalletCards` returns and persists the whole API response. Filtered
reads use distinct keys, stay online-only and never overwrite the complete disk
snapshot. Wallet balances retain `asOf` and `totalInsuredValue`; no Mobile sum.

Public coverage also includes categories/mapping, card statistics, individual
pack detail, per-address wallet statistics and the raw address leaderboard.
Social's profile-enriched leaderboard remains a separate endpoint.

## Epic interval history

Epic interval history uses `getPackTypeEpicIntervals`, keyed by API scope,
pack type and limit. Its two-second in-memory freshness matches pack statistics;
explicit invalidation refetches the same request through the Messenger bridge.
Like the other API reads, it uses the shared retry and circuit-breaker policy;
client errors such as an invalid limit are not retried.
The API owns the durable aggregate. Mobile neither persists nor recalculates it.
The wire contract is documented in
[Collectibles API PR #2](https://github.com/consensys-vertical-apps/va-mmcx-collectibles-api/pull/2).
