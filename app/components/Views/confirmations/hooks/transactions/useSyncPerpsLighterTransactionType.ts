import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { useSelector } from 'react-redux';
import { toHex } from '@metamask/controller-utils';
import {
  InitializationState,
  PERPS_ERROR_CODES,
  type PerpsDepositDescriptor,
} from '@metamask/perps-controller';
import { providerErrors } from '@metamask/rpc-errors';
import {
  TransactionMeta,
  TransactionParams,
  TransactionType,
  CHAIN_IDS,
  generateEIP7702BatchTransaction,
  updateEIP7702BatchData,
} from '@metamask/transaction-controller';
import { Hex, isAddress } from 'viem';
import { BigNumber } from 'bignumber.js';

import Engine from '../../../../../core/Engine';
import { selectSelectedInternalAccountAddress } from '../../../../../selectors/accountsController';
import { ensureError } from '../../../../../util/errorUtils';
import Logger from '../../../../../util/Logger';
import {
  addTransaction,
  addTransactionBatch,
} from '../../../../../util/transaction-controller';
import { generateTransferData } from '../../../../../util/transactions';
import { PERPS_WITHDRAW_TYPES } from '../../../../../util/transactions/perps';
import { MAINNET_USDC } from '../../constants/perps';
import {
  selectPerpsExchangeAccountStatuses,
  selectPerpsInitializationState,
} from '../../../../UI/Perps/selectors/perpsController';
import { isPerpsErrorCode } from '../../../../UI/Perps/utils/translatePerpsError';
import type { PerpsReceiveDestination } from '../../components/rows/perps-receive-to-row';
import type { PerpsWithdrawSource } from '../../components/rows/perps-withdraw-from-row';
import { useConfirmationContext } from '../../context/confirmation-context';
import { useTransactionPayPrimaryRequiredToken } from '../pay/useTransactionPayData';
import {
  getPerpsWithdrawType,
  isLighterPerpsDeposit,
  perpsTransactionTypeForSelection,
} from '../../utils/perps-lighter-transaction-type';
import { parseStandardTokenTransactionData } from '../../utils/transaction';
import { getTokenTransferData } from '../../utils/transaction-pay';
import { useTransactionMetadataRequest } from './useTransactionMetadataRequest';

const LOOKUP_ERROR = 'Failed to look up the Lighter account';
const RECREATE_ERROR = 'Failed to recreate the Perps transaction';

interface PerpsTransactionOptions {
  isInternal?: boolean;
  nestedTransactions?: TransactionMeta['nestedTransactions'];
  networkClientId: string;
  origin?: string;
  requireApproval: true;
  requiredAssets?: TransactionMeta['requiredAssets'];
  skipInitialGasEstimate?: boolean;
  type: TransactionType;
}

interface PerpsTransactionRequest {
  options: PerpsTransactionOptions;
  params: TransactionParams;
}

interface HyperliquidConfirmationSnapshot {
  nestedTransactions: TransactionMeta['nestedTransactions'];
  networkClientId: string;
  origin: string | undefined;
  requiredAssets: TransactionMeta['requiredAssets'];
  txParams: TransactionMeta['txParams'];
}

function hasAddressMismatch(
  from: string,
  selectedAddress: string | undefined,
): boolean {
  return Boolean(
    selectedAddress && from.toLowerCase() !== selectedAddress.toLowerCase(),
  );
}

function releaseAppliedKey(
  appliedKeyRef: RefObject<string | undefined>,
  requestKey: string,
): void {
  if (appliedKeyRef.current === requestKey) {
    appliedKeyRef.current = undefined;
  }
}

function snapshotHyperliquidConfirmation(
  meta: TransactionMeta,
): HyperliquidConfirmationSnapshot {
  return {
    nestedTransactions: meta.nestedTransactions?.map((nested) => ({
      ...nested,
    })),
    networkClientId: meta.networkClientId,
    origin: meta.origin,
    requiredAssets: meta.requiredAssets?.map((asset) => ({ ...asset })),
    txParams: { ...meta.txParams },
  };
}

function formatUsdcBaseUnits(rawAmount: bigint): string {
  return new BigNumber(rawAmount.toString())
    .shiftedBy(-MAINNET_USDC.decimals)
    .toFixed();
}

