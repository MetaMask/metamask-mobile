# Mutation testing (StrykerJS)

Mutation testing measures how strong a test suite is by injecting small code
changes (mutants) into production files and checking whether the tests catch
them. This repo has a StrykerJS skeleton (pilot: MMQA-2317) that is common to
the whole app; scopes select which files get mutated per run.

The pilot covers two test layers only:

- **component-view** — runs `*.view.test.tsx` through `jest.config.view.js`
- **integration** — runs `*.integration.test.ts(x)` through
  `jest.config.integration.js`

Unit tests are deliberately out of the pilot: each layer preset points
Stryker's jest runner at that layer's Jest config, whose `testMatch` bounds
which tests can run, so a scope can never silently fall back to another layer.

## Running a scope

Mutation runs are **local-first**: mutant execution and report generation are
meant to run on your own machine. There is no CI wiring for this yet.

```bash
# List the available scopes
yarn test:mutation --list

# Run the component-view pilot scope (Earn Input View)
yarn test:mutation --scope earn-input-view

# Run the integration pilot scope (useNetworkOperations hook)
yarn test:mutation --scope network-operations

# Alternatively, select the scope through the environment
STRYKER_SCOPE=earn-input-view yarn test:mutation
```

The wrapper (`tests/mutation/run.mjs`) resolves and validates the scope, then
starts `stryker run`. Any other arguments are forwarded to Stryker, for
example `--dryRunOnly` to verify that the test setup runs without doing a full
mutation run.

Before spending time on a full run, sanity-check the configuration without
running any tests:

```bash
yarn test:mutation --check --scope earn-input-view
```

`--check` loads the Stryker config and the referenced Jest config, resolves
the mutate globs, prints the resolved settings (concurrency, report paths)
and fails if a mutate pattern matches no file.

Stryker only runs the tests related to the mutated files
(`enableFindRelatedTests`), so a scope with a single mutated file exercises
exactly the suites that cover it.

## Outputs

Per-scope artifacts are written under `reports/mutation/` (gitignored, local
runs only):

| Artifact         | Path                                        |
| ---------------- | ------------------------------------------- |
| JSON report      | `reports/mutation/<scope>.json`             |
| HTML report      | `reports/mutation/<scope>.html`             |
| Incremental file | `reports/mutation/<scope>.incremental.json` |
| Sandbox          | `.stryker-tmp/` (deleted after a run)       |

The incremental file makes follow-up runs of the same scope skip mutants that
already have a known result — keep re-running the same scope to benefit from
it.

## Adding a scope

Adding a scope is a one-entry change in `tests/mutation/scopes.mjs`:

```js
'my-new-scope': {
  layer: 'component-view', // or 'integration'
  description: 'What this scope mutates and which tests cover it',
  mutate: ['app/components/UI/SomeFeature/SomeFile.tsx'],
},
```

- `layer` picks a preset from `mutationLayers` in the same file, which holds
  the Jest config file and the local concurrency for the layer (component
  view: `jest.config.view.js`, concurrency 2; integration:
  `jest.config.integration.js`, concurrency 4). Add a new entry to
  `mutationLayers` only when a scope needs a different Jest config or
  concurrency than the existing presets.
- `mutate` lists Stryker globs for **production files only** — never test
  files.
- Report paths are derived from the scope id; nothing else is needed.

## Configuration map

| File                        | Responsibility                                                                                                                                                                            |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stryker.conf.mjs`          | Shared settings: jest runner, TypeScript checker, `perTest` coverage, `disableBail`, `ignoreStatic`, reporters, thresholds, `timeoutFactor`, incremental mode, concurrency from the scope |
| `tests/mutation/scopes.mjs` | The scopes map (mutate globs + layer) and the layer presets                                                                                                                               |
| `tests/mutation/run.mjs`    | Wrapper: scope validation, `--list`, `--check`, starts `stryker run`                                                                                                                      |

## Local tuning notes

- Component-view suites need roughly 2 GB per Jest process (see the notes in
  `jest.config.view.js`), which is why the component-view preset defaults to
  a concurrency of 2. Integration scopes run 4 workers in parallel.
- `disableBail: true` runs every covering test even after a kill so the
  report lists all killing tests — expect slower runs than bailed mode.
- The TypeScript checker type-checks each mutant before running it; on a repo
  this size the first check builds a large TypeScript program, which can be
  memory-heavy. If test-runner or checker workers get killed, lower
  `concurrency` in the layer preset before anything else.
- Mutants only executed while loading a module are ignored (`ignoreStatic`).
- Thresholds are advisory for the pilot (`break: 0`), so a low score does not
  fail the run while the baseline is being established.

## Reference

- [StrykerJS documentation](https://stryker-mutator.io/docs/stryker-js/introduction/)
- [Jest runner options](https://stryker-mutator.io/docs/stryker-js/jest-runner/)
