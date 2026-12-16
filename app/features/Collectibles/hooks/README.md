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
(1–100 allowed), newest first. The ongoing interval has `endPack: null`.
Completed intervals include the pack ID, opening timestamp and indexed card with
its stored metadata in `endPack`. The hook returns this data in one read.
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

Social hooks remain in `collectibles-rest`. Do not add a mapper or screen-specific default to a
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

## Recent openings presentation

`useJustOpened` wraps `useCollectiblesPacks` with a bounded
queue for Just opened (GAC-83). It requests newest-first openings across all packs
and rarities by default, including Turbo commons. Filters pass through to the API.
The first non-empty snapshot displays immediately, even while insertion is
paused. Subsequent arrivals insert at most one per second. The displayed list
and queue each retain the newest 20 events, keyed by pack ID (the same NFT can
appear in separate openings).

Polling avoids a socket lifecycle for short screen visits. `pause` and `resume`
control insertion only: scrolling away from the start keeps polling and queues
arrivals. The Just opened row also pauses insertions while a screen reader is
active to keep focus on the same card. `refresh` requests a snapshot immediately.
Consumers can override `listLimit`, `pollIntervalMs` and `insertIntervalMs` independently.
Disabled, locked, background and offline states stop reads and insertions.

`JustOpenedSection` sits above Greatest Hits and reuses `CardTile`. When Popular
is hidden or the route loses focus, `enabled: isActive && focused` stops polling
and insertions. Keeping the list mounted preserves its scroll position and queue.
Just opened and Greatest Hits both use `CollectiblesCarouselSkeleton` while
loading and render `CardTile` at `packTileWidth` once loaded.
Slow cellular links poll every five seconds (ten on LOW hardware); other/unknown
tiers retain the one-second default. LOW hardware also uses a shorter draw distance.
The `/packs` card snapshot currently supplies the name, value and grade, but not
the year, set or grading company exposed by card detail. CardTile omits the subtitle when both year and set are missing.
Enrich the feed in the API to avoid per-card requests from Mobile.
Loading, empty and initial-error states show card-shaped skeletons. A failed
subsequent read retains displayed cards. The final arrival flip belongs to GAC-124;
until that handoff, insertion is static. Analytics await the ticket's measurement
specification; no events are invented here.

Timer/queue behavior uses deterministic hook unit tests because component-view
tests prohibit fake clocks. Component-view tests cover loaded card content,
fallbacks and navigation through the real hooks and registered routes.
