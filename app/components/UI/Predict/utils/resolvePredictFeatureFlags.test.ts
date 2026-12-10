import { validatedVersionGatedFeatureFlag } from '../../../../util/remoteFeatureFlag';
import {
  DEFAULT_EXTENDED_SPORTS_MARKETS_FLAG,
  DEFAULT_FEE_COLLECTION_FLAG,
  DEFAULT_HIDDEN_MARKETS_FLAG,
  DEFAULT_MARKET_HIGHLIGHTS_FLAG,
  DEFAULT_PREDICT_HOME_CATEGORIES_FLAG,
  DEFAULT_PREDICT_SPORTS_FEED_FLAG,
  DEFAULT_WIMBLEDON_TAB_FLAG,
} from '../constants/flags';
import { DEFAULT_NON_REG_TIME_SPORTS_MARKET_TYPES } from '../constants/sports';
import { SUPPORTED_SPORTS_MARKET_TYPES } from '../providers/polymarket/constants';
import { resolvePredictFeatureFlags } from './resolvePredictFeatureFlags';

jest.mock('../../../../util/remoteFeatureFlag', () => ({
  validatedVersionGatedFeatureFlag: jest.fn(),
}));

const mockValidatedVersionGatedFeatureFlag = jest.mocked(
  validatedVersionGatedFeatureFlag,
);

