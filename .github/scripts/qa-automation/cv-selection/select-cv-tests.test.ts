import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

import {
  computeChangedFiles,
  distributeFilesAcrossShards,
  findFullRunFallbackMatch,
  isCvTestFile,
  parseJestListTestsOutput,
  selectComponentViewTests,
  writeGitHubOutputs,
  writeStepSummary,
} from './select-cv-tests.mjs';

const REPO_ROOT = process.cwd();
const SCRIPT_PATH = path.join(
  REPO_ROOT,
  '.github/scripts/qa-automation/cv-selection/select-cv-tests.mjs',
);
const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'cv-selection-test-'));
  tempDirs.push(dir);
  return dir;
}

function writeJestStub(
  dir: string,
  opts: {
    stdoutLines?: string[];
    exitCode?: number;
    stderr?: string;
    recordArgsPath?: string;
  },
): string {
  const stubPath = path.join(dir, 'jest-stub.cjs');
  writeFileSync(
    stubPath,
    `const fs = require('node:fs');
const recordPath = ${JSON.stringify(opts.recordArgsPath ?? '')};
if (recordPath) {
  const prev = fs.existsSync(recordPath) ? JSON.parse(fs.readFileSync(recordPath, 'utf8')) : [];
  prev.push(process.argv.slice(2));
  fs.writeFileSync(recordPath, JSON.stringify(prev), 'utf8');
}
if (${JSON.stringify(opts.stderr ?? '')}) process.stderr.write(${JSON.stringify(opts.stderr ?? '')});
const lines = ${JSON.stringify(opts.stdoutLines ?? [])};
if (lines.length) process.stdout.write(lines.join('\\n') + '\\n');
process.exit(${opts.exitCode ?? 0});
`,
    'utf8',
  );
  return stubPath;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('isCvTestFile', () => {
  it('matches component view test files and rejects other test types', () => {
    expect(isCvTestFile('app/components/Foo.view.test.tsx')).toBe(true);
    expect(isCvTestFile('app/components/Foo.view.test.ts')).toBe(true);
    expect(isCvTestFile('app/components/Foo.view.ios.test.tsx')).toBe(true);
    expect(isCvTestFile('app/components/Foo.test.tsx')).toBe(false);
    expect(isCvTestFile('app/components/Foo.integration.test.ts')).toBe(false);
    expect(isCvTestFile('tests/smoke-appium/foo.spec.ts')).toBe(false);
  });
});

describe('findFullRunFallbackMatch', () => {
  it.each([
    ['tests/component-view/mocks.ts', 'cv-framework'],
    ['tests/component-view/presets/predict.ts', 'cv-framework'],
    ['jest.config.js', 'jest-config'],
    ['jest.config.view.js', 'jest-config'],
    ['app/util/test/testSetupView.js', 'jest-setup-and-test-utils'],
    ['app/util/test/renderWithProvider.tsx', 'jest-setup-and-test-utils'],
    ['app/util/testUtils/index.ts', 'jest-setup-and-test-utils'],
    ['app/__mocks__/expo.ts', 'jest-setup-and-test-utils'],
    ['babel.config.js', 'build-and-transpile-config'],
    ['babel.config.tests.js', 'build-and-transpile-config'],
    ['metro.config.js', 'build-and-transpile-config'],
    ['tsconfig.json', 'build-and-transpile-config'],
    ['tailwind.config.js', 'build-and-transpile-config'],
    ['package.json', 'dependencies-and-patches'],
    ['yarn.lock', 'dependencies-and-patches'],
    ['.yarnrc.yml', 'dependencies-and-patches'],
    ['.yarn/patches/foo.patch', 'dependencies-and-patches'],
    ['patches/foo.patch', 'dependencies-and-patches'],
    ['.nvmrc', 'dependencies-and-patches'],
    ['.github/workflows/ci.yml', 'ci-workflow-and-selection'],
    ['.github/workflows/get-requirements.yml', 'ci-workflow-and-selection'],
    ['.github/actions/setup-ci-js-deps/action.yml', 'ci-workflow-and-selection'],
    [
      '.github/scripts/qa-automation/cv-selection/select-cv-tests.mjs',
      'ci-workflow-and-selection',
    ],
    ['app/core/Engine/Engine.ts', 'shared-engine-store-and-cv-runtime'],
    ['app/store/index.ts', 'shared-engine-store-and-cv-runtime'],
    ['app/reducers/index.ts', 'shared-engine-store-and-cv-runtime'],
    ['app/constants/data-services.ts', 'shared-engine-store-and-cv-runtime'],
    ['app/constants/navigation/Routes.ts', 'shared-engine-store-and-cv-runtime'],
    ['app/util/theme/index.ts', 'shared-engine-store-and-cv-runtime'],
    ['app/contexts/ui-messenger/index.tsx', 'shared-engine-store-and-cv-runtime'],
  ])('matches %s under rule %s', (filePath, expectedRule) => {
    expect(
      findFullRunFallbackMatch(['app/components/Feature/Screen.tsx', filePath]),
    ).toEqual({
      file: filePath,
      rule: expect.objectContaining({ name: expectedRule }),
    });
  });

  it('returns null for normal feature and test files', () => {
    expect(
      findFullRunFallbackMatch([
        'app/components/UI/Ramp/Views/OrderDetails.tsx',
        'app/components/UI/Ramp/Views/OrderDetails.view.test.tsx',
        'app/components/UI/Ramp/Views/OrderDetails.test.tsx',
        'tests/smoke-appium/ramp.spec.ts',
      ]),
    ).toBeNull();
  });
});

describe('distributeFilesAcrossShards', () => {
  it('returns empty shards and an empty active marker when there are no files', () => {
    expect(distributeFilesAcrossShards([], 3)).toEqual({
      shards: { '1': [], '2': [], '3': [] },
      activeShards: ',',
    });
  });

  it('leaves trailing shards empty when there are fewer files than shards', () => {
    expect(
      distributeFilesAcrossShards(['a.view.test.tsx', 'b.view.test.tsx'], 4),
    ).toEqual({
      shards: {
        '1': ['a.view.test.tsx'],
        '2': ['b.view.test.tsx'],
        '3': [],
        '4': [],
      },
      activeShards: ',1,2,',
    });
  });

  it('distributes files round-robin when there are more files than shards', () => {
    expect(
      distributeFilesAcrossShards(
        ['t1', 't2', 't3', 't4', 't5'].map((n) => `${n}.view.test.tsx`),
        2,
      ),
    ).toEqual({
      shards: {
        '1': ['t1.view.test.tsx', 't3.view.test.tsx', 't5.view.test.tsx'],
        '2': ['t2.view.test.tsx', 't4.view.test.tsx'],
      },
      activeShards: ',1,2,',
    });
  });
});

describe('parseJestListTestsOutput', () => {
  it('normalizes, deduplicates, and filters non-CV or out-of-repo lines', () => {
    const stdout = [
      path.join(REPO_ROOT, 'app/b/B.view.test.tsx'),
      path.join(REPO_ROOT, 'app/a/A.view.test.tsx'),
      path.join(REPO_ROOT, 'app/a/A.view.test.tsx'),
      path.join(REPO_ROOT, 'app/a/A.test.tsx'),
      '/outside/repo/Other.view.test.tsx',
      'Some non-path log line',
    ].join('\n');

    expect(parseJestListTestsOutput(stdout, REPO_ROOT)).toEqual([
      'app/a/A.view.test.tsx',
      'app/b/B.view.test.tsx',
    ]);
  });
});

describe('selectComponentViewTests', () => {
  it.each(['push', 'merge_group'])(
    'returns full mode for the %s event',
    (eventName) => {
      expect(
        selectComponentViewTests({
          eventName,
          changedFiles: ['app/components/Foo.tsx'],
        }).mode,
      ).toBe('full');
    },
  );

  it('returns full mode when the merge-base cannot be computed', () => {
    expect(
      selectComponentViewTests({ eventName: 'pull_request', baseRef: '' }).mode,
    ).toBe('full');
  });

  it('returns full mode when the changed file list is empty', () => {
    expect(
      selectComponentViewTests({ eventName: 'pull_request', changedFiles: [] })
        .mode,
    ).toBe('full');
  });

  it('returns full mode and names the rule when a changed file matches a fallback rule', () => {
    const result = selectComponentViewTests({
      eventName: 'pull_request',
      changedFiles: ['app/components/Foo.tsx', 'jest.config.view.js'],
    });
    expect(result.mode).toBe('full');
    expect(result.fallbackMatch?.rule.name).toBe('jest-config');
  });

  it('returns full mode when a non-CV-test source module was deleted or renamed', () => {
    const result = selectComponentViewTests({
      eventName: 'pull_request',
      changedFiles: ['app/features/Old.tsx', 'app/features/Alpha.tsx'],
      deletedFiles: ['app/features/Old.tsx'],
      cwd: REPO_ROOT,
      jestBinPath: writeJestStub(createTempDir(), { stdoutLines: [] }),
    });
    expect(result.mode).toBe('full');
    expect(result.reason).toContain('app/features/Old.tsx');
  });

  it('does not fall back for a deleted CV test file', () => {
    const dir = createTempDir();
    const result = selectComponentViewTests({
      eventName: 'pull_request',
      changedFiles: ['app/features/Gone.view.test.tsx'],
      deletedFiles: ['app/features/Gone.view.test.tsx'],
      cwd: REPO_ROOT,
      jestBinPath: writeJestStub(dir, { stdoutLines: [] }),
      fileExists: () => false,
    });
    expect(result.mode).toBe('selective');
    expect(result.selectedFiles).toEqual([]);
  });

  it('selects related CV tests, unions existing changed CV tests, and excludes deleted ones', () => {
    const dir = createTempDir();
    const recordArgsPath = path.join(dir, 'args.json');
    const jestStub = writeJestStub(dir, {
      stdoutLines: [
        path.join(REPO_ROOT, 'app/features/Alpha.view.test.tsx'),
        path.join(REPO_ROOT, 'app/features/Beta.view.test.tsx'),
      ],
      recordArgsPath,
    });

    const result = selectComponentViewTests({
      eventName: 'pull_request',
      changedFiles: [
        'app/features/Alpha.tsx',
        'app/features/Gamma.view.test.tsx',
        'app/features/Deleted.view.test.tsx',
      ],
      cwd: REPO_ROOT,
      shardCount: 4,
      jestBinPath: jestStub,
      fileExists: (absPath) => !absPath.endsWith('Deleted.view.test.tsx'),
    });

    expect(result.mode).toBe('selective');
    expect(result.selectedFiles).toEqual([
      'app/features/Alpha.view.test.tsx',
      'app/features/Beta.view.test.tsx',
      'app/features/Gamma.view.test.tsx',
    ]);
    expect(result.activeShards).toBe(',1,2,3,');
    const calls = JSON.parse(readFileSync(recordArgsPath, 'utf8')) as string[][];
    expect(calls[0]).toEqual(
      expect.arrayContaining([
        '-c',
        'jest.config.view.js',
        '--listTests',
        '--findRelatedTests',
      ]),
    );
  });

  it('returns selective mode with zero files when no CV tests are affected', () => {
    const dir = createTempDir();
    const result = selectComponentViewTests({
      eventName: 'pull_request',
      changedFiles: ['tests/smoke-appium/login.spec.ts'],
      cwd: REPO_ROOT,
      shardCount: 10,
      jestBinPath: writeJestStub(dir, { stdoutLines: [] }),
    });
    expect(result.mode).toBe('selective');
    expect(result.selectedFiles).toEqual([]);
    expect(result.activeShards).toBe(',');
  });

  it('splits changed files into batches across multiple Jest invocations', () => {
    const dir = createTempDir();
    const recordArgsPath = path.join(dir, 'args.json');
    const result = selectComponentViewTests({
      eventName: 'pull_request',
      changedFiles: ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts'],
      cwd: REPO_ROOT,
      batchSize: 2,
      jestBinPath: writeJestStub(dir, {
        stdoutLines: [path.join(REPO_ROOT, 'app/features/One.view.test.tsx')],
        recordArgsPath,
      }),
    });
    expect(result.mode).toBe('selective');
    expect(JSON.parse(readFileSync(recordArgsPath, 'utf8'))).toHaveLength(3);
  });

  it('returns full mode when Jest exits non-zero', () => {
    const result = selectComponentViewTests({
      eventName: 'pull_request',
      changedFiles: ['app/components/Foo.tsx'],
      cwd: REPO_ROOT,
      jestBinPath: writeJestStub(createTempDir(), {
        exitCode: 1,
        stderr: 'crash',
      }),
    });
    expect(result.mode).toBe('full');
    expect(result.reason).toContain('Jest dependency-graph selection failed');
  });

  it('returns full mode when the serialized shard assignment exceeds the byte limit', () => {
    const result = selectComponentViewTests({
      eventName: 'pull_request',
      changedFiles: ['app/features/Feature.tsx'],
      cwd: REPO_ROOT,
      jestBinPath: writeJestStub(createTempDir(), {
        stdoutLines: [
          path.join(REPO_ROOT, 'app/features/VeryLongTestName.view.test.tsx'),
        ],
      }),
      maxShardsJsonBytes: 30,
    });
    expect(result.mode).toBe('full');
    expect(result.reason).toContain('exceeds 30-byte limit');
  });
});

describe('computeChangedFiles', () => {
  it('reports the old path of a renamed module as deleted', () => {
    const dir = createTempDir();
    const git = (...args: string[]) => {
      const result = spawnSync(
        'git',
        ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args],
        { cwd: dir, encoding: 'utf8' },
      );
      if (result.status !== 0) {
        throw new Error(result.stderr);
      }
      return result.stdout.trim();
    };

    git('init', '-q', '-b', 'main');
    writeFileSync(path.join(dir, 'Old.ts'), 'export const a = 1;\n');
    git('add', '.');
    git('commit', '-q', '-m', 'base');
    const baseSha = git('rev-parse', 'HEAD');

    git('mv', 'Old.ts', 'New.ts');
    git('commit', '-q', '-m', 'rename');

    const { changedFiles, deletedFiles } = computeChangedFiles({
      baseRef: baseSha,
      headRef: 'HEAD',
      cwd: dir,
    });
    expect(deletedFiles).toEqual(['Old.ts']);
    expect(changedFiles).toEqual(expect.arrayContaining(['Old.ts', 'New.ts']));
  });
});

