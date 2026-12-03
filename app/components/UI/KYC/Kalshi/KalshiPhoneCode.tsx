import React, { useCallback, useRef, useState } from 'react';
import CodeStep from '../../../Views/Mfa/MfaFlowHost/steps/CodeStep';
import { strings } from '../../../../../locales/i18n';
import type {
  MfaFlowAction,
  MfaFlowState,
  MfaFlowStep,
  MfaReason,
} from '../../../../util/identity/mfa/engine/types';
import KalshiOtpLayout from './KalshiOtpLayout';

const REASON: MfaReason = {
  operation: 'ukyc.kalshi.verifyPhone',
  presentation: 'card',
};

interface KalshiPhoneCodeProps {
  /** The number the code went to, as the user entered it. */
  phoneNumber: string;
  /** When "Resend code" turns on again. */
  resendAvailableAt?: number;
  /** Checks the code. Resolves a message to show if Kalshi refuses it. */
  onSubmit: (code: string) => Promise<string | undefined>;
  /** Sends a new code. Resolves whether it went out. */
  onResend: () => Promise<boolean>;
  onBack: () => void;
}

/** Kalshi's phone code screen: MFA's code entry under the Kalshi logo. */
const KalshiPhoneCode = ({
  phoneNumber,
  resendAvailableAt,
  onSubmit,
  onResend,
  onBack,
}: KalshiPhoneCodeProps) => {
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [refusedMessage, setRefusedMessage] = useState<string>();
  const [resentCount, setResentCount] = useState(0);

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
      setIsResending(true);
      void latest.current
        .onResend()
        .then((sent) => {
          if (sent) {
            setResentCount((count) => count + 1);
          }
        })
        .finally(() => setIsResending(false));
    }
  }, []);

  const step: Extract<MfaFlowStep, { name: 'otp' }> = {
    name: 'otp',
    purpose: 'verify',
    method: 'email_otp',
    // The code went out before this screen opened.
    codeSent: true,
  };
  const state: MfaFlowState = {
    step,
    busy: isVerifying || isResending,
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
        partner={{
          title: strings('kyc.kalshi_phone_code.title'),
          description: strings('kyc.kalshi_phone_code.description', {
            phoneNumber,
          }),
          errorMessage: refusedMessage,
        }}
      />
    </KalshiOtpLayout>
  );
};

export default KalshiPhoneCode;
