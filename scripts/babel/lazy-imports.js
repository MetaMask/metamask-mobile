// Eager-import policy for `babel.config.tests.js`: the lists and predicates
// deciding which imports `babel-preset-expo`'s `lazyImports` may defer when
// transforming test files, and which files keep eager imports entirely.

/* eslint-disable import-x/no-commonjs */

// Packages that must resolve at import time from any file the preset
// transforms: React Native primitives, polyfills, and packages whose module
// scope installs globals or patches other modules read at import time.
const eagerPackages = [
  'react',
  'react-native',
  'react-native-reanimated',
  'react-native-worklets',
  'react-native-gesture-handler',
  'react-native-get-random-values',
  'react-native-url-polyfill',
  '@ethersproject/shims',
  'reflect-metadata',
  'i18n-js',
  '@metamask/native-utils',
  '@keystonehq/ur-decoder',
  '@metamask/multichain-api-middleware',
];

// Directory path segments that must be imported eagerly from any test file:
// the test harness itself, its mocks, and the app-wide singletons
// (Engine, store, i18n) whose import-time wiring tests rely on.
const eagerPathSegments = [
  'app/util/test',
  'util/test',
  'tests/component-view',
  'component-view',
  '__mocks__',
  'locales/i18n',
  'core/Engine',
  'store',
  'deviceCapability',
  'networkTierSnapshot',
  'latencyStore',
  // `jest.isolateModules` harnesses (UIStartup, marketing-consent) capture
  // these modules inside the window; a lazy getter defers the same require
  // past the window and binds a second, stale instance.
  'util/trace',
  'util/analytics',
];

// Import-specifier substrings for modules with import-time state that
// `jest.isolateModules` harnesses must reset per test (e.g. the Trigger API
// config cache in `@metamask/notification-services-controller`). Lazy getters
// defer these requires to first access — after the isolation window has
// closed — so the whole chain that defines the state must evaluate eagerly,
// inside the window.
const eagerModuleNames = ['api-notifications', 'notification-config-cache'];

// File paths that keep eager imports even though the importing file is
// lazily transformed.
const eagerOverridePaths = [
  'app/components/Nav/App/App',
  'app/components/Nav/App/ControllerEventToastBridge',
  'app/components/Nav/App/index',
  'app/components/Nav/Main',
  'app/components/UI/Predict',
  'app/components/UI/QRHardware',
  'app/core/Multichain',
  'app/components/UI/Rewards/utils',
  'app/core/SDKConnect',
  'app/core/WalletConnect',
  'app/util/support',
  'app/util/Logger',
  'app/components/UI/NetworkModal',
  'app/components/UI/Ramp/Aggregator/hooks',
  'app/lib/ppom/ppom-util',
  'app/selectors/featureFlagController',
];

// `.ts`/`.tsx` basenames of files directly under `app/core/` that keep eager
// imports.
const eagerAppCoreFiles = [
  'AppStateEventListener',
  'redux',
  'AppConstants',
  'processAttribution',
  'DeeplinkManager',
  'Analytics',
  'RPCMethods/networkChecker',
  'RPCMethods/networkChecker.util',
];

// Test trees whose files keep eager imports.
const eagerTestDirectories = ['tests/component-view', 'tests/integration'];

const isEagerImport = (specifier) =>
  eagerPackages.some(
    (name) => specifier === name || specifier.startsWith(`${name}/`),
  );

// True when `value` contains `path` as a whole path segment: at the start,
// at the end, or between `/` separators.
const hasPathSegment = (value, path) =>
  value === path ||
  value.startsWith(`${path}/`) ||
  value.endsWith(`/${path}`) ||
  value.includes(`/${path}/`);

// True when `filename` contains `path` as a whole path: a directory
// (`/path/`) or a file (`/path.`) below the repo root.
const containsPath = (filename, path) =>
  filename.includes(`/${path}/`) || filename.includes(`/${path}.`);

const hasEagerAppCoreFile = (filename) =>
  eagerAppCoreFiles.some((name) =>
    ['.ts', '.tsx'].some((extension) =>
      filename.endsWith(`/app/core/${name}${extension}`),
    ),
  );

/**
 * The `lazyImports` predicate for `babel-preset-expo`: keeps the packages,
 * harness directories, and isolateModules-sensitive modules listed above
 * eager, and defers every other import in a transformed file to first access.
 *
 * @param {string} specifier - Import specifier being transformed.
 * @returns {boolean} True when the import may become a lazy getter.
 */
const lazyImports = (specifier) => {
  const lowerCaseSpecifier = specifier.toLowerCase();
  return !(
    isEagerImport(specifier) ||
    specifier.includes('@testing-library/') ||
    lowerCaseSpecifier.includes('polyfill') ||
    lowerCaseSpecifier.includes('shim') ||
    eagerPathSegments.some((path) => hasPathSegment(specifier, path)) ||
    eagerModuleNames.some((name) => specifier.includes(name))
  );
};

/**
 * True for files that keep eager imports entirely: the integration-point
 * paths listed above, the eager `app/core/` files, and the test trees.
 *
 * @param {string} filename - Absolute path of the file being transformed.
 * @returns {boolean} True when `babel-preset-expo` must run without
 * `lazyImports` for this file.
 */
const keepsEagerImports = (filename) =>
  eagerOverridePaths.some((path) => containsPath(filename, path)) ||
  hasEagerAppCoreFile(filename) ||
  eagerTestDirectories.some((directory) => filename.includes(`/${directory}/`));

/**
 * True for files Jest treats as test sources: `*.test.*`/`*.spec.*` files,
 * the test harness, and the device-capability snapshots.
 *
 * @param {string} filename - Absolute path of the file being transformed.
 * @returns {boolean} True when this file is a test source.
 */
const isTestFile = (filename) =>
  /\.(test|spec)\.[jt]sx?$/.test(filename) ||
  filename.includes('app/util/test/') ||
  filename.includes('app/util/deviceCapability/');

/**
 * Returns the options object of the `babel-preset-expo` entry in `presets`,
 * for reuse when re-declaring the preset with `lazyImports` added or removed.
 *
 * @param {Array<string | [string, Record<string, unknown>]>} presets - Preset
 *   list from `babel.config.js`.
 * @returns {Record<string, unknown>} The expo preset's options, or `{}` when
 *   its entry is a bare string or absent.
 */
const getExpoPresetOptions = (presets) => {
  const entry = presets.find(
    (preset) => (Array.isArray(preset) ? preset[0] : preset) === 'babel-preset-expo',
  );
  return Array.isArray(entry) ? entry[1] : {};
};

module.exports = {
  getExpoPresetOptions,
  isTestFile,
  keepsEagerImports,
  lazyImports,
};
