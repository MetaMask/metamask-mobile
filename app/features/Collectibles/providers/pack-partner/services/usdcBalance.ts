import { HttpError } from '@metamask/core-backend';
import { SolScope } from '@metamask/keyring-api';
import { apiClient } from '../../../../../core/apiClient';
import { USDC_DECIMALS } from '../constants/packPartner';
import { parseUsdcAmount } from '../utils/format';
import type { PackPartnerChainId } from '../utils/network';
import { isFetchNetworkError } from './errors';

const SOLANA_DEVNET_RPC_URL = 'https://api.devnet.solana.com';

interface DevnetTokenAccount {
  account?: {
    data?: {
      parsed?: {
        info?: {
          tokenAmount?: {
            amount?: unknown;
            decimals?: unknown;
          };
        };
      };
    };
  };
}

interface DevnetRpcResponse {
  error?: unknown;
  result?: {
    value?: DevnetTokenAccount[];
  };
}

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
  const payload = (await response.json()) as DevnetRpcResponse;
  if (payload.error || !Array.isArray(payload.result?.value)) {
    throw new Error('USDC balance unavailable');
  }
  return payload.result.value.reduce((total, entry) => {
    const tokenAmount = entry.account?.data?.parsed?.info?.tokenAmount;
    if (
      tokenAmount?.decimals !== USDC_DECIMALS ||
      typeof tokenAmount.amount !== 'string' ||
      !/^\d+$/u.test(tokenAmount.amount)
    ) {
      throw new Error('Malformed USDC balance');
    }
    return total + BigInt(tokenAmount.amount);
  }, 0n);
}

/**
 * Read the settlement USDC balance on Solana Mainnet or Devnet.
 *
 * Mainnet reads directly from MetaMask's Accounts API without `AssetsController`
 * so hidden USDC is never omitted and failed refreshes never return stale state.
 * Devnet queries the public Solana Devnet RPC directly because CAS in Accounts API
 * does not serve Solana Devnet.
 *
 * @param address - Selected Solana address.
 * @param scope - Reviewed settlement network.
 * @param usdcMint - Reviewed settlement mint.
 * @returns USDC base units; an absent mint in a processed response means zero.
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
        // Retry at the transport only; the observing hook must not retry again.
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
  // Trust a processed API portfolio as complete: an absent mint means zero.
  // Failed or incomplete reads are rejected above, never treated as zero.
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
