# Swaps performance scenarios

## SWAPS-PERF-001 — Open Swaps and fetch a 1 ETH quote

Runs one non-transactional iOS Simulator scenario against the installed wallet:

1. Open Swaps from the unlocked Wallet on Ethereum.
2. Verify the source is native Ethereum Mainnet ETH, entered in ETH (not fiat), with an empty or zero amount.
3. Search the destination picker by the Ethereum USDC contract address and select the exact Ethereum USDC result.
4. Enter `1` ETH.
5. Wait until the first positive destination amount is visible.
6. Stop diagnostics at first quote visibility, take a screenshot, return to Wallet, then end the `mm` session and write the artifact.

The scenario uses the project-local `mm` CLI, real app state, and the real network. It preserves wallet data and always cleans up the `mm` session.

## Prerequisites

- A booted iOS Simulator with a development build of MetaMask in English (the runner uses the stock **All** button label).
- Mobile's built-in dev auto-unlock is configured for a disposable simulator wallet on Ethereum Mainnet.
- Metro is already running on port `8081` with the app attached.
- The client and companion from the official [idb 1.8.0 release](https://github.com/meta/idb/releases/tag/v1.8.0) pass `yarn mm:doctor`. The older `fb-idb` 1.1.7 client from PyPI rejects the `--command` flag used by `mm type`, so it cannot drive token search even if the wallet is already unlocked.

Before starting Metro, set `DEV_AUTO_UNLOCK_PASSWORD` in the Git-ignored `.js.env` to the password for the existing disposable simulator wallet, with `METAMASK_ENVIRONMENT=dev`. Use a dummy password only: Metro can inline the value into the dev bundle. If `.js.env` changes, restart Metro and relaunch the app so Mobile can unlock at startup.

Prepare the temporary dev-only probes before Metro starts watching the source tree:

```bash
yarn performance:swaps prepare
yarn performance:swaps status
```

Require status `prepared`, then start Metro separately:

```bash
yarn watch:clean
```

The prepare command prints every modified source path plus the generated diagnostics helper path. It prints the same complete list when instrumentation is already prepared.

In another terminal, establish the simulator, accessibility, and Hermes session:

```bash
yarn mm launch --metro-port 8081
```

This setup launch may refresh the app if it is not already healthily attached to Metro. Wait for Mobile to auto-unlock to the Wallet view on Ethereum before running the scenario. If it stays on Login, stop and check the dev auto-unlock setup before collecting any runs. The runner reuses the active session and waits for Wallet before installing diagnostics. It does not launch, refresh, or unlock the app itself.

The runner checks that the active `mm` session belongs to a booted iOS simulator before measuring. Every run must start from Wallet. Once a quote is visible, the runner freezes the measured window before taking the screenshot or leaving Swaps. It tries to restore Wallet and end the `mm` session even if diagnostics fail. The final artifact is written after `mm cleanup`, so a restoration or cleanup failure cannot be reported as a successful run.

Scenario 001 checks the source again after destination selection. A successful run must capture a Mainnet ETH → Mainnet USDC quote-stream request for exactly `1000000000000000000` wei, including response headers and the first quote received.

The repo-local `mms-swaps-render-network-performance-analysis` skill owns the full preflight, prepare, run, analyze, and cleanup workflow. The underlying commands are shown here for direct use.

Run the deterministic scenario in another terminal:

```bash
yarn performance:swaps run --scenario 001
```

If Metro is running on a different port, use the same port for both setup and the run. The runner rejects a port that does not match the active session:

```bash
yarn mm launch --metro-port 8082
yarn performance:swaps run --scenario 001 --metro-port 8082
```

Analyze the latest artifact:

```bash
yarn performance:swaps analyze --latest
```

The analyzer searches recursively across commit and scenario folders for `--latest` and always writes the Markdown report beside the JSON artifact using the same basename, replacing any existing sibling report. For example, `swaps-perf-001-example.json` produces `swaps-perf-001-example.md` in the same directory.

After collecting repeated runs for one scenario on one commit, compare every direct JSON artifact in that scenario folder:

```bash
yarn performance:swaps compare \
  test-reports/swaps-performance/<date>-<commit>/<scenario>
```

The command requires at least two successful runs and recommends at least three. It validates every direct JSON file with the current artifact schema, requires successful runs to have the same commit, scenario, platform, persisted preconditions, and ordered phase names, and sorts all runs by their persisted creation time. Failed runs appear in the report with their failure messages but do not contribute to performance ranges. Nested folders are not read.

Contract-address search adds a search request to the destination-selection phase. Don't mix these runs with runs that selected USDC by scrolling; the persisted `destinationSelection` precondition distinguishes them.

Successful runs also persist the source chain, native asset, denomination, and resolved quote experiment variants. Compare rejects mixed variants and does not mix older runs that lack these preconditions with new runs.

The command writes or replaces `comparison.md` in the supplied scenario folder. It reports minimum, median, maximum, and absolute range for phase durations, total measured phase time, render counts, request totals, failures, console errors, and per-phase request counts. It also groups sanitized network requests across runs and reports call-frequency ranges and duration distributions. Findings identify failures, missing probes, intermittent requests, requests over five seconds, and phase or render-count ranges greater than 20 percent of their medians. That variability threshold is diagnostic guidance, not a regression gate.

Until artifacts record a working-tree fingerprint, the comparison assumes every run used a clean working tree at the recorded commit.

Always remove the temporary probes, including after a failed run:

```bash
yarn performance:swaps cleanup
yarn performance:swaps status
```

The final status must report that instrumentation is not installed and all temporary probes and generated files are removed. Preparation and cleanup use exact `SWAPS_PERF_ANALYSIS` markers and refuse partial or ambiguous source changes.

## Output

Each run writes ignored JSON and Markdown artifacts under:

```text
test-reports/swaps-performance/
└── <date>-<commit>/
    └── <scenario>/
        ├── swaps-perf-001-<scenario>-<timestamp>.json
        ├── swaps-perf-001-<scenario>-<timestamp>.md
        └── comparison.md
```

For example, `2026-08-12-abc1234/open-swaps-fetch-one-eth-quote/` combines the UTC date from the artifact's `createdAt` value, its short Git commit hash, and its stable scenario slug. This keeps same-day runs for one revision grouped by scenario.

The artifact includes the scenario identity and description, driver wall-clock phase durations, sanitized network metadata, targeted render counts, and sanitized console warnings/errors. The Bridge quote stream is counted once, with separate timestamps for request start, response headers, and first quote. Adjacent phase intervals share no requests. URLs are reduced to host plus a normalized path; request bodies, response bodies, header values, query strings, wallet addresses, and API keys are not stored.

Artifacts use the current schema only while the tooling foundation is being established. The analyzer rejects artifacts missing the current scenario ID, name, or description rather than migrating older report shapes.

## Structure

- `scenarios/` owns scenario metadata, registration, and deterministic simulator steps.
- `capture/` owns exact source instrumentation, the generated render probe, and Hermes collection.
- `analysis/` owns artifact validation, metric summaries, findings, and Markdown formatting.
- `cli/` owns orchestration and user-facing commands.

These scenarios are intended for repeatable relative comparisons on the same host and simulator. Their driver wall-clock timings include `mm`/idb observation overhead and are not production quality gates. Collect multiple runs per revision before drawing performance conclusions.
