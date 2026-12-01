/**
 * COMPONENT-VIEW TEST SETUP
 * Isolated environment for View Tests.
 * Does NOT import the legacy testSetup.js to avoid pollution.
 */

/* eslint-disable import-x/no-commonjs */
/* eslint-disable react/prop-types */
/* eslint-disable react/display-name */

const { NativeModules } = require('react-native');
const { configure } = require('@testing-library/react-native');
// eslint-disable-next-line import-x/no-nodejs-modules
const nodeCrypto = require('crypto');
const { installTimerLeakGuard } = require('./timerLeakGuard');
const { installSocketLeakGuard } = require('./socketLeakGuard');
const {
  installNetConnectGuard,
  installWebSocketTripwire,
} = require('./netConnectGuard');
const {
  installDefaultApiMocks,
} = require('../../../tests/component-view/api-mocking/defaults');

// CV tests render real views behind nock/HTTP mocks on loaded CI shards, so
// the 1s default is too short; per-test `{ timeout }` bumps are no longer needed.
configure({ asyncUtilTimeout: 5000 });

installTimerLeakGuard();
installSocketLeakGuard();
// Fails any test whose app code makes an HTTP request no view-test mock
// answers, even when the app code swallows the rejection; nock's interceptors
// never see Node's built-in WebSocket, so that is tripped the same way.
installNetConnectGuard();
installWebSocketTripwire();
// Neutral answers for the secondary requests views fire that tests do not
// assert on. Feature mocks registered later keep precedence over them.
installDefaultApiMocks();

// Secure random helper to avoid duplication
const getRandomValuesCompat = (arr) =>
  nodeCrypto?.webcrypto?.getRandomValues
    ? nodeCrypto.webcrypto.getRandomValues(arr)
    : (nodeCrypto.randomFillSync(arr), arr);

// 0. Mock native-bridge modules that cannot load in Jest
// --------------------------------------------------------

jest.mock('react-native-mmkv', () => {
  const createInMemoryMMKV = () => {
    const store = new Map();
    return {
      getString: jest.fn((key) => store.get(key)),
      set: jest.fn((key, value) => store.set(key, value)),
      getBoolean: jest.fn((key) => store.get(key)),
      getNumber: jest.fn((key) => store.get(key)),
      delete: jest.fn((key) => store.delete(key)),
      remove: jest.fn((key) => store.delete(key)),
      contains: jest.fn((key) => store.has(key)),
      clearAll: jest.fn(() => store.clear()),
      getAllKeys: jest.fn(() => [...store.keys()]),
      recrypt: jest.fn(),
      trim: jest.fn(),
    };
  };

  class MMKV {
    constructor() {
      const api = createInMemoryMMKV();
      Object.assign(this, api);
    }
  }

  return {
    MMKV,
  };
});

// 1. Essential React Native Infrastructure Mocks
// ------------------------------------------------

// Mock unstable_batchedUpdates more reliably.
// Plain function, NOT jest.fn(): RN 0.86 made `unstable_batchedUpdates`
// writable so this shim is actually installed, and a jest.fn implementation
// would be stripped by `jest.resetAllMocks()` in test files, turning every
// batched callback into a silent no-op.
const mockBatchedUpdates = (fn) => {
  if (typeof fn === 'function') {
    return fn();
  }
  return fn;
};

jest.mock('react-native', () => {
  const originalModule = jest.requireActual('react-native');

  // Compatibility shim for legacy libraries (e.g. @metamask/react-native-button)
  // still reading deprecated React Native prop-types.
  originalModule.Text.propTypes = {
    ...(originalModule.Text.propTypes || {}),
    allowFontScaling: true,
    style: true,
  };
  originalModule.Image.propTypes = {
    ...(originalModule.Image?.propTypes || {}),
    source: true,
    style: true,
  };
  originalModule.ViewPropTypes = {
    ...(originalModule.ViewPropTypes || {}),
    style: true,
  };

  return originalModule;
});

// --------------------------------------------------------------------------------
// External Library Mocks & Test Environment Configuration
// Shim: BackHandler.removeEventListener was removed in RN 0.75+.
// Libraries like @metamask/design-system-react-native still call it.
// Must be patched post-require (the jest.mock factory mutation doesn't persist).
const ReactNativeView = require('react-native');
if (!ReactNativeView.BackHandler.removeEventListener) {
  ReactNativeView.BackHandler.removeEventListener = jest.fn();
}
// Same post-require requirement as `BackHandler` above: the hoisted `jest.mock`
// factory would store `undefined`, which RN 0.86 now lets through because
// `unstable_batchedUpdates` became a writable method instead of a getter.
ReactNativeView.unstable_batchedUpdates = mockBatchedUpdates;
if (ReactNativeView.Platform.Version == null) {
  ReactNativeView.Platform.Version = '17.0';
}

