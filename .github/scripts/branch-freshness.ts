import fs from 'node:fs';

export const DEFAULT_MAX_AGE_HOURS = 72;
export const DEFAULT_BASE_BRANCH = 'main';
export const DEFAULT_MAX_UPDATES_PER_SWEEP = 60;
export const DEFAULT_SWEEP_CONCURRENCY = 5;
export const MIN_RATE_LIMIT_RESERVE = 100;
export const STATUS_CONTEXT = 'ci/branch-freshness';
export const COMMENT_MARKER = '<!-- branch-freshness-notice -->';
export const MAX_STATUS_DESCRIPTION_LENGTH = 140;

export class RateLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RateLimitError';
  }
}

export interface CompareCommitEntry {
  sha?: string;
  commit?: {
    committer?: { date?: string };
    author?: { date?: string };
  };
}

export interface CompareResponse {
  status?: string;
  ahead_by: number;
  behind_by?: number;
  total_commits?: number;
  merge_base_commit?: CompareCommitEntry;
  commits?: CompareCommitEntry[];
}

export interface PullRequestSummary {
  number: number;
  draft?: boolean;
  head: {
    sha: string;
    ref?: string;
    repo?: {
      full_name?: string;
      fork?: boolean;
    } | null;
  };
  base: {
    ref: string;
  };
}

export interface CommitStatusEntry {
  context: string;
  state: 'error' | 'failure' | 'pending' | 'success';
  description?: string | null;
}

export interface IssueComment {
  id: number;
  body?: string | null;
}

export interface FreshnessOptions {
  maxAgeHours: number;
  baseBranch: string;
  nowMs?: number;
}

export interface FreshnessEvaluation {
  isStale: boolean;
  commitsBehind: number;
  ageHours: number;
  outOfSyncSince: string | null;
  reason: string;
}

export interface GitHubClient {
  compareHeadToBase(headSha: string, baseBranch: string): Promise<CompareResponse>;
  getPullRequest(prNumber: number): Promise<PullRequestSummary>;
  listOpenPullRequests(baseBranch: string): Promise<PullRequestSummary[]>;
  getLatestCommitStatus(sha: string, context: string): Promise<CommitStatusEntry | null>;
  createCommitStatus(params: {
    sha: string;
    state: 'success' | 'failure';
    description: string;
    targetUrl?: string;
  }): Promise<void>;
  listIssueComments(prNumber: number): Promise<IssueComment[]>;
  createIssueComment(prNumber: number, body: string): Promise<void>;
  updateIssueComment(commentId: number, body: string): Promise<void>;
  deleteIssueComment(commentId: number): Promise<void>;
}

export function parsePositiveNumber(
  raw: string | undefined,
  fallback: number,
): number {
  if (!raw || raw.trim() === '') {
    return fallback;
  }
  const parsed = Number(raw.trim());
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }
  return parsed;
}

/**
 * Extracts the PR number from a GitHub merge queue ref such as:
 *   - `refs/heads/gh-readonly-queue/main/pr-41928-450b84b45eba7e3076682f4ec8c9f78752166fd3`
 *   - `gh-readonly-queue/main/pr-41928-450b84b45eba7e3076682f4ec8c9f78752166fd3`
 */
