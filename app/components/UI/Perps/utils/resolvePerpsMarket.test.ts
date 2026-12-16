import type {
  PerpsMarketData,
  PerpsProviderType,
} from '@metamask/perps-controller';
import { PROVIDER_CONFIG } from '../constants/perpsConfig';
import {
  findPerpsMarketRow,
  needsPerpsMarketCatalog,
  resolvePerpsMarket,
} from './resolvePerpsMarket';

const HYPERLIQUID = 'hyperliquid' as PerpsProviderType;
const LIGHTER = PROVIDER_CONFIG.LighterProvider as PerpsProviderType;

const buildMarket = (
  overrides: Partial<PerpsMarketData> = {},
): PerpsMarketData =>
  ({
    symbol: 'BTC',
    name: 'Bitcoin',
    maxLeverage: '40x',
    price: '$100',
    providerId: HYPERLIQUID,
    ...overrides,
  }) as PerpsMarketData;

describe('needsPerpsMarketCatalog', () => {
  it('is false for a complete route market on its own exchange', () => {
    const routeMarket = buildMarket();

    expect(
      needsPerpsMarketCatalog({
        routeMarket,
        defaultProviderId: HYPERLIQUID,
      }),
    ).toBe(false);
  });

  it('is true when maxLeverage is not formatted', () => {
    const routeMarket = buildMarket({ maxLeverage: '' });

    expect(
      needsPerpsMarketCatalog({
        routeMarket,
        defaultProviderId: HYPERLIQUID,
      }),
    ).toBe(true);
  });

  it('is true for a HIP-3 market without marketType', () => {
    const routeMarket = buildMarket({ marketSource: 'xyz' });

    expect(
      needsPerpsMarketCatalog({
        routeMarket,
        defaultProviderId: HYPERLIQUID,
      }),
    ).toBe(true);
  });

  it('is true when the entry point asks for another exchange', () => {
    const routeMarket = buildMarket();

    expect(
      needsPerpsMarketCatalog({
        routeMarket,
        routeProviderId: LIGHTER,
        defaultProviderId: HYPERLIQUID,
      }),
    ).toBe(true);
  });
});

describe('resolvePerpsMarket', () => {
  it('returns the route market untouched when no catalog is needed', () => {
    const routeMarket = buildMarket();
    const catalogRow = buildMarket({ price: '$999' });

    const { venueMarket: market } = resolvePerpsMarket({
      routeMarket,
      defaultProviderId: HYPERLIQUID,
      markets: [catalogRow],
    });

    expect(market).toBe(routeMarket);
  });

  it('enriches a partial route market from the catalog', () => {
    const routeMarket = { symbol: 'BTC' } as Partial<PerpsMarketData>;
    const catalogRow = buildMarket();

    const { venueMarket: market } = resolvePerpsMarket({
      routeMarket,
      defaultProviderId: HYPERLIQUID,
      markets: [catalogRow],
    });

    expect(market).toBe(catalogRow);
  });

  it('matches the symbol case-insensitively', () => {
    const routeMarket = { symbol: 'KPEPE' } as Partial<PerpsMarketData>;
    const catalogRow = buildMarket({ symbol: 'kPEPE' });

    const { venueMarket: market } = resolvePerpsMarket({
      routeMarket,
      defaultProviderId: HYPERLIQUID,
      markets: [catalogRow],
    });

    expect(market).toBe(catalogRow);
  });

  it('picks the row of the exchange named by the route', () => {
    const hyperliquidRow = buildMarket();
    const lighterRow = buildMarket({ providerId: LIGHTER, price: '$101' });

    const { venueMarket: market } = resolvePerpsMarket({
      routeMarket: hyperliquidRow,
      routeProviderId: LIGHTER,
      defaultProviderId: HYPERLIQUID,
      markets: [hyperliquidRow, lighterRow],
    });

    expect(market).toBe(lighterRow);
  });

  it('treats catalog rows without providerId as the default exchange', () => {
    const routeMarket = { symbol: 'BTC' } as Partial<PerpsMarketData>;
    const catalogRow = buildMarket({ providerId: undefined });

    const { venueMarket: market } = resolvePerpsMarket({
      routeMarket,
      defaultProviderId: HYPERLIQUID,
      markets: [catalogRow],
    });

    expect(market).toBe(catalogRow);
  });

  it('falls back to the route market when the catalog has no match', () => {
    const routeMarket = { symbol: 'BTC' } as Partial<PerpsMarketData>;

    const { venueMarket: market } = resolvePerpsMarket({
      routeMarket,
      defaultProviderId: HYPERLIQUID,
      markets: [],
    });

    expect(market).toBe(routeMarket);
  });

  it('stamps Lighter on a market without providerId when the route names Lighter', () => {
    const routeMarket = buildMarket({ providerId: undefined });

    const { venueMarket: market } = resolvePerpsMarket({
      routeMarket,
      routeProviderId: LIGHTER,
      defaultProviderId: HYPERLIQUID,
      markets: [],
    });

    expect(market?.providerId).toBe(LIGHTER);
  });

  it('returns undefined when there is no route market', () => {
    const { venueMarket: market } = resolvePerpsMarket({
      routeMarket: undefined,
      defaultProviderId: HYPERLIQUID,
      markets: [],
    });

    expect(market).toBeUndefined();
  });
});