// --------------------------------------------------------------------------------
// We group non-React Native mocks here to ensure consistent behavior across tests.
// These mocks replace native modules and external libraries that either:
// 1. Depend on native code not available in the Jest environment (e.g., filesystem, crypto).
// 2. Perform async operations that cause "act()" warnings or flakiness (e.g., animations, analytics).
// 3. Are not the focus of view tests and add unnecessary complexity.
// --------------------------------------------------------------------------------

// react-native-screens only emits onAppear from native code. Jest never does,
// so @react-navigation/native-stack never emits transitionEnd. Screens that
// gate their content on useScreenTransitionComplete (Explore search) then stay
// on the loading skeleton until a 450ms fallback, and that fallback loses to
// findBy/waitFor on a busy CI runner.
//
// native-stack 7 passes onAppear to ScreenStackItem, which forwards it to an
// internal Screen. Wrapping the package Screen export does not intercept that.
jest.mock('react-native-screens', () => {
  const React = require('react');
  const actual = jest.requireActual('react-native-screens');

  const ScreenStackItem = React.forwardRef((props, ref) => {
    const onAppearRef = React.useRef(props.onAppear);
    onAppearRef.current = props.onAppear;

    React.useEffect(() => {
      const appearTimeout = setTimeout(() => {
        onAppearRef.current?.({ nativeEvent: { target: null } });
      }, 0);

      return () => clearTimeout(appearTimeout);
    }, []);

    return React.createElement(actual.ScreenStackItem, { ...props, ref });
  });
  ScreenStackItem.displayName = 'ScreenStackItem';

  return {
    ...actual,
    ScreenStackItem,
  };
});

// Mock redux-devtools-expo-dev-plugin
// eslint-disable-next-line no-empty-function
jest.mock('redux-devtools-expo-dev-plugin', () => {});

// Mock expo/fetch
jest.mock('expo/fetch', () => ({
  fetch,
}));

// Mock expo-modules-core: globalThis.expo is installed by the native runtime,
// which doesn't run in Jest, so importing it unmocked throws. SecureContentView
// pulls it in and is reachable from most views via ErrorBoundary.
jest.mock('expo-modules-core', () => ({
  EventEmitter: jest.fn().mockImplementation(() => ({
    addListener: jest.fn(() => ({ remove: jest.fn() })),
    removeListener: jest.fn(),
    removeAllListeners: jest.fn(),
    emit: jest.fn(),
  })),
  NativeModule: jest.fn(),
  NativeModulesProxy: {},
  requireNativeModule: jest.fn(() => ({})),
  requireOptionalNativeModule: jest.fn(() => null),
  // Native view managers resolve to a host component name so that children
  // (and their testIDs) still render in tests.
  requireNativeViewManager: jest.fn((name) => name),
  Platform: { OS: 'ios' },
  CodedError: class CodedError extends Error {},
  UnavailabilityError: class UnavailabilityError extends Error {},
  LegacyEventEmitter: jest.fn(),
}));

// Mock expo-screen-capture: it reaches for a native module at import time, so
// importing it unmocked throws.
jest.mock('expo-screen-capture', () => ({
  preventScreenCaptureAsync: jest.fn().mockResolvedValue(undefined),
  allowScreenCaptureAsync: jest.fn().mockResolvedValue(undefined),
  addScreenshotListener: jest.fn(() => ({ remove: jest.fn() })),
  removeScreenshotListener: jest.fn(),
  isAvailableAsync: jest.fn().mockResolvedValue(true),
  usePreventScreenCapture: jest.fn(),
  useScreenshotListener: jest.fn(),
}));

// @metamask/perps-controller no longer exports MarketCategory / MARKET_CATEGORIES on
// this branch, but Perps UI (pulled in via TransactionElement → Balance) still reads
// them at module load. Stub the enum so component-view tests can import Activity views.
jest.mock('@metamask/perps-controller', () => {
  const actual = jest.requireActual('@metamask/perps-controller');

  return {
    ...actual,
    MarketCategory: {
      CryptoCurrency: 'crypto',
      Stock: 'stock',
      PreIpo: 'pre-ipo',
      Index: 'index',
      Etf: 'etf',
      Forex: 'forex',
      Commodity: 'commodity',
    },
    MARKET_CATEGORIES: [
      'crypto',
      'stock',
      'pre-ipo',
      'forex',
      'commodity',
      'index',
      'etf',
    ],
  };
});

