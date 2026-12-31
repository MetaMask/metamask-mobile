import { generateStateLogs, downloadStateLogs } from '.';
import RNFS from 'react-native-fs';
import Share from 'react-native-share';
import {
  getApplicationName,
  getBuildNumber,
  getVersion,
} from 'react-native-device-info';
import Device from '../../util/device';
import Logger from '../../util/Logger';
import initialRootState, {
  backgroundState,
} from '../../util/test/initial-root-state';
import { merge } from 'lodash';
import Engine from '../../core/Engine';
import { SecretType } from '@metamask/seedless-onboarding-controller';
import { KeyringObject, KeyringTypes } from '@metamask/keyring-controller';
import {
  Controller as AuthenticationController,
  type AuthenticationControllerMessenger,
  type AuthenticationControllerState,
} from '@metamask/profile-sync-controller/auth';
import { BaseController } from '@metamask/base-controller';
import { AssetsController } from '@metamask/assets-controller';
import { Platform } from '@metamask/profile-sync-controller/sdk';
import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  type MessengerActions,
  type MessengerEvents,
  type MockAnyNamespace,
} from '@metamask/messenger';
import { analytics } from '../analytics/analytics';

jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/mock/path',
  writeFile: jest.fn(),
}));

jest.mock('react-native-share', () => ({
  open: jest.fn(),
}));

jest.mock('react-native-device-info', () => ({
  getApplicationName: jest.fn(),
  getBuildNumber: jest.fn(),
  getVersion: jest.fn(),
}));

jest.mock('../../util/device', () => ({
  isIos: jest.fn(),
  isAndroid: jest.fn(),
}));

jest.mock('../../util/Logger', () => ({
  error: jest.fn(),
}));

jest.mock('../../core/Engine', () => ({
  context: {
    KeyringController: {
      state: {
        keyrings: ['keyring1', 'keyring2'],
        isUnlocked: true,
      },
    },
    SeedlessOnboardingController: {
      state: {},
    },
  },
}));

// Mock analytics module (path must match what MetaMetrics imports: ../../util/analytics/analytics from core/Analytics)
jest.mock('../analytics/analytics', () => ({
  analytics: {
    isEnabled: jest.fn(() => false),
    trackEvent: jest.fn(),
    optIn: jest.fn().mockResolvedValue(undefined),
    optOut: jest.fn().mockResolvedValue(undefined),
    getAnalyticsId: jest.fn().mockResolvedValue('test-analytics-id'),
    identify: jest.fn(),
    trackView: jest.fn(),
    isOptedIn: jest.fn().mockResolvedValue(false),
  },
}));

jest.mock(
  '../../core/Engine/controllers/remote-feature-flag-controller/utils',
  () => ({
    getFeatureFlagAppEnvironment: jest.fn(() => 'Development'),
    getFeatureFlagAppDistribution: jest.fn(() => 'Main'),
  }),
);

