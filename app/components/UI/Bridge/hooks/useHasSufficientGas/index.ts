import {
  formatAddressToAssetId,
  hasSufficientGasForQuote,
  QuoteResponse,
  toBridgeAssetV2,
  type AmountsAndAsset,
} from '@metamask/bridge-controller';
import { useLatestBalance } from '../useLatestBalance';
import { ethers } from 'ethers';
import { CaipChainId } from '@metamask/utils';
import { Hex } from '@metamask/byte-utils';
import { getNativeSourceToken } from '../../utils/tokenUtils';
import { useSelector } from 'react-redux';
import { BigNumber } from 'bignumber.js';
import { getAssetsBalance } from '../../../../../selectors/assets/assets-controller';
import { selectSelectedInternalAccountByScope } from '../../../../../selectors/multichainAccounts/accounts';
import { getFromBalances } from '../../utils/getFromBalances';
import { useIsHardwareWalletForBridge } from '../useIsHardwareWalletForBridge';
import { useBridgeSession } from '../useBridgeSession';

interface Props {
  /**
   * Additional fees to include in the gas calculation to account for any additional transactions, such as delegation
   */
  additionalGasFeeInHex?: Hex;
  quote?: QuoteResponse | null;
}

/**
 * @returns null if the gas token balance is not available, true if the gas token balance is sufficient, false if the gas token balance is insufficient
 */
export const useHasSufficientGas = ({
  additionalGasFeeInHex,
  quote,
}: Props): boolean | null => {
  const { latestSourceBalance } = useBridgeSession();

  // Cached account balances
  const assetsBalance = useSelector(getAssetsBalance);

  const isHardwareWallet = useIsHardwareWalletForBridge();
  const getSelectedAccountByScope = useSelector(
    selectSelectedInternalAccountByScope,
  );

  const ignoreGasLessFlags = Boolean(
    isHardwareWallet && !quote?.quote?.gasIncluded,
  );
  const isGasless = Boolean(
    quote?.quote?.gasIncluded7702 ||
      quote?.quote?.gasIncluded ||
      quote?.quote?.gasSponsored,
  );
  const skipNativeBalanceCheck = Boolean(
    quote && isGasless && !ignoreGasLessFlags && !additionalGasFeeInHex,
  );

  const sourceChainNativeAsset =
    !skipNativeBalanceCheck && quote?.chainId
      ? getNativeSourceToken(quote.chainId)
      : undefined;

  // Live native balance
  const gasTokenBalance = useLatestBalance({
    address: sourceChainNativeAsset?.address,
    chainId: sourceChainNativeAsset?.chainId,
    decimals: sourceChainNativeAsset?.decimals,
  });

  if (skipNativeBalanceCheck) {
    return true;
  }

  if (!gasTokenBalance?.atomicBalance) {
    return null;
  }

  if (!quote) {
    return null;
  }

  // Cached account balances
  const selectedAccount = getSelectedAccountByScope(quote.chainId);
  const accountAssetsBalance = selectedAccount?.id
    ? assetsBalance[selectedAccount.id]
    : undefined;

  // Fees calculated by the client, like reserve amounts or delegation tx fees
  const extraAmount =
    additionalGasFeeInHex && sourceChainNativeAsset
      ? new BigNumber(additionalGasFeeInHex, 16)
      : undefined;
  const additionalFeeData: AmountsAndAsset[] | undefined =
    extraAmount && sourceChainNativeAsset
      ? [
          {
            amount: extraAmount.toFixed(),
            normalizedAmount: extraAmount
              .div(10 ** sourceChainNativeAsset.decimals)
              .toFixed(),
            asset: toBridgeAssetV2({
              ...sourceChainNativeAsset,
              assetId: formatAddressToAssetId(
                sourceChainNativeAsset.address,
                sourceChainNativeAsset.chainId,
              ),
            }),
          },
        ]
      : undefined;

  return hasSufficientGasForQuote({
    quote: quote.quote,
    ignoreGasLessFlags,
    additionalFeeData,
    balances: getFromBalances({
      fromNativeBalance: gasTokenBalance?.displayBalance,
      fromTokenBalance: latestSourceBalance?.displayBalance,
      fromToken: quote.quote.src.asset,
      chainId: quote.chainId,
      accountAssetsBalance,
    }),
  });
};
