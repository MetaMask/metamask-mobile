/**
 * Swaps performance budgets: 14-day p90 per rule from Sentry, compared with the
 * guardrail when n >= MIN_SAMPLES and the scan wasn't downsampled.
 */

import {
  BUDGET_RULES,
  MIN_SAMPLES,
  SENTRY_DASHBOARDS,
  WINDOW_DAYS,
} from './swaps-performance-budgets.config.mjs';

const SENTRY_ORG = 'metamask';
const P90_FIELD = 'p90(span.duration)';
const COUNT_FIELD = 'count_sample()';
const WEIGHT_FIELD = 'count()';
const RATE_FIELD = 'client_sample_rate';
const DAY_MS = 24 * 60 * 60 * 1000;

export const STATUS = {
  BREACH: 'breach',
  OK: 'ok',
  NOT_EVALUABLE: 'not-evaluable',
};

/** The `WINDOW_DAYS` complete UTC days ending at 00:00 UTC today. */
export function currentWindow(now = new Date()) {
  const end = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const start = new Date(end.getTime() - WINDOW_DAYS * DAY_MS);
  const last = new Date(end.getTime() - DAY_MS);
  const label = `${start.toISOString().slice(0, 10)} – ${last.toISOString().slice(0, 10)} UTC`;
  return { start, end, label };
}

const isoSeconds = (instant) => instant.toISOString().replace(/\.\d{3}Z$/, 'Z');

/** The Explore view of the rule over the window, for Slack links. */
export function exploreUrl(rule, { start, end }) {
  const params = new URLSearchParams({
    query: rule.query,
    project: rule.projectId,
    // The page's environment filter, separate from the query's `environment:production`.
    environment: 'production',
    aggregateField: JSON.stringify({ yAxes: [COUNT_FIELD, P90_FIELD] }),
    mode: 'aggregate',
    start: start.toISOString().slice(0, 19),
    end: end.toISOString().slice(0, 19),
    utc: 'true',
    table: 'span',
  });
  return `https://${SENTRY_ORG}.sentry.io/explore/traces/?${params}`;
}

/** A client's dashboard over the window, production only. */
export function dashboardUrl({ dashboardId, projectId }, { start, end }) {
  const params = new URLSearchParams({
    project: projectId,
    environment: 'production',
    start: start.toISOString().slice(0, 19),
    end: end.toISOString().slice(0, 19),
    utc: 'true',
  });
  return `https://${SENTRY_ORG}.sentry.io/dashboard/${dashboardId}/?${params}`;
}

/**
 * Aggregates from GET /api/0/organizations/{org}/events/ on the
 * spans dataset. `sampling=HIGHEST_ACCURACY` asks for a full scan;
 * `meta.dataScanned` says whether it got one.
 */
async function queryEvents(rule, window, token, fields) {
  const params = new URLSearchParams({
    dataset: 'spans',
    project: rule.projectId,
  });
  fields.forEach((field) => params.append('field', field));
  params.set('query', rule.query);
  params.set('start', isoSeconds(window.start));
  params.set('end', isoSeconds(window.end));
  params.set('sampling', 'HIGHEST_ACCURACY');
  const response = await fetch(
    `https://sentry.io/api/0/organizations/${SENTRY_ORG}/events/?${params}`,
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );
  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).slice(0, 200);
    throw new Error(
      `Sentry events API HTTP ${response.status}${detail ? `: ${detail}` : ''}`,
    );
  }
  return response.json();
}

/** A rate group of under MIN_SAMPLES spans carrying over 10% of the weight. */
export function fewHeavySpans(groups) {
  const total = groups.reduce((sum, g) => sum + g[WEIGHT_FIELD], 0);
  const heavy = groups.find(
    (g) => g[COUNT_FIELD] < MIN_SAMPLES && g[WEIGHT_FIELD] > total / 10,
  );
  return heavy && { n: heavy[COUNT_FIELD], share: heavy[WEIGHT_FIELD] / total };
}

/** p90, stored count and any few heavy spans for the rule over the window. */
export async function measure(rule, window, token) {
  const [pooled, byRate] = await Promise.all([
    queryEvents(rule, window, token, [COUNT_FIELD, P90_FIELD]),
    queryEvents(rule, window, token, [RATE_FIELD, COUNT_FIELD, WEIGHT_FIELD]),
  ]);
  const row = pooled.data?.[0] || {};
  return {
    p90: row[P90_FIELD] ?? null,
    n: row[COUNT_FIELD] ?? 0,
    heavy: fewHeavySpans(byRate.data || []),
    fullScan: [pooled, byRate].every(
      (body) => body.meta?.dataScanned !== 'partial',
    ),
  };
}

export function budgetStatus({ p90, n, fullScan, heavy }, guardrailMs) {
  if (!fullScan || n < MIN_SAMPLES || heavy || p90 === null) {
    return STATUS.NOT_EVALUABLE;
  }
  return p90 > guardrailMs ? STATUS.BREACH : STATUS.OK;
}

