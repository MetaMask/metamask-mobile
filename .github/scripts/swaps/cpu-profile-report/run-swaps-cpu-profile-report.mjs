/**
 * GitHub Actions entrypoint for swaps-cpu-profile-report.mjs. Lists the
 * scheduled runs and downloads their artifacts with `gh` (needs GH_TOKEN), and
 * writes the weekly summary and the Slack post to `$OUT_DIR`; the workflow posts it.
 * With LITELLM_API_KEY set, each flagged scenario also gets
 * an AI audit (AUDIT_ALL=true audits every scenario); an audit that fails is noted in the full report and never fails the job.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  AUDIT_MODEL,
  AUDIT_SKILLS_REF,
  LITELLM_BASE_URL,
  PERFORMANCE_WORKFLOW,
  SCENARIOS,
  SLACK_CHANNEL_ID,
} from './swaps-cpu-profile-report.config.mjs';
import {
  buildFullReport,
  buildSlackMessage,
  compareWithBaseline,
  failedTestNames,
  lastWeek,
  medianRunId,
  scenarioAudits,
  scenarioSample,
  summarizeScenario,
} from './swaps-cpu-profile-report.mjs';

const repo = process.env.GITHUB_REPOSITORY || 'MetaMask/metamask-mobile';
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'swaps-cpu-profile-'));
const DAY_MS = 24 * 60 * 60 * 1000;
const gh = (args) =>
  execFileSync('gh', args, { encoding: 'utf8', stdio: 'pipe' });

function listRuns({ start, end }) {
  // `a..b` includes `b`, so the range stops one second before the next week starts.
  const created = `${start.toISOString()}..${new Date(end - 1000).toISOString()}`;
  const runs = gh(
    ['run', 'list', '-R', repo, '-w', PERFORMANCE_WORKFLOW]
      .concat(['-e', 'schedule', '-b', 'main', '--created', created])
      .concat(['-L', '100', '--json', 'databaseId']),
  );
  return JSON.parse(runs).map((run) => run.databaseId);
}

/** The weekly summary artifact is named by its window's first and last day, so last week's can be looked up directly. */
function summaryArtifact({ start, end }) {
  const day = (date) => date.toISOString().slice(0, 10);
  return `swaps-cpu-profile-summary-${day(start)}_${day(new Date(end - DAY_MS))}`;
}

function readArtifactJson(runId, artifact, file) {
  const target = path.join(directory, `${runId}-${artifact}`);
  gh(['run', 'download', `${runId}`, '-R', repo, '-n', artifact, '-D', target]);
  return JSON.parse(fs.readFileSync(path.join(target, file), 'utf8'));
}

/** A week's summary from its newest unexpired artifact on main; null after a missed week. */
function savedSummary(name) {
  try {
    const { artifacts } = JSON.parse(
      gh(['api', `repos/${repo}/actions/artifacts?name=${name}`]),
    );
    const artifact = artifacts.find(
      ({ expired, workflow_run: run }) =>
        !expired && run?.head_branch === 'main',
    );
    return artifact
      ? readArtifactJson(artifact.workflow_run.id, name, 'summary.json')
      : null;
  } catch (error) {
    console.warn(`[baseline] ${error.stderr?.trim() || error.message}`);
    return null;
  }
}

/** Each of the three previous weeks' widest spans per scenario; the seed stands in for weeks before the report saved summaries. */
function baselineWeeks({ start }) {
  const seed = JSON.parse(
    fs.readFileSync(
      new URL('./swaps-cpu-profile-baseline-seed.json', import.meta.url),
      'utf8',
    ),
  );
  return [1, 2, 3].map((weeksBack) => {
    const name = summaryArtifact({
      start: new Date(start - weeksBack * 7 * DAY_MS),
      end: new Date(start - (weeksBack - 1) * 7 * DAY_MS),
    });
    const summary = savedSummary(name);
    return summary
      ? Object.fromEntries(
          summary.scenarios.map(({ label, summary: { runs = [] } }) => [
            label,
            runs.map((run) => run.widestSpanMs),
          ]),
        )
      : seed[name] || {};
  });
}

