// eslint-disable-next-line import-x/no-namespace
import * as remoteFeatureFlagModule from '../../../../util/remoteFeatureFlag';
import {
  DEFAULT_MONEY_EARNINGS_TAB_VISIBILITY_CONFIG,
  selectMoneyAccountDebugEnabledFlag,
  selectMoneyAccountStatusPageEnabled,
  selectMoneyEnableActivityDetailsFlag,
  selectMoneyEnableActivityDetailsBlockexplorerLinkFlag,
  selectMoneyEnableCardActivityEnrichmentFlag,
  selectMoneyEnableHistoricalVaultShareValuationsFlag,
  selectMoneyEnableMoneyAccountFlag,
  selectMoneyEnableMfaFlag,
  selectMoneyHubEnabledFlag,
  selectMoneyEarningSectionEnabledFlag,
  selectIsMoneySrpBackUpBannerEnabled,
  selectIsMoneyEarningsHistoryEnabledFlag,
  selectIsMoneyDepositBrazeCampaignEnabledFlag,
  selectMoneyDepositMinBalance,
  selectMoneyAccountGeoBlockedCountries,
  DEFAULT_MONEY_ACCOUNT_BLOCKED_COUNTRIES,
  selectMoneyCardActivityCashbackMultisendContracts,
  selectMoneyVbaPendingActivityEnabled,
  selectMoneyVbaCompletedActivityEnabled,
  selectMoneyNoFeeDepositTokens,
  selectMoneyFirstTimeDepositAnimationEnabledFlag,
  selectMoneyCardFlipAnimationEnabledFlag,
  selectMoneyCardTiltAnimationEnabledFlag,
  selectMoneyParallaxAnimationEnabledFlag,
  selectMoneyEarningsTabVisibilityConfig,
  selectMoneyVaultApyRemoteConfig,
  selectIsMoneyAssetOverviewBalanceCtaEnabledFlag,
  selectIsMoneyAssetOverviewFooterCtaEnabledFlag,
  selectIsMoneyEarnBannerEnabledFlag,
  selectIsMoneyTokenListItemCtaEnabledFlag,
  selectMoneyDepositCtaTokenAddresses,
} from './featureFlags';
import { DEFAULT_MONEY_CARD_ACTIVITY_CASHBACK_MULTISEND_CONTRACTS } from '../utils/accountsApi';
import Logger from '../../../../util/Logger';

jest.mock('../../../../core/Engine', () => ({
  context: {},
}));

jest.mock('../../../../util/remoteFeatureFlag', () => ({
  ...jest.requireActual('../../../../util/remoteFeatureFlag'),
  validatedVersionGatedFeatureFlag: jest.fn(),
}));

jest.mock('../../../../lib/Money/feature-flags', () => ({
  isMoneyAccountEnabled: jest.fn(),
  isMoneyMfaEnabled: jest.fn(),
}));

const mockedValidate =
  remoteFeatureFlagModule.validatedVersionGatedFeatureFlag as jest.MockedFunction<
    typeof remoteFeatureFlagModule.validatedVersionGatedFeatureFlag
  >;

const mockedIsMoneyAccountEnabled = jest.requireMock(
  '../../../../lib/Money/feature-flags',
).isMoneyAccountEnabled as jest.Mock;

const mockedIsMoneyMfaEnabled = jest.requireMock(
  '../../../../lib/Money/feature-flags',
).isMoneyMfaEnabled as jest.Mock;

const createState = (remoteFeatureFlags: Record<string, unknown> = {}) => ({
  engine: {
    backgroundState: {
      RemoteFeatureFlagController: {
        remoteFeatureFlags,
      },
    },
  },
});

describe.each([
  [
    'selectMoneyVbaPendingActivityEnabled',
    selectMoneyVbaPendingActivityEnabled,
    'moneyVbaPendingActivityEnabled',
    'MM_MONEY_VBA_PENDING_ACTIVITY_ENABLED',
  ],
  [
    'selectMoneyVbaCompletedActivityEnabled',
    selectMoneyVbaCompletedActivityEnabled,
    'moneyVbaCompletedActivityEnabled',
    'MM_MONEY_VBA_COMPLETED_ACTIVITY_ENABLED',
  ],
  [
    'selectMoneyEnableHistoricalVaultShareValuationsFlag',
    selectMoneyEnableHistoricalVaultShareValuationsFlag,
    'moneyEnableHistoricalVaultShareValuations',
    'MM_MONEY_ENABLE_HISTORICAL_VAULT_SHARE_VALUATIONS',
  ],
])('%s', (_name, selector, remoteKey, localKey) => {
  const originalProcessEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...process.env };
    delete process.env.MM_MONEY_VBA_PENDING_ACTIVITY_ENABLED;
    delete process.env.MM_MONEY_VBA_COMPLETED_ACTIVITY_ENABLED;
    delete process.env.MM_MONEY_ENABLE_HISTORICAL_VAULT_SHARE_VALUATIONS;
  });

  afterEach(() => {
    process.env = originalProcessEnv;
  });

  it('returns true when the remote version-gated flag is enabled', () => {
    mockedValidate.mockReturnValue(true);
    expect(
      selector(
        createState({
          [remoteKey]: {
            enabled: true,
            minimumVersion: '1.0.0',
          },
        }) as never,
      ),
    ).toBe(true);
  });

  it('returns false when the remote flag is disabled even if local override is enabled', () => {
    mockedValidate.mockReturnValue(false);
    process.env[localKey] = 'true';
    expect(
      selector(
        createState({
          [remoteKey]: {
            enabled: false,
            minimumVersion: '1.0.0',
          },
        }) as never,
      ),
    ).toBe(false);
  });

  it('uses the local QA override when remote flag shape is invalid', () => {
    mockedValidate.mockReturnValue(undefined);
    process.env[localKey] = 'true';
    expect(
      selector(
        createState({
          [remoteKey]: { enabled: 'yes' },
        }) as never,
      ),
    ).toBe(true);
  });

  it('defaults off when remote flag is absent and local override is unset', () => {
    mockedValidate.mockReturnValue(undefined);
    expect(selector(createState() as never)).toBe(false);
  });

  it('defaults off when the remote flag shape is invalid and local override is unset', () => {
    mockedValidate.mockReturnValue(undefined);
    expect(
      selector(
        createState({
          [remoteKey]: { enabled: 'true' },
          _unique: `${String(remoteKey)}-invalid-default-off`,
        }) as never,
      ),
    ).toBe(false);
  });
});

describe('selectMoneyEnableActivityDetailsFlag', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns true when remote flag is enabled and version requirement is met', () => {
    mockedValidate.mockReturnValue(true);

    const state = createState({
      moneyEnableActivityDetails: { enabled: true, minimumVersion: '0.0.0' },
    });

    const result = selectMoneyEnableActivityDetailsFlag(state as never);

    expect(result).toBe(true);
  });

  it('returns false when remote flag is disabled', () => {
    mockedValidate.mockReturnValue(false);

    const state = createState({
      moneyEnableActivityDetails: { enabled: false, minimumVersion: '0.0.0' },
    });

    const result = selectMoneyEnableActivityDetailsFlag(state as never);

    expect(result).toBe(false);
  });

  it('returns false when remote flag is absent', () => {
    mockedValidate.mockReturnValue(undefined);

    const state = createState({});

    const result = selectMoneyEnableActivityDetailsFlag(state as never);

    expect(result).toBe(false);
  });
});

