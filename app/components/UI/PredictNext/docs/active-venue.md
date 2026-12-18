# Active Venue and availability

One resolver, `selectActiveVenue`, decides the Active Venue. Every public API, the root `Predict` route, the legacy market-list route, and `selectPredictAvailability` read it so data, visibility, and navigation agree. The resolver picks a Venue, and `implementation/venueImplementations.ts` maps that Venue to its implementation (`polymarket` to `legacy`, `kalshi` to `next` until the Polymarket backend migration in `PRED-1356`). The `next` branch receives its Venue through `useNextVenueId` and never branches on a Venue ID.

## Resolution order

`resolveActiveVenue` (pure) applies these steps in order:

1. **Rollout.** Only Venues enabled in `predictConfig` are candidates. With `predictConfig.enabled: false`, or no Venue enabled, the legacy lane serves Predict (`source: 'legacyLane'`). If one Venue is a candidate, it wins (`'rollout'`) and nothing waits for geolocation.
2. **Venue Selection Preference.** A stored preference wins (`'preference'`) while it names a candidate and `predictConfig.venueSelection.enabled` is true. If either check fails, the preference is ignored, kept as stored, and reported as `ignoredPreference` (`venueNotEnabled` or `venueSelectionDisabled`). `PredictVenueController` logs it once per distinct case.
3. **Known geolocation.** A US location defaults to Kalshi. Any other known location defaults to Polymarket (`'geolocation'`).
4. **Geolocation loading.** The result is `{ status: 'resolving' }` for at most `ACTIVE_VENUE_GEOLOCATION_WAIT_MS` (3 seconds, inside the Home skeleton budget).
5. **Geolocation failed, unknown, or timed out.** The Active Venue the previous session ended on applies (`'lastActiveVenue'`), or Polymarket if none was recorded (`'fallback'`).

Steps 3 to 5 decide the **session default**. `PredictVenueController` latches it once per app session from `GeolocationController` state. The controller reads the state that the Engine-start fetch produces and never fetches a location itself. A location that arrives after fallback takes effect in the next session. Within a session, the Active Venue changes only when the preference or rollout config changes.

## Persistence

`PredictVenueController` (Engine, device scope) persists only Venue IDs:

| Field                      | Persisted | Meaning                                                 |
| -------------------------- | --------- | ------------------------------------------------------- |
| `venueSelectionPreference` | yes       | The Predict User's explicit choice; `null` is automatic |
| `lastActiveVenue`          | yes       | The Active Venue most recently resolved on this device  |
| `sessionDefault`           | no        | This session's latched default and its source           |

The controller stores no location or other PII. On hydration it drops Venue IDs this build does not know. Its init subscribes to the Redux store and records every Active Venue `selectActiveVenue` resolves, whether or not a Predict screen is open. `Engine.resetState` calls `clearState()`, clearing the preference and history. A session default from geolocation stays as device context; one taken from cleared history becomes the no-history fallback.

## Flag semantics during the transition

| Flag                                         | Meaning                                                                                                                                                              |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `predictConfig.enabled`                      | Chooses between lanes. `false` means the legacy Polymarket lane. It is not a kill switch; Predict stays available under `predictTradingEnabled`. Production default. |
| `predictConfig.venues.<venue>.enabled`       | Per-Venue rollout and kill switch. Turning a Venue off removes it from candidates so users resolve to another Venue rather than disappearing.                        |
| `predictConfig.venueSelection.enabled`       | Whether a Venue Selection Preference is honored and whether the venue picker shows. Turning it off ignores stored preferences without deleting them.                 |
| `predictTradingEnabled`                      | Availability of the legacy lane. Version-gated, defaults to `true` when absent or invalid. Does not gate a `next` Venue.                                             |
| `selectPredictEnabledFlag` (legacy selector) | Reads `predictTradingEnabled`. Legacy code keeps using it. External gates use `selectPredictAvailability`.                                                           |

`selectPredictAvailability` and `usePredictAvailability()` live in `availability/` and are venue-aware:

- While Polymarket (legacy) is active, availability equals `selectPredictEnabledFlag`. A test pins this invariant.
- While a `next` Venue is active, it is available because its rollout flag already made it a candidate.
- While the Active Venue is `resolving`, availability is true only if every candidate is available, so an entry point never appears and disappears.

To hide Predict for every user, turn off `predictTradingEnabled` and also either set `predictConfig.enabled: false` or disable every `next` Venue.

Account Readiness, Venue Status (`useVenueStatus`), and Venue Capabilities (`useVenueCapabilities`) stay separate and are never folded into `selectPredictAvailability`.

## Kalshi request-signing profiles

