#!/usr/bin/env node
/**
 * Plans which Component View (CV) Jest test files run on a `pull_request`.
 * Changed files come from the PR merge-base. Any shared-infra match, deleted
 * source module, or selection error falls back to the full suite (`mode: full`).
 * Otherwise Jest's dependency graph (`--findRelatedTests`) picks the CV tests.
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const DEFAULT_SHARD_COUNT = 10;
export const DEFAULT_JEST_BIN = 'node_modules/jest/bin/jest.js';
export const DEFAULT_JEST_CONFIG = 'jest.config.view.js';
const BATCH_SIZE = 250;
const JEST_TIMEOUT_MS = 180_000;
const MAX_SHARDS_JSON_BYTES = 65_536;

const CV_TEST_FILE_PATTERN = /\.view(\..*)?\.test\.(ts|tsx|js|jsx)$/u;
const CODE_FILE_EXTENSION_RE = /\.(?:[cm]?[jt]sx?|json)$/iu;
const APP_OR_LOCALES_RE = /^(?:app|locales)\//u;
const SNAPSHOT_RE = /(?:^|\/)__snapshots__\//u;
const TEST_FILE_RE = /(?:^|\/).*\.(?:test|spec)\.[^/]+$/iu;
const MOCKED_ASSET_EXTENSION_RE = /\.(?:svg|png|mp4)$/iu;
const under = (...prefixes) => (file) =>
  prefixes.some((prefix) => file.startsWith(prefix));
const exactly = (...names) => (file) => names.includes(file);

/** Forward-slash repo-relative path. */
export function normalizeRelativePath(filePath) {
  return String(filePath || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\//u, '');
}

export function isCvTestFile(filePath) {
  return CV_TEST_FILE_PATTERN.test(normalizeRelativePath(filePath));
}

/** True when deleting/renaming this path could silently break an unselected CV test. */
export function isDeleteOrRenameFullSuiteTrigger(filePath) {
  const file = normalizeRelativePath(filePath);
  if (!file) {
    return false;
  }
  if (SNAPSHOT_RE.test(file)) {
    return true;
  }
  if (TEST_FILE_RE.test(file) || MOCKED_ASSET_EXTENSION_RE.test(file)) {
    return false;
  }
  return CODE_FILE_EXTENSION_RE.test(file) || APP_OR_LOCALES_RE.test(file);
}

/** Changes that must run the full CV suite: harness, Jest/build config, deps, CI, shared runtime. */
export const FULL_RUN_FALLBACK_RULES = [
  {
    name: 'cv-framework',
    reason: 'Component view test framework or shared harness changed',
    test: under('tests/component-view/'),
  },
  {
    name: 'jest-config',
    reason: 'Jest configuration or coverage thresholds changed',
    test: (file) =>
      /(?:^|\/)jest(?:\.[^/]+)?\.(?:[cm]?[jt]s|json)$/iu.test(file) ||
      file === 'coverage-thresholds.json',
  },
  {
    name: 'jest-setup-and-test-utils',
    reason: 'Shared Jest setup, test utilities, or mocks changed',
    test: (file) =>
      under('app/util/test/', 'app/util/testUtils/')(file) ||
      /(?:^|\/)__mocks__(?:\/|$)/u.test(file),
  },
  {
    name: 'build-and-transpile-config',
    reason: 'Babel, Metro, TypeScript, or Tailwind config changed',
    test: (file) =>
      /^(?:babel|metro|tailwind)\.config\.|^\.babelrc$|^tsconfig(\..+)?\.json$/u.test(
        file,
      ) ||
      under('scripts/babel/')(file) ||
      /^scripts\/react-compiler\.(?:[cm]?js|ts)$/u.test(file),
  },
  {
    name: 'dependencies-and-patches',
    reason: 'Package dependencies, patches, or runtime version changed',
    test: (file) =>
      /(?:^|\/)package\.json$/u.test(file) ||
      exactly('yarn.lock', '.nvmrc', '.yarnrc', '.yarnrc.yml')(file) ||
      under('.yarn/', 'patches/')(file),
  },
  {
    name: 'ci-workflow-and-selection',
    reason: 'CI workflow or CV selection script changed',
    test: (file) =>
      exactly(
        '.github/workflows/ci.yml',
        '.github/workflows/get-requirements.yml',
      )(file) ||
      under(
        '.github/actions/setup-ci-js-deps/',
        '.github/scripts/qa-automation/cv-selection/',
      )(file),
  },
  {
    name: 'shared-engine-store-and-cv-runtime',
    reason: 'Shared Engine, Redux store, or CV framework runtime module changed',
    test: (file) =>
      under(
        'app/core/Engine/',
        'app/store/',
        'app/util/theme/',
        'app/contexts/FeatureFlagOverrideContext',
        'app/contexts/ui-messenger',
        'app/contexts/route-messenger',
      )(file) ||
      exactly(
        'app/reducers/index.ts',
        'app/constants/data-services.ts',
        'app/constants/navigation/Routes.ts',
      )(file),
  },
];

export function findFullRunFallbackMatch(changedFiles) {
  for (const raw of changedFiles) {
    const file = normalizeRelativePath(raw);
    const rule = FULL_RUN_FALLBACK_RULES.find((candidate) =>
      candidate.test(file),
    );
    if (file && rule) {
      return { file, rule: { name: rule.name, reason: rule.reason } };
    }
  }
  return null;
}

/** Round-robin sorted files over 1-indexed shards. */
export function distributeFilesAcrossShards(
  files,
  shardCount = DEFAULT_SHARD_COUNT,
) {
  const count = Math.max(1, Math.floor(shardCount));
  const shards = {};
  for (let i = 1; i <= count; i += 1) {
    shards[String(i)] = [];
  }
  files.forEach((file, index) => {
    shards[String((index % count) + 1)].push(file);
  });
  const activeShardNumbers = Object.keys(shards)
    .filter((key) => shards[key].length > 0)
    .map(Number);
  return {
    shards,
    activeShardNumbers,
    activeShardsJson: JSON.stringify(activeShardNumbers),
  };
}

/** Keeps only CV test paths inside the repo from `jest --listTests` output. */
export function parseJestListTestsOutput(stdout, repoRoot) {
  const root = path.resolve(repoRoot);
  const found = new Set();
  for (const line of String(stdout || '').split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }
    const relative = normalizeRelativePath(
      path.relative(root, path.resolve(root, trimmed)),
    );
    if (relative && !relative.startsWith('..') && isCvTestFile(relative)) {
      found.add(relative);
    }
  }
  return [...found].sort();
}

