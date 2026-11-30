/**
 * @jest-environment node
 */

import {
  TRANSAK_TOKEN_MISSING_MARKER,
  TRANSAK_TOKEN_REJECTED_MARKER,
  buildSandboxRunResult,
  classifyFailureText,
  redactSecrets,
  summarizeRunStatus,
  type PlaywrightJsonReport,
  type SandboxTestResult,
} from './transakSandboxStatus';

const NOW = new Date('2026-11-25T12:00:00.000Z');
const SAMPLE_JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.c2lnbmF0dXJl';

const CLOUDFLARE_PAGE = `Transak POST /api/v2/auth/login 403
Transak error body: <!DOCTYPE html><title>Attention Required! | Cloudflare</title>
<h1>Sorry, you have been blocked</h1><span>Cloudflare Ray ID: 8abc</span>`;

const reportWith = (
  results: {
    title: string;
    status: string;
    error?: string;
    stdout?: string;
    screenshot?: string;
  }[],
): PlaywrightJsonReport => ({
  suites: [
    {
      title: 'headless-buy-sandbox.spec.ts',
      suites: [
        {
          title: 'SmokeHeadlessBuySandbox: Headless Buy',
          specs: results.map((result) => ({
            title: result.title,
            tests: [
              {
                projectName: 'android-smoke',
                results: [
                  {
                    status: result.status,
                    duration: 1000,
                    ...(result.error
                      ? { error: { message: result.error } }
                      : {}),
                    stdout: result.stdout ? [{ text: result.stdout }] : [],
                    attachments: result.screenshot
                      ? [
                          {
                            name: 'screenshot',
                            path: result.screenshot,
                            contentType: 'image/png',
                          },
                        ]
                      : [],
                  },
                ],
              },
            ],
          })),
        },
      ],
    },
  ],
});

describe('transakSandboxStatus', () => {
  describe('classifyFailureText', () => {
    it('classifies a Cloudflare block page as blocked', () => {
      expect(classifyFailureText(CLOUDFLARE_PAGE)).toBe('blocked');
    });

    it('classifies the flow marker as needs-remint', () => {
      expect(
        classifyFailureText(`Error: ${TRANSAK_TOKEN_REJECTED_MARKER}: sign-in`),
      ).toBe('needs-remint');
    });

    it('classifies a missing stored token as needs-remint', () => {
      expect(
        classifyFailureText(
          `Error: ${TRANSAK_TOKEN_MISSING_MARKER}: no stored Transak token`,
        ),
      ).toBe('needs-remint');
    });

    it.each([
      'Transak GET /api/v2/user/ 401',
      'Authentication token has expired. Please log in again.',
      'Transak error body: {"error":{"message":"Invalid token"}}',
    ])('classifies %p as needs-remint', (text) => {
      expect(classifyFailureText(text)).toBe('needs-remint');
    });

    it('ignores a MetaMask ramps API auth error', () => {
      expect(
        classifyFailureText(
          '[HeadlessBuySandbox] Live quotes body: {"error":"invalid access token"}',
        ),
      ).toBe('fail');
    });

    it('classifies other failures as fail', () => {
      expect(
        classifyFailureText('Timed out waiting for Transak checkout WebView'),
      ).toBe('fail');
    });

    it('does not treat a non-Cloudflare 403 as blocked', () => {
      expect(classifyFailureText('Transak POST /api/v2/orders 403')).toBe(
        'fail',
      );
    });
  });

  describe('summarizeRunStatus', () => {
    const result = (
      status: SandboxTestResult['status'],
    ): SandboxTestResult => ({
      title: status,
      status,
      playwrightStatus: status,
      durationMs: 0,
      screenshots: [],
    });

    it('ranks blocked over needs-remint over fail over pass', () => {
      expect(
        summarizeRunStatus([result('pass'), result('fail'), result('blocked')]),
      ).toBe('blocked');
      expect(summarizeRunStatus([result('fail'), result('needs-remint')])).toBe(
        'needs-remint',
      );
      expect(summarizeRunStatus([result('pass'), result('fail')])).toBe('fail');
      expect(summarizeRunStatus([result('pass'), result('skipped')])).toBe(
        'pass',
      );
    });

    it('returns fail when nothing ran', () => {
      expect(summarizeRunStatus([result('skipped')])).toBe('fail');
      expect(summarizeRunStatus([])).toBe('fail');
    });
  });

  describe('redactSecrets', () => {
    it('removes JWTs, authorization values and API keys', () => {
      const text = redactSecrets(
        `token ${SAMPLE_JWT} authorization: abc123 apiKey=secret-key`,
      );

      expect(text).not.toContain(SAMPLE_JWT);
      expect(text).not.toContain('abc123');
      expect(text).not.toContain('secret-key');
    });
  });

  describe('buildSandboxRunResult', () => {
    it('reports pass with per-test results and screenshots', () => {
      const result = buildSandboxRunResult(
        reportWith([
          {
            title: 'completed card order',
            status: 'passed',
            screenshot: '/tmp/a.png',
          },
          { title: 'failed order', status: 'skipped' },
        ]),
        { now: NOW },
      );

      expect(result).toEqual({
        status: 'pass',
        tests: [
          {
            title:
              '[android-smoke] headless-buy-sandbox.spec.ts > SmokeHeadlessBuySandbox: Headless Buy > completed card order',
            status: 'pass',
            playwrightStatus: 'passed',
            durationMs: 1000,
            screenshots: ['/tmp/a.png'],
          },
          expect.objectContaining({ status: 'skipped' }),
        ],
        screenshots: ['/tmp/a.png'],
        generatedAt: NOW.toISOString(),
      });
    });

    it('reports needs-remint for a token rejection at sign-in', () => {
      const result = buildSandboxRunResult(
        reportWith([
          {
            title: 'completed card order',
            status: 'failed',
            error: `Error: ${TRANSAK_TOKEN_REJECTED_MARKER}: the app asked for Transak sign-in`,
          },
        ]),
      );

      expect(result.status).toBe('needs-remint');
      expect(result.tests[0].error).toContain(TRANSAK_TOKEN_REJECTED_MARKER);
    });

    it('reports blocked when test output has a Cloudflare page', () => {
      const result = buildSandboxRunResult(
        reportWith([
          {
            title: 'completed card order',
            status: 'timedOut',
            error: 'Test timeout of 360000ms exceeded.',
            stdout: CLOUDFLARE_PAGE,
          },
        ]),
      );

      expect(result.status).toBe('blocked');
    });

    it('redacts tokens in test errors', () => {
      const result = buildSandboxRunResult(
        reportWith([
          {
            title: 'case',
            status: 'failed',
            error: `unexpected ${SAMPLE_JWT}`,
          },
        ]),
      );

      expect(result.status).toBe('fail');
      expect(result.tests[0].error).not.toContain(SAMPLE_JWT);
    });

    it('falls back to the run log when a failure has no classified output', () => {
      const result = buildSandboxRunResult(
        reportWith([
          { title: 'case', status: 'failed', error: 'element not found' },
        ]),
        { runLog: 'Transak GET /api/v2/user/ 401' },
      );

      expect(result).toMatchObject({
        status: 'needs-remint',
        reason: 'classified from the run log',
      });
    });

    it('classifies from the run log when no report was written', () => {
      expect(
        buildSandboxRunResult(undefined, { runLog: CLOUDFLARE_PAGE }),
      ).toMatchObject({
        status: 'blocked',
        reason: 'no Playwright report was written',
        tests: [],
      });
      expect(buildSandboxRunResult(undefined)).toMatchObject({
        status: 'fail',
      });
    });
  });
});
