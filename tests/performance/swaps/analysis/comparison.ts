import type { SwapsPerformanceArtifact } from './artifact';
import type { ScenarioSummary } from './summarize';

type ComparableRun = SwapsPerformanceArtifact & {
  capture: NonNullable<SwapsPerformanceArtifact['capture']>;
  summary: ScenarioSummary;
};

interface RangeStatistics {
  min: number;
  median: number;
  max: number;
  samples: number;
}

interface MetricRange extends RangeStatistics {
  label: string;
  unit?: 'ms';
}

interface Comparison {
  runs: SwapsPerformanceArtifact[];
  successfulRuns: ComparableRun[];
  failedRuns: SwapsPerformanceArtifact[];
  timings: MetricRange[];
  renders: MetricRange[];
  requests: MetricRange[];
  requestsByPhase: MetricRange[];
}

const IDENTITY_FIELDS = [
  ['commit', 'commit'],
  ['scenarioId', 'scenario ID'],
  ['scenario', 'scenario slug'],
  ['scenarioName', 'scenario name'],
  ['scenarioDescription', 'scenario description'],
  ['platform', 'platform'],
] as const;

const HIGH_VARIABILITY_RATIO = 0.2;
const SLOW_REQUEST_THRESHOLD_MS = 5_000;

function compatibilityKey(artifact: SwapsPerformanceArtifact): string {
  return JSON.stringify(
    Object.entries(artifact.preconditions).sort(([a], [b]) =>
      a.localeCompare(b),
    ),
  );
}

function requireComparisonData(
  artifact: SwapsPerformanceArtifact,
  baseline: SwapsPerformanceArtifact,
): asserts artifact is ComparableRun {
  const { id } = artifact.run;
  if (compatibilityKey(artifact) !== compatibilityKey(baseline)) {
    throw new Error(`Run ${id} has different persisted preconditions`);
  }
  if (
    artifact.phases.length !== baseline.phases.length ||
    artifact.phases.some(
      (phase, index) => phase.name !== baseline.phases[index].name,
    )
  ) {
    throw new Error(`Run ${id} has different ordered phase names`);
  }
  if (!artifact.capture || !artifact.summary) {
    throw new Error(
      `Successful run ${id} is missing its runtime capture or summary`,
    );
  }
  for (const { name } of artifact.phases) {
    if (artifact.summary.networkRequestsByPhase[name] === undefined) {
      throw new Error(
        `Successful run ${id} is missing the ${name} network request count`,
      );
    }
  }
}

function rangeStatistics(values: number[]): RangeStatistics {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 0
      ? (sorted[middle - 1] + sorted[middle]) / 2
      : sorted[middle];
  return {
    min: sorted[0],
    median,
    max: sorted[sorted.length - 1],
    samples: sorted.length,
  };
}

function range(label: string, values: number[], unit?: 'ms'): MetricRange {
  return { label, ...rangeStatistics(values), unit };
}

