# Social test layer placement

- Integration: two direct position reads each reach HTTP; a hook projection and
  imperative lookup share a single in-flight request without losing trade data.
- Integration: a rejected bearer lookup stops before HTTP, emits one sanitized
  attempt, and bypasses the Mobile default retry policy.
- Integration: retiring the viewer aborts the request and ignores a late result.
- Unit: endpoint encoding, error classification and exact timer boundaries.
- Component view: loading, retry and unavailable states and navigation.
