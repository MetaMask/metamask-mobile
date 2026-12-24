# Feature Release Readiness

This guide is how a feature team confirms a feature is ready to reach users:
before its remote flag is turned on, or before the release that ships it
unflagged. It has two parts:

1. **Code audit.** Read the feature's code for performance, network, security
   and privacy, and code quality problems. Check that the feature carries the
   measurements it needs.
2. **Measurements.** Read the numbers that already exist, then measure the
   feature on a release build on a real Android phone. The build measurement is
   required for every feature.

It complements, and does not replace, the
[Definition of Ready For Review](./ready-for-review.md). That document is about
one pull request. This one is about everything that built the feature.

This file is the single source of truth for the checks and their targets. The
`release-readiness` agent skill (installed as `mms-release-readiness`) runs it.
When they disagree, this file wins.

## TL;DR

- [ ] Part 1.1: no Fail in the code audit (performance, network, security and privacy, kill switch, rollout and rollback, in-flight migrations, code quality and UI)
- [ ] Part 1.2: the feature has its `trace()` spans, its Reassure test, and its performance spec
- [ ] Part 2.1: Reassure, the CI performance run and, for a live feature, production data are checked
- [ ] Part 2.2: the feature was measured on a release build on a low- or mid-range Android phone, with its flag off and on
- [ ] A report exists with a verdict, and the feature owner signed it off

## How to run it

### With an agent

Install the skill once:

```bash
yarn skills --include testing/release-readiness --save
```

Start it with the feature's folder. When the feature has its own targets, add
its planning spec or Jira ticket:

```text
/mms-release-readiness app/components/UI/<Feature>
/mms-release-readiness app/components/UI/<Feature> .specs/spec-012-<feature>.md
```