export function parseMergeGroupPrNumber(headRef: string): number | null {
  const match = /\/pr-(\d+)-[0-9a-f]+$/i.exec(headRef.trim());
  if (!match) {
    return null;
  }
  const parsed = Number.parseInt(match[1], 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function formatDuration(hours: number): string {
  const safeHours = Math.max(0, Math.floor(hours));
  if (safeHours < 24) {
    return `${safeHours}h`;
  }
  const days = Math.floor(safeHours / 24);
  const remHours = safeHours % 24;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

export function truncateStatusDescription(text: string): string {
  if (text.length <= MAX_STATUS_DESCRIPTION_LENGTH) {
    return text;
  }
  return `${text.slice(0, MAX_STATUS_DESCRIPTION_LENGTH - 1)}…`;
}

function extractCommitDate(entry: CompareCommitEntry | undefined): string | null {
  return entry?.commit?.committer?.date ?? entry?.commit?.author?.date ?? null;
}

/**
 * Evaluates branch freshness from `GET /compare/{head_sha}...{base_branch}?per_page=1`.
 *
 * In `head...base`, `ahead_by` is the number of commits on `base` missing from `head`
 * (i.e. how many commits the PR is behind `base`), and `commits[0]` is the earliest
 * commit on `base` after the merge-base. Measuring age from `commits[0]` avoids
 * false positives over quiet periods (e.g. weekends) when `base` did not move.
 */
export function evaluateBranchFreshness(
  compare: CompareResponse,
  options: FreshnessOptions,
): FreshnessEvaluation {
  const commitsBehind = Math.max(0, compare.ahead_by ?? 0);
  const nowMs = options.nowMs ?? Date.now();

  if (commitsBehind === 0) {
    return {
      isStale: false,
      commitsBehind: 0,
      ageHours: 0,
      outOfSyncSince: null,
      reason: `Branch is up to date with ${options.baseBranch}.`,
    };
  }

  const outOfSyncSince =
    extractCommitDate(compare.commits?.[0]) ??
    extractCommitDate(compare.merge_base_commit);

  if (!outOfSyncSince) {
    return {
      isStale: false,
      commitsBehind,
      ageHours: 0,
      outOfSyncSince: null,
      reason: `Could not determine divergence timestamp for ${options.baseBranch}; failing open.`,
    };
  }

  const outOfSyncMs = Date.parse(outOfSyncSince);
  if (Number.isNaN(outOfSyncMs)) {
    return {
      isStale: false,
      commitsBehind,
      ageHours: 0,
      outOfSyncSince,
      reason: `Invalid divergence timestamp (${outOfSyncSince}); failing open.`,
    };
  }

  const ageHours = Math.max(0, (nowMs - outOfSyncMs) / 3_600_000);
  const isStale = ageHours > options.maxAgeHours;

  if (isStale) {
    return {
      isStale: true,
      commitsBehind,
      ageHours,
      outOfSyncSince,
      reason: `Branch has been out of sync with ${options.baseBranch} for ${formatDuration(ageHours)} (${commitsBehind} commits behind; max ${formatDuration(options.maxAgeHours)}).`,
    };
  }

  return {
    isStale: false,
    commitsBehind,
    ageHours,
    outOfSyncSince,
    reason: `Branch is ${commitsBehind} commit(s) behind ${options.baseBranch} (${formatDuration(ageHours)} old; max ${formatDuration(options.maxAgeHours)}).`,
  };
}

export function buildStatusDescription(
  evaluation: FreshnessEvaluation,
  options: FreshnessOptions,
): string {
  if (evaluation.isStale) {
    return truncateStatusDescription(
      `Out of sync with ${options.baseBranch} for ${formatDuration(evaluation.ageHours)} (${evaluation.commitsBehind} commits; max ${formatDuration(options.maxAgeHours)}). Update branch to queue.`,
    );
  }
  if (evaluation.commitsBehind === 0) {
    return truncateStatusDescription(`Up to date with ${options.baseBranch}.`);
  }
  return truncateStatusDescription(
    `${evaluation.commitsBehind} commits behind ${options.baseBranch} (${formatDuration(evaluation.ageHours)} old; max ${formatDuration(options.maxAgeHours)}).`,
  );
}

export function buildStaleComment(
  evaluation: FreshnessEvaluation,
  options: FreshnessOptions,
  source: 'merge_group' | 'pull_request',
): string {
  const heading =
    source === 'merge_group'
      ? '### Removed from merge queue: branch is out of sync with `' +
        options.baseBranch +
        '`'
      : '### Branch is out of sync with `' + options.baseBranch + '`';

  return [
    COMMENT_MARKER,
    heading,
    '',
    `This PR has been behind \`${options.baseBranch}\` for **${formatDuration(evaluation.ageHours)}** (**${evaluation.commitsBehind}** commits behind; maximum allowed is **${formatDuration(options.maxAgeHours)}**).`,
    '',
    'To unblock merging:',
    `1. Click **Update branch** (or merge/rebase \`${options.baseBranch}\` locally and push).`,
    '2. Wait for CI to pass on the updated branch, then re-queue.',
  ].join('\n');
}

function isHttpForbiddenError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.message.includes('HTTP 403') ||
      error.message.includes('Resource not accessible by integration'))
  );
}

