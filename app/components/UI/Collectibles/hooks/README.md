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

Use `useCollectiblesPackTypes` for catalogue sorting (including volume/epic ratio),
`useCollectiblesPacks` for public openings or greatest hits, and the wallet/card
hooks for ownership, balance and statistics. Keep supported endpoint hooks even
when their replacement screen is not connected yet.

`useCollectiblesWalletCards(address, filters)` returns matching `items` plus the
wallet's unfiltered `totalInsuredValue` and `categories`. Categories use the pack
catalogue's order and include only categories represented in the wallet. Older
offline snapshots retain their cards and balance and show an empty category list
until the next online refresh.

`providers/pack-partner/hooks/` exposes current operations and purchase commands,
without localized feedback or toasts.

Social hooks and presentation adapters, including the recent-openings queue,
remain in `collectibles-rest`. Do not add a mapper or screen-specific default to a
generic endpoint hook. Additional behavior belongs in a presentation hook.

## Validation

Hook contract tests verify endpoint options and query descriptors. Provider-hook
tests cover selected accounts, operation state and commands. Service integration
tests own cache, pagination and offline snapshot behavior.

Settlement USDC balance reads and their tests remain in `collectibles-rest` until
the transport and Devnet support are resolved.
