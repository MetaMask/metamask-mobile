# Collectibles hooks

`collectibles-api/` hooks call `useQuery` from `@metamask/react-data-query` with a
factory from `services/data-services/collectiblesQueryKeys.ts` and return its
result unchanged. The factories own every query key, so the data service,
invalidation and hooks share one definition. Add a hook when a screen reads the
endpoint. `useCollectiblesQueryOptions` pauses reads while locked or offline and
disables focus/reconnect refetches to avoid requesting a bearer token before React
processes an auto-lock.

Use `usePackTypes` for the ranked catalogue. Each item contains
`{ pack, stats }`. A catalogue read also populates the detail cache for the same
API source. For five minutes from that request, `usePackType(packType)`
can read the pack without a detail GET, regardless of the catalogue's filters or
reporting window. A cold or stale detail reads the individual pack type from the API.
Use `useOpenedPacks` for public openings or greatest hits.

`providers/pack-partner/hooks/` exposes current operations and purchase commands,
without localized feedback or toasts.

Social hooks and presentation adapters, including the recent-openings queue,
remain in `collectibles-rest`. Do not add a mapper or screen-specific default to a
generic endpoint hook. Additional behavior belongs in a presentation hook.

## Validation

Hook contract tests verify endpoint options and read gating. Provider-hook
tests cover selected accounts, operation state and commands. Service integration
tests own cache, pagination and offline snapshot behavior.

Settlement USDC balance reads and their tests remain in `collectibles-rest` until
the transport and Devnet support are resolved.