/**
 * Use the official `react-native-worklets` Jest mock. Reanimated 4 depends on
 * react-native-worklets, and requiring the real package eagerly initializes its
 * native part (absent under Jest), throwing "Native part of Worklets doesn't
 * seem to be initialized" the moment Reanimated is imported (transitively, e.g.
 * via @metamask/design-system-react-native). The mock also installs
 * `globalThis._getAnimationTimestamp` and a timestamp-correct
 * `requestAnimationFrame` that animation tests rely on.
 * See: https://docs.swmansion.com/react-native-worklets/docs/guides/testing/
 */
jest.mock('react-native-worklets', () =>
  require('react-native-worklets/lib/module/mock'),
);

// ActionSheetIOS is unavailable in Jest; use the custom sheet so CV tests can confirm options.
jest.mock('@metamask/react-native-actionsheet', () => {
  const React = jest.requireActual('react');
  const { forwardRef, useImperativeHandle, useState } = React;
  const { View, Text, TouchableOpacity } = jest.requireActual('react-native');

  return forwardRef(({ title, options, onPress, testID }, ref) => {
    const [visible, setVisible] = useState(false);

    useImperativeHandle(ref, () => ({
      show: () => setVisible(true),
      hide: () => setVisible(false),
    }));

    if (!visible) {
      return null;
    }

    return (
      <View testID={testID || 'action-sheet'}>
        <Text>{title}</Text>
        {options.map((option, index) => (
          <TouchableOpacity
            key={String(option)}
            testID={`action-sheet-option-${index}`}
            onPress={() => onPress(index)}
          >
            <Text>{option}</Text>
          </TouchableOpacity>
        ))}
      </View>
    );
  });
});

jest.mock(
  'react-native-keyboard-controller',
  () => ({
    KeyboardProvider: ({ children }) => children,
    KeyboardAwareScrollView: require('react-native').ScrollView,
    KeyboardGestureArea: require('react-native').View,
    KeyboardStickyView: require('react-native').View,
    KeyboardToolbar: require('react-native').View,
    useKeyboardAnimation: () => ({
      height: { value: 0 },
      progress: { value: 0 },
    }),
    useReanimatedKeyboardAnimation: () => ({
      height: { value: 0 },
      progress: { value: 0 },
    }),
    useKeyboardHandler: () => undefined,
    useGenericKeyboardHandler: () => undefined,
    useKeyboardState: (selector) => {
      const defaultState = {
        isVisible: false,
        height: 0,
        duration: 0,
        timestamp: 0,
      };
      return selector ? selector(defaultState) : defaultState;
    },
    KeyboardEvents: {
      addListener: jest.fn(() => ({ remove: jest.fn() })),
    },
    KeyboardController: {
      setInputMode: jest.fn(),
      setDefaultMode: jest.fn(),
    },
    AndroidSoftInputModes: {
      SOFT_INPUT_ADJUST_NOTHING: 0,
      SOFT_INPUT_ADJUST_PAN: 1,
      SOFT_INPUT_ADJUST_RESIZE: 2,
      SOFT_INPUT_ADJUST_UNSPECIFIED: 3,
    },
  }),
  { virtual: true },
);

// Reanimated setup is usually required for navigation/animations
try {
  require('react-native-reanimated').setUpTests();
  global.__reanimatedWorkletInit = jest.fn();
} catch (e) {
  // eslint-disable-next-line no-console
  console.warn(
    '[testSetupView] react-native-reanimated test setup skipped:',
    e?.message ?? e,
  );
}

// Mock SettingsManager (prevents TurboModuleRegistry invariant violations)
if (!NativeModules.SettingsManager) {
  NativeModules.SettingsManager = {
    settings: {},
    getConstants: () => ({ settings: {} }),
  };
}

// Mock PlatformConstants if missing (common in RN Jest environment)
if (!NativeModules.PlatformConstants) {
  NativeModules.PlatformConstants = {
    forceTouchAvailable: false,
  };
}

// Mock Safe Area Context (required by React Navigation)
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

// Mock NativeEventEmitter to prevent crashes in Node environment
jest.mock('react-native/Libraries/EventEmitter/NativeEventEmitter', () => {
  const NativeEventEmitter = jest.fn().mockImplementation(() => ({
    addListener: jest.fn(() => ({ remove: jest.fn() })),
    removeListeners: jest.fn(),
    removeAllListeners: jest.fn(),
    listenerCount: jest.fn(() => 0),
    emit: jest.fn(),
  }));
  return { __esModule: true, default: NativeEventEmitter };
});

