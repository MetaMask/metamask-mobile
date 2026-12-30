// Opens one tracking issue for the advisories in `.tmp/audit-current.json` that no open audit issue
// lists yet, posts it to the audit Slack channel, records where the post landed on the issue (the
// autofix and repair workflows reply in that thread) and starts the audit autofix.
//   node .github/scripts/audit-autofix/escalate.ts
// Env: GH_TOKEN, GITHUB_REPOSITORY, AUDIT_ISSUE_TITLE_PREFIX; optional SLACK_BOT_TOKEN, DRY_RUN,
// AUTOFIX_DRY_RUN, DEFAULT_BRANCH.
// The autofix reads only issues and comments by `github-actions[bot]`, so GH_TOKEN must be the
// workflow's own token.
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';

import {
  issueBody,
  issueTitle,
  parseAuditOwners,
  slackAnnouncement,
  untrackedAdvisories,
} from './advisories.ts';
import type { ParsedAdvisory } from './advisories.ts';

const AUDIT_BOT = 'github-actions[bot]';
const AUTOFIX_WORKFLOW = 'audit-autofix.yml';
const SLACK_TIMEOUT_MS = 10_000;

function requiredEnv(name: string): string {
  const value = process.env[name] ?? '';
  if (value.length === 0) {
    throw new Error(`Set ${name}.`);
  }
  return value;
}

function gh(args: string[], input?: unknown): string {
  return execFileSync('gh', args, {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    ...(input === undefined ? {} : { input: JSON.stringify(input) }),
  });
}

function summary(text: string): void {
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
  }
}

const repo = requiredEnv('GITHUB_REPOSITORY');
const prefix = requiredEnv('AUDIT_ISSUE_TITLE_PREFIX');
const dryRun = process.env.DRY_RUN === 'true';
const server = process.env.GITHUB_SERVER_URL ?? 'https://github.com';
const runUrl = `${server}/${repo}/actions/runs/${process.env.GITHUB_RUN_ID ?? ''}`;

const advisories = JSON.parse(
  readFileSync('.tmp/audit-current.json', 'utf8'),
) as ParsedAdvisory[];
const openBodies = gh([
  'api',
  `/repos/${repo}/issues?state=open&per_page=100`,
  '--paginate',
  '--jq',
  `.[] | select(.pull_request == null) | select(.user.login == "${AUDIT_BOT}") | select(.title | startswith(${JSON.stringify(prefix)})) | (.body // "") | tojson`,
])
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line) as string);

const fresh = untrackedAdvisories(advisories, openBodies);
if (fresh.length === 0) {
  summary(
    `Every one of the ${advisories.length} advisories is already listed in an open audit issue (${openBodies.length} open).`,
  );
  process.exit(0);
}

const owners = parseAuditOwners(readFileSync('.github/audit-owners.yml', 'utf8'));
const title = issueTitle(prefix, fresh);
const body = issueBody(fresh, {
  runUrl,
  autofixUrl: `${server}/${repo}/actions/workflows/${AUTOFIX_WORKFLOW}`,
});

if (dryRun) {
  summary(`Dry run: would open "${title}" with:\n\n${body}`);
  process.exit(0);
}

function createIssue(assignees: string[]): { number: number; html_url: string } {
  return JSON.parse(
    gh(['api', `/repos/${repo}/issues`, '--method', 'POST', '--input', '-'], {
      title,
      body,
      assignees,
    }),
  ) as { number: number; html_url: string };
}

let issue: { number: number; html_url: string };
try {
  issue = createIssue(owners.ownerGithub ? [owners.ownerGithub] : []);
} catch (error) {
  // An owner who cannot be assigned must not stop the issue.
  console.log(`::warning::Could not assign the owner: ${String(error)}`);
  issue = createIssue([]);
}
summary(`Opened [#${issue.number}](${issue.html_url}) for ${fresh.length} advisories.`);

async function announce(): Promise<void> {
  const token = process.env.SLACK_BOT_TOKEN ?? '';
  const channel = owners.slackChannel ?? '';
  if (!token || !/^[A-Z0-9]+$/u.test(channel)) {
    console.log('::warning::No Slack token or channel ID; the issue is not announced.');
    return;
  }
  const mentions = [owners.ownerSlackId, owners.managerSlackId].filter(
    (id): id is string => id !== undefined && /^[A-Z0-9]+$/u.test(id),
  );
  try {
    const response = await fetch('https://slack.com/api/chat.postMessage', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        channel,
        text: slackAnnouncement({
          advisories: fresh,
          issueUrl: issue.html_url,
          issueNumber: issue.number,
          mentions,
        }),
        unfurl_links: false,
      }),
      signal: AbortSignal.timeout(SLACK_TIMEOUT_MS),
    });
    const result = (await response.json()) as {
      ok: boolean;
      error?: string;
      channel?: string;
      ts?: string;
    };
    const ts = result.ts ?? '';
    const postedChannel = result.channel ?? channel;
    if (!result.ok || !/^\d+\.\d+$/u.test(ts) || !/^[A-Z0-9]+$/u.test(postedChannel)) {
      console.log(`::warning::Slack did not take the post: ${result.error ?? 'no timestamp'}`);
      return;
    }
    gh(
      ['api', `/repos/${repo}/issues/${issue.number}/comments`, '--method', 'POST', '--input', '-'],
      {
        body: `Announced in Slack; the audit autofix replies in that thread.\n\n<!-- audit-slack channel=${postedChannel} ts=${ts} -->`,
      },
    );
  } catch (error) {
    // Slack is a notification; the issue is what the autofix works from.
    console.log(`::warning::Slack post failed: ${String(error)}`);
  }
}

await announce();

try {
  // `open`, not this issue: GitHub keeps one pending run per concurrency group and drops an older
  // pending one, so the run that survives must cover every open issue.
  gh(
    [
      'api',
      `/repos/${repo}/actions/workflows/${AUTOFIX_WORKFLOW}/dispatches`,
      '--method',
      'POST',
      '--input',
      '-',
    ],
    {
      ref: process.env.DEFAULT_BRANCH ?? 'main',
      inputs: {
        issues: 'open',
        'dry-run': process.env.AUTOFIX_DRY_RUN === 'true' ? 'true' : 'false',
      },
    },
  );
  summary('Started the audit autofix.');
} catch (error) {
  // The autofix's daily sweep picks the issue up.
  console.log(`::warning::Could not start the audit autofix: ${String(error)}`);
}
