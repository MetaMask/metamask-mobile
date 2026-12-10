import { useEffect, useSyncExternalStore } from 'react';
import { useSelector } from 'react-redux';
import {
  type AccountState,
  type ExchangeAccountStatus,
  InitializationState,
  PERPS_ERROR_CODES,
} from '@metamask/perps-controller';

import Engine from '../../../../../core/Engine';
import { selectSelectedInternalAccountAddress } from '../../../../../selectors/accountsController';
import { ensureError } from '../../../../../util/errorUtils';
import Logger from '../../../../../util/Logger';
import {
  selectPerpsInitializationState,
  selectPerpsNetwork,
} from '../../../../UI/Perps/selectors/perpsController';
import { isPerpsErrorCode } from '../../../../UI/Perps/utils/translatePerpsError';

const INIT_RETRY_DELAY_MS = 500;
const MAX_INIT_RETRIES = 5;
const MAX_STALE_RETRIES = 3;

export type LighterAccountStateStatus =
  | 'error'
  | 'idle'
  | 'loading'
  | 'ready'
  | 'unavailable';

export interface LighterAccountStateResult {
  accountState: AccountState | undefined;
  error: Error | undefined;
  status: LighterAccountStateStatus;
}

export interface UseLighterAccountStateOptions {
  address?: string;
  enabled?: boolean;
}

interface StoredLighterAccountState {
  accountState: AccountState | undefined;
  error: Error | undefined;
  status: Exclude<LighterAccountStateStatus, 'idle' | 'loading'>;
}

interface LighterAccountStoreEntry {
  generation: number;
  inFlight: Promise<AccountState | undefined> | undefined;
  initRetries: number;
  retryTimer: ReturnType<typeof setTimeout> | undefined;
  snapshot: StoredLighterAccountState | undefined;
  staleRetries: number;
  subscribers: Set<symbol>;
}

const storeEntries = new Map<string, LighterAccountStoreEntry>();
const storeListeners = new Set<() => void>();

function buildStoreKey(
  selectedAddress: string | undefined,
  network: string,
): string {
  return `${selectedAddress?.toLowerCase() ?? ''}:${network}`;
}

function notifyStoreListeners(): void {
  storeListeners.forEach((listener) => listener());
}

function subscribeToStore(listener: () => void): () => void {
  storeListeners.add(listener);
  return () => {
    storeListeners.delete(listener);
  };
}

function getStoreSnapshot(
  storeKey: string,
): StoredLighterAccountState | undefined {
  return storeEntries.get(storeKey)?.snapshot;
}

function scheduleStoreRetry(
  storeKey: string,
  entry: LighterAccountStoreEntry,
  generation: number,
  delayMs: number,
): void {
  entry.retryTimer = setTimeout(() => {
    entry.retryTimer = undefined;
    if (
      storeEntries.get(storeKey) === entry &&
      entry.generation === generation
    ) {
      startLighterAccountRead(storeKey, entry, generation);
    }
  }, delayMs);
}

function startLighterAccountRead(
  storeKey: string,
  entry: LighterAccountStoreEntry,
  generation: number,
): void {
  const isCurrentGeneration = (): boolean =>
    storeEntries.get(storeKey) === entry && entry.generation === generation;

  entry.inFlight = Engine.controllerMessenger
    .call('PerpsController:getAccountState', { providerId: 'lighter' })
    .then((accountState) => {
      if (!isCurrentGeneration()) {
        return undefined;
      }

      entry.inFlight = undefined;
      entry.snapshot = {
        accountState,
        error: undefined,
        status: 'ready',
      };
      notifyStoreListeners();
      return accountState;
    })
    .catch((caughtError: unknown) => {
      if (!isCurrentGeneration()) {
        return undefined;
      }

      entry.inFlight = undefined;

      if (isPerpsErrorCode(caughtError, PERPS_ERROR_CODES.PROVIDER_NOT_FOUND)) {
        entry.snapshot = {
          accountState: undefined,
          error: ensureError(caughtError, 'useLighterAccountState'),
          status: 'unavailable',
        };
        notifyStoreListeners();
        return undefined;
      }

      if (
        isPerpsErrorCode(
          caughtError,
          PERPS_ERROR_CODES.CLIENT_NOT_INITIALIZED,
        ) ||
        isPerpsErrorCode(caughtError, PERPS_ERROR_CODES.CLIENT_REINITIALIZING)
      ) {
        if (entry.initRetries < MAX_INIT_RETRIES) {
          if (entry.snapshot !== undefined) {
            entry.snapshot = undefined;
            notifyStoreListeners();
          }
          entry.initRetries += 1;
          scheduleStoreRetry(storeKey, entry, generation, INIT_RETRY_DELAY_MS);
          return undefined;
        }
      }

      if (
        isPerpsErrorCode(
          caughtError,
          PERPS_ERROR_CODES.PROVIDER_LIFECYCLE_STALE,
        ) &&
        entry.staleRetries < MAX_STALE_RETRIES
      ) {
        entry.staleRetries += 1;
        scheduleStoreRetry(storeKey, entry, generation, 0);
        return undefined;
      }

      const resolvedError = ensureError(caughtError, 'useLighterAccountState');
      Logger.error(resolvedError, 'Failed to load Lighter account state');
      entry.snapshot = {
        accountState: undefined,
        error: resolvedError,
        status: 'error',
      };
      notifyStoreListeners();
      return undefined;
    });
}

