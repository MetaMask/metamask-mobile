process.env.TZ = 'America/Toronto';

// Unit tests need a test-like environment before Babel transforms app modules.
process.env.METAMASK_ENVIRONMENT ??= 'test';

process.env.MM_INFURA_PROJECT_ID = 'fake-infura-project-id';

// Tests must never inherit the developer's private partner endpoints.
process.env.PACK_PARTNER_DEVNET_API_KEY = '';
for (const network of ['MAINNET', 'DEVNET']) {
  process.env[`MM_PACK_PARTNER_${network}_API_URL`] =
    'https://gacha.pack-partner.invalid/api';
  process.env[`MM_PACK_PARTNER_${network}_CARDS_API_URL`] =
    'https://api.pack-partner.invalid';
  process.env[`MM_PACK_PARTNER_${network}_WEBSITE_URL`] =
    'https://pack-partner.invalid';
}

process.env.SEGMENT_DELETE_API_SOURCE_ID = 'testSourceId';
process.env.SEGMENT_REGULATIONS_ENDPOINT = 'TestRegulationsEndpoint';

process.env.MM_FOX_CODE = 'EXAMPLE_FOX_CODE';

process.env.MM_SECURITY_ALERTS_API_ENABLED = 'true';
process.env.SECURITY_ALERTS_API_URL = 'https://example.com';
process.env.COMPLIANCE_API_URL = 'https://compliance.example.com';
process.env.KYC_API_URL = 'https://kyc-api.example.com';
process.env.IDOS_ENCLAVE_URL = 'https://enclave.example.com';
process.env.IDOS_RELAY_URL = 'https://relay.example.com';

process.env.LAUNCH_DARKLY_URL =
  'https://client-config.dev-api.cx.metamask.io/v1';

process.env.MM_SMART_ACCOUNT_UI_ENABLED = 'true';

process.env.ANDROID_APPLE_CLIENT_ID = 'AppleClientId';
process.env.ANDROID_GOOGLE_SERVER_CLIENT_ID = 'androidGoogleWebClientId';

process.env.IOS_GOOGLE_CLIENT_ID = 'iosGoogleClientId';
process.env.IOS_GOOGLE_REDIRECT_URI = 'iosGoogleRedirectUri';

process.env.MM_CARD_BAANX_API_CLIENT_KEY = 'test-api-key';

// When running Reassure perf tests we want to avoid Jest coverage to reduce memory usage
const isReassureRun = process.env.REASSURE === 'true';