const SKILL_DIR = 'domains/swaps/skills/swaps-cpu-profile-audit';
/** Lines of source sent on each side of a hot frame. */
const SOURCE_CONTEXT = 15;

const rawFile = (repository, file, ref) =>
  gh([
    'api',
    '-H',
    'Accept: application/vnd.github.raw',
    `repos/${repository}/contents/${encodeURI(file)}?ref=${ref}`,
  ]);

/** The source around the five widest swaps frames, at the commit the profiles were built from. */
function hotSource(segments, commit) {
  const frames = segments
    .flatMap((segment) => segment.topSwapsFrames || [])
    .filter((frame) => frame.url?.startsWith('/app/') && frame.line)
    .sort((a, b) => b.inclusiveMs - a.inclusiveMs)
    .filter(
      (frame, index, all) =>
        all.findIndex(
          (other) =>
            `${other.url}:${other.line}` === `${frame.url}:${frame.line}`,
        ) === index,
    )
    .slice(0, 5);
  const files = new Map();
  return frames
    .map(({ url, line }) => {
      const file = url.slice(1);
      if (!files.has(file)) {
        files.set(file, rawFile(repo, file, commit).split('\n'));
      }
      const from = Math.max(line - SOURCE_CONTEXT, 1);
      const to = Math.min(line + SOURCE_CONTEXT, files.get(file).length);
      return `${file}:${from}-${to}\n${files
        .get(file)
        .slice(from - 1, to)
        .join('\n')}`;
    })
    .join('\n\n');
}

async function askModel(apiKey, system, prompt) {
  const response = await fetch(`${LITELLM_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    // Thinking counts toward max_tokens and can't be turned off on this model.
    body: JSON.stringify({
      // TEMPORARY (model compare)
      model: process.env.AUDIT_MODEL || AUDIT_MODEL,
      max_tokens: 16000,
      // TEMPORARY (model compare): Sonnet gets explicit extended thinking; Opus keeps reasoning_effort.
      ...(/sonnet/.test(process.env.AUDIT_MODEL || '')
        ? { thinking: { type: 'enabled', budget_tokens: 7000 } }
        : { reasoning_effort: 'medium' }),
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt },
      ],
    }),
    signal: AbortSignal.timeout(300_000),
  });
  if (!response.ok) {
    throw new Error(
      `LiteLLM ${response.status}: ${(await response.text()).slice(0, 200)}`,
    );
  }
  const { choices = [], usage } = await response.json();
  console.log(`[audit] usage ${JSON.stringify(usage)}`);
  const { message, finish_reason: finishReason } = choices[0] || {};
  const text = message?.content?.trim();
  if (!text || finishReason === 'length') {
    throw new Error(`no complete audit (finish reason ${finishReason})`);
  }
  return text;
}

/** The skill's audit of the run closest to this week's median, from the parser output its `report.json` already holds. */
async function aiAudit(apiKey, scenario, comparison, report) {
  try {
    const segments = scenarioAudits(report, scenario);
    const system = [
      `${SKILL_DIR}/skill.md`,
      `${SKILL_DIR}/repos/metamask-mobile.md`,
    ]
      .map((file) =>
        rawFile('MetaMask/skills', file, AUDIT_SKILLS_REF).replace(
          /^---\n[\s\S]*?\n---\n/,
          '',
        ),
      )
      .join('\n\n');
    const prompt = [
      `The weekly Swaps CPU profile report ${comparison.flagged ? 'flagged' : 'was asked to audit'} "${scenario.label}": its widest-span median is ${comparison.text}. Audit run ${report.meta.runId}, the run closest to this week's median, built from commit ${report.meta.headSha}.`,
      "The profile is already symbolicated and parsed. Below are the bundled analyzer's output for each Hermes segment and the source around the widest swaps frames. Start at step 4 of the workflow. Your reply goes under this scenario in a report that already shows its numbers, so start with the skill's one-line outcome ('Found N issue(s) …' or 'No meaningful performance issue …') on its own line, then the findings table and any caveats. Leave out the title, the metrics table and the per-area tables, and use no headings.",
      `## Analyzer output\n\n\`\`\`json\n${JSON.stringify(segments)}\n\`\`\``,
      `## Source\n\n${hotSource(segments, report.meta.headSha)}`,
    ].join('\n\n');
    return { text: await askModel(apiKey, system, prompt) };
  } catch (error) {
    console.warn(
      `[audit] ${scenario.label}: ${error.stderr?.trim() || error.message}`,
    );
    return { error: error.message.split('\n')[0] };
  }
}

