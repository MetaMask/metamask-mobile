# Recent openings specification

## Decision and ownership

Recent openings are a public discovery feed, not ownership, transaction status or
an exhaustive event index. Users usually visit briefly, and a snapshot request is
needed on entry anyway. REST polling avoids a socket connection, authentication,
reconnection and an extra dependency for those short visits. There is no live
service, token endpoint or controller feed cache.

The HTTP client reads public indexed packs with `GET /v1/packs?sort=openedAt&order=desc`.
`CollectiblesApiDataService` returns API snapshots unchanged, isolates keys by environment and every
filter, coalesces concurrent reads, and uses zero stale time so each poll reaches
HTTP. TanStack Query owns request scheduling/deduplication. The generic `useCollectiblesPacks` hook exposes the endpoint response and all its
parameters. `useCollectiblesOpenings` composes it with the chronological sort and
owns presentation buffering and insertion scheduling. Greatest Hits uses the
generic query directly with `insuredValue`; it has no separate service method.
No feed or queue is persisted; the owned-collection disk cache is unrelated.

## Hook contract

```ts
useCollectiblesOpenings(
  { packType: pack.packType }, // {} for every pack
  {
    enabled: visible,
    listLimit: 20,
    pollIntervalMs: 1000,
    insertIntervalMs: 1000,
  },
);
```

Every option is optional. The three numeric options must be positive integers.
`listLimit` bounds both displayed entries and pending entries, independently.
An omitted API `limit` defaults to `min(listLimit, 100)`; explicit `limit` wins.
A view can use different values without changing hook defaults.

Returned state: `data`, `isPending`, `isRefetching`, `isError`, `pendingCount`,
`isPaused`. Actions: `pause()`, `resume()`, `refresh()`.

The hook forwards pack name (`text`), pack type, category, rarity, window or UTC date range, page size (up to 100) and cursor. Changing filters starts a new query. The server returns the newest matching openings first.

## Acceptance criteria

1. Show the first successful snapshot immediately, including an empty snapshot,
   sorted newest first and deduplicated by opening event ID so repeated pulls of the same card remain visible.
2. Poll only while enabled, foregrounded and online. Unknown connectivity is not
   offline. Reads do not overlap for the same key. Errors retain displayed data.
3. Subsequent unseen wins enter the queue; display at most one each insertion
   interval. Queue and list never exceed `listLimit`. During a burst retain the
   newest queued wins, draining those retained wins oldest first. A timestamp
   watermark and bounded seen IDs prevent replaying discarded older wins.
4. Scroll away from the start calls `pause()`: keep polling and buffering without
   changing displayed rows. Returning to the start calls `resume()`: resume the
   normal insertion cadence, with no catch-up burst.
5. Disable/leave the section or screen, background the app, or go offline: stop
   polling and insertion timers. Unmount removes the AppState listener. An already
   running read may settle in the query cache; it cannot insert into an inactive
   or differently filtered feed. Foreground/online re-enables the snapshot read.
6. Every filter participates in the query key. Changing filters replaces the feed
   and clears its insertion pause. Equivalent filter objects preserve it.
7. List/poll/insert overrides work independently. The defaults remain 20/1000/1000.
8. This is a bounded latest-wins feed: more arrivals than the response/queue can
   hold may be skipped. It does not promise complete history or indexer semantics.

## Test layer placement

- Hook unit tests exercise clocks, filter changes, lifecycle and bounds using fake
  timers and the real UI query client. Deterministic clock assertions belong here
  because component-view tests use real timers. The messenger is the external read
  boundary; the provider branch has no product feed screen.
- Client/service tests verify URL options, filter-key separation, API payload preservation, fresh
  sequential reads and concurrent coalescing. Integration tests retain the real
  client/service/messenger chain with HTTP mocked.
- POC component-view tests assert real query observer activation on visibility,
  navigation, modal and AppState changes, with mocked Engine reads. They use no
  fake timers. Narrow list callback unit tests verify scroll pause/resume wiring;
  hook unit tests prove that those actions stop insertions but continue polling.
  No socket or real purchase is needed.
