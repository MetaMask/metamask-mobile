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

const readMainnet = async () =>
  readUsdcBalance(ADDRESS, SolScope.Mainnet, MAINNET_MINT);
const readDevnet = async () =>
  readUsdcBalance(ADDRESS, SolScope.Devnet, DEVNET_MINT);
const rpcAccount = (amount: string, decimals = 6) => {
  const info = { tokenAmount: { amount, decimals } };
  return { account: { data: { parsed: { info } } } };
};

function mockRpc(payload: unknown, status = 200) {
  jest.spyOn(global, 'fetch').mockResolvedValue({
    ok: status === 200,
    status,
    json: async () => payload,
  } as Response);
}

beforeEach(() => {
  fetchBalances.mockReset().mockResolvedValue(response);
  jest
    .spyOn(global, 'fetch')
    .mockRejectedValue(new Error('Unexpected RPC call'));
});
afterEach(() => jest.restoreAllMocks());

describe('Mainnet USDC (Accounts API)', () => {
  it('reads the full portfolio without exclusions or caching', async () => {
    await expect(readMainnet()).resolves.toBe(25_123_456n);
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

  const otherMint = `${SolScope.Mainnet}/token:other`;
  const otherNetwork = `${SolScope.Devnet}/token:${MAINNET_MINT}`;
  it.each([
    ['empty portfolio', []],
    ['other mint', [{ ...tokenBalance, assetId: otherMint }]],
    ['DeFi position', [{ ...tokenBalance, object: 'defi' as const }]],
    ['wrong network', [{ ...tokenBalance, assetId: otherNetwork }]],
  ])('returns zero for %s', async (_name, balances) => {
    fetchBalances.mockResolvedValue({ ...response, balances });
    await expect(readMainnet()).resolves.toBe(0n);
  });

  it('preserves base units beyond Number safe integer precision', async () => {
    const balance = '9007199254.740993';
    fetchBalances.mockResolvedValue({
      ...response,
      balances: [{ ...tokenBalance, balance }],
    });
    await expect(readMainnet()).resolves.toBe(9_007_199_254_740_993n);
  });

  it.each([
    { unprocessedIncludeAssetIds: [MAINNET_ASSET] },
    { unprocessedNetworks: [SolScope.Mainnet], balances: [] },
    { balances: [{ ...tokenBalance, accountId: `${SolScope.Mainnet}:other` }] },
  ])('rejects incomplete or foreign data %j', async (overrides) => {
    fetchBalances.mockResolvedValue({ ...response, ...overrides });
    await expect(readMainnet()).rejects.toThrow('unavailable');
  });

  it.each([
    { balance: '-1' },
    { balance: 'NaN' },
    { balance: '' },
    { balance: '1e6' },
    { balance: '0.0000001' },
    { decimals: 9 },
  ])('rejects malformed USDC %j', async (fields) => {
    const balances = [{ ...tokenBalance, ...fields }];
    fetchBalances.mockResolvedValue({ ...response, balances });
    await expect(readMainnet()).rejects.toThrow('Malformed');
  });
});

describe('Devnet USDC (Solana RPC)', () => {
  it('sums all accounts for the specified mint', async () => {
    const value = [rpcAccount('10000000'), rpcAccount('2500000')];
    mockRpc({ result: { value } });
    await expect(readDevnet()).resolves.toBe(12_500_000n);
    expect(fetchBalances).not.toHaveBeenCalled();
    expect(global.fetch).toHaveBeenCalledWith(
      'https://api.devnet.solana.com',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'getTokenAccountsByOwner',
          params: [ADDRESS, { mint: DEVNET_MINT }, { encoding: 'jsonParsed' }],
        }),
      }),
    );
  });

  it('returns zero for an empty account list', async () => {
    mockRpc({ result: { value: [] } });
    await expect(readDevnet()).resolves.toBe(0n);
  });

  it('rejects HTTP errors', async () => {
    mockRpc(null, 503);
    await expect(readDevnet()).rejects.toBeInstanceOf(HttpError);
  });

  it('rejects RPC errors', async () => {
    mockRpc({ error: { code: -32602 } });
    await expect(readDevnet()).rejects.toThrow('unavailable');
  });

  it.each([rpcAccount('12.5'), rpcAccount('1', 9)])(
    'rejects malformed token data %j',
    async (account) => {
      mockRpc({ result: { value: [account] } });
      await expect(readDevnet()).rejects.toThrow('Malformed');
    },
  );
});

describe('shouldRetryUsdcBalance', () => {
  const http = (status: number) =>
    new HttpError('HTTP failure', status, '', '');
  it.each([
    ...[408, 429, 500, 503].map(http),
    new TypeError('Network request failed'),
    Object.assign(new Error('Timed out'), { name: 'TimeoutError' }),
  ])('retries a transient failure once: %s', (error) => {
    expect(shouldRetryUsdcBalance(0, error)).toBe(true);
    expect(shouldRetryUsdcBalance(1, error)).toBe(false);
  });

  it.each([
    ...[400, 401, 403, 404].map(http),
    Object.assign(new Error('Cancelled'), { name: 'AbortError' }),
    new SyntaxError('Malformed JSON'),
    new Error('USDC balance unavailable'),
  ])('does not retry a terminal failure: %s', (error) => {
    expect(shouldRetryUsdcBalance(0, error)).toBe(false);
  });
});