describe('logs :: generateStateLogs', () => {
  beforeEach(() => {
    Engine.context.KeyringController.state = {
      keyrings: [
        {
          accounts: ['0x1'],
          type: KeyringTypes.hd,
          metadata: { id: 'keyring1', name: '' },
        },
        {
          accounts: ['0x2'],
          type: KeyringTypes.simple,
          metadata: { id: 'keyring2', name: '' },
        },
      ] as KeyringObject[],
      isUnlocked: true,
      vault: undefined,
    };
    Engine.context.SeedlessOnboardingController.state = {
      socialBackupsMetadata: [],
      isSeedlessOnboardingUserAuthenticated: false,
      migrationVersion: 0,
    } as typeof Engine.context.SeedlessOnboardingController.state;
  });

  it('generates a valid json export', async () => {
    const mockStateInput = {
      appVersion: '1',
      buildNumber: '123',
      metaMetricsId: '6D796265-7374-4953-6D65-74616D61736B',
      engine: {
        backgroundState: {
          ...backgroundState,
          KeyringController: {
            vault: 'vault mock',
          },
        },
      },
    };
    const logs = generateStateLogs(mockStateInput);

    const parsedLogs = JSON.parse(logs);
    expect(parsedLogs.appVersion).toBe('1');
    expect(parsedLogs.buildNumber).toBe('123');
    expect(parsedLogs.metaMetricsId).toBe(
      '6D796265-7374-4953-6D65-74616D61736B',
    );
    expect(parsedLogs.engine).toBeDefined();
    expect(parsedLogs.loggedIn).toBe(true);
  });

  it('excludes deleted controller states from logs', () => {
    const mockStateInput = {
      engine: {
        backgroundState: {
          ...backgroundState,
          NftController: { nfts: [] },
          TokensController: { tokens: [] },
          NftDetectionController: { detectedNfts: [] },
          PhishingController: { whitelist: [] },
          AssetsContractController: { assets: [] },
          DeFiPositionsController: { positions: [] },
          DeFiPositionsControllerV2: { positions: [] },
          PredictController: { predictions: [] },
          KeyringController: {
            vault: 'vault mock',
          },
        },
      },
    };

    const logs = generateStateLogs(mockStateInput);

    expect(logs.includes('NftController')).toBe(false);
    expect(logs.includes('TokensController')).toBe(false);
    expect(logs.includes('AssetsContractController')).toBe(false);
    expect(logs.includes('NftDetectionController')).toBe(false);
    expect(logs.includes('PhishingController')).toBe(false);
    expect(logs.includes('DeFiPositionsController')).toBe(false);
    expect(logs.includes('DeFiPositionsControllerV2')).toBe(false);
    expect(logs.includes('PredictController')).toBe(false);
    expect(logs.includes('CollectiblesController')).toBe(false);
    expect(logs.includes("vault: 'vault mock'")).toBe(false);
  });

  it('replaces CardController cardHomeData with a PII-free summary', () => {
    const mockStateInput = {
      engine: {
        backgroundState: {
          ...backgroundState,
          CardController: {
            ...backgroundState.CardController,
            cardHomeDataAddress: '0xfe0fc6e921ab1cce1ba40efd8ef63658583dc16d',
            cardHomeData: {
              card: { id: 'card-secret', lastFour: '1234' },
              primaryFundingAsset: {
                address: '0xusdctoken',
                walletAddress: '0xwallet',
                symbol: 'USDC',
              },
              fundingAssets: [{ address: '0x1' }, { address: '0x2' }],
              actions: [{ type: 'add_funds' }],
              alerts: [{ type: 'kyc_pending' }],
            },
            cardHomeDataStatus: 'success',
            cardHomeDataError: null,
          },
          KeyringController: {
            vault: 'vault mock',
          },
        },
      },
    };

    const logs = generateStateLogs(mockStateInput);
    const parsed = JSON.parse(logs);
    const card = parsed.engine.backgroundState.CardController;

    expect(card.cardHomeDataAddress).toBe(true);
    expect(card.cardHomeData).toStrictEqual({
      hasCard: true,
      hasPrimaryFundingAsset: true,
      fundingAssetCount: 2,
      actionTypes: ['add_funds'],
      alertTypes: ['kyc_pending'],
    });
    expect(logs.includes('0xfe0fc6e921ab1cce1ba40efd8ef63658583dc16d')).toBe(
      false,
    );
    expect(logs.includes('0xusdctoken')).toBe(false);
    expect(logs.includes('card-secret')).toBe(false);
  });

  it('keeps cardHomeData null when CardController has no cached data', () => {
    const mockStateInput = {
      engine: {
        backgroundState: {
          ...backgroundState,
          CardController: {
            ...backgroundState.CardController,
            cardHomeData: null,
            cardHomeDataAddress: null,
            cardHomeDataStatus: 'error',
            cardHomeDataError: {
              reason: 'no_evm_address',
              code: null,
              statusCode: null,
              at: 1,
            },
          },
          KeyringController: {
            vault: 'vault mock',
          },
        },
      },
    };

    const logs = generateStateLogs(mockStateInput);
    const card = JSON.parse(logs).engine.backgroundState.CardController;

    expect(card.cardHomeData).toBeNull();
    expect(card.cardHomeDataAddress).toBe(false);
    expect(card.cardHomeDataError).toStrictEqual({
      reason: 'no_evm_address',
      code: null,
      statusCode: null,
      at: 1,
    });
  });

  it('includes isUnlocked state from KeyringController', () => {
    const mockStateInput = {
      engine: {
        backgroundState: {
          ...backgroundState,
          KeyringController: {
            vault: 'vault mock',
          },
        },
      },
    };

    const logs = generateStateLogs(mockStateInput);
    const parsedLogs = JSON.parse(logs);

    expect(parsedLogs.engine.backgroundState.KeyringController.isUnlocked).toBe(
      true,
    );
  });

  it('sets vaultExists to true when vault has a value', () => {
    Engine.context.KeyringController.state = {
      keyrings: [
        {
          accounts: ['0x1'],
          type: KeyringTypes.hd,
          metadata: { id: 'keyring1', name: '' },
        },
      ] as KeyringObject[],
      isUnlocked: true,
      vault: 'some-vault-data',
    };

    const mockStateInput = {
      engine: {
        backgroundState: {
          ...backgroundState,
          KeyringController: {
            vault: 'vault mock',
          },
        },
      },
    };

    const logs = generateStateLogs(mockStateInput);
    const parsedLogs = JSON.parse(logs);

    expect(
      parsedLogs.engine.backgroundState.KeyringController.vaultExists,
    ).toBe(true);
  });

  it('sets vaultExists to false when vault is null', () => {
    Engine.context.KeyringController.state = {
      keyrings: [
        {
          accounts: ['0x1'],
          type: KeyringTypes.hd,
          metadata: { id: 'keyring1', name: '' },
        },
      ] as KeyringObject[],
      isUnlocked: true,
      // @ts-expect-error - testing null vault handling
      vault: null,
    };

    const mockStateInput = {
      engine: {
        backgroundState: {
          ...backgroundState,
          KeyringController: {
            vault: 'vault mock',
          },
        },
      },
    };

    const logs = generateStateLogs(mockStateInput);
    const parsedLogs = JSON.parse(logs);

    expect(
      parsedLogs.engine.backgroundState.KeyringController.vaultExists,
    ).toBe(false);
  });

  it('sets vaultExists to false when vault is undefined', () => {
    Engine.context.KeyringController.state = {
      keyrings: [
        {
          accounts: ['0x1'],
          type: KeyringTypes.hd,
          metadata: { id: 'keyring1', name: '' },
        },
      ] as KeyringObject[],
      isUnlocked: true,
      vault: undefined,
    };

    const mockStateInput = {
      engine: {
        backgroundState: {
          ...backgroundState,
          KeyringController: {
            vault: 'vault mock',
          },
        },
      },
    };

    const logs = generateStateLogs(mockStateInput);
    const parsedLogs = JSON.parse(logs);

    expect(
      parsedLogs.engine.backgroundState.KeyringController.vaultExists,
    ).toBe(false);
  });

  it('sets vaultExists to false when vault is empty string', () => {
    Engine.context.KeyringController.state = {
      keyrings: [
        {
          accounts: ['0x1'],
          type: KeyringTypes.hd,
          metadata: { id: 'keyring1', name: '' },
        },
      ] as KeyringObject[],
      isUnlocked: true,
      vault: '',
    };

    const mockStateInput = {
      engine: {
        backgroundState: {
          ...backgroundState,
          KeyringController: {
            vault: 'vault mock',
          },
        },
      },
    };

    const logs = generateStateLogs(mockStateInput);
    const parsedLogs = JSON.parse(logs);

    expect(
      parsedLogs.engine.backgroundState.KeyringController.vaultExists,
    ).toBe(false);
  });

  it('sets vaultExists to false when KeyringController state is undefined', () => {
    // @ts-expect-error - testing undefined state handling
    Engine.context.KeyringController.state = undefined;

    const mockStateInput = {
      engine: {
        backgroundState: {
          ...backgroundState,
          KeyringController: {
            vault: 'vault mock',
          },
        },
      },
    };

    const logs = generateStateLogs(mockStateInput);
    const parsedLogs = JSON.parse(logs);

    expect(
      parsedLogs.engine.backgroundState.KeyringController.vaultExists,
    ).toBe(false);
  });

  it('includes loggedIn parameter in generated logs', () => {
    const mockStateInput = {
      engine: {
        backgroundState: {
          ...backgroundState,
          KeyringController: {
            vault: 'vault mock',
          },
        },
      },
    };

    const logs = generateStateLogs(mockStateInput, false);
    const parsedLogs = JSON.parse(logs);

    expect(parsedLogs.loggedIn).toBe(false);
  });

  it('defaults loggedIn to true when not provided', () => {
    const mockStateInput = {
      engine: {
        backgroundState: {
          ...backgroundState,
          KeyringController: {
            vault: 'vault mock',
          },
        },
      },
    };

    const logs = generateStateLogs(mockStateInput);
    const parsedLogs = JSON.parse(logs);

    expect(parsedLogs.loggedIn).toBe(true);
  });

  it('generates extra logs if values added to the state object parameter', () => {
    const mockStateInput = {
      appVersion: '1',
      buildNumber: '123',
      metaMetricsId: '6D796265-7374-4953-6D65-74616D61736B',
      engine: {
        backgroundState: {
          ...backgroundState,
          KeyringController: {
            vault: 'vault mock',
          },
        },
      },
    };
    const logs = generateStateLogs(mockStateInput);

    expect(logs.includes('NftController')).toBe(false);
    expect(logs.includes('TokensController')).toBe(false);
    expect(logs.includes('AssetsContractController')).toBe(false);
    expect(logs.includes('TokenDetectionController')).toBe(false);
    expect(logs.includes('NftDetectionController')).toBe(false);
    expect(logs.includes('PhishingController')).toBe(false);
    expect(logs.includes("vault: 'vault mock'")).toBe(false);
    expect(logs.includes('appVersion')).toBe(true);
    expect(logs.includes('buildNumber')).toBe(true);
    expect(logs.includes('metaMetricsId')).toBe(true);
  });

  describe('Sanitized SeedlessOnboardingController State', () => {
    beforeEach(() => {
      Engine.context.SeedlessOnboardingController.state = {
        socialBackupsMetadata: [],
        isSeedlessOnboardingUserAuthenticated: false,
        migrationVersion: 0,
      } as typeof Engine.context.SeedlessOnboardingController.state;
    });

    it('generates logs when SeedlessOnboardingController state is empty', () => {
      const mockStateInput = {
        appVersion: '1',
        buildNumber: '123',
        metaMetricsId: '6D796265-7374-4953-6D65-74616D61736B',
        engine: {
          backgroundState: {
            ...backgroundState,
            KeyringController: {
              vault: 'vault mock',
            },
          },
        },
      };
      const logs = generateStateLogs(mockStateInput);

      const logsObj = JSON.parse(logs);
      const {
        vault,
        vaultEncryptionKey,
        vaultEncryptionSalt,
        encryptedSeedlessEncryptionKey,
        encryptedKeyringEncryptionKey,
        metadataAccessToken,
        accessToken,
        refreshToken,
        revokeToken,
      } = logsObj.engine.backgroundState.SeedlessOnboardingController;

      expect(vault).toBe(false);
      expect(vaultEncryptionKey).toBe(false);
      expect(vaultEncryptionSalt).toBe(false);
      expect(encryptedSeedlessEncryptionKey).toBe(false);
      expect(encryptedKeyringEncryptionKey).toBe(false);
      expect(metadataAccessToken).toBe(false);
      expect(accessToken).toBe(false);
      expect(refreshToken).toBe(false);
      expect(revokeToken).toBe(false);
    });

    it('generates logs with sanitized SeedlessOnboardingController sensitive data', () => {
      Engine.context.SeedlessOnboardingController.state = {
        userId: 'userId',
        isSeedlessOnboardingUserAuthenticated: true,
        socialBackupsMetadata: [
          {
            type: SecretType.Mnemonic,
            keyringId: 'keyring1',
            hash: 'should not be in logs',
          },
          // @ts-expect-error - the test case is to test the input being not the expected
          null,
        ],
        nodeAuthTokens: [
          { nodeIndex: 1, authToken: 'authToken', nodePubKey: 'nodePubKey' },
          { nodeIndex: 2, authToken: 'authToken', nodePubKey: 'nodePubKey' },
          // @ts-expect-error - the test case is to test the input being not the expected
          null,
        ],

        vault: 'should be a boolean',
        vaultEncryptionKey: 'should be a boolean',
        vaultEncryptionSalt: 'should be a boolean',
        encryptedSeedlessEncryptionKey: 'should be a boolean',
        encryptedKeyringEncryptionKey: 'should be a boolean',
        metadataAccessToken: 'should be a boolean',
        accessToken: 'should be a boolean',
        refreshToken: 'should be a boolean',
        revokeToken: 'should be a boolean',
      };

      const mockStateInput = {
        appVersion: '1',
        buildNumber: '123',
        metaMetricsId: '6D796265-7374-4953-6D65-74616D61736B',
        engine: {
          backgroundState: {
            ...backgroundState,
            KeyringController: {
              vault: 'vault mock',
            },
          },
        },
      };
      const logs = generateStateLogs(mockStateInput);

      const logsObj = JSON.parse(logs);
      const {
        vault,
        vaultEncryptionKey,
        vaultEncryptionSalt,
        encryptedSeedlessEncryptionKey,
        encryptedKeyringEncryptionKey,
        metadataAccessToken,
        accessToken,
        refreshToken,
        revokeToken,
        nodeAuthTokens,
        socialBackupsMetadata,
      } = logsObj.engine.backgroundState.SeedlessOnboardingController;

      expect(nodeAuthTokens[0].nodeIndex).toBe(1);
      expect(nodeAuthTokens[0].authToken).toBe(undefined);

      expect(socialBackupsMetadata[0].keyringId).toBe('keyring1');
      expect(socialBackupsMetadata[0].hash).toBe(undefined);
      expect(vault).toBe(true);
      expect(vaultEncryptionKey).toBe(true);
      expect(vaultEncryptionSalt).toBe(true);
      expect(encryptedSeedlessEncryptionKey).toBe(true);
      expect(encryptedKeyringEncryptionKey).toBe(true);
      expect(metadataAccessToken).toBe(true);
      expect(accessToken).toBe(true);
      expect(refreshToken).toBe(true);
      expect(revokeToken).toBe(true);

      const parsedLogs = JSON.parse(logs);
      expect(parsedLogs.appVersion).toBe('1');
      expect(parsedLogs.buildNumber).toBe('123');
      expect(parsedLogs.engine).toBeDefined();
      expect(
        parsedLogs.engine.backgroundState.SeedlessOnboardingController.vault,
      ).toBe(true);
      expect(parsedLogs.loggedIn).toBe(true);
    });

    it('includes authConnection fields in sanitized state', () => {
      Engine.context.SeedlessOnboardingController.state = {
        authConnection:
          'google' as typeof Engine.context.SeedlessOnboardingController.state.authConnection,
        authConnectionId: 'connection-id-123',
        authPubKey: 'pub-key-123',
        userId: 'user-123',
        socialBackupsMetadata: [],
        isSeedlessOnboardingUserAuthenticated: false,
        migrationVersion: 0,
      } as typeof Engine.context.SeedlessOnboardingController.state;

      const mockStateInput = {
        engine: {
          backgroundState: {
            ...backgroundState,
            KeyringController: {
              vault: 'vault mock',
            },
          },
        },
      };

      const logs = generateStateLogs(mockStateInput);
      const parsedLogs = JSON.parse(logs);

      expect(
        parsedLogs.engine.backgroundState.SeedlessOnboardingController
          .authConnection,
      ).toBe('google');
      expect(
        parsedLogs.engine.backgroundState.SeedlessOnboardingController
          .authConnectionId,
      ).toBe('connection-id-123');
      expect(
        parsedLogs.engine.backgroundState.SeedlessOnboardingController
          .authPubKey,
      ).toBe('pub-key-123');
      expect(
        parsedLogs.engine.backgroundState.SeedlessOnboardingController.userId,
      ).toBe('user-123');
    });

    it('handles SeedlessOnboardingController state being null', () => {
      // @ts-expect-error - testing null state handling
      Engine.context.SeedlessOnboardingController.state = null;

      const mockStateInput = {
        engine: {
          backgroundState: {
            ...backgroundState,
            KeyringController: {
              vault: 'vault mock',
            },
          },
        },
      };

      const logs = generateStateLogs(mockStateInput);
      const parsedLogs = JSON.parse(logs);

      expect(
        parsedLogs.engine.backgroundState.SeedlessOnboardingController.vault,
      ).toBe(false);
      expect(
        parsedLogs.engine.backgroundState.SeedlessOnboardingController
          .socialBackupsMetadata,
      ).toEqual([]);
      expect(
        parsedLogs.engine.backgroundState.SeedlessOnboardingController
          .nodeAuthTokens,
      ).toEqual([]);
    });

    it('handles SeedlessOnboardingController state being undefined', () => {
      // @ts-expect-error - testing undefined state handling
      Engine.context.SeedlessOnboardingController.state = undefined;

      const mockStateInput = {
        engine: {
          backgroundState: {
            ...backgroundState,
            KeyringController: {
              vault: 'vault mock',
            },
          },
        },
      };

      const logs = generateStateLogs(mockStateInput);
      const parsedLogs = JSON.parse(logs);

      expect(
        parsedLogs.engine.backgroundState.SeedlessOnboardingController.vault,
      ).toBe(false);
      expect(
        parsedLogs.engine.backgroundState.SeedlessOnboardingController
          .socialBackupsMetadata,
      ).toEqual([]);
      expect(
        parsedLogs.engine.backgroundState.SeedlessOnboardingController
          .nodeAuthTokens,
      ).toEqual([]);
    });

    it('filters out sensitive data from socialBackupsMetadata', () => {
      Engine.context.SeedlessOnboardingController.state = {
        socialBackupsMetadata: [
          {
            type: SecretType.Mnemonic,
            keyringId: 'keyring1',
            hash: 'sensitive-hash',
          },
          {
            type: SecretType.PrivateKey,
            keyringId: 'keyring2',
            hash: 'another-hash',
          },
        ],
        isSeedlessOnboardingUserAuthenticated: false,
      } as typeof Engine.context.SeedlessOnboardingController.state;

      const mockStateInput = {
        engine: {
          backgroundState: {
            ...backgroundState,
            KeyringController: {
              vault: 'vault mock',
            },
          },
        },
      };

      const logs = generateStateLogs(mockStateInput);
      const parsedLogs = JSON.parse(logs);

      expect(
        parsedLogs.engine.backgroundState.SeedlessOnboardingController
          .socialBackupsMetadata,
      ).toEqual([
        { type: SecretType.Mnemonic, keyringId: 'keyring1' },
        { type: SecretType.PrivateKey, keyringId: 'keyring2' },
      ]);
    });

    it('filters out sensitive data from nodeAuthTokens', () => {
      Engine.context.SeedlessOnboardingController.state = {
        nodeAuthTokens: [
          {
            nodeIndex: 1,
            nodePubKey: 'pub-key-1',
            authToken: 'sensitive-token-1',
          },
          {
            nodeIndex: 2,
            nodePubKey: 'pub-key-2',
            authToken: 'sensitive-token-2',
          },
        ],
        socialBackupsMetadata: [],
        isSeedlessOnboardingUserAuthenticated: false,
        migrationVersion: 0,
      } as typeof Engine.context.SeedlessOnboardingController.state;

      const mockStateInput = {
        engine: {
          backgroundState: {
            ...backgroundState,
            KeyringController: {
              vault: 'vault mock',
            },
          },
        },
      };

      const logs = generateStateLogs(mockStateInput);
      const parsedLogs = JSON.parse(logs);

      expect(
        parsedLogs.engine.backgroundState.SeedlessOnboardingController
          .nodeAuthTokens,
      ).toEqual([
        { nodeIndex: 1, nodePubKey: 'pub-key-1' },
        { nodeIndex: 2, nodePubKey: 'pub-key-2' },
      ]);
    });

    it('handles empty arrays in socialBackupsMetadata and nodeAuthTokens', () => {
      Engine.context.SeedlessOnboardingController.state = {
        socialBackupsMetadata: [],
        nodeAuthTokens: [],
        isSeedlessOnboardingUserAuthenticated: false,
        migrationVersion: 0,
      } as typeof Engine.context.SeedlessOnboardingController.state;

      const mockStateInput = {
        engine: {
          backgroundState: {
            ...backgroundState,
            KeyringController: {
              vault: 'vault mock',
            },
          },
        },
      };

      const logs = generateStateLogs(mockStateInput);
      const parsedLogs = JSON.parse(logs);

      expect(
        parsedLogs.engine.backgroundState.SeedlessOnboardingController
          .socialBackupsMetadata,
      ).toEqual([]);
      expect(
        parsedLogs.engine.backgroundState.SeedlessOnboardingController
          .nodeAuthTokens,
      ).toEqual([]);
    });
  });

  describe('includeInStateLogs metadata', () => {
    const stateLogsMetadata = (
      includeInStateLogs: boolean | ((value: never) => unknown),
    ) => ({
      includeInStateLogs,
      persist: true,
      includeInDebugSnapshot: false,
      usedInUi: true,
    });

    const setControllerMetadata = (
      controllerName: 'QrSyncController' | 'CardController' | 'PerpsController',
      metadata: Record<string, ReturnType<typeof stateLogsMetadata>>,
    ) => {
      Reflect.set(Engine.context, controllerName, { metadata });
    };

    const generateParsedLogs = (controllerStates: Record<string, unknown>) =>
      JSON.parse(
        generateStateLogs({
          engine: {
            backgroundState: { ...backgroundState, ...controllerStates },
          },
        }),
      ).engine.backgroundState;

    afterEach(() => {
      Reflect.deleteProperty(Engine.context, 'QrSyncController');
      Reflect.deleteProperty(Engine.context, 'CardController');
      Reflect.deleteProperty(Engine.context, 'PerpsController');
      Reflect.deleteProperty(Engine.context, 'AuthenticationController');
      Reflect.deleteProperty(Engine.context, 'AssetsController');
    });

    it.each([
      ['accountState', { totalBalance: 'sensitive-value' }],
      [
        'perpsBalances',
        { 'sensitive-value': { totalBalance: 'sensitive-value' } },
      ],
      [
        'withdrawalRequests',
        [{ accountAddress: 'sensitive-value', txHash: 'sensitive-value' }],
      ],
      [
        'depositRequests',
        [{ accountAddress: 'sensitive-value', txHash: 'sensitive-value' }],
      ],
      ['perpsAccess', { address: 'sensitive-value' }],
    ])(
      'omits PerpsController %s even when metadata includes it in state logs',
      (key, value) => {
        setControllerMetadata('PerpsController', {
          [key]: stateLogsMetadata(true),
        });

        const logs = generateParsedLogs({ PerpsController: { [key]: value } });

        expect(logs).not.toHaveProperty(['PerpsController', key]);
        expect(JSON.stringify(logs)).not.toContain('sensitive-value');
      },
    );

    it('drops fields marked false and applies sanitizer functions', () => {
      setControllerMetadata('QrSyncController', {
        status: stateLogsMetadata(true),
        otp: stateLogsMetadata(false),
        session: stateLogsMetadata((session: { id: string }) => ({
          hasSession: Boolean(session.id),
        })),
      });

      const logs = generateParsedLogs({
        QrSyncController: {
          status: 'idle',
          otp: 'sensitive-otp',
          session: { id: 'sensitive-session-id' },
        },
      });

      expect(logs.QrSyncController).toStrictEqual({
        status: 'idle',
        session: { hasSession: true },
      });
    });

    const getAssetsControllerMetadata = () => {
      let capturedMetadata: Record<string, unknown> | undefined;
      class MetadataExtractor extends BaseController<never, never, never> {
        constructor(opts: { metadata: Record<string, unknown> }) {
          super(opts as never);
          capturedMetadata = opts.metadata;
          throw new Error('METADATA_EXTRACTED');
        }
      }

      Object.setPrototypeOf(AssetsController, MetadataExtractor);
      try {
        // eslint-disable-next-line no-new
        new (AssetsController as unknown as new (opts: unknown) => unknown)({
          messenger: {
            registerActionHandler: () => undefined,
            registerInitialEventPayload: () => undefined,
          },
        });
      } catch (error) {
        if ((error as Error).message !== 'METADATA_EXTRACTED') {
          throw error;
        }
      } finally {
        Object.setPrototypeOf(AssetsController, BaseController);
      }

      return capturedMetadata;
    };

    it('exports AssetsController asset fields using real controller metadata', () => {
      const metadata = getAssetsControllerMetadata();
      expect(metadata).toMatchObject({
        assetsInfo: expect.objectContaining({ includeInStateLogs: true }),
        assetsBalance: expect.objectContaining({ includeInStateLogs: true }),
        assetsPrice: expect.objectContaining({ includeInStateLogs: true }),
        customAssets: expect.objectContaining({ includeInStateLogs: true }),
        assetPreferences: expect.objectContaining({
          includeInStateLogs: true,
        }),
        selectedCurrency: expect.objectContaining({
          includeInStateLogs: true,
        }),
        assetsLoadingStatus: expect.objectContaining({
          includeInStateLogs: true,
        }),
        assetsBackgroundLoadingStatus: expect.objectContaining({
          includeInStateLogs: true,
        }),
      });

      Reflect.set(Engine.context, 'AssetsController', { metadata });

      try {
        const assetsControllerState = {
          assetsInfo: { 'eip155:1/slip44:60': { symbol: 'ETH', decimals: 18 } },
          assetsBalance: {
            'account-1': { 'eip155:1/slip44:60': { amount: '1.5' } },
          },
          assetsPrice: { 'eip155:1/slip44:60': { price: 3000 } },
          customAssets: { 'account-1': ['eip155:1/erc20:0xabc'] },
          assetPreferences: { 'eip155:1/erc20:0xdef': { hidden: true } },
          selectedCurrency: 'usd',
          assetsLoadingStatus: { isLoading: false },
          assetsBackgroundLoadingStatus: { isLoading: false },
        };

        const logs = generateParsedLogs({
          AssetsController: assetsControllerState,
        });

        expect(logs.AssetsController).toStrictEqual(assetsControllerState);
      } finally {
        Reflect.deleteProperty(Engine.context, 'AssetsController');
      }
    });

    it('keeps controller state unchanged when the controller has no metadata', () => {
      const logs = generateParsedLogs({
        QrSyncController: { otp: 'unchanged' },
      });

      expect(logs.QrSyncController).toStrictEqual({ otp: 'unchanged' });
    });

    it('keeps the CardController cardHomeData summary while dropping fields marked false', () => {
      setControllerMetadata('CardController', {
        isAuthenticated: stateLogsMetadata(true),
        cardHomeData: stateLogsMetadata(false),
        cardHomeDataAddress: stateLogsMetadata(false),
        cardLinks: stateLogsMetadata(false),
      });

      const logs = generateParsedLogs({
        CardController: {
          isAuthenticated: true,
          cardHomeData: {
            card: { id: 'card-id' },
            fundingAssets: [],
            actions: [],
            alerts: [],
          },
          cardHomeDataAddress: '0xabc',
          cardLinks: [{ linkedAccountRef: '0xsecret' }],
        },
      });

      expect(logs.CardController).toStrictEqual({
        isAuthenticated: true,
        cardHomeData: {
          hasCard: true,
          hasPrimaryFundingAsset: false,
          fundingAssetCount: 0,
          actionTypes: [],
          alertTypes: [],
        },
        cardHomeDataAddress: true,
      });
    });

    it('keeps AuthenticationController profile IDs and redacts tokens', () => {
      const rootMessenger = new Messenger<
        MockAnyNamespace,
        MessengerActions<AuthenticationControllerMessenger>,
        MessengerEvents<AuthenticationControllerMessenger>
      >({ namespace: MOCK_ANY_NAMESPACE });
      rootMessenger.registerActionHandler('KeyringController:getState', () => ({
        isUnlocked: false,
        keyrings: [],
      }));
      const messenger: AuthenticationControllerMessenger = new Messenger({
        namespace: 'AuthenticationController',
        parent: rootMessenger,
      });
      rootMessenger.delegate({
        actions: ['KeyringController:getState'],
        events: ['KeyringController:lock', 'KeyringController:unlock'],
        messenger,
      });
      Engine.context.AuthenticationController = new AuthenticationController({
        messenger,
        metametrics: {
          agent: Platform.MOBILE,
          getMetaMetricsId: () => 'metametrics-id',
        },
      });
      const authenticationControllerState: AuthenticationControllerState = {
        isSignedIn: true,
        needsProfilePairing: false,
        needsSocialPairing: false,
        srpSessionData: {
          'entropy-source-id': {
            token: {
              accessToken: 'sensitive-access-token',
              expiresIn: 3600,
              obtainedAt: 1700000000000,
            },
            profile: {
              identifierId: 'identifier-id',
              profileId: 'profile-id',
              canonicalProfileId: 'canonical-profile-id',
              metaMetricsId: 'profile-metametrics-id',
              pairedIdentifierIds: [
                { id: 'paired-identifier-id', type: 'SRP' },
              ],
            },
          },
        },
        enrolledCredentials: [
          {
            id: 'email_otp',
            type: 'email_otp',
            status: 'active',
            enrolledAt: 1700000000000,
            email: 'user@example.com',
            verified: true,
          },
        ],
      };

      const logs = generateParsedLogs({
        AuthenticationController: authenticationControllerState,
      });

      expect(logs.AuthenticationController).toStrictEqual({
        isSignedIn: true,
        needsProfilePairing: false,
        needsSocialPairing: false,
        srpSessionData: {
          'entropy-source-id': {
            token: { expiresIn: 3600, obtainedAt: 1700000000000 },
            profile: {
              identifierId: 'identifier-id',
              profileId: 'profile-id',
              canonicalProfileId: 'canonical-profile-id',
              metaMetricsId: 'profile-metametrics-id',
            },
          },
        },
        enrolledCredentials: [
          { type: 'email_otp', status: 'active', enrolledAt: 1700000000000 },
        ],
      });
    });
  });
});

