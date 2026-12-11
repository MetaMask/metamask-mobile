import { useMemo } from 'react';
import useBlockaidAlerts from './useBlockaidAlerts';
import useDomainMismatchAlerts from './useDomainMismatchAlerts';
import { useGasEstimateFailedAlert } from './useGasEstimateFailedAlert';
import { useGasLimitBelowMinimumAlert } from './useGasLimitBelowMinimumAlert';
import { useGasSponsorshipWarningAlert } from './useGasSponsorshipWarningAlert';
import { useInsufficientBalanceAlert } from './useInsufficientBalanceAlert';
import { useAccountTypeUpgrade } from './useAccountTypeUpgrade';
import { useSignedOrSubmittedAlert } from './useSignedOrSubmittedAlert';
import { usePendingTransactionAlert } from './usePendingTransactionAlert';
import { Alert } from '../../types/alerts';
import { useBatchedUnusedApprovalsAlert } from './useBatchedUnusedApprovalsAlert';
import { useInsufficientPayTokenBalanceAlert } from './useInsufficientPayTokenBalanceAlert';
import { useNoPayTokenQuotesAlert } from './useNoPayTokenQuotesAlert';
import { useFiatBuyLimitAlert } from './useFiatBuyLimitAlert';
import { useTransactionDepositLimitAlert } from './useTransactionDepositLimitAlert';
import { useLighterDepositMinimumAlert } from './useLighterDepositMinimumAlert';
import { useLighterWithdrawMinimumAlert } from './useLighterWithdrawMinimumAlert';
import { useLighterReceiveMinimumAlert } from './useLighterReceiveMinimumAlert';
import { useBurnAddressAlert } from './useBurnAddressAlert';
import { useTokenTrustSignalAlerts } from './useTokenTrustSignalAlerts';
import { useAddressTrustSignalAlerts } from './useAddressTrustSignalAlerts';
import { useOriginTrustSignalAlerts } from './useOriginTrustSignalAlerts';
import { useHeadlessBuyErrorAlert } from './useHeadlessBuyErrorAlert';
import { useFirstTimeInteractionAlert } from './useFirstTimeInteractionAlert';
import { useAddressPoisoningAlert } from './useAddressPoisoningAlert';
import { useTokenContractAlert } from './useTokenContractAlert';
import { useAccountNoFundsAlert } from './useAccountNoFundsAlert';
import { useMMPayHardwareAccountAlert } from './useMMPayHardwareAccountAlert';
import { useSuggestedGasFeeHighAlert } from './useSuggestedGasFeeHighAlert';
import { useLighterAccountLookupAlert } from './useLighterAccountLookupAlert';
import { usePredictDepositConfirmation } from '../../../../UI/PredictNext';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { usePredictDepositAccountAlert } from './usePredictDepositAccountAlert';
import { usePredictDepositMinimumAlert } from './usePredictDepositMinimumAlert';
import { usePredictDepositPlanAlert } from './usePredictDepositPlanAlert';
import { useWatchOnlyAccountAlert } from './useWatchOnlyAccountAlert';

function useSignatureAlerts(): Alert[] {
  const domainMismatchAlerts = useDomainMismatchAlerts();

  return useMemo(() => [...domainMismatchAlerts], [domainMismatchAlerts]);
}

