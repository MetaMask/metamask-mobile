import { PERPS_CONSTANTS, type AccountState } from '@metamask/perps-controller';
import { strings } from '../../../../../locales/i18n';
import {
  calculateCrossMarginAccountSummaryFromAccount,
  getCrossLiquidationRefreshKey,
  getCrossMarginRatioAlert,
  getCrossMarginVenueAccount,
  getCrossMarginRatioAlertLabel,
  getCrossAccountKey,
  getCrossMarginSummaryThrottleMs,
  liquidationPriceForOrderSide,
  presentCrossLiquidationEstimate,
  selectOrderLiquidationRow,
} from './crossMarginSummary';
import {
  CROSS_MARGIN_SUMMARY_SLOW_NETWORK_LOW_HARDWARE_THROTTLE_MS,
  CROSS_MARGIN_SUMMARY_SLOW_NETWORK_THROTTLE_MS,
} from '../constants/perpsConfig';

const crossMarginSummary = {
  accountValue: '1000',
  maintenanceMargin: '250',
  marginUsed: '500',
  notional: '12500',
};

const venueTotals = {
  spendableBalance: '0',
  withdrawableBalance: '0',
  marginUsed: '0',
  unrealizedPnl: '0',
  returnOnEquity: '0',
};
const hyperliquidAccount: AccountState = {
  ...venueTotals,
  totalBalance: '2000',
  crossMarginSummary,
  spotCollateral: '0',
};
// Aggregated accounts sum venue totals and keep venue margin figures per venue.
const aggregateOf = (hyperliquid: AccountState): AccountState => ({
  ...venueTotals,
  totalBalance: '2500',
  providerStates: {
    hyperliquid: {
      status: 'available',
      state: hyperliquid,
      providerId: 'hyperliquid',
    },
    lighter: {
      status: 'available',
      state: { ...venueTotals, totalBalance: '500' },
      providerId: 'lighter',
    },
  },
});
const aggregatedAccount = aggregateOf(hyperliquidAccount);

