import {
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type RefObject,
} from 'react';
import { useSelector } from 'react-redux';
import {
  type ExchangeAccountStatus,
  InitializationState,
  PERPS_ERROR_CODES,
} from '@metamask/perps-controller';
import {
  CHAIN_IDS,
  TransactionMeta,
  TransactionType,
} from '@metamask/transaction-controller';
import { Hex, isAddress } from 'viem';

import Engine from '../../../../../core/Engine';
import { selectSelectedInternalAccountAddress } from '../../../../../selectors/accountsController';
import { ensureError } from '../../../../../util/errorUtils';
import Logger from '../../../../../util/Logger';
import {
  selectPerpsInitializationState,
  selectPerpsNetwork,
} from '../../../../UI/Perps/selectors/perpsController';
import { isPerpsErrorCode } from '../../../../UI/Perps/utils/translatePerpsError';
import type { PerpsReceiveDestination } from '../../components/rows/perps-receive-to-row';
import type { PerpsWithdrawSource } from '../../components/rows/perps-withdraw-from-row';
import {
  getCachedLighterExchangeAccountStatus,
  getInFlightLighterAccountState,
} from '../pay/useLighterAccountState';
import {
  getPerpsWithdrawType,
  perpsTransactionTypeForSelection,
} from '../../utils/perps-lighter-transaction-type';
import {
  buildHyperliquidRestoreRequest,
  buildLighterDepositRequest,
  buildLighterExistingAccountDepositRequest,
  buildRetypedRequest,
  readEnteredUsdcAmount,
  replacePerpsTransaction,
  replacePerpsWithdrawBatch,
  snapshotHyperliquidConfirmation,
  type HyperliquidConfirmationSnapshot,
} from '../../utils/perps-lighter-transactions';
import { useTransactionMetadataRequest } from './useTransactionMetadataRequest';

const INIT_RETRY_DELAY_MS = 500;
const LOOKUP_ERROR = 'Failed to look up the Lighter account';
const MAX_INIT_RETRIES = 5;
const MAX_STALE_RETRIES = 3;
const RECREATE_ERROR = 'Failed to recreate the Perps transaction';

interface LighterLookupSnapshot {
  error: Error | undefined;
  isPending: boolean;
  transactionId: string | undefined;
}

const IDLE_LOOKUP_SNAPSHOT: LighterLookupSnapshot = {
  error: undefined,
  isPending: false,
  transactionId: undefined,
};

/**
 * Manages Lighter account lookup state for confirmation blocking.
 */
class LighterLookupState {
  private static readonly listeners = new Set<() => void>();
  private static snapshot: LighterLookupSnapshot = IDLE_LOOKUP_SNAPSHOT;

  static readonly getState = (): LighterLookupSnapshot =>
    LighterLookupState.snapshot;

  static setPending(transactionId: string): void {
    LighterLookupState.snapshot = {
      error: undefined,
      isPending: true,
      transactionId,
    };
    LighterLookupState.notifyListeners();
  }

  static setSuccess(transactionId: string): void {
    if (LighterLookupState.snapshot.transactionId === transactionId) {
      LighterLookupState.snapshot = {
        error: undefined,
        isPending: false,
        transactionId,
      };
      LighterLookupState.notifyListeners();
    }
  }

  static setError(transactionId: string, error: Error): void {
    if (LighterLookupState.snapshot.transactionId === transactionId) {
      LighterLookupState.snapshot = {
        error,
        isPending: false,
        transactionId,
      };
      LighterLookupState.notifyListeners();
    }
  }

  static clear(transactionId: string): void {
    if (LighterLookupState.snapshot.transactionId === transactionId) {
      LighterLookupState.snapshot = IDLE_LOOKUP_SNAPSHOT;
      LighterLookupState.notifyListeners();
    }
  }

  static readonly subscribe = (listener: () => void): (() => void) => {
    LighterLookupState.listeners.add(listener);
    return () => {
      LighterLookupState.listeners.delete(listener);
    };
  };

  private static notifyListeners(): void {
    LighterLookupState.listeners.forEach((listener) => listener());
  }
}

/**
 * Hook to access Lighter account lookup state for the given transaction.
 *
 * @param transactionId - Transaction ID to check state for.
 * @returns Lookup state for the transaction.
 */
export function useLighterAccountLookupState(
  transactionId: string | undefined,
): {
  error: Error | undefined;
  isPending: boolean;
} {
  const state = useSyncExternalStore(
    LighterLookupState.subscribe,
    LighterLookupState.getState,
  );

  if (state.transactionId !== transactionId) {
    return { error: undefined, isPending: false };
  }

  return {
    error: state.error,
    isPending: state.isPending,
  };
}