const formatCount = (value) => Math.round(value).toLocaleString('en-US');
const formatMs = (value) => `${formatCount(value)}ms`;

const TITLE = 'Swaps performance budgets';
const ICON = {
  [STATUS.BREACH]: ':rotating_light:',
  [STATUS.NOT_EVALUABLE]: ':grey_question:',
  [STATUS.OK]: ':white_check_mark:',
};
const ORDER = [STATUS.BREACH, STATUS.NOT_EVALUABLE, STATUS.OK];

/** Labels read "<client> <trace>" with an optional "(<scope>)" suffix. */
const splitLabel = (label) =>
  label.match(/^(\S+) (.+?)(?: \((.+)\))?$/).slice(1);

function slackRuleLine({
  rule,
  measured: { p90, n, fullScan, heavy },
  status,
  url,
}) {
  const name = `<${url}|${splitLabel(rule.label)[1]}>`;
  const count = `n=${formatCount(n)}`;
  if (status === STATUS.NOT_EVALUABLE) {
    let reason = fullScan
      ? `n below ${formatCount(MIN_SAMPLES)}`
      : 'partial scan';
    if (fullScan && n >= MIN_SAMPLES && heavy) {
      reason = `${formatCount(heavy.n)} spans carry ${Math.round(heavy.share * 100)}% of weight`;
    }
    return `${ICON[status]} ${name}: not evaluable (${reason}) · ${count}`;
  }
  const share = Math.round((p90 / rule.guardrailMs) * 100);
  const figures = `${formatMs(p90)} / ${formatMs(rule.guardrailMs)} (${share}%)`;
  return `${ICON[status]} ${name}: ${status === STATUS.BREACH ? `*${figures}*` : figures} · ${count}`;
}

/** The daily Slack message: a verdict line, then every rule grouped by client, breaches first. */
export function buildSlackMessage(results, { window, runUrl = '' }) {
  const total = results.length;
  const breaches = results.filter(
    (result) => result.status === STATUS.BREACH,
  ).length;
  const unknown = results.filter(
    (result) => result.status === STATUS.NOT_EVALUABLE,
  ).length;
  const unknownNote = unknown ? `, ${unknown} not evaluable` : '';
  let verdict = `:white_check_mark: *${TITLE}: all ${total} rules within guardrails*`;
  if (breaches) {
    verdict = `:rotating_light: *${TITLE}: ${breaches} of ${total} over guardrail${unknownNote}*`;
  } else if (unknown) {
    verdict = `:grey_question: *${TITLE}: ${unknown} of ${total} not evaluable*`;
  }

  const lines = [
    verdict,
    `${window.label} · ${WINDOW_DAYS}-day p90 vs guardrail`,
  ];
  const groups = new Map();
  for (const result of results) {
    const [client, , scope] = splitLabel(result.rule.label);
    const dashboard = SENTRY_DASHBOARDS[client];
    const name = dashboard
      ? `<${dashboardUrl(dashboard, window)}|${client}>`
      : client;
    const header = `*${name}*${scope ? ` (${scope})` : ''}`;
    groups.set(header, [...(groups.get(header) || []), result]);
  }
  for (const [header, items] of groups) {
    const sorted = [...items].sort(
      (a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status),
    );
    lines.push('', header, ...sorted.map(slackRuleLine));
  }
  if (breaches) {
    lines.push(
      '',
      'Triage within 2 business days: attribute, then fix or accept with an owner and a reason.',
    );
  }
  if (runUrl) {
    lines.push('', `<${runUrl}|Run log>`);
  }
  return lines.join('\n');
}

/** Splits the message into mrkdwn sections (each under Slack's 3,000-char limit). */
export function buildSlackBlocks(message) {
  const [head, ...chunks] = message.split('\n\n');
  const groups = chunks.filter((chunk) => chunk.startsWith('*'));
  const footer = chunks.filter((chunk) => !chunk.startsWith('*'));
  return [head, ...groups, footer.join('\n\n')]
    .filter(Boolean)
    .map((text) => ({ type: 'section', text: { type: 'mrkdwn', text } }));
}

export function buildFailureNotice({ runUrl = '' } = {}) {
  return [
    `:warning: *${TITLE}: check failed*`,
    "Today's results may be missing or incomplete.",
    ...(runUrl ? [`<${runUrl}|Run log>`] : []),
  ].join('\n');
}

export async function runBudgetCheck(token) {
  const window = currentWindow();
  const results = [];
  const errors = [];
  for (const rule of BUDGET_RULES) {
    try {
      const measured = await measure(rule, window, token);
      const status = budgetStatus(measured, rule.guardrailMs);
      results.push({ rule, measured, status, url: exploreUrl(rule, window) });
    } catch (error) {
      errors.push(`${rule.label}: ${error.message}`);
    }
  }
  return { window, results, errors };
}
