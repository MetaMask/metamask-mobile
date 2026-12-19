import {
  formatChainIdToHex,
  hasSufficientGasForQuote,
  isNonEvmChainId,
} from '@metamask/bridge-controller';
import { useLatestBalance } from '../useLatestBalance';
import { ethers } from 'ethers';
import { CaipChainId } from '@metamask/utils';
import { Hex } from '@metamask/byte-utils';
import { useBridgeQuoteData } from '../useBridgeQuoteData';
import { getNativeSourceToken } from '../../utils/tokenUtils';
import { useSelector } from 'react-redux';
import { getAssetsBalance } from '../../../../../selectors/assets/assets-controller';
import { selectSelectedInternalAccountByScope } from '../../../../../selectors/multichainAccounts/accounts';
import { getFromBalances } from '../../utils/getFromBalances';
import { useBridgeSession } from '../useBridgeSession';

interface Props {
  quote: ReturnType<typeof useBridgeQuoteData>['activeQuote'];
}

/**
 * @returns null if the gas token balance is not available, true if the gas token balance is sufficient, false if the gas token balance is insufficient
 * NOTE: THIS IS FOR GASLESS COUNTER METRICS PURPOSES ONLY. It intentionally calculates balance insufficiency irrespective of gasless or sponsored quotes.
 * This is intentionally the same calculation logic as useHasSufficientGas, but disentangled from the gasless or sponsored logic.
 * Separating the logic inside of useHasSufficientGas would also work and would cleaner but is too risky just for the sake of gasless counter metrics.
 */
export const useHasSufficientGasEvenIfGasIncludedOrSponsored = ({
  quote,
}: Props): boolean | null => {
  const sourceChainId = quote?.chainId;

  let hexOrCaipChainId: CaipChainId | Hex | undefined;
  if (sourceChainId) {
    if (isNonEvmChainId(sourceChainId)) {
      hexOrCaipChainId = sourceChainId;
    } else {
      hexOrCaipChainId = formatChainIdToHex(sourceChainId);
    }
  }
  const sourceChainNativeAsset = hexOrCaipChainId
    ? getNativeSourceToken(hexOrCaipChainId)
    : undefined;

  const gasTokenBalance = useLatestBalance({
    address: sourceChainNativeAsset?.address,
    chainId: hexOrCaipChainId,
    decimals: sourceChainNativeAsset?.decimals,
  });

  const { latestSourceBalance } = useBridgeSession();

  const assetsBalance = useSelector(getAssetsBalance);
  const getSelectedAccountByScope = useSelector(
    selectSelectedInternalAccountByScope,
  );

  if (!quote) {
    return null;
  }

  if (!gasTokenBalance?.atomicBalance) {
    return null;
  }

  if (!quote.chainId) {
    return null;
  }

  const selectedAccount = getSelectedAccountByScope(quote.chainId);

  const accountAssetsBalance = selectedAccount?.id
    ? assetsBalance[selectedAccount.id]
    : undefined;

  return hasSufficientGasForQuote({
    quote: quote.quote,
    ignoreGasLessFlags: true,
    balances: getFromBalances({
      fromNativeBalance: gasTokenBalance.displayBalance,
      fromTokenBalance: latestSourceBalance?.displayBalance,
      fromToken: quote.quote.src.asset,
      chainId: quote.chainId,
      accountAssetsBalance,
    }),
  });
};
