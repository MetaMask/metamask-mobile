import React, { useRef, useState } from 'react';
import { strings } from '../../../../../../../locales/i18n';
import Engine from '../../../../../../core/Engine';
import KalshiStepLayout from '../../components/KalshiStepLayout';
import { useKalshiAction } from '../../hooks/useKalshiAction';
import { useKalshiMfa, type KalshiMfaSession } from '../../hooks/useKalshiMfa';
import { KALSHI_VENDOR } from '../../kalshiFlow';

interface ConfirmStepProps {
  mfaSession: KalshiMfaSession;
  /** kyc-api already recorded MFA for this flow. */
  mfaCompleted: boolean;
  onBack: () => void;
}

/**
 * MetaMask MFA, which comes before any session. The token stays in the MFA
 * session until the Kalshi email opens the session, and kyc-api is told MFA
 * is done so the next step is the terms.
 */
const ConfirmStep = ({
  mfaSession,
  mfaCompleted,
  onBack,
}: ConfirmStepProps) => {
  const { verify } = useKalshiMfa(mfaSession);
  const { run, busy, error } = useKalshiAction();
  /**
   * Set once kyc-api moved on to the terms. The step arrives from the
   * controller a moment after the action ends, so the loader stays until the
   * router shows the terms.
   */
  const [advancing, setAdvancing] = useState(false);
  /** Tracks the saved flag so a retry can see it even from an older render. */
  const mfaCompletedRef = useRef(mfaCompleted);
  mfaCompletedRef.current = mfaCompleted;
  const { VendorOnboardingController } = Engine.context;

  /**
   * A second tap skips MFA. The token is already held, and opening the
   * MetaMask prompt again is what fails after a confirm that did not move the
   * step.
   */
  const recordMfa = async () => {
    if (!mfaSession.getToken() && !mfaCompletedRef.current) {
      await verify();
    }
    return VendorOnboardingController.recordMfaCompleted({
      vendor: KALSHI_VENDOR,
    });
  };

  /**
   * When kyc-api still asks for MFA after it was recorded, a session is
   * already open and its capability authorization expired or was wiped.
   * Resuming the session submits fresh authorizations.
   */
  const confirm = () =>
    run(async () => {
      let next = await recordMfa();
      if (next === 'mfa') {
        next = await VendorOnboardingController.startSession({
          vendor: KALSHI_VENDOR,
        });
      }
      if (next === 'mfa') {
        throw new Error(strings('kyc.kalshi_onboarding.mfa_step_stuck'));
      }
      if (next === 'terms') {
        setAdvancing(true);
      }
    });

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
      loading={busy || advancing}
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

export default ConfirmStep;
