import { HttpError } from '@metamask/core-backend';
import { SolScope } from '@metamask/keyring-api';
import { apiClient } from '../../../../../../core/apiClient';
import { USDC_DECIMALS } from '../constants/packPartner';
import { parseUsdcAmount } from '../utils/format';
import type { PackPartnerChainId } from '../utils/network';
import { isFetchNetworkError } from './errors';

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

/**
 * Read the settlement USDC through MetaMask's Accounts API on either Solana network.
 * Do not use AssetsController.getAssets() here: portfolio-hidden tokens can be
 * excluded/pruned, and a failed refresh can return the previous controller state.
 * This read omits portfolio exclusions and bypasses the client's stored result and
 * server HTTP cache. It verifies an API response, not the freshness of its indexer
 * or on-chain finality. Never write these balances into AssetsController.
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

  // Observed on 2026-11-12: Accounts API v6 reads Devnet but labels its assetIds
  // with the Mainnet prefix. Accept that prefix ONLY for the requested Devnet
  // account and exact mint; Mainnet reads never accept a Devnet asset ID.
  const mintReference = `/token:${usdcMint}`;
  const balance = balances.find(
    (item) =>
      item.object === 'token' &&
      (item.assetId === `${scope}${mintReference}` ||
        (scope === SolScope.Devnet &&
          item.assetId === `${SolScope.Mainnet}${mintReference}`)),
  );
  // Product decision: trust a processed API portfolio as complete. If it omits
  // the settlement mint, assume the account holds no USDC and return zero.
  // Failed or explicitly incomplete reads are rejected above, never treated as zero.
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
