import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';

import {
  getRecordedKalshiOnboardingStatus,
  recordKalshiOnboardingRead,
  recordKalshiOnboardingStatus,
  type KalshiOnboardingStatusOwner,
} from '../accountReadiness';
import type { KalshiActivationApi } from './useKalshiWalletActivation';

export type KalshiActivationStatus =
  | 'idle'
  | 'loading'
  | 'approved'
  | 'active'
  | 'other'
  | 'error';

interface UseKalshiActivationStatusOptions {
  client?: KalshiActivationApi;
  enabled: boolean;
  /** Whose onboarding is read: the primary keyring's id. */
  owner: KalshiOnboardingStatusOwner;
}

export interface KalshiActivationStatusRead {
  status: KalshiActivationStatus;
  refresh: () => void;
  /** Applies an activation confirmed by the flow without another read. */
  confirmActive: () => void;
}

interface OwnedStatus {
  owner: KalshiOnboardingStatusOwner;
  status: KalshiActivationStatus;
}

type ActionableStatus = Extract<KalshiActivationStatus, 'approved' | 'active'>;

const toActionable = (
  status: KalshiActivationStatus | undefined,
): ActionableStatus | undefined =>
  status === 'approved' || status === 'active' ? status : undefined;

/** The status `owner`'s last successful read answered, if actionable. */
const lastAnswer = (
  owner: KalshiOnboardingStatusOwner,
): ActionableStatus | undefined => {
  const state = getRecordedKalshiOnboardingStatus(owner);
  return state === 'approved' || state === 'active' ? state : undefined;
};

/**
 * Reads the Kalshi onboarding status whenever Home gains focus. `approved`
 * means the wallet can be registered; `active` means it already is. Each
 * answer, and where the read is, is recorded for Account Readiness under
 * `owner`. Mount it once: Home owns the read and hands it to the activation
 * card.
 *
 * A read in flight or failed never undoes the last answer for the same
 * owner, including one from before Home remounted: an approved user keeps
 * the activation card, the entry point to finish setup.
 */
export const useKalshiActivationStatus = ({
  client,
  enabled,
  owner,
}: UseKalshiActivationStatusOptions): KalshiActivationStatusRead => {
  // The status belongs to the owner it was read for, so another wallet's
  // answer is never shown after a reset.
  const [read, setRead] = useState<OwnedStatus>(() => ({
    owner,
    status: enabled ? (lastAnswer(owner) ?? 'idle') : 'idle',
  }));
  const status =
    read.owner === owner
      ? read.status
      : enabled
        ? (lastAnswer(owner) ?? 'idle')
        : 'idle';
  const request = useRef(0);

  const refresh = useCallback(() => {
    const id = ++request.current;
    // The last answer this owner had, else `fallback`.
    const keepAnswer =
      (fallback: KalshiActivationStatus) =>
      (current: OwnedStatus): OwnedStatus => ({
        owner,
        status:
          (current.owner === owner
            ? toActionable(current.status)
            : undefined) ??
          lastAnswer(owner) ??
          fallback,
      });
    if (!enabled || !client || owner === undefined) {
      recordKalshiOnboardingRead(owner, 'unavailable');
      setRead({ owner, status: 'idle' });
      return;
    }
    recordKalshiOnboardingRead(owner, 'reading');
    // Keep an actionable status while a focus refresh is in flight. Dropping
    // to `loading` unmounts the card (and the activation hook) on every focus,
    // cancelling an in-flight activation and losing its pinned idempotency key.
    setRead(keepAnswer('loading'));
    client
      .getStatus()
      .then((result) => {
        if (request.current !== id) {
          return;
        }
        // Lets account readiness tell an approved KYC decision apart.
        recordKalshiOnboardingStatus(owner, result.state);
        setRead({
          owner,
          status:
            result.state === 'approved' || result.state === 'active'
              ? result.state
              : 'other',
        });
      })
      .catch(() => {
        if (request.current === id) {
          recordKalshiOnboardingRead(owner, 'failed');
          setRead(keepAnswer('error'));
        }
      });
  }, [client, enabled, owner]);

  const confirmActive = useCallback(() => {
    if (owner === undefined) {
      return;
    }
    // A read still in flight was sent before the activation; drop it.
    request.current += 1;
    recordKalshiOnboardingStatus(owner, 'active');
    setRead({ owner, status: 'active' });
  }, [owner]);

  useFocusEffect(
    useCallback(() => {
      refresh();
      return () => {
        request.current += 1;
      };
    }, [refresh]),
  );

  return { status, refresh, confirmActive };
};
