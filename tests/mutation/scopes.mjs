/**
 * Scopes for the StrykerJS mutation-testing skeleton (pilot: MMQA-2317).
 *
 * This file is the single place to define or extend mutation scopes. Each
 * scope selects the production files to mutate and the test layer that runs
 * the tests related to those files. Everything else (report paths, checkers,
 * timeout handling, ...) is shared and lives in `stryker.conf.mjs` at the
 * repo root, so adding a scope is a one-entry change below.
 *
 * The pilot covers the component-view and integration layers only. Unit
 * tests are deliberately out of scope: each layer preset points Stryker's
 * jest runner at that layer's Jest config (`jest.config.view.js` /
 * `jest.config.integration.js`), whose `testMatch` bounds which tests can
 * ever run for a scope, so a scope can never silently fall back to another
 * test layer.
 */

/**
 * Shared behavior per test layer. A scope picks one layer by id and inherits
 * its Jest config and local concurrency.
 *
 * - `component-view` renders full screens under `jest.config.view.js`; those
 *   suites need ~2 GB per Jest process, so the default concurrency stays low
 *   (2) for local machines.
 * - `integration` exercises real controllers through the
 *   `tests/integration/` harnesses; suites are lighter, so 4 workers fit a
 *   local machine.
 */
export const mutationLayers = {
  'component-view': {
    jestConfigFile: 'jest.config.view.js',
    concurrency: 2,
  },
  integration: {
    jestConfigFile: 'jest.config.integration.js',
    concurrency: 4,
  },
};

/**
 * Mutation scopes, keyed by the value passed to `--scope` / `STRYKER_SCOPE`.
 *
 * `mutate` holds Stryker globs for production files only — never test files.
 * Stryker runs the tests related to those files (see
 * `enableFindRelatedTests` in `stryker.conf.mjs`), so a scope with a single
 * mutated file exercises exactly the tests that cover it.
 */
export const mutationScopes = {
  'earn-input-view': {
    layer: 'component-view',
    description:
      'Earn Input View screen, covered by its component-view tests (EarnInputView.view.test.tsx)',
    mutate: ['app/components/UI/Earn/Views/EarnInputView/EarnInputView.tsx'],
  },
  'network-operations': {
    layer: 'integration',
    description:
      'NetworkDetailsView useNetworkOperations hook, covered by its integration test (real controllers over the networks-flow harness)',
    mutate: [
      'app/components/Views/NetworksManagement/NetworkDetailsView/hooks/useNetworkOperations.ts',
    ],
  },
};

/**
 * Resolve a scope id into the flat settings `stryker.conf.mjs` consumes.
 * Throws with the available scope ids when the scope does not exist.
 */
export function resolveMutationScope(scopeId) {
  const scope = mutationScopes[scopeId];
  if (!scope) {
    const available = Object.keys(mutationScopes).join(', ');
    throw new Error(
      `Unknown mutation scope "${scopeId}". Available scopes: ${available}`,
    );
  }
  const layer = mutationLayers[scope.layer];
  if (!layer) {
    throw new Error(
      `Scope "${scopeId}" references unknown layer "${scope.layer}".`,
    );
  }
  return {
    id: scopeId,
    description: scope.description,
    layer: scope.layer,
    ...layer,
    mutate: scope.mutate,
  };
}
