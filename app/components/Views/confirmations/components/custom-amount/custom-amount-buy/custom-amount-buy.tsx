import React, { useCallback } from 'react';
import {
  TransactionMeta,
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import { toCaipAssetType } from '@metamask/utils';
import { getNativeTokenAddress } from '@metamask/assets-controllers';
import {
  Button,
  ButtonSize,
  ButtonVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../../locales/i18n';
import { useRampNavigation } from '../../../../../UI/Ramp/hooks/useRampNavigation';
import { RAMPS_BUY_CUF_SURFACE } from '../../../../../UI/Ramp/constants/rampsBuyCufTags';
import { PERPS_DEPOSIT_TYPES } from '../../../constants/confirmations';
import { useAccountTokens } from '../../../hooks/send/useAccountTokens';
import { useTransactionPayRequiredTokens } from '../../../hooks/pay/useTransactionPayData';

export function getBuyMessage(
  transactionMeta: TransactionMeta | undefined,
): string | undefined {
  if (hasTransactionType(transactionMeta, PERPS_DEPOSIT_TYPES)) {
    return strings('confirm.custom_amount.buy_perps');
  }

  if (hasTransactionType(transactionMeta, [TransactionType.predictDeposit])) {
    return strings('confirm.custom_amount.buy_predict');
  }

  return undefined;
}

export function CustomAmountBuy() {
  const tokens = useAccountTokens({ includeNoBalance: true });
  const requiredTokens = useTransactionPayRequiredTokens();

  const primaryRequiredToken = requiredTokens.find(
    (token) => token.address !== getNativeTokenAddress(token.chainId),
  );

  const asset = tokens.find(
    (token) =>
      token.address?.toLowerCase() ===
        primaryRequiredToken?.address.toLowerCase() &&
      token.chainId === primaryRequiredToken?.chainId,
  );

  const tokenAddress = asset?.assetId ?? primaryRequiredToken?.address;
  const assetId =
    primaryRequiredToken && tokenAddress
      ? toCaipAssetType(
          'eip155',
          Number(primaryRequiredToken.chainId).toString(),
          'erc20',
          tokenAddress,
        )
      : undefined;

  const { goToBuy } = useRampNavigation();

  const handleBuyPress = useCallback(() => {
    goToBuy(assetId ? { assetId } : undefined, {
      surface: RAMPS_BUY_CUF_SURFACE.CONFIRMATION,
    });
  }, [assetId, goToBuy]);

  return (
    <Button
      variant={ButtonVariant.Primary}
      onPress={handleBuyPress}
      isFullWidth
      size={ButtonSize.Lg}
    >
      {strings('confirm.custom_amount.buy_button')}
    </Button>
  );
}
