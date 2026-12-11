import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import {
  type AccountState,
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
  contextKey: string;
  error: Error | undefined;
  status: Exclude<LighterAccountStateStatus, 'idle' | 'loading'>;
}

/**
 * Reads the selected account's Lighter state from `PerpsController:getAccountState`
 * with deliberate handling for initialization, unavailable provider, and
 * account/network lifecycle races.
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
  const contextKey = `${address ?? ''}:${selectedAddress ?? ''}:${network}`;
  const [stored, setStored] = useState<StoredLighterAccountState | undefined>(
    undefined,
  );

  useEffect(() => {
    if (
      !enabled ||
      hasAddressMismatch ||
      initializationState === InitializationState.Uninitialized ||
      initializationState === InitializationState.Initializing
    ) {
      setStored((prev) => (prev === undefined ? prev : undefined));
      return undefined;
    }

    if (initializationState === InitializationState.Failed) {
      setStored({
        accountState: undefined,
        contextKey,
        error: new Error(PERPS_ERROR_CODES.CLIENT_NOT_INITIALIZED),
        status: 'error',
      });
      return undefined;
    }

    setStored((prev) => (prev === undefined ? prev : undefined));

    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let initRetries = 0;
    let staleRetries = 0;

    const scheduleRetry = (
      retryFn: () => Promise<void>,
      delayMs: number,
    ): void => {
      retryTimer = setTimeout(() => {
        retryTimer = undefined;
        if (!cancelled) {
          retryFn().catch(() => undefined);
        }
      }, delayMs);
    };

    const readAccountState = async (): Promise<void> => {
      try {
        const accountState = await Engine.controllerMessenger.call(
          'PerpsController:getAccountState',
          { providerId: 'lighter' },
        );
        if (cancelled) {
          return;
        }
        setStored({
          accountState,
          contextKey,
          error: undefined,
          status: 'ready',
        });
      } catch (caughtError: unknown) {
        if (cancelled) {
          return;
        }

        if (
          isPerpsErrorCode(caughtError, PERPS_ERROR_CODES.PROVIDER_NOT_FOUND)
        ) {
          setStored({
            accountState: undefined,
            contextKey,
            error: ensureError(caughtError, 'useLighterAccountState'),
            status: 'unavailable',
          });
          return;
        }

        if (
          isPerpsErrorCode(
            caughtError,
            PERPS_ERROR_CODES.CLIENT_NOT_INITIALIZED,
          ) ||
          isPerpsErrorCode(caughtError, PERPS_ERROR_CODES.CLIENT_REINITIALIZING)
        ) {
          if (initRetries < MAX_INIT_RETRIES) {
            setStored((prev) => (prev === undefined ? prev : undefined));
            initRetries += 1;
            scheduleRetry(readAccountState, INIT_RETRY_DELAY_MS);
            return;
          }
        }

        if (
          isPerpsErrorCode(
            caughtError,
            PERPS_ERROR_CODES.PROVIDER_LIFECYCLE_STALE,
          )
        ) {
          if (staleRetries < MAX_STALE_RETRIES) {
            staleRetries += 1;
            scheduleRetry(readAccountState, 0);
            return;
          }
        }

        const resolvedError = ensureError(
          caughtError,
          'useLighterAccountState',
        );
        Logger.error(resolvedError, 'Failed to load Lighter account state');
        setStored({
          accountState: undefined,
          contextKey,
          error: resolvedError,
          status: 'error',
        });
      }
    };

    readAccountState().catch(() => undefined);

    return () => {
      cancelled = true;
      if (retryTimer !== undefined) {
        clearTimeout(retryTimer);
      }
    };
  }, [contextKey, enabled, hasAddressMismatch, initializationState]);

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

  if (stored?.contextKey === contextKey) {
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