Before production, require LaunchDarkly approvals for changes to `predictConfig` with AppSec as an approver. Verify that Predict API, CI and deployment credentials cannot write to LaunchDarkly. Alert on changes to this flag in the LaunchDarkly audit log.

Suggested text for the flag description:

> For Kalshi signing, copy the supported `id`, `version` and `sha256` from Predict API's `yarn profiles:check` output. Use the **43-character unpadded base64url SHA-256** of the exact file bytes, not hex. A hex digest disables signing. Change only `venues.kalshi.signingProfile` in the intended release entries.

### Cutover

1. Deploy PRED-1794 first. For every supported ID and version, fetch `/v1/venues/kalshi/signing-profiles/{id}/versions/{version}` from **each replica**. Save the body without reformatting. Compare `openssl dgst -sha256 -binary profile.json | openssl base64 -A | tr '+/' '-_' | tr -d '='` with the reviewed API CI output. Stop on any mismatch. For rollback, publish a higher version as described below. Never lower the pin.
2. In one independently reviewed LaunchDarkly change, edit the existing **predictConfig** variation for each environment. Mobile resolves its `versions` map locally: the highest three-part SemVer key at or below the effective app version wins. The flags request does not send the app version. Each entry contains a complete config, not a patch. Copy the config that already applies at each new boundary. Change only `venues.kalshi.signingProfile`, using the CI object with exactly `id`, `version` (positive integer) and `sha256` (43 unpadded base64url characters). Use `kalshi-demo-signing` for dev/UAT and `kalshi-prod-signing` for prod. Preserve `allowedKeys`, `aud`, `authProfileId`, rollout controls and every unrelated setting. For each affected release, compare the resolved JSON before and after with `venues.kalshi.signingProfile` removed. Stop if anything else changed.
3. Keep the `0.0.0` default unpinned. For example, to authorize only 1.2.0 and 2.0.0, set v1 at `1.2.0` and v2 at `2.0.0`. Restore the corresponding configs without the pin at `1.2.1` and `2.0.1`. Without upper boundaries, later releases inherit the last pin. Check all intervening keys. Verify the resolved config on both builds and just outside each range after a successful flag fetch. A local override cannot authorize signing.
4. On the same demo deployment, verify a signed portfolio read and an order on each release. Compare the envelope's profile fields to CI without recording credentials or signatures. Alter one response byte on a cold cache and confirm signing stops while browsing works. Retire v1 in the test API and verify it rejects even warm v1 requests while v2 still works.
5. Builds that depend on the old discovery route must upgrade before they can sign after its removal. Coordinate that cutoff with the API owner. Keep every version needed by supported pin-aware builds until retirement. Obtain AppSec approval before production rollout.

### Incident response

- **Bad profile:** Do not point LaunchDarkly back to a lower version. Once the API accepts a signed mutation, the device refuses versions below that floor. Publish the last known good policy with a new, higher version, verify every replica and pin the new CI digest through the same approval process. Retire unsafe versions in the API.
- **Flag delivery outage:** Signing stops when the last successful flag fetch is one hour old, even with verified bytes on disk. Market browsing and the wallet remain available. Restore client-config or LaunchDarkly delivery and reopen Predict or retry the signed action. A profile download cannot extend the deadline.
- **Diagnosis:** In opted-in Sentry events, check the `PredictNext: venue profile refused` breadcrumb. `authorization_stale` means the cached timestamp expired or is in the future. Check flag delivery and device time. `authorization_unavailable` means no usable authorization: check Basic Functionality, rollout, release boundaries and pin format. For `hash_mismatch`, compare each replica's response bytes with the reviewed CI digest before changing the flag.

[ADR-0007](./adr/0007-release-pinned-signing-profiles.md) covers cache expiry and the version floor.

## Kalshi deposit-signing keys

Use the same `predictConfig` JSON shape in each LaunchDarkly environment. Merge
these fields into that environment's existing flag value; keep its rollout
settings. For dev, add this under `venues.kalshi`:

```json
{
  "aud": "<observed demo ISV admin ID from PRED-1666>",
  "allowedKeys": [
    {
      "kid": "kalshi-demo-isv-deposit-2026-12",
      "alg": "ES256",
      "kty": "EC",
      "crv": "P-256",
      "x": "<x from Kalshi's demo JWK>",
      "y": "<y from Kalshi's demo JWK>",
      "thumbprint": "ajhCN8jm2akqTB5zopY3diEt3V_3VtlMHhjzKiBGXEI",
      "revoked": false
    }
  ]
}
```

Luís must replace the placeholders with Kalshi's demo coordinates from Slack
and the observed demo audience from PRED-1666. Kalshi did not give the demo key
an expiry. In UAT and production, use the following under `venues.kalshi` and
omit `aud` until Kalshi confirms the key and audience for each environment
(PRED-1698 for the audience). Do not reuse demo values there.

