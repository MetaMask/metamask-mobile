/**
 * Weekly Swaps CPU profile report: per swap scenario, the swaps breakdown
 * (`skillAudit`) that the app-profiling analysis writes to each scheduled
 * run's `report.json`, over the previous UTC week, flagged against the
 * previous three weeks.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** Flag when this week's widest-span median is more than this far above the baseline median. */
const FLAG_ABOVE = 0.2;
/** Fewer pooled runs than this, about half a normal week, is no baseline. */
const MIN_BASELINE_RUNS = 10;
/** With fewer used runs this week, one slow run moves the median too far to flag. */
const MIN_WEEK_RUNS = 5;

/** The previous complete UTC week, Monday 00:00 to Monday 00:00. */
export function lastWeek(now = new Date()) {
  const today = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  const end = new Date(today - ((now.getUTCDay() + 6) % 7) * DAY_MS);
  const start = new Date(end.getTime() - 7 * DAY_MS);
  const last = new Date(end.getTime() - DAY_MS);
  const label = `${start.toISOString().slice(0, 10)} – ${last.toISOString().slice(0, 10)} UTC`;
  return { start, end, label };
}

/** Linear interpolation between the closest ranks. */
function percentile(values, fraction) {
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (sorted.length - 1) * fraction;
  const low = Math.floor(rank);
  const high = Math.min(low + 1, sorted.length - 1);
  return sorted[low] + (sorted[high] - sorted[low]) * (rank - low);
}

/** The analyzer keys scenarios on the profile file name derived from the test title. */
const scenarioKey = (testName) => testName.replace(/[^a-zA-Z0-9._-]/g, '_');

/** Titles of the tests that failed in a run, from `summary.json` in `aggregated-reports`; a test only over its quality gates completed the swap, so it is kept. */
export function failedTestNames(summary) {
  const teams = Object.values(
    summary?.failedTestsStats?.failedTestsByTeam || {},
  );
  return new Set(
    teams.flatMap((team) =>
      (team.tests || [])
        .filter((test) => test.failureReason !== 'quality_gates_exceeded')
        .map((test) => test.testName),
    ),
  );
}

/**
 * One run's sample for a scenario. A failed test is dropped: its profile can
 * stop before the swap and would read as near-zero swaps time. A run with any
 * segment the analyzer couldn't audit is dropped too, since its total would be
 * partial. The analyzer reports one entry per device and scenario, so more than
 * one match (several devices) is dropped as ambiguous.
 */
export function scenarioSample(report, failed, { testName }) {
  if (failed.has(testName)) {
    return { status: 'failed' };
  }
  const entries = (report.scenarios || []).filter(
    (scenario) => scenario.scenario === scenarioKey(testName),
  );
  if (entries.length !== 1) {
    return { status: entries.length ? 'ambiguous' : 'missing' };
  }
  const profiles = entries[0].profiles || [];
  const audited = profiles.every(
    (profile) => profile.symbolicated && profile.skillAudit,
  );
  return profiles.length && audited
    ? {
        status: 'used',
        audit: mergeSegments(
          profiles.map((profile) => profile.skillAudit),
          report.meta?.headSha,
        ),
      }
    : { status: 'unsymbolicated' };
}

/** A scenario's parser output per Hermes segment in one run's `report.json`; the AI audit reads it instead of the profile. */
export function scenarioAudits(report, { testName }) {
  const entry = (report.scenarios || []).find(
    (scenario) => scenario.scenario === scenarioKey(testName),
  );
  return (entry?.profiles || [])
    .map((profile) => profile.skillAudit)
    .filter(Boolean);
}

/** The used run whose widest span is closest to this week's median; the AI audit reads it. */
export function medianRunId({ runs, widestSpanMs }) {
  const distance = (run) => Math.abs(run.widestSpanMs - widestSpanMs.median);
  return runs.reduce((a, b) => (distance(b) < distance(a) ? b : a)).runId;
}

/** The skill's one-line outcome, e.g. "Found 2 issue(s) costing ~90ms, of which 1 are swaps-owned.", or null. */
export function auditOutcome(text) {
  return (
    (text || '')
      .split('\n')
      .map((line) => line.trim())
      .find((line) =>
        /^(Found \d+ issue|No meaningful performance issue)/.test(line),
      ) ?? null
  );
}

