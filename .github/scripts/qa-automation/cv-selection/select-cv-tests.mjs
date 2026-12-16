#!/usr/bin/env node
/**
 * Selective Component View (CV) Jest test planner for `pull_request` CI.
 * Computes changed files vs PR merge-base, falls back to full suite on shared
 * CV/test/build/Engine/CI infra changes or any error, and otherwise queries
 * Jest's dependency graph (`--findRelatedTests --listTests`) with
 * `jest.config.view.js`. Changed existing CV test files are always included.
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const DEFAULT_SHARD_COUNT = 10;
export const DEFAULT_JEST_BIN = 'node_modules/jest/bin/jest.js';
export const DEFAULT_JEST_CONFIG = 'jest.config.view.js';
export const DEFAULT_BATCH_SIZE = 250;
export const DEFAULT_JEST_TIMEOUT_MS = 180_000;
export const MAX_SHARDS_JSON_BYTES = 65_536;

const CV_TEST_FILE_PATTERN = /\.view(\..*)?\.test\.(ts|tsx|js|jsx)$/u;

/** Normalize a file path to forward-slash repo-relative form. */
export function normalizeRelativePath(filePath) {
  return String(filePath || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\//u, '');
}

/** Return true when a path is a Component View Jest test file. */
export function isCvTestFile(filePath) {
  return CV_TEST_FILE_PATTERN.test(normalizeRelativePath(filePath));
}

/**
 * Paths whose modification triggers a full Component View test run because they
 * affect the CV harness, Jest setup/resolution, transpilation, dependencies, CI
 * orchestration, or global runtime modules imported by the CV framework.
 */
export const FULL_RUN_FALLBACK_RULES = [
  {
    name: 'cv-framework',
    reason: 'Component view test framework or shared harness changed',
    test: (file) => file.startsWith('tests/component-view/'),
  },
  {
    name: 'jest-config',
    reason: 'Jest configuration changed',
    test: (file) => /^jest\.config\./u.test(file),
  },
  {
    name: 'jest-setup-and-test-utils',
    reason: 'Shared Jest setup, test utilities, or mocks changed',
    test: (file) =>
      file.startsWith('app/util/test/') ||
      file.startsWith('app/util/testUtils/') ||
      file.startsWith('app/__mocks__/') ||
      file.startsWith('__mocks__/'),
  },
  {
    name: 'build-and-transpile-config',
    reason: 'Babel, Metro, TypeScript, or Tailwind config changed',
    test: (file) =>
      /^(babel|metro|tailwind)\.config\./u.test(file) ||
      /^tsconfig(\..+)?\.json$/u.test(file),
  },
  {
    name: 'dependencies-and-patches',
    reason: 'Package dependencies, patches, or runtime version changed',
    test: (file) =>
      file === 'package.json' ||
      file === 'yarn.lock' ||
      file === '.nvmrc' ||
      file === '.yarnrc' ||
      file === '.yarnrc.yml' ||
      file.startsWith('.yarn/') ||
      file.startsWith('patches/'),
  },
  {
    name: 'ci-workflow-and-selection',
    reason: 'CI workflow or CV selection script changed',
    test: (file) =>
      file === '.github/workflows/ci.yml' ||
      file === '.github/workflows/get-requirements.yml' ||
      file.startsWith('.github/actions/setup-ci-js-deps/') ||
      file.startsWith('.github/scripts/qa-automation/cv-selection/'),
  },
  {
    name: 'shared-engine-store-and-cv-runtime',
    reason: 'Shared Engine, Redux store, or CV framework runtime module changed',
    test: (file) =>
      file.startsWith('app/core/Engine/') ||
      file.startsWith('app/store/') ||
      file === 'app/reducers/index.ts' ||
      file === 'app/constants/data-services.ts' ||
      file === 'app/constants/navigation/Routes.ts' ||
      file.startsWith('app/util/theme/') ||
      file.startsWith('app/contexts/FeatureFlagOverrideContext') ||
      file.startsWith('app/contexts/ui-messenger') ||
      file.startsWith('app/contexts/route-messenger'),
  },
];

/** Find the first changed file matching a full-run fallback rule, or null. */
export function findFullRunFallbackMatch(changedFiles) {
  for (const rawFile of changedFiles) {
    const file = normalizeRelativePath(rawFile);
    if (!file) {
      continue;
    }
    for (const rule of FULL_RUN_FALLBACK_RULES) {
      if (rule.test(file)) {
        return { file, rule: { name: rule.name, reason: rule.reason } };
      }
    }
  }
  return null;
}

/** Distribute sorted test files round-robin across 1-indexed shards. */
export function distributeFilesAcrossShards(
  files,
  shardCount = DEFAULT_SHARD_COUNT,
) {
  const count = Math.max(1, Math.floor(shardCount));
  /** @type {Record<string, string[]>} */
  const shards = {};
  for (let i = 1; i <= count; i += 1) {
    shards[String(i)] = [];
  }
  for (let i = 0; i < files.length; i += 1) {
    shards[String((i % count) + 1)].push(files[i]);
  }
  const active = Object.keys(shards).filter((key) => shards[key].length > 0);
  return { shards, activeShards: active.length > 0 ? `,${active.join(',')},` : ',' };
}

/** Parse stdout from `jest --listTests` into sorted repo-relative CV test paths. */
export function parseJestListTestsOutput(stdout, repoRoot) {
  const resolvedRoot = path.resolve(repoRoot);
  const found = new Set();
  for (const rawLine of String(stdout || '').split(/\r?\n/u)) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      continue;
    }
    const absolutePath = path.isAbsolute(trimmed)
      ? path.resolve(trimmed)
      : path.resolve(resolvedRoot, trimmed);
    const relativePath = normalizeRelativePath(
      path.relative(resolvedRoot, absolutePath),
    );
    if (
      relativePath &&
      !relativePath.startsWith('..') &&
      isCvTestFile(relativePath)
    ) {
      found.add(relativePath);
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
    const stderr = (result.stderr || '').trim();
    throw new Error(
      `git ${args.join(' ')} exited with code ${result.status}${stderr ? `: ${stderr}` : ''}`,
    );
  }
  return (result.stdout || '').trim();
}