function buildLighterDepositRequestFromDescriptor({
  descriptor,
  from,
  mainnetNetworkClientId,
  origin,
  type,
}: {
  descriptor: PerpsDepositDescriptor;
  from: Hex;
  mainnetNetworkClientId: string;
  origin: string | undefined;
  type: TransactionType;
}): PerpsTransactionRequest {
  const requiredAssets = descriptor.requiredAsset
    ? [descriptor.requiredAsset]
    : undefined;

  if (descriptor.kind === 'accountCreation') {
    const nestedTransactions = [...descriptor.calls];
    const batch = generateEIP7702BatchTransaction(from, nestedTransactions);

    return {
      options: {
        isInternal: true,
        nestedTransactions,
        networkClientId: mainnetNetworkClientId,
        origin,
        requireApproval: true,
        requiredAssets,
        skipInitialGasEstimate: true,
        type,
      },
      params: { data: batch.data, from, to: batch.to, value: '0x0' },
    };
  }

  return {
    options: {
      networkClientId: mainnetNetworkClientId,
      origin,
      requireApproval: true,
      requiredAssets,
      skipInitialGasEstimate: true,
      type,
    },
    params: { from, to: from, value: '0x0' },
  };
}

function buildHyperliquidRestoreRequest({
  amount,
  snapshot,
  type,
}: {
  amount: bigint;
  snapshot: HyperliquidConfirmationSnapshot;
  type: TransactionType;
}): PerpsTransactionRequest {
  const txParams = { ...snapshot.txParams };
  let nestedTransactions = snapshot.nestedTransactions?.map((nested) => ({
    ...nested,
  }));

  const transfer = getTokenTransferData({
    nestedTransactions,
    txParams,
  } as TransactionMeta);
  const recipient = parseStandardTokenTransactionData(transfer?.data)?.args
    ?._to;

  if (transfer && recipient) {
    const data = generateTransferData('transfer', {
      amount: amount.toString(16),
      toAddress: recipient,
    }) as Hex;

    if (transfer.index === undefined) {
      txParams.data = data;
      if (nestedTransactions?.length === 1) {
        nestedTransactions = [{ ...nestedTransactions[0], data }];
      }
    } else {
      const batch = updateEIP7702BatchData({
        from: txParams.from as Hex,
        transactions: nestedTransactions ?? [],
        updates: [{ transactionData: data, transactionIndex: transfer.index }],
      });
      nestedTransactions = batch.nestedTransactions;
      txParams.data = batch.transactionData;
    }
  }

  const [firstAsset, ...otherAssets] = snapshot.requiredAssets ?? [];

  return {
    options: {
      nestedTransactions,
      networkClientId: snapshot.networkClientId,
      origin: snapshot.origin,
      requireApproval: true,
      requiredAssets: firstAsset
        ? [{ ...firstAsset, amount: toHex(amount) }, ...otherAssets]
        : undefined,
      skipInitialGasEstimate: true,
      type,
    },
    params: txParams,
  };
}

function buildLighterWithdrawRequiredAssets(
  meta: TransactionMeta,
  type: TransactionType,
): TransactionMeta['requiredAssets'] {
  if (type !== TransactionType.perpsLighterWithdraw) {
    return undefined;
  }

  const transfer = getTokenTransferData(meta);
  const amount = parseStandardTokenTransactionData(transfer?.data)?.args
    ?._value;

  if (!transfer || amount === undefined) {
    return undefined;
  }

  const { requiredAsset } = Engine.controllerMessenger.call(
    'PerpsController:getWithdrawRequiredAsset',
    {
      amountUsdc: formatUsdcBaseUnits(BigInt(amount.toString())),
      providerId: 'lighter',
      tokenAddress: transfer.to,
    },
  );

  return [requiredAsset];
}

function buildRetypedRequest(
  meta: TransactionMeta,
  type: TransactionType,
): PerpsTransactionRequest {
  const requiredAssets = buildLighterWithdrawRequiredAssets(meta, type);

  return {
    options: {
      nestedTransactions: meta.nestedTransactions,
      networkClientId: meta.networkClientId,
      origin: meta.origin,
      requireApproval: true,
      ...(requiredAssets ? { requiredAssets } : {}),
      type,
    },
    params: { ...meta.txParams },
  };
}

