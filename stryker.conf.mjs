/**
 * Shared StrykerJS configuration for mutation testing in metamask-mobile.
 *
 * This file holds every setting that is common to all scopes (test runner,
 * checkers, coverage analysis, reporters, thresholds, ...). Which production
 * files get mutated, and which Jest config (test layer) runs the related
 * tests, is chosen per run by a "scope": see `tests/mutation/scopes.mjs`.
 *
 * Stryker's CLI cannot receive custom flags, so the scope is passed through
 * the `STRYKER_SCOPE` environment variable. Run mutation testing through the
 * wrapper, which resolves and validates the scope first:
 *
 *   yarn test:mutation --scope earn-input-view
 *
 * See docs/testing/mutation-testing.md for details.
 */

import { resolveMutationScope } from './tests/mutation/scopes.mjs';

const scopeId = process.env.STRYKER_SCOPE;
if (!scopeId) {
  throw new Error(
    'No mutation scope selected. Set STRYKER_SCOPE or run a scope through the wrapper: `yarn test:mutation --scope <scope>` (list scopes with `yarn test:mutation --list`). See docs/testing/mutation-testing.md.',
  );
}
const scope = resolveMutationScope(scopeId);

const config = {
  testRunner: 'jest',
  jest: {
    // The scope's Jest config bounds the test layer: jest.config.view.js
    // only matches *.view.test.tsx, jest.config.integration.js only matches
    // *.integration.test.ts(x). Related-test selection then narrows the run
    // to the tests that cover the mutated files.
    configFile: scope.jestConfigFile,
    // Only run tests related to the mutated files, so a mutant is tested
    // against exactly the suites that can execute it.
    enableFindRelatedTests: true,
  },
  // Type-check every mutant before running it; invalid mutants are reported
  // as compile errors instead of wasting a test-runner run.
  checkers: ['typescript'],
  coverageAnalysis: 'perTest',
  // Keep running every covering test even after a kill, so the report lists
  // every killing test in `killedBy` (heavier, but the pilot needs the full
  // list).
  disableBail: true,
  // Skip mutants that only execute at module load time: testing them
  // requires reloading the whole environment for every mutant.
  ignoreStatic: true,
  mutate: scope.mutate,
  // Local-machine sizing. Component-view suites need ~2 GB per Jest process
  // (see jest.config.view.js), so their layer preset lowers this to 2.
  concurrency: scope.concurrency,
  // Mutants can be slower than the original code; allow double the measured
  // test time before declaring a timeout.
  timeoutFactor: 2,
  incremental: true,
  incrementalFile: `reports/mutation/${scope.id}.incremental.json`,
  reporters: ['html', 'json', 'clear-text'],
  htmlReporter: {
    fileName: `reports/mutation/${scope.id}.html`,
  },
  jsonReporter: {
    fileName: `reports/mutation/${scope.id}.json`,
  },
  // Pilot thresholds: nothing gates yet (break: 0), the numbers only color
  // the report while the baseline is being established.
  thresholds: {
    high: 80,
    low: 60,
    break: 0,
  },
  // Native project trees are never needed by Jest; skipping them keeps the
  // sandbox copy fast. `node_modules`, `.git`, `/reports` and `.stryker-tmp`
  // are always ignored by Stryker itself.
  ignorePatterns: ['ios/**', 'android/**'],
};

export default config;
