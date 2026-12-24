// The audit data the MetaMask/github-tools audit autofix reads. `ParsedAdvisory`,
// `advisoryIdentityKey` and the issue entry format must stay compatible with its
// `lib/audit-advisories.mts` and `lib/audit-closes.mts`.

export type YarnSeverity = 'info' | 'low' | 'moderate' | 'high' | 'critical';

export type ParsedAdvisory = {
  id: number | null;
  moduleName: string;
  title: string;
  url: string;
  vulnerableVersions: string;
  patchedVersions: string;
  originalSeverity: YarnSeverity;
  effectiveSeverity: YarnSeverity;
  isDevOnly: boolean;
  affectsProduction: boolean;
  matchedIssueRule: 'redos-dos-downgrade' | 'none';
  treeVersions: string[];
  dependents: string[];
};

type AuditLeaf = {
  ID?: unknown;
  Issue?: unknown;
  URL?: unknown;
  Severity?: unknown;
  'Vulnerable Versions'?: unknown;
  'Tree Versions'?: unknown;
  Dependents?: unknown;
};

const SEVERITIES: ReadonlySet<string> = new Set([
  'info',
  'low',
  'moderate',
  'high',
  'critical',
]);

const strings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];

/**
 * A stable key for an advisory: the package plus the GHSA id, else the URL, else the numeric id,
 * else the title.
 */
export function advisoryIdentityKey(
  advisory: Pick<ParsedAdvisory, 'id' | 'moduleName' | 'title' | 'url'>,
): string {
  const moduleName = advisory.moduleName.trim();
  const ghsaId = advisory.url.match(/github\.com\/advisories\/(GHSA-[\w-]+)/iu);
  if (ghsaId?.[1]) {
    return `${moduleName}|ghsa:${ghsaId[1].toUpperCase()}`;
  }
  const normalizedUrl = advisory.url.trim().replace(/\/+$/u, '').toLowerCase();
  if (normalizedUrl) {
    return `${moduleName}|url:${normalizedUrl}`;
  }
  if (advisory.id !== null) {
    return `${moduleName}|id:${advisory.id}`;
  }
  return `${moduleName}|title:${advisory.title.trim().toLowerCase()}`;
}

/**
 * Parses the NDJSON of `yarn audit:ci --json` (production, moderate and above). Yarn reports one
 * GHSA once per affected major, each with its own range; they become one advisory whose range is
 * the union, so the per-consumer table still sees every affected version.
 */
export function parseAuditOutput(text: string): ParsedAdvisory[] {
  const merged = new Map<string, ParsedAdvisory>();
  for (const line of text.split(/\r?\n/u)) {
    let record: { value?: unknown; children?: AuditLeaf };
    try {
      record = JSON.parse(line) as typeof record;
    } catch {
      continue;
    }
    const leaf = record.children;
    if (
      typeof record.value !== 'string' ||
      !leaf ||
      typeof leaf.Issue !== 'string' ||
      typeof leaf.Severity !== 'string'
    ) {
      continue;
    }
    const severity = leaf.Severity.toLowerCase();
    const originalSeverity = (
      SEVERITIES.has(severity) ? severity : 'info'
    ) as YarnSeverity;
    const advisory: ParsedAdvisory = {
      id: typeof leaf.ID === 'number' ? leaf.ID : null,
      moduleName: record.value,
      title: leaf.Issue,
      url: typeof leaf.URL === 'string' ? leaf.URL : '',
      vulnerableVersions:
        typeof leaf['Vulnerable Versions'] === 'string'
          ? leaf['Vulnerable Versions']
          : '',
      patchedVersions: '',
      originalSeverity,
      effectiveSeverity: originalSeverity,
      isDevOnly: false,
      affectsProduction: true,
      matchedIssueRule: 'none',
      treeVersions: strings(leaf['Tree Versions']),
      dependents: strings(leaf.Dependents),
    };
    const key = advisoryIdentityKey(advisory);
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, advisory);
      continue;
    }
    const ranges = [existing.vulnerableVersions, advisory.vulnerableVersions]
      .flatMap((range) => range.split(' || '))
      .filter(Boolean);
    merged.set(key, {
      ...existing,
      vulnerableVersions: [...new Set(ranges)].join(' || '),
      treeVersions: [
        ...new Set([...existing.treeVersions, ...advisory.treeVersions]),
      ],
      dependents: [
        ...new Set([...existing.dependents, ...advisory.dependents]),
      ],
    });
  }
  return [...merged.values()];
}

