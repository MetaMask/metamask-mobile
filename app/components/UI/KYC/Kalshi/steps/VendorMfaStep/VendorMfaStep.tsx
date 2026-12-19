import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  getKycKalshiErrorCode,
  type KycStepObject,
  type KycMfaChallengeStepMetadata,
} from '@metamask/kyc-controller';
import { strings } from '../../../../../../../locales/i18n';
import Engine from '../../../../../../core/Engine';
import KalshiStepLayout from '../../components/KalshiStepLayout';
import KalshiPhoneCode from '../../KalshiPhoneCode';
import KalshiLinkOutcomePage from '../../components/KalshiLinkOutcomePage';
import { KALSHI_RESEND_COOLDOWN_MS } from '../../KalshiEmailCode';
import { sendCodeWithRetryDialog } from '../../codeNotSentAlert';
import { errorMessage } from '../../hooks/useKalshiAction';
import {
  flushKalshiState,
  KALSHI_VENDOR,
  logKalshiError,
  refreshKalshiStep,
} from '../../kalshiFlow';
import {
  getKalshiLinkOutcome,
  getRetryAfterSeconds,
  isStepStale,
  isVendorRateLimited,
  type KalshiLinkOutcome,
} from '../../kalshiErrors';
import { runKalshiSignedAction } from '../../kalshiVendorRequestSigner';
import {
  getStepMetadata,
  type KycStepMetadata,
} from '../../../utils/stepMetadata';

interface VendorMfaStepProps {
  /**
   * The step's own data, from `step.metadata`: where Kalshi sent the code.
   * Absent until the first code is sent.
   */
  metadata?: KycStepMetadata<'kalshi_mfa_challenge'>;
  onBack: () => void;
}

const SUPPORTED_VENDOR_MFA_METHODS = new Set([
  'sms',
  'email',
  'authenticator-app',
]);

/**
 * Where the code comes from, as the code screen says it. The full number never
 * shows, only the last four digits Kalshi returns.
 *
 * @param challenge - The method and hint Kalshi returned.
 * @returns The description under the title.
 */
const describeChallenge = ({ method, hint }: KycMfaChallengeStepMetadata) => {
  if (method === 'authenticator-app') {
    return strings('kyc.kalshi_vendor_mfa_code.description_authenticator_app');
  }
  if (hint && method === 'sms') {
    return strings('kyc.kalshi_vendor_mfa_code.description_sms', {
      lastFour: hint,
    });
  }
  if (hint && method === 'email') {
    return strings('kyc.kalshi_vendor_mfa_code.description_email', {
      email: hint,
    });
  }
  return strings('kyc.kalshi_vendor_mfa_code.description_no_hint');
};

/**
 * The second code for an email that already has a Kalshi account. Kalshi
 * picks the method, so there is no number to enter.
 *
 * Opening the step without a challenge in its metadata reads the step, then
 * sends the challenge once if kyc-api has none either. The send saves the
 * step with its metadata, so the challenge comes back through `metadata`. A
 * challenge already there (a reopen, another device) shows its screen without
 * sending again. A send that went out without a challenge (kyc-api could not
 * be read after it) shows the code boxes without a hint, and the step is read
 * again for it.
 * Text, email, and authenticator app codes are verified here; authenticator
 * apps generate codes locally so no resend button is shown. Unsupported
 * sign-in methods, such as passkeys, and accounts Kalshi won't link stop here
 * with a message. An account that never finished signing up with Kalshi goes
 * to Continue on Kalshi. When Kalshi's binding changed during the link, the
 * user can start it again. Back goes to the email step.
 */
