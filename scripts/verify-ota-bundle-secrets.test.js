/* global Buffer */
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  REQUIRED_BUNDLE_SECRETS,
  findBundleSecretProblems,
  resolveBundlePath,
} = require('./verify-ota-bundle-secrets');

const INFURA_ID = '9f3c2a1b8d7e4f60a1b2c3d4e5f60718';
const SENTRY_DSN = 'https://abc123def@o12345.ingest.sentry.io/678';

const bundleWith = (...strings) =>
  Buffer.concat([
    Buffer.from('\u0000hermes-header\u0000'),
    ...strings.map((s) => Buffer.from(`${s}\u0000`)),
  ]);

describe('findBundleSecretProblems', () => {
  it('returns no problems when every secret is set and inlined', () => {
    const env = { MM_INFURA_PROJECT_ID: INFURA_ID, MM_SENTRY_DSN: SENTRY_DSN };

    const problems = findBundleSecretProblems({
      names: ['MM_INFURA_PROJECT_ID', 'MM_SENTRY_DSN'],
      env,
      bundle: bundleWith(`https://mainnet.infura.io/v3/${INFURA_ID}`, SENTRY_DSN),
    });

    expect(problems).toEqual([]);
  });

  it('finds values Hermes stored as UTF-16LE', () => {
    const value = 'clé-non-ascii-123';

    const problems = findBundleSecretProblems({
      names: ['X'],
      env: { X: value },
      bundle: Buffer.concat([Buffer.from('header'), Buffer.from(value, 'utf16le')]),
    });

    expect(problems).toEqual([]);
  });

  it('reports a secret that is set but missing from the bundle', () => {
    const problems = findBundleSecretProblems({
      names: ['MM_INFURA_PROJECT_ID'],
      env: { MM_INFURA_PROJECT_ID: INFURA_ID },
      bundle: bundleWith('undefined', 'https://mainnet.infura.io/v3/'),
    });

    expect(problems).toEqual([
      'MM_INFURA_PROJECT_ID: value is set in the environment but missing from the bundle',
    ]);
  });

  it.each([
    ['undefined', undefined],
    ['empty', ''],
  ])('reports a secret that is %s in the environment', (_label, value) => {
    const problems = findBundleSecretProblems({
      names: ['MM_SENTRY_DSN'],
      env: { MM_SENTRY_DSN: value },
      bundle: bundleWith(SENTRY_DSN),
    });

    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^MM_SENTRY_DSN: /u);
  });

  it('never includes a secret value in its messages', () => {
    const env = { A: INFURA_ID, B: `${SENTRY_DSN}\n` };

    const problems = findBundleSecretProblems({
      names: ['A', 'B'],
      env,
      bundle: bundleWith('nothing useful'),
    });

    expect(problems).toHaveLength(2);
    for (const problem of problems) {
      expect(problem).not.toContain(INFURA_ID);
      expect(problem).not.toContain(SENTRY_DSN);
    }
  });

  it('checks the secrets that Engine and error reporting depend on', () => {
    expect(REQUIRED_BUNDLE_SECRETS).toEqual(
      expect.arrayContaining(['MM_INFURA_PROJECT_ID', 'MM_SENTRY_DSN']),
    );
  });
});

describe('resolveBundlePath', () => {
  let distDir;

  beforeEach(() => {
    distDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ota-dist-'));
  });

  afterEach(() => {
    fs.rmSync(distDir, { recursive: true, force: true });
  });

  it('returns the platform bundle listed in metadata.json', () => {
    const bundle = '_expo/static/js/ios/index-abc.hbc';
    fs.writeFileSync(
      path.join(distDir, 'metadata.json'),
      JSON.stringify({ fileMetadata: { ios: { bundle } } }),
    );

    expect(resolveBundlePath(distDir, 'ios')).toBe(path.join(distDir, bundle));
  });

  it('throws when the platform has no bundle in metadata.json', () => {
    fs.writeFileSync(
      path.join(distDir, 'metadata.json'),
      JSON.stringify({ fileMetadata: { ios: { bundle: 'ios.hbc' } } }),
    );

    expect(() => resolveBundlePath(distDir, 'android')).toThrow(
      'no android bundle listed',
    );
  });
});
