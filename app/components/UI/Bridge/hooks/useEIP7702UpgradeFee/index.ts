import { useCallback, useEffect, useMemo, useState } from 'react';
import type { NetworkConfiguration } from '@metamask/network-controller';
import {
  GasFeeEstimateLevel,
  GasFeeEstimateType,
  type GasFeeEstimates,
} from '@metamask/transaction-controller';
import { isStrictHexString, type Hex } from '@metamask/byte-utils';
import { useSelector } from 'react-redux';

import Engine from '../../../../../core/Engine';
import { selectSourceToken } from '../../../../../core/redux/slices/bridge';
import type { RootState } from '../../../../../reducers';
import { selectSourceWalletAddress } from '../../../../../selectors/bridge';
import { selectConversionRateByChainId } from '../../../../../selectors/currencyRateController';
import {
  checkNetworkAndAccountSupports1559,
  selectEvmNetworkConfigurationsByChainId,
} from '../../../../../selectors/networkController';
import { selectShowFiatInTestnets } from '../../../../../selectors/settings';
import { hexToDecimal } from '../../../../../util/conversions';
import Logger from '../../../../../util/Logger';
import { isTestNet } from '../../../../../util/networks';
import useFiatFormatter from '../../../../UI/SimulationDetails/FiatDisplay/useFiatFormatter';
import {
  calculateGasEstimate,
  getFeesFromHex,
} from '../../../../Views/confirmations/utils/gas';
import {
  createEIP7702UpgradeTransactionParams,
  getEIP7702AccountUpgradeStatus,
} from '../../utils/eip7702AccountUpgrade';

interface FeeCalculationInputs {
  estimatedBaseFee: string | undefined;
  feePerGas: string;
  gas: string;
  gasPrice: string;
  layer1GasFee?: string;
  priorityFeePerGas: string;
  shouldUseEIP1559FeeLogic: boolean;
}

/**
 * `checking` means it is not yet known whether the account needs an upgrade at
 * all, so there is no fee to show yet. `loading` means an upgrade is needed and
 * its fee is still being estimated.
 */
type FeeState<ReadyState extends object> =
  | { status: 'checking' | 'loading' | 'not-required' | 'error' }
  | ({ status: 'ready' } & ReadyState);

type FeeEstimateState = FeeState<{ inputs: FeeCalculationInputs }>;

export type EIP7702UpgradeFee = FeeState<{
  displayFee: string;
  preciseNativeFeeInHex: Hex;
}> & {
  /**
   * Runs the whole estimate again. Estimation depends on several RPC calls, so
   * an `error` status is often transient and worth retrying.
   */
  retry: () => void;
};

function getNetworkClientId(
  networkConfiguration: NetworkConfiguration | undefined,
): string | undefined {
  const defaultRpcEndpoint =
    networkConfiguration?.rpcEndpoints[
      networkConfiguration.defaultRpcEndpointIndex
    ];

  return (defaultRpcEndpoint as { networkClientId?: string } | undefined)
    ?.networkClientId;
}

function getEstimatedBaseFee(
  gasFeeEstimates: Awaited<
    ReturnType<typeof Engine.context.GasFeeController.fetchGasFeeEstimates>
  >['gasFeeEstimates'],
): string | undefined {
  return 'estimatedBaseFee' in gasFeeEstimates
    ? gasFeeEstimates.estimatedBaseFee
    : undefined;
}

function getGasValues(
  gasFeeEstimates: GasFeeEstimates,
  shouldUseEIP1559FeeLogic: boolean,
): Pick<FeeCalculationInputs, 'feePerGas' | 'gasPrice' | 'priorityFeePerGas'> {
  if (gasFeeEstimates.type === GasFeeEstimateType.FeeMarket) {
    const mediumEstimate = gasFeeEstimates[GasFeeEstimateLevel.Medium];

    return {
      feePerGas: hexToDecimal(mediumEstimate.maxFeePerGas).toString(),
      gasPrice: mediumEstimate.maxFeePerGas,
      priorityFeePerGas: hexToDecimal(
        mediumEstimate.maxPriorityFeePerGas,
      ).toString(),
    };
  }

  const gasPrice =
    gasFeeEstimates.type === GasFeeEstimateType.Legacy
      ? gasFeeEstimates[GasFeeEstimateLevel.Medium]
      : gasFeeEstimates.gasPrice;
  const gasPriceDecimal = hexToDecimal(gasPrice).toString();

  return {
    feePerGas: gasPriceDecimal,
    gasPrice,
    priorityFeePerGas: shouldUseEIP1559FeeLogic ? gasPriceDecimal : '0',
  };
}

