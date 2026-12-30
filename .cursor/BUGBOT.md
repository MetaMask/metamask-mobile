<!--
Bugbot loads this file on every PR, plus each nested .cursor/BUGBOT.md above a changed file,
plus every file those link to. All of it shares one rules budget with learned rules, so keep
rule files short and do not link the full guides in docs/testing/ (they are written for people
and pull in their own links). The unit test rules below are condensed from
docs/testing/unit-testing.md, the mobile-testing skill's unit reference in MetaMask/skills,
and docs/testing/e2e-testing.md (test ID files); update them when those guides change.
-->

# BUGBOT Rules

## Core Mission

Automated test quality enforcement and bug detection for MetaMask Mobile React Native codebase

## Comment Deduplication

- **ALWAYS** review your previous comments on the PR before posting
- **DO NOT** re-raise an issue if the user has already:
  - Resolved the comment
  - Added a thumbs-down reaction (👎)
- Treat resolved/rejected comments as acknowledged — move on

## Where the rules live

- This file: unit test rules, for every PR.
- `tests/.cursor/BUGBOT.md`: E2E specs, page objects, and the E2E framework.
- `app/components/.cursor/BUGBOT.md` and `app/component-library/.cursor/BUGBOT.md`:
  design system UI and component view tests, through the shared
  `.cursor/bugbot/design-system-ui.md` and `.cursor/bugbot/component-view.md`.
- `tests/component-view/.cursor/BUGBOT.md`: component view tests, through
  `.cursor/bugbot/component-view.md`.
- `locales/.cursor/BUGBOT.md`: user-facing English copy rules for
  `locales/languages/en.json`.

Flag only issues in code this PR adds or modifies. Do not flag what lint or type checks
already catch, but flag a new `eslint-disable` or `oxlint-disable` comment that gives no
reason.

## Unit test rules

Applies to `*.test.{ts,tsx,js,jsx}` files, except component view tests
(`*.view.test.*`), which have their own rules. Integration tests
(`*.integration.test.*`) use the harnesses in `tests/integration/harnesses/` with no
test-local `jest.mock`; the Mocking and Overlap rules below do not apply to them.

### Naming

- Never use "should" in a test name. This is a hard rule.
- Names say what the code does under which condition:
  `returns false for email without domain`, not `handles invalid input correctly`.
  Flag vague verbs ("handles", "manages") and outcome words ("successfully",
  "correctly", "invalid").

### Structure

- Every test follows Arrange, Act, Assert, with blank lines between the sections.
- One behavior per test, grouped in `describe` blocks. Build test data with helper
  factories that take overrides.
- When the PR adds logic, flag tests that skip an obvious branch, edge case (null,
  undefined, empty, boundaries), or error path. Use `it.each` with a typed list to
  cover enum values.

### Selecting elements

- Prefer `getByTestId`. Text queries through locale keys (`strings('common.submit')`)
  are fine. Flag queries on hard-coded copy (`getByText('Submit')`,
  `getByPlaceholderText('Enter email')`).
- Test IDs live in a co-located `ComponentName.testIds.ts` that the component and its
  tests import, not in `tests/selectors/`.
- Prefer not to mock `@metamask/design-system-react-native` or `app/component-library`
  components just to inject test IDs. They accept `testID` and child prop objects
  (`closeButtonProps`, `backButtonProps`, `iconProps`, `labelProps`, `inputProps`,
  `startAccessoryProps`, `endAccessoryProps`; any prop ending in `Props`).
- Test IDs are kebab-case, with context for list items
  (`` `token-item-${token.symbol}` ``).

### Assertions and snapshots

- Assert presence with `toBeOnTheScreen()` and absence with `not.toBeOnTheScreen()`.
  Flag `toBeTruthy()`, `toBeDefined()`, `not.toBeNull()`, or `toHaveLength(1)` used
  for elements.
- Outside `snaps/` and `Snaps/` folders (exempt from `jest/no-restricted-matchers`),
  reject new `.snap` files and flag `toMatchSnapshot()` calls left in a test file the
  PR modifies. `toMatchInlineSnapshot()` is allowed only when the serialized shape is
  the assertion.
- Flag tests that would still pass if the code under test broke, such as tests that
  only assert on their own mocks or assert nothing.
- Do not test static presentation: flag assertions on static `style`, `className`,
  `StyleSheet.flatten`, or fixed layout props (`numberOfLines`, `ellipsizeMode`) when
  no JS logic chooses between styles, and `testID`s added only to read `style`.

### Mocking

- Mock everything not under test: APIs, services, hooks, time, and randomness. Use
  realistic mock data.
- Use ES imports and typed mocks (`jest.Mocked<typeof apiService>`). Flag `require` and
  `any` in tests.
- Theme mocks use the shared `mockTheme` from `app/util/theme`, not local color
  objects. A `useStyles` mock returns `{ styles, theme }`; a `useTailwind` mock
  returns an object with `style`.

### Isolation and async

- Tests are independent and run in any order: no shared mutable state, setup in
  `beforeEach`, mocks reset between tests.
- Test public behavior, not internal state or implementation details.
- An async handler called directly from props (`onRefresh`, an async `onPress`) that
  updates state is wrapped in `await act(async () => { ... })`. Missing `act()` shows
  up as intermittent `TypeError: terminated` or `SocketError: other side closed`.

### Overlap with component view tests

Screen behavior driven by Redux (visibility, presses, navigation, disabled controls,
empty states) belongs in `ComponentName.view.test.tsx`. Flag a new shallow
`ComponentName.test.tsx` case that mocks hooks, selectors, or children to re-assert a
journey the view test covers or should cover, and suggest moving it. Unit tests stay
for pure functions, selectors, reducers, utils, and hooks (`renderHook`).

### Finding format

Name the rule, the file and line, and the concrete fix (the matcher, query, child prop
object, or test name to use).