function runGit(args, cwd) {
  const result = spawnSync('git', ['-c', 'core.quotepath=false', ...args], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(
      `git ${args.join(' ')} exited with code ${result.status}: ${(result.stderr || '').trim()}`,
    );
  }
  return (result.stdout || '').trim();
}

/** Parse NUL-delimited `git diff --no-renames --name-status -z` output. */
export function parseNameStatusOutput(rawOutput) {
  const tokens = String(rawOutput || '')
    .split('\0')
    .filter(Boolean);
  const changedFiles = [];
  const deletedFiles = [];
  for (let i = 0; i + 1 < tokens.length; i += 2) {
    const status = tokens[i];
    const file = normalizeRelativePath(tokens[i + 1]);
    if (file) {
      changedFiles.push(file);
      if (status.startsWith('D')) {
        deletedFiles.push(file);
      }
    }
  }
  return { changedFiles, deletedFiles };
}

/**
 * Changed and deleted paths between `baseRef` (or merge-base) and `headRef`.
 * Uses `HEAD^1..HEAD` directly on PR merge commits (no network fetch needed);
 * `--no-renames -z` reports renames as a delete + add and handles special chars.
 */
export function computeChangedFiles({ baseRef, headRef = 'HEAD', cwd }) {
  if (!baseRef) {
    throw new Error('baseRef is required to compute PR diff');
  }
  const diffBase =
    baseRef === 'HEAD^1'
      ? runGit(['rev-parse', '--verify', 'HEAD^1'], cwd)
      : runGit(['merge-base', baseRef, headRef], cwd);
  if (!diffBase) {
    throw new Error(`Empty diff base for ${baseRef}..${headRef}`);
  }
  const raw = runGit(
    [
      'diff',
      '--no-renames',
      '--name-status',
      '-z',
      '--diff-filter=ACMRD',
      diffBase,
      headRef,
    ],
    cwd,
  );
  return { mergeBase: diffBase, ...parseNameStatusOutput(raw) };
}

