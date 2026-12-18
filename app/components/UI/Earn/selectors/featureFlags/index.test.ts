import {
  selectPooledStakingEnabledFlag,
  selectPooledStakingServiceInterruptionBannerEnabledFlag,
  selectStablecoinLendingEnabledFlag,
  selectStablecoinLendingServiceInterruptionBannerEnabledFlag,
  selectIsMusdConversionFlowEnabledFlag,
  selectIsMusdGetBuyCtaEnabledFlag,
  selectIsMusdConversionAssetOverviewEnabledFlag,
  selectIsMusdConversionTokenListItemCtaEnabledFlag,
  selectMusdConversionCTATokens,
  selectMusdConversionPaymentTokensAllowlist,
  selectMusdConversionPaymentTokensBlocklist,
  selectIsMusdConversionRewardsUiEnabledFlag,
  selectMusdConversionBlockedCountries,
  selectMusdConversionMinAssetBalanceRequired,
  selectMusdTokenRegistrationChainIds,
  MUSD_TOKEN_REGISTRATION_CHAIN_IDS_FALLBACK,
  selectMusdBalanceChainIds,
  MUSD_BALANCE_CHAIN_IDS_FALLBACK,
  selectExploreEarnSectionEnabledFlag,
  selectEarnTradeMenuRowRedesignEnabled,
} from '.';
import mockedEngine from '../../../../../core/__mocks__/MockedEngine';
import type { Json } from '@metamask/type-utils';
import {
  mockedState,
  mockedEmptyFlagsState,
} from '../../../../../selectors/featureFlagController/mocks';
import {
  VersionGatedFeatureFlag,
  validatedVersionGatedFeatureFlag,
} from '../../../../../util/remoteFeatureFlag';
// eslint-disable-next-line import-x/no-namespace
import * as remoteFeatureFlagModule from '../../../../../util/remoteFeatureFlag';

jest.mock('react-native-device-info', () => ({
  getVersion: jest.fn().mockReturnValue('1.0.0'),
}));

jest.mock(
  '../../../../../core/Engine/controllers/remote-feature-flag-controller',
  () => ({
    isRemoteFeatureFlagOverrideActivated: false,
  }),
);

jest.mock('../../../../../core/Engine', () => ({
  init: () => mockedEngine.init(),
}));

