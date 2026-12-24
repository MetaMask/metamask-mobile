import type { QueryClient } from '@tanstack/react-query';
import type { TokenI } from '../../Tokens/types';
import { prefetchTokenDetailsQueries } from './prefetchTokenDetailsQueries';
import { PRICE_API_BASE_URL } from '../../../../constants/urls';

const token = {
  address: '0x6B175474E89094C44Da98b954EedeAC495271d0F',
  chainId: '0x1',
} as TokenI;

jest.mock('../../Tokens/util/tokenSecurityBadgeBatch', () => ({
  ...jest.requireActual('../../Tokens/util/tokenSecurityBadgeBatch'),
  requestTokenSecurityForAsset: jest.fn(async () => null),
}));

const assetId = 'eip155:1/erc20:0x6b175474e89094c44da98b954eedeac495271d0f';
const DEV_HOST = 'https://price.dev-api.cx.metamask.io';

const queryKeyName = (options: { queryKey: readonly unknown[] }): string =>
  String(options.queryKey[1]);

const prefetch = (
  marketDataMissing: boolean,
  nextAssetId: string | null = assetId,
  priceApiBaseUrl?: string,
) => {
  const query = jest.fn().mockResolvedValue(undefined);
  const queryClient = { query } as unknown as QueryClient;
  prefetchTokenDetailsQueries(
    queryClient,
    token,
    nextAssetId,
    'usd',
    marketDataMissing,
    priceApiBaseUrl,
  );
  return query.mock.calls.map(
    (call) => call[0] as { queryKey: readonly unknown[] },
  );
};

describe('prefetchTokenDetailsQueries', () => {
  it('prefetches historical prices, ohlcv, spot and security together', () => {
    const calls = prefetch(true);

    expect(calls.map(queryKeyName)).toStrictEqual([
      'historical-prices',
      'ohlcv-chart',
      'spot-price',
      'securityBadge',
    ]);
    expect(calls[1]?.queryKey).toEqual([
      'token-details',
      'ohlcv-chart',
      assetId,
      '1d',
      null,
      'usd',
      PRICE_API_BASE_URL,
    ]);
    expect(calls[2]?.queryKey).toEqual(
      expect.arrayContaining([
        '0x1',
        '0x6B175474E89094C44Da98b954EedeAC495271d0F',
        'usd',
      ]),
    );
  });

  // The warmed entries have to be keyed to the host the page will ask for, or
  // V1 opens on a spinner and fetches everything again.
  it('warms the chart and history under the given host', () => {
    const calls = prefetch(true, assetId, DEV_HOST);

    expect(calls[0]?.queryKey).toContain(DEV_HOST);
    expect(calls[1]?.queryKey).toContain(DEV_HOST);
  });

  // The spot price goes through a utility Bridge and swaps share, so it is
  // deliberately left on prod even when the rest of the page moves.
  it('leaves the spot price on prod when a host is given', () => {
    const calls = prefetch(true, assetId, DEV_HOST);

    expect(calls[2]?.queryKey).not.toContain(DEV_HOST);
  });

  // The spot price comes back in fiat, so a token on a network the user has
  // not added (no native rate) is still prefetched.
  it('prefetches spot whenever market data is missing from state', () => {
    const calls = prefetch(true);

    expect(calls.map(queryKeyName)).toContain('spot-price');
  });

  it('skips spot when market data is already in state', () => {
    const calls = prefetch(false);

    expect(calls.map(queryKeyName)).toStrictEqual([
      'historical-prices',
      'ohlcv-chart',
      'securityBadge',
    ]);
  });

  it('skips the ohlcv prefetch when the asset id is missing', () => {
    const calls = prefetch(false, null);

    expect(calls.map(queryKeyName)).toStrictEqual([
      'historical-prices',
      'securityBadge',
    ]);
  });

  // Keyed through the same helper the page uses, not the chart's asset id,
  // which is a different identifier for some tokens.
  it('warms security under the key the page will read', () => {
    const calls = prefetch(true);

    expect(calls[3]?.queryKey).toEqual(['tokenList', 'securityBadge', assetId]);
  });
});
