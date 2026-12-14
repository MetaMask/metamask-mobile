import React, { useCallback, useMemo, useState } from 'react';
import InfoRow from '../../UI/info-row';
import { strings } from '../../../../../../../locales/i18n';
import { Pressable, View } from 'react-native';
import { type Hex } from '@metamask/utils';
import { BigNumber } from 'bignumber.js';
import { hasTransactionType } from '@metamask/transaction-controller';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { useSelector } from 'react-redux';
import {
  useIsTransactionPayLoading,
  useTransactionPayFiatPayment,
  useTransactionPayIsMaxAmount,
  useTransactionPayQuotes,
  useTransactionPayQuotesRaw,
  useTransactionPayRequiredTokens,
  useTransactionPaySourceAmounts,
  useTransactionPayTotals,
} from '../../../hooks/pay/useTransactionPayData';
import { isNoOpQuote } from '../../../../../../selectors/transactionPayController';
import { selectUSDConversionRateByChainId } from '../../../../../../selectors/currencyRateController';
import { type RootState } from '../../../../../../reducers';
import {
  hasUnpricedRequiredAsset,
  isNetworkFeeUnavailable,
} from '../../../utils/transaction-pay';
import { useIsPaidByMetaMask } from '../../../hooks/pay/useIsPaidByMetaMask';
import { useTransactionPayWithdraw } from '../../../hooks/pay/useTransactionPayWithdraw';
import { isTransactionPayWithdraw } from '../../../utils/transaction';
import { InfoRowSkeleton, InfoRowVariant } from '../../UI/info-row/info-row';
import useFiatFormatter from '../../../../../UI/SimulationDetails/FiatDisplay/useFiatFormatter';
import { ConfirmationRowComponentIDs } from '../../../ConfirmationView.testIds';
import { useConfirmationContext } from '../../../context/confirmation-context';
import { useTransactionMetadataRequest } from '../../../hooks/transactions/useTransactionMetadataRequest';
import {
  Text,
  TextVariant,
  TextColor,
} from '@metamask/design-system-react-native';
import DottedUnderline from '../../../../../UI/DottedUnderline';
import { useTheme } from '../../../../../../util/theme';
import { MoneyMusdInfoSheet } from '../../modals/money-musd-info-sheet';
import { MONEY_ACCOUNT_DEPOSIT_TYPES } from '../../../constants/confirmations';

/**
 * Row component that owns the bottom line of the totals section.
 *
 * For withdrawal flows (when the feature flag allows selecting a withdraw
 * token), input-based quotes, and non-withdraw flows when the quote is
 * subsidized (paid by MetaMask) or Max is selected, the "You'll receive" row is
 * shown so the user can see the authoritative destination amount. Otherwise the
 * total cost row is shown.
 */
export function TotalRow() {
  const { canSelectWithdrawToken } = useTransactionPayWithdraw();
  const isMaxAmount = useTransactionPayIsMaxAmount();
  const isPaidByMetaMask = useIsPaidByMetaMask();
  const totals = useTransactionPayTotals();
  const transactionMetadata = useTransactionMetadataRequest();
  const isWithdraw = isTransactionPayWithdraw(transactionMetadata);
  const isMoneyAccountDeposit = hasTransactionType(
    transactionMetadata,
    MONEY_ACCOUNT_DEPOSIT_TYPES,
  );

  const showReceiveRow =
    canSelectWithdrawToken ||
    totals?.isInputBased === true ||
    ((isPaidByMetaMask || Boolean(isMaxAmount)) && !isWithdraw);

  if (showReceiveRow) {
    return <ReceiveRow isMoneyAccountDeposit={isMoneyAccountDeposit} />;
  }

  return <TotalFeesRow />;
}

function useNativeUsdRate(chainId: Hex | undefined): number | null | undefined {
  return useSelector((state: RootState) =>
    chainId &&
    state.engine?.backgroundState?.AssetsController &&
    state.engine?.backgroundState?.NetworkController
      ? selectUSDConversionRateByChainId(state, chainId)
      : undefined,
  );
}

/**
 * Displays the total cost for deposit/payment transactions.
 */
function TotalFeesRow() {
  const formatFiat = useFiatFormatter({ currency: 'usd' });
  const isLoading = useIsTransactionPayLoading();
  const totals = useTransactionPayTotals();
  const quotes = useTransactionPayQuotes();
  const sourceAmounts = useTransactionPaySourceAmounts();
  const paidByMetaMask = useIsPaidByMetaMask();
  const requiredTokens = useTransactionPayRequiredTokens();
  const fiatPayment = useTransactionPayFiatPayment();
  const transactionMeta = useTransactionMetadataRequest();
  const nativeUsdRate = useNativeUsdRate(transactionMeta?.chainId);
  const { isHeadlessBuyInProgress } = useConfirmationContext();

  const isFiatPayment = Boolean(fiatPayment?.selectedPaymentMethodId);
  const hasMissingTokenRate =
    !isFiatPayment &&
    hasUnpricedRequiredAsset({
      nativeUsdRate,
      requiredTokens,
      transactionMeta,
    });
  const isFeeUnavailable = isNetworkFeeUnavailable({
    hasQuotes: Boolean(quotes?.length),
    hasSourceAmounts: Boolean(sourceAmounts?.length),
    isFiatPayment,
    paidByMetaMask,
    totals,
    transactionMeta,
  });

  const totalUsd = useMemo(() => {
    if (hasMissingTokenRate || isFeeUnavailable || !totals?.total) {
      return strings('confirm.unknown');
    }

    return formatFiat(new BigNumber(totals.total.usd));
  }, [formatFiat, hasMissingTokenRate, isFeeUnavailable, totals]);

  if (isLoading) {
    return <InfoRowSkeleton testId="total-row-skeleton" />;
  }

  const textColor = isHeadlessBuyInProgress
    ? TextColor.TextMuted
    : TextColor.TextAlternative;

  return (
    <View testID="total-row">
      <InfoRow
        label={strings('confirm.label.total')}
        variant={textColor}
        rowVariant={InfoRowVariant.Small}
      >
        <Text
          variant={TextVariant.BodyMd}
          color={textColor}
          testID={ConfirmationRowComponentIDs.TOTAL}
        >
          {totalUsd}
        </Text>
      </InfoRow>
    </View>
  );
}

