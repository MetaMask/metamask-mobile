<!--
Condensed review rules from docs/testing/e2e-testing.md, tests/docs/appium-smoke-testing.md,
tests/AGENTS.md, tests/docs/README.md, tests/docs/MOCKING.md, tests/api-mocking/api-mock-catalog.md
and the mobile-testing skill's appium-e2e reference in MetaMask/skills. Those stay the source of
truth; update this file when their rules change.
Keep it link-free: Bugbot loads every linked file into its rules budget.
-->

# E2E test review rules

Applies to E2E code under `tests/`: Appium smoke specs (`tests/smoke-appium/`), page
objects (`tests/page-objects/`), flows, helpers, selectors, fixtures, API mocking, the
framework (`tests/framework/`), and performance specs (`tests/performance/`, see below).
It does not apply to `tests/component-view/` or `tests/integration/`, which have their
own rules. Unit tests under `tests/` follow the unit test rules in the root
`.cursor/BUGBOT.md`. Flag only issues in code this PR adds or modifies.

## Naming and organization

- Test names state what the test verifies (`adds Bob to the address book`). Flag names
  that start with "should", combine behaviors with "and", or are vague.
- A new smoke spec needs a device or native boundary. Flag one that only checks screen
  UI, navigation, or Redux-driven state, which a component view or integration test covers.
- Smoke specs live at `tests/smoke-appium/<feature>/<name>.spec.ts`, and the describe
  title uses the matching smoke tag helper from `tests/tags.js` (for example
  `SmokeAccounts('My feature')`). Two specs are deliberately not smoke-tagged: the
  JSON-RPC coverage spec in `tests/smoke-appium/api-specs/` and
  `tests/smoke-appium/fixtures/fixture-validation.spec.ts` (`FixtureValidation`).

## Smoke spec shape (`tests/smoke-appium/`)

- Import `test as appiumTest` from the Playwright fixture index in
  `tests/framework/fixtures/playwright/`, take `{ driver: _driver, currentDeviceDetails }`
  as fixture args, pass `currentDeviceDetails` to `withFixtures`, and log in with
  `loginToAppPlaywright({ scenarioType: 'e2e' })`.
- Set up prerequisites with `FixtureBuilder` (for example `withTokens(...)` or
  `withPermissionControllerConnectedToTestDapp()`) instead of UI steps, so the spec only
  drives the behavior under test. Flag a spec that builds state through the UI when a
  fixture method exists.
- Each test gets its own `withFixtures` setup. Avoid mocks and services shared between
  tests when possible. Combine steps into one test only for a real multi-step user flow,
  or when the setup for several tests is time-consuming and identical.

## Performance specs (`tests/performance/`)

Performance specs use their own fixtures (`test` or `test as perfTest`) and may import
the `Appium*` backends directly. Do not apply the smoke spec shape or the
`Matchers`/`Gestures`/`Assertions` rule to them; apply the naming, waiting, and
reliability rules.

## Page objects and selectors

- Specs call page object methods only. Flag direct element selection, `by.*` selectors,
  direct `waitFor` calls, and raw driver calls in specs.
- Page object getters use `Matchers.getElementByID`, `getElementByText`, or
  `getElementByLabel`; actions use `Gestures` and checks use `Assertions`.
- Page objects, flows, and smoke specs use `Matchers`, `Gestures`, and `Assertions`,
  never `AppiumMatchers`, `AppiumGestures`, `AppiumAssertions`, or `AppiumWebMatchers`.
- Page object methods do not use `try`/`catch`. Let `Assertions` and `Gestures` fail,
  or use `Utilities.executeWithRetry` for taps that sometimes do not register.
- UI step sequences belong in a page object (one screen) or a flow in `tests/flows/`
  (several screens), not in helpers inside a spec. Flag a sequence the PR repeats
  across specs or that an existing flow already provides.
- Flows and helpers use page object getters, not raw `Matchers.getElementByID('…')`,
  when a getter exists.
- New imports of what `tests/framework/index.ts` exports (`Matchers`, `Gestures`,
  `Assertions`, `Utilities`, `PlatformDetector`, `resolve`) come from that index, not
  individual files. `withFixtures` (`fixtures/FixtureHelper`), `FixtureBuilder`, and the
  Playwright fixtures are imported from their own files. Do not ask to rewrite existing
  imports.
- Define each selector once and reuse it.
- Platform differences, from least to most branching: the same `Matchers` call when it
  works on both platforms; `resolve({ testID, iosAppiumTestID })` or
  `resolve({ androidAppiumTestID, iosAppiumTestID | iosAppiumXPath })` when only the
  testID differs; a different `Matchers` method when the selector type differs; and
  `PlatformDetector` branching in the page object when the action flow differs. Flag
  a wrapper that calls the same `Gestures` or `Assertions` method twice.

## Waiting and reliability

- Never wait for UI with fixed delays (`sleep`, `setTimeout`). Use `Assertions`, which
  retry, or `Gestures` with element state checks.
- Every `Gestures` call has a descriptive `elemDescription`, and every `Assertions`
  call a descriptive `description`.
- Timeouts are named for what they wait on, not magic numbers.
- Element state checks default to `checkVisibility: true`, `checkEnabled: true`,
  `checkStability: false`. Enable `checkStability` only for animated or moving
  elements, and disable checks only for loading or temporarily disabled elements.
- For taps that sometimes do not register, wrap the tap and its verification in
  `Utilities.executeWithRetry` with short inner timeouts and a longer overall timeout.
  Flag hand-written retry loops (a `while` around `try`/`catch`).

## API and feature flag mocks

- Per-test mocks go in `testSpecificMock` on `withFixtures`. Extend the shared
  responses in `tests/api-mocking/mock-responses/` instead of re-declaring them in a
  spec.
- Mock catalogued endpoints through `tests/api-mocking/api-mocks.ts`
  (`endpoint.mock()`, `combineMocks`, `endpoint.register(server, ..., { priority })`).
  A new endpoint shared across specs is added there and to `API_MOCKS`, with a pattern
  in `api-mocks-guard.test.ts`.
- Mock remote feature flags with `setupRemoteFeatureFlagsMock` inside
  `testSpecificMock`, using a preset from
  `tests/api-mocking/mock-responses/feature-flags-mocks.ts` where one exists.

## Maintenance

- Delete tests for removed features, keep spec files focused on one feature, and
  extract repeated setup into fixtures or helpers. Fixtures stay reusable rather than
  hard-coded to one test.

## Finding format

Name the rule, the file and line, and a concrete fix (the page object method,
`Matchers` or `Assertions` call, fixture method, or `resolve()` shape to use).
