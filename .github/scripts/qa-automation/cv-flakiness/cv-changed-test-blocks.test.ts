import { writeFileSync } from 'node:fs';
import path from 'node:path';

import {
  buildTestNamePattern,
  changedTestBlockNames,
  extractTestBlocks,
  parsePatchAddedLines,
  planChangedBlocks,
} from './cv-changed-test-blocks.mjs';
import { cleanupTempDirs, newTempDir } from './test-helpers';

describe('parsePatchAddedLines', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = newTempDir('cv-changed-blocks-');
  });

  afterEach(() => {
    cleanupTempDirs();
  });

  it('collects the added new-file line numbers across hunks', () => {
    const patch = `--- a/File.view.test.tsx
+++ b/File.view.test.tsx
@@ -2,6 +2,8 @@
 context one
-removed line
+added at 3
+added at 4
 context two
@@ -20,3 +22,3 @@
 context three
+added at 23
 context four
`;

    expect(parsePatchAddedLines(patch)).toEqual([3, 4, 23]);
  });

  it('returns no lines for an empty patch', () => {
    expect(parsePatchAddedLines('')).toEqual([]);
    expect(parsePatchAddedLines(undefined)).toEqual([]);
  });

  it('counts an empty context line toward the new-file numbering', () => {
    const patch = `@@ -1,3 +1,4 @@
-first
+first edited

+last
`;
    // "first edited" is new line 1, the empty context line is line 2, and the added "last" is line 3.
    expect(parsePatchAddedLines(patch)).toEqual([1, 3]);
  });
});

describe('extractTestBlocks', () => {
  it('collects plain it and test blocks with their ranges', () => {
    const source = [
      "describe('wrapper', () => {",
      "  it('first test', () => {",
      '    expect(1).toBe(1);',
      '  });',
      "  test('second test', async () => {",
      "    await findByTestId('x');",
      '  });',
      '});',
    ].join('\n');

    const { blocks, parseFailed } = extractTestBlocks(source);

    expect(parseFailed).toBe(false);
    expect(blocks.map((block) => block.name)).toEqual(['first test', 'second test']);
    expect(blocks[0]).toEqual({ startLine: 2, endLine: 4, name: 'first test' });
    expect(blocks[1]).toEqual({ startLine: 5, endLine: 7, name: 'second test' });
  });

  it('collects it.each blocks from the table and tagged-template forms', () => {
    const source = [
      "it.each([['a'], ['b']])('shows %s once', () => {});",
      "it.each`table`('renders %s', () => {});",
      "it.each(['x'])('%s', () => {});",
    ].join('\n');

    const { blocks } = extractTestBlocks(source);

    expect(blocks.map((block) => block.name)).toEqual([
      'shows %s once',
      'renders %s',
      '%s',
    ]);
  });

  it('collects modifier forms and leaves skip and todo out', () => {
    const source = [
      "it.skip('never runs', () => {});",
      "it.only('runs focused', () => {});",
      "test.failing('expected to fail', () => {});",
      "it.todo('placeholder');",
    ].join('\n');

    const { blocks } = extractTestBlocks(source);

    expect(blocks.map((block) => block.name)).toEqual(['runs focused', 'expected to fail']);
  });

  it('marks computed titles as undeterminable', () => {
    const source = [
      "it(`renders ${name}`, () => {});",
      "it(nameVariable, () => {});",
      "it('static', () => {});",
    ].join('\n');

    const { blocks } = extractTestBlocks(source);

    expect(blocks.map((block) => block.name)).toEqual([null, null, 'static']);
  });
});

describe('changedTestBlockNames', () => {
  const source = [
    "it('first test', () => {});",
    '',
    "it('second test', async () => {",
    "  await findByTestId('value');",
    '});',
    '',
    "it('third test', () => {});",
  ].join('\n');

  it('returns the names of blocks the added lines touch', () => {
    const { names, hasUndeterminable, parseFailed } = changedTestBlockNames(source, [3, 5]);

    expect(names).toEqual(['second test']);
    expect(hasUndeterminable).toBe(false);
    expect(parseFailed).toBe(false);
  });

  it('spans the whole block, callback included', () => {
    const { names } = changedTestBlockNames(source, [4]);

    expect(names).toEqual(['second test']);
  });

  it('returns every name when every block is added', () => {
    const { names } = changedTestBlockNames(source, [1, 2, 3, 4, 5, 6, 7]);

    expect(names).toEqual(['first test', 'second test', 'third test']);
  });

  it('flags undeterminable changed blocks without adding their name', () => {
    const { names, hasUndeterminable } = changedTestBlockNames(
      "it('kept', () => {});\nit(nameVariable, () => {});",
      [1, 2],
    );

    expect(names).toEqual(['kept']);
    expect(hasUndeterminable).toBe(true);
  });

  it('returns no names when no block is touched', () => {
    const { names, hasUndeterminable } = changedTestBlockNames(source, []);

    expect(names).toEqual([]);
    expect(hasUndeterminable).toBe(false);
  });
});

