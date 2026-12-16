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
import Logger from '../../../../../../util/Logger';
import { useRampNavigation } from '../../../../../UI/Ramp/hooks/useRampNavigation';
import { RAMPS_BUY_CUF_SURFACE } from '../../../../../UI/Ramp/constants/rampsBuyCufTags';
import { PERPS_DEPOSIT_TYPES } from '../../../constants/confirmations';
import { useTransactionPayRequiredTokens } from '../../../hooks/pay/useTransactionPayData';
import { isEvmRequiredToken } from '../../../utils/transaction-pay';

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
  const requiredTokens = useTransactionPayRequiredTokens();

  const primaryRequiredToken = requiredTokens
    .filter(isEvmRequiredToken)
    .find((token) => token.address !== getNativeTokenAddress(token.chainId));

  const assetId = primaryRequiredToken
    ? toCaipAssetType(
        'eip155',
        Number(primaryRequiredToken.chainId).toString(),
        'erc20',
        primaryRequiredToken.address,
      )
    : undefined;

  const { goToBuy } = useRampNavigation();

  const handleBuyPress = useCallback(() => {
    goToBuy(assetId ? { assetId } : undefined, {
      surface: RAMPS_BUY_CUF_SURFACE.CONFIRMATION,
    }).catch((error) =>
      Logger.error(
        error instanceof Error ? error : new Error(String(error)),
        'CustomAmountBuy: failed to open buy',
      ),
    );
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