async function replacePerpsWithdrawBatch(
  meta: TransactionMeta,
  type: TransactionType,
): Promise<void> {
  const { controllerMessenger } = Engine;
  const event = 'TransactionController:unapprovedTransactionAdded';
  const requiredAssets = buildLighterWithdrawRequiredAssets(meta, type);

  await new Promise<void>((resolve, reject) => {
    let isSubscribed = true;
    let onAdded: (added: TransactionMeta) => void = () => undefined;
    const unsubscribe = () => {
      if (isSubscribed) {
        isSubscribed = false;
        controllerMessenger.unsubscribe(event, onAdded);
      }
    };
    onAdded = (added: TransactionMeta) => {
      if (added.id === meta.id || added.type !== TransactionType.batch) {
        return;
      }
      unsubscribe();
      resolve();
    };
    controllerMessenger.subscribe(event, onAdded);

    addTransactionBatch({
      disableHook: true,
      disableSequential: true,
      from: meta.txParams.from as Hex,
      isInternal: true,
      networkClientId: meta.networkClientId,
      origin: meta.origin,
      overwriteUpgrade: true,
      ...(requiredAssets ? { requiredAssets } : {}),
      transactions: (meta.nestedTransactions ?? []).map(
        ({ data, to, type: nestedType, value }) => ({
          params: { data, to, value },
          type: PERPS_WITHDRAW_TYPES.some(
            (withdrawType) => withdrawType === nestedType,
          )
            ? type
            : nestedType,
        }),
      ),
    }).catch((error: unknown) => {
      unsubscribe();
      reject(error);
    });
  });

  Engine.context.ApprovalController.rejectRequest(
    meta.id,
    providerErrors.userRejectedRequest(),
  );
}

async function replacePerpsTransaction(
  request: PerpsTransactionRequest,
  previousTransactionId: string,
): Promise<string | undefined> {
  const added = await addTransaction(request.params, request.options);

  Engine.context.ApprovalController.rejectRequest(
    previousTransactionId,
    providerErrors.userRejectedRequest(),
  );

  return added?.transactionMeta?.id;
}

async function replaceWithLighterDeposit({
  accountExists,
  enteredUsdcRawAmount,
  from,
  nextType,
  snapshotRef,
  transactionMeta,
}: {
  accountExists: boolean;
  enteredUsdcRawAmount: string | undefined;
  from: Hex;
  nextType: TransactionType;
  snapshotRef: RefObject<HyperliquidConfirmationSnapshot | undefined>;
  transactionMeta: TransactionMeta;
}): Promise<{ hasAmountValidationError: boolean; newTransactionId?: string }> {
  const mainnetNetworkClientId =
    Engine.context.NetworkController.findNetworkClientIdByChainId(
      CHAIN_IDS.MAINNET,
    );
  if (!mainnetNetworkClientId) {
    throw new Error(
      'No Ethereum mainnet network client for the Lighter USDC deposit',
    );
  }

  const enteredAmountUsdc =
    enteredUsdcRawAmount === undefined
      ? '0'
      : formatUsdcBaseUnits(BigInt(enteredUsdcRawAmount));

  let descriptor: PerpsDepositDescriptor;
  let hasAmountValidationError = false;
  try {
    descriptor = Engine.controllerMessenger.call(
      'PerpsController:getDepositDescriptor',
      {
        accountAddress: from,
        accountExists,
        amountUsdc: enteredAmountUsdc,
        providerId: 'lighter',
      },
    );
  } catch (error: unknown) {
    if (!isPerpsErrorCode(error, PERPS_ERROR_CODES.DEPOSIT_AMOUNT_INVALID)) {
      throw error;
    }

    hasAmountValidationError = true;
    descriptor = Engine.controllerMessenger.call(
      'PerpsController:getDepositDescriptor',
      {
        accountAddress: from,
        accountExists,
        amountUsdc: '0',
        providerId: 'lighter',
      },
    );
  }

  const request = buildLighterDepositRequestFromDescriptor({
    descriptor,
    from,
    mainnetNetworkClientId,
    origin: transactionMeta.origin,
    type: nextType,
  });

  // The open confirmation is the Hyperliquid one, so this is what to restore.
  snapshotRef.current = snapshotHyperliquidConfirmation(transactionMeta);
  const newTransactionId = await replacePerpsTransaction(
    request,
    transactionMeta.id,
  );

  return { hasAmountValidationError, newTransactionId };
}

