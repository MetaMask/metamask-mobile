import { createFormatters } from '@metamask/client-utils';
import { getFormatters } from '../../../hooks/useFormatters';
import {
  formatQuickBuyPillLabel,
  getBuyQuickAmounts,
  resolveBuyQuickAmounts,
  resolveSellQuickPercentages,
  snapToNiceFiatAmount,
  USD_QUICK_BUY_BASE,
} from './quickBuyQuickAmounts';

jest.mock('../../../hooks/useFormatters', () => {
  const formatCurrency = jest.fn(
    (amount: number, currency: string) => `${currency}:${amount}`,
  );
  const formatters = { formatCurrency };
  return {
    getFormatters: () => formatters,
    useFormatters: () => formatters,
  };
});

const defaultFormatCurrencyMock = (amount: number, currency: string) =>
  `${currency}:${amount}`;

const { formatCurrency } = getFormatters();

const useRealFormatCurrency = (locale = 'en') => {
  (formatCurrency as jest.Mock).mockImplementation(
    createFormatters({ locale }).formatCurrency,
  );
};

describe('quickBuyQuickAmounts', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (formatCurrency as jest.Mock).mockImplementation(defaultFormatCurrencyMock);
  });

  describe('snapToNiceFiatAmount', () => {
    it('returns USD tiers unchanged at a 1:1 rate', () => {
      expect(snapToNiceFiatAmount(10, 'USD')).toBe(10);
      expect(snapToNiceFiatAmount(50, 'USD')).toBe(50);
      expect(snapToNiceFiatAmount(100, 'USD')).toBe(100);
      expect(snapToNiceFiatAmount(250, 'USD')).toBe(250);
    });

    it('snaps EUR conversions to round local amounts', () => {
      expect(snapToNiceFiatAmount(9.2, 'EUR')).toBe(10);
      expect(snapToNiceFiatAmount(46, 'EUR')).toBe(50);
    });

    it('snaps JPY to whole yen', () => {
      expect(snapToNiceFiatAmount(1487, 'JPY')).toBe(1500);
      expect(snapToNiceFiatAmount(37500, 'JPY')).toBe(50000);
    });

    it('snaps IDR to whole rupiah', () => {
      expect(snapToNiceFiatAmount(160_000, 'IDR')).toBe(150_000);
    });
  });

  describe('formatQuickBuyPillLabel', () => {
    it('uses full currency formatting below the compact threshold', () => {
      expect(formatQuickBuyPillLabel(10, 'USD')).toBe('USD:10');
      expect(formatQuickBuyPillLabel(999, 'USD')).toBe('USD:999');
      expect(formatCurrency).toHaveBeenCalledWith(10, 'USD', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
        useGrouping: false,
      });
    });

    it('uses compact labels with one decimal from 1000 up', () => {
      useRealFormatCurrency();

      expect(formatQuickBuyPillLabel(1000, 'USD')).toBe('$1K');
      expect(formatQuickBuyPillLabel(1500, 'EUR')).toBe('€1.5K');
      expect(formatQuickBuyPillLabel(1500, 'JPY')).toBe('¥1.5K');
      expect(formatQuickBuyPillLabel(15000, 'JPY')).toBe('¥15K');
      expect(formatCurrency).toHaveBeenCalledWith(1000, 'USD', {
        notation: 'compact',
        minimumFractionDigits: 0,
        maximumFractionDigits: 1,
      });
    });

    it('uses compact labels for large IDR and KRW amounts', () => {
      useRealFormatCurrency();

      expect(formatQuickBuyPillLabel(200_000, 'IDR')).toBe('IDR\u00a0200K');
      expect(formatQuickBuyPillLabel(3_500_000, 'KRW')).toBe('₩3.5M');
    });

    it('rounds up to the next compact unit instead of showing 1000K', () => {
      useRealFormatCurrency();

      expect(formatQuickBuyPillLabel(999_999, 'USD')).toBe('$1M');
    });

    it('keeps the locale currency placement for compact labels', () => {
      useRealFormatCurrency('fr');

      expect(formatQuickBuyPillLabel(10, 'EUR')).toBe('10\u00a0€');
      expect(formatQuickBuyPillLabel(1500, 'EUR')).toBe('1,5\u00a0k\u00a0€');
      expect(formatQuickBuyPillLabel(3_500_000, 'EUR')).toBe(
        '3,5\u00a0M\u00a0€',
      );
    });
  });

  describe('getBuyQuickAmounts', () => {
    it('returns four USD tiers at a 1:1 rate', () => {
      const options = getBuyQuickAmounts('USD', 1);

      expect(options).toHaveLength(4);
      expect(options.map((option) => option.presetValue)).toEqual(
        Array.from(USD_QUICK_BUY_BASE),
      );
      expect(options[0]).toEqual({
        value: 10,
        label: 'USD:10',
        presetValue: 10,
      });
      expect(options[3]).toEqual({
        value: 250,
        label: 'USD:250',
        presetValue: 250,
      });
    });

    it('converts and snaps EUR amounts from the USD anchor', () => {
      const options = getBuyQuickAmounts('EUR', 0.92);

      expect(options[0]?.value).toBe(10);
      expect(options[1]?.value).toBe(50);
      expect(options[0]?.presetValue).toBe(10);
      expect(options[0]?.label).toBe('EUR:10');
    });

    it('converts and snaps JPY amounts with compact labels at higher tiers', () => {
      useRealFormatCurrency();

      const options = getBuyQuickAmounts('JPY', 150);

      expect(options[0]).toEqual({
        value: 1500,
        label: '¥1.5K',
        presetValue: 1500,
      });
      expect(options[3]?.value).toBe(50000);
      expect(options[3]?.label).toBe('¥50K');
    });

    it('normalizes lowercase currency codes', () => {
      useRealFormatCurrency();

      const options = getBuyQuickAmounts('jpy', 150);

      expect(options[0]?.value).toBe(1500);
      expect(options[0]?.label).toBe('¥1.5K');
    });

    it('uses a 1:1 multiplier when the USD conversion rate is unavailable', () => {
      const options = getBuyQuickAmounts('SEK', undefined);

      expect(options[0]?.value).toBe(10);
      expect(options[0]?.presetValue).toBe(10);
    });
  });

  describe('resolveBuyQuickAmounts', () => {
    it('maps custom persisted amounts to pill options', () => {
      const options = resolveBuyQuickAmounts([5, 35, 50, 99], 'USD');

      expect(options).toEqual([
        { value: 5, label: 'USD:5', presetValue: 5 },
        { value: 35, label: 'USD:35', presetValue: 35 },
        { value: 50, label: 'USD:50', presetValue: 50 },
        { value: 99, label: 'USD:99', presetValue: 99 },
      ]);
    });
  });

  describe('resolveSellQuickPercentages', () => {
    it('maps 100 to the localized max label', () => {
      const options = resolveSellQuickPercentages([25, 50, 75, 100], 'Max');

      expect(options).toEqual([
        { percent: 25, label: '25%' },
        { percent: 50, label: '50%' },
        { percent: 75, label: '75%' },
        { percent: 100, label: 'Max' },
      ]);
    });
  });
});
