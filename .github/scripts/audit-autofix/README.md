# Audit autofix

Opens a tracking issue for each new production advisory on `main`, prepares a draft pull request that fixes the open ones, then repairs that PR when CI goes red. A person always reviews and merges. The selection, checks, PR text, repair planner and Slack replies come from [`MetaMask/github-tools`](https://github.com/MetaMask/github-tools) (`.github/scripts/audit-autofix`), shared with the extension; this folder holds what is specific to mobile.

## How it works

1. The `Dependency audit (advisory)` job of `ci.yml` runs `yarn audit:ci` (production, moderate and above). When it finds advisories on a `main` push or scheduled run, `dependency-audit-escalation.yml` runs `escalate.ts`: it opens one "Yarn Audit: new production advisories on main" issue for the advisories no open issue lists, assigns the owner from `.github/audit-owners.yml`, posts to that file's Slack channel (#npm-audit), records the post on the issue, and starts the autofix.
2. `audit-autofix.yml` runs a sandboxed agent (Claude Code through LiteLLM, `prompt.md`) that edits only `package.json`, `yarn.lock` and `.yarn/patches`. The github-tools scripts then check the result (path gate, patch guard, churn guard, allowScripts reconcile, dedupe, re-audit, a test of each added resolution); this folder adds `patch-package --error-on-fail` and `tooling-smoke.ts`. It pushes the `audit-autofix` branch, opens a draft PR titled `bump: fix audit advisories` (plus a `cp-x.y.z` token for every release branch newer than `stable`) and labels it `team-mobile-platform`. While that PR is open, later runs add a commit to it and rewrite its description for the whole PR.
3. `audit-repair.yml` runs after each `ci` run on `audit-autofix`. `repair-rules.json` maps the mobile job and step names to failure kinds. A first failure of test jobs is rerun once. Other failures get a deterministic repair (allowScripts, dedupe) or an agent repair (`repair-prompt.md`), at most 3 rounds. After an agent repair the workflow re-runs the failed lint, `lint:tsc`, `constraints`, `format:check` or `test:depcheck` job itself (`proof-commands.ts`) before it pushes. A comment on the PR shows the rounds and the outcome; it stops with `needs-human` when it cannot explain a failure.
4. The workflows reply in the Slack thread of the newest issue the PR covers: PR opened or updated, `ci` passing, or the loop stopped.

## Triggers

- The escalation starts a run when it opens a new tracking issue.
- A daily sweep at 08:00 UTC picks up issues that arrived while another autofix PR was open.
- Manual: run **Audit autofix** with `issues` (numbers, or `open`). Numbers fix only the advisories those issues name and skip the dead-pin and unused-patch cleanup. `dry-run` defaults to on and does everything except push and open the PR. **Dependency Audit Escalation** and **Audit repair** have a `dry-run` input too; a dry-run repair can plan any failed `ci` run.

## What the agent leaves alone

- Packages with a file in `patches/` (patch-package, applied to an exact version in every CI job) and packages that ship native code (pinned in `ios/Podfile.lock`). A fix that needs to move one is reported for a person.
- Major version jumps of a package the app ships. The audit is production only, so these are reported too.

## Files

| Path                                                              | Purpose                                                                             |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `.github/workflows/dependency-audit-escalation.yml`               | Tracking issue, Slack post, starts the autofix                                      |
| `.github/workflows/audit-autofix.yml`                             | Triage and fix job, then the publish job (push, PR, Slack reply)                    |
| `.github/workflows/audit-repair.yml`                              | Repair loop and the status comment                                                  |
| `yarn-audit.ts`, `advisories.ts`                                  | Runs `yarn audit:ci --json` and writes `.tmp/audit-current.json` for the github-tools scripts |
| `escalate.ts`                                                     | The escalation itself                                                               |
| `prompt.md`, `repair-prompt.md`                                   | Agent prompts for the fix and a repair                                              |
| `tooling-smoke.ts`                                                | Loads the ESLint and Jest configs and runs depcheck                                 |
| `repair-rules.json`, `repair-proof.ts`                            | Failure kinds of the mobile CI jobs, and the checks the repair re-runs itself       |

The scripts run with plain `node` (Node strips the types), so they import only Node built-ins and each other with `.ts` extensions.

## Secrets and variables

| Name                       | Used for                                                                    |
| -------------------------- | --------------------------------------------------------------------------- |
| `AI_ANALYZER_LITELLM_KEY`  | LiteLLM gateway for the agent                                               |
| `SLACK_BOT_TOKEN`          | The escalation's Slack post and the thread replies                         |
| `vars.TOKEN_EXCHANGE_URL`  | Token exchange for the GitHub App token that pushes                         |
| `vars.AUDIT_SLACK_GROUP`   | Optional Slack user group handle pinged when the repair loop stops          |

## Safety

The github-tools README describes the shared model: no job that runs the agent holds a write token, a separate job on a clean checkout re-checks the patch and pushes it, and the PR description is rewritten so only bot issues can be closed. On top of that, mobile:

- removes `.claude/settings.json` while the agent runs, on top of the action's disabled hooks, because its hook runs `node_modules/.bin` code outside the sandbox;
- deletes the home folders the sandbox lets the agent write (`~/.cache`, `~/.yarn`, `~/.npm`) before later steps run;
- checks the changed files, then deletes every ignored file (`node_modules`, `.yarn/cache`) before Yarn runs again, because every Yarn command loads `.yarn/plugins/plugin-tooling-insight.cjs`, which runs code from `node_modules`;
- takes the repair proof commands from the plan written before the agent runs.
