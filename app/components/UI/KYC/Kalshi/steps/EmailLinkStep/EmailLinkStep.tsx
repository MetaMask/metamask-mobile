import React, { useEffect, useRef, useState } from 'react';
import {
  Box,
  BoxAlignItems,
  BoxJustifyContent,
} from '@metamask/design-system-react-native';
import { getMfaErrorCode } from '@metamask/profile-sync-controller/sdk';
import Engine from '../../../../../../core/Engine';
import KalshiEmailCode, {
  KALSHI_RESEND_COOLDOWN_MS,
} from '../../KalshiEmailCode';
import { KalshiOnboardingTestIds } from '../../KalshiOnboarding.testIds';
import KalshiEmailEntry from '../../KalshiEmailEntry';
import KalshiOtpLayout from '../../KalshiOtpLayout';
import VbaFoxLoader from '../../../../Ramp/Views/VirtualBankAccount/VbaFoxLoader';
import { sendCodeWithRetryDialog } from '../../codeNotSentAlert';
import {
  getKalshiEmailCodeSentAt,
  markKalshiEmailCodeSent,
} from '../../kalshiEmailCodeSent';
import { errorMessage } from '../../hooks/useKalshiAction';
import { useKalshiMfa, type KalshiMfaSession } from '../../hooks/useKalshiMfa';
import {
  KALSHI_VENDOR,
  logKalshiError,
  refreshKalshiStep,
} from '../../kalshiFlow';
import {
  isAal2TokenRequiredError,
  shouldRefreshAfter,
} from '../../kalshiErrors';
import { runKalshiSignedAction } from '../../kalshiVendorRequestSigner';

interface EmailLinkStepProps {
  mfaSession: KalshiMfaSession;
  onBack: () => void;
}

interface SendOptions {
  /** Whether MetaMask may be asked to confirm again when no session exists. */
  canAskMetaMask?: boolean;
}

/**
 * The Kalshi email and its code, one kyc-api step. The first code goes to the
 * verified MetaMask email as soon as the page opens, and only that one: after
 * that, "Resend code" is the only way to send another, also when the page is
 * opened again in the same app run. "Use another email" opens the email field.
 */
