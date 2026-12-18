# Social data in Mobile

`@MetaMask/social-ai` owns this module and its tests. API operations run through
the Mobile-owned `SocialDataService`, which extends `@metamask/base-data-service`.
Engine registers it alongside the legacy `SocialService` during migration.
New endpoints are named Messenger actions and need no separate Core release.

## Import boundary

Engine and feature consumers import from `#app/core/Social`. The foundation
entry point exports Engine wiring and the profile ID resolver shared with
legacy callers. ESLint rejects deep imports. As features migrate, their
public query options, domain helpers and types can be added here without
exposing their implementation files.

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

- `SocialDataService.ts` calls `fetchQuery` for reads and `executeMutation` for
  commands. `BaseDataService` handles caching, deduplication, one transient GET
  retry and circuit breaking. Commands never retry. Pass the query's `signal`
  directly to `fetch`; commands use the viewer's signal. Engine supplies the
  base URL, viewer and Messenger. Keep auth, URL encoding and response validation
  in the service. `serviceCachePolicy.ts` registers reads and owns freshness
  and retention for individual API responses.
- `types/` contains request and response contracts grouped by domain.
  `errors.ts` defines sanitized errors and the predicates used to handle them.
- `domain/` holds pure decisions: feed networks, position attribution, address
  verification and copy-trade payloads. No Engine, Redux, React or React Native. Export a
  new helper through `index.ts` only if a caller outside Social needs it.
- `queries/queryKeys.ts` defines the internal action-key contract used by both
  caches. `queries/queryOptions.ts` adapts it to the UI client. Keep assembled
  lists, page limits and pending-post state with their consuming adapters.
  `realtime/` manages subscriptions on the shared socket and reconciles events
  with that same UI cache.
- `session/lifecycle.ts` owns viewer readiness, cancellation and cache
  retirement. `session/hooks.ts` exposes its React subscriptions. The pure
  `session/resolveSocialProfileId.ts` prefers canonical IDs and falls back
  to legacy IDs. The explicit auth lookup stays in `app/util/social` until
  Profiles migrates its callers; migrated passive readers use the session
  snapshot. Cutover startup owns legacy cache deletion.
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

Check the backend guard, DTO and serialized response. Implement the request in
`SocialDataService` and register its cache policy in
[`serviceCachePolicy.ts`](serviceCachePolicy.ts).
`fetchPositionById` encodes the ID and maps 404 to `null`
before caching. A shared post's 404 remains an error. Only explicitly public
holder requests can omit authentication.

Follow [Core's UI integration pattern](https://github.com/MetaMask/core/blob/main/docs/legacy/data-services-announcement.md#ui-integration).
Inside Social, build domain options with `readQueryOptions('fetchPositionById', scope, { positionId })`.
The key is the action followed by its arguments. For example, this is the
equivalent hook with the key expanded:

```ts
import { useQuery } from '@metamask/react-data-query';

const { generation, profileId, ready } = useSocialScope();
const result = useQuery<Position | null>({
  queryKey: [
    'SocialDataService:fetchPositionById',
    { generation, profileId },
    { positionId },
  ],
  enabled: ready && focused,
});
```

No UI `queryFn` or extra retry. Use `queryClient.query(options)` for imperative
reads and `queryClient.invalidateQueries({ queryKey })` to refresh a UI query
and its service entry. For a service-only entry, invalidate via Messenger.
For an infinite list, keep the assembled pages under a separate viewer-scoped
key. Its `queryFn` calls the Messenger action with the actual page or cursor.
The service shares in-flight page requests without retaining settled pages.
The UI owns list retention and reconciliation. Set `retry: false` on the
list to avoid replaying pages.

Locking pauses reads without changing cache ownership. Retiring a viewer
cancels pending work and clears both caches. Never initiate login from
background work.

## Writes and live data

Register writes in `commands` and call them through Messenger, e.g.
`messenger.call('SocialDataService:follow', scope, { targets })`.
Disable retry and offline replay in UI mutation options. Guard duplicate user intents, cancel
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
merges next to the implementation and exercise service/query policy with the
real service and UI query client against mocked I/O. Use the shared Social
integration harness for the Engine and UI query bridge seam. Screen
interactions belong in component views.
Run `yarn jest app/core/Social --runInBand --coverage=false` and the affected
feature suites. Run integration tests separately with `-c jest.config.integration.js`.