/** Jest dependency-graph query, batched to keep argv short. Throws on any failure. */
export function findRelatedCvTests({
  changedFiles,
  cwd,
  jestBinPath = DEFAULT_JEST_BIN,
  jestConfig = DEFAULT_JEST_CONFIG,
  nodePath = process.execPath,
}) {
  const root = path.resolve(cwd);
  const jestBin = path.resolve(root, jestBinPath);
  const selected = new Set();
  for (let i = 0; i < changedFiles.length; i += BATCH_SIZE) {
    const result = spawnSync(
      nodePath,
      [
        jestBin,
        '-c',
        jestConfig,
        '--no-watchman',
        '--listTests',
        '--findRelatedTests',
        ...changedFiles.slice(i, i + BATCH_SIZE),
      ],
      {
        cwd: root,
        encoding: 'utf8',
        timeout: JEST_TIMEOUT_MS,
        maxBuffer: 32 * 1024 * 1024,
        env: { ...process.env, TEST_OS: process.env.TEST_OS || 'ios' },
      },
    );
    if (result.error) {
      throw result.error;
    }
    if (result.status !== 0) {
      throw new Error(
        `Jest --findRelatedTests exited with code ${result.status}: ${(result.stderr || '').trim().slice(0, 500)}`,
      );
    }
    for (const file of parseJestListTestsOutput(result.stdout, root)) {
      selected.add(file);
    }
  }
  return [...selected].sort();
}

function allShardsJson(shardCount = DEFAULT_SHARD_COUNT) {
  const count = Math.max(1, Math.floor(shardCount));
  return JSON.stringify(Array.from({ length: count }, (_, i) => i + 1));
}

function fullRunResult(
  reason,
  changedFilesCount = 0,
  fallbackMatch = null,
  shardCount = DEFAULT_SHARD_COUNT,
) {
  return {
    mode: 'full',
    reason,
    changedFilesCount,
    selectedFiles: [],
    shards: {},
    activeShardsJson: allShardsJson(shardCount),
    fallbackMatch,
  };
}

/** Never throws: any failure returns `mode: 'full'`. */
export function selectComponentViewTests(options = {}) {
  const {
    eventName = 'pull_request',
    baseRef = '',
    headRef = 'HEAD',
    changedFiles: providedChangedFiles,
    deletedFiles: providedDeletedFiles,
    cwd = process.cwd(),
    shardCount = DEFAULT_SHARD_COUNT,
    jestBinPath = DEFAULT_JEST_BIN,
    jestConfig = DEFAULT_JEST_CONFIG,
    nodePath = process.execPath,
    maxShardsJsonBytes = MAX_SHARDS_JSON_BYTES,
    fileExists = (absPath) => fs.existsSync(absPath),
  } = options;

  const full = (reason, count = 0, match = null) =>
    fullRunResult(reason, count, match, shardCount);

  if (eventName !== 'pull_request') {
    return full(`Non-pull_request event (${eventName})`);
  }

  let changedFiles;
  let deletedFiles = providedDeletedFiles ?? [];
  try {
    if (Array.isArray(providedChangedFiles)) {
      changedFiles = providedChangedFiles.map(normalizeRelativePath).filter(Boolean);
    } else {
      ({ changedFiles, deletedFiles } = computeChangedFiles({
        baseRef,
        headRef,
        cwd,
      }));
    }
  } catch (error) {
    return full(`Failed to compute changed files: ${error.message}`);
  }

  if (changedFiles.length === 0) {
    return full('No changed files detected (failing safe to full run)');
  }

  const fallbackMatch = findFullRunFallbackMatch(changedFiles);
  if (fallbackMatch) {
    return full(
      `${fallbackMatch.rule.reason} (${fallbackMatch.file})`,
      changedFiles.length,
      fallbackMatch,
    );
  }

  const deletedSourceFile = deletedFiles
    .map(normalizeRelativePath)
    .find((file) => isDeleteOrRenameFullSuiteTrigger(file));
  if (deletedSourceFile) {
    return full(
      `Deleted or renamed module cannot be resolved by the dependency graph (${deletedSourceFile})`,
      changedFiles.length,
    );
  }

  const root = path.resolve(cwd);
  let relatedTests;
  try {
    relatedTests = findRelatedCvTests({
      changedFiles,
      cwd: root,
      jestBinPath,
      jestConfig,
      nodePath,
    });
  } catch (error) {
    return full(
      `Jest dependency-graph selection failed: ${error.message}`,
      changedFiles.length,
    );
  }

  const selectedSet = new Set(relatedTests);
  for (const file of changedFiles) {
    if (isCvTestFile(file) && fileExists(path.resolve(root, file))) {
      selectedSet.add(file);
    }
  }
  const selectedFiles = [...selectedSet].sort();
  const { shards, activeShardNumbers, activeShardsJson } =
    distributeFilesAcrossShards(selectedFiles, shardCount);
  const shardsBytes = Buffer.byteLength(JSON.stringify(shards), 'utf8');
  if (shardsBytes > maxShardsJsonBytes) {
    return fullRunResult(
      `Serialized shard assignment (${shardsBytes} bytes) exceeds ${maxShardsJsonBytes}-byte limit`,
      changedFiles.length,
      null,
      shardCount,
    );
  }

  return {
    mode: 'selective',
    reason:
      selectedFiles.length === 0
        ? `No CV test files affected by ${changedFiles.length} changed file(s)`
        : `Selected ${selectedFiles.length} CV test file(s) across ${activeShardNumbers.length}/${shardCount} shard(s)`,
    changedFilesCount: changedFiles.length,
    selectedFiles,
    shards,
    activeShardsJson:
      activeShardNumbers.length > 0
        ? activeShardsJson
        : allShardsJson(shardCount),
    fallbackMatch: null,
  };
}