describe('selectMoneyAccountDebugEnabledFlag', () => {
  const originalEnv = process.env.MM_MONEY_ACCOUNT_DEBUG_ENABLED;

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.MM_MONEY_ACCOUNT_DEBUG_ENABLED;
  });

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.MM_MONEY_ACCOUNT_DEBUG_ENABLED;
    } else {
      process.env.MM_MONEY_ACCOUNT_DEBUG_ENABLED = originalEnv;
    }
  });

  it('returns true when remote flag is enabled', () => {
    mockedValidate.mockReturnValue(true);

    const result = selectMoneyAccountDebugEnabledFlag.resultFunc({
      moneyAccountDebugEnabled: { enabled: true, minimumVersion: '0.0.0' },
    });

    expect(result).toBe(true);
  });

  it('returns false when remote flag is disabled even if env is enabled', () => {
    mockedValidate.mockReturnValue(false);
    process.env.MM_MONEY_ACCOUNT_DEBUG_ENABLED = 'true';

    const result = selectMoneyAccountDebugEnabledFlag.resultFunc({
      moneyAccountDebugEnabled: { enabled: false, minimumVersion: '0.0.0' },
    });

    expect(result).toBe(false);
  });

  it('falls back to env when remote flag is absent', () => {
    mockedValidate.mockReturnValue(undefined);
    process.env.MM_MONEY_ACCOUNT_DEBUG_ENABLED = 'true';

    const result = selectMoneyAccountDebugEnabledFlag.resultFunc({});

    expect(result).toBe(true);
  });

  it('returns false when remote flag and env are both absent', () => {
    mockedValidate.mockReturnValue(undefined);

    const result = selectMoneyAccountDebugEnabledFlag.resultFunc({});

    expect(result).toBe(false);
  });
});

describe('selectMoneyAccountStatusPageEnabled', () => {
  it.each([
    [true, true, true],
    [true, false, false],
    [false, true, false],
    [false, false, false],
  ])(
    'returns %s && %s = %s for Money account and debug flags',
    (isMoneyAccountEnabled, isDebugEnabled, expected) => {
      expect(
        selectMoneyAccountStatusPageEnabled.resultFunc(
          isMoneyAccountEnabled,
          isDebugEnabled,
        ),
      ).toBe(expected);
    },
  );
});

describe('selectMoneyEnableCardActivityEnrichmentFlag', () => {
  const originalEnv = process.env.MM_MONEY_ENABLE_CARD_ACTIVITY_ENRICHMENT;

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.MM_MONEY_ENABLE_CARD_ACTIVITY_ENRICHMENT;
  });

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.MM_MONEY_ENABLE_CARD_ACTIVITY_ENRICHMENT;
    } else {
      process.env.MM_MONEY_ENABLE_CARD_ACTIVITY_ENRICHMENT = originalEnv;
    }
  });

  it('returns true when remote flag is enabled', () => {
    mockedValidate.mockReturnValue(true);

    const result = selectMoneyEnableCardActivityEnrichmentFlag.resultFunc({
      moneyEnableCardActivityEnrichment: {
        enabled: true,
        minimumVersion: '0.0.0',
      },
    });

    expect(result).toBe(true);
  });

  it('falls back to env when remote flag is absent', () => {
    mockedValidate.mockReturnValue(undefined);
    process.env.MM_MONEY_ENABLE_CARD_ACTIVITY_ENRICHMENT = 'true';

    const result = selectMoneyEnableCardActivityEnrichmentFlag.resultFunc({});

    expect(result).toBe(true);
  });

  it('returns false when remote and env are unset', () => {
    mockedValidate.mockReturnValue(undefined);

    const result = selectMoneyEnableCardActivityEnrichmentFlag.resultFunc({});

    expect(result).toBe(false);
  });
});

describe('selectMoneyEnableActivityDetailsBlockexplorerLinkFlag', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns true when remote flag is enabled and version requirement is met', () => {
    mockedValidate.mockReturnValue(true);

    const state = createState({
      moneyEnableActivityDetailsBlockexplorerLink: {
        enabled: true,
        minimumVersion: '0.0.0',
      },
    });

    const result = selectMoneyEnableActivityDetailsBlockexplorerLinkFlag(
      state as never,
    );

    expect(result).toBe(true);
  });

  it('returns false when remote flag is disabled', () => {
    mockedValidate.mockReturnValue(false);

    const state = createState({
      moneyEnableActivityDetailsBlockexplorerLink: {
        enabled: false,
        minimumVersion: '0.0.0',
      },
    });

    const result = selectMoneyEnableActivityDetailsBlockexplorerLinkFlag(
      state as never,
    );

    expect(result).toBe(false);
  });

  it('returns false when remote flag is absent', () => {
    mockedValidate.mockReturnValue(undefined);

    const state = createState({});

    const result = selectMoneyEnableActivityDetailsBlockexplorerLinkFlag(
      state as never,
    );

    expect(result).toBe(false);
  });
});

describe('selectMoneyEnableMoneyAccountFlag', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('delegates to isMoneyAccountEnabled', () => {
    mockedIsMoneyAccountEnabled.mockReturnValue(true);
    const state = createState();

    const result = selectMoneyEnableMoneyAccountFlag(state as never);

    expect(mockedIsMoneyAccountEnabled).toHaveBeenCalledWith({});
    expect(result).toBe(true);
  });
});

describe('selectMoneyEnableMfaFlag', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('delegates to isMoneyMfaEnabled', () => {
    mockedIsMoneyMfaEnabled.mockReturnValue(true);
    const state = createState();

    const result = selectMoneyEnableMfaFlag(state as never);

    expect(mockedIsMoneyMfaEnabled).toHaveBeenCalledWith({});
    expect(result).toBe(true);
  });
});

describe('selectIsMoneyTokenListItemCtaEnabledFlag', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns false when Money account feature is disabled', () => {
    mockedIsMoneyAccountEnabled.mockReturnValue(false);
    mockedValidate.mockReturnValue(true);
    const state = createState({
      earnMoneyTokenListItemCtaEnabled: {
        enabled: true,
        minimumVersion: '0.0.0',
      },
    });

    const result = selectIsMoneyTokenListItemCtaEnabledFlag(state as never);

    expect(result).toBe(false);
  });

  it('returns remote version-gated CTA flag when Money account feature is enabled', () => {
    mockedIsMoneyAccountEnabled.mockReturnValue(true);
    mockedValidate.mockReturnValue(true);
    const state = createState({
      earnMoneyTokenListItemCtaEnabled: {
        enabled: true,
        minimumVersion: '0.0.0',
      },
    });

    const result = selectIsMoneyTokenListItemCtaEnabledFlag(state as never);

    expect(result).toBe(true);
  });

  it('falls back to local CTA flag when remote flag is unavailable', () => {
    mockedIsMoneyAccountEnabled.mockReturnValue(true);
    mockedValidate.mockReturnValue(undefined);
    process.env.MM_MONEY_TOKEN_LIST_ITEM_CTA = 'true';
    const state = createState({ _unique: 'token-list-cta-local-flag' });

    const result = selectIsMoneyTokenListItemCtaEnabledFlag(state as never);

    expect(result).toBe(true);
  });
});

