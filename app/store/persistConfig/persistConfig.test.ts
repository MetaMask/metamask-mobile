// Mock Engine before other imports to prevent lodash dependency issues
jest.mock('../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {},
    controllerMessenger: {
      subscribe: jest.fn(),
    },
  },
  EngineContext: {},
}));

// Mock Engine constants to prevent lodash dependency issues
jest.mock('../../core/Engine/constants', () => ({
  BACKGROUND_STATE_CHANGE_EVENT_NAMES: [
    'KeyringController:stateChange',
    'PreferencesController:stateChange',
    'NetworkController:stateChange',
    'CollectiblesController:stateChanged',
  ],
}));

jest.mock('../../core/EngineService/constants', () => ({
  UPDATE_BG_STATE_KEY: 'UPDATE_BG_STATE',
}));

jest.mock('../../core/redux', () => ({
  __esModule: true,
  default: {
    store: {
      dispatch: jest.fn(),
    },
  },
}));

jest.mock('lodash', () => ({
  ...jest.requireActual('lodash'),
  debounce: jest.fn((fn) => fn), // Return the original function for simplicity
}));

jest.mock('../getPersistentState/getPersistentState', () => ({
  getPersistentState: jest.fn((_state, _metadata) => ({ filtered: 'state' })),
}));

