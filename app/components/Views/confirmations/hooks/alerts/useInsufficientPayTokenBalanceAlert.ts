import { useMemo } from 'react';
import { getNativeTokenAddress } from '@metamask/assets-controllers';
import { Alert, NO_ALERTS, Severity } from '../../types/alerts';
import { useTransactionPayToken } from '../pay/useTransactionPayToken';
import { RowAlertKey } from '../../components/UI/info-row/alert-row/constants';
import { AlertKeys } from '../../constants/alerts';
import { strings } from '../../../../../../locales/i18n';
import { BigNumber } from 'bignumber.js';
import {
  useIsTransactionPayLoading,
  useTransactionPayIsMaxAmount,
  useTransactionPayIsPostQuote,
  useTransactionPayRequiredTokens,
  useTransactionPayTotals,
} from '../pay/useTransactionPayData';
import { useSelector } from 'react-redux';
import { selectTickerByChainId } from '../../../../../selectors/networkController';
import { RootState } from '../../../../../reducers';
import { useTokenWithBalance } from '../tokens/useTokenWithBalance';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { useTransactionPaySelectedFiatPaymentMethod } from '../pay/useTransactionPaySelectedFiatPaymentMethod';
import { useTransactionPayBalance } from '../pay/useTransactionPayBalance';
import {
  CHAIN_IDS,
  hasTransactionType,
} from '@metamask/transaction-controller';
import { MM_PAY_TRANSACTION_TYPES } from '../../constants/confirmations';
import { useTransactionPayingAccount } from '../transactions/useTransactionPayingAccount';
import { PaymentOverride } from '@metamask/transaction-pay-controller';
import { selectPaymentOverrideByTransactionId } from '../../../../../selectors/transactionPayController';
import { isHardwareAccount } from '../../../../../util/address';
import { useInsufficientPayTokenBalanceMessageKey } from './useInsufficientPayTokenBalanceMessageKey';
import { decodePaymentTokenAssetId } from '../../../../../util/transactions/payment-token';

