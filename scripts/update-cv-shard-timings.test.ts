import {
  aggregateTimingsAcrossRuns,
  extractWarmTimingsFromShard,
  normalizeTestPath,
  parseArgs,
} from './update-cv-shard-timings.mjs';

const CI_ROOT = '/home/runner/work/metamask-mobile/metamask-mobile';

/**
 * Three files: `First` ran first with a 140s cold load; `Second` and `Third`
 * are warm (14s and 10s load) so the median warm load is 12s.
 */
function coldShardResults(): {
  testResults: {
    name: string;
    startTime: number;
    endTime: number;
    assertionResults: { duration: number }[];
  }[];
} {
  return {
    testResults: [
      {
        name: `${CI_ROOT}/app/Second.view.test.tsx`,
        startTime: 250000,
        endTime: 270000,
        assertionResults: [{ duration: 4000 }, { duration: 2000 }],
      },
      {
        name: `${CI_ROOT}/app/First.view.test.tsx`,
        startTime: 1000,
        endTime: 241000,
        assertionResults: [{ duration: 60000 }, { duration: 40000 }],
      },
      {
        name: `${CI_ROOT}/app/Third.view.test.tsx`,
        startTime: 271000,
        endTime: 287000,
        assertionResults: [{ duration: 6000 }],
      },
    ],
  };
}

describe('normalizeTestPath', () => {
  it('strips the CI checkout prefix', () => {
    expect(normalizeTestPath(`${CI_ROOT}/app/Foo.view.test.tsx`)).toBe(
      'app/Foo.view.test.tsx',
    );
  });

  it('converts Windows separators to POSIX', () => {
    expect(
      normalizeTestPath('C:\\work\\metamask-mobile\\app\\Bar.view.test.tsx'),
    ).toBe('app/Bar.view.test.tsx');
  });
});

describe('extractWarmTimingsFromShard', () => {
  it('replaces the cold first file load with assert time plus median warm load', () => {
    const timings = extractWarmTimingsFromShard(coldShardResults());

    expect(timings.get('app/First.view.test.tsx')).toBe(112000);
  });

  it('keeps wall time for the warm files that follow the first one', () => {
    const timings = extractWarmTimingsFromShard(coldShardResults());

    expect(timings.get('app/Second.view.test.tsx')).toBe(20000);
    expect(timings.get('app/Third.view.test.tsx')).toBe(16000);
  });

  it('keeps the measured first-file time when the run had a warm cache', () => {
    const timings = extractWarmTimingsFromShard(coldShardResults(), {
      coldCache: false,
    });

    expect(timings.get('app/First.view.test.tsx')).toBe(240000);
  });

  it('returns an empty map for a shard with no test results', () => {
    expect(extractWarmTimingsFromShard({ testResults: [] }).size).toBe(0);
  });
});

describe('aggregateTimingsAcrossRuns', () => {
  it('takes the median of each file across runs', () => {
    const aggregated = aggregateTimingsAcrossRuns([
      new Map([
        ['app/b.view.test.tsx', 10000],
        ['app/a.view.test.tsx', 30000],
      ]),
      new Map([
        ['app/b.view.test.tsx', 20000],
        ['app/a.view.test.tsx', 90000],
      ]),
      new Map([
        ['app/b.view.test.tsx', 12000],
        ['app/a.view.test.tsx', 35000],
      ]),
    ]);

    expect(aggregated).toEqual({
      'app/a.view.test.tsx': 35000,
      'app/b.view.test.tsx': 12000,
    });
  });

  it('drops files that no longer exist', () => {
    const aggregated = aggregateTimingsAcrossRuns(
      [
        new Map([
          ['app/kept.view.test.tsx', 1000],
          ['app/deleted.view.test.tsx', 5000],
        ]),
      ],
      (relPath) => relPath !== 'app/deleted.view.test.tsx',
    );

    expect(aggregated).toEqual({ 'app/kept.view.test.tsx': 1000 });
  });

  it('returns keys in sorted order', () => {
    const aggregated = aggregateTimingsAcrossRuns([
      new Map([
        ['app/b.view.test.tsx', 1],
        ['app/a.view.test.tsx', 1],
      ]),
    ]);

    expect(Object.keys(aggregated)).toEqual([
      'app/a.view.test.tsx',
      'app/b.view.test.tsx',
    ]);
  });
});

describe('parseArgs', () => {
  it('parses every supported flag', () => {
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
        '--warm-cache',
      ]),
    ).toEqual({
      runs: 3,
      shards: 10,
      output: 'out.json',
      fromDir: '/tmp/runs',
      warmCache: true,
    });
  });

  it('defaults to cold-cache mode', () => {
    expect(parseArgs([]).warmCache).toBe(false);
  });

  it.each([
    [['--bogus'], /Unknown argument/],
    [['--runs', '0'], /positive integer/],
    [['--shards', '-1'], /positive integer/],
  ])('rejects invalid arguments %p', (argv, error) => {
    expect(() => parseArgs(argv)).toThrow(error);
  });
});
