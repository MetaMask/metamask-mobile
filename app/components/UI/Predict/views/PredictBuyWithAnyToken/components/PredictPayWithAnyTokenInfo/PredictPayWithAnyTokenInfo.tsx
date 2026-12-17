import BigNumber from 'bignumber.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { PREDICT_CURRENCY } from '../../../../../../Views/confirmations/constants/predict';
import { useTransactionCustomAmount } from '../../../../../../Views/confirmations/hooks/transactions/useTransactionCustomAmount';
import { useTransactionMetadataRequest } from '../../../../../../Views/confirmations/hooks/transactions/useTransactionMetadataRequest';
import { useUpdateTokenAmount } from '../../../../../../Views/confirmations/hooks/transactions/useUpdateTokenAmount';
import { usePredictPaymentToken } from '../../../../hooks/usePredictPaymentToken';
import { useIsMoneyAccountPaymentOverride } from '../../../../../../Views/confirmations/hooks/pay/useIsMoneyAccountPaymentOverride';
import { useTransactionPayToken } from '../../../../../../Views/confirmations/hooks/pay/useTransactionPayToken';
import { MINIMUM_BET } from '../../../../constants/transactions';
import { OrderPreview } from '../../../../types';
import { Hex } from '@metamask/byte-utils';
import EngineService from '../../../../../../../core/EngineService';
import { getPredictBuyAllInCost } from '../../../../utils/orders';
import { selectEvmAssetIdEncoder } from '../../../../../../../selectors/assets/assets-controller';
import { isSameAssetId } from '../../../../../../../util/transactions/payment-token';

interface PredictPayWithAnyTokenInfoProps {
  currentValue: number;
  preview?: OrderPreview | null;
  /**
   * When true, defers the mm_pay relay-config side effects
   * (`updatePendingAmount` / `setPayToken`). The legacy full-screen flow
   * sets this while the keypad is open and only releases it on Done so the
   * relay isn't reconfigured on every keystroke. The bottom-sheet flow
   * keeps it false because there is no Done affordance and the user can
   * tap Confirm while the keypad is still open.
   */
  shouldDeferRelaySetup: boolean;
}

const PredictPayWithAnyTokenInfo = ({
  currentValue,
  preview,
  shouldDeferRelaySetup,
}: PredictPayWithAnyTokenInfoProps) => {
  const transactionMeta = useTransactionMetadataRequest();

  if (!transactionMeta) {
    return null;
  }

  return (
    <PredictPayWithAnyTokenInfoInner
      currentValue={currentValue}
      preview={preview}
      shouldDeferRelaySetup={shouldDeferRelaySetup}
    />
  );
};

