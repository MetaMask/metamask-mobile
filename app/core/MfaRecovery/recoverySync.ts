import { Platform } from 'react-native';
import type { TokenReason } from '@metamask/profile-sync-controller/sdk';
import { selectEnrolledCredentials } from '../../selectors/identity';
import Logger from '../../util/Logger';
import { mobileMfaControllerAdapter } from '../../util/identity/mfa/bindings';
import {
  getActiveMfaFlow,
  subscribeToActiveMfaFlow,
} from '../../util/identity/mfa/engine/activeFlow';
import type {
  MfaMethod,
  MfaReason,
} from '../../util/identity/mfa/engine/types';
import { verifyOrEnroll } from '../../util/identity/mfa/useMfa';
import ReduxService from '../redux';
import { getMfaRecoveryService } from './engineBindings';
import { isMfaRecoveryEnabled } from './isMfaRecoveryEnabled';
import {
  removePasskeyFromRecovery,
  syncRecoveryAfterEnroll,
} from './syncRecoveryIdentifiers';

/** What the progress sheet shows: nothing, the sheet, or nothing while the user verifies. */
export type RecoverySyncPhase = 'idle' | 'running' | 'hidden';

export interface RecoverySyncProgress {
  phase: RecoverySyncPhase;
  copy: 'setup' | 'update';
}

// iOS drops a modal presented while another one is still being dismissed.
export const MODAL_SETTLE_MS = 300;

const FALLBACK_OPERATION: MfaReason['operation'] =
  'settings.passwordlessRecoverySync';

const isMfaOperation = (
  operation: string,
): operation is MfaReason['operation'] => /^[a-z]+\.\S+$/u.test(operation);

/**
 * Reuses the operation of the MFA change for recovery's own verification. The
 * kit builds Auth's reason from its own, so the fallback is only a safeguard.
 *
 * @param reason - The reason the kit sent to Auth.
 * @returns A reason the kit accepts.
 */
const toMfaReason = ({ operation }: TokenReason): MfaReason => ({
  operation: isMfaOperation(operation) ? operation : FALLBACK_OPERATION,
});

let progress: RecoverySyncProgress = { phase: 'idle', copy: 'setup' };
const listeners = new Set<() => void>();
let pendingShowTimer: ReturnType<typeof setTimeout> | undefined;
let queue: Promise<void> = Promise.resolve();

const setProgress = (next: Partial<RecoverySyncProgress>): void => {
  progress = { ...progress, ...next };
  listeners.forEach((listener) => listener());
};

const clearPendingShow = (): void => {
  if (pendingShowTimer !== undefined) {
    clearTimeout(pendingShowTimer);
    pendingShowTimer = undefined;
  }
};

const showPhase = (phase: RecoverySyncPhase): void => {
  clearPendingShow();
  setProgress({ phase });
};

/** @returns The progress of the recovery sync in progress, if any. */
export const getRecoverySyncProgress = (): RecoverySyncProgress => progress;

/**
 * @param listener - Called whenever the progress changes.
 * @returns A function that stops calling `listener`.
 */
export const subscribeToRecoverySyncProgress = (
  listener: () => void,
): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const waitForModalsToSettle = async (): Promise<void> =>
  Platform.OS === 'ios'
    ? new Promise<void>((resolve) => setTimeout(resolve, MODAL_SETTLE_MS))
    : Promise.resolve();

/** Resolves once no MFA flow is active, so recovery can start its own. */
const waitForMfaFlowToEnd = async (): Promise<void> => {
  if (!getActiveMfaFlow()) {
    return;
  }
  await new Promise<void>((resolve) => {
    const unsubscribe = subscribeToActiveMfaFlow(() => {
      if (!getActiveMfaFlow()) {
        unsubscribe();
        resolve();
      }
    });
  });
};

/**
 * Runs `work` after every recovery sync queued before it, so two syncs never
 * update recovery at the same time.
 *
 * @param work - The sync to run.
 * @returns The result of `work`.
 */
const runExclusive = async <Result>(
  work: () => Promise<Result>,
): Promise<Result> => {
  const run = queue.then(work);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return await run;
};

