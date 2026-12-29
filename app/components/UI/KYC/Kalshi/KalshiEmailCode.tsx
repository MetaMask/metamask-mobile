import React, { useCallback, useRef, useState } from 'react';
import CodeStep from '../../../Views/Mfa/MfaFlowHost/steps/CodeStep';
import { maskEmail } from '../../../Views/Mfa/labels';
import { strings } from '../../../../../locales/i18n';
import type {
  MfaFlowAction,
  MfaFlowState,
  MfaFlowStep,
  MfaReason,
} from '../../../../util/identity/mfa/engine/types';
import KalshiOtpLayout from './KalshiOtpLayout';

const REASON: MfaReason = {
  operation: 'ukyc.kalshi.verifyEmail',
  presentation: 'card',
};

/** How long "Resend code" stays off after each code goes out. */
export const KALSHI_RESEND_COOLDOWN_MS = 30 * 1000;

interface KalshiEmailCodeProps {
  email?: string;
  isCodeSent: boolean;
  isSending: boolean;
  /** When "Resend code" turns on again. */
  resendAvailableAt?: number;
  onSubmit: (code: string) => Promise<string | undefined>;
  onResend: () => Promise<boolean>;
  onUseDifferentEmail?: () => void;
  onBack: () => void;
}

/** Kalshi's email code screen: MFA's code entry under the Kalshi logo. */
const KalshiEmailCode = ({
  email,
  isCodeSent,
  isSending,
  resendAvailableAt,
  onSubmit,
  onResend,
  onUseDifferentEmail,
  onBack,
}: KalshiEmailCodeProps) => {
  const [isVerifying, setIsVerifying] = useState(false);
  const [refusedMessage, setRefusedMessage] = useState<string>();
  const [resentCount, setResentCount] = useState(0);

  // Keep onAction stable: CodeStep resubmits when it changes on a full code.
  const latest = useRef({ onSubmit, onResend, isCodeSent });
  latest.current = { onSubmit, onResend, isCodeSent };

  const onAction = useCallback((action: MfaFlowAction) => {
    if (action.type === 'submitCode') {
      // Clear first so a repeated refusal shows its message again.
      setRefusedMessage(undefined);
      setIsVerifying(true);
      void latest.current
        .onSubmit(action.code)
        .then(setRefusedMessage)
        .finally(() => setIsVerifying(false));
      return;
    }
    if (action.type === 'resend') {
      setRefusedMessage(undefined);
      const wasSent = latest.current.isCodeSent;
      void latest.current.onResend().then((sent) => {
        // The first send is not a new code, so it shows no notice.
        if (sent && wasSent) {
          setResentCount((count) => count + 1);
        }
      });
    }
  }, []);

  const step: Extract<MfaFlowStep, { name: 'otp' }> = {
    name: 'otp',
    purpose: 'verify',
    method: 'email_otp',
    email,
    // The code is sent on open, so the button always reads "Resend code".
    codeSent: true,
  };
  const state: MfaFlowState = {
    step,
    busy: isVerifying || isSending,
    resendAvailableAt,
    error: refusedMessage ? 'invalid_code' : undefined,
    codeResent: resentCount > 0,
    progress: { current: 1, total: 1 },
  };

  return (
    <KalshiOtpLayout onBack={onBack}>
      <CodeStep
        // A new code clears the boxes.
        key={resentCount}
        step={step}
        state={state}
        reason={REASON}
        onAction={onAction}
        overrides={{
          title: strings('kyc.kalshi_email_code.title'),
          description: email
            ? strings('kyc.kalshi_email_code.description', {
                email: maskEmail(email),
              })
            : undefined,
          errorMessage: refusedMessage,
          // The MetaMask code arrives by email just before Kalshi's, and the
          // keyboard would offer it here.
          disableAutofill: true,
          secondaryAction: onUseDifferentEmail
            ? {
                label: strings('kyc.kalshi_email_code.use_kalshi_email'),
                onPress: onUseDifferentEmail,
              }
            : undefined,
        }}
      />
    </KalshiOtpLayout>
  );
};

export default KalshiEmailCode;
