# Collectibles hooks

`collectibles-api/` exposes one named hook per supported read endpoint. Pass the
API options explicitly; responses keep their original field names and base units.
Screens choose filters, sort, time windows and page size. All reads support an
activation option. Paginated endpoints expose their cursor or next-page controls.

Use `useCollectiblesPackTypes` for catalogue sorting (including volume/epic ratio),
`useCollectiblesPacks` for public openings or greatest hits, and the wallet/card
hooks for ownership, balance and statistics. Keep supported endpoint hooks even
when their replacement screen is not connected yet.

`useCollectiblesPackTypeEpicIntervals({ packType, limit }, { enabled })` reads
`GET /v1/pack-types/{packType}/epic-intervals`. The API defaults to 20 intervals
(1–100 allowed), newest first, including the ongoing interval with null end fields.
`pullCount` excludes both Epic boundaries; consecutive Epics have a zero count.
An empty list means no Epic baseline was observed. Counts and ordering come from
the API; the hook does not calculate odds or intervals. Unknown network quality
allows reads; offline or explicitly disabled queries do not fetch. There is no
automatic polling. Screens can request a refresh through the query result.

`providers/pack-partner/hooks/` exposes current operations and purchase commands,
without localized feedback or toasts. USDC balance reads use AssetsController on
mainnet and the existing assets client on devnet.

Social hooks and presentation adapters, including the recent-openings queue,
remain in `collectibles-rest`. Do not add a mapper or screen-specific default to a
generic endpoint hook. Additional behavior belongs in a presentation hook.

## Validation

Hook contract tests verify endpoint options and query descriptors. Provider-hook
tests cover selected accounts, operation state and settlement balance refresh.
Service integration tests own cache, pagination and offline snapshot behavior.
Epic interval tests cover the Messenger action, separate pack/limit cache keys,
explicit invalidation and HTTP errors. Hook contract tests are a unit fallback
until a screen consumes this endpoint; no native behavior requires device tests.
