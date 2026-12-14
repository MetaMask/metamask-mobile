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
import { useAccountTokens } from '../../../hooks/send/useAccountTokens';
import { useTransactionPayRequiredTokens } from '../../../hooks/pay/useTransactionPayData';
import { isEvmRequiredToken } from '../../../utils/transaction-pay';
import Logger from '../../../../../../util/Logger';

export function getBuyMessage(
  transactionMeta: TransactionMeta | undefined,
): string | undefined {
  if (hasTransactionType(transactionMeta, [TransactionType.perpsDeposit])) {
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

  const primaryRequiredToken = requiredTokens
    .filter(isEvmRequiredToken)
    .find((token) => token.address !== getNativeTokenAddress(token.chainId));

  const asset = tokens.find(
    (token) =>
      token.address?.toLowerCase() ===
        primaryRequiredToken?.address.toLowerCase() &&
      token.chainId === primaryRequiredToken?.chainId,
  );

  const assetId = toCaipAssetType(
    'eip155',
    Number(primaryRequiredToken?.chainId ?? '0x0').toString(),
    'erc20',
    asset?.assetId ?? '0x0',
  );

  const { goToBuy } = useRampNavigation();

  const handleBuyPress = useCallback(() => {
    goToBuy({ assetId }, { surface: RAMPS_BUY_CUF_SURFACE.CONFIRMATION }).catch(
      (error) => Logger.error(error as Error, 'Failed to navigate to buy'),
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
