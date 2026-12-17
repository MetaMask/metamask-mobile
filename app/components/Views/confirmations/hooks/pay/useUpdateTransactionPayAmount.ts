import { useCallback, useRef } from 'react';
import { useSelector } from 'react-redux';
import { BigNumber } from 'bignumber.js';
import { toHex } from '@metamask/controller-utils';
import {
  InitializationState,
  PERPS_ERROR_CODES,
  isPerpsErrorCode as isPerpsErrorCodeValue,
  type PerpsDepositDescriptor,
  type PerpsErrorCode,
} from '@metamask/perps-controller';
import {
  TransactionMeta,
  TransactionType,
  generateEIP7702BatchTransaction,
  hasTransactionType,
  updateEIP7702BatchData,
} from '@metamask/transaction-controller';
import { Hex } from '@metamask/utils';
import { isAddress } from 'viem';

import { PERPS_LIGHTER_WITHDRAW_TYPES } from '../../../../../util/transactions/perps';
import Engine from '../../../../../core/Engine';
import {
  selectPerpsExchangeAccountStatuses,
  selectPerpsInitializationState,
} from '../../../../UI/Perps/selectors/perpsController';
import { translatePerpsError } from '../../../../UI/Perps/utils/translatePerpsError';
import { LIGHTER_WITHDRAW_FEE } from '../../constants/perps';
import { useConfirmationContext } from '../../context/confirmation-context';
import { getTransactionPayAmountCalls } from '../../external/types/transaction-pay-amount';
import { UpdateTransactionPayAmountCall } from '../../types/transactions';
import { getPerpsBalanceProvider } from '../../utils/perps-balance-asset';
import {
  isLighterPerpsDeposit,
  toPerpsEvmCalls,
} from '../../utils/perps-lighter-transaction-type';
import {
  memoizedGetTokenStandardAndDetails,
  parseTokenDetailDecimals,
} from '../../utils/token';
import { getTokenTransferData } from '../../utils/transaction-pay';
import { useTokenDecimals } from '../tokens/useTokenDecimals';
import { useTransactionAccountOverride } from '../transactions/useTransactionAccountOverride';
import { useTransactionMetadataRequest } from '../transactions/useTransactionMetadataRequest';
import { useUpdateTokenAmount } from '../transactions/useUpdateTokenAmount';
import { useTransactionPayRequiredTokens } from './useTransactionPayData';
import { useTransactionPayToken } from './useTransactionPayToken';

const ZERO_AMOUNT_REGEX = /^0+(\.0+)?$/;

function getPerpsErrorCode(error: unknown): PerpsErrorCode | undefined {
  if (error instanceof Error && isPerpsErrorCodeValue(error.message)) {
    return error.message;
  }
  if (
    typeof error === 'object' &&
    error !== null &&
    'errorCode' in error &&
    isPerpsErrorCodeValue(error.errorCode)
  ) {
    return error.errorCode;
  }
  if (isPerpsErrorCodeValue(error)) {
    return error;
  }
  return undefined;
}

function clearStaleTransactionMetadata(meta: TransactionMeta): void {
  // Drop metadata derived from the previous amount so stale gas and
  // simulation results are not shown against the new calldata.
  meta.txParams.gas = undefined;
  meta.gasLimitNoBuffer = undefined;
  meta.gasUsed = undefined;
  meta.securityAlertResponse = undefined;
  meta.simulationData = undefined;
  meta.simulationFails = undefined;

  if (meta.revert) {
    delete meta.revert.gas;
    delete meta.revert.simulation;

    if (!meta.revert.receipt) {
      meta.revert = undefined;
    }
  }
}

