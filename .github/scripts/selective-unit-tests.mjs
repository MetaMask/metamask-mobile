/**
 * Runs Jest unit tests for CI, using `--findRelatedTests` on pull requests and
 * merge queue (`merge_group`) runs when safe, and falling back to the full
 * unit-test suite otherwise.
 *
 * Full-suite fallback triggers:
 * - Non-PR / non-merge_group events (`push` to `main`, `workflow_dispatch`, etc.)
 * - More than MAX_SELECTIVE_FILES (500) changed files (avoids ARG_MAX / E2BIG)
 * - Any deleted or renamed snapshot, code file, or non-mocked asset under `app/`
 *   or `locales/` (excluding `*.test.*`, `*.spec.*`, and mocked `.svg`/`.png`/`.mp4`)
 * - Changes to Jest, Babel, TypeScript, Node, dependency, or shared test-harness files
 *   (`jest*.{js,ts,json}`, `babel*.{js,ts,json}`, `.babelrc`, `scripts/react-compiler.js`,
 *   `tsconfig*.json`, `coverage-thresholds.json`, `.nvmrc`, `package.json`, `yarn.lock`, `.yarn/patches/**`,
 *   `patches/**`, `app/util/test/**`, `app/util/testUtils/**`, `**\/__mocks__/**`)
 *
 * A failure to compute the diff (missing `HEAD^1` or `MERGE_GROUP_BASE_SHA`)
 * fails the shard instead of falling back to the full suite, so every shard
 * keeps the same test list.
 *
 * Coverage on selective PR runs:
 * - Scoped via `--collectCoverageFrom` to changed non-test JS/TS files under `app/`
 *   so SonarCloud's New Code Coverage gate stays accurate without instrumenting
 *   the entire repo. Uses `--coverage=false` when no `app/` source files changed
 *   or when `JEST_COVERAGE_FLAG=--coverage=false` (e.g. `merge_group`).
 *
 * Limitation: Jest's `--findRelatedTests` resolves static imports/requires only;
 * dynamic imports and string-path references are not detected.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

// Matches the unit-test roots and ignore patterns in package.json's `test:unit`
// script without passing positional globs, which would otherwise create a
// ~175-suite floor on small PRs when combined with `--findRelatedTests`.
export const UNIT_TEST_PATH_IGNORE_PATTERN = [
  '^(?!<rootDir>/(app|locales)/)(?!<rootDir>/(tests|scripts|\\.github|\\.yarn/plugins)/.*\\.test\\.ts$)',
  '.*/tests/smoke-appium/.*\\.spec\\.(ts|tsx|js)$',
  '.*/e2e/.*\\.spec\\.(ts|tsx|js)$',
  '.*\\.integration\\.test\\.(ts|tsx|js|jsx)$',
  '.*/tests/llm-workflow/.*\\.test\\.(ts|tsx|js)$',
  '.*\\.view(\\..*)?\\.test\\.(ts|tsx|js|jsx)$',
  '.*\\.property\\.test\\.(ts|tsx|js|jsx)$',
].join('|');

export const MAX_SELECTIVE_FILES = 500;

const CODE_FILE_EXTENSION_RE = /\.(?:[cm]?[jt]sx?|json)$/i;
const APP_OR_LOCALES_RE = /^(?:app|locales)\//;
const SNAPSHOT_RE = /(?:^|\/)__snapshots__\//;
const TEST_FILE_RE = /(?:^|\/).*\.(?:test|spec)\.[^/]+$/i;
// Replaced unconditionally by moduleNameMapper in jest.config.js even if deleted.
const MOCKED_ASSET_EXTENSION_RE = /\.(?:svg|png|mp4)$/i;
const APP_COVERAGE_SOURCE_RE = /^app\/.*\.(?:[jt]sx?)$/i;

