import {
  aggregateTimingsAcrossRuns,
  extractWarmTimingsFromShard,
  normalizeTestPath,
  parseArgs,
} from './update-cv-shard-timings.mjs';

describe('update-cv-shard-timings', () => {
  it('normalizes Unix and Windows runner paths to repo-relative POSIX paths', () => {
    expect(
      normalizeTestPath(
        '/home/runner/work/metamask-mobile/metamask-mobile/app/Foo.view.test.tsx',
      ),
    ).toBe('app/Foo.view.test.tsx');
    expect(
      normalizeTestPath('C:\\work\\metamask-mobile\\app\\Bar.view.test.tsx'),
    ).toBe('app/Bar.view.test.tsx');
  });

  it('strips first-file cold Babel warm-up overhead while preserving assertion time', () => {
    const timings = extractWarmTimingsFromShard({
      testResults: [
        {
          name: '/home/runner/work/metamask-mobile/metamask-mobile/app/Second.view.test.tsx',
          startTime: 250000,
          endTime: 270000,
          assertionResults: [{ duration: 4000 }, { duration: 2000 }],
        },
        {
          name: '/home/runner/work/metamask-mobile/metamask-mobile/app/First.view.test.tsx',
          startTime: 1000,
          endTime: 241000,
          assertionResults: [{ duration: 60000 }, { duration: 40000 }],
        },
        {
          name: '/home/runner/work/metamask-mobile/metamask-mobile/app/Third.view.test.tsx',
          startTime: 271000,
          endTime: 287000,
          assertionResults: [{ duration: 6000 }],
        },
      ],
    });

    // Median warm load across Second (14s) and Third (10s) is 12s -> 100s + 12s = 112s.
    expect(timings.get('app/First.view.test.tsx')).toBe(112000);
    expect(timings.get('app/Second.view.test.tsx')).toBe(20000);
    expect(timings.get('app/Third.view.test.tsx')).toBe(16000);
    expect(extractWarmTimingsFromShard({ testResults: [] }).size).toBe(0);
  });

  it('computes sorted median timings across runs and filters out deleted files', () => {
    const aggregated = aggregateTimingsAcrossRuns(
      [
        new Map([
          ['app/b.view.test.tsx', 10000],
          ['app/a.view.test.tsx', 30000],
          ['app/deleted.view.test.tsx', 50000],
        ]),
        new Map([
          ['app/b.view.test.tsx', 20000],
          ['app/a.view.test.tsx', 90000],
        ]),
        new Map([
          ['app/b.view.test.tsx', 12000],
          ['app/a.view.test.tsx', 35000],
        ]),
      ],
      (relPath) => relPath !== 'app/deleted.view.test.tsx',
    );

    expect(Object.keys(aggregated)).toEqual([
      'app/a.view.test.tsx',
      'app/b.view.test.tsx',
    ]);
    expect(aggregated).toEqual({
      'app/a.view.test.tsx': 35000,
      'app/b.view.test.tsx': 12000,
    });
  });

  it('parses CLI flags and rejects invalid arguments', () => {
    expect(
      parseArgs([
        '--runs',
        '3',
        '--shards',
        '10',
        '--output',
        'out.json',
        '--from-dir',
        '/tmp/runs',
      ]),
    ).toEqual({ runs: 3, shards: 10, output: 'out.json', fromDir: '/tmp/runs' });
    expect(() => parseArgs(['--bogus'])).toThrow(/Unknown argument/);
    expect(() => parseArgs(['--runs', '0'])).toThrow(/positive integer/);
    expect(() => parseArgs(['--shards', '-1'])).toThrow(/positive integer/);
  });
});