function isLighterPerpsDeposit(type: TransactionType | string | undefined) {
  return (
    type === TransactionType.perpsLighterDeposit ||
    type === TransactionType.perpsLighterDepositAndOrder
  );
}

function hasAddressMismatch(
  from: string,
  selectedAddress: string | undefined,
): boolean {
  return Boolean(
    selectedAddress && from.toLowerCase() !== selectedAddress.toLowerCase(),
  );
}

function clearRetryTimer(
  retryTimerRef: RefObject<ReturnType<typeof setTimeout> | undefined>,
): void {
  if (retryTimerRef.current !== undefined) {
    clearTimeout(retryTimerRef.current);
    retryTimerRef.current = undefined;
  }
}

function releaseAppliedKey(
  appliedKeyRef: RefObject<string | undefined>,
  requestKey: string,
): void {
  if (appliedKeyRef.current === requestKey) {
    appliedKeyRef.current = undefined;
  }
}

async function resolveLighterExchangeAccountStatus(
  selectedAddress: string | undefined,
  network: string,
): Promise<ExchangeAccountStatus> {
  const cached = getCachedLighterExchangeAccountStatus(
    selectedAddress,
    network,
  );
  if (cached !== undefined) {
    return cached;
  }

  const inFlight = getInFlightLighterAccountState(selectedAddress, network);
  if (inFlight) {
    const accountState = await inFlight;
    if (accountState?.exchangeAccountStatus !== undefined) {
      return accountState.exchangeAccountStatus;
    }
  }

  return Engine.controllerMessenger.call(
    'PerpsController:getExchangeAccountStatus',
    { providerId: 'lighter' },
  );
}

/**
 * Logs whether the address has a Lighter account, except while a Lighter
 * deposit lookup owns that log.
 *
 * @param options - Selector values and the open confirmation.
 * @param options.currentType - Type on the open confirmation.
 * @param options.destination - Receive-to choice.
 * @param options.from - Address being checked.
 * @param options.initializationState - PerpsController initialization state.
 * @param options.lookupKeyRef - Last address and selector pair already logged.
 * @param options.network - Active Perps network (`mainnet` or `testnet`).
 * @param options.selectedAddress - Currently selected wallet address.
 * @param options.source - Withdraw-from choice.
 */
function logLighterAccountUnlessDepositOwnsIt({
  currentType,
  destination,
  from,
  initializationState,
  lookupKeyRef,
  network,
  selectedAddress,
  source,
}: {
  currentType: string | undefined;
  destination: PerpsReceiveDestination;
  from: string | undefined;
  initializationState: InitializationState;
  lookupKeyRef: RefObject<string | undefined>;
  network: string;
  selectedAddress: string | undefined;
  source: PerpsWithdrawSource;
}): void {
  const checkingLighter = destination === 'lighter' || source === 'lighter';
  if (
    !checkingLighter ||
    !from ||
    !isAddress(from) ||
    !currentType ||
    initializationState !== InitializationState.Initialized ||
    hasAddressMismatch(from, selectedAddress)
  ) {
    return;
  }

  const nextType = perpsTransactionTypeForSelection({
    currentType,
    destination,
    source,
  });
  if (isLighterPerpsDeposit(nextType)) {
    return;
  }

  const lookupKey = `${from}:${destination}:${source}`;
  if (lookupKeyRef.current === lookupKey) {
    return;
  }
  lookupKeyRef.current = lookupKey;

  resolveLighterExchangeAccountStatus(selectedAddress, network)
    .then((status) => {
      Logger.log('Lighter account lookup', {
        address: from,
        exists: status.registered,
      });
    })
    .catch((error: unknown) => {
      if (isPerpsErrorCode(error, PERPS_ERROR_CODES.PROVIDER_LIFECYCLE_STALE)) {
        return;
      }

      if (
        isPerpsErrorCode(error, PERPS_ERROR_CODES.CLIENT_NOT_INITIALIZED) ||
        isPerpsErrorCode(error, PERPS_ERROR_CODES.CLIENT_REINITIALIZING)
      ) {
        if (lookupKeyRef.current === lookupKey) {
          lookupKeyRef.current = undefined;
        }
        return;
      }

      Logger.error(ensureError(error, LOOKUP_ERROR), LOOKUP_ERROR);
    });
}

