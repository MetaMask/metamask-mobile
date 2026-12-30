import { createArtifact } from './artifact.fixture';
import {
  compareSwapsPerformanceArtifacts,
  formatComparisonMarkdown,
} from './comparison';

describe('Swaps performance comparison', () => {
  it('sorts runs, reports ranges and missing probes, and excludes failed runs', () => {
    const first = createArtifact({ run: { id: 'first' } });
    const failed = createArtifact({
      run: { id: 'failed', createdAt: '2026-08-11T00:01:00Z' },
      failure: 'mm session cleanup failed',
      phases: [{ ...first.phases[0], endedAt: 999, durationMs: 899 }],
    });
    const last = createArtifact({
      run: { id: 'last', createdAt: '2026-08-11T00:02:00Z' },
      preconditions: { walletUnlocked: true, connectionWarmup: 'control' },
      phases: [{ ...first.phases[0], endedAt: 300, durationMs: 200 }],
      capture: {
        renders: { QuoteDetailsCard: { count: 2, timestamps: [125, 150] } },
        network: [
          {
            timestamp: 120,
            method: 'GET',
            host: 'quotes.test',
            path: '/quote',
          },
        ],
      },
    });

    const comparison = compareSwapsPerformanceArtifacts([last, failed, first]);
    const report = formatComparisonMarkdown(comparison);

    expect(comparison.runs.map(({ run }) => run.id)).toEqual([
      'first',
      'failed',
      'last',
    ]);
    expect(comparison.failedRuns).toEqual([failed]);
    expect(report).toContain('## Phase duration ranges');
    expect(report).toContain(
      '| fetch-first-quote | 100 ms | 150 ms | 200 ms | 100 ms |',
    );
    expect(report).toContain('## Run-level diagnostic ranges');
    expect(report).toContain('| Network requests | 0 | 0.5 | 1 | 1 |');
    expect(report).toContain('## Render-count ranges');
    expect(report).toContain('| QuoteDetailsCard | 1/2 | 2 | 2 | 2 | 0 |');
    expect(report).toContain('## Network requests by phase');
    expect(report).toContain('greater than 20% of its median');
    expect(report).toContain('failed: mm session cleanup failed');
  });

  it('reports per-endpoint ranges and flags slow or intermittent endpoints using only successful runs', () => {
    const request = {
      timestamp: 120,
      method: 'POST',
      host: 'rpc.test',
      path: '/',
      rpcMethod: 'eth_call',
    };
    const first = createArtifact({
      capture: { network: [{ ...request, durationMs: 5_000 }] },
    });
    const second = createArtifact({
      capture: {
        network: [
          request,
          { ...request, durationMs: 6_000 },
          { ...request, rpcMethod: 'eth_chainId' },
        ],
      },
    });
    const failed = createArtifact({
      failure: 'mm session cleanup failed',
      capture: {
        network: [{ ...request, rpcMethod: 'eth_chainId', durationMs: 9_000 }],
      },
    });

    const report = formatComparisonMarkdown(
      compareSwapsPerformanceArtifacts([first, second, failed]),
    );

    expect(report).toContain(
      '| POST rpc.test/ | eth_call | 2/2 | 3 | 1 | 1.5 | 2 | 1 | 2 | 5000 ms | 5500 ms | 6000 ms |',
    );
    expect(report).toContain(
      '| POST rpc.test/ | eth_chainId | 1/2 | 1 | 0 | 0.5 | 1 | 1 | 0 | — | — | — |',
    );
    expect(report).toContain('Intermittent endpoints: 1 request group(s)');
    expect(report).toContain('Slow endpoints: 1 request group(s)');
  });

  it.each([
    ['different commit', createArtifact({ run: { commit: 'def5678' } })],
    ['different scenario ID', createArtifact({ run: { scenarioId: 'OTHER' } })],
    [
      'different persisted preconditions',
      createArtifact({
        preconditions: { connectionWarmup: 'treatment', walletUnlocked: true },
      }),
    ],
    ['different ordered phase names', createArtifact({ phases: [] })],
    ['missing its runtime capture', createArtifact({ capture: null })],
  ])('rejects runs with %s', (message, incompatible) => {
    expect(() =>
      compareSwapsPerformanceArtifacts([createArtifact(), incompatible]),
    ).toThrow(message);
  });

  it('requires at least two successful runs', () => {
    const failed = createArtifact({ failure: 'Quote timed out' });
    expect(() =>
      compareSwapsPerformanceArtifacts([createArtifact(), failed]),
    ).toThrow('At least two successful runs are required; found 1');
  });
});