const DEPENDENCIES_TO_TRANSPILE = [
  '@ethereumjs',
  '@lodev09/react-native-true-sheet',
  '@metamask/mfa-recovery-controller',
  '@react-native',
  'react-native',
  'redux-persist-filesystem',
  '@react-navigation',
  '@react-native-community',
  '@react-native-masked-view',
  'react-navigation',
  'react-navigation-redux-helpers',
  '@sentry',
  'd3-color',
  'd3-shape',
  'd3-path',
  'd3-scale',
  'd3-array',
  'd3-time',
  'd3-format',
  'd3-interpolate',
  'd3-selection',
  'd3-axis',
  'd3-transition',
  'internmap',
  'lodash-es',
  'nanoid',
  // nock 15.x is ESM-only ("type": "module"), and so are its @mswjs/interceptors
  // runtime dependencies; Jest must transpile all of them for require().
  'nock',
  '@mswjs/interceptors',
  '@open-draft/until',
  'rettime',
  // mockttp 4.x depends on ESM-only milliparsec and get-port 7 (installed nested under mockttp).
  'milliparsec',
  'mockttp/node_modules/get-port',
  'get-port',
  'react-native-wagmi-charts',
  'react-native-nitro-modules',
  '@notifee',
  'expo-file-system',
  'expo-modules-core',
  'expo(nent)?',
  '@expo(nent)?/.*',
  '@noble/.*',
  // 10.x nests ESM-only @noble/hashes under @metamask/transaction-controller.
  '@ethereumjs/util',
  // keyring-sdk 5.x pulls @ethereumjs/common and @ethereumjs/tx, which nest
  // ESM-only @noble/* sources.
  '@ethereumjs/common',
  '@ethereumjs/tx',
  '@nktkas/hyperliquid',
  '@metamask/abi-utils',
  '@metamask/account-tree-controller',
  '@metamask/approval-controller',
  '@metamask/assets-controller',
  '@metamask/assets-controllers',
  '@metamask/authenticated-user-storage',
  '@metamask/base-controller',
  '@metamask/base-data-service',
  // ESM-only; split out of @metamask/utils 12.0.1.
  '@metamask/byte-utils',
  '@metamask/error-utils',
  '@metamask/node-utils',
  '@metamask/type-utils',
  '@metamask/address-book-controller',
  // 3.x ships ESM-only under dist/*.js (2.x used a CJS build).
  '@metamask/analytics-controller',
  '@metamask/bridge-controller',
  '@metamask/bridge-status-controller',
  '@metamask/chain-agnostic-permission',
  '@metamask/client-controller',
  '@metamask/chomp-api-service',
  '@metamask/client-utils',
  '@metamask/claims-controller',
  '@metamask/config-registry-controller',
  // ESM-only; pulled in via network-controller → subscription-controller.
  '@metamask/connectivity-controller',
  '@metamask/controller-utils',
  '@metamask/core-backend',
  '@metamask/cryptography',
  '@metamask/money-account-mfa-whitelist',
  '@metamask/eth-block-tracker',
  '@metamask/eth-json-rpc-middleware',
  '@metamask/eth-json-rpc-provider',
  '@metamask/eth-sig-util',
  '@metamask/delegation-controller',
  '@metamask/delegation-core',
  '@metamask/delegation-deployments',
  // 4.x ships ESM-only under dist/*.js.
  '@metamask/eip-5792-middleware',
  // ESM-only; the Money MPC keyring V2 adapter.
  '@metamask/eth-money-mpc-keyring',
  // 5.x nests ESM-only @noble/curves and keyring-sdk 5.x.
  '@metamask/eth-money-keyring',
  '@metamask/keyring-sdk',
  '@metamask/gas-fee-controller',
  // 2.x ships ESM-only under dist/*.js.
  '@metamask/geolocation-controller',
  // 6.x ships ESM-only under dist/*.js.
  '@metamask/gator-permissions-controller',
  '@metamask/keyring-controller',
  '@metamask/key-tree',
  '@metamask/kyc-controller',
  '@metamask/logging-controller',
  '@metamask/money-account-balance-service',
  '@metamask/mfa-wallet-cl24',
  '@metamask/mfa-wallet-dkls23',
  '@metamask/mfa-wallet-interface',
  '@metamask/mfa-wallet-network',
  '@metamask/mpc-interface',
  // 5.x ships ESM-only under dist/*.js (3.x used a CJS build).
  '@metamask/money-account-upgrade-controller',
  '@metamask/money-account-lifecycle-controller',
  // 2.x ships ESM-only under dist/*.js (1.x used a CJS build).
  '@metamask/money-account-controller',
  '@metamask/money-account-api-data-service',
  '@metamask/money-account-utils',
  '@metamask/multichain-account-service',
  '@metamask/multichain-network-controller',
  '@metamask/network-connection-banner-controller',
  '@metamask/network-controller',
  '@metamask/network-enablement-controller',
  '@metamask/notification-services-controller',
  '@metamask/phishing-controller',
  '@metamask/polling-controller',
  '@metamask/preferences-controller',
  '@metamask/profile-metrics-controller',
  '@metamask/profile-controller',
  '@metamask/profile-sync-controller',
  '@metamask/ramps-controller',
  // 7.x ships ESM-only under dist/*.js.
  '@metamask/remote-feature-flag-controller',
  '@metamask/sentinel-api-service',
  '@metamask/seedless-onboarding-controller',
  '@metamask/snap-account-service',
  '@metamask/shield-controller',
  // 3.x ships ESM-only under dist/*.js (2.x used dist/index.cjs).
  '@metamask/social-controllers',
  '@signinwithethereum',
  '@metamask/design-system-twrnc-preset',
  '@metamask/design-system-react-native',
  '@metamask/messenger',
  '@metamask/mfa-recovery-controller',
  '@metamask/native-utils',
  '@metamask/perps-controller',
  '@metamask/json-rpc-engine',
  '@metamask/permission-controller',
  '@metamask/selected-network-controller',
  '@metamask/superstruct',
  '@metamask/react-native-acm',
  '@metamask/react-native-actionsheet',
  '@metamask/react-native-button',
  '@metamask/signature-controller',
  '@metamask/smart-transactions-controller',
  '@metamask/storage-service',
  '@metamask/subscription-controller',
  '@metamask/transaction-controller',
  '@metamask/transaction-pay-controller',
  // ESM-only, and reached through `@metamask/kyc-controller`'s nested v12 copy,
  // which cannot hoist onto the CJS v11 the rest of the repo resolves.
  '@metamask/utils',
  // 2.1+ ships ESM-only under dist/*.js (2.0.x used a CJS build).
  '@shopify/flash-list',
  '@tommasini/react-native-scrollable-tab-view',
  '@veriff/react-native-sdk',
  '@sumsub/react-native-mobilesdk-module',
  '@braze/react-native-sdk',
  'uuid',
  '@metamask/wallet',
  // We don't use `@metamask/passkey-controller` in mobile, but it's part of the `@metamask/wallet` package.
  // We need to transpile it to avoid errors when running the tests.
  '@metamask/passkey-controller',
  '@metamask/accounts-controller',
  '@metamask/sample-controllers',
  '@metamask/multichain-api-middleware',
  '@open-rpc/.*',
  '@metamask/json-rpc-engine',
  '@metamask/json-rpc-middleware-stream',
  '@metamask/eip1193-permission-middleware',
  '@metamask/ai-controllers',
  '@metamask/app-metadata-controller',
  '@metamask/compliance-controller',
  '@metamask/earn-controller',
  '@metamask/multichain-transactions-controller',
  '@metamask/react-data-query',
];

