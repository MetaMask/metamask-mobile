/**
 * Oxlint enforces the 4px spacing grid (Design Brain SP-S5) through the JS
 * plugin in scripts/eslint/design-system-plugin.js. These tests run the real
 * oxlint binary on small fixtures, using the `overrides` entry from
 * .oxlintrc.json that turns the rules on, so file scoping and the plugin are
 * covered together.
 *
 * Unit coverage: this is lint config and rule behaviour, not a screen, a
 * controller seam, or a device journey.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const REPO_ROOT = path.join(__dirname, '..');
const OXLINT_BIN = path.join(REPO_ROOT, 'node_modules/oxlint/bin/oxlint');
const PLUGIN_PATH = path.join(__dirname, 'eslint/design-system-plugin.js');
const SPACING_RULE = 'design-system/spacing-grid';
const REASON_RULE = 'design-system/spacing-grid-disable-reason';
const STYLE_FILE = 'app/components/UI/ReviewModal/styles.ts';
const COMPONENT_FILE =
  'app/components/UI/Bridge/components/TokenWarningModal/index.tsx';

const OFF_GRID = 'Spacing is off the 4px grid';
const ARBITRARY = 'Arbitrary spacing values';
const MISSING_REASON =
  'An eslint-disable for design-system/spacing-grid needs a reason';

interface SpacingCase {
  name: string;
  file: string;
  code: string;
  messages: string[];
}

const SPACING_CASES: SpacingCase[] = [
  {
    name: 'flags off-grid spacing numbers',
    file: STYLE_FILE,
    code: 'const s = { padding: 15, marginTop: 6, gap: 1.5, columnGap: 98 };\n',
    messages: [OFF_GRID, OFF_GRID, OFF_GRID, OFF_GRID],
  },
  {
    name: 'flags a negative off-grid margin',
    file: STYLE_FILE,
    code: 'const s = { marginLeft: -10 };\n',
    messages: [OFF_GRID],
  },
  {
    name: 'flags logical spacing keys',
    file: STYLE_FILE,
    code: 'const s = { paddingInline: 10, marginBlockEnd: 3 };\n',
    messages: [OFF_GRID, OFF_GRID],
  },
  {
    name: 'allows spacing on the 4px grid',
    file: STYLE_FILE,
    code: 'const s = { padding: 16, marginTop: 0, rowGap: 104, marginLeft: -8, paddingBottom: 100 };\n',
    messages: [],
  },
  {
    name: 'ignores keys that are not spacing',
    file: STYLE_FILE,
    code: 'const s = { width: 15, borderRadius: 6, top: 3, paddingSize: 5 };\n',
    messages: [],
  },
  {
    name: 'flags arbitrary spacing in twClassName and className',
    file: COMPONENT_FILE,
    code: 'const a = <Box twClassName="pt-[22px] mx-4" />;\nconst b = <View className={`mb-[10px] ${extra}`} />;\n',
    messages: [ARBITRARY, ARBITRARY],
  },
  {
    name: 'flags arbitrary spacing in tw.style and tw templates',
    file: COMPONENT_FILE,
    code: "const a = tw.style('mt-[3px] p-2');\nconst b = tw`gap-x-[14px]`;\n",
    messages: [ARBITRARY, ARBITRARY],
  },
  {
    name: 'flags arbitrary spacing in a tw.style template literal',
    file: COMPONENT_FILE,
    code: 'const a = tw.style(`pt-[22px]`);\nconst b = tw.style(`px-4 ${active ? "mb-2" : ""} mt-[3px]`);\n',
    messages: [ARBITRARY, ARBITRARY],
  },
  {
    name: 'flags arbitrary spacing behind a variant or important modifier',
    file: COMPONENT_FILE,
    code: 'const a = <Box twClassName="dark:p-[3px]" />;\nconst b = <Box twClassName="!-mt-[2px]" />;\n',
    messages: [ARBITRARY, ARBITRARY],
  },
  {
    name: 'allows scale classes, calc() and interpolated values',
    file: COMPONENT_FILE,
    code: 'const a = <Box twClassName="p-4 mt-0.5 h-[15px]" />;\nconst b = <Box className="pb-[calc(16px+env(safe-area-inset-bottom))]" />;\nconst c = <Box twClassName={`mb-[${inset}px]`} />;\n',
    messages: [],
  },
  {
    name: 'flags an off-grid literal in a ternary branch',
    file: STYLE_FILE,
    code: 'const s = { paddingTop: traderPositionPnl?.isExpanded ? 22 : 0 };\n',
    messages: [OFF_GRID],
  },
  {
    name: 'flags a negative off-grid literal in a ternary branch',
    file: STYLE_FILE,
    code: 'const s = { marginTop: isExpanded ? -10 : 0 };\n',
    messages: [OFF_GRID],
  },
  {
    name: 'allows an on-grid ternary',
    file: STYLE_FILE,
    code: 'const s = { paddingTop: isExpanded ? 24 : 8, paddingBottom: collapsed ? -4 : 0 };\n',
    messages: [],
  },
];

// All three eslint-disable forms must name a reason, and the reason must keep
// suppressing the value the comment covers. Oxlint honours eslint-disable
// comments for JS plugin rules.
const SPACING_DISABLE_CASES: SpacingCase[] = [
  {
    name: 'fails a spacing-grid disable without a reason',
    file: STYLE_FILE,
    code: `/* eslint-disable design-system/spacing-grid */
