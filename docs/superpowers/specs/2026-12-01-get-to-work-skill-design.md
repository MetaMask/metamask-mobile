# `/get-to-work` Personal Skill

## Context

Small, clear changes should not require repeated planning-ceremony instructions.
MetaMask Mobile test updates should also be authorized when they are directly
relevant to the implementation.

## Design

Create a personal skill at `~/.cursor/skills/get-to-work/SKILL.md`.

When explicitly invoked:

- For small, clear, low-risk changes, proceed directly to implementation
  without a formal plan, spec, or step-by-step approval ceremony.
- For ambiguous, broad, security-sensitive, performance-sensitive, or
  contract-changing work, retain the normal planning and human approval gates.
- In MetaMask Mobile, use `/mms-mobile-testing` for test-layer selection.
- Update directly relevant unit and component-view tests without asking for
  separate permission.
- Mock API requests in tests and do not add Appium coverage unless the testing
  layer gate justifies it.
- Verify edits, remove unused imports, run appropriate checks, and report any
  remaining uncertainty.

The skill does not authorize unrelated cleanup, destructive actions, external
writes, commits, or deletion of debug logs.

## Verification

Check valid frontmatter, personal-skill path, concise instructions, explicit
scope boundaries, and MetaMask Mobile test guidance.
