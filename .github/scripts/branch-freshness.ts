export const DEFAULT_MAX_AGE_HOURS = 72;
export const DEFAULT_BASE_BRANCH = 'main';
export const DEFAULT_MAX_UPDATES_PER_SWEEP = 60;
export const MIN_RATE_LIMIT_RESERVE = 250;
export const STATUS_CONTEXT = 'ci/branch-freshness';
export const MAX_STATUS_DESCRIPTION_LENGTH = 140;
const GITHUB_COMPARE_COMMITS_CAP = 250;

export class RateLimitError extends Error {}

export interface CompareCommitEntry {
  commit?: {
    committer?: { date?: string };
    author?: { date?: string };
  };
}

export interface CompareResponse {
  ahead_by: number;
  merge_base_commit?: CompareCommitEntry;
  commits?: CompareCommitEntry[];
}

export interface PullRequestSummary {
  number: number;
  draft?: boolean;
  head: { sha: string };
  base: { ref: string };
}

export interface CommitStatusEntry {
  context: string;
  state: 'error' | 'failure' | 'pending' | 'success';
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
  timestampUnavailable?: boolean;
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

export interface RateLimitUsage {
  limit: number;
  remaining: number;
  used: number;
}

export interface GitHubClient {
  rateLimitUsage?(): RateLimitUsage | null;
  compareHeadToBase(
    headSha: string,
    baseBranch: string,
  ): Promise<CompareResponse>;
  listOpenPullRequests(baseBranch: string): Promise<PullRequestSummary[]>;
  getLatestCommitStatus(
    sha: string,
    context: string,
  ): Promise<CommitStatusEntry | null>;
  createCommitStatus(params: {
    sha: string;
    state: 'success' | 'failure';
    description: string;
    targetUrl?: string;
  }): Promise<void>;
}

export function parsePositiveNumber(
  raw: string | undefined,
  fallback: number,
): number {
  const parsed = Number(raw?.trim());
  return raw?.trim() && Number.isFinite(parsed) && parsed > 0
    ? parsed
    : fallback;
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

function extractCommitDate(
  entry: CompareCommitEntry | undefined,
): string | null {
  return entry?.commit?.committer?.date ?? entry?.commit?.author?.date ?? null;
}

export function evaluateBranchFreshness(
  compare: CompareResponse,
  options: FreshnessOptions,
): FreshnessEvaluation {
  const commitsBehind = Math.max(0, compare.ahead_by ?? 0);
  if (commitsBehind === 0) {
    return { isStale: false, commitsBehind, ageHours: 0 };
  }

  const since =
    commitsBehind > GITHUB_COMPARE_COMMITS_CAP
      ? (extractCommitDate(compare.merge_base_commit) ??
        extractCommitDate(compare.commits?.[0]))
      : (extractCommitDate(compare.commits?.[0]) ??
        extractCommitDate(compare.merge_base_commit));
  const outOfSyncMs = since ? Date.parse(since) : Number.NaN;
  if (Number.isNaN(outOfSyncMs)) {
    return {
      isStale: false,
      commitsBehind,
      ageHours: 0,
      timestampUnavailable: true,
    };
  }

  const nowMs = options.nowMs ?? Date.now();
  const ageHours = Math.max(0, (nowMs - outOfSyncMs) / 3_600_000);
  return { isStale: ageHours > options.maxAgeHours, commitsBehind, ageHours };
}

export function buildStatusDescription(
  evaluation: FreshnessEvaluation,
  options: FreshnessOptions,
): string {
  if (evaluation.commitsBehind === 0) {
    return `Staleness check passed — up to date with ${options.baseBranch}`;
  }
  if (evaluation.timestampUnavailable) {
    return `Staleness check passed — unable to read divergence timestamp`;
  }
  const detail = `${formatDuration(evaluation.ageHours)} behind ${options.baseBranch}; max ${formatDuration(options.maxAgeHours)}`;
  return truncateStatusDescription(
    evaluation.isStale
      ? `PR stale (${detail}) — update branch`
      : `Staleness check passed (${detail})`,
  );
}

function isHttpForbiddenError(error: unknown): boolean {
  return (
    error instanceof Error &&
    !(error instanceof RateLimitError) &&
    (error.message.includes('HTTP 403') ||
      error.message.includes('Resource not accessible by integration'))
  );
}

export function createGitHubClient(params: {
  token: string;
  owner: string;
  repo: string;
  apiBaseUrl?: string;
  minRateLimitReserve?: number;
}): GitHubClient {
  const baseUrl = (params.apiBaseUrl ?? 'https://api.github.com').replace(
    /\/+$/,
    '',
  );
  const minRateLimitReserve = params.minRateLimitReserve ?? 0;
  const repoPath = `/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}`;
  let lastRateLimit: RateLimitUsage | null = null;

  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      signal: AbortSignal.timeout(15_000),
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${params.token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
        ...(init.headers as Record<string, string> | undefined),
      },
    });
    const method = init.method ?? 'GET';

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      const remainingHeader = response.headers.get('x-ratelimit-remaining');
      if (
        response.status === 429 ||
        (response.status === 403 &&
          (remainingHeader === '0' || /rate limit/i.test(body)))
      ) {
        throw new RateLimitError(
          `GitHub API rate limit hit on ${method} ${path} (HTTP ${response.status}).`,
        );
      }
      throw new Error(
        `GitHub API ${method} ${path} failed with HTTP ${response.status}: ${body}`,
      );
    }

    const remaining = Number.parseInt(
      response.headers.get('x-ratelimit-remaining') ?? '',
      10,
    );
    if (Number.isFinite(remaining)) {
      lastRateLimit = {
        limit: Number.parseInt(response.headers.get('x-ratelimit-limit') ?? '', 10),
        remaining,
        used: Number.parseInt(response.headers.get('x-ratelimit-used') ?? '', 10),
      };
    }
    if (
      minRateLimitReserve > 0 &&
      Number.isFinite(remaining) &&
      remaining < minRateLimitReserve
    ) {
      throw new RateLimitError(
        `Stopping early: GitHub API rate limit remaining (${remaining}) dropped below safety reserve (${minRateLimitReserve}).`,
      );
    }

    return (await response.json()) as T;
  }

  return {
    rateLimitUsage() {
      return lastRateLimit;
    },

    compareHeadToBase(headSha, baseBranch) {
      return request<CompareResponse>(
        `${repoPath}/compare/${encodeURIComponent(headSha)}...${encodeURIComponent(baseBranch)}?per_page=1`,
      );
    },

    async listOpenPullRequests(baseBranch) {
      const all: PullRequestSummary[] = [];
      const perPage = 100;
      const maxPages = 10;
      for (let page = 1; page <= maxPages; page += 1) {
        const batch = await request<PullRequestSummary[]>(
          `${repoPath}/pulls?state=open&base=${encodeURIComponent(baseBranch)}&per_page=${perPage}&page=${page}`,
        );
        all.push(...batch);
        if (batch.length < perPage) {
          return all;
        }
      }
      console.warn(
        `Open PR list reached the ${maxPages * perPage}-PR pagination cap; older PRs were not included in this sweep.`,
      );
      return all;
    },

    async getLatestCommitStatus(sha, contextName) {
      const perPage = 100;
      for (let page = 1; page <= 5; page += 1) {
        const combined = await request<{ statuses?: CommitStatusEntry[] }>(
          `${repoPath}/commits/${encodeURIComponent(sha)}/status?per_page=${perPage}&page=${page}`,
        );
        const statuses = combined.statuses ?? [];
        const match = statuses.find((s) => s.context === contextName);
        if (match) {
          return match;
        }
        if (statuses.length < perPage) {
          return null;
        }
      }
      return null;
    },

    async createCommitStatus(statusParams) {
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
  };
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
    console.log(
      `PR targets '${baseRef}', not '${options.baseBranch}'; skipping freshness check.`,
    );
    return { isStale: false, commitsBehind: 0, ageHours: 0 };
  }

  const compare = await client.compareHeadToBase(headSha, options.baseBranch);
  const evaluation = evaluateBranchFreshness(compare, options);
  const description = buildStatusDescription(evaluation, options);

  try {
    await client.createCommitStatus({
      sha: headSha,
      state: evaluation.isStale ? 'failure' : 'success',
      description,
      targetUrl,
    });
  } catch (error) {
    if (!isHttpForbiddenError(error)) {
      throw error;
    }
    console.warn(
      `Could not set ${STATUS_CONTEXT} on PR #${prNumber} (likely a fork PR); the sweep will evaluate it.`,
    );
  }

  console.log(`PR #${prNumber}: ${description}`);
  return evaluation;
}

