# Social data in Mobile

`@MetaMask/social-ai` owns this module and its tests. API operations run through
the Mobile-owned `SocialDataService`, which extends `@metamask/base-data-service`.
New endpoints used by Social query options do not require a separate package
release or a Messenger action per route.

## Import boundary

Consumers import from `#app/core/Social`. That entry point keeps query options,
domain helpers and public types stable while their implementation can move
within Social. For example, a feature hook imports `positionByIdOptions` from
`#app/core/Social`, not `#app/core/Social/queries/positions`.

Add a named export to the relevant domain in `index.ts` with its first
production caller. Use `export type` for types. Remove it with its last caller.
Never re-export a whole module. Keep request builders, transport errors,
query key layout and the cache policy table private. Expose options,
domain actions and error predicates instead.

Inside Social, use direct relative imports to avoid cycles through the public
entry point. Tests and test infrastructure can use `#app/core/Social/testUtils`;
production code cannot. Dependencies point from features into Social, so
navigation, analytics, UI models and screen hooks stay with the feature.
See [AGENTS.md](AGENTS.md) for the coding checklist.

## Where code belongs

- `SocialDataService.ts` owns execution policy: one transient GET retry, circuit
  breaking and never-retried commands. Its internal query and mutation entries
  use unique, non-identifying keys and expire immediately after execution; they
  are not shared across calls or persisted.
- `client/` owns the endpoint contracts and one HTTP attempt, including encoding,
  authentication, cancellation, the deadline and sanitized telemetry.
  `client/instance.ts` composes the service with Mobile dependencies and exposes
  its internal endpoint facade. The foundation doesn't register the service in
  Engine or switch on any production consumers.
- `domain/` holds pure decisions: position attribution, address verification
  and copy-trade payloads. No Engine, Redux, React or React Native. Export a
  new helper through `index.ts` only if a caller outside Social needs it.
- `queries/` owns reads, pagination, writes and reconciliation. React Query
  owns reusable Social API responses and in-flight deduplication. All TTLs and page limits live in
  [cachePolicy.ts](queries/cachePolicy.ts). `realtime/` manages subscriptions
  on the shared socket and reconciles events with that same cache.
- `session/` owns viewer identity, readiness, cancellation and legacy cache
  deletion. `resolveSocialProfileId` is pure. Passive readers use the shared
  `useSocialProfileId` hook; only explicit onboarding or X actions may call
  `getSocialProfileId`, which can sign in and returns `undefined` on failure.
- `telemetry/` records bounded request and query metadata. Do not pass raw
  errors, payloads, addresses or query keys to reporting sinks.
- `testUtils/` exposes synthetic fixtures and test-only helpers. Keep
  behavioral tests next to their implementation.

Shared presentation, profile copy, performance traces, analytics and activity
storage live in
`app/components/UI/SocialLeaderboard/`. The Social route owns account-list
presentation, React error reporting and post-trade prompt policy and storage.
These product preferences are not API responses. Wallet reset coordinates
profile, consent and activity cleanup in `app/core/Authentication/`; neither
presentation nor wallet reset is a dependency of this module.

## Example: position by ID

1. Check the backend controller, guard, DTO **and serialized response**. Keep
   the wire contract in `client/types/`. `client/endpoints/positions.ts` encodes
   the ID and maps this endpoint's 404 to `null`; shared posts do not treat
   a 404 as a successful empty response. Register new groups in `client/endpoints/index.ts`.
2. The internal `socialApiClient` calls `SocialDataService` with Mobile fetch,
   the build URL and a request-time token lookup. Required authentication fails before dispatch.
   Only opt into optional auth when the route and UI both allow anonymous use.
   Never log request data, identifiers or raw errors. Check `httpStatus` and
   `SocialApiError.kind` inside Social instead of parsing messages. Features
   use predicates such as `isSocialCancellation` and `isSocialTimeout`.
3. Define options in `queries/`, using a named [cache policy](queries/cachePolicy.ts)
   and `socialRead` for the cancellation signal and shared retry deadline.
   Never enable TanStack retries on top of the service's retry. Keep
   single and infinite keys distinct. Include every input affecting the response.
   Expose options through `index.ts`, never the client. Examples:

   ```ts
   const scope = useSocialScope();
   const result = useQuery({
     ...positionByIdOptions(positionId, scope),
     enabled: scope.ready && focused,
   });
   ```

   On explicit, unlocked deeplink entry:

   ```ts
   const scope = await ensureSocialSession();
   const position = await queryClient.fetchQuery(
     positionByIdOptions(positionId, scope),
   );
   if (scope !== getSocialScope() || !position) return;
   ```

   `scope` is a read-only snapshot of `generation`, `profileId` and `ready`.
   Pass it intact. Locking pauses reads without changing cache ownership.
   Token Details projects the enriched result without replacing it. Use
   `prefetchQuery` only to warm data. React Query owns deduplication and
   retention. The service retries only the failing GET within the 15-second
   deadline, not the whole infinite query. Passive prefetch requires
   `isSocialReady()`; never initiate login from background work.

## Writes and live data

Use `socialWritePolicy` for mutations. Guard duplicate user intents, cancel
conflicting reads and roll back only the affected target in the original
session. Reconcile dependent keys on success even when fresh: e.g. following
changes affect profile counts, connections, Following feeds and chart markers.
Never replay a dispatched comment automatically; an unconfirmed submission
keeps its draft. A conflict is not confirmation.

Acquire realtime scopes only for active readers. Release on blur, background
and teardown; never close the shared socket. Check the viewer, filters and
revision before patching query data. Preserve HTTP freshness, cursors and
fields absent from partial events. Reconcile the newest window on return;
do not treat absence from page one alone as a deletion.

## Test layer placement

Use synthetic factories in `testUtils` and mocked I/O. No local credentials,
real account data or backend checkout is required. Test encoding and pure
merges next to the implementation, exercise client/query behavior with the
Social integration harness, and test screen interactions in component views.
Run `yarn jest app/core/Social --runInBand --coverage=false` and the affected
feature suites. Run integration tests separately with `-c jest.config.integration.js`.
