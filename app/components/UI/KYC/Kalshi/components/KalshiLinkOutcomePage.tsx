import React from 'react';
import { strings } from '../../../../../../locales/i18n';
import type { KalshiLinkOutcome } from '../kalshiErrors';
import ContinueOnKalshi from './ContinueOnKalshi';
import KalshiStepLayout, { type KalshiStepButton } from './KalshiStepLayout';

interface KalshiLinkOutcomePageProps {
  outcome: KalshiLinkOutcome;
  onBack: () => void;
  /** Sends a new code, which starts the link again. */
  onStartAgain: () => void;
  /**
   * Opens the email field. Only the email step has one, so only it offers a
   * different email.
   */
  onUseDifferentEmail?: () => void;
  /** A new code is on its way. */
  busy?: boolean;
}

/**
 * The page the email code or a vendor MFA call ends on when Kalshi won't go
 * on with this link: Continue on Kalshi for an unfinished account, Start
 * again when the link has to restart, or a stop message. Another email can
 * restart the link, or replace an account another sign-up already holds.
 */
const KalshiLinkOutcomePage = ({
  outcome,
  onBack,
  onStartAgain,
  onUseDifferentEmail,
  busy,
}: KalshiLinkOutcomePageProps) => {
  if (outcome.kind === 'unfinished') {
    return <ContinueOnKalshi onBack={onBack} />;
  }
  const useDifferentEmail: KalshiStepButton | undefined =
    onUseDifferentEmail && {
      label: strings('kyc.kalshi_email_code.use_kalshi_email'),
      onPress: onUseDifferentEmail,
    };
  if (outcome.kind === 'restart') {
    return (
      <KalshiStepLayout
        onBack={onBack}
        title={strings('kyc.kalshi_link_restart.title')}
        body={strings('kyc.kalshi_onboarding.errors.vendor_account_conflict')}
        busy={busy}
        primary={{
          label: strings('kyc.kalshi_link_restart.start_again'),
          onPress: onStartAgain,
        }}
        secondary={useDifferentEmail}
      />
    );
  }
  return (
    <KalshiStepLayout
      onBack={onBack}
      title={strings('kyc.kalshi_vendor_mfa_stop.title')}
      body={outcome.message}
      primary={{
        label: strings('kyc.kalshi_onboarding.back'),
        onPress: onBack,
      }}
      secondary={
        outcome.code === 'vendor_user_id_bound_to_other_user'
          ? useDifferentEmail
          : undefined
      }
    />
  );
};

export default KalshiLinkOutcomePage;
