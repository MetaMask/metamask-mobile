# Collectibles hooks

Import each hook from its named file. No barrel modules or compatibility aliases.
A supported endpoint keeps its hook even before a screen consumes it.

## Collectibles API

`useCollectiblesPackTypeEpicIntervals({ packType, limit }, { enabled })` reads
`GET /v1/pack-types/{packType}/epic-intervals`. The API defaults to 20 intervals
(1–100 allowed), newest first, including the ongoing interval with null end fields.
`pullCount` excludes both Epic boundaries; consecutive Epics have a zero count.
An empty list means no Epic baseline was observed. Counts and ordering come from
the API; the hook does not calculate odds or intervals. Unknown network quality
allows reads; offline or explicitly disabled queries do not fetch. There is no
automatic polling. Screens can request a refresh through the query result.

`collectibles-api/` contains reads named after the API resource. The corresponding
client and DataService methods use the same resource name (`get…` → `useCollectibles…`).
Parameters and results derive from the client contract. Screens choose filters,
sort, time window, address and page size; hooks do not choose section presets.

| Endpoint (under `/v1`)                      | Hook                                   |
| ------------------------------------------- | -------------------------------------- |
| `GET /pack-types`                           | `useCollectiblesPackTypes`             |
| `GET /pack-types/{packType}/cards`          | `useCollectiblesPackTypeCards`         |
| `GET /pack-types/{packType}/stats`          | `useCollectiblesPackTypeStats`         |
| `GET /pack-types/{packType}/epic-intervals` | `useCollectiblesPackTypeEpicIntervals` |
| `GET /pack-categories`                      | `useCollectiblesPackCategories`        |
| `GET /packs`                                | `useCollectiblesPacks`                 |
| `GET /packs/{packId}`                       | `useCollectiblesPack`                  |
| `GET /cards/{cardId}`                       | `useCollectiblesCard`                  |
| `GET /cards/{cardId}/stats`                 | `useCollectiblesCardStats`             |
| `GET /wallets/{address}/cards`              | `useCollectiblesWalletCards`           |
| `GET /wallets/{address}/cards/balance`      | `useCollectiblesWalletCardsBalance`    |
| `GET /wallets/{address}/packs`              | `useCollectiblesWalletPacks`           |
| `GET /wallets/{address}/stats`              | `useCollectiblesWalletStats`           |
| `GET /wallets/stats?addresses=…`            | `useCollectiblesWalletsStats`          |
| `GET /wallets/pokedex?addresses=…`          | `useCollectiblesWalletsPokedex`        |
| `GET /wallets/leaderboard`                  | `useCollectiblesWalletLeaderboard`     |

`Wallet` means one address; `Wallets` means the API's multi-address aggregation.
Pack types describe products; packs represent indexed purchases/openings.
`PackTypeCards` exposes cursor pages and a flattened, deduplicated `cards` list.
Greatest Hits uses `useCollectiblesPacks` with the screen's insured-value ordering
and time window. It does not have a second endpoint or hook.

## Social API

`social-api/` contains one file per Social read or command, prefixed with
`useCollectiblesSocial` to distinguish profile-based Social data from address-based
Collectibles data. Reads cover `Leaderboard`, `Feed`, `Profile`, `ProfilePokedex`,
`ProfileCollectibles`, `ProfileFavoritePacks`, `Comments` and `PackContext`.
Commands are `AddComment`, `SetReaction`, `ShareCards` and `SetFollow`.
`useSocialCommand` is their shared mutation implementation, not another endpoint.

## Presentation

`presentation/` adds actual UI behavior on top of reads or provider commands:

- `useCollectiblesOpenings`: chronological polling, bounded insertion queue and pause/resume.
- `useAvailableCollectiblesPackTypes`: hide unavailable/offline catalogue entries.
- `useOwnedCollectiblesCards` / `useOwnedCollectiblesCard`: selected account and current-sale display.
- `useCollectiblesPortfolioValue`: API balance conversion for the wallet breakdown.
- Offer display, buyback countdown, sharing, sale feedback and device-capability budgets.

These adapters may choose presentation behavior; generic endpoint hooks must not.
Account, signing and current-operation hooks remain in `providers/pack-partner/hooks`.

## Verification

This reorganization preserves behavior. Existing hook contract tests check parameter
forwarding, queue timing and display adapters; service integration tests check the
registered actions and cache. Component-view tests exercise the consuming screens.
Do not add tests just to assert filenames or folder layout.

## Epic interval test coverage

Epic interval tests cover the Messenger action, separate pack/limit cache keys,
explicit invalidation and HTTP errors. Hook contract tests are a unit fallback
until a screen consumes this endpoint; no native behavior requires device tests.
