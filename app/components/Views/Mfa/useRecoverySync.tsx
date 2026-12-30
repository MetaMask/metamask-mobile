import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';
import { useSelector } from 'react-redux';
import { selectMfaRecoveryEnabled } from '../../../selectors/featureFlagController/mfaRecovery';
import { useMfa } from '../../../util/identity/mfa';
import { mobileMfaControllerAdapter } from '../../../util/identity/mfa/bindings';
import type {
  MfaMethod,
  MfaReason,
} from '../../../util/identity/mfa/engine/types';
import {
  removePasskeyFromRecovery,
  syncRecoveryAfterEnroll,
} from '../../../core/MfaRecovery/syncRecoveryIdentifiers';
import { getMfaRecoveryService } from '../../../core/MfaRecovery/engineBindings';
import { getMfaRecoveryErrorCode } from '../../../core/Engine/controllers/mfa-recovery-controller/errors';
import { MfaFlowError } from '../../../util/identity/mfa/engine/errors';
import Logger from '../../../util/Logger';
import { strings } from '../../../../locales/i18n';
import RecoverySetupProgressBottomSheet from '../shared/RecoverySetupProgressBottomSheet';
import RecoverySyncFailedBottomSheet from '../shared/RecoverySyncFailedBottomSheet';

type RecoverySyncPhase = 'idle' | 'running' | 'hidden';
type RecoveryProgressCopy = 'setup' | 'update';

interface RecoverySyncFailure {
  copy: RecoveryProgressCopy;
  errorCode: string;
}

// iOS drops a modal presented while another one is still being dismissed.
const MODAL_SETTLE_MS = 300;

const waitForModalsToSettle = async (): Promise<void> =>
  Platform.OS === 'ios'
    ? new Promise<void>((resolve) => setTimeout(resolve, MODAL_SETTLE_MS))
    : Promise.resolve();

interface RecoverySync {
  /**
   * Runs best-effort recovery sync for a newly enrolled method. A failure is
   * logged and shown to the user with its error code; it never rejects.
   */
  syncRecovery: (method: MfaMethod, reason: MfaReason) => Promise<void>;
  /**
   * Removes a passkey from recovery before it is removed from Auth; rejects on
   * failure, and the passkey must then be kept.
   */
  removeRecoveryPasskey: (
    credentialId: string,
    verifyMfa: () => Promise<unknown>,
  ) => Promise<void>;
  /** The progress sheet; render it in the screen. */
  recoverySheets: ReactNode;
}

/**
 * Keeps passwordless recovery in step with enrolled and removed methods, behind
 * a progress sheet. The sheet steps aside while the user verifies.
 */