/**
 * The Yarn arguments of the `audit:ci` script, which must be a plain `yarn npm audit` command.
 * `yarn run` needs an installed project; `yarn npm audit` reads only the lockfile.
 */
export function auditCommandArgs(script: unknown): string[] {
  if (
    typeof script !== 'string' ||
    !/^yarn npm audit(\s|$)/u.test(script) ||
    /[^\w\s=,.:@/-]/u.test(script)
  ) {
    throw new Error(
      `The audit:ci script must be a plain \`yarn npm audit\` command, not ${JSON.stringify(script)}.`,
    );
  }
  return script.trim().split(/\s+/u).slice(1);
}

/**
 * Whether a `yarn npm audit` run failed rather than found advisories: Yarn exits non-zero for
 * both, but only findings come with JSON.
 */
export function auditFailed(exitCode: number | null, output: string): boolean {
  return exitCode !== 0 && !output.split(/\r?\n/u).some(isJsonObject);
}

function isJsonObject(line: string): boolean {
  try {
    const parsed: unknown = JSON.parse(line);
    return typeof parsed === 'object' && parsed !== null;
  } catch {
    return false;
  }
}

// `- **pkg** (severity, scope) — title`, then the URL indented on the next line.
const ENTRY_LINE = /^- \*\*(.+?)\*\* \([^)]*\) — (.+)$/u;
const URL_LINE = /^\s+(https?:\/\/\S+)\s*$/u;

/**
 * The identity keys of the advisories a tracking issue lists, read the way the autofix reads them
 * (the text before the first `<details>`). A line without a URL is keyed by its title.
 */
export function issueAdvisoryKeys(body: string): string[] {
  const lines = (body.split('<details>')[0] ?? '').split(/\r?\n/u);
  return lines.flatMap((line, index) => {
    const match = ENTRY_LINE.exec(line);
    if (!match?.[1] || !match[2]) {
      return [];
    }
    const url = URL_LINE.exec(lines[index + 1] ?? '')?.[1] ?? '';
    return [
      advisoryIdentityKey({
        id: null,
        moduleName: match[1],
        title: match[2],
        url,
      }),
    ];
  });
}

/** The advisories no open tracking issue lists yet. */
export function untrackedAdvisories(
  advisories: ParsedAdvisory[],
  issueBodies: string[],
): ParsedAdvisory[] {
  const tracked = new Set(issueBodies.flatMap(issueAdvisoryKeys));
  return advisories.filter(
    (advisory) =>
      !tracked.has(advisoryIdentityKey(advisory)) &&
      !tracked.has(advisoryIdentityKey({ ...advisory, id: null, url: '' })),
  );
}

// A title with a newline would end the entry line early.
const oneLine = (text: string): string => text.replace(/\s+/gu, ' ').trim();

export function issueTitle(prefix: string, advisories: ParsedAdvisory[]): string {
  const names = [...new Set(advisories.map(({ moduleName }) => moduleName))];
  const shown = names.slice(0, 5).join(', ');
  const more = names.length > 5 ? ` and ${names.length - 5} more` : '';
  return `${prefix} (${shown}${more})`;
}

