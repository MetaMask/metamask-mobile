import { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import { ORIGIN_METAMASK, toHex } from '@metamask/controller-utils';
import { TransactionType } from '@metamask/transaction-controller';
import { v4 as uuidv4 } from 'uuid';
import Engine from '../../../../core/Engine';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { DevLogger } from '../../../../core/SDKConnect/utils/DevLogger';
import { selectEvmAddress } from '../../../../selectors/accountsController';
import { isUserRejectedError } from '../../../../util/errorHandling/isUserRejectedError';
import { ensureError } from '../../../../util/errorUtils';
import Logger from '../../../../util/Logger';
import {
  ConfirmationLaunchSource,
  ConfirmationLoader,
} from '../../../Views/confirmations/components/confirm/confirm-component';
import { useConfirmNavigation } from '../../../Views/confirmations/hooks/useConfirmNavigation';
import {
  BASE_DEPOSIT_NETWORK,
  getPredictDepositTestAddress,
} from '../config/depositEnvironment';
import type { PredictAmount, PredictHex } from '../types';
import { decodeUsdcTransfer, encodeUsdcTransfer } from './deposit/usdcTransfer';

const findBaseNetworkClientId = (): string | undefined => {
  try {
    return (
      Engine.context.NetworkController.findNetworkClientIdByChainId(
        toHex(BASE_DEPOSIT_NETWORK.chainId),
      ) || undefined
    );
  } catch {
    return undefined;
  }
};

export interface UsePredictNextExactOutputPocDepositOptions {
  /** Optional parent navigator route (e.g. `Routes.PREDICT.ROOT`) when launched outside PredictNextStack. */
  stack?: string;
}

/**
 * Dev-only POC launcher (`PRED-1621`) when `MM_PREDICT_DEPOSIT_TEST_ADDRESS`
 * is configured. Opens the single-screen `CustomAmountInfo` confirmation
 * directly over PredictNext with a zero-amount Base mainnet USDC transfer
 * opted into `isTrueExactOutput = true`.
 */
export const usePredictNextExactOutputPocDeposit = ({
  stack,
}: UsePredictNextExactOutputPocDepositOptions = {}) => {
  const { navigateToConfirmation } = useConfirmNavigation();
  const navigation = useNavigation<AppNavigationProp>();
  const fundingWallet = useSelector(selectEvmAddress) as PredictHex | undefined;

  const launchExactOutputPocDeposit = useCallback((): boolean => {
    const testAddress = getPredictDepositTestAddress();
    if (!testAddress) {
      return false;
    }

    if (!fundingWallet) {
      Logger.error(
        new Error(
          'No EVM funding wallet available for PredictNext POC deposit',
        ),
        'PredictNext: exact-output POC deposit missing funding wallet',
      );
      return true;
    }

    const networkClientId = findBaseNetworkClientId();
    if (!networkClientId) {
      Logger.error(
        new Error(
          'Base mainnet network client is not available in this wallet',
        ),
        'PredictNext: exact-output POC deposit missing Base network client',
      );
      return true;
    }

    navigateToConfirmation({
      loader: ConfirmationLoader.CustomAmount,
      launchedFrom: ConfirmationLaunchSource.PredictNextDeposit,
      ...(stack ? { stack } : {}),
    });

    const data = encodeUsdcTransfer(testAddress, '0' as PredictAmount);
    const requestId = `predict-next-deposit-poc:${uuidv4()}`;

    void (async () => {
      let transactionMeta: Awaited<
        ReturnType<typeof Engine.context.TransactionController.addTransaction>
      >['transactionMeta'];
      let resultPromise: Promise<string>;

      try {
        const added = await Engine.context.TransactionController.addTransaction(
          {
            from: fundingWallet,
            to: BASE_DEPOSIT_NETWORK.usdc.address,
            data,
            value: '0x0',
          },
          {
            networkClientId,
            origin: ORIGIN_METAMASK,
            isInternal: true,
            type: TransactionType.tokenMethodTransfer,
            requestId,
          },
        );
        transactionMeta = added.transactionMeta;
        resultPromise = added.result;
      } catch (error) {
        Logger.error(
          ensureError(error, 'PredictNext.deposit.poc'),
          'PredictNext: exact-output POC addTransaction failed',
        );
        navigation.goBack();
        return;
      }

      try {
        Engine.context.TransactionPayController.setTransactionConfig(
          transactionMeta.id,
          (config) => {
            config.isTrueExactOutput = true;
          },
        );

        const txHash = await resultPromise;
        const submitted =
          Engine.context.TransactionController.state.transactions.find(
            (tx) => tx.id === transactionMeta.id,
          ) ?? transactionMeta;
        const decoded = decodeUsdcTransfer(submitted.txParams?.data);
        DevLogger.log(
          'PredictNext: exact-output POC Base mainnet deposit submitted',
          {
            txHash,
            chainId: BASE_DEPOSIT_NETWORK.chainId,
            depositAddress: decoded?.recipient ?? testAddress,
            baseUnits: decoded?.baseUnits.toString(),
          },
        );
      } catch (error) {
        if (!isUserRejectedError(error, '')) {
          Logger.error(
            ensureError(error, 'PredictNext.deposit.poc'),
            'PredictNext: exact-output POC deposit failed',
          );
        }
      }
    })();

    return true;
  }, [fundingWallet, navigateToConfirmation, navigation, stack]);

  return { launchExactOutputPocDeposit };
};
