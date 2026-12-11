# Keep Kalshi deposit-response keys in LaunchDarkly

Status: decision recorded in PRED-1666. PRED-1669 adds signature and claims verification. This decision concerns Kalshi's response signatures, not the device request-signing pins in [ADR-0003](./0003-backend-driven-venue-authentication.md) or the request profiles in [ADR-0005](./0005-remote-venue-profiles.md).

LaunchDarkly carries the allowed ES256 public keys and expected `aud` for each environment. An overlapping rotation does not require an app release. Mobile does not fetch keys from a JWKS URL or accept keys from the Predict API. Mobile recomputes each key's RFC 7638 thumbprint to catch a mismatch, not to establish trust independently of LaunchDarkly.

A flag write can change which keys mobile trusts, but it cannot change where the deposit address comes from. The Predict API base URL comes from the build and must never come from remote config. The API must never accept a client-supplied deposit destination. Once PRED-1669 verifies the signature and PRED-1670 requires a verified address before transfer, redirecting a deposit requires both control of the trusted flag value and the ability to replace the funding-plan response from the build-time API host. A compromised API without flag access cannot add a key mobile trusts.

## Revocation and cache freshness

The selector reads the last loaded flag snapshot synchronously. The remote-flag controller can restore that snapshot on restart. A positive cache timestamp means flags have loaded before, not that they are fresh. A revocation applies when the device receives it. An offline or stalled client can keep a key without `expiresAt` indefinitely. PRED-1669 must account for that delay when deciding how fresh a snapshot must be before verifying a deposit. An absent snapshot or unusable key set is never permission to proceed.

See [the flag contract](../active-venue.md#kalshi-deposit-signing-keys) for the JSON and rotation fields.
