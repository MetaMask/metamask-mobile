import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTransactionMetadataRequest } from './useTransactionMetadataRequest';
import { useDispatch, useSelector } from 'react-redux';
import { selectSingleTokenByAddressAndChainId } from '../../../../../selectors/tokensController';
import { RootState } from '../../../../../reducers';
import { Hex } from '@metamask/utils';
import {
  calcTokenValue,
  generateTransferData,
} from '../../../../../util/transactions';
import {
  updateAtomicBatchData,
  updateEditableParams,
} from '../../../../../util/transaction-controller';
import { BigNumber } from 'bignumber.js';
import { parseStandardTokenTransactionData } from '../../utils/transaction';
import { getTokenTransferData } from '../../utils/transaction-pay';
import { useConfirmationContext } from '../../context/confirmation-context';
import { useTransactionPayIsMaxAmount } from '../pay/useTransactionPayData';
import Logger from '../../../../../util/Logger';
import { dotAndCommaDecimalFormatter } from '../../../../../util/number/bigint';

export function useUpdateTokenAmount() {
  const dispatch = useDispatch();
  const { setIsTransactionDataUpdating } = useConfirmationContext();
  const transactionMeta = useTransactionMetadataRequest();
  const isMaxAmount = useTransactionPayIsMaxAmount();
  const { chainId } = transactionMeta ?? {};
  const transactionId = transactionMeta?.id ?? '';
  const [previousAmountRaw, setPreviousAmountRaw] = useState<string>();

  const {
    data,
    to,
    index: nestedCallIndex,
  } = (transactionMeta && getTokenTransferData(transactionMeta)) ?? {};

  const { decimals } =
    useSelector((state: RootState) => {
      if (!to) return { decimals: undefined };
      return selectSingleTokenByAddressAndChainId(
        state,
        to as Hex,
        chainId as Hex,
      );
    }) ?? {};

  const amountRaw = useMemo(() => {
    const transactionData = parseStandardTokenTransactionData(data);
    return new BigNumber(transactionData?.args?._value.toString()).toString(10);
  }, [data]);

  const isUpdating =
    Boolean(previousAmountRaw) && amountRaw === previousAmountRaw;

  useEffect(() => {
    setIsTransactionDataUpdating(isUpdating);

    if (!isUpdating) {
      setPreviousAmountRaw(undefined);
    }
  }, [dispatch, isUpdating, transactionId, setIsTransactionDataUpdating]);

  const updateTokenAmount = useCallback(
    (amountHuman: string) => {
      // ROUND_DOWN on Max so direct same-token transfers never overshoot
      // balanceRaw; keep ROUND_UP for non-Max so exact-output orders stay funded.
      const newAmountRaw = calcTokenValue(
        dotAndCommaDecimalFormatter(amountHuman),
        decimals ?? 18,
      ).decimalPlaces(
        0,
        isMaxAmount ? BigNumber.ROUND_DOWN : BigNumber.ROUND_UP,
      );

      if (newAmountRaw.isEqualTo(amountRaw)) {
        return;
      }

      const transactionData = parseStandardTokenTransactionData(data);
      const recipient = transactionData?.args?._to;

      const newData = generateTransferData('transfer', {
        toAddress: recipient,
        amount: newAmountRaw.toString(16),
      }) as Hex;

      setPreviousAmountRaw(amountRaw);

      if (nestedCallIndex !== undefined) {
        return updateAtomicBatchData({
          transactionId,
          transactionIndex: nestedCallIndex,
          transactionData: newData,
        }).catch((error) => {
          setPreviousAmountRaw(undefined);
          Logger.error(
            error,
            'Failed to update token amount in nested transaction',
          );
          throw error;
        });
      }

      updateEditableParams(transactionId as string, {
        data: newData,
        updateType: false,
      });
    },
    [amountRaw, data, decimals, isMaxAmount, nestedCallIndex, transactionId],
  );

  return {
    updateTokenAmount,
  };
}