const EmailLinkStep = ({ mfaSession, onBack }: EmailLinkStepProps) => {
  const { verify } = useKalshiMfa(mfaSession);
  const { VendorOnboardingController } = Engine.context;
  const [emailSent, setEmailSent] = useState(
    () => getKalshiEmailCodeSentAt() !== undefined,
  );
  const [editingEmail, setEditingEmail] = useState(false);
  const [codeEmail, setCodeEmail] = useState<string | undefined>(() =>
    mfaSession.getEmail(),
  );
  const [emailChecked, setEmailChecked] = useState(false);
  const [isSendingCode, setIsSendingCode] = useState(false);
  const [resendAvailableAt, setResendAvailableAt] = useState<
    number | undefined
  >(() => {
    const sentAt = getKalshiEmailCodeSentAt();
    return sentAt === undefined
      ? undefined
      : sentAt + KALSHI_RESEND_COOLDOWN_MS;
  });
  const autoSendTried = useRef(false);

  // The page can open long after MFA ran, so the address is read from
  // MetaMask Auth when the session does not hold one.
  useEffect(() => {
    if (mfaSession.getEmail()) {
      setEmailChecked(true);
      return undefined;
    }
    let cancelled = false;
    VendorOnboardingController.getPartnerEmail({ vendor: KALSHI_VENDOR })
      .then((email) => {
        if (cancelled || !email || mfaSession.getEmail()) {
          return;
        }
        mfaSession.setEmail(email);
        setCodeEmail(email);
      })
      .catch(logKalshiError)
      .finally(() => {
        if (!cancelled) {
          setEmailChecked(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [VendorOnboardingController, mfaSession]);

  /**
   * Runs a controller action. A flow that was cancelled stops quietly, and a
   * step that moved on is refreshed. Any other failure is thrown to the caller.
   *
   * @returns Whether the action ran to the end.
   */
  const runQuietly = async (
    action: () => Promise<unknown>,
  ): Promise<boolean> => {
    try {
      await action();
      return true;
    } catch (caught) {
      if (getMfaErrorCode(caught) === 'flow_cancelled') {
        return false;
      }
      logKalshiError(caught);
      if (shouldRefreshAfter(caught)) {
        await refreshKalshiStep();
        return false;
      }
      throw caught;
    }
  };

  const startSessionWithEmail = async (
    email: string,
    aal2Token?: string,
  ): Promise<void> =>
    runKalshiSignedAction(async () =>
      VendorOnboardingController.startSession({
        vendor: KALSHI_VENDOR,
        ...(aal2Token && { aal2Token }),
        email,
      }),
    );

  /**
   * The first send opens the session, or resumes the one kyc-api already has.
   * Without a held MFA token, and when no session exists, MetaMask has to
   * confirm the user again: that only happens when `canAskMetaMask` is set,
   * so opening the page never shows MetaMask's prompt on top of it. Later
   * sends ask Kalshi for a new code on the same session. Throws when Kalshi
   * refuses the email.
   *
   * @returns Whether the code went out.
   */
  const sendEmailCode = async (
    email: string,
    { canAskMetaMask = true }: SendOptions = {},
  ): Promise<boolean> => {
    let sent = false;
    const completed = await runQuietly(async () => {
      if (emailSent) {
        await runKalshiSignedAction(async () =>
          VendorOnboardingController.sendEmailOtp({
            vendor: KALSHI_VENDOR,
            email,
          }),
        );
      } else {
        const heldToken = mfaSession.getToken();
        if (heldToken) {
          await startSessionWithEmail(email, heldToken);
          mfaSession.setToken(undefined);
        } else {
          try {
            await startSessionWithEmail(email);
          } catch (caught) {
            if (!isAal2TokenRequiredError(caught)) {
              throw caught;
            }
            if (!canAskMetaMask) {
              return;
            }
            await startSessionWithEmail(email, await verify());
            mfaSession.setToken(undefined);
          }
        }
      }
      sent = true;
      const now = Date.now();
      markKalshiEmailCodeSent(now);
      setResendAvailableAt(now + KALSHI_RESEND_COOLDOWN_MS);
      setEmailSent(true);
      setEditingEmail(false);
      setCodeEmail(email);
      mfaSession.setEmail(email);
    });
    return completed && sent;
  };

  /** Sends with the spinner on, and the retry dialog if it fails. */
  const sendCodeToCodeEmail = async (
    options?: SendOptions,
  ): Promise<boolean> => {
    const email = codeEmail;
    if (!email) {
      return false;
    }
    return sendCodeWithRetryDialog(async () => {
      setIsSendingCode(true);
      try {
        return await sendEmailCode(email, options);
      } finally {
        setIsSendingCode(false);
      }
    });
  };

  // The first code goes out as soon as the code page opens. Once a code was
  // sent in this app run, the page does not send another on its own. The ref
  // makes sure it is tried once, however often the effect runs.
  useEffect(() => {
    if (editingEmail || emailSent || autoSendTried.current || !codeEmail) {
      return;
    }
    autoSendTried.current = true;
    void sendCodeToCodeEmail({ canAskMetaMask: false });
    // The send is not memoized: it only has to run for the first code this
    // page opens with, so it is left out of the dependencies on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingEmail, emailSent, codeEmail]);

  /**
   * Sends to an address typed on the email page.
   *
   * @returns The message to show under the field if Kalshi refused it.
   */
  const sendCodeToOtherEmail = async (
    email: string,
  ): Promise<string | undefined> => {
    try {
      await sendEmailCode(email);
      return undefined;
    } catch (caught) {
      return errorMessage(caught);
    }
  };

  /**
   * Checks the code.
   *
   * @returns The message to show under the boxes if Kalshi refused it.
   */
  const verifyEmailCode = async (code: string): Promise<string | undefined> => {
    try {
      await runQuietly(async () =>
        runKalshiSignedAction(async () =>
          VendorOnboardingController.verifyEmailOtp({
            vendor: KALSHI_VENDOR,
            code,
          }),
        ),
      );
      return undefined;
    } catch (caught) {
      return errorMessage(caught);
    }
  };

  if (editingEmail && codeEmail !== undefined) {
    return (
      <KalshiEmailEntry
        initialEmail={codeEmail}
        onSend={sendCodeToOtherEmail}
        onBack={() => setEditingEmail(false)}
      />
    );
  }

  if (!codeEmail) {
    // The MetaMask email is still being read, or it could not be read, in
    // which case the user types the address.
    return emailChecked ? (
      <KalshiEmailEntry onSend={sendCodeToOtherEmail} onBack={onBack} />
    ) : (
      <KalshiOtpLayout onBack={onBack}>
        <Box
          alignItems={BoxAlignItems.Center}
          justifyContent={BoxJustifyContent.Center}
          twClassName="flex-1"
        >
          <VbaFoxLoader testID={KalshiOnboardingTestIds.LOADER} />
        </Box>
      </KalshiOtpLayout>
    );
  }

  return (
    <KalshiEmailCode
      key={codeEmail}
      email={codeEmail}
      isCodeSent={emailSent}
      isSending={isSendingCode}
      resendAvailableAt={resendAvailableAt}
      onSubmit={verifyEmailCode}
      onResend={async () => sendCodeToCodeEmail()}
      onUseDifferentEmail={() => setEditingEmail(true)}
      onBack={onBack}
    />
  );
};

export default EmailLinkStep;