const useRecoverySync = (): RecoverySync => {
  const isMfaRecoveryEnabled = useSelector(selectMfaRecoveryEnabled);
  const { verifyOrEnroll } = useMfa();
  const [phase, setPhase] = useState<RecoverySyncPhase>('idle');
  const [progressCopy, setProgressCopy] =
    useState<RecoveryProgressCopy>('setup');
  const [failure, setFailure] = useState<RecoverySyncFailure | undefined>(
    undefined,
  );
  const isMounted = useRef(true);
  const pendingShowTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  const clearPendingShow = useCallback(() => {
    if (pendingShowTimer.current !== undefined) {
      clearTimeout(pendingShowTimer.current);
      pendingShowTimer.current = undefined;
    }
  }, []);

  useEffect(() => {
    isMounted.current = true;
    return (): void => {
      isMounted.current = false;
      clearPendingShow();
    };
  }, [clearPendingShow]);

  const showPhase = useCallback(
    (next: RecoverySyncPhase) => {
      clearPendingShow();
      if (isMounted.current) {
        setPhase(next);
      }
    },
    [clearPendingShow],
  );

  const startProgress = useCallback(
    (copy: RecoveryProgressCopy) => {
      clearPendingShow();
      if (isMounted.current) {
        setProgressCopy(copy);
      }
      if (Platform.OS === 'ios') {
        // The MFA flow modal that just finished may still be dismissing;
        // presenting our Modal immediately causes UIKit to drop it.
        pendingShowTimer.current = setTimeout(() => {
          pendingShowTimer.current = undefined;
          if (isMounted.current) {
            setPhase('running');
          }
        }, MODAL_SETTLE_MS);
      } else {
        showPhase('running');
      }
    },
    [clearPendingShow, showPhase],
  );

  const stepAsideWhile = useCallback(
    <Result,>(fn: () => Promise<Result>) =>
      async (): Promise<Result> => {
        showPhase('hidden');
        await waitForModalsToSettle();
        try {
          const result = await fn();
          showPhase('hidden');
          await waitForModalsToSettle();
          showPhase('running');
          return result;
        } catch (error) {
          showPhase('hidden');
          throw error;
        }
      },
    [showPhase],
  );

  // The sync helpers only call `verifyMfa` when they have work, so start the sheet here.
  const verifyIfNeeded = useCallback(
    (verify: () => Promise<unknown>, copy: RecoveryProgressCopy) =>
      async (): Promise<void> => {
        startProgress(copy);
        if (await mobileMfaControllerAdapter.getVerificationToken()) {
          return;
        }
        await stepAsideWhile(verify)();
      },
    [startProgress, stepAsideWhile],
  );

  const syncRecovery = useCallback(
    async (method: MfaMethod, reason: MfaReason): Promise<void> => {
      if (!isMfaRecoveryEnabled) {
        return;
      }
      const isFirstSetup = getMfaRecoveryService().getStatus() === 'NotEnabled';
      const copy: RecoveryProgressCopy = isFirstSetup ? 'setup' : 'update';
      try {
        await syncRecoveryAfterEnroll(method, {
          verifyMfa: verifyIfNeeded(async () => {
            await verifyOrEnroll({
              methods: [method],
              verifyWith: [method],
              reason,
            });
          }, copy),
        });
      } catch (error) {
        Logger.error(
          error instanceof Error ? error : new Error('Recovery sync failed'),
          { tags: { feature: 'mfa', operation: reason.operation } },
        );
        // The verification kit shows its own errors, or the user backed out.
        if (isMounted.current && !(error instanceof MfaFlowError)) {
          setFailure({ copy, errorCode: getMfaRecoveryErrorCode(error) });
        }
      } finally {
        showPhase('idle');
      }
    },
    [isMfaRecoveryEnabled, showPhase, verifyIfNeeded, verifyOrEnroll],
  );

  const removeRecoveryPasskey = useCallback(
    async (
      credentialId: string,
      verifyMfa: () => Promise<unknown>,
    ): Promise<void> => {
      if (!isMfaRecoveryEnabled) {
        return;
      }
      try {
        await removePasskeyFromRecovery(credentialId, {
          verifyMfa: verifyIfNeeded(verifyMfa, 'update'),
        });
      } finally {
        showPhase('idle');
      }
    },
    [isMfaRecoveryEnabled, showPhase, verifyIfNeeded],
  );

  const dismissFailure = useCallback(() => setFailure(undefined), []);

  const recoverySheets: ReactNode = (
    <>
      {phase === 'running' ? (
        <RecoverySetupProgressBottomSheet
          title={
            progressCopy === 'update'
              ? strings('mfa.settings.recovery_update_in_progress_title')
              : undefined
          }
        />
      ) : null}
      {failure ? (
        <RecoverySyncFailedBottomSheet
          title={strings(
            failure.copy === 'update'
              ? 'mfa.settings.recovery_update_failed_title'
              : 'mfa.settings.recovery_setup_failed_title',
          )}
          errorCode={failure.errorCode}
          onClose={dismissFailure}
        />
      ) : null}
    </>
  );

  return { syncRecovery, removeRecoveryPasskey, recoverySheets };
};

export default useRecoverySync;