describe.each([
  [
    'selectIsMoneyAssetOverviewFooterCtaEnabledFlag',
    selectIsMoneyAssetOverviewFooterCtaEnabledFlag,
    'earnMoneyAssetOverviewFooterCtaEnabled',
    'MM_MONEY_ASSET_OVERVIEW_FOOTER_CTA_ENABLED',
  ],
  [
    'selectIsMoneyAssetOverviewBalanceCtaEnabledFlag',
    selectIsMoneyAssetOverviewBalanceCtaEnabledFlag,
    'earnMoneyAssetOverviewBalanceCtaEnabled',
    'MM_MONEY_ASSET_OVERVIEW_BALANCE_CTA_ENABLED',
  ],
])('%s', (_name, selector, remoteFlagName, localFlagName) => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns false when Money account feature is disabled', () => {
    mockedIsMoneyAccountEnabled.mockReturnValue(false);
    mockedValidate.mockReturnValue(true);
    const state = createState({
      [remoteFlagName]: { enabled: true, minimumVersion: '0.0.0' },
    });

    const result = selector(state as never);

    expect(result).toBe(false);
  });

  it('returns remote version-gated flag when Money account feature is enabled', () => {
    mockedIsMoneyAccountEnabled.mockReturnValue(true);
    mockedValidate.mockReturnValue(true);
    const state = createState({
      [remoteFlagName]: { enabled: true, minimumVersion: '0.0.0' },
    });

    const result = selector(state as never);

    expect(result).toBe(true);
  });

  it('falls back to local flag when remote flag is unavailable', () => {
    mockedIsMoneyAccountEnabled.mockReturnValue(true);
    mockedValidate.mockReturnValue(undefined);
    process.env[localFlagName] = 'true';
    const state = createState({ _unique: `${remoteFlagName}-local` });

    const result = selector(state as never);

    expect(result).toBe(true);
  });
});

describe('selectIsMoneyEarnBannerEnabledFlag', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns false when Money account feature is disabled', () => {
    mockedIsMoneyAccountEnabled.mockReturnValue(false);
    mockedValidate.mockReturnValue(true);
    const state = createState({
      earnMoneyEarnBannerEnabled: {
        enabled: true,
        minimumVersion: '0.0.0',
      },
    });

    const result = selectIsMoneyEarnBannerEnabledFlag(state as never);

    expect(result).toBe(false);
  });

  it('returns remote version-gated banner flag when Money account feature is enabled', () => {
    mockedIsMoneyAccountEnabled.mockReturnValue(true);
    mockedValidate.mockReturnValue(true);
    const state = createState({
      earnMoneyEarnBannerEnabled: {
        enabled: true,
        minimumVersion: '0.0.0',
      },
    });

    const result = selectIsMoneyEarnBannerEnabledFlag(state as never);

    expect(result).toBe(true);
  });

  it('returns false when remote banner flag is disabled', () => {
    mockedIsMoneyAccountEnabled.mockReturnValue(true);
    mockedValidate.mockReturnValue(false);
    const state = createState({
      earnMoneyEarnBannerEnabled: {
        enabled: false,
        minimumVersion: '0.0.0',
      },
    });

    const result = selectIsMoneyEarnBannerEnabledFlag(state as never);

    expect(result).toBe(false);
  });

  it('falls back to local banner flag when remote flag is unavailable', () => {
    mockedIsMoneyAccountEnabled.mockReturnValue(true);
    mockedValidate.mockReturnValue(undefined);
    process.env.MM_MONEY_EARN_BANNER_ENABLED = 'true';
    const state = createState({ _unique: 'earn-banner-local-flag' });

    const result = selectIsMoneyEarnBannerEnabledFlag(state as never);

    expect(result).toBe(true);
  });

  it('returns false when remote flag is unavailable and local flag is unset', () => {
    mockedIsMoneyAccountEnabled.mockReturnValue(true);
    mockedValidate.mockReturnValue(undefined);
    delete process.env.MM_MONEY_EARN_BANNER_ENABLED;
    const state = createState({ _unique: 'earn-banner-no-local-flag' });

    const result = selectIsMoneyEarnBannerEnabledFlag(state as never);

    expect(result).toBe(false);
  });
});

describe('selectMoneyDepositCtaTokenAddresses', () => {
  const originalEnv = process.env;
  const ethUsdcAddress = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('uses remote configured EVM token addresses', () => {
    const state = createState({
      earnMoneyDepositCtaTokenAddresses: {
        '0x1': [ethUsdcAddress],
      },
    });

    const result = selectMoneyDepositCtaTokenAddresses(state as never);

    expect(result).toEqual({
      '0x1': [ethUsdcAddress.toLowerCase()],
    });
  });

  it('falls back to local EVM token addresses when remote config is absent', () => {
    process.env.MM_MONEY_DEPOSIT_CTA_TOKEN_ADDRESSES = JSON.stringify({
      '0x1': [ethUsdcAddress],
    });
    const state = createState({
      _unique: 'token-list-cta-local-addresses-v2',
    });

    const result = selectMoneyDepositCtaTokenAddresses(state as never);

    expect(result).toEqual({
      '0x1': [ethUsdcAddress.toLowerCase()],
    });
  });

  it('returns an empty map when neither configuration source is set', () => {
    const state = createState({
      _unique: 'token-list-cta-addresses-v2-unset',
    });

    const result = selectMoneyDepositCtaTokenAddresses(state as never);

    expect(result).toEqual({});
  });
});

describe('selectMoneyHubEnabledFlag', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns true when remote flag is enabled and version requirement is met', () => {
    mockedValidate.mockReturnValue(true);

    const state = createState({
      earnMoneyHubEnabled: { enabled: true, minimumVersion: '1.0.0' },
    });

    const result = selectMoneyHubEnabledFlag(state as never);

    expect(result).toBe(true);
  });

  it('returns false when remote flag is disabled', () => {
    mockedValidate.mockReturnValue(false);

    const state = createState({
      earnMoneyHubEnabled: { enabled: false, minimumVersion: '1.0.0' },
    });

    const result = selectMoneyHubEnabledFlag(state as never);

    expect(result).toBe(false);
  });

  it('falls back to local env var when remote flag returns undefined', () => {
    mockedValidate.mockReturnValue(undefined);
    process.env.MM_MONEY_HUB_ENABLED = 'true';

    const state = createState({ _unique: 'hub-fallback-true' });

    const result = selectMoneyHubEnabledFlag(state as never);

    expect(result).toBe(true);
  });

  it('returns false when both remote and local flags are unavailable', () => {
    mockedValidate.mockReturnValue(undefined);
    delete process.env.MM_MONEY_HUB_ENABLED;

    const state = createState({ _unique: 'hub-fallback-false' });

    const result = selectMoneyHubEnabledFlag(state as never);

    expect(result).toBe(false);
  });
});