function useTransactionAlerts(): Alert[] {
  const gasEstimateFailedAlert = useGasEstimateFailedAlert();
  const gasLimitBelowMinimumAlert = useGasLimitBelowMinimumAlert();
  const gasSponsorshipWarningAlert = useGasSponsorshipWarningAlert();
  const insufficientBalanceAlert = useInsufficientBalanceAlert();
  const signedOrSubmittedAlert = useSignedOrSubmittedAlert();
  const pendingTransactionAlert = usePendingTransactionAlert();
  const batchedUnusedApprovalsAlert = useBatchedUnusedApprovalsAlert();
  const insufficientPayTokenBalanceAlert =
    useInsufficientPayTokenBalanceAlert();
  const noPayTokenQuotesAlert = useNoPayTokenQuotesAlert();
  const fiatBuyLimitAlert = useFiatBuyLimitAlert();
  // Reads the pending keypad amount from confirmation context, so the max
  // deposit cap is captured in alert metrics even when the user backs out
  // without ever committing the over-cap amount.
  const depositLimitAlert = useTransactionDepositLimitAlert();
  const lighterDepositMinimumAlert = useLighterDepositMinimumAlert();
  const lighterWithdrawMinimumAlert = useLighterWithdrawMinimumAlert();
  const lighterReceiveMinimumAlert = useLighterReceiveMinimumAlert();
  const burnAddressAlert = useBurnAddressAlert();
  const headlessBuyErrorAlert = useHeadlessBuyErrorAlert();
  const tokenTrustSignalAlerts = useTokenTrustSignalAlerts();
  const firstTimeInteractionAlert = useFirstTimeInteractionAlert();
  const addressPoisoningAlert = useAddressPoisoningAlert();
  const tokenContractAlert = useTokenContractAlert();
  const accountNoFundsAlert = useAccountNoFundsAlert();
  const mmPayHardwareAccountAlert = useMMPayHardwareAccountAlert();
  const suggestedGasFeeHighAlert = useSuggestedGasFeeHighAlert();
  const lighterAccountLookupAlert = useLighterAccountLookupAlert();
  const transactionMeta = useTransactionMetadataRequest();
  const deposit = usePredictDepositConfirmation(transactionMeta);
  const predictAccountAlert = usePredictDepositAccountAlert(deposit);
  const predictMinimumAlert = usePredictDepositMinimumAlert(
    deposit.isPredictDeposit ? deposit.minimumAmountUsd : undefined,
  );
  const predictPlanAlert = usePredictDepositPlanAlert(deposit);

  return useMemo(
    () => [
      ...gasEstimateFailedAlert,
      ...gasLimitBelowMinimumAlert,
      ...gasSponsorshipWarningAlert,
      ...suggestedGasFeeHighAlert,
      ...insufficientBalanceAlert,
      ...batchedUnusedApprovalsAlert,
      ...pendingTransactionAlert,
      ...signedOrSubmittedAlert,
      ...insufficientPayTokenBalanceAlert,
      ...noPayTokenQuotesAlert,
      ...fiatBuyLimitAlert,
      ...depositLimitAlert,
      ...lighterDepositMinimumAlert,
      ...lighterWithdrawMinimumAlert,
      ...lighterReceiveMinimumAlert,
      ...burnAddressAlert,
      ...headlessBuyErrorAlert,
      ...tokenTrustSignalAlerts,
      ...firstTimeInteractionAlert,
      ...addressPoisoningAlert,
      ...tokenContractAlert,
      ...accountNoFundsAlert,
      ...mmPayHardwareAccountAlert,
      ...predictAccountAlert,
      ...predictMinimumAlert,
      ...predictPlanAlert,
      ...lighterAccountLookupAlert,
    ],
    [
      gasEstimateFailedAlert,
      gasLimitBelowMinimumAlert,
      gasSponsorshipWarningAlert,
      suggestedGasFeeHighAlert,
      insufficientBalanceAlert,
      batchedUnusedApprovalsAlert,
      pendingTransactionAlert,
      signedOrSubmittedAlert,
      insufficientPayTokenBalanceAlert,
      noPayTokenQuotesAlert,
      fiatBuyLimitAlert,
      depositLimitAlert,
      lighterDepositMinimumAlert,
      lighterWithdrawMinimumAlert,
      lighterReceiveMinimumAlert,
      burnAddressAlert,
      headlessBuyErrorAlert,
      tokenTrustSignalAlerts,
      firstTimeInteractionAlert,
      addressPoisoningAlert,
      tokenContractAlert,
      accountNoFundsAlert,
      mmPayHardwareAccountAlert,
      predictAccountAlert,
      predictMinimumAlert,
      predictPlanAlert,
      lighterAccountLookupAlert,
    ],
  );
}
export default function useConfirmationAlerts(): Alert[] {
  const blockaidAlerts = useBlockaidAlerts();
  const signatureAlerts = useSignatureAlerts();
  const transactionAlerts = useTransactionAlerts();
  const accountTypeUpgrade = useAccountTypeUpgrade();
  const urlTrustSignalAlerts = useOriginTrustSignalAlerts();
  const addressTrustSignalAlerts = useAddressTrustSignalAlerts();
  const watchOnlyAccountAlert = useWatchOnlyAccountAlert();

  return useMemo(
    () => [
      ...watchOnlyAccountAlert,
      ...blockaidAlerts,
      ...signatureAlerts,
      ...transactionAlerts,
      ...accountTypeUpgrade,
      ...urlTrustSignalAlerts,
      ...addressTrustSignalAlerts,
    ],
    [
      watchOnlyAccountAlert,
      blockaidAlerts,
      signatureAlerts,
      transactionAlerts,
      accountTypeUpgrade,
      urlTrustSignalAlerts,
      addressTrustSignalAlerts,
    ],
  );
}
