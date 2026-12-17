# Component View Tests

> Bugbot reviews with a condensed copy of these rules in [`.cursor/bugbot/component-view.md`](../../.cursor/bugbot/component-view.md). When you change a rule here, update that copy in the same PR.

Guidance for component view tests (`*.view.test.tsx`) using the `tests/component-view/` framework.

Use this when you need to:

- Write a new component view test file
- Update tests after a component or preset has changed
- Diagnose and fix a failing component view test

## What Are Component View Tests?

Component view tests are **integration-level** tests that test views through real Redux state — no mocked hooks or selectors. They live alongside the component as `ComponentName.view.test.tsx` and use a dedicated framework in `tests/component-view/`.

Key constraint: **only Engine and allowed native modules may be mocked** (enforced at runtime by `app/util/test/testSetupView.js` and by ESLint override in `.eslintrc.js` for `**/*.view.test.*`).

## The Framework at a Glance

```
tests/component-view/
├── mocks.ts              ← Engine + native mocks (import this first, always)
├── render.tsx            ← renderComponentViewScreen, renderScreenWithRoutes
├── stateFixture.ts       ← StateFixtureBuilder (createStateFixture)
├── platform.ts           ← describeForPlatforms, itForPlatforms (run per iOS/Android)
├── api-mocking/          ← HTTP API mocks (nock) — extensible, one file per feature
├── presets/              ← initialState<Feature>() builders — one file per feature area
└── renderers/            ← render<Feature>View() functions — one file per feature area
```

## Workflow

