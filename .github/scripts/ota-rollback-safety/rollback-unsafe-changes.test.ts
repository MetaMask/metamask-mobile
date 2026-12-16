import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  CONTROLLER_PACKAGE_PATTERN,
  extractControllerResolutions,
  findControllerVersionChanges,
  findRollbackUnsafeChanges,
  formatPublishReport,
  main,
  runPublishReport,
} from './rollback-unsafe-changes';

const lockEntry = (descriptor: string, resolution: string): string =>
  [
    `"${descriptor}":`,
    `  version: 0.0.0`,
    `  resolution: "${resolution}"`,
    `  languageName: node`,
    '',
  ].join('\n');

const TRANSACTION_74 = lockEntry(
  '@metamask/transaction-controller@npm:^74.9.0',
  '@metamask/transaction-controller@npm:74.9.0',
);
const TRANSACTION_75 = lockEntry(
  '@metamask/transaction-controller@npm:^75.0.0',
  '@metamask/transaction-controller@npm:75.0.0',
);
const TRANSACTION_74_PATCHED = lockEntry(
  '@metamask/transaction-controller@patch:@metamask/transaction-controller@npm%3A74.9.0#~/.yarn/patches/tc.patch',
  '@metamask/transaction-controller@patch:@metamask/transaction-controller@npm%3A74.9.0#~/.yarn/patches/tc.patch::version=74.9.0&hash=abc123',
);
const TRANSACTION_74_REPATCHED = lockEntry(
  '@metamask/transaction-controller@patch:@metamask/transaction-controller@npm%3A74.9.0#~/.yarn/patches/tc.patch',
  '@metamask/transaction-controller@patch:@metamask/transaction-controller@npm%3A74.9.0#~/.yarn/patches/tc.patch::version=74.9.0&hash=def456',
);
const BASE_CONTROLLER_9 = lockEntry(
  '@metamask/base-controller@npm:^9.0.0',
  '@metamask/base-controller@npm:9.0.0',
);
const BASE_CONTROLLER_8 = lockEntry(
  '@metamask/base-controller@npm:^8.4.0',
  '@metamask/base-controller@npm:8.4.0',
);
const AI_CONTROLLERS_2 = lockEntry(
  '@metamask/ai-controllers@npm:^2.0.0',
  '@metamask/ai-controllers@npm:2.0.0',
);
const UTILS_11 = lockEntry('@metamask/utils@npm:^11.0.0', '@metamask/utils@npm:11.0.0');
const UTILS_12 = lockEntry('@metamask/utils@npm:^12.0.0', '@metamask/utils@npm:12.0.0');
const WORKSPACE = lockEntry('metamask@workspace:.', 'metamask@workspace:.');

const lockfile = (...entries: string[]): string =>
  ['__metadata:', '  version: 8', '', ...entries].join('\n');

