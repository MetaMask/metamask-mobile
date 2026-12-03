# Collectibles module architecture

This is the ownership map for the current Mobile module. [Data sources](./data-sources.md) defines the contracts; the [DataService README](../../app/components/UI/Collectibles/services/data-services/README.md) owns read/write policy. Do not duplicate their cache or recovery rules here.

## Runtime paths

```text
Screen → query hook → @metamask/react-data-query / Messenger → CollectiblesApiDataService → CollectiblesApiClient
Screen → command hook → CollectiblesController → PackPartnerProvider → CollectiblesApiClient / Snap
Screen visibility → useCollectiblesOpenings → CollectiblesApiDataService → public REST snapshots
```

Collectibles API owns financial commands and indexed data; Social is independent. Reads do not trigger transaction creation. Queries own server data. The provider only orchestrates the current session, reads its payment receipts when needed and sends reviewed signing intent to the Snap. Both APIs are trusted as described in [data sources](./data-sources.md#trusted-api-responses).

## Module ownership

Paths below are relative to `app/components/UI/Collectibles/` unless stated otherwise.

| Location                                                     | Responsibility                                                                          | Keep out                                                                    |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `controllers/CollectiblesController*`                        | Engine/messenger commands and current-session presentation                              | Artwork selection, owned-card snapshots and server-response TTLs            |
| `providers/pack-partner/PackPartnerProvider.ts`              | Current-session purchase, opening and sale progress; passes reviewed intent to the Snap | Display caches and speculative provider dispatch                            |
| `providers/pack-partner/{types,utils,constants}`             | API type aliases, transient operations, signing inputs and network configuration        | Social/Collectibles API business calculations                               |
| `services/clients`                                           | Typed transport contracts, first-party HTTP calls and temporary static backend clients  | UI state, navigation and a simulated indexer/backend                        |
| `services/data-services`                                     | Background cached reads, descriptors, invalidation and cache-update events              | Persisted financial workflow state                                          |
| `types/collectibles.ts`                                      | Application aliases for API responses and transient session types                       | A second schema or identity mapper                                          |
| `providers/pack-partner/hooks`                               | Account, settlement balance, signing and temporary operation state                      | Toasts, translated error copy, onboarding and portfolio presentation        |
| `hooks` and `utils`                                          | API query hooks, presentation polling, localized feedback and display formatting        | Direct HTTP, independent response caches or duplicate backend calculations  |
| `views`                                                      | Route/screen orchestration, navigation, sheets and screen-local state                   | Protocol parsing and signing rules                                          |
| `components`                                                 | Reusable rendering and interactions built from the installed design system              | Owning a route merely because a tile opens it                               |
| `constants/packArtwork.ts` and `utils/packClassification.ts` | Explicit provider:code names/images/halo colors, hero titles and numbered tier badges   | Price-based artwork inference, catalogue snapshots or controller state      |
| `assets` and `components/CollectiblesMotion`                 | Reviewed bundled artwork/video and Replit animation source/runtime bridge               | Remote executable scripts, wallet access or replacement animation timelines |
| `app/core/Engine/controllers/collectibles-*`                 | Initializes services, clients and the controller                                        | Screen-specific behavior                                                    |

`DiscoveryCard` is a reusable public-card tile: it renders metadata and invokes an `onPress` callback. `views/CollectiblesCard/DiscoveryCardDetail.tsx` owns the public/historical detail orchestration and purchase-review navigation. Owned-card sale actions stay separate from that public detail. Import the tile and detail from their own files; do not re-export the screen through a tile module.

Presentation reuse follows the installed MetaMask design system: `SectionHeader`, `Card`, `ActionListItem`, `ListItemSelect` and the `BottomSheet` family own generic interaction and layout. `CollectiblesSheetModal` only hosts a sheet in a native modal with safe-area and gesture contexts; it does not own dismissal policy or purchase/sale state. Keep those guards in the consuming sheet. `DiscoveryCard` renders public pool items and openings; `CardTile` renders owned cards, with `CardTileSkeleton` matching its compact and grid geometry. `CollectiblesSearchEntry` shares navigation-versus-inline input behavior around `TextFieldSearch`. Do not copy feature-owned components or add a second gesture/animation implementation.

Notifications reuse the app-root MetaMask Design System toaster. `utils/toasts` only guards that shared call so notification failure cannot change a transaction result; it provides no toast renderer or state. This presentation code belongs to the remainder PR, not the provider PR. Collectibles uses stack navigation and does not modify the wallet's shared floating tab bar.

Pack presentation uses one explicit name/image/optional halo-color map keyed by `provider:pack-code`. Screens and search share the same lookup; unmapped packs retain their API name and a fallback illustration. Background lighting belongs to the component, and artwork keeps its transparent margins. Display assets never change a provider offer's code, quoted amount, odds or transaction payload.

## State and extension rules

Server reads belong to their DataService; form inputs and visual progress belong to their screen. The controller keeps signed operations in memory for presentation. Collectibles API owns durable receipts and the index. See [payment recovery](recovery-persistence.md).

There is one execution provider today. Do not introduce a provider registry, generic capability framework or provider-to-application mapper in anticipation of another one. API responses are authoritative; provider differences belong in the backend unless Mobile signing requires a concrete distinction. Social and Collectibles API remain distinct clients with their own ownership.

Keep changes local: separate reusable presentation from screen orchestration, but do not split every JSX section into a new abstraction. Read the [module agent index](../../app/components/UI/Collectibles/AGENTS.md) and the [validation entrypoints](../../app/components/UI/Collectibles/README.md#validation) before changing behavior.

## Keep the pattern, limit the surface

This module uses the MetaMask/PredictNext foundation: `BaseDataService` and TanStack Query for cached reads, Messenger registration at the Engine composition root, React query hooks, and server receipts for operation recovery. The workflow provider calls the API client directly when the operation requires fresh reads or deliberate retry policy. See the [concrete PackPartner cases](../../app/components/UI/Collectibles/services/data-services/README.md#workflow).

Keep a generic hook for each supported API read, even while replacement screens are being built. Component variants still need a concrete consumer. The static backend clients implement the same supported contracts. Keep query results read-only in consumers. Remove unreachable UI and its effects together: an invisible legacy funding sheet must not keep a funding state machine mounted. Preserve recovery checks whose similar code handles different uncertainty states. The [agent entrypoint](../../app/components/UI/Collectibles/AGENTS.md) maps each task to its owner and validation boundary.

### Generic read ownership

Endpoint hooks live in `hooks/collectibles-api` and `hooks/social-api`; UI adapters live in `hooks/presentation`. See the [hook index](../../app/components/UI/Collectibles/hooks/README.md) and [service index](../../app/components/UI/Collectibles/services/README.md).
Only account/signing/temporary-operation hooks remain under `providers/pack-partner`.
API identifiers are opaque: forward `packType`, use `external_id` when the partner
needs its native identifier, and format base-unit amounts only for presentation.
Do not restore the retired mock catalogue screens or local Epic ranking helpers;
the active navigator uses `CollectiblesScreenStack` and the API's ranked catalogue.
