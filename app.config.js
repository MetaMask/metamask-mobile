const { RUNTIME_VERSION, PROJECT_ID, UPDATE_URL } = require('./ota.config.js');

// Use METAMASK_ENVIRONMENT to select OTA certs:
// - "production" and "rc" use their own certificates
// - all other environments (exp, dev, test, e2e, beta, etc.) fall back to "exp"
const OTA_ENV_MAP = {
  production: 'production',
  rc: 'rc',
};

const OTA_ENV = OTA_ENV_MAP[process.env.METAMASK_ENVIRONMENT] ?? 'exp';

const CODE_SIGNING_CERTS = {
  production: './certs/production.certificate.pem',
  exp: './certs/exp.certificate.pem',
  rc: './certs/rc.certificate.pem',
};

const CODE_SIGNING_KEYIDS = {
  production: 'production',
  exp: 'exp',
  rc: 'rc',
};

const IS_FLASK = process.env.METAMASK_BUILD_TYPE === 'flask';
const IS_PERF_OR_E2E_BUILD =
  process.env.IS_PERFORMANCE_TEST === 'true' ||
  process.env.METAMASK_ENVIRONMENT === 'e2e';
const OTA_UPDATES_ENABLED = !IS_PERF_OR_E2E_BUILD && Boolean(PROJECT_ID);
// MM_APP_VARIANT=internal is the side-by-side MetaMask Internal app (builds.yml *-internal builds)
const IS_INTERNAL_VARIANT =
  !IS_FLASK && process.env.MM_APP_VARIANT === 'internal';

const ANDROID_PACKAGE = IS_FLASK
  ? 'io.metamask.flask'
  : IS_INTERNAL_VARIANT
    ? 'io.metamask.internal'
    : 'io.metamask';

const IOS_BUNDLE_IDENTIFIER = IS_FLASK
  ? 'io.metamask.MetaMask-Flask'
  : IS_INTERNAL_VARIANT
    ? 'io.metamask.MetaMask-Internal'
    : 'io.metamask.MetaMask';

module.exports = {
  name: 'MetaMask',
  displayName: 'MetaMask',
  // NOTE: React Compiler is enabled via the `react-compiler` babel plugin in
  // babel.config.js, not here. This repo uses the React Native community Metro
  // transformer, which doesn't pass the `supportsReactCompiler` caller flag that
  // Expo's `experiments.reactCompiler` relies on, so the flag would be a no-op.
  plugins: [
    [
      'expo-build-properties',
      {
        android: {
          extraMavenRepos: [
            '../../node_modules/@notifee/react-native/android/libs',
          ],
        },
        ios: {
          jsEngine: 'hermes',
        },
      },
    ],
    'expo-apple-authentication',
    [
      'expo-screen-orientation',
      {
        initialOrientation: 'PORTRAIT',
      },
    ],
    [
      'expo-font',
      {
        // NOTE: We use a simple path array for fonts. Each font file becomes a separate
        // font family based on its filename (e.g., Inter-Medium.ttf → 'Inter-Medium').
        // This means the fontWeight property won't automatically switch fonts - you must use
        // explicit font families like 'Inter-Medium' or use fontStyles.* from common.ts.
        //
        // Future: We may migrate to platform-specific configuration to enable native
        // fontWeight support. See: https://docs.expo.dev/develop/user-interface/fonts/
        fonts: [
          './app/fonts/Inter-Regular.ttf',
          './app/fonts/Inter-Medium.ttf',
          './app/fonts/Inter-SemiBold.ttf',
          './app/fonts/Inter-RegularItalic.ttf',
          './app/fonts/Inter-MediumItalic.ttf',
          './app/fonts/Inter-SemiBoldItalic.ttf',
          './app/fonts/GrotzecCond/GrotzecCond-Bold.otf',
        ],
      },
    ],
    'expo-asset',
    '@react-native-community/datetimepicker',
  ],
  android: {
    package: ANDROID_PACKAGE, // Required for @expo/repack-app Android repacking
  },
  ios: {
    bundleIdentifier: IOS_BUNDLE_IDENTIFIER, // Required for @expo/repack-app iOS repacking
    usesAppleSignIn: true,
    jsEngine: 'hermes',
  },
  expo: {
    owner: 'metamask',
    runtimeVersion: RUNTIME_VERSION,
    updates: {
      enabled: OTA_UPDATES_ENABLED,
      codeSigningCertificate: CODE_SIGNING_CERTS[OTA_ENV],
      codeSigningMetadata: {
        keyid: CODE_SIGNING_KEYIDS[OTA_ENV],
        alg: 'rsa-v1_5-sha256',
      },
      ...(UPDATE_URL ? { url: UPDATE_URL } : {}),
    },
    extra: {
      eas: {
        projectId: PROJECT_ID,
      },
    },
    android: {
      package: 'io.metamask',
    },
    ios: {
      bundleIdentifier: 'io.metamask.MetaMask',
    },
  },
};
