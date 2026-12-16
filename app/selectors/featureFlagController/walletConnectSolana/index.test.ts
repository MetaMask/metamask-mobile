import { getVersion } from 'react-native-device-info';
import { selectWalletConnectSolanaEnabled } from '.';
import { FeatureFlagNames } from '../../../constants/featureFlags';
import mockedEngine from '../../../core/__mocks__/MockedEngine';
import { mockedEmptyFlagsState, mockedUndefinedFlagsState } from '../mocks';

jest.mock('../../../core/Engine', () => ({
  init: (): ReturnType<typeof mockedEngine.init> => mockedEngine.init(),
}));

jest.mock('react-native-device-info', () => ({
  getVersion: jest.fn().mockReturnValue('8.25.0'),
}));

jest.mock(
  '../../../core/Engine/controllers/remote-feature-flag-controller',
  () => ({
    isRemoteFeatureFlagOverrideActivated: false,
  }),
);

describe('selectWalletConnectSolanaEnabled', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getVersion as jest.MockedFunction<typeof getVersion>).mockReturnValue(
      '8.25.0',
    );
  });

  it('returns false when flag is missing or controller state is empty/undefined', () => {
    expect(selectWalletConnectSolanaEnabled(mockedEmptyFlagsState)).toBe(false);
    expect(selectWalletConnectSolanaEnabled(mockedUndefinedFlagsState)).toBe(
      false,
    );
  });

  it('returns false when basicFunctionalityEnabled is false', () => {
    const state = {
      settings: { basicFunctionalityEnabled: false },
      engine: {
        backgroundState: {
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              [FeatureFlagNames.walletConnectSolanaEnabled]: true,
            },
            cacheTimestamp: 0,
          },
        },
      },
    };

    expect(selectWalletConnectSolanaEnabled(state as never)).toBe(false);
  });

  it('supports boolean overrides for true and false', () => {
    const enabledState = {
      engine: {
        backgroundState: {
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              [FeatureFlagNames.walletConnectSolanaEnabled]: true,
            },
            cacheTimestamp: 0,
          },
        },
      },
    };
    const disabledState = {
      engine: {
        backgroundState: {
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              [FeatureFlagNames.walletConnectSolanaEnabled]: false,
            },
            cacheTimestamp: 0,
          },
        },
      },
    };

    expect(selectWalletConnectSolanaEnabled(enabledState)).toBe(true);
    expect(selectWalletConnectSolanaEnabled(disabledState)).toBe(false);
  });

  it('supports version-gated feature flag objects', () => {
    const passingVersionState = {
      engine: {
        backgroundState: {
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              [FeatureFlagNames.walletConnectSolanaEnabled]: {
                enabled: true,
                minimumVersion: '8.20.0',
              },
            },
            cacheTimestamp: 0,
          },
        },
      },
    };
    const failingVersionState = {
      engine: {
        backgroundState: {
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              [FeatureFlagNames.walletConnectSolanaEnabled]: {
                enabled: true,
                minimumVersion: '99.0.0',
              },
            },
            cacheTimestamp: 0,
          },
        },
      },
    };
    const disabledDefaultShape = {
      engine: {
        backgroundState: {
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              [FeatureFlagNames.walletConnectSolanaEnabled]: {
                enabled: false,
                minimumVersion: null,
              },
            },
            cacheTimestamp: 0,
          },
        },
      },
    };

    expect(selectWalletConnectSolanaEnabled(passingVersionState)).toBe(true);
    expect(selectWalletConnectSolanaEnabled(failingVersionState)).toBe(false);
    expect(selectWalletConnectSolanaEnabled(disabledDefaultShape)).toBe(false);
  });

  it('returns false when flag has an invalid shape', () => {
    const invalidState = {
      engine: {
        backgroundState: {
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              [FeatureFlagNames.walletConnectSolanaEnabled]: {
                enabled: 'yes',
              },
            },
            cacheTimestamp: 0,
          },
        },
      },
    };

    expect(selectWalletConnectSolanaEnabled(invalidState as never)).toBe(false);
  });
});
