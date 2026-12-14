import {
  COMMENT_MARKER,
  CompareResponse,
  FreshnessOptions,
  GitHubClient,
  MAX_STATUS_DESCRIPTION_LENGTH,
  RateLimitError,
  STATUS_CONTEXT,
  buildStaleComment,
  buildStatusDescription,
  evaluateBranchFreshness,
  formatDuration,
  parseMergeGroupPrNumber,
  parsePositiveNumber,
  runMergeGroupMode,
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
    getPullRequest: jest.fn(),
    listOpenPullRequests: jest.fn(),
    getLatestCommitStatus: jest.fn(),
    createCommitStatus: jest.fn(),
    listIssueComments: jest.fn().mockResolvedValue([]),
    createIssueComment: jest.fn(),
    updateIssueComment: jest.fn(),
    deleteIssueComment: jest.fn(),
    ...overrides,
  } as jest.Mocked<GitHubClient>;
}

describe('branch-freshness', () => {
  describe('parsePositiveNumber', () => {
    it('parses valid positive numbers', () => {
      expect(parsePositiveNumber('48', 72)).toBe(48);
      expect(parsePositiveNumber(' 2.5 ', 72)).toBe(2.5);
    });

    it('falls back for empty, non-positive, or invalid inputs', () => {
      expect(parsePositiveNumber(undefined, 72)).toBe(72);
      expect(parsePositiveNumber('', 72)).toBe(72);
      expect(parsePositiveNumber('0', 72)).toBe(72);
      expect(parsePositiveNumber('-10', 72)).toBe(72);
      expect(parsePositiveNumber('abc', 72)).toBe(72);
    });
  });

  describe('parseMergeGroupPrNumber', () => {
    it('extracts PR number from full and short merge queue refs', () => {
      expect(
        parseMergeGroupPrNumber(
          'refs/heads/gh-readonly-queue/main/pr-41928-450b84b45eba7e3076682f4ec8c9f78752166fd3',
        ),
      ).toBe(41928);
      expect(
        parseMergeGroupPrNumber(
          'gh-readonly-queue/main/pr-99-abcdef0123456789',
        ),
      ).toBe(99);
    });

    it('returns null for unrecognized refs', () => {
      expect(parseMergeGroupPrNumber('refs/heads/main')).toBeNull();
      expect(parseMergeGroupPrNumber('')).toBeNull();
    });
  });

  describe('formatDuration', () => {
    it('formats hours and days cleanly', () => {
      expect(formatDuration(0)).toBe('0h');
      expect(formatDuration(-5)).toBe('0h');
      expect(formatDuration(18.7)).toBe('18h');
      expect(formatDuration(72)).toBe('3d');
      expect(formatDuration(75.9)).toBe('3d 3h');
    });
  });

  describe('truncateStatusDescription', () => {
    it('leaves descriptions within the 140-char limit untouched', () => {
      const text = 'a'.repeat(MAX_STATUS_DESCRIPTION_LENGTH);
      expect(truncateStatusDescription(text)).toBe(text);
    });

    it('truncates long descriptions with an ellipsis', () => {
      const text = 'a'.repeat(200);
      const result = truncateStatusDescription(text);
      expect(result).toHaveLength(MAX_STATUS_DESCRIPTION_LENGTH);
      expect(result.endsWith('…')).toBe(true);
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
        // Merge-base was 4 days ago, but main only moved 2 hours ago.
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

    it('falls back to merge_base_commit date when commits array is empty', () => {
      const compare: CompareResponse = {
        ahead_by: 300,
        commits: [],
        merge_base_commit: {
          commit: { committer: { date: '2026-12-09T12:00:00Z' } },
        },
      };
      const result = evaluateBranchFreshness(compare, BASE_OPTIONS);
      expect(result.isStale).toBe(true);
      expect(result.ageHours).toBeCloseTo(120, 5);
    });

    it('fails open if timestamps are missing or invalid', () => {
      expect(
        evaluateBranchFreshness({ ahead_by: 5, commits: [] }, BASE_OPTIONS)
          .isStale,
      ).toBe(false);
      expect(
        evaluateBranchFreshness(
          {
            ahead_by: 5,
            commits: [{ commit: { committer: { date: 'not-a-date' } } }],
          },
          BASE_OPTIONS,
        ).isStale,
      ).toBe(false);
    });
  });

  describe('buildStatusDescription and buildStaleComment', () => {
    it('formats clear descriptions and comments', () => {
      const staleEval = evaluateBranchFreshness(
        {
          ahead_by: 24,
          commits: [{ commit: { committer: { date: '2026-12-10T00:00:00Z' } } }],
        },
        BASE_OPTIONS,
      );
      const desc = buildStatusDescription(staleEval, BASE_OPTIONS);
      expect(desc).toContain('Out of sync with main');
      expect(desc).toContain('24 commits');
      expect(desc.length).toBeLessThanOrEqual(MAX_STATUS_DESCRIPTION_LENGTH);

      const comment = buildStaleComment(staleEval, BASE_OPTIONS, 'merge_group');
      expect(comment).toContain(COMMENT_MARKER);
      expect(comment).toContain('Removed from merge queue');
      expect(comment).toContain('Update branch');
    });
  });

  describe('runPullRequestMode', () => {
    it('posts success status and deletes prior stale comment when PR is fresh', async () => {
      const client = createMockClient({
        compareHeadToBase: jest.fn().mockResolvedValue({ ahead_by: 0 }),
        listIssueComments: jest
          .fn()
          .mockResolvedValue([{ id: 77, body: `${COMMENT_MARKER}\nold` }]),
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
        expect.objectContaining({ sha: 'abc123', state: 'success' }),
      );
      expect(client.deleteIssueComment).toHaveBeenCalledWith(77);
    });

    it('posts failure status and notice comment when PR is stale', async () => {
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
        expect.objectContaining({ sha: 'abc123', state: 'failure' }),
      );
      expect(client.createIssueComment).toHaveBeenCalledWith(
        123,
        expect.stringContaining(COMMENT_MARKER),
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
      expect(client.createCommitStatus).not.toHaveBeenCalled();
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
  });

  describe('runSweepMode', () => {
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
        getLatestCommitStatus: jest
          .fn()
          .mockImplementation(async (sha: string) => {
            if (sha === 'sha-fresh') {
              return { context: STATUS_CONTEXT, state: 'success' };
            }
            return { context: STATUS_CONTEXT, state: 'success' };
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
  });

  describe('runSweepMode comments', () => {
    const stalePr = {
      number: 77,
      draft: false,
      head: { sha: 'sha-stale' },
      base: { ref: 'main' },
    };

    it('posts a notice comment when a PR is newly flagged', async () => {
      const client = createMockClient({
        listOpenPullRequests: jest.fn().mockResolvedValue([stalePr]),
        compareHeadToBase: jest.fn().mockResolvedValue({
          ahead_by: 20,
          commits: [{ commit: { committer: { date: '2026-12-08T00:00:00Z' } } }],
        }),
        getLatestCommitStatus: jest.fn().mockResolvedValue({
          context: STATUS_CONTEXT,
          state: 'success',
        }),
      });

      await runSweepMode({ client, options: BASE_OPTIONS });

      expect(client.createIssueComment).toHaveBeenCalledWith(
        77,
        expect.stringContaining(COMMENT_MARKER),
      );
    });

    it('does not re-comment a PR that is already flagged', async () => {
      const client = createMockClient({
        listOpenPullRequests: jest.fn().mockResolvedValue([stalePr]),
        compareHeadToBase: jest.fn().mockResolvedValue({
          ahead_by: 20,
          commits: [{ commit: { committer: { date: '2026-12-08T00:00:00Z' } } }],
        }),
        getLatestCommitStatus: jest.fn().mockResolvedValue({
          context: STATUS_CONTEXT,
          state: 'failure',
        }),
      });

      const summary = await runSweepMode({ client, options: BASE_OPTIONS });

      expect(summary.updatedStatuses).toBe(0);
      expect(client.createIssueComment).not.toHaveBeenCalled();
      expect(client.updateIssueComment).not.toHaveBeenCalled();
    });

    it('removes the notice comment when a flagged PR becomes fresh', async () => {
      const client = createMockClient({
        listOpenPullRequests: jest.fn().mockResolvedValue([stalePr]),
        compareHeadToBase: jest.fn().mockResolvedValue({ ahead_by: 0 }),
        getLatestCommitStatus: jest.fn().mockResolvedValue({
          context: STATUS_CONTEXT,
          state: 'failure',
        }),
        listIssueComments: jest
          .fn()
          .mockResolvedValue([{ id: 99, body: `${COMMENT_MARKER}\nold` }]),
      });

      await runSweepMode({ client, options: BASE_OPTIONS });

      expect(client.createCommitStatus).toHaveBeenCalledWith(
        expect.objectContaining({ sha: 'sha-stale', state: 'success' }),
      );
      expect(client.deleteIssueComment).toHaveBeenCalledWith(99);
    });

    it('does not spam comments when backfilling an already-stale PR with no prior status', async () => {
      const client = createMockClient({
        listOpenPullRequests: jest.fn().mockResolvedValue([stalePr]),
        compareHeadToBase: jest.fn().mockResolvedValue({
          ahead_by: 20,
          commits: [{ commit: { committer: { date: '2026-12-08T00:00:00Z' } } }],
        }),
        getLatestCommitStatus: jest.fn().mockResolvedValue(null),
      });

      const summary = await runSweepMode({ client, options: BASE_OPTIONS });

      expect(summary.updatedStatuses).toBe(1);
      expect(client.createCommitStatus).toHaveBeenCalledWith(
        expect.objectContaining({ sha: 'sha-stale', state: 'failure' }),
      );
      expect(client.createIssueComment).not.toHaveBeenCalled();
    });

    it('stops early when hitting a RateLimitError', async () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const client = createMockClient({
        listOpenPullRequests: jest.fn().mockResolvedValue([
          stalePr,
          { ...stalePr, number: 78, head: { sha: 'sha-stale-2' } },
        ]),
        compareHeadToBase: jest
          .fn()
          .mockRejectedValue(new RateLimitError('rate limit hit')),
      });

      const summary = await runSweepMode({
        client,
        options: BASE_OPTIONS,
        concurrency: 1,
      });

      expect(summary.rateLimited).toBe(true);
      expect(summary.errors).toBe(0);
      expect(client.compareHeadToBase).toHaveBeenCalledTimes(1);
      warnSpy.mockRestore();
    });

    it('caps status updates per sweep at maxUpdates', async () => {
      const client = createMockClient({
        listOpenPullRequests: jest.fn().mockResolvedValue([
          stalePr,
          { ...stalePr, number: 78, head: { sha: 'sha-stale-2' } },
          { ...stalePr, number: 79, head: { sha: 'sha-stale-3' } },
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
        concurrency: 1,
      });

      expect(summary.updatedStatuses).toBe(1);
      expect(summary.cappedUpdates).toBe(true);
      expect(client.createCommitStatus).toHaveBeenCalledTimes(1);
    });
  });

  describe('runMergeGroupMode', () => {
    it('posts failure status and PR comment when stale in full mode', async () => {
      const errorSpy = jest
        .spyOn(console, 'error')
        .mockImplementation(() => {});
      const client = createMockClient({
        getPullRequest: jest.fn().mockResolvedValue({
          number: 41928,
          head: { sha: 'pr-head-sha' },
          base: { ref: 'main' },
        }),
        compareHeadToBase: jest.fn().mockResolvedValue({
          ahead_by: 30,
          commits: [{ commit: { committer: { date: '2026-12-09T00:00:00Z' } } }],
        }),
      });

      const evaluation = await runMergeGroupMode({
        client,
        mergeGroupHeadRef:
          'refs/heads/gh-readonly-queue/main/pr-41928-450b84b45eba7e3076682f4ec8c9f78752166fd3',
        mergeGroupHeadSha: 'mq-sha',
        options: BASE_OPTIONS,
        gateOnly: false,
      });

      expect(evaluation.isStale).toBe(true);
      expect(client.createCommitStatus).toHaveBeenCalledWith(
        expect.objectContaining({ sha: 'mq-sha', state: 'failure' }),
      );
      expect(client.createIssueComment).toHaveBeenCalledWith(
        41928,
        expect.stringContaining(COMMENT_MARKER),
      );
      errorSpy.mockRestore();
    });

    it('does not post status or comment when gateOnly is true', async () => {
      const errorSpy = jest
        .spyOn(console, 'error')
        .mockImplementation(() => {});
      const client = createMockClient({
        getPullRequest: jest.fn().mockResolvedValue({
          number: 41928,
          head: { sha: 'pr-head-sha' },
          base: { ref: 'main' },
        }),
        compareHeadToBase: jest.fn().mockResolvedValue({
          ahead_by: 30,
          commits: [{ commit: { committer: { date: '2026-12-09T00:00:00Z' } } }],
        }),
      });

      const evaluation = await runMergeGroupMode({
        client,
        mergeGroupHeadRef:
          'refs/heads/gh-readonly-queue/main/pr-41928-450b84b45eba7e3076682f4ec8c9f78752166fd3',
        mergeGroupHeadSha: 'mq-sha',
        options: BASE_OPTIONS,
        gateOnly: true,
      });

      expect(evaluation.isStale).toBe(true);
      expect(client.createCommitStatus).not.toHaveBeenCalled();
      expect(client.createIssueComment).not.toHaveBeenCalled();
      errorSpy.mockRestore();
    });

    it('fails open on unrecognized merge_group refs', async () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const client = createMockClient();

      const evaluation = await runMergeGroupMode({
        client,
        mergeGroupHeadRef: 'refs/heads/unexpected-ref',
        mergeGroupHeadSha: 'mq-sha',
        options: BASE_OPTIONS,
        gateOnly: false,
      });

      expect(evaluation.isStale).toBe(false);
      expect(client.createCommitStatus).toHaveBeenCalledWith(
        expect.objectContaining({ sha: 'mq-sha', state: 'success' }),
      );
      warnSpy.mockRestore();
    });
  });
});
