import { useMemo } from 'react';
import { useSelector } from 'react-redux';

import { selectMetaMaskPayTokensFlags } from '../../../../../selectors/featureFlagController/confirmations';
import { useAccountTokens } from '../send/useAccountTokens';
import { isTransactionPayWithdraw } from '../../utils/transaction';
import {
  getAvailableTokens,
  isSolanaPayAsset,
} from '../../utils/transaction-pay';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { useTransactionPayBlockedTokens } from './useTransactionPayBlockedTokens';
import { useTransactionPayToken } from './useTransactionPayToken';
import { useIsSolanaPaySourceEnabled } from './useIsSolanaPaySourceEnabled';
import { decodePaymentTokenAssetId } from '../../../../../util/transactions/payment-token';

export function useTransactionPayAvailableTokens() {
  const tokens = useAccountTokens({ includeNoBalance: true });
  const transactionMeta = useTransactionMetadataRequest();
  const isPostQuote = isTransactionPayWithdraw(transactionMeta);
  const blockedTokens = useTransactionPayBlockedTokens();
  const { minimumUsableTokenBalance } = useSelector(
    selectMetaMaskPayTokensFlags,
  );
  const { payToken } = useTransactionPayToken();
  const isSolanaPayEnabled = useIsSolanaPaySourceEnabled();
  // Only a non-EVM selection is passed so an already selected Solana source
  // stays listed after a rollback; EVM output is unchanged.
  const nonEvmPayToken =
    payToken && !decodePaymentTokenAssetId(payToken) ? payToken : undefined;

  const availableTokens = useMemo(
    () =>
      getAvailableTokens({
        blockedTokens,
        isSolanaPayEnabled,
        minimumUsableTokenBalance: isPostQuote ? 0 : minimumUsableTokenBalance,
        payToken: nonEvmPayToken,
        tokens,
      }),
    [
      blockedTokens,
      isPostQuote,
      isSolanaPayEnabled,
      minimumUsableTokenBalance,
      nonEvmPayToken,
      tokens,
    ],
  );

  // For post-quote transactions, tokens are always available
  // (the supported destination tokens from the bridge API).
  // Disabled tokens are excluded so the UI can correctly fall back to fiat
  // payment or BuySection when every token is blocked.
  // Solana sources are only ever chosen explicitly, so they do not count as
  // tokens that automatic selection or the empty states can rely on.
  const hasTokens =
    isPostQuote ||
    availableTokens.some((t) => !t.disabled && !isSolanaPayAsset(t));

  return { availableTokens, hasTokens };
}