/** The swaps function behind a segment's widest span; the analyzer only lists functions with time of their own, so it can be missing. */
function widestFunction(audit, commit) {
  const frame = (audit.topSwapsFrames || []).find(
    (candidate) =>
      Math.abs(candidate.inclusiveMs - audit.swapsWidestInclusiveMs) < 0.5,
  );
  return frame
    ? { name: frame.name, file: frame.url, line: frame.line, commit }
    : null;
}

/** A capture can span several Hermes segments: self time and areas add up, the widest span is the largest. */
function mergeSegments(audits, commit) {
  const concat = (field) => audits.flatMap((audit) => audit[field] || []);
  const widest = audits.reduce((a, b) =>
    (b.swapsWidestInclusiveMs || 0) > (a.swapsWidestInclusiveMs || 0) ? b : a,
  );
  return {
    swapsOwnedSelfMs: audits.reduce(
      (total, audit) => total + (audit.swapsOwnedSelfMs || 0),
      0,
    ),
    swapsWidestInclusiveMs: widest.swapsWidestInclusiveMs || 0,
    widestFunction: widestFunction(widest, commit),
    swapsOwnedAreas: concat('swapsOwnedAreas'),
    nonSwapsOnPathAreas: concat('nonSwapsOnPathAreas'),
    nonSwapsConcurrentAreas: concat('nonSwapsConcurrentAreas'),
  };
}

/** Areas by average self time per run, largest first; a run without the area counts as 0. */
function areaAverages(audits, field) {
  const totals = new Map();
  for (const audit of audits) {
    for (const { area, selfMs } of audit[field] || []) {
      totals.set(area, (totals.get(area) || 0) + (selfMs || 0));
    }
  }
  return [...totals]
    .map(([area, total]) => ({ area, avgMs: total / audits.length }))
    .filter(({ avgMs }) => avgMs > 0)
    .sort((a, b) => b.avgMs - a.avgMs);
}

export function summarizeScenario(samples) {
  const counts = {
    used: 0,
    failed: 0,
    unsymbolicated: 0,
    missing: 0,
    ambiguous: 0,
  };
  samples.forEach((sample) => {
    counts[sample.status] += 1;
  });
  const used = samples.filter((sample) => sample.status === 'used');
  const audits = used.map((sample) => sample.audit);
  if (audits.length === 0) {
    return { counts };
  }
  const runs = used.map(({ runId, audit }) => ({
    runId,
    widestSpanMs: audit.swapsWidestInclusiveMs || 0,
    ownedSelfMs: audit.swapsOwnedSelfMs || 0,
    widestFunction: audit.widestFunction,
  }));
  const stats = (values) => ({
    median: percentile(values, 0.5),
    p90: percentile(values, 0.9),
  });
  const widestSpanMs = stats(runs.map((run) => run.widestSpanMs));
  const distance = (run) => Math.abs(run.widestSpanMs - widestSpanMs.p90);
  const p90Run = runs.reduce((a, b) => (distance(b) < distance(a) ? b : a));
  return {
    counts,
    runs,
    widestSpanMs,
    widestFunction: p90Run.widestFunction,
    ownedSelfMs: stats(runs.map((run) => run.ownedSelfMs)),
    ownedAreas: areaAverages(audits, 'swapsOwnedAreas'),
    calledBySwaps: areaAverages(audits, 'nonSwapsOnPathAreas'),
    coRunning: areaAverages(audits, 'nonSwapsConcurrentAreas'),
  };
}

/** Slack reads `<`, `>` and `&` as markup, so text taken from run artifacts is escaped. */
const escapeSlack = (text) =>
  String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
/** GitHub markdown also renders HTML, `|` splits table cells, and a backslash escapes the next character. */
const escapeMd = (text) => escapeSlack(text).replace(/[\\|]/g, '\\$&');
const formatMs = (value) => `${Math.round(value).toLocaleString('en-US')}ms`;
/**
 * Clearer names for two parser areas: frames without a source path (in
 * symbolicated profiles, mostly native and host functions), and `@expo/cli`,
 * whose only runtime code is Metro's module loader.
 */
