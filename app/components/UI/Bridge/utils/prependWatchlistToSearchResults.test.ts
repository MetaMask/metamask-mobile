import { SecurityDataType, type BridgeToken } from '../types';
import { prependWatchlistToSearchResults } from './prependWatchlistToSearchResults';

const makeToken = (
  overrides: Partial<BridgeToken & { assetId: string }> = {},
): BridgeToken & { assetId: string } => ({
  assetId: 'eip155:1/slip44:60',
  address: '0x0000000000000000000000000000000000000000',
  symbol: 'ETH',
  name: 'Ethereum',
  decimals: 18,
  chainId: '0x1',
  ...overrides,
});

describe('prependWatchlistToSearchResults', () => {
  it('places watchlist matches before search results', () => {
    const watchlistMatches = [
      makeToken({ assetId: 'eip155:1/slip44:60', symbol: 'ETH' }),
    ];
    const searchResults = [
      makeToken({
        assetId: 'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        symbol: 'USDC',
      }),
    ];

    const result = prependWatchlistToSearchResults(
      watchlistMatches,
      searchResults,
    );

    expect(result.map((token) => token.symbol)).toStrictEqual(['ETH', 'USDC']);
  });

  it('dedupes overlapping assets in favor of watchlist matches', () => {
    const watchlistMatches = [
      makeToken({ assetId: 'eip155:1/slip44:60', symbol: 'ETH' }),
    ];
    const searchResults = [
      makeToken({ assetId: 'eip155:1/slip44:60', symbol: 'ETH' }),
      makeToken({
        assetId: 'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        symbol: 'USDC',
      }),
    ];

    const result = prependWatchlistToSearchResults(
      watchlistMatches,
      searchResults,
    );

    expect(result).toHaveLength(2);
    expect(result[0].symbol).toBe('ETH');
    expect(result[1].symbol).toBe('USDC');
  });

  it('fills fields missing on the watchlist copy from the search result copy', () => {
    const rwaData = {
      instrumentType: 'stock',
      market: {
        nextOpen: '2024-01-01T09:00:00.000Z',
        nextClose: '2024-01-01T17:00:00.000Z',
      },
    };
    const assetId =
      'eip155:1/erc20:0x14c3abf95cb9c93a8b82c1cdcb76d72cb87b2d4c' as const;
    const address = '0x14c3abf95cb9c93a8b82c1cdcb76d72cb87b2d4c';
    const watchlistMatches = [
      makeToken({
        assetId,
        address,
        symbol: 'AAPLon',
        balance: '2',
        balanceFiat: '$400.00',
        rwaData: undefined,
      }),
    ];
    const searchResults = [
      makeToken({
        assetId,
        address,
        symbol: 'AAPLon',
        balance: '0',
        balanceFiat: '$0.00',
        rwaData,
        isVerified: true,
      }),
    ];

    const [result] = prependWatchlistToSearchResults(
      watchlistMatches,
      searchResults,
    );

    expect(result).toMatchObject({
      balance: '2',
      balanceFiat: '$400.00',
      rwaData,
      isVerified: true,
    });
  });

  it('keeps security fields the watchlist copy already defines', () => {
    const watchlistSecurityData = { type: SecurityDataType.Warning };
    const watchlistMatches = [
      makeToken({ isVerified: false, securityData: watchlistSecurityData }),
    ];
    const searchResults = [
      makeToken({
        isVerified: true,
        securityData: { type: SecurityDataType.Verified },
      }),
    ];

    const [result] = prependWatchlistToSearchResults(
      watchlistMatches,
      searchResults,
    );

    expect(result.isVerified).toBe(false);
    expect(result.securityData).toStrictEqual(watchlistSecurityData);
  });
});