export function useUpdateTransactionPayAmount() {
  const transactionMeta = useTransactionMetadataRequest();
  const { updateTokenAmount } = useUpdateTokenAmount();
  const requiredTokens = useTransactionPayRequiredTokens();
  const requiredAssetDecimals = useTokenDecimals(
    transactionMeta?.requiredAssets?.[0]?.address,
    transactionMeta?.chainId,
  );
  const accountOverride = useTransactionAccountOverride();
  const { payToken } = useTransactionPayToken();
  const exchangeAccountStatuses = useSelector(
    selectPerpsExchangeAccountStatuses,
  );
  const initializationState = useSelector(selectPerpsInitializationState);
  const { lighterDepositError, setLighterDepositError } =
    useConfirmationContext();
  const latestAmountRef = useRef<string | undefined>(undefined);

  const knownDecimals = requiredTokens?.[0]?.decimals ?? requiredAssetDecimals;
  const isPaidFromLighterBalance =
    getPerpsBalanceProvider(payToken?.assetId) === 'lighter';
  const lighterStatus = exchangeAccountStatuses.lighter;

  const updateTransactionPayAmount = useCallback(
    async (enteredAmountHuman: string): Promise<boolean> => {
      if (!transactionMeta) {
        return false;
      }

      if (isLighterPerpsDeposit(transactionMeta.type)) {
        if (initializationState !== InitializationState.Initialized) {
          throw new Error(
            translatePerpsError(PERPS_ERROR_CODES.CLIENT_NOT_INITIALIZED),
          );
        }

        const from = transactionMeta.txParams?.from;
        if (!from || !isAddress(from)) {
          throw new Error(
            translatePerpsError(PERPS_ERROR_CODES.INVALID_ADDRESS_FORMAT),
          );
        }

        const hasNestedCalls = Boolean(
          transactionMeta.nestedTransactions?.length,
        );
        const hasRequiredAssets = Boolean(
          transactionMeta.requiredAssets?.length,
        );
        const currentKind: PerpsDepositDescriptor['kind'] = hasNestedCalls
          ? 'accountCreation'
          : hasRequiredAssets
            ? 'existingAccount'
            : 'draft';

        const trimmedAmount = enteredAmountHuman.trim();
        const isZeroOrEmpty =
          trimmedAmount === '' || ZERO_AMOUNT_REGEX.test(trimmedAmount);

        if (isZeroOrEmpty) {
          if (
            currentKind === 'draft' &&
            lighterDepositError?.transactionId !== transactionMeta.id
          ) {
            return false;
          }

          const accountExists =
            currentKind === 'existingAccount' ||
            (currentKind === 'draft' &&
              Boolean(
                lighterStatus?.status === 'ready' && lighterStatus.registered,
              ));

          const draftDescriptor = Engine.controllerMessenger.call(
            'PerpsController:getDepositDescriptor',
            {
              accountAddress: from,
              accountExists,
              amountUsdc: '0',
              providerId: 'lighter',
            },
          );
          setLighterDepositError(undefined);
          commitLighterDepositDescriptor({
            descriptor: draftDescriptor,
            from,
            transactionId: transactionMeta.id,
          });
          return true;
        }

        if (currentKind === 'draft') {
          if (
            lighterStatus?.status !== 'ready' ||
            lighterStatus.accountAddress.toLowerCase() !== from.toLowerCase()
          ) {
            throw new Error(
              translatePerpsError(PERPS_ERROR_CODES.CLIENT_NOT_INITIALIZED),
            );
          }

          try {
            const descriptor = Engine.controllerMessenger.call(
              'PerpsController:getDepositDescriptor',
              {
                accountAddress: from,
                accountExists: lighterStatus.registered,
                amountUsdc: trimmedAmount,
                providerId: 'lighter',
              },
            );
            setLighterDepositError(undefined);
            commitLighterDepositDescriptor({
              descriptor,
              from,
              transactionId: transactionMeta.id,
            });
            return true;
          } catch (error: unknown) {
            const errorCode = getPerpsErrorCode(error);
            if (errorCode) {
              setLighterDepositError({
                errorCode,
                transactionId: transactionMeta.id,
              });
              throw new Error(translatePerpsError(errorCode));
            }
            throw error;
          }
        }

        const nestedCalls = toPerpsEvmCalls(transactionMeta.nestedTransactions);
        const result =
          nestedCalls &&
          Engine.controllerMessenger.call(
            'PerpsController:updateDepositAmount',
            {
              accountAddress: from,
              amountUsdc: trimmedAmount,
              descriptorKind: currentKind,
              nestedCalls,
              providerId: 'lighter',
            },
          );

        if (!result?.matched) {
          setLighterDepositError({
            errorCode: PERPS_ERROR_CODES.DEPOSIT_INVALID_CALLDATA,
            transactionId: transactionMeta.id,
          });
          throw new Error(
            translatePerpsError(PERPS_ERROR_CODES.DEPOSIT_INVALID_CALLDATA),
          );
        }

        if ('errorCode' in result) {
          setLighterDepositError({
            errorCode: result.errorCode,
            transactionId: transactionMeta.id,
          });
          throw new Error(translatePerpsError(result.errorCode));
        }

        setLighterDepositError(undefined);

        const isRequiredAssetChanged =
          !transactionMeta.requiredAssets?.length ||
          transactionMeta.requiredAssets[0].amount !== result.amount;

        if (!result.updates.length && !isRequiredAssetChanged) {
          return false;
        }

        commitPayAmountUpdate({
          calls: result.updates,
          requiredAssetAmount: result.amount,
          transactionId: transactionMeta.id,
        });
        return true;
      }

      const isLighterWithdraw = hasTransactionType(
        transactionMeta,
        PERPS_LIGHTER_WITHDRAW_TYPES,
      );

      // Lighter charges a flat fee when funds leave it, on a withdraw or a
      // Perps deposit paid from the Lighter balance, which Pay adds on top of
      // the transaction amount. Commit the amount net of that fee so the total
      // matches what the user entered. Only the committed amount is reduced,
      // the amount shown to the user is not.
      const isLighterOutflow =
        isLighterWithdraw ||
        (isPaidFromLighterBalance &&
          hasTransactionType(transactionMeta, [TransactionType.perpsDeposit]));

      const amountHuman = isLighterOutflow
        ? subtractLighterWithdrawFee(enteredAmountHuman)
        : enteredAmountHuman;

      if (isLighterWithdraw) {
        if (initializationState !== InitializationState.Initialized) {
          throw new Error(
            translatePerpsError(PERPS_ERROR_CODES.CLIENT_NOT_INITIALIZED),
          );
        }

        const tokenAddress =
          transactionMeta.requiredAssets?.[0]?.address ??
          getTokenTransferData(transactionMeta)?.to;
        if (!tokenAddress) {
          return false;
        }

        const { requiredAsset } = Engine.controllerMessenger.call(
          'PerpsController:getWithdrawRequiredAsset',
          {
            amountUsdc: amountHuman,
            providerId: 'lighter',
            tokenAddress,
          },
        );

        const currentAsset = transactionMeta.requiredAssets?.[0];
        const isRequiredAssetChanged =
          !currentAsset ||
          currentAsset.amount !== requiredAsset.amount ||
          currentAsset.assetId !== requiredAsset.assetId;

        if (!isRequiredAssetChanged) {
          return false;
        }

        Engine.context.TransactionController.updateTransactionMetadata({
          transactionId: transactionMeta.id,
          skipResimulate: true,
          callback: (meta) => {
            meta.requiredAssets = [
              requiredAsset,
              ...(meta.requiredAssets?.slice(1) ?? []),
            ];
            clearStaleTransactionMetadata(meta);
          },
        });
        return true;
      }

      latestAmountRef.current = amountHuman;

      const calls = await getTransactionPayAmountCalls(
        transactionMeta,
        amountHuman,
        accountOverride,
      );

      // A single-call transfer already lands in one transaction state update.
      if (!calls) {
        await updateTokenAmount(amountHuman);
        return true;
      }

      // A newer amount superseded this one while its calldata was being built.
      if (latestAmountRef.current !== amountHuman) {
        return false;
      }

      const decimals =
        knownDecimals ?? (await fetchRequiredAssetDecimals(transactionMeta));

      // A newer amount superseded this one while decimals were being resolved.
      if (latestAmountRef.current !== amountHuman) {
        return false;
      }

      const requiredAssetAmount = getRequiredAssetAmount(amountHuman, decimals);

      const isRequiredAssetChanged = Boolean(
        requiredAssetAmount &&
          transactionMeta.requiredAssets?.length &&
          transactionMeta.requiredAssets[0].amount !== requiredAssetAmount,
      );

      if (!calls.length && !isRequiredAssetChanged) {
        return false;
      }

      commitPayAmountUpdate({
        calls,
        requiredAssetAmount,
        transactionId: transactionMeta.id,
      });

      return true;
    },
    [
      accountOverride,
      initializationState,
      isPaidFromLighterBalance,
      knownDecimals,
      lighterDepositError?.transactionId,
      lighterStatus,
      setLighterDepositError,
      transactionMeta,
      updateTokenAmount,
    ],
  );

  return {
    updateTransactionPayAmount,
  };
}

