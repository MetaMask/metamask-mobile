import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  MAX_SELECTIVE_FILES,
  UNIT_TEST_PATH_IGNORE_PATTERN,
  buildJestArgs,
  collectNonAppContractTests,
  getScopedCoverageTargets,
  getSetupFileDependencyTriggers,
  isDeleteOrRenameFullSuiteTrigger,
  matchFullSuiteTrigger,
  matchesSetupFileDependency,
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
      ['scripts/jest/duration-sequencer.mjs', 'jest sharding scripts'],
      ['scripts/jest/suite-durations.json', 'jest sharding scripts'],
      ['babel.config.js', 'babel config'],
      ['.babelrc', 'babel config'],
      ['scripts/react-compiler.js', 'react compiler babel config'],
      ['scripts/babel/lazy-imports.js', 'scripts/babel'],
      ['tsconfig.json', 'tsconfig'],
      ['tsconfig.build.json', 'tsconfig'],
      ['coverage-thresholds.json', 'coverage-thresholds.json'],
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
      'app/components/__snapshots__/Foo.test.tsx.snap',
      'locales/languages/fr.json',
      'scripts/helper.mjs',
    ])('returns true for %s', (filePath) => {
      expect(isDeleteOrRenameFullSuiteTrigger(filePath)).toBe(true);
    });

    it.each([
      'app/util/foo.test.ts',
      'app/components/Foo.view.test.tsx',
      'app/images/logo.svg',
      'app/images/icon.png',
      'app/videos/intro.mp4',
      'docs/old-guide.md',
    ])('returns false for safe delete/rename %s', (filePath) => {
      expect(isDeleteOrRenameFullSuiteTrigger(filePath)).toBe(false);
    });
  });

  describe('resolveUnitTestMode', () => {
    it.each(['push', 'workflow_dispatch'])(
      'always runs full suite on %s events',
      (eventName) => {
        const diffEntries = [{ status: 'M', path: 'app/util/foo.ts' }];

        const result = resolveUnitTestMode({ eventName, diffEntries });

        expect(result.mode).toBe('full');
      },
    );

    it.each(['pull_request', 'merge_group'])(
      'selects related tests on %s for ordinary edits',
      (eventName) => {
        const diffEntries = [
          { status: 'M', path: 'app/util/foo.ts' },
          { status: 'A', path: 'app/util/bar.test.ts' },
        ];

        const result = resolveUnitTestMode({ eventName, diffEntries });

        expect(result.mode).toBe('selective');
        expect(result.reason).toContain(eventName);
        expect(result.changedFiles).toEqual([
          'app/util/foo.ts',
          'app/util/bar.test.ts',
        ]);
      },
    );

    it.each(['app/util/removedModule.ts', 'app/animations/fox.riv'])(
      'falls back to full suite when %s is deleted',
      (deletedPath) => {
        const result = resolveUnitTestMode({
          eventName: 'pull_request',
          diffEntries: [{ status: 'D', path: deletedPath }],
        });

        expect(result.mode).toBe('full');
      },
    );

    it('stays selective when a test, mocked asset, or doc is deleted', () => {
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
      'scripts/react-compiler.js',
      'tsconfig.json',
      'coverage-thresholds.json',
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

    it('disables coverage in selective mode when coverageFlag is --coverage=false (merge_group)', () => {
      const args = buildJestArgs({
        mode: 'selective',
        changedFiles: ['app/util/foo.ts'],
        shard: '1',
        totalShards: '10',
        outputFile: 'tests/results/unit-test-results-1.json',
        isNamespaceRunner: false,
        coverageFlag: '--coverage=false',
      });

      expect(args).toContain('--coverage=false');
      expect(args).not.toContain('--coverage=true');
    });

    it('disables coverage in selective mode when no app/ source files changed', () => {
      const args = buildJestArgs({
        mode: 'selective',
        changedFiles: ['.github/scripts/selective-unit-tests.mjs'],
        shard: '1',
        totalShards: '10',
        outputFile: 'tests/results/unit-test-results-1.json',
        isNamespaceRunner: false,
      });

      expect(args).toContain('--coverage=false');
      expect(args).not.toContain('--coverage=true');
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

  describe('testSetup.js dependency triggers', () => {
    let fixtureRoot: string;

    const writeFixture = (relPath: string, content = '') => {
      const absPath = path.join(fixtureRoot, relPath);
      fs.mkdirSync(path.dirname(absPath), { recursive: true });
      fs.writeFileSync(absPath, content);
    };

    beforeEach(() => {
      fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'setup-deps-'));
      writeFixture(
        'app/util/test/testSetup.js',
        [
          "import { mockTheme } from '../theme';",
          "const { helper = () => {} } = require('../../core/Helper');",
          "const { createMock } = require('./setupHelper');",
          "import PlatformMod from '../../core/PlatformMod';",
          "const lazyFn = () => {\n  const m = require('../../core/LazyInFn');\n  return m;\n};",
          "jest.mock('../../core/Automocked');",
          "jest.mock('../../core/Factory', () => ({}));",
        ].join('\n'),
      );
      writeFixture(
        'app/util/test/setupHelper.ts',
        [
          "import { viaHarness } from '../analytics/ViaHarness';",
          "export const exportedReq = require('../analytics/ExportedReq');",
          "import './testSetup';",
        ].join('\n'),
      );
      writeFixture('app/util/analytics/ViaHarness.ts', 'export const viaHarness = 1;');
      writeFixture('app/util/analytics/ExportedReq.cjs', "module.exports = require('./ForwardedLeaf.cjs');");
      writeFixture('app/util/analytics/ForwardedLeaf.cjs', 'module.exports = 1;');
      writeFixture(
        'app/util/theme/index.ts',
        [
          "import Device from '../device';",
          "import type { Unused } from '../../core/TypeOnly';",
          "export * from './models';",
        ].join('\n'),
      );
      writeFixture('app/util/theme/models.ts', "import './index';\nexport const x = 1;");
      writeFixture('app/util/theme/index.test.ts', "import './index';");
      writeFixture(
        'app/util/device/index.js',
        "const value = require('../helpers/value');",
      );
      writeFixture('app/util/helpers/value.ts', 'export default 1;');
      writeFixture('app/core/Helper.ts', "import Deep from './Deep';");
      writeFixture('app/core/Deep.ts', 'export default 1;');
      writeFixture('app/core/PlatformMod.ts', 'export default "base";');
      writeFixture('app/core/PlatformMod.ios.ts', 'export default "ios";');
      writeFixture('app/core/PlatformMod.android.ts', 'export default "android";');
      writeFixture('app/core/LazyInFn.ts', 'export default 1;');
      writeFixture('app/core/Automocked.ts', 'export default 1;');
      writeFixture('app/core/Factory.ts', 'export default 1;');
      writeFixture('app/core/TypeOnly.ts', 'export type Unused = 1;');
    });

    afterEach(() => {
      fs.rmSync(fixtureRoot, { recursive: true, force: true });
    });

    it('follows top-level imports transitively, including through app/util/test helpers, cycles, destructuring defaults, export requires, and platform suffixes alongside base files', () => {
      const triggers = getSetupFileDependencyTriggers(fixtureRoot);

      expect(triggers).toEqual([
        'app/core/Deep.ts',
        'app/core/Helper.ts',
        'app/core/PlatformMod.android.ts',
        'app/core/PlatformMod.ios.ts',
        'app/core/PlatformMod.ts',
        'app/util/analytics/ExportedReq.cjs',
        'app/util/analytics/ForwardedLeaf.cjs',
        'app/util/analytics/ViaHarness.ts',
        'app/util/device/index.js',
        'app/util/helpers/value.ts',
        'app/util/theme/index.ts',
        'app/util/theme/models.ts',
      ]);
    });

    it('excludes lazy mocks, function-scoped requires, type-only imports, test files, and app/util/test harness files', () => {
      const triggers = getSetupFileDependencyTriggers(fixtureRoot);

      expect(triggers).not.toContain('app/core/Automocked.ts');
      expect(triggers).not.toContain('app/core/Factory.ts');
      expect(triggers).not.toContain('app/core/LazyInFn.ts');
      expect(triggers).not.toContain('app/core/TypeOnly.ts');
      expect(triggers).not.toContain('app/util/theme/index.test.ts');
      expect(triggers).not.toContain('app/util/test/testSetup.js');
      expect(triggers).not.toContain('app/util/test/setupHelper.ts');
    });

    it('discovers the real repo dependencies loaded by testSetup.js', () => {
      const triggers = getSetupFileDependencyTriggers();

      expect(triggers).toEqual(
        expect.arrayContaining([
          'app/util/analytics/AnalyticsEventBuilder.ts',
          'app/util/analytics/filterUndefinedValues.ts',
          'app/util/theme/index.ts',
          'app/util/device/index.js',
        ]),
      );
      expect(triggers.some((file) => file.startsWith('app/util/test/'))).toBe(
        false,
      );
    });

    it('triggers full suite when a transitive testSetup.js dependency changes', () => {
      const result = resolveUnitTestMode({
        eventName: 'pull_request',
        diffEntries: [{ status: 'M', path: 'app/util/device/index.js' }],
        setupDependencyTriggers: ['app/util/device/index.js'],
      });

      expect(result.mode).toBe('full');
      expect(result.reason).toContain('testSetup.js dependency');
    });

    it.each([
      ['app/util/theme/index.ts', true],
      ['app/util/theme/index.test.ts', false],
    ])('matchesSetupFileDependency(%s) returns %s', (filePath, expected) => {
      expect(
        matchesSetupFileDependency(filePath, ['app/util/theme/index.ts']),
      ).toBe(expected);
    });
  });

  describe('non-app contract tests on workflow and smoke-appium changes', () => {
    it('collects non-app unit tests while excluding integration and llm-workflow suites', () => {
      const tests = collectNonAppContractTests();

      expect(tests.length).toBeGreaterThan(0);
      expect(tests).toContain('.github/scripts/selective-unit-tests.test.ts');
      expect(
        tests.some((file) => file.startsWith('tests/integration/')),
      ).toBe(false);
      expect(
        tests.some((file) => file.startsWith('tests/llm-workflow/')),
      ).toBe(false);
    });

    it.each([
      '.github/workflows/ci.yml',
      'tests/smoke-appium/specs/send.spec.ts',
    ])(
      'appends contract tests in selective mode when %s changes',
      (changedPath) => {
        const result = resolveUnitTestMode({
          eventName: 'pull_request',
          diffEntries: [{ status: 'M', path: changedPath }],
          setupDependencyTriggers: [],
          contractTests: [
            'tests/analytics/official-rc-attribution-contract.test.ts',
            '.github/scripts/selective-unit-tests.test.ts',
          ],
        });

        expect(result.mode).toBe('selective');
        expect(result.changedFiles).toEqual([
          changedPath,
          'tests/analytics/official-rc-attribution-contract.test.ts',
          '.github/scripts/selective-unit-tests.test.ts',
        ]);
      },
    );
  });
});