describe('Earn Feature Flag Selectors', () => {
  const originalEnv = process.env;
  let mockHasMinimumRequiredVersion: jest.SpyInstance;

  const createStateWithRemoteFlags = (
    remoteFeatureFlags: Record<string, Json>,
  ) => ({
    engine: {
      backgroundState: {
        RemoteFeatureFlagController: {
          remoteFeatureFlags,
          cacheTimestamp: 0,
        },
      },
    },
  });

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };

    mockHasMinimumRequiredVersion = jest.spyOn(
      remoteFeatureFlagModule,
      'hasMinimumRequiredVersion',
    );
    mockHasMinimumRequiredVersion.mockReturnValue(true);
  });

  afterEach(() => {
    process.env = originalEnv;
    mockHasMinimumRequiredVersion?.mockRestore();
  });

  describe('selectPooledStakingEnabledFlag', () => {
    it('returns boolean feature flag', () => {
      const result = selectPooledStakingEnabledFlag(mockedState);
      expect(result).toBe(true);
    });

    describe('hybrid flag behavior', () => {
      it('uses remote flag when valid and enabled', () => {
        mockHasMinimumRequiredVersion.mockReturnValue(true);
        process.env.MM_POOLED_STAKING_ENABLED = 'false';

        const stateWithEnabledRemoteFlag = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnPooledStakingEnabled: {
                    enabled: true,
                    minimumVersion: '1.0.0',
                  },
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectPooledStakingEnabledFlag(
          stateWithEnabledRemoteFlag,
        );
        expect(result).toBe(true);
      });

      it('uses remote flag when valid but disabled', () => {
        mockHasMinimumRequiredVersion.mockReturnValue(true);
        process.env.MM_POOLED_STAKING_ENABLED = 'true';

        const stateWithDisabledRemoteFlag = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnPooledStakingEnabled: {
                    enabled: false,
                    minimumVersion: '1.0.0',
                  },
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectPooledStakingEnabledFlag(
          stateWithDisabledRemoteFlag,
        );
        expect(result).toBe(false);
      });

      it('uses remote flag (false) when enabled but version check fails', () => {
        mockHasMinimumRequiredVersion.mockReturnValue(false);
        process.env.MM_POOLED_STAKING_ENABLED = 'true';

        const stateWithVersionCheckFailure = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnPooledStakingEnabled: {
                    enabled: true,
                    minimumVersion: '99.0.0',
                  },
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectPooledStakingEnabledFlag(
          stateWithVersionCheckFailure,
        );
        expect(result).toBe(false);
      });

      it('falls back to local flag (true) when remote flag is invalid', () => {
        process.env.MM_POOLED_STAKING_ENABLED = 'true';

        const stateWithInvalidRemoteFlag = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnPooledStakingEnabled: {
                    enabled: 'invalid',
                    minimumVersion: 123,
                  },
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectPooledStakingEnabledFlag(
          stateWithInvalidRemoteFlag,
        );
        expect(result).toBe(true);
      });

      it('falls back to local flag (false) when remote flag is invalid', () => {
        process.env.MM_POOLED_STAKING_ENABLED = 'false';

        const stateWithInvalidRemoteFlag = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnPooledStakingEnabled: null,
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectPooledStakingEnabledFlag(
          stateWithInvalidRemoteFlag,
        );
        expect(result).toBe(false);
      });

      it('falls back to local flag when remote feature flags are empty', () => {
        process.env.MM_POOLED_STAKING_ENABLED = 'true';

        const result = selectPooledStakingEnabledFlag(mockedEmptyFlagsState);
        expect(result).toBe(true);
      });

      it('falls back to local flag when RemoteFeatureFlagController is undefined', () => {
        process.env.MM_POOLED_STAKING_ENABLED = 'false';

        const stateWithUndefinedController = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: undefined,
            },
          },
        };

        const result = selectPooledStakingEnabledFlag(
          stateWithUndefinedController,
        );
        expect(result).toBe(false);
      });
    });
  });

  describe('selectPooledStakingServiceInterruptionBannerEnabledFlag', () => {
    it('returns boolean feature flag', () => {
      const result =
        selectPooledStakingServiceInterruptionBannerEnabledFlag(mockedState);
      expect(result).toBe(true);
    });

    describe('hybrid flag behavior', () => {
      it('uses remote flag when valid and enabled', () => {
        mockHasMinimumRequiredVersion.mockReturnValue(true);
        process.env.MM_POOLED_STAKING_SERVICE_INTERRUPTION_BANNER_ENABLED =
          'false';

        const stateWithEnabledRemoteFlag = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnPooledStakingServiceInterruptionBannerEnabled: {
                    enabled: true,
                    minimumVersion: '1.0.0',
                  },
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectPooledStakingServiceInterruptionBannerEnabledFlag(
          stateWithEnabledRemoteFlag,
        );
        expect(result).toBe(true);
      });

      it('uses remote flag when valid but disabled', () => {
        mockHasMinimumRequiredVersion.mockReturnValue(true);
        process.env.MM_POOLED_STAKING_SERVICE_INTERRUPTION_BANNER_ENABLED =
          'true';

        const stateWithDisabledRemoteFlag = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnPooledStakingServiceInterruptionBannerEnabled: {
                    enabled: false,
                    minimumVersion: '1.0.0',
                  },
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectPooledStakingServiceInterruptionBannerEnabledFlag(
          stateWithDisabledRemoteFlag,
        );
        expect(result).toBe(false);
      });

      it('uses remote flag (false) when enabled but version check fails', () => {
        mockHasMinimumRequiredVersion.mockReturnValue(false);
        process.env.MM_POOLED_STAKING_SERVICE_INTERRUPTION_BANNER_ENABLED =
          'true';

        const stateWithVersionCheckFailure = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnPooledStakingServiceInterruptionBannerEnabled: {
                    enabled: true,
                    minimumVersion: '99.0.0',
                  },
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectPooledStakingServiceInterruptionBannerEnabledFlag(
          stateWithVersionCheckFailure,
        );
        expect(result).toBe(false);
      });

      it('falls back to local flag (true) when remote flag is invalid', () => {
        process.env.MM_POOLED_STAKING_SERVICE_INTERRUPTION_BANNER_ENABLED =
          'true';

        const stateWithInvalidRemoteFlag = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnPooledStakingServiceInterruptionBannerEnabled: {
                    enabled: 'invalid',
                    minimumVersion: 123,
                  },
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectPooledStakingServiceInterruptionBannerEnabledFlag(
          stateWithInvalidRemoteFlag,
        );
        expect(result).toBe(true);
      });

      it('falls back to local flag (false) when remote flag is invalid', () => {
        process.env.MM_POOLED_STAKING_SERVICE_INTERRUPTION_BANNER_ENABLED =
          'false';

        const stateWithInvalidRemoteFlag = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnPooledStakingServiceInterruptionBannerEnabled: null,
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectPooledStakingServiceInterruptionBannerEnabledFlag(
          stateWithInvalidRemoteFlag,
        );
        expect(result).toBe(false);
      });

      it('falls back to local flag when remote feature flags are empty', () => {
        process.env.MM_POOLED_STAKING_SERVICE_INTERRUPTION_BANNER_ENABLED =
          'true';

        const result = selectPooledStakingServiceInterruptionBannerEnabledFlag(
          mockedEmptyFlagsState,
        );
        expect(result).toBe(true);
      });

      it('falls back to local flag when RemoteFeatureFlagController is undefined', () => {
        process.env.MM_POOLED_STAKING_SERVICE_INTERRUPTION_BANNER_ENABLED =
          'false';

        const stateWithUndefinedController = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: undefined,
            },
          },
        };

        const result = selectPooledStakingServiceInterruptionBannerEnabledFlag(
          stateWithUndefinedController,
        );
        expect(result).toBe(false);
      });
    });
  });

  describe('selectStablecoinLendingEnabledFlag', () => {
    it('returns boolean feature flag', () => {
      const result = selectStablecoinLendingEnabledFlag(mockedState);
      expect(result).toBe(true);
    });

    describe('hybrid flag behavior', () => {
      it('uses remote flag when valid and enabled', () => {
        mockHasMinimumRequiredVersion.mockReturnValue(true);
        process.env.MM_STABLECOIN_LENDING_UI_ENABLED = 'false';

        const stateWithEnabledRemoteFlag = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnStablecoinLendingEnabled: {
                    enabled: true,
                    minimumVersion: '1.0.0',
                  },
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectStablecoinLendingEnabledFlag(
          stateWithEnabledRemoteFlag,
        );
        expect(result).toBe(true);
      });

      it('uses remote flag when valid but disabled', () => {
        mockHasMinimumRequiredVersion.mockReturnValue(true);
        process.env.MM_STABLECOIN_LENDING_UI_ENABLED = 'true';

        const stateWithDisabledRemoteFlag = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnStablecoinLendingEnabled: {
                    enabled: false,
                    minimumVersion: '1.0.0',
                  },
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectStablecoinLendingEnabledFlag(
          stateWithDisabledRemoteFlag,
        );
        expect(result).toBe(false);
      });

      it('uses remote flag (false) when enabled but version check fails', () => {
        mockHasMinimumRequiredVersion.mockReturnValue(false);
        process.env.MM_STABLECOIN_LENDING_UI_ENABLED = 'true';

        const stateWithVersionCheckFailure = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnStablecoinLendingEnabled: {
                    enabled: true,
                    minimumVersion: '99.0.0',
                  },
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectStablecoinLendingEnabledFlag(
          stateWithVersionCheckFailure,
        );
        expect(result).toBe(false);
      });

      it('falls back to local flag (true) when remote flag is invalid', () => {
        process.env.MM_STABLECOIN_LENDING_UI_ENABLED = 'true';

        const stateWithInvalidRemoteFlag = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnStablecoinLendingEnabled: {
                    enabled: 'invalid',
                    minimumVersion: 123,
                  },
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectStablecoinLendingEnabledFlag(
          stateWithInvalidRemoteFlag,
        );
        expect(result).toBe(true);
      });

      it('falls back to local flag (false) when remote flag is invalid', () => {
        process.env.MM_STABLECOIN_LENDING_UI_ENABLED = 'false';

        const stateWithInvalidRemoteFlag = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnStablecoinLendingEnabled: null,
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectStablecoinLendingEnabledFlag(
          stateWithInvalidRemoteFlag,
        );
        expect(result).toBe(false);
      });

      it('falls back to local flag when remote feature flags are empty', () => {
        process.env.MM_STABLECOIN_LENDING_UI_ENABLED = 'true';

        const result = selectStablecoinLendingEnabledFlag(
          mockedEmptyFlagsState,
        );
        expect(result).toBe(true);
      });

      it('falls back to local flag when RemoteFeatureFlagController is undefined', () => {
        process.env.MM_STABLECOIN_LENDING_UI_ENABLED = 'false';

        const stateWithUndefinedController = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: undefined,
            },
          },
        };

        const result = selectStablecoinLendingEnabledFlag(
          stateWithUndefinedController,
        );
        expect(result).toBe(false);
      });
    });
  });

  describe('selectStablecoinLendingServiceInterruptionBannerEnabledFlag', () => {
    it('returns boolean feature flag', () => {
      const result =
        selectStablecoinLendingServiceInterruptionBannerEnabledFlag(
          mockedState,
        );
      expect(result).toBe(true);
    });

    describe('hybrid flag behavior', () => {
      it('uses remote flag when valid and enabled', () => {
        mockHasMinimumRequiredVersion.mockReturnValue(true);
        process.env.MM_STABLE_COIN_SERVICE_INTERRUPTION_BANNER_ENABLED =
          'false';

        const stateWithEnabledRemoteFlag = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnStablecoinLendingServiceInterruptionBannerEnabled: {
                    enabled: true,
                    minimumVersion: '1.0.0',
                  },
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result =
          selectStablecoinLendingServiceInterruptionBannerEnabledFlag(
            stateWithEnabledRemoteFlag,
          );
        expect(result).toBe(true);
      });

      it('uses remote flag when valid but disabled', () => {
        mockHasMinimumRequiredVersion.mockReturnValue(true);
        process.env.MM_STABLE_COIN_SERVICE_INTERRUPTION_BANNER_ENABLED = 'true';

        const stateWithDisabledRemoteFlag = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnStablecoinLendingServiceInterruptionBannerEnabled: {
                    enabled: false,
                    minimumVersion: '1.0.0',
                  },
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result =
          selectStablecoinLendingServiceInterruptionBannerEnabledFlag(
            stateWithDisabledRemoteFlag,
          );
        expect(result).toBe(false);
      });

      it('uses remote flag (false) when enabled but version check fails', () => {
        mockHasMinimumRequiredVersion.mockReturnValue(false);
        process.env.MM_STABLE_COIN_SERVICE_INTERRUPTION_BANNER_ENABLED = 'true';

        const stateWithVersionCheckFailure = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnStablecoinLendingServiceInterruptionBannerEnabled: {
                    enabled: true,
                    minimumVersion: '99.0.0',
                  },
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result =
          selectStablecoinLendingServiceInterruptionBannerEnabledFlag(
            stateWithVersionCheckFailure,
          );
        expect(result).toBe(false);
      });

      it('falls back to local flag (true) when remote flag is invalid', () => {
        process.env.MM_STABLE_COIN_SERVICE_INTERRUPTION_BANNER_ENABLED = 'true';

        const stateWithInvalidRemoteFlag = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnStablecoinLendingServiceInterruptionBannerEnabled: {
                    enabled: 'invalid',
                    minimumVersion: 123,
                  },
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result =
          selectStablecoinLendingServiceInterruptionBannerEnabledFlag(
            stateWithInvalidRemoteFlag,
          );
        expect(result).toBe(true);
      });

      it('falls back to local flag (false) when remote flag is invalid', () => {
        process.env.MM_STABLE_COIN_SERVICE_INTERRUPTION_BANNER_ENABLED =
          'false';

        const stateWithInvalidRemoteFlag = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnStablecoinLendingServiceInterruptionBannerEnabled: null,
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result =
          selectStablecoinLendingServiceInterruptionBannerEnabledFlag(
            stateWithInvalidRemoteFlag,
          );
        expect(result).toBe(false);
      });

      it('falls back to local flag when remote feature flags are empty', () => {
        process.env.MM_STABLE_COIN_SERVICE_INTERRUPTION_BANNER_ENABLED = 'true';

        const result =
          selectStablecoinLendingServiceInterruptionBannerEnabledFlag(
            mockedEmptyFlagsState,
          );
        expect(result).toBe(true);
      });

      it('falls back to local flag when RemoteFeatureFlagController is undefined', () => {
        process.env.MM_STABLE_COIN_SERVICE_INTERRUPTION_BANNER_ENABLED =
          'false';

        const stateWithUndefinedController = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: undefined,
            },
          },
        };

        const result =
          selectStablecoinLendingServiceInterruptionBannerEnabledFlag(
            stateWithUndefinedController,
          );
        expect(result).toBe(false);
      });
    });
  });

  describe('selectIsMusdConversionFlowEnabledFlag', () => {
    it('returns remote flag when valid and enabled', () => {
      process.env.MM_MUSD_CONVERSION_FLOW_ENABLED = 'false';

      const stateWithEnabledRemoteFlag = createStateWithRemoteFlags({
        earnMusdConversionFlowEnabled: {
          enabled: true,
          minimumVersion: '1.0.0',
        },
      });

      const result = selectIsMusdConversionFlowEnabledFlag(
        stateWithEnabledRemoteFlag,
      );

      expect(result).toBe(true);
    });

    it('falls back to local flag when remote flag is invalid', () => {
      process.env.MM_MUSD_CONVERSION_FLOW_ENABLED = 'true';

      const stateWithInvalidRemoteFlag = createStateWithRemoteFlags({
        earnMusdConversionFlowEnabled: null,
      });

      const result = selectIsMusdConversionFlowEnabledFlag(
        stateWithInvalidRemoteFlag,
      );

      expect(result).toBe(true);
    });

    it('falls back to local flag when remote feature flags are empty', () => {
      process.env.MM_MUSD_CONVERSION_FLOW_ENABLED = 'true';

      const result = selectIsMusdConversionFlowEnabledFlag(
        mockedEmptyFlagsState,
      );

      expect(result).toBe(true);
    });
  });

  describe('selectIsMusdGetBuyCtaEnabledFlag', () => {
    it('returns false when conversion flow is disabled', () => {
      process.env.MM_MUSD_CONVERSION_FLOW_ENABLED = 'false';
      process.env.MM_MUSD_CTA_ENABLED = 'true';

      const stateWithRemoteFlags = createStateWithRemoteFlags({
        earnMusdConversionFlowEnabled: {
          enabled: false,
          minimumVersion: '1.0.0',
        },
        earnMusdCtaEnabled: {
          enabled: true,
          minimumVersion: '1.0.0',
        },
      });

      const result = selectIsMusdGetBuyCtaEnabledFlag(stateWithRemoteFlags);

      expect(result).toBe(false);
    });

    it('returns remote flag when conversion flow is enabled and remote flag is valid', () => {
      process.env.MM_MUSD_CONVERSION_FLOW_ENABLED = 'false';
      process.env.MM_MUSD_CTA_ENABLED = 'false';

      const stateWithRemoteFlags = createStateWithRemoteFlags({
        earnMusdConversionFlowEnabled: {
          enabled: true,
          minimumVersion: '1.0.0',
        },
        earnMusdCtaEnabled: {
          enabled: true,
          minimumVersion: '1.0.0',
        },
      });

      const result = selectIsMusdGetBuyCtaEnabledFlag(stateWithRemoteFlags);

      expect(result).toBe(true);
    });

    it('falls back to local flag when conversion flow is enabled and remote flag is invalid', () => {
      process.env.MM_MUSD_CONVERSION_FLOW_ENABLED = 'true';
      process.env.MM_MUSD_CTA_ENABLED = 'true';

      const stateWithInvalidRemoteFlag = createStateWithRemoteFlags({
        earnMusdCtaEnabled: null,
      });

      const result = selectIsMusdGetBuyCtaEnabledFlag(
        stateWithInvalidRemoteFlag,
      );

      expect(result).toBe(true);
    });
  });

  describe('selectIsMusdConversionAssetOverviewEnabledFlag', () => {
    it('returns false when conversion flow is disabled', () => {
      process.env.MM_MUSD_CONVERSION_FLOW_ENABLED = 'false';
      process.env.MM_MUSD_CONVERSION_ASSET_OVERVIEW_CTA = 'true';

      const stateWithRemoteFlags = createStateWithRemoteFlags({
        earnMusdConversionFlowEnabled: {
          enabled: false,
          minimumVersion: '1.0.0',
        },
        earnMusdConversionAssetOverviewCtaEnabled: {
          enabled: true,
          minimumVersion: '1.0.0',
        },
      });

      const result =
        selectIsMusdConversionAssetOverviewEnabledFlag(stateWithRemoteFlags);

      expect(result).toBe(false);
    });

    it('returns remote flag when conversion flow is enabled and remote flag is valid', () => {
      process.env.MM_MUSD_CONVERSION_FLOW_ENABLED = 'false';
      process.env.MM_MUSD_CONVERSION_ASSET_OVERVIEW_CTA = 'false';

      const stateWithRemoteFlags = createStateWithRemoteFlags({
        earnMusdConversionFlowEnabled: {
          enabled: true,
          minimumVersion: '1.0.0',
        },
        earnMusdConversionAssetOverviewCtaEnabled: {
          enabled: true,
          minimumVersion: '1.0.0',
        },
      });

      const result =
        selectIsMusdConversionAssetOverviewEnabledFlag(stateWithRemoteFlags);

      expect(result).toBe(true);
    });

    it('falls back to local flag when conversion flow is enabled and remote flag is invalid', () => {
      process.env.MM_MUSD_CONVERSION_FLOW_ENABLED = 'true';
      process.env.MM_MUSD_CONVERSION_ASSET_OVERVIEW_CTA = 'true';

      const stateWithInvalidRemoteFlag = createStateWithRemoteFlags({
        earnMusdConversionAssetOverviewCtaEnabled: null,
      });

      const result = selectIsMusdConversionAssetOverviewEnabledFlag(
        stateWithInvalidRemoteFlag,
      );

      expect(result).toBe(true);
    });
  });

  describe('selectIsMusdConversionTokenListItemCtaEnabledFlag', () => {
    it('returns false when conversion flow is disabled', () => {
      process.env.MM_MUSD_CONVERSION_FLOW_ENABLED = 'false';
      process.env.MM_MUSD_CONVERSION_TOKEN_LIST_ITEM_CTA = 'true';

      const stateWithRemoteFlags = createStateWithRemoteFlags({
        earnMusdConversionFlowEnabled: {
          enabled: false,
          minimumVersion: '1.0.0',
        },
        earnMusdConversionTokenListItemCtaEnabled: {
          enabled: true,
          minimumVersion: '1.0.0',
        },
      });

      const result =
        selectIsMusdConversionTokenListItemCtaEnabledFlag(stateWithRemoteFlags);

      expect(result).toBe(false);
    });

    it('returns remote flag when conversion flow is enabled and remote flag is valid', () => {
      process.env.MM_MUSD_CONVERSION_FLOW_ENABLED = 'false';
      process.env.MM_MUSD_CONVERSION_TOKEN_LIST_ITEM_CTA = 'false';

      const stateWithRemoteFlags = createStateWithRemoteFlags({
        earnMusdConversionFlowEnabled: {
          enabled: true,
          minimumVersion: '1.0.0',
        },
        earnMusdConversionTokenListItemCtaEnabled: {
          enabled: true,
          minimumVersion: '1.0.0',
        },
      });

      const result =
        selectIsMusdConversionTokenListItemCtaEnabledFlag(stateWithRemoteFlags);

      expect(result).toBe(true);
    });

    it('falls back to local flag when conversion flow is enabled and remote flag is invalid', () => {
      process.env.MM_MUSD_CONVERSION_FLOW_ENABLED = 'true';
      process.env.MM_MUSD_CONVERSION_TOKEN_LIST_ITEM_CTA = 'true';

      const stateWithInvalidRemoteFlag = createStateWithRemoteFlags({
        earnMusdConversionTokenListItemCtaEnabled: null,
      });

      const result = selectIsMusdConversionTokenListItemCtaEnabledFlag(
        stateWithInvalidRemoteFlag,
      );

      expect(result).toBe(true);
    });
  });

  describe('selectMusdConversionCTATokens', () => {
    afterEach(() => {
      delete process.env.MM_MUSD_CTA_TOKENS;
    });

    it('returns remote tokens when available', () => {
      process.env.MM_MUSD_CTA_TOKENS = '{"0x1":["DAI"]}';

      const remoteTokens = {
        '*': ['USDC'],
        '0xa4b1': ['USDT', 'DAI'],
      };

      const stateWithRemoteTokens = createStateWithRemoteFlags({
        earnMusdConversionCtaTokens: remoteTokens,
      });

      const result = selectMusdConversionCTATokens(stateWithRemoteTokens);

      expect(result).toEqual(remoteTokens);
    });

    it('falls back to local env tokens when remote unavailable', () => {
      const localTokens = {
        '0x1': ['USDC', 'DAI'],
      };
      process.env.MM_MUSD_CTA_TOKENS = JSON.stringify(localTokens);

      const stateWithoutRemote = createStateWithRemoteFlags({});

      const result = selectMusdConversionCTATokens(stateWithoutRemote);

      expect(result).toEqual(localTokens);
    });

    it('returns empty object when both remote and local are unavailable', () => {
      delete process.env.MM_MUSD_CTA_TOKENS;

      const stateWithoutRemote = createStateWithRemoteFlags({});

      const result = selectMusdConversionCTATokens(stateWithoutRemote);

      expect(result).toEqual({});
    });
  });

  describe('selectIsMusdConversionRewardsUiEnabledFlag', () => {
    it('returns false when conversion flow is disabled', () => {
      process.env.MM_MUSD_CONVERSION_FLOW_ENABLED = 'false';
      process.env.MM_MUSD_CONVERSION_REWARDS_UI_ENABLED = 'true';

      const stateWithRemoteFlags = createStateWithRemoteFlags({
        earnMusdConversionFlowEnabled: {
          enabled: false,
          minimumVersion: '1.0.0',
        },
        earnMusdConversionRewardsUiEnabled: {
          enabled: true,
          minimumVersion: '1.0.0',
        },
      });

      const result =
        selectIsMusdConversionRewardsUiEnabledFlag(stateWithRemoteFlags);

      expect(result).toBe(false);
    });

    it('returns remote flag when conversion flow is enabled and remote flag is valid', () => {
      process.env.MM_MUSD_CONVERSION_FLOW_ENABLED = 'false';
      process.env.MM_MUSD_CONVERSION_REWARDS_UI_ENABLED = 'false';

      const stateWithRemoteFlags = createStateWithRemoteFlags({
        earnMusdConversionFlowEnabled: {
          enabled: true,
          minimumVersion: '1.0.0',
        },
        earnMusdConversionRewardsUiEnabled: {
          enabled: true,
          minimumVersion: '1.0.0',
        },
      });

      const result =
        selectIsMusdConversionRewardsUiEnabledFlag(stateWithRemoteFlags);

      expect(result).toBe(true);
    });

    it('falls back to local flag when conversion flow is enabled and remote flag is invalid', () => {
      process.env.MM_MUSD_CONVERSION_FLOW_ENABLED = 'true';
      process.env.MM_MUSD_CONVERSION_REWARDS_UI_ENABLED = 'true';

      const stateWithInvalidRemoteFlag = createStateWithRemoteFlags({
        earnMusdConversionRewardsUiEnabled: null,
      });

      const result = selectIsMusdConversionRewardsUiEnabledFlag(
        stateWithInvalidRemoteFlag,
      );

      expect(result).toBe(true);
    });
  });

  describe('earnRemoteFeatureFlag', () => {
    const validRemoteFlag: VersionGatedFeatureFlag = {
      enabled: true,
      minimumVersion: '1.0.0',
    };

    const disabledRemoteFlag: VersionGatedFeatureFlag = {
      enabled: false,
      minimumVersion: '1.0.0',
    };

    describe('valid remote flag scenarios', () => {
      it('returns true when flag is enabled and version check passes', () => {
        // With device version 1.0.0 and minimum version 1.0.0, version check should pass
        const result = validatedVersionGatedFeatureFlag(validRemoteFlag);
        expect(result).toBe(true);
      });

      it('returns false when flag is enabled but version check fails', () => {
        // Create a flag with a higher minimum version to simulate version check failure
        const flagWithHigherVersion: VersionGatedFeatureFlag = {
          enabled: true,
          minimumVersion: '99.0.0',
        };
        const result = validatedVersionGatedFeatureFlag(flagWithHigherVersion);
        expect(result).toBe(false);
      });

      it('returns false when flag is disabled but version check passes', () => {
        mockHasMinimumRequiredVersion.mockReturnValue(true);
        const result = validatedVersionGatedFeatureFlag(disabledRemoteFlag);
        expect(result).toBe(false);
        // hasMinimumRequiredVersion should not be called due to short-circuit evaluation
        expect(mockHasMinimumRequiredVersion).not.toHaveBeenCalled();
      });

      it('returns false when flag is disabled and version check fails', () => {
        mockHasMinimumRequiredVersion.mockReturnValue(false);
        const result = validatedVersionGatedFeatureFlag(disabledRemoteFlag);
        expect(result).toBe(false);
        // hasMinimumRequiredVersion should not be called due to short-circuit evaluation
        expect(mockHasMinimumRequiredVersion).not.toHaveBeenCalled();
      });
    });

    describe('invalid remote flag scenarios', () => {
      it('returns undefined when remote flag is null', () => {
        const result = validatedVersionGatedFeatureFlag(
          null as unknown as VersionGatedFeatureFlag,
        );
        expect(result).toBeUndefined();
      });

      it('returns undefined when remote flag is undefined', () => {
        const result = validatedVersionGatedFeatureFlag(
          undefined as unknown as VersionGatedFeatureFlag,
        );
        expect(result).toBeUndefined();
      });

      it('returns undefined when enabled property is missing', () => {
        const malformedFlag = {
          minimumVersion: '1.0.0',
        } as VersionGatedFeatureFlag;
        const result = validatedVersionGatedFeatureFlag(malformedFlag);
        expect(result).toBeUndefined();
      });

      it('returns undefined when minimumVersion property is missing', () => {
        const malformedFlag = {
          enabled: true,
        } as VersionGatedFeatureFlag;
        const result = validatedVersionGatedFeatureFlag(malformedFlag);
        expect(result).toBeUndefined();
      });

      it('returns undefined when enabled is not a boolean', () => {
        const wrongTypeFlag = {
          enabled: 'true',
          minimumVersion: '1.0.0',
        } as unknown as VersionGatedFeatureFlag;
        const result = validatedVersionGatedFeatureFlag(wrongTypeFlag);
        expect(result).toBeUndefined();
      });

      it('returns undefined when minimumVersion is not a string', () => {
        const wrongTypeFlag = {
          enabled: true,
          minimumVersion: 100,
        } as unknown as VersionGatedFeatureFlag;
        const result = validatedVersionGatedFeatureFlag(wrongTypeFlag);
        expect(result).toBeUndefined();
      });

      it('returns undefined when both properties have wrong types', () => {
        const wrongTypeFlag = {
          enabled: 'true',
          minimumVersion: 123,
        } as unknown as VersionGatedFeatureFlag;
        const result = validatedVersionGatedFeatureFlag(wrongTypeFlag);
        expect(result).toBeUndefined();
      });
    });
  });

  describe('selectMusdConversionPaymentTokensAllowlist', () => {
    let consoleWarnSpy: jest.SpyInstance;

    beforeEach(() => {
      consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation();
    });

    afterEach(() => {
      consoleWarnSpy.mockRestore();
      delete process.env.MM_MUSD_CONVERTIBLE_TOKENS_ALLOWLIST;
    });

    it('returns parsed remote allowlist when available', () => {
      const remoteAllowlist = {
        '0x1': ['USDC', 'USDT'],
        '0xe708': ['USDC'],
      };

      const stateWithRemoteAllowlist = {
        engine: {
          backgroundState: {
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                earnMusdConvertibleTokensAllowlist: remoteAllowlist,
              },
              cacheTimestamp: 0,
            },
          },
        },
      };

      const result = selectMusdConversionPaymentTokensAllowlist(
        stateWithRemoteAllowlist,
      );

      expect(result).toEqual(remoteAllowlist);
    });

    it('falls back to local env variable when remote unavailable', () => {
      const localAllowlist = {
        '0x1': ['USDC', 'DAI'],
      };
      process.env.MM_MUSD_CONVERTIBLE_TOKENS_ALLOWLIST =
        JSON.stringify(localAllowlist);

      const stateWithoutRemote = {
        engine: {
          backgroundState: {
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {},
              cacheTimestamp: 0,
            },
          },
        },
      };

      const result =
        selectMusdConversionPaymentTokensAllowlist(stateWithoutRemote);

      expect(result).toEqual(localAllowlist);
    });

    it('returns empty object when both remote and local are unavailable', () => {
      delete process.env.MM_MUSD_CONVERTIBLE_TOKENS_ALLOWLIST;

      const stateWithoutRemote = {
        engine: {
          backgroundState: {
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {},
              cacheTimestamp: 0,
            },
          },
        },
      };

      const result =
        selectMusdConversionPaymentTokensAllowlist(stateWithoutRemote);

      expect(result).toEqual({});
    });

    it('handles JSON parsing errors for local env gracefully', () => {
      process.env.MM_MUSD_CONVERTIBLE_TOKENS_ALLOWLIST = 'invalid json';

      const stateWithoutRemote = {
        engine: {
          backgroundState: {
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {},
              cacheTimestamp: 0,
            },
          },
        },
      };

      const result =
        selectMusdConversionPaymentTokensAllowlist(stateWithoutRemote);

      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          'Failed to parse MM_MUSD_CONVERTIBLE_TOKENS_ALLOWLIST',
        ),
        expect.anything(),
      );
      expect(result).toEqual({});
    });

    it('handles JSON parsing errors for remote flag gracefully', () => {
      const stateWithInvalidRemote = {
        engine: {
          backgroundState: {
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                earnMusdConvertibleTokensAllowlist:
                  'invalid json string that cannot be parsed',
              },
              cacheTimestamp: 0,
            },
          },
        },
      };

      const result = selectMusdConversionPaymentTokensAllowlist(
        stateWithInvalidRemote,
      );

      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining(
          'Failed to parse remote earnMusdConvertibleTokensAllowlist',
        ),
        expect.anything(),
      );
      expect(result).toEqual({});
    });

    it('returns empty object when remote flag is not formatted correctly as object keyed by chain IDs with array of token symbols as values', () => {
      const stateWithArrayRemote = {
        engine: {
          backgroundState: {
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                earnMusdConvertibleTokensAllowlist: ['0x1', 'USDC'],
              },
              cacheTimestamp: 0,
            },
          },
        },
      };

      const result =
        selectMusdConversionPaymentTokensAllowlist(stateWithArrayRemote);

      expect(result).toEqual({});
    });

    it('returns allowlist with wildcards', () => {
      const remoteAllowlist = {
        '*': ['USDC'],
        '0x1': ['*'],
        '0xa4b1': ['USDT', 'DAI'],
      };

      const stateWithRemoteAllowlist = {
        engine: {
          backgroundState: {
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                earnMusdConvertibleTokensAllowlist: remoteAllowlist,
              },
              cacheTimestamp: 0,
            },
          },
        },
      };

      const result = selectMusdConversionPaymentTokensAllowlist(
        stateWithRemoteAllowlist,
      );

      expect(result).toEqual(remoteAllowlist);
    });

    it('uses remote allowlist over local when both are available', () => {
      const localAllowlist = { '0x1': ['DAI'] };
      process.env.MM_MUSD_CONVERTIBLE_TOKENS_ALLOWLIST =
        JSON.stringify(localAllowlist);
      const remoteAllowlist = { '0x1': ['USDC', 'USDT'] };
      const stateWithBoth = {
        engine: {
          backgroundState: {
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                earnMusdConvertibleTokensAllowlist: remoteAllowlist,
              },
              cacheTimestamp: 0,
            },
          },
        },
      };

      const result = selectMusdConversionPaymentTokensAllowlist(stateWithBoth);

      expect(result).toEqual(remoteAllowlist);
    });

    it('uses local allowlist when remote is invalid structure', () => {
      const localAllowlist = { '0x1': ['DAI'] };
      process.env.MM_MUSD_CONVERTIBLE_TOKENS_ALLOWLIST =
        JSON.stringify(localAllowlist);
      const stateWithInvalidRemote = {
        engine: {
          backgroundState: {
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                earnMusdConvertibleTokensAllowlist: { '0x1': 'not-an-array' },
              },
              cacheTimestamp: 0,
            },
          },
        },
      };

      const result = selectMusdConversionPaymentTokensAllowlist(
        stateWithInvalidRemote,
      );

      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining('produced invalid structure'),
      );
      expect(result).toEqual(localAllowlist);
    });
  });

  describe('selectMusdConversionPaymentTokensBlocklist', () => {
    let consoleWarnSpy: jest.SpyInstance;

    beforeEach(() => {
      consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation();
    });

    afterEach(() => {
      consoleWarnSpy.mockRestore();
      delete process.env.MM_MUSD_CONVERTIBLE_TOKENS_BLOCKLIST;
    });

    describe('remote flag precedence', () => {
      it('returns parsed remote blocklist when valid', () => {
        const remoteBlocklist = {
          '*': ['USDC'],
          '0x1': ['USDT'],
        };

        const stateWithRemoteBlocklist = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnMusdConvertibleTokensBlocklist: remoteBlocklist,
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectMusdConversionPaymentTokensBlocklist(
          stateWithRemoteBlocklist,
        );

        expect(result).toEqual({
          '*': ['USDC'],
          '0x1': ['USDT'],
        });
      });

      it('returns remote blocklist over local when both are valid', () => {
        const localBlocklist = { '0x1': ['DAI'] };
        process.env.MM_MUSD_CONVERTIBLE_TOKENS_BLOCKLIST =
          JSON.stringify(localBlocklist);

        const remoteBlocklist = { '*': ['USDC'], '0x1': ['*'] };

        const stateWithBoth = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnMusdConvertibleTokensBlocklist: remoteBlocklist,
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result =
          selectMusdConversionPaymentTokensBlocklist(stateWithBoth);

        expect(result).toEqual(remoteBlocklist);
      });

      it('parses remote blocklist from JSON string', () => {
        const remoteBlocklistString = '{"*":["USDC"],"0x1":["*"]}';

        const stateWithStringRemote = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnMusdConvertibleTokensBlocklist: remoteBlocklistString,
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectMusdConversionPaymentTokensBlocklist(
          stateWithStringRemote,
        );

        expect(result).toEqual({
          '*': ['USDC'],
          '0x1': ['*'],
        });
      });
    });

    describe('local env fallback', () => {
      it('returns local blocklist when remote is unavailable', () => {
        const localBlocklist = { '0xa4b1': ['USDT', 'DAI'] };
        process.env.MM_MUSD_CONVERTIBLE_TOKENS_BLOCKLIST =
          JSON.stringify(localBlocklist);

        const stateWithoutRemote = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {},
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result =
          selectMusdConversionPaymentTokensBlocklist(stateWithoutRemote);

        expect(result).toEqual({ '0xa4b1': ['USDT', 'DAI'] });
      });

      it('returns local blocklist when remote is invalid', () => {
        const localBlocklist = { '0x1': ['USDC'] };
        process.env.MM_MUSD_CONVERTIBLE_TOKENS_BLOCKLIST =
          JSON.stringify(localBlocklist);

        const stateWithInvalidRemote = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnMusdConvertibleTokensBlocklist: { '0x1': 'not-an-array' },
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectMusdConversionPaymentTokensBlocklist(
          stateWithInvalidRemote,
        );

        expect(consoleWarnSpy).toHaveBeenCalledWith(
          expect.stringContaining(
            'Remote earnMusdConvertibleTokensBlocklist produced invalid structure',
          ),
        );
        expect(result).toEqual({ '0x1': ['USDC'] });
      });
    });

    describe('default empty blocklist', () => {
      it('returns empty object when both remote and local are unavailable', () => {
        delete process.env.MM_MUSD_CONVERTIBLE_TOKENS_BLOCKLIST;

        const stateWithoutBlocklist = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {},
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectMusdConversionPaymentTokensBlocklist(
          stateWithoutBlocklist,
        );

        expect(result).toEqual({});
      });

      it('returns empty object when both remote and local are invalid', () => {
        process.env.MM_MUSD_CONVERTIBLE_TOKENS_BLOCKLIST = 'invalid json';

        const stateWithInvalidRemote = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnMusdConvertibleTokensBlocklist: 'also invalid json {{',
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectMusdConversionPaymentTokensBlocklist(
          stateWithInvalidRemote,
        );

        expect(consoleWarnSpy).toHaveBeenCalled();
        expect(result).toEqual({});
      });
    });

    describe('wildcard format validation', () => {
      it('accepts blocklist with global wildcard key', () => {
        const blocklist = { '*': ['USDC', 'USDT'] };

        const state = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnMusdConvertibleTokensBlocklist: blocklist,
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectMusdConversionPaymentTokensBlocklist(state);

        expect(result).toEqual(blocklist);
      });

      it('accepts blocklist with chain wildcard symbol', () => {
        const blocklist = { '0x1': ['*'] };

        const state = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnMusdConvertibleTokensBlocklist: blocklist,
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectMusdConversionPaymentTokensBlocklist(state);

        expect(result).toEqual(blocklist);
      });

      it('accepts combined wildcard blocklist', () => {
        const blocklist = {
          '*': ['USDC'],
          '0x1': ['*'],
          '0xa4b1': ['USDT', 'DAI'],
        };

        const state = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnMusdConvertibleTokensBlocklist: blocklist,
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectMusdConversionPaymentTokensBlocklist(state);

        expect(result).toEqual(blocklist);
      });
    });

    describe('error handling', () => {
      it('handles JSON parsing errors for local env gracefully', () => {
        process.env.MM_MUSD_CONVERTIBLE_TOKENS_BLOCKLIST = 'not valid json';

        const stateWithoutRemote = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {},
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result =
          selectMusdConversionPaymentTokensBlocklist(stateWithoutRemote);

        expect(consoleWarnSpy).toHaveBeenCalledWith(
          expect.stringContaining(
            'Failed to parse MM_MUSD_CONVERTIBLE_TOKENS_BLOCKLIST',
          ),
          expect.anything(),
        );
        expect(result).toEqual({});
      });

      it('handles JSON parsing errors for remote flag gracefully', () => {
        const stateWithInvalidRemote = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnMusdConvertibleTokensBlocklist: '{ invalid json }',
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectMusdConversionPaymentTokensBlocklist(
          stateWithInvalidRemote,
        );

        expect(consoleWarnSpy).toHaveBeenCalledWith(
          expect.stringContaining(
            'Failed to parse remote earnMusdConvertibleTokensBlocklist',
          ),
          expect.anything(),
        );
        expect(result).toEqual({});
      });

      it('rejects blocklist when values are not arrays', () => {
        const invalidBlocklist = { '0x1': 'USDC' };

        const state = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnMusdConvertibleTokensBlocklist: invalidBlocklist,
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectMusdConversionPaymentTokensBlocklist(state);

        expect(consoleWarnSpy).toHaveBeenCalledWith(
          expect.stringContaining('produced invalid structure'),
        );
        expect(result).toEqual({});
      });

      it('rejects blocklist when array contains non-strings', () => {
        const invalidBlocklist = { '0x1': [123, 456] };

        const state = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnMusdConvertibleTokensBlocklist: invalidBlocklist,
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectMusdConversionPaymentTokensBlocklist(state);

        expect(consoleWarnSpy).toHaveBeenCalledWith(
          expect.stringContaining('produced invalid structure'),
        );
        expect(result).toEqual({});
      });
    });
  });

  describe('selectMusdConversionBlockedCountries', () => {
    it('returns blocked countries array when remote flag is valid', () => {
      const blockedRegions = ['GB', 'US'];

      const state = {
        engine: {
          backgroundState: {
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                earnMusdConversionGeoBlockedCountries: { blockedRegions },
              },
              cacheTimestamp: 0,
            },
          },
        },
      };

      const result = selectMusdConversionBlockedCountries(state);

      expect(result).toEqual(['GB', 'US']);
    });

    it('returns default blocked countries when remote flag is undefined', () => {
      const state = {
        engine: {
          backgroundState: {
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {},
              cacheTimestamp: 0,
            },
          },
        },
      };

      const result = selectMusdConversionBlockedCountries(state);

      expect(result).toEqual(['GB']);
    });

    it('returns default blocked countries when blockedRegions is not an array', () => {
      const state = {
        engine: {
          backgroundState: {
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                earnMusdConversionGeoBlockedCountries: {
                  blockedRegions: 'GB',
                },
              },
              cacheTimestamp: 0,
            },
          },
        },
      };

      const result = selectMusdConversionBlockedCountries(state);

      expect(result).toEqual(['GB']);
    });

    it('returns default blocked countries when flag is null', () => {
      const state = {
        engine: {
          backgroundState: {
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                earnMusdConversionGeoBlockedCountries: null,
              },
              cacheTimestamp: 0,
            },
          },
        },
      };

      const result = selectMusdConversionBlockedCountries(state);

      expect(result).toEqual(['GB']);
    });

    it('returns default blocked countries when flag has wrong structure', () => {
      const state = {
        engine: {
          backgroundState: {
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                earnMusdConversionGeoBlockedCountries: ['GB', 'US'],
              },
              cacheTimestamp: 0,
            },
          },
        },
      };

      const result = selectMusdConversionBlockedCountries(state);

      expect(result).toEqual(['GB']);
    });

    it('returns default blocked countries when RemoteFeatureFlagController is undefined', () => {
      const state = {
        engine: {
          backgroundState: {
            RemoteFeatureFlagController: undefined,
          },
        },
      };

      const result = selectMusdConversionBlockedCountries(state);

      expect(result).toEqual(['GB']);
    });

    describe('local env var fallback', () => {
      afterEach(() => {
        delete process.env.MM_MUSD_CONVERSION_GEO_BLOCKED_COUNTRIES;
      });

      it('falls back to local env var when remote flag is unavailable', () => {
        process.env.MM_MUSD_CONVERSION_GEO_BLOCKED_COUNTRIES = 'GB,US';

        const state = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {},
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectMusdConversionBlockedCountries(state);

        expect(result).toEqual(['GB', 'US']);
      });

      it('remote flag takes precedence over local env var', () => {
        process.env.MM_MUSD_CONVERSION_GEO_BLOCKED_COUNTRIES = 'FR,DE';

        const state = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {
                  earnMusdConversionGeoBlockedCountries: {
                    blockedRegions: ['GB'],
                  },
                },
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectMusdConversionBlockedCountries(state);

        expect(result).toEqual(['GB']);
      });

      it('parses comma-separated country codes from env var', () => {
        process.env.MM_MUSD_CONVERSION_GEO_BLOCKED_COUNTRIES = 'GB, US, FR';

        const state = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {},
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectMusdConversionBlockedCountries(state);

        expect(result).toEqual(['GB', 'US', 'FR']);
      });

      it('converts country codes to uppercase', () => {
        process.env.MM_MUSD_CONVERSION_GEO_BLOCKED_COUNTRIES = 'gb,us';

        const state = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {},
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectMusdConversionBlockedCountries(state);

        expect(result).toEqual(['GB', 'US']);
      });

      it('returns default blocked countries when env var is empty string', () => {
        process.env.MM_MUSD_CONVERSION_GEO_BLOCKED_COUNTRIES = '';

        const state = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {},
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectMusdConversionBlockedCountries(state);

        expect(result).toEqual(['GB']);
      });

      it('filters out empty entries from env var', () => {
        process.env.MM_MUSD_CONVERSION_GEO_BLOCKED_COUNTRIES = 'GB,,US,';

        const state = {
          engine: {
            backgroundState: {
              RemoteFeatureFlagController: {
                remoteFeatureFlags: {},
                cacheTimestamp: 0,
              },
            },
          },
        };

        const result = selectMusdConversionBlockedCountries(state);

        expect(result).toEqual(['GB', 'US']);
      });
    });
  });

  describe('selectMusdConversionMinAssetBalanceRequired', () => {
    afterEach(() => {
      delete process.env.MM_MUSD_CONVERSION_MIN_ASSET_BALANCE_REQUIRED;
    });

    it('returns remote value when remote is a finite number', () => {
      process.env.MM_MUSD_CONVERSION_MIN_ASSET_BALANCE_REQUIRED = '0.01';

      const stateWithRemote = createStateWithRemoteFlags({
        earnMusdConversionMinAssetBalanceRequired: 0.02,
      });

      const result =
        selectMusdConversionMinAssetBalanceRequired(stateWithRemote);

      expect(result).toBe(0.02);
    });

    it('returns remote value when remote is zero', () => {
      process.env.MM_MUSD_CONVERSION_MIN_ASSET_BALANCE_REQUIRED = '0.01';

      const stateWithRemote = createStateWithRemoteFlags({
        earnMusdConversionMinAssetBalanceRequired: 0,
      });

      const result =
        selectMusdConversionMinAssetBalanceRequired(stateWithRemote);

      expect(result).toBe(0);
    });

    it('falls back to local env value when remote is undefined', () => {
      process.env.MM_MUSD_CONVERSION_MIN_ASSET_BALANCE_REQUIRED = '0.01';

      const stateWithoutRemote = createStateWithRemoteFlags({});

      const result =
        selectMusdConversionMinAssetBalanceRequired(stateWithoutRemote);

      expect(result).toBe(0.01);
    });

    it('returns fallback value when both remote and local values are not finite', () => {
      // Some test environments may preload this env var; explicitly set it to a non-finite value
      // to validate the selector's fallback behavior.
      process.env.MM_MUSD_CONVERSION_MIN_ASSET_BALANCE_REQUIRED = '';

      const stateWithoutRemote = createStateWithRemoteFlags({
        someOtherEarnFlag: true,
      });

      const result =
        selectMusdConversionMinAssetBalanceRequired(stateWithoutRemote);

      expect(result).toBe(0.01);
    });

    it('falls back to local env value when remote is not finite', () => {
      process.env.MM_MUSD_CONVERSION_MIN_ASSET_BALANCE_REQUIRED = '0.01';

      const stateWithInvalidRemote = createStateWithRemoteFlags({
        earnMusdConversionMinAssetBalanceRequired: 'not-a-number',
      });

      const result = selectMusdConversionMinAssetBalanceRequired(
        stateWithInvalidRemote,
      );

      expect(result).toBe(0.01);
    });

    it('returns fallback value when local env value is not finite and remote is missing', () => {
      process.env.MM_MUSD_CONVERSION_MIN_ASSET_BALANCE_REQUIRED =
        'not-a-number';

      // Provide an unrelated remote flag to force selector recomputation (reselect memoization
      // only tracks the remote flags object, not process.env).
      const stateWithoutRemote = createStateWithRemoteFlags({
        someOtherEarnFlag: true,
      });

      const result =
        selectMusdConversionMinAssetBalanceRequired(stateWithoutRemote);

      expect(result).toBe(0.01);
    });
  });

  describe('selectMusdTokenRegistrationChainIds', () => {
    it('returns chain IDs from remote flag when the flag is a non-empty array', () => {
      const stateWithRemote = createStateWithRemoteFlags({
        earnMusdTokenRegistrationChainIds: { chainIds: ['0x1', '0xe708'] },
      });

      const result = selectMusdTokenRegistrationChainIds(stateWithRemote);

      expect(result).toEqual(['0x1', '0xe708']);
    });

    it('returns fallback chain IDs when remote flag is absent', () => {
      const stateWithoutRemote = createStateWithRemoteFlags({});

      const result = selectMusdTokenRegistrationChainIds(stateWithoutRemote);

      expect(result).toEqual(MUSD_TOKEN_REGISTRATION_CHAIN_IDS_FALLBACK);
    });

    it('returns an empty array when remote flag chainIds is an empty array, disabling registration', () => {
      const stateWithEmptyRemote = createStateWithRemoteFlags({
        earnMusdTokenRegistrationChainIds: { chainIds: [] },
      });

      const result = selectMusdTokenRegistrationChainIds(stateWithEmptyRemote);

      expect(result).toEqual([]);
    });

    it('returns fallback chain IDs when remote flag chainIds is not an array', () => {
      const stateWithInvalidRemote = createStateWithRemoteFlags({
        earnMusdTokenRegistrationChainIds: { chainIds: 'not-an-array' },
      });

      const result = selectMusdTokenRegistrationChainIds(
        stateWithInvalidRemote,
      );

      expect(result).toEqual(MUSD_TOKEN_REGISTRATION_CHAIN_IDS_FALLBACK);
    });

    it('returns fallback chain IDs when remote flag is present but has no chainIds property', () => {
      const stateWithMissingChainIds = createStateWithRemoteFlags({
        earnMusdTokenRegistrationChainIds: {},
      });

      const result = selectMusdTokenRegistrationChainIds(
        stateWithMissingChainIds,
      );

      expect(result).toEqual(MUSD_TOKEN_REGISTRATION_CHAIN_IDS_FALLBACK);
    });
  });

  describe('selectMusdBalanceChainIds', () => {
    it('returns chain IDs from remote flag when the flag is a non-empty array', () => {
      const stateWithRemote = createStateWithRemoteFlags({
        earnMusdBalanceChainIds: { chainIds: ['0x1', '0xe708'] },
      });

      const result = selectMusdBalanceChainIds(stateWithRemote);

      expect(result).toEqual(['0x1', '0xe708']);
    });

    it('returns fallback chain IDs when remote flag is absent', () => {
      const stateWithoutRemote = createStateWithRemoteFlags({});

      const result = selectMusdBalanceChainIds(stateWithoutRemote);

      expect(result).toEqual(MUSD_BALANCE_CHAIN_IDS_FALLBACK);
    });

    it('returns an empty array when remote flag chainIds is an empty array', () => {
      const stateWithEmptyRemote = createStateWithRemoteFlags({
        earnMusdBalanceChainIds: { chainIds: [] },
      });

      const result = selectMusdBalanceChainIds(stateWithEmptyRemote);

      expect(result).toEqual([]);
    });

    it('returns fallback chain IDs when remote flag chainIds is not an array', () => {
      const stateWithInvalidRemote = createStateWithRemoteFlags({
        earnMusdBalanceChainIds: { chainIds: 'not-an-array' },
      });

      const result = selectMusdBalanceChainIds(stateWithInvalidRemote);

      expect(result).toEqual(MUSD_BALANCE_CHAIN_IDS_FALLBACK);
    });

    it('returns fallback chain IDs when remote flag is present but has no chainIds property', () => {
      const stateWithMissingChainIds = createStateWithRemoteFlags({
        earnMusdBalanceChainIds: {},
      });

      const result = selectMusdBalanceChainIds(stateWithMissingChainIds);

      expect(result).toEqual(MUSD_BALANCE_CHAIN_IDS_FALLBACK);
    });
  });

  describe('selectExploreEarnSectionEnabledFlag', () => {
    it('returns true when remote flag is enabled and version check passes', () => {
      process.env.MM_EXPLORE_EARN_SECTION_ENABLED = 'false';

      const stateWithEnabledRemoteFlag = createStateWithRemoteFlags({
        earnExploreSectionEnabled: {
          enabled: true,
          minimumVersion: '1.0.0',
        },
      });

      const result = selectExploreEarnSectionEnabledFlag(
        stateWithEnabledRemoteFlag,
      );

      expect(result).toBe(true);
    });

    it('returns false when remote flag is disabled', () => {
      process.env.MM_EXPLORE_EARN_SECTION_ENABLED = 'true';

      const stateWithDisabledRemoteFlag = createStateWithRemoteFlags({
        earnExploreSectionEnabled: {
          enabled: false,
          minimumVersion: '1.0.0',
        },
      });

      const result = selectExploreEarnSectionEnabledFlag(
        stateWithDisabledRemoteFlag,
      );

      expect(result).toBe(false);
    });

    it('returns false when remote flag minimum version exceeds app version', () => {
      process.env.MM_EXPLORE_EARN_SECTION_ENABLED = 'true';
      mockHasMinimumRequiredVersion.mockReturnValue(false);

      const stateWithVersionMismatch = createStateWithRemoteFlags({
        earnExploreSectionEnabled: {
          enabled: true,
          minimumVersion: '99.0.0',
        },
      });

      const result = selectExploreEarnSectionEnabledFlag(
        stateWithVersionMismatch,
      );

      expect(result).toBe(false);
    });

    it('falls back to local flag when remote flag is invalid', () => {
      process.env.MM_EXPLORE_EARN_SECTION_ENABLED = 'true';

      const stateWithInvalidRemoteFlag = createStateWithRemoteFlags({
        earnExploreSectionEnabled: null,
      });

      const result = selectExploreEarnSectionEnabledFlag(
        stateWithInvalidRemoteFlag,
      );

      expect(result).toBe(true);
    });

    it('falls back to false when remote flag is unavailable and local flag is disabled', () => {
      process.env.MM_EXPLORE_EARN_SECTION_ENABLED = 'false';

      const result = selectExploreEarnSectionEnabledFlag(mockedEmptyFlagsState);

      expect(result).toBe(false);
    });
  });

  describe('selectEarnTradeMenuRowRedesignEnabled', () => {
    it('returns true when remote flag is enabled and version check passes', () => {
      process.env.MM_EARN_TRADE_MENU_ROW_REDESIGN_ENABLED = 'false';

      const stateWithEnabledRemoteFlag = createStateWithRemoteFlags({
        earnTradeMenuRowRedesignEnabled: {
          enabled: true,
          minimumVersion: '1.0.0',
        },
      });

      const result = selectEarnTradeMenuRowRedesignEnabled(
        stateWithEnabledRemoteFlag,
      );

      expect(result).toBe(true);
    });

    it('returns false when remote flag is disabled', () => {
      process.env.MM_EARN_TRADE_MENU_ROW_REDESIGN_ENABLED = 'true';

      const stateWithDisabledRemoteFlag = createStateWithRemoteFlags({
        earnTradeMenuRowRedesignEnabled: {
          enabled: false,
          minimumVersion: '1.0.0',
        },
      });

      const result = selectEarnTradeMenuRowRedesignEnabled(
        stateWithDisabledRemoteFlag,
      );

      expect(result).toBe(false);
    });

    it('returns false when remote flag minimum version is not met', () => {
      process.env.MM_EARN_TRADE_MENU_ROW_REDESIGN_ENABLED = 'true';

      const stateWithVersionMismatch = createStateWithRemoteFlags({
        earnTradeMenuRowRedesignEnabled: {
          enabled: true,
          minimumVersion: '99.0.0',
        },
      });

      const result = selectEarnTradeMenuRowRedesignEnabled(
        stateWithVersionMismatch,
      );

      expect(result).toBe(false);
    });

    it('falls back to local flag when remote flag is invalid', () => {
      process.env.MM_EARN_TRADE_MENU_ROW_REDESIGN_ENABLED = 'true';

      const stateWithInvalidRemoteFlag = createStateWithRemoteFlags({
        earnTradeMenuRowRedesignEnabled: null,
      });

      const result = selectEarnTradeMenuRowRedesignEnabled(
        stateWithInvalidRemoteFlag,
      );

      expect(result).toBe(true);
    });

    it('falls back to false when remote flag is unavailable and local flag is disabled', () => {
      process.env.MM_EARN_TRADE_MENU_ROW_REDESIGN_ENABLED = 'false';

      const result = selectEarnTradeMenuRowRedesignEnabled(
        mockedEmptyFlagsState,
      );

      expect(result).toBe(false);
    });
  });
});