/**
 * Fetches the primary required asset's decimals from contract details when
 * controller state has not populated them yet (for example while token
 * registration or fiat pricing is still pending).
 *
 * @param transactionMeta - Confirmation transaction metadata.
 * @returns Token decimals if known, otherwise `undefined`.
 */
async function fetchRequiredAssetDecimals(
  transactionMeta: TransactionMeta,
): Promise<number | undefined> {
  const requiredAssetAddress = transactionMeta.requiredAssets?.[0]?.address;
  if (!requiredAssetAddress || !transactionMeta.networkClientId) {
    return undefined;
  }

  const details = await memoizedGetTokenStandardAndDetails({
    networkClientId: transactionMeta.networkClientId,
    tokenAddress: requiredAssetAddress,
  });

  return 'decimals' in details
    ? parseTokenDetailDecimals(details.decimals)
    : undefined;
}

function commitLighterDepositDescriptor({
  descriptor,
  from,
  transactionId,
}: {
  descriptor: PerpsDepositDescriptor;
  from: Hex;
  transactionId: string;
}): void {
  Engine.context.TransactionController.updateTransactionMetadata({
    transactionId,
    skipResimulate: true,
    callback: (meta) => {
      if (descriptor.kind === 'accountCreation') {
        const nestedTransactions = [...descriptor.calls];
        const batch = generateEIP7702BatchTransaction(from, nestedTransactions);

        meta.isInternal = true;
        meta.nestedTransactions = nestedTransactions;
        meta.txParams.to = batch.to;
        meta.txParams.data = batch.data;
        meta.requiredAssets = descriptor.requiredAsset
          ? [descriptor.requiredAsset]
          : undefined;
      } else {
        meta.nestedTransactions = undefined;
        meta.txParams.to = from;
        meta.txParams.data = undefined;
        meta.requiredAssets = descriptor.requiredAsset
          ? [descriptor.requiredAsset]
          : undefined;
      }

      clearStaleTransactionMetadata(meta);
    },
  });
}