const config = {
  // RN 0.85 removes the bundled 'react-native' Jest preset in favor of the
  // extracted '@react-native/jest-preset' package (functionally identical on
  // RN 0.83). Landed pre-upgrade so the RN 0.85 upgrade PR stays minimal.
  preset: '@react-native/jest-preset',
  setupFilesAfterEnv: ['<rootDir>/app/util/test/testSetup.js'],
  testEnvironment: 'jest-environment-node',
  transformIgnorePatterns: [
    `node_modules/(?!(${DEPENDENCIES_TO_TRANSPILE.join('|')}))`,
  ],
  transform: {
    '^.+\\.[jt]sx?$': ['babel-jest', { configFile: './babel.config.tests.js' }],
    '^.+\\.cjs$': ['babel-jest', { configFile: './babel.config.tests.js' }],
    '^.+\\.mjs$': ['babel-jest', { configFile: './babel.config.tests.js' }],
    '^.+\\.(png|jpg|jpeg|gif|webp|svg|mp4|riv|ttf|otf)$':
      '<rootDir>/app/util/test/assetFileTransformer.js',
  },
  snapshotSerializers: [],
  snapshotFormat: {
    // Prevent pretty-format from recursing infinitely into deeply nested
    // objects (e.g. Reanimated shared values with circular refs, React fiber
    // nodes). The default is Infinity which causes RangeError: Invalid string length.
    maxDepth: 15,
  },
  // Disable coverage collection for Reassure runs to avoid OOM
  collectCoverage: !isReassureRun && process.env.NODE_ENV !== 'production',
  collectCoverageFrom: !isReassureRun
    ? [
        '<rootDir>/app/**/*.{js,ts,tsx,jsx}',
        '!<rootDir>/app/**/*.test.{js,ts,tsx,jsx}',
        '!<rootDir>/app/**/*.spec.{js,ts,tsx,jsx}',
      ]
    : undefined,
  coveragePathIgnorePatterns: [
    '__mocks__/',
    '<rootDir>/app/util/test/',
    '<rootDir>/app/util/testUtils/',
    '<rootDir>/app/core/InpageBridgeWeb3.js',
    '<rootDir>/app/features/SampleFeature/e2e/',
    '<rootDir>/app/components/UI/MarketInsights/components/MarketInsightsEntryCard/MarketInsightsEntryCardOriginal.tsx',
    '<rootDir>/app/components/UI/MarketInsights/components/MarketInsightsEntryCard/AnimatedGradientBorder.tsx',
  ],
  testPathIgnorePatterns: [
    '.*/tests/(smoke|regression|performance)/.*\\.spec\\.(ts|tsx|js)$',
    '.*/e2e/.*\\.spec\\.(ts|js)$',
    '.*/e2e/pages/',
    '.*/e2e/selectors/',
    '.*\\.integration\\.test\\.(ts|tsx)$',
    '.*\\.view\\.test\\.(ts|tsx)$',
  ],
  coverageReporters: ['text-summary', 'lcov'],
  coverageDirectory: '<rootDir>/tests/coverage',
  maxWorkers: process.env.CI ? '50%' : '20%',
  // 4-vCPU GitHub-hosted runners push some tests past Jest's 5 s default.
  // Matches jest.config.view.js and jest.config.integration.js.
  testTimeout: process.env.CI ? 30000 : 5000,
  moduleNameMapper: {
    '\\.(svg)$': '<rootDir>/app/__mocks__/svgMock.js',
    '\\.(png)$': '<rootDir>/app/__mocks__/pngMock.js',
    '\\.(mp4)$': '<rootDir>/app/__mocks__/mp4Mock.js',
    '^react-native-video$': '<rootDir>/app/__mocks__/react-native-video.tsx',
    '\\webview/index.html': '<rootDir>/app/__mocks__/htmlMock.ts',
    'wasm-wrapper\\.standalone\\.html$':
      '<rootDir>/app/__mocks__/lighterSignerHtml.ts',
    '^@expo/vector-icons@expo/vector-icons$': 'react-native-vector-icons',
    '^@expo/vector-icons/(.*)': 'react-native-vector-icons/$1',
    '^@metamask/native-utils$':
      '<rootDir>/app/__mocks__/@metamask/native-utils.js',
    // 17.x ships ESM-only under dist/*.js (16.x used dist/*.cjs).
    '^@metamask/perps-controller$':
      '<rootDir>/node_modules/@metamask/perps-controller/dist/index.js',
    '^@metamask/perps-controller/(constants|types|utils)$':
      '<rootDir>/node_modules/@metamask/perps-controller/dist/$1/index.js',
    '^@metamask/perps-controller/(constants|types|utils)/(.*)$':
      '<rootDir>/node_modules/@metamask/perps-controller/dist/$1/$2.js',
    '^@metamask/perps-controller/(.*)$':
      '<rootDir>/node_modules/@metamask/perps-controller/dist/$1.js',
    '^@nktkas/hyperliquid(/.*)?$': '<rootDir>/app/__mocks__/hyperliquidMock.js',
    // @metamask/perps-controller@9.1.0+ ships a broken CJS build whose
    // bundler baked in a CI-only absolute path (a file:// URL left over from
    // its CI build environment) instead of the `@nktkas/hyperliquid`
    // specifier (the ESM build is unaffected). Map it to the same mock used
    // for the npm package above so jest.requireActual can load
    // @metamask/perps-controller without crashing, until upstream publishes a fix.
    '^file:///home/runner/work/hyperliquid/hyperliquid/src/mod\\.ts$':
      '<rootDir>/app/__mocks__/hyperliquidMock.js',
    '^expo-auth-session(/.*)?$': '<rootDir>/app/__mocks__/expo-auth-session.js',
    '^expo-apple-authentication(/.*)?$':
      '<rootDir>/app/__mocks__/expo-apple-authentication.js',
    '^expo-haptics(/.*)?$': '<rootDir>/app/__mocks__/expo-haptics.js',
    '^expo-glass-effect$': '<rootDir>/app/__mocks__/expo-glass-effect.tsx',
    '^expo-local-authentication(/.*)?$':
      '<rootDir>/app/__mocks__/expo-local-authentication.ts',
    '^expo-screen-orientation(/.*)?$':
      '<rootDir>/app/__mocks__/expo-screen-orientation.js',
    '^expo-image$': '<rootDir>/app/__mocks__/expo-image.js',
    '^expo$': '<rootDir>/app/__mocks__/expo.ts',
    '^expo-updates(/.*)?$': '<rootDir>/app/__mocks__/expo-updates.ts',
    '^@metamask/design-system-react-native/spinner$':
      '<rootDir>/app/__mocks__/spinnerMock.js',
    '^@metamask/design-system-react-native/dist/components/temp-components/Spinner/index.cjs$':
      '<rootDir>/app/__mocks__/spinnerMock.js',
    '^@rive-app/react-native$':
      '<rootDir>/app/__mocks__/rive-app-react-native.tsx',
    '^react-native-qrcode-svg$':
      '<rootDir>/app/__mocks__/react-native-qrcode-svg.js',
    '^react-native-laminar$':
      '<rootDir>/app/__mocks__/react-native-laminar.tsx',
    '^@lodev09/react-native-true-sheet$':
      '@lodev09/react-native-true-sheet/mock',
  },
  cache: true,
  testSequencer: '<rootDir>/scripts/jest/duration-sequencer.mjs',
  ...(process.env.JEST_CACHE_DIRECTORY && {
    cacheDirectory: process.env.JEST_CACHE_DIRECTORY,
  }),
};

// eslint-disable-next-line import-x/no-commonjs
module.exports = config;