const a = { padding: 15 };
/* eslint-enable design-system/spacing-grid */
const b = { padding: 15 }; // eslint-disable-line design-system/spacing-grid
// eslint-disable-next-line design-system/spacing-grid
const c = { padding: 15 };
`,
    messages: [MISSING_REASON, MISSING_REASON, MISSING_REASON],
  },
  {
    name: 'allows a spacing-grid disable with a reason',
    file: STYLE_FILE,
    code: `/* eslint-disable design-system/spacing-grid -- legacy optical offsets in this file */
const a = { padding: 15 };
/* eslint-enable design-system/spacing-grid */
const b = { padding: 15 }; // eslint-disable-line design-system/spacing-grid -- 1px border compensation
// eslint-disable-next-line design-system/spacing-grid -- 2px half-step per design
const c = { padding: 2 };
`,
    messages: [],
  },
  {
    name: 'fails a block disable that names spacing-grid on a later line without a reason',
    file: STYLE_FILE,
    code: `/* eslint-disable
   design-system/spacing-grid */
const a = { padding: 15 };
`,
    messages: [MISSING_REASON],
  },
  {
    name: 'allows a block disable whose reason continues on a later line',
    file: STYLE_FILE,
    code: `/* eslint-disable design-system/spacing-grid --
   legacy optical offsets kept until the redesign */
const a = { padding: 15 };
`,
    messages: [],
  },
];

const OUT_OF_SCOPE_FILES = [
  'app/components/UI/ReviewModal/index.test.tsx',
  'app/component-library/components/Texts/Text/Text.stories.tsx',
  'app/__mocks__/react-native-i18n.ts',
  'tests/component-view/platform.ts',
];
const OFF_GRID_CODE = 'const s = { padding: 15 };\n';

interface OxlintDiagnostic {
  message: string;
  filename: string;
}

const classifyMessage = (message: string): string =>
  [OFF_GRID, ARBITRARY, MISSING_REASON].find((prefix) =>
    message.startsWith(prefix),
  ) ?? message;

const fixtureName = (index: number, file: string): string =>
  `app/spacing-case-${index}/${path.basename(file)}`;

const loadSpacingOverride = (): Record<string, unknown> => {
  const config = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, '.oxlintrc.json'), 'utf8'),
  ) as { overrides: { rules?: Record<string, unknown> }[] };
  const override = config.overrides.find(
    (entry) => entry.rules?.[SPACING_RULE] !== undefined,
  );
  if (override === undefined) {
    throw new Error(`.oxlintrc.json has no override for ${SPACING_RULE}`);
  }
  return override;
};

let workDir: string;
const diagnosticsByFile = new Map<string, string[]>();

const writeFixture = (file: string, code: string): void => {
  const target = path.join(workDir, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, code);
};

beforeAll(() => {
  workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oxlint-spacing-'));
  fs.writeFileSync(
    path.join(workDir, '.oxlintrc.json'),
    JSON.stringify({
      plugins: [],
      jsPlugins: [PLUGIN_PATH],
      categories: { correctness: 'off' },
      overrides: [loadSpacingOverride()],
    }),
  );
  const cases = [...SPACING_CASES, ...SPACING_DISABLE_CASES];
  cases.forEach(({ file, code }, index) =>
    writeFixture(fixtureName(index, file), code),
  );
  OUT_OF_SCOPE_FILES.forEach((file) => writeFixture(file, OFF_GRID_CODE));
  writeFixture('app/in-scope.ts', OFF_GRID_CODE);

  const result = spawnSync(
    process.execPath,
    [OXLINT_BIN, '--format', 'json', '--disable-nested-config', '.'],
    { cwd: workDir, encoding: 'utf8' },
  );
  if (result.status === null || result.status > 1) {
    throw new Error(`oxlint failed (${result.status}).\n${result.stderr}`);
  }
  const report = JSON.parse(result.stdout) as {
    diagnostics: OxlintDiagnostic[];
  };
  for (const { filename, message } of report.diagnostics) {
    const key = path.normalize(filename);
    diagnosticsByFile.set(key, [
      ...(diagnosticsByFile.get(key) ?? []),
      message,
    ]);
  }
});

afterAll(() => {
  fs.rmSync(workDir, { recursive: true, force: true });
});

const messagesFor = (file: string): string[] =>
  (diagnosticsByFile.get(path.normalize(file)) ?? []).map(classifyMessage);

describe('design-system spacing grid under oxlint', () => {
  it('applies to app source', () => {
    expect(messagesFor('app/in-scope.ts')).toStrictEqual([OFF_GRID]);
  });

  it.each(OUT_OF_SCOPE_FILES)('does not apply to %s', (file) => {
    expect(messagesFor(file)).toStrictEqual([]);
  });

  it.each(SPACING_CASES.map((item, index) => ({ ...item, index })))(
    '$name',
    ({ index, file, messages }) => {
      expect(messagesFor(fixtureName(index, file))).toStrictEqual(messages);
    },
  );

  it.each(
    SPACING_DISABLE_CASES.map((item, index) => ({
      ...item,
      index: index + SPACING_CASES.length,
    })),
  )('$name', ({ index, file, messages }) => {
    expect(messagesFor(fixtureName(index, file))).toStrictEqual(messages);
  });
});
