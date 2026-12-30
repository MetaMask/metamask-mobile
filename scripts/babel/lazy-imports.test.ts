// Guards the eager-import policy in babel.config.tests.js; Babel hands it
// backslash paths on Windows, so the file predicates must normalize them first.
// eslint-disable-next-line @typescript-eslint/no-require-imports, import-x/no-commonjs
const lazyImportsModule = require('./lazy-imports');

type ImportPredicate = (specifier: string) => boolean;
type FilePredicate = (filename: string | undefined) => boolean;

const lazyImports: ImportPredicate = lazyImportsModule.lazyImports;
const keepsEagerImports: FilePredicate = lazyImportsModule.keepsEagerImports;
const isTestFile: FilePredicate = lazyImportsModule.isTestFile;

describe('lazyImports', () => {
  it.each([
    '../../app/util/test/testSetup',
    '../../core/Engine/Engine',
    '../../locales/i18n',
  ])('keeps the eager path segment in %s eager', (specifier) => {
    expect(lazyImports(specifier)).toBe(false);
  });

  it.each([
    '@metamask/notification-services-controller/api-notifications',
    'notification-config-cache',
  ])('keeps the isolateModules-sensitive %s eager', (specifier) => {
    expect(lazyImports(specifier)).toBe(false);
  });

  it.each([
    '../../components/UI/TokenDetails',
    '@metamask/assets-controllers',
    '@testing-library/react-native',
    '../../__mocks__/react-native-vision-camera',
  ])('defers %s', (specifier) => {
    expect(lazyImports(specifier)).toBe(true);
  });
});

describe('keepsEagerImports', () => {
  it.each([
    '/repo/app/components/UI/Ramp/Aggregator/hooks/useRampTokens.ts',
    '/repo/app/core/RPCMethods/networkChecker.util.ts',
    '/repo/app/util/deviceCapability/tiers.ts',
    '/repo/tests/component-view/wallets.tsx',
    '/repo/tests/integration/onboarding.test.ts',
  ])('keeps %s eager', (filename) => {
    expect(keepsEagerImports(filename)).toBe(true);
  });

  it.each([
    '/repo/app/core/pinTslibHelpers.ts',
    '/repo/app/core/pinTslibHelpers.test.ts',
    '/repo/app/components/UI/TokenDetails/TokenDetails.tsx',
    '/repo/app/components/Nav/App/App.tsx',
    '/repo/app/components/Nav/App/index.tsx',
    '/repo/app/components/UI/QRHardware/AnimatedQRScanner.tsx',
    '/repo/app/util/support/betaSupportUrl.ts',
  ])('keeps %s lazily transformed', (filename) => {
    expect(keepsEagerImports(filename)).toBe(false);
  });

  it.each([
    'C:\\repo\\app\\components\\UI\\Ramp\\Aggregator\\hooks\\useRampTokens.ts',
    'C:\\repo\\app\\core\\RPCMethods\\networkChecker.util.ts',
    'C:\\repo\\app\\util\\deviceCapability\\tiers.ts',
    'C:\\repo\\tests\\component-view\\wallets.tsx',
    'C:\\repo\\tests\\integration\\onboarding.test.ts',
  ])('keeps %s eager on Windows paths', (filename) => {
    expect(keepsEagerImports(filename)).toBe(true);
  });

  it.each([
    'C:\\repo\\app\\components\\Nav\\App\\App.tsx',
    'C:\\repo\\app\\components\\UI\\QRHardware\\AnimatedQRScanner.tsx',
    'C:\\repo\\app\\util\\support\\betaSupportUrl.ts',
  ])('keeps %s lazily transformed on Windows paths', (filename) => {
    expect(keepsEagerImports(filename)).toBe(false);
  });

  it('keeps nothing eager when the filename is missing', () => {
    expect(keepsEagerImports(undefined)).toBe(false);
  });
});

describe('isTestFile', () => {
  it.each([
    '/repo/app/core/pinTslibHelpers.test.ts',
    '/repo/app/components/UI/TokenDetails.spec.tsx',
    '/repo/app/util/test/testSetup.js',
  ])('treats %s as a test source', (filename) => {
    expect(isTestFile(filename)).toBe(true);
  });

  it.each([
    '/repo/app/core/pinTslibHelpers.ts',
    '/repo/app/util/deviceCapability/tiers.ts',
    '/repo/scripts/babel/lazy-imports.js',
  ])('treats %s as an app source', (filename) => {
    expect(isTestFile(filename)).toBe(false);
  });

  it.each([
    'C:\\repo\\app\\core\\pinTslibHelpers.test.ts',
    'C:\\repo\\app\\util\\test\\testSetup.js',
  ])('treats %s as a test source on Windows paths', (filename) => {
    expect(isTestFile(filename)).toBe(true);
  });

  it.each([
    'C:\\repo\\app\\util\\deviceCapability\\tiers.ts',
    'C:\\repo\\app\\core\\pinTslibHelpers.ts',
  ])('treats %s as an app source on Windows paths', (filename) => {
    expect(isTestFile(filename)).toBe(false);
  });

  it('treats a missing filename as an app source', () => {
    expect(isTestFile(undefined)).toBe(false);
  });
});