async function replaceWithSelectedType({
  enteredUsdcRawAmount,
  nextType,
  snapshot,
  transactionMeta,
}: {
  enteredUsdcRawAmount: string | undefined;
  nextType: TransactionType;
  snapshot: HyperliquidConfirmationSnapshot | undefined;
  transactionMeta: TransactionMeta;
}): Promise<void> {
  if (transactionMeta.type === TransactionType.batch) {
    await replacePerpsWithdrawBatch(transactionMeta, nextType);
    return;
  }

  if (!isLighterPerpsDeposit(transactionMeta.type)) {
    await replacePerpsTransaction(
      buildRetypedRequest(transactionMeta, nextType),
      transactionMeta.id,
    );
    return;
  }

  if (!snapshot) {
    throw new Error('No Hyperliquid confirmation to restore');
  }

  await replacePerpsTransaction(
    buildHyperliquidRestoreRequest({
      amount:
        enteredUsdcRawAmount === undefined ? 0n : BigInt(enteredUsdcRawAmount),
      snapshot,
      type: nextType,
    }),
    transactionMeta.id,
  );
}

/**
 * Replaces the open Perps confirmation when the user changes From or To.
 *
 * Reads Lighter registration from `exchangeAccountStatuses` and delegates
 * Lighter deposit and withdraw transaction building to `PerpsController`.
 *
 * @param options - Current selector values from the amount screen.
 * @param options.destination - Receive-to choice.
 * @param options.source - Withdraw-from choice.
 */