function advisoryTree(advisory: ParsedAdvisory): string {
  return [
    `└─ ${advisory.moduleName}`,
    `   ├─ ID: ${advisory.id ?? 'N/A'}`,
    `   ├─ Issue: ${oneLine(advisory.title)}`,
    `   ├─ URL: ${advisory.url}`,
    `   ├─ Severity: ${advisory.effectiveSeverity}`,
    `   ├─ Vulnerable Versions: ${advisory.vulnerableVersions}`,
    `   ├─ Tree Versions: ${advisory.treeVersions.join(', ')}`,
    `   └─ Dependents: ${advisory.dependents.join(', ')}`,
  ].join('\n');
}

export function issueBody(
  advisories: ParsedAdvisory[],
  links: { runUrl: string; autofixUrl: string },
): string {
  const entries = advisories.flatMap((advisory) => [
    `- **${advisory.moduleName}** (${advisory.effectiveSeverity}, production) — ${oneLine(advisory.title)}`,
    ...(advisory.url ? [`  ${advisory.url}`] : []),
  ]);
  return [
    `\`yarn audit:ci\` found production advisories at moderate severity or above on \`main\` that no open audit issue lists yet ([run](${links.runUrl})).`,
    '',
    ...entries,
    '',
    `The [audit autofix](${links.autofixUrl}) prepares a draft PR for them and closes this issue from it. To accept a risk instead, add the advisory ID to \`npmAuditIgnoreAdvisories\` in \`.yarnrc.yml\` with a comment that says why, and close this issue.`,
    '',
    '<details>',
    '<summary>Native audit tree</summary>',
    '',
    '```',
    advisories.map(advisoryTree).join('\n\n'),
    '```',
    '',
    '</details>',
    '',
  ].join('\n');
}

export type AuditOwners = {
  slackChannel?: string;
  ownerGithub?: string;
  ownerSlackId?: string;
  managerSlackId?: string;
};

/** Reads the few keys of `.github/audit-owners.yml` the escalation needs, without a YAML library. */
export function parseAuditOwners(yaml: string): AuditOwners {
  const owners: AuditOwners = {};
  let section = '';
  for (const raw of yaml.split(/\r?\n/u)) {
    const line = raw.replace(/\s+#.*$/u, '');
    if (/^\s*(#|$)/u.test(line)) {
      continue;
    }
    const match = /^(\s*)([\w-]+):\s*(?:'([^']*)'|"([^"]*)"|(\S+))?\s*$/u.exec(
      line,
    );
    if (!match) {
      continue;
    }
    const [, indent = '', key = '', single, double, bare] = match;
    const value = single ?? double ?? bare;
    if (indent.length === 0) {
      section = value === undefined ? key : '';
      if (key === 'slack_channel' && value) {
        owners.slackChannel = value;
      }
      continue;
    }
    if (section === 'owner' && key === 'github' && value) {
      owners.ownerGithub = value;
    } else if (section === 'owner' && key === 'slack_id' && value) {
      owners.ownerSlackId = value;
    } else if (section === 'manager' && key === 'slack_id' && value) {
      owners.managerSlackId = value;
    }
  }
  return owners;
}

// Slack needs `&`, `<` and `>` escaped in message text.
const escapeSlack = (text: string): string =>
  text.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;');

export function slackAnnouncement(input: {
  advisories: ParsedAdvisory[];
  issueUrl: string;
  issueNumber: number;
  mentions: string[];
}): string {
  const mentions = input.mentions.map((id) => `<@${id}> `).join('');
  const count = input.advisories.length;
  const lines = input.advisories
    .slice(0, 10)
    .map(
      (advisory) =>
        `• *${escapeSlack(advisory.moduleName)}* (${advisory.effectiveSeverity}): ${escapeSlack(oneLine(advisory.title))}`,
    );
  return [
    `:rotating_light: ${mentions}${count} new production advisor${count === 1 ? 'y' : 'ies'} on \`main\`: <${input.issueUrl}|#${input.issueNumber}>. The audit autofix is preparing a draft PR and replies in this thread.`,
    ...lines,
    ...(count > 10 ? [`…and ${count - 10} more in the issue.`] : []),
  ].join('\n');
}
