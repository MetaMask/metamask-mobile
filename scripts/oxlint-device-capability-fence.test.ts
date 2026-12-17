import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const REPO_ROOT = path.join(__dirname, '..');
const MONEY = 'app/components/UI/Money/hooks';
const CONFIRMATIONS = 'app/components/Views/confirmations';
const RAM_MESSAGE = 'Read device RAM through getHardwareTier()';
const PERMISSIONS_MESSAGE =
  'Use app/platform/permissions for device permissions.';
const NAMED_IMPORT = `import { getTotalMemorySync as readRam } from 'react-native-device-info'; readRam();`;

const fixtures = [
  {
    file: `${MONEY}/named-import.ts`,
    code: NAMED_IMPORT,
    expected: RAM_MESSAGE,
  },
  {
    file: `${CONFIRMATIONS}/re-export.ts`,
    code: `export { getTotalMemory } from 'react-native-device-info';`,
    expected: RAM_MESSAGE,
  },
  {
    file: `${MONEY}/member.js`,
    code: `import * as DeviceInfo from 'react-native-device-info'; DeviceInfo.getTotalMemory();`,
    expected: RAM_MESSAGE,
  },
  {
    file: `${MONEY}/computed.ts`,
    code: `import DeviceInfo from 'react-native-device-info'; DeviceInfo['getTotalMemorySync']();`,
    expected: RAM_MESSAGE,
  },
  {
    file: `${MONEY}/destructured.js`,
    code: `const { getTotalMemory: readRam } = require('react-native-device-info'); readRam();`,
    expected: RAM_MESSAGE,
  },
  {
    file: 'app/util/deviceCapability/index.ts',
    code: NAMED_IMPORT,
    expected: null,
  },
  {
    file: `${CONFIRMATIONS}/fixture.test.ts`,
    code: NAMED_IMPORT,
    expected: null,
  },
  { file: `${MONEY}/fixture.spec.ts`, code: NAMED_IMPORT, expected: null },
  {
    file: 'app/__mocks__/react-native-device-info.js',
    code: 'export const getTotalMemorySync = () => 0;',
    expected: null,
  },
  {
    file: `${MONEY}/device-version.ts`,
    code: `import { getVersion } from 'react-native-device-info'; getVersion();`,
    expected: null,
  },
  {
    file: `${MONEY}/permissions.ts`,
    code: `import { check } from 'react-native-permissions'; check();`,
    expected: PERMISSIONS_MESSAGE,
  },
  {
    file: 'app/platform/permissions/ram.ts',
    code: NAMED_IMPORT,
    expected: RAM_MESSAGE,
  },
  {
    file: 'app/platform/permissions/check.ts',
    code: `import { check } from 'react-native-permissions'; check();`,
    expected: null,
  },
  {
    file: `${MONEY}/permissions.test.ts`,
    code: `import { check } from 'react-native-permissions'; check();`,
    expected: PERMISSIONS_MESSAGE,
  },
];

interface OxlintDiagnostic {
  filename: string;
  message: string;
  help?: string;
  severity: string;
}

let diagnostics: OxlintDiagnostic[];

beforeAll(() => {
  const cwd = fs.mkdtempSync(
    path.join(os.tmpdir(), 'oxlint-device-capability-'),
  );
  try {
    fs.copyFileSync(
      path.join(REPO_ROOT, '.oxlintrc.json'),
      path.join(cwd, '.oxlintrc.json'),
    );

    for (const { file, code } of fixtures) {
      const fixturePath = path.join(cwd, file);
      fs.mkdirSync(path.dirname(fixturePath), { recursive: true });
      fs.writeFileSync(fixturePath, code);
    }

    const result = spawnSync(
      path.join(REPO_ROOT, 'node_modules', '.bin', 'oxlint'),
      ['--format', 'json', 'app'],
      { cwd, encoding: 'utf8' },
    );
    if (result.error || !result.stdout) {
      throw new Error(
        `Oxlint did not produce diagnostics: ${result.error ?? result.stderr}`,
      );
    }

    ({ diagnostics } = JSON.parse(result.stdout) as {
      diagnostics: OxlintDiagnostic[];
    });
    expect(result.status).toBe(1);
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});

it.each(fixtures)(
  'enforces device boundaries in $file',
  ({ file, expected }) => {
    const messages = diagnostics
      .filter(
        (diagnostic) =>
          diagnostic.filename === file && diagnostic.severity === 'error',
      )
      .map(({ message, help }) => `${message} ${help ?? ''}`);

    if (expected === null) {
      expect(messages).toStrictEqual([]);
      return;
    }
    // A namespace import can report both the import and the member read.
    expect(messages).not.toHaveLength(0);
    expect(messages).toStrictEqual(
      messages.map(() => expect.stringContaining(expected)),
    );
  },
);