const VendorMfaStep = ({ metadata: challenge, onBack }: VendorMfaStepProps) => {
  const [resendAvailableAt, setResendAvailableAt] = useState<number>();
  // Codes sent to this challenge, counting one already sent when the step
  // opened. Past one, the resent notice shows.
  const [codesSent, setCodesSent] = useState(() => (challenge ? 1 : 0));
  // True while a code is being sent, Try again included, or the step is read
  // before the first send, so nothing is sent twice.
  const [isSending, setIsSending] = useState(false);
  const [outcome, setOutcome] = useState<KalshiLinkOutcome>();
  /** The code goes out on its own once per visit. */
  const autoSentRef = useRef(false);

  const hasChallenge = challenge !== undefined;
  const isAuthenticatorApp = challenge?.method === 'authenticator-app';

  /**
   * Asks Kalshi for a code, with the retry dialog if it fails. Each attempt
   * is signed anew. A refusal to send again this soon waits out the cooldown
   * without a dialog, and an account Kalshi won't link stops the step.
   *
   * The relay refuses a send within 30 seconds of the last code, so that
   * refusal means a code is out: without a challenge, the code boxes show and
   * the step is read for its hint.
   *
   * @returns Whether the code went out.
   */
  const sendCode = useCallback(
    async (): Promise<boolean> =>
      sendCodeWithRetryDialog(async () => {
        setIsSending(true);
        let step: KycStepObject;
        try {
          step = await runKalshiSignedAction(async () =>
            Engine.context.VendorOnboardingController.sendVendorMfaOtp({
              vendor: KALSHI_VENDOR,
            }),
          );
        } catch (caught) {
          logKalshiError(caught);
          if (isStepStale(caught)) {
            await refreshKalshiStep();
            return false;
          }
          if (isVendorRateLimited(caught)) {
            const retryAfterSeconds = getRetryAfterSeconds(caught);
            setResendAvailableAt(
              Date.now() +
                (retryAfterSeconds === undefined
                  ? KALSHI_RESEND_COOLDOWN_MS
                  : retryAfterSeconds * 1000),
            );
            // A refusal to send again this soon leaves the restart page for
            // the page that waits out the cooldown.
            setOutcome(undefined);
            // Only the relay's own code means Kalshi has a code out. A 429
            // without it, which `isVendorRateLimited` also matches, doesn't.
            if (
              !hasChallenge &&
              getKycKalshiErrorCode(caught) === 'vendor_rate_limited'
            ) {
              setCodesSent((count) => Math.max(count, 1));
              void refreshKalshiStep();
            }
            return false;
          }
          const linkOutcome = getKalshiLinkOutcome(caught);
          if (linkOutcome) {
            setOutcome(linkOutcome);
            return false;
          }
          throw caught;
        } finally {
          setIsSending(false);
        }
        setResendAvailableAt(Date.now() + KALSHI_RESEND_COOLDOWN_MS);
        setCodesSent((count) => count + 1);
        setOutcome(undefined);
        if (!hasChallenge && !getStepMetadata(step, 'kalshi_mfa_challenge')) {
          void refreshKalshiStep();
        }
        return true;
      }, 'vendor_mfa'),
    [hasChallenge],
  );

  // Send code stays off until the cooldown passes. One timeout re-renders at
  // its end: a recurring timer stalls Detox, and the React Compiler caches a
  // `Date.now()` read during render.
  const [cooldownPassedAt, setCooldownPassedAt] = useState<number>();
  useEffect(() => {
    if (resendAvailableAt === undefined) {
      return undefined;
    }
    const id = setTimeout(
      () => setCooldownPassedAt(resendAvailableAt),
      Math.max(0, resendAvailableAt - Date.now()),
    );
    return () => clearTimeout(id);
  }, [resendAvailableAt]);
  const isCoolingDown =
    resendAvailableAt !== undefined && cooldownPassedAt !== resendAvailableAt;

  /**
   * Reads the step while the page shows it is busy, so nothing is sent
   * twice.
   *
   * @returns The step, or `undefined` when the read failed.
   */
  const readStepWhileBusy = useCallback(async () => {
    setIsSending(true);
    try {
      return await refreshKalshiStep();
    } finally {
      setIsSending(false);
    }
  }, []);

  /**
   * Sends a code unless the step read says one already went out or the
   * session moved on. The saved step loses its metadata on restart, so a code
   * already sent only shows up in a fresh read, and sending without one would
   * replace it.
   *
   * @param step - The step just read, or `undefined` when the read failed.
   */
  const sendUnlessSent = useCallback(
    async (step: KycStepObject | undefined) => {
      if (step && step.id !== 'kalshi_mfa_challenge') {
        return;
      }
      if (step && getStepMetadata(step, 'kalshi_mfa_challenge')) {
        setCodesSent((count) => Math.max(count, 1));
        return;
      }
      await sendCode();
    },
    [sendCode],
  );

  // The first code goes out on its own once per visit. A failed read sends
  // nothing and leaves Send code. Leaving the page during the read sends
  // nothing either.
  useEffect(() => {
    if (hasChallenge || autoSentRef.current) {
      return undefined;
    }
    autoSentRef.current = true;
    const visit = new AbortController();
    const sendOnOpen = async () => {
      const step = await readStepWhileBusy();
      if (step && !visit.signal.aborted) {
        await sendUnlessSent(step);
      }
    };
    void sendOnOpen();
    return () => visit.abort();
  }, [hasChallenge, readStepWhileBusy, sendUnlessSent]);

  /** Send code reads the step first, and still sends when the read fails. */
  const sendFromButton = async () => {
    await sendUnlessSent(await readStepWhileBusy());
  };

  /**
   * Starts the link again after Kalshi's binding changed: a new code, unless
   * kyc-api has moved the session to another step. The restart page stays,
   * busy, until the code is out, so a send that fails leaves Start again.
   */
  const startLinkAgain = async () => {
    setResendAvailableAt(undefined);
    const step = await readStepWhileBusy();
    if (step && step.id !== 'kalshi_mfa_challenge') {
      return;
    }
    await sendCode();
  };

  /**
   * Checks the code. The step it ends on is saved, so the router shows the
   * next page without a read here.
   *
   * A failure Kalshi didn't name may come after the code was accepted (the
   * step could not be read after it), so the step is read and routes on its
   * own if it moved. Only a step still on the code shows the error.
   *
   * @param code - The code typed under the boxes.
   * @returns The message to show under the boxes if Kalshi refused it.
   */
  const verifyCode = async (code: string): Promise<string | undefined> => {
    try {
      await runKalshiSignedAction(async () =>
        Engine.context.VendorOnboardingController.verifyVendorMfaOtp({
          vendor: KALSHI_VENDOR,
          code,
        }),
      );
      flushKalshiState();
      return undefined;
    } catch (caught) {
      logKalshiError(caught);
      if (isStepStale(caught)) {
        await refreshKalshiStep();
        return undefined;
      }
      if (getKycKalshiErrorCode(caught) === undefined) {
        const step = await refreshKalshiStep();
        return step && step.id !== 'kalshi_mfa_challenge'
          ? undefined
          : errorMessage(caught);
      }
      const linkOutcome = getKalshiLinkOutcome(caught);
      if (linkOutcome) {
        setOutcome(linkOutcome);
        return undefined;
      }
      const errorCode = getKycKalshiErrorCode(caught);
      if (
        isAuthenticatorApp &&
        (errorCode === 'otp_incorrect' || errorCode === 'otp_expired')
      ) {
        return strings(
          'kyc.kalshi_vendor_mfa_code.authenticator_app_code_incorrect',
        );
      }
      return errorMessage(caught);
    }
  };

  if (outcome) {
    return (
      <KalshiLinkOutcomePage
        outcome={outcome}
        onBack={onBack}
        busy={isSending}
        onStartAgain={() => {
          void startLinkAgain();
        }}
      />
    );
  }

  if (!challenge && codesSent === 0) {
    return (
      <KalshiStepLayout
        onBack={onBack}
        title={strings('kyc.kalshi_vendor_mfa_send.title')}
        body={strings('kyc.kalshi_vendor_mfa_send.description')}
        loading={isSending}
        busy={isSending}
        primary={{
          label: strings('kyc.kalshi_vendor_mfa_send.send_code'),
          isDisabled: isCoolingDown,
          onPress: () => {
            void sendFromButton();
          },
        }}
      />
    );
  }

  if (challenge && !SUPPORTED_VENDOR_MFA_METHODS.has(challenge.method)) {
    return (
      <KalshiStepLayout
        onBack={onBack}
        title={strings('kyc.kalshi_vendor_mfa_unsupported.title')}
        body={strings('kyc.kalshi_vendor_mfa_unsupported.other')}
        primary={{
          label: strings('kyc.kalshi_onboarding.back'),
          onPress: onBack,
        }}
      />
    );
  }

  return (
    <KalshiPhoneCode
      description={
        challenge
          ? describeChallenge(challenge)
          : strings('kyc.kalshi_vendor_mfa_code.description_no_hint')
      }
      operation="ukyc.kalshi.verifyVendorMfa"
      method={isAuthenticatorApp ? 'totp' : 'email_otp'}
      codesSent={codesSent}
      resendAvailableAt={resendAvailableAt}
      isSending={isSending}
      onSubmit={verifyCode}
      onResend={
        isAuthenticatorApp
          ? undefined
          : async () => {
              await sendCode();
            }
      }
      onBack={onBack}
    />
  );
};

export default VendorMfaStep;