export async function runSweepMode(params: {
  client: GitHubClient;
  options: FreshnessOptions;
  targetUrl?: string;
  maxUpdates?: number;
}): Promise<SweepSummary> {
  const {
    client,
    options,
    targetUrl,
    maxUpdates = DEFAULT_MAX_UPDATES_PER_SWEEP,
  } = params;
  const summary: SweepSummary = {
    checked: 0,
    stale: 0,
    updatedStatuses: 0,
    skippedDrafts: 0,
    errors: 0,
    rateLimited: false,
    cappedUpdates: false,
  };

  let prs: PullRequestSummary[];
  try {
    prs = await client.listOpenPullRequests(options.baseBranch);
  } catch (error) {
    if (error instanceof RateLimitError) {
      summary.rateLimited = true;
      console.warn(error.message);
      console.log(
        `Sweep complete: ${JSON.stringify({ ...summary, rateLimit: client.rateLimitUsage?.() ?? null })}`,
      );
      return summary;
    }
    throw error;
  }

  for (const pr of prs) {
    if (pr.draft) {
      summary.skippedDrafts += 1;
      continue;
    }
    try {
      const evaluation = evaluateBranchFreshness(
        await client.compareHeadToBase(pr.head.sha, options.baseBranch),
        options,
      );
      summary.checked += 1;
      if (evaluation.isStale) {
        summary.stale += 1;
      }

      const state = evaluation.isStale ? 'failure' : 'success';
      const existing = await client.getLatestCommitStatus(
        pr.head.sha,
        STATUS_CONTEXT,
      );
      if (existing?.state === state) {
        continue;
      }
      if (summary.updatedStatuses >= maxUpdates) {
        summary.cappedUpdates = true;
        break;
      }
      summary.updatedStatuses += 1;
      await client.createCommitStatus({
        sha: pr.head.sha,
        state,
        description: buildStatusDescription(evaluation, options),
        targetUrl,
      });
    } catch (error) {
      if (error instanceof RateLimitError) {
        summary.rateLimited = true;
        console.warn(error.message);
        break;
      }
      summary.errors += 1;
      console.warn(
        `Failed to evaluate PR #${pr.number}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  console.log(
    `Sweep complete: ${JSON.stringify({ ...summary, rateLimit: client.rateLimitUsage?.() ?? null })}`,
  );
  return summary;
}

export async function main(
  env: NodeJS.ProcessEnv = process.env,
): Promise<number> {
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

  const mode = env.BRANCH_FRESHNESS_MODE || env.GITHUB_EVENT_NAME || '';
  const isSweepMode =
    mode === 'schedule' || mode === 'sweep' || mode === 'workflow_dispatch';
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
    minRateLimitReserve: isSweepMode
      ? parsePositiveNumber(
          env.BRANCH_FRESHNESS_RATE_LIMIT_RESERVE,
          MIN_RATE_LIMIT_RESERVE,
        )
      : 0,
  });

  if (isSweepMode) {
    const maxUpdates = Math.max(
      1,
      Math.floor(
        parsePositiveNumber(
          env.BRANCH_FRESHNESS_MAX_UPDATES_PER_SWEEP,
          DEFAULT_MAX_UPDATES_PER_SWEEP,
        ),
      ),
    );
    await runSweepMode({ client, options, targetUrl, maxUpdates });
    return 0;
  }

  if (mode === 'pull_request') {
    const prNumber = Number.parseInt(env.PR_NUMBER ?? '', 10);
    const headSha = env.PR_HEAD_SHA ?? '';
    if (!Number.isSafeInteger(prNumber) || prNumber <= 0 || !headSha) {
      console.error(
        '::error::PR_NUMBER and PR_HEAD_SHA are required for pull_request mode.',
      );
      return 1;
    }
    await runPullRequestMode({
      client,
      prNumber,
      headSha,
      baseRef: env.PR_BASE_REF ?? '',
      options,
      targetUrl,
    });
    return 0;
  }

  if (mode === 'merge_group') {
    const mergeGroupHeadSha = env.MERGE_GROUP_HEAD_SHA || env.GITHUB_SHA || '';
    if (!mergeGroupHeadSha) {
      console.error('::error::MERGE_GROUP_HEAD_SHA is required.');
      return 1;
    }
    await client.createCommitStatus({
      sha: mergeGroupHeadSha,
      state: 'success',
      description: 'Staleness check passed (merge queue)',
      targetUrl,
    });
    return 0;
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
