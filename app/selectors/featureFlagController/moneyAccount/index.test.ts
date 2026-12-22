import {
  selectMoneyAccountDepositEnabledFlag,
  selectMoneyAccountWithdrawEnabledFlag,
  selectMoneyAccountRefundEnabled,
  selectMoneyAccountVaultConfig,
  selectMoneyAccountPremiumVaultConfig,
  selectMoneyAccountDepositQuotePipelineEnabled,
  selectMoneyMovementNeobank,
  selectNeobankMarkets,
  selectNeobankOfframpMarkets,
  isVbaGeoBypassEnabled,
  selectProSubscriptionEnabled,
  readSubscriptionMoneyAccountOrangeRemotelyEnabled,
  SUBSCRIPTION_MONEY_ACCOUNT_ORANGE_ENABLED_FLAG_KEY,
  MONEY_ACCOUNT_DEPOSIT_QUOTE_PIPELINE_FLAG_KEY,
  MONEY_MOVEMENT_NEOBANK_FLAG_KEY,
  MONEY_MOVEMENT_NEOBANK_BRL_FLAG_KEY,
  MONEY_MOVEMENT_NEOBANK_USD_FLAG_KEY,
  MONEY_MOVEMENT_NEOBANK_EUR_FLAG_KEY,
  MONEY_MOVEMENT_NEOBANK_OFFRAMP_BRL_FLAG_KEY,
  MONEY_MOVEMENT_NEOBANK_OFFRAMP_USD_FLAG_KEY,
  DEV_VAULT_CONFIG,
} from './index';
import type { Json } from '@metamask/type-utils';
import { getVersion } from 'react-native-device-info';

jest.mock('react-native-device-info', () => ({
  getVersion: jest.fn().mockReturnValue('99.0.0'),
}));

jest.mock(
  '../../../core/Engine/controllers/remote-feature-flag-controller',
  () => ({
    isRemoteFeatureFlagOverrideActivated: false,
  }),
);