describe('findPerpsMarketRow', () => {
  it('returns the catalog row for a differently cased symbol', () => {
    const catalogRow = buildMarket({ symbol: 'kPEPE' });

    expect(
      findPerpsMarketRow({
        routeMarket: { symbol: 'KPEPE' },
        defaultProviderId: HYPERLIQUID,
        markets: [catalogRow],
      }),
    ).toBe(catalogRow);
  });

  it('returns the row of the exchange named by the route', () => {
    const hyperliquidRow = buildMarket();
    const lighterRow = buildMarket({ providerId: LIGHTER });

    expect(
      findPerpsMarketRow({
        routeMarket: hyperliquidRow,
        routeProviderId: LIGHTER,
        defaultProviderId: HYPERLIQUID,
        markets: [hyperliquidRow, lighterRow],
      }),
    ).toBe(lighterRow);
  });

  it('counts rows without providerId as the default exchange', () => {
    const catalogRow = buildMarket({ providerId: undefined });

    expect(
      findPerpsMarketRow({
        routeMarket: { symbol: 'BTC' },
        defaultProviderId: HYPERLIQUID,
        markets: [catalogRow],
      }),
    ).toBe(catalogRow);
  });

  it('returns undefined when no row matches', () => {
    expect(
      findPerpsMarketRow({
        routeMarket: { symbol: 'ETH' },
        defaultProviderId: HYPERLIQUID,
        markets: [buildMarket()],
      }),
    ).toBeUndefined();
  });
});

describe('resolvePerpsMarket identity', () => {
  const groupedRow = buildMarket({
    marketKey: 'btc',
    venues: [buildMarket(), buildMarket({ providerId: LIGHTER })],
  } as Partial<PerpsMarketData>);
  const lighterRow = buildMarket({ providerId: LIGHTER, price: '$101' });

  it('keeps the routed row as identity when the route names another exchange', () => {
    const { identity, venueMarket } = resolvePerpsMarket({
      routeMarket: groupedRow,
      routeProviderId: LIGHTER,
      defaultProviderId: HYPERLIQUID,
      markets: [buildMarket(), lighterRow],
    });

    expect(identity).toBe(groupedRow);
    expect(venueMarket).toBe(lighterRow);
  });

  it('enriches the identity on the routed row exchange, not the route exchange', () => {
    const routeMarket = { symbol: 'BTC' } as Partial<PerpsMarketData>;
    const defaultRow = buildMarket();

    const { identity } = resolvePerpsMarket({
      routeMarket,
      routeProviderId: LIGHTER,
      defaultProviderId: HYPERLIQUID,
      markets: [lighterRow, defaultRow],
    });

    expect(identity).toBe(defaultRow);
  });

  it('uses the same market for identity and venue when the route names no other exchange', () => {
    const { identity, venueMarket } = resolvePerpsMarket({
      routeMarket: groupedRow,
      defaultProviderId: HYPERLIQUID,
      markets: [],
    });

    expect(venueMarket).toBe(identity);
  });

  it('reports the effective exchange', () => {
    expect(
      resolvePerpsMarket({
        routeMarket: groupedRow,
        routeProviderId: LIGHTER,
        defaultProviderId: HYPERLIQUID,
        markets: [],
      }).providerId,
    ).toBe(LIGHTER);
    expect(
      resolvePerpsMarket({
        routeMarket: { symbol: 'BTC' },
        defaultProviderId: HYPERLIQUID,
        markets: [],
      }).providerId,
    ).toBe(HYPERLIQUID);
  });

  it('flags a catalog match only when the catalog supplied the venue market', () => {
    const complete = resolvePerpsMarket({
      routeMarket: buildMarket(),
      defaultProviderId: HYPERLIQUID,
      markets: [],
    });
    const matched = resolvePerpsMarket({
      routeMarket: { symbol: 'KPEPE' },
      defaultProviderId: HYPERLIQUID,
      markets: [buildMarket({ symbol: 'kPEPE' })],
    });
    const unmatched = resolvePerpsMarket({
      routeMarket: { symbol: 'BTC' },
      defaultProviderId: HYPERLIQUID,
      markets: [],
    });

    expect(complete.isCatalogMatch).toBe(false);
    expect(matched.isCatalogMatch).toBe(true);
    expect(unmatched.isCatalogMatch).toBe(false);
  });

  it('exposes whether the catalog is needed', () => {
    expect(
      resolvePerpsMarket({
        routeMarket: buildMarket(),
        defaultProviderId: HYPERLIQUID,
        markets: [],
      }).needsCatalog,
    ).toBe(false);
    expect(
      resolvePerpsMarket({
        routeMarket: { symbol: 'BTC' },
        defaultProviderId: HYPERLIQUID,
        markets: [],
      }).needsCatalog,
    ).toBe(true);
  });
});
