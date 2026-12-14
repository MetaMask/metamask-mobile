import fs from 'node:fs';
import path from 'node:path';
import {
  MAX_SELECTIVE_FILES,
  UNIT_TEST_PATH_IGNORE_PATTERN,
  buildJestArgs,
  getScopedCoverageTargets,
  isDeleteOrRenameFullSuiteTrigger,
  matchFullSuiteTrigger,
  parseNameStatusOutput,
  resolveUnitTestMode,
} from './selective-unit-tests.mjs';

describe('selective-unit-tests', () => {
  describe('UNIT_TEST_PATH_IGNORE_PATTERN sync with package.json', () => {
    it('includes every --testPathIgnorePatterns branch from package.json test:unit', () => {
      const pkg = JSON.parse(
        fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'),
      );
      const testUnitScript: string = pkg.scripts['test:unit'];
      const match = testUnitScript.match(/--testPathIgnorePatterns='([^']+)'/);
      expect(match).not.toBeNull();

      const pkgPatterns = match![1].split('|');
      const scriptPatterns = UNIT_TEST_PATH_IGNORE_PATTERN.split('|');

      for (const pattern of pkgPatterns) {
        expect(scriptPatterns).toContain(pattern);
      }
    });
  });

  describe('parseNameStatusOutput', () => {
    it('parses added, modified, deleted, renamed, and copied entries', () => {
      const raw = [
        'A',
        'app/components/Foo.tsx',
        'M',
        'app/util/bar.ts',
        'D',
        'app/util/old.ts',
        'R100',
        'app/util/from.ts',
        'app/util/to.ts',
        'C090',
        'app/util/src.ts',
        'app/util/copy.ts',
        '',
      ].join('\0');

      expect(parseNameStatusOutput(raw)).toEqual([
        { status: 'A', path: 'app/components/Foo.tsx' },
        { status: 'M', path: 'app/util/bar.ts' },
        { status: 'D', path: 'app/util/old.ts' },
        {
          status: 'R100',
          path: 'app/util/to.ts',
          previousPath: 'app/util/from.ts',
        },
        {
          status: 'C090',
          path: 'app/util/copy.ts',
          previousPath: 'app/util/src.ts',
        },
      ]);
    });

    it('returns an empty array for empty output', () => {
      expect(parseNameStatusOutput('')).toEqual([]);
    });
  });

  describe('matchFullSuiteTrigger', () => {
    it.each([
      ['jest.config.js', 'jest config'],
      ['jest.setup.js', 'jest config'],
      ['packages/foo/jest.config.ts', 'jest config'],
      ['babel.config.js', 'babel config'],
      ['.babelrc', 'babel config'],
      ['tsconfig.json', 'tsconfig'],
      ['tsconfig.build.json', 'tsconfig'],
      ['.nvmrc', '.nvmrc'],
      ['package.json', 'package.json'],
      ['packages/foo/package.json', 'package.json'],
      ['yarn.lock', 'yarn.lock'],
      ['.yarn/patches/react-native-npm-0.76.patch', '.yarn/patches'],
      ['patches/react-native+0.76.patch', 'patches'],
      ['app/util/test/renderWithProvider.tsx', 'app/util/test'],
      ['app/util/testUtils/mockState.ts', 'app/util/test'],
      ['app/__mocks__/react-native-fs.ts', '__mocks__'],
      [
        'app/components/Views/confirmations/__mocks__/send.mock.ts',
        '__mocks__',
      ],
    ])('matches %s as %s', (filePath, expectedLabel) => {
      expect(matchFullSuiteTrigger(filePath)).toBe(expectedLabel);
    });

    it.each([
      'app/components/UI/Button/index.tsx',
      'app/util/networks/index.ts',
      'locales/languages/en.json',
      'docs/testing/unit-testing.md',
      '.github/workflows/jest-github-hosted-benchmark.yml',
      'app/util/jestHelper.ts',
    ])('does not match ordinary file %s', (filePath) => {
      expect(matchFullSuiteTrigger(filePath)).toBeNull();
    });
  });

  describe('isDeleteOrRenameFullSuiteTrigger', () => {
    it.each([
      'app/util/removedModule.ts',
      'app/images/banner.jpg',
      'app/animations/fox.riv',
      'app/fonts/Inter.ttf',
      'locales/languages/fr.json',
      'scripts/helper.mjs',
    ])('returns true for %s', (filePath) => {
      expect(isDeleteOrRenameFullSuiteTrigger(filePath)).toBe(true);
    });

    it.each([
      'app/util/foo.test.ts',
      'app/components/Foo.view.test.tsx',
      'app/components/__snapshots__/Foo.test.tsx.snap',
      'app/images/logo.svg',
      'app/images/icon.png',
      'app/videos/intro.mp4',
      'docs/old-guide.md',
    ])('returns false for safe delete/rename %s', (filePath) => {
      expect(isDeleteOrRenameFullSuiteTrigger(filePath)).toBe(false);
    });
  });

  describe('resolveUnitTestMode', () => {
    it('always runs full suite on push and workflow_dispatch events', () => {
      const diffEntries = [{ status: 'M', path: 'app/util/foo.ts' }];

      expect(resolveUnitTestMode({ eventName: 'push', diffEntries }).mode).toBe(
        'full',
      );
      expect(
        resolveUnitTestMode({ eventName: 'workflow_dispatch', diffEntries })
          .mode,
      ).toBe('full');
    });

    it('selects related tests on pull_request and merge_group for ordinary edits', () => {
      const diffEntries = [
        { status: 'M', path: 'app/util/foo.ts' },
        { status: 'A', path: 'app/util/bar.test.ts' },
      ];

      for (const eventName of ['pull_request', 'merge_group']) {
        const result = resolveUnitTestMode({ eventName, diffEntries });
        expect(result.mode).toBe('selective');
        expect(result.reason).toContain(eventName);
        expect(result.changedFiles).toEqual([
          'app/util/foo.ts',
          'app/util/bar.test.ts',
        ]);
      }
    });

    it('falls back to full suite when a code file or non-mocked app asset is deleted', () => {
      expect(
        resolveUnitTestMode({
          eventName: 'pull_request',
          diffEntries: [{ status: 'D', path: 'app/util/removedModule.ts' }],
        }).mode,
      ).toBe('full');

      expect(
        resolveUnitTestMode({
          eventName: 'pull_request',
          diffEntries: [{ status: 'D', path: 'app/animations/fox.riv' }],
        }).mode,
      ).toBe('full');
    });

    it('stays selective when a test, snapshot, mocked asset, or doc is deleted', () => {
      const result = resolveUnitTestMode({
        eventName: 'pull_request',
        diffEntries: [
          { status: 'D', path: 'docs/old-guide.md' },
          { status: 'D', path: 'app/util/old.test.ts' },
          { status: 'D', path: 'app/images/icon.svg' },
          { status: 'M', path: 'app/util/foo.ts' },
        ],
      });

      expect(result.mode).toBe('selective');
      expect(result.changedFiles).toEqual(['app/util/foo.ts']);
    });

    it('falls back to full suite when a code file is renamed', () => {
      const result = resolveUnitTestMode({
        eventName: 'pull_request',
        diffEntries: [
          {
            status: 'R100',
            previousPath: 'app/util/oldName.ts',
            path: 'app/util/newName.ts',
          },
        ],
      });

      expect(result.mode).toBe('full');
      expect(result.reason).toContain('renamed file');
    });

    it('falls back to full suite when changed files exceed MAX_SELECTIVE_FILES', () => {
      const diffEntries = Array.from(
        { length: MAX_SELECTIVE_FILES + 1 },
        (_, i) => ({ status: 'M', path: `app/util/file${i}.ts` }),
      );

      const result = resolveUnitTestMode({
        eventName: 'pull_request',
        diffEntries,
      });

      expect(result.mode).toBe('full');
      expect(result.reason).toContain('exceeds limit');
    });

    it.each([
      'jest.config.js',
      'babel.config.js',
      'tsconfig.json',
      '.nvmrc',
      'package.json',
      'yarn.lock',
      '.yarn/patches/foo.patch',
      'patches/bar.patch',
      'app/util/test/mockStore.ts',
      'app/util/testUtils/mockStore.ts',
      'app/__mocks__/netinfo.ts',
      'app/components/UI/Perps/__mocks__/perps.ts',
    ])('falls back to full suite when %s changes', (filePath) => {
      const result = resolveUnitTestMode({
        eventName: 'pull_request',
        diffEntries: [{ status: 'M', path: filePath }],
      });

      expect(result.mode).toBe('full');
    });
  });

  describe('getScopedCoverageTargets', () => {
    it('returns only non-test JS/TS files under app/', () => {
      expect(
        getScopedCoverageTargets([
          'app/util/foo.ts',
          'app/components/Bar.tsx',
          'app/util/foo.test.ts',
          'app/components/Bar.view.test.tsx',
          'app/images/logo.png',
          '.github/scripts/selective-unit-tests.mjs',
        ]),
      ).toEqual(['app/util/foo.ts', 'app/components/Bar.tsx']);
    });
  });

  describe('buildJestArgs', () => {
    it('builds full-suite arguments using yarn test:unit', () => {
      const args = buildJestArgs({
        mode: 'full',
        changedFiles: [],
        shard: '3',
        totalShards: '10',
        outputFile: 'tests/results/unit-test-results-3.json',
        isNamespaceRunner: true,
        coverageFlag: '--coverage=false',
      });

      expect(args).toEqual([
        'test:unit',
        '--shard=3/10',
        '--maxWorkers=33%',
        '--workerIdleMemoryLimit=2GB',
        '--forceExit',
        '--silent',
        '--json',
        '--outputFile=tests/results/unit-test-results-3.json',
        '--coverageReporters=json',
        '--coverage=false',
      ]);
    });

    it('builds selective PR arguments with scoped --collectCoverageFrom when app/ source files changed', () => {
      const args = buildJestArgs({
        mode: 'selective',
        changedFiles: [
          'app/util/foo.ts',
          'app/util/foo.test.ts',
          '-weird-name.ts',
        ],
        shard: '1',
        totalShards: '10',
        outputFile: 'tests/results/unit-test-results-1.json',
        isNamespaceRunner: false,
      });

      expect(args).toEqual([
        'jest',
        `--testPathIgnorePatterns=${UNIT_TEST_PATH_IGNORE_PATTERN}`,
        '--passWithNoTests',
        '--coverage=true',
        '--coverageReporters=json',
        '--collectCoverageFrom=app/util/foo.ts',
        '--shard=1/10',
        '--workerIdleMemoryLimit=2GB',
        '--forceExit',
        '--silent',
        '--json',
        '--outputFile=tests/results/unit-test-results-1.json',
        '--findRelatedTests',
        './app/util/foo.ts',
        './app/util/foo.test.ts',
        './-weird-name.ts',
      ]);
    });

    it('disables coverage in selective mode on merge_group (coverageFlag=--coverage=false) or when no app/ source files changed', () => {
      const mergeGroupArgs = buildJestArgs({
        mode: 'selective',
        changedFiles: ['app/util/foo.ts'],
        shard: '1',
        totalShards: '10',
        outputFile: 'tests/results/unit-test-results-1.json',
        isNamespaceRunner: false,
        coverageFlag: '--coverage=false',
      });
      expect(mergeGroupArgs).toContain('--coverage=false');
      expect(mergeGroupArgs).not.toContain('--coverage=true');

      const nonAppArgs = buildJestArgs({
        mode: 'selective',
        changedFiles: ['.github/scripts/selective-unit-tests.mjs'],
        shard: '1',
        totalShards: '10',
        outputFile: 'tests/results/unit-test-results-1.json',
        isNamespaceRunner: false,
      });
      expect(nonAppArgs).toContain('--coverage=false');
      expect(nonAppArgs).not.toContain('--coverage=true');
    });

    it('matches no tests when selective mode has zero changed files', () => {
      const args = buildJestArgs({
        mode: 'selective',
        changedFiles: [],
        shard: '1',
        totalShards: '10',
        outputFile: 'tests/results/unit-test-results-1.json',
        isNamespaceRunner: false,
      });

      expect(args).toContain('--passWithNoTests');
      expect(args).toContain('--coverage=false');
      expect(args).toContain('--testPathPattern=^$');
      expect(args).not.toContain('--findRelatedTests');
    });
  });
});
