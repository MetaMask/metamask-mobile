import { toHex } from '@metamask/controller-utils';
import { type GasFeeState } from '@metamask/gas-fee-controller';
import {
  type GasFeeEstimates as TransactionGasFeeEstimates,
  type TransactionMeta,
  TransactionStatus,
} from '@metamask/transaction-controller';
import { type Hex } from '@metamask/utils';
import { BigNumber } from 'bignumber.js';
import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import Engine from '../../../../../core/Engine';
import { type RootState } from '../../../../../reducers';
import { selectUSDConversionRateByChainId } from '../../../../../selectors/currencyRateController';
import { selectGasFeeEstimatesByChainId } from '../../../../../selectors/gasFeeController';
import { isNoOpQuote } from '../../../../../selectors/transactionPayController';
import Logger from '../../../../../util/Logger';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { useIsPaidByMetaMask } from './useIsPaidByMetaMask';
import {
  useTransactionPayFiatPayment,
  useTransactionPayQuotes,
  useTransactionPayQuotesRaw,
  useTransactionPaySourceAmounts,
  useTransactionPayTotals,
} from './useTransactionPayData';

const GWEI_TO_WEI_DECIMALS = 9;
const NATIVE_TOKEN_DECIMALS = 18;

export interface DirectRouteNetworkFeeResult {
  fallbackNetworkFeeUsd: BigNumber | undefined;
  isEstimatingGas: boolean;
  isNetworkFeeUnknown: boolean;
  nativeUsdRate: number | null | undefined;
}

const inFlightGasEstimations = new Map<string, Promise<boolean>>();
const failedGasEstimationKeys = new Set<string>();

function buildGasEstimationKey(transactionMeta: TransactionMeta): string {
  const nestedKey = (transactionMeta.nestedTransactions ?? [])
    .map(
      (nested) =>
        `${nested.to ?? ''}:${nested.data ?? ''}:${nested.value ?? ''}`,
    )
    .join(',');

  return `${transactionMeta.id}:${transactionMeta.txParams.data ?? ''}:${transactionMeta.txParams.value ?? ''}:${nestedKey}`;
}

function parseGasValueToWei(value: string): BigNumber {
  return value.startsWith('0x')
    ? new BigNumber(value)
    : new BigNumber(value).shiftedBy(GWEI_TO_WEI_DECIMALS);
}

type ResolvedGasFeeEstimates =
  | GasFeeState['gasFeeEstimates']
  | ReturnType<typeof selectGasFeeEstimatesByChainId>
  | TransactionGasFeeEstimates
  | undefined;

function getFeePerGasWei({
  gasFeeEstimates,
  transactionMeta,
}: {
  gasFeeEstimates: ResolvedGasFeeEstimates;
  transactionMeta: TransactionMeta;
}): BigNumber | undefined {
  const receiptGasPrice = transactionMeta.txReceipt?.effectiveGasPrice;
  if (receiptGasPrice) {
    return new BigNumber(receiptGasPrice);
  }

  const resolvedEstimates = gasFeeEstimates ?? transactionMeta.gasFeeEstimates;
  let estimateMaxFeePerGasWei: BigNumber | undefined;
  let estimatePriorityFeePerGasWei: BigNumber | undefined;

  if (resolvedEstimates && 'medium' in resolvedEstimates) {
    const { medium } = resolvedEstimates;
    if (typeof medium === 'string') {
      estimateMaxFeePerGasWei = parseGasValueToWei(medium);
    } else if (medium && typeof medium === 'object') {
      const feeMarketMedium = medium as {
        maxFeePerGas?: string;
        maxPriorityFeePerGas?: string;
        suggestedMaxFeePerGas?: string;
        suggestedMaxPriorityFeePerGas?: string;
      };

      if (feeMarketMedium.suggestedMaxFeePerGas) {
        estimateMaxFeePerGasWei = new BigNumber(
          feeMarketMedium.suggestedMaxFeePerGas,
        ).shiftedBy(GWEI_TO_WEI_DECIMALS);
      } else if (feeMarketMedium.maxFeePerGas) {
        estimateMaxFeePerGasWei = parseGasValueToWei(
          feeMarketMedium.maxFeePerGas,
        );
      }

      if (feeMarketMedium.suggestedMaxPriorityFeePerGas) {
        estimatePriorityFeePerGasWei = new BigNumber(
          feeMarketMedium.suggestedMaxPriorityFeePerGas,
        ).shiftedBy(GWEI_TO_WEI_DECIMALS);
      } else if (feeMarketMedium.maxPriorityFeePerGas) {
        estimatePriorityFeePerGasWei = parseGasValueToWei(
          feeMarketMedium.maxPriorityFeePerGas,
        );
      }
    }
  } else if (
    resolvedEstimates &&
    'gasPrice' in resolvedEstimates &&
    typeof resolvedEstimates.gasPrice === 'string' &&
    resolvedEstimates.gasPrice
  ) {
    estimateMaxFeePerGasWei = parseGasValueToWei(resolvedEstimates.gasPrice);
  }

  const maxFeePerGasWei = transactionMeta.txParams?.maxFeePerGas
    ? new BigNumber(transactionMeta.txParams.maxFeePerGas)
    : (estimateMaxFeePerGasWei ??
      (transactionMeta.txParams?.gasPrice
        ? new BigNumber(transactionMeta.txParams.gasPrice)
        : undefined));

  const maxPriorityFeePerGasWei = transactionMeta.txParams?.maxPriorityFeePerGas
    ? new BigNumber(transactionMeta.txParams.maxPriorityFeePerGas)
    : estimatePriorityFeePerGasWei;

  const estimatedBaseFeeGwei =
    resolvedEstimates && 'estimatedBaseFee' in resolvedEstimates
      ? resolvedEstimates.estimatedBaseFee
      : undefined;
  const estimatedBaseFeeWei = estimatedBaseFeeGwei
    ? new BigNumber(estimatedBaseFeeGwei).shiftedBy(GWEI_TO_WEI_DECIMALS)
    : undefined;

  if (estimatedBaseFeeWei?.isFinite() && maxPriorityFeePerGasWei?.isFinite()) {
    const basePlusPriority = estimatedBaseFeeWei.plus(maxPriorityFeePerGasWei);
    return maxFeePerGasWei?.isFinite()
      ? BigNumber.min(basePlusPriority, maxFeePerGasWei)
      : basePlusPriority;
  }

  return maxFeePerGasWei;
}

