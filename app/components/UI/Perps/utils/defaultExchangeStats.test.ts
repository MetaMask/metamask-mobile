import { PROVIDER_CONFIG } from '../constants/perpsConfig';
import type { PerpsMarketData } from '@metamask/perps-controller';
import {
  formatExchangeFeeRate,
  getDefaultExchangeName,
  PERPS_EXCHANGE_STAT_MISSING,
  summarizeExchangeMarkets,
} from './defaultExchangeStats';
import { formatVolume } from './formatUtils';

const market = (
  providerId: PerpsMarketData['providerId'],
  maxLeverage: string,
  openInterest?: number,
  volume?: number,
): PerpsMarketData =>
  ({
    providerId,
    maxLeverage,
    numericValues: { openInterest, volume },
  }) as PerpsMarketData;

describe('getDefaultExchangeName', () => {
  it('spells Hyperliquid as the design does', () => {
    expect(getDefaultExchangeName(PROVIDER_CONFIG.DefaultProvider)).toBe(
      'Hyperliquid',
    );
  });

  it('names Lighter', () => {
    expect(getDefaultExchangeName(PROVIDER_CONFIG.LighterProvider)).toBe(
      'Lighter',
    );
  });
});

describe('formatExchangeFeeRate', () => {
  it('formats a provider fee decimal as a percent', () => {
    expect(formatExchangeFeeRate(0.00145)).toBe('0.145%');
  });

  it('keeps sub-basis-point precision and drops trailing zeros', () => {
    expect(formatExchangeFeeRate(0.0005)).toBe('0.05%');
    expect(formatExchangeFeeRate(0.000045)).toBe('0.0045%');
  });

  it('formats a zero rate without a fraction', () => {
    expect(formatExchangeFeeRate(0)).toBe('0%');
  });

  it('uses the missing marker when the provider omits a rate', () => {
    expect(formatExchangeFeeRate(undefined)).toBe(PERPS_EXCHANGE_STAT_MISSING);
  });
});

describe('summarizeExchangeMarkets', () => {
  const markets = [
    market('hyperliquid', '40x', 10, 4),
    market('hyperliquid', '50x', 2, 1),
    market('lighter', '20x', 7, 3),
  ];

  it('counts only the requested venue and keeps its highest leverage', () => {
    const summary = summarizeExchangeMarkets(
      markets,
      PROVIDER_CONFIG.DefaultProvider,
    );

    // Hyperliquid rows only: open interest 10 + 2, volume 4 + 1. Summing the
    // Lighter row too would give 19 and 8.
    expect(summary).toEqual({
      marketCount: 2,
      maxLeverage: '50x',
      openInterest: formatVolume(12),
      volume24h: formatVolume(5),
    });
  });

  it('sums only the Lighter row when summarizing Lighter', () => {
    const summary = summarizeExchangeMarkets(
      markets,
      PROVIDER_CONFIG.LighterProvider,
    );

    expect(summary).toEqual({
      marketCount: 1,
      maxLeverage: '20x',
      openInterest: formatVolume(7),
      volume24h: formatVolume(3),
    });
  });

  it('reports missing stats when a venue published no rows', () => {
    const summary = summarizeExchangeMarkets(
      [],
      PROVIDER_CONFIG.LighterProvider,
    );

    expect(summary).toEqual({
      marketCount: 0,
      maxLeverage: PERPS_EXCHANGE_STAT_MISSING,
      openInterest: PERPS_EXCHANGE_STAT_MISSING,
      volume24h: PERPS_EXCHANGE_STAT_MISSING,
    });
  });
});
