# Collectibles Pack Partner integration

This branch adds Pack Partner to the existing Collectibles module. Tapping the homepage carousel title opens `CollectiblesHomeScreen` in `CollectiblesLayout`. Back returns to the wallet.

## Review stack

The client and registration scaffolds are already merged. The remaining stack is:

1. Pack Partner data service and complete collection snapshots.
2. Pack Partner transaction provider.
3. Controller operation journal and recovery actions.
4. Pack Partner hooks and selectors.
5. Collectibles API client contract and mock.
6. Collectibles API data service and hooks.
7. Social API client contract and mock.
8. Social API data service and hooks.

Each step includes its tests. Product screens and native transaction activation
remain in `collectibles-rest`, based on the last step.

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

The merged client provides the validated `PackPartnerApiClient`, transport errors,
response schemas, shared contracts and environment configuration. The client
supports the read and transaction endpoints; it does not schedule reads, cache
responses, sign transactions or automatically replay financial commands.
All settlement amounts are exact decimal strings of USDC base units (six decimals).
Prepared packs require non-blank memos and transaction bytes, for both single
and batch generation. Empty or whitespace-only values fail with `INVALID_RESPONSE`
at the client boundary before being returned to a caller.
Submission responses also require a non-blank signature, even when `success`
is omitted; `success: false` still rejects the submission.

The controller remains the empty initialization shell. Transaction orchestration
and its journal arrive in the controller change; React hooks and balance reads arrive in their own change.
The homepage entry and placeholder screen are unchanged.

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

Metro rejects an unsupported network when creating the bundle.
`MM_COLLECTIBLES_ENVIRONMENT` selects `devnet` or `mainnet`. When unset, development
builds default to devnet and other builds to mainnet. Configure
`MM_PACK_PARTNER_{DEVNET,MAINNET}_{API_URL,CARDS_API_URL,WEBSITE_URL}` only in ignored
local configuration. Empty endpoints disable partner calls; see `.js.env.example`.

`PACK_PARTNER_DEVNET_API_KEY` is a **temporary local-development workaround until the proxy is configured**. Set it only in the ignored local `.js.env`, never in CI, shared builds or release configuration. The client sends `x-api-key` only in a development build on devnet, and only to the packs API, never the cards API. Mainnet and release builds ignore any key, including an explicit client option; there is no mainnet key variable. An empty key preserves public access. Remove this workaround when authentication moves behind the proxy. Configuration and transport tests cover the development/environment combinations.

Signing is not wired at this step. The published Solana Snap dependency is unchanged.

Collectibles does not extend QuickBuy. Future product screens must disable Buy
when Solana USDC is insufficient and keep alternate-token payment disabled until
MetaMask Pay supports that destination.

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

This change implements Pack Partner reads on the already-registered data service.
It does not activate transaction workflows or add screens. The service owns query
policies, deduplicates concurrent reads and persists only complete collection
snapshots through the existing StorageService. Catalogue and buyback offers are
not persisted. Wallet resets fence pending writes before clearing storage.

## Test layer placement

Integration tests exercise the real HTTP client, data service, messenger, UI query
bridge and storage service with HTTP/disk boundaries substituted. Unit tests cover
metadata normalization, catalogue eligibility and the concurrency limiter. Do not
repeat these cache scenarios in a second unit suite or defer tests to Rest.

```sh
yarn jest app/components/UI/Collectibles/providers/pack-partner/utils --runInBand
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

## Transaction provider

The provider owns purchases and buybacks, not read caches. Its caller must inject
a durable checkpoint, a memo-validating transaction decoder, scoped state and Snap
signing. Before submission it waits for the memo, submission marker and available
signature to reach disk; signed bytes stay in memory. A failed checkpoint stops
sending. Recovery reads the original memo and optional Solana signature without
resigning or resubmitting. A paid pack has no delivery timeout. Memo-to-mint links
survive reveal dismissal and receipt expiry while buyback remains possible; Turbo
payouts and refunds create no NFT link. Reset fences in-flight operations.

The unused scaffold provider instance is removed from the empty controller until
the next change supplies these mandatory dependencies. No signing is activated.
Provider tests cover the write before submission, interrupted operations, account
isolation, terminal outcomes and reset. Controller tests cover journal migration
when persistence is wired in the next change.
