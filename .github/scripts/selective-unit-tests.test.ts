import {
  UNIT_TEST_PATH_IGNORE_PATTERN,
  buildJestArgs,
  matchFullSuiteTrigger,
  parseNameStatusOutput,
  resolveUnitTestMode,
} from './selective-unit-tests.mjs';

describe('selective-unit-tests', () => {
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
        { status: 'R100', path: 'app/util/to.ts', previousPath: 'app/util/from.ts' },
        { status: 'C090', path: 'app/util/copy.ts', previousPath: 'app/util/src.ts' },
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
      ['package.json', 'package.json'],
      ['packages/foo/package.json', 'package.json'],
      ['yarn.lock', 'yarn.lock'],
      ['.yarn/patches/react-native-npm-0.76.patch', '.yarn/patches'],
      ['app/util/test/renderWithProvider.tsx', 'app/util/test'],
      ['app/__mocks__/react-native-fs.ts', 'app/__mocks__'],
    ])('matches %s as %s', (filePath, expectedLabel) => {
      expect(matchFullSuiteTrigger(filePath)).toBe(expectedLabel);
    });

    it.each([
      'app/components/UI/Button/index.tsx',
      'app/util/networks/index.ts',
      'locales/languages/en.json',
      'docs/testing/unit-testing.md',
    ])('does not match ordinary file %s', (filePath) => {
      expect(matchFullSuiteTrigger(filePath)).toBeNull();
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
        expect(result.changedFiles).toEqual([
          'app/util/foo.ts',
          'app/util/bar.test.ts',
        ]);
      }
    });

    it('falls back to full suite when a code file is deleted', () => {
      const result = resolveUnitTestMode({
        eventName: 'pull_request',
        diffEntries: [{ status: 'D', path: 'app/util/removedModule.ts' }],
      });

      expect(result.mode).toBe('full');
      expect(result.reason).toContain('deleted code file');
    });

    it('stays selective when a non-code file is deleted and omits it from changedFiles', () => {
      const result = resolveUnitTestMode({
        eventName: 'pull_request',
        diffEntries: [
          { status: 'D', path: 'docs/old-guide.md' },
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
      expect(result.reason).toContain('renamed code file');
    });

    it.each([
      'jest.config.js',
      'babel.config.js',
      'tsconfig.json',
      'package.json',
      'yarn.lock',
      '.yarn/patches/foo.patch',
      'app/util/test/mockStore.ts',
      'app/__mocks__/netinfo.ts',
    ])('falls back to full suite when %s changes', (filePath) => {
      const result = resolveUnitTestMode({
        eventName: 'pull_request',
        diffEntries: [{ status: 'M', path: filePath }],
      });

      expect(result.mode).toBe('full');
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

    it('builds selective arguments invoking jest directly with --findRelatedTests and --coverage=false', () => {
      const args = buildJestArgs({
        mode: 'selective',
        changedFiles: ['app/util/foo.ts', '-weird-name.ts'],
        shard: '1',
        totalShards: '10',
        outputFile: 'tests/results/unit-test-results-1.json',
        isNamespaceRunner: false,
      });

      expect(args).toEqual([
        'jest',
        `--testPathIgnorePatterns=${UNIT_TEST_PATH_IGNORE_PATTERN}`,
        '--passWithNoTests',
        '--coverage=false',
        '--shard=1/10',
        '--workerIdleMemoryLimit=2GB',
        '--forceExit',
        '--silent',
        '--json',
        '--outputFile=tests/results/unit-test-results-1.json',
        '--findRelatedTests',
        './app/util/foo.ts',
        './-weird-name.ts',
      ]);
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
      expect(args).toContain('--testPathPattern=^$');
      expect(args).not.toContain('--findRelatedTests');
    });
  });
});
