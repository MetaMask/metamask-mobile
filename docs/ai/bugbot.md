# Cursor Bugbot in MetaMask Mobile

How Cursor Bugbot loads review rules in this repository, where the rules live, and how to add or update them without overflowing Bugbot's context budget or drifting from the docs and skills.

## How Bugbot loads rules

On every PR review, Bugbot assembles its prompt in this order:

1. **Team rules** (configured in the Cursor dashboard)
2. **Root `.cursor/BUGBOT.md`** (loaded on every PR)
3. **Nested `.cursor/BUGBOT.md` files** (walked upward from each changed file in the PR)
4. **Linked `.md` files** (followed transitively from any loaded `BUGBOT.md`, each loaded once)
5. **Learned rules** (repo-specific rules Bugbot has learned from past PR feedback)

### Hard limits

- **30,000 characters per rule file.** Any single file over 30,000 chars is silently truncated at 30,000.
- **100,000 characters total across all rules.** Once the budget is full, remaining linked docs and learned rules are silently dropped.

Because Bugbot follows Markdown links transitively, linking a full human guide (such as `docs/testing/unit-testing.md`) from the root `.cursor/BUGBOT.md` pulls in every doc that guide links to on every PR. Before the rules were condensed and scoped, every PR loaded ~96,000 characters of testing docs, truncating the component-view guide in half, dropping 9 linked docs, and starving learned rules down to 1 per PR.

**Key rule:** Never link files under `docs/` from any `.cursor/BUGBOT.md` or `.cursor/bugbot/*.md` file. Links should point only from `docs/` → `.cursor/` (for human maintainers) or between `.cursor/BUGBOT.md` and `.cursor/bugbot/*.md`.

## Where the rules live

| Rule file                                 | Loaded when PR touches                                                     | Purpose                                                                                           | Source of truth                                                                                                                                                                                           |
| ----------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.cursor/BUGBOT.md`                       | Any file                                                                   | Unit test rules + map of scoped rule files                                                        | `docs/testing/unit-testing.md`, `docs/testing/unit-vs-component-view-overlap.md`, `docs/testing/e2e-testing.md` (test IDs), `MetaMask/skills`: `mobile-testing` (`references/unit.md`)                    |
| `tests/.cursor/BUGBOT.md`                 | `tests/**`                                                                 | Appium E2E and performance spec rules (excludes `tests/component-view/` and `tests/integration/`) | `docs/testing/e2e-testing.md`, `tests/docs/appium-smoke-testing.md`, `tests/AGENTS.md`, `tests/docs/README.md`, `tests/docs/MOCKING.md`, `MetaMask/skills`: `mobile-testing` (`references/appium-e2e.md`) |
| `.cursor/bugbot/component-view.md`        | `app/components/**`, `app/component-library/**`, `tests/component-view/**` | Component view test (`*.view.test.tsx`) rules                                                     | `docs/testing/component-view-tests.md`, `tests/component-view/AGENTS.md`, `docs/testing/unit-vs-component-view-overlap.md`                                                                                |
| `.cursor/bugbot/design-system-ui.md`      | `app/components/**`, `app/component-library/**`                            | Design system (MMDS), Tailwind, and UI review rules                                               | `MetaMask/skills`: `ui/ui-development` and `ui/component-scaffold` (Mobile overlays)                                                                                                                      |
| `app/components/.cursor/BUGBOT.md`        | `app/components/**`                                                        | Links `.cursor/bugbot/design-system-ui.md` and `.cursor/bugbot/component-view.md`                 | —                                                                                                                                                                                                         |
| `app/component-library/.cursor/BUGBOT.md` | `app/component-library/**`                                                 | Flags new components in legacy `app/component-library` + links the two shared rule files          | —                                                                                                                                                                                                         |
| `tests/component-view/.cursor/BUGBOT.md`  | `tests/component-view/**`                                                  | Mock allowlist + links `.cursor/bugbot/component-view.md`                                         | `tests/component-view/AGENTS.md`                                                                                                                                                                          |
| `locales/.cursor/BUGBOT.md`               | `locales/**`                                                               | Content guidelines review rules for `locales/languages/en.json`                                   | `MetaMask/skills`: `ui/content-guidelines` (base + Mobile overlay)                                                                                                                                        |

## Writing and updating rules

When adding a new rule or editing an existing one:

1. **Scope it to the smallest folder that needs it.** Put feature- or domain-specific rules in `<folder>/.cursor/BUGBOT.md` so unrelated PRs do not pay for them. If multiple folders need the same rules, put the rules in `.cursor/bugbot/<topic>.md` and link to it from each folder's `.cursor/BUGBOT.md` (Bugbot deduplicates shared links and loads each file once).
2. **Keep rule files condensed and link-free to `docs/`.** Write short, actionable review bullets—not tutorials or long examples. Keep each file well under 10,000 characters so the combined total on any PR stays far below the 100,000-character cap and leaves room for learned rules and future team rules.
3. **Do not duplicate static checks.** If TypeScript, ESLint, Oxlint, Prettier, or SonarCloud already catches an issue, leave it out of the rule files entirely. Listing lint rules for Bugbot to ignore spends budget without adding review value; the root `.cursor/BUGBOT.md` has one line telling Bugbot not to re-flag lint or type errors and to flag new `eslint-disable` or `oxlint-disable` comments that give no reason. Mention a lint rule only where a Bugbot rule would otherwise overlap it.
4. **Only include checks visible in a diff.** Avoid rules that require running the app, inspecting rendered contrast, or checking runtime focus order—Bugbot only sees the diff and repo files.
5. **Respect repo exemptions.** If ESLint or the codebase exempts a folder from a rule (for example, `**/snaps/**` and `**/Snaps/**` are exempt from `jest/no-restricted-matchers`), state the exemption in the Bugbot rule too.

## Keeping rules in sync

Condensed Bugbot rule files are **not** the source of truth—the testing guides in this repo and the skills in `MetaMask/skills` are.

- **In-repo testing guides:** Each of the 9 testing guides has a blockquote note under its title naming the condensed Bugbot file(s) to update in the same PR.
- **`MetaMask/skills` overlays:** The Mobile `ui-development` overlay in `MetaMask/skills` has a note pointing to `.cursor/bugbot/design-system-ui.md`, and the `mobile-testing` skill's `references/appium-e2e.md` has one pointing to `tests/.cursor/BUGBOT.md`. When changing those skills, open a paired PR here (or update the Bugbot file when bumping `@metamask/skills`).
- **Adding a new rule file:** Add it to the "Where the rules live" list in the root `.cursor/BUGBOT.md` and to the table in this document, and add a sync note to whatever guide or skill it was condensed from.

## Verifying rule changes

Comment `bugbot run verbose=true` on a PR that touches the target folder. Bugbot posts a rules table showing every file it loaded, its character count, whether anything was truncated or dropped, and how many learned rules loaded.

Check that:

- Only the expected folder rules loaded (for example, a core util PR does not load UI or E2E rules).
- No file hit the 30,000-character per-rule truncation limit.
- Total characters are well under 100,000 and no rules or learned rules were dropped.

**Note on re-running Bugbot on the same PR:** Bugbot's team "Duplicate Prevention" rule prevents it from re-posting findings it already raised in an earlier run on the same PR. If you want to test whether an updated rule still catches a violation, test on a fresh commit or a fresh draft PR.
