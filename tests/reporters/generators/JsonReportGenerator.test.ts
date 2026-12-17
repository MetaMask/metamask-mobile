/* eslint-disable import-x/no-nodejs-modules */
jest.mock('fs', () => ({
  writeFileSync: jest.fn(),
  existsSync: jest.fn(() => true),
  mkdirSync: jest.fn(),
}));

jest.mock('../../framework/logger.ts', () => ({
  createLogger: jest.fn(() => ({
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  })),
}));

import fs from 'fs';
import path from 'path';
import { JsonReportGenerator } from './JsonReportGenerator';
import type { ReportData, MetricsEntry, FailedTestEntry } from '../types';

let mockWriteFileSync: jest.Mock;
let mockExistsSync: jest.Mock;
let mockMkdirSync: jest.Mock;

function makeMetricsEntry(overrides: Partial<MetricsEntry> = {}): MetricsEntry {
  return {
    testName: 'Login Test',
    steps: [],
    total: 1.5,
    device: { name: 'Pixel 6', osVersion: '12', provider: 'browserstack' },
    ...overrides,
  };
}

function makeReportData(overrides: Partial<ReportData> = {}): ReportData {
  return {
    metrics: [makeMetricsEntry()],
    sessions: [],
    failedTestsByTeam: {},
    summary: {
      totalTests: 1,
      passedTests: 1,
      failedTests: 0,
      testsWithSteps: 1,
      testsWithFallbackData: 0,
    },
    ...overrides,
  };
}