const AREA_NAMES = new Map([
  ['Unknown (unsymbolicated)', 'Native or no source path'],
  ['@expo/cli (dependency)', 'Metro module loading (@expo/cli)'],
]);
const AREA_GROUPS = [
  ['ownedAreas', 'Swaps code'],
  ['calledBySwaps', 'Called by swaps (upper bound)'],
  ['coRunning', 'Running alongside, not Swaps'],
];
const DROP_REASONS = [
  ['failed', 'failed before measuring'],
  ['unsymbolicated', 'had unreadable profiles'],
  ['missing', 'had no profile'],
  ['ambiguous', 'matched more than one device'],
];
const REPO_URL = 'https://github.com/MetaMask/metamask-mobile';
const NOT_NAMED = "the analysis doesn't name the function";

/** This week's widest-span median against the median of every run's widest span in the earlier weeks, `{ [label]: number[] }` each. */
export function compareWithBaseline(summary, label, weeks = []) {
  if (summary.runs.length < MIN_WEEK_RUNS) {
    return { flagged: false, text: 'too few runs this week to compare' };
  }
  const spans = weeks.flatMap((week) => week[label] || []);
  if (spans.length < MIN_BASELINE_RUNS) {
    return { flagged: false, text: 'no baseline yet' };
  }
  const baseline = percentile(spans, 0.5);
  const percent = Math.round(
    (summary.widestSpanMs.median / baseline - 1) * 100,
  );
  const count = weeks.filter((week) => week[label]?.length).length;
  return {
    flagged: percent > FLAG_ABOVE * 100,
    text: `${percent < 0 ? 'down' : 'up'} ${Math.abs(percent)}% from the ${formatMs(baseline)} median of ${count === 1 ? 'last week' : `the previous ${count} weeks`}`,
  };
}

/** "name in <link to its line on GitHub>", or null when the analysis doesn't name the function. */
function describeFunction(fn, escape, link) {
  if (!fn?.file?.startsWith('/app/')) {
    return null;
  }
  const file = fn.file.slice(1);
  const name = fn.name === 'anonymous' ? 'an anonymous function' : fn.name;
  const url = encodeURI(
    `${REPO_URL}/blob/${fn.commit || 'main'}/${file}#L${fn.line}`,
  );
  return `${escape(name)} in ${link(url, escape(`${file}:${fn.line}`))}`;
}
const slackFunction = (fn) =>
  describeFunction(fn, escapeSlack, (url, text) => `<${url}|${text}>`);
const markdownFunction = (fn) =>
  describeFunction(fn, escapeMd, (url, text) => `[${text}](${url})`) ??
  NOT_NAMED;

/** The explanation and, when runs were dropped, the coverage line; shared by the post and the full report. */
function footer(scenarios, { runsRead, runsFound, devices }, escape) {
  const coverage =
    runsRead < runsFound
      ? [`${runsFound - runsRead} of ${runsFound} runs had no profile analysis`]
      : [];
  for (const { label, summary } of scenarios) {
    const total = Object.values(summary.counts).reduce((a, b) => a + b, 0);
    DROP_REASONS.forEach(([status, reason]) => {
      if (summary.counts[status]) {
        coverage.push(
          `${label}: ${summary.counts[status]} of ${total} runs ${reason}`,
        );
      }
    });
  }
  return [
    `Widest span: how long the most expensive swaps function kept the JS thread busy in one run, counting the code it called. Median and p90 are over this week's scheduled runs on main (${escape(devices.join(', ')) || 'device unknown'}). A scenario is flagged when its median is more than ${FLAG_ABOVE * 100}% above the median of every run in the previous three weeks.`,
    ...(coverage.length ? [`Coverage: ${coverage.join('; ')}.`] : []),
  ];
}

