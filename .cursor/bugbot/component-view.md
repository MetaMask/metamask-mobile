<!--
Condensed review rules from docs/testing/component-view-tests.md, tests/component-view/AGENTS.md
and docs/testing/unit-vs-component-view-overlap.md. Those guides stay the source of truth; update
this file when their rules change. Keep it link-free: Bugbot loads every linked file into its
rules budget.
-->

# Component view test review rules

Applies to component view tests (`**/*.view.test.{ts,tsx}`) and the framework they use
in `tests/component-view/` (mocks, render helpers, state fixture, presets, renderers,
api-mocking). Component view tests render a real screen through real Redux state.
Flag only issues in code this PR adds or modifies.

## Already enforced: do not re-flag

In `*.view.test.*` files and `tests/component-view/`, ESLint already errors on:
arbitrary `jest.mock` (the runtime guard in `app/util/test/testSetupView.js` blocks it
too), the jest fake-timer API, fixed sleeps (`sleep()`, or `setTimeout` with a non-zero
delay), `findBy*` nested inside `waitFor`, a `{ timeout }` with no comment naming its
async boundary (`component-view/no-bare-query-timeout`), `jest.clearAllMocks()` without
a reset (`component-view/no-clear-all-mocks-without-reset`), and `toMatchSnapshot()`.
It warns on `component-view/no-expect-await-find` and
`component-view/no-sync-read-after-await`. CI re-runs changed view tests under load
(`Component view flakiness detection`). Mention these only when a disable comment or
workaround hides them.

## Rules

1. **Mock only Engine and allowed native modules.** `tests/component-view/mocks.ts`
   already handles them and must be the first import of every view test and renderer.
   A `jest.mock` of a service module needs an `eslint-disable` comment and a linked
   tracking issue; prefer nock under `tests/component-view/api-mocking/` or driving
   data through Engine and Redux.
2. **Drive behavior through Redux state.** Flag mocked hooks or selectors, such as
   `(useSelector as jest.Mock).mockImplementation(...)`. Provide data with state
   overrides instead.
3. **Reuse presets and renderers.** Start from the feature preset
   (`initialState<Feature>()`) and renderer (`render<Feature>View()`) with minimal
   overrides. Flag full state rebuilt by hand, and tests that call
   `renderComponentViewScreen` directly when a feature renderer exists. A new feature
   gets a new preset and renderer under `tests/component-view/`.
4. **Await outcomes, not time.** Await the observable outcome with `waitFor` or
   `findBy*`. A zero-delay flush before asserting that something did not happen is
   fine. Countdown, debounce, and expiry behavior belongs in a unit test or a fixture
   already in the target state. `Date.now` is real here; do not freeze it on a screen
   that uses lodash `debounce`.
5. **No render-only scenarios.** Every test needs at least one of `fireEvent` or
   `userEvent`, `waitFor` or `findBy*`, `store.dispatch` with `act`, or an Engine spy.
   A test that only checks what is visible after render is a finding, however many
   assertions it has.
6. **Test behavior.** Use `toBeOnTheScreen()`, `not.toBeOnTheScreen()`,
   `toBeEnabled()`, `toBeDisabled()`, and interaction assertions.
7. **AAA layout.** Arrange, act, and assert blocks are separated by blank lines. One
   test is one user journey or business outcome; chained actions within it are fine.
8. **Test ID constants, never raw strings.** Every `getByTestId`, `findByTestId`, and
   `queryByTestId` uses a constant from the component's `ComponentName.testIds.ts`.
9. **One data-completeness test per async data flow.** When a view loads data
   asynchronously, one test waits for the load and checks every significant field of
   every item in the base mock, scoped per row with `within()`.
10. **Filters assert both sides.** After selecting a filter or network, assert what
    appears and what disappears (`queryByTestId(...)` with `not.toBeOnTheScreen()`).
11. **Clear call history before counting calls.** `toHaveBeenCalledTimes` on a shared
    Engine or `controllerMessenger.call` mock needs `mockClear()` (or `mockReset()`) in
    `beforeEach`, or it counts calls from earlier tests.
12. **Do not hold a `findBy*` node across a remount.** If the tree can remount after
    the `await` (loading to loaded branch, a `key` change, a skeleton reusing the
    loaded testID), await a loaded-only marker, then re-query with `getBy*`.
13. **A raised `{ timeout }` is not a fix.** Lint requires a boundary comment; check
    that the comment names a real async boundary (a debounce, a chained query).
14. **A flake fix names its cause** and shows it was reproduced (a `--randomize --seed`,
    CPU load, or `CV_FLAKINESS_STRESS=1`). A change whose only change is a longer
    timeout is a finding.

## Framework specifics

- Exact currency assertions pass `deterministicFiat: true` to the renderer.
- Views using `useQuery` or `useMutation` need a `QueryClientProvider` in the renderer,
  with a new `QueryClient` per call and `retry: false`.
- Views reading route params pass them as `initialParams` (or `params` on the route
  for `renderScreenWithRoutes`).
- Navigation is asserted with `renderScreenWithRoutes` and
  ``findByTestId(`route-${Routes.X}`)``.
- A new HTTP API mock is a file `tests/component-view/api-mocking/<feature>.ts` with
  mock data, a `setup...` and a `clear...` helper, called in `beforeEach` and
  `afterEach`. A setup helper registers its interceptors first and calls
  `installDefaultApiMocks()` last. Flag a per-feature `globalThis.fetch` spy; use
  `stubFetchPath` from `api-mocking/fetchStub.ts`.

## Unit and component view overlap

The rule for shallow unit tests that duplicate a view test lives in the root
`.cursor/BUGBOT.md`. Do not report the same finding from this file.

## Finding format

Name the rule number above, the file and line, and a concrete fix (the preset,
renderer, testIds constant, or assertion to use).