export function useEIP7702UpgradeFee(): EIP7702UpgradeFee {
  const address = useSelector(selectSourceWalletAddress);
  const sourceToken = useSelector(selectSourceToken);
  const networkConfigurations = useSelector(
    selectEvmNetworkConfigurationsByChainId,
  );
  const showFiatOnTestnets = useSelector(selectShowFiatInTestnets);
  const sourceChainId = sourceToken?.chainId;
  const networkConfiguration = isStrictHexString(sourceChainId)
    ? networkConfigurations[sourceChainId]
    : undefined;
  const networkClientId = getNetworkClientId(networkConfiguration);
  const shouldUseEIP1559FeeLogic = useSelector((state: RootState) =>
    checkNetworkAndAccountSupports1559(state, networkClientId ?? ''),
  );
  const nativeConversionRate = useSelector((state: RootState) =>
    isStrictHexString(sourceChainId)
      ? selectConversionRateByChainId(state, sourceChainId, true)
      : undefined,
  );
  const fiatFormatter = useFiatFormatter();
  const [feeEstimateState, setFeeEstimateState] = useState<FeeEstimateState>({
    status: 'checking',
  });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(async () => {
    setFeeEstimateState({ status: 'checking' });
    // Add small delay to prevent UI flash. Fee calculation happen
    // almost instantly and we want to keep the loading state for a bit.
    await new Promise((resolve) => setTimeout(resolve, 125));
    setAttempt((current) => current + 1);
  }, []);

  useEffect(() => {
    let isActive = true;

    setFeeEstimateState({ status: 'checking' });

    async function estimateUpgradeFee() {
      try {
        const upgradeStatus = await getEIP7702AccountUpgradeStatus(
          address,
          networkConfiguration,
        );
        if (!isActive) return;

        if (!upgradeStatus.isUpgradeRequired) {
          setFeeEstimateState({ status: 'not-required' });
          return;
        }

        if (!networkClientId || !networkConfiguration) {
          throw new Error(
            'Network configuration is required for fee estimation',
          );
        }

        setFeeEstimateState({ status: 'loading' });

        const transactionParams = createEIP7702UpgradeTransactionParams(
          upgradeStatus.address,
          upgradeStatus.upgradeContractAddress,
        );
        const [gasEstimate, gasFeeEstimate, gasFeeControllerEstimate] =
          await Promise.all([
            Engine.context.TransactionController.estimateGas(
              transactionParams,
              networkClientId,
            ),
            Engine.context.TransactionController.estimateGasFee({
              transactionParams,
              chainId: networkConfiguration.chainId,
              networkClientId,
            }),
            Engine.context.GasFeeController.fetchGasFeeEstimates({
              networkClientId,
            }),
          ]);
        if (!isActive) return;

        const layer1GasFee =
          await Engine.context.TransactionController.getLayer1GasFee({
            transactionParams: {
              ...transactionParams,
              gas: gasEstimate.gas,
            },
            chainId: networkConfiguration.chainId,
            networkClientId,
          });
        const gasValues = getGasValues(
          gasFeeEstimate.estimates,
          shouldUseEIP1559FeeLogic,
        );

        if (isActive) {
          setFeeEstimateState({
            status: 'ready',
            inputs: {
              ...gasValues,
              estimatedBaseFee: getEstimatedBaseFee(
                gasFeeControllerEstimate.gasFeeEstimates,
              ),
              gas: gasEstimate.gas,
              layer1GasFee,
              shouldUseEIP1559FeeLogic,
            },
          });
        }
      } catch (error) {
        Logger.error(
          error as Error,
          'Failed to estimate the EIP-7702 account upgrade fee',
        );
        if (isActive) setFeeEstimateState({ status: 'error' });
      }
    }

    estimateUpgradeFee();

    return () => {
      isActive = false;
    };
  }, [
    address,
    attempt,
    networkClientId,
    networkConfiguration,
    shouldUseEIP1559FeeLogic,
  ]);

  return useMemo((): EIP7702UpgradeFee => {
    if (feeEstimateState.status !== 'ready') {
      return { status: feeEstimateState.status, retry };
    }

    const shouldHideFiat =
      (isStrictHexString(sourceChainId) &&
        isTestNet(sourceChainId) &&
        !showFiatOnTestnets) ||
      nativeConversionRate === null ||
      nativeConversionRate === undefined;
    const fees = calculateGasEstimate({
      ...feeEstimateState.inputs,
      getFeesFromHexFn: (hexFee) =>
        getFeesFromHex({
          hexFee,
          nativeConversionRate,
          nativeCurrency: networkConfiguration?.nativeCurrency,
          fiatFormatter,
          shouldHideFiat,
        }),
    });
    if (!isStrictHexString(fees.preciseNativeFeeInHex)) {
      return { status: 'error', retry };
    }

    return {
      status: 'ready',
      displayFee: fees.currentCurrencyFee ?? fees.nativeCurrencyFee ?? '--',
      preciseNativeFeeInHex: fees.preciseNativeFeeInHex,
      retry,
    };
  }, [
    feeEstimateState,
    fiatFormatter,
    nativeConversionRate,
    networkConfiguration?.nativeCurrency,
    retry,
    showFiatOnTestnets,
    sourceChainId,
  ]);
}
