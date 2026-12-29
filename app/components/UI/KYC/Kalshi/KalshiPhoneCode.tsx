import React, { useCallback, useMemo, useRef, useState } from 'react';
import CodeStep from '../../../Views/Mfa/MfaFlowHost/steps/CodeStep';
import { strings } from '../../../../../locales/i18n';
import type {
  MfaFlowAction,
  MfaFlowState,
  MfaFlowStep,
  MfaReason,
} from '../../../../util/identity/mfa/engine/types';
import KalshiOtpLayout from './KalshiOtpLayout';

interface KalshiPhoneCodeProps {
  /** Where the code went, under the title. */
  description: string;
  /** The MFA operation the code entry reports. */
  operation?: MfaReason['operation'];
  /**
   * The OTP method for `CodeStep`. `'totp'` hides the resend button and resent
   * notice because authenticator app codes are generated on the user's device.
   */
  method?: Extract<MfaFlowStep, { name: 'otp' }>['method'];
  /**
   * How many codes have gone to this number. Past one, the resent notice
   * shows, and the boxes clear, so the new code is typed fresh.
   */
  codesSent: number;
  /** When "Resend code" turns on again. */
  resendAvailableAt?: number;
  /** A code is being texted, so Verify and Resend wait. */
  isSending: boolean;
  /** Checks the code. Resolves a message to show if Kalshi refuses it. */
  onSubmit: (code: string) => Promise<string | undefined>;
  /** Sends a new code. The caller shows any failure and counts the send. */
  onResend?: () => Promise<void>;
  onBack: () => void;
}

/**
 * Kalshi's texted, emailed, or authenticator app code screen after the email:
 * MFA's code entry under the Kalshi logo. The new-account phone code and an
 * existing account's second code both use it.
 */
const KalshiPhoneCode = ({
  description,
  operation = 'ukyc.kalshi.verifyPhone',
  method = 'email_otp',
  codesSent,
  resendAvailableAt,
  isSending,
  onSubmit,
  onResend,
  onBack,
}: KalshiPhoneCodeProps) => {
  const reason = useMemo<MfaReason>(
    () => ({ operation, presentation: 'card' }),
    [operation],
  );
  const [isVerifying, setIsVerifying] = useState(false);
  const [refusedMessage, setRefusedMessage] = useState<string>();

  // Keep onAction stable: CodeStep resubmits when it changes on a full code.
  const latest = useRef({ onSubmit, onResend });
  latest.current = { onSubmit, onResend };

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
      void latest.current.onResend?.();
    }
  }, []);

  const step: Extract<MfaFlowStep, { name: 'otp' }> = {
    name: 'otp',
    purpose: 'verify',
    method,
    // The code went out before this screen opened, or lives on the user's
    // authenticator app.
    codeSent: true,
  };
  const state: MfaFlowState = {
    step,
    busy: isVerifying || isSending,
    resendAvailableAt,
    error: refusedMessage ? 'invalid_code' : undefined,
    codeResent: method !== 'totp' && codesSent > 1,
    progress: { current: 1, total: 1 },
  };

  return (
    <KalshiOtpLayout onBack={onBack}>
      <CodeStep
        // A new code clears the boxes.
        key={codesSent}
        step={step}
        state={state}
        reason={reason}
        onAction={onAction}
        overrides={{
          title: strings('kyc.kalshi_phone_code.title'),
          description,
          errorMessage: refusedMessage,
        }}
      />
    </KalshiOtpLayout>
  );
};

export default KalshiPhoneCode;