- **Write new test**: Read component and existing tests → list use cases and map to test patterns → check coverage and deduplicate → use or create renderer/preset → write test (use `renderScreenWithRoutes` if asserting navigation). Every test must have at least one of: `fireEvent`, `waitFor`/`findBy`, `store.dispatch`/`act`, or Engine spy (no render-only scenarios). Run tests, then run the [Self-Review Checklist](#self-review-checklist).
- **Fix failing test**: Run with `jest.config.view.js` → identify error type from the [Diagnosing Failures](#diagnosing-failures) table → apply the fix (remove disallowed mock, add state override, add preset, wrap in `waitFor`, add `deterministicFiat`, etc.) → re-run.
- **Update after change**: Same as write — review existing tests, extend preset/renderer if needed, update tests, run and self-review.

## Run the Tests

Always use `jest.config.view.js` — the default Jest config does not apply component view test rules.

```bash
# Run a single file
yarn jest -c jest.config.view.js app/components/UI/Bridge/Views/BridgeView/BridgeView.view.test.tsx --runInBand --silent --coverage=false

# Run a specific test by name
yarn jest -c jest.config.view.js <file> -t "renders the source token" --runInBand --silent --coverage=false

# Watch mode
yarn jest -c jest.config.view.js <file> --watch

# Coverage for a feature folder (use this, not --coverage directly — avoids OOM)
yarn test:view:coverage:folder app/components/UI/MyFeature

# Lint check
yarn eslint <path/to/test.tsx>
```

### CI flakiness detection (PRs into main)

PRs that add or modify `*.view.test.tsx` files get those files re-run by the `Component view flakiness detection` job before merge, with `TEST_OS=ios` like the component view gate. Every repetition shuffles the file order and passes `--randomize` to Jest, so order leaks surface with a reproducible seed printed in the job summary. A failure in any repetition blocks the merge and names the failing test (`file › describe › test`). A repetition that does not end cleanly — a Jest crash, hang, OOM kill, missing or unparsable report, or a suite-level runtime error — also blocks the merge and names the file(s) and reason even when no failing test assertion was parsed. Deleted paths are skipped, the file list is capped at 10, and a 60-minute budget stops further repetitions with a warning instead of failing — both when the budget runs out between repetitions and when it kills a running repetition — so the budget never fails a healthy run. Each repetition is also capped at a 20-minute hang limit (`HANG_TIMEOUT_MINUTES`): a run killed with budget still remaining is a suspected hang and still blocks the merge. Label a PR `skip-cv-flakiness-detection` to opt out. Reproduce a failure locally with the seed from the job summary:

```bash
yarn jest -c jest.config.view.js <file> --runInBand --silent --coverage=false --randomize --seed=<seed from the job summary>
```

The job repeats each file more than the component view gate does, and under a small load, because isolation on an idle runner is exactly what hides a timing race:

- **More repetitions on the changed `it` blocks.** For a modified file whose changed `it` blocks can be read from the PR diff, the job repeats only those blocks `TARGETED_REPEAT_COUNT` (18) times with a Jest `--testNamePattern` covering them — a handful of tests per repetition is what makes that count affordable, where repeating whole files is not. When the blocks cannot be determined — an added file, a patch too large to read, a source that does not parse, a changed block with a non-static title, more changed blocks than the per-file cap, more targeted files than the cap, or a PR whose files API is unavailable — the file falls back to whole-file repetitions at `REPEAT_COUNT` (5). A targeted pattern that matches no runnable test fails the job instead of passing vacuously.
- **A load mode for the mock reads.** The job runs with `CV_FLAKINESS_STRESS=1`, which makes the Engine messenger mock, the Engine controller service mocks, and the component-view fetch stub settle every thenable answer after a random 0–150 ms delay (`tests/component-view/stress.ts`; `CV_FLAKINESS_STRESS_MAX_DELAY_MS` overrides the cap). A test may then no longer assume that one read has settled because a sibling element was awaited, which is what idle isolation hides and a loaded shard exposes. Normal component view runs never set the variable and are untouched. A stress failure is a signal, not a verdict on its own: reproduce the named test with a targeted delay on the read it mis-orders, fix the test at its cause, and confirm it passes under stress.

### Repeat changed view tests locally before opening a PR

`yarn test:view:repeat` runs the same repetition logic as the CI job — same `*.view.test.(ts|tsx)` pattern, MAX_FILES cap (default 10), time budget (default 60 minutes), per-repetition hang limit (default 20 minutes), per-repetition file-order shuffle and Jest `--randomize` — reusing the CI script's core rather than duplicating it. Files come from the arguments, or by default from the files changed vs `origin/main` (committed diff, uncommitted changes, and untracked files). It stops at the first failing repetition, prints that repetition's seed and failing tests together with the exact re-run command, and exits non-zero. No GitHub label check is involved; the targeted changed-`it`-block mode is CI-only because it needs the PR diff.

```bash
yarn test:view:repeat                                             # repeat the view tests changed vs origin/main, 2×
yarn test:view:repeat app/components/UI/Foo/Foo.view.test.tsx     # repeat specific files
REPEAT_COUNT=5 yarn test:view:repeat                              # more repetitions
TIME_BUDGET_MINUTES=30 yarn test:view:repeat                      # smaller budget (0 disables)
HANG_TIMEOUT_MINUTES=10 yarn test:view:repeat                     # smaller hang limit (0 disables)
TEST_OS=android yarn test:view:repeat                             # android like the component view gate
CV_FLAKINESS_STRESS=1 yarn test:view:repeat                       # the CI job's load mode on the same files
```

Run it from the repository root. Reports land in `tests/results/cv-flakiness/` (gitignored).

## Golden Rules (Enforced)

1. **Only mock Engine and allowed native modules** — no arbitrary `jest.mock()` in `*.view.test.*` files. Allowed:
   - `../../app/core/Engine`
   - `../../app/core/Engine/Engine`
   - `react-native-device-info`
   - (these are already handled by `tests/component-view/mocks.ts`)

2. **Drive all behavior through Redux state** — no mocking of hooks or selectors. Provide data via state overrides.

3. **Reuse presets and renderers** — never rebuild the full state manually from scratch.

4. **No fake timers, no real sleeps** — never use the jest fake-timer API (`jest.useFakeTimers()`, `jest.useRealTimers()`, `jest.advanceTimersByTime()`, `jest.runAllTimers()`, `jest.setSystemTime()`, their `*Async` variants, and the rest). ESLint enforces this in `*.view.test.*` files and in `tests/component-view/**`. Test countdowns, debounces, and expiry in a unit test, where fake timers are allowed, or serve fixtures already in the target state (an expired quote, an ended game). Never widen a budget to cover a timer.
   - **Real sleeps race the clock too.** `await new Promise((r) => setTimeout(r, 50))` to let time pass is the same race as a widened `waitFor`. Await the observable outcome with `waitFor` / `findBy*` instead. A zero-delay flush (`setTimeout(r, 0)`) before asserting that something did _not_ happen is fine. Existing sleeps are cleaned up when their test is next modified.
   - `Date.now` is real in component-view tests. `testSetupView.js` does not load `testSetup.js`, which freezes `Date.now` for unit tests.
   - `jest.spyOn(Date, 'now')` is allowed when the test reads that clock and leaves timers real. PredictHome and PredictPortfolioScreen return a time inside the 60-second Balance focus window, then a time past it. Restore the spy in the same test.
   - Do not freeze `Date.now` on a screen that uses lodash `debounce`. The real timer still fires, `timeSinceLastCall` stays 0, and the trailing call never runs. BridgeView's `Date.now = () => new Date().getTime()` in `beforeEach` predates this setup and is a no-op now that `Date.now` is real; do not copy it.

5. **Test behavior, not snapshots** — use `toBeOnTheScreen()`, `not.toBeOnTheScreen()`, interaction assertions.

6. **Follow AAA** — Arrange → Act → Assert, blank lines between each section. One test = one user journey or business outcome; multiple chained actions in a single test are fine.

7. **No render scenarios** — every test must have at least one of: `fireEvent`, `waitFor`/`findBy`, `store.dispatch`/`act`, or an Engine spy. Static visibility checks are not tests. See [Writing Tests](#writing-tests) for examples.

8. **Use selector ID constants, never raw strings** — every `getByTestId` / `findByTestId` / `queryByTestId` must reference a constant from `ComponentName.testIds.ts`. Create the file if it does not exist.

9. **Every view with async data needs one data-completeness test** — wait for the load and validate all significant fields of all items in the base mock using `within()` per row. One per independent async data flow.

10. **Filter / segmentation tests must assert both sides** — after selecting a filter, assert both what appears (positive `findByTestId`) and what disappears (negative `queryByTestId(...).not.toBeOnTheScreen()`).

11. **Clear call history before asserting call counts** — `toHaveBeenCalledTimes` on a shared Engine or `controllerMessenger.call` mock also counts calls made by earlier tests. Call `mockClear()` on that mock in `beforeEach` (`mockReset()` when a test changes implementations). Signature: `Expected number of calls: N, Received: M`; passes alone, fails after another test.

12. **A `findBy*` result is valid only until the next state change** — if the component can remount between the `await` and the assertion (a query resolving, a loading branch swapping for the loaded one), the held node detaches. Await a marker that only the loaded tree renders, then re-query with `getBy*`. Signatures: `Unable to find node on an unmounted component` or `element could not be found in the element tree` right after an `await`.
    - Remount signals: a skeleton or loading view that reuses the loaded view's testID (as in #38949), a loading → loaded branch switch, or a `key` change on the component or a parent.
    - `expect(await findBy*(...))` carries the same risk: the node resolves before the next render commits. Prefer `await waitFor(() => expect(getBy*(...)).toBeOnTheScreen())`.
    - The same holds for a synchronous `getBy*` content read made right after awaiting a sibling element: the sibling appearing does not prove that this content's own read settled. Await the asserted content itself with `await waitFor(() => expect(getBy*(...)).<matcher>())`, then keep the sync reads. ESLint warns on both forms (`component-view/no-expect-await-find`, `component-view/no-sync-read-after-await`); the CI flakiness job's load mode (`CV_FLAKINESS_STRESS=1`) fails the test instead.

13. **An explicit `{ timeout }` names its async boundary** — pass `{ timeout }` to `waitFor` or `findBy*` only with a comment that names the async boundary needing it (a debounce, a chained query). A raised budget alone is not a fix. This applies to new and modified waits. When a file shares one budget constant (for example `TIMEOUT_MS`), one comment where the constant is defined is enough if it names the boundary.

14. **Fix a flake at its cause** — name the cause, reproduce it locally first (a `--randomize --seed` or CPU load), and show the fix passes under the same condition. A change whose only change is a longer timeout is not a fix. See [Fixing a flake](#fixing-a-flake).

---

## Writing Tests

### Read Before Writing

Before writing any test, read:

- The component file under test
- Any existing `*.view.test.tsx` for the same component
- The relevant preset(s) in `tests/component-view/presets/`
- The relevant renderer(s) in `tests/component-view/renderers/`
- If the view calls an external HTTP API: `tests/component-view/api-mocking/` and any existing `api-mocking/<feature>.ts` for that API (see [External Service / API Mocking](#external-service--api-mocking))

### Enumerate Use Cases

**Do this before writing a single test line.** Build a candidate list scoped and deduplicated against existing tests.

#### 1. List user-facing actions

Ask: "What can a user **do** on this screen?" — type/paste input, press a button, select from a list, scroll/refresh, open/dismiss a modal, navigate to a sub-screen, wait for async data, long-press/swipe, toggle a setting.

#### 2. Map each action to a valid test pattern

| User action / system event                            | Valid pattern                                         |
| ----------------------------------------------------- | ----------------------------------------------------- |
| Presses button → UI changes                           | `fireEvent.press` → `waitFor`                         |
| Types input → value appears                           | `userEvent.type` or `fireEvent.changeText` → `findBy` |
| Selects item → navigates                              | `userEvent.press` → route probe                       |
| Redux action dispatched → Engine called               | `store.dispatch` + `act` → Engine spy                 |
| Async data arrives → list renders                     | `findBy` / `waitFor`                                  |
| User triggers action → API called with correct params | interaction → spy assertion                           |
| Chained user journey → end state visible              | Multiple `fireEvent` → final `findBy`                 |

Drop anything that only produces a render scenario: "The screen shows X when state is Y", "Button is disabled without input", "Token name appears in header".

#### 3. Deduplicate against existing tests

Read `ComponentName.view.test.tsx` (if it exists) **and** sibling `ComponentName.test.tsx`. Remove any candidate already covered by either file. Prefer CV for screen behavior: do not add a shallow unit test that only re-asserts what CV already covers. See [unit-vs-component-view-overlap.md](./unit-vs-component-view-overlap.md).

#### 4. Run coverage and prioritize

```bash
yarn test:view:coverage:folder app/components/UI/MyFeature
```

Focus on low branch coverage. Prioritize candidates that cover the most uncovered paths. Proceed directly to writing.

### Write a New Test File

#### File naming

```
ComponentName.view.test.tsx   ← always *.view.test.tsx
```

#### What makes a good test

A good test is driven by **user interaction or a meaningful business condition** — not by what is statically visible after render. If your test has no `fireEvent`, no `act`, no `waitFor`, and no Engine spy, ask yourself: am I just checking the initial render? If yes, it's a render scenario and it's an antipattern.

Antipattern examples are in [What NOT to Do](#what-not-to-do). **Good tests are interaction-driven or verify a meaningful business rule:**

```typescript
// ✅ User types on keypad → fiat value reacts in real time
it('types 9.5 with keypad and displays $19,000.00 fiat value', async () => {
  const { getByTestId, getByText, getByDisplayValue } = defaultBridgeWithTokens(
    {
      bridge: {
        sourceAmount: '0',
        sourceToken: ETH_SOURCE,
        destToken: undefined,
      },
    },
  );

  await waitFor(() =>
    expect(
      getByTestId(BuildQuoteSelectors.KEYPAD_DELETE_BUTTON),
    ).toBeOnTheScreen(),
  );

  fireEvent.press(getByText('9'));
  fireEvent.press(getByText('.'));
  fireEvent.press(getByText('5'));

  await waitFor(() => expect(getByDisplayValue('9.5')).toBeOnTheScreen());
  await waitFor(() => expect(getByText('$19,000.00')).toBeOnTheScreen());
});

// ✅ Redux dispatch → Engine called with correct params (proves the wiring, not just the UI)
it('calls quote API with custom slippage when user has set 5% and quote is requested', async () => {
  const updateQuoteSpy = jest.spyOn(
    Engine.context.BridgeController,
    'updateBridgeQuoteRequestParams',
  );
  const { store } = defaultBridgeWithTokens({
    bridge: { selectedDestChainId: '0x1' },
  });
  updateQuoteSpy.mockClear();

  act(() => {
    store.dispatch(setSlippage('5'));
  });

  await waitFor(() => {
    expect(updateQuoteSpy).toHaveBeenCalledWith(
      expect.objectContaining({ slippage: 5 }),
      expect.anything(),
    );
  });

  updateQuoteSpy.mockRestore();
});

// ✅ Async data completeness — waits for API mock to resolve, then validates every
// field of every item. Valid because data arrival is async (findBy / waitFor).
// One of these per view — proves the full data pipeline end-to-end.
it('user sees all items with complete data after async load', async () => {
  const { getByText, getByTestId } = renderMyFeatureWithRoutes();

  // Wait for the first item to confirm data has loaded
  await waitFor(() => expect(getByText('Token A')).toBeOnTheScreen());

  // Validate all fields of each item in the base mock dataset
  const tokenARow = getByTestId('token-row-item-eip155:1/erc20:0xAAA');
  const tokenAScope = within(tokenARow);
  expect(tokenAScope.getByText('Token A')).toBeOnTheScreen();
  expect(tokenAScope.getByText(/\+5\.2/)).toBeOnTheScreen(); // % change
  expect(tokenAScope.getByText(/\$/)).toBeOnTheScreen(); // price

  const tokenBRow = getByTestId('token-row-item-eip155:1/erc20:0xBBB');
  const tokenBScope = within(tokenBRow);
  expect(tokenBScope.getByText('Token B')).toBeOnTheScreen();
  expect(tokenBScope.getByText(/-1\.8/)).toBeOnTheScreen();
  expect(tokenBScope.getByText(/\$/)).toBeOnTheScreen();
});

// ✅ User navigates to a new screen — proves the navigation wiring end-to-end.
// When you only need to confirm navigation occurred (not render the destination screen),
// omit the Component key. The framework renders a probe element with
// testID=`route-${routeName}` automatically when navigation arrives at that route.
it('navigates to dest token selector on press', async () => {
  const state = initialStateBridge()
    .withOverrides({ bridge: { sourceToken: ETH_SOURCE } })
    .build();
  const { findByTestId, findByText } = renderScreenWithRoutes(
    BridgeView as unknown as React.ComponentType,
    { name: Routes.BRIDGE.ROOT },
    [{ name: Routes.BRIDGE.TOKEN_SELECTOR }],
    { state },
  );

  fireEvent.press(await findByText('Swap to'));

  await findByTestId(`route-${Routes.BRIDGE.TOKEN_SELECTOR}`);
});
```

#### Local helper pattern

For test files where most tests share a common baseline, extract a local helper instead of repeating the same overrides:

```typescript
// Define the baseline once — each test only overrides its delta from here
const DEFAULT_BRIDGE = {
  sourceToken: ETH_SOURCE,
  destToken: USDC_DEST,
  sourceAmount: '1',
};

const defaultBridgeWithTokens = (overrides?: Record<string, unknown>) => {
  const { bridge: bridgeOverrides, ...rest } = overrides ?? {};
  return renderBridgeView({
    deterministicFiat: true,
    overrides: {
      bridge: {
        ...DEFAULT_BRIDGE,
        ...(bridgeOverrides as Record<string, unknown>),
      },
      ...rest,
    } as unknown as DeepPartial<RootState>,
  });
};
```

Then each test only specifies its delta from this baseline.

#### describe / it and platform (iOS + Android)

Import from `tests/component-view/platform`. All helpers accept an optional **filter** (3rd arg): `'ios'` | `'android'` | `['ios','android']` | `{ only: 'ios' }` | `{ skip: ['android'] }`. Env: `TEST_OS=ios` or `TEST_OS=android` to run only one OS.

| Helper                                                                  | Use                                                                                                           |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `describeForPlatforms(name, define, filter?)`                           | One describe per OS. Inside, `define({ os })`; use `it()` or `itForPlatforms()` — each runs once per that OS. |
| `itForPlatforms(name, (ctx) => {}, filter?)`                            | One `it` per OS. Callback receives `{ os }`.                                                                  |
| `itOnlyForPlatforms(name, fn, filter?)`                                 | Same as `itForPlatforms` but registers `it.only`.                                                             |
| `itEach(table)(name, (row) => {}, filter?)`                             | One `it` per table row × per OS. Use `$key` in name to interpolate row fields.                                |
| `describeEach(table)(name, (row) => { it('...', () => {}); }, filter?)` | One describe per row × per OS. Use `$key` in name.                                                            |
| `getTargetPlatforms(filter?)`                                           | Returns `['ios','android']` (or filtered list) for custom loops.                                              |

Example — `itEach` (each case runs on iOS and Android):

```typescript
import { itEach } from '../../../../../../tests/component-view/platform';

const cases = [
  { name: 'renders empty', amount: '0' },
  { name: 'displays fiat', amount: '1' },
];
itEach(cases)('$name', ({ amount }) => {
  const { findByDisplayValue } = renderDefault({
    bridge: { sourceAmount: amount },
  });
  expect(findByDisplayValue(amount)).toBeOnTheScreen();
});
```

Jest modifiers (`it.only`, `it.skip`, `describe.only`, `describe.skip`) work as usual inside these blocks.

#### Minimal template

```typescript
import '../../../../../../tests/component-view/mocks';
import { renderMyFeatureView } from '../../../../../../tests/component-view/renderers/myFeature';
import {
  describeForPlatforms,
  itForPlatforms,
} from '../../../util/test/platform';
import { act, fireEvent, waitFor, within } from '@testing-library/react-native';
import { MyViewSelectorsIDs } from './MyView.testIds'; // ← always import from the component's testIds file
import type { DeepPartial } from '../../../../../util/test/renderWithProvider';
import type { RootState } from '../../../../../reducers';

// Local helper — encapsulates the common baseline, each test only overrides its delta
const DEFAULT_MY_FEATURE = {
  sourceToken: ETH_SOURCE,
  destToken: USDC_DEST,
  sourceAmount: '1',
};

const renderDefault = (overrides?: Record<string, unknown>) => {
  const { myFeature: featureOverrides, ...rest } = overrides ?? {};
  return renderMyFeatureView({
    deterministicFiat: true,
    overrides: {
      myFeature: {
        ...DEFAULT_MY_FEATURE,
        ...(featureOverrides as Record<string, unknown>),
      },
      ...rest,
    } as unknown as DeepPartial<RootState>,
  });
};

describeForPlatforms('MyView', () => {
  // ✅ User interaction → UI reacts
  it('types an amount with the keypad and updates the fiat display', async () => {
    const { getByTestId, getByText, getByDisplayValue } = renderDefault({
      bridge: {
        sourceAmount: '0',
        sourceToken: ETH_SOURCE,
        destToken: USDC_DEST,
      },
    });

    await waitFor(() =>
      expect(
        getByTestId(MyViewSelectorsIDs.KEYPAD_DELETE_BUTTON),
      ).toBeOnTheScreen(),
    );

    fireEvent.press(getByText('1'));
    fireEvent.press(getByText('0'));

    await waitFor(() => expect(getByDisplayValue('10')).toBeOnTheScreen());
    await waitFor(() => expect(getByText('$20,000.00')).toBeOnTheScreen());
  });

  // ✅ Redux dispatch → Engine method called with correct params
  it('calls updateBridgeQuoteRequestParams with the selected dest chain when chain changes', async () => {
    const updateQuoteSpy = jest.spyOn(
      Engine.context.BridgeController,
      'updateBridgeQuoteRequestParams',
    );
    const { store } = renderDefault({
      bridge: { sourceToken: ETH_SOURCE, sourceAmount: '1' },
    });
    updateQuoteSpy.mockClear();

    act(() => {
      store.dispatch(setDestChain('0xa'));
    });

    await waitFor(() => {
      expect(updateQuoteSpy).toHaveBeenCalledWith(
        expect.objectContaining({ destChainId: '0xa' }),
        expect.anything(),
      );
    });

    updateQuoteSpy.mockRestore();
  });

  // ✅ User press → navigates to a new screen
  it('opens the destination token selector when the dest token area is tapped', async () => {
    const state = initialStateMyFeature()
      .withOverrides({ bridge: { sourceToken: ETH_SOURCE } })
      .build();
    const { findByText, findByTestId } = renderScreenWithRoutes(
      MyView as unknown as React.ComponentType,
      { name: Routes.MY_FEATURE },
      [{ name: Routes.MY_FEATURE_TOKEN_SELECTOR }],
      { state },
    );

    fireEvent.press(await findByText('Swap to'));

    await findByTestId(`route-${Routes.MY_FEATURE_TOKEN_SELECTOR}`);
  });
});
```

#### Import order

`tests/component-view/mocks` **must be the very first import** — it installs Engine and native mocks before anything else loads. For remaining imports follow project ESLint rules: renderer → platform helpers → testIds constants → `@testing-library/react-native` → other.

### Choose the Right Renderer and Preset

#### Use an existing renderer when available

| View area      | Renderer                                                    | Preset                      |
| -------------- | ----------------------------------------------------------- | --------------------------- |
| Bridge         | `renderBridgeView`                                          | `initialStateBridge`        |
| Wallet         | `renderWalletView`                                          | `initialStateWallet`        |
| Trending       | `renderTrendingView`                                        | `initialStateTrending`      |
| Wallet Actions | `renderWalletActionsView`                                   | `initialStateWalletActions` |
| Perps          | `renderPerpsView`                                           | `initialStatePerps`         |
| Predict        | `renderPredictFeedView` / `renderPredictFeedViewWithRoutes` | `initialStatePredict`       |

#### Passing state overrides

Always start from a preset, then narrow down with minimal overrides:

```typescript
// Good — minimal delta from preset
renderBridgeView({
  deterministicFiat: true,
  overrides: {
    bridge: { sourceAmount: '1' },
  },
});

// Good — complex override via engine background state when needed
renderBridgeView({
  overrides: {
    engine: {
      backgroundState: {
        BridgeController: {
          state: { quotesLastFetched: 0 },
        },
      },
    },
  },
});
```

#### Bridge: enabling the confirm CTA

To enable the Bridge confirm CTA (requires a valid quote), use the `withBridgeRecommendedQuoteEvmSimple` helper on the state fixture — it's the easiest path:

```typescript
const state = initialStateBridge()
  .withBridgeRecommendedQuoteEvmSimple({ sourceAmount: '1' })
  .build();
```

Alternatively, set these fields manually in `engine.backgroundState.BridgeController`:

- `quotes: [recommendedQuote]`
- `recommendedQuote: recommendedQuote`
- `quotesLastFetched: Date.now()`
- `quotesLoadingStatus: 'SUCCEEDED'`

Also ensure remote feature flags enable Bridge for the target chain(s) via `RemoteFeatureFlagController.remoteFeatureFlags.bridgeConfigV2`.

#### Perps: two-exchange presets

`perpsTwoExchangeState(scenario)` (`tests/component-view/presets/perpsTwoExchangePresets.ts`) returns `{ overrides, streamOverrides }` for a user with Hyperliquid and Lighter both enabled. Spread it into a perps renderer and call `withLighterBuildEnabled()` in the describe block.

```typescript
describe('my two-exchange view', () => {
  withLighterBuildEnabled();

  it('renders with both exchanges funded', () => {
    renderPerpsHomeView(perpsTwoExchangeState('bothFunded'));
  });
});
```

- `bothFunded`: Hyperliquid 100, Lighter 50.
- `oneFunded`: Hyperliquid 100, Lighter 0.
- `sameMarketOnBoth`: both funded, ETH listed on both exchanges, ETH position on Lighter.
- `lighterDown`: Hyperliquid 100, no Lighter balance or markets.

The scenarios are synthetic two-exchange fixtures, not snapshots of what the installed `perps-controller` emits. They use fields it supports (per-exchange `perpsBalances` plus a combined account) and have no per-exchange availability metadata yet. When the package ships it (core#11461, TAT-4392), `yarn lint:tsc` fails on a marked line in the preset file so the scenarios get updated.

#### When no renderer exists for the view yet

Create one. Pattern (copy from `tests/component-view/renderers/bridge.ts`):

```typescript
// tests/component-view/renderers/myFeature.ts
import '../mocks';
import React from 'react';
import type { DeepPartial } from '../../../app/util/test/renderWithProvider';
import type { RootState } from '../../../app/reducers';
import { renderComponentViewScreen } from '../render';
import Routes from '../../../app/constants/navigation/Routes';
import MyView from '../../../app/components/Views/MyFeature';
import { initialStateMyFeature } from '../presets/myFeature';

interface RenderMyFeatureOptions {
  overrides?: DeepPartial<RootState>;
  deterministicFiat?: boolean;
}

export function renderMyFeatureView(
  options: RenderMyFeatureOptions = {},
): ReturnType<typeof renderComponentViewScreen> {
  const { overrides, deterministicFiat } = options;
  const builder = initialStateMyFeature({ deterministicFiat });
  if (overrides) builder.withOverrides(overrides);
  const state = builder.build();
  return renderComponentViewScreen(
    MyView as unknown as React.ComponentType,
    { name: Routes.MY_FEATURE },
    { state },
  );
}
```

#### When the view uses React Query (`@tanstack/react-query`)

If the view (or any child component) calls `useQuery` / `useMutation`, wrap the component in a `QueryClientProvider` inside the renderer — otherwise tests throw `No QueryClient set`:

```typescript
// tests/component-view/renderers/myFeature.tsx
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderComponentViewScreen } from '../render';
import { initialStateMyFeature } from '../presets/myFeature';
import MyView from '../../../app/components/UI/MyFeature/MyView';
import Routes from '../../../app/constants/navigation/Routes';

export function renderMyFeatureView(options = {}) {
  const state = initialStateMyFeature(options).build();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  return renderComponentViewScreen(
    () => (
      <QueryClientProvider client={queryClient}>
        <MyView />
      </QueryClientProvider>
    ),
    { name: Routes.MY_FEATURE },
    { state },
  );
}
```

Key points:

- Set `retry: false` so failed queries surface immediately in tests without retry delays
- Create a **new `QueryClient` per call** to avoid state leaking between tests

#### When the view reads route params (`initialParams`)

`renderComponentViewScreen` and `renderScreenWithRoutes` accept a 4th `initialParams` argument for views that read params from the route (e.g. via `useRoute().params`):

```typescript
// For a view that expects { marketId: string } as route params
renderComponentViewScreen(
  MyDetailView as unknown as React.ComponentType,
  { name: Routes.MY_FEATURE.DETAIL },
  { state },
  { marketId: 'market-abc-123' }, // ← initialParams as 4th argument
);
```

In tests using `renderScreenWithRoutes`, pass `initialParams` in the route object:

```typescript
renderScreenWithRoutes(
  MyDetailView as unknown as React.ComponentType,
  { name: Routes.MY_FEATURE.DETAIL, params: { marketId: 'market-abc-123' } },
  [],
  { state },
);
```

If the component crashes with `Cannot read properties of undefined (reading 'marketId')`, the view is reading a required route param — pass it via `initialParams` or `params`.

And the matching preset (`tests/component-view/presets/myFeature.ts`):

```typescript
import { createStateFixture } from '../stateFixture';

export const initialStateMyFeature = (options?: {
  deterministicFiat?: boolean;
}) => {
  const builder = createStateFixture()
    .withMinimalAccounts()
    .withMinimalMainnetNetwork()
    .withMinimalKeyringController()
    .withRemoteFeatureFlags({});

  if (options?.deterministicFiat) {
    builder.withOverrides({
      /* currency rate overrides */
    });
  }
  return builder;
};
```

---

## Navigation Testing

### How `renderScreenWithRoutes` works

`renderScreenWithRoutes(EntryComponent, entryRoute, routesArray, options)` — entry screen, its route name, an array of **1 to N** routes, and options (e.g. `{ state }`). Each route is `{ name: Routes.X }` or `{ name: Routes.X, Component: RealComponent }`.

When navigation hits a registered route, the framework renders an element with `` testID=`route-${routeName}` `` so you can assert with ``await findByTestId(`route-${Routes.X}`)``. If you passed `Component`, the real component is shown instead. Use only `{ name }` when you just need to assert navigation; use `Component` when the test interacts with the destination screen. For cross-screen journeys, use a renderer that registers all reachable routes with `Component`.

```typescript
// tests/component-view/renderers/myFeature.ts
export function renderMyFeatureWithRoutes(options = {}) {
  const state = initialStateMyFeature(options).build();

  return renderScreenWithRoutes(
    MyFeatureHome as unknown as React.ComponentType,
    { name: Routes.MY_FEATURE.HOME },
    [
      {
        name: Routes.MY_FEATURE.DETAIL,
        Component: MyFeatureDetail as unknown as React.ComponentType<unknown>,
      },
      {
        name: Routes.MY_FEATURE.FILTER_MODAL,
        Component: MyFeatureFilter as unknown as React.ComponentType<unknown>,
      },
      {
        name: Routes.MY_FEATURE.ASSET,
        Component: AssetDetails as unknown as React.ComponentType<unknown>,
      },
    ],
    { state },
  );
}
```

### Cross-screen journey test

The most valuable navigation tests follow a **complete user journey across multiple screens**:

```typescript
// ✅ User navigates from feed → full list view, then applies a network filter —
// the list updates with chain-specific data.
//
// Key techniques in this pattern:
//
// 1. DYNAMIC MOCK — the mock responds differently based on the params the component
//    passes. This proves the component sends the correct filter params to the API,
//    not just that the UI reacts to props.
//
// 2. PAIRED ASSERTIONS — after selecting the filter, assert BOTH sides:
//    - Positive: new items appear (the filtered set)
//    - Negative: old items are gone (queryByTestId(...).not.toBeOnTheScreen())
//    Asserting only one side does not prove the list actually changed.
it('displays only BNB tokens when BNB Chain network filter is selected', async () => {
  // Dynamic mock: returns different data based on the chainIds param
  getMyFeatureDataMock.mockImplementation(async (params) => {
    if (params?.chainIds?.length === 1 && params.chainIds[0] === 'eip155:56') {
      return mockBnbChainToken; // BNB-specific dataset
    }
    return mockTokensData; // default multi-chain dataset
  });

  const { findByTestId, findByText, getByTestId, queryByTestId } =
    renderMyFeatureWithRoutes();

  // Screen 1: wait for feed to load (confirms default data is visible)
  await waitFor(() =>
    expect(
      getByTestId(MyFeatureSelectorsIDs.FEED_SCROLL_VIEW),
    ).toBeOnTheScreen(),
  );

  // Navigate to full list view
  await userEvent.press(getByTestId('section-header-view-all'));
  await waitFor(() =>
    expect(getByTestId('full-list-header')).toBeOnTheScreen(),
  );

  // Confirm a non-BNB token is visible before filtering
  await waitFor(() =>
    expect(getByTestId('token-row-eip155:1/erc20:0xAAA...')).toBeOnTheScreen(),
  );

  // Open network filter modal and select BNB Chain
  await userEvent.press(getByTestId('all-networks-button'));
  await waitFor(() => expect(getByTestId('close-button')).toBeOnTheScreen());
  await userEvent.press(await findByText('BNB Chain'));

  // ✅ Positive assertions — BNB token appears with all its fields
  const bnbRow = await findByTestId('token-row-eip155:56/erc20:0xBTC000...');
  expect(within(bnbRow).getByText('Bitcoin BNB')).toBeOnTheScreen();
  expect(within(bnbRow).getByText(/\$44,500/)).toBeOnTheScreen();
  expect(within(bnbRow).getByText(/-1\.8/)).toBeOnTheScreen();

  // ✅ Negative assertions — previous chain tokens are gone (proves the list changed,
  // not just that new items were added on top)
  expect(
    queryByTestId('token-row-eip155:1/erc20:0xAAA...'),
  ).not.toBeOnTheScreen();
  expect(
    queryByTestId('token-row-eip155:1/erc20:0xBBB...'),
  ).not.toBeOnTheScreen();
  expect(
    queryByTestId('token-row-eip155:1/erc20:0xCCC...'),
  ).not.toBeOnTheScreen();
});
```

### `userEvent` vs `fireEvent`

For interactions that involve realistic user behavior (typing, pressing with focus), prefer `userEvent` over `fireEvent`:

```typescript
import { fireEvent, userEvent } from '@testing-library/react-native';

// ✅ userEvent — simulates full event sequence including focus, pointer events
await userEvent.press(getByTestId('button'));
await userEvent.type(getByTestId('search-input'), 'ethereum');

// fireEvent — lower-level, useful when userEvent isn't available or for non-user events
fireEvent.press(getByTestId('button'));
fireEvent.changeText(getByTestId('input'), 'value');
```

Route names live in `app/constants/navigation/Routes.ts`.

---

## External Service / API Mocking

Some views call **external HTTP APIs** (e.g. `fetch()` to a REST endpoint). Those requests cannot be driven through Redux state. The framework provides an **api-mocking** layer using [nock](https://github.com/nock/nock) so tests intercept HTTP at the network level **without** using `jest.mock` on service modules (which would violate the "only Engine and allowed native mocks" rule).

### Preferred pattern — nock (api-mocking folder)

All HTTP API mocks for component view tests live under `tests/component-view/api-mocking/`. Each feature has one file (e.g. `trending.ts`) that exports:

- Mock response data (e.g. `mockTrendingTokensData`)
- A **setup** function (e.g. `setupTrendingApiFetchMock(responseData?, customReply?)`) that uses nock to intercept the endpoint
- A **clear** function (e.g. `clearTrendingApiMocks()`) to call in `afterEach`

Shared nock lifecycle helpers (`clearAllNockMocks`, `disableNetConnect`, `teardownNock`) are in `api-mocking/nockHelpers.ts`. Callers that use global `fetch` (undici) are not always settled by a nock interceptor. Pass the same reply body to `stubFetchPath(origin, path, body)` from `api-mocking/fetchStub.ts` inside `setupXxxApiMock`, and call `restoreFetchPath` from `clearXxxApiMocks`. Do not add a per-feature `globalThis.fetch` spy. To **add a new API mock** for another view, add a file `api-mocking/<feature>.ts` following the pattern in `api-mocking/trending.ts` (mock data, `setupXxxApiMock`, `clearXxxApiMocks` using `nockHelpers`), and call setup/clear in the view test's `beforeEach`/`afterEach`.

**Defaults and the net connect guard.** Net connect is blocked for every component-view test, and the guard (`app/util/test/netConnectGuard.js`, installed from `testSetupView.js`) fails a test whose app code makes an HTTP request no mock answers, even when app code swallows the rejection — nock reports the request at the emitter layer, so the failure does not depend on the app propagating the error. The guard also trips on `WebSocket`: nock's interceptors do not see Node's built-in WebSocket, so the setup replaces it with a stub that records every `wss://` construction and reports it as `Unmocked WebSocket: <url>`. Secondary requests a test does not assert on (token metadata, spot prices, charts, favicon `HEAD` checks, account transactions) are answered by the shared neutral mocks in `api-mocking/defaults.ts`, installed automatically by the setup. Because nock answers with the interceptor registered **first** for a host, every feature setup helper calls `installDefaultApiMocks()` as its **last** step — the reinstall moves the defaults behind the feature mocks registered before them. A new feature helper must keep that ordering: register its interceptors, then call `installDefaultApiMocks()`, and clear via `teardownNock()` in `afterEach` (which reinstalls the defaults). A test that really needs a WebSocket swaps the tripwire for the fake from `api-mocking/webSocket.ts` (`setupFakeWebSocket`/`clearFakeWebSocket`); there is no allowlist.

**Example (trending):**

```typescript
import {
  setupTrendingApiFetchMock,
  clearTrendingApiMocks,
  mockTrendingTokensData,
  mockBnbChainToken,
} from '../../../../tests/component-view/api-mocking/trending';

beforeEach(() => {
  setupTrendingApiFetchMock(mockTrendingTokensData);
});
afterEach(() => {
  clearTrendingApiMocks();
});

it('user sees trending tokens section with mocked data', async () => {
  const { getByText, queryByTestId } = renderTrendingViewWithRoutes();
  await waitFor(() => expect(getByText('Ethereum')).toBeOnTheScreen());
  // assert rows with assertTrendingTokenRowsVisibility(...)
});

it('displays only BNB tokens when BNB Chain network filter is selected', async () => {
  setupTrendingApiFetchMock(mockTrendingTokensData, (uri) => {
    const url = new URL(uri, 'https://token.api.cx.metamask.io');
    const chainIdsParam = url.searchParams.get('chainIds') ?? '';
    const chainIds = chainIdsParam.split(',').map((s) => s.trim());
    if (chainIds.length === 1 && chainIds[0] === 'eip155:56') {
      return mockBnbChainToken;
    }
    return mockTrendingTokensData;
  });
  const { getByTestId, findByText, queryByTestId } =
    renderTrendingViewWithRoutes();
  // ... navigate to full view, open network filter, select BNB Chain
  // assert visible: [BNB], missing: [ETH, BTC, UNI]
});
```

### Fallback — jest.mock on the service module (antipattern)

When a view calls an external **function** (not `fetch`) from a package and that function cannot be replaced by nock (e.g. no HTTP), you may mock the module in a file under `tests/component-view/mocks/` and use setup/clear helpers. This requires an `eslint-disable` and is a **known antipattern**; prefer moving the integration to an HTTP API and using api-mocking, or drive data through Engine/Redux when possible.

> ⚠️ Only Engine and allowed native modules should be mocked in `*.view.test.*` files. Mocking a service module directly bypasses the ESLint guard. Always link to a tracking issue and plan to migrate to nock (api-mocking) or Engine/Redux.

---

## Deterministic Fiat Assertions

Pass `deterministicFiat: true` whenever a test asserts exact currency values. This injects stable exchange rates:

```typescript
const { getByText } = renderBridgeView({
  deterministicFiat: true,
  overrides: { bridge: { sourceAmount: '1' } },
});
expect(getByText('$2,000.00')).toBeOnTheScreen();
```

---

## Self-Review Checklist

Before declaring the task done, go through this checklist for every test written or modified. If any item fails, fix it and re-run.

| #   | Check                                                                                                                                                                                                                                                        | What to do if it fails                                                                               |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| 1   | **No render scenarios** — every test has at least one `fireEvent`, `waitFor`/`findBy`, `store.dispatch`, or Engine spy                                                                                                                                       | Rewrite the test to add a user interaction or system reaction                                        |
| 2   | **No selector mocking** — no `(useSelector as jest.Mock).mockImplementation(...)` anywhere in the file                                                                                                                                                       | Remove; drive behavior through state overrides instead                                               |
| 3   | **No fake timers** — no `jest` fake-timer API (`useFakeTimers`, `advanceTimersByTime`, `setSystemTime`, `*Async` variants)                                                                                                                                   | Remove fake timers; move time behaviour to a unit test or serve fixtures already in the target state |
| 4   | **Data-completeness test exists** — if the view loads data asynchronously (API, Engine polling), there is one test that waits for the load and validates all fields of all items in the full base mock using `within()` per row                              | Add the data-completeness test                                                                       |
| 5   | **Filter/segmentation tests have paired assertions** — every test that selects a filter or changes a network asserts both what appears (`findByTestId`) AND what disappears (`queryByTestId(...).not.toBeOnTheScreen()`) for each item from the previous set | Add the missing negative assertions                                                                  |
| 6   | **No raw strings in `getByTestId` / `findByTestId` / `queryByTestId`** — all test IDs reference constants from the component's `ComponentName.testIds.ts`                                                                                                    | Create or update the testIds file; replace raw strings with constants                                |
| 7   | **Any `jest.mock` for non-Engine modules is flagged** — if a service module is mocked directly, the `eslint-disable` comment is present and a tracking issue is linked                                                                                       | Add the comment and issue link                                                                       |
| 8   | **AAA formatting** — blank lines between the Arrange, Act, and Assert blocks in every test                                                                                                                                                                   | Add the blank line separators                                                                        |
| 9   | **Import order** — `mocks.ts` is first; remaining order follows project ESLint rules                                                                                                                                                                         | Ensure `mocks.ts` is the very first import; reorder the rest as needed                               |
| 10  | **Call counts start clean** — every `toHaveBeenCalledTimes` on a shared Engine / messenger mock has `mockClear()` (or `mockReset()`) on that mock in `beforeEach`                                                                                            | Add the clear; check with `--randomize`                                                              |
| 11  | **No `findBy*` result held across a remount** — when the tree can remount after the `await`, the test awaits a loaded-only marker and re-queries with `getBy*` before asserting                                                                              | Await the loaded marker, then re-query                                                               |
| 12  | **No real timers raced** — countdown, debounce, and expiry behaviour lives in a unit test or in target-state fixtures, not in a widened `waitFor` or a real sleep                                                                                            | Move it to a unit test or change the fixture; replace sleeps with `waitFor` on the outcome           |
| 13  | **Every `{ timeout }` names its async boundary** — a comment next to it says which debounce or chained query needs the extra time                                                                                                                            | Add the comment, or drop the timeout                                                                 |
| 14  | **A flake fix names its cause** — the cause is reproduced locally (seed or load) and the fix passes under that condition; it is not only a longer timeout                                                                                                    | Reproduce first; see [Fixing a flake](#fixing-a-flake)                                               |

---

## Diagnosing Failures

### Identify the error type first

| Error pattern                                                                      | Likely cause                                                                                                              | Fix                                                                                                        |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `jest.mock is not allowed in *.view.test.*`                                        | Arbitrary `jest.mock` added to test                                                                                       | Remove it; drive via state instead                                                                         |
| `Unable to find an element with testID: xxx`                                       | State not providing needed data, or element hidden                                                                        | Add the relevant state via overrides or check rendering condition                                          |
| `Cannot read property 'X' of undefined`                                            | Preset missing a required state slice                                                                                     | Add `.withMinimalXController()` or override in preset                                                      |
| `Warning: An update was not wrapped in act(...)`                                   | Async state update not awaited                                                                                            | Use `await waitFor(...)`                                                                                   |
| `No QueryClient set`                                                               | Missing provider — not in Engine mock                                                                                     | Add to mocks.ts or wrap with QueryClientProvider in renderer                                               |
| Flakey number assertions                                                           | Non-deterministic exchange rates                                                                                          | Add `deterministicFiat: true`                                                                              |
| Test passes locally, fails in CI                                                   | "CI is slow" is not a cause. Look for a race the slower runner exposes: an order leak, a real timer, a remount            | See [Fixing a flake](#fixing-a-flake)                                                                      |
| `Expected number of calls: N, Received: M`; passes alone, fails after another test | Shared Engine / `controllerMessenger.call` `jest.fn()` kept call history (or a `mockImplementation`) from an earlier test | `mockClear()` on that mock in `beforeEach`; `mockReset()` / restore if a case changed implementations      |
| `Unable to find node on an unmounted component` right after an `await`             | The `findBy*` node detached when the component remounted (loading branch replaced by the loaded one)                      | Await a loaded-only marker, then re-query with `getBy*`                                                    |
| `element could not be found in the element tree` after an `await`                  | Same remount: the held node is no longer part of the rendered tree                                                        | Await a loaded-only marker, then re-query with `getBy*`; never assert on a node held across a state change |

### Fixing a flake

1. **Name the cause** — map the failure to a row above. "CI is slow" is not a cause.
2. **Reproduce it locally first** — order leaks with `--randomize --seed=<seed from the failing run>`, timing races under CPU load (for example a parallel full-suite run), or a read-order race with `CV_FLAKINESS_STRESS=1` on the changed file(s), which delays the harness mocks so a synchronous read can no longer ride a sibling's await.
3. **Show the fix holds under the same condition** — re-run with the same seed or load and report the result.
4. **A longer timeout is not a fix** — do not merge a change whose only change is a raised budget. A `{ timeout }` that stays needs a comment naming its async boundary (Golden Rule 13).

### Inspect what's rendered

```typescript
// Add temporarily inside the test
const { debug } = renderBridgeView();
debug(); // prints full component tree
```

### Check that state data reaches the component

Add a `console.log` in the component temporarily, or use `debug()` to confirm the Redux state is wired correctly before writing assertions.

### Check stale presets

When a controller's state shape changes (e.g. a new required field added to `BridgeController`), the preset becomes stale. Compare the component's actual selector usage against what the preset provides.

---

## Assertion Patterns

```typescript
// Presence / absence
expect(getByText('Label')).toBeOnTheScreen();
expect(queryByText('Label')).not.toBeOnTheScreen();

// Enabled / disabled state
expect(getByTestId('cta-button')).toBeEnabled();
expect(getByTestId('cta-button')).toBeDisabled();

// After interaction
fireEvent.press(getByTestId('some-button'));
await waitFor(() => expect(getByText('Result')).toBeOnTheScreen());

// Navigation assertion
await findByTestId(`route-${Routes.SOME_SCREEN}`);

// findByTestId 3rd-arg timeout (NOT 2nd arg). Name the async boundary that needs it.
// The quote refresh is debounced before the element renders.
await findByTestId('my-element', {}, { timeout: 3000 });

// Within a subtree — scope queries to avoid false positives when the same text or
// testID appears in multiple list items (e.g., every row shows a "price" label).
// Use within(rowElement) to constrain the query to a single row.
import { within } from '@testing-library/react-native';
const card = getByTestId(MyViewSelectorsIDs.TOKEN_CARD_ETH);
expect(within(card).getByText('ETH')).toBeOnTheScreen();
expect(within(card).getByText('$2,000.00')).toBeOnTheScreen();
```

---

## What NOT to Do

```typescript
// ❌ Render scenario — no interaction, no system reaction, just static visibility
it('renders input areas and hides confirm button without tokens or amount', () => {
  const { getByTestId, queryByTestId } = renderBridgeView({ overrides: { ... } });
  expect(getByTestId(SOURCE_AREA)).toBeOnTheScreen();     // render check
  expect(getByTestId(DEST_AREA)).toBeOnTheScreen();       // render check
  expect(queryByTestId(CONFIRM_BUTTON)).toBeNull();       // render check
});
// More assertions does NOT make it a better test if they're all static.
// ✅ Instead: drive the test through a user interaction, Redux action, or Engine spy

// ❌ Arbitrary mock — blocked by ESLint and runtime guard
jest.mock('../../some/hook', () => ({ useMyHook: jest.fn() }));

// ❌ Mocking a selector
(useSelector as jest.Mock).mockImplementation(...);

// ❌ Fake timers — blocked by ESLint
jest.useFakeTimers();
// ✅ Instead: test the timer in a unit test, or serve a fixture already in the target state

// ❌ Real sleep to let time pass — races the clock like a widened waitFor
await new Promise((resolve) => setTimeout(resolve, 50));
expect(getByText('Quote refreshed')).toBeOnTheScreen();
// ✅ Await the outcome
await waitFor(() => expect(getByText('Quote refreshed')).toBeOnTheScreen());

// ❌ Hold a findBy* result across a remount
const title = await findByText(marketTitle);
expect(title).toBeOnTheScreen(); // node from the loading branch; detached after remount
// ✅ Await a loaded-only marker, then re-query
await findByTestId(MyViewSelectorsIDs.LOADED_CONTENT);
expect(getByText(marketTitle)).toBeOnTheScreen();

// ❌ Read async content with a sync getBy after awaiting a sibling element
const continueButton = await findByTestId(MyViewSelectorsIDs.CONTINUE);
expect(getByTestId(MyViewSelectorsIDs.AVAILABILITY_COPY)).toHaveTextContent('unavailable');
// ✅ Await the asserted content with waitFor (its own read may still be in flight), then sync-read the siblings
await waitFor(() =>
  expect(getByTestId(MyViewSelectorsIDs.AVAILABILITY_COPY)).toHaveTextContent('unavailable'),
);
expect(getByTestId(MyViewSelectorsIDs.CONTINUE)).toBeDisabled();

// ❌ Snapshot assertion
expect(wrapper).toMatchSnapshot();

// ❌ Rebuilding the whole state from scratch
renderComponentViewScreen(MyView, { name: 'X' }, {
  state: { engine: { backgroundState: { /* 200 lines */ } } },
});
// ✅ Instead: use a preset + minimal overrides

// ❌ Raw string literal in getByTestId / findByTestId / queryByTestId
getByTestId('my-view-scroll-view');
queryByTestId('confirm-button');

// ✅ Use the constant from the component's testIds file
import { MyViewSelectorsIDs } from './MyView.testIds';
getByTestId(MyViewSelectorsIDs.SCROLL_VIEW);
queryByTestId(MyViewSelectorsIDs.CONFIRM_BUTTON);

// If the testIds file does not exist yet, create it first:
// export const MyViewSelectorsIDs = {
//   SCROLL_VIEW: 'my-view-scroll-view',
//   CONFIRM_BUTTON: 'my-view-confirm-button',
// } as const;
```

---

## Quick Reference

```bash
# Run component view tests
yarn jest -c jest.config.view.js <path> --runInBand --silent --coverage=false

# Coverage for a feature folder
yarn test:view:coverage:folder app/components/UI/MyFeature

# Lint check
yarn eslint <path/to/test.tsx>
```

**Key locations:**

| What                           | Where                                                   |
| ------------------------------ | ------------------------------------------------------- |
| Engine + native mocks          | `tests/component-view/mocks.ts`                         |
| render, renderScreenWithRoutes | `tests/component-view/render.tsx`                       |
| StateFixtureBuilder            | `tests/component-view/stateFixture.ts`                  |
| HTTP API mocks (nock)          | `tests/component-view/api-mocking/` (per-feature)       |
| Feature renderers (per view)   | `tests/component-view/renderers/` (e.g. bridge, wallet) |
| Feature presets (per view)     | `tests/component-view/presets/` (e.g. bridge, wallet)   |
| DeepPartial type               | `app/util/test/renderWithProvider`                      |
| Routes                         | `app/constants/navigation/Routes.ts`                    |
