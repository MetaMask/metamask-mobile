import type { VbaSourceCurrency } from '../../../../../util/region/getVbaSourceCurrency';
import {
  getAutorampAnalyticsDestination,
  getVbaAutorampDestination,
} from './autorampDestination';

describe('getVbaAutorampDestination', () => {
  it.each(['BRL', 'USD'] as const)('keeps %s on mUSD on Monad', (currency) => {
    expect(getVbaAutorampDestination(currency)).toEqual({
      token: 'mUSD',
      blockchain: 'Monad',
    });
  });

  it('creates EUR autoramps in USDC on Monad', () => {
    expect(getVbaAutorampDestination('EUR')).toEqual({
      token: 'USDC',
      blockchain: 'Monad',
    });
  });

  it('uses mUSD for a fiat with no default yet', () => {
    expect(getVbaAutorampDestination('JPY' as VbaSourceCurrency)).toEqual({
      token: 'mUSD',
      blockchain: 'Monad',
    });
  });
});

describe('getAutorampAnalyticsDestination', () => {
  it('reports USDC on Monad for a EUR autoramp', () => {
    expect(
      getAutorampAnalyticsDestination({
        token: 'USDC',
        blockchain: 'Monad',
      }),
    ).toEqual({
      currency_destination_symbol: 'USDC',
      token_chain_id: 'eip155:143',
    });
  });

  it('reports mUSD on Monad for a BRL autoramp', () => {
    expect(
      getAutorampAnalyticsDestination({
        token: 'mUSD',
        blockchain: 'Monad',
      }),
    ).toEqual({
      currency_destination_symbol: 'mUSD',
      token_chain_id: 'eip155:143',
    });
  });
});
