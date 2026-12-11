# tests/component-view/ — AGENTS.md

> Bugbot reviews with condensed copies of these rules in [`.cursor/bugbot/component-view.md`](../../.cursor/bugbot/component-view.md) and [`tests/component-view/.cursor/BUGBOT.md`](.cursor/BUGBOT.md). When you change a rule here, update each affected copy in the same PR.

Agent index for **component view tests** (`app/**/*.view.test.tsx`). Jest component view tests using the `tests/component-view/` framework. Pointers only; details live in the canonical skill and references below.

---

## Scope

- **component view tests** — `app/**/*.view.test.tsx`. Integration-level tests that test views through real Redux state (no mocked hooks or selectors). Consume the [framework](#framework) (mocks, renderers, presets, state fixture).

---

## Framework {#framework}

The component view test **framework** is the code and conventions in `tests/component-view/`. It provides:

- **Mocks** — Engine and allowed native modules only; import first so they apply before any component code.
- **Render helpers** — `renderComponentViewScreen` and `renderScreenWithRoutes` to mount a view with Redux and (optionally) a navigator.
- **State fixture** — `StateFixtureBuilder` / `createStateFixture()` to build Redux state from a preset and overrides.
- **Presets** — per-feature builders (e.g. `initialStateBridge()`) that produce a valid baseline state.
- **Renderers** — per-feature functions (e.g. `renderBridgeView()`) that combine a preset + overrides and call the render helpers.

Tests **must** use this framework: only Engine and allowed native modules may be mocked; behavior is driven by Redux state; presets and renderers are reused instead of building state from scratch.

### Framework structure {#framework-structure}

```
tests/component-view/
├── mocks.ts              ← Engine + native mocks (import this first, always)
├── render.tsx            ← renderComponentViewScreen, renderScreenWithRoutes
├── stateFixture.ts       ← StateFixtureBuilder, createStateFixture, deepMerge
├── platform.ts           ← describeForPlatforms, itForPlatforms, itEach, describeEach (per OS + array tables)
├── api-mocking/          ← HTTP API mocks (nock) — one file per feature, extensible
├── presets/              ← initialState<Feature>() builders — one file per feature
└── renderers/            ← render<Feature>View() functions — one file per feature
```

### API mocking (external HTTP) {#api-mocking}

- **Directory:** [api-mocking/](api-mocking/)
- **Role:** Intercept external HTTP APIs used by views (e.g. trending tokens) via [nock](https://github.com/nock/nock). No `jest.mock` of service modules; network-level interception is allowed. One file per feature (e.g. `trending.ts`); shared helpers in `nockHelpers.ts`. When the client uses global `fetch`, register that same response with `stubFetchPath` in `fetchStub.ts` instead of a per-feature fetch spy.
- **Usage:** In view tests that need an API mock, import `setupXxxApiMock` and `clearXxxApiMocks` from `tests/component-view/api-mocking/<feature>`, call setup in `beforeEach` and clear in `afterEach`. To add a new API mock, copy the pattern from `api-mocking/trending.ts` and use `nockHelpers.ts`; see also navigation-mocking.md (External Service / API Mocking).

### Mocks {#framework-mocks}

- **File:** [mocks.ts](mocks.ts)
- **Role:** Mocks for Engine (singleton) and allowed native modules (e.g. `react-native-device-info`). No other `jest.mock` is allowed in `*.view.test.*` (enforced by ESLint and runtime).
- **Usage:** Import at the very first line of every view test and every renderer: `import '<path>/tests/component-view/mocks';`

### Render {#framework-render}

- **File:** [render.tsx](render.tsx)
- **Exports:**
  - `renderComponentViewScreen(Component, { name }, providerValues?, initialParams?)` — Renders a single screen with Redux; used by all feature renderers.
  - `renderScreenWithRoutes(Component, entryRoute, extraRoutes[], providerValues?, initialParams?)` — Renders a stack with extra routes. When a route has no `Component`, the framework renders a probe with `testID={`route-${routeName}`}` so tests can assert navigation with `findByTestId(\`route-${Routes.X}\`)`.

### State fixture {#framework-state-fixture}

- **File:** [stateFixture.ts](stateFixture.ts)
- **Role:** `createStateFixture()` returns a builder with `.withMinimalAccounts()`, `.withMinimalMainnetNetwork()`, `.withOverrides(...)`, etc. Presets use it to build baseline state; tests pass overrides via the renderer.

### Presets {#framework-presets}

- **Directory:** [presets/](presets/)
- **Role:** One preset per feature area (e.g. `presets/bridge.ts` → `initialStateBridge()`). Each returns a builder that composes `createStateFixture()` with feature-specific defaults. Use in renderers and in tests that need a state object (e.g. for `renderScreenWithRoutes(..., { state })`).

### Renderers {#framework-renderers}

- **Directory:** [renderers/](renderers/)
- **Role:** One renderer per feature (e.g. `renderers/bridge.ts` → `renderBridgeView(options)`). Each uses the matching preset, applies overrides, and calls `renderComponentViewScreen` (or `renderScreenWithRoutes` for navigation tests). Tests should call a renderer, not `renderComponentViewScreen` directly, so state stays consistent and reusable.

---

## Canonical guide (Mandatory)

Single in-repo guide consolidates the full workflow, writing patterns, navigation/mocking, and self-review:

- [docs/testing/component-view-tests.md](../../docs/testing/component-view-tests.md) — Full workflow, golden rules, writing tests, navigation, API mocking, self-review checklist, failure diagnosis

Other harnesses: start prompts with `Follow docs/testing/component-view-tests.md`

## Run the tests {#run-the-tests}

Always use `jest.config.view.js` — the default Jest config does not apply component view test rules.

```bash
yarn jest -c jest.config.view.js <path> --runInBand --silent --coverage=false
```

Coverage for a feature folder:

```bash
yarn test:view:coverage:folder app/components/UI/MyFeature
```

For run-by-name, watch mode, or other options, see [docs/testing/component-view-tests.md](../../docs/testing/component-view-tests.md) (Run the Tests).

## CI flakiness check {#ci-flakiness-check}

On PRs targeting main, CI re-runs added or modified `*.view.test.tsx` files (`Component view flakiness detection` job; `TEST_OS=ios`, shuffled file order + `--randomize`, seed in the job summary). A failing repetition blocks the merge and names the test; so does a repetition that does not end cleanly (Jest crash, hang, missing/unparsable report, suite-level runtime error). Modified files whose changed `it` blocks are readable from the PR diff are repeated 18× on just those blocks; files whose blocks cannot be determined repeat whole at 5×. The job also runs with `CV_FLAKINESS_STRESS=1`, which makes the harness mocks settle after a small random delay so a timing race surfaces in isolation. Deleted paths are skipped, the list is capped at 10 files, and a 60-minute budget stops repetitions with a warning. The `skip-cv-flakiness-detection` label opts out. Details: [docs/testing/component-view-tests.md](../../docs/testing/component-view-tests.md) (Run the Tests → CI flakiness detection).

## Enforcement {#enforcement}

- ESLint override in `.eslintrc.js` blocks forbidden `jest.mock` in `*.view.test.*`
- Runtime guard: `app/util/test/testSetupView.js`

## Implementation reference {#implementation-reference}

- Mocks: [mocks.ts](mocks.ts)
- API mocking (nock): [api-mocking/](api-mocking/)
- Presets: [presets/](presets/)
- Renderers: [renderers/](renderers/)
- State fixture: [stateFixture.ts](stateFixture.ts)
- Platform + itEach/describeEach: [platform.ts](platform.ts)

## Before working

- **component view tests** — No fake timers (`jest.useFakeTimers` / `advanceTimersByTime` and the rest of the fake-timer API) and no real sleeps; await the observable outcome with `waitFor` / `findBy*`, and move timer behaviour to a unit test (Golden Rule 4). Follow [docs/testing/component-view-tests.md](../../docs/testing/component-view-tests.md). Only mock Engine and allowed native modules; drive behavior through Redux state; reuse presets and renderers.
- **Dedup** — Before adding scenarios, check sibling `ComponentName.view.test.tsx` **and** `ComponentName.test.tsx`. Prefer CV for screen behavior; see [unit-vs-component-view-overlap.md](../../docs/testing/unit-vs-component-view-overlap.md).
