import { HttpError } from '@metamask/core-backend';
import { SolScope } from '@metamask/keyring-api';
import { apiClient } from '../../../../../core/apiClient';
import {
  DEVNET_MINT,
  MAINNET_ASSET,
  MAINNET_MINT,
} from '../../../testUtils/settlement';
import { readUsdcBalance, shouldRetryUsdcBalance } from './usdcBalance';

jest.mock('../../../../../core/apiClient', () => ({
  apiClient: { accounts: { fetchV6MultiAccountBalances: jest.fn() } },
}));

const ADDRESS = 'test-solana-address';
const MAINNET_ACCOUNT_ID = `${SolScope.Mainnet}:${ADDRESS}`;
const fetchBalances = jest.mocked(
  apiClient.accounts.fetchV6MultiAccountBalances,
);
const tokenBalance = {
  accountId: MAINNET_ACCOUNT_ID,
  object: 'token' as const,
  type: 'spl',
  assetId: MAINNET_ASSET,
  name: 'USD Coin',
  symbol: 'USDC',
  decimals: 6,
  balance: '25.123456',
};
const response = {
  balances: [tokenBalance],
  unprocessedNetworks: [],
  unprocessedIncludeAssetIds: [],
};

describe('readUsdcBalance', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    fetchBalances.mockReset().mockResolvedValue(response);
    global.fetch = jest.fn();
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  describe('Mainnet (Accounts API)', () => {
    it('reads Mainnet USDC without portfolio exclusions', async () => {
      const result = await readUsdcBalance(
        ADDRESS,
        SolScope.Mainnet,
        MAINNET_MINT,
      );

      expect(result).toBe(25_123_456n);
      expect(fetchBalances).toHaveBeenCalledWith(
        [MAINNET_ACCOUNT_ID],
        {
          networks: [SolScope.Mainnet],
          filterSupportedTokens: false,
          includeDeFiBalances: false,
          includePrices: false,
        },
        {
          staleTime: 0,
          gcTime: 0,
          bypassServerCache: true,
          retry: shouldRetryUsdcBalance,
        },
      );
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('returns zero when only other assets are present', async () => {
      fetchBalances.mockResolvedValue({
        ...response,
        balances: [
          { ...tokenBalance, assetId: `${SolScope.Mainnet}/token:other-mint` },
          { ...tokenBalance, object: 'defi' },
        ],
      });

      await expect(
        readUsdcBalance(ADDRESS, SolScope.Mainnet, MAINNET_MINT),
      ).resolves.toBe(0n);
    });

    it('returns zero when a processed portfolio omits the mint', async () => {
      fetchBalances.mockResolvedValue({ ...response, balances: [] });

      await expect(
        readUsdcBalance(ADDRESS, SolScope.Mainnet, MAINNET_MINT),
      ).resolves.toBe(0n);
    });

    it('does not count a Devnet asset in a Mainnet balance', async () => {
      fetchBalances.mockResolvedValue({
        ...response,
        balances: [
          {
            ...tokenBalance,
            assetId: `${SolScope.Devnet}/token:${MAINNET_MINT}`,
          },
        ],
      });

      await expect(
        readUsdcBalance(ADDRESS, SolScope.Mainnet, MAINNET_MINT),
      ).resolves.toBe(0n);
    });

    it('preserves base units beyond Number safe integer precision', async () => {
      fetchBalances.mockResolvedValue({
        ...response,
        balances: [{ ...tokenBalance, balance: '9007199254.740993' }],
      });

      await expect(
        readUsdcBalance(ADDRESS, SolScope.Mainnet, MAINNET_MINT),
      ).resolves.toBe(9_007_199_254_740_993n);
    });

    it('rejects unresolved assets, unprocessed networks, or another account', async () => {
      fetchBalances.mockResolvedValueOnce({
        ...response,
        unprocessedIncludeAssetIds: [MAINNET_ASSET],
      });
      await expect(
        readUsdcBalance(ADDRESS, SolScope.Mainnet, MAINNET_MINT),
      ).rejects.toThrow('unavailable');

      fetchBalances.mockResolvedValueOnce({
        ...response,
        balances: [],
        unprocessedNetworks: [SolScope.Mainnet],
      });
      await expect(
        readUsdcBalance(ADDRESS, SolScope.Mainnet, MAINNET_MINT),
      ).rejects.toThrow('unavailable');

      fetchBalances.mockResolvedValueOnce({
        ...response,
        balances: [
          { ...tokenBalance, accountId: `${SolScope.Mainnet}:other-address` },
        ],
      });
      await expect(
        readUsdcBalance(ADDRESS, SolScope.Mainnet, MAINNET_MINT),
      ).rejects.toThrow('unavailable');
    });

    it.each(['-1', 'NaN', '', '1e6', '0.0000001'])(
      'rejects malformed amount %s',
      async (balance) => {
        fetchBalances.mockResolvedValue({
          ...response,
          balances: [{ ...tokenBalance, balance }],
        });

        await expect(
          readUsdcBalance(ADDRESS, SolScope.Mainnet, MAINNET_MINT),
        ).rejects.toThrow('Malformed');
      },
    );

    it('rejects token decimals inconsistent with USDC', async () => {
      fetchBalances.mockResolvedValue({
        ...response,
        balances: [{ ...tokenBalance, decimals: 9 }],
      });

      await expect(
        readUsdcBalance(ADDRESS, SolScope.Mainnet, MAINNET_MINT),
      ).rejects.toThrow('Malformed');
    });
  });

  describe('Devnet (Solana public RPC)', () => {
    const mockFetch = () => jest.mocked(global.fetch);

    it('sums token account balances from Solana Devnet RPC', async () => {
      mockFetch().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          jsonrpc: '2.0',
          id: 1,
          result: {
            value: [
              {
                account: {
                  data: {
                    parsed: {
                      info: {
                        tokenAmount: { amount: '10000000', decimals: 6 },
                      },
                    },
                  },
                },
              },
              {
                account: {
                  data: {
                    parsed: {
                      info: { tokenAmount: { amount: '2500000', decimals: 6 } },
                    },
                  },
                },
              },
            ],
          },
        }),
      } as Response);

      const result = await readUsdcBalance(
        ADDRESS,
        SolScope.Devnet,
        DEVNET_MINT,
      );

      expect(result).toBe(12_500_000n);
      expect(fetchBalances).not.toHaveBeenCalled();
      expect(global.fetch).toHaveBeenCalledWith(
        'https://api.devnet.solana.com',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'getTokenAccountsByOwner',
            params: [
              ADDRESS,
              { mint: DEVNET_MINT },
              { encoding: 'jsonParsed' },
            ],
          }),
        }),
      );
    });

    it('returns zero when Devnet RPC returns no token accounts', async () => {
      mockFetch().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ jsonrpc: '2.0', id: 1, result: { value: [] } }),
      } as Response);

      await expect(
        readUsdcBalance(ADDRESS, SolScope.Devnet, DEVNET_MINT),
      ).resolves.toBe(0n);
    });

    it('rejects non-OK HTTP status or JSON-RPC error', async () => {
      mockFetch().mockResolvedValueOnce({
        ok: false,
        status: 503,
      } as Response);
      await expect(
        readUsdcBalance(ADDRESS, SolScope.Devnet, DEVNET_MINT),
      ).rejects.toBeInstanceOf(HttpError);

      mockFetch().mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          jsonrpc: '2.0',
          id: 1,
          error: { code: -32602, message: 'Invalid param' },
        }),
      } as Response);
      await expect(
        readUsdcBalance(ADDRESS, SolScope.Devnet, DEVNET_MINT),
      ).rejects.toThrow('unavailable');
    });

    it('rejects malformed Devnet token amounts', async () => {
      mockFetch().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          jsonrpc: '2.0',
          id: 1,
          result: {
            value: [
              {
                account: {
                  data: {
                    parsed: {
                      info: { tokenAmount: { amount: '12.5', decimals: 6 } },
                    },
                  },
                },
              },
            ],
          },
        }),
      } as Response);

      await expect(
        readUsdcBalance(ADDRESS, SolScope.Devnet, DEVNET_MINT),
      ).rejects.toThrow('Malformed');
    });
  });
});

describe('shouldRetryUsdcBalance', () => {
  it.each([408, 429, 500, 503])('retries HTTP %s once', (status) => {
    const error = new HttpError('HTTP failure', status, '', '');

    expect(shouldRetryUsdcBalance(0, error)).toBe(true);
    expect(shouldRetryUsdcBalance(1, error)).toBe(false);
  });

  it.each([400, 401, 403, 404])('does not retry HTTP %s', (status) => {
    const error = new HttpError('HTTP failure', status, '', '');

    expect(shouldRetryUsdcBalance(0, error)).toBe(false);
  });

  it.each([
    new TypeError('Network request failed'),
    Object.assign(new Error('Timed out'), { name: 'TimeoutError' }),
  ])('retries a transient failure once: %s', (error) => {
    expect(shouldRetryUsdcBalance(0, error)).toBe(true);
    expect(shouldRetryUsdcBalance(1, error)).toBe(false);
  });

  it.each([
    Object.assign(new Error('Cancelled'), { name: 'AbortError' }),
    new SyntaxError('Malformed JSON'),
    new Error('USDC balance unavailable'),
  ])('does not retry a terminal failure: %s', (error) => {
    expect(shouldRetryUsdcBalance(0, error)).toBe(false);
  });
});