describe('rollback-unsafe-changes', () => {
  describe('findRollbackUnsafeChanges', () => {
    it.each([
      ['app/store/migrations/150.ts', 'migration'],
      ['app/store/migrations/index.ts', 'migration'],
      ['app/store/migrations/migration-data/150.json', 'migration'],
      ['app/store/persistConfig/index.ts', 'persist-config'],
    ])('flags %s as %s', (path, ruleId) => {
      const result = findRollbackUnsafeChanges([path]);

      expect(result).toStrictEqual([{ path, ruleId }]);
    });

    it.each([
      'app/store/migrations/150.test.ts',
      'app/store/migrations/__snapshots__/150.test.ts.snap',
      'app/store/persistConfig/persistConfig.test.ts',
      'app/store/persistConfig/STATE_FLOW_DOCUMENTATION.md',
      'app/components/Views/Wallet/index.tsx',
      'app/store/index.ts',
    ])('ignores %s', (path) => {
      const result = findRollbackUnsafeChanges([path]);

      expect(result).toStrictEqual([]);
    });

    it('flags a deleted migration path, since the diff lists deleted files', () => {
      const changedFiles = ['app/store/migrations/149.ts'];

      const result = findRollbackUnsafeChanges(changedFiles);

      expect(result).toStrictEqual([
        { path: 'app/store/migrations/149.ts', ruleId: 'migration' },
      ]);
    });

    it('returns nothing for empty input and blank lines', () => {
      const changedFiles = ['', '  ', '\n'];

      const result = findRollbackUnsafeChanges(changedFiles);

      expect(result).toStrictEqual([]);
    });

    it('returns findings sorted by path', () => {
      const changedFiles = [
        'app/store/persistConfig/index.ts',
        'app/store/migrations/151.ts',
        'app/components/Foo.tsx',
        'app/store/migrations/150.ts',
      ];

      const result = findRollbackUnsafeChanges(changedFiles);

      expect(result.map(({ path }) => path)).toStrictEqual([
        'app/store/migrations/150.ts',
        'app/store/migrations/151.ts',
        'app/store/persistConfig/index.ts',
      ]);
    });
  });

  describe('CONTROLLER_PACKAGE_PATTERN', () => {
    it.each([
      ['@metamask/transaction-controller', true],
      ['@metamask/base-controller', true],
      ['@metamask/ai-controllers', true],
      ['@metamask/utils', false],
      ['@metamask/controller-utils', false],
      ['@other/transaction-controller', false],
    ])('matches %s: %s', (name, expected) => {
      const result = CONTROLLER_PACKAGE_PATTERN.test(name);

      expect(result).toBe(expected);
    });
  });

  describe('extractControllerResolutions', () => {
    it('keeps controller packages and their full resolution strings', () => {
      const lock = lockfile(TRANSACTION_74, AI_CONTROLLERS_2, UTILS_11, WORKSPACE);

      const result = extractControllerResolutions(lock);

      expect(result).toStrictEqual(
        new Map([
          [
            '@metamask/ai-controllers',
            new Set(['@metamask/ai-controllers@npm:2.0.0']),
          ],
          [
            '@metamask/transaction-controller',
            new Set(['@metamask/transaction-controller@npm:74.9.0']),
          ],
        ]),
      );
    });

    it('groups more than one resolved copy of the same package', () => {
      const lock = lockfile(BASE_CONTROLLER_8, BASE_CONTROLLER_9);

      const result = extractControllerResolutions(lock);

      expect(result.get('@metamask/base-controller')).toStrictEqual(
        new Set([
          '@metamask/base-controller@npm:8.4.0',
          '@metamask/base-controller@npm:9.0.0',
        ]),
      );
    });
  });

  describe('findControllerVersionChanges', () => {
    it('flags a version bump with before and after', () => {
      const base = lockfile(TRANSACTION_74, BASE_CONTROLLER_9);
      const head = lockfile(TRANSACTION_75, BASE_CONTROLLER_9);

      const result = findControllerVersionChanges(base, head);

      expect(result).toStrictEqual([
        {
          name: '@metamask/transaction-controller',
          before: ['@metamask/transaction-controller@npm:74.9.0'],
          after: ['@metamask/transaction-controller@npm:75.0.0'],
        },
      ]);
    });

    it('flags a patch hash change at the same version', () => {
      const base = lockfile(TRANSACTION_74_PATCHED);
      const head = lockfile(TRANSACTION_74_REPATCHED);

      const result = findControllerVersionChanges(base, head);

      expect(result).toHaveLength(1);
      expect(result[0].before[0]).toContain('hash=abc123');
      expect(result[0].after[0]).toContain('hash=def456');
    });

    it('flags an added controller package with an empty before list', () => {
      const base = lockfile(BASE_CONTROLLER_9);
      const head = lockfile(BASE_CONTROLLER_9, AI_CONTROLLERS_2);

      const result = findControllerVersionChanges(base, head);

      expect(result).toStrictEqual([
        {
          name: '@metamask/ai-controllers',
          before: [],
          after: ['@metamask/ai-controllers@npm:2.0.0'],
        },
      ]);
    });

    it('flags a removed controller package with an empty after list', () => {
      const base = lockfile(BASE_CONTROLLER_9, AI_CONTROLLERS_2);
      const head = lockfile(BASE_CONTROLLER_9);

      const result = findControllerVersionChanges(base, head);

      expect(result).toStrictEqual([
        {
          name: '@metamask/ai-controllers',
          before: ['@metamask/ai-controllers@npm:2.0.0'],
          after: [],
        },
      ]);
    });

    it('flags a second transitive copy of a controller', () => {
      const base = lockfile(BASE_CONTROLLER_9);
      const head = lockfile(BASE_CONTROLLER_8, BASE_CONTROLLER_9);

      const result = findControllerVersionChanges(base, head);

      expect(result).toStrictEqual([
        {
          name: '@metamask/base-controller',
          before: ['@metamask/base-controller@npm:9.0.0'],
          after: [
            '@metamask/base-controller@npm:8.4.0',
            '@metamask/base-controller@npm:9.0.0',
          ],
        },
      ]);
    });

    it('ignores a non-controller @metamask package bump', () => {
      const base = lockfile(TRANSACTION_74, UTILS_11);
      const head = lockfile(TRANSACTION_74, UTILS_12);

      const result = findControllerVersionChanges(base, head);

      expect(result).toStrictEqual([]);
    });

    it('returns nothing for identical lockfiles', () => {
      const lock = lockfile(TRANSACTION_74, BASE_CONTROLLER_9, AI_CONTROLLERS_2);

      const result = findControllerVersionChanges(lock, lock);

      expect(result).toStrictEqual([]);
    });

    it.each([
      ['base', lockfile(UTILS_11), lockfile(TRANSACTION_74), /base yarn\.lock/u],
      ['OTA', lockfile(TRANSACTION_74), '', /OTA yarn\.lock/u],
    ])(
      'throws a read error when the %s lockfile has no controller resolutions',
      (_label, base, head, message) => {
        const act = () => findControllerVersionChanges(base, head);

        expect(act).toThrow(message);
      },
    );
  });

  describe('formatPublishReport', () => {
    it('returns no annotation and a clean summary naming the base ref', () => {
      const input = { baseRef: 'v8.23.0', paths: [], controllers: [] };

      const result = formatPublishReport(input);

      expect(result.annotation).toBeNull();
      expect(result.summary).toContain('No migration, persist-config, or controller version changes');
      expect(result.summary).toContain('`v8.23.0`');
    });

    it.each([
      ['v8.23.0', 'the store version'],
      ['main', 'the base ref'],
      ['release/8.23.0', 'the base ref'],
      ['v8.23.0-rc', 'the base ref'],
      ['8.23.0', 'the base ref'],
    ])('calls %s %s', (baseRef, label) => {
      const input = {
        baseRef,
        paths: [{ path: 'app/store/migrations/150.ts', ruleId: 'migration' }],
        controllers: [],
      };

      const result = formatPublishReport(input);

      expect(result.annotation).toBe(
        `Rolling this OTA back to ${label} (${baseRef}) is not safe: 1 migration file. See the run summary.`,
      );
      expect(result.summary).toContain(
        `Rolling this OTA back to ${label} (\`${baseRef}\`) is not safe.`,
      );
    });

    it('names the base ref in the clean and error summaries for a non-tag ref', () => {
      const clean = { baseRef: 'main', paths: [], controllers: [] };
      const failed = { baseRef: 'main', error: 'Could not fetch the base ref.' };

      const cleanResult = formatPublishReport(clean);
      const failedResult = formatPublishReport(failed);

      expect(cleanResult.summary).toContain('since the base ref (`main`)');
      expect(failedResult.annotation).toContain(
        'Could not check rollback safety against the base ref (main)',
      );
    });

    it('returns an annotation with counts and a summary listing every finding', () => {
      const input = {
        baseRef: 'v8.23.0',
        paths: [
          { path: 'app/store/migrations/150.ts', ruleId: 'migration' },
          { path: 'app/store/migrations/151.ts', ruleId: 'migration' },
          { path: 'app/store/persistConfig/index.ts', ruleId: 'persist-config' },
        ],
        controllers: [
          {
            name: '@metamask/transaction-controller',
            before: ['@metamask/transaction-controller@npm:74.9.0'],
            after: ['@metamask/transaction-controller@npm:75.0.0'],
          },
        ],
      };

      const result = formatPublishReport(input);

      expect(result.annotation).toBe(
        'Rolling this OTA back to the store version (v8.23.0) is not safe: 2 migration files, 1 persist-config file, 1 controller change. See the run summary.',
      );
      expect(result.summary).toContain('| `app/store/migrations/150.ts` | Persisted-state migration |');
      expect(result.summary).toContain('| `app/store/persistConfig/index.ts` | Persist config |');
      expect(result.summary).toContain(
        '| `@metamask/transaction-controller` | `@metamask/transaction-controller@npm:74.9.0` | `@metamask/transaction-controller@npm:75.0.0` |',
      );
      expect(result.summary).toContain('may come from an earlier OTA');
    });

    it('shows _none_ for the empty side of an added controller', () => {
      const input = {
        baseRef: 'v8.23.0',
        paths: [],
        controllers: [
          {
            name: '@metamask/ai-controllers',
            before: [],
            after: ['@metamask/ai-controllers@npm:2.0.0'],
          },
        ],
      };

      const result = formatPublishReport(input);

      expect(result.annotation).toContain('1 controller change.');
      expect(result.summary).toContain('| `@metamask/ai-controllers` | _none_ |');
    });

    it('returns a could-not-check annotation and summary on error', () => {
      const input = { baseRef: 'v8.23.0', error: 'Could not fetch the base ref.\nDetails' };

      const result = formatPublishReport(input);

      expect(result.annotation).toBe(
        'Could not check rollback safety against the store version (v8.23.0): Could not fetch the base ref. Details The publish continues.',
      );
      expect(result.summary).toContain('**Error:** Could not fetch the base ref. Details');
    });
  });

  describe('runPublishReport', () => {
    let dir: string;
    let logSpy: jest.SpyInstance;

    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'rollback-safety-'));
      logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    });

    afterEach(() => {
      logSpy.mockRestore();
      rmSync(dir, { recursive: true, force: true });
    });

    const writeInputs = (changedFiles: string, baseLock: string, headLock: string) => {
      const paths = {
        CHANGED_FILES_PATH: join(dir, 'changed-files.txt'),
        BASE_YARN_LOCK_PATH: join(dir, 'base-yarn.lock'),
        HEAD_YARN_LOCK_PATH: join(dir, 'head-yarn.lock'),
        GITHUB_OUTPUT: join(dir, 'output'),
        GITHUB_STEP_SUMMARY: join(dir, 'summary'),
      };
      writeFileSync(paths.CHANGED_FILES_PATH, changedFiles);
      writeFileSync(paths.BASE_YARN_LOCK_PATH, baseLock);
      writeFileSync(paths.HEAD_YARN_LOCK_PATH, headLock);
      writeFileSync(paths.GITHUB_OUTPUT, '');
      writeFileSync(paths.GITHUB_STEP_SUMMARY, '');
      return paths;
    };

    it('writes rollback_unsafe=true, a warning, and the summary for findings', () => {
      const paths = writeInputs(
        'app/store/migrations/150.ts\napp/components/Foo.tsx\n',
        lockfile(TRANSACTION_74),
        lockfile(TRANSACTION_74),
      );

      const exitCode = runPublishReport({ ...paths, BASE_BRANCH_REF: 'v8.23.0' });

      expect(exitCode).toBe(0);
      expect(readFileSync(paths.GITHUB_OUTPUT, 'utf8')).toBe('rollback_unsafe=true\n');
      expect(logSpy).toHaveBeenCalledWith(
        expect.stringMatching(/^::warning title=OTA rollback safety::Rolling this OTA back/u),
      );
      expect(readFileSync(paths.GITHUB_STEP_SUMMARY, 'utf8')).toContain('app/store/migrations/150.ts');
    });

    it('writes rollback_unsafe=false and no warning when nothing changed', () => {
      const paths = writeInputs(
        'app/components/Foo.tsx\n',
        lockfile(TRANSACTION_74),
        lockfile(TRANSACTION_74),
      );

      const exitCode = runPublishReport({ ...paths, BASE_BRANCH_REF: 'v8.23.0' });

      expect(exitCode).toBe(0);
      expect(readFileSync(paths.GITHUB_OUTPUT, 'utf8')).toBe('rollback_unsafe=false\n');
      expect(logSpy).not.toHaveBeenCalledWith(expect.stringContaining('::warning'));
    });

    it('writes rollback_unsafe=unknown and exits 0 when CHECK_ERROR is set', () => {
      const paths = writeInputs('', '', '');

      const exitCode = runPublishReport({
        ...paths,
        BASE_BRANCH_REF: 'v8.23.0',
        CHECK_ERROR: 'Could not fetch the base ref.',
      });

      expect(exitCode).toBe(0);
      expect(readFileSync(paths.GITHUB_OUTPUT, 'utf8')).toBe('rollback_unsafe=unknown\n');
      expect(readFileSync(paths.GITHUB_STEP_SUMMARY, 'utf8')).toContain('Could not fetch the base ref.');
    });

    it('writes rollback_unsafe=unknown and exits 0 when a lockfile has no controllers', () => {
      const paths = writeInputs('app/components/Foo.tsx\n', '', lockfile(TRANSACTION_74));

      const exitCode = runPublishReport({ ...paths, BASE_BRANCH_REF: 'v8.23.0' });

      expect(exitCode).toBe(0);
      expect(readFileSync(paths.GITHUB_OUTPUT, 'utf8')).toBe('rollback_unsafe=unknown\n');
      expect(readFileSync(paths.GITHUB_STEP_SUMMARY, 'utf8')).toContain('no controller resolutions');
    });

    it('writes rollback_unsafe=unknown and exits 0 when an input file is missing', () => {
      const paths = writeInputs('', '', '');

      const exitCode = runPublishReport({
        ...paths,
        BASE_BRANCH_REF: 'v8.23.0',
        CHANGED_FILES_PATH: join(dir, 'missing.txt'),
      });

      expect(exitCode).toBe(0);
      expect(readFileSync(paths.GITHUB_OUTPUT, 'utf8')).toBe('rollback_unsafe=unknown\n');
    });
  });

  describe('main', () => {
    it('returns 1 for an unknown command', () => {
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      const exitCode = main(['node', 'script', 'unknown'], {});

      expect(exitCode).toBe(1);
      errorSpy.mockRestore();
    });
  });
});