export function useSyncPerpsLighterTransactionType({
  destination,
  source,
}: {
  destination: PerpsReceiveDestination;
  source: PerpsWithdrawSource;
}): void {
  const exchangeAccountStatuses = useSelector(
    selectPerpsExchangeAccountStatuses,
  );
  const initializationState = useSelector(selectPerpsInitializationState);
  const selectedAddress = useSelector(selectSelectedInternalAccountAddress);
  const transactionMeta = useTransactionMetadataRequest();
  const requiredToken = useTransactionPayPrimaryRequiredToken();
  const { setLighterDepositError, setLighterProviderSync } =
    useConfirmationContext();

  const transactionId = transactionMeta?.id;
  const currentType =
    getPerpsWithdrawType(transactionMeta) ?? transactionMeta?.type;
  const lighterStatus = exchangeAccountStatuses.lighter;

  const appliedKeyRef = useRef<string | undefined>(undefined);
  const lookupGenerationRef = useRef(0);
  const requiredAmountRef = useRef(requiredToken?.amountRaw);
  requiredAmountRef.current = requiredToken?.amountRaw;
  const hyperliquidConfirmationRef = useRef<
    HyperliquidConfirmationSnapshot | undefined
  >(undefined);

  useEffect(
    () => () => {
      lookupGenerationRef.current += 1;
      setLighterProviderSync(undefined);
    },
    [setLighterProviderSync],
  );

  useLayoutEffect(() => {
    if (!transactionId || !currentType || !transactionMeta) {
      return;
    }

    const nextType = perpsTransactionTypeForSelection({
      currentType,
      destination,
      source,
    });
    if (!nextType) {
      return;
    }
    if (nextType === currentType) {
      appliedKeyRef.current = undefined;
      lookupGenerationRef.current += 1;
      setLighterProviderSync(undefined);
      return;
    }

    setLighterDepositError(undefined);

    if (!isLighterPerpsDeposit(nextType)) {
      const isSwitchingToLighterWithdraw =
        nextType === TransactionType.perpsLighterWithdraw;

      if (
        isSwitchingToLighterWithdraw &&
        initializationState !== InitializationState.Initialized
      ) {
        lookupGenerationRef.current += 1;
        if (initializationState === InitializationState.Failed) {
          const failedError = new Error(
            PERPS_ERROR_CODES.CLIENT_NOT_INITIALIZED,
          );
          setLighterProviderSync({
            error: failedError,
            isSwitchingToLighter: true,
            transactionId,
          });
          const failedKey = `${transactionId}:${nextType}:init-failed`;
          if (appliedKeyRef.current !== failedKey) {
            appliedKeyRef.current = failedKey;
            Logger.error(failedError, RECREATE_ERROR);
          }
        } else {
          setLighterProviderSync({ isSwitchingToLighter: true, transactionId });
        }
        return;
      }

      const requestKey = `${transactionId}:${nextType}`;
      if (appliedKeyRef.current === requestKey) {
        return;
      }
      appliedKeyRef.current = requestKey;
      const generation = ++lookupGenerationRef.current;
      setLighterProviderSync(
        isSwitchingToLighterWithdraw
          ? { isSwitchingToLighter: true, transactionId }
          : undefined,
      );

      replaceWithSelectedType({
        enteredUsdcRawAmount: requiredAmountRef.current,
        nextType,
        snapshot: hyperliquidConfirmationRef.current,
        transactionMeta,
      }).catch((error: unknown) => {
        if (lookupGenerationRef.current === generation) {
          releaseAppliedKey(appliedKeyRef, requestKey);
          if (isSwitchingToLighterWithdraw) {
            setLighterProviderSync({
              error: ensureError(error, RECREATE_ERROR),
              isSwitchingToLighter: true,
              transactionId,
            });
          }
        }
        Logger.error(ensureError(error, RECREATE_ERROR), RECREATE_ERROR);
      });
      return;
    }

    const from = transactionMeta.txParams?.from;
    if (!from || !isAddress(from)) {
      setLighterProviderSync({ isSwitchingToLighter: true, transactionId });
      return;
    }

    if (hasAddressMismatch(from, selectedAddress)) {
      const mismatchError = new Error(
        'Lighter account status does not match selected account',
      );
      setLighterProviderSync({
        error: mismatchError,
        isSwitchingToLighter: true,
        transactionId,
      });
      const mismatchKey = `${transactionId}:${nextType}:mismatch:${from}`;
      if (appliedKeyRef.current !== mismatchKey) {
        appliedKeyRef.current = mismatchKey;
        Logger.error(mismatchError, LOOKUP_ERROR);
      }
      return;
    }

    if (initializationState === InitializationState.Failed) {
      const failedError = new Error(PERPS_ERROR_CODES.CLIENT_NOT_INITIALIZED);
      setLighterProviderSync({
        error: failedError,
        isSwitchingToLighter: true,
        transactionId,
      });
      const failedKey = `${transactionId}:${nextType}:init-failed`;
      if (appliedKeyRef.current !== failedKey) {
        appliedKeyRef.current = failedKey;
        Logger.error(failedError, LOOKUP_ERROR);
      }
      return;
    }

    if (
      initializationState !== InitializationState.Initialized ||
      !lighterStatus ||
      lighterStatus.accountAddress.toLowerCase() !== from.toLowerCase() ||
      lighterStatus.status === 'loading'
    ) {
      setLighterProviderSync({ isSwitchingToLighter: true, transactionId });
      return;
    }

    if (lighterStatus.status === 'error') {
      const statusError = ensureError(lighterStatus.error, LOOKUP_ERROR);
      setLighterProviderSync({
        error: statusError,
        isSwitchingToLighter: true,
        transactionId,
      });
      const errorKey = `${transactionId}:${nextType}:status-error:${String(
        lighterStatus.error,
      )}`;
      if (appliedKeyRef.current !== errorKey) {
        appliedKeyRef.current = errorKey;
        Logger.error(statusError, LOOKUP_ERROR);
      }
      return;
    }

    const requestKey = `${transactionId}:${nextType}:${lighterStatus.registered}`;
    if (appliedKeyRef.current === requestKey) {
      return;
    }
    appliedKeyRef.current = requestKey;
    const generation = ++lookupGenerationRef.current;
    setLighterProviderSync({ isSwitchingToLighter: true, transactionId });

    replaceWithLighterDeposit({
      accountExists: lighterStatus.registered,
      enteredUsdcRawAmount: requiredAmountRef.current,
      from,
      nextType,
      snapshotRef: hyperliquidConfirmationRef,
      transactionMeta,
    })
      .then(({ hasAmountValidationError, newTransactionId }) => {
        if (
          lookupGenerationRef.current === generation &&
          hasAmountValidationError &&
          newTransactionId
        ) {
          setLighterDepositError({
            errorCode: PERPS_ERROR_CODES.DEPOSIT_AMOUNT_INVALID,
            transactionId: newTransactionId,
          });
        }
      })
      .catch((error: unknown) => {
        if (lookupGenerationRef.current === generation) {
          releaseAppliedKey(appliedKeyRef, requestKey);
          setLighterProviderSync({
            error: ensureError(error, RECREATE_ERROR),
            isSwitchingToLighter: true,
            transactionId,
          });
        }
        Logger.error(ensureError(error, RECREATE_ERROR), RECREATE_ERROR);
      });
  }, [
    currentType,
    destination,
    initializationState,
    lighterStatus,
    selectedAddress,
    setLighterDepositError,
    setLighterProviderSync,
    source,
    transactionId,
    transactionMeta,
  ]);
}
