/* eslint-disable import-x/no-commonjs */

const baseConfig = require('./babel.config');

// `transform-inline-environment-variables` is configured in the base config as
// an array (`[name, options]`) so it can exclude `JEST_WORKER_ID`. Match on the
// plugin name for both string and `[name, options]` forms — otherwise the global
// inliner survives here and bakes env vars into every file at transform time,
// defeating the per-file `exclude` list below (e.g. app/util/environment.ts).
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
];

const isEagerImport = (specifier) =>
  eagerPackages.some(
    (name) => specifier === name || specifier.startsWith(`${name}/`),
  );

// Directories that must be imported eagerly from any test file.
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
];

// True when `value` contains `path` as a whole path segment: at the start,
// the end, or between `/` separators.
const hasPathSegment = (value, path) =>
  value === path ||
  value.startsWith(`${path}/`) ||
  value.endsWith(`/${path}`) ||
  value.includes(`/${path}/`);

// Modules with import-time state that `jest.isolateModules` harnesses must
// reset per test (e.g. the Trigger API config cache in
// `@metamask/notification-services-controller`). Lazy getters defer these
// requires to first access — after the isolation window has closed — so the
// whole chain that defines the state must evaluate eagerly, inside the
// window. Matched as substrings of the import specifier.
const eagerModuleNames = ['api-notifications', 'notification-config-cache'];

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

const isExpoPreset = (preset) =>
  (Array.isArray(preset) ? preset[0] : preset) === 'babel-preset-expo';

const expoOptions = (() => {
  const entry = baseConfig.presets.find(isExpoPreset);
  return Array.isArray(entry) ? entry[1] : {};
})();

const newPresets = baseConfig.presets.map((preset) =>
  isExpoPreset(preset)
    ? ['babel-preset-expo', { ...expoOptions, lazyImports }]
    : preset,
);

const newPlugins = baseConfig.plugins.filter((plugin) => {
  const name = Array.isArray(plugin) ? plugin[0] : plugin;
  return name !== 'transform-inline-environment-variables';
});

// Files under these paths keep eager imports. `containsPath` matches a
// path followed by a `/` directory boundary or the `.` of a file extension.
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

// `.ts`/`.tsx` files directly under `app/core/` with these names keep eager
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

const eagerTestDirectories = ['tests/component-view', 'tests/integration'];

const containsPath = (filename, path) =>
  filename.includes(`/${path}/`) || filename.includes(`/${path}.`);

const hasEagerAppCoreFile = (filename) =>
  eagerAppCoreFiles.some((name) =>
    ['.ts', '.tsx'].some((extension) =>
      filename.endsWith(`/app/core/${name}${extension}`),
    ),
  );

const keepsEagerImports = (filename) =>
  eagerOverridePaths.some((path) => containsPath(filename, path)) ||
  hasEagerAppCoreFile(filename) ||
  eagerTestDirectories.some((directory) => filename.includes(`/${directory}/`));

const isTestFile = (filename) =>
  /\.(test|spec)\.[jt]sx?$/.test(filename) ||
  filename.includes('app/util/test/') ||
  filename.includes('app/util/deviceCapability/');