describe('JsonReportGenerator', () => {
  let generator: JsonReportGenerator;

  beforeEach(() => {
    jest.clearAllMocks();
    mockWriteFileSync = fs.writeFileSync as jest.Mock;
    mockExistsSync = fs.existsSync as jest.Mock;
    mockMkdirSync = fs.mkdirSync as jest.Mock;
    mockExistsSync.mockReturnValue(true);
    generator = new JsonReportGenerator();
  });

  it('writes a JSON file per unique device with sanitized filenames', () => {
    const data = makeReportData({
      metrics: [
        makeMetricsEntry({ device: { name: 'Pixel 6', osVersion: '12' } }),
        makeMetricsEntry({
          device: { name: 'iPhone 14 Pro', osVersion: '16.1' },
        }),
      ],
    });

    const files = generator.generate(data, '/reports');

    expect(mockWriteFileSync).toHaveBeenCalledTimes(2);
    expect(files).toHaveLength(2);

    // Check sanitized device names in paths
    const paths = mockWriteFileSync.mock.calls.map(
      (c: unknown[]) => c[0] as string,
    );
    expect(
      paths.some((p: string) => p.includes('Pixel_6') && p.includes('12')),
    ).toBe(true);
    expect(
      paths.some(
        (p: string) => p.includes('iPhone_14_Pro') && p.includes('16.1'),
      ),
    ).toBe(true);
  });

  it('suffixes TestMu metric files so they do not overwrite BrowserStack reports', () => {
    const data = makeReportData({
      metrics: [
        makeMetricsEntry({
          device: { name: 'Pixel 8 Pro', osVersion: '14', provider: 'testmu' },
        }),
      ],
    });

    const files = generator.generate(data, '/reports');

    expect(files.some((file) => file.endsWith('-testmu.json'))).toBe(true);
  });

  it('groups metrics by device key', () => {
    const data = makeReportData({
      metrics: [
        makeMetricsEntry({
          testName: 'Test A',
          device: { name: 'Pixel 6', osVersion: '12' },
        }),
        makeMetricsEntry({
          testName: 'Test B',
          device: { name: 'Pixel 6', osVersion: '12' },
        }),
        makeMetricsEntry({
          testName: 'Test C',
          device: { name: 'iPhone 14', osVersion: '16' },
        }),
      ],
    });

    generator.generate(data, '/reports');

    // 2 device files (Pixel 6-12 and iPhone 14-16)
    expect(mockWriteFileSync).toHaveBeenCalledTimes(2);

    // Pixel 6 file should contain 2 metrics
    const pixelCall = mockWriteFileSync.mock.calls.find(
      (c: unknown[]) =>
        (c[0] as string).includes('performance-metrics') &&
        (c[0] as string).includes('Pixel_6'),
    );
    const pixelData = JSON.parse(pixelCall[1] as string);
    expect(pixelData).toHaveLength(2);
  });

  it('writes failed-tests-by-team.json with failure normalization', () => {
    const data = makeReportData({
      failedTestsByTeam: {
        '@team-a': {
          team: { teamId: '@team-a', teamName: 'Team A' },
          tests: [
            {
              testName: 'Failing Test',
              testFilePath: '/tests/a.ts',
              tags: ['@team-a'],
              status: 'failed',
              duration: 5000,
              projectName: 'proj',
              sessionId: null,
              qualityGates: {
                passed: false,
                hasThresholds: true,
              } as FailedTestEntry['qualityGates'],
              failureReason: 'test_error',
            },
          ],
        },
      },
    });

    const files = generator.generate(data, '/reports');

    // device file + failed-tests file
    expect(files.some((f) => f.includes('failed-tests-by-team.json'))).toBe(
      true,
    );

    const failedCall = mockWriteFileSync.mock.calls.find((c: unknown[]) =>
      (c[0] as string).includes('failed-tests-by-team'),
    );
    const parsed = JSON.parse(failedCall[1] as string);
    expect(parsed.totalFailedTests).toBe(1);
    expect(parsed.teamsAffected).toBe(1);
    // Normalization: quality gates that failed → quality_gates_exceeded
    expect(parsed.failedTestsByTeam['@team-a'].tests[0].failureReason).toBe(
      'quality_gates_exceeded',
    );
  });

  it('returns array of written file paths', () => {
    const files = generator.generate(makeReportData(), '/reports');
    expect(Array.isArray(files)).toBe(true);
    expect(files.length).toBeGreaterThanOrEqual(1);
    expect(files.every((f) => typeof f === 'string')).toBe(true);
  });

  it('skips failed tests report when no failures', () => {
    const data = makeReportData({ failedTestsByTeam: {} });
    const files = generator.generate(data, '/reports');

    expect(files.every((f) => !f.includes('failed-tests-by-team'))).toBe(true);
    // Only the device file should be written (no profiling data on metrics)
    expect(mockWriteFileSync).toHaveBeenCalledTimes(1);
  });

  describe('per-scenario app profiling artifacts', () => {
    it('writes one app-profiling file per scenario with profiling and apiCalls', () => {
      const apiCalls = [
        {
          method: 'GET',
          url: 'https://api.example.com/v1/accounts',
          status: 200,
          time: 120,
        },
      ];
      const profilingSummary = {
        cpu: { avg: 20, max: 40, unit: '%' },
        memory: { avg: 100, max: 150, unit: 'MB' },
        issues: 0,
      };
      const profilingData = { data: { 'io.metamask': { metrics: {} } } };

      const data = makeReportData({
        metrics: [
          makeMetricsEntry({
            testName: 'Cold Start Login',
            projectName: 'browserstack-android',
            sessionId: 'session-1',
            videoURL:
              'https://app-automate.browserstack.com/builds/b1/sessions/session-1',
            timestamp: '2026-07-22T12:00:00.000Z',
            profilingSummary,
            profilingData: profilingData as MetricsEntry['profilingData'],
            apiCalls,
          }),
          makeMetricsEntry({
            testName: 'Warm Start Wallet',
            projectName: 'browserstack-android',
            sessionId: 'session-2',
            videoURL:
              'https://app-automate.browserstack.com/builds/b1/sessions/session-2',
            timestamp: '2026-07-22T12:01:00.000Z',
            profilingSummary,
            profilingData: profilingData as MetricsEntry['profilingData'],
            apiCalls,
          }),
          makeMetricsEntry({
            testName: 'Send ETH',
            projectName: 'browserstack-android',
            sessionId: 'session-3',
            videoURL: null,
            timestamp: '2026-07-22T12:02:00.000Z',
            profilingSummary,
            profilingData: profilingData as MetricsEntry['profilingData'],
            apiCalls,
          }),
        ],
      });

      const files = generator.generate(data, '/reports');

      const profilingFiles = files.filter((f) =>
        f.includes(`${path.sep}app-profiling${path.sep}`),
      );
      expect(profilingFiles).toHaveLength(3);

      const profilingWrites = mockWriteFileSync.mock.calls.filter(
        (c: unknown[]) =>
          (c[0] as string).includes(`${path.sep}app-profiling${path.sep}`),
      );
      expect(profilingWrites).toHaveLength(3);

      const firstArtifact = JSON.parse(profilingWrites[0][1] as string);
      expect(firstArtifact).toMatchObject({
        testName: 'Cold Start Login',
        projectName: 'browserstack-android',
        sessionId: 'session-1',
        videoURL:
          'https://app-automate.browserstack.com/builds/b1/sessions/session-1',
        profilingSummary,
        apiCalls,
      });
      expect(firstArtifact.profilingData).toEqual(profilingData);

      const thirdArtifact = JSON.parse(profilingWrites[2][1] as string);
      expect(thirdArtifact.videoURL).toBeNull();
    });

    it('creates the app-profiling directory when missing', () => {
      mockExistsSync.mockReturnValue(false);

      const data = makeReportData({
        metrics: [
          makeMetricsEntry({
            profilingSummary: { issues: 0 },
            apiCalls: [],
          }),
        ],
      });

      generator.generate(data, '/reports');

      expect(mockMkdirSync).toHaveBeenCalledWith(
        expect.stringContaining(`${path.sep}app-profiling`),
        { recursive: true },
      );
    });

    it('skips scenarios without profiling or api call data', () => {
      const data = makeReportData({
        metrics: [
          makeMetricsEntry({ testName: 'No Profiling' }),
          makeMetricsEntry({
            testName: 'With Profiling',
            profilingSummary: { issues: 1 },
          }),
        ],
      });

      const files = generator.generate(data, '/reports');
      const profilingFiles = files.filter((f) => f.includes('app-profiling'));
      expect(profilingFiles).toHaveLength(1);
      expect(profilingFiles[0]).toContain('With_Profiling');
    });

    it('writes a file when only apiCalls are present', () => {
      const data = makeReportData({
        metrics: [
          makeMetricsEntry({
            testName: 'API Only Scenario',
            apiCalls: [
              {
                method: 'POST',
                url: 'https://api.example.com/rpc',
                status: 200,
              },
            ],
          }),
        ],
      });

      const files = generator.generate(data, '/reports');
      const profilingFiles = files.filter((f) => f.includes('app-profiling'));
      expect(profilingFiles).toHaveLength(1);

      const write = mockWriteFileSync.mock.calls.find(
        (c: unknown[]) =>
          (c[0] as string).includes(`${path.sep}app-profiling${path.sep}`) &&
          (c[0] as string).includes('API_Only_Scenario'),
      );
      expect(write).toBeDefined();
      const artifact = JSON.parse(write[1] as string);
      expect(artifact.apiCalls).toHaveLength(1);
      expect(artifact.profilingData).toBeNull();
    });

    describe('apiCallsSummary', () => {
      const writeArtifact = (metric: Partial<MetricsEntry>) => {
        generator.generate(
          makeReportData({
            metrics: [
              makeMetricsEntry({ testName: 'Summary Scenario', ...metric }),
            ],
          }),
          '/reports',
        );
        const write = mockWriteFileSync.mock.calls.find((c: unknown[]) =>
          (c[0] as string).includes(`${path.sep}app-profiling${path.sep}`),
        );
        return JSON.parse(write[1] as string);
      };

      it('summarizes captured api calls', () => {
        const artifact = writeArtifact({
          apiCalls: [
            {
              method: 'GET',
              url: 'https://price.api.cx.metamask.io/v1/a?x=1',
              status: 200,
            },
            {
              method: 'GET',
              url: 'https://price.api.cx.metamask.io/v1/a?x=2',
              status: 200,
            },
            { method: 'GET', url: 'https://other.example.com/b', status: 500 },
          ],
        });

        expect(artifact.apiCallsSummary).toEqual({
          status: 'captured',
          total: 3,
          unique: 2,
          duplicates: 1,
          failed: 1,
          byHost: { 'price.api.cx.metamask.io': 2, 'other.example.com': 1 },
          byKind: { app: 2, unclassified: 1 },
          harTimespan: null,
          app: { total: 2, unique: 1, duplicates: 1, failed: 0 },
          topEndpoints: [
            {
              method: 'GET',
              kind: 'app',
              url: 'price.api.cx.metamask.io/v1/a',
              count: 2,
              failed: 0,
            },
            {
              method: 'GET',
              kind: 'unclassified',
              url: 'other.example.com/b',
              count: 1,
              failed: 1,
            },
          ],
          steps: [],
          stepAttribution: {
            status: 'unavailable',
            attributed: 0,
            unattributed: 3,
            outsideTestWindow: 0,
            missingTimestamp: 3,
            reason: 'no timer windows recorded',
          },
        });
        expect(artifact.apiCalls).toHaveLength(3);
      });

      it('writes the raw HAR under network-hars and strips it from device metrics JSON', () => {
        const rawHar = {
          log: {
            version: '1.2',
            entries: [
              {
                request: {
                  method: 'GET',
                  url: 'https://price.api.cx.metamask.io/a',
                },
                response: { status: 200 },
              },
            ],
          },
        };
        const artifact = writeArtifact({
          apiCalls: [
            {
              method: 'GET',
              url: 'https://price.api.cx.metamask.io/a',
              status: 200,
            },
          ],
          rawNetworkHar: rawHar,
        });

        expect(artifact.rawHarFile).toMatch(
          /^network-hars\/network-har-.*\.har$/,
        );
        const harWrite = mockWriteFileSync.mock.calls.find((c: unknown[]) =>
          (c[0] as string).endsWith('.har'),
        );
        expect(harWrite).toBeDefined();
        expect(JSON.parse(harWrite[1] as string)).toEqual(rawHar);

        const metricsWrite = mockWriteFileSync.mock.calls.find((c: unknown[]) =>
          (c[0] as string).includes('performance-metrics-'),
        );
        expect(metricsWrite).toBeDefined();
        const writtenMetrics = JSON.parse(metricsWrite[1] as string);
        expect(writtenMetrics[0]).not.toHaveProperty('rawNetworkHar');
      });

      it('includes the per-step breakdown when timers and request starts are known', () => {
        const artifact = writeArtifact({
          steps: [
            {
              name: 'open Token Details Page',
              duration: 900,
              baseThreshold: null,
              threshold: null,
              startedAt: 1_000,
              endedAt: 2_000,
            },
          ],
          apiCalls: [
            {
              method: 'GET',
              url: 'https://a.test/x',
              status: 200,
              startedAt: 1_500,
            },
            {
              method: 'GET',
              url: 'https://a.test/y',
              status: 200,
              startedAt: 9_000,
            },
          ],
        });

        expect(artifact.apiCallsSummary.stepAttribution.status).toBe('ok');
        expect(
          artifact.apiCallsSummary.steps.map(
            (s: { step: string; total: number }) => [s.step, s.total],
          ),
        ).toEqual([
          ['open Token Details Page', 1],
          ['unattributed', 1],
        ]);
      });

      it('writes zero requests as a captured summary', () => {
        const artifact = writeArtifact({ apiCalls: [] });

        expect(artifact.apiCallsSummary).toMatchObject({
          status: 'captured',
          total: 0,
        });
      });

      it('distinguishes a capture error from zero requests', () => {
        const artifact = writeArtifact({
          apiCalls: null,
          apiCallsError: 'HAR download failed',
        });

        expect(artifact.apiCallsSummary).toEqual({
          status: 'error',
          error: 'HAR download failed',
        });
      });

      it('writes a null summary when no capture was attempted', () => {
        const artifact = writeArtifact({ profilingSummary: { issues: 0 } });

        expect(artifact.apiCalls).toBeNull();
        expect(artifact.apiCallsSummary).toBeNull();
      });
    });

    it('disambiguates colliding filenames', () => {
      const data = makeReportData({
        metrics: [
          makeMetricsEntry({
            testName: 'Same Title',
            projectName: 'proj',
            profilingSummary: { issues: 0 },
          }),
          makeMetricsEntry({
            testName: 'Same Title',
            projectName: 'proj',
            profilingSummary: { issues: 1 },
          }),
        ],
      });

      const files = generator.generate(data, '/reports');
      const profilingFiles = files.filter((f) => f.includes('app-profiling'));
      expect(profilingFiles).toHaveLength(2);
      expect(profilingFiles[0]).not.toEqual(profilingFiles[1]);
      expect(profilingFiles.some((f) => f.endsWith('-2.json'))).toBe(true);
    });
  });
});