/**
 * Replaces the Hyperliquid deposit with a mainnet USDC deposit into Lighter.
 * The first deposit creates the account with an approve and deposit call. A
 * deposit into an existing account has no calldata and declares the Lighter
 * `assetId` on its required asset.
 *
 * @param options - Deposit request for the open confirmation.
 * @param options.accountExists - Whether the address already has a Lighter account.
 * @param options.from - Address credited by the deposit.
 * @param options.nextType - Lighter deposit type to create.
 * @param options.snapshotRef - Where to save the Hyperliquid confirmation.
 * @param options.transactionMeta - Hyperliquid confirmation being replaced.
 */
async function replaceWithLighterDeposit({
  accountExists,
  from,
  nextType,
  snapshotRef,
  transactionMeta,
}: {
  accountExists: boolean;
  from: Hex;
  nextType: TransactionType;
  snapshotRef: RefObject<HyperliquidConfirmationSnapshot | undefined>;
  transactionMeta: TransactionMeta;
}): Promise<void> {
  const mainnetNetworkClientId =
    Engine.context.NetworkController.findNetworkClientIdByChainId(
      CHAIN_IDS.MAINNET,
    );
  if (!mainnetNetworkClientId) {
    throw new Error(
      'No Ethereum mainnet network client for the Lighter USDC deposit',
    );
  }

  const buildRequest = accountExists
    ? buildLighterExistingAccountDepositRequest
    : buildLighterDepositRequest;
  const request = buildRequest({
    amount: readEnteredUsdcAmount(transactionMeta.id),
    from,
    mainnetNetworkClientId,
    origin: transactionMeta.origin,
    type: nextType,
  });

  // The open confirmation is the Hyperliquid one, so this is what to restore.
  snapshotRef.current = snapshotHyperliquidConfirmation(transactionMeta);
  await replacePerpsTransaction(request, transactionMeta.id);
}

/**
 * Looks the address up via `PerpsController:getExchangeAccountStatus` and
 * replaces the deposit with a Lighter one. Without an account the deposit
 * creates it. With one it deposits straight into it.
 *
 * @param options - Deposit request for the open confirmation.
 * @param options.appliedKeyRef - Key of the request already started.
 * @param options.generation - Lookup generation that owns this request.
 * @param options.initializationState - PerpsController initialization state.
 * @param options.lookupGenerationRef - Latest lookup generation.
 * @param options.network - Active Perps network (`mainnet` or `testnet`).
 * @param options.nextType - Lighter deposit type to create.
 * @param options.requestKey - Key cleared when this request fails.
 * @param options.retryTimerRef - Active retry timer ref.
 * @param options.selectedAddress - Currently selected wallet address.
 * @param options.snapshotRef - Where to save the Hyperliquid confirmation.
 * @param options.transactionMeta - Confirmation before the replacement.
 */