describe('buildTestNamePattern', () => {
  it('escapes regex metacharacters in titles', () => {
    const pattern = buildTestNamePattern([
      'shows (failed) deposit status 100% and removes it on the next visit',
    ]);

    expect(pattern).toBe(
      'shows \\(failed\\) deposit status 100% and removes it on the next visit',
    );
    expect(new RegExp(pattern ?? '').test('shows (failed) deposit status 100% and removes it on the next visit')).toBe(
      true,
    );
  });

  it('turns it.each placeholders into wildcards', () => {
    const pattern = buildTestNamePattern(['shows %s deposit status once']);

    expect(pattern).toBe('shows .* deposit status once');
    expect(new RegExp(pattern ?? '').test('shows failed deposit status once')).toBe(true);
    expect(new RegExp(pattern ?? '').test('shows cancelled deposit status once')).toBe(true);
  });

  it('keeps %% as a literal percent', () => {
    const pattern = buildTestNamePattern(['grows 100%% week over week']);

    expect(new RegExp(pattern ?? '').test('grows 100% week over week')).toBe(true);
  });

  it('rejects a name with no static text to target', () => {
    expect(buildTestNamePattern(['%s'])).toBe(null);
    expect(buildTestNamePattern(['%s %s'])).toBe(null);
  });
});

describe('planChangedBlocks', () => {
  const options = { maxChangedBlocksPerFile: 25 };
  const source = [
    "it('first test', () => {});",
    '',
    "it('second test', async () => {",
    "  await findByTestId('value');",
    '});',
  ].join('\n');

  const patch = `--- a/File.view.test.tsx
+++ b/File.view.test.tsx
@@ -3,3 +3,3 @@
-it('second test', () => {
+it('second test', async () => {
   await findByTestId('value');
 });
`;

  it('plans a pattern for a modified file with readable changed blocks', () => {
    const dir = newTempDir('cv-blocks-');
    const filePath = path.join(dir, 'File.view.test.tsx');
    writeFileSync(filePath, source);

    const planned = planChangedBlocks({ status: 'modified', patch }, filePath, options);

    expect(planned.names).toEqual(['second test']);
    expect(planned.pattern).toBe('second test');
  });

  it('falls back for an added file', () => {
    const planned = planChangedBlocks(
      { status: 'added', patch },
      '/repo/does-not-exist.view.test.tsx',
      options,
    );

    expect(planned.pattern).toBe(null);
    expect(planned.reason).toBe('');
  });

  it('falls back with a reason when the patch is missing', () => {
    const planned = planChangedBlocks(
      { status: 'modified', patch: undefined },
      '/repo/does-not-exist.view.test.tsx',
      options,
    );

    expect(planned.pattern).toBe(null);
    expect(planned.reason).toBe('the PR diff is too large to read');
  });

  it('falls back when the source does not parse', () => {
    const dir = newTempDir('cv-blocks-');
    const filePath = path.join(dir, 'Broken.view.test.tsx');
    writeFileSync(filePath, 'it(broken');

    const planned = planChangedBlocks(
      { status: 'modified', patch: '@@ -1,1 +1,1 @@\n+it(' },
      filePath,
      options,
    );

    expect(planned.pattern).toBe(null);
    expect(planned.reason).toBe('the source does not parse');
  });
  it('falls back when a changed block has no static title', () => {
    const dir = newTempDir('cv-blocks-');
    const filePath = path.join(dir, 'Computed.view.test.tsx');
    writeFileSync(filePath, "it('kept', () => {});\nit(`runs ${name}`, () => {});");

    const planned = planChangedBlocks(
      {
        status: 'modified',
        patch: '@@ -1,2 +1,2 @@\n it(\'kept\', () => {});\n+it(`runs ${name}`, () => {});',
      },
      filePath,
      options,
    );

    expect(planned.pattern).toBe(null);
    expect(planned.reason).toBe('a changed it block has no static title');
  });

  it('falls back when the added lines touch no it block', () => {
    const dir = newTempDir('cv-blocks-');
    const filePath = path.join(dir, 'Imports.view.test.tsx');
    writeFileSync(
      filePath,
      ["it('first test', () => {});", '', "it('second test', () => {});"].join('\n'),
    );

    const planned = planChangedBlocks(
      {
        status: 'modified',
        patch:
          "@@ -1,2 +1,3 @@\n it('first test', () => {});\n+import something from 'somewhere';\n",
      },
      filePath,
      options,
    );

    expect(planned.pattern).toBe(null);
    expect(planned.reason).toBe('no it block among the added lines');
  });

  it('falls back when there are more changed blocks than the cap', () => {
    const dir = newTempDir('cv-blocks-');
    const filePath = path.join(dir, 'Many.view.test.tsx');
    writeFileSync(
      filePath,
      "it('first test', () => {});\nit('second test', () => {});\nit('third test', () => {});",
    );

    const planned = planChangedBlocks(
      {
        status: 'modified',
        patch:
          "@@ -1,3 +1,3 @@\n it('first test', () => {});\n-it('second test', () => {});\n+it('second test changed', () => {});\n-it('third test', () => {});\n+it('third test changed', () => {});",
      },
      filePath,
      { maxChangedBlocksPerFile: 1 },
    );

    expect(planned.pattern).toBe(null);
    expect(planned.reason).toBe('more than 1 changed it blocks');
  });
});
