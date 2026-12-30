import type { AccountState } from '@metamask/perps-controller';
import type { PerpsVenueBalance } from '../hooks/stream';
import {
  getOrderedPerpsVenues,
  getPerpsBalanceBreakdown,
  getPerpsVenueCardFigures,
  isFundedPerpsVenue,
} from './perpsBalanceBreakdown';

const accountState = (overrides: Partial<AccountState> = {}): AccountState => ({
  totalBalance: '0',
  spendableBalance: '0',
  withdrawableBalance: '0',
  marginUsed: '0',
  unrealizedPnl: '0',
  returnOnEquity: '0',
  ...overrides,
});

const available = (
  providerId: 'hyperliquid' | 'lighter',
  overrides: Partial<AccountState> = {},
): Extract<PerpsVenueBalance, { status: 'available' }> => ({
  providerId,
  status: 'available',
  state: accountState(overrides),
});

const funded = (providerId: 'hyperliquid' | 'lighter') =>
  available(providerId, { totalBalance: '100', spendableBalance: '100' });

const breakdown = (
  venues: PerpsVenueBalance[],
  overrides: Partial<Parameters<typeof getPerpsBalanceBreakdown>[0]> = {},
) =>
  getPerpsBalanceBreakdown({
    venues,
    defaultProvider: 'hyperliquid',
    isMultiProviderEnabled: true,
    aggregateStatus: 'complete',
    ...overrides,
  });

describe('isFundedPerpsVenue', () => {
  it('is true for an available venue with a positive total', () => {
    expect(isFundedPerpsVenue(funded('lighter'))).toBe(true);
  });

  it('is false for an available venue with no balance', () => {
    expect(isFundedPerpsVenue(available('lighter'))).toBe(false);
  });

  it.each(['pending', 'unavailable'] as const)(
    'is false for a %s venue',
    (status) => {
      expect(isFundedPerpsVenue({ providerId: 'lighter', status })).toBe(false);
    },
  );
});

describe('getOrderedPerpsVenues', () => {
  it('puts the default exchange first', () => {
    const venues = [available('hyperliquid'), available('lighter')];

    expect(
      getOrderedPerpsVenues(venues, 'lighter').map((v) => v.providerId),
    ).toEqual(['lighter', 'hyperliquid']);
  });
});

describe('getPerpsBalanceBreakdown', () => {
  it('shows the breakdown when two exchanges report with Lighter on', () => {
    expect(
      breakdown([funded('hyperliquid'), available('lighter')])
        .showVenueBreakdown,
    ).toBe(true);
  });

  it('does not show the breakdown with the Lighter flag off', () => {
    expect(
      breakdown([funded('hyperliquid'), available('lighter')], {
        isMultiProviderEnabled: false,
      }).showVenueBreakdown,
    ).toBe(false);
  });

  it('does not show the breakdown for a single exchange', () => {
    expect(breakdown([funded('hyperliquid')]).showVenueBreakdown).toBe(false);
  });

  it('keeps a complete total when every exchange is available', () => {
    expect(
      breakdown([funded('hyperliquid'), available('lighter')]).isPartialTotal,
    ).toBe(false);
  });

  it('marks the total partial when the aggregate says so', () => {
    expect(
      breakdown([funded('hyperliquid'), available('lighter')], {
        aggregateStatus: 'partial',
      }).isPartialTotal,
    ).toBe(true);
  });

  it('marks the total partial from the venue statuses before any aggregate exists', () => {
    expect(
      breakdown(
        [
          { providerId: 'hyperliquid', status: 'unavailable' },
          { providerId: 'lighter', status: 'unavailable' },
        ],
        { aggregateStatus: undefined },
      ).isPartialTotal,
    ).toBe(true);
  });

  it('never marks the total partial outside the breakdown', () => {
    expect(
      breakdown([{ providerId: 'hyperliquid', status: 'unavailable' }])
        .isPartialTotal,
    ).toBe(false);
  });

  it('offers Add funds when every exchange reported and none is funded', () => {
    expect(
      breakdown([available('hyperliquid'), available('lighter')])
        .showAddFundsFooter,
    ).toBe(true);
  });

  it('does not offer Add funds while an exchange has not reported', () => {
    expect(
      breakdown([
        available('hyperliquid'),
        { providerId: 'lighter', status: 'pending' },
      ]).showAddFundsFooter,
    ).toBe(false);
  });

  it('does not offer Add funds when an exchange is funded', () => {
    expect(
      breakdown([funded('hyperliquid'), available('lighter')])
        .showAddFundsFooter,
    ).toBe(false);
  });
});

describe('getPerpsVenueCardFigures', () => {
  it('reads the unrealized P&L and funded state from the venue state', () => {
    const figures = getPerpsVenueCardFigures(
      available('hyperliquid', { totalBalance: '100', unrealizedPnl: '5.25' }),
    );

    expect(figures).toEqual(
      expect.objectContaining({ unrealizedPnl: 5.25, isFunded: true }),
    );
  });

  it('keeps a missing P&L undefined and an empty venue unfunded', () => {
    const figures = getPerpsVenueCardFigures(
      available('lighter', { unrealizedPnl: '' }),
    );

    expect(figures).toEqual(
      expect.objectContaining({ unrealizedPnl: undefined, isFunded: false }),
    );
  });

  it('keeps a genuine zero P&L as zero', () => {
    const figures = getPerpsVenueCardFigures(
      available('lighter', { unrealizedPnl: '0' }),
    );

    expect(figures.unrealizedPnl).toBe(0);
  });
});
