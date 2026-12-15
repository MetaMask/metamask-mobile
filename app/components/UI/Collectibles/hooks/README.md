# Collectibles hooks

`collectibles-api/` hooks call `useQuery` from `@metamask/react-data-query` with a
factory from `services/data-services/collectiblesQueryKeys.ts` and return its
result unchanged. The factories own every query key, so the data service,
invalidation and hooks share one definition. Add a hook when a screen reads the
endpoint. `useCollectiblesQueryOptions` pauses reads while locked or offline and
disables focus/reconnect refetches to avoid requesting a bearer token before React
processes an auto-lock.

Use `usePackTypes` for the ranked catalogue. Each item contains
`{ pack, stats }`. A catalogue read also populates the detail cache for the same
API source. For five minutes from that request, `usePackType(packType)`
can read the pack without a detail GET, regardless of the catalogue's filters or
reporting window. A cold or stale detail reads the individual pack type from the API.
Use `useOpenedPacks` for public openings or greatest hits.

`useCollectiblesPackTypeEpicIntervals({ packType, limit }, { enabled })` reads
`GET /v1/pack-types/{packType}/epic-intervals`. The API defaults to 20 intervals
(1–100 allowed), newest first, including the ongoing interval with null end fields.
`pullCount` excludes both Epic boundaries; consecutive Epics have a zero count.
An empty list means no Epic baseline was observed. Counts and ordering come from
the API; the hook does not calculate odds or intervals. Unknown network quality
allows reads; offline or explicitly disabled queries do not fetch. Polling is disabled by
default; screens can supply `refetchInterval` or explicitly refresh. Queries and
polling pause while the wallet is locked.

`useCollectiblesWalletCards(address, filters)` returns matching `items` plus the
wallet's unfiltered `totalInsuredValue` and `categories`. Categories use the pack
catalogue's order and include only categories represented in the wallet. Older
offline snapshots retain their cards and balance and show an empty category list
until the next online refresh. Packs and Collection pass the category `iconUrl`
through to the filter chips. Categories without a URL render a text-only chip.

`providers/pack-partner/hooks/` exposes current operations and purchase commands,
without localized feedback or toasts.

Social hooks and presentation adapters, including the recent-openings queue,
remain in `collectibles-rest`. Do not add a mapper or screen-specific default to a
generic endpoint hook. Additional behavior belongs in a presentation hook.

## Validation

Hook contract tests verify endpoint options and read gating. Provider-hook
tests cover selected accounts, operation state and commands. Service integration
tests own cache, pagination and offline snapshot behavior.
Epic interval tests cover the Messenger action, separate pack/limit cache keys,
explicit invalidation and HTTP errors. Hook contract tests include wallet locking
and remain a unit fallback until a screen consumes this endpoint.

Settlement USDC balance reads and their tests remain in `collectibles-rest` until
the transport and Devnet support are resolved.
