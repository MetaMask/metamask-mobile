import { execFileSync } from 'node:child_process';
import path from 'node:path';

const privateImport = "import '#app/core/Social/queries/queryKeys';";
const fixtureImport = "import '#app/core/Social/testUtils';";
const cases = [
  {
    name: 'rejects a private alias import from Engine',
    filePath: 'app/core/Engine/types.ts',
    source: privateImport,
    error: 'instead of its internal modules',
  },
  {
    name: 'rejects a relative re-export from a route',
    filePath: 'app/components/Views/Wallet/SocialBoundaryFixture.tsx',
    source: "export * from '../../../core/Social/queries/queryKeys';",
    error: 'instead of its internal modules',
  },
  {
    name: 'rejects a dynamic import of an internal module',
    filePath: 'app/util/haptics/SocialBoundaryFixture.ts',
    source: "void import('#app/core/Social/queries/queryKeys');",
    error: 'instead of its internal modules',
  },
  {
    name: 'rejects a private import from test infrastructure',
    filePath: 'tests/integration/harnesses/social/index.ts',
    source: privateImport,
    error: 'instead of its internal modules',
  },
  {
    name: 'rejects test fixtures in production app code',
    filePath: 'app/core/Engine/types.ts',
    source: fixtureImport,
    error: 'is for tests only',
  },
  {
    name: 'allows the public barrel from Engine',
    filePath: 'app/core/Engine/types.ts',
    source: "import '#app/core/Social';",
  },
  {
    name: 'allows internal relative imports inside Social',
    filePath: 'app/core/Social/session/lifecycle.ts',
    source: "import '../queries/queryKeys';",
  },
  {
    name: 'allows fixtures in co-located tests',
    filePath: 'app/core/Engine/Engine.test.ts',
    source: fixtureImport,
  },
  {
    name: 'allows fixtures in test infrastructure',
    filePath: 'tests/integration/harnesses/social/index.ts',
    source: fixtureImport,
  },
];

describe('Social import boundary', () => {
  let diagnostics: string[][];

  beforeAll(() => {
    // Load the real flat config in Node, outside Jest's VM.
    const script = `
      import { ESLint } from 'eslint';
      const eslint = new ESLint({
        ruleFilter: ({ ruleId }) => ruleId === 'import-x/no-restricted-paths',
      });
      const diagnostics = [];
      for (const { source, filePath } of ${JSON.stringify(cases)}) {
        const [result] = await eslint.lintText(source, { filePath });
        diagnostics.push(result.messages.map(({ message }) => message));
      }
      process.stdout.write(JSON.stringify(diagnostics));
    `;

    const output = execFileSync(
      process.execPath,
      ['--input-type=module', '-e', script],
      { cwd: path.join(__dirname, '..'), encoding: 'utf8' },
    );

    diagnostics = JSON.parse(output) as string[][];
  });

  it.each(cases.map((probe, index) => ({ ...probe, index })))(
    '$name',
    ({ error, index }) => {
      expect(diagnostics[index]).toEqual(
        error === undefined ? [] : [expect.stringContaining(error)],
      );
    },
  );
});