export function compareSwapsPerformanceArtifacts(
  artifacts: SwapsPerformanceArtifact[],
): Comparison {
  if (artifacts.length === 0) {
    throw new Error('No Swaps performance artifacts were provided');
  }
  const runs = artifacts
    .map((artifact) => {
      const timestamp = Date.parse(artifact.run.createdAt);
      if (!Number.isFinite(timestamp)) {
        throw new Error(
          `Run ${artifact.run.id} has an invalid createdAt timestamp`,
        );
      }
      return { artifact, timestamp };
    })
    .sort(
      (a, b) =>
        a.timestamp - b.timestamp ||
        a.artifact.run.id.localeCompare(b.artifact.run.id),
    )
    .map(({ artifact }) => artifact);

  const identity = runs[0].run;
  for (const { run } of runs) {
    for (const [field, label] of IDENTITY_FIELDS) {
      if (run[field] !== identity[field]) {
        throw new Error(`Run ${run.id} has a different ${label}`);
      }
    }
  }

  const passed = runs.filter(({ run }) => run.status === 'passed');
  if (passed.length < 2) {
    throw new Error(
      `At least two successful runs are required; found ${passed.length}`,
    );
  }
  const baseline = passed[0];
  const successfulRuns = passed.map((artifact) => {
    requireComparisonData(artifact, baseline);
    return artifact;
  });
  const failedRuns = runs.filter(({ run }) => run.status === 'failed');
  const timings = baseline.phases.map(({ name }, index) =>
    range(
      name,
      successfulRuns.map(({ phases }) => phases[index].durationMs),
      'ms',
    ),
  );
  timings.push(
    range(
      'Total measured phases',
      successfulRuns.map(({ phases }) =>
        phases.reduce((total, { durationMs }) => total + durationMs, 0),
      ),
      'ms',
    ),
  );

  const summaries = successfulRuns.map(({ summary }) => summary);
  const components = new Set(
    summaries.flatMap(({ renders }) => Object.keys(renders)),
  );
  const renders = [...components].sort().map((name) =>
    range(
      name,
      summaries.flatMap((summary) => {
        const count = summary.renders[name];
        return count === undefined ? [] : [count];
      }),
    ),
  );
  const requests = [
    range(
      'Network requests',
      summaries.map(({ networkRequests }) => networkRequests),
    ),
    range(
      'Failed network requests',
      summaries.map(({ failedNetworkRequests }) => failedNetworkRequests),
    ),
    range(
      'Console errors',
      summaries.map(({ consoleErrors }) => consoleErrors),
    ),
  ];
  const requestsByPhase = baseline.phases.map(({ name }) =>
    range(
      name,
      summaries.map(
        ({ networkRequestsByPhase }) => networkRequestsByPhase[name],
      ),
    ),
  );
  return {
    runs,
    successfulRuns,
    failedRuns,
    timings,
    renders,
    requests,
    requestsByPhase,
  };
}