describe('logs :: downloadStateLogs', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('generates and shares logs on iOS', async () => {
    (getApplicationName as jest.Mock).mockResolvedValue('TestApp');
    (getVersion as jest.Mock).mockResolvedValue('1.0.0');
    (getBuildNumber as jest.Mock).mockResolvedValue('100');
    (Device.isIos as jest.Mock).mockReturnValue(true);

    const mockStateInput = merge({}, initialRootState, {
      engine: {
        backgroundState: {
          ...backgroundState,
          KeyringController: {
            vault: 'vault mock',
          },
        },
      },
    });

    await downloadStateLogs(mockStateInput);

    expect(RNFS.writeFile).toHaveBeenCalledWith(
      '/mock/path/state-logs-v1.0.0-(100).json',
      expect.any(String),
      'utf8',
    );
    expect(Share.open).toHaveBeenCalledWith({
      subject: 'TestApp State logs -  v1.0.0 (100)',
      title: 'TestApp State logs -  v1.0.0 (100)',
      url: 'file:///mock/path/state-logs-v1.0.0-(100).json',
      filename: 'state-logs-v1.0.0-(100).json',
      type: 'application/json',
      failOnCancel: false,
    });
  });

  it('generates and shares logs as a file on Android', async () => {
    (getApplicationName as jest.Mock).mockResolvedValue('TestApp');
    (getVersion as jest.Mock).mockResolvedValue('1.0.0');
    (getBuildNumber as jest.Mock).mockResolvedValue('100');
    (Device.isIos as jest.Mock).mockReturnValue(false);
    (Device.isAndroid as jest.Mock).mockReturnValue(true);

    const mockStateInput = merge({}, initialRootState, {
      engine: {
        backgroundState: {
          ...backgroundState,
          KeyringController: {
            vault: 'vault mock',
          },
        },
      },
    });

    await downloadStateLogs(mockStateInput);

    // The logs are written to disk and the real file is shared, so that the
    // Android share sheet offers a save/download option (issue #24359).
    expect(RNFS.writeFile).toHaveBeenCalledWith(
      '/mock/path/state-logs-v1.0.0-(100).json',
      expect.any(String),
      'utf8',
    );
    expect(Share.open).toHaveBeenCalledWith({
      subject: 'TestApp State logs -  v1.0.0 (100)',
      title: 'TestApp State logs -  v1.0.0 (100)',
      url: 'file:///mock/path/state-logs-v1.0.0-(100).json',
      filename: 'state-logs-v1.0.0-(100).json',
      type: 'application/json',
      failOnCancel: false,
    });
  });

  it('logs error when state is null during log generation', async () => {
    (getApplicationName as jest.Mock).mockResolvedValue('TestApp');
    (getVersion as jest.Mock).mockResolvedValue('1.0.0');
    (getBuildNumber as jest.Mock).mockResolvedValue('100');
    (Device.isIos as jest.Mock).mockReturnValue(true);

    const mockStateInput = null;

    //@ts-expect-error - the test case is to test the input being not the expected
    await downloadStateLogs(mockStateInput);

    expect(Logger.error).toHaveBeenCalledWith(
      expect.any(Error),
      'State log error',
    );
  });

  it('logs error when file writing fails on iOS', async () => {
    (getApplicationName as jest.Mock).mockResolvedValue('TestApp');
    (getVersion as jest.Mock).mockResolvedValue('1.0.0');
    (getBuildNumber as jest.Mock).mockResolvedValue('100');
    (Device.isIos as jest.Mock).mockReturnValue(true);
    (RNFS.writeFile as jest.Mock).mockRejectedValue(
      new Error('File write error'),
    );

    const mockStateInput = merge({}, initialRootState, {
      engine: {
        backgroundState: {
          ...backgroundState,
          KeyringController: {
            vault: 'vault mock',
          },
        },
      },
    });

    await downloadStateLogs(mockStateInput);

    expect(Logger.error).toHaveBeenCalledWith(
      expect.any(Error),
      'State log error',
    );
  });

  it('logs error when sharing fails', async () => {
    (getApplicationName as jest.Mock).mockResolvedValue('TestApp');
    (getVersion as jest.Mock).mockResolvedValue('1.0.0');
    (getBuildNumber as jest.Mock).mockResolvedValue('100');
    (Device.isIos as jest.Mock).mockReturnValue(false);
    (Share.open as jest.Mock).mockRejectedValue(new Error('Share error'));

    const mockStateInput = merge({}, initialRootState, {
      engine: {
        backgroundState: {
          ...backgroundState,
          KeyringController: {
            vault: 'vault mock',
          },
        },
      },
    });

    await downloadStateLogs(mockStateInput);

    expect(Logger.error).toHaveBeenCalledWith(
      expect.any(Error),
      'State log error',
    );
  });

  it('includes loggedIn as false in generated logs', async () => {
    (getApplicationName as jest.Mock).mockResolvedValue('TestApp');
    (getVersion as jest.Mock).mockResolvedValue('1.0.0');
    (getBuildNumber as jest.Mock).mockResolvedValue('100');
    (Device.isIos as jest.Mock).mockReturnValue(false);

    const mockStateInput = merge({}, initialRootState, {
      engine: {
        backgroundState: {
          ...backgroundState,
          KeyringController: {
            vault: 'vault mock',
          },
        },
      },
    });

    await downloadStateLogs(mockStateInput, false);

    const [, writtenContent] = (RNFS.writeFile as jest.Mock).mock.calls[0];
    const jsonData = JSON.parse(writtenContent);
    expect(jsonData.loggedIn).toBe(false);
  });

  it('includes analytics id in logs when analytics is enabled', async () => {
    (getApplicationName as jest.Mock).mockResolvedValue('TestApp');
    (getVersion as jest.Mock).mockResolvedValue('1.0.0');
    (getBuildNumber as jest.Mock).mockResolvedValue('100');
    (Device.isIos as jest.Mock).mockReturnValue(false);
    (analytics.isEnabled as jest.Mock).mockReturnValue(true);

    const mockStateInput = merge({}, initialRootState, {
      engine: {
        backgroundState: {
          ...backgroundState,
          KeyringController: {
            vault: 'vault mock',
          },
        },
      },
    });

    await downloadStateLogs(mockStateInput);

    expect(analytics.getAnalyticsId).toHaveBeenCalled();

    const [, writtenContent] = (RNFS.writeFile as jest.Mock).mock.calls[0];
    const jsonData = JSON.parse(writtenContent);
    expect(jsonData.metaMetricsId).toBe('test-analytics-id');
  });

  it('excludes metametrics id when not opted in', async () => {
    (getApplicationName as jest.Mock).mockResolvedValue('TestApp');
    (getVersion as jest.Mock).mockResolvedValue('1.0.0');
    (getBuildNumber as jest.Mock).mockResolvedValue('100');
    (Device.isIos as jest.Mock).mockReturnValue(false);
    (analytics.isEnabled as jest.Mock).mockReturnValue(false);

    const mockStateInput = merge({}, initialRootState, {
      engine: {
        backgroundState: {
          ...backgroundState,
          KeyringController: {
            vault: 'vault mock',
          },
        },
      },
    });

    await downloadStateLogs(mockStateInput);

    const writeFileCalls = (RNFS.writeFile as jest.Mock).mock.calls;
    expect(writeFileCalls.length).toBeGreaterThan(0);
    const [, writtenContent] = writeFileCalls[0];
    const jsonData = JSON.parse(writtenContent);
    expect(jsonData).not.toHaveProperty('metaMetricsId');
  });

  it('includes remote feature flag environment in logs', async () => {
    // Given the device info and remote feature flag environment are set
    (getApplicationName as jest.Mock).mockResolvedValue('TestApp');
    (getVersion as jest.Mock).mockResolvedValue('1.0.0');
    (getBuildNumber as jest.Mock).mockResolvedValue('100');
    (Device.isIos as jest.Mock).mockReturnValue(false);

    const mockStateInput = merge({}, initialRootState, {
      engine: {
        backgroundState: {
          ...backgroundState,
          KeyringController: {
            vault: 'vault mock',
          },
        },
      },
    });

    // When downloadStateLogs is called
    await downloadStateLogs(mockStateInput);

    // Then the logs should include the remote feature flag environment
    const writeFileCalls = (RNFS.writeFile as jest.Mock).mock.calls;
    expect(writeFileCalls.length).toBeGreaterThan(0);
    const [, writtenContent] = writeFileCalls[0];
    const jsonData = JSON.parse(writtenContent);
    expect(jsonData.remoteFeatureFlagEnvironment).toBe('Development');
  });

  it('includes remote feature flag distribution in logs', async () => {
    // Given the device info and remote feature flag distribution are set
    (getApplicationName as jest.Mock).mockResolvedValue('TestApp');
    (getVersion as jest.Mock).mockResolvedValue('1.0.0');
    (getBuildNumber as jest.Mock).mockResolvedValue('100');
    (Device.isIos as jest.Mock).mockReturnValue(false);

    const mockStateInput = merge({}, initialRootState, {
      engine: {
        backgroundState: {
          ...backgroundState,
          KeyringController: {
            vault: 'vault mock',
          },
        },
      },
    });

    // When downloadStateLogs is called
    await downloadStateLogs(mockStateInput);

    // Then the logs should include the remote feature flag distribution
    const writeFileCalls = (RNFS.writeFile as jest.Mock).mock.calls;
    expect(writeFileCalls.length).toBeGreaterThan(0);
    const [, writtenContent] = writeFileCalls[0];
    const jsonData = JSON.parse(writtenContent);
    expect(jsonData.remoteFeatureFlagDistribution).toBe('Main');
  });

  it('includes OTA version in logs', async () => {
    (getApplicationName as jest.Mock).mockResolvedValue('TestApp');
    (getVersion as jest.Mock).mockResolvedValue('1.0.0');
    (getBuildNumber as jest.Mock).mockResolvedValue('100');
    (Device.isIos as jest.Mock).mockReturnValue(false);

    const mockStateInput = merge({}, initialRootState, {
      engine: {
        backgroundState: {
          ...backgroundState,
          KeyringController: {
            vault: 'vault mock',
          },
        },
      },
    });

    await downloadStateLogs(mockStateInput);

    const writeFileCalls = (RNFS.writeFile as jest.Mock).mock.calls;
    expect(writeFileCalls.length).toBeGreaterThan(0);
    const [, writtenContent] = writeFileCalls[0];
    const jsonData = JSON.parse(writtenContent);
    expect(jsonData.otaVersion).toBeDefined();
    expect(jsonData.runtimeVersion).toBeDefined();
  });
});