// Mock react-native-quick-crypto
jest.mock('react-native-quick-crypto', () => {
  // eslint-disable-next-line import-x/no-nodejs-modules
  const mockNodeCrypto = require('crypto');
  const getRandomValuesCompatLocal = (arr) =>
    mockNodeCrypto?.webcrypto?.getRandomValues
      ? mockNodeCrypto.webcrypto.getRandomValues(arr)
      : (mockNodeCrypto.randomFillSync(arr), arr);

  return {
    getRandomValues: jest.fn((array) => getRandomValuesCompatLocal(array)),
    subtle: {
      importKey: jest.fn((format, keyData, algorithm, extractable, keyUsages) =>
        Promise.resolve({
          format,
          keyData,
          algorithm,
          extractable,
          keyUsages,
        }),
      ),
      deriveBits: jest.fn((algorithm, baseKey, length) =>
        Promise.resolve(getRandomValuesCompatLocal(new Uint8Array(length))),
      ),
      exportKey: jest.fn((format, key) =>
        Promise.resolve(new Uint8Array([1, 2, 3, 4])),
      ),
      encrypt: jest.fn(() =>
        Promise.resolve(
          new Uint8Array([
            123, 34, 116, 101, 115, 116, 34, 58, 34, 100, 97, 116, 97, 34, 125,
            58,
          ]),
        ),
      ),
      decrypt: jest.fn(() =>
        Promise.resolve(
          new Uint8Array([
            123, 34, 116, 101, 115, 116, 34, 58, 34, 100, 97, 116, 97, 34, 125,
            58,
          ]),
        ),
      ),
    },
    randomUUID: jest.fn(() =>
      typeof mockNodeCrypto.randomUUID === 'function'
        ? mockNodeCrypto.randomUUID()
        : (() => {
            const b = mockNodeCrypto.randomBytes(16);
            b[6] = (b[6] & 0x0f) | 0x40;
            b[8] = (b[8] & 0x3f) | 0x80;
            const hex = b.toString('hex');
            return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(
              12,
              16,
            )}-${hex.slice(16, 20)}-${hex.slice(20)}`;
          })(),
    ),
  };
});

// Mock react-native-quick-base64. v3's `index.ts` calls
// `TurboModuleRegistry.getEnforcing('QuickBase64')` at import time, which
// throws in Jest since no native binary is registered. This module is a
// transitive dependency of `Engine` (via the OAuth login handlers used for
// seedless onboarding), so it must be mocked globally rather than per-file.
jest.mock('react-native-quick-base64', () => {
  // eslint-disable-next-line import-x/no-nodejs-modules
  const { Buffer: NodeBuffer } = require('buffer');
  return {
    byteLength: (b64) => NodeBuffer.from(b64, 'base64').length,
    toByteArray: (b64) => new Uint8Array(NodeBuffer.from(b64, 'base64')),
    fromByteArray: (uint8) => NodeBuffer.from(uint8).toString('base64'),
    btoa: (str) => NodeBuffer.from(str, 'binary').toString('base64'),
    atob: (b64) => NodeBuffer.from(b64, 'base64').toString('binary'),
    shim: jest.fn(),
    getNative: () => ({
      base64FromArrayBuffer: global.base64FromArrayBuffer,
      base64ToArrayBuffer: global.base64ToArrayBuffer,
    }),
    trimBase64Padding: (str) => str.replace(/[.=]{1,2}$/, ''),
  };
});

// Mock global crypto
global.crypto = {
  getRandomValues: (arr) => getRandomValuesCompat(arr),
};

// Mock react-native-fs
const mockFs = {
  CachesDirectoryPath: jest.fn(),
  DocumentDirectoryPath: jest.fn(),
  ExternalDirectoryPath: jest.fn(),
  ExternalStorageDirectoryPath: jest.fn(),
  LibraryDirectoryPath: jest.fn(),
  MainBundlePath: 'testPath',
  PicturesDirectoryPath: jest.fn(),
  TemporaryDirectoryPath: jest.fn(),
  appendFile: jest.fn(),
  completeHandlerIOS: jest.fn(),
  copyAssetsVideoIOS: jest.fn(),
  copyFile: jest.fn(),
  copyFileAssets: jest.fn(),
  copyFileAssetsIOS: jest.fn(),
  downloadFile: jest.fn(),
  exists: () => Promise.resolve(true),
  existsAssets: jest.fn(),
  getAllExternalFilesDirs: jest.fn(),
  getFSInfo: jest.fn(),
  hash: jest.fn(),
  isResumable: jest.fn(),
  ls: jest.fn(),
  mkdir: jest.fn(),
  moveFile: jest.fn(),
  pathForBundle: jest.fn(),
  pathForGroup: jest.fn(),
  read: jest.fn(),
  readDir: jest.fn(),
  readDirAssets: jest.fn(),
  readFile: () => Promise.resolve(''),
  readFileAssets: jest.fn(),
  readdir: jest.fn(),
  resumeDownload: jest.fn(),
  setReadable: jest.fn(),
  stat: jest.fn(),
  stopDownload: jest.fn(),
  stopUpload: jest.fn(),
  touch: jest.fn(),
  unlink: jest.fn(),
  uploadFiles: jest.fn(),
  write: jest.fn(),
  writeFile: jest.fn(),
};
jest.mock('react-native-fs', () => mockFs);

// Mock react-native-blob-util
jest.mock('react-native-blob-util', () => ({
  fs: {
    dirs: {
      DocumentDir: 'docs',
    },
    ...mockFs,
  },
  ios: {
    excludeFromBackupKey: jest.fn(),
  },
  // Mock native module constants if accessed directly
  getConstants: () => ({
    DocumentDir: 'docs',
  }),
}));

// Mock Segment Analytics
global.segmentMockClient = null;

const initializeMockClient = () => {
  global.segmentMockClient = {
    screen: jest.fn(),
    track: jest.fn(),
    identify: jest.fn(),
    flush: jest.fn(),
    group: jest.fn(),
    alias: jest.fn(),
    reset: jest.fn(),
    add: jest.fn(),
  };
  return global.segmentMockClient;
};

jest.mock('@segment/analytics-react-native', () => {
  class Plugin {
    type = 'utility';
    analytics = undefined;

    configure(analytics) {
      this.analytics = analytics;
    }
  }

  // Replace empty classes with simple constructor functions (Sonar S2094)
  function CountFlushPolicy(count) {
    return { count };
  }

  function TimerFlushPolicy(interval) {
    return { interval };
  }

  return {
    createClient: jest.fn(() => initializeMockClient()),
    PluginType: {
      enrichment: 'enrichment',
      utility: 'utility',
    },
    EventType: {
      TrackEvent: 'track',
      IdentifyEvent: 'identify',
    },
    Plugin,
    EventPlugin: Plugin,
    CountFlushPolicy,
    TimerFlushPolicy,
  };
});

// Mock react-native-keychain
jest.mock('react-native-keychain', () => ({
  SECURITY_LEVEL: {
    ANY: 'ANY',
    SECURE_SOFTWARE: 'SOFTWARE',
    SECURE_HARDWARE: 'HARDWARE',
  },
  ACCESSIBLE: { WHEN_UNLOCKED: 'WHEN_UNLOCKED' },
  ACCESS_CONTROL: { USER_PRESENCE: 'USER_PRESENCE' },
  AUTHENTICATION_TYPE: { BIOMETRICS: 'BIOMETRICS' },
  BIOMETRY_TYPE: { FACE_ID: 'FaceID' },
  STORAGE_TYPE: { RSA: 'RSA' },
  setGenericPassword: jest.fn().mockResolvedValue(true),
  getGenericPassword: jest.fn().mockResolvedValue(false),
  resetGenericPassword: jest.fn().mockResolvedValue(true),
  getAllGenericPasswordServices: jest.fn().mockResolvedValue([]),
  getSupportedBiometryType: jest.fn().mockResolvedValue(null),
  isPasscodeAuthAvailable: jest.fn().mockResolvedValue(true),
}));

// Mock Async Storage
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// Mock other infrastructure modules
jest.mock('react-native-share', () => ({ open: jest.fn() }));
jest.mock('react-native-branch', () => ({ subscribe: jest.fn() }));
jest.mock('react-native-background-timer', () => ({
  runBackgroundTimer: jest.fn(),
  stopBackgroundTimer: jest.fn(),
  setTimeout: jest.fn(),
  clearTimeout: jest.fn(),
}));
jest.mock('@react-native-cookies/cookies', () => ({
  get: jest.fn(),
  set: jest.fn(),
  clearAll: jest.fn(),
}));
jest.mock('@metamask/react-native-webview', () => {
  const React = require('react');
  const { View } = require('react-native');
  const postMessage = jest.fn();
  const WebView = React.forwardRef((props, ref) => {
    React.useImperativeHandle(ref, () => ({
      postMessage,
      injectJavaScript: jest.fn(),
      reload: jest.fn(),
    }));
    return <View {...props} />;
  });
  WebView.postMessage = postMessage;
  return { WebView };
});

// Mock @metamask/react-native-search-api
jest.mock('@metamask/react-native-search-api', () => 'SearchApi');

// Mock react-native-sensors
jest.mock('react-native-sensors', () => 'RNSensors');

// Mock NativeModules essentials
NativeModules.RNCNetInfo = {
  getCurrentConnectivity: jest.fn(),
  isConnectionMetered: jest.fn(),
  addListener: jest.fn(),
  removeListeners: jest.fn(),
  getCurrentState: jest.fn(() => Promise.resolve()),
};

NativeModules.NotifeeApiModule = {
  addListener: jest.fn(),
  eventsAddListener: jest.fn(),
  eventsNotifyReady: jest.fn(),
};

NativeModules.Aes = {
  sha256: jest.fn().mockImplementation((address) => {
    const uniqueAddressChar = address[2];
    const hashBase = '012345678987654';
    return Promise.resolve(hashBase + uniqueAddressChar);
  }),
  pbkdf2: jest.fn().mockResolvedValue('mockedKey'),
  randomKey: jest.fn().mockResolvedValue('mockedIV'),
  encrypt: jest.fn().mockResolvedValue('mockedCipher'),
  decrypt: jest.fn().mockResolvedValue('{"mockData": "mockedPlainText"}'),
};

NativeModules.AesForked = {
  pbkdf2: jest.fn().mockResolvedValue('mockedKeyForked'),
  decrypt: jest.fn().mockResolvedValue('{"mockData": "mockedPlainTextForked"}'),
};

NativeModules.RNTar = {
  unTar: jest.fn().mockResolvedValue('/document-dir/archive'),
};

NativeModules.BrazePushModule = {
  registerPush: jest.fn().mockResolvedValue(undefined),
  unregisterPush: jest.fn().mockResolvedValue({ success: true }),
};

// Mock @notifee/react-native
jest.mock('@notifee/react-native', () =>
  require('@notifee/react-native/jest-mock'),
);

// Mock Sentry
jest.mock('@sentry/react-native', () => ({
  init: jest.fn(),
  wrap: (component) => component,
  captureException: jest.fn(),
  captureMessage: jest.fn(),
  captureFeedback: jest.fn(),
  dedupeIntegration: jest.fn(() => ({ name: 'Dedupe' })),
  extraErrorDataIntegration: jest.fn(() => ({ name: 'ExtraErrorData' })),
  addBreadcrumb: jest.fn(),
  configureScope: jest.fn(),
  setContext: jest.fn(),
  setTag: jest.fn(),
  setUser: jest.fn(),
  withScope: jest.fn(),
  setMeasurement: jest.fn(),
  startSpan: jest.fn(),
  startSpanManual: jest.fn(),
  startInactiveSpan: jest.fn(() => ({ end: jest.fn() })),
  extendAppStart: jest.fn(),
  getExtendedAppStartSpan: jest.fn(),
  finishExtendedAppStart: jest.fn(() => Promise.resolve()),
  spanIsSampled: jest.fn(() => true),
  startTransaction: jest.fn(),
  lastEventId: jest.fn(),
  getGlobalScope: jest.fn(() => ({
    setTag: jest.fn(),
  })),
  reactNativeTracingIntegration: jest.fn(() => ({
    name: 'ReactNativeTracing',
  })),
  reactNavigationIntegration: jest.fn(() => ({
    name: 'ReactNavigation',
    registerNavigationContainer: jest.fn(),
  })),
}));

// Mock Firebase Messaging
jest.mock('@react-native-firebase/messaging', () => {
  const module = () => ({
    getToken: jest.fn(() => Promise.resolve('fcmToken')),
    deleteToken: jest.fn(() => Promise.resolve()),
    subscribeToTopic: jest.fn(),
    unsubscribeFromTopic: jest.fn(),
    hasPermission: jest.fn(() => Promise.resolve(1)),
    requestPermission: jest.fn(() => Promise.resolve(1)),
    setBackgroundMessageHandler: jest.fn(() => Promise.resolve()),
    isDeviceRegisteredForRemoteMessages: jest.fn(() => Promise.resolve(false)),
    registerDeviceForRemoteMessages: jest.fn(() =>
      Promise.resolve('registered'),
    ),
    unregisterDeviceForRemoteMessages: jest.fn(() =>
      Promise.resolve('unregistered'),
    ),
    onMessage: jest.fn(),
    onTokenRefresh: jest.fn(),
  });
  module.AuthorizationStatus = {
    NOT_DETERMINED: -1,
    DENIED: 0,
    AUTHORIZED: 1,
    PROVISIONAL: 2,
  };
  return module;
});

// Mock Store (prevents circular dependencies and full store initialization)
let mockState = {};
jest.mock('../../store', () => ({
  store: {
    getState: jest.fn().mockImplementation(() => mockState),
    dispatch: jest.fn(),
  },
  runSaga: jest
    .fn()
    .mockReturnValue({ toPromise: jest.fn().mockResolvedValue(undefined) }),
  _updateMockState: (state) => {
    mockState = state;
  },
}));

// Mock react-native-fade-in-image
jest.mock('react-native-fade-in-image', () => {
  const FadeIn = ({ children }) => children ?? null;
  return FadeIn;
});

// Mock react-native-clipboard
const MockRNCClipboard = {
  getString: jest.fn(() => Promise.resolve('')),
  setString: jest.fn(),
  hasString: jest.fn(() => Promise.resolve(false)),
  addListener: jest.fn(),
  removeListeners: jest.fn(),
};
jest.mock('@react-native-clipboard/clipboard', () => ({
  default: MockRNCClipboard,
  ...MockRNCClipboard,
}));

// Mock RNGestureHandlerModule for react-native-gesture-handler
const RNGestureHandlerModuleMock = {
  attachGestureHandler: jest.fn(),
  createGestureHandler: jest.fn(),
  dropGestureHandler: jest.fn(),
  updateGestureHandler: jest.fn(),
  forceTouchAvailable: jest.fn(),
  install: jest.fn(),
  flushOperations: jest.fn(),
  State: {
    UNDETERMINED: 0,
    FAILED: 1,
    BEGAN: 2,
    CANCELLED: 3,
    ACTIVE: 4,
    END: 5,
  },
  Directions: {
    RIGHT: 1,
    LEFT: 2,
    UP: 4,
    DOWN: 8,
  },
  getConstants: () => ({
    State: {
      UNDETERMINED: 0,
      FAILED: 1,
      BEGAN: 2,
      CANCELLED: 3,
      ACTIVE: 4,
      END: 5,
    },
    Directions: {
      RIGHT: 1,
      LEFT: 2,
      UP: 4,
      DOWN: 8,
    },
  }),
};

NativeModules.RNGestureHandlerModule = {
  ...RNGestureHandlerModuleMock,
  getConstants: jest.fn(RNGestureHandlerModuleMock.getConstants),
};

// Patch TurboModuleRegistry to support libraries requesting modules via TurboModules
jest.mock('react-native/Libraries/TurboModule/TurboModuleRegistry', () => {
  const originalModule = jest.requireActual(
    'react-native/Libraries/TurboModule/TurboModuleRegistry',
  );

  // Redefine mock inside factory to avoid ReferenceError due to hoisting
  const MockRNGH = {
    attachGestureHandler: jest.fn(),
    createGestureHandler: jest.fn(),
    dropGestureHandler: jest.fn(),
    updateGestureHandler: jest.fn(),
    forceTouchAvailable: jest.fn(),
    install: jest.fn(),
    flushOperations: jest.fn(),
    State: {
      UNDETERMINED: 0,
      FAILED: 1,
      BEGAN: 2,
      CANCELLED: 3,
      ACTIVE: 4,
      END: 5,
    },
    Directions: {
      RIGHT: 1,
      LEFT: 2,
      UP: 4,
      DOWN: 8,
    },
    getConstants: () => ({
      State: {
        UNDETERMINED: 0,
        FAILED: 1,
        BEGAN: 2,
        CANCELLED: 3,
        ACTIVE: 4,
        END: 5,
      },
      Directions: {
        RIGHT: 1,
        LEFT: 2,
        UP: 4,
        DOWN: 8,
      },
    }),
  };

  return {
    ...originalModule,
    getEnforcing: (name) => {
      if (name === 'RNGestureHandlerModule') {
        return MockRNGH;
      }
      if (name === 'SettingsManager') {
        return {
          getConstants: () => ({ settings: {} }),
          settings: {},
        };
      }
      if (name === 'RNCClipboard') {
        return {
          getString: jest.fn(() => Promise.resolve('')),
          setString: jest.fn(),
          hasString: jest.fn(() => Promise.resolve(false)),
          addListener: jest.fn(),
          removeListeners: jest.fn(),
        };
      }
      return originalModule.getEnforcing(name);
    },
    get: (name) => {
      if (name === 'RNGestureHandlerModule') {
        return MockRNGH;
      }
      if (name === 'RNCClipboard') {
        return {
          getString: jest.fn(() => Promise.resolve('')),
          setString: jest.fn(),
          hasString: jest.fn(() => Promise.resolve(false)),
          addListener: jest.fn(),
          removeListeners: jest.fn(),
        };
      }
      return originalModule.get?.(name);
    },
  };
});

// Mock RemoteImage to avoid async dimension calculations in tests
jest.mock('../../components/Base/RemoteImage', () => {
  const React = require('react');
  const { View } = require('react-native');
  return (props) => <View {...props} testID="mock-remote-image" />;
});

// Mock MMDS BottomSheet so open/close callbacks run synchronously in view tests.
// toast() throws unless <Toaster /> is mounted; view tests do not mount App's
// Toaster, so stub the imperative API (same package is already mocked here).
jest.mock('@metamask/design-system-react-native', () => {
  const React = require('react');
  const PropTypes = require('prop-types');
  const { Pressable, View } = require('react-native');
  const actual = jest.requireActual('@metamask/design-system-react-native');
  const {
    DesignSystemBottomSheetMockSelectorsIDs,
  } = require('../../../tests/component-view/designSystemBottomSheetMock.testIds');
  const {
    publishDesignSystemToast,
  } = require('../../../tests/component-view/designSystemToastBridge');

  const BottomSheet = React.forwardRef(
    (
      {
        children,
        onClose,
        onOpen,
        goBack,
        isInteractable = true,
        style,
        twClassName: _twClassName,
        testID,
        accessibilityLabel,
      },
      ref,
    ) => {
      // The real sheet animates itself open on first layout and then calls onOpen.
      const onOpenRef = React.useRef(onOpen);
      onOpenRef.current = onOpen;
      React.useEffect(() => {
        onOpenRef.current?.();
      }, []);
      // Backdrop press and onCloseBottomSheet share this dismiss sequence.
      const closeSheet = (callback) => {
        const hasCallback = Boolean(callback);
        onClose?.(hasCallback);
        goBack?.();
        callback?.();
      };
      React.useImperativeHandle(ref, () => ({
        onOpenBottomSheet: (callback) => {
          onOpen?.();
          callback?.();
        },
        onCloseBottomSheet: closeSheet,
      }));
      return React.createElement(
        View,
        {
          testID: testID || 'design-system-bottom-sheet-mock',
          style,
          accessibilityLabel,
        },
        children,
        React.createElement(Pressable, {
          testID: DesignSystemBottomSheetMockSelectorsIDs.CLOSE,
          onPress: isInteractable ? () => closeSheet() : undefined,
        }),
      );
    },
  );
  BottomSheet.displayName = 'BottomSheet';
  BottomSheet.propTypes = {
    children: PropTypes.node,
    onClose: PropTypes.func,
    onOpen: PropTypes.func,
    goBack: PropTypes.func,
    isInteractable: PropTypes.bool,
    style: PropTypes.oneOfType([
      PropTypes.object,
      PropTypes.array,
      PropTypes.number,
    ]),
    twClassName: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
    testID: PropTypes.string,
    accessibilityLabel: PropTypes.string,
  };

  // QuickBuyRoot (and similar sheets) register onOpenDialog after mount and
  // keep a skeleton until that callback fires. Invoke it synchronously so
  // content is reachable without Reanimated sheet animations.
  const BottomSheetDialog = React.forwardRef(
    (
      {
        children,
        onClose,
        onOpen,
        style,
        twClassName: _twClassName,
        testID,
        accessibilityLabel,
      },
      ref,
    ) => {
      React.useImperativeHandle(ref, () => ({
        onOpenDialog: (callback) => {
          onOpen?.();
          callback?.();
        },
        onCloseDialog: (callback) => {
          onClose?.();
          callback?.();
        },
      }));
      return React.createElement(
        View,
        {
          testID: testID || 'design-system-bottom-sheet-dialog-mock',
          style,
          accessibilityLabel,
        },
        children,
      );
    },
  );
  BottomSheetDialog.displayName = 'BottomSheetDialog';
  BottomSheetDialog.propTypes = {
    children: PropTypes.node,
    onClose: PropTypes.func,
    onOpen: PropTypes.func,
    style: PropTypes.oneOfType([
      PropTypes.object,
      PropTypes.array,
      PropTypes.number,
    ]),
    twClassName: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
    testID: PropTypes.string,
    accessibilityLabel: PropTypes.string,
  };

  return {
    ...actual,
    BottomSheet,
    BottomSheetDialog,
    // Record the call and publish copy for includeToasts hosts. A mounted
    // <Toaster /> is what normally paints this; view tests do not mount one.
    toast: Object.assign(
      jest.fn((options) => {
        publishDesignSystemToast(options ?? null);
      }),
      {
        dismiss: jest.fn(() => {
          publishDesignSystemToast(null);
        }),
      },
    ),
  };
});

// Mock Braze SDK (ESM-only package; must be transformed via transformIgnorePatterns)
jest.mock('@braze/react-native-sdk', () => ({
  __esModule: true,
  default: {
    changeUser: jest.fn(),
    enableSDK: jest.fn(),
    disableSDK: jest.fn(),
    wipeData: jest.fn(),
    getInitialPushPayload: jest.fn((callback) => {
      // Call callback with null payload (no initial push)
      if (typeof callback === 'function') {
        callback(null);
      }
    }),
    addListener: jest.fn(() => ({
      remove: jest.fn(),
    })),
    dismissBanner: jest.fn(),
  },
}));

const {
  resetDesignSystemToastListeners,
} = require('../../../tests/component-view/designSystemToastBridge');

global.afterEach(() => {
  resetDesignSystemToastListeners();
});
