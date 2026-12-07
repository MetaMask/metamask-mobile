import { HttpError } from '@metamask/core-backend';
import { apiClient } from '../../../../../../core/apiClient';
import { SolScope } from '@metamask/keyring-api';
import { DEVNET_MINT, MAINNET_ASSET } from '../../../testUtils/settlement';
import { readUsdcBalance, shouldRetryUsdcBalance } from './usdcBalance';

jest.mock('../../../../../../core/apiClient', () => ({
  apiClient: { accounts: { fetchV6MultiAccountBalances: jest.fn() } },
}));

const ADDRESS = 'test-solana-address';
const ACCOUNT_ID = `${SolScope.Devnet}:${ADDRESS}`;
const fetchBalances = jest.mocked(
  apiClient.accounts.fetchV6MultiAccountBalances,
);
const tokenBalance = {
  accountId: ACCOUNT_ID,
  object: 'token' as const,
  type: 'spl',
  assetId: `${SolScope.Mainnet}/token:${DEVNET_MINT}`,
  name: 'USDC-Dev',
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
  beforeEach(() => {
    fetchBalances.mockReset().mockResolvedValue(response);
  });

  it.each([SolScope.Mainnet, SolScope.Devnet])(
    'reads the exact Devnet mint with asset prefix %s in base units',
    async (assetScope) => {
      fetchBalances.mockResolvedValue({
        ...response,
        balances: [
          {
            ...tokenBalance,
            assetId: `${assetScope}/token:${DEVNET_MINT}`,
          },
        ],
      });

      await expect(
        readUsdcBalance(ADDRESS, SolScope.Devnet, DEVNET_MINT),
      ).resolves.toBe(25_123_456n);
      expect(fetchBalances).toHaveBeenCalledWith(
        [ACCOUNT_ID],
        {
          networks: [SolScope.Devnet],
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
    },
  );

  it('returns zero when only other assets are present', async () => {
    fetchBalances.mockResolvedValue({
      ...response,
      balances: [
        {
          ...tokenBalance,
          assetId: MAINNET_ASSET,
        },
        { ...tokenBalance, object: 'defi' },
      ],
    });

    await expect(
      readUsdcBalance(ADDRESS, SolScope.Devnet, DEVNET_MINT),
    ).resolves.toBe(0n);
  });

  it('assumes zero when a processed portfolio omits the mint', async () => {
    fetchBalances.mockResolvedValue({ ...response, balances: [] });

    await expect(
      readUsdcBalance(ADDRESS, SolScope.Devnet, DEVNET_MINT),
    ).resolves.toBe(0n);
  });

  it('reads Mainnet USDC without portfolio exclusions', async () => {
    const mint = MAINNET_ASSET.split('/token:')[1];
    const accountId = `${SolScope.Mainnet}:${ADDRESS}`;
    fetchBalances.mockResolvedValue({
      ...response,
      balances: [{ ...tokenBalance, accountId, assetId: MAINNET_ASSET }],
    });

    const result = await readUsdcBalance(ADDRESS, SolScope.Mainnet, mint);

    expect(result).toBe(25_123_456n);
    expect(fetchBalances).toHaveBeenCalledWith(
      [accountId],
      {
        networks: [SolScope.Mainnet],
        filterSupportedTokens: false,
        includeDeFiBalances: false,
        includePrices: false,
      },
      expect.objectContaining({ staleTime: 0, bypassServerCache: true }),
    );
  });

  it('does not count a Devnet asset in a Mainnet balance', async () => {
    const mint = MAINNET_ASSET.split('/token:')[1];
    fetchBalances.mockResolvedValue({
      ...response,
      balances: [
        {
          ...tokenBalance,
          accountId: `${SolScope.Mainnet}:${ADDRESS}`,
          assetId: `${SolScope.Devnet}/token:${mint}`,
        },
      ],
    });

    await expect(
      readUsdcBalance(ADDRESS, SolScope.Mainnet, mint),
    ).resolves.toBe(0n);
  });

  it('returns an explicitly reported zero balance', async () => {
    fetchBalances.mockResolvedValue({
      ...response,
      balances: [{ ...tokenBalance, balance: '0' }],
    });

    const result = await readUsdcBalance(ADDRESS, SolScope.Devnet, DEVNET_MINT);

    expect(result).toBe(0n);
  });

  it('rejects a response with unresolved assets', async () => {
    fetchBalances.mockResolvedValue({
      ...response,
      unprocessedIncludeAssetIds: [tokenBalance.assetId],
    });

    await expect(
      readUsdcBalance(ADDRESS, SolScope.Devnet, DEVNET_MINT),
    ).rejects.toThrow('unavailable');
  });

  it('preserves base units beyond Number safe integer precision', async () => {
    fetchBalances.mockResolvedValue({
      ...response,
      balances: [{ ...tokenBalance, balance: '9007199254.740993' }],
    });

    await expect(
      readUsdcBalance(ADDRESS, SolScope.Devnet, DEVNET_MINT),
    ).resolves.toBe(9_007_199_254_740_993n);
  });

  it('rejects another account instead of reporting its balance or zero', async () => {
    fetchBalances.mockResolvedValue({
      ...response,
      balances: [
        { ...tokenBalance, accountId: `${SolScope.Mainnet}:${ADDRESS}` },
      ],
    });

    await expect(
      readUsdcBalance(ADDRESS, SolScope.Devnet, DEVNET_MINT),
    ).rejects.toThrow('unavailable');
  });

  it('rejects an unprocessed network instead of reporting zero', async () => {
    fetchBalances.mockResolvedValue({
      ...response,
      balances: [],
      unprocessedNetworks: [SolScope.Devnet],
    });

    await expect(
      readUsdcBalance(ADDRESS, SolScope.Devnet, DEVNET_MINT),
    ).rejects.toThrow('unavailable');
  });

  it('propagates a failed read instead of reporting zero', async () => {
    const error = new Error('offline');
    fetchBalances.mockRejectedValue(error);

    await expect(
      readUsdcBalance(ADDRESS, SolScope.Devnet, DEVNET_MINT),
    ).rejects.toBe(error);
  });

  it.each(['-1', 'NaN', '', '1e6', '0.0000001'])(
    'rejects the malformed amount %s instead of rounding or reporting zero',
    async (balance) => {
      fetchBalances.mockResolvedValue({
        ...response,
        balances: [{ ...tokenBalance, balance }],
      });

      await expect(
        readUsdcBalance(ADDRESS, SolScope.Devnet, DEVNET_MINT),
      ).rejects.toThrow('Malformed');
    },
  );

  it('rejects token decimals inconsistent with USDC', async () => {
    fetchBalances.mockResolvedValue({
      ...response,
      balances: [{ ...tokenBalance, decimals: 9 }],
    });

    await expect(
      readUsdcBalance(ADDRESS, SolScope.Devnet, DEVNET_MINT),
    ).rejects.toThrow('Malformed');
  });
});

describe('shouldRetryUsdcBalance', () => {
  it.each([408, 429, 500, 503])('retries HTTP %s once', (status) => {
    const error = new HttpError('HTTP failure', status, '', '');

    const result = shouldRetryUsdcBalance(0, error);

    expect(result).toBe(true);
  });

  it.each([400, 401, 403, 404])('does not retry HTTP %s', (status) => {
    const error = new HttpError('HTTP failure', status, '', '');

    const result = shouldRetryUsdcBalance(0, error);

    expect(result).toBe(false);
  });

  it.each([
    new TypeError('Network request failed'),
    Object.assign(new Error('Timed out'), { name: 'TimeoutError' }),
  ])('retries a transient failure: %s', (error) => {
    const result = shouldRetryUsdcBalance(0, error);

    expect(result).toBe(true);
  });

  it.each([
    Object.assign(new Error('Cancelled'), { name: 'AbortError' }),
    new SyntaxError('Malformed JSON'),
    new Error('USDC balance unavailable'),
  ])('does not retry a terminal failure: %s', (error) => {
    const result = shouldRetryUsdcBalance(0, error);

    expect(result).toBe(false);
  });

  it('stops after the first retry', () => {
    const error = new TypeError('Network request failed');

    const result = shouldRetryUsdcBalance(1, error);

    expect(result).toBe(false);
  });
});
