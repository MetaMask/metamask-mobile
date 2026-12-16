import { SwapsPerformanceArtifact } from './artifact';
import {
  findScenarioFindings,
  summarizeNetworkRequestCounts,
} from './summarize';

function formatRequestMilestone(
  milestoneAt: number | undefined,
  requestStartedAt: number,
): string {
  return milestoneAt === undefined
    ? '—'
    : `${milestoneAt - requestStartedAt} ms`;
}

export function formatArtifactMarkdown(
  artifact: SwapsPerformanceArtifact,
): string {
  const findings = findScenarioFindings(artifact);
  const lines = [
    `# ${artifact.run.scenarioId} — ${artifact.run.scenarioName}`,
    '',
    artifact.run.scenarioDescription,
    '',
    `Status: **${artifact.run.status}**`,
    `Run: \`${artifact.run.id}\``,
    `Commit: \`${artifact.run.commit}\``,
    '',
    '## Phase timings',
    '',
    '| Phase | Duration | Network requests |',
    '| --- | ---: | ---: |',
  ];

  for (const phase of artifact.phases) {
    lines.push(
      `| ${phase.name} | ${phase.durationMs} ms | ${
        artifact.summary?.networkRequestsByPhase[phase.name] ?? '—'
      } |`,
    );
  }

  lines.push('', '## Render counts', '');
  const renders = Object.entries(artifact.summary?.renders ?? {});
  if (renders.length === 0) {
    lines.push('No render data captured.');
  } else {
    lines.push('| Component | Renders |', '| --- | ---: |');
    for (const [name, count] of renders) {
      lines.push(`| ${name} | ${count} |`);
    }
  }

  lines.push('', '## Network', '');
  lines.push(
    `Requests: ${artifact.summary?.networkRequests ?? 0} · Failures: ${
      artifact.summary?.failedNetworkRequests ?? 0
    } · Console errors: ${artifact.summary?.consoleErrors ?? 0}`,
  );

  lines.push('', '## Network request counts', '');
  const network = artifact.capture?.network ?? [];
  const networkRequestCounts = summarizeNetworkRequestCounts(network);
  if (networkRequestCounts.length === 0) {
    lines.push('No network requests captured.');
  } else {
    lines.push('| Request | RPC method | Calls |', '| --- | --- | ---: |');
    for (const entry of networkRequestCounts) {
      lines.push(
        `| ${entry.method} ${entry.host}${entry.path} | ${
          entry.rpcMethod ?? '—'
        } | ${entry.count} |`,
      );
    }
  }

  const quoteStreamRows = network.flatMap((entry) => {
    const { quoteStream, timestamp } = entry;
    if (!quoteStream) {
      return [];
    }

    return [
      `| ${entry.method} ${entry.host}${entry.path} | ${
        quoteStream.matchesScenarioRequest ? 'Yes' : 'No'
      } | ${formatRequestMilestone(
        quoteStream.headersAt,
        timestamp,
      )} | ${formatRequestMilestone(quoteStream.firstQuoteAt, timestamp)} |`,
    ];
  });
  if (quoteStreamRows.length > 0) {
    lines.push(
      '',
      '## Quote stream milestones',
      '',
      'Elapsed from request start.',
      '',
      '| Request | Scenario match | Headers | First quote |',
      '| --- | --- | ---: | ---: |',
      ...quoteStreamRows,
    );
  }

  lines.push('', '## Findings', '');
  for (const finding of findings) {
    lines.push(`- **${finding.severity.toUpperCase()}** — ${finding.message}`);
  }

  const slowestRequests = artifact.summary?.slowestNetworkRequests ?? [];
  if (slowestRequests.length > 0) {
    lines.push(
      '',
      '## Slowest network requests',
      '',
      '| Request | Status | Duration |',
      '| --- | ---: | ---: |',
    );
    for (const entry of slowestRequests) {
      lines.push(
        `| ${entry.method} ${entry.host}${entry.path} | ${
          entry.status ?? entry.error ?? '—'
        } | ${entry.durationMs ?? '—'} ms |`,
      );
    }
  }

  if (artifact.failure) {
    lines.push('', '## Failure', '', artifact.failure);
  }

  return `${lines.join('\n')}\n`;
}
