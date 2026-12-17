# Release-pinned Kalshi signing profiles

Status: accepted for PRED-1793. Supersedes [ADR-0005](./0005-remote-venue-profiles.md). [ADR-0004](./0004-signed-venue-profiles.md) still governs read proposals, local mutation rendering, approvals and envelopes.

## Decision

Predict API serves immutable bytes. LaunchDarkly authorizes one digest per mobile release and environment. Separating these permissions lets Predict publish profiles without a Config Registry deployment and prevents an API deploy from changing what the phone trusts. Neither API credentials nor CI may write the flag. The phone no longer discovers a version from the API or downloads profiles or revocations from Config Registry.

The phone reads `predictConfig.venues.kalshi.signingProfile` from the release's resolved flag. A missing, malformed, disabled or locally overridden selection grants no permission. The controller invalidates its cache when it detects a native version change. An OTA update can re-evaluate the stored versions map without resetting the timestamp. The phone rejects missing or future timestamps and entries aged **one hour or more**. The controller's 15-minute cache threshold does not schedule polling. On entry, foreground or a signing retry with expired flags, the phone asks the controller to refresh. It checks the resulting controller state directly, without waiting for Redux. If refresh fails, signing stays off. A profile download, app restart or foreground event cannot extend this window.

The phone requests `GET /v1/venues/kalshi/signing-profiles/{id}/versions/{version}` on the configured Predict API host. Before decoding or parsing JSON, it compares the SHA-256 of the response bytes with the unpadded base64url digest in the flag. It checks the ID, version, Venue, environment-specific authority, DSL and built-in limits. An accepted signed mutation raises the persisted version floor for that cluster and ID. A download or signed read does not.

A digest mismatch on disk is a cache miss: an upgrade may have changed the pin. If downloaded bytes fail verification, the phone waits 30 seconds before fetching that tuple again. A different pin can be fetched immediately.

The phone rechecks cached bytes on load and checks the current tuple and floor before using a verified snapshot, including across asynchronous signing steps. If a check fails, it discards the result and reports a reason code without the payload or credentials. There is no fallback. Market browsing and other wallet features do not depend on the pin.

## Consequences

The API can support several versions at once. It checks each envelope against its own ID, version and hash. To retire a version, remove API support: a cached phone may still produce a signature, but the API must reject it. A profile refusal triggers one independent flag refresh. A retired signed read can retry only with a different verified digest. The API response never authorizes an upgrade. A changed order preview requires a new review. To restore an earlier policy below the floor, publish it under a higher version.

See [release targeting and cutover](../active-venue.md#kalshi-request-signing-profiles).