```json
{
  "allowedKeys": []
}
```

| Field                    | Meaning                                                                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `aud`                    | Expected Kalshi ISV admin ID in the JWS. A nonblank string preserved as supplied for exact comparison.                                            |
| `allowedKeys`            | Public keys for deposit responses. Omit it or use `[]` when no keys are available. Two keys can overlap during rotation.                          |
| `kid`                    | Required nonblank JWK key ID from Kalshi's JWS protected header. If multiple otherwise valid keys use the same `kid`, mobile drops them all.      |
| `alg`, `kty`, `crv`      | Required literals: `ES256`, `EC`, `P-256`.                                                                                                        |
| `x`, `y`                 | Required 32-byte coordinates in canonical unpadded base64url. They must form a point on P-256.                                                    |
| `thumbprint`             | Required RFC 7638 SHA-256 thumbprint in unpadded base64url. Mobile recomputes it from `crv`, `kty`, `x`, and `y` and drops the key on a mismatch. |
| `notBefore`, `expiresAt` | Optional ISO 8601 UTC timestamps with at most millisecond precision. The start is inclusive and must precede the exclusive expiry.                |
| `revoked`                | Required boolean. `true` removes the key once the device receives the flag update, regardless of its time window.                                 |

Mobile drops malformed keys individually and strips fields outside the schema.
The selector returns `unverified` before flags load or when it cannot supply
both a usable key and an audience. Mobile refuses every `unverified` result
before it builds or signs a transfer, including when no keys have loaded.

**Release gate:** Before enabling UAT or production, confirm the environment's
signing key and audience. With a test account and live dev/UAT configuration,
verify a genuine sandbox deposit against the MetaMask Auth canonical profile ID
(Kalshi JWT `sub`). Then change only the returned address and confirm the app
refuses the deposit without reporting a transfer. Do not log the JWT or profile ID.
A mismatch blocks Add funds. Do not work around it by reading an expected
subject from the funding API or disabling the check.

The flag cannot change the Predict API host. The host comes from build-time
configuration, and the API must never accept a client-supplied deposit
destination. The address comes from the funding plan on that host. An attacker
who can edit the flag would still have to rewrite that API response to
redirect a deposit. [ADR-0006](./adr/0006-kalshi-deposit-response-keys.md)
records this decision and the limits of revocation with a cached flag snapshot.

## Consumers

- `selectActiveVenue` and `useActiveVenue()` return `{ status: 'resolving' }` or `{ status: 'ready', venue, source, ignoredPreference? }`.
- `selectVenueSelectionPreference` returns the stored preference, honored or not.
- `selectSelectableVenues` returns the Venues a preference may name, empty unless venue selection is enabled and more than one Venue is rolled out.
- `PredictVenueController:setVenueSelectionPreference(venue | null)` stores a choice (`null` returns to automatic).
- `PredictVenueController:stateChanged` publishes preference and history changes.

While the Active Venue is `resolving`, the root route and the legacy market-list route render nothing. Venue changes remount the active branch (`PredictImplementationSwitch`).

## Venue picker

`PredictVenueSelectorButton` (`venueSelection/`) sits next to the search icon on the PredictNext home and on both legacy Polymarket homes (`PredictFeed` and the redesigned `PredictHome`, through `PredictHeaderStacked`). It renders nothing unless `selectSelectableVenues` offers a choice, so the picker is absent rather than disabled while `predictConfig.venueSelection.enabled` is off or fewer than two Venues are rolled out.

Its bottom sheet lists selectable Venues and marks the Active Venue. Choosing one does two things in order:

1. Navigates to the root `Predict` route at its home, without legacy market-list parameters.
2. Calls `PredictVenueController:setVenueSelectionPreference`, remounting the root route on the chosen Venue's home.

The picker only writes the preference. Availability, Account Readiness, eligibility, rollout, and kill switches apply unchanged. Order handling reacts to the resolved Active Venue rather than the picker, so rollout changes and kill switches follow the same path as a manual selection.

The module imports nothing from legacy `Predict/`. Legacy headers import it from `PredictNext/venueSelection`, not from `PredictNext/index.ts`, because the entry point exports `PredictRoot`, which imports the legacy stack and would close a dependency cycle.