const FULL_SUITE_TRIGGER_PATTERNS = [
  {
    label: 'jest config',
    pattern: /(?:^|\/)jest(?:\.[^/]+)?\.(?:[cm]?[jt]s|json)$/i,
  },
  {
    label: 'jest sharding scripts',
    pattern: /^scripts\/jest\//,
  },
  {
    label: 'babel config',
    pattern: /(?:^|\/)(?:\.?babel[^/]*\.(?:[cm]?[jt]s|json)|\.babelrc)$/i,
  },
  {
    label: 'react compiler babel config',
    pattern: /^scripts\/react-compiler\.(?:[cm]?js|ts)$/,
  },
  { label: 'tsconfig', pattern: /(?:^|\/)tsconfig[^/]*\.json$/i },
  { label: 'coverage-thresholds.json', pattern: /^coverage-thresholds\.json$/ },
  { label: '.nvmrc', pattern: /^\.nvmrc$/ },
  { label: 'package.json', pattern: /(?:^|\/)package\.json$/ },
  { label: 'yarn.lock', pattern: /^yarn\.lock$/ },
  { label: '.yarn/patches', pattern: /^\.yarn\/patches\// },
  { label: 'patches', pattern: /^patches\// },
  { label: 'app/util/test', pattern: /^app\/util\/test(?:Utils)?(?:\/|$)/ },
  { label: '__mocks__', pattern: /(?:^|\/)__mocks__(?:\/|$)/ },
  // Changes here alter how Babel transforms the Jest suite, including the lazy-import policy.
  { label: 'scripts/babel', pattern: /^scripts\/babel\// },
];

const SELECTIVE_EVENTS = new Set(['pull_request', 'merge_group']);
const SETUP_FILE_PATH = 'app/util/test/testSetup.js';
const CONTRACT_TEST_TRIGGER_RE = /^(?:\.github\/workflows\/|tests\/smoke-appium\/)/;
const CONTRACT_TEST_ROOTS = ['tests', '.github', 'scripts'];
const CONTRACT_TEST_EXCLUDED_DIR_RE =
  /^(?:tests\/(?:integration|llm-workflow|smoke-appium)(?:\/|$))/;
const CONTRACT_TEST_EXCLUDED_FILE_RE =
  /\.(?:integration|view(?:\.[^.]+)?)\.test\.ts$/;
const MODULE_EXTENSIONS = [
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
];
const PLATFORM_SUFFIXES = ['.ios', '.android', '.native'];
const MOCKS_DIR_RE = /(?:^|\/)__mocks__(?:\/|$)/;
// Harness files are already full-suite triggers (still traversed so their
// transitive non-harness imports are discovered).
const SETUP_HARNESS_RE = /^app\/util\/test(?:Utils)?(?:\/|$)/;
// Relative specifiers a module loads when it is first evaluated: top-level
// import/export-from and require() statements (anchored to column 0). Lazy
// loads (jest.mock factories, automocks, jest.requireActual, requires inside
// functions) are excluded: a test pulls those in only when it requires the
// module, and --findRelatedTests already selects that test.
const RELATIVE_SPECIFIER_RES = [
  /^(?:import|export)\s+(?!type\b)(?:[^'"`;]+\s+from\s+)?['"](\.\.?\/[^'"]+)['"]/gm,
  /^(?:(?:(?:export\s+)?(?:const|let|var)\s+(?:\{[^;\n]+\}|[^;=\n]+?)|module\.exports)\s*=\s*)?require\s*\(\s*['"](\.\.?\/[^'"]+)['"]\s*\)/gm,
];

/**
 * Lists the repo-relative files that `app/util/test/testSetup.js` loads at
 * import time, directly or transitively. Every unit test evaluates this file as
 * `setupFilesAfterEnv`, but Jest's `--findRelatedTests` does not traverse it, so
 * a change to one of these files would otherwise run only the suites that
 * import it.
 *
 * Follows top-level relative `import`/`export ... from`/`require` edges from the
 * setup file, then from every file reached. Type-only imports are skipped, and
 * so are lazy loads (`jest.mock` factories, automocks, `jest.requireActual`):
 * those run only when a test requires the module, and `--findRelatedTests`
 * already selects that test. Node-style resolution applies, so a directory
 * specifier resolves to its `index` file. Non-relative (node_modules)
 * specifiers are skipped; changes there trigger the full suite through
 * `package.json`/`yarn.lock`.
 *
 * @param {string} [repoRoot] - Repository root directory.
 * @returns {string[]} Sorted repo-relative file paths.
 */
export function getSetupFileDependencyTriggers(repoRoot = process.cwd()) {
  const setupAbsPath = path.join(repoRoot, SETUP_FILE_PATH);
  if (!isFile(setupAbsPath)) {
    return [];
  }

  const visited = new Set([SETUP_FILE_PATH]);
  const dependencies = new Set();
  const queue = [setupAbsPath];

  const visitModule = (absPath) => {
    const relPath = toRepoRelativePath(repoRoot, absPath);
    if (!relPath || MOCKS_DIR_RE.test(relPath) || visited.has(relPath)) {
      return;
    }
    visited.add(relPath);
    queue.push(absPath);
    if (!SETUP_HARNESS_RE.test(relPath)) {
      dependencies.add(relPath);
    }
  };

  while (queue.length > 0) {
    const current = queue.shift();
    for (const specifier of extractRelativeSpecifiers(
      fs.readFileSync(current, 'utf8'),
    )) {
      const targetAbsPath = path.resolve(path.dirname(current), specifier);
      for (const resolved of resolveModuleFiles(targetAbsPath)) {
        visitModule(resolved);
      }
    }
  }

  return [...dependencies].sort();
}

/**
 * Checks whether a file path is one of the `testSetup.js` dependencies.
 *
 * @param {string} filePath - Repo-relative file path.
 * @param {string[]} setupDependencies - Output of getSetupFileDependencyTriggers.
 * @returns {boolean}
 */
export function matchesSetupFileDependency(filePath, setupDependencies) {
  return setupDependencies.includes(filePath);
}

function isFile(absPath) {
  try {
    return fs.statSync(absPath).isFile();
  } catch {
    return false;
  }
}

function toRepoRelativePath(repoRoot, absPath) {
  const relPath = path.relative(repoRoot, absPath).split(path.sep).join('/');
  return relPath.startsWith('..') ? null : relPath;
}

/**
 * Returns the relative module specifiers (`./x`, `../x`) a source file loads.
 *
 * @param {string} content - Source text.
 * @returns {Set<string>}
 */
function extractRelativeSpecifiers(content) {
  const specifiers = new Set();
  for (const re of RELATIVE_SPECIFIER_RES) {
    for (const match of content.matchAll(re)) {
      specifiers.add(match[1]);
    }
  }
  return specifiers;
}

/**
 * Resolves a module path (without extension) to matching file(s), mirroring
 * Node's extension and `index` lookup plus React Native platform suffixes.
 *
 * @param {string} targetAbsPath - Absolute path without extension.
 * @returns {string[]} Matching absolute file paths.
 */
function resolveModuleFiles(targetAbsPath) {
  const matches = [];
  for (const suffix of PLATFORM_SUFFIXES) {
    const candidates = [
      ...MODULE_EXTENSIONS.map((ext) => `${targetAbsPath}${suffix}${ext}`),
      ...MODULE_EXTENSIONS.map((ext) =>
        path.join(targetAbsPath, `index${suffix}${ext}`),
      ),
    ];
    const match = candidates.find(isFile);
    if (match) {
      matches.push(match);
    }
  }

  const exactCandidates = [
    targetAbsPath,
    ...MODULE_EXTENSIONS.map((ext) => `${targetAbsPath}${ext}`),
    ...MODULE_EXTENSIONS.map((ext) => path.join(targetAbsPath, `index${ext}`)),
  ];
  const exactMatch = exactCandidates.find(isFile);
  if (exactMatch && !matches.includes(exactMatch)) {
    matches.push(exactMatch);
  }

  return matches;
}

/**
 * Collects cheap non-`app/` unit/contract tests (`tests/**`, `.github/**`,
 * `scripts/**`) that may read workflow or E2E files from disk via `readFileSync`.
 *
 * @param {string} [repoRoot] - Repository root directory.
 * @returns {string[]} Repo-relative test file paths.
 */
export function collectNonAppContractTests(repoRoot = process.cwd()) {
  const results = [];

  const walk = (absDir) => {
    if (!fs.existsSync(absDir)) {
      return;
    }
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      const absPath = path.join(absDir, entry.name);
      const relPath = path.relative(repoRoot, absPath).split(path.sep).join('/');
      if (entry.isDirectory()) {
        if (!CONTRACT_TEST_EXCLUDED_DIR_RE.test(relPath)) {
          walk(absPath);
        }
      } else if (
        entry.isFile() &&
        relPath.endsWith('.test.ts') &&
        !CONTRACT_TEST_EXCLUDED_FILE_RE.test(relPath)
      ) {
        results.push(relPath);
      }
    }
  };

  for (const root of CONTRACT_TEST_ROOTS) {
    walk(path.join(repoRoot, root));
  }

  return results.sort();
}

/**
 * Parses `git diff --name-status -z` output into structured entries.
 *
 * @param {string} rawOutput - Raw NUL-delimited output from `git diff --name-status -z`.
 * @returns {Array<{ status: string, path: string, previousPath?: string }>}
 */
export function parseNameStatusOutput(rawOutput) {
  const tokens = rawOutput.split('\0').filter(Boolean);
  const entries = [];

  for (let i = 0; i < tokens.length; i += 1) {
    const status = tokens[i];
    if (status.startsWith('R') || status.startsWith('C')) {
      const previousPath = tokens[i + 1];
      const nextPath = tokens[i + 2];
      if (previousPath && nextPath) {
        entries.push({ status, path: nextPath, previousPath });
      }
      i += 2;
    } else {
      const filePath = tokens[i + 1];
      if (filePath) {
        entries.push({ status, path: filePath });
      }
      i += 1;
    }
  }

  return entries;
}

/**
 * Checks whether a single file path matches any full-suite trigger rule.
 *
 * @param {string} filePath - Repo-relative file path.
 * @returns {string | null} Trigger label if matched, otherwise null.
 */
export function matchFullSuiteTrigger(filePath) {
  for (const { label, pattern } of FULL_SUITE_TRIGGER_PATTERNS) {
    if (pattern.test(filePath)) {
      return label;
    }
  }
  return null;
}

/**
 * Returns true if deleting or renaming this path could silently break an
 * un-selected test importer (so it must trigger a full-suite run).
 *
 * @param {string} filePath - Repo-relative file path.
 * @returns {boolean}
 */
export function isDeleteOrRenameFullSuiteTrigger(filePath) {
  if (SNAPSHOT_RE.test(filePath)) {
    return true;
  }
  if (TEST_FILE_RE.test(filePath)) {
    return false;
  }
  if (MOCKED_ASSET_EXTENSION_RE.test(filePath)) {
    return false;
  }
  return (
    CODE_FILE_EXTENSION_RE.test(filePath) || APP_OR_LOCALES_RE.test(filePath)
  );
}

/**
 * Decides whether to run the full unit-test suite or selective `--findRelatedTests`.
 *
 * @param {object} options
 * @param {string} [options.eventName] - GitHub event name (`GITHUB_EVENT_NAME`).
 * @param {Array<{ status: string, path: string, previousPath?: string }>} options.diffEntries
 * @param {Array<{ prefix: string, exact: boolean }>} [options.setupDependencyTriggers]
 * @param {string[]} [options.contractTests]
 * @returns {{ mode: 'full' | 'selective', reason: string, changedFiles: string[] }}
 */
export function resolveUnitTestMode({
  eventName,
  diffEntries,
  setupDependencyTriggers = getSetupFileDependencyTriggers(),
  contractTests,
}) {
  if (!SELECTIVE_EVENTS.has(eventName)) {
    return {
      mode: 'full',
      reason: `non-PR/merge_group event (${eventName || 'unknown'})`,
      changedFiles: [],
    };
  }

  for (const entry of diffEntries) {
    if (
      entry.status.startsWith('D') &&
      isDeleteOrRenameFullSuiteTrigger(entry.path)
    ) {
      return {
        mode: 'full',
        reason: `deleted file (${entry.path})`,
        changedFiles: [],
      };
    }

    if (
      entry.status.startsWith('R') &&
      (isDeleteOrRenameFullSuiteTrigger(entry.path) ||
        (entry.previousPath &&
          isDeleteOrRenameFullSuiteTrigger(entry.previousPath)))
    ) {
      return {
        mode: 'full',
        reason: `renamed file (${entry.previousPath} -> ${entry.path})`,
        changedFiles: [],
      };
    }

    const trigger =
      matchFullSuiteTrigger(entry.path) ||
      (entry.previousPath ? matchFullSuiteTrigger(entry.previousPath) : null);
    if (trigger) {
      return {
        mode: 'full',
        reason: `full-suite trigger ${trigger} (${entry.path})`,
        changedFiles: [],
      };
    }

    if (
      matchesSetupFileDependency(entry.path, setupDependencyTriggers) ||
      (entry.previousPath &&
        matchesSetupFileDependency(entry.previousPath, setupDependencyTriggers))
    ) {
      return {
        mode: 'full',
        reason: `testSetup.js dependency (${entry.path})`,
        changedFiles: [],
      };
    }
  }

  const changedFiles = diffEntries
    .filter((entry) => !entry.status.startsWith('D'))
    .map((entry) => entry.path);

  if (changedFiles.length > MAX_SELECTIVE_FILES) {
    return {
      mode: 'full',
      reason: `changed file count (${changedFiles.length}) exceeds limit (${MAX_SELECTIVE_FILES})`,
      changedFiles: [],
    };
  }

  const hasContractTestTrigger = changedFiles.some((file) =>
    CONTRACT_TEST_TRIGGER_RE.test(file),
  );
  if (hasContractTestTrigger) {
    const extraTests = contractTests ?? collectNonAppContractTests();
    const merged = Array.from(new Set([...changedFiles, ...extraTests]));
    return {
      mode: 'selective',
      reason: `${eventName} with ${changedFiles.length} changed file(s) + ${extraTests.length} contract test(s)`,
      changedFiles: merged,
    };
  }

  return {
    mode: 'selective',
    reason: `${eventName} with ${changedFiles.length} changed file(s)`,
    changedFiles,
  };
}

/**
 * Returns the subset of changed files that should be instrumented for scoped
 * PR coverage (non-test JS/TS files under `app/`).
 *
 * @param {string[]} changedFiles
 * @returns {string[]}
 */
export function getScopedCoverageTargets(changedFiles) {
  return changedFiles.filter(
    (file) =>
      APP_COVERAGE_SOURCE_RE.test(file) && !TEST_FILE_RE.test(file),
  );
}

/**
 * Builds the yarn/jest argument vector for the resolved mode.
 *
 * @param {object} options
 * @param {'full' | 'selective'} options.mode
 * @param {string[]} options.changedFiles
 * @param {string} options.shard - Shard index (e.g. "1").
 * @param {string} options.totalShards - Total shards (e.g. "10").
 * @param {string} options.outputFile - Path for Jest JSON results output.
 * @param {boolean} options.isNamespaceRunner
 * @param {string} [options.coverageFlag] - Optional JEST_COVERAGE_FLAG (e.g. "--coverage=false").
 * @returns {string[]} Arguments to pass to `yarn`.
 */
export function buildJestArgs({
  mode,
  changedFiles,
  shard,
  totalShards,
  outputFile,
  isNamespaceRunner,
  coverageFlag = '',
}) {
  const sharedArgs = [
    `--shard=${shard}/${totalShards}`,
    ...(isNamespaceRunner ? ['--maxWorkers=33%'] : []),
    '--workerIdleMemoryLimit=2GB',
    '--forceExit',
    '--silent',
    '--json',
    `--outputFile=${outputFile}`,
  ];

  if (mode === 'full') {
    return [
      'test:unit',
      ...sharedArgs,
      '--coverageReporters=json',
      ...(coverageFlag ? [coverageFlag] : []),
    ];
  }

  const coverageDisabled = coverageFlag === '--coverage=false';
  const coverageTargets = coverageDisabled
    ? []
    : getScopedCoverageTargets(changedFiles);

  const coverageArgs =
    coverageTargets.length > 0
      ? [
          '--coverage=true',
          '--coverageReporters=json',
          ...coverageTargets.map((file) => `--collectCoverageFrom=${file}`),
        ]
      : ['--coverage=false'];

  return [
    'jest',
    `--testPathIgnorePatterns=${UNIT_TEST_PATH_IGNORE_PATTERN}`,
    '--passWithNoTests',
    ...coverageArgs,
    ...sharedArgs,
    ...(changedFiles.length > 0
      ? [
          '--findRelatedTests',
          // The "./" prefix keeps a path starting with "-" from being parsed as an option.
          ...changedFiles.map((file) => `./${file}`),
        ]
      : ['--testPathPattern=^$']),
  ];
}

function getDiffEntries(eventName) {
  let base = 'HEAD^1';
  if (eventName === 'merge_group') {
    base = process.env.MERGE_GROUP_BASE_SHA || '';
    if (!base) {
      throw new Error('MERGE_GROUP_BASE_SHA is not set');
    }
    execFileSync('git', ['fetch', '--no-tags', '--depth=1', 'origin', base], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    });
  }

  const raw = execFileSync(
    'git',
    ['diff', '--name-status', '-z', base, 'HEAD'],
    {
      encoding: 'utf8',
      maxBuffer: 1 << 28,
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  );
  return parseNameStatusOutput(raw);
}

function main() {
  const eventName = process.env.GITHUB_EVENT_NAME || '';
  const shard = process.env.SHARD || '1';
  const totalShards = process.env.TOTAL_SHARDS || '10';
  const outputFile =
    process.env.OUTPUT_FILE || `tests/results/unit-test-results-${shard}.json`;
  const modeFile = process.env.MODE_FILE || '';
  const isNamespaceRunner = process.env.RESOLVED_RUNNER_PROVIDER === 'namespace';
  const coverageFlag = process.env.JEST_COVERAGE_FLAG || '';

  let resolution;
  if (SELECTIVE_EVENTS.has(eventName)) {
    try {
      const diffEntries = getDiffEntries(eventName);
      resolution = resolveUnitTestMode({ eventName, diffEntries });
    } catch (error) {
      console.error(
        `[selective-unit-tests] Failed to compute git diff for ${eventName}; failing this shard so it does not run a different suite from the others: ${error.message}`,
      );
      process.exit(1);
    }
  } else {
    resolution = resolveUnitTestMode({ eventName, diffEntries: [] });
  }

  if (modeFile) {
    fs.mkdirSync(path.dirname(modeFile), { recursive: true });
    fs.writeFileSync(modeFile, `${resolution.mode}\n`);
  }

  console.log(
    `[selective-unit-tests] mode=${resolution.mode} reason="${resolution.reason}" shard=${shard}/${totalShards}`,
  );

  const yarnArgs = buildJestArgs({
    mode: resolution.mode,
    changedFiles: resolution.changedFiles,
    shard,
    totalShards,
    outputFile,
    isNamespaceRunner,
    coverageFlag,
  });

  const result = spawnSync('yarn', yarnArgs, {
    stdio: 'inherit',
    env: process.env,
  });

  if (result.error) {
    throw result.error;
  }
  process.exit(result.status ?? 1);
}

const isEntrypoint =
  typeof process.argv[1] === 'string' &&
  path.basename(process.argv[1]) === 'selective-unit-tests.mjs';

if (isEntrypoint) {
  main();
}
