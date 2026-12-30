/* eslint-disable import-x/no-nodejs-modules */
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createArtifact } from '../analysis/artifact.fixture';
import { compareSwapsPerformanceRuns } from './compare';

describe('Swaps performance comparison CLI', () => {
  let temporaryDirectory: string;
  let stdoutWrite: jest.SpyInstance;

  beforeEach(() => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), 'swaps-perf-compare-'));
    stdoutWrite = jest.spyOn(process.stdout, 'write').mockImplementation();
  });

  afterEach(() => {
    stdoutWrite.mockRestore();
    rmSync(temporaryDirectory, { recursive: true, force: true });
  });

  it('reads direct JSON artifacts and writes comparison.md', () => {
    writeFileSync(
      join(temporaryDirectory, 'first.json'),
      JSON.stringify(createArtifact({ run: { id: 'first' } })),
    );
    writeFileSync(
      join(temporaryDirectory, 'second.json'),
      JSON.stringify(
        createArtifact({
          run: { id: 'second', createdAt: '2026-08-11T00:01:00Z' },
        }),
      ),
    );
    const nestedDirectory = join(temporaryDirectory, 'nested');
    mkdirSync(nestedDirectory);
    writeFileSync(join(nestedDirectory, 'invalid.json'), 'not JSON');

    compareSwapsPerformanceRuns([temporaryDirectory]);

    expect(
      readFileSync(join(temporaryDirectory, 'comparison.md'), 'utf8'),
    ).toContain('# SWAPS-PERF-001 — Within-commit comparison');
  });

  it('fails with the filename when a direct artifact is invalid', () => {
    writeFileSync(join(temporaryDirectory, 'broken.json'), 'not JSON');

    expect(() => compareSwapsPerformanceRuns([temporaryDirectory])).toThrow(
      'Invalid JSON in broken.json',
    );
  });
});
