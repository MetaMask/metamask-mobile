<!--
Condensed review rules from docs/testing/e2e-testing.md, tests/docs/appium-smoke-testing.md and
tests/AGENTS.md. Those guides stay the source of truth; update this file when their rules change.
Keep it link-free: Bugbot loads every linked file into its rules budget.
-->

# E2E test review rules

Applies to E2E code under `tests/`: Appium smoke specs (`tests/smoke-appium/`), page
objects (`tests/page-objects/`), flows, helpers, selectors, fixtures, API mocking, the
framework (`tests/framework/`), and performance specs (`tests/performance/`, see below).
It does not apply to `tests/component-view/` or `tests/integration/`, which have their
own rules. Unit tests under `tests/` follow the unit test rules in the root
`.cursor/BUGBOT.md`. Flag only issues in code this PR adds or modifies.

## Already enforced: do not re-flag

ESLint errors on dual-framework imports in page objects, flows, and `tests/smoke-appium/`
(`FrameworkDetector`, `AppiumMatchers`, `AppiumGestures`, `AppiumAssertions`,
`AppiumWebMatchers`). Mention it only when a disable comment hides it.

## Naming and organization

- Test names state what the test verifies (`adds Bob to the address book`). Flag names
  that start with "should", combine behaviors with "and", or are vague.
- Smoke specs live at `tests/smoke-appium/<feature>/<name>.spec.ts`, and the describe
  title uses the matching smoke tag helper from `tests/tags.js` (for example
  `SmokeAccounts('My feature')`). The JSON-RPC coverage spec in
  `tests/smoke-appium/api-specs/` is deliberately not smoke-tagged.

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
- New import lines take framework utilities from `tests/framework/index.ts`, not from
  individual files. Do not ask to rewrite existing imports.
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
- Every `Gestures` and `Assertions` call has a descriptive `description` or
  `elemDescription`.
- Timeouts are named for what they wait on, not magic numbers.
- Element state checks default to `checkVisibility: true`, `checkEnabled: true`,
  `checkStability: false`. Enable `checkStability` only for animated or moving
  elements, and disable checks only for loading or temporarily disabled elements.
- For taps that sometimes do not register, wrap the tap and its verification in
  `Utilities.executeWithRetry` with short inner timeouts and a longer overall timeout.

## Maintenance

- Delete tests for removed features, keep spec files focused on one feature, and
  extract repeated setup into fixtures or helpers. Fixtures stay reusable rather than
  hard-coded to one test.

## Finding format

Name the rule, the file and line, and a concrete fix (the page object method,
`Matchers` or `Assertions` call, fixture method, or `resolve()` shape to use).
