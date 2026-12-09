# AGENTS.md

This file provides guidance to AI coding agents (Claude, Cursor, Copilot, Windsurf, etc.) when working with code in this repository.

## Project Overview

MetaMask Mobile is a React Native mobile wallet providing access to Ethereum blockchain networks. The app is available for both iOS and Android platforms.

## Essential Commands

### Setup & Installation

```bash
# Expo development (recommended for JS-only development)
yarn setup:expo         # Setup for Expo development
yarn watch:clean        # Start Metro bundler

# Native development (required for native code changes)
yarn setup              # Full setup with native builds
yarn watch:clean        # Start Metro bundler
yarn start:ios          # Run iOS app
yarn start:android      # Run Android app
```

### Testing

```bash
# Unit tests
yarn test:unit                          # Run all unit tests
yarn jest <filename>                    # Run specific test file
yarn jest <filename> -t "<pattern>"     # Run specific test case

# E2E tests
yarn appium-smoke:ios                    # Run Appium smoke on iOS
yarn appium-smoke:android                # Run Appium smoke on Android
yarn build:ios:main:e2e                  # Build iOS main-e2e app (Appium)
yarn build:android:main:e2e              # Build Android main-e2e app (Appium)
```

### Code Quality

```bash
yarn lint              # Run ESLint
yarn lint:fix          # Auto-fix ESLint issues
yarn lint:tsc          # Run TypeScript type checking
yarn format            # Format code with Prettier
yarn format:check      # Check formatting
```

### Build Commands

```bash
yarn build:android:main:dev             # Build Android dev
yarn build:ios:main:dev                 # Build iOS dev
yarn build:android:main:prod            # Build Android production
yarn build:ios:main:prod                # Build iOS production
```

## Architecture

### Core Components

**Engine (`app/core/Engine/`)**: Central coordinator that manages all controllers. This is the heart of the application where blockchain interactions, wallet management, and state coordination happen. Controllers are based on MetaMask's controller architecture pattern.

**Redux Store (`app/store/`)**: Application state management using Redux with Redux Saga for side effects. Persistence handled by redux-persist with filesystem storage.

**Controllers**: MetaMask uses a controller-based architecture where each controller manages a specific domain:

- `KeyringController`: Manages accounts and signing
- `NetworkController`: Manages blockchain network connections
- `TransactionController`: Handles transaction lifecycle
- `AssetsController`: Manages tokens and NFTs
- `PermissionController`: Manages dApp permissions
- `AccountsController`: Manages user accounts
- And 60+ other specialized controllers

**BackgroundBridge (`app/core/BackgroundBridge/`)**: Communication layer between the app and dApps using a bridge pattern similar to browser extensions.

### Directory Structure

```
app/
├── actions/              # Redux action creators
├── component-library/    # Design system components (use FIRST)
├── components/           # Feature-specific components (use SECOND)
├── constants/            # App-wide constants
├── core/                 # Core services (Engine, Analytics, etc.)
├── reducers/             # Redux reducers
├── selectors/            # Redux selectors (use reselect)
├── util/                 # Utility functions
├── hooks/                # Custom React hooks
├── platform/             # Typed APIs that hide native platform differences
└── styles/               # Global styles

tests/smoke-appium        # Appium Smoke E2E tests
tests/helpers             # Shared E2E helpers
docs/                     # Documentation
scripts/                  # Build and automation scripts
```

## Development Guidelines

For any test work, start with the `mms-mobile-testing` skill. It picks the layer and the references below. Running it is how a change gets a `## Test layer placement` section.

The `mms-*` skill set is installed by `yarn install` (base skills for Cursor / Codex / Claude harnesses), and `yarn skills` adds every domain. The guides below are references the skill opens after it picks a layer:

| Guide                                                                                                        | Scope                                                                        |
| ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| [`docs/testing/unit-testing.md`](docs/testing/unit-testing.md)                                               | `*.test.*` files — test patterns, mocking, AAA                               |
| [`docs/testing/e2e-testing.md`](docs/testing/e2e-testing.md)                                                 | Appium smoke — Page Objects, gestures                                        |
| [`tests/docs/appium-smoke-testing.md`](tests/docs/appium-smoke-testing.md)                                   | Appium smoke — main-e2e builds, `yarn appium-smoke:*`                        |
| [`docs/testing/component-view-tests.md`](docs/testing/component-view-tests.md)                               | `*.view.test.tsx` — framework, presets, renderers                            |
| [`docs/readme/version-gated-feature-flags.md`](docs/readme/version-gated-feature-flags.md)                   | Version-gated remote flags — `validatedVersionGatedFeatureFlag` in selectors |
| [`app/util/deviceCapability/README.md`](app/util/deviceCapability/README.md)                                 | Hardware + network tiers — apply the UX matrix when touching a screen        |
| [`docs/notifications/README.md`](docs/notifications/README.md)                                               | Notification activation, OS push permissions, and cross-flow contracts       |
| [Money MFA testing (Confluence)](https://consensyssoftware.atlassian.net/wiki/spaces/MFA/pages/402210652163) | Running or debugging the Money MFA flow                                      |

General coding, UI, deeplink-handler, and PR-creation guidance now lives in the centralized `mms-*` skill set (see `.agents/skills/mms-*`). The base skills arrive with `yarn install`; `yarn skills` adds the rest.

### Quick Reference

- **TypeScript**: All new code MUST be TypeScript, NO `any` type
- **Components**: Design system first → `component-library` second → custom last
- **Styling**: Use `useTailwind()` hook, `Box`/`Text` components, design tokens
- **Testing**: Mandatory for all code, AAA pattern, mock everything external
- **Rive animations**: Use the Nitro-based `@rive-app/react-native` API and follow [`app/animations/README.md`](app/animations/README.md)
- **Device capability**: Any screen you touch (new or existing) that uses animation, lists, polling, prefetch, realtime, heavy images, or blur must read `getHardwareTier()` + `useNetworkTier()`, never treat `null` as LOW/offline, never fold the two tiers (measured latency is the separate `useNetworkLatency()` signal), and apply the UX matrix in [`app/util/deviceCapability/README.md`](app/util/deviceCapability/README.md) — see the `mms-device-capability` skill
- **Version-gated feature flags**: Use `validatedVersionGatedFeatureFlag` from `app/util/remoteFeatureFlag` in selectors — see [`docs/readme/version-gated-feature-flags.md`](docs/readme/version-gated-feature-flags.md) and [`.cursor/rules/version-gated-feature-flags.mdc`](.cursor/rules/version-gated-feature-flags.mdc)
- **Slow screen open**: Heavy below-the-fold section janking a push transition? Gate it on the existing `useScreenTransitionComplete()` instead of writing a new deferral hook — see [`docs/performance/anti-patterns.md`](docs/performance/anti-patterns.md#deferring-a-heavy-section-until-the-push-transition-ends)
- **Notifications activation**: Any flow that reads notification/push state or enables notifications must follow [`docs/notifications/README.md`](docs/notifications/README.md) (use `useEnableNotifications` / `usePromptOsPushPermission`, never block MetaMask/in-app notifications on OS push denial, use `selectIsDevicePushRegistered` + `isPushPermissionGranted()`, never read `isPushEnabled` alone)
- **Commands**: ONLY use yarn (never npm/npx)

## Environment Setup

See detailed setup documentation:

- **Expo (recommended)**: [docs/readme/expo-environment.md](./docs/readme/expo-environment.md)
- **Native development**: [docs/readme/environment.md](./docs/readme/environment.md)
- **Infura & Firebase**: [README.md](./README.md#getting-started)

**Required Tools**: Node.js ^24.22.1 • Yarn ^4.14.1 • Watchman

### AI Tooling — Developer Usage Collection

See [`@metamask/tooling-insight`](https://github.com/MetaMask/tooling-insight#readme).

## Key Patterns

### State Management

- Use Redux for global state
- Use Redux Saga for side effects
- Use reselect for selectors with memoization
- Redux store is persisted to filesystem

### Navigation

- React Navigation v5
- Stack and Bottom Tab navigators
- Navigation service in `app/core/NavigationService/`

### MetaMask Controllers

- Controllers follow MetaMask's BaseController pattern
- Events and state changes flow through messenger system
- Engine coordinates all controller interactions
- Controllers are composable via ComposableController

## Build Types

The app supports multiple build types:

- `main`: Production MetaMask
- `flask`: Development/experimental features

Use environment variable `METAMASK_BUILD_TYPE` to switch.

## Security

- All sensitive data encrypted via SecureKeychain
- Vault encryption for keyring storage
- Hardware wallet support (Ledger, Keystone)
- Never log sensitive information
- Follow OWASP security guidelines

## Development Workflow

If the user asks to implement a ticket directly from Jira:

1. Get the details directly from the link
2. Start a simulator (ask which platform: iOS or Android)
3. Run setup: `yarn setup` → `yarn watch:clean` → `yarn start:{ios|android}`
4. Implement the ticket as prompted
5. Use screenshots for feedback if needed

### Committing and Pushing

Git hooks (Husky) are opt-in, so the pre-commit hook may not be installed in your clone, worktree, or sandbox. Do not rely on it. Run the same checks yourself:

1. **Before every commit**: stage your changes, run `yarn lint-staged`, then re-stage anything it modified (`git add -u`) before committing. `lint-staged` only sees staged files, so running it after the commit checks nothing.
2. **Before the first push on a branch**: lint every changed file against the base branch, to catch commits that skipped the commit-time check:

   ```bash
   FILES=$(git diff --name-only --diff-filter=d origin/main...HEAD -- '*.js' '*.jsx' '*.ts' '*.tsx')
   if [ -n "$FILES" ]; then
     yarn prettier --check $FILES && yarn oxlint $FILES && yarn eslint $FILES
   fi
   ```

   Fix any failures yourself (`prettier --write`, `eslint --fix`) and commit the fixes.

3. **Don't skip the checks by default.** If a check fails, fix the cause first. Bypassing (`git commit --no-verify` / `-n`, `HUSKY=0`) is allowed when the user asks for it, or when the checks cannot run for an environmental reason (missing `node_modules`, out of memory) and cannot be fixed. Never bypass just to get past lint errors. When you do bypass, say so in your reply and give the reason, so the user knows the commit was not verified locally.
4. **Do not change git config.** Do not run `yarn git:hooks:install` or set `core.hooksPath` unless the user asks.

## Documentation References

| Documentation             | Path                                         |
| ------------------------- | -------------------------------------------- |
| Architecture              | `/docs/readme/architecture.md`               |
| Animations                | `/docs/readme/animations.md`                 |
| Environment Setup         | `/docs/readme/environment.md`                |
| E2E Testing               | `/docs/readme/e2e-testing.md`                |
| Debugging                 | `/docs/readme/debugging.md`                  |
| Notifications             | `/docs/notifications/README.md`              |
| Performance               | `/docs/performance/`                         |
| Troubleshooting           | `/docs/readme/troubleshooting.md`            |
| MetaMask Contributor Docs | https://github.com/MetaMask/contributor-docs |
| E2E CI Decision Tree      | `.github/guidelines/E2E_DECISION_TREE.md`    |

## Test Guidelines

Three test types coexist in this repo:

- **Unit tests** (`*.test.tsx`)
- **Component view tests** (`*.view.test.tsx`)
- **E2E tests** (`tests/smoke-appium/`)

For any test work, start with the `mms-mobile-testing` skill. It picks the layer and the references, and `tests/AGENTS.md` is the in-repo index for each type.

## A/B Testing Agent Standard

For A/B test implementation or review tasks, use the canonical standard:

- `docs/ab-testing.md` (`Agent Execution Standard (SSOT)`)

Codex skill entrypoint:

- `.agents/skills/ab-testing-implementation/SKILL.md` (`$ab-testing-implementation`)

Harness entrypoints:

- Claude: `.claude/commands/create-ab-test.md` (`/create-ab-test`)
- Cursor: `.cursor/commands/create-ab-test.md` (`/create-ab-test`) shim to Claude command
- Windsurf and other harnesses: start prompts with `Follow docs/ab-testing.md section "Agent Execution Standard (SSOT)".`

Compliance check command:

```bash
bash scripts/check-ab-testing-compliance.sh --staged
```

If no files are staged, the checker automatically falls back to changed working-tree files.