describe('selectMoneyEarningSectionEnabledFlag', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns true when remote flag is enabled and version requirement is met', () => {
    mockedValidate.mockReturnValue(true);
    const state = createState({
      earnMoneyEarningSectionEnabled: {
        enabled: true,
        minimumVersion: '0.0.0',
      },
    });

    expect(selectMoneyEarningSectionEnabledFlag(state as never)).toBe(true);
  });

  it('returns false when remote flag is disabled', () => {
    mockedValidate.mockReturnValue(false);
    const state = createState({
      earnMoneyEarningSectionEnabled: {
        enabled: false,
        minimumVersion: '0.0.0',
      },
    });

    expect(selectMoneyEarningSectionEnabledFlag(state as never)).toBe(false);
  });

  it('falls back to the local environment flag when remote flag is unavailable', () => {
    mockedValidate.mockReturnValue(undefined);
    process.env.MM_MONEY_EARNING_SECTION_ENABLED = 'true';
    const state = createState({ _unique: 'earning-section-local-flag' });

    expect(selectMoneyEarningSectionEnabledFlag(state as never)).toBe(true);
  });

  it('returns false when remote and local flags are unavailable', () => {
    mockedValidate.mockReturnValue(undefined);
    delete process.env.MM_MONEY_EARNING_SECTION_ENABLED;
    const state = createState({ _unique: 'earning-section-no-local-flag' });

    expect(selectMoneyEarningSectionEnabledFlag(state as never)).toBe(false);
  });
});

describe('selectIsMoneySrpBackUpBannerEnabled', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns true when the remote flag is enabled for the current version', () => {
    mockedValidate.mockReturnValue(true);
    const state = createState({
      moneyAccountMoneySrpBackUpBannerEnabled: {
        enabled: true,
        minimumVersion: '0.0.0',
      },
    });

    const result = selectIsMoneySrpBackUpBannerEnabled(state as never);

    expect(result).toBe(true);
  });

  it('returns false when the remote flag is disabled', () => {
    mockedValidate.mockReturnValue(false);
    const state = createState({
      moneyAccountMoneySrpBackUpBannerEnabled: {
        enabled: false,
        minimumVersion: '0.0.0',
      },
    });

    const result = selectIsMoneySrpBackUpBannerEnabled(state as never);

    expect(result).toBe(false);
  });

  it('uses the enabled local fallback when the remote flag is unavailable', () => {
    mockedValidate.mockReturnValue(undefined);
    process.env.MM_MONEY_SRP_BACKUP_BANNER_ENABLED = 'true';
    const state = createState({ _unique: 'srp-banner-local-enabled' });

    const result = selectIsMoneySrpBackUpBannerEnabled(state as never);

    expect(result).toBe(true);
  });

  it('returns false when remote and local flags are unavailable', () => {
    mockedValidate.mockReturnValue(undefined);
    delete process.env.MM_MONEY_SRP_BACKUP_BANNER_ENABLED;
    const state = createState({ _unique: 'srp-banner-no-local-flag' });

    const result = selectIsMoneySrpBackUpBannerEnabled(state as never);

    expect(result).toBe(false);
  });
});

describe('selectIsMoneyEarningsHistoryEnabledFlag', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns true when remote flag is enabled and version requirement is met', () => {
    mockedValidate.mockReturnValue(true);
    const state = createState({
      earnMoneyEarningHistoryEnabled: {
        enabled: true,
        minimumVersion: '0.0.0',
      },
    });

    expect(selectIsMoneyEarningsHistoryEnabledFlag(state as never)).toBe(true);
  });

  it('returns false when remote flag is disabled', () => {
    mockedValidate.mockReturnValue(false);
    const state = createState({
      earnMoneyEarningHistoryEnabled: {
        enabled: false,
        minimumVersion: '0.0.0',
      },
    });

    expect(selectIsMoneyEarningsHistoryEnabledFlag(state as never)).toBe(false);
  });

  it('falls back to the local environment flag when remote flag is unavailable', () => {
    mockedValidate.mockReturnValue(undefined);
    process.env.MM_MONEY_EARNING_HISTORY_ENABLED = 'true';
    const state = createState({ _unique: 'earnings-history-local-flag' });

    expect(selectIsMoneyEarningsHistoryEnabledFlag(state as never)).toBe(true);
  });

  it('returns false when remote and local flags are unavailable', () => {
    mockedValidate.mockReturnValue(undefined);
    delete process.env.MM_MONEY_EARNING_HISTORY_ENABLED;
    const state = createState({ _unique: 'earnings-history-no-local-flag' });

    expect(selectIsMoneyEarningsHistoryEnabledFlag(state as never)).toBe(false);
  });
});

describe('selectIsMoneyDepositBrazeCampaignEnabledFlag', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns true when the remote flag is enabled', () => {
    mockedValidate.mockReturnValue(true);

    const state = createState({
      earnMoneyDepositBrazeCampaignEnabled: {
        enabled: true,
        minimumVersion: '0.0.0',
      },
    });

    expect(selectIsMoneyDepositBrazeCampaignEnabledFlag(state as never)).toBe(
      true,
    );
  });

  it('returns false when the remote flag is disabled', () => {
    mockedValidate.mockReturnValue(false);

    const state = createState({
      earnMoneyDepositBrazeCampaignEnabled: {
        enabled: false,
        minimumVersion: '0.0.0',
      },
    });

    expect(selectIsMoneyDepositBrazeCampaignEnabledFlag(state as never)).toBe(
      false,
    );
  });

  it('defaults to false when the remote flag is absent or invalid', () => {
    mockedValidate.mockReturnValue(undefined);

    expect(
      selectIsMoneyDepositBrazeCampaignEnabledFlag(createState() as never),
    ).toBe(false);
  });
});