/** Writes mode, reason, counts, and shard JSON to `GITHUB_OUTPUT`. */
export function writeGitHubOutputs(result, githubOutputPath) {
  if (!githubOutputPath) {
    return;
  }
  const shardsJson =
    result.mode === 'selective' ? JSON.stringify(result.shards) : '{}';
  const activeShardsJson =
    result.activeShardsJson || allShardsJson(DEFAULT_SHARD_COUNT);
  fs.appendFileSync(
    githubOutputPath,
    [
      `mode=${result.mode}`,
      `reason=${result.reason.replace(/[\r\n]+/gu, ' ')}`,
      `selected_count=${result.selectedFiles.length}`,
      `active_shards_json=${activeShardsJson}`,
      'shards_json<<CV_SELECTION_SHARDS_EOF',
      shardsJson,
      'CV_SELECTION_SHARDS_EOF',
      '',
    ].join('\n'),
    'utf8',
  );
}

/** Appends a Markdown summary to `GITHUB_STEP_SUMMARY`. */
export function writeStepSummary(result, summaryPath) {
  if (!summaryPath) {
    return;
  }
  const lines = [
    '### Component View Test Selection',
    '',
    `- **Mode:** \`${result.mode}\``,
    `- **Reason:** ${result.reason}`,
    `- **Changed files inspected:** ${result.changedFilesCount}`,
  ];
  if (result.mode === 'selective') {
    lines.push(`- **Selected CV test files:** ${result.selectedFiles.length}`);
  }
  fs.appendFileSync(summaryPath, `${lines.join('\n')}\n`, 'utf8');
}

function main() {
  const result = selectComponentViewTests({
    eventName: process.env.EVENT_NAME || 'pull_request',
    baseRef: process.env.BASE_REF || process.env.PR_BASE_SHA || 'HEAD^1',
    headRef: process.env.HEAD_REF || 'HEAD',
    shardCount: Number(process.env.SHARD_COUNT || DEFAULT_SHARD_COUNT),
    jestBinPath: process.env.JEST_BIN_PATH || DEFAULT_JEST_BIN,
    nodePath: process.env.JEST_NODE_PATH || process.execPath,
  });
  writeGitHubOutputs(result, process.env.GITHUB_OUTPUT || '');
  writeStepSummary(result, process.env.GITHUB_STEP_SUMMARY || '');
  process.stdout.write(
    `[cv-selection] mode=${result.mode} selected=${result.selectedFiles.length} reason=${result.reason}\n`,
  );
}

if (process.argv[1]?.endsWith('select-cv-tests.mjs')) {
  main();
}
