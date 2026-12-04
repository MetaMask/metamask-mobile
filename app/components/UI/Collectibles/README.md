# Collectibles Pack Partner integration

This branch adds Pack Partner to the existing Collectibles module. Tapping the homepage carousel title opens `CollectiblesHomeScreen` in `CollectiblesLayout`. Back returns to the wallet.

## PR stack

The module initialization (#41012), API client (#41167) and data service
(#41229) are on `main`. The remaining stack starts with 6.3 on `main`;
each following branch contains one commit based on its predecessor:

| Order | Branch suffix                            | Scope                                                                            |
| ----- | ---------------------------------------- | -------------------------------------------------------------------------------- |
| 6.3   | `collectibles-6.3-pack-partner-provider` | Current purchase, opening and buyback execution; remove legacy partner transport |
| 6.4   | `collectibles-6.4-controller`            | Workflow actions, current-session state and Engine activation                    |
| 6.5   | `collectibles-6.5-hooks`                 | Endpoint query hooks, provider command hooks and USDC balance                    |
| 6.6   | `collectibles-6.6-engine-lifecycle`      | Wallet reset, cache cleanup and Engine destruction                               |
| 7.1   | `collectibles-7.1-epic-interval-history` | Epic interval history endpoint, cache and query hook                             |
| Rest  | `collectibles-rest`                      | Social implementation, presentation and remaining integration                    |

Every branch has the `0xEdouardEth/` prefix. PR descriptions are stored in commit
bodies. Tests ship with their owning block. The existing Social Engine
registration remains in place; Social implementation is deferred to `rest`.
Module registration stays with each module. Engine reset/destruction and their
tests are reviewed separately in `collectibles-6.6-engine-lifecycle`.
Legacy deletions accompany the replacement that makes them obsolete and can make
the total diff larger than the new code being reviewed.

When a lower branch merges, rebase descendants successively on `main` and retain
only each branch's own change. Compare PRs against their immediate parent, not
against `main`. `rest` must sit above the latest extracted branch and contain only unextracted work. Never
replay the original POC commit above the extracted blocks.

## Naming convention

The feature is **Collectibles**, always plural. Use `Collectibles` for class,
component and type prefixes (`CollectiblesController`, `CollectiblesPack`),
`collectibles` for functions, paths, query keys and feature-owned identifiers,
and `COLLECTIBLES` for constants, routes and environment-variable prefixes
(`MM_COLLECTIBLES_*`). The remote feature flag is `collectiblesEnabled`.
Apply this convention to controllers, services, clients, hooks, tests, translations
and documentation. Do not introduce singular feature aliases.

Existing platform NFT terminology and external package, provider or design-source
contracts retain their original names; a module rename must not alter those APIs.
This is a coordinated rename of an unreleased module, not a second controller or
compatibility layer.

## Feature flag

The homepage section, Trade menu and navigator registration use `selectCollectiblesEnabled`.
The version-gated remote flag `collectiblesEnabled` takes priority:

```json
{ "enabled": true, "minimumVersion": "8.23.0" }
```

The shared validator checks the installed native app version. A valid disabled
flag keeps the feature hidden. When the validator returns `undefined` (missing or
invalid flag, or the development remote-flag override), development builds can
fall back to `MM_COLLECTIBLES_ENABLED=true`. Release builds have no local fallback.
Visibility does not depend on the selected account or its network. See the
[shared flag rules](../../../../docs/readme/version-gated-feature-flags.md).

## Pack Partner integration

The [API client](services/clients/README.md) supplies typed responses and commands.
The [DataService](services/data-services/README.md) owns reads and offline snapshots.
The [provider](providers/pack-partner/README.md) orchestrates purchase/open/buyback
sessions and delegates signing guards to the Solana Snap. The legacy direct
partner client, schemas and model mappers have been removed.

Controller activation follows in 6.4; endpoint and operation hooks follow in 6.5.
The homepage entry and existing screens are unchanged by this infrastructure.

## Controller registration and persistence

`CollectiblesController` extends `BaseController` with an empty state. Engine
creates its messenger and controller, passes `persistedState.CollectiblesController`
(or the default state), and exposes it through `Engine.context` and `Engine.state`.
The standard `getState` action and `stateChanged` event connect it to Redux and
the existing controller storage discovery. Wallet reset calls `clearState`.
Controller state is excluded from exported state logs.

This preserves the standard persistence and restoration wiring. There are no
persisted fields yet: `metadata` is empty, so `EngineService` has nothing to write
to disk. Future state fields must declare their persistence metadata and default
values. Do not introduce a custom storage implementation, immediate disk flush,
or migration from the unreleased Gacha prototype.

Implementation references:

- [Engine initializer](../../../core/Engine/controllers/collectibles-controller/index.ts)
- [Messenger registration](../../../core/Engine/messengers/collectibles-controller-messenger/index.ts)
- [Engine persistence](../../../core/EngineService/EngineService.ts)
- [Controller storage](../../../store/persistConfig/index.ts)

### Environment

Set `MM_COLLECTIBLES_API_URL` to the API origin (without `/v1`) in local `.js.env`.
Without an origin the client uses static fixtures and disables signing. Configured
requests obtain the existing MetaMask bearer token. Partner keys stay on the API.
The reviewed API settlement asset determines the Snap network; Mobile does not
select a second network independently. The published Snap dependency is unchanged.

`MM_PACK_PARTNER_WEBSITE_URL` is an optional HTTPS link for external browsing.
Collectibles does not extend QuickBuy; future product screens disable Buy when
USDC is insufficient until MetaMask Pay supports the destination.

## Module boundary

Code outside `app/components/UI/Collectibles/` imports only the module's public
API, [`index.ts`](index.ts). It exports exactly what callers are supported in
depending on; everything else is private. When a caller needs something new,
add a named export to that file rather than reaching inside.

These rules follow from it:

- **`index.ts` is a boundary, never a file name.** A module carries its own
  name (`routes/CollectiblesLayout.tsx`, `selectors/featureFlags.ts`): a lone file does not
  become `index.ts` just because it sits in its own directory, because that
  makes it unsearchable by name. `index.ts` is reserved for the module entry
  point above and for component directories, where the
  [component scaffold](../../../../.agents/skills/mms-component-scaffold/SKILL.md)
  requires one. Never use `export *` in either: Metro does not tree-shake
  barrels, so importing one symbol evaluates the whole file at startup.
- **Internal files have explicit names and direct imports.** Provider contracts,
  schemas, constants and utilities have named files; do not introduce barrels.
  Shared contracts are not duplicate runtime schemas or mappers.
- **Composition wiring is listed, not re-exported.** Engine init, its
  messenger, `Engine.types` and the navigation param list have to reach inside
  the module. They are named in the fence's composition allowlist, so the
  dependency stays visible instead of being hidden behind an export that
  product code could then use by accident.

## Scope for contributors and agents

This change adds the API-backed execution provider and removes legacy partner
transport, schemas and mappers. State access, signing and read invalidation are
injected; controller activation follows in 6.4. The already-registered data service
continues to own read caching and complete offline collection snapshots. Financial
commands call the client directly and never inherit read retries.

## Test layer placement

Provider tests exercise command deduplication and purchase/open/buyback sessions
with API and Snap I/O substituted. Adapter and utility tests cover signing requests,
receipt projection and operation transitions. Controller activation and its
integration tests follow in 6.4; no screen consumes this provider yet.
Existing service integration tests retain real HTTP client, Messenger, query bridge
and storage behavior with HTTP/disk boundaries substituted.

```sh
yarn jest app/components/UI/Collectibles/providers/pack-partner --runInBand
yarn test:integration:one --testPathPattern="app/components/UI/Collectibles/.*\.integration\.test\.ts$" --runInBand --no-watchman
```

### Test conventions

Start with the repository's [mobile testing guide](../../../../.agents/skills/mms-mobile-testing/SKILL.md)
and [component-view conventions](../../../../docs/testing/component-view-tests.md).
Apply these rules to Collectibles tests, including its homepage entry outside
the module directory:

- **Translated copy:** use `strings('collectibles.title')`
  from `locales/i18n` when querying localized text, rather than repeating the
  English copy. This keeps tests aligned with translation keys when copy changes.
  Use exported test-ID constants for structural queries.
- **Fresh elements after transitions:** do not hold a `findBy*` result across
  navigation, loading or a state change that can remount the element. Await the
  relevant readiness marker, then press a fresh `getByTestId(...)`. For assertions
  after navigation, use `waitFor(() => expect(screen.getByTestId(...)).toBeOnTheScreen())`.
- **Isolated Engine updates:** use the [Collectibles renderer helpers](../../../../tests/component-view/renderers/collectibles.tsx)
  for simulated controller updates. Preserve other flags and controller fields
  such as `cacheTimestamp`; save the previous Engine state and restore it in
  `finally`, even if an assertion fails. `jest.clearAllMocks()` does not undo
  assignments to `Engine.state`. Isolation must hold between iOS and Android runs.
- **Distinct coverage:** selector logic and the initial flag gate have unit
  coverage. Keep the live kill-switch scenario in component-view tests: first
  show the section, then disable the flag through the Engine-to-Redux update
  path and assert that it disappears without remounting the homepage. Explain
  this distinction rather than duplicating a static visibility test.
- **Accurate test names:** name only conditions explicitly established by the
  fixture and behavior asserted by the test. Do not claim an account or network
  scenario merely because the fixture happens to default to it.

The [homepage entry tests](../../Views/Homepage/Sections/Collectibles/CollectiblesSection.view.test.tsx)
demonstrate these conventions. The [testing skill's component-view rules](../../../../.agents/skills/mms-mobile-testing/references/component-view.md)
also cover localized labels and mock isolation.

### Review evidence

Follow the repository's [Definition of Ready for Review](../../../../docs/readme/ready-for-review.md).
Keep PR descriptions and Gherkin aligned with the actual plural identifiers,
especially `collectiblesEnabled`, `MM_COLLECTIBLES_ENABLED` and `CollectiblesController`.
Document the platform, build type and exact flag setup, including remote-flag
precedence. Report commands and results actually obtained on the reviewed code;
component-view runs for Android are not Android device tests. State unperformed
or non-applicable performance checks explicitly, and provide screenshots for
visible changes from the branch under review, not from the full POC.