/**
 * Applies the new calldata and required asset amount in a single transaction
 * state update.
 *
 * Both have to land together. TransactionPayController requests a quote
 * whenever either changes, so a partially applied amount gets quoted against
 * the placeholder calldata and the relay rejects it as
 * "Reverted - Unknown Error".
 *
 * @param options - Options bag.
 * @param options.calls - Nested calls to re-encode into the batch.
 * @param options.requiredAssetAmount - Encoded amount for the first required asset.
 * @param options.transactionId - Confirmation being updated.
 */
function commitPayAmountUpdate({
  calls,
  requiredAssetAmount,
  transactionId,
}: {
  calls: UpdateTransactionPayAmountCall[];
  requiredAssetAmount: Hex | undefined;
  transactionId: string;
}): void {
  Engine.context.TransactionController.updateTransactionMetadata({
    transactionId,
    skipResimulate: true,
    callback: (meta) => {
      if (calls.length === 1) {
        // A single call is not a batch, so it needs no EIP-7702 wrapper and the
        // call data is the transaction data.
        const [{ transactionData }] = calls;

        meta.txParams.data = transactionData;

        if (meta.nestedTransactions?.length === 1) {
          meta.nestedTransactions = [
            { ...meta.nestedTransactions[0], data: transactionData },
          ];
        }
      } else if (calls.length) {
        const isFullBatchReplacement = calls.some((call) => Boolean(call.to));

        if (isFullBatchReplacement) {
          const nextNestedTransactions = calls.map(
            ({ to, transactionData: data, type, value }) => ({
              to,
              data,
              type,
              value,
            }),
          );
          const batchTx = generateEIP7702BatchTransaction(
            meta.txParams.from as Hex,
            nextNestedTransactions,
          );

          meta.nestedTransactions = nextNestedTransactions;
          meta.txParams.data = batchTx.data;
        } else {
          const { nestedTransactions, transactionData } =
            updateEIP7702BatchData({
              from: meta.txParams.from as Hex,
              transactions: meta.nestedTransactions ?? [],
              updates: calls.map(
                ({ nestedTransactionIndex, transactionData: data }) => ({
                  transactionIndex: nestedTransactionIndex,
                  transactionData: data,
                }),
              ),
            });

          meta.nestedTransactions = nestedTransactions;
          meta.txParams.data = transactionData;
        }
      }

      if (requiredAssetAmount && meta.requiredAssets?.length) {
        meta.requiredAssets = [
          { ...meta.requiredAssets[0], amount: requiredAssetAmount },
          ...meta.requiredAssets.slice(1),
        ];
      }

      clearStaleTransactionMetadata(meta);
    },
  });
}

function subtractLighterWithdrawFee(amountHuman: string): string {
  const amount = new BigNumber(amountHuman || '0').minus(LIGHTER_WITHDRAW_FEE);

  return amount.isFinite() && amount.isGreaterThan(0)
    ? amount.toString(10)
    : '0';
}

function getRequiredAssetAmount(
  amountHuman: string,
  decimals: number | undefined,
): Hex | undefined {
  if (decimals === undefined) {
    return undefined;
  }

  // ROUND_DOWN so Max / near-Max from an 18-decimal pay token never encodes
  // more than the source balance can fund (ROUND_UP was pushing past it).
  const amount = new BigNumber(amountHuman)
    .shiftedBy(decimals)
    .decimalPlaces(0, BigNumber.ROUND_DOWN);

  if (!amount.isFinite() || amount.isNegative()) {
    return undefined;
  }

  return toHex(amount.toFixed(0)) as Hex;
}
