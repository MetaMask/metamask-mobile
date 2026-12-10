import { selectQrSyncEnabled } from '.';
import mockedEngine from '../../../core/__mocks__/MockedEngine';
import { mockedEmptyFlagsState, mockedUndefinedFlagsState } from '../mocks';
import {
  QR_SYNC_MINIMUM_VERSION,
  FeatureFlagNames,
} from '../../../constants/featureFlags';
import { getVersion } from 'react-native-device-info';

jest.mock('../../../core/Engine', () => ({
  init: () => mockedEngine.init(),
}));

jest.mock('react-native-device-info', () => ({
  getVersion: jest.fn().mockReturnValue('1.0.0'),
}));

jest.mock(
  '../../../core/Engine/controllers/remote-feature-flag-controller',
  () => ({
    isRemoteFeatureFlagOverrideActivated: false,
  }),
);

describe('QR sync feature flag selector (version-gated)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getVersion as jest.MockedFunction<typeof getVersion>).mockReturnValue(
      QR_SYNC_MINIMUM_VERSION,
    );
  });

  it('returns true when enabled and minimum version requirement passes', () => {
    const state = {
      engine: {
        backgroundState: {
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              [FeatureFlagNames.qrSyncEnabled]: {
                enabled: true,
                minimumVersion: QR_SYNC_MINIMUM_VERSION,
              },
            },
            cacheTimestamp: 0,
          },
        },
      },
    };

    expect(selectQrSyncEnabled(state)).toBe(true);
  });

  it('returns true for the production mobileQRUi shape at its minimum version', () => {
    (getVersion as jest.MockedFunction<typeof getVersion>).mockReturnValue(
      '8.24.0',
    );

    const state = {
      engine: {
        backgroundState: {
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              [FeatureFlagNames.qrSyncEnabled]: {
                enabled: true,
                minimumVersion: '8.24.0',
              },
            },
            cacheTimestamp: 0,
          },
        },
      },
    };

    expect(selectQrSyncEnabled(state)).toBe(true);
  });

  it('returns false when enabled but minimum version requirement fails', () => {
    (getVersion as jest.MockedFunction<typeof getVersion>).mockReturnValue(
      '1.0.0',
    );

    const state = {
      engine: {
        backgroundState: {
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              [FeatureFlagNames.qrSyncEnabled]: {
                enabled: true,
                minimumVersion: '99.0.0',
              },
            },
            cacheTimestamp: 0,
          },
        },
      },
    };

    expect(selectQrSyncEnabled(state)).toBe(false);
  });

  it('returns false when disabled regardless of version', () => {
    const state = {
      engine: {
        backgroundState: {
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              [FeatureFlagNames.qrSyncEnabled]: {
                enabled: false,
                minimumVersion: '0.0.0',
              },
            },
            cacheTimestamp: 0,
          },
        },
      },
    };

    expect(selectQrSyncEnabled(state)).toBe(false);
  });

  it('returns false when remote flag is missing', () => {
    const state = {
      engine: {
        backgroundState: {
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              someOtherFlag: true,
            },
            cacheTimestamp: 0,
          },
        },
      },
    };

    expect(selectQrSyncEnabled(state)).toBe(false);
  });

  it('returns false when feature flag state is empty', () => {
    expect(selectQrSyncEnabled(mockedEmptyFlagsState)).toBe(false);
  });

  it('returns false when RemoteFeatureFlagController state is undefined', () => {
    expect(selectQrSyncEnabled(mockedUndefinedFlagsState)).toBe(false);
  });

  it('supports boolean dev-tool overrides when true', () => {
    const state = {
      engine: {
        backgroundState: {
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              [FeatureFlagNames.qrSyncEnabled]: true,
            },
            cacheTimestamp: 0,
          },
        },
      },
    };

    expect(selectQrSyncEnabled(state)).toBe(true);
  });

  it('supports boolean dev-tool overrides when false', () => {
    const state = {
      engine: {
        backgroundState: {
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              [FeatureFlagNames.qrSyncEnabled]: false,
            },
            cacheTimestamp: 0,
          },
        },
      },
    };

    expect(selectQrSyncEnabled(state)).toBe(false);
  });

  it('returns false when flag has invalid shape', () => {
    const state = {
      engine: {
        backgroundState: {
          RemoteFeatureFlagController: {
            remoteFeatureFlags: {
              [FeatureFlagNames.qrSyncEnabled]: {
                enabled: 'true',
                minimumVersion: 100,
              },
            },
            cacheTimestamp: 0,
          },
        },
      },
    };

    expect(selectQrSyncEnabled(state)).toBe(false);
  });
});
