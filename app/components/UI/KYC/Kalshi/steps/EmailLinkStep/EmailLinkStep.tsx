import React, { useEffect, useState } from 'react';
import { strings } from '../../../../../../../locales/i18n';
import Engine from '../../../../../../core/Engine';
import KalshiStepInput from '../../components/KalshiStepInput';
import KalshiStepLayout from '../../components/KalshiStepLayout';
import { useKalshiAction } from '../../hooks/useKalshiAction';
import { useKalshiMfa, type KalshiMfaSession } from '../../hooks/useKalshiMfa';
import { KALSHI_VENDOR, logKalshiError } from '../../kalshiFlow';
import { runKalshiSignedAction } from '../../kalshiVendorRequestSigner';

interface EmailLinkStepProps {
  mfaSession: KalshiMfaSession;
  onBack: () => void;
}

/**
 * The Kalshi email and its code, one kyc-api step. The email field shows
 * until the code was sent from this page, because the address is what opens
 * the session, and again when the user goes back to change it.
 */
const EmailLinkStep = ({ mfaSession, onBack }: EmailLinkStepProps) => {
  const { ensureToken } = useKalshiMfa(mfaSession);
  const { run, busy, error } = useKalshiAction();
  const [emailSent, setEmailSent] = useState(false);
  const [editingEmail, setEditingEmail] = useState(false);
  const [input, setInput] = useState('');
  const showCode = emailSent && !editingEmail;
  const { VendorOnboardingController } = Engine.context;

  // The code starts empty. The email starts with the MetaMask email, or the
  // last one sent, and can be changed.
  useEffect(() => {
    setInput(showCode ? '' : (mfaSession.getEmail() ?? ''));
  }, [mfaSession, showCode]);

  // The relay opens the Kalshi account with the verified MetaMask email, so
  // that is what the field starts with. The page can open long after MFA ran,
  // so it asks for the email instead of remembering it from MFA.
  useEffect(() => {
    if (showCode || mfaSession.getEmail()) {
      return undefined;
    }
    let cancelled = false;
    VendorOnboardingController.getPartnerEmail({ vendor: KALSHI_VENDOR })
      .then((email) => {
        if (cancelled || !email || mfaSession.getEmail()) {
          return;
        }
        mfaSession.setEmail(email);
        setInput((typed) => typed || email);
      })
      .catch(logKalshiError);
    return () => {
      cancelled = true;
    };
  }, [VendorOnboardingController, mfaSession, showCode]);

  /**
   * Signs `users/link` for the address. Before a session exists this opens
   * it, with the enrollment intent, and the address has to be the verified
   * MetaMask email: the relay rejects any other. Once the code was sent it
   * sends a new code on the same session. After the flow was opened again the
   * phone cannot tell whether a session exists, so `startSession` resumes the
   * one the step carries or opens a new one.
   */
  const sendEmailCode = (email: string) =>
    run(async () => {
      if (emailSent) {
        await runKalshiSignedAction(async () =>
          VendorOnboardingController.sendEmailOtp({
            vendor: KALSHI_VENDOR,
            email,
          }),
        );
      } else {
        const aal2Token = await ensureToken();
        await runKalshiSignedAction(async () =>
          VendorOnboardingController.startSession({
            vendor: KALSHI_VENDOR,
            aal2Token,
            email,
          }),
        );
        mfaSession.setToken(undefined);
      }
      setEmailSent(true);
      setEditingEmail(false);
      mfaSession.setEmail(email);
    });

  const verifyCode = () =>
    run(async () =>
      runKalshiSignedAction(async () =>
        VendorOnboardingController.verifyEmailOtp({
          vendor: KALSHI_VENDOR,
          code: input.trim(),
        }),
      ),
    );

  const editEmail = () => setEditingEmail(true);

  /** Sends the code again to the address last sent. */
  const resendCode = () => {
    const email = mfaSession.getEmail();
    if (email) {
      sendEmailCode(email);
    } else {
      editEmail();
    }
  };

  const isEmpty = input.trim().length === 0;

  return showCode ? (
    <KalshiStepLayout
      onBack={onBack}
      title={strings('kyc.kalshi_onboarding.email_code_title')}
      body={strings('kyc.kalshi_onboarding.email_code_body')}
      error={error}
      busy={busy}
      primary={{
        label: strings('kyc.kalshi_onboarding.verify_email'),
        onPress: verifyCode,
        isDisabled: isEmpty,
      }}
      tertiary={{
        label: strings('kyc.kalshi_onboarding.send_new_code'),
        onPress: resendCode,
      }}
      secondary={{
        label: strings('kyc.kalshi_onboarding.use_another_email'),
        onPress: editEmail,
      }}
    >
      <KalshiStepInput
        value={input}
        onChangeText={setInput}
        placeholder="888888"
        keyboardType="number-pad"
      />
    </KalshiStepLayout>
  ) : (
    <KalshiStepLayout
      onBack={onBack}
      title={strings('kyc.kalshi_onboarding.email_title')}
      body={strings('kyc.kalshi_onboarding.email_body')}
      error={error}
      busy={busy}
      primary={{
        label: strings('kyc.kalshi_onboarding.continue'),
        onPress: () => sendEmailCode(input.trim()),
        isDisabled: isEmpty,
      }}
    >
      <KalshiStepInput
        value={input}
        onChangeText={setInput}
        placeholder="you@example.com"
        keyboardType="email-address"
      />
    </KalshiStepLayout>
  );
};

export default EmailLinkStep;