/** Compute changed files between the merge-base of `baseRef` and `headRef`. */
export function computeChangedFiles({
  baseRef,
  headRef = 'HEAD',
  cwd = process.cwd(),
}) {
  if (!baseRef) {
    throw new Error('baseRef is required to compute PR merge-base');
  }
  const mergeBase = runGit(['merge-base', baseRef, headRef], cwd);
  if (!mergeBase) {
    throw new Error(`Empty merge-base for ${baseRef}..${headRef}`);
  }
  const diffOutput = runGit(
    [
      'diff',
      '--no-renames',
      '--name-status',
      '--diff-filter=ACMRD',
      mergeBase,
      headRef,
    ],
    cwd,
  );
  const changedFiles = [];
  const deletedFiles = [];
  for (const line of diffOutput.split(/\r?\n/u)) {
    const [status, filePath] = line.split('\t');
    const normalized = normalizeRelativePath(filePath);
    if (!normalized) {
      continue;
    }
    changedFiles.push(normalized);
    if (status === 'D') {
      deletedFiles.push(normalized);
    }
  }
  return { mergeBase, changedFiles, deletedFiles };
}

/** Query Jest's dependency graph for CV tests related to `changedFiles`. */
export function findRelatedCvTests({
  changedFiles,
  cwd = process.cwd(),
  jestBinPath = DEFAULT_JEST_BIN,
  jestConfig = DEFAULT_JEST_CONFIG,
  nodePath = process.execPath,
  batchSize = DEFAULT_BATCH_SIZE,
  timeoutMs = DEFAULT_JEST_TIMEOUT_MS,
}) {
  const resolvedRoot = path.resolve(cwd);
  const resolvedJestBin = path.isAbsolute(jestBinPath)
    ? jestBinPath
    : path.resolve(resolvedRoot, jestBinPath);
  const selected = new Set();

  for (let i = 0; i < changedFiles.length; i += batchSize) {
    const batch = changedFiles.slice(i, i + batchSize);
    if (batch.length === 0) {
      continue;
    }
    const result = spawnSync(
      nodePath,
      [
        resolvedJestBin,
        '-c',
        jestConfig,
        '--no-watchman',
        '--listTests',
        '--findRelatedTests',
        ...batch,
      ],
      {
        cwd: resolvedRoot,
        encoding: 'utf8',
        timeout: timeoutMs,
        maxBuffer: 32 * 1024 * 1024,
        env: { ...process.env, TEST_OS: process.env.TEST_OS || 'ios' },
      },
    );
    if (result.error) {
      throw result.error;
    }
    if (result.status !== 0) {
      const stderr = (result.stderr || '').trim();
      throw new Error(
        `Jest --findRelatedTests exited with code ${result.status}${stderr ? `: ${stderr.slice(0, 500)}` : ''}`,
      );
    }
    for (const testFile of parseJestListTestsOutput(
      result.stdout,
      resolvedRoot,
    )) {
      selected.add(testFile);
    }
  }
  return [...selected].sort();
}