describe('selectMoneyDepositMinBalance', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns remote number value directly', () => {
    const state = createState({ earnMoneyDepositMinAssetBalance: 0.5 });

    const result = selectMoneyDepositMinBalance(state as never);

    expect(result).toBe(0.5);
  });

  it('parses remote numeric string to number', () => {
    const state = createState({ earnMoneyDepositMinAssetBalance: '1.25' });

    const result = selectMoneyDepositMinBalance(state as never);

    expect(result).toBe(1.25);
  });

  it('falls back to env var when remote is non-finite', () => {
    process.env.MM_MONEY_DEPOSIT_MIN_ASSET_BALANCE = '0.05';
    const state = createState({
      earnMoneyDepositMinAssetBalance: 'not-a-number',
    });

    const result = selectMoneyDepositMinBalance(state as never);

    expect(result).toBe(0.05);
  });

  it('falls back to env var when remote value is negative', () => {
    process.env.MM_MONEY_DEPOSIT_MIN_ASSET_BALANCE = '0.05';
    const state = createState({
      earnMoneyDepositMinAssetBalance: -0.2,
    });

    const result = selectMoneyDepositMinBalance(state as never);

    expect(result).toBe(0.05);
  });

  it('parses env var string as fallback when remote is absent', () => {
    process.env.MM_MONEY_DEPOSIT_MIN_ASSET_BALANCE = '0.1';
    const state = createState({});

    const result = selectMoneyDepositMinBalance(state as never);

    expect(result).toBe(0.1);
  });

  it('falls back to 0.01 when env var is negative and remote is absent', () => {
    process.env.MM_MONEY_DEPOSIT_MIN_ASSET_BALANCE = '-0.1';
    const state = createState({});

    const result = selectMoneyDepositMinBalance(state as never);

    expect(result).toBe(0.01);
  });

  it('falls back to 0.01 when both remote and env are absent', () => {
    delete process.env.MM_MONEY_DEPOSIT_MIN_ASSET_BALANCE;
    const state = createState({});

    const result = selectMoneyDepositMinBalance(state as never);

    expect(result).toBe(0.01);
  });
});

describe('selectMoneyCardActivityCashbackMultisendContracts', () => {
  it('returns the remote contract list when valid', () => {
    const contracts = [
      '0x9dd23A4a0845f10d65D293776B792af1131c7B30',
      '0x00000000000000000000000000000000000000aa',
    ];
    const state = createState({
      moneyCardActivityCashbackMultisendContracts: contracts,
    });

    const result = selectMoneyCardActivityCashbackMultisendContracts(
      state as never,
    );

    expect(result).toEqual(contracts);
  });

  it('falls back to the default contract list when remote flag is absent', () => {
    const state = createState({});

    const result = selectMoneyCardActivityCashbackMultisendContracts(
      state as never,
    );

    expect(result).toEqual([
      ...DEFAULT_MONEY_CARD_ACTIVITY_CASHBACK_MULTISEND_CONTRACTS,
    ]);
  });

  it('falls back to the default contract list when remote flag is invalid', () => {
    const state = createState({
      moneyCardActivityCashbackMultisendContracts: ['not-an-address', 123],
    });

    const result = selectMoneyCardActivityCashbackMultisendContracts(
      state as never,
    );

    expect(result).toEqual([
      ...DEFAULT_MONEY_CARD_ACTIVITY_CASHBACK_MULTISEND_CONTRACTS,
    ]);
  });
});

describe('selectMoneyAccountGeoBlockedCountries', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns blockedRegions array from remote flag when valid', () => {
    const state = createState({
      moneyAccountGeoBlockedCountries: { blockedRegions: ['GB', 'US'] },
    });

    const result = selectMoneyAccountGeoBlockedCountries(state as never);

    expect(result).toEqual(['GB', 'US']);
  });

  it('returns empty array when remote flag has empty blockedRegions', () => {
    const state = createState({
      moneyAccountGeoBlockedCountries: { blockedRegions: [] },
    });

    const result = selectMoneyAccountGeoBlockedCountries(state as never);

    expect(result).toEqual([]);
  });

  it('falls back to env var when remote flag is absent', () => {
    process.env.MM_MONEY_ACCOUNT_GEO_BLOCKED_COUNTRIES = 'US,FR';

    const state = createState({});

    const result = selectMoneyAccountGeoBlockedCountries(state as never);

    expect(result).toEqual(['US', 'FR']);
  });

  it('falls back to default blocked countries when both remote and env are absent', () => {
    delete process.env.MM_MONEY_ACCOUNT_GEO_BLOCKED_COUNTRIES;

    const state = createState({});

    const result = selectMoneyAccountGeoBlockedCountries(state as never);

    expect(result).toEqual(DEFAULT_MONEY_ACCOUNT_BLOCKED_COUNTRIES);
  });

  it('ignores remote flag when blockedRegions is not an array', () => {
    process.env.MM_MONEY_ACCOUNT_GEO_BLOCKED_COUNTRIES = 'IE';

    const state = createState({
      moneyAccountGeoBlockedCountries: { blockedRegions: 'not-an-array' },
    });

    const result = selectMoneyAccountGeoBlockedCountries(state as never);

    expect(result).toEqual(['IE']);
  });

  it('DEFAULT_MONEY_ACCOUNT_BLOCKED_COUNTRIES includes GB', () => {
    expect(DEFAULT_MONEY_ACCOUNT_BLOCKED_COUNTRIES).toContain('GB');
  });
});

describe('selectMoneyFirstTimeDepositAnimationEnabledFlag', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns true when remote flag is enabled and version requirement is met', () => {
    mockedValidate.mockReturnValue(true);

    const state = createState({
      earnMoneyFirstTimeDepositAnimationEnabled: {
        enabled: true,
        minimumVersion: '1.0.0',
      },
    });

    const result = selectMoneyFirstTimeDepositAnimationEnabledFlag(
      state as never,
    );

    expect(result).toBe(true);
  });

  it('returns false when remote flag is disabled', () => {
    mockedValidate.mockReturnValue(false);

    const state = createState({
      earnMoneyFirstTimeDepositAnimationEnabled: {
        enabled: false,
        minimumVersion: '1.0.0',
      },
    });

    const result = selectMoneyFirstTimeDepositAnimationEnabledFlag(
      state as never,
    );

    expect(result).toBe(false);
  });

  it('defaults to true when remote flag returns undefined and env is unset', () => {
    mockedValidate.mockReturnValue(undefined);
    delete process.env.MM_MONEY_FIRST_TIME_DEPOSIT_ANIMATION_ENABLED;

    const state = createState({
      _unique: 'first-deposit-default-on',
    });

    const result = selectMoneyFirstTimeDepositAnimationEnabledFlag(
      state as never,
    );

    expect(result).toBe(true);
  });

  it('returns false when env var is set to false and remote is undefined', () => {
    mockedValidate.mockReturnValue(undefined);
    process.env.MM_MONEY_FIRST_TIME_DEPOSIT_ANIMATION_ENABLED = 'false';

    const state = createState({
      _unique: 'first-deposit-env-false',
    });

    const result = selectMoneyFirstTimeDepositAnimationEnabledFlag(
      state as never,
    );

    expect(result).toBe(false);
  });

  it('remote flag takes precedence over env var', () => {
    mockedValidate.mockReturnValue(false);
    process.env.MM_MONEY_FIRST_TIME_DEPOSIT_ANIMATION_ENABLED = 'true';

    const state = createState({
      earnMoneyFirstTimeDepositAnimationEnabled: {
        enabled: false,
        minimumVersion: '1.0.0',
      },
    });

    const result = selectMoneyFirstTimeDepositAnimationEnabledFlag(
      state as never,
    );

    expect(result).toBe(false);
  });
});