describe('Money Account feature flag selectors', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.resetAllMocks();
    // Re-establish implementations wiped by resetAllMocks.
    jest.mocked(getVersion).mockReturnValue('99.0.0');
  });

  describe('selectMoneyAccountDepositEnabledFlag', () => {
    it('returns true when moneyAccountDepositEnabled is true', () => {
      const result = selectMoneyAccountDepositEnabledFlag.resultFunc({
        moneyAccount: {
          moneyAccountDepositEnabled: true,
          moneyAccountWithdrawEnabled: false,
        },
      });

      expect(result).toBe(true);
    });

    it('returns false when moneyAccountDepositEnabled is false', () => {
      const result = selectMoneyAccountDepositEnabledFlag.resultFunc({
        moneyAccount: {
          moneyAccountDepositEnabled: false,
        },
      });

      expect(result).toBe(false);
    });

    it('returns false when moneyAccount flag is undefined', () => {
      const result = selectMoneyAccountDepositEnabledFlag.resultFunc({});

      expect(result).toBe(false);
    });

    it('returns false when moneyAccountDepositEnabled is not set', () => {
      const result = selectMoneyAccountDepositEnabledFlag.resultFunc({
        moneyAccount: {},
      });

      expect(result).toBe(false);
    });
  });

  describe('selectMoneyAccountRefundEnabled', () => {
    it('returns true when the flag is enabled and the version is allowed', () => {
      const result = selectMoneyAccountRefundEnabled.resultFunc({
        moneyAccountRefund: { enabled: true, minimumVersion: '7.0.0' },
      });

      expect(result).toBe(true);
    });

    it('returns false when the app version is below the minimum', () => {
      const result = selectMoneyAccountRefundEnabled.resultFunc({
        moneyAccountRefund: { enabled: true, minimumVersion: '100.0.0' },
      });

      expect(result).toBe(false);
    });

    it('returns false when the flag is disabled', () => {
      const result = selectMoneyAccountRefundEnabled.resultFunc({
        moneyAccountRefund: { enabled: false, minimumVersion: '7.0.0' },
      });

      expect(result).toBe(false);
    });

    it('returns false when the flag is missing or invalid', () => {
      expect(selectMoneyAccountRefundEnabled.resultFunc({})).toBe(false);
      expect(
        selectMoneyAccountRefundEnabled.resultFunc({
          moneyAccountRefund: true,
        }),
      ).toBe(false);
    });
  });

  describe('selectMoneyAccountWithdrawEnabledFlag', () => {
    it('returns true when moneyAccountWithdrawEnabled is true', () => {
      const result = selectMoneyAccountWithdrawEnabledFlag.resultFunc({
        moneyAccount: {
          moneyAccountDepositEnabled: false,
          moneyAccountWithdrawEnabled: true,
        },
      });

      expect(result).toBe(true);
    });

    it('returns false when moneyAccountWithdrawEnabled is false', () => {
      const result = selectMoneyAccountWithdrawEnabledFlag.resultFunc({
        moneyAccount: {
          moneyAccountWithdrawEnabled: false,
        },
      });

      expect(result).toBe(false);
    });

    it('returns false when moneyAccount flag is undefined', () => {
      const result = selectMoneyAccountWithdrawEnabledFlag.resultFunc({});

      expect(result).toBe(false);
    });

    it('returns false when moneyAccountWithdrawEnabled is not set', () => {
      const result = selectMoneyAccountWithdrawEnabledFlag.resultFunc({
        moneyAccount: {},
      });

      expect(result).toBe(false);
    });
  });

  describe('selectMoneyMovementNeobank', () => {
    const defaults = {
      chooseCurrency: false,
      regionOverride: undefined,
    };
    const versionedFlag = {
      enabled: true,
      minimumVersion: '0.0.0',
    };

    it('reads the camelCase key Client Config stores for money-movement-neobank', () => {
      expect(MONEY_MOVEMENT_NEOBANK_FLAG_KEY).toBe('moneyMovementNeobank');
    });

    it('reads chooseCurrency and regionOverride from a progressive-rollout wrapper', () => {
      const result = selectMoneyMovementNeobank.resultFunc({
        [MONEY_MOVEMENT_NEOBANK_FLAG_KEY]: {
          name: 'treatment',
          value: {
            ...versionedFlag,
            chooseCurrency: true,
            regionOverride: 'br',
          },
        },
      });

      expect(result).toEqual({
        chooseCurrency: true,
        regionOverride: 'BR',
      });
    });

    it('does not read enabled, regions, regionCurrencies, or defaultCurrency', () => {
      const result = selectMoneyMovementNeobank.resultFunc({
        [MONEY_MOVEMENT_NEOBANK_FLAG_KEY]: {
          ...versionedFlag,
          regions: ['BR', 'US'],
          regionCurrencies: { BR: 'BRL' },
          defaultCurrency: 'USD',
        },
      });

      expect(result).toEqual(defaults);
      expect(result).not.toHaveProperty('isEnabled');
    });

    it('reads chooseCurrency only when it is literally true', () => {
      const readChooseCurrency = (chooseCurrency: boolean | string) =>
        selectMoneyMovementNeobank.resultFunc({
          [MONEY_MOVEMENT_NEOBANK_FLAG_KEY]: {
            ...versionedFlag,
            chooseCurrency,
          },
        }).chooseCurrency;

      expect(readChooseCurrency(true)).toBe(true);
      expect(readChooseCurrency(false)).toBe(false);
      expect(readChooseCurrency('true')).toBe(false);
      expect(
        selectMoneyMovementNeobank.resultFunc({
          [MONEY_MOVEMENT_NEOBANK_FLAG_KEY]: versionedFlag,
        }).chooseCurrency,
      ).toBe(false);
    });

    it('reads chooseCurrency and regionOverride even when enabled is false', () => {
      const result = selectMoneyMovementNeobank.resultFunc({
        [MONEY_MOVEMENT_NEOBANK_FLAG_KEY]: {
          ...versionedFlag,
          enabled: false,
          chooseCurrency: true,
          regionOverride: 'US',
        },
      });

      expect(result).toEqual({
        chooseCurrency: true,
        regionOverride: 'US',
      });
    });

    it('reads chooseCurrency and regionOverride even when the minimum version fails', () => {
      const result = selectMoneyMovementNeobank.resultFunc({
        [MONEY_MOVEMENT_NEOBANK_FLAG_KEY]: {
          ...versionedFlag,
          minimumVersion: '999.0.0',
          chooseCurrency: true,
          regionOverride: 'BR',
        },
      });

      expect(result).toEqual({
        chooseCurrency: true,
        regionOverride: 'BR',
      });
    });

    it('uppercases and trims regionOverride without limiting it to a currency', () => {
      const result = selectMoneyMovementNeobank.resultFunc({
        [MONEY_MOVEMENT_NEOBANK_FLAG_KEY]: {
          ...versionedFlag,
          regionOverride: ' de ',
        },
      });

      expect(result.regionOverride).toBe('DE');
    });

    it('ignores a blank, missing, or non-string regionOverride', () => {
      const readOverride = (regionOverride: Json) =>
        selectMoneyMovementNeobank.resultFunc({
          [MONEY_MOVEMENT_NEOBANK_FLAG_KEY]: {
            ...versionedFlag,
            regionOverride,
          },
        }).regionOverride;

      expect(readOverride('')).toBeUndefined();
      expect(readOverride('   ')).toBeUndefined();
      expect(readOverride(null)).toBeUndefined();
      expect(readOverride(1)).toBeUndefined();
      expect(readOverride(true)).toBeUndefined();
      expect(readOverride(['BR'])).toBeUndefined();
      expect(
        selectMoneyMovementNeobank.resultFunc({
          [MONEY_MOVEMENT_NEOBANK_FLAG_KEY]: versionedFlag,
        }).regionOverride,
      ).toBeUndefined();
    });

    it('returns defaults when the flag is absent or malformed', () => {
      expect(selectMoneyMovementNeobank.resultFunc({})).toEqual(defaults);
      expect(
        selectMoneyMovementNeobank.resultFunc({
          [MONEY_MOVEMENT_NEOBANK_FLAG_KEY]: 'not-an-object',
        }),
      ).toEqual(defaults);
      expect(
        selectMoneyMovementNeobank.resultFunc({
          [MONEY_MOVEMENT_NEOBANK_FLAG_KEY]: { chooseCurrency: true },
        }),
      ).toEqual(defaults);
      expect(
        selectMoneyMovementNeobank.resultFunc({
          [MONEY_MOVEMENT_NEOBANK_FLAG_KEY]: true,
        }),
      ).toEqual(defaults);
    });
  });

  describe('selectNeobankMarkets', () => {
    const brlFlagOn = {
      enabled: true,
      minimumVersion: '0.0.0',
      currency: 'BRL',
      regions: ['br', ' BR ', 1],
    };
    const usdFlagOn = {
      enabled: true,
      minimumVersion: '0.0.0',
      currency: 'USD',
      regions: ['US'],
    };
    const eurFlagOn = {
      enabled: true,
      minimumVersion: '0.0.0',
      currency: 'EUR',
      regions: ['DE'],
    };

    it('returns each open market with normalized regions', () => {
      const result = selectNeobankMarkets.resultFunc({
        [MONEY_MOVEMENT_NEOBANK_BRL_FLAG_KEY]: brlFlagOn,
        [MONEY_MOVEMENT_NEOBANK_USD_FLAG_KEY]: { name: 'on', value: usdFlagOn },
      });

      expect(result).toEqual([
        { currency: 'BRL', regions: ['BR'] },
        { currency: 'USD', regions: ['US'] },
      ]);
    });

    it('opens the EUR market from its own flag', () => {
      const result = selectNeobankMarkets.resultFunc({
        [MONEY_MOVEMENT_NEOBANK_EUR_FLAG_KEY]: eurFlagOn,
      });

      expect(result).toEqual([{ currency: 'EUR', regions: ['DE'] }]);
    });

    it('puts BRL before USD even when both open markets list the same country', () => {
      const sharedCountry = 'BR';
      const result = selectNeobankMarkets.resultFunc({
        [MONEY_MOVEMENT_NEOBANK_BRL_FLAG_KEY]: {
          ...brlFlagOn,
          regions: [sharedCountry],
        },
        [MONEY_MOVEMENT_NEOBANK_USD_FLAG_KEY]: {
          ...usdFlagOn,
          regions: [sharedCountry],
        },
      });

      expect(result).toEqual([
        { currency: 'BRL', regions: [sharedCountry] },
        { currency: 'USD', regions: [sharedCountry] },
      ]);
    });

    it.each([
      ['missing', undefined],
      ['disabled', { ...brlFlagOn, enabled: false }],
      ['too old', { ...brlFlagOn, minimumVersion: '999.0.0' }],
      ['for another currency', { ...brlFlagOn, currency: 'USD' }],
      [
        'an invalid minimumVersion placeholder',
        { ...brlFlagOn, minimumVersion: '<release>' },
      ],
      ['without regions', { ...brlFlagOn, regions: [] }],
      ['with only invalid regions', { ...brlFlagOn, regions: [' ', 1] }],
      ['with no regions field', { ...brlFlagOn, regions: undefined }],
      [
        'an unresolved threshold array',
        [
          {
            name: 'on',
            scope: { type: 'threshold', value: 1 },
            value: brlFlagOn,
          },
        ],
      ],
    ])('leaves out a flag that is %s', (_label, flag) => {
      expect(
        selectNeobankMarkets.resultFunc({
          [MONEY_MOVEMENT_NEOBANK_BRL_FLAG_KEY]: flag as Json,
        }),
      ).toEqual([]);
    });
  });

  describe('selectNeobankOfframpMarkets', () => {
    const brlOfframpOn = {
      enabled: true,
      minimumVersion: '0.0.0',
      currency: 'BRL',
      regions: ['br'],
    };
    const usdOfframpOn = {
      enabled: true,
      minimumVersion: '0.0.0',
      currency: 'USD',
      regions: ['US'],
    };

    it('reads the camelCase keys Client Config stores for the off-ramp flags', () => {
      expect(MONEY_MOVEMENT_NEOBANK_OFFRAMP_BRL_FLAG_KEY).toBe(
        'moneyMovementNeobankOfframpBrl',
      );
      expect(MONEY_MOVEMENT_NEOBANK_OFFRAMP_USD_FLAG_KEY).toBe(
        'moneyMovementNeobankOfframpUsd',
      );
    });

    it('returns both markets when both off-ramp flags are open', () => {
      const result = selectNeobankOfframpMarkets.resultFunc({
        [MONEY_MOVEMENT_NEOBANK_OFFRAMP_BRL_FLAG_KEY]: brlOfframpOn,
        [MONEY_MOVEMENT_NEOBANK_OFFRAMP_USD_FLAG_KEY]: {
          name: 'on',
          value: usdOfframpOn,
        },
      });

      expect(result).toEqual([
        { currency: 'BRL', regions: ['BR'] },
        { currency: 'USD', regions: ['US'] },
      ]);
    });

    it('opens USD alone when BRL is closed', () => {
      const result = selectNeobankOfframpMarkets.resultFunc({
        [MONEY_MOVEMENT_NEOBANK_OFFRAMP_BRL_FLAG_KEY]: {
          ...brlOfframpOn,
          enabled: false,
        },
        [MONEY_MOVEMENT_NEOBANK_OFFRAMP_USD_FLAG_KEY]: usdOfframpOn,
      });

      expect(result).toEqual([{ currency: 'USD', regions: ['US'] }]);
    });

    it('opens BRL alone when USD is closed', () => {
      const result = selectNeobankOfframpMarkets.resultFunc({
        [MONEY_MOVEMENT_NEOBANK_OFFRAMP_BRL_FLAG_KEY]: brlOfframpOn,
        [MONEY_MOVEMENT_NEOBANK_OFFRAMP_USD_FLAG_KEY]: {
          ...usdOfframpOn,
          minimumVersion: '999.0.0',
        },
      });

      expect(result).toEqual([{ currency: 'BRL', regions: ['BR'] }]);
    });

    it('stays closed when only the deposit flags are open', () => {
      const result = selectNeobankOfframpMarkets.resultFunc({
        [MONEY_MOVEMENT_NEOBANK_BRL_FLAG_KEY]: brlOfframpOn,
        [MONEY_MOVEMENT_NEOBANK_USD_FLAG_KEY]: usdOfframpOn,
      });

      expect(result).toEqual([]);
    });

    it.each([
      ['missing', undefined],
      ['disabled', { ...usdOfframpOn, enabled: false }],
      ['too old', { ...usdOfframpOn, minimumVersion: '999.0.0' }],
      ['for another currency', { ...usdOfframpOn, currency: 'BRL' }],
      ['without regions', { ...usdOfframpOn, regions: [] }],
    ])('leaves out an off-ramp flag that is %s', (_label, flag) => {
      expect(
        selectNeobankOfframpMarkets.resultFunc({
          [MONEY_MOVEMENT_NEOBANK_OFFRAMP_USD_FLAG_KEY]: flag as Json,
        }),
      ).toEqual([]);
    });
  });

  describe('isVbaGeoBypassEnabled', () => {
    const originalBypass = process.env.MM_MONEY_VBA_GEO_BYPASS;

    afterEach(() => {
      if (originalBypass === undefined) {
        delete process.env.MM_MONEY_VBA_GEO_BYPASS;
      } else {
        process.env.MM_MONEY_VBA_GEO_BYPASS = originalBypass;
      }
    });

    it('returns true only when the bypass env var is "true"', () => {
      process.env.MM_MONEY_VBA_GEO_BYPASS = 'true';

      expect(isVbaGeoBypassEnabled()).toBe(true);
    });

    it('returns false when the bypass env var is unset or not "true"', () => {
      delete process.env.MM_MONEY_VBA_GEO_BYPASS;
      expect(isVbaGeoBypassEnabled()).toBe(false);

      process.env.MM_MONEY_VBA_GEO_BYPASS = 'false';
      expect(isVbaGeoBypassEnabled()).toBe(false);
    });
  });

  describe('selectMoneyAccountDepositQuotePipelineEnabled', () => {
    const originalLocalOverride =
      process.env.MM_MONEY_ACCOUNT_DEPOSIT_QUOTE_PIPELINE_ENABLED;

    afterEach(() => {
      if (originalLocalOverride === undefined) {
        delete process.env.MM_MONEY_ACCOUNT_DEPOSIT_QUOTE_PIPELINE_ENABLED;
      } else {
        process.env.MM_MONEY_ACCOUNT_DEPOSIT_QUOTE_PIPELINE_ENABLED =
          originalLocalOverride;
      }
    });

    it('uses the dedicated remote flag key', () => {
      expect(MONEY_ACCOUNT_DEPOSIT_QUOTE_PIPELINE_FLAG_KEY).toBe(
        'moneyAccountDepositQuotePipeline',
      );
    });

    it('returns true when enabled and the minimum version passes', () => {
      const result = selectMoneyAccountDepositQuotePipelineEnabled.resultFunc({
        [MONEY_ACCOUNT_DEPOSIT_QUOTE_PIPELINE_FLAG_KEY]: {
          enabled: true,
          minimumVersion: '0.0.0',
        },
      });

      expect(result).toBe(true);
    });

    it('returns false when the flag is disabled', () => {
      const result = selectMoneyAccountDepositQuotePipelineEnabled.resultFunc({
        [MONEY_ACCOUNT_DEPOSIT_QUOTE_PIPELINE_FLAG_KEY]: {
          enabled: false,
          minimumVersion: '0.0.0',
        },
      });

      expect(result).toBe(false);
    });

    it('returns false when the minimum version requirement fails', () => {
      const result = selectMoneyAccountDepositQuotePipelineEnabled.resultFunc({
        [MONEY_ACCOUNT_DEPOSIT_QUOTE_PIPELINE_FLAG_KEY]: {
          enabled: true,
          minimumVersion: '999.0.0',
        },
      });

      expect(result).toBe(false);
    });

    it('uses the local environment override when enabled', () => {
      process.env.MM_MONEY_ACCOUNT_DEPOSIT_QUOTE_PIPELINE_ENABLED = 'true';

      expect(selectMoneyAccountDepositQuotePipelineEnabled.resultFunc({})).toBe(
        true,
      );
    });

    it('defaults to false when the flag is absent or malformed', () => {
      process.env.MM_MONEY_ACCOUNT_DEPOSIT_QUOTE_PIPELINE_ENABLED = 'false';

      expect(selectMoneyAccountDepositQuotePipelineEnabled.resultFunc({})).toBe(
        false,
      );
      expect(
        selectMoneyAccountDepositQuotePipelineEnabled.resultFunc({
          [MONEY_ACCOUNT_DEPOSIT_QUOTE_PIPELINE_FLAG_KEY]: true,
        }),
      ).toBe(false);
    });
  });

  describe('selectProSubscriptionEnabled', () => {
    const originalLocalOverride = process.env.MM_PRO_SUBSCRIPTION_FLOW_ENABLED;

    afterEach(() => {
      if (originalLocalOverride === undefined) {
        delete process.env.MM_PRO_SUBSCRIPTION_FLOW_ENABLED;
      } else {
        process.env.MM_PRO_SUBSCRIPTION_FLOW_ENABLED = originalLocalOverride;
      }
    });

    it('uses the camelCased key as served by client-config-api-mobile', () => {
      expect(SUBSCRIPTION_MONEY_ACCOUNT_ORANGE_ENABLED_FLAG_KEY).toBe(
        'subscriptionMoneyAccountOrangeEnabled',
      );
    });

    it('returns the remote value when the flag is served as a boolean', () => {
      expect(
        selectProSubscriptionEnabled.resultFunc({
          [SUBSCRIPTION_MONEY_ACCOUNT_ORANGE_ENABLED_FLAG_KEY]: true,
        }),
      ).toBe(true);
      expect(
        selectProSubscriptionEnabled.resultFunc({
          [SUBSCRIPTION_MONEY_ACCOUNT_ORANGE_ENABLED_FLAG_KEY]: false,
        }),
      ).toBe(false);
    });

    it('returns true when enabled and the minimum version passes', () => {
      const result = selectProSubscriptionEnabled.resultFunc({
        [SUBSCRIPTION_MONEY_ACCOUNT_ORANGE_ENABLED_FLAG_KEY]: {
          enabled: true,
          minimumVersion: '0.0.0',
        },
      });

      expect(result).toBe(true);
    });

    it('returns false when the flag is disabled', () => {
      const result = selectProSubscriptionEnabled.resultFunc({
        [SUBSCRIPTION_MONEY_ACCOUNT_ORANGE_ENABLED_FLAG_KEY]: {
          enabled: false,
          minimumVersion: '0.0.0',
        },
      });

      expect(result).toBe(false);
    });

    it('returns false when the minimum version requirement fails', () => {
      const result = selectProSubscriptionEnabled.resultFunc({
        [SUBSCRIPTION_MONEY_ACCOUNT_ORANGE_ENABLED_FLAG_KEY]: {
          enabled: true,
          minimumVersion: '999.0.0',
        },
      });

      expect(result).toBe(false);
    });

    it.each([
      { name: 'boolean', flag: false },
      { name: 'versioned', flag: { enabled: false, minimumVersion: '0.0.0' } },
    ])(
      'lets the local override enable checkout with a disabled $name flag',
      ({ flag }) => {
        process.env.MM_PRO_SUBSCRIPTION_FLOW_ENABLED = 'true';

        const enabled = selectProSubscriptionEnabled.resultFunc({
          [SUBSCRIPTION_MONEY_ACCOUNT_ORANGE_ENABLED_FLAG_KEY]: flag,
        });

        expect(enabled).toBe(true);
      },
    );

    it('keeps the local override out of the remote reader', () => {
      process.env.MM_PRO_SUBSCRIPTION_FLOW_ENABLED = 'true';

      const enabled = readSubscriptionMoneyAccountOrangeRemotelyEnabled({
        [SUBSCRIPTION_MONEY_ACCOUNT_ORANGE_ENABLED_FLAG_KEY]: false,
      });

      expect(enabled).toBe(false);
    });

    it('defaults to false when the flag is absent or malformed', () => {
      process.env.MM_PRO_SUBSCRIPTION_FLOW_ENABLED = 'false';

      expect(selectProSubscriptionEnabled.resultFunc({})).toBe(false);
      expect(
        selectProSubscriptionEnabled.resultFunc({
          [SUBSCRIPTION_MONEY_ACCOUNT_ORANGE_ENABLED_FLAG_KEY]: 'not-a-flag',
        }),
      ).toBe(false);
    });
  });

  describe('selectMoneyAccountVaultConfig', () => {
    const originalDevEnabled = process.env.MM_MONEY_DEPOSIT_CONFIG_DEV_ENABLED;

    afterEach(() => {
      if (originalDevEnabled === undefined) {
        delete process.env.MM_MONEY_DEPOSIT_CONFIG_DEV_ENABLED;
      } else {
        process.env.MM_MONEY_DEPOSIT_CONFIG_DEV_ENABLED = originalDevEnabled;
      }
    });

    it('returns remote config when present', () => {
      const remoteConfig = {
        chainId: '0x1',
        boringVault: '0xvault',
        tellerAddress: '0xteller',
        accountantAddress: '0xaccountant',
        lensAddress: '0xlens',
      };

      const result = selectMoneyAccountVaultConfig.resultFunc({
        moneyAccountVaultConfig: remoteConfig,
      });

      expect(result).toEqual(remoteConfig);
    });

    it('returns dev fallback when remote config is absent and dev flag is enabled', () => {
      process.env.MM_MONEY_DEPOSIT_CONFIG_DEV_ENABLED = 'true';

      const result = selectMoneyAccountVaultConfig.resultFunc({
        moneyAccountVaultConfig: null,
      });

      expect(result).toEqual(DEV_VAULT_CONFIG);
    });

    it('returns undefined when remote config is absent and dev flag is disabled', () => {
      process.env.MM_MONEY_DEPOSIT_CONFIG_DEV_ENABLED = 'false';

      const result = selectMoneyAccountVaultConfig.resultFunc({
        moneyAccountVaultConfig: null,
      });

      expect(result).toBeUndefined();
    });

    it('returns undefined when remote config is absent and dev env var is not set', () => {
      delete process.env.MM_MONEY_DEPOSIT_CONFIG_DEV_ENABLED;

      const result = selectMoneyAccountVaultConfig.resultFunc({
        moneyAccountVaultConfig: null,
      });

      expect(result).toBeUndefined();
    });

    it('prefers remote config over dev fallback', () => {
      process.env.MM_MONEY_DEPOSIT_CONFIG_DEV_ENABLED = 'true';

      const remoteConfig = {
        chainId: '0x89',
        boringVault: '0xremoteVault',
        tellerAddress: '0xremoteTeller',
        accountantAddress: '0xremoteAccountant',
        lensAddress: '0xremoteLens',
      };

      const result = selectMoneyAccountVaultConfig.resultFunc({
        moneyAccountVaultConfig: remoteConfig,
      });

      expect(result).toEqual(remoteConfig);
    });
  });

  describe('selectMoneyAccountPremiumVaultConfig', () => {
    const premiumConfig = {
      chainId: '0x8f',
      boringVault: '0xBFeC8c2b1ccea3931a1363E4CaC27352c1C908B7',
      tellerAddress: '0x2D49EA58A4C70b62c8B56DE971310d9e999c8117',
      accountantAddress: '0x7382c5b8B51B8C4f127B3123C1039581BAA5A06B',
      lensAddress: '0xA816ECd922de94c6879AD23B9A884dB257F20947',
      underlyingToken: '0xacA92E438df0B2401fF60dA7E4337B687a2435DA',
    };

    it('returns the parsed premium vault config when the flag is valid', () => {
      const result = selectMoneyAccountPremiumVaultConfig.resultFunc({
        moneyAccountPremiumVaultConfig: premiumConfig,
      });

      expect(result).toEqual(premiumConfig);
    });

    it('returns undefined when the premium vault flag is missing', () => {
      const result = selectMoneyAccountPremiumVaultConfig.resultFunc({});

      expect(result).toBeUndefined();
    });

    it('returns undefined when the premium vault flag is malformed', () => {
      const result = selectMoneyAccountPremiumVaultConfig.resultFunc({
        moneyAccountPremiumVaultConfig: {
          ...premiumConfig,
          lensAddress: '0x0',
        },
      });

      expect(result).toBeUndefined();
    });
  });
});