function acquireStoreEntry(storeKey: string, subscriberId: symbol): void {
  let entry = storeEntries.get(storeKey);
  if (!entry) {
    entry = {
      generation: 0,
      inFlight: undefined,
      initRetries: 0,
      retryTimer: undefined,
      snapshot: undefined,
      staleRetries: 0,
      subscribers: new Set(),
    };
    storeEntries.set(storeKey, entry);
  }

  entry.subscribers.add(subscriberId);

  if (!entry.snapshot && !entry.inFlight && entry.retryTimer === undefined) {
    startLighterAccountRead(storeKey, entry, entry.generation);
  }
}

function releaseStoreEntry(storeKey: string, subscriberId: symbol): void {
  const entry = storeEntries.get(storeKey);
  if (!entry) {
    return;
  }

  entry.subscribers.delete(subscriberId);
  if (entry.subscribers.size > 0) {
    return;
  }

  if (entry.retryTimer !== undefined) {
    clearTimeout(entry.retryTimer);
    entry.retryTimer = undefined;
  }
  entry.generation += 1;
  entry.inFlight = undefined;
  storeEntries.delete(storeKey);
  if (entry.snapshot !== undefined) {
    notifyStoreListeners();
  }
}

/**
 * Returns the cached Lighter exchange account status if a mounted
 * `useLighterAccountState` consumer has already loaded it for the given account
 * and network.
 *
 * @param selectedAddress - Selected wallet address.
 * @param network - Active Perps network (`mainnet` or `testnet`).
 * @returns Cached exchange account status, or undefined when not yet loaded.
 */
export function getCachedLighterExchangeAccountStatus(
  selectedAddress: string | undefined,
  network: string,
): ExchangeAccountStatus | undefined {
  const storeKey = buildStoreKey(selectedAddress, network);
  return storeEntries.get(storeKey)?.snapshot?.accountState
    ?.exchangeAccountStatus;
}

/**
 * Returns the in-flight Lighter account state promise if a mounted
 * `useLighterAccountState` consumer is currently loading it for the given
 * account and network.
 *
 * @param selectedAddress - Selected wallet address.
 * @param network - Active Perps network (`mainnet` or `testnet`).
 * @returns In-flight promise resolving to the loaded account state, or undefined.
 */
export function getInFlightLighterAccountState(
  selectedAddress: string | undefined,
  network: string,
): Promise<AccountState | undefined> | undefined {
  const storeKey = buildStoreKey(selectedAddress, network);
  return storeEntries.get(storeKey)?.inFlight;
}

/**
 * Reads the selected account's Lighter state from `PerpsController:getAccountState`
 * with deliberate handling for initialization, unavailable provider, and
 * account/network lifecycle races. Concurrent consumers for the same account and
 * network share one in-flight request and cached snapshot while mounted.
 *
 * @param options - Optional address guard and enable flag.
 * @returns Current Lighter account state, status, and any terminal error.
 */
export function useLighterAccountState({
  address,
  enabled = true,
}: UseLighterAccountStateOptions = {}): LighterAccountStateResult {
  const initializationState = useSelector(selectPerpsInitializationState);
  const network = useSelector(selectPerpsNetwork);
  const selectedAddress = useSelector(selectSelectedInternalAccountAddress);

  const hasAddressMismatch = Boolean(
    address &&
      selectedAddress &&
      address.toLowerCase() !== selectedAddress.toLowerCase(),
  );
  const storeKey = buildStoreKey(selectedAddress, network);
  const isActive =
    enabled &&
    !hasAddressMismatch &&
    initializationState === InitializationState.Initialized;

  const stored = useSyncExternalStore(subscribeToStore, () =>
    isActive ? getStoreSnapshot(storeKey) : undefined,
  );

  useEffect(() => {
    if (!isActive) {
      return undefined;
    }

    const subscriberId = Symbol('lighter-account-state');
    acquireStoreEntry(storeKey, subscriberId);

    return () => {
      releaseStoreEntry(storeKey, subscriberId);
    };
  }, [isActive, storeKey]);

  if (!enabled) {
    return {
      accountState: undefined,
      error: undefined,
      status: 'idle',
    };
  }

  if (hasAddressMismatch) {
    return {
      accountState: undefined,
      error: new Error('Lighter account state does not match selected account'),
      status: 'unavailable',
    };
  }

  if (
    initializationState === InitializationState.Uninitialized ||
    initializationState === InitializationState.Initializing
  ) {
    return {
      accountState: undefined,
      error: undefined,
      status: 'loading',
    };
  }

  if (initializationState === InitializationState.Failed) {
    return {
      accountState: undefined,
      error: new Error(PERPS_ERROR_CODES.CLIENT_NOT_INITIALIZED),
      status: 'error',
    };
  }

  if (stored) {
    return {
      accountState: stored.accountState,
      error: stored.error,
      status: stored.status,
    };
  }

  return {
    accountState: undefined,
    error: undefined,
    status: 'loading',
  };
}
