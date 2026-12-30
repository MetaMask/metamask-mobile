import {
  EM_DASH,
  formatTradeUnitPrice,
} from '../../SocialFeed/utils/formatters';
import I18n from '../../../../../locales/i18n';
import { formatFiat, formatFiatAmount } from './fiat';
import { toOpenPositionHeader } from './openPositionHeader';
import type { OpenPositionPnl } from './types';

const readyPosition: OpenPositionPnl = {
  positionAmount: 1,
  isOpen: true,
  boughtUsd: 100,
  soldUsd: 0,
  realizedPnl: 0,
  costBasis: 100,
  currentValueUSD: 150,
  pnlValueUsd: 50,
  pnlPercent: null,
  pnlStatus: 'ready',
};

const usd = { currency: 'USD', rate: 1 };

describe('toOpenPositionHeader', () => {
  it('shows the wallet balance and unrealized PnL when the position is ready', () => {
    const result = toOpenPositionHeader({
      position: readyPosition,
      isLoading: false,
      walletFiatBalance: '$90.00',
      conversion: usd,
    });

    expect(result.positionValue).toBe('$90.00');
    expect(result.pnl).toEqual(
      expect.objectContaining({
        isProfit: true,
        amount: formatFiat(50, 'USD'),
      }),
    );
    expect(result.expandedDetails).toEqual({
      averageCost: formatTradeUnitPrice(100),
      realizedPnl: formatFiat(0, 'USD'),
      unrealizedPnl: formatFiat(50, 'USD'),
      holdTime: EM_DASH,
    });
    expect(result.isLoading).toBe(false);
  });

  it('formats hold time from the earliest trade timestamp', () => {
    const result = toOpenPositionHeader({
      position: readyPosition,
      isLoading: false,
      walletFiatBalance: '$90.00',
      conversion: usd,
      earliestTradeAt: 1791633600,
      nowMs: 1791976674830,
    });

    expect(result.expandedDetails?.holdTime).toBe('3d 23h');
  });

  it('keeps a sub-cent average cost when the currency is EUR', () => {
    const result = toOpenPositionHeader({
      position: {
        ...readyPosition,
        costBasis: 7.1393,
        positionAmount: 713930,
      },
      isLoading: false,
      walletFiatBalance: '€6.50',
      conversion: { currency: 'EUR', rate: 1 },
    });

    expect(result.expandedDetails?.averageCost).toBe(
      formatTradeUnitPrice(0.00001).replace('$', '€'),
    );
  });

  it('shows one currency symbol where the app language puts it', () => {
    const originalLocale = I18n.locale;
    I18n.locale = 'de';
    let averageCost: string | undefined;
    try {
      averageCost = toOpenPositionHeader({
        position: { ...readyPosition, costBasis: 2.25 },
        isLoading: false,
        walletFiatBalance: '2,25 €',
        conversion: { currency: 'EUR', rate: 1 },
      }).expandedDetails?.averageCost;
    } finally {
      I18n.locale = originalLocale;
    }

    expect(averageCost).toBe('2,25\u00a0€');
  });

  it('falls back to the position current value when the wallet balance is missing', () => {
    const result = toOpenPositionHeader({
      position: readyPosition,
      isLoading: false,
      walletFiatBalance: undefined,
      conversion: usd,
    });

    expect(result.positionValue).toBe(formatFiatAmount(150, 'USD'));
    expect(result.pnl).toEqual(expect.objectContaining({ isProfit: true }));
  });

  it('treats a flat position as neutral rather than a loss', () => {
    const result = toOpenPositionHeader({
      position: { ...readyPosition, currentValueUSD: 100 },
      isLoading: false,
      walletFiatBalance: '$90.00',
      conversion: usd,
    });

    expect(result.pnl).toEqual(
      expect.objectContaining({
        isProfit: true,
        amount: formatFiat(0, 'USD'),
      }),
    );
  });

  it('marks a losing position as a loss', () => {
    const result = toOpenPositionHeader({
      position: { ...readyPosition, currentValueUSD: 40 },
      isLoading: false,
      walletFiatBalance: '$90.00',
      conversion: usd,
    });

    expect(result.pnl).toEqual(
      expect.objectContaining({
        isProfit: false,
        amount: formatFiat(-60, 'USD'),
      }),
    );
  });

  it('shows the wallet balance and hides PnL while indexing', () => {
    const result = toOpenPositionHeader({
      position: { ...readyPosition, pnlStatus: 'in-progress' },
      isLoading: false,
      walletFiatBalance: '$90.00',
      conversion: usd,
    });

    expect(result).toEqual({
      positionValue: '$90.00',
      isLoading: false,
    });
  });

  it('shows the wallet balance when the route has no position', () => {
    const result = toOpenPositionHeader({
      position: null,
      isLoading: false,
      walletFiatBalance: '$90.00',
      conversion: usd,
    });

    expect(result.positionValue).toBe('$90.00');
    expect(result.pnl).toBeUndefined();
  });

  it('stays hidden while the request is in flight and the wallet has no balance', () => {
    const result = toOpenPositionHeader({
      position: null,
      isLoading: true,
      walletFiatBalance: undefined,
      conversion: usd,
    });

    expect(result).toEqual({ isLoading: false });
  });
});