async function estimateDirectRouteGas(
  transactionMeta: TransactionMeta,
): Promise<boolean> {
  const transactionController = Engine?.context?.TransactionController;
  if (!transactionController?.updateTransactionMetadata) {
    return false;
  }

  const currentKey = buildGasEstimationKey(transactionMeta);

  try {
    let gasHex: string | undefined;

    if (transactionMeta.nestedTransactions?.length) {
      const { totalGasLimit } = await transactionController.estimateGasBatch({
        chainId: transactionMeta.chainId,
        from: transactionMeta.txParams.from as Hex,
        transactions: transactionMeta.nestedTransactions,
      });

      if (!totalGasLimit || totalGasLimit <= 0) {
        return false;
      }

      gasHex = toHex(totalGasLimit);
    } else {
      const { gas, simulationFails } =
        await transactionController.estimateGasBuffered(
          transactionMeta.txParams,
          undefined,
          transactionMeta.networkClientId,
        );

      if (simulationFails || !gas || new BigNumber(gas).lte(0)) {
        return false;
      }

      gasHex = gas;
    }

    transactionController.updateTransactionMetadata({
      skipResimulate: true,
      transactionId: transactionMeta.id,
      callback: (meta) => {
        if (buildGasEstimationKey(meta) === currentKey) {
          meta.txParams.gas = gasHex;
        }
      },
    });

    return true;
  } catch (error) {
    Logger.error(
      error instanceof Error ? error : new Error(String(error)),
      'Failed to estimate direct route gas',
    );
    return false;
  }
}

/**
 * Resolves the USD network fee for direct routes (no executable quote) when
 * controller totals omit it, and triggers gas estimation when missing.
 */
