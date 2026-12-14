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

Use `usePackTypes` for the ranked catalogue. Each item contains
`{ pack, stats }`. A catalogue read also populates the detail cache for the same
API source. For five minutes from that request, `usePackType(packType)`
can read the pack without a detail GET, regardless of the catalogue's filters or
reporting window. A cold or stale detail reads the individual pack type from the API.

Use `useCollectiblesPackTypeStats({ packType, window: '24h' })` for period-specific
activity, or pass `from` and `to` for an explicit interval. Stats stay fresh for
two seconds. The opening count and
volume use that period. The last-Epic indicators describe the current streak.
Use `useCollectiblesPacks` for `GET /packs`, including public openings and greatest
hits. Keep its name aligned with the API resource and `getPacks`; screens choose
filters and ordering, while presentation hooks own queueing and pause/resume.
The current API returns indexed openings; the generic hook adds no filtering.
Use the wallet and card hooks for ownership, balance and statistics. Keep supported endpoint
hooks even when their replacement screen is not connected yet.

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

Hook contract tests verify endpoint options and query descriptors. Provider-hook
tests cover selected accounts, operation state and commands. Service integration
tests own cache, pagination and offline snapshot behavior.
Epic interval tests cover the Messenger action, separate pack/limit cache keys,
explicit invalidation and HTTP errors. Hook contract tests include wallet locking
and remain a unit fallback until a screen consumes this endpoint.

Settlement USDC balance reads and their tests remain in `collectibles-rest` until
the transport and Devnet support are resolved.
