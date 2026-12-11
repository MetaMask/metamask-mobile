# BUGBOT Rules

## Core Mission

Automated test quality enforcement and bug detection for MetaMask Mobile React Native codebase

## Comment Deduplication

- **ALWAYS** review your previous comments on the PR before posting
- **DO NOT** re-raise an issue if the user has already:
  - Resolved the comment
  - Added a thumbs-down reaction (👎)
- Treat resolved/rejected comments as acknowledged — move on

## Execution Protocol

### 1. Initial Setup - Unit Tests

- **ALWAYS** load and reference [unit testing guidelines](../docs/testing/unit-testing.md)
- Verify test file naming pattern: `*.test.{ts,tsx,js,jsx}`
- Check for proper Jest/React Native Testing Library imports

Use the rules in the [unit testing guidelines](../docs/testing/unit-testing.md) to enforce the test quality and bug detection.

### 2. E2E Tests

E2E rules live in `tests/.cursor/BUGBOT.md`, which loads only when a PR changes files under `tests/`.

### 3. Initial Setup - Component View Tests

- **ALWAYS** load and reference the [component view tests guide](../docs/testing/component-view-tests.md)
- Verify test file naming pattern: `**/*.view.test.{ts,tsx,js,jsx}`
- Check for proper use of presets and renderers from `tests/component-view/`

Use the [component view tests guide](../docs/testing/component-view-tests.md) to enforce the test quality and bug detection.