**Analytics.** Choosing a different Venue in the picker sends `Predict Venue Selection Changed` with `selection_reason: preference` when the user taps it: the event records the choice, not whether resolution then honored it. Re-choosing the Active Venue sends nothing, and so does the remount after a switch. A Venue the app picks on its own (a new session's regional default, a rollout or kill-switch change, a stored choice that stops applying) is detected in `predictVenueControllerInit`, which compares each resolution with `lastActiveVenue`, and is held until the next Predict visit reports it, so an unchanged relaunch sends nothing and a wallet user who never opens Predict is not counted. The mapping from `ActiveVenueSource` to `selection_reason` is in `analytics/venueSelectionChange.ts`.

The held change lives in memory only. `recordActiveVenue` persists `lastActiveVenue` straight away, but the event waits for a Predict visit, so an app killed before that visit never sends it: a change the app resolved silently is undercounted by exactly those runs, and a first-run `geolocation` event in particular can be lost that way. Holding it in persisted state would fix the count, at the cost of storing an event. `destroy()` and `clearState()` drop any held change, so one person's change is never sent under the next person's wallet.

**Venue Unavailable.** `Predict Venue Unavailable` is sent by the component that renders the unavailable state, once per mounted view for each distinct report. One Home view can send two: a region-blocked balance (`geo_blocked`, from `BalanceUnavailableInRegion`) and a catalog that failed or supports no section (`catalog_unavailable`, `no_supported_sections`, from `HomeSectionsStatus`) are independent sections of the screen and both states are true when both happen. `unavailable_reason` keeps them apart, so count unavailable Home views per reason rather than adding the two into one.

## Order operations across a Venue change

Changing the Active Venue never redirects, loses, or duplicates a money operation for either Venue.

**The submission boundary.** A Kalshi Order Preview crosses the boundary when `PredictOrderService.commitPreview` hands its Commit to the transport. That happens synchronously with approval, before the bearer token resolves, so once the client may have sent the request the operation counts as submitted or ambiguous. An ambiguous POST is never resubmitted. After dispatch, observation reads the operation's receipt (`GET /v1/venues/{venueId}/orders/{previewId}`) until it resolves (see [ADR-0004](./adr/0004-signed-venue-profiles.md)).

| Moment of the change               | What happens                                                                                                                                                                                                                                                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Before the quote returns           | The quote request aborts, and any late answer is refused. Its Preview never becomes approvable.                                                                                                                                                                                                              |
| After the Preview, before approval | The Preview is cancelled. Its Commit is refused locally without a request, even after switching back.                                                                                                                                                                                                        |
| During the Commit                  | Nothing cancels. The operation keeps its Venue, Predict User, Preview, and destination, and is observed by reading its receipt via GET until it resolves.                                                                                                                                                    |
| After a lost response              | The operation stays ambiguous and is never cancelled or re-POSTed. Observation reads its receipt via GET. A missing-operation GET started after Preview expiry plus the 30-second grace resolves `not_placed`. A 401 or a Receipt already seen never resolves `not_placed`. A stale sheet cannot re-approve. |

An explicit unsent Commit refusal (`outcome: "not_placed"` or local `requestSent: false`) proves no operation exists. A Preview with no ambiguous history returns before the boundary, so an open sheet can approve it again and a later Venue change cancels it.

**Who notices the change.** `predictOrderServiceInit` subscribes to the Redux store through `subscribeToActiveVenueChanges` and calls `cancelUncommittedPreviews()` whenever `selectActiveVenue` resolves a different Venue, whether caused by the picker, a rollout change, or a kill switch. It runs whether or not a Predict screen is mounted. The Order sheet also compares its Venue with the Active Venue. A stale sheet drops its quote and uncommitted approval and disables every action except closing.

**Observation and notification.** Unresolved operations are observed in bounded 5-minute, 12-call sessions, whichever Venue is active and whether or not the sheet is open. Later eligible lifecycle events resume paused work. A newly resolved operation publishes `PredictOrderService:orderResolved` with operation references and canonical Receipt only, and presenters suppress duplicate toasts. Persisted terminal cleanup prevents launch-time replay while manual-review references stay visible. The Funding Wallet takes no part in a person-scoped Kalshi Order, so wallet account switches do not redefine recovery identity.

**Identity replacement.** Recovery uses the authenticated canonical Predict User, never the selected wallet account. Lock, sign-out, and background transitions cancel and generation-fence in-flight observations without deleting unknown outcomes. Wallet reset calls `PredictOrderService.reset()` to synchronously abandon work and clear durable safe references. Another identity cannot see or observe those references.

**Relaunch.** A safe dispatch journal writes before mutation dispatch, closing the gap before the server creates its operation row. Startup, foreground, and reconnect merge owner-scoped paginated unresolved discovery with that journal, then observe via GET only in bounded fair sessions. No approval or executable body is persisted and recovery never POSTs. Budget pauses and observation 404s preserve unknown references. The Portfolio panel shows checking and manual-review state with an observe-only refresh button.

**Legacy Polymarket.** Unchanged. Its toast registration and observation of submitted operations stay mounted regardless of Active Venue, and the Polymarket withdraw source balance (`get-balance-callback.ts`) never reads the Active Venue. A component-view test pins toast registration across a switch to Kalshi.
