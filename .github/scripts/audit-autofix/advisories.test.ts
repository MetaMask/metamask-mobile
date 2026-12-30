import {
  advisoryIdentityKey,
  auditCommandArgs,
  auditFailed,
  issueAdvisoryKeys,
  issueBody,
  issueTitle,
  parseAuditOutput,
  parseAuditOwners,
  slackAnnouncement,
  untrackedAdvisories,
} from './advisories.ts';
import type { ParsedAdvisory } from './advisories.ts';

const SEMVER_URL = 'https://github.com/advisories/GHSA-rfgr-cjwv-66j6';
const SEMVER_TITLE =
  'node-semver has Regular Expression Denial of Service (ReDoS) in range parsing';

// What `yarn audit:ci --json` printed for one GHSA that hits three semver majors.
const SEMVER_NDJSON = [
  {
    value: 'semver',
    children: {
      ID: 1253088,
      Issue: SEMVER_TITLE,
      URL: SEMVER_URL,
      Severity: 'moderate',
      'Vulnerable Versions': '>=7.0.0 <7.8.6',
      'Tree Versions': ['7.5.2', '7.7.2', '7.7.3'],
      Dependents: ['@expo/image-utils@npm:0.11.7', '@ledgerhq/devices@npm:8.10.0'],
    },
  },
  {
    value: 'semver',
    children: {
      ID: 1253089,
      Issue: SEMVER_TITLE,
      URL: SEMVER_URL,
      Severity: 'moderate',
      'Vulnerable Versions': '>=6.0.0 <6.3.2',
      'Tree Versions': ['6.3.1'],
      Dependents: ['@babel/core@npm:7.29.7'],
    },
  },
  {
    value: 'semver',
    children: {
      ID: 1253090,
      Issue: SEMVER_TITLE,
      URL: SEMVER_URL,
      Severity: 'moderate',
      'Vulnerable Versions': '<5.7.3',
      'Tree Versions': ['5.7.2'],
      Dependents: ['levelup@npm:0.18.6'],
    },
  },
]
  .map((record) => JSON.stringify(record))
  .join('\n');

const advisory = (overrides: Partial<ParsedAdvisory> = {}): ParsedAdvisory => ({
  id: 1,
  moduleName: 'pkg',
  title: 'Prototype pollution',
  url: 'https://github.com/advisories/GHSA-aaaa-bbbb-cccc',
  vulnerableVersions: '<1.0.1',
  patchedVersions: '',
  originalSeverity: 'high',
  effectiveSeverity: 'high',
  isDevOnly: false,
  affectsProduction: true,
  matchedIssueRule: 'none',
  treeVersions: ['1.0.0'],
  dependents: ['parent@npm:2.0.0'],
  ...overrides,
});

describe('parseAuditOutput', () => {
  it('merges one GHSA reported per major into one advisory with every range', () => {
    const [semver, ...rest] = parseAuditOutput(SEMVER_NDJSON);

    expect(rest).toEqual([]);
    expect(semver).toMatchObject({
      id: 1253088,
      moduleName: 'semver',
      url: SEMVER_URL,
      vulnerableVersions: '>=7.0.0 <7.8.6 || >=6.0.0 <6.3.2 || <5.7.3',
      effectiveSeverity: 'moderate',
      affectsProduction: true,
      isDevOnly: false,
      treeVersions: ['7.5.2', '7.7.2', '7.7.3', '6.3.1', '5.7.2'],
      dependents: [
        '@expo/image-utils@npm:0.11.7',
        '@ledgerhq/devices@npm:8.10.0',
        '@babel/core@npm:7.29.7',
        'levelup@npm:0.18.6',
      ],
    });
  });

  it('skips lines that are not advisories', () => {
    const result = parseAuditOutput(
      ['➤ YN0000: · Yarn 4', '{"value":"x"}', '', 'not json'].join('\n'),
    );

    expect(result).toEqual([]);
  });

  it('keeps advisories of different packages apart', () => {
    const line = (value: string, url: string): string =>
      JSON.stringify({
        value,
        children: { ID: 2, Issue: 'Bad', URL: url, Severity: 'High' },
      });

    const result = parseAuditOutput(
      [line('a', SEMVER_URL), line('b', SEMVER_URL)].join('\n'),
    );

    expect(result.map(({ moduleName }) => moduleName)).toEqual(['a', 'b']);
    expect(result[0]?.effectiveSeverity).toBe('high');
  });
});

describe('auditCommandArgs', () => {
  it('returns the Yarn arguments of a yarn npm audit command', () => {
    expect(
      auditCommandArgs(
        'yarn npm audit --environment production --severity moderate --no-deprecations --recursive',
      ),
    ).toStrictEqual([
      'npm',
      'audit',
      '--environment',
      'production',
      '--severity',
      'moderate',
      '--no-deprecations',
      '--recursive',
    ]);
  });

  it('rejects other commands and shell syntax', () => {
    expect(() => auditCommandArgs(undefined)).toThrow('plain `yarn npm audit`');
    expect(() => auditCommandArgs('yarn install')).toThrow('plain `yarn npm audit`');
    expect(() => auditCommandArgs('yarn npm audit && rm -rf /')).toThrow(
      'plain `yarn npm audit`',
    );
    expect(() => auditCommandArgs('yarn npm audit $(id)')).toThrow(
      'plain `yarn npm audit`',
    );
  });
});

describe('auditFailed', () => {
  it('is false for a clean audit and for findings', () => {
    expect(auditFailed(0, '')).toBe(false);
    expect(auditFailed(1, SEMVER_NDJSON)).toBe(false);
  });

  it('is true for a non-zero exit without JSON', () => {
    expect(auditFailed(1, 'YN0035: request failed')).toBe(true);
    expect(auditFailed(null, '')).toBe(true);
  });
});

