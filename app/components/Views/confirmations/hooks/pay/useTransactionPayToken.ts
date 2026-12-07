import { getNativeTokenAddress } from '@metamask/assets-controllers';
import {
  TransactionMeta,
  TransactionType,
  hasTransactionType,
} from '@metamask/transaction-controller';
import type { TransactionPaymentToken } from '@metamask/transaction-pay-controller';
import type { CaipAssetType } from '@metamask/utils';
import { noop } from 'lodash';
import { useCallback, useMemo } from 'react';
import { useSelector } from 'react-redux';
import Engine from '../../../../../core/Engine';
import EngineService from '../../../../../core/EngineService';
import { RootState } from '../../../../../reducers';
import { selectTransactionPaymentTokenByTransactionId } from '../../../../../selectors/transactionPayController';
import { updateTransaction } from '../../../../../util/transaction-controller';
import { decodeEvmAssetId } from '../../../../../util/transactions/payment-token';
import { syncMoneyAccountWithdrawTransfer } from '../../../../UI/Money/utils/moneyAccountTransactions';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { getPerpsBalanceProvider } from '../../utils/perps-balance-asset';
import { isTransactionPayWithdraw } from '../../utils/transaction';
import {
  useTransactionPayIsMaxAmount,
  useTransactionPayIsPostQuote,
  useTransactionPayRequiredTokens,
} from './useTransactionPayData';
import Logger from '../../../../../util/Logger';

/** Payment token selection, identified by its `AssetsController` asset ID. */
export interface PayTokenSelection {
  assetId: CaipAssetType;
}

export function useTransactionPayToken(): {
  isNative?: boolean;
  payToken: TransactionPaymentToken | undefined;
  setPayToken: (selection: PayTokenSelection) => void;
} {
  const transactionMeta = useTransactionMetadataRequest();
  const { id: transactionId } = transactionMeta || { id: '' };

  const payToken = useSelector((state: RootState) =>
    selectTransactionPaymentTokenByTransactionId(state, transactionId),
  );

  const payTokenAsset = useMemo(
    () => payToken && decodeEvmAssetId(payToken.assetId),
    [payToken],
  );

  const requiredTokens = useTransactionPayRequiredTokens();
  const primaryRequiredToken = (requiredTokens ?? []).find(
    (token) => !token.skipIfBalance,
  );
  const isMaxAmount = useTransactionPayIsMaxAmount();
  const isPostQuote = useTransactionPayIsPostQuote();
  const isWithdraw = isTransactionPayWithdraw(transactionMeta);
  const isMoneyAccountDeposit = hasTransactionType(transactionMeta, [
    TransactionType.moneyAccountDeposit,
  ]);

  const isNative =
    payTokenAsset &&
    payTokenAsset.address === getNativeTokenAddress(payTokenAsset.chainId);

  const setPayToken = useCallback(
    ({ assetId }: PayTokenSelection) => {
      const isDifferentAsset =
        Boolean(payToken?.assetId) &&
        payToken?.assetId.toLowerCase() !== assetId.toLowerCase();

      const clearStaleMax = (): void => {
        if (
          isDifferentAsset &&
          isMaxAmount &&
          !isWithdraw &&
          !isPostQuote &&
          !isMoneyAccountDeposit
        ) {
          Engine.context.TransactionPayController.setTransactionConfig(
            transactionId,
            (config) => {
              config.isMaxAmount = false;
            },
          );
        }
      };

      // A Perps balance has no gas or EVM token to sync.
      if (getPerpsBalanceProvider(assetId)) {
        try {
          clearStaleMax();
          Engine.context.TransactionPayController.updatePaymentToken({
            transactionId,
            assetId,
          });
        } catch (error) {
          Logger.error(error as Error, 'Error updating payment token');
        }

        EngineService.flushState();
        return;
      }

      // Every other payment token is an EVM token.
      const newPayToken = decodeEvmAssetId(assetId);

      if (!newPayToken) {
        throw new Error(`Unsupported payment token: ${assetId}`);
      }

      const { GasFeeController, NetworkController, TransactionPayController } =
        Engine.context;

      const networkClientId = NetworkController.findNetworkClientIdByChainId(
        newPayToken.chainId,
      );

      GasFeeController.fetchGasFeeEstimates({
        networkClientId,
      }).catch(noop);

      try {
        clearStaleMax();
        TransactionPayController.updatePaymentToken({
          transactionId: transactionId as string,
          assetId,
        });

        syncMoneyAccountWithdrawTransfer(transactionMeta, newPayToken);
      } catch (error) {
        Logger.error(error as Error, 'Error updating payment token');
      }

      // perps deposits only use relay, so doesn't need gasFeeToken update
      const isPredictDepositTransaction = hasTransactionType(transactionMeta, [
        TransactionType.predictDeposit,
        TransactionType.predictDepositAndOrder,
      ]);

      if (isPredictDepositTransaction && transactionMeta) {
        const isNewPayTokenRequiredToken =
          newPayToken.chainId === primaryRequiredToken?.chainId &&
          newPayToken.address.toLowerCase() ===
            primaryRequiredToken?.address.toLowerCase();

        const updatedTx: TransactionMeta = {
          ...transactionMeta,
          selectedGasFeeToken: isNewPayTokenRequiredToken
            ? newPayToken.address
            : undefined,
          isGasFeeTokenIgnoredIfBalance: isNewPayTokenRequiredToken
            ? true
            : undefined,
        };

        updateTransaction(updatedTx, transactionMeta.id);
      }

      EngineService.flushState();
    },
    [
      isMaxAmount,
      isMoneyAccountDeposit,
      isPostQuote,
      isWithdraw,
      payToken?.assetId,
      primaryRequiredToken?.address,
      primaryRequiredToken?.chainId,
      transactionId,
      transactionMeta,
    ],
  );

  return {
    isNative,
    payToken,
    setPayToken,
  };
}
