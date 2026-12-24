import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

import {
  computeChangedFiles,
  distributeFilesAcrossShards,
  findFullRunFallbackMatch,
  isCvTestFile,
  isDeleteOrRenameFullSuiteTrigger,
  parseJestListTestsOutput,
  parseNameStatusOutput,
  selectComponentViewTests,
  writeGitHubOutputs,
} from './select-cv-tests.mjs';

const REPO_ROOT = process.cwd();
const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'cv-selection-test-'));
  tempDirs.push(dir);
  return dir;
}

function writeJestStub(
  dir: string,
  opts: { stdoutLines?: string[]; exitCode?: number; stderr?: string; recordArgsPath?: string } = {},
): string {
  const stubPath = path.join(dir, 'jest-stub.cjs');
  const script = [
    "const fs = require('node:fs');",
    `const p = ${JSON.stringify(opts.recordArgsPath ?? '')};`,
    "if (p) fs.writeFileSync(p, JSON.stringify([...(fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : []), process.argv.slice(2)]));",
    `if (${JSON.stringify(opts.stderr ?? '')}) process.stderr.write(${JSON.stringify(opts.stderr ?? '')});`,
    `const l = ${JSON.stringify(opts.stdoutLines ?? [])};`,
    "if (l.length) process.stdout.write(l.join('\\n') + '\\n');",
    `process.exit(${opts.exitCode ?? 0});`,
  ].join('\n');
  writeFileSync(stubPath, script, 'utf8');
  return stubPath;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('isCvTestFile', () => {
  it.each([
    ['app/components/Foo.view.test.tsx', true],
    ['app/components/Foo.view.ios.test.tsx', true],
    ['app/components/Foo.test.tsx', false],
    ['app/components/Foo.integration.test.ts', false],
  ])('classifies %s as CV test: %s', (filePath, expected) => {
    expect(isCvTestFile(filePath)).toBe(expected);
  });
});

describe('findFullRunFallbackMatch', () => {
  it.each([
    ['tests/component-view/mocks.ts', 'cv-framework'],
    ['jest.config.view.js', 'jest-config'],
    ['scripts/jest/duration-sequencer.mjs', 'jest-config'],
    ['scripts/jest/suite-durations.json', 'jest-config'],
    ['coverage-thresholds.json', 'jest-config'],
    ['app/util/test/testSetupView.js', 'jest-setup-and-test-utils'],
    ['app/features/foo/__mocks__/bar.ts', 'jest-setup-and-test-utils'],
    ['babel.config.tests.js', 'build-and-transpile-config'],
    ['.babelrc', 'build-and-transpile-config'],
    ['scripts/babel/lazy-imports.js', 'build-and-transpile-config'],
    ['scripts/react-compiler.js', 'build-and-transpile-config'],
    ['tsconfig.json', 'build-and-transpile-config'],
    ['yarn.lock', 'dependencies-and-patches'],
    ['packages/foo/package.json', 'dependencies-and-patches'],
    ['.yarn/patches/foo.patch', 'dependencies-and-patches'],
    ['.github/workflows/ci.yml', 'ci-workflow-and-selection'],
    ['.github/actions/setup-ci-js-deps/action.yml', 'ci-workflow-and-selection'],
    ['app/core/Engine/Engine.ts', 'shared-engine-store-and-cv-runtime'],
    ['app/store/index.ts', 'shared-engine-store-and-cv-runtime'],
    ['app/reducers/index.ts', 'shared-engine-store-and-cv-runtime'],
    ['app/constants/navigation/Routes.ts', 'shared-engine-store-and-cv-runtime'],
    ['app/contexts/ui-messenger/index.tsx', 'shared-engine-store-and-cv-runtime'],
  ])('matches %s under rule %s', (filePath, expectedRule) => {
    expect(
      findFullRunFallbackMatch(['app/components/Feature/Screen.tsx', filePath]),
    ).toEqual({
      file: filePath,
      rule: expect.objectContaining({ name: expectedRule }),
    });
  });

  it('returns null for feature, CV, and unit test files', () => {
    expect(
      findFullRunFallbackMatch([
        'app/components/UI/Ramp/Views/OrderDetails.tsx',
        'app/components/UI/Ramp/Views/OrderDetails.view.test.tsx',
        'app/components/UI/Ramp/Views/OrderDetails.test.tsx',
      ]),
    ).toBeNull();
  });
});

describe('testSetupView.js dependencies', () => {
  it('routes every relative module loaded by testSetupView.js to a full-run rule', () => {
    const setupPath = path.join(REPO_ROOT, 'app/util/test/testSetupView.js');
    const specifiers = [
      ...readFileSync(setupPath, 'utf8').matchAll(/require\(\s*'(\.\.?\/[^']+)'\s*\)/g),
    ].map((match) => match[1]);

    expect(specifiers.length).toBeGreaterThan(0);
    for (const specifier of specifiers) {
      const resolved = path
        .relative(REPO_ROOT, path.resolve(path.dirname(setupPath), specifier))
        .split(path.sep)
        .join('/');
      expect(findFullRunFallbackMatch([resolved])).not.toBeNull();
    }
  });
});

describe('distributeFilesAcrossShards', () => {
  it('returns empty shards and an empty active array when there are no files', () => {
    expect(distributeFilesAcrossShards([], 3)).toEqual({
      shards: { '1': [], '2': [], '3': [] },
      activeShardNumbers: [],
      activeShardsJson: '[]',
    });
  });

  it('leaves trailing shards empty when there are fewer files than shards', () => {
    expect(distributeFilesAcrossShards(['a.view.test.tsx', 'b.view.test.tsx'], 4)).toEqual({
      shards: { '1': ['a.view.test.tsx'], '2': ['b.view.test.tsx'], '3': [], '4': [] },
      activeShardNumbers: [1, 2],
      activeShardsJson: '[1,2]',
    });
  });

  it('distributes files round-robin when there are more files than shards', () => {
    const files = ['t1', 't2', 't3', 't4', 't5'].map((n) => `${n}.view.test.tsx`);
    expect(distributeFilesAcrossShards(files, 2)).toEqual({
      shards: {
        '1': ['t1.view.test.tsx', 't3.view.test.tsx', 't5.view.test.tsx'],
        '2': ['t2.view.test.tsx', 't4.view.test.tsx'],
      },
      activeShardNumbers: [1, 2],
      activeShardsJson: '[1,2]',
    });
  });
});

describe('parseJestListTestsOutput', () => {
  it('keeps sorted, deduplicated CV test paths inside the repo', () => {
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
  it.each([
    ['push', { eventName: 'push', changedFiles: ['app/components/Foo.tsx'] }],
    ['merge_group', { eventName: 'merge_group', changedFiles: ['app/components/Foo.tsx'] }],
    ['missing merge-base', { eventName: 'pull_request', baseRef: '' }],
    ['empty changed files', { eventName: 'pull_request', changedFiles: [] }],
  ])('returns full mode for %s', (_label, options) => {
    expect(selectComponentViewTests(options).mode).toBe('full');
  });

  it('returns full mode and names the rule when a shared-infra file changed', () => {
    const result = selectComponentViewTests({
      eventName: 'pull_request',
      changedFiles: ['app/components/Foo.tsx', 'jest.config.view.js'],
    });
    expect(result.mode).toBe('full');
    expect(result.fallbackMatch?.rule.name).toBe('jest-config');
  });

  it('returns full mode when a non-CV-test source module was deleted', () => {
    const result = selectComponentViewTests({
      eventName: 'pull_request',
      changedFiles: ['app/features/Old.tsx', 'app/features/Alpha.tsx'],
      deletedFiles: ['app/features/Old.tsx'],
      cwd: REPO_ROOT,
      jestBinPath: writeJestStub(createTempDir()),
    });
    expect(result.mode).toBe('full');
    expect(result.reason).toContain('app/features/Old.tsx');
  });

  it.each([
    ['app/features/Old.tsx', true],
    ['app/features/__snapshots__/Foo.snap', true],
    ['app/features/Foo.test.tsx', false],
    ['app/features/Foo.view.test.tsx', false],
    ['docs/guide.md', false],
    ['app/images/icon.svg', false],
  ])('classifies deleted %s as full-suite trigger: %s', (file, expected) => {
    expect(isDeleteOrRenameFullSuiteTrigger(file)).toBe(expected);
  });

  it('parses NUL-delimited name-status output including spaces', () => {
    const raw = 'M\0app/My File.tsx\0D\0app/Old File.ts\0';
    expect(parseNameStatusOutput(raw)).toEqual({
      changedFiles: ['app/My File.tsx', 'app/Old File.ts'],
      deletedFiles: ['app/Old File.ts'],
    });
  });

  it('keeps selective mode when only a test, doc, or mocked asset was deleted', () => {
    const result = selectComponentViewTests({
      eventName: 'pull_request',
      changedFiles: ['app/features/Gone.test.tsx', 'docs/old.md', 'app/a.svg'],
      deletedFiles: ['app/features/Gone.test.tsx', 'docs/old.md', 'app/a.svg'],
      cwd: REPO_ROOT,
      jestBinPath: writeJestStub(createTempDir()),
      fileExists: () => false,
    });
    expect(result.mode).toBe('selective');
    expect(result.selectedFiles).toEqual([]);
  });

  it('selects related CV tests and unions existing changed CV tests', () => {
    const dir = createTempDir();
    const recordArgsPath = path.join(dir, 'args.json');
    const result = selectComponentViewTests({
      eventName: 'pull_request',
      changedFiles: [
        'app/features/Alpha.tsx',
        'app/features/Gamma.view.test.tsx',
        'app/features/Deleted.view.test.tsx',
      ],
      cwd: REPO_ROOT,
      shardCount: 4,
      jestBinPath: writeJestStub(dir, {
        stdoutLines: [
          path.join(REPO_ROOT, 'app/features/Alpha.view.test.tsx'),
          path.join(REPO_ROOT, 'app/features/Beta.view.test.tsx'),
        ],
        recordArgsPath,
      }),
      fileExists: (absPath) => !absPath.endsWith('Deleted.view.test.tsx'),
    });

    expect(result.mode).toBe('selective');
    expect(result.selectedFiles).toEqual([
      'app/features/Alpha.view.test.tsx',
      'app/features/Beta.view.test.tsx',
      'app/features/Gamma.view.test.tsx',
    ]);
    expect(result.activeShardsJson).toBe('[1,2,3]');
    const calls = JSON.parse(readFileSync(recordArgsPath, 'utf8')) as string[][];
    expect(calls[0]).toEqual(
      expect.arrayContaining(['-c', 'jest.config.view.js', '--findRelatedTests']),
    );
  });

  it('returns selective mode with zero files when no CV tests are affected', () => {
    const result = selectComponentViewTests({
      eventName: 'pull_request',
      changedFiles: ['tests/smoke-appium/login.spec.ts'],
      cwd: REPO_ROOT,
      jestBinPath: writeJestStub(createTempDir()),
    });
    expect(result.mode).toBe('selective');
    expect(result.selectedFiles).toEqual([]);
    expect(result.activeShardsJson).toBe('[1,2,3,4,5,6,7,8,9,10]');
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
      const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@e', ...args], {
        cwd: dir,
        encoding: 'utf8',
      });
      if (r.status !== 0) throw new Error(r.stderr);
      return r.stdout.trim();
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

describe('GitHub output writer', () => {
  it('writes GITHUB_OUTPUT keys including the active shard array', () => {
    const dir = createTempDir();
    const outFile = path.join(dir, 'out.txt');
    writeGitHubOutputs(
      {
        mode: 'selective',
        reason: 'Selected 1 CV test file(s) across 1/10 shard(s)',
        changedFilesCount: 2,
        selectedFiles: ['app/features/Alpha.view.test.tsx'],
        shards: { '1': ['app/features/Alpha.view.test.tsx'], '2': [] },
        activeShardsJson: '[1]',
        fallbackMatch: null,
      },
      outFile,
    );
    expect(readFileSync(outFile, 'utf8')).toContain('active_shards_json=[1]');
  });
});
