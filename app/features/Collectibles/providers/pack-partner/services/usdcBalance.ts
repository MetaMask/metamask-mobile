import { HttpError } from '@metamask/core-backend';
import { SolScope } from '@metamask/keyring-api';
import {
  array,
  is,
  unknown,
  literal,
  pattern,
  string,
  type as struct,
} from '@metamask/superstruct';
import { apiClient } from '../../../../../core/apiClient';
import { USDC_DECIMALS } from '../constants/packPartner';
import { parseUsdcAmount } from '../utils/format';
import type { PackPartnerChainId } from '../utils/network';
import { isFetchNetworkError } from './errors';

const SOLANA_DEVNET_RPC_URL = 'https://api.devnet.solana.com';

const rpcResult = struct({ result: struct({ value: array(unknown()) }) });
const tokenAmount = struct({
  amount: pattern(string(), /^\d+$/u),
  decimals: literal(USDC_DECIMALS),
});
const parsed = struct({ info: struct({ tokenAmount }) });
const tokenAccount = struct({ account: struct({ data: struct({ parsed }) }) });

/** Retry one transient read failure; cancellation and permanent failures are terminal. */
export const shouldRetryUsdcBalance = (
  failureCount: number,
  error: unknown,
): boolean => {
  if (failureCount >= 1) return false;
  if (error instanceof HttpError) {
    return error.status === 408 || error.status === 429 || error.status >= 500;
  }
  return (
    !(error instanceof Error && error.name === 'AbortError') &&
    isFetchNetworkError(error)
  );
};

async function readDevnetUsdcBalance(
  address: string,
  usdcMint: string,
): Promise<bigint> {
  const response = await fetch(SOLANA_DEVNET_RPC_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'getTokenAccountsByOwner',
      params: [address, { mint: usdcMint }, { encoding: 'jsonParsed' }],
    }),
  });
  if (!response.ok) {
    throw new HttpError(
      'Solana Devnet RPC request failed',
      response.status,
      '',
      '',
    );
  }
  const payload: unknown = await response.json();
  if (!is(payload, rpcResult) || 'error' in payload) {
    throw new Error('USDC balance unavailable');
  }
  let total = 0n;
  for (const entry of payload.result.value) {
    if (!is(entry, tokenAccount)) throw new Error('Malformed USDC balance');
    total += BigInt(entry.account.data.parsed.info.tokenAmount.amount);
  }
  return total;
}

/**
 * Read settlement USDC in base units, including hidden tokens. Devnet uses
 * Solana RPC because the Accounts API only serves Mainnet for Solana.
 */
export async function readUsdcBalance(
  address: string,
  scope: PackPartnerChainId,
  usdcMint: string,
): Promise<bigint> {
  if (scope === SolScope.Devnet) {
    return readDevnetUsdcBalance(address, usdcMint);
  }

  const accountId = `${scope}:${address}` as const;
  const { balances, unprocessedNetworks, unprocessedIncludeAssetIds } =
    await apiClient.accounts.fetchV6MultiAccountBalances(
      [accountId],
      {
        networks: [scope],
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

  if (
    unprocessedNetworks.length > 0 ||
    unprocessedIncludeAssetIds.length > 0 ||
    balances.some((item) => item.accountId !== accountId)
  ) {
    throw new Error('USDC balance unavailable');
  }

  const expectedAssetId = `${scope}/token:${usdcMint}`;
  const balance = balances.find(
    (item) => item.object === 'token' && item.assetId === expectedAssetId,
  );
  // Only a fully processed portfolio can confirm a missing mint as zero.
  if (!balance) return 0n;
  if (
    balance.decimals !== USDC_DECIMALS ||
    typeof balance.balance !== 'string' ||
    !/^\d+(?:\.\d{1,6})?$/u.test(balance.balance)
  ) {
    throw new Error('Malformed USDC balance');
  }
  return parseUsdcAmount(balance.balance);
}