function fullRunResult(reason, extra = {}) {
  return {
    mode: 'full',
    reason,
    changedFilesCount: extra.changedFilesCount ?? 0,
    selectedFiles: [],
    shards: {},
    activeShards: ',',
    fallbackMatch: extra.fallbackMatch ?? null,
  };
}

/**
 * Select which Component View test files should run for the current event.
 * Never throws; any failure fails safe to `mode: 'full'`.
 */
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
    batchSize = DEFAULT_BATCH_SIZE,
    timeoutMs = DEFAULT_JEST_TIMEOUT_MS,
    maxShardsJsonBytes = MAX_SHARDS_JSON_BYTES,
    fileExists = (absPath) => fs.existsSync(absPath),
  } = options;

  if (eventName !== 'pull_request') {
    return fullRunResult(`Non-pull_request event (${eventName})`);
  }

  let changedFiles;
  let deletedFiles = providedDeletedFiles;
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
    return fullRunResult(
      `Failed to compute changed files: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  if (changedFiles.length === 0) {
    return fullRunResult('No changed files detected (failing safe to full run)');
  }

  const fallbackMatch = findFullRunFallbackMatch(changedFiles);
  if (fallbackMatch) {
    return fullRunResult(
      `${fallbackMatch.rule.reason} (${fallbackMatch.file})`,
      { changedFilesCount: changedFiles.length, fallbackMatch },
    );
  }

  const deletedSourceFile = (deletedFiles ?? [])
    .map(normalizeRelativePath)
    .find((file) => file && !isCvTestFile(file));
  if (deletedSourceFile) {
    return fullRunResult(
      `Deleted or renamed module cannot be resolved by the dependency graph (${deletedSourceFile})`,
      { changedFilesCount: changedFiles.length },
    );
  }

  const resolvedRoot = path.resolve(cwd);
  let relatedTests;
  try {
    relatedTests = findRelatedCvTests({
      changedFiles,
      cwd: resolvedRoot,
      jestBinPath,
      jestConfig,
      nodePath,
      batchSize,
      timeoutMs,
    });
  } catch (error) {
    return fullRunResult(
      `Jest dependency-graph selection failed: ${error instanceof Error ? error.message : String(error)}`,
      { changedFilesCount: changedFiles.length },
    );
  }

  const selectedSet = new Set(relatedTests);
  for (const file of changedFiles) {
    if (isCvTestFile(file) && fileExists(path.resolve(resolvedRoot, file))) {
      selectedSet.add(file);
    }
  }

  const selectedFiles = [...selectedSet].sort();
  const { shards, activeShards } = distributeFilesAcrossShards(
    selectedFiles,
    shardCount,
  );
  const shardsBytes = Buffer.byteLength(JSON.stringify(shards), 'utf8');
  if (shardsBytes > maxShardsJsonBytes) {
    return fullRunResult(
      `Serialized shard assignment (${shardsBytes} bytes) exceeds ${maxShardsJsonBytes}-byte limit`,
      { changedFilesCount: changedFiles.length },
    );
  }

  const activeShardCount = Object.values(shards).filter(
    (list) => list.length > 0,
  ).length;
  return {
    mode: 'selective',
    reason:
      selectedFiles.length === 0
        ? `No CV test files affected by ${changedFiles.length} changed file(s)`
        : `Selected ${selectedFiles.length} CV test file(s) across ${activeShardCount}/${shardCount} shard(s)`,
    changedFilesCount: changedFiles.length,
    selectedFiles,
    shards,
    activeShards,
    fallbackMatch: null,
  };
}

/** Append GitHub Actions step outputs for downstream CV shard jobs. */
export function writeGitHubOutputs(result, githubOutputPath) {
  if (!githubOutputPath) {
    return;
  }
  const shardsJson =
    result.mode === 'selective' ? JSON.stringify(result.shards) : '{}';
  fs.appendFileSync(
    githubOutputPath,
    [
      `mode=${result.mode}`,
      `reason=${String(result.reason || '').replace(/[\r\n]+/gu, ' ')}`,
      `selected_count=${result.selectedFiles.length}`,
      `active_shards=${result.activeShards}`,
      'shards_json<<CV_SELECTION_SHARDS_EOF',
      shardsJson,
      'CV_SELECTION_SHARDS_EOF',
      '',
    ].join('\n'),
    'utf8',
  );
}

/** Append a Markdown summary to `GITHUB_STEP_SUMMARY`. */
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
    if (result.selectedFiles.length > 0 && result.selectedFiles.length <= 50) {
      lines.push('', '<details><summary>Selected CV test files</summary>', '');
      for (const file of result.selectedFiles) {
        lines.push(`- \`${file}\``);
      }
      lines.push('', '</details>');
    }
  }
  fs.appendFileSync(summaryPath, `${lines.join('\n')}\n`, 'utf8');
}