const startProgress = (copy: RecoverySyncProgress['copy']): void => {
  clearPendingShow();
  setProgress({ copy });
  if (Platform.OS === 'ios') {
    // The MFA flow modal that just finished may still be dismissing;
    // presenting the sheet immediately causes UIKit to drop it.
    pendingShowTimer = setTimeout(() => {
      pendingShowTimer = undefined;
      setProgress({ phase: 'running' });
    }, MODAL_SETTLE_MS);
  } else {
    showPhase('running');
  }
};

/**
 * Builds the `verifyMfa` the sync helpers call when they have work: shows the
 * sheet, and steps it aside while the user verifies, unless a verification
 * session is already active.
 *
 * @param verify - Runs the MFA flow that proves the user.
 * @param copy - The sheet title to show.
 * @returns The `verifyMfa` callback.
 */
const verifyIfNeeded =
  (verify: () => Promise<unknown>, copy: RecoverySyncProgress['copy']) =>
  async (): Promise<void> => {
    startProgress(copy);
    if (await mobileMfaControllerAdapter.getVerificationToken()) {
      return;
    }
    showPhase('hidden');
    await waitForModalsToSettle();
    try {
      await verify();
    } finally {
      showPhase('hidden');
    }
    await waitForModalsToSettle();
    showPhase('running');
  };

/**
 * Keeps passwordless recovery in step with a method just enrolled: sets
 * recovery up on the first one, or adds a new passkey. Runs once the
 * enrollment's MFA flow has ended, behind the progress sheet. Failures are
 * logged and never thrown: the method stays enrolled.
 *
 * @param method - The method Auth just enrolled.
 * @param tokenReason - The reason the enrollment was sent to Auth with.
 */
export const syncRecoveryInBackground = (
  method: MfaMethod,
  tokenReason: TokenReason,
): void => {
  if (!isMfaRecoveryEnabled()) {
    return;
  }
  const reason = toMfaReason(tokenReason);
  runExclusive(async () => {
    try {
      await waitForMfaFlowToEnd();
      const isFirstSetup = getMfaRecoveryService().getStatus() === 'NotEnabled';
      await syncRecoveryAfterEnroll(method, {
        verifyMfa: verifyIfNeeded(
          async () =>
            await verifyOrEnroll({
              methods: [method],
              verifyWith: [method],
              reason,
            }),
          isFirstSetup ? 'setup' : 'update',
        ),
      });
    } catch (error) {
      Logger.error(
        error instanceof Error ? error : new Error('Recovery sync failed'),
        { tags: { feature: 'mfa', operation: reason.operation } },
      );
    } finally {
      showPhase('idle');
    }
  }).catch(() => undefined);
};

/**
 * Proves the user with a method other than a passkey: Auth refuses a passkey
 * verification for removing a passkey.
 *
 * @param reason - The operation the verification is for.
 * @returns The flow result.
 */
const verifyWithOtherMethods = async (reason: MfaReason): Promise<unknown> => {
  const methods = [
    ...new Set(
      selectEnrolledCredentials(ReduxService.store.getState())
        .filter(({ status, type }) => status === 'active' && type !== 'passkey')
        .map(({ type }) => type),
    ),
  ];
  return await verifyOrEnroll({ methods, verifyWith: methods, reason });
};

/**
 * Removes a passkey from recovery before Auth removes it, behind the progress
 * sheet. Rejects on failure: the caller must then keep the passkey.
 *
 * @param credentialId - The WebAuthn credential ID of the passkey.
 * @param tokenReason - The reason the removal is sent to Auth with.
 */
export const removePasskeyFromRecoveryWithProgress = async (
  credentialId: string,
  tokenReason: TokenReason,
): Promise<void> => {
  if (!isMfaRecoveryEnabled()) {
    return;
  }
  const reason = toMfaReason(tokenReason);
  await runExclusive(async () => {
    try {
      await removePasskeyFromRecovery(credentialId, {
        verifyMfa: verifyIfNeeded(
          async () => await verifyWithOtherMethods(reason),
          'update',
        ),
      });
    } finally {
      showPhase('idle');
    }
  });
};