/**
 * Displays "You'll receive" for withdrawal, input-based, subsidized, and Max flows.
 *
 * Prefers `totals.targetAmount.usd` from executable quotes (after fees). A
 * route needing no conversion only produces a no-op quote, which is excluded
 * from totals and leaves `targetAmount` at 0 — nothing is converted, so the
 * required token amount is what gets received.
 */
function ReceiveRow({
  isMoneyAccountDeposit,
}: {
  isMoneyAccountDeposit: boolean;
}) {
  const formatFiat = useFiatFormatter({
    currency: 'usd',
    fractionDigits: isMoneyAccountDeposit ? 2 : undefined,
  });
  const formatSheetFiat = useFiatFormatter({ currency: 'usd' });
  const tw = useTailwind();
  const { colors } = useTheme();
  const [isMusdSheetOpen, setIsMusdSheetOpen] = useState(false);
  const isLoading = useIsTransactionPayLoading();
  const totals = useTransactionPayTotals();
  const requiredTokens = useTransactionPayRequiredTokens();
  const rawQuotes = useTransactionPayQuotesRaw();
  const transactionMeta = useTransactionMetadataRequest();
  const nativeUsdRate = useNativeUsdRate(transactionMeta?.chainId);

  const isNoOpRoute = (rawQuotes ?? []).some(isNoOpQuote);
  const requiredAmountUsd = (requiredTokens ?? []).find(
    (token) => !token.skipIfBalance,
  )?.amountUsd;
  const hasMissingTokenRate = hasUnpricedRequiredAsset({
    nativeUsdRate,
    requiredTokens,
    transactionMeta,
  });

  const receiveBn = useMemo(() => {
    const targetAmountUsd = totals?.targetAmount?.usd;
    const targetBn =
      targetAmountUsd == null ? null : new BigNumber(targetAmountUsd);

    if (targetBn?.gt(0)) {
      return targetBn;
    }

    if (
      (isNoOpRoute || isMoneyAccountDeposit) &&
      requiredAmountUsd &&
      new BigNumber(requiredAmountUsd).gt(0)
    ) {
      return new BigNumber(requiredAmountUsd);
    }

    return targetBn;
  }, [
    isMoneyAccountDeposit,
    isNoOpRoute,
    requiredAmountUsd,
    totals?.targetAmount?.usd,
  ]);

  const isUnknownReceive =
    !receiveBn?.gt(0) &&
    (isNoOpRoute || isMoneyAccountDeposit) &&
    hasMissingTokenRate;

  const receiveUsd = useMemo(() => {
    if (isUnknownReceive) {
      return strings('confirm.unknown');
    }
    return receiveBn == null ? '' : formatFiat(receiveBn);
  }, [formatFiat, isUnknownReceive, receiveBn]);

  const receiveSheetUsd = useMemo(
    () => (receiveBn == null ? '' : formatSheetFiat(receiveBn)),
    [formatSheetFiat, receiveBn],
  );

  const handleReceivePress = useCallback(() => {
    if (!receiveSheetUsd) {
      return;
    }
    setIsMusdSheetOpen(true);
  }, [receiveSheetUsd]);

  const handleMusdSheetClose = useCallback(() => {
    setIsMusdSheetOpen(false);
  }, []);

  if (isLoading) {
    return <InfoRowSkeleton testId="receive-row-skeleton" />;
  }

  const labelText = strings('confirm.label.you_receive');

  return (
    <View testID="receive-row">
      <InfoRow label={labelText} rowVariant={InfoRowVariant.Small}>
        {isMoneyAccountDeposit && receiveUsd && !isUnknownReceive ? (
          <Pressable
            onPress={handleReceivePress}
            accessibilityRole="button"
            accessibilityLabel={`${labelText} ${receiveUsd}`}
            hitSlop={8}
            style={({ pressed }) => tw.style('pb-px', pressed && 'opacity-50')}
            testID={ConfirmationRowComponentIDs.RECEIVE_PRESSABLE}
          >
            <DottedUnderline color={colors.text.alternative}>
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
                testID={ConfirmationRowComponentIDs.RECEIVE}
              >
                {receiveUsd}
              </Text>
            </DottedUnderline>
          </Pressable>
        ) : (
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            testID={ConfirmationRowComponentIDs.RECEIVE}
          >
            {receiveUsd}
          </Text>
        )}
      </InfoRow>
      {isMoneyAccountDeposit && isMusdSheetOpen ? (
        <MoneyMusdInfoSheet
          open={isMusdSheetOpen}
          onClose={handleMusdSheetClose}
          receiveAmountFiat={receiveSheetUsd}
        />
      ) : null}
    </View>
  );
}