export function useInsufficientPayTokenBalanceAlert({
  pendingAmountUsd,
}: {
  pendingAmountUsd?: string;
} = {}): Alert[] {
  const { payToken } = useTransactionPayToken();
  const payTokenAsset = decodePaymentTokenAssetId(payToken);
  const requiredTokens = useTransactionPayRequiredTokens();
  const totals = useTransactionPayTotals();
  const isLoading = useIsTransactionPayLoading();
  const isSourceGasFeeToken = totals?.fees.isSourceGasFeeToken ?? false;
  const isPendingAlert = Boolean(pendingAmountUsd !== undefined);
  const isMax = useTransactionPayIsMaxAmount();
  const isPostQuote = useTransactionPayIsPostQuote();
  const transactionMeta = useTransactionMetadataRequest();
  const payingAccount = useTransactionPayingAccount();
  const selectedFiatPaymentMethod =
    useTransactionPaySelectedFiatPaymentMethod();
  const paymentOverride = useSelector((state: RootState) =>
    selectPaymentOverrideByTransactionId(state, transactionMeta?.id ?? ''),
  );

  // In post-quote (withdrawal) flows, payToken is the *destination* token,
  // so payToken.chainId is the destination chain. The source chain (where gas
  // is actually paid) is the transaction's own chainId.
  const sourceChainId = isPostQuote
    ? (transactionMeta?.chainId ?? '0x0')
    : (payTokenAsset?.chainId ?? '0x0');

  const nativeToken = useTokenWithBalance(
    getNativeTokenAddress(sourceChainId),
    sourceChainId,
    payingAccount,
  );

  // Single source of truth for the spendable balance across every Pay flow
  // (wallet, perps/predict/money withdraw, money-account override), already
  // resolved to the correct per-flow balance in both USD display units and raw
  // on-chain units.
  const {
    balanceRaw,
    balanceUsd: payBalanceUsd,
    isLoading: isPayBalanceLoading,
    isUnavailable: isPayBalanceUnavailable,
  } = useTransactionPayBalance();
  const balanceUsd = String(payBalanceUsd);
  const insufficientBalanceMessageKey =
    useInsufficientPayTokenBalanceMessageKey(balanceUsd);

  const ticker = useSelector((state: RootState) =>
    selectTickerByChainId(state, sourceChainId),
  );

  // Must also compare chainId: in post-quote withdrawals payToken is on the
  // destination chain, which may share the same native-token address as the
  // source chain. Without the chainId guard, a native destination token would
  // incorrectly suppress the source-network gas insufficiency check.
  const isPayTokenNative =
    Boolean(payTokenAsset) &&
    payTokenAsset?.address.toLowerCase() ===
      nativeToken?.address.toLowerCase() &&
    payTokenAsset?.chainId === sourceChainId;

  // For Max, treat the spend amount as the available balance so fiat rounding
  // between a Max snapshot and the live balance cannot false-positive.
  const totalAmountUsd = useMemo(
    () =>
      isMax
        ? new BigNumber(balanceUsd ?? '0')
        : pendingAmountUsd
          ? new BigNumber(pendingAmountUsd)
          : requiredTokens
              .filter((t) => !t.skipIfBalance)
              .reduce(
                (acc, t) => acc.plus(new BigNumber(t.amountUsd)),
                new BigNumber(0),
              ),
    [balanceUsd, isMax, pendingAmountUsd, requiredTokens],
  );

  const totalSourceAmountRaw = useMemo(() => {
    if (isLoading) {
      return new BigNumber(0);
    }

    return new BigNumber(totals?.sourceAmount.raw ?? '0').plus(
      isPayTokenNative || isSourceGasFeeToken
        ? new BigNumber(totals?.fees.sourceNetwork.max.raw ?? '0')
        : '0',
    );
  }, [isLoading, isPayTokenNative, isSourceGasFeeToken, totals]);

  const totalSourceNetworkFeeRaw = useMemo(() => {
    if (isLoading) {
      return new BigNumber(0);
    }

    return new BigNumber(totals?.fees.sourceNetwork.max.raw ?? '0');
  }, [isLoading, totals]);

  const isInsufficientForInput = useMemo(
    () => totalAmountUsd.isGreaterThan(balanceUsd ?? '0'),
    [balanceUsd, totalAmountUsd],
  );

  // Skip for Max: source amount is the full pay-token balance (or already
  // reduced to leave room for gas). Quote rounding and adding source-network
  // fees on top of that amount can make source+fees > live balance even
  // though Max is valid — same class of false positive as money-account Max.
  const isInsufficientForFees = useMemo(
    () =>
      !isMax &&
      !isPendingAlert &&
      totalSourceAmountRaw.isGreaterThan(balanceRaw ?? '0'),
    [balanceRaw, isMax, isPendingAlert, totalSourceAmountRaw],
  );

  // Quoted source-network fees are empty when the source is execute or
  // sponsored, and a real amount when the payer covers native gas. Parent
  // sponsorship does not change that. Hardware payers are never gasless.
  const isHardwarePayer = isHardwareAccount(payingAccount ?? '');
  const isGaslessSourceChain =
    !isHardwarePayer &&
    (sourceChainId === CHAIN_IDS.MONAD ||
      (!isPostQuote && paymentOverride === PaymentOverride.MoneyAccount));

  // A plain ERC-20 send also yields a required token, but it is not funded
  // through MetaMask Pay, so the pay balance check does not apply.
  const isMMPayTransaction = hasTransactionType(
    transactionMeta,
    MM_PAY_TRANSACTION_TYPES,
  );

  // For non-gasless source chains we still need to check the user has enough
  // native token to pay for gas on the source network (e.g., POL for Polygon).
  const isInsufficientForSourceNetwork = useMemo(
    () =>
      !isGaslessSourceChain &&
      !isPayTokenNative &&
      !isPendingAlert &&
      !isSourceGasFeeToken &&
      totalSourceNetworkFeeRaw.isGreaterThan(nativeToken?.balanceRaw ?? '0'),
    [
      isGaslessSourceChain,
      isPayTokenNative,
      isPendingAlert,
      isSourceGasFeeToken,
      nativeToken?.balanceRaw,
      totalSourceNetworkFeeRaw,
    ],
  );

  return useMemo(() => {
    const baseAlert = {
      field: RowAlertKey.Amount,
      severity: Severity.Danger,
      isBlocking: true,
    };

    if (
      selectedFiatPaymentMethod ||
      !isMMPayTransaction ||
      isPayBalanceLoading
    ) {
      return NO_ALERTS;
    }

    if (isPayBalanceUnavailable) {
      return [
        {
          ...baseAlert,
          key: AlertKeys.PayBalanceUnavailable,
          message: strings('alert_system.pay_balance_unavailable.message'),
          title: strings('alert_system.pay_balance_unavailable.title'),
        },
      ];
    }

    if (!isPendingAlert && isLoading) {
      return NO_ALERTS;
    }

    if (isInsufficientForInput) {
      return [
        {
          ...baseAlert,
          key: AlertKeys.InsufficientPayTokenBalance,
          message: strings(insufficientBalanceMessageKey),
        },
      ];
    }

    if (isInsufficientForFees) {
      return [
        {
          ...baseAlert,
          key: AlertKeys.InsufficientPayTokenFees,
          title: strings('alert_system.insufficient_pay_token_balance.message'),
          message: strings(
            'alert_system.insufficient_pay_method_balance.message',
          ),
        },
      ];
    }

    if (isInsufficientForSourceNetwork) {
      return [
        {
          ...baseAlert,
          key: AlertKeys.InsufficientPayTokenNative,
          title: strings('alert_system.insufficient_pay_token_balance.message'),
          message: strings(
            isPostQuote
              ? 'alert_system.insufficient_pay_token_native_post_quote.message'
              : 'alert_system.insufficient_pay_token_native.message',
            { ticker },
          ),
        },
      ];
    }

    return NO_ALERTS;
  }, [
    insufficientBalanceMessageKey,
    isInsufficientForFees,
    isInsufficientForInput,
    isInsufficientForSourceNetwork,
    isLoading,
    isMMPayTransaction,
    isPayBalanceLoading,
    isPayBalanceUnavailable,
    isPendingAlert,
    isPostQuote,
    selectedFiatPaymentMethod,
    ticker,
  ]);
}
