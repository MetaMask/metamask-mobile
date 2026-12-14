import {
  CompareResponse,
  FreshnessOptions,
  GitHubClient,
  MAX_STATUS_DESCRIPTION_LENGTH,
  RateLimitError,
  STATUS_CONTEXT,
  buildStatusDescription,
  createGitHubClient,
  evaluateBranchFreshness,
  formatDuration,
  main,
  parsePositiveNumber,
  runPullRequestMode,
  runSweepMode,
  truncateStatusDescription,
} from './branch-freshness';

const NOW_MS = Date.parse('2026-12-14T12:00:00Z');

const BASE_OPTIONS: FreshnessOptions = {
  maxAgeHours: 72,
  baseBranch: 'main',
  nowMs: NOW_MS,
};

function createMockClient(
  overrides: Partial<GitHubClient> = {},
): jest.Mocked<GitHubClient> {
  return {
    compareHeadToBase: jest.fn(),
    listOpenPullRequests: jest.fn(),
    getLatestCommitStatus: jest.fn(),
    createCommitStatus: jest.fn(),
    ...overrides,
  } as jest.Mocked<GitHubClient>;
}

function fakeResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => headers[name] ?? null },
    text: async () => JSON.stringify(body),
    json: async () => body,
  };
}

describe('branch-freshness', () => {
  describe('parsePositiveNumber', () => {
    it.each([
      ['48', 48],
      [undefined, 72],
      ['0', 72],
      ['-5', 72],
      ['abc', 72],
    ])('returns %p for input %p', (raw, expected) => {
      expect(parsePositiveNumber(raw, 72)).toBe(expected);
    });
  });

  describe('formatDuration', () => {
    it.each([
      [0, '0h'],
      [-5, '0h'],
      [18.7, '18h'],
      [72, '3d'],
      [75.9, '3d 3h'],
    ])('formats %p hours as %p', (hours, expected) => {
      expect(formatDuration(hours)).toBe(expected);
    });
  });

  describe('truncateStatusDescription', () => {
    it('keeps descriptions at or under 140 chars unchanged', () => {
      const exact = 'a'.repeat(MAX_STATUS_DESCRIPTION_LENGTH);
      expect(truncateStatusDescription(exact)).toBe(exact);
    });

    it('truncates descriptions over 140 chars with an ellipsis', () => {
      const truncated = truncateStatusDescription('a'.repeat(200));
      expect(truncated).toHaveLength(MAX_STATUS_DESCRIPTION_LENGTH);
      expect(truncated.endsWith('…')).toBe(true);
    });
  });

  describe('evaluateBranchFreshness', () => {
    it('marks branch fresh when up to date with main', () => {
      const compare: CompareResponse = { ahead_by: 0, commits: [] };
      const result = evaluateBranchFreshness(compare, BASE_OPTIONS);
      expect(result.isStale).toBe(false);
      expect(result.commitsBehind).toBe(0);
    });

    it('uses the first main commit after merge-base so quiet weekends do not cause false positives', () => {
      const compare: CompareResponse = {
        ahead_by: 2,
        merge_base_commit: {
          commit: { committer: { date: '2026-12-10T12:00:00Z' } },
        },
        commits: [{ commit: { committer: { date: '2026-12-14T10:00:00Z' } } }],
      };
      const result = evaluateBranchFreshness(compare, BASE_OPTIONS);
      expect(result.isStale).toBe(false);
      expect(result.ageHours).toBeCloseTo(2, 5);
    });

    it('marks branch stale when out of sync longer than maxAgeHours', () => {
      const compare: CompareResponse = {
        ahead_by: 15,
        commits: [{ commit: { committer: { date: '2026-12-10T12:00:00Z' } } }],
      };
      const result = evaluateBranchFreshness(compare, BASE_OPTIONS);
      expect(result.isStale).toBe(true);
      expect(result.commitsBehind).toBe(15);
      expect(result.ageHours).toBeCloseTo(96, 5);
    });

    it('uses merge_base_commit when commitsBehind exceeds GitHub 250-commit compare cap', () => {
      const compare: CompareResponse = {
        ahead_by: 300,
        commits: [{ commit: { committer: { date: '2026-12-13T12:00:00Z' } } }],
        merge_base_commit: {
          commit: { committer: { date: '2026-12-09T12:00:00Z' } },
        },
      };
      const result = evaluateBranchFreshness(compare, BASE_OPTIONS);
      expect(result.isStale).toBe(true);
      expect(result.ageHours).toBeCloseTo(120, 5);
    });

    it('fails open if timestamps are missing', () => {
      const result = evaluateBranchFreshness(
        { ahead_by: 5, commits: [] },
        BASE_OPTIONS,
      );
      expect(result.isStale).toBe(false);
    });

    it('fails open if timestamps are invalid', () => {
      const result = evaluateBranchFreshness(
        {
          ahead_by: 5,
          commits: [{ commit: { committer: { date: 'not-a-date' } } }],
        },
        BASE_OPTIONS,
      );
      expect(result.isStale).toBe(false);
    });
  });

  describe('buildStatusDescription', () => {
    it.each<[string, CompareResponse, string]>([
      [
        'stale PR',
        {
          ahead_by: 24,
          commits: [{ commit: { committer: { date: '2026-12-10T00:00:00Z' } } }],
        },
        'PR stale (4d 12h behind main; max 3d) — update branch',
      ],
      [
        'up to date PR',
        { ahead_by: 0 },
        'Staleness check passed — up to date with main',
      ],
      [
        'fresh PR behind main',
        {
          ahead_by: 3,
          commits: [{ commit: { committer: { date: '2026-12-14T00:00:00Z' } } }],
        },
        'Staleness check passed (12h behind main; max 3d)',
      ],
      [
        'missing timestamp',
        { ahead_by: 3, commits: [] },
        'Staleness check passed — unable to read divergence timestamp',
      ],
    ])('formats status description for %s', (_label, compare, expected) => {
      const evaluation = evaluateBranchFreshness(compare, BASE_OPTIONS);
      expect(buildStatusDescription(evaluation, BASE_OPTIONS)).toBe(expected);
    });
  });

  describe('runPullRequestMode', () => {
    it('posts success status when PR is fresh', async () => {
      const client = createMockClient({
        compareHeadToBase: jest.fn().mockResolvedValue({ ahead_by: 0 }),
      });

      const evaluation = await runPullRequestMode({
        client,
        prNumber: 123,
        headSha: 'abc123',
        baseRef: 'main',
        options: BASE_OPTIONS,
      });

      expect(evaluation.isStale).toBe(false);
      expect(client.createCommitStatus).toHaveBeenCalledWith(
        expect.objectContaining({
          sha: 'abc123',
          state: 'success',
          description: 'Staleness check passed — up to date with main',
        }),
      );
    });

    it('posts failure status when PR is stale', async () => {
      const client = createMockClient({
        compareHeadToBase: jest.fn().mockResolvedValue({
          ahead_by: 12,
          commits: [{ commit: { committer: { date: '2026-12-09T00:00:00Z' } } }],
        }),
      });

      const evaluation = await runPullRequestMode({
        client,
        prNumber: 123,
        headSha: 'abc123',
        baseRef: 'main',
        options: BASE_OPTIONS,
      });

      expect(evaluation.isStale).toBe(true);
      expect(client.createCommitStatus).toHaveBeenCalledWith(
        expect.objectContaining({
          sha: 'abc123',
          state: 'failure',
          description: 'PR stale (5d 12h behind main; max 3d) — update branch',
        }),
      );
    });

    it('skips PRs targeting non-main branches', async () => {
      const client = createMockClient();
      const evaluation = await runPullRequestMode({
        client,
        prNumber: 123,
        headSha: 'abc123',
        baseRef: 'release/8.0.0',
        options: BASE_OPTIONS,
      });

      expect(evaluation.isStale).toBe(false);
      expect(client.compareHeadToBase).not.toHaveBeenCalled();
    });

    it('handles fork 403 errors gracefully', async () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const client = createMockClient({
        compareHeadToBase: jest.fn().mockResolvedValue({ ahead_by: 0 }),
        createCommitStatus: jest
          .fn()
          .mockRejectedValue(
            new Error('GitHub API POST /statuses failed with HTTP 403'),
          ),
      });

      await expect(
        runPullRequestMode({
          client,
          prNumber: 456,
          headSha: 'forksha',
          baseRef: 'main',
          options: BASE_OPTIONS,
        }),
      ).resolves.toMatchObject({ isStale: false });

      expect(warnSpy).toHaveBeenCalled();
      warnSpy.mockRestore();
    });

    it('does not treat a rate-limit 403 as a fork PR', async () => {
      const client = createMockClient({
        compareHeadToBase: jest.fn().mockResolvedValue({ ahead_by: 0 }),
        createCommitStatus: jest
          .fn()
          .mockRejectedValue(
            new RateLimitError(
              'GitHub API rate limit hit on POST /statuses (HTTP 403).',
            ),
          ),
      });

      await expect(
        runPullRequestMode({
          client,
          prNumber: 9,
          headSha: 'sha',
          baseRef: 'main',
          options: BASE_OPTIONS,
        }),
      ).rejects.toBeInstanceOf(RateLimitError);
    });
  });

  describe('runSweepMode', () => {
    beforeEach(() => {
      jest.spyOn(console, 'warn').mockImplementation(() => {});
      jest.spyOn(console, 'log').mockImplementation(() => {});
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    const stalePr = {
      number: 77,
      draft: false,
      head: { sha: 'sha-stale' },
      base: { ref: 'main' },
    };

    it('skips drafts, avoids no-op status writes, and flips stale PRs to failure', async () => {
      const client = createMockClient({
        listOpenPullRequests: jest.fn().mockResolvedValue([
          { number: 1, draft: true, head: { sha: 'sha-draft' }, base: { ref: 'main' } },
          { number: 2, draft: false, head: { sha: 'sha-fresh' }, base: { ref: 'main' } },
          { number: 3, draft: false, head: { sha: 'sha-stale' }, base: { ref: 'main' } },
        ]),
        compareHeadToBase: jest.fn().mockImplementation(async (sha: string) => {
          if (sha === 'sha-fresh') {
            return { ahead_by: 0 };
          }
          return {
            ahead_by: 20,
            commits: [{ commit: { committer: { date: '2026-12-08T00:00:00Z' } } }],
          };
        }),
        getLatestCommitStatus: jest.fn().mockResolvedValue({
          context: STATUS_CONTEXT,
          state: 'success',
        }),
      });

      const summary = await runSweepMode({ client, options: BASE_OPTIONS });

      expect(summary).toEqual({
        checked: 2,
        stale: 1,
        updatedStatuses: 1,
        skippedDrafts: 1,
        errors: 0,
        rateLimited: false,
        cappedUpdates: false,
      });
      expect(client.createCommitStatus).toHaveBeenCalledTimes(1);
      expect(client.createCommitStatus).toHaveBeenCalledWith(
        expect.objectContaining({ sha: 'sha-stale', state: 'failure' }),
      );
    });

    it('skips compareHeadToBase when the commit already has a failure status', async () => {
      const client = createMockClient({
        listOpenPullRequests: jest.fn().mockResolvedValue([stalePr]),
        getLatestCommitStatus: jest.fn().mockResolvedValue({
          context: STATUS_CONTEXT,
          state: 'failure',
        }),
      });

      const summary = await runSweepMode({ client, options: BASE_OPTIONS });

      expect(summary.checked).toBe(0);
      expect(summary.stale).toBe(1);
      expect(summary.updatedStatuses).toBe(0);
      expect(client.compareHeadToBase).not.toHaveBeenCalled();
      expect(client.createCommitStatus).not.toHaveBeenCalled();
    });

    it('stops the sweep when a compare call is rate limited', async () => {
      const client = createMockClient({
        listOpenPullRequests: jest.fn().mockResolvedValue([
          stalePr,
          { ...stalePr, number: 78, head: { sha: 'sha-stale-2' } },
        ]),
        compareHeadToBase: jest
          .fn()
          .mockRejectedValue(new RateLimitError('rate limit hit')),
      });

      const summary = await runSweepMode({ client, options: BASE_OPTIONS });

      expect(summary.rateLimited).toBe(true);
      expect(summary.errors).toBe(0);
      expect(client.compareHeadToBase).toHaveBeenCalledTimes(1);
    });

    it('returns early when listing PRs is rate limited', async () => {
      const client = createMockClient({
        listOpenPullRequests: jest
          .fn()
          .mockRejectedValue(new RateLimitError('rate limit hit on list')),
      });

      const summary = await runSweepMode({ client, options: BASE_OPTIONS });

      expect(summary.rateLimited).toBe(true);
      expect(summary.checked).toBe(0);
      expect(client.compareHeadToBase).not.toHaveBeenCalled();
    });

    it('caps status updates per sweep at maxUpdates', async () => {
      const client = createMockClient({
        listOpenPullRequests: jest.fn().mockResolvedValue([
          stalePr,
          { ...stalePr, number: 78, head: { sha: 'sha-stale-2' } },
        ]),
        compareHeadToBase: jest.fn().mockResolvedValue({
          ahead_by: 20,
          commits: [{ commit: { committer: { date: '2026-12-08T00:00:00Z' } } }],
        }),
        getLatestCommitStatus: jest.fn().mockResolvedValue(null),
      });

      const summary = await runSweepMode({
        client,
        options: BASE_OPTIONS,
        maxUpdates: 1,
      });

      expect(summary.updatedStatuses).toBe(1);
      expect(summary.cappedUpdates).toBe(true);
      expect(client.createCommitStatus).toHaveBeenCalledTimes(1);
    });
  });

  describe('createGitHubClient', () => {
    const fetchMock = jest.fn();
    const originalFetch = global.fetch;
    const clientFor = (minRateLimitReserve?: number) =>
      createGitHubClient({
        token: 'token',
        owner: 'MetaMask',
        repo: 'metamask-mobile',
        minRateLimitReserve,
      });

    beforeEach(() => {
      fetchMock.mockReset();
      global.fetch = fetchMock as unknown as typeof fetch;
    });

    afterEach(() => {
      global.fetch = originalFetch;
    });

    it('finds the context on a later status page', async () => {
      const firstPage = Array.from({ length: 100 }, (_, i) => ({
        context: `other-${i}`,
        state: 'success',
      }));
      fetchMock
        .mockResolvedValueOnce(fakeResponse({ statuses: firstPage }))
        .mockResolvedValueOnce(
          fakeResponse({
            statuses: [{ context: STATUS_CONTEXT, state: 'failure' }],
          }),
        );

      const status = await clientFor().getLatestCommitStatus(
        'abc',
        STATUS_CONTEXT,
      );

      expect(status).toEqual({ context: STATUS_CONTEXT, state: 'failure' });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('turns a 429 response into a RateLimitError', async () => {
      fetchMock.mockResolvedValueOnce(fakeResponse({ message: 'slow' }, 429));

      await expect(
        clientFor().compareHeadToBase('abc', 'main'),
      ).rejects.toBeInstanceOf(RateLimitError);
    });

    it('reports the rate-limit usage from the last response', async () => {
      fetchMock.mockResolvedValueOnce(
        fakeResponse({ ahead_by: 0 }, 200, {
          'x-ratelimit-limit': '1000',
          'x-ratelimit-remaining': '640',
          'x-ratelimit-used': '360',
        }),
      );
      const client = clientFor();

      await client.compareHeadToBase('abc', 'main');

      expect(client.rateLimitUsage?.()).toEqual({
        limit: 1000,
        remaining: 640,
        used: 360,
      });
    });
  });

  describe('main', () => {
    const fetchMock = jest.fn();
    const originalFetch = global.fetch;
    const baseEnv = {
      GITHUB_TOKEN: 'token',
      GITHUB_REPOSITORY: 'MetaMask/metamask-mobile',
    };

    beforeEach(() => {
      fetchMock.mockReset();
      global.fetch = fetchMock as unknown as typeof fetch;
      jest.spyOn(console, 'warn').mockImplementation(() => {});
      jest.spyOn(console, 'log').mockImplementation(() => {});
    });

    afterEach(() => {
      global.fetch = originalFetch;
      jest.restoreAllMocks();
    });

    it('does not throw in pull_request mode when the rate-limit budget is low', async () => {
      fetchMock
        .mockResolvedValueOnce(
          fakeResponse({ ahead_by: 0 }, 200, {
            'x-ratelimit-remaining': '100',
          }),
        )
        .mockResolvedValueOnce(
          fakeResponse({}, 201, { 'x-ratelimit-remaining': '99' }),
        );

      const code = await main({
        ...baseEnv,
        BRANCH_FRESHNESS_MODE: 'pull_request',
        PR_NUMBER: '1',
        PR_HEAD_SHA: 'head-sha',
        PR_BASE_REF: 'main',
      });

      expect(code).toBe(0);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('stops a scheduled sweep at the rate-limit reserve', async () => {
      fetchMock.mockResolvedValueOnce(
        fakeResponse([], 200, { 'x-ratelimit-remaining': '200' }),
      );

      const code = await main({ ...baseEnv, BRANCH_FRESHNESS_MODE: 'schedule' });

      expect(code).toBe(0);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(console.warn).toHaveBeenCalledWith(
        expect.stringContaining('Stopping early'),
      );
    });

    it('returns 1 for an unsupported mode without calling the API', async () => {
      const code = await main({ ...baseEnv, BRANCH_FRESHNESS_MODE: 'bogus' });

      expect(code).toBe(1);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});
