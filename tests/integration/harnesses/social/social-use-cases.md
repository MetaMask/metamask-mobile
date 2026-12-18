# Social test layer placement

- Integration: a key-only UI hook and a Messenger caller share one cached
  position without losing trade data.
- Integration: a rejected bearer lookup stops before HTTP without retrying
  or leaking authentication details in the returned error.
- Integration: retiring the viewer aborts the request and ignores a late result.
- Integration: UI invalidation refreshes the cached result with a new bearer;
  retired keys cannot trigger another auth lookup.
- Integration: a no-content command stays bodyless, and a transient write
  failure is surfaced without replay.
- Unit: endpoint encoding, error classification, retry backoff and circuit recovery.
- Component view: loading, retry and unavailable states and navigation.
