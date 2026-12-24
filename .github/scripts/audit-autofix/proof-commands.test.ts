import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { proofCommands } from './proof-commands.ts';

describe('proofCommands', () => {
  it('maps lint shards and script jobs to their yarn commands', () => {
    const result = proofCommands([
      { name: 'Run lint (2)', kind: 'lint' },
      { name: 'Run lint (2)', kind: 'lint-heap' },
      { name: 'Run `lint:tsc`', kind: 'lint' },
      { name: 'Run `test:depcheck`', kind: 'depcheck' },
    ]);

    expect(result).toEqual([
      ['lint:shard', '--shard', '2', '--shards', '4'],
      ['lint:tsc'],
      ['test:depcheck'],
    ]);
  });

  it('skips other kinds, unknown scripts and shards outside the matrix', () => {
    const result = proofCommands([
      { name: 'Unit tests (1)', kind: 'unit-test' },
      { name: 'Run `lint:changelog`', kind: 'lint' },
      { name: 'Run `x; rm -rf /`', kind: 'lint' },
      { name: 'Run lint (9)', kind: 'lint' },
    ]);

    expect(result).toEqual([]);
  });

  it('stays in step with the lint shard count in ci.yml', () => {
    const ci = readFileSync(join(__dirname, '../../workflows/ci.yml'), 'utf8');

    expect(ci).toMatch(/shard: \[1, 2, 3, 4\]/u);
    expect(ci).toContain('yarn lint:shard --shard ${{ matrix.shard }} --shards 4');
  });
});