function depositMainnetUsdcToLighter({
  appliedKeyRef,
  generation,
  initializationState,
  lookupGenerationRef,
  network,
  nextType,
  requestKey,
  retryTimerRef,
  selectedAddress,
  snapshotRef,
  transactionMeta,
}: {
  appliedKeyRef: RefObject<string | undefined>;
  generation: number;
  initializationState: InitializationState;
  lookupGenerationRef: RefObject<number>;
  network: string;
  nextType: TransactionType;
  requestKey: string;
  retryTimerRef: RefObject<ReturnType<typeof setTimeout> | undefined>;
  selectedAddress: string | undefined;
  snapshotRef: RefObject<HyperliquidConfirmationSnapshot | undefined>;
  transactionMeta: TransactionMeta;
}): void {
  clearRetryTimer(retryTimerRef);

  const from = transactionMeta.txParams?.from;
  if (!from || !isAddress(from)) {
    LighterLookupState.setPending(transactionMeta.id);
    releaseAppliedKey(appliedKeyRef, requestKey);
    return;
  }

  if (hasAddressMismatch(from, selectedAddress)) {
    releaseAppliedKey(appliedKeyRef, requestKey);
    const mismatchError = new Error(
      'Lighter account status does not match selected account',
    );
    LighterLookupState.setPending(transactionMeta.id);
    LighterLookupState.setError(transactionMeta.id, mismatchError);
    Logger.error(mismatchError, LOOKUP_ERROR);
    return;
  }

  LighterLookupState.setPending(transactionMeta.id);

  if (
    initializationState === InitializationState.Uninitialized ||
    initializationState === InitializationState.Initializing
  ) {
    releaseAppliedKey(appliedKeyRef, requestKey);
    return;
  }

  if (initializationState === InitializationState.Failed) {
    const failedError = new Error(PERPS_ERROR_CODES.CLIENT_NOT_INITIALIZED);
    LighterLookupState.setError(transactionMeta.id, failedError);
    Logger.error(failedError, LOOKUP_ERROR);
    return;
  }

  let initRetries = 0;
  let staleRetries = 0;

  const scheduleRetry = (retryFn: () => void, delayMs: number): void => {
    retryTimerRef.current = setTimeout(() => {
      retryTimerRef.current = undefined;
      if (lookupGenerationRef.current === generation) {
        retryFn();
      }
    }, delayMs);
  };

  const onLookup = (exists: boolean): void => {
    Logger.log('Lighter account lookup', { address: from, exists });

    // Cancelled by unmount or dependency change
    if (lookupGenerationRef.current !== generation) {
      return;
    }

    replaceWithLighterDeposit({
      accountExists: exists,
      from,
      nextType,
      snapshotRef,
      transactionMeta,
    })
      .then(() => {
        // Only update state if still the current generation
        if (lookupGenerationRef.current === generation) {
          LighterLookupState.setSuccess(transactionMeta.id);
        }
      })
      .catch((error: unknown) => {
        // Only update state if still the current generation
        if (lookupGenerationRef.current === generation) {
          releaseAppliedKey(appliedKeyRef, requestKey);
          const errorMessage =
            error instanceof Error ? error.message : RECREATE_ERROR;
          LighterLookupState.setError(
            transactionMeta.id,
            error instanceof Error ? error : new Error(errorMessage),
          );
        }
        Logger.error(error as Error, RECREATE_ERROR);
      });
  };

  const runLookup = (): void => {
    resolveLighterExchangeAccountStatus(selectedAddress, network).then(
      (status) => onLookup(status.registered),
      (error: unknown) => {
        // Cancelled by unmount or dependency change
        if (lookupGenerationRef.current !== generation) {
          return;
        }

        if (
          (isPerpsErrorCode(error, PERPS_ERROR_CODES.CLIENT_NOT_INITIALIZED) ||
            isPerpsErrorCode(error, PERPS_ERROR_CODES.CLIENT_REINITIALIZING)) &&
          initRetries < MAX_INIT_RETRIES
        ) {
          initRetries += 1;
          scheduleRetry(runLookup, INIT_RETRY_DELAY_MS);
          return;
        }

        if (
          isPerpsErrorCode(error, PERPS_ERROR_CODES.PROVIDER_LIFECYCLE_STALE) &&
          staleRetries < MAX_STALE_RETRIES
        ) {
          staleRetries += 1;
          scheduleRetry(runLookup, 0);
          return;
        }

        if (!isPerpsErrorCode(error, PERPS_ERROR_CODES.PROVIDER_NOT_FOUND)) {
          releaseAppliedKey(appliedKeyRef, requestKey);
        }
        const lookupError = ensureError(error, LOOKUP_ERROR);
        LighterLookupState.setError(transactionMeta.id, lookupError);
        Logger.error(lookupError, LOOKUP_ERROR);
      },
    );
  };

  runLookup();
}

/**
 * Replaces a Lighter deposit with the Hyperliquid deposit it came from, or
 * relabels another Perps confirmation such as a withdraw.
 *
 * @param options - Replacement for the open confirmation.
 * @param options.nextType - Type to create.
 * @param options.snapshot - Hyperliquid confirmation saved before Lighter.
 * @param options.transactionMeta - Confirmation being replaced.
 */
async function replaceWithSelectedType({
  nextType,
  snapshot,
  transactionMeta,
}: {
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
      amount: readEnteredUsdcAmount(transactionMeta.id),
      snapshot,
      type: nextType,
    }),
    transactionMeta.id,
  );
}

/**
 * Replaces the open Perps confirmation when the user changes From or To.
 *
 * The transaction type is not changed on the open confirmation. Each choice
 * creates a new transaction with the matching type, then rejects the previous
 * approval so the screen follows the new one. A Lighter deposit is a mainnet
 * USDC approve plus deposit. Switching back recreates the Hyperliquid deposit
 * with the amount entered since.
 *
 * @param options - Current selector values from the amount screen.
 * @param options.destination - Receive-to choice.
 * @param options.source - Withdraw-from choice.
 * @returns Whether a Lighter account lookup is pending for the open confirmation.
 */