function parseCliArgs(argv) {
  const parsed = { json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') {
      parsed.json = true;
    } else if (arg === '--base' && argv[i + 1]) {
      parsed.baseRef = argv[++i];
    } else if (arg === '--head' && argv[i + 1]) {
      parsed.headRef = argv[++i];
    } else if (arg === '--event' && argv[i + 1]) {
      parsed.eventName = argv[++i];
    } else if (arg === '--shards' && argv[i + 1]) {
      parsed.shardCount = Number(argv[++i]);
    } else if (arg === '--files' && argv[i + 1]) {
      parsed.changedFiles = argv[++i]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  return parsed;
}

function main() {
  const cli = parseCliArgs(process.argv.slice(2));
  const result = selectComponentViewTests({
    eventName: cli.eventName ?? process.env.EVENT_NAME ?? 'pull_request',
    baseRef: cli.baseRef ?? process.env.PR_BASE_SHA ?? process.env.BASE_REF ?? '',
    headRef: cli.headRef ?? process.env.HEAD_REF ?? 'HEAD',
    changedFiles: cli.changedFiles,
    shardCount:
      cli.shardCount ?? Number(process.env.SHARD_COUNT || DEFAULT_SHARD_COUNT),
    jestBinPath: process.env.JEST_BIN_PATH || DEFAULT_JEST_BIN,
    nodePath: process.env.JEST_NODE_PATH || process.execPath,
  });

  writeGitHubOutputs(result, process.env.GITHUB_OUTPUT || '');
  writeStepSummary(result, process.env.GITHUB_STEP_SUMMARY || '');

  if (cli.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    process.stdout.write(
      `[cv-selection] mode=${result.mode} selected=${result.selectedFiles.length} reason=${result.reason}\n`,
    );
  }
}

if (process.argv[1]?.endsWith('select-cv-tests.mjs')) {
  main();
}