export function useDirectRouteNetworkFee(): DirectRouteNetworkFeeResult {
  const transactionMeta = useTransactionMetadataRequest();
  const quotes = useTransactionPayQuotes();
  const rawQuotes = useTransactionPayQuotesRaw();
  const totals = useTransactionPayTotals();
  const sourceAmounts = useTransactionPaySourceAmounts();
  const paidByMetaMask = useIsPaidByMetaMask();
  const fiatPayment = useTransactionPayFiatPayment();
  const [failedEstimationKey, setFailedEstimationKey] = useState<string>();

  const chainId = transactionMeta?.chainId;
  const gasFeeEstimates = useSelector((state: RootState) =>
    chainId && state.engine?.backgroundState?.GasFeeController
      ? selectGasFeeEstimatesByChainId(state, chainId)
      : undefined,
  );
  const nativeUsdRate = useSelector((state: RootState) =>
    chainId &&
    state.engine?.backgroundState?.AssetsController &&
    state.engine?.backgroundState?.NetworkController
      ? selectUSDConversionRateByChainId(state, chainId)
      : undefined,
  );

  const hasExecutableQuotes = Boolean(quotes?.length);
  const hasNoOpQuote = Boolean(rawQuotes?.some(isNoOpQuote));
  const isFiatPayment = Boolean(fiatPayment?.selectedPaymentMethodId);
  const isGasFeeSponsored = Boolean(
    transactionMeta?.isGasFeeSponsored &&
      !sourceAmounts?.length &&
      !isFiatPayment,
  );
  const isDirectRoute = Boolean(
    transactionMeta &&
      !hasExecutableQuotes &&
      !isGasFeeSponsored &&
      !paidByMetaMask &&
      !isFiatPayment,
  );
  const hasControllerTargetNetworkFee = Boolean(
    totals?.fees?.targetNetwork?.usd != null &&
      new BigNumber(totals.fees.targetNetwork.usd).gt(0),
  );
  const needsFallback = isDirectRoute && !hasControllerTargetNetworkFee;

  const resolvedGasLimit =
    transactionMeta?.txReceipt?.gasUsed ??
    transactionMeta?.gasUsed ??
    transactionMeta?.gasLimitNoBuffer ??
    transactionMeta?.txParams?.gas;
  const gasLimitBn = useMemo(
    () => (resolvedGasLimit ? new BigNumber(resolvedGasLimit) : undefined),
    [resolvedGasLimit],
  );
  const hasGasLimit = Boolean(gasLimitBn?.isFinite() && gasLimitBn.gt(0));

  const estimationKey = useMemo(
    () =>
      transactionMeta ? buildGasEstimationKey(transactionMeta) : undefined,
    [transactionMeta],
  );

  const shouldEstimateGas = Boolean(
    needsFallback &&
      hasNoOpQuote &&
      !hasGasLimit &&
      transactionMeta?.status === TransactionStatus.unapproved &&
      transactionMeta?.txParams?.from &&
      estimationKey &&
      !failedGasEstimationKeys.has(estimationKey),
  );

  useEffect(() => {
    if (!shouldEstimateGas || !transactionMeta || !estimationKey) {
      return undefined;
    }

    let isCancelled = false;
    let promise = inFlightGasEstimations.get(estimationKey);

    if (!promise) {
      promise = estimateDirectRouteGas(transactionMeta).finally(() => {
        inFlightGasEstimations.delete(estimationKey);
      });
      inFlightGasEstimations.set(estimationKey, promise);
    }

    promise
      .then((didSucceed) => {
        if (!didSucceed) {
          failedGasEstimationKeys.add(estimationKey);
          if (!isCancelled) {
            setFailedEstimationKey(estimationKey);
          }
        }
      })
      .catch(() => undefined);

    return () => {
      isCancelled = true;
    };
  }, [estimationKey, shouldEstimateGas, transactionMeta]);

  return useMemo(() => {
    if (!needsFallback || !transactionMeta) {
      return {
        fallbackNetworkFeeUsd: undefined,
        isEstimatingGas: false,
        isNetworkFeeUnknown: false,
        nativeUsdRate,
      };
    }

    if (shouldEstimateGas && failedEstimationKey !== estimationKey) {
      return {
        fallbackNetworkFeeUsd: undefined,
        isEstimatingGas: true,
        isNetworkFeeUnknown: false,
        nativeUsdRate,
      };
    }

    if (
      !hasGasLimit ||
      !gasLimitBn ||
      nativeUsdRate === undefined ||
      nativeUsdRate === null ||
      !Number.isFinite(nativeUsdRate) ||
      nativeUsdRate <= 0
    ) {
      return {
        fallbackNetworkFeeUsd: undefined,
        isEstimatingGas: false,
        isNetworkFeeUnknown: true,
        nativeUsdRate,
      };
    }

    const feePerGasWei = getFeePerGasWei({
      gasFeeEstimates,
      transactionMeta,
    });

    if (!feePerGasWei?.isFinite() || feePerGasWei.lte(0)) {
      return {
        fallbackNetworkFeeUsd: undefined,
        isEstimatingGas: false,
        isNetworkFeeUnknown: true,
        nativeUsdRate,
      };
    }

    const layer1GasFeeWei = transactionMeta?.layer1GasFee
      ? new BigNumber(transactionMeta.layer1GasFee)
      : new BigNumber(0);
    const totalFeeWei = gasLimitBn
      .multipliedBy(feePerGasWei)
      .plus(layer1GasFeeWei.isFinite() ? layer1GasFeeWei : 0);

    return {
      fallbackNetworkFeeUsd: totalFeeWei
        .shiftedBy(-NATIVE_TOKEN_DECIMALS)
        .multipliedBy(nativeUsdRate),
      isEstimatingGas: false,
      isNetworkFeeUnknown: false,
      nativeUsdRate,
    };
  }, [
    estimationKey,
    failedEstimationKey,
    gasFeeEstimates,
    gasLimitBn,
    hasGasLimit,
    nativeUsdRate,
    needsFallback,
    shouldEstimateGas,
    transactionMeta,
  ]);
}
