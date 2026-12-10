import { useMemo } from 'react';
import { useSelector } from 'react-redux';

import { selectMetaMaskPayTokensFlags } from '../../../../../selectors/featureFlagController/confirmations';
import { useAccountTokens } from '../send/useAccountTokens';
import { isTransactionPayWithdraw } from '../../utils/transaction';
import { getAvailableTokens } from '../../utils/transaction-pay';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { useTransactionPayBlockedTokens } from './useTransactionPayBlockedTokens';

export function useTransactionPayAvailableTokens() {
  const tokens = useAccountTokens({ includeNoBalance: true });
  const transactionMeta = useTransactionMetadataRequest();
  const isPostQuote = isTransactionPayWithdraw(transactionMeta);
  const blockedTokens = useTransactionPayBlockedTokens();
  const { minimumUsableTokenBalance } = useSelector(
    selectMetaMaskPayTokensFlags,
  );

  const availableTokens = useMemo(
    () =>
      getAvailableTokens({
        blockedTokens,
        minimumUsableTokenBalance: isPostQuote ? 0 : minimumUsableTokenBalance,
        tokens,
      }),
    [blockedTokens, isPostQuote, minimumUsableTokenBalance, tokens],
  );

  // For post-quote transactions, tokens are always available
  // (the supported destination tokens from the bridge API).
  // Disabled tokens are excluded so the UI can correctly fall back to fiat
  // payment or BuySection when every token is blocked.
  const hasTokens = isPostQuote || availableTokens.some((t) => !t.disabled);

  return { availableTokens, hasTokens };
}