describe('crossMarginSummary', () => {
  describe('getCrossMarginVenueAccount', () => {
    const taggedHyperliquidAccount: AccountState = {
      ...hyperliquidAccount,
      providerId: 'hyperliquid',
    };
    const lighterUnavailableAccount: AccountState = {
      ...aggregatedAccount,
      providerStates: {
        ...aggregatedAccount.providerStates,
        lighter: { status: 'unavailable', providerId: 'lighter' },
      },
    };
    const pendingAccount: AccountState = {
      ...aggregatedAccount,
      providerStates: {
        hyperliquid: { status: 'pending', providerId: 'hyperliquid' },
      },
    };
    it.each([
      [
        'a direct account for its own venue',
        taggedHyperliquidAccount,
        'hyperliquid',
        taggedHyperliquidAccount,
      ],
      [
        'null for a direct account of another venue',
        taggedHyperliquidAccount,
        'lighter',
        null,
      ],
      [
        'an untagged direct account for the live venue',
        hyperliquidAccount,
        'hyperliquid',
        hyperliquidAccount,
      ],
      [
        'null for an untagged direct account when another venue is requested',
        hyperliquidAccount,
        'lighter',
        null,
      ],
      [
        'a direct account when no venue is requested',
        taggedHyperliquidAccount,
        undefined,
        taggedHyperliquidAccount,
      ],
      [
        'null for an unavailable Lighter beside a reporting Hyperliquid',
        lighterUnavailableAccount,
        'lighter',
        null,
      ],
      [
        'the named venue of an aggregate',
        aggregatedAccount,
        'hyperliquid',
        hyperliquidAccount,
      ],
      ['null for an aggregate without a venue', aggregatedAccount, null, null],
      [
        'null for a venue that has not reported',
        pendingAccount,
        'hyperliquid',
        null,
      ],
    ] as const)('returns %s', (_, account, providerId, expected) => {
      expect(
        getCrossMarginVenueAccount(account, providerId, 'hyperliquid'),
      ).toBe(expected);
    });
  });

  describe('calculateCrossMarginAccountSummaryFromAccount', () => {
    it('summarizes the venue of an aggregated account', () => {
      const result = calculateCrossMarginAccountSummaryFromAccount(
        aggregatedAccount,
        'hyperliquid',
      );

      expect(result).toEqual({
        maintenanceMargin: 250,
        accountRatio: 0.25,
        accountLeverage: 6.25,
        crossMarginUsage: 0.5,
      });
    });

    it('leaves a Lighter market blank when only the Hyperliquid account is loaded', () => {
      const result = calculateCrossMarginAccountSummaryFromAccount(
        { ...hyperliquidAccount, providerId: 'hyperliquid' },
        'lighter',
      );

      expect(result).toEqual({
        maintenanceMargin: undefined,
        accountRatio: undefined,
        accountLeverage: undefined,
        crossMarginUsage: undefined,
      });
    });

    it('derives the summary from the account with no spot collateral', () => {
      const account = {
        totalBalance: '2000',
        crossMarginSummary,
        spotCollateral: '0',
      } as AccountState;

      const result = calculateCrossMarginAccountSummaryFromAccount(account);

      expect(result).toEqual({
        maintenanceMargin: 250,
        accountRatio: 0.25,
        accountLeverage: 6.25,
        crossMarginUsage: 0.5,
      });
    });

    it('counts the account spot collateral in the ratio and usage', () => {
      const account = {
        totalBalance: '2000',
        crossMarginSummary: {
          ...crossMarginSummary,
          accountValue: '100',
          maintenanceMargin: '60',
          marginUsed: '60',
        },
        spotCollateral: '900',
      } as AccountState;

      const result = calculateCrossMarginAccountSummaryFromAccount(account);

      expect(result.accountRatio).toBeCloseTo(0.06, 10);
      expect(result.crossMarginUsage).toBeCloseTo(0.06, 10);
    });

    it('keeps the ratio and usage unknown until the account publishes spot collateral', () => {
      const account = {
        totalBalance: '2000',
        crossMarginSummary,
      } as AccountState;

      const result = calculateCrossMarginAccountSummaryFromAccount(account);

      expect(result.maintenanceMargin).toBe(250);
      expect(result.accountRatio).toBeUndefined();
      expect(result.crossMarginUsage).toBeUndefined();
    });

    it.each([
      // Standard: cross notional over the cross account value.
      ['disabled', 12.5],
      ['default', 12.5],
      // Unified, portfolio margin and unknown: over total equity.
      ['unifiedAccount', 6.25],
      [undefined, 6.25],
    ])('derives leverage for account mode %s', (accountMode, leverage) => {
      const result = calculateCrossMarginAccountSummaryFromAccount({
        totalBalance: '2000',
        crossMarginSummary,
        spotCollateral: '0',
        accountMode,
      } as AccountState);

      expect(result.accountLeverage).toBe(leverage);
    });

    it('returns undefined metrics for a null account', () => {
      expect(calculateCrossMarginAccountSummaryFromAccount(null)).toEqual({
        maintenanceMargin: undefined,
        accountRatio: undefined,
        accountLeverage: undefined,
        crossMarginUsage: undefined,
      });
    });
  });

  describe('getCrossAccountKey', () => {
    const account = {
      totalBalance: '2000',
      crossMarginSummary,
      spotCollateral: '10',
      accountMode: 'unifiedAccount',
    } as AccountState;

    it('changes with the figures a Cross estimate uses', () => {
      const key = getCrossAccountKey(account);

      expect(getCrossAccountKey({ ...account, totalBalance: '1' })).toBe(key);
      expect(getCrossAccountKey({ ...account, spotCollateral: '11' })).not.toBe(
        key,
      );
      expect(
        getCrossAccountKey({ ...account, accountMode: 'disabled' }),
      ).not.toBe(key);
      expect(
        getCrossAccountKey({
          ...account,
          crossMarginSummary: {
            ...crossMarginSummary,
            maintenanceMargin: '251',
          },
        }),
      ).not.toBe(key);
    });

    it('is undefined while the account is unknown', () => {
      expect(getCrossAccountKey(null)).toBeUndefined();
    });
  });

  describe('getCrossMarginRatioAlert', () => {
    it.each([
      [undefined, undefined],
      ['safe' as const, undefined],
      ['warning' as const, 'warning'],
      ['danger' as const, 'danger'],
    ])('maps %s to %s', (tone, alert) => {
      expect(getCrossMarginRatioAlert(tone)).toBe(alert);
    });

    it('masks the ratio while privacy mode is on', () => {
      expect(getCrossMarginRatioAlertLabel(0.8, true)).toBe('••••••');
      expect(getCrossMarginRatioAlertLabel(0.8, false)).toBe('80%');
    });
  });

  describe('getCrossLiquidationRefreshKey', () => {
    const account = {
      crossMarginSummary,
      spotCollateral: '0',
    } as AccountState;

    it('changes when the cross figures, spot, or open position change', () => {
      const base = getCrossLiquidationRefreshKey({
        account,
        positionSize: '4',
      });

      expect(
        getCrossLiquidationRefreshKey({
          account: {
            ...account,
            crossMarginSummary: { ...crossMarginSummary, accountValue: '900' },
          },
          positionSize: '4',
        }),
      ).not.toBe(base);
      expect(
        getCrossLiquidationRefreshKey({
          account: { ...account, spotCollateral: '50' },
          positionSize: '4',
        }),
      ).not.toBe(base);
      expect(
        getCrossLiquidationRefreshKey({ account, positionSize: '5' }),
      ).not.toBe(base);
    });

    it('follows the venue figures of an aggregated account', () => {
      const keyFor = (account: AccountState) =>
        getCrossLiquidationRefreshKey({
          account,
          positionSize: '4',
          providerId: 'hyperliquid',
        });
      const changed = aggregateOf({
        ...hyperliquidAccount,
        crossMarginSummary: { ...crossMarginSummary, maintenanceMargin: '300' },
      });

      expect(keyFor(changed)).not.toBe(keyFor(aggregatedAccount));
    });

    it('keeps the key when only unrelated fields change', () => {
      expect(
        getCrossLiquidationRefreshKey({
          account: { ...account, totalBalance: '1234' },
          positionSize: '4',
        }),
      ).toBe(getCrossLiquidationRefreshKey({ account, positionSize: '4' }));
    });
  });

  describe('selectOrderLiquidationRow', () => {
    it('renders the cross estimate with its distance price', () => {
      expect(
        selectOrderLiquidationRow({
          isCrossOrder: true,
          crossEstimate: { status: 'price', price: '25.25' },
          hasValidAmount: true,
          isolatedPrice: '80',
        }),
      ).toEqual({
        display: '$25.25',
        rawPrice: '25.25',
        contentKey: 'cross_liquidation_price',
        distancePrice: 25.25,
      });
    });

    it('shows the fallback while the cross estimate is unavailable', () => {
      expect(
        selectOrderLiquidationRow({
          isCrossOrder: true,
          crossEstimate: { status: 'unavailable', reason: 'missing_inputs' },
          hasValidAmount: true,
          isolatedPrice: '80',
        }),
      ).toEqual({
        display: PERPS_CONSTANTS.FallbackDataDisplay,
        rawPrice: '',
        contentKey: 'cross_liquidation_estimate_unavailable',
        distancePrice: undefined,
      });
    });

    it('keeps the isolated price for an isolated order', () => {
      expect(
        selectOrderLiquidationRow({
          isCrossOrder: false,
          crossEstimate: undefined,
          hasValidAmount: true,
          isolatedPrice: '80',
        }),
      ).toEqual({
        display: '$80',
        rawPrice: '80',
        contentKey: 'liquidation_price',
        distancePrice: 80,
      });
    });

    it('shows the fallback when the isolated price is unavailable', () => {
      expect(
        selectOrderLiquidationRow({
          isCrossOrder: false,
          crossEstimate: undefined,
          hasValidAmount: true,
          isolatedPrice: undefined,
        }),
      ).toEqual({
        display: PERPS_CONSTANTS.FallbackDataDisplay,
        rawPrice: '',
        contentKey: 'liquidation_price',
        distancePrice: undefined,
      });
    });
  });

  describe('liquidationPriceForOrderSide', () => {
    it('keeps the price when the order opens or adds on that side', () => {
      const price = liquidationPriceForOrderSide({
        liquidationPrice: '25.25',
        existingSignedSize: 4,
        orderSize: 6,
        orderIsLong: true,
      });

      expect(price).toBe('25.25');
    });

    it('keeps the price when the order flips onto the checked side', () => {
      const price = liquidationPriceForOrderSide({
        liquidationPrice: '173.26',
        existingSignedSize: 4,
        orderSize: 6,
        orderIsLong: false,
      });

      expect(price).toBe('173.26');
    });

    it('drops the price when a reduce leaves the opposite side', () => {
      const price = liquidationPriceForOrderSide({
        liquidationPrice: '25.25',
        existingSignedSize: 4,
        orderSize: 1,
        orderIsLong: false,
      });

      expect(price).toBe('');
    });

    it('keeps the price when the check uses the remaining side', () => {
      const price = liquidationPriceForOrderSide({
        liquidationPrice: '25.25',
        existingSignedSize: 4,
        orderSize: 1,
        orderIsLong: false,
        checkIsLong: true,
      });

      expect(price).toBe('25.25');
    });

    it('drops the price when the order closes the position', () => {
      const price = liquidationPriceForOrderSide({
        liquidationPrice: '25.25',
        existingSignedSize: 4,
        orderSize: 4,
        orderIsLong: false,
      });

      expect(price).toBe('');
    });

    it('returns an empty price unchanged', () => {
      const price = liquidationPriceForOrderSide({
        liquidationPrice: '',
        existingSignedSize: 4,
        orderSize: 1,
        orderIsLong: false,
      });

      expect(price).toBe('');
    });
  });

  describe('presentCrossLiquidationEstimate', () => {
    it('formats a price, the no-liquidation state, and the fallback dash', () => {
      expect(
        presentCrossLiquidationEstimate({
          estimate: { status: 'price', price: '2183.6007130124776' },
          hasValidAmount: true,
        }),
      ).toEqual({
        display: '$2,183.6',
        rawPrice: '2183.6007130124776',
        contentKey: 'cross_liquidation_price',
      });
      expect(
        presentCrossLiquidationEstimate({
          estimate: { status: 'none', reason: 'covered_by_account' },
          hasValidAmount: true,
        }),
      ).toEqual({
        display: strings('perps.cross_position.no_liquidation_price'),
        rawPrice: '',
        contentKey: 'cross_no_liquidation_price',
      });
      expect(
        presentCrossLiquidationEstimate({
          estimate: { status: 'unavailable', reason: 'account_unknown' },
          hasValidAmount: true,
        }).display,
      ).toBe(PERPS_CONSTANTS.FallbackDataDisplay);
    });

    it('shows the fallback before the first estimate or without an amount', () => {
      expect(
        presentCrossLiquidationEstimate({
          estimate: undefined,
          hasValidAmount: true,
        }).contentKey,
      ).toBe('cross_liquidation_estimate_unavailable');
      expect(
        presentCrossLiquidationEstimate({
          estimate: { status: 'price', price: '25' },
          hasValidAmount: false,
        }).display,
      ).toBe(PERPS_CONSTANTS.FallbackDataDisplay);
    });
  });

  describe('getCrossMarginSummaryThrottleMs', () => {
    it.each([
      [
        'LOW',
        'SLOW_CELLULAR',
        CROSS_MARGIN_SUMMARY_SLOW_NETWORK_LOW_HARDWARE_THROTTLE_MS,
      ],
      ['MID', 'SLOW_CELLULAR', CROSS_MARGIN_SUMMARY_SLOW_NETWORK_THROTTLE_MS],
      [null, 'SLOW_CELLULAR', CROSS_MARGIN_SUMMARY_SLOW_NETWORK_THROTTLE_MS],
      ['LOW', 'WIFI', 1000],
      ['LOW', null, 1000],
      [null, null, 1000],
    ] as const)(
      'uses the matrix throttle for %s hardware on a %s network',
      (hardwareTier, networkTier, expected) => {
        expect(
          getCrossMarginSummaryThrottleMs({
            throttleMs: 1000,
            hardwareTier,
            networkTier,
          }),
        ).toBe(expected);
      },
    );

    it('keeps a caller throttle that is already slower than the matrix', () => {
      expect(
        getCrossMarginSummaryThrottleMs({
          throttleMs: 10000,
          hardwareTier: 'LOW',
          networkTier: 'SLOW_CELLULAR',
        }),
      ).toBe(10000);
    });
  });
});