export function useSyncPerpsLighterTransactionType({
  destination,
  source,
}: {
  destination: PerpsReceiveDestination;
  source: PerpsWithdrawSource;
}): boolean {
  const initializationState = useSelector(selectPerpsInitializationState);
  const network = useSelector(selectPerpsNetwork);
  const selectedAddress = useSelector(selectSelectedInternalAccountAddress);
  const transactionMeta = useTransactionMetadataRequest();
  const transactionId = transactionMeta?.id;
  const { isPending: isLookupPending } =
    useLighterAccountLookupState(transactionId);
  const currentType =
    getPerpsWithdrawType(transactionMeta) ?? transactionMeta?.type;
  const appliedKeyRef = useRef<string | undefined>(undefined);
  const lookupKeyRef = useRef<string | undefined>(undefined);
  const lookupGenerationRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const transactionIdRef = useRef<string | undefined>(transactionId);
  const hyperliquidConfirmationRef = useRef<
    HyperliquidConfirmationSnapshot | undefined
  >(undefined);

  // Keep transactionId ref up to date
  transactionIdRef.current = transactionId;

  useEffect(() => {
    logLighterAccountUnlessDepositOwnsIt({
      currentType,
      destination,
      from: transactionMeta?.txParams?.from,
      initializationState,
      lookupKeyRef,
      network,
      selectedAddress,
      source,
    });
  }, [
    currentType,
    destination,
    initializationState,
    network,
    selectedAddress,
    source,
    transactionMeta?.txParams?.from,
  ]);

  // Unmount-only cleanup: invalidate any in-flight lookup and clear state
  useEffect(
    () => () => {
      clearRetryTimer(retryTimerRef);
      if (transactionIdRef.current) {
        lookupGenerationRef.current += 1;
        LighterLookupState.clear(transactionIdRef.current);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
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
      // Drop a Lighter lookup still in flight so it cannot write after the user chose the current type.
      clearRetryTimer(retryTimerRef);
      appliedKeyRef.current = undefined;
      lookupGenerationRef.current += 1;
      LighterLookupState.clear(transactionId);
      return;
    }

    const baseRequestKey = `${transactionId}:${nextType}`;
    const requestKey = isLighterPerpsDeposit(nextType)
      ? `${baseRequestKey}:${selectedAddress?.toLowerCase() ?? ''}:${initializationState === InitializationState.Failed ? initializationState : ''}`
      : baseRequestKey;
    if (appliedKeyRef.current === requestKey) {
      return;
    }

    // Mark the lookup pending synchronously before paint while deferring the
    // network read to useEffect so child useLighterAccountState hooks acquire
    // the shared store first.
    if (
      isLighterPerpsDeposit(nextType) &&
      !hasAddressMismatch(transactionMeta.txParams?.from, selectedAddress) &&
      initializationState !== InitializationState.Failed
    ) {
      LighterLookupState.setPending(transactionId);
    }
  }, [
    currentType,
    destination,
    initializationState,
    selectedAddress,
    source,
    transactionId,
    transactionMeta,
  ]);

  useEffect(() => {
    if (!transactionId || !currentType || !transactionMeta) {
      return;
    }

    const nextType = perpsTransactionTypeForSelection({
      currentType,
      destination,
      source,
    });
    if (!nextType || nextType === currentType) {
      return;
    }

    const baseRequestKey = `${transactionId}:${nextType}`;
    const requestKey = isLighterPerpsDeposit(nextType)
      ? `${baseRequestKey}:${selectedAddress?.toLowerCase() ?? ''}:${initializationState === InitializationState.Failed ? initializationState : ''}`
      : baseRequestKey;
    if (appliedKeyRef.current === requestKey) {
      return;
    }
    appliedKeyRef.current = requestKey;
    const generation = ++lookupGenerationRef.current;

    if (isLighterPerpsDeposit(nextType)) {
      depositMainnetUsdcToLighter({
        appliedKeyRef,
        generation,
        initializationState,
        lookupGenerationRef,
        network,
        nextType,
        requestKey,
        retryTimerRef,
        selectedAddress,
        snapshotRef: hyperliquidConfirmationRef,
        transactionMeta,
      });
    } else {
      clearRetryTimer(retryTimerRef);
      replaceWithSelectedType({
        nextType,
        snapshot: hyperliquidConfirmationRef.current,
        transactionMeta,
      }).catch((error: unknown) => {
        releaseAppliedKey(appliedKeyRef, requestKey);
        Logger.error(error as Error, RECREATE_ERROR);
      });
    }
  }, [
    currentType,
    destination,
    initializationState,
    network,
    selectedAddress,
    source,
    transactionId,
    transactionMeta,
  ]);

  return isLookupPending;
}