describe('resolvePredictFeatureFlags', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockValidatedVersionGatedFeatureFlag.mockReturnValue(undefined);
  });

  it('returns defaults when feature flags are missing', () => {
    const result = resolvePredictFeatureFlags({});

    expect(result).toEqual({
      feeCollection: DEFAULT_FEE_COLLECTION_FLAG,
      liveSportsLeagues: [],
      extendedSportsMarketsLeagues: [],
      enabledSportsMarketTypes: [],
      nonRegTimeSportsMarketTypes: DEFAULT_NON_REG_TIME_SPORTS_MARKET_TYPES,
      marketHighlightsFlag: DEFAULT_MARKET_HIGHLIGHTS_FLAG,
      hiddenMarketsFlag: DEFAULT_HIDDEN_MARKETS_FLAG,
      fakOrdersEnabled: false,
      predictWithAnyTokenEnabled: false,
      predictUpDownEnabled: false,
      predictPortfolioEnabled: false,
      predictHomeRedesignEnabled: false,
      predictSportCardLivePricesEnabled: true,
      isMembershipFeeWaiverEnabled: false,
      disablePolymarketV2Markets: false,
      predictSportsFeed: DEFAULT_PREDICT_SPORTS_FEED_FLAG,
      predictHomeCategories: DEFAULT_PREDICT_HOME_CATEGORIES_FLAG,
      predictWimbledonTab: DEFAULT_WIMBLEDON_TAB_FLAG,
    });
  });

  it('filters live sports leagues to supported values when enabled', () => {
    const result = resolvePredictFeatureFlags({
      remoteFeatureFlags: {
        predictLiveSports: {
          enabled: true,
          leagues: ['nba', 'nfl', 'epl', 'ucl'],
        },
      },
    });

    expect(result.liveSportsLeagues).toEqual(['nba', 'nfl', 'epl', 'ucl']);
  });

  it('returns no live sports leagues when live sports flag is disabled', () => {
    const result = resolvePredictFeatureFlags({
      remoteFeatureFlags: {
        predictLiveSports: {
          enabled: false,
          leagues: ['nba', 'nfl', 'ucl'],
        },
      },
    });

    expect(result.liveSportsLeagues).toEqual([]);
  });

  it('resolves the effective flag value (overrides already merged by the controller)', () => {
    mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) =>
      Boolean(
        flag &&
          typeof flag === 'object' &&
          'enabled' in flag &&
          (flag as { enabled: boolean }).enabled,
      ),
    );

    const result = resolvePredictFeatureFlags({
      remoteFeatureFlags: {
        predictFakOrders: { enabled: false, minimumVersion: '1.0.0' },
      },
    });

    expect(result.fakOrdersEnabled).toBe(false);
  });

  it('uses market highlights flag when version-gated validation returns true', () => {
    mockValidatedVersionGatedFeatureFlag.mockImplementationOnce(() => true);

    const marketHighlights = {
      enabled: true,
      minimumVersion: '1.0.0',
      highlights: [{ category: 'sports', markets: ['1', '2'] }],
    };

    const result = resolvePredictFeatureFlags({
      remoteFeatureFlags: {
        predictMarketHighlights: marketHighlights,
      },
    });

    expect(result.marketHighlightsFlag).toEqual(marketHighlights);
  });

  it('passes through series ids on market highlights entries unchanged', () => {
    mockValidatedVersionGatedFeatureFlag.mockImplementationOnce(() => true);

    const marketHighlights = {
      enabled: true,
      minimumVersion: '1.0.0',
      highlights: [
        {
          category: 'crypto',
          markets: ['direct-1'],
          series: ['series-1', 'series-2'],
        },
        { category: 'sports', series: ['series-3'] },
      ],
    };

    const result = resolvePredictFeatureFlags({
      remoteFeatureFlags: {
        predictMarketHighlights: marketHighlights,
      },
    });

    expect(result.marketHighlightsFlag).toEqual(marketHighlights);
  });

  it('falls back to default market highlights flag when validation returns false', () => {
    mockValidatedVersionGatedFeatureFlag.mockImplementationOnce(() => false);

    const result = resolvePredictFeatureFlags({
      remoteFeatureFlags: {
        predictMarketHighlights: {
          enabled: true,
          minimumVersion: '1.0.0',
          highlights: [{ category: 'sports', markets: ['1'] }],
        },
      },
    });

    expect(result.marketHighlightsFlag).toEqual(DEFAULT_MARKET_HIGHLIGHTS_FLAG);
  });

  describe('hiddenMarketsFlag', () => {
    it('uses hidden markets flag when version-gated validation returns true', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementationOnce(() => true);

      const hiddenMarkets = {
        enabled: true,
        minimumVersion: '1.0.0',
        hidden: [
          {
            category: 'ending-soon',
            marketIds: ['event-1'],
            slugs: ['guinea-bissau-election'],
          },
        ],
      };

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictHiddenMarkets: hiddenMarkets,
        },
      });

      expect(result.hiddenMarketsFlag).toEqual(hiddenMarkets);
    });

    it('fills missing entry arrays with empty defaults', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementationOnce(() => true);

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictHiddenMarkets: {
            enabled: true,
            minimumVersion: '1.0.0',
            hidden: [{ category: 'ending-soon', slugs: ['stale-market'] }],
          },
        },
      });

      expect(result.hiddenMarketsFlag.hidden).toEqual([
        { category: 'ending-soon', marketIds: [], slugs: ['stale-market'] },
      ]);
    });

    it('falls back to default hidden markets flag when validation returns false', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementationOnce(() => false);

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictHiddenMarkets: {
            enabled: true,
            minimumVersion: '1.0.0',
            hidden: [{ category: 'ending-soon', marketIds: ['event-1'] }],
          },
        },
      });

      expect(result.hiddenMarketsFlag).toEqual(DEFAULT_HIDDEN_MARKETS_FLAG);
    });

    it('falls back to default hidden markets flag when schema parsing fails', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementationOnce(() => true);

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictHiddenMarkets: {
            enabled: true,
            minimumVersion: '1.0.0',
            hidden: [{ marketIds: 'not-an-array' }],
          },
        },
      });

      expect(result.hiddenMarketsFlag).toEqual(DEFAULT_HIDDEN_MARKETS_FLAG);
    });

    it('resolves hidden markets flag from wrapped progressive rollout shape', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementationOnce(() => true);

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictHiddenMarkets: {
            name: 'group-a',
            value: {
              enabled: true,
              minimumVersion: '1.0.0',
              hidden: [{ category: 'ending-soon', marketIds: ['event-1'] }],
            },
          },
        },
      });

      expect(result.hiddenMarketsFlag.hidden).toEqual([
        { category: 'ending-soon', marketIds: ['event-1'], slugs: [] },
      ]);
    });
  });

  it('parses feeCollection from wrapped progressive rollout shape', () => {
    const result = resolvePredictFeatureFlags({
      remoteFeatureFlags: {
        predictFeeCollection: {
          name: 'group-a',
          value: {
            enabled: false,
            collector: '0x100c7b833bbd604a77890783439bbb9d65e31de7',
            metamaskFee: 0.03,
            providerFee: 0.04,
            waiveList: ['0xabc'],
            executors: ['0xdef'],
            permit2Enabled: true,
          },
        },
      },
    });

    expect(result.feeCollection).toEqual({
      enabled: false,
      collector: '0x100c7b833bbd604a77890783439bbb9d65e31de7',
      metamaskFee: 0.03,
      providerFee: 0.04,
      waiveList: ['0xabc'],
      executors: ['0xdef'],
      permit2Enabled: true,
    });
  });

  it('falls back to default feeCollection when schema parsing fails', () => {
    const result = resolvePredictFeatureFlags({
      remoteFeatureFlags: {
        predictFeeCollection: {
          enabled: true,
          collector: 'not-a-hex-address',
          metamaskFee: 0.01,
          providerFee: 0.02,
          waiveList: [],
          executors: [],
          permit2Enabled: false,
        },
      },
    });

    expect(result.feeCollection).toEqual(DEFAULT_FEE_COLLECTION_FLAG);
  });

  it('resolves version-gated booleans for fak orders and pay with any token', () => {
    mockValidatedVersionGatedFeatureFlag
      .mockImplementationOnce(() => false)
      .mockImplementationOnce(() => true)
      .mockImplementationOnce(() => false)
      .mockImplementationOnce(() => false);

    const result = resolvePredictFeatureFlags({
      remoteFeatureFlags: {
        predictFakOrders: {
          name: 'group-a',
          value: { enabled: true, minimumVersion: '1.0.0' },
        },
        predictWithAnyToken: {
          name: 'group-b',
          value: { enabled: true, minimumVersion: '1.0.0' },
        },
      },
    });

    expect(result.fakOrdersEnabled).toBe(true);
    expect(result.predictWithAnyTokenEnabled).toBe(false);
  });

  describe('predictSportCardLivePricesEnabled', () => {
    it('defaults to true so sport cards fetch live prices by default', () => {
      const result = resolvePredictFeatureFlags({});

      expect(result.predictSportCardLivePricesEnabled).toBe(true);
    });

    it('returns false when the remote flag is disabled and version gate passes', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) => {
        if (
          flag &&
          typeof flag === 'object' &&
          'enabled' in flag &&
          'minimumVersion' in flag
        ) {
          return (flag as { enabled: boolean }).enabled;
        }
        return undefined;
      });

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictSportCardLivePrices: {
            enabled: false,
            minimumVersion: '1.0.0',
          },
        },
      });

      expect(result.predictSportCardLivePricesEnabled).toBe(false);
    });
  });

  describe('isMembershipFeeWaiverEnabled', () => {
    it('defaults to false when the remote flag is missing', () => {
      const result = resolvePredictFeatureFlags({});

      expect(result.isMembershipFeeWaiverEnabled).toBe(false);
    });

    it('returns true when the remote flag is true', () => {
      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictSubscriptionFeeWaiverEnabled: true,
        },
      });

      expect(result.isMembershipFeeWaiverEnabled).toBe(true);
    });

    it('returns false when the remote flag is false', () => {
      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictSubscriptionFeeWaiverEnabled: false,
        },
      });

      expect(result.isMembershipFeeWaiverEnabled).toBe(false);
    });

    it('returns true when the remote JSON flag has enabled set to true', () => {
      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictSubscriptionFeeWaiverEnabled: {
            enabled: true,
          },
        },
      });

      expect(result.isMembershipFeeWaiverEnabled).toBe(true);
    });

    it('returns false when the remote JSON flag has enabled set to false', () => {
      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictSubscriptionFeeWaiverEnabled: {
            enabled: false,
          },
        },
      });

      expect(result.isMembershipFeeWaiverEnabled).toBe(false);
    });

    it('unwraps a progressive rollout wrapper for the remote JSON flag', () => {
      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictSubscriptionFeeWaiverEnabled: {
            name: 'rollout',
            value: {
              enabled: true,
            },
          },
        },
      });

      expect(result.isMembershipFeeWaiverEnabled).toBe(true);
    });

    it('returns false when the remote flag value is malformed', () => {
      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictSubscriptionFeeWaiverEnabled: 'false',
        },
      });

      expect(result.isMembershipFeeWaiverEnabled).toBe(false);
    });
  });

  describe('predictWimbledonTab', () => {
    it('returns default disabled flag when flag is missing', () => {
      const result = resolvePredictFeatureFlags({});

      expect(result.predictWimbledonTab).toEqual(DEFAULT_WIMBLEDON_TAB_FLAG);
    });

    it('uses default query params when enabled flag omits query params', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) =>
        Boolean(
          flag &&
            typeof flag === 'object' &&
            'enabled' in flag &&
            (flag as { enabled: boolean }).enabled,
        ),
      );

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictWimbledon: {
            enabled: true,
            minimumVersion: '1.0.0',
          },
        },
      });

      expect(result.predictWimbledonTab).toEqual({
        ...DEFAULT_WIMBLEDON_TAB_FLAG,
        enabled: true,
        minimumVersion: '1.0.0',
      });
    });

    it('uses remote query params when provided', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) =>
        Boolean(
          flag &&
            typeof flag === 'object' &&
            'enabled' in flag &&
            (flag as { enabled: boolean }).enabled,
        ),
      );

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictWimbledon: {
            enabled: true,
            minimumVersion: '1.0.0',
            queryParams: 'tag_slug=wimbledon&order=volume24hr',
          },
        },
      });

      expect(result.predictWimbledonTab).toEqual({
        enabled: true,
        minimumVersion: '1.0.0',
        queryParams: 'tag_slug=wimbledon&order=volume24hr',
      });
    });

    it('falls back to default when schema parsing fails', () => {
      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictWimbledon: {
            enabled: true,
            minimumVersion: '1.0.0',
            queryParams: 12345,
          },
        },
      });

      expect(result.predictWimbledonTab).toEqual(DEFAULT_WIMBLEDON_TAB_FLAG);
    });
  });

  describe('predictHomeCategories', () => {
    const remoteCategories = {
      enabled: true,
      minimumVersion: '1.0.0',
      categories: [
        { id: 'tech', tagSlug: 'tech', label: 'Tech', iconName: 'Data' },
        { id: 'sports', tagSlug: 'sports', enabled: false },
        { id: 'culture', tagSlug: 'pop-culture', label: 'Culture' },
      ],
    };

    it('returns bundled categories when flag is missing', () => {
      expect(resolvePredictFeatureFlags({}).predictHomeCategories).toEqual(
        DEFAULT_PREDICT_HOME_CATEGORIES_FLAG,
      );
    });

    const passCategoriesVersionGate = () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) =>
        flag && typeof flag === 'object' && 'categories' in flag
          ? Boolean((flag as { enabled?: boolean }).enabled)
          : undefined,
      );
    };

    it('returns remote categories in LD order with defaulted enabled flags', () => {
      passCategoriesVersionGate();
      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: { predictHomeCategories: remoteCategories },
      });

      expect(result.predictHomeCategories.categories).toEqual([
        {
          id: 'tech',
          tagSlug: 'tech',
          label: 'Tech',
          iconName: 'Data',
          enabled: true,
        },
        { id: 'sports', tagSlug: 'sports', enabled: false },
        {
          id: 'culture',
          tagSlug: 'pop-culture',
          label: 'Culture',
          enabled: true,
        },
      ]);
    });

    it('falls back to bundled categories when version requirement is not met', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) =>
        flag && typeof flag === 'object' && 'categories' in flag
          ? false
          : undefined,
      );
      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictHomeCategories: {
            ...remoteCategories,
            minimumVersion: '99.0.0',
          },
        },
      });

      expect(result.predictHomeCategories).toEqual(
        DEFAULT_PREDICT_HOME_CATEGORIES_FLAG,
      );
    });

    it('falls back to bundled categories when the flag is disabled', () => {
      passCategoriesVersionGate();
      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictHomeCategories: { ...remoteCategories, enabled: false },
        },
      });

      expect(result.predictHomeCategories).toEqual(
        DEFAULT_PREDICT_HOME_CATEGORIES_FLAG,
      );
    });

    it('falls back to bundled categories when an entry is missing id or tagSlug', () => {
      passCategoriesVersionGate();
      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictHomeCategories: {
            enabled: true,
            minimumVersion: '1.0.0',
            categories: [{ id: 'tech', label: 'Tech' }],
          },
        },
      });

      expect(result.predictHomeCategories).toEqual(
        DEFAULT_PREDICT_HOME_CATEGORIES_FLAG,
      );
    });

    it('falls back to bundled categories when every entry is disabled', () => {
      passCategoriesVersionGate();
      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictHomeCategories: {
            enabled: true,
            minimumVersion: '1.0.0',
            categories: [{ id: 'tech', tagSlug: 'tech', enabled: false }],
          },
        },
      });

      expect(result.predictHomeCategories).toEqual(
        DEFAULT_PREDICT_HOME_CATEGORIES_FLAG,
      );
    });
  });

  describe('predictSportsFeed', () => {
    it('returns bundled config when flag is missing', () => {
      const result = resolvePredictFeatureFlags({});

      expect(result.predictSportsFeed).toEqual(
        DEFAULT_PREDICT_SPORTS_FEED_FLAG,
      );
    });

    it('falls back to bundled config when version gate fails', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) => {
        if (flag && typeof flag === 'object' && 'tabs' in flag) {
          return false;
        }
        return undefined;
      });

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictSportsFeed: {
            enabled: true,
            minimumVersion: '99.0.0',
            tabs: [],
          },
        },
      });

      expect(result.predictSportsFeed).toEqual(
        DEFAULT_PREDICT_SPORTS_FEED_FLAG,
      );
    });

    it('uses remote sports feed config when version gate passes', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) => {
        if (flag && typeof flag === 'object' && 'tabs' in flag) {
          return true;
        }
        return undefined;
      });

      const remoteSportsFeed = {
        enabled: true,
        minimumVersion: '1.0.0',
        tabs: [
          {
            id: 'soccer',
            titleKey: 'predict.feed.tabs.soccer',
            tagSlug: 'soccer',
            chips: [
              {
                id: 'games',
                kind: 'games',
                titleKey: 'predict.feed.filters.games',
              },
              {
                id: 'mls',
                kind: 'tag',
                titleKey: 'predict.feed.filters.mls',
                tagSlug: 'mls',
              },
            ],
          },
        ],
      };

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictSportsFeed: remoteSportsFeed,
        },
      });

      expect(result.predictSportsFeed).toEqual(remoteSportsFeed);
    });

    it('falls back to bundled config when schema parsing fails', () => {
      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictSportsFeed: {
            enabled: true,
            minimumVersion: '1.0.0',
            tabs: [{ chips: [] }],
          },
        },
      });

      expect(result.predictSportsFeed).toEqual(
        DEFAULT_PREDICT_SPORTS_FEED_FLAG,
      );
    });
  });

  describe('predictPortfolioEnabled', () => {
    it('returns false when flag is missing', () => {
      const result = resolvePredictFeatureFlags({});

      expect(result.predictPortfolioEnabled).toBe(false);
    });

    it('returns true when enabled and version gate passes', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) => {
        if (
          flag &&
          typeof flag === 'object' &&
          'minimumVersion' in flag &&
          !('leagues' in flag) &&
          !('tagSlug' in flag)
        ) {
          return true;
        }
        return undefined;
      });

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictPortfolio: {
            enabled: true,
            minimumVersion: '1.0.0',
          },
        },
      });

      expect(result.predictPortfolioEnabled).toBe(true);
    });

    it('returns false when flag is disabled', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) => {
        if (
          flag &&
          typeof flag === 'object' &&
          'minimumVersion' in flag &&
          !('leagues' in flag) &&
          !('tagSlug' in flag)
        ) {
          return false;
        }
        return undefined;
      });

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictPortfolio: {
            enabled: false,
            minimumVersion: '1.0.0',
          },
        },
      });

      expect(result.predictPortfolioEnabled).toBe(false);
    });

    it('returns false when flag is malformed', () => {
      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictPortfolio: {
            enabled: 'true',
            minimumVersion: '1.0.0',
          },
        },
      });

      expect(result.predictPortfolioEnabled).toBe(false);
    });

    it('returns false when version gate fails', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) => {
        if (
          flag &&
          typeof flag === 'object' &&
          'minimumVersion' in flag &&
          !('leagues' in flag) &&
          !('tagSlug' in flag)
        ) {
          return false;
        }
        return undefined;
      });

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictPortfolio: {
            enabled: true,
            minimumVersion: '99.0.0',
          },
        },
      });

      expect(result.predictPortfolioEnabled).toBe(false);
    });

    it('unwraps progressive rollout shape', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) => {
        if (
          flag &&
          typeof flag === 'object' &&
          'minimumVersion' in flag &&
          !('leagues' in flag) &&
          !('tagSlug' in flag)
        ) {
          return true;
        }
        return undefined;
      });

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictPortfolio: {
            name: 'group-a',
            value: {
              enabled: true,
              minimumVersion: '1.0.0',
            },
          },
        },
      });

      expect(result.predictPortfolioEnabled).toBe(true);
    });
  });

  describe('disablePolymarketV2Markets', () => {
    const mockVersionGate = (result: boolean | undefined) =>
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) => {
        if (
          flag &&
          typeof flag === 'object' &&
          'minimumVersion' in flag &&
          !('leagues' in flag) &&
          !('tagSlug' in flag)
        ) {
          return result;
        }
        return undefined;
      });

    it('returns false when flag is missing', () => {
      const result = resolvePredictFeatureFlags({});

      expect(result.disablePolymarketV2Markets).toBe(false);
    });

    it('returns true when enabled and version gate passes', () => {
      mockVersionGate(true);

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictDisablePolymarketV2Markets: {
            enabled: true,
            minimumVersion: '1.0.0',
          },
        },
      });

      expect(result.disablePolymarketV2Markets).toBe(true);
    });

    it('returns false when flag is disabled', () => {
      mockVersionGate(false);

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictDisablePolymarketV2Markets: {
            enabled: false,
            minimumVersion: '1.0.0',
          },
        },
      });

      expect(result.disablePolymarketV2Markets).toBe(false);
    });

    it('returns false when version gate fails', () => {
      mockVersionGate(false);

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictDisablePolymarketV2Markets: {
            enabled: true,
            minimumVersion: '99.0.0',
          },
        },
      });

      expect(result.disablePolymarketV2Markets).toBe(false);
    });

    it('returns false when flag is malformed', () => {
      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictDisablePolymarketV2Markets: {
            enabled: 'true',
            minimumVersion: '1.0.0',
          },
        },
      });

      expect(result.disablePolymarketV2Markets).toBe(false);
    });

    it('unwraps progressive rollout shape', () => {
      mockVersionGate(true);

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictDisablePolymarketV2Markets: {
            name: 'group-a',
            value: {
              enabled: true,
              minimumVersion: '1.0.0',
            },
          },
        },
      });

      expect(result.disablePolymarketV2Markets).toBe(true);
    });
  });

  describe('chainlinkApiKey', () => {
    const fakeKey = 'fake-chainlink-key-for-tests';
    const mockVersionGate = (result: boolean | undefined) =>
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) =>
        flag && typeof flag === 'object' && 'chainlinkApiKey' in flag
          ? result
          : undefined,
      );

    it('is undefined when the flag is missing', () => {
      const result = resolvePredictFeatureFlags({});

      expect(result.chainlinkApiKey).toBeUndefined();
      expect(result).not.toHaveProperty('chainlinkApiKey');
    });

    it('returns the key when the flag is enabled and the version gate passes', () => {
      mockVersionGate(true);

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictCryptoPriceFeed: {
            enabled: true,
            minimumVersion: '8.20.0',
            chainlinkApiKey: fakeKey,
          },
        },
      });

      expect(result.chainlinkApiKey).toBe(fakeKey);
    });

    it('is undefined when the flag is disabled or below its minimum version', () => {
      mockVersionGate(false);

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictCryptoPriceFeed: {
            enabled: true,
            minimumVersion: '99.0.0',
            chainlinkApiKey: fakeKey,
          },
        },
      });

      expect(result.chainlinkApiKey).toBeUndefined();
    });

    it.each([
      ['empty', ''],
      ['blank', '   '],
      ['empty after trim', ' \t\n '],
      ['not a string', 42],
      ['longer than 512 characters', 'k'.repeat(513)],
      ['holding a control character', 'fake\u0007key'],
      ['holding a tab inside it', 'fake\tkey'],
      ['holding a non-ASCII character', 'fake-kéy'],
    ])('is undefined when the key is %s', (_label, chainlinkApiKey) => {
      mockVersionGate(true);

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictCryptoPriceFeed: {
            enabled: true,
            minimumVersion: '8.20.0',
            chainlinkApiKey,
          },
        },
      });

      expect(result.chainlinkApiKey).toBeUndefined();
    });

    it('trims the key', () => {
      mockVersionGate(true);

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictCryptoPriceFeed: {
            enabled: true,
            minimumVersion: '8.20.0',
            chainlinkApiKey: ` ${fakeKey} `,
          },
        },
      });

      expect(result.chainlinkApiKey).toBe(fakeKey);
    });

    it('accepts a key of 512 printable ASCII characters', () => {
      mockVersionGate(true);
      const longKey = `a${' ~'.repeat(255)}z`;

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictCryptoPriceFeed: {
            enabled: true,
            minimumVersion: '8.20.0',
            chainlinkApiKey: longKey,
          },
        },
      });

      expect(longKey).toHaveLength(512);
      expect(result.chainlinkApiKey).toBe(longKey);
    });

    it('unwraps the progressive rollout shape', () => {
      mockVersionGate(true);

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictCryptoPriceFeed: {
            name: 'group-a',
            value: {
              enabled: true,
              minimumVersion: '8.20.0',
              chainlinkApiKey: fakeKey,
            },
          },
        },
      });

      expect(result.chainlinkApiKey).toBe(fakeKey);
    });
  });

  describe('predictHomeRedesignEnabled', () => {
    it('returns false when flag is missing', () => {
      const result = resolvePredictFeatureFlags({});

      expect(result.predictHomeRedesignEnabled).toBe(false);
    });

    it('returns true when enabled and version gate passes', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) => {
        if (
          flag &&
          typeof flag === 'object' &&
          'minimumVersion' in flag &&
          !('leagues' in flag) &&
          !('tagSlug' in flag)
        ) {
          return true;
        }
        return undefined;
      });

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictHomeRedesign: {
            enabled: true,
            minimumVersion: '1.0.0',
          },
        },
      });

      expect(result.predictHomeRedesignEnabled).toBe(true);
    });

    it('returns false when flag is disabled', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) => {
        if (
          flag &&
          typeof flag === 'object' &&
          'minimumVersion' in flag &&
          !('leagues' in flag) &&
          !('tagSlug' in flag)
        ) {
          return false;
        }
        return undefined;
      });

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictHomeRedesign: {
            enabled: false,
            minimumVersion: '1.0.0',
          },
        },
      });

      expect(result.predictHomeRedesignEnabled).toBe(false);
    });

    it('returns false when flag is malformed', () => {
      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictHomeRedesign: {
            enabled: 'true',
            minimumVersion: '1.0.0',
          },
        },
      });

      expect(result.predictHomeRedesignEnabled).toBe(false);
    });

    it('returns false when version gate fails', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) => {
        if (
          flag &&
          typeof flag === 'object' &&
          'minimumVersion' in flag &&
          !('leagues' in flag) &&
          !('tagSlug' in flag)
        ) {
          return false;
        }
        return undefined;
      });

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictHomeRedesign: {
            enabled: true,
            minimumVersion: '99.0.0',
          },
        },
      });

      expect(result.predictHomeRedesignEnabled).toBe(false);
    });

    it('unwraps progressive rollout shape', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) => {
        if (
          flag &&
          typeof flag === 'object' &&
          'minimumVersion' in flag &&
          !('leagues' in flag) &&
          !('tagSlug' in flag)
        ) {
          return true;
        }
        return undefined;
      });

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictHomeRedesign: {
            name: 'group-a',
            value: {
              enabled: true,
              minimumVersion: '1.0.0',
            },
          },
        },
      });

      expect(result.predictHomeRedesignEnabled).toBe(true);
    });
  });

  describe('extendedSportsMarketsLeagues', () => {
    it('returns empty array when flag is missing', () => {
      const result = resolvePredictFeatureFlags({});

      expect(result.extendedSportsMarketsLeagues).toEqual([]);
    });

    it('returns empty array when flag is disabled', () => {
      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictExtendedSportsMarkets: {
            ...DEFAULT_EXTENDED_SPORTS_MARKETS_FLAG,
            enabled: false,
            leagues: ['nba', 'ucl'],
          },
        },
      });

      expect(result.extendedSportsMarketsLeagues).toEqual([]);
    });

    it('returns empty array when version check fails', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) => {
        if (flag && typeof flag === 'object' && 'leagues' in flag) {
          return false;
        }
        return undefined;
      });

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictExtendedSportsMarkets: {
            enabled: true,
            minimumVersion: '99.0.0',
            leagues: ['nba', 'ucl'],
          },
        },
      });

      expect(result.extendedSportsMarketsLeagues).toEqual([]);
    });

    it('returns filtered leagues when enabled and version check passes', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) => {
        if (flag && typeof flag === 'object' && 'leagues' in flag) {
          return true;
        }
        return undefined;
      });

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictExtendedSportsMarkets: {
            enabled: true,
            minimumVersion: '1.0.0',
            leagues: ['nba', 'ucl', 'fake_league'],
          },
        },
      });

      expect(result.extendedSportsMarketsLeagues).toEqual(['nba', 'ucl']);
    });

    it('unwraps progressive rollout shape', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) => {
        if (flag && typeof flag === 'object' && 'leagues' in flag) {
          return true;
        }
        return undefined;
      });

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictExtendedSportsMarkets: {
            name: 'group-a',
            value: {
              enabled: true,
              minimumVersion: '1.0.0',
              leagues: ['nba', 'epl'],
            },
          },
        },
      });

      expect(result.extendedSportsMarketsLeagues).toEqual(['nba', 'epl']);
    });

    it('applies local override over remote flag', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) =>
        Boolean(
          flag &&
            typeof flag === 'object' &&
            'enabled' in flag &&
            'leagues' in flag &&
            (flag as { enabled: boolean }).enabled,
        ),
      );

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictExtendedSportsMarkets: {
            enabled: false,
            minimumVersion: '1.0.0',
            leagues: ['nba', 'ucl'],
          },
        },
      });

      expect(result.extendedSportsMarketsLeagues).toEqual([]);
    });
  });

  describe('enabledSportsMarketTypes', () => {
    it('returns empty array when flag is missing', () => {
      const result = resolvePredictFeatureFlags({});

      expect(result.enabledSportsMarketTypes).toEqual([]);
    });

    it('returns supported market types when enabledSportsMarketTypes is missing', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) => {
        if (flag && typeof flag === 'object' && 'leagues' in flag) {
          return true;
        }
        return undefined;
      });

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictExtendedSportsMarkets: {
            enabled: true,
            minimumVersion: '1.0.0',
            leagues: ['nba'],
          },
        },
      });

      expect(result.enabledSportsMarketTypes).toEqual(
        Array.from(SUPPORTED_SPORTS_MARKET_TYPES),
      );
    });

    it('keeps the new full-tie-outcome market types when enabled', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) => {
        if (flag && typeof flag === 'object' && 'leagues' in flag) {
          return true;
        }
        return undefined;
      });

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictExtendedSportsMarkets: {
            enabled: true,
            minimumVersion: '1.0.0',
            leagues: ['fifwc'],
            enabledSportsMarketTypes: [
              'moneyline',
              'soccer_extra_time',
              'soccer_penalty_shootout',
            ],
          },
        },
      });

      expect(result.enabledSportsMarketTypes).toEqual([
        'moneyline',
        'soccer_extra_time',
        'soccer_penalty_shootout',
      ]);
    });

    it('returns empty array when enabledSportsMarketTypes is explicit empty array', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) => {
        if (flag && typeof flag === 'object' && 'leagues' in flag) {
          return true;
        }
        return undefined;
      });

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictExtendedSportsMarkets: {
            enabled: true,
            minimumVersion: '1.0.0',
            leagues: ['nba'],
            enabledSportsMarketTypes: [],
          },
        },
      });

      expect(result.enabledSportsMarketTypes).toEqual([]);
    });

    it('returns empty array when flag is disabled', () => {
      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictExtendedSportsMarkets: {
            ...DEFAULT_EXTENDED_SPORTS_MARKETS_FLAG,
            enabled: false,
            leagues: ['nba'],
            enabledSportsMarketTypes: ['moneyline', 'spreads', 'totals'],
          },
        },
      });

      expect(result.enabledSportsMarketTypes).toEqual([]);
    });

    it('returns empty array when version check fails', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) => {
        if (flag && typeof flag === 'object' && 'leagues' in flag) {
          return false;
        }
        return undefined;
      });

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictExtendedSportsMarkets: {
            enabled: true,
            minimumVersion: '99.0.0',
            leagues: ['nba'],
            enabledSportsMarketTypes: ['moneyline', 'spreads', 'totals'],
          },
        },
      });

      expect(result.enabledSportsMarketTypes).toEqual([]);
    });

    it('returns filtered market types when enabled and version check passes', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) => {
        if (flag && typeof flag === 'object' && 'leagues' in flag) {
          return true;
        }
        return undefined;
      });

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictExtendedSportsMarkets: {
            enabled: true,
            minimumVersion: '1.0.0',
            leagues: ['nba'],
            enabledSportsMarketTypes: [
              'moneyline',
              'MONEYLINE',
              'spreads',
              'totals',
              'first_half_moneyline',
              'first_half_spreads',
              'team_totals_home',
              'team_totals_away',
              'anytime_touchdowns',
              'first_touchdowns',
              'rushing_yards',
              'receiving_yards',
              'soccer_halftime_result',
              'soccer_player_goals',
              'points',
            ],
          },
        },
      });

      expect(result.enabledSportsMarketTypes).toEqual([
        'moneyline',
        'spreads',
        'totals',
        'first_half_moneyline',
        'first_half_spreads',
        'team_totals_home',
        'team_totals_away',
        'anytime_touchdowns',
        'first_touchdowns',
        'rushing_yards',
        'receiving_yards',
        'soccer_halftime_result',
        'soccer_player_goals',
      ]);
    });

    it('applies local override over remote flag', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) =>
        Boolean(
          flag &&
            typeof flag === 'object' &&
            'enabled' in flag &&
            'leagues' in flag &&
            (flag as { enabled: boolean }).enabled,
        ),
      );

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictExtendedSportsMarkets: {
            enabled: true,
            minimumVersion: '1.0.0',
            leagues: ['nba'],
            enabledSportsMarketTypes: ['totals'],
          },
        },
      });

      expect(result.enabledSportsMarketTypes).toEqual(['totals']);
    });
  });

  describe('nonRegTimeSportsMarketTypes', () => {
    it('returns the default full-tie market type when flag is missing', () => {
      const result = resolvePredictFeatureFlags({});

      expect(result.nonRegTimeSportsMarketTypes).toEqual(
        DEFAULT_NON_REG_TIME_SPORTS_MARKET_TYPES,
      );
    });

    it('uses the default full-tie market type when the optional remote field is missing', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) => {
        if (flag && typeof flag === 'object' && 'leagues' in flag) {
          return true;
        }
        return undefined;
      });

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictExtendedSportsMarkets: {
            enabled: true,
            minimumVersion: '1.0.0',
            leagues: ['ucl'],
            enabledSportsMarketTypes: ['moneyline'],
          },
        },
      });

      expect(result.nonRegTimeSportsMarketTypes).toEqual(
        DEFAULT_NON_REG_TIME_SPORTS_MARKET_TYPES,
      );
    });

    it('replaces the default list when the optional remote field is present', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) => {
        if (flag && typeof flag === 'object' && 'leagues' in flag) {
          return true;
        }
        return undefined;
      });

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictExtendedSportsMarkets: {
            enabled: true,
            minimumVersion: '1.0.0',
            leagues: ['ucl'],
            nonRegTimeSportsMarketTypes: [
              'moneyline',
              'MONEYLINE',
              'unsupported_market',
            ],
          },
        },
      });

      expect(result.nonRegTimeSportsMarketTypes).toEqual(['moneyline']);
    });

    it('falls back to the default list when the flag fails the version gate', () => {
      mockValidatedVersionGatedFeatureFlag.mockImplementation((flag) => {
        if (flag && typeof flag === 'object' && 'leagues' in flag) {
          return false;
        }
        return undefined;
      });

      const result = resolvePredictFeatureFlags({
        remoteFeatureFlags: {
          predictExtendedSportsMarkets: {
            enabled: true,
            minimumVersion: '99.0.0',
            leagues: ['ucl'],
            nonRegTimeSportsMarketTypes: ['moneyline'],
          },
        },
      });

      expect(result.nonRegTimeSportsMarketTypes).toEqual(
        DEFAULT_NON_REG_TIME_SPORTS_MARKET_TYPES,
      );
    });
  });
});