The agent starts by giving you the set-up for
[Part 2.2](#22-on-a-release-build) and the [flows](#the-flows) it plans to
measure. You prepare the phone and confirm the flows while it audits the code.
Then it:

- reads the code, and runs the lint, type checks, and tests below;
- drives the phone over `adb`: taps, scrolls, screen recordings, device
  counters, and profiles;
- writes the report.

It never edits, commits, or pushes code, never changes a remote flag, and never
types a password or Secret Recovery Phrase on the phone. You do those, and you
add labels to the pull request when it asks. It never submits a transaction, a
signature, or a purchase: money flows stop at the confirmation screen.

### What you need

| For                                     | You need                                                                                                                                                                                                                |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Part 2.2 (required)                     | A low- or mid-range Android phone with 4–6 GB of RAM and Android 10 or later, a USB cable, and USB debugging on. A phone with more than 6 GB is a **Warn**: it hides problems                                           |
| Part 2.2 (required)                     | `adb` and `ffmpeg` on your computer: `brew install --cask android-platform-tools` and `brew install ffmpeg`                                                                                                             |
| Part 2.2 (required)                     | The release build, and a power-user wallet on the phone. See [Get the build](#get-the-build) and [Set up the phone](#set-up-the-phone)                                                                                  |
| Part 2.1                                | `gh` signed in, to read CI results                                                                                                                                                                                      |
| Request detail and the span cross-check | The Sentry connector for your agent, with access to the `metamask` organization, and MetaMetrics on in the test wallet: the app sends nothing to Sentry without it. Without either, those two items are **Not checked** |
| The slow-connection run                 | A way to shape the phone's connection, such as Network Link Conditioner on a Mac that shares its connection. Without it, that row is **Not checked**                                                                    |
| The no-internet run                     | Android 14 or later on the phone, for the per-app network block. On older phones, that row is **Not checked**                                                                                                           |
| The iPhone quick pass (optional)        | An iPhone with last night's `exp` build from TestFlight, and MetaMetrics on in its wallet. The developer decides whether to run it                                                                                      |

### By hand

Work through the parts below and fill in the [report](#report-template).
[Tools for Part 2.2](#tools-for-part-22) lists the command behind each reading.

## Results and verdict

Every item gets exactly one result:

| Result          | Meaning                                                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| **Pass**        | Checked, with evidence: command output, a `file:line`, a recording, or a profile                                                     |
| **Warn**        | Not blocking, but fix it or have the owner accept it                                                                                 |
| **Fail**        | Blocks release until fixed, or until the owner and the code owners of the affected paths (`.github/CODEOWNERS`) accept it in writing |
| **Not checked** | Could not be checked. This is a gap, never a pass                                                                                    |

The verdict is **Ready** (no Fail, no Warn), **Ready with warnings** (no
Fail), or **Not ready** (any Fail). The feature owner makes the release
decision. A Ready verdict is not that decision.

Required work and published standards fail. Our own judgement targets warn.
These are always a **Fail**:

- Part 2.2 was not done, or not finished
- A measurement from [Part 1.2](#12-measurements-the-feature-must-have) is missing, or a `trace()` span is shown to measure the wrong interval
- A crash, an ANR, or a new error during the Part 2.2 session
- A frozen frame (over 700 ms) on the feature's own screens
- A screen of the feature that stays blank or spins without end when the connection is off or a request fails
- App memory over 1.0 GB with the app in the background
- With Basic functionality off, a request from the feature to any external service other than the user's network RPC
- A remote flag that does not switch the feature off cleanly (see [Kill switch](#kill-switch))
- Any Fail in [security and privacy](#security-and-privacy)
- The feature's main action cannot be reached with a screen reader, or cannot be read or used at the largest font size
- A new deeplink without a matching handler in the extension ([In-flight migrations](#in-flight-migrations))

Any other missed target is a **Warn**. Its evidence names the target and its
basis.

## Targets

Each default target below carries its basis:

- **Standard:** published by Google or Apple, enforced or official guidance.
- **Vendor default:** a threshold a monitoring tool ships with.
- **Published practice:** a named team's public target or method.
- **Judgement:** ours. Replace it with MetaMask's own Sentry numbers after two releases.

A feature can set its own targets at planning, in the `## Performance` section
of its planning spec or in its Jira ticket: its spans, its flows (its screens,
its main action, and the shared screens it changes), a budget per screen and
action, which of its screens are critical, and the data it scales on. Those
replace the defaults, and the report says where each target came from.

A screen is **critical** when the plan says so, or when it sits on a money
path: send, swap, buy, sell, sign, or confirm.

Absolute targets apply on a mid-range phone. On a low-range phone, hold the
feature to the comparison with its flag off and to the Standard targets.

## Part 1: Code audit

### 1.1 Issues in the code

#### Map the feature first

List what the feature owns before checking anything. A check on half the
feature is a check on nothing.

- Feature folders, for example `app/components/UI/<Feature>/` and `app/components/Views/<Feature>/`
- Selectors under `app/selectors/` that the feature reads
- Controllers and Engine wiring under `app/core/Engine/` (init, messenger, `Engine.ts`)
- Routes in `app/constants/navigation/Routes.ts` and deeplink handlers under `app/core/DeeplinkManager/handlers/`
- Remote feature flags and their selectors
- Analytics events in the catalog under `app/core/Analytics/`
- Locale keys in `locales/languages/en.json`
- Persisted state: controller state with `persist: true`, and Redux slices persisted by redux-persist
- Every place the feature makes a network request: data services, React Query hooks, controllers, `fetch` and `axios` calls, and websockets, and what each screen shows while it waits, when a request fails, and when the phone is offline
- Tests for the feature, by layer (unit, component-view, integration, Reassure, Appium)

#### Automated checks

Run these against the feature's paths. All must pass.

| Check                 | Command                                         | Pass when                                                                                                                                                                                           |
| --------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lint                  | `yarn oxlint <paths>` and `yarn eslint <paths>` | No errors. Warnings are counted in the report: each `no-deprecated` warning on a design-system component, and each `react-compiler/react-compiler` warning, in code the feature added is a **Warn** |
| Types                 | `yarn lint:tsc`                                 | No errors                                                                                                                                                                                           |
| Unit tests            | `yarn jest <paths>`                             | All pass                                                                                                                                                                                            |
| Component-view tests  | `yarn test:view:coverage:folder <path>`         | All pass; coverage recorded in the report                                                                                                                                                           |
| Integration tests     | `yarn test:integration:coverage:folder <path>`  | All pass; coverage recorded in the report                                                                                                                                                           |
| Circular dependencies | `yarn circular:deps`                            | No cycle includes a feature path                                                                                                                                                                    |
| Unused code           | `yarn knip:check`                               | No new unused file or export in the feature                                                                                                                                                         |
| Flag coverage         | `yarn test:e2e:feature-flag:coverage`           | The feature's flags are registered                                                                                                                                                                  |
| Dependencies          | `yarn audit:ci`                                 | No moderate or higher issue in a package the feature added                                                                                                                                          |

`yarn lint:tsc`, `yarn circular:deps`, `yarn knip:check`, and `yarn audit:ci`
run on the whole app. Only results on feature paths, or on packages the feature
added, count here.

#### Performance

See [anti-patterns](../performance/anti-patterns.md) for the detection recipes.

- [ ] Selectors do not return a new object or array on every call (no plain `createSelector` returning `?? {}` or a fresh collection)
- [ ] No `useSelector((state) => ...)` lambdas that bypass named selectors, and no `useSelector(x, isEqual)` band-aids
- [ ] No `JSON.stringify` in hook dependency arrays, and no inline `value={{ ... }}` on a Context provider
- [ ] Hooks used by list rows return stable references
- [ ] Long or growing lists use FlashList, or FlatList with performance props
- [ ] Every listener, timer, subscription, poll, and websocket is cleaned up
- [ ] Screens with animation, lists, polling, prefetch, realtime data, heavy images, or blur read `getHardwareTier()` and `useNetworkTier()`, and follow the matrix in [`app/util/deviceCapability/README.md`](../../app/util/deviceCapability/README.md)
- [ ] Nothing from the feature runs at app start unless it must: no import from the startup path, no eager controller work, and any new persisted state is small (report its size)

#### Network

**Requests**

- [ ] No duplicate requests: two hooks or components do not fetch the same endpoint without a shared query key, and the feature does not refetch data a controller already holds
- [ ] No needless chains: requests that do not depend on each other are sent together
- [ ] Opening a screen does not fetch data for tabs, sections, or pages the user cannot see yet
- [ ] Polling is every 15 s or slower, unless a realtime reason is written in the code
- [ ] Polling stops when its screen is hidden behind another screen. React Query keeps polling a mounted screen, so tie `enabled` to focus or poll from `useFocusEffect`
- [ ] Polling stops when the app goes to the background. `ReactQueryService` pauses React Query there, so `refetchIntervalInBackground: true` needs a reason. A `setInterval` or socket must listen to `AppState` itself
- [ ] Sockets close when their screen is hidden or the app is in the background, and reconnect with backoff
- [ ] Retries are bounded, back off, and skip 4xx errors
- [ ] Caching is deliberate: no `staleTime: 0` combined with a refetch on every mount (the shared default is 5 minutes). A data service sets its own cache time, so `useQuery` from `@metamask/react-data-query` uses `staleTime: 0` on purpose
- [ ] Payloads match what is shown: no whole list downloaded for a count or a first page

**Slow, failing, and missing connections**

Users are on 3G, on Wi-Fi that drops, and on VPNs that add seconds to every
call. Every network call the feature makes handles these, not only the fast
path. The signals and the matrix are in
[`app/util/deviceCapability/README.md`](../../app/util/deviceCapability/README.md).
The `network-requests` agent skill (installed as `mms-network-requests`)
explains each item below, and how to open a screen offline or on a slow
connection.

- [ ] Calls to an external HTTP API go through a data service (`BaseDataService`), and the UI reads them with `useQuery` from `@metamask/react-data-query`, passing the service's messenger action as `queryKey`. See the [data services announcement](https://github.com/MetaMask/core/blob/main/docs/legacy/data-services-announcement.md). A data service brings retries, a circuit breaker, a checked response shape, and the `onDegraded` and `onAvailable` events. A direct `fetch` or a custom client needs a reason in the code
- [ ] Retries happen in one layer. `useQuery` from `@tanstack/react-query` adds the shared client's two retries on top of the service's own, so a hook that uses it for a data service sets `retry: false`
- [ ] Every request has a timeout. `BaseDataService` has no default timeout yet, so the service's `queryFn` passes its `signal` and a time limit to the request. On a dead connection, the screen shows an error or cached data within 10 s, retries included
- [ ] A data service the user waits on sets `policyOptions`. By default the circuit opens after 12 failed attempts in a row, retries included, and then every call fails for 30 minutes without sending a request, so the screen stays broken after the connection returns. `SocialService` (`app/core/Engine/controllers/social-service-init.ts`) shows the setting for reads the user starts
- [ ] While data loads, the screen shows a skeleton, not a blank screen or a spinner with no end
- [ ] When a request fails or times out, the screen says so and offers a retry. No stuck spinner, no disabled button without a reason, and no automatic retry loop
- [ ] With no connection (`useNetworkTier()` is `'NONE'`), the screen shows cached or local data and an offline state, and recovers on its own when the connection returns. Offline, React Query pauses queries (`fetchStatus` is `'paused'`, `isLoading` is false), so the screen handles that state and does not wait on `isLoading` alone
- [ ] A slow connection is shown, not hidden. When `useNetworkLatency()` is `'SLOW'`, or the data service sends `onDegraded`, the screen says the connection is slow and prefers cached data. A banner reads `useSettledNetworkLatency()` so it does not flicker on resume. Measured latency is the only signal for a slow Wi-Fi or a bad VPN: the transport tier stays `WIFI`, and a VPN reads `null`
- [ ] On `SLOW_CELLULAR`, the feature fetches less: no prefetch, slower polling, fewer and smaller requests, and lighter images. Sockets and streams follow the same rules and read the tier themselves, because measured latency does not sample WebSocket traffic
- [ ] Unknown is not bad: a `null` tier or an `UNKNOWN` latency uses the product default, never the offline or low-end path
- [ ] Core wallet actions (send, sign, swap confirmation, security warnings) are never hidden or blocked because of the connection

A screen that stays blank or spins without end when the connection is off or a
request fails is a **Fail**. Any other miss in this group is a **Warn**.

#### Security and privacy

A wallet holds money. A **Fail** here blocks release unless the owner and the
code owners of the affected paths (`.github/CODEOWNERS`) accept it in writing.

**Secrets and configuration**

- [ ] No API keys, tokens, or credentials in source. Configuration comes from environment variables listed in `.js.env.example`
- [ ] No test or staging endpoints hard-coded into production paths

**Logs and telemetry**

- [ ] Nothing sensitive goes to `Logger`, `console`, or `DevLogger`: no Secret Recovery Phrase, private key, password, auth token, or raw request body containing one
- [ ] New controller state sets `includeInDebugSnapshot` and `includeInStateLogs` to `false` for anything identifying, such as addresses, balances, or names
- [ ] Nothing identifying is added to `sentryStateMask` in `app/util/sentry/utils.ts`
- [ ] Errors go to Sentry once per real failure, not once per retry or poll attempt. Expected conditions (offline, a 4xx answer, the user cancelling) are not reported as errors, no `catch` swallows an error silently, messages are stable, and every event carries the feature's tags but no addresses, URLs, or keys in any field (the `mms-error-reporting` skill's review checklist)
- [ ] Analytics events carry no addresses, balances, or other personal data, and new tracking does not use `addSensitiveProperties`

**Storage**

- [ ] Secrets are stored only through `SecureKeychain`, never in Redux, redux-persist, or plain storage
- [ ] Any change to persisted state ships with a numbered migration in `app/store/migrations/` and a test for it

**Network and external input**

- [ ] With Basic functionality off (`selectBasicFunctionalityEnabled` is false), the feature calls none of its external services. Only the user's network RPC may still be used
- [ ] No address or other identifying data goes to a third party in a URL or query string
- [ ] Network calls use HTTPS, and hosts come from configuration, not from user input
- [ ] Responses from remote APIs are validated before use. A missing or malformed field fails safely
- [ ] Deeplink handlers validate every parameter and never navigate to, or load, an arbitrary URL
- [ ] Messages from dApps or WebViews check the origin and the permission before acting

**Signing and funds**

- [ ] The user sees and confirms everything that is signed or sent. Nothing is signed automatically
- [ ] Amounts, recipients, and chain IDs come from verified state, not from display strings or unvalidated input
- [ ] Signing and account flows work, or are hidden, for hardware (Ledger, QR), Snap, and non-EVM accounts. Nothing assumes a software wallet that can sign silently

**Dependencies**

- [ ] Each new package is justified as the [coding guidelines](../../.github/guidelines/CODING_GUIDELINES.md) require
- [ ] Any new install script is reviewed and listed under `lavamoat.allowScripts` in `package.json`
- [ ] New or upgraded packages pass the `supply-chain-audit` skill, when it is installed

#### Kill switch

- [ ] The feature's remote flag turns it off without an app release, and the app stays usable when it is off. A flag that does not is a **Fail**. A feature with no flag is a **Warn**, unless it is already released

#### Rollout and rollback

The `mms-feature-flags` skill's Rollout and kill switch section has the detail
for the first two items and for the kill switch above.

- [ ] The feature's remote flag has a `minimumVersion`, so older app versions never turn it on
- [ ] When remote flags cannot load (first launch offline, Basic functionality off), the feature falls back to a safe default: off, or the documented default. A selector whose fallback turns the feature on is a **Warn**
- [ ] Saved data survives a downgrade and the flag turning off after the feature wrote it: an older version or a disabled feature reads it, ignores it, or migrates it, and never crashes
- [ ] The report says whether a fix could ship over the air (JavaScript only, Expo fingerprint unchanged; see [nightly OTA updates](../nightly-ota-updates.md)) or needs a native release

#### In-flight migrations

New code uses the target of each migration in progress. Code the feature did
not change may stay as it is. A miss is a **Warn**, except a missing deeplink
twin, which is a **Fail**. The `mms-performance` skill's In-flight migrations
section has the checks for the first three, and the `mms-deeplink-handler`
skill has the parity rule. Keep this list current: add a migration when it
starts, and remove it when it ends.

- [ ] **React Compiler:** it compiles every app file, and silently skips a component that breaks the Rules of React. No `react-compiler/react-compiler` warning on the feature's paths. A build with `REACT_COMPILER_LOG_FAILURES=true` writes skipped components to `react-compiler.log`; none should be the feature's
- [ ] **BN.js to BigInt:** no new import of `app/util/number` (the BN.js module, fenced by lint); amounts use `app/util/number/bigint`, and tests cover 18 decimals and very large values ([migration guide](../bigint-migration-guide.md))
- [ ] **Rive:** only the Nitro runtime `@rive-app/react-native`, never the legacy `rive-react-native` ([animations](./animations.md))
- [ ] **Deeplinks:** every new deeplink has a matching link in the extension and an entry in the Branch LinkHub ([deeplinking](./deeplinking.md))

#### Code quality

- [ ] Tests sit in the right layer: component-view for screens, integration for app-to-controller flows, unit for pure logic, Appium only for justified device journeys. See [`docs/testing/`](../testing/).
- [ ] No `any`, and no `eslint-disable` without a reason in the same comment ([coding guidelines](../../.github/guidelines/CODING_GUIDELINES.md))
- [ ] No `TODO` or `FIXME` without a linked ticket
- [ ] No dead code behind a flag that will never turn on again
- [ ] Remote flags are read through a selector that uses `validatedVersionGatedFeatureFlag` ([version-gated feature flags](./version-gated-feature-flags.md))
- [ ] User-facing strings live in `locales/languages/en.json` and pass the `mms-content-guidelines` review
- [ ] Analytics events follow [`app/core/Analytics/README.md`](../../app/core/Analytics/README.md)
- [ ] UI passes the review checklists of `mms-ui-development` and `mms-accessibility`: design system first, no deprecated components, tokens only, design-system typography, the accessibility floor, and Design Brain (or "Design Brain not checked")
- [ ] No race on account or network switch: a response for the previous account or network is dropped, and callbacks, timers, and subscriptions stop after unmount (the `race-condition` and `memory-leak` skills, when installed)
- [ ] Text fits long translations (German, for example) and the largest font size. Numbers, currency, and dates use the shared formatters (`useFormatters()`), and `Intl` formatters are created once, not on every call (`mms-ui-development` and `mms-performance`)

### 1.2 Measurements the feature must have

These are built with the feature, like its analytics events and its remote
flag. Name them in the planning spec. A missing one is a **Fail**, and the
report says exactly what to add and where.

| Measurement          | What it must do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Used by                                                                         |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| **`trace()` spans**  | One span for opening each of the feature's screens and one for its main action, with names in `TraceName` (`app/util/trace.ts`). A screen span starts where the user taps, or in the deeplink handler, not when the screen renders. It ends when the data the user came for is on screen, not on mount or first render. It ends as `cancelled` when the user leaves first. Start and end use the same clock. A unit test checks the span ends when the data is ready. Copy Swaps: `startSwapBridgePageLoadTrace` and `useSwapBridgePageLoadTrace` under `app/components/UI/Bridge/`                                                                                                                                    | Production data, the after-release budget, and the span cross-check in Part 2.2 |
| **Reassure test**    | A `*.perf-test.tsx` for the feature's main component that covers an account switch and a network switch. See [reassure](./reassure.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Part 2.1                                                                        |
| **Performance spec** | A spec under `tests/performance/`, tagged `@Performance` and an area tag, with a `TimerHelper` timer for opening the main screen and one for the main action. It needs `testID`s on the element that starts each timer and on the one that shows the data has loaded, and page objects under `tests/page-objects/`. A new area also needs its tag in `tests/tags.performance.js`, an entry in `PERFORMANCE_AREA_LABELS` (`.github/scripts/qa-automation/e2e-ci-orchestration/run-compute-e2e-platform-flags.mjs`), and the label on GitHub. Performance specs read real remote flags (`rc` by default), so the feature's flag must be on there. See [`tests/performance/README.md`](../../tests/performance/README.md) | Part 2.1                                                                        |

Suggested, not graded:

- A request-count check in CI. The E2E mock server (`tests/api-mocking/MockServerE2E.ts`) sees every request in E2E runs. Counting them per flow needs a small extension.
- A Sentry budget for the spans after release. See [After release](#after-release).

## Part 2: Measurements

### 2.1 From what already exists

1. **Reassure.** Run `yarn test:reassure:baseline` on `main`, then
   `yarn test:reassure:branch` on the branch. Read `.reassure/output.json`, not
   the exit code: the command only fails on slower durations (`significant`),
   not on render counts. When the feature is already merged, check render
   issues only.

   | Tests                                         | Pass when                                                                                                               | Basis                                 |
   | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
   | The feature's new tests (`added`)             | `issues.initialUpdateCount` is 0 and `issues.redundantUpdates` is empty                                                 | Published practice (Reassure)         |
   | Existing tests of screens the feature changes | No `countChanged` entry with `countDiff` above 0, nothing in `significant`, and no more render issues than the baseline | Published practice; zero is judgement |

2. **CI performance run.** Add the area's `run-performance-<area>-tests` label
   to the pull request. The run on TestMu times the specs on a release-type
   build, through Appium, so its numbers include test overhead and are not
   comparable with the targets in Part 2.2.

   | Steps            | Pass when                                                                                                                                                                                        | Basis     |
   | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------- |
   | Existing screens | Every quality gate passes, and no step is more than 10% slower than its median over the last four scheduled runs on `main` (`Run Performance E2E Tests Manually`, `aggregated-reports` artifact) | Judgement |
   | New screens      | Every quality gate passes. Set the threshold at the median of 5 branch runs, plus the CI margin (`THRESHOLD_MARGIN_PERCENT`, 15%)                                                                | Judgement |

3. **Production data.** Only for a feature that some users already have. Read
   the feature's spans in Sentry by device class, at P75 and P90, and compare
   them with the targets and with the previous release.

### 2.2 On a release build

Required for every feature, even one without a screen of its own. Without it,
the verdict is **Not ready**.

The baseline is the same build with the feature's flag off. That way only the
feature changes between runs, and nothing needs a second build.

#### Get the build

- **The feature is merged behind its flag:** install last night's `exp` build.
  Download it from the Runway link in the nightly Slack message, or take the
  `android-apk-main-exp` artifact from the `Nightly Build` workflow run. Take
  `android-sourcemaps-main-exp` from the same run, to read profiles. The
  commit the build came from is in the run's `nightly-build-metadata`
  artifact, kept for 7 days.
- **The feature is not merged:** run the `Build Mobile App` workflow with
  `source_branch` set to your branch, `build_name` `main-exp`, and `platform`
  `android`. Download `android-apk-main-exp` and `android-sourcemaps-main-exp`.
  The commit is the `built_commit_sha` printed by the run's **Emit build
  metadata** job.
- **The feature has no flag:** build twice with `Build Mobile App`
  (`main-exp`): once from the commit before the feature merged, and once from
  a commit with it. Measure the older build first, then install the newer one
  over it with `adb install -r`. Never go back: a migration in the newer build
  can leave state the older one cannot read.

`exp` builds are release builds. They include **Settings → Feature flag
override** and the release profiler, and they send every trace to Sentry, where
production sends 3%.

`adb install -r` cannot put a lower version code over a higher one.
`Build Mobile App` builds have version code 4532, and nightlies have higher
ones. To go from a nightly to a branch build, uninstall the app first
(`adb uninstall io.metamask`) and set the wallet up again.

#### Set up the phone

1. Turn on Developer options and USB debugging, plug the phone in, and check
   that `adb devices` lists it.
2. Install the build: `adb install -r <apk>`.
3. Import a power-user wallet: about 30 accounts and 90 assets, from the
   internal **Power-user SRPs** page (ask the Mobile Platform team). Those seed
   phrases are test-only: never use them for real funds. When the feature grows
   along another axis, load that instead: markets for Perps, transactions for
   activity, notifications for notifications.
4. Turn on MetaMetrics: agree when onboarding asks, or later in **Settings →
   Security and privacy → Participate in MetaMetrics**. The app enables Sentry
   only with that consent, so without it every Sentry reading is
   **Not checked**.
5. Set **Settings → Security and privacy → Auto-lock** to **Never**, and turn
   on fingerprint unlock. The app locks on every restart, and each time it
   comes back from the background, and the agent asks you to unlock it.
6. Close other apps, turn battery saver off, and let a hot phone cool down.
7. Confirm or correct the agent's flow list, and tell it the phone is ready.

During the session, only touch the phone when the agent asks: to unlock, to
switch the flag if it cannot, to start and stop the profiler, or to switch
Basic functionality.

#### The flows

The agent works out what to measure, and you confirm it. It takes the flows
from these sources, in this order, and names the source of each:

1. **The planning spec or Jira ticket:** the screens, the main action, the
   critical screens, and the shared screens it names.
2. **The feature's own measurements:** each `trace()` span names a screen or
   action and where it starts. Each `TimerHelper` timer in the performance spec
   is a flow, and its page objects give the taps to reach it.
3. **The code:** the screens the feature registers (its `routes/` folder or
   `MainNavigator.tsx`), the calls and deeplinks that open them, the screens
   outside the feature that render its code, and the main button on its main
   screen.

| Kind            | What is measured                                                                                                  |
| --------------- | ----------------------------------------------------------------------------------------------------------------- |
| **Open**        | Opening each of the feature's screens, by taps from wallet home, the way a user gets there                        |
| **Action**      | The feature's main action. A money flow stops at the confirmation screen: nothing is ever submitted               |
| **Shared**      | Each screen outside the feature that renders its code, such as a section on wallet home, with the flag off and on |
| **Interaction** | A scroll of the feature's longest list, an account switch, and a network switch, on the feature's screens         |

A feature without a screen of its own is measured on its shared screens, and
through startup, the hidden screen, and the background. A flow you add that
the agent cannot script is **Not checked**. The report lists every flow, its
source, and whether it was measured.

#### What the agent measures

Runs, in this order:

- **Timed runs:** the open, shared, and action flows, 5 with the flag off and 5 with it on, alternating in pairs (off, on, on, off, off, on, on, off, off, on). Each run is screen-recorded.
- **Frame runs:** the scripted interaction (a scroll, an account switch, and a network switch), 5 each way, alternating the same way. They are not recorded, because recording loads the phone.
- **Counter checks:** memory loops, hidden screen, background, idle, and Basic functionality off, once with the flag off and once with it on. Basic functionality off stops remote flags from loading, so the flag is switched while it is on.
- **Bad-network runs:** each open flow offline, with no internet behind working Wi-Fi, and on a slow connection, with the flag on. Each screen is opened once with the network already broken, and once broken while it is open: some faults show only one way. Shared flows run both ways: the screen must work as well with the flag on as with it off.
- **Profiled runs:** 2 with the flag off and 2 with it on, with the release profiler.
- **Visual pass:** each of the feature's screens in light and dark mode, at the default and the largest font size, with the flag on. The screenshots go in the report for design sign-off.
- **Cold starts:** 10 with the flag off and 10 with it on, last, because they need no unlock.

The flag is switched in **Settings → Feature flag override**, and the app
restarts after every switch.

"Slower than flag off" means the flag-on median is more than 10% or 50 ms
slower, whichever is larger, and the runs separate: with 5 runs each, at most 2
of the 25 flag-off and flag-on pairs have flag on faster. That is the
Mann-Whitney U test at 5 runs each (published practice). The 10% and 50 ms are
judgement.

Counter checks run once each way, so "no more than flag off" has a
**tolerance**: it allows 10%, and ignores differences under 50 KB of traffic
or 100 ms of CPU time (judgement).

| Measure                                  | How                                                                                                                                                                                                                                 | Pass when                                                                                                                                                 | Basis                                                                         |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Screen open, the feature's own screens   | Screen recording, from the tap to the frame where the content is shown                                                                                                                                                              | Median 500 ms or less for a critical screen, 1 s or less for others                                                                                       | Published practice (Shopify, 500 ms); 1 s is judgement                        |
| Screen open, screens the feature changes | Same                                                                                                                                                                                                                                | Not slower than flag off                                                                                                                                  | Judgement                                                                     |
| Main action, first visible response      | Screen recording, from the tap to the first changed frame                                                                                                                                                                           | Median 100 ms or less                                                                                                                                     | Standard (Apple)                                                              |
| Main action, result shown                | Screen recording, from the tap to the result. Actions that wait on the network or a chain are reported only                                                                                                                         | Median 200 ms or less, and no run over 500 ms                                                                                                             | Standard, borrowed from the web (INP)                                         |
| Frames                                   | `dumpsys gfxinfo` over the frame runs                                                                                                                                                                                               | Zero frozen frames (over 700 ms) on the feature's screens. Janky frames 5% or less, and no more than with the flag off                                    | Standard (700 ms); 5% is judgement                                            |
| JS stalls                                | Release profiler: the longest stretch the JS thread stays busy                                                                                                                                                                      | On the feature's screens, none of 100 ms or more. On shared interactions, the longest is no longer than with the flag off                                 | Vendor default (Sentry's stall definition)                                    |
| JS work                                  | Release profiler: JS CPU time for the flow, and the functions the feature added                                                                                                                                                     | Within noise of flag off on shared flows. The report names the feature's heaviest functions                                                               | Judgement                                                                     |
| Memory across loops                      | `dumpsys meminfo` (TOTAL PSS) after each of 5 loops of the feature's flow                                                                                                                                                           | Under 5% growth from loop 2 to loop 5, and back within 10% of the starting level after leaving the feature                                                | Judgement                                                                     |
| Memory in the background                 | Resident memory after 30 s in the background: `TOTAL RSS` from `dumpsys meminfo`, or `VmRSS` from `/proc/<pid>/status`                                                                                                              | Under 1.0 GB                                                                                                                                              | Standard (Google Play's line for 4 GB phones, enforced from 15 February 2027) |
| Requests to open a screen                | Sentry request spans in the screen's transaction, and bytes from `dumpsys netstats`                                                                                                                                                 | No duplicate, no chain of more than 2 before the content shows, no failed request. Count and bytes no more than flag off on shared screens                | Standard guidance (Google, batch and coalesce); numbers are judgement         |
| Polling on the screen                    | Bytes sampled every 5 s for 60 s on the screen                                                                                                                                                                                      | Bursts 15 s or more apart, unless the code gives a realtime reason                                                                                        | Standard guidance (Google, 15 s)                                              |
| Hidden screen                            | Navigate on from the feature, then 60 s of bytes and CPU                                                                                                                                                                            | No more traffic or CPU than flag off                                                                                                                      | Judgement                                                                     |
| Background                               | 60 s in the background: bytes, CPU, and `dumpsys batterystats` (wake locks, alarms, jobs, radio)                                                                                                                                    | No more than flag off, and no wake lock held by the app                                                                                                   | Standard (Google Play wake-lock vital)                                        |
| Idle                                     | On a settled wallet home with the screen on: bytes and CPU in the first minute after unlock, and over 10 minutes or more                                                                                                            | No more than flag off                                                                                                                                     | Judgement                                                                     |
| Basic functionality off                  | Turn it off, then open the feature with the flag on and with it off: the hosts in Sentry request spans, and bytes. Remote flags do not load while it is off, so switch the flag with it on                                          | No host that the flag-off run did not contact, other than the user's network RPC. Without Sentry, bytes no more than flag off                             | MetaMask privacy setting                                                      |
| Offline                                  | Airplane mode on, then open each of the feature's screens. Then airplane mode off, and wait. MetaMask covers every screen with its own offline screen, so this checks the app; the feature's own states show in the no-internet run | An offline or error state within 10 s, with cached data where the feature keeps any. Content returns within 10 s of reconnecting, without a restart       | Judgement                                                                     |
| No internet behind Wi-Fi                 | Block only the app's traffic (see Tools), then open each of the feature's screens. Also start the block with each screen already open                                                                                               | An error state with a retry within 10 s, and no request storm when the block lifts. Live values (prices, balances) update again within 10 s of it lifting | Judgement                                                                     |
| Slow connection                          | Shape the connection to 3G, then to a lossy, high-latency profile like a bad VPN, and open each of the feature's screens                                                                                                            | A skeleton at once, then the content or a slow-connection message within 10 s. Bytes no more than on a normal connection                                  | Judgement                                                                     |
| Cold start to the unlock screen          | 10 cold starts each way: screen recording from launch to the unlock screen, and `am start -W`. The fingerprint prompt records as black: the unlock screen is ready on the first frame that turns black and stays black              | Flag-on median no more than 2% slower than flag off. More than that needs owner sign-off                                                                  | Published practice (Mozilla, 2%)                                              |
| Errors                                   | `logcat` crash and event buffers, and new Sentry errors if available                                                                                                                                                                | No crash, ANR, or new error                                                                                                                               | —                                                                             |
| Span cross-check                         | Each span's duration in Sentry, against tap-to-content in the recording of the same run, matched by the phone's clock                                                                                                               | Within 100 ms, and the profile shows no work the screen needs after the span ends                                                                         | Judgement                                                                     |
| Visual pass                              | Screenshots of each feature screen in light and dark mode, at the default and the largest font size                                                                                                                                 | No clipped or overlapping text, readable contrast, no input hidden by the keyboard, nothing under the status bar or the home indicator                    | Judgement                                                                     |
| Bundle share                             | The build's sourcemap: bytes of source under the feature's paths against the whole, and any `export *` barrel the startup path imports. Barrel rules: `mms-performance`'s `bundle-barrel-exports.md`                                | Reported. No barrel that re-exports a whole package or feature folder on the startup path                                                                 | Judgement                                                                     |

A new host while Basic functionality is off is a **Fail**. Extra bytes without
Sentry data are a **Warn**: check the code for the request.

In the bad-network runs, a screen that stays blank or spins without end is a
**Fail**. A crash is a **Fail** as always. Any other miss is a **Warn**.

#### Tools for Part 2.2

| Reading                  | Tool                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Times                    | `adb shell settings put system pointer_location 1`, which marks scripted taps (`show_touches` only shows physical ones), then `adb shell screenrecord`. `ffmpeg` finds the tap frame, the first changed frame, and the frame matching the loaded screen                                                                                                                     |
| Frames                   | `adb shell dumpsys gfxinfo io.metamask reset`, the gesture, then `adb shell dumpsys gfxinfo io.metamask` (frozen frames from its histogram)                                                                                                                                                                                                                                 |
| JS stalls and JS work    | Shake → Start, shake again to hide the panel, run the flow, shake → Stop. `adb pull` the newest `sampling-profiler-trace*.cpuprofile` from `/sdcard/Download/` (skip a file of a few samples: Stop can save one). Function names are already in the file; for file and line, from the repo root, `yarn react-native-release-profiler --local <file> --sourcemap-path <map>` |
| Memory                   | `adb shell dumpsys meminfo io.metamask`, and `adb shell grep VmRSS /proc/<pid>/status`                                                                                                                                                                                                                                                                                      |
| Bytes                    | `adb shell dumpsys netstats --poll`, then `adb shell dumpsys netstats detail`, for the app's uid                                                                                                                                                                                                                                                                            |
| CPU                      | `utime` and `stime` from `adb shell cat /proc/<pid>/stat`, before and after                                                                                                                                                                                                                                                                                                 |
| Background activity      | `adb shell dumpsys battery unplug`, `adb shell dumpsys batterystats --reset`, wait, `adb shell dumpsys batterystats io.metamask`, then `adb shell dumpsys battery reset`                                                                                                                                                                                                    |
| Offline                  | `adb shell cmd connectivity airplane-mode enable`, then `disable`                                                                                                                                                                                                                                                                                                           |
| No internet behind Wi-Fi | Android 14 and later: `adb shell cmd connectivity set-chain3-enabled true`, then `adb shell cmd connectivity set-package-networking-enabled false io.metamask`. Undo with `set-package-networking-enabled true io.metamask` and `set-chain3-enabled false`. The phone stays on Wi-Fi while the app's requests fail, like a VPN or a captive portal that drops traffic       |
| Slow connection          | A shaped connection: Network Link Conditioner (Xcode's additional tools) on a Mac that shares its connection with the phone, or a router or hotspot that shapes traffic. Use its 3G profile, then Very Bad Network for a poor VPN. Without one, the slow-connection row is **Not checked**                                                                                  |
| Cold start               | `adb shell am force-stop io.metamask`, then `adb shell am start -W -n io.metamask/.MainActivity` while recording                                                                                                                                                                                                                                                            |
| Errors                   | `adb logcat -G 16M` before starting, then after each block `adb logcat -b crash -d`, and `am_crash` and `am_anr` in `adb logcat -b events -d`                                                                                                                                                                                                                               |
| Phone condition          | `adb shell dumpsys thermalservice` (Thermal Status 0 before each run)                                                                                                                                                                                                                                                                                                       |
| Requests and spans       | The Sentry connector, environment `main-exp`, filtered by phone model, release, and the phone's time at each run. MetaMetrics must be on in the test wallet                                                                                                                                                                                                                 |
| Why frames were janky    | Optional: a Perfetto trace (`adb shell perfetto`), read with `trace_processor`                                                                                                                                                                                                                                                                                              |

Release builds cannot be attached to by heap profilers, Android Studio's
profilers, or `simpleperf`, because they are not `profileable`. A proxy cannot
read their HTTPS traffic, because they do not trust user-installed
certificates. React Native DevTools and the Perf Monitor work only in debug
builds.

#### iPhone quick pass (optional)

About 20 minutes, after the Android session. The developer decides whether to
run it. The agent cannot drive an iPhone, so the developer taps, and the agent
reads Sentry (MetaMetrics must be on) and the screenshots the developer sends.

1. Install last night's `exp` build from TestFlight, with the flag on.
2. Open each of the feature's screens, and run the main action up to its
   confirmation screen. The agent reads time to display, slow and frozen
   frames, and JS stalls from Sentry, next to the Android numbers.
3. Screenshot each screen in light and dark mode, and at the largest Dynamic
   Type size. Look for iOS-only problems: safe areas, the keyboard covering an
   input, and glass on iOS 26 and later.
4. Turn on VoiceOver and reach the main action.
5. Run the slow-connection row with Settings → Developer → Network Link
   Conditioner: 3G, then Very Bad Network, and 100% Loss for no internet behind
   a working connection.

A crash, a screen that never loads, or a main action that cannot be reached is
a **Fail**. Anything else iOS-specific is a **Warn**. Skipped, the pass is
**Not checked** and does not change the verdict.

## After release

Add the feature's spans to a Sentry budget, the way Swaps does in
`.github/scripts/swaps/performance-budgets/`: P90 on mid-tier Android
(`device.class:medium`) over 14 days, with at least 400 samples, checked
daily. Compare real-user P75 and P90 per device class with the targets.

## Known gaps

- `yarn test:reassure:branch` ignores render-count changes. Read `.reassure/output.json` instead.
- The app does not call `reportFullyDrawn()`, so Android has no exact time for the unlock screen. Cold start comes from the screen recording.
- Release builds are not `profileable`, so there is no heap profiling on them.
- No CPU profiles reach Sentry, even though profiling is configured. The release profiler on the phone is the only profile source.
- Per-request detail on a release build comes only from Sentry.
- A proxy cannot fail one request at a time on a release build, because the build does not trust user certificates. The bad-network runs cut or slow all of the app's traffic instead.
- Measured latency (`useNetworkLatency()`) samples `fetch` only, not WebSocket or XHR traffic.
- `trace_processor` is not pinned in the repo, so Perfetto analysis is optional.
- `exp` builds can turn on code that production builds don't: `builds.yml` sets `MM_*` values for `main-exp` only (for example a second Perps provider). Readings on an `exp` build include that code, and the report says so.
- Leaving the app with the Back button from wallet home, then reopening it, leaves MetaMask on the fox screen until it is force-stopped. Scripts and testers leave the app with Home instead.

## Report template

Copy this into the release ticket or the feature's tracking issue. The agent
fills in the same template.

```markdown
# Release readiness: <feature>

- Commit: <sha>
- Scope: <paths>
- Build: <version (version code)> from <workflow run or nightly date>; built from <commit>; contains the feature: <yes or no, and how it was checked>
- Phone: <model>, Android <version>, <RAM> GB
- Targets: <planning spec or Jira key, or "defaults">
- Checked by: <person or agent> on <date>
- Verdict: Ready | Ready with warnings | Not ready
- Owner sign-off: <name>
- Design sign-off: <name, after the visual pass screenshots>

## Surface map

## Flows

| Flow | Kind | How to reach it | Critical | Source | Measured |
| ---- | ---- | --------------- | -------- | ------ | -------- |

## Part 1: Code audit

| Area | Item | Result | Evidence | Fix or follow-up |
| ---- | ---- | ------ | -------- | ---------------- |

### Measurements the feature must have

| Measurement | Result | Evidence | What to add or move |
| ----------- | ------ | -------- | ------------------- |

## Part 2: Measurements

### Existing data

| Source | Result | Evidence |
| ------ | ------ | -------- |

### On a release build

| Measure | Flag off (median) | Flag on (median) | Runs | Target (basis) | Result |
| ------- | ----------------- | ---------------- | ---- | -------------- | ------ |

### Bad network

| Screen | Offline | No internet behind Wi-Fi | Slow connection | Result |
| ------ | ------- | ------------------------ | --------------- | ------ |

### Visual pass

| Screen | Light | Dark | Largest font | Result |
| ------ | ----- | ---- | ------------ | ------ |

### iPhone quick pass (optional)

<Run or skipped. When run: the screens and main action, Sentry times next to
Android, VoiceOver, the slow-connection row, and iOS-only findings.>

Session notes: repeated runs and why, masks used on recordings, cooling pauses,
and where the recordings and profiles are kept.

## Not checked

<every item that could not be checked, and why>

## Skills used and skipped

| Skill | Part | Applied or skipped (reason, install command) |
| ----- | ---- | -------------------------------------------- |
```