/** The weekly post; `options.baseline` is the previous weeks' widest spans, newest first, and `options.audits` the AI audits by label. */
export function buildSlackMessage(scenarios, options) {
  const { window, runUrl, baseline, audits = {} } = options;
  const lines = [`:bar_chart: *Swaps CPU profile report, ${window.label}*`];
  for (const { label, summary } of scenarios) {
    if (!summary.widestSpanMs) {
      lines.push(`*${label}*: no usable runs this week.`);
      continue;
    }
    const { median, p90 } = summary.widestSpanMs;
    const { flagged, text } = compareWithBaseline(summary, label, baseline);
    const fn = slackFunction(summary.widestFunction);
    lines.push(
      `${flagged ? `:red_circle: *${label}*` : `*${label}*`}: widest span median ${formatMs(median)}, ${text}${flagged ? `, over the ${FLAG_ABOVE * 100}% limit` : ''}; p90 ${formatMs(p90)}${fn ? `, from ${fn}` : `; ${NOT_NAMED}`}.`,
    );
    const outcome = auditOutcome(audits[label]?.text);
    if (outcome) {
      lines.push(`AI audit: ${escapeSlack(outcome)}`);
    }
  }
  lines.push('', ...footer(scenarios, options, escapeSlack));
  if (runUrl) {
    lines.push(`<${runUrl}|Full report>`);
  }
  return lines.join('\n');
}

const table = (header, rows) =>
  [header, header.map(() => '---'), ...rows]
    .map((cells) => `| ${cells.join(' | ')} |`)
    .join('\n');

/** Every number behind the Slack post, for the workflow run page. */
export function buildFullReport(scenarios, options) {
  const lines = [
    `## Swaps CPU profile report, ${options.window.label}`,
    '',
    ...footer(scenarios, options, escapeMd).flatMap((line) => [line, '']),
    'Own time is the time spent in swaps functions themselves, without the code they called. Areas show average own time per run. "Called by swaps" is an upper bound: a function swaps calls even once counts with all its own time.',
  ];
  for (const { label, summary } of scenarios) {
    if (!summary.widestSpanMs) {
      lines.push('', `### ${label}`, '', 'No usable runs this week.');
      continue;
    }
    const { widestSpanMs: widest, ownedSelfMs: own } = summary;
    const { flagged, text } = compareWithBaseline(
      summary,
      label,
      options.baseline,
    );
    lines.push(
      '',
      `### ${flagged ? `:red_circle: ${label} (flagged)` : label}`,
      '',
      `- Widest span: median ${formatMs(widest.median)}, ${text}; p90 ${formatMs(widest.p90)}; at p90, ${markdownFunction(summary.widestFunction)}.`,
      `- Swaps own time: median ${formatMs(own.median)}, p90 ${formatMs(own.p90)}.`,
    );
    const audit = options.audits?.[label];
    if (audit?.text) {
      const outcome = auditOutcome(audit.text);
      const [first, ...rest] = audit.text.trim().split('\n');
      const body =
        first.trim() === outcome ? rest.join('\n').trim() : audit.text;
      lines.push(
        '',
        '#### AI audit',
        '',
        `<details><summary>${escapeSlack(outcome ?? 'Details')}</summary>`,
        '',
        // Headings in the reply would read as sections of the report itself.
        body.replace(/^#{1,6}\s+(.+)$/gm, '**$1**'),
        '',
        '</details>',
      );
    } else if (audit) {
      lines.push(
        '',
        '#### AI audit',
        '',
        `AI audit unavailable: ${escapeMd(audit.error)}.`,
      );
    }
    lines.push('', '#### Measurements');
    for (const [field, title] of AREA_GROUPS) {
      lines.push(
        '',
        table(
          [title, 'Average per run'],
          summary[field]
            .slice(0, 10)
            .map(({ area, avgMs }) => [
              escapeMd(AREA_NAMES.get(area) ?? area),
              formatMs(avgMs),
            ]),
        ),
      );
    }
    lines.push(
      '',
      table(
        ['Run', 'Widest span', 'Swaps own time', 'Widest function'],
        summary.runs.map((run) => [
          `[${run.runId}](${REPO_URL}/actions/runs/${run.runId})`,
          formatMs(run.widestSpanMs),
          formatMs(run.ownedSelfMs),
          markdownFunction(run.widestFunction),
        ]),
      ),
    );
  }
  return `${lines.join('\n')}\n`;
}