export function createGitHubClient(params: {
  token: string;
  owner: string;
  repo: string;
  apiBaseUrl?: string;
  fetchImpl?: typeof fetch;
}): GitHubClient {
  const baseUrl = (params.apiBaseUrl ?? 'https://api.github.com').replace(
    /\/+$/,
    '',
  );
  const fetchFn = params.fetchImpl ?? fetch;
  const repoPath = `/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}`;

  async function request<T>(
    path: string,
    init: RequestInit = {},
  ): Promise<T> {
    const response = await fetchFn(`${baseUrl}${path}`, {
      ...init,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${params.token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
        ...(init.headers as Record<string, string> | undefined),
      },
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      const remainingHeader = response.headers.get('x-ratelimit-remaining');
      if (
        response.status === 429 ||
        (response.status === 403 &&
          (remainingHeader === '0' || /rate limit/i.test(body)))
      ) {
        throw new RateLimitError(
          `GitHub API rate limit hit on ${init.method ?? 'GET'} ${path} (HTTP ${response.status}).`,
        );
      }
      throw new Error(
        `GitHub API ${init.method ?? 'GET'} ${path} failed with HTTP ${response.status}: ${body}`,
      );
    }

    const remainingHeader = response.headers.get('x-ratelimit-remaining');
    if (remainingHeader !== null) {
      const remaining = Number.parseInt(remainingHeader, 10);
      if (Number.isFinite(remaining) && remaining < MIN_RATE_LIMIT_RESERVE) {
        throw new RateLimitError(
          `Stopping early: GitHub API rate limit remaining (${remaining}) dropped below safety reserve (${MIN_RATE_LIMIT_RESERVE}).`,
        );
      }
    }

    if (response.status === 204) {
      return undefined as unknown as T;
    }

    return (await response.json()) as T;
  }

  return {
    async compareHeadToBase(
      headSha: string,
      baseBranch: string,
    ): Promise<CompareResponse> {
      return request<CompareResponse>(
        `${repoPath}/compare/${encodeURIComponent(headSha)}...${encodeURIComponent(baseBranch)}?per_page=1`,
      );
    },

    async getPullRequest(prNumber: number): Promise<PullRequestSummary> {
      return request<PullRequestSummary>(`${repoPath}/pulls/${prNumber}`);
    },

    async listOpenPullRequests(
      baseBranch: string,
    ): Promise<PullRequestSummary[]> {
      const all: PullRequestSummary[] = [];
      let page = 1;
      const perPage = 100;
      const maxPages = 10;

      while (page <= maxPages) {
        const batch = await request<PullRequestSummary[]>(
          `${repoPath}/pulls?state=open&base=${encodeURIComponent(baseBranch)}&per_page=${perPage}&page=${page}`,
        );
        all.push(...batch);
        if (batch.length < perPage) {
          break;
        }
        if (page === maxPages) {
          console.warn(
            `Open PR list reached the ${maxPages * perPage}-PR pagination cap; older PRs were not included in this sweep.`,
          );
        }
        page += 1;
      }

      return all;
    },

    async getLatestCommitStatus(
      sha: string,
      contextName: string,
    ): Promise<CommitStatusEntry | null> {
      const combined = await request<{ statuses?: CommitStatusEntry[] }>(
        `${repoPath}/commits/${encodeURIComponent(sha)}/status`,
      );
      return (
        combined.statuses?.find((s) => s.context === contextName) ?? null
      );
    },

    async createCommitStatus(statusParams: {
      sha: string;
      state: 'success' | 'failure';
      description: string;
      targetUrl?: string;
    }): Promise<void> {
      await request<unknown>(
        `${repoPath}/statuses/${encodeURIComponent(statusParams.sha)}`,
        {
          method: 'POST',
          body: JSON.stringify({
            state: statusParams.state,
            context: STATUS_CONTEXT,
            description: truncateStatusDescription(statusParams.description),
            ...(statusParams.targetUrl
              ? { target_url: statusParams.targetUrl }
              : {}),
          }),
        },
      );
    },

    async listIssueComments(prNumber: number): Promise<IssueComment[]> {
      const all: IssueComment[] = [];
      let page = 1;
      const perPage = 100;
      const maxPages = 10;

      while (page <= maxPages) {
        const batch = await request<IssueComment[]>(
          `${repoPath}/issues/${prNumber}/comments?per_page=${perPage}&page=${page}`,
        );
        all.push(...batch);
        if (batch.length < perPage) {
          break;
        }
        page += 1;
      }

      return all;
    },

    async createIssueComment(prNumber: number, body: string): Promise<void> {
      await request<unknown>(`${repoPath}/issues/${prNumber}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body }),
      });
    },

    async updateIssueComment(commentId: number, body: string): Promise<void> {
      await request<unknown>(`${repoPath}/issues/comments/${commentId}`, {
        method: 'PATCH',
        body: JSON.stringify({ body }),
      });
    },

    async deleteIssueComment(commentId: number): Promise<void> {
      await request<unknown>(`${repoPath}/issues/comments/${commentId}`, {
        method: 'DELETE',
      });
    },
  };
}

async function upsertStaleComment(
  client: GitHubClient,
  prNumber: number,
  body: string,
): Promise<void> {
  try {
    const comments = await client.listIssueComments(prNumber);
    const existing = comments.find((c) => c.body?.includes(COMMENT_MARKER));
    if (existing) {
      await client.updateIssueComment(existing.id, body);
    } else {
      await client.createIssueComment(prNumber, body);
    }
  } catch (error) {
    if (isHttpForbiddenError(error)) {
      console.warn(
        `Unable to post/update branch freshness comment on PR #${prNumber} (insufficient token permissions, likely fork PR).`,
      );
      return;
    }
    throw error;
  }
}

async function deleteStaleCommentIfPresent(
  client: GitHubClient,
  prNumber: number,
): Promise<void> {
  try {
    const comments = await client.listIssueComments(prNumber);
    const existing = comments.find((c) => c.body?.includes(COMMENT_MARKER));
    if (existing) {
      await client.deleteIssueComment(existing.id);
    }
  } catch (error) {
    if (isHttpForbiddenError(error)) {
      return;
    }
    throw error;
  }
}

export async function runPullRequestMode(params: {
  client: GitHubClient;
  prNumber: number;
  headSha: string;
  baseRef: string;
  options: FreshnessOptions;
  targetUrl?: string;
}): Promise<FreshnessEvaluation> {
  const { client, prNumber, headSha, baseRef, options, targetUrl } = params;

  if (baseRef !== options.baseBranch) {
    const evaluation: FreshnessEvaluation = {
      isStale: false,
      commitsBehind: 0,
      ageHours: 0,
      outOfSyncSince: null,
      reason: `PR targets '${baseRef}', not '${options.baseBranch}'; skipping freshness check.`,
    };
    console.log(evaluation.reason);
    return evaluation;
  }

  const compare = await client.compareHeadToBase(headSha, options.baseBranch);
  const evaluation = evaluateBranchFreshness(compare, options);
  const description = buildStatusDescription(evaluation, options);
  const desiredState = evaluation.isStale ? 'failure' : 'success';

  try {
    await client.createCommitStatus({
      sha: headSha,
      state: desiredState,
      description,
      targetUrl,
    });
  } catch (error) {
    if (isHttpForbiddenError(error)) {
      console.warn(
        `Unable to set ${STATUS_CONTEXT} status on PR #${prNumber} (${headSha}) due to token permissions (likely fork PR); scheduled sweep will evaluate it.`,
      );
    } else {
      throw error;
    }
  }

  if (evaluation.isStale) {
    await upsertStaleComment(
      client,
      prNumber,
      buildStaleComment(evaluation, options, 'pull_request'),
    );
  } else {
    await deleteStaleCommentIfPresent(client, prNumber);
  }

  console.log(`PR #${prNumber}: ${evaluation.reason}`);
  return evaluation;
}

export interface SweepSummary {
  checked: number;
  stale: number;
  updatedStatuses: number;
  skippedDrafts: number;
  errors: number;
  rateLimited: boolean;
  cappedUpdates: boolean;
}

export async function runSweepMode(params: {
  client: GitHubClient;
  options: FreshnessOptions;
  targetUrl?: string;
  maxUpdates?: number;
  concurrency?: number;
}): Promise<SweepSummary> {
  const {
    client,
    options,
    targetUrl,
    maxUpdates = DEFAULT_MAX_UPDATES_PER_SWEEP,
    concurrency = DEFAULT_SWEEP_CONCURRENCY,
  } = params;
  const prs = await client.listOpenPullRequests(options.baseBranch);

  const summary: SweepSummary = {
    checked: 0,
    stale: 0,
    updatedStatuses: 0,
    skippedDrafts: 0,
    errors: 0,
    rateLimited: false,
    cappedUpdates: false,
  };

  const nonDraftPrs: PullRequestSummary[] = [];
  for (const pr of prs) {
    if (pr.draft) {
      summary.skippedDrafts += 1;
    } else {
      nonDraftPrs.push(pr);
    }
  }

  let nextIndex = 0;
  let stopEarly = false;

  async function processOne(pr: PullRequestSummary): Promise<void> {
    if (stopEarly) {
      return;
    }

    try {
      const compare = await client.compareHeadToBase(
        pr.head.sha,
        options.baseBranch,
      );
      const evaluation = evaluateBranchFreshness(compare, options);
      summary.checked += 1;
      if (evaluation.isStale) {
        summary.stale += 1;
      }

      const desiredState: 'success' | 'failure' = evaluation.isStale
        ? 'failure'
        : 'success';
      const existing = await client.getLatestCommitStatus(
        pr.head.sha,
        STATUS_CONTEXT,
      );

      // Avoid burning GitHub's 1,000-status-per-SHA limit on no-op sweeps.
      if (!existing || existing.state !== desiredState) {
        if (summary.updatedStatuses >= maxUpdates) {
          summary.cappedUpdates = true;
          stopEarly = true;
          return;
        }
        summary.updatedStatuses += 1;

        await client.createCommitStatus({
          sha: pr.head.sha,
          state: desiredState,
          description: buildStatusDescription(evaluation, options),
          targetUrl,
        });

        // Only comment when a previously fresh PR transitions to stale so the
        // initial rollout backfill does not spam hundreds of old open PRs.
        if (evaluation.isStale && existing?.state === 'success') {
          await upsertStaleComment(
            client,
            pr.number,
            buildStaleComment(evaluation, options, 'pull_request'),
          );
        } else if (!evaluation.isStale) {
          await deleteStaleCommentIfPresent(client, pr.number);
        }
      }
    } catch (error) {
      if (error instanceof RateLimitError) {
        summary.rateLimited = true;
        stopEarly = true;
        console.warn(error.message);
        return;
      }
      summary.errors += 1;
      console.warn(
        `Failed to evaluate PR #${pr.number}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  const workerCount = Math.max(1, Math.min(concurrency, nonDraftPrs.length));
  const workers = Array.from({ length: workerCount }, async () => {
    while (!stopEarly && nextIndex < nonDraftPrs.length) {
      const idx = nextIndex;
      nextIndex += 1;
      await processOne(nonDraftPrs[idx]);
    }
  });
  await Promise.all(workers);

  console.log(
    `Sweep complete: checked=${summary.checked}, stale=${summary.stale}, updatedStatuses=${summary.updatedStatuses}, skippedDrafts=${summary.skippedDrafts}, errors=${summary.errors}, rateLimited=${summary.rateLimited}, cappedUpdates=${summary.cappedUpdates}`,
  );
  return summary;
}

export async function runMergeGroupMode(params: {
  client: GitHubClient;
  mergeGroupHeadRef: string;
  mergeGroupHeadSha: string;
  options: FreshnessOptions;
  gateOnly: boolean;
  targetUrl?: string;
}): Promise<FreshnessEvaluation> {
  const {
    client,
    mergeGroupHeadRef,
    mergeGroupHeadSha,
    options,
    gateOnly,
    targetUrl,
  } = params;

  const prNumber = parseMergeGroupPrNumber(mergeGroupHeadRef);
  if (prNumber === null) {
    const evaluation: FreshnessEvaluation = {
      isStale: false,
      commitsBehind: 0,
      ageHours: 0,
      outOfSyncSince: null,
      reason: `Could not parse PR number from merge_group ref '${mergeGroupHeadRef}'; failing open.`,
    };
    console.warn(evaluation.reason);
    if (!gateOnly) {
      await client.createCommitStatus({
        sha: mergeGroupHeadSha,
        state: 'success',
        description: 'Branch freshness check passed (unrecognized queue ref).',
        targetUrl,
      });
    }
    return evaluation;
  }

  const pr = await client.getPullRequest(prNumber);
  if (pr.base.ref !== options.baseBranch) {
    const evaluation: FreshnessEvaluation = {
      isStale: false,
      commitsBehind: 0,
      ageHours: 0,
      outOfSyncSince: null,
      reason: `PR #${prNumber} targets '${pr.base.ref}', not '${options.baseBranch}'; skipping freshness check.`,
    };
    console.log(evaluation.reason);
    if (!gateOnly) {
      await client.createCommitStatus({
        sha: mergeGroupHeadSha,
        state: 'success',
        description: `Not targeting ${options.baseBranch}; freshness check skipped.`,
        targetUrl,
      });
    }
    return evaluation;
  }

  const compare = await client.compareHeadToBase(
    pr.head.sha,
    options.baseBranch,
  );
  const evaluation = evaluateBranchFreshness(compare, options);
  const description = buildStatusDescription(evaluation, options);

  if (!gateOnly) {
    await client.createCommitStatus({
      sha: mergeGroupHeadSha,
      state: evaluation.isStale ? 'failure' : 'success',
      description,
      targetUrl,
    });

    if (evaluation.isStale) {
      await upsertStaleComment(
        client,
        prNumber,
        buildStaleComment(evaluation, options, 'merge_group'),
      );
    }
  }

  if (evaluation.isStale) {
    console.error(`::error::PR #${prNumber} evicted from merge queue: ${evaluation.reason}`);
  } else {
    console.log(`PR #${prNumber} merge queue freshness passed: ${evaluation.reason}`);
  }

  return evaluation;
}

function writeGitHubOutput(
  outputFile: string | undefined,
  entries: Record<string, string>,
): void {
  if (!outputFile) {
    return;
  }
  const lines = Object.entries(entries).map(([k, v]) => `${k}=${v}`);
  fs.appendFileSync(outputFile, `${lines.join('\n')}\n`, 'utf8');
}

function writeStepSummary(
  summaryFile: string | undefined,
  markdown: string,
): void {
  if (!summaryFile) {
    return;
  }
  fs.appendFileSync(summaryFile, `${markdown}\n`, 'utf8');
}

export async function main(env: NodeJS.ProcessEnv = process.env): Promise<number> {
  const token = env.GITHUB_TOKEN;
  if (!token) {
    console.error('::error::GITHUB_TOKEN is required.');
    return 1;
  }

  const repository = env.GITHUB_REPOSITORY ?? '';
  const [owner, repo] = repository.split('/');
  if (!owner || !repo) {
    console.error(
      `::error::Invalid GITHUB_REPOSITORY '${repository}'; expected 'owner/repo'.`,
    );
    return 1;
  }

  const mode = env.BRANCH_FRESHNESS_MODE ?? env.GITHUB_EVENT_NAME ?? '';
  const options: FreshnessOptions = {
    maxAgeHours: parsePositiveNumber(
      env.BRANCH_FRESHNESS_MAX_AGE_HOURS,
      DEFAULT_MAX_AGE_HOURS,
    ),
    baseBranch: env.BRANCH_FRESHNESS_BASE_BRANCH?.trim() || DEFAULT_BASE_BRANCH,
  };

  const targetUrl =
    env.GITHUB_SERVER_URL && env.GITHUB_RUN_ID
      ? `${env.GITHUB_SERVER_URL}/${owner}/${repo}/actions/runs/${env.GITHUB_RUN_ID}`
      : undefined;

  const client = createGitHubClient({
    token,
    owner,
    repo,
    apiBaseUrl: env.GITHUB_API_URL,
  });

  if (mode === 'schedule' || mode === 'sweep' || mode === 'workflow_dispatch') {
    const maxUpdates = Math.max(
      1,
      Math.floor(
        parsePositiveNumber(
          env.BRANCH_FRESHNESS_MAX_UPDATES_PER_SWEEP,
          DEFAULT_MAX_UPDATES_PER_SWEEP,
        ),
      ),
    );
    const summary = await runSweepMode({
      client,
      options,
      targetUrl,
      maxUpdates,
    });
    writeStepSummary(
      env.GITHUB_STEP_SUMMARY,
      [
        '### Branch Freshness Sweep',
        '',
        `| Checked | Stale | Statuses Updated | Skipped Drafts | Errors | Rate Limited | Capped |`,
        `| --- | --- | --- | --- | --- | --- | --- |`,
        `| ${summary.checked} | ${summary.stale} | ${summary.updatedStatuses} | ${summary.skippedDrafts} | ${summary.errors} | ${summary.rateLimited} | ${summary.cappedUpdates} |`,
      ].join('\n'),
    );
    return 0;
  }

  if (mode === 'pull_request') {
    const prNumber = Number.parseInt(env.PR_NUMBER ?? '', 10);
    const headSha = env.PR_HEAD_SHA ?? '';
    const baseRef = env.PR_BASE_REF ?? '';

    if (!Number.isSafeInteger(prNumber) || prNumber <= 0 || !headSha) {
      console.error(
        '::error::PR_NUMBER and PR_HEAD_SHA are required for pull_request mode.',
      );
      return 1;
    }

    const evaluation = await runPullRequestMode({
      client,
      prNumber,
      headSha,
      baseRef,
      options,
      targetUrl,
    });

    writeStepSummary(
      env.GITHUB_STEP_SUMMARY,
      `### Branch Freshness\n\n- **Status:** ${evaluation.isStale ? 'Stale (blocked from merge queue)' : 'Fresh'}\n- **Details:** ${evaluation.reason}`,
    );

    // On pull_request, the commit status (`ci/branch-freshness`) carries the
    // required pass/fail signal; keeping the job exit 0 avoids double-failing.
    return 0;
  }

  if (mode === 'merge_group' || mode === 'merge-queue-gate') {
    const mergeGroupHeadRef = env.MERGE_GROUP_HEAD_REF ?? env.GITHUB_REF ?? '';
    const mergeGroupHeadSha = env.MERGE_GROUP_HEAD_SHA ?? env.GITHUB_SHA ?? '';
    const gateOnly = mode === 'merge-queue-gate';

    const evaluation = await runMergeGroupMode({
      client,
      mergeGroupHeadRef,
      mergeGroupHeadSha,
      options,
      gateOnly,
      targetUrl,
    });

    writeGitHubOutput(env.GITHUB_OUTPUT, {
      branch_stale: evaluation.isStale ? 'true' : 'false',
    });

    writeStepSummary(
      env.GITHUB_STEP_SUMMARY,
      `### Merge Queue Branch Freshness\n\n- **Result:** ${evaluation.isStale ? 'Evicted (stale branch)' : 'Passed'}\n- **Details:** ${evaluation.reason}`,
    );

    // In merge-queue-gate mode (get-requirements.yml), exit 0 so GitHub Actions
    // propagates `branch_stale=true` and `skip_everything=true` outputs to
    // ci-status-gate (which fails the run cleanly) and log-merge-group-failure
    // (which skips logging intentional staleness evictions).
    return gateOnly ? 0 : evaluation.isStale ? 1 : 0;
  }

  console.error(`::error::Unsupported BRANCH_FRESHNESS_MODE '${mode}'.`);
  return 1;
}

if (
  process.env.JEST_WORKER_ID === undefined &&
  typeof process.argv[1] === 'string' &&
  process.argv[1].endsWith('branch-freshness.ts')
) {
  main()
    .then((code) => {
      process.exit(code);
    })
    .catch((error: unknown) => {
      console.error(error);
      process.exit(1);
    });
}
