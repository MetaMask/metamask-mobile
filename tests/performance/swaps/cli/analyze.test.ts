/* eslint-disable import-x/no-nodejs-modules */
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createArtifact } from '../analysis/artifact.fixture';
import { analyzeSwapsPerformance, findLatestArtifact } from './analyze';

describe('Swaps performance analyzer', () => {
  let temporaryDirectory: string;
  let stdoutWrite: jest.SpyInstance;

  beforeEach(() => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), 'swaps-perf-analyze-'));
    stdoutWrite = jest.spyOn(process.stdout, 'write').mockImplementation();
  });

  afterEach(() => {
    stdoutWrite.mockRestore();
    rmSync(temporaryDirectory, { recursive: true, force: true });
  });

  it('writes the Markdown report beside the analyzed JSON artifact', () => {
    const artifactPath = join(temporaryDirectory, 'swaps-perf-001-run.json');
    const reportPath = join(temporaryDirectory, 'swaps-perf-001-run.md');
    writeFileSync(artifactPath, JSON.stringify(createArtifact()));

    analyzeSwapsPerformance([artifactPath]);

    expect(readFileSync(reportPath, 'utf8')).toContain(
      '# SWAPS-PERF-001 — Open Swaps and fetch a 1 ETH quote',
    );
  });

  it('finds the latest artifact across commit and scenario directories', () => {
    const firstScenarioDirectory = join(
      temporaryDirectory,
      '2026-08-11-abc1234',
      'scenario-one',
    );
    const secondScenarioDirectory = join(
      temporaryDirectory,
      '2026-08-12-def5678',
      'scenario-two',
    );
    const olderArtifact = join(firstScenarioDirectory, 'older.json');
    const newerArtifact = join(secondScenarioDirectory, 'newer.json');
    mkdirSync(firstScenarioDirectory, { recursive: true });
    mkdirSync(secondScenarioDirectory, { recursive: true });
    writeFileSync(olderArtifact, '{}');
    writeFileSync(newerArtifact, '{}');
    utimesSync(olderArtifact, new Date(1_000), new Date(1_000));
    utimesSync(newerArtifact, new Date(2_000), new Date(2_000));

    const artifactPath = findLatestArtifact(temporaryDirectory);

    expect(artifactPath).toBe(newerArtifact);
  });
});
