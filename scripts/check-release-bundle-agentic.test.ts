/**
 * Runs the script as CI does, in its own Node process against files on disk.
 */
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SCRIPT = path.resolve(__dirname, 'check-release-bundle-agentic.mjs');
const CLEAN_JS = '__d(function(g,r,i,a,m,e,d){e.navigate=1},1,[]);';
// Hermes bytecode magic number, then bytes that are not valid UTF-8.
const BYTECODE_HEADER = Buffer.from([
  0xc6, 0x1f, 0xbc, 0x03, 0xc1, 0x03, 0x19, 0x1f, 0x00, 0xff, 0xfe, 0x80,
]);

describe('check-release-bundle-agentic', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-bundle-agentic-'));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const writeBundle = (name: string, content: string | Buffer): string => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, content);
    return file;
  };

  const run = (
    args: string[],
    env: Record<string, string> = {},
  ): SpawnSyncReturns<string> =>
    spawnSync(process.execPath, [SCRIPT, ...args], {
      encoding: 'utf8',
      env: { NODE_ENV: 'test', PATH: process.env.PATH, ...env },
    });

  it('passes and reports zero hits per marker for a clean JS bundle', () => {
    const bundle = writeBundle('main.jsbundle', CLEAN_JS);

    const result = run([bundle]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('__AGENTIC__: 0');
    expect(result.stdout).toContain('setupWallet: 0');
    expect(result.stdout).toContain('applyWalletFixture: 0');
    expect(result.stdout).toContain('AgenticService: 0');
    expect(result.stderr).toBe('');
  });

  it('passes for clean bytecode', () => {
    const bundle = writeBundle('main.hbc', BYTECODE_HEADER);

    const result = run([bundle]);

    expect(result.status).toBe(0);
  });

  it('passes for AgentStepHud and the Agentic CLI screens, which do ship', () => {
    const bundle = writeBundle(
      'main.jsbundle',
      'e.AgentStepHud=1;e.AgenticCliApproval=2;e.AgenticCliDashboardWebview=3;',
    );

    const result = run([bundle]);

    expect(result.status).toBe(0);
  });

  it.each([
    '__AGENTIC__',
    'setupWallet',
    'applyWalletFixture',
    'AgenticService',
  ])('fails and names %s when it is the only marker in a JS bundle', (marker) => {
    const bundle = writeBundle(
      'main.jsbundle',
      `${CLEAN_JS}g.${marker}=1;g.${marker}=2;`,
    );

    const result = run([bundle]);

    expect(result.status).toBe(1);
    expect(result.stdout).toContain(`${marker}: 2`);
    expect(result.stdout).toContain(
      `first at byte ${CLEAN_JS.length + 'g.'.length}`,
    );
    expect(result.stderr).toContain(`AgenticService markers: ${marker}.`);
  });

  it('fails for the minified AgenticService.ts through its RELEASE_BUNDLE_MARKER export', () => {
    const bundle = path.join(dir, 'main.jsbundle');
    const build = spawnSync(
      process.execPath,
      [
        require.resolve('esbuild/bin/esbuild'),
        path.resolve(
          __dirname,
          '../app/dev-tools/AgenticService/AgenticService.ts',
        ),
        '--define:__DEV__=false',
        '--minify',
        `--outfile=${bundle}`,
      ],
      { encoding: 'utf8' },
    );

    const result = run([bundle]);

    expect(build.status).toBe(0);
    expect(result.status).toBe(1);
    expect(fs.readFileSync(bundle, 'utf8')).toContain(
      'RELEASE_BUNDLE_MARKER="AgenticService"',
    );
  });

  it('fails when a marker sits between non-UTF-8 bytes', () => {
    const bundle = writeBundle(
      'main.hbc',
      Buffer.concat([
        BYTECODE_HEADER,
        Buffer.from('navigatesetupWalletgoBack', 'latin1'),
        BYTECODE_HEADER,
      ]),
    );

    const result = run([bundle]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('setupWallet');
  });

  it('fails when only the second of two bundles contains a marker', () => {
    const clean = writeBundle('clean.jsbundle', CLEAN_JS);
    const leaked = writeBundle('leaked.jsbundle', 'g.__AGENTIC__={}');

    const result = run([clean, leaked]);

    expect(result.status).toBe(1);
    expect(result.stdout).toContain(`OK: no AgenticService markers in ${clean}`);
    expect(result.stderr).toContain(leaked);
  });

  it('emits a GitHub error annotation in Actions', () => {
    const bundle = writeBundle('main.jsbundle', 'g.__AGENTIC__={}');

    const result = run([bundle], { GITHUB_ACTIONS: 'true' });

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/^::error::/);
  });

  it('fails when the bundle does not exist', () => {
    const result = run([path.join(dir, 'missing.jsbundle')]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('Cannot read bundle');
  });

  it('fails when the bundle is empty', () => {
    const bundle = writeBundle('main.jsbundle', '');

    const result = run([bundle]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('is empty');
  });

  it('fails when no bundle path is given', () => {
    const result = run([]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('Usage:');
  });
});