async function auditFlagged(apiKey, scenarios, baseline, reports, all) {
  const audits = {};
  for (const scenario of scenarios) {
    const { label, summary } = scenario;
    const comparison =
      summary.widestSpanMs && compareWithBaseline(summary, label, baseline);
    if (apiKey && comparison && (comparison.flagged || all)) {
      audits[label] = await aiAudit(
        apiKey,
        scenario,
        comparison,
        reports.get(medianRunId(summary)),
      );
    }
  }
  return audits;
}

async function main() {
  const env = process.env;
  if (!env.GH_TOKEN || !env.OUT_DIR) {
    throw new Error('GH_TOKEN or OUT_DIR is not set');
  }

  const window = lastWeek();
  const runIds = listRuns(window);
  const samples = SCENARIOS.map(() => []);
  const reports = new Map();
  const deviceNames = new Set();
  let runsRead = 0;
  for (const runId of runIds) {
    try {
      const report = readArtifactJson(
        runId,
        'app-profiling-analysis',
        'report.json',
      );
      const summary = readArtifactJson(
        runId,
        'aggregated-reports',
        'summary.json',
      );
      summary.devices?.forEach(({ device }) => deviceNames.add(device));
      const failed = failedTestNames(summary);
      SCENARIOS.forEach((scenario, index) => {
        const sample = scenarioSample(report, failed, scenario);
        if (sample.status === 'ambiguous') {
          console.warn(`[ambiguous] run ${runId}: ${scenario.label}`);
        }
        samples[index].push({ ...sample, runId });
      });
      reports.set(runId, report);
      runsRead += 1;
    } catch (error) {
      console.error(
        `[skip] run ${runId}: ${error.stderr?.trim() || error.message}`,
      );
    }
  }

  const devices = [...deviceNames];
  const scenarios = SCENARIOS.map((scenario, index) => ({
    ...scenario,
    summary: summarizeScenario(samples[index]),
  }));
  fs.mkdirSync(env.OUT_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(env.OUT_DIR, 'summary.json'),
    `${JSON.stringify({ window, runIds, runsRead, devices, scenarios }, null, 2)}\n`,
  );
  // Dry runs name no artifact, so the workflow neither uploads a baseline nor posts.
  if (env.GITHUB_OUTPUT && env.DRY_RUN !== 'true') {
    fs.appendFileSync(
      env.GITHUB_OUTPUT,
      `artifact=${summaryArtifact(window)}\n`,
    );
  }
  const baseline = baselineWeeks(window);
  const details = {
    window,
    runsRead,
    devices,
    runsFound: runIds.length,
    baseline,
    audits: await auditFlagged(
      env.LITELLM_API_KEY,
      scenarios,
      baseline,
      reports,
      env.AUDIT_ALL === 'true',
    ),
  };
  const fullReport = buildFullReport(scenarios, details);
  fs.writeFileSync(
    env.GITHUB_STEP_SUMMARY || path.join(env.OUT_DIR, 'report.md'),
    fullReport,
  );
  // TEMPORARY (model compare)
  if (env.DRY_RUN === 'true') {
    console.log(`[model: ${env.AUDIT_MODEL || AUDIT_MODEL}]\n${fullReport}`);
  }
  const message = buildSlackMessage(scenarios, {
    ...details,
    runUrl: env.GITHUB_RUN_URL || '',
  });
  console.log(message);
  const payload = {
    channel: SLACK_CHANNEL_ID,
    text: message,
    unfurl_links: false,
    unfurl_media: false,
  };
  fs.writeFileSync(
    path.join(env.OUT_DIR, 'slack-payload.json'),
    `${JSON.stringify(payload, null, 2)}\n`,
  );
}

main().catch((error) => {
  console.error(`❌ ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