function PredictPayWithAnyTokenInfoInner({
  currentValue,
  preview,
  shouldDeferRelaySetup,
}: PredictPayWithAnyTokenInfoProps) {
  const [depositAmount, setDepositAmount] = useState('');

  const { isPredictBalanceSelected, selectedPaymentToken } =
    usePredictPaymentToken();
  const isMoneyAccountSelected = useIsMoneyAccountPaymentOverride();
  const { setPayToken, payToken } = useTransactionPayToken();
  const encodeAssetId = useSelector(selectEvmAssetIdEncoder);
  const transactionMeta = useTransactionMetadataRequest();
  const { updateTokenAmount: updateTokenAmountCallback } =
    useUpdateTokenAmount();
  const { updatePendingAmount, amountHuman } = useTransactionCustomAmount({
    currency: PREDICT_CURRENCY,
  });
  const fees = preview?.fees;

  const totalPayForPredictBalance = useMemo(
    () => getPredictBuyAllInCost(preview),
    [preview],
  );

  const canTriggerDepositAmountCalculation = useMemo(
    () =>
      !isPredictBalanceSelected &&
      !!fees &&
      currentValue >= MINIMUM_BET &&
      !shouldDeferRelaySetup,
    [isPredictBalanceSelected, fees, currentValue, shouldDeferRelaySetup],
  );

  const computedDepositAmount = useMemo(() => {
    if (!canTriggerDepositAmountCalculation) {
      return '';
    }

    return new BigNumber(totalPayForPredictBalance)
      .decimalPlaces(2, BigNumber.ROUND_UP)
      .toString(10);
  }, [canTriggerDepositAmountCalculation, totalPayForPredictBalance]);

  useEffect(() => {
    if (!canTriggerDepositAmountCalculation) return;
    setDepositAmount((prev) =>
      prev === computedDepositAmount ? prev : computedDepositAmount,
    );
  }, [canTriggerDepositAmountCalculation, computedDepositAmount]);

  const hasValidDepositAmount = useMemo(
    () =>
      !isPredictBalanceSelected &&
      depositAmount !== '' &&
      Boolean(transactionMeta),
    [depositAmount, isPredictBalanceSelected, transactionMeta],
  );

  const emissionKey = useMemo(() => {
    const selectedTokenAddress =
      selectedPaymentToken?.address?.toLowerCase() ?? '';
    const selectedTokenChainId =
      selectedPaymentToken?.chainId?.toLowerCase() ?? '';

    return `${transactionMeta?.id ?? ''}:${selectedTokenAddress}:${selectedTokenChainId}`;
  }, [
    selectedPaymentToken?.address,
    selectedPaymentToken?.chainId,
    transactionMeta?.id,
  ]);

  const lastEmittedDepositRef = useRef({ key: '', value: '' });
  const lastEmittedAmountHumanRef = useRef({ key: '', value: '' });

  useEffect(() => {
    const lastEmittedDeposit = lastEmittedDepositRef.current;

    if (
      !hasValidDepositAmount ||
      (depositAmount === lastEmittedDeposit.value &&
        emissionKey === lastEmittedDeposit.key)
    ) {
      return;
    }
    lastEmittedDepositRef.current = {
      key: emissionKey,
      value: depositAmount,
    };
    updatePendingAmount(depositAmount);
    EngineService.flushState();
  }, [depositAmount, emissionKey, hasValidDepositAmount, updatePendingAmount]);

  useEffect(() => {
    const lastEmittedAmountHuman = lastEmittedAmountHumanRef.current;

    if (
      !amountHuman ||
      amountHuman === '0' ||
      !hasValidDepositAmount ||
      (amountHuman === lastEmittedAmountHuman.value &&
        emissionKey === lastEmittedAmountHuman.key)
    ) {
      return;
    }
    lastEmittedAmountHumanRef.current = {
      key: emissionKey,
      value: amountHuman,
    };
    // useUpdateTokenAmount logs a failed update before rethrowing it.
    updateTokenAmountCallback(amountHuman)?.catch(() => undefined);
    EngineService.flushState();
  }, [
    amountHuman,
    emissionKey,
    updateTokenAmountCallback,
    depositAmount,
    hasValidDepositAmount,
  ]);

  useEffect(() => {
    // While paying from the Money Account the pay token is mUSD on Monad, which
    // deliberately diverges from PredictController's selected payment token.
    // Re-applying that token here would switch funding back to the EOA.
    if (
      !transactionMeta ||
      isMoneyAccountSelected ||
      isPredictBalanceSelected ||
      !selectedPaymentToken
    ) {
      return;
    }

    const { address, chainId } = selectedPaymentToken;

    if (!address || !chainId) {
      return;
    }

    const selectedAssetId = encodeAssetId({
      address: address as Hex,
      chainId: chainId as Hex,
    });

    if (!isSameAssetId(payToken?.assetId, selectedAssetId)) {
      setPayToken({ assetId: selectedAssetId });
      EngineService.flushState();
    }
  }, [
    transactionMeta,
    isMoneyAccountSelected,
    isPredictBalanceSelected,
    selectedPaymentToken,
    payToken?.assetId,
    encodeAssetId,
    setPayToken,
  ]);

  return null;
}

export default PredictPayWithAnyTokenInfo;
