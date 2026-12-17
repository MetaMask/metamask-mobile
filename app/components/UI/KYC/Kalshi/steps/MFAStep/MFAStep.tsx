import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getMfaErrorCode } from '@metamask/profile-sync-controller/sdk';
import { strings } from '../../../../../../../locales/i18n';
import Engine from '../../../../../../core/Engine';
import KalshiStepLayout from '../../components/KalshiStepLayout';
import { useKalshiAction } from '../../hooks/useKalshiAction';
import { useKalshiMfa, type KalshiMfaSession } from '../../hooks/useKalshiMfa';
import { KALSHI_VENDOR } from '../../kalshiFlow';

interface MFAStepProps {
  mfaSession: KalshiMfaSession;
  /** kyc-api already recorded MFA for this flow. */
  mfaCompleted: boolean;
  onBack: () => void;
}

/**
 * MetaMask MFA, which comes before any session.
 *
 * Opening the flow starts the MetaMask prompt. The confirm copy comes back
 * only when that prompt fails or kyc-api stays on MFA, so the user can try
 * again. Cancelling the prompt leaves the flow. The token stays in the MFA
 * session until the Kalshi email opens the session.
 */
const MFAStep = ({ mfaSession, mfaCompleted, onBack }: MFAStepProps) => {
  const { verify } = useKalshiMfa(mfaSession);
  const { run, busy, error } = useKalshiAction();
  /**
   * kyc-api moved past MFA. Controller state reaches Redux in batches, so the
   * router still shows this page for a moment after the action resolves. The
   * loader stays until the next page replaces it.
   */
  const [movedOn, setMovedOn] = useState(false);
  /** Tracks the saved flag so a retry can see it even from an older render. */
  const mfaCompletedRef = useRef(mfaCompleted);
  mfaCompletedRef.current = mfaCompleted;
  /** The prompt starts once per visit. A retry uses the button. */
  const startedRef = useRef(false);
  /**
   * False after this step unmounts. The MetaMask prompt can still be
   * dismissed after the header back button already left the flow, and that
   * dismissal must not leave again.
   */
  const mountedRef = useRef(true);
  useEffect(
    () => () => {
      mountedRef.current = false;
    },
    [],
  );

  /**
   * Asks MetaMask when this visit has no token yet, then tells kyc-api.
   *
   * A second tap skips MFA. The token is already held, and opening the
   * MetaMask prompt again is what fails after a confirm that did not move
   * the step. When kyc-api still asks for MFA after it was recorded, a
   * session is already open and its capability authorization expired or was
   * wiped. Resuming the session submits fresh authorizations.
   */
  const confirm = useCallback(() => {
    const { VendorOnboardingController } = Engine.context;
    run(async () => {
      try {
        if (!mfaSession.getToken() && !mfaCompletedRef.current) {
          await verify();
        }
      } catch (caught) {
        if (getMfaErrorCode(caught) === 'flow_cancelled') {
          if (mountedRef.current) {
            onBack();
          }
          return;
        }
        throw caught;
      }
      if (!mountedRef.current) {
        return;
      }
      let next = await VendorOnboardingController.recordMfaCompleted({
        vendor: KALSHI_VENDOR,
      });
      if (!mountedRef.current) {
        return;
      }
      if (next.id !== 'mfa') {
        setMovedOn(true);
        return;
      }
      next = await VendorOnboardingController.startSession({
        vendor: KALSHI_VENDOR,
      });
      if (next.id === 'mfa') {
        throw new Error(strings('kyc.kalshi_onboarding.mfa_step_stuck'));
      }
      // The session already exists. The email page takes a held token to mean
      // its start creates the session and sends the code, which a resume does not.
      mfaSession.setToken(undefined);
      setMovedOn(true);
    });
  }, [mfaSession, onBack, run, verify]);

  useEffect(() => {
    if (mfaCompleted || startedRef.current) {
      return;
    }
    startedRef.current = true;
    confirm();
  }, [confirm, mfaCompleted]);

  return (
    <KalshiStepLayout
      onBack={onBack}
      title={strings('kyc.kalshi_onboarding.confirm_with_metamask')}
      body={strings(
        mfaCompleted
          ? 'kyc.kalshi_onboarding.confirm_done_body'
          : 'kyc.kalshi_onboarding.confirm_body',
      )}
      error={error}
      busy={busy}
      loading={(busy || movedOn || !mfaCompleted) && !error}
      primary={{
        label: strings(
          mfaCompleted
            ? 'kyc.kalshi_onboarding.continue'
            : 'kyc.kalshi_onboarding.confirm_with_metamask',
        ),
        onPress: confirm,
      }}
    />
  );
};

export default MFAStep;