describe('advisoryIdentityKey', () => {
  it('prefers the GHSA id, then the URL, then the id, then the title', () => {
    const base = { id: 7, moduleName: 'pkg', title: 'Title' };

    expect(
      advisoryIdentityKey({ ...base, url: `${SEMVER_URL.toLowerCase()}/` }),
    ).toBe('pkg|ghsa:GHSA-RFGR-CJWV-66J6');
    expect(advisoryIdentityKey({ ...base, url: 'https://x.test/A/' })).toBe(
      'pkg|url:https://x.test/a',
    );
    expect(advisoryIdentityKey({ ...base, url: '' })).toBe('pkg|id:7');
    expect(advisoryIdentityKey({ ...base, id: null, url: '' })).toBe(
      'pkg|title:title',
    );
  });
});

describe('issueBody', () => {
  const links = {
    runUrl: 'https://github.com/o/r/actions/runs/1',
    autofixUrl: 'https://github.com/o/r/actions/workflows/audit-autofix.yml',
  };

  it('lists entries the tracking-issue reader parses back', () => {
    const advisories = parseAuditOutput(SEMVER_NDJSON);

    const body = issueBody(advisories, links);

    expect(body).toContain(`- **semver** (moderate, production) — ${SEMVER_TITLE}\n  ${SEMVER_URL}`);
    expect(issueAdvisoryKeys(body)).toEqual([
      'semver|ghsa:GHSA-RFGR-CJWV-66J6',
    ]);
  });

  it('keeps a multi-line title on its entry line', () => {
    const body = issueBody([advisory({ title: 'Bad\nthing', url: '' })], links);

    expect(body).toContain('- **pkg** (high, production) — Bad thing\n');
    expect(issueAdvisoryKeys(body)).toEqual(['pkg|title:bad thing']);
  });

  it('ignores entries inside the audit tree block', () => {
    const body = issueBody([advisory()], links);
    const withTreeEntry = body.replace(
      '```\n└─',
      '```\n- **other** (high) — Other\n  https://x.test/o\n└─',
    );

    expect(issueAdvisoryKeys(withTreeEntry)).toEqual([
      'pkg|ghsa:GHSA-AAAA-BBBB-CCCC',
    ]);
  });
});

describe('untrackedAdvisories', () => {
  it('drops advisories an open issue lists by URL or by title', () => {
    const tracked = advisory({ moduleName: 'a' });
    const trackedByTitle = advisory({ moduleName: 'b', title: 'B issue' });
    const fresh = advisory({ moduleName: 'c' });
    const bodies = [
      `- **a** (high, production) — Prototype pollution\n  ${tracked.url}\n`,
      '- **b** (high) — B issue\n',
    ];

    const result = untrackedAdvisories([tracked, trackedByTitle, fresh], bodies);

    expect(result).toEqual([fresh]);
  });

  it('returns every advisory when no issue is open', () => {
    const all = [advisory(), advisory({ moduleName: 'z' })];

    expect(untrackedAdvisories(all, [])).toEqual(all);
  });
});

describe('issueTitle', () => {
  it('names up to five packages after the prefix', () => {
    const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];

    expect(issueTitle('Prefix', names.map((moduleName) => advisory({ moduleName })))).toBe(
      'Prefix (a, b, c, d, e and 2 more)',
    );
    expect(issueTitle('Prefix', [advisory(), advisory()])).toBe('Prefix (pkg)');
  });
});

describe('parseAuditOwners', () => {
  it('reads the channel, owner and manager and skips comments', () => {
    const yaml = [
      '# header',
      "slack_channel: 'C0BTXK2MAE5' # #npm-audit",
      '',
      'owner:',
      '  # GitHub handle',
      "  github: 'tommasini'",
      '  slack_id: "U03770ZA84A"',
      'manager:',
      '  slack_id: U0YYYYYYYYY',
    ].join('\n');

    expect(parseAuditOwners(yaml)).toEqual({
      slackChannel: 'C0BTXK2MAE5',
      ownerGithub: 'tommasini',
      ownerSlackId: 'U03770ZA84A',
      managerSlackId: 'U0YYYYYYYYY',
    });
  });

  it('ignores a commented-out manager', () => {
    const yaml = "owner:\n  github: 'x'\n# manager:\n#   slack_id: 'U1'\n";

    expect(parseAuditOwners(yaml)).toEqual({ ownerGithub: 'x' });
  });
});

describe('slackAnnouncement', () => {
  it('mentions the owners, links the issue and escapes the titles', () => {
    const text = slackAnnouncement({
      advisories: [advisory({ title: 'a < b & c' })],
      issueUrl: 'https://github.com/o/r/issues/5',
      issueNumber: 5,
      mentions: ['U1', 'U2'],
    });

    expect(text).toContain('<@U1> <@U2> 1 new production advisory');
    expect(text).toContain('<https://github.com/o/r/issues/5|#5>');
    expect(text).toContain('*pkg* (high): a &lt; b &amp; c');
  });

  it('caps the list at ten advisories', () => {
    const advisories = Array.from({ length: 12 }, (_, index) =>
      advisory({ moduleName: `p${index}` }),
    );

    const text = slackAnnouncement({
      advisories,
      issueUrl: 'u',
      issueNumber: 1,
      mentions: [],
    });

    expect(text).toContain('12 new production advisories');
    expect(text).toContain('…and 2 more in the issue.');
    expect(text).not.toContain('*p10*');
  });
});
