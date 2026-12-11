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
import { useTransactionPayRequiredTokens } from './useTransactionPayData';
import Logger from '../../../../../util/Logger';

/** Payment token selection, identified by its `AssetsController` asset ID. */
export interface PayTokenSelection {
  assetId: CaipAssetType;
}

/**
 * Makes a Money Account deposit non-atomic for a non-EVM source, or restores
 * its atomic hint when switching back to an EVM token.
 *
 * Core cannot embed the vault calls in a quote from a non-EVM source. A
 * non-atomic request leaves them out of the quote, funds the deposit account
 * and runs them as a second leg once the funds settle. It must be set before
 * the non-EVM token is selected so the first quote is non-atomic. An armed Max
 * deposit keeps its own atomic hint (see `useMoneyAccountDepositAtomic`).
 *
 * @param transactionId - ID of the Money Account deposit.
 * @param isNonEvmSource - Whether the newly selected payment token is non-EVM.
 */
function setMoneyAccountDepositNonEvmSource(
  transactionId: string,
  isNonEvmSource: boolean,
): void {
  Engine.context.TransactionPayController.setTransactionConfig(
    transactionId,
    (config) => {
      if (isNonEvmSource || !config.isMaxAmount) {
        config.atomic = isNonEvmSource ? false : undefined;
      }
    },
  );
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

  const isNative =
    payTokenAsset &&
    payTokenAsset.address === getNativeTokenAddress(payTokenAsset.chainId);

  const isMoneyAccountDeposit = hasTransactionType(transactionMeta, [
    TransactionType.moneyAccountDeposit,
  ]);

  // The current token is non-EVM when it is selected but has no EVM chain.
  const isNonEvmPayTokenSelected = Boolean(payToken) && !payTokenAsset;

  const setPayToken = useCallback(
    ({ assetId }: PayTokenSelection) => {
      // A Perps balance has no gas or EVM token to sync.
      if (getPerpsBalanceProvider(assetId)) {
        try {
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

      // Every other payment token is an EVM token or a Snap (non-EVM) source.
      const newPayToken = decodeEvmAssetId(assetId);
      const isNonEvmSource = !newPayToken;

      // Switching to or from a non-EVM source on a Money Account deposit
      // reconfigures its vault second leg.
      if (
        isMoneyAccountDeposit &&
        (isNonEvmSource || isNonEvmPayTokenSelected)
      ) {
        setMoneyAccountDepositNonEvmSource(transactionId, isNonEvmSource);
      }

      // Gas fee estimates and the predict gas fee token only apply to EVM
      // sources. Core resolves a non-EVM source from the account in the
      // transaction account group that supports its chain.
      if (newPayToken) {
        const networkClientId =
          Engine.context.NetworkController.findNetworkClientIdByChainId(
            newPayToken.chainId,
          );

        Engine.context.GasFeeController.fetchGasFeeEstimates({
          networkClientId,
        }).catch(noop);
      }

      try {
        Engine.context.TransactionPayController.updatePaymentToken({
          transactionId: transactionId as string,
          assetId,
        });

        if (newPayToken) {
          syncMoneyAccountWithdrawTransfer(transactionMeta, newPayToken);
        }
      } catch (error) {
        Logger.error(error as Error, 'Error updating payment token');
      }

      // perps deposits only use relay, so doesn't need gasFeeToken update
      const isPredictDepositTransaction = hasTransactionType(transactionMeta, [
        TransactionType.predictDeposit,
        TransactionType.predictDepositAndOrder,
      ]);

      if (newPayToken && isPredictDepositTransaction && transactionMeta) {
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
      isMoneyAccountDeposit,
      isNonEvmPayTokenSelected,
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