const mockStopStartupStep = jest.fn();
jest.mock('../../core/Performance/startupStageSpans', () => ({
  setStartupStageData: jest.fn(),
  timeStartupStep: jest.fn(() => mockStopStartupStep),
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
import FilesystemStorage from 'redux-persist-filesystem-storage';
import Device from '../../util/device';
import persistConfig, {
  ControllerStorage,
  createPersistController,
  createPersistedStateReadStats,
} from '.';
import { version } from '../migrations';
import { Transform } from 'redux-persist';
import Logger from '../../util/Logger';
import {
  setStartupStageData,
  timeStartupStep,
} from '../../core/Performance/startupStageSpans';

// Note: debounce is mocked to return the original function for testing simplicity

interface FieldMetadata {
  persist: boolean;
  includeInDebugSnapshot: boolean;
  includeInStateLogs: boolean;
  usedInUi: boolean;
}

interface ControllerMetadata {
  [key: string]: FieldMetadata;
}

// Mock dependencies
jest.mock('@react-native-async-storage/async-storage');
jest.mock('redux-persist-filesystem-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));
jest.mock('../../util/device');
jest.mock('../../util/Logger');
jest.mock('../../util/storage/diskSpaceError', () => ({
  reportStorageWriteError: jest.fn(),
}));
import { reportStorageWriteError } from '../../util/storage/diskSpaceError';
jest.mock('@metamask/base-controller', () => ({
  getPersistentState: (
    state: Record<string, unknown>,
    metadata: ControllerMetadata | undefined,
  ) => {
    if (!metadata) return {};
    return Object.entries(state).reduce<Record<string, unknown>>(
      (acc, [key, value]) => {
        const fieldMetadata = metadata[key];
        if (fieldMetadata?.persist) {
          acc[key] = value;
        }
        return acc;
      },
      {},
    );
  },
}));

const mockRunMigrations = jest.fn();

// Mock redux-persist
jest.mock('redux-persist', () => ({
  createMigrate:
    () =>
    (...args: unknown[]) =>
      mockRunMigrations(...args),
  createTransform: (
    inbound: unknown,
    outbound: unknown,
    config: { whitelist?: string[] },
  ) => ({
    in: inbound,
    out: outbound,
    whitelist: config.whitelist,
  }),
}));

// Mock migrations
const mockMigrations = {
  1: (state: unknown) => state,
};

jest.mock('../migrations', () => ({
  version: 1,
  migrations: mockMigrations,
}));

// (debounce already mocked above)

describe('persistConfig', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Mock Device.isIos
    (Device.isIos as jest.Mock).mockReturnValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('configuration', () => {
    it('have correct basic configuration', () => {
      expect(persistConfig.key).toBe('root');
      expect(persistConfig.version).toBe(version);
      expect(persistConfig.timeout).toBe(40000);
      expect(persistConfig.blacklist).toEqual([
        'rpcEvents',
        'accounts',
        'confirmationMetrics',
        'alert',
        'engine',
        'qrKeyringScanner',
        'securityAlerts',
      ]);
    });

    it('have correct storage configuration', () => {
      expect(persistConfig.storage).toBeDefined();
      expect(persistConfig.stateReconciler).toBeDefined();
      expect(persistConfig.migrate).toBeDefined();
    });

    it('reports storage write errors via writeFailHandler', () => {
      const persistError = new Error('No space left on device');

      persistConfig.writeFailHandler?.(persistError);

      expect(reportStorageWriteError).toHaveBeenCalledWith(persistError, {
        message: 'Error persisting data',
        source: 'redux_persist',
      });
    });
  });

  describe('migrate', () => {
    it('runs the migrations and times them for the startup recorder', async () => {
      const migratedState = { _persist: { version: 2, rehydrated: false } };
      mockRunMigrations.mockResolvedValue(migratedState);

      const result = await persistConfig.migrate(undefined, 2);

      expect(result).toBe(migratedState);
      expect(mockRunMigrations).toHaveBeenCalledWith(undefined, 2);
      expect(timeStartupStep).toHaveBeenCalledWith(
        'redux_persist_rehydration',
        'startup.persist.migrate_ms',
      );
      expect(mockStopStartupStep).toHaveBeenCalledTimes(1);
    });

    it('stops the migration timer when a migration fails', async () => {
      mockRunMigrations.mockRejectedValue(new Error('Migration failed'));

      await expect(persistConfig.migrate(undefined, 2)).rejects.toThrow(
        'Migration failed',
      );
      expect(mockStopStartupStep).toHaveBeenCalledTimes(1);
    });
  });

  describe('storage operations', () => {
    const mockKey = 'test-key';
    const mockValue = 'test-value';

    beforeEach(() => {
      // Mock FilesystemStorage methods
      (FilesystemStorage.getItem as jest.Mock).mockResolvedValue(null);
      (FilesystemStorage.setItem as jest.Mock).mockResolvedValue(undefined);
      (FilesystemStorage.removeItem as jest.Mock).mockResolvedValue(undefined);
      (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
    });

    it('get item from FilesystemStorage first', async () => {
      const mockStorageValue = 'filesystem-value';
      (FilesystemStorage.getItem as jest.Mock).mockResolvedValue(
        mockStorageValue,
      );

      const result = await persistConfig.storage.getItem(mockKey);
      expect(result).toBe(mockStorageValue);
      expect(FilesystemStorage.getItem).toHaveBeenCalledWith(mockKey);
      expect(AsyncStorage.getItem).not.toHaveBeenCalled();
    });

    it('fallback to AsyncStorage if FilesystemStorage fails', async () => {
      const mockStorageValue = 'async-storage-value';
      (FilesystemStorage.getItem as jest.Mock).mockRejectedValue(
        new Error('Storage error'),
      );
      (AsyncStorage.getItem as jest.Mock).mockResolvedValue(mockStorageValue);

      const result = await persistConfig.storage.getItem(mockKey);
      expect(result).toBe(mockStorageValue);
      expect(FilesystemStorage.getItem).toHaveBeenCalledWith(mockKey);
      expect(AsyncStorage.getItem).toHaveBeenCalledWith(mockKey);
    });

    it('times the root state read and records its size for the startup recorder', async () => {
      (FilesystemStorage.getItem as jest.Mock).mockResolvedValue(
        'persisted-root',
      );

      await persistConfig.storage.getItem(mockKey);

      expect(timeStartupStep).toHaveBeenCalledWith(
        'redux_persist_rehydration',
        'startup.persist.read_ms',
      );
      expect(mockStopStartupStep).toHaveBeenCalledTimes(1);
      expect(setStartupStageData).toHaveBeenCalledWith(
        'redux_persist_rehydration',
        'startup.persist.chars',
        'persisted-root'.length,
      );
    });

    it('records a missing root state as zero characters', async () => {
      await persistConfig.storage.getItem(mockKey);

      expect(setStartupStageData).toHaveBeenCalledWith(
        'redux_persist_rehydration',
        'startup.persist.chars',
        0,
      );
    });

    it('set item using FilesystemStorage', async () => {
      await persistConfig.storage.setItem(mockKey, mockValue);
      expect(FilesystemStorage.setItem).toHaveBeenCalledWith(
        mockKey,
        mockValue,
        true,
      );
    });

    it('reports storage write errors when setItem fails', async () => {
      const storageError = new Error('No space left on device');
      (FilesystemStorage.setItem as jest.Mock).mockRejectedValue(storageError);

      await persistConfig.storage.setItem(mockKey, mockValue);

      expect(reportStorageWriteError).toHaveBeenCalledWith(storageError, {
        message: `Failed to set item for ${mockKey}`,
        key: mockKey,
        source: 'persist_storage',
      });
    });

    it('remove item using FilesystemStorage', async () => {
      await persistConfig.storage.removeItem(mockKey);
      expect(FilesystemStorage.removeItem).toHaveBeenCalledWith(mockKey);
    });
  });

  describe('ControllerStorage.getAllPersistedState()', () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('discovers Collectibles state through its registered stateChanged event', async () => {
      jest
        .mocked(FilesystemStorage.getItem)
        .mockImplementation(async (key) =>
          key === 'persist:CollectiblesController'
            ? JSON.stringify({ _persist: { version } })
            : undefined,
        );

      const result = await ControllerStorage.getAllPersistedState();

      expect(result).toEqual({
        backgroundState: { CollectiblesController: {} },
      });
    });

    it('returns empty backgroundState for fresh install (no persisted data)', async () => {
      (FilesystemStorage.getItem as jest.Mock).mockResolvedValue(null);

      const result = await ControllerStorage.getAllPersistedState();

      expect(result).toEqual({ backgroundState: {} });
    });

    it('fills in the read stats for the startup recorder', async () => {
      const keyringData = JSON.stringify({ vault: 'encrypted_data' });
      const preferencesData = JSON.stringify({});
      (FilesystemStorage.getItem as jest.Mock).mockImplementation((key) => {
        if (key === 'persist:KeyringController') {
          return keyringData;
        }
        if (key === 'persist:PreferencesController') {
          return preferencesData;
        }
        return null;
      });
      const stats = createPersistedStateReadStats();

      await ControllerStorage.getAllPersistedState([], stats);

      expect(stats).toEqual({
        chars: keyringData.length + preferencesData.length,
        parseMs: expect.any(Number),
        controllers: 2,
        largestController: 'KeyringController',
        largestChars: keyringData.length,
      });
    });

    it('leaves unparseable controller state out of the read stats', async () => {
      (FilesystemStorage.getItem as jest.Mock).mockImplementation((key) =>
        key === 'persist:KeyringController' ? 'invalid-json{' : null,
      );
      const stats = createPersistedStateReadStats();

      await ControllerStorage.getAllPersistedState([], stats);

      expect(stats).toEqual(createPersistedStateReadStats());
    });

    it('includes only controllers with meaningful state', async () => {
      (FilesystemStorage.getItem as jest.Mock).mockImplementation((key) => {
        if (key === 'persist:KeyringController') {
          return JSON.stringify({ vault: 'encrypted_data', isUnlocked: false });
        }
        // Other controllers have no data
        return null;
      });

      const result = await ControllerStorage.getAllPersistedState();

      expect(result).toEqual({
        backgroundState: {
          KeyringController: { vault: 'encrypted_data', isUnlocked: false },
        },
      });
    });

    it('also loads the additional controllers it is given', async () => {
      (FilesystemStorage.getItem as jest.Mock).mockImplementation((key) => {
        if (key === 'persist:KeyringController') {
          return JSON.stringify({ vault: 'encrypted_data' });
        }
        if (key === 'persist:TokensController') {
          return JSON.stringify({ allTokens: {} });
        }
        return null;
      });

      const withoutAdditional = await ControllerStorage.getAllPersistedState();
      const withAdditional = await ControllerStorage.getAllPersistedState([
        'TokensController',
      ]);

      expect(withoutAdditional).toEqual({
        backgroundState: { KeyringController: { vault: 'encrypted_data' } },
      });
      expect(withAdditional).toEqual({
        backgroundState: {
          KeyringController: { vault: 'encrypted_data' },
          TokensController: { allTokens: {} },
        },
      });
    });

    it('includes controllers with empty state objects for performance', async () => {
      (FilesystemStorage.getItem as jest.Mock).mockImplementation((key) => {
        if (key === 'persist:KeyringController') {
          return JSON.stringify({ vault: 'encrypted_data' });
        }
        if (key === 'persist:PreferencesController') {
          return JSON.stringify({}); // Empty state
        }
        return null;
      });

      const result = await ControllerStorage.getAllPersistedState();

      expect(result).toEqual({
        backgroundState: {
          KeyringController: { vault: 'encrypted_data' },
          PreferencesController: {}, // Empty state included for performance
        },
      });
    });

    it('handles _persist metadata removal correctly', async () => {
      (FilesystemStorage.getItem as jest.Mock).mockImplementation((key) => {
        if (key === 'persist:KeyringController') {
          return JSON.stringify({
            vault: 'encrypted_data',
            _persist: { version: 1, rehydrated: true },
          });
        }
        return null;
      });

      const result = await ControllerStorage.getAllPersistedState();

      expect(result).toEqual({
        backgroundState: {
          KeyringController: { vault: 'encrypted_data' },
          // _persist metadata should be removed
        },
      });
    });

    it('handles invalid JSON data gracefully', async () => {
      (FilesystemStorage.getItem as jest.Mock).mockImplementation((key) => {
        if (key === 'persist:KeyringController') {
          return 'invalid json';
        }
        return null;
      });

      const result = await ControllerStorage.getAllPersistedState();

      expect(result).toEqual({ backgroundState: {} });
      expect(Logger.error).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          message: 'Failed to get controller state for KeyringController',
        }),
      );
    });

    it('handles non-object parsed data gracefully', async () => {
      (FilesystemStorage.getItem as jest.Mock).mockImplementation((key) => {
        if (key === 'persist:KeyringController') {
          return JSON.stringify(null); // Valid JSON but not an object
        }
        if (key === 'persist:PreferencesController') {
          return JSON.stringify('string'); // Valid JSON but string
        }
        if (key === 'persist:NetworkController') {
          return JSON.stringify([1, 2, 3]); // Valid JSON but array
        }
        return null;
      });

      const result = await ControllerStorage.getAllPersistedState();

      expect(result).toEqual({ backgroundState: {} });
      expect(Logger.error).toHaveBeenCalledWith(
        new Error(
          'Invalid persisted data for KeyringController: not an object',
        ),
      );
      expect(Logger.error).toHaveBeenCalledWith(
        new Error(
          'Invalid persisted data for PreferencesController: not an object',
        ),
      );
      expect(Logger.error).toHaveBeenCalledWith(
        new Error(
          'Invalid persisted data for NetworkController: not an object',
        ),
      );
    });

    it('handles FilesystemStorage errors gracefully', async () => {
      (FilesystemStorage.getItem as jest.Mock).mockImplementation((key) => {
        if (key === 'persist:KeyringController') {
          throw new Error('Storage access failed');
        }
        return null;
      });

      const result = await ControllerStorage.getAllPersistedState();

      expect(result).toEqual({ backgroundState: {} });
      expect(Logger.error).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          message: 'Failed to get controller state for KeyringController',
        }),
      );
    });

    it('handles overall method failure gracefully', async () => {
      jest
        .spyOn(Promise, 'all')
        .mockRejectedValueOnce(new Error('Promise.all failed'));

      const result = await ControllerStorage.getAllPersistedState();

      expect(result).toEqual({ backgroundState: {} });
      expect(Logger.error).toHaveBeenCalledWith(
        expect.any(Error),
        expect.objectContaining({
          message: 'Failed to gather controller states',
        }),
      );
    });
  });

  describe('transforms', () => {
    it('have correct number of transforms', () => {
      expect(persistConfig.transforms).toHaveLength(4);
    });

    it('have user transform configured', () => {
      const userTransform = persistConfig.transforms[0] as Transform<
        unknown,
        unknown
      > & { whitelist?: string[] };
      expect(userTransform.whitelist).toEqual(['user']);
    });

    it('does not persist userLoggedIn', () => {
      const userTransform = persistConfig.transforms[0] as Transform<
        unknown,
        unknown
      > & {
        in: (state: Record<string, unknown>) => Record<string, unknown>;
      };

      // Session-only: omitted on write so rehydrate falls back to
      // userInitialState (`userLoggedIn: false`) via autoMergeLevel2.
      expect(
        userTransform.in({ userLoggedIn: true, passwordSet: true }),
      ).toEqual({ passwordSet: true });
    });

    it('resets a stale persisted userLoggedIn on rehydrate', () => {
      const userTransform = persistConfig.transforms[0] as Transform<
        unknown,
        unknown
      > & {
        out: (state: Record<string, unknown>) => Record<string, unknown>;
      };

      // Older builds persisted userLoggedIn: true. Resetting it on read keeps
      // the first rehydrate after upgrade from claiming the wallet is
      // unlocked while it is still locked.
      expect(
        userTransform.out({ userLoggedIn: true, passwordSet: true }),
      ).toEqual({
        passwordSet: true,
        userLoggedIn: false,
        initialScreen: '',
        isAuthChecked: false,
        appServicesReady: false,
        moneySplashSeen: false,
        vbaSplashSeen: false,
      });
    });

    it('does not backfill moneySplashSeen from moneyOnboardingSeen', () => {
      const userTransform = persistConfig.transforms[0] as Transform<
        unknown,
        unknown
      > & {
        out: (state: Record<string, unknown>) => Record<string, unknown>;
      };

      expect(
        userTransform.out({
          userLoggedIn: false,
          moneyOnboardingSeen: true,
          passwordSet: true,
        }),
      ).toEqual(
        expect.objectContaining({
          moneyOnboardingSeen: true,
          moneySplashSeen: false,
        }),
      );
    });

    it('keeps an explicit moneySplashSeen false', () => {
      const userTransform = persistConfig.transforms[0] as Transform<
        unknown,
        unknown
      > & {
        out: (state: Record<string, unknown>) => Record<string, unknown>;
      };

      expect(
        userTransform.out({
          userLoggedIn: false,
          moneyOnboardingSeen: true,
          moneySplashSeen: false,
          passwordSet: true,
        }),
      ).toEqual(expect.objectContaining({ moneySplashSeen: false }));
    });

    it('defaults moneySplashSeen to false for a new state', () => {
      const userTransform = persistConfig.transforms[0] as Transform<
        unknown,
        unknown
      > & {
        out: (state: Record<string, unknown>) => Record<string, unknown>;
      };

      expect(
        userTransform.out({ userLoggedIn: false, passwordSet: true }),
      ).toEqual(expect.objectContaining({ moneySplashSeen: false }));
    });

    it('defaults vbaSplashSeen to false and keeps a persisted true', () => {
      const userTransform = persistConfig.transforms[0] as Transform<
        unknown,
        unknown
      > & {
        out: (state: Record<string, unknown>) => Record<string, unknown>;
      };

      expect(
        userTransform.out({ userLoggedIn: false, passwordSet: true }),
      ).toEqual(expect.objectContaining({ vbaSplashSeen: false }));
      expect(
        userTransform.out({
          userLoggedIn: false,
          passwordSet: true,
          vbaSplashSeen: true,
        }),
      ).toEqual(expect.objectContaining({ vbaSplashSeen: true }));
    });

    it('has onboarding transform configured', () => {
      const onboardingTransform = persistConfig.transforms[1] as Transform<
        unknown,
        unknown
      > & { whitelist?: string[] };
      expect(onboardingTransform.whitelist).toEqual(['onboarding']);
    });

    it('has card transform configured', () => {
      const cardTransform = persistConfig.transforms[2] as Transform<
        unknown,
        unknown
      > & { whitelist?: string[] };
      expect(cardTransform.whitelist).toEqual(['card']);
    });

    it('does not persist the last Immersve setup step', () => {
      const cardTransform = persistConfig.transforms[2] as Transform<
        unknown,
        unknown
      > & {
        in: (state: Record<string, unknown>) => Record<string, unknown>;
        out: (state: Record<string, unknown>) => Record<string, unknown>;
      };

      expect(
        cardTransform.in({ immersveLastSetupStep: 'kyc', isDaimoDemo: false }),
      ).toEqual({ isDaimoDemo: false });
      expect(cardTransform.out({ isDaimoDemo: false })).toEqual(
        expect.objectContaining({ immersveLastSetupStep: null }),
      );
    });

    it('has bridge transform configured', () => {
      const bridgeTransform = persistConfig.transforms[3] as Transform<
        unknown,
        unknown
      > & { whitelist?: string[] };
      expect(bridgeTransform.whitelist).toEqual(['bridge']);
    });

    it('does not persist advanced order session settings', () => {
      const bridgeTransform = persistConfig.transforms[3] as Transform<
        unknown,
        unknown
      > & {
        in: (state: Record<string, unknown>) => Record<string, unknown>;
      };

      expect(
        bridgeTransform.in({
          sourceAmount: '1',
          limitOrderCostTolerance: '3',
          limitOrderExpirationMinutes: 10080,
          limitOrderMarketComparison: undefined,
          recurringPriceTolerance: '2',
        }),
      ).toEqual({
        sourceAmount: '1',
        limitOrderMarketComparison: undefined,
      });
    });

    it('clears advanced order settings on rehydrate', () => {
      const bridgeTransform = persistConfig.transforms[3] as Transform<
        unknown,
        unknown
      > & {
        out: (state: Record<string, unknown>) => Record<string, unknown>;
      };

      expect(
        bridgeTransform.out({
          sourceAmount: '1',
          limitOrderCostTolerance: '3',
          limitOrderExpirationMinutes: 10080,
          recurringPriceTolerance: '2',
        }),
      ).toEqual({
        sourceAmount: '1',
        limitOrderCostTolerance: undefined,
        limitOrderExpirationMinutes: undefined,
        recurringPriceTolerance: undefined,
      });
    });
  });

  describe('createPersistController', () => {
    beforeEach(() => {
      jest.clearAllMocks();
      (Device.isIos as jest.Mock).mockReturnValue(true);
    });

    it('should return a debounced function', () => {
      // Act
      const persistController = createPersistController(100);

      // Assert
      expect(persistController).toBeInstanceOf(Function);
    });

    it('should use default debounce time of 200ms when not specified', () => {
      // Act
      const persistController = createPersistController();

      // Assert
      expect(persistController).toBeInstanceOf(Function);
      // Note: We can't easily test the actual debounce time due to mocking
      // but we can verify the function is created correctly
    });

    it('should persist filtered state to filesystem storage', async () => {
      // Arrange
      const mockSetItem = jest
        .spyOn(ControllerStorage, 'setItem')
        .mockResolvedValue();
      const persistController = createPersistController();
      const filteredState = { vault: 'encrypted_data' };
      const controllerName = 'KeyringController';

      // Act
      await persistController(filteredState, controllerName);

      // Assert
      expect(mockSetItem).toHaveBeenCalledWith(
        'persist:KeyringController',
        JSON.stringify(filteredState),
      );
    });

    it('should log successful persistence', async () => {
      // Arrange
      jest.spyOn(ControllerStorage, 'setItem').mockResolvedValue();
      const persistController = createPersistController();
      const filteredState = { privacyMode: false };
      const controllerName = 'PreferencesController';

      // Act
      await persistController(filteredState, controllerName);

      // Assert
      expect(Logger.log).toHaveBeenCalledWith(
        'PreferencesController state persisted successfully',
      );
    });

    it('should handle persistence errors gracefully', async () => {
      // Arrange
      const persistError = new Error('Storage failed');
      jest.spyOn(ControllerStorage, 'setItem').mockRejectedValue(persistError);
      const persistController = createPersistController();
      const filteredState = { data: 'test' };
      const controllerName = 'NetworkController';

      // Act & Assert - should not throw
      await expect(
        persistController(filteredState, controllerName),
      ).resolves.toBeUndefined();

      // Assert error logging
      expect(Logger.error).toHaveBeenCalledWith(persistError, {
        message: 'Failed to persist NetworkController state',
      });
    });

    it('should work with different controller names and states', async () => {
      // Arrange
      const mockSetItem = jest
        .spyOn(ControllerStorage, 'setItem')
        .mockResolvedValue();
      const persistController = createPersistController(50);

      const testCases = [
        { state: { tokens: [] }, controller: 'TokensController' },
        { state: { networks: {} }, controller: 'NetworkController' },
        { state: { accounts: [] }, controller: 'AccountsController' },
      ];

      // Act & Assert
      for (const testCase of testCases) {
        await persistController(testCase.state, testCase.controller);

        expect(mockSetItem).toHaveBeenCalledWith(
          `persist:${testCase.controller}`,
          JSON.stringify(testCase.state),
        );
        expect(Logger.log).toHaveBeenCalledWith(
          `${testCase.controller} state persisted successfully`,
        );
      }
    });

    it('should handle complex state objects correctly', async () => {
      // Arrange
      const mockSetItem = jest
        .spyOn(ControllerStorage, 'setItem')
        .mockResolvedValue();
      const persistController = createPersistController();

      const complexState = {
        nested: {
          data: {
            array: [1, 2, 3],
            boolean: true,
            null: null,
            string: 'test',
          },
        },
        emptyObject: {},
        emptyArray: [],
      };
      const controllerName = 'ComplexController';

      // Act
      await persistController(complexState, controllerName);

      // Assert
      expect(mockSetItem).toHaveBeenCalledWith(
        'persist:ComplexController',
        JSON.stringify(complexState),
      );
    });
  });
});