function formatCell(value: string): string {
  return value.replaceAll('|', '\\|').replaceAll('\n', ' ');
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function formatRangeTable(
  title: string,
  labelColumn: string,
  metrics: MetricRange[],
  successfulCount?: number,
): string[] {
  const observedColumn =
    successfulCount === undefined ? '' : ' Runs observed |';
  return [
    `## ${title}`,
    '',
    `| ${labelColumn} |${observedColumn} Min | Median | Max | Range |`,
    `| --- |${observedColumn ? ' ---: |' : ''} ---: | ---: | ---: | ---: |`,
    ...metrics.map(({ label, min, median, max, samples, unit }) => {
      const observed =
        successfulCount === undefined ? '' : ` ${samples}/${successfulCount} |`;
      const values = [min, median, max, max - min].map((value) =>
        unit ? `${formatNumber(value)} ${unit}` : formatNumber(value),
      );
      return `| ${formatCell(label)} |${observed} ${values.join(' | ')} |`;
    }),
    '',
  ];
}

interface EndpointGroup {
  request: string;
  rpcMethod: string;
  calls: number[];
  durations: number[];
  totalCalls: number;
}

function collectEndpointGroups(runs: ComparableRun[]): EndpointGroup[] {
  const endpoints = new Map<string, EndpointGroup>();
  runs.forEach(({ capture }, index) => {
    for (const {
      method,
      host,
      path,
      rpcMethod,
      durationMs,
    } of capture.network) {
      const key = JSON.stringify([method, host, path, rpcMethod ?? null]);
      let group = endpoints.get(key);
      if (!group) {
        group = {
          request: `${method} ${host}${path}`,
          rpcMethod: rpcMethod ?? '—',
          calls: Array.from({ length: runs.length }, () => 0),
          durations: [],
          totalCalls: 0,
        };
        endpoints.set(key, group);
      }
      group.calls[index] += 1;
      group.totalCalls += 1;
      if (durationMs !== undefined) group.durations.push(durationMs);
    }
  });
  return [...endpoints.values()].sort(
    (a, b) =>
      b.totalCalls - a.totalCalls ||
      a.request.localeCompare(b.request) ||
      a.rpcMethod.localeCompare(b.rpcMethod),
  );
}

function formatEndpointTable(
  endpoints: EndpointGroup[],
  runCount: number,
): string[] {
  if (endpoints.length === 0) {
    return ['No network requests were captured in the successful runs.'];
  }

  const rows = endpoints.map(
    ({ request, rpcMethod, calls, durations, totalCalls }) => {
      const { min, median, max } = rangeStatistics(calls);
      const observed = calls.filter((count) => count > 0).length;
      const duration = durations.length ? rangeStatistics(durations) : null;
      const durationCells = duration
        ? [duration.min, duration.median, duration.max].map(
            (value) => `${formatNumber(value)} ms`,
          )
        : ['—', '—', '—'];
      const cells = [
        formatCell(request),
        formatCell(rpcMethod),
        `${observed}/${runCount}`,
        totalCalls,
        ...[min, median, max, max - min].map(formatNumber),
        durations.length,
        ...durationCells,
      ];
      return `| ${cells.join(' | ')} |`;
    },
  );
  return [
    '| Request | RPC method | Runs observed | Total calls | Calls/run min | Calls/run median | Calls/run max | Calls/run range | Duration samples | Duration min | Duration median | Duration max |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ...rows,
  ];
}

export function formatComparisonMarkdown(comparison: Comparison): string {
  const {
    runs,
    successfulRuns,
    failedRuns,
    timings,
    renders,
    requests,
    requestsByPhase,
  } = comparison;
  const { run, preconditions } = successfulRuns[0];
  const count = successfulRuns.length;
  const variable = [...timings.slice(0, -1), ...renders].filter(
    ({ min, median, max }) => max - min > median * HIGH_VARIABILITY_RATIO,
  );
  const missingRenders = renders.filter(({ samples }) => samples < count);
  const endpoints = collectEndpointGroups(successfulRuns);
  const intermittent = endpoints.filter(({ calls }) =>
    calls.includes(0),
  ).length;
  const slow = endpoints.filter(({ durations }) =>
    durations.some((duration) => duration > SLOW_REQUEST_THRESHOLD_MS),
  ).length;
  const lines = [
    `# ${run.scenarioId} — Within-commit comparison`,
    '',
    `${run.scenarioName} · \`${run.commit}\` · \`${run.platform}\``,
    `Runs: ${runs.length} total · ${count} successful · ${failedRuns.length} failed`,
    '',
    '> These ranges describe within-commit development-build variability, not a regression. They assume a clean working tree at the recorded commit.',
    '',
    ...formatRangeTable('Phase duration ranges', 'Phase', timings),
    ...(renders.length
      ? formatRangeTable('Render-count ranges', 'Component', renders, count)
      : []),
    ...formatRangeTable('Run-level diagnostic ranges', 'Metric', requests),
    ...(requestsByPhase.length
      ? formatRangeTable('Network requests by phase', 'Phase', requestsByPhase)
      : []),
    '## Network request groups',
    '',
    ...formatEndpointTable(endpoints, count),
    '',
    '## Findings',
    '',
    ...(count < 3
      ? ['- Collect at least three successful runs before drawing conclusions.']
      : []),
    ...(renders.length === 0
      ? ['- No render data was captured in the successful runs.']
      : []),
    ...missingRenders.map(
      ({ label, samples }) =>
        `- ${label} render data was captured in ${samples} of ${count} successful runs.`,
    ),
    ...variable.map(
      ({ label }) => `- ${label} has a range greater than 20% of its median.`,
    ),
    ...(intermittent
      ? [
          `- Intermittent endpoints: ${intermittent} request group(s) appeared in only some successful runs.`,
        ]
      : []),
    ...(slow
      ? [
          `- Slow endpoints: ${slow} request group(s) had a duration sample over ${SLOW_REQUEST_THRESHOLD_MS} ms.`,
        ]
      : []),
    '',
    '## Preconditions',
    '',
    ...Object.entries(preconditions)
      .sort()
      .map(([name, value]) => `- ${name}: ${String(value)}`),
    '',
    '## Individual runs',
    '',
    ...runs.map(
      (artifact) =>
        `- \`${artifact.run.id}\` · ${artifact.run.createdAt} · ${artifact.run.status}${
          artifact.run.status === 'failed'
            ? `: ${artifact.failure ?? 'no failure message recorded'}`
            : ''
        }`,
    ),
  ];
  return `${lines.join('\n')}\n`;
}