describe('selectMoneyCardFlipAnimationEnabledFlag', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns true when remote flag is enabled and version requirement is met', () => {
    mockedValidate.mockReturnValue(true);

    const state = createState({
      earnMoneyCardFlipAnimationEnabled: {
        enabled: true,
        minimumVersion: '1.0.0',
      },
    });

    const result = selectMoneyCardFlipAnimationEnabledFlag(state as never);

    expect(result).toBe(true);
  });

  it('returns false when remote flag is disabled', () => {
    mockedValidate.mockReturnValue(false);

    const state = createState({
      earnMoneyCardFlipAnimationEnabled: {
        enabled: false,
        minimumVersion: '1.0.0',
      },
    });

    const result = selectMoneyCardFlipAnimationEnabledFlag(state as never);

    expect(result).toBe(false);
  });

  it('defaults to true when remote flag returns undefined and env is unset', () => {
    mockedValidate.mockReturnValue(undefined);
    delete process.env.MM_MONEY_CARD_FLIP_ANIMATION_ENABLED;

    const state = createState({
      _unique: 'card-flip-default-on',
    });

    const result = selectMoneyCardFlipAnimationEnabledFlag(state as never);

    expect(result).toBe(true);
  });

  it('returns false when env var is set to false and remote is undefined', () => {
    mockedValidate.mockReturnValue(undefined);
    process.env.MM_MONEY_CARD_FLIP_ANIMATION_ENABLED = 'false';

    const state = createState({
      _unique: 'card-flip-env-false',
    });

    const result = selectMoneyCardFlipAnimationEnabledFlag(state as never);

    expect(result).toBe(false);
  });

  it('remote flag takes precedence over env var', () => {
    mockedValidate.mockReturnValue(false);
    process.env.MM_MONEY_CARD_FLIP_ANIMATION_ENABLED = 'true';

    const state = createState({
      earnMoneyCardFlipAnimationEnabled: {
        enabled: false,
        minimumVersion: '1.0.0',
      },
    });

    const result = selectMoneyCardFlipAnimationEnabledFlag(state as never);

    expect(result).toBe(false);
  });
});

describe('selectMoneyCardTiltAnimationEnabledFlag', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns true when remote flag is enabled and version requirement is met', () => {
    mockedValidate.mockReturnValue(true);

    const state = createState({
      earnMoneyCardTiltAnimationEnabled: {
        enabled: true,
        minimumVersion: '1.0.0',
      },
    });

    const result = selectMoneyCardTiltAnimationEnabledFlag(state as never);

    expect(result).toBe(true);
  });

  it('returns false when remote flag is disabled', () => {
    mockedValidate.mockReturnValue(false);

    const state = createState({
      earnMoneyCardTiltAnimationEnabled: {
        enabled: false,
        minimumVersion: '1.0.0',
      },
    });

    const result = selectMoneyCardTiltAnimationEnabledFlag(state as never);

    expect(result).toBe(false);
  });

  it('defaults to true when remote flag returns undefined and env is unset', () => {
    mockedValidate.mockReturnValue(undefined);
    delete process.env.MM_MONEY_CARD_TILT_ANIMATION_ENABLED;

    const state = createState({
      _unique: 'card-tilt-default-on',
    });

    const result = selectMoneyCardTiltAnimationEnabledFlag(state as never);

    expect(result).toBe(true);
  });

  it('returns false when env var is set to false and remote is undefined', () => {
    mockedValidate.mockReturnValue(undefined);
    process.env.MM_MONEY_CARD_TILT_ANIMATION_ENABLED = 'false';

    const state = createState({
      _unique: 'card-tilt-env-false',
    });

    const result = selectMoneyCardTiltAnimationEnabledFlag(state as never);

    expect(result).toBe(false);
  });

  it('remote flag takes precedence over env var', () => {
    mockedValidate.mockReturnValue(false);
    process.env.MM_MONEY_CARD_TILT_ANIMATION_ENABLED = 'true';

    const state = createState({
      earnMoneyCardTiltAnimationEnabled: {
        enabled: false,
        minimumVersion: '1.0.0',
      },
    });

    const result = selectMoneyCardTiltAnimationEnabledFlag(state as never);

    expect(result).toBe(false);
  });
});

describe('selectMoneyParallaxAnimationEnabledFlag', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns true when remote flag is enabled and version requirement is met', () => {
    mockedValidate.mockReturnValue(true);

    const state = createState({
      earnMoneyParallaxAnimationEnabled: {
        enabled: true,
        minimumVersion: '1.0.0',
      },
    });

    const result = selectMoneyParallaxAnimationEnabledFlag(state as never);

    expect(result).toBe(true);
  });

  it('returns false when remote flag is disabled', () => {
    mockedValidate.mockReturnValue(false);

    const state = createState({
      earnMoneyParallaxAnimationEnabled: {
        enabled: false,
        minimumVersion: '1.0.0',
      },
    });

    const result = selectMoneyParallaxAnimationEnabledFlag(state as never);

    expect(result).toBe(false);
  });

  it('defaults to false when remote flag returns undefined and env is unset', () => {
    mockedValidate.mockReturnValue(undefined);
    delete process.env.MM_MONEY_PARALLAX_ANIMATION_ENABLED;

    const state = createState({
      _unique: 'parallax-default-off',
    });

    const result = selectMoneyParallaxAnimationEnabledFlag(state as never);

    expect(result).toBe(false);
  });

  it('returns true when env var is set to true and remote is undefined', () => {
    mockedValidate.mockReturnValue(undefined);
    process.env.MM_MONEY_PARALLAX_ANIMATION_ENABLED = 'true';

    const state = createState({
      _unique: 'parallax-env-true',
    });

    const result = selectMoneyParallaxAnimationEnabledFlag(state as never);

    expect(result).toBe(true);
  });

  it('remote flag takes precedence over env var', () => {
    mockedValidate.mockReturnValue(false);
    process.env.MM_MONEY_PARALLAX_ANIMATION_ENABLED = 'true';

    const state = createState({
      earnMoneyParallaxAnimationEnabled: {
        enabled: false,
        minimumVersion: '1.0.0',
      },
    });

    const result = selectMoneyParallaxAnimationEnabledFlag(state as never);

    expect(result).toBe(false);
  });
});