const newOverrides = [
  ...baseConfig.overrides.map((override) => {
    if (
      !override.test(
        '/app/components/UI/Perps/Lighter/LighterSignerWebView.tsx',
      )
    ) {
      return override;
    }
    // Keep the 10 MB native signer asset out of each Jest VM and its coverage
    // data. Jest maps the import to a stub; HTML behavior has separate tests.
    return {
      ...override,
      plugins: override.plugins.filter((plugin) => {
        const name = Array.isArray(plugin) ? plugin[0] : plugin;
        return name !== 'babel-plugin-inline-import';
      }),
    };
  }),
  // Don't transform environment variables for files that depend on them.
  {
    exclude: [
      // The CV platform helper reads TEST_OS at module scope to scope tests to
      // iOS/Android. If the inliner bakes it, jest's transform cache freezes
      // whichever value was set during the first transform after a cache
      // wipe, and later runs silently execute the wrong platform's tests no
      // matter what TEST_OS they export.
      'tests/component-view/platform.ts',
      'app/components/UI/Collectibles/providers/pack-partner/constants/environment.ts',
      'app/components/UI/Collectibles/providers/pack-partner/constants/environment.test.ts',
      'app/components/UI/Earn/selectors/featureFlags/index.ts',
      'app/components/UI/Money/selectors/featureFlags.ts',
      'app/components/UI/Money/selectors/featureFlags.test.ts',
      'app/lib/Money/feature-flags.ts',
      'app/lib/Money/feature-flags.test.ts',
      // Money MPC keyring stub: the build gate and static address are read at
      // runtime so tests can flip them per-case.
      'app/constants/featureFlags.ts',
      'app/constants/featureFlags.test.ts',
      'app/core/MpcMoneyKeyring/MpcMoneyKeyring.ts',
      'app/core/MpcMoneyKeyring/MpcMoneyKeyring.test.ts',
      'app/core/MpcMoneyKeyring/mpc-money-keyring-builder.test.ts',
      'app/core/MpcMoneyKeyring/mpc-money-keyring-builder.ts',
      'app/core/MpcMoneyKeyring/mpc-money-keyring-builder.real.test.ts',
      'app/core/Engine/wallet-init/keyrings.test.ts',
      'app/components/UI/Perps/selectors/featureFlags/index.ts',
      'app/components/UI/Perps/utils/lighterFeatureFlags.ts',
      'app/components/UI/Perps/Views/PerpsSelectProviderView/PerpsSelectProviderView.view.test.tsx',
      'tests/component-view/helpers/perpsViewTestHelpers.ts',
      'tests/component-view/presets/perpsTwoExchangePresets.test.ts',
      'app/core/Engine/controllers/network-controller/utils.ts',
      'app/core/Engine/controllers/network-controller/utils.test.ts',
      'app/util/test/utils.js',
      'app/core/Engine/controllers/gator-permissions-controller/gator-permissions-controller-init.ts',
      'app/core/Engine/controllers/gator-permissions-controller/gator-permissions-controller-init.test.ts',
      'app/core/Engine/controllers/remote-feature-flag-controller/utils.ts',
      'app/core/Engine/controllers/remote-feature-flag-controller/utils.test.ts',
      'app/components/UI/Ramp/utils/getSdkEnvironment.ts',
      'app/components/UI/Ramp/utils/getSdkEnvironment.test.ts',
      'app/components/UI/Ramp/utils/getRampCallbackBaseUrl.ts',
      'app/components/UI/Ramp/utils/getRampCallbackBaseUrl.test.ts',
      'app/components/UI/Ramp/Aggregator/sdk/getSdkEnvironment.ts',
      'app/components/UI/Ramp/Aggregator/sdk/getSdkEnvironment.test.ts',
      'app/core/Engine/controllers/ramps-controller/ramps-service-init.ts',
      'app/core/Engine/controllers/ramps-controller/ramps-service-init.test.ts',
      'app/core/Engine/controllers/kyc/kyc-service-init.ts',
      'app/core/Engine/controllers/kyc/kyc-service-init.test.ts',
      'app/core/Engine/controllers/ramps-controller/transak-service-init.ts',
      'app/core/Engine/controllers/ramps-controller/transak-service-init.test.ts',
      'app/core/Engine/controllers/ramps-controller/ramps-controller-init.ts',
      'app/core/Engine/controllers/ramps-controller/ramps-controller-init.test.ts',
      'app/core/Engine/controllers/authenticated-user-storage-service-init.ts',
      'app/core/Engine/controllers/authenticated-user-storage-service-init.test.ts',
      'app/components/UI/Ramp/hooks/useRampTokens.ts',
      'app/components/UI/Ramp/hooks/useRampTokens.test.ts',
      'app/components/Views/confirmations/hooks/pay/useTransactionPayWithdraw.ts',
      'app/components/Views/confirmations/hooks/pay/useTransactionPayWithdraw.test.ts',
      'app/selectors/featureFlagController/moneyAccount/index.ts',
      'app/selectors/featureFlagController/moneyAccount/index.test.ts',
      'app/selectors/featureFlagController/card/index.ts',
      'app/selectors/featureFlagController/card/index.test.ts',
      'app/selectors/featureFlagController/card/read.ts',
      'app/selectors/featureFlagController/card/read.test.ts',
      'app/selectors/featureFlagController/legacyIosGoogleConfig/index.ts',
      'app/selectors/featureFlagController/legacyIosGoogleConfig/index.test.ts',
      'app/selectors/featureFlagController/googleLoginIosUnsupportedBlocking/index.ts',
      'app/selectors/featureFlagController/googleLoginIosUnsupportedBlocking/index.test.ts',
      'app/selectors/featureFlagController/confirmations/index.ts',
      'app/selectors/featureFlagController/confirmations/index.test.ts',
      'app/selectors/featureFlagController/seedlessTelegramLogin/index.ts',
      'app/selectors/featureFlagController/seedlessTelegramLogin/index.test.ts',
      'app/hooks/useProSubscriptionEnabled.ts',
      'app/hooks/useProSubscriptionEnabled.test.ts',
      'app/util/environment.ts',
      'app/util/environment.test.ts',
      'app/core/OAuthService/OAuthLoginHandlers/oauthBuildType.ts',
      'app/core/OAuthService/OAuthLoginHandlers/oauthBuildType.test.ts',
      'app/util/sentry/utils.ts',
      'app/util/sentry/utils.test.ts',
      'app/constants/bridge.ts',
      // LLM workflow session manager reads process.env at runtime (e.g. MM_METRO_PORT)
      'tests/llm-workflow/metamask-provider.ts',
      // iOS Hermes liveness probe reads HERMES_CDP_ORIGIN at runtime
      'tests/llm-workflow/ios/hermes-health.ts',
      'app/core/apiEnv.ts',
      'app/core/Engine/controllers/sentinel-api-service-init.test.ts',
      'app/core/coreBackendApiUrls.ts',
      'app/core/coreBackendApiUrls.test.ts',
      'app/core/Engine/controllers/rewards-controller/utils/rewards-api-url.ts',
      'app/core/Engine/controllers/rewards-controller/utils/rewards-api-url.test.ts',
      // The Hyperliquid builder address must stay runtime-readable so tests
      // can exercise the env override the Perps client and Rewards share.
      'app/core/Engine/controllers/rewards-controller/utils/hyperliquid-builder-address.ts',
      'app/core/Engine/controllers/rewards-controller/utils/hyperliquid-builder-address.test.ts',
      'app/core/Engine/controllers/rewards-money-controller/utils/rewards-money-api-url.ts',
      'app/core/Engine/controllers/rewards-money-controller/utils/rewards-money-api-url.test.ts',
      'app/components/UI/Card/util/mapBaanxApiUrl.ts',
      'app/components/UI/Card/util/mapBaanxApiUrl.test.ts',
      'app/components/UI/Card/util/mapCardApiUrl.ts',
      'app/components/UI/Card/util/mapCardApiUrl.test.ts',
      'app/core/Engine/controllers/card-controller/services/baanx-config.ts',
      'app/core/Engine/controllers/card-controller/services/baanx-config.test.ts',
      'app/components/UI/Perps/adapters/mobileInfrastructure.ts',
      'app/components/UI/Perps/adapters/mobileInfrastructure.test.ts',
      'app/components/UI/Predict/providers/polymarket/protocol/definitions.ts',
      'app/components/UI/Predict/providers/polymarket/protocol/definitions.test.ts',
      'app/components/UI/Predict/controllers/PredictController.ts',
      'app/components/UI/Predict/controllers/PredictController.test.ts',
      'app/store/migrations/**',
      'app/util/networks/customNetworks.tsx',
      'tests/framework/playwrightLogger.ts',
      'tests/framework/PlaywrightUtilities.ts',
      'tests/framework/fixtures/FixtureHelper.ts',
      'tests/framework/fixtures/playwright/sessionReuse.ts',
      'tests/framework/fixtures/playwright/sessionReuse.test.ts',
      'tests/performance/helpers/appProfiling.ts',
      'tests/performance/helpers/appProfiling.test.ts',
      'tests/framework/services/providers/emulator/reinstallLocalBuildFromPath.ts',
      'tests/framework/services/appium/ScreenRecording.ts',
      'tests/framework/services/appium/AppiumServer.ts',
      '.yarn/plugins/plugin-tooling-insight.test.ts',
    ],
    plugins: ['transform-inline-environment-variables'],
  },
  {
    test: keepsEagerImports,
    presets: [['babel-preset-expo', { ...expoOptions, lazyImports: false }]],
  },
  {
    test: isTestFile,
    presets: [['babel-preset-expo', { ...expoOptions, lazyImports: false }]],
  },
];

module.exports = {
  ...baseConfig,
  presets: newPresets,
  plugins: newPlugins,
  overrides: newOverrides,
};