describe('GitHub output, summary, and CLI entrypoint', () => {
  it('writes GITHUB_OUTPUT and GITHUB_STEP_SUMMARY', () => {
    const dir = createTempDir();
    const outFile = path.join(dir, 'out.txt');
    const sumFile = path.join(dir, 'sum.md');
    const result = {
      mode: 'selective',
      reason: 'Selected 1 CV test file(s) across 1/10 shard(s)',
      changedFilesCount: 2,
      selectedFiles: ['app/features/Alpha.view.test.tsx'],
      shards: { '1': ['app/features/Alpha.view.test.tsx'], '2': [] },
      activeShards: ',1,',
      fallbackMatch: null,
    };
    writeGitHubOutputs(result, outFile);
    writeStepSummary(result, sumFile);
    expect(readFileSync(outFile, 'utf8')).toContain('mode=selective');
    expect(readFileSync(sumFile, 'utf8')).toContain('`selective`');
  });

  it('outputs JSON when invoked via CLI with --files and --json', () => {
    const dir = createTempDir();
    const proc = spawnSync(
      process.execPath,
      [
        SCRIPT_PATH,
        '--event',
        'pull_request',
        '--files',
        'app/features/Cli.tsx',
        '--shards',
        '3',
        '--json',
      ],
      {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        env: {
          ...process.env,
          JEST_BIN_PATH: writeJestStub(dir, {
            stdoutLines: [path.join(REPO_ROOT, 'app/features/Cli.view.test.tsx')],
          }),
        },
      },
    );
    expect(proc.status).toBe(0);
    const parsed = JSON.parse(proc.stdout);
    expect(parsed.mode).toBe('selective');
    expect(parsed.activeShards).toBe(',1,');
  });
});