describe('selectMoneyEarningsTabVisibilityConfig', () => {
  it('returns standard and premium tab visibility from remote config', () => {
    const config = {
      standard: {
        earnings: true,
        apy: false,
        allocation: true,
      },
      premium: {
        earnings: false,
        apy: true,
        allocation: false,
      },
    };
    const state = createState({
      earnMoneyEarningsTabVisibility: config,
    });

    const result = selectMoneyEarningsTabVisibilityConfig(state as never);

    expect(result).toEqual(config);
  });

  it('shows all tabs when remote config is absent', () => {
    const state = createState();

    const result = selectMoneyEarningsTabVisibilityConfig(state as never);

    expect(result).toBe(DEFAULT_MONEY_EARNINGS_TAB_VISIBILITY_CONFIG);
  });

  it('falls back to all tabs when a vault config disables every tab', () => {
    const loggerErrorSpy = jest
      .spyOn(Logger, 'error')
      .mockImplementation(() => undefined);
    const state = createState({
      earnMoneyEarningsTabVisibility: {
        standard: {
          earnings: false,
          apy: false,
          allocation: false,
        },
        premium: {
          earnings: true,
          apy: true,
          allocation: true,
        },
      },
    });

    const result = selectMoneyEarningsTabVisibilityConfig(state as never);

    expect(result).toBe(DEFAULT_MONEY_EARNINGS_TAB_VISIBILITY_CONFIG);
    expect(loggerErrorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        message:
          'Invalid earnMoneyEarningsTabVisibility remote feature flag config',
      }),
    );
    loggerErrorSpy.mockRestore();
  });

  it('reports malformed remote config and shows all tabs', () => {
    const loggerErrorSpy = jest
      .spyOn(Logger, 'error')
      .mockImplementation(() => undefined);
    const state = createState({
      earnMoneyEarningsTabVisibility: {
        standard: {
          earnings: true,
          apy: 'false',
          allocation: true,
        },
        premium: {
          earnings: true,
          apy: true,
          allocation: true,
        },
      },
    });

    const result = selectMoneyEarningsTabVisibilityConfig(state as never);

    expect(result).toBe(DEFAULT_MONEY_EARNINGS_TAB_VISIBILITY_CONFIG);
    expect(loggerErrorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        message:
          'Invalid earnMoneyEarningsTabVisibility remote feature flag config',
      }),
    );
    loggerErrorSpy.mockRestore();
  });
});

describe('selectMoneyVaultApyRemoteConfig', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('vaultApyFallback', () => {
    it('parses numeric fallback from object', () => {
      const state = createState({
        earnMoneyVaultApyControl: {
          vaultApyFallback: 0.04,
          vaultApyOverride: undefined,
        },
      });

      const { vaultApyFallback } = selectMoneyVaultApyRemoteConfig(
        state as never,
      );

      expect(vaultApyFallback).toBe(0.04);
    });

    it('parses numeric-string fallback from object', () => {
      const state = createState({
        earnMoneyVaultApyControl: {
          vaultApyFallback: '0.05',
          vaultApyOverride: undefined,
        },
      });

      const { vaultApyFallback } = selectMoneyVaultApyRemoteConfig(
        state as never,
      );

      expect(vaultApyFallback).toBe(0.05);
    });

    it('returns undefined vaultApyFallback when flag is absent', () => {
      const state = createState({});

      const { vaultApyFallback } = selectMoneyVaultApyRemoteConfig(
        state as never,
      );

      expect(vaultApyFallback).toBeUndefined();
    });

    it('returns undefined vaultApyFallback when fallback value is non-numeric string', () => {
      const state = createState({
        earnMoneyVaultApyControl: {
          vaultApyFallback: 'bad',
          vaultApyOverride: undefined,
        },
      });

      const { vaultApyFallback } = selectMoneyVaultApyRemoteConfig(
        state as never,
      );

      expect(vaultApyFallback).toBeUndefined();
    });

    it('returns undefined vaultApyFallback when fallback value is NaN', () => {
      const state = createState({
        earnMoneyVaultApyControl: {
          vaultApyFallback: NaN,
          vaultApyOverride: undefined,
        },
      });

      const { vaultApyFallback } = selectMoneyVaultApyRemoteConfig(
        state as never,
      );

      expect(vaultApyFallback).toBeUndefined();
    });

    it('returns undefined vaultApyFallback when fallback value is negative', () => {
      const state = createState({
        earnMoneyVaultApyControl: {
          vaultApyFallback: -0.04,
          vaultApyOverride: undefined,
        },
      });

      const { vaultApyFallback } = selectMoneyVaultApyRemoteConfig(
        state as never,
      );

      expect(vaultApyFallback).toBeUndefined();
    });

    it('accepts 0 as a valid fallback value', () => {
      const state = createState({
        earnMoneyVaultApyControl: {
          vaultApyFallback: 0,
          vaultApyOverride: undefined,
        },
      });

      const { vaultApyFallback } = selectMoneyVaultApyRemoteConfig(
        state as never,
      );

      expect(vaultApyFallback).toBe(0);
    });
  });

  describe('vaultApyOverride', () => {
    it('parses numeric override from object', () => {
      const state = createState({
        earnMoneyVaultApyControl: {
          vaultApyFallback: 0,
          vaultApyOverride: 0.06,
        },
      });

      const { vaultApyOverride } = selectMoneyVaultApyRemoteConfig(
        state as never,
      );

      expect(vaultApyOverride).toBe(0.06);
    });

    it('parses numeric-string override from object', () => {
      const state = createState({
        earnMoneyVaultApyControl: {
          vaultApyFallback: 0,
          vaultApyOverride: '0.07',
        },
      });

      const { vaultApyOverride } = selectMoneyVaultApyRemoteConfig(
        state as never,
      );

      expect(vaultApyOverride).toBe(0.07);
    });

    it('returns undefined override when vaultApyOverride is absent', () => {
      const state = createState({
        earnMoneyVaultApyControl: { vaultApyFallback: 0.04 },
      });

      const { vaultApyOverride } = selectMoneyVaultApyRemoteConfig(
        state as never,
      );

      expect(vaultApyOverride).toBeUndefined();
    });

    it('accepts 0 as a valid override (zero APY override is intentional)', () => {
      const state = createState({
        earnMoneyVaultApyControl: {
          vaultApyFallback: 0.04,
          vaultApyOverride: 0,
        },
      });

      const { vaultApyOverride } = selectMoneyVaultApyRemoteConfig(
        state as never,
      );

      expect(vaultApyOverride).toBe(0);
    });

    it('returns undefined override when override value is negative', () => {
      const state = createState({
        earnMoneyVaultApyControl: {
          vaultApyFallback: 0.04,
          vaultApyOverride: -0.01,
        },
      });

      const { vaultApyOverride } = selectMoneyVaultApyRemoteConfig(
        state as never,
      );

      expect(vaultApyOverride).toBeUndefined();
    });

    it('returns undefined override when override value is non-numeric string', () => {
      const state = createState({
        earnMoneyVaultApyControl: {
          vaultApyFallback: 0.04,
          vaultApyOverride: 'bad',
        },
      });

      const { vaultApyOverride } = selectMoneyVaultApyRemoteConfig(
        state as never,
      );

      expect(vaultApyOverride).toBeUndefined();
    });
  });

  it('parses the premium vault APY override and fallback', () => {
    const state = createState({
      earnMoneyVaultApyControl: {
        premiumVaultApyOverride: 0.07,
        premiumVaultApyFallback: '0.06',
      },
    });

    const { premiumVaultApyOverride, premiumVaultApyFallback } =
      selectMoneyVaultApyRemoteConfig(state as never);

    expect(premiumVaultApyOverride).toBe(0.07);
    expect(premiumVaultApyFallback).toBe(0.06);
  });
});

/**
 * Minimal relay config matching the real `confirmations_relay_fixed_spread` flag shape.
 * Only deposit routes (output = Monad mUSD) should appear in the catalog.
 */
const MOCK_RELAY_FLAG = {
  chains: {
    eth: '0x1',
    arbitrum: '0xa4b1',
    base: '0x2105',
    bsc: '0x38',
    linea: '0xe708',
    monad: '0x8f',
  },
  tokens: {
    eth_usdc: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    eth_ausdc: '0x98c23e9d8f34fefb1b7bd6a91b7ff122f4e16f5c',
    eth_usdt: '0xdac17f958d2ee523a2206206994597c13d831ec7',
    eth_ausdt: '0x23878914efe38d27c4d67ab83ed1b93a74d4086a',
    eth_dai: '0x6b175474e89094c44da98b954eedeac495271d0f',
    eth_adai: '0x018008bfb33d285247a21d44e50697654f754e63',
    arbitrum_usdc: '0xaf88d065e77c8cc2239327c5edb3a432268e5831',
    arbitrum_ausdcn: '0x724dc807b04555b71ed48a6896b6f41593b8c637',
    base_usdc: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
    base_ausdc: '0x4e65fe4dba92790696d040ac24aa414708f5c0ab',
    bsc_usdc: '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d',
    bsc_ausdc: '0x00901a076785e0906d1028c7d6372d247bec7d61',
    bsc_ausdt: '0xa9251ca9de909cb71783723713b21e4233fbf1b1',
    bsc_usdt: '0x55d398326f99059ff775485246999027b3197955',
    monad_usdc: '0x754704bc059f8c67012fed69bc8a327a5aafb603',
    musd: '0xaca92e438df0b2401ff60da7e4337b687a2435da',
  },
  routes: [
    // No Fee Deposit routes: -> Monad mUSD
    ['monad', 'monad_usdc', 'monad', 'musd'],
    ['arbitrum', 'arbitrum_usdc', 'monad', 'musd'],
    ['arbitrum', 'arbitrum_ausdcn', 'monad', 'musd'],
    ['base', 'base_usdc', 'monad', 'musd'],
    ['base', 'base_ausdc', 'monad', 'musd'],
    ['bsc', 'bsc_usdc', 'monad', 'musd'],
    ['bsc', 'bsc_ausdc', 'monad', 'musd'],
    ['bsc', 'bsc_ausdt', 'monad', 'musd'],
    ['bsc', 'bsc_usdt', 'monad', 'musd'],
    ['eth', 'eth_usdc', 'monad', 'musd'],
    ['eth', 'eth_ausdc', 'monad', 'musd'],
    ['eth', 'eth_usdt', 'monad', 'musd'],
    ['eth', 'eth_ausdt', 'monad', 'musd'],
    ['eth', 'eth_dai', 'monad', 'musd'],
    ['eth', 'eth_adai', 'monad', 'musd'],
    ['eth', 'musd', 'monad', 'musd'],
    ['linea', 'musd', 'monad', 'musd'],
  ],
};

describe('selectMoneyNoFeeDepositTokens', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns deposit-route tokens grouped by hex chain ID', () => {
    const state = createState({
      confirmations_relay_fixed_spread: MOCK_RELAY_FLAG,
    });

    const result = selectMoneyNoFeeDepositTokens(state as never);

    expect(result['0x1']).toEqual(
      expect.arrayContaining(['USDC', 'aUSDC', 'USDT', 'aUSDT', 'DAI', 'aDAI']),
    );
    expect(result['0xa4b1']).toEqual(
      expect.arrayContaining(['USDC', 'aUSDCN']),
    );
    expect(result['0x2105']).toEqual(expect.arrayContaining(['USDC', 'aUSDC']));
    expect(result['0x38']).toEqual(
      expect.arrayContaining(['USDC', 'aUSDC', 'aUSDT', 'USDT']),
    );
    expect(result['0xe708']).toEqual(['mUSD']);
    expect(result['0x8f']).toEqual(['mUSD', 'USDC']);
  });

  it('lists Monad mUSD even though no route emits a Monad mUSD -> Monad mUSD deposit', () => {
    const state = createState({
      confirmations_relay_fixed_spread: MOCK_RELAY_FLAG,
    });

    const result = selectMoneyNoFeeDepositTokens(state as never);

    expect(result['0x8f']).toContain('mUSD');
  });

  it('deduplicates symbols within a chain', () => {
    const state = createState({
      confirmations_relay_fixed_spread: {
        ...MOCK_RELAY_FLAG,
        routes: [
          ['eth', 'eth_usdc', 'monad', 'musd'],
          ['eth', 'eth_usdc', 'monad', 'musd'], // duplicate
        ],
      },
    });

    const result = selectMoneyNoFeeDepositTokens(state as never);

    expect(result['0x1']?.filter((s) => s === 'USDC')).toHaveLength(1);
  });

  it('normalises aave-style aliases: ausdc -> aUSDC, ausdt -> aUSDT, adai -> aDAI, ausdcn -> aUSDCN', () => {
    const state = createState({
      confirmations_relay_fixed_spread: MOCK_RELAY_FLAG,
    });

    const result = selectMoneyNoFeeDepositTokens(state as never);

    expect(result['0x1']).toContain('aUSDC');
    expect(result['0x1']).toContain('aUSDT');
    expect(result['0x1']).toContain('aDAI');
    expect(result['0xa4b1']).toContain('aUSDCN');
  });

  it('parses flag value from JSON string', () => {
    const state = createState({
      confirmations_relay_fixed_spread: JSON.stringify(MOCK_RELAY_FLAG),
    });

    const result = selectMoneyNoFeeDepositTokens(state as never);

    expect(result['0x1']).toContain('USDC');
  });

  it('falls back to MONEY_NO_FEE_TOKENS_FALLBACK when flag is absent', () => {
    const state = createState({});

    const result = selectMoneyNoFeeDepositTokens(state as never);

    // Fallback has at least Ethereum mainnet USDC
    expect(result['0x1']).toContain('USDC');
  });

  it('falls back when flag value is structurally invalid', () => {
    const state = createState({
      confirmations_relay_fixed_spread: { notAValidShape: true },
    });

    const result = selectMoneyNoFeeDepositTokens(state as never);

    expect(result['0x1']).toContain('USDC');
  });

  it('falls back when routes produce no deposit matches', () => {
    const state = createState({
      confirmations_relay_fixed_spread: {
        chains: { eth: '0x1', base: '0x2105' },
        tokens: {
          musd: '0xaca92e438df0b2401ff60da7e4337b687a2435da',
          base_usdc: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
        },
        // Non-deposit routes only — nothing targets Monad mUSD
        routes: [['eth', 'musd', 'base', 'base_usdc']],
      },
    });

    const result = selectMoneyNoFeeDepositTokens(state as never);

    // Falls back to MONEY_NO_FEE_TOKENS_FALLBACK
    expect(result['0x1']).toContain('USDC');
  });
});
