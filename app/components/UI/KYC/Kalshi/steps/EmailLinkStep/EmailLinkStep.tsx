import React, { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import {
  Box,
  BoxAlignItems,
  BoxJustifyContent,
} from '@metamask/design-system-react-native';
import { getMfaErrorCode } from '@metamask/profile-sync-controller/sdk';
import { strings } from '../../../../../../../locales/i18n';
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
  flushKalshiState,
  KALSHI_VENDOR,
  logKalshiError,
  refreshKalshiStep,
} from '../../kalshiFlow';
import {
  describeKalshiError,
  getKalshiLinkOutcome,
  isAal2TokenRequiredError,
  isStepStale,
  type KalshiLinkOutcome,
} from '../../kalshiErrors';
import KalshiLinkOutcomePage from '../../components/KalshiLinkOutcomePage';
import { runKalshiSignedAction } from '../../kalshiVendorRequestSigner';

interface EmailLinkStepProps {
  mfaSession: KalshiMfaSession;
  onBack: () => void;
  /** Runs once kyc-api took a code, or said the session moved on. */
  onVerified?: () => void;
  /**
   * The user came back here from the vendor MFA code, so the email code has
   * already been used. The page opens on the code boxes and sends nothing
   * until the user asks, because a new code starts the link over.
   */
  reopened?: boolean;
}

interface SendOptions {
  /** Whether MetaMask may be asked to confirm if no session exists. */
  canAskMetaMask?: boolean;
}

/** Wraps a failure from `startSession` so it gets its own alert. */
class StartSessionError extends Error {
  readonly cause: unknown;

  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : 'Failed to start session');
    this.name = 'StartSessionError';
    this.cause = cause;
  }
}

const showStartSessionErrorAlert = (
  error: unknown,
  onRetry: () => void,
): void => {
  Alert.alert(
    strings('kyc.kalshi_session_start_failed.title'),
    describeKalshiError(error) ??
      strings('kyc.kalshi_session_start_failed.description'),
    [
      {
        text: strings('kyc.kalshi_session_start_failed.cancel'),
        style: 'cancel',
      },
      {
        text: strings('kyc.kalshi_session_start_failed.try_again'),
        style: 'default',
        isPreferred: true,
        onPress: onRetry,
      },
    ],
  );
};

/**
 * The Kalshi email step. The first code goes to the verified MetaMask email
 * when the page opens. Later codes need "Resend code", even after reopening.
 *
 * A code Kalshi accepts for an account it won't link stops here with a
 * message. An account that never finished signing up goes to Continue on
 * Kalshi. When Kalshi's binding changed during the link, the link starts
 * again with a new code, to this email or another one.
 */
const EmailLinkStep = ({
  mfaSession,
  onBack,
  onVerified,
  reopened = false,
}: EmailLinkStepProps) => {
  const { verify } = useKalshiMfa(mfaSession);
  const { VendorOnboardingController } = Engine.context;
  const [emailSent, setEmailSent] = useState(
    () => reopened || getKalshiEmailCodeSentAt() !== undefined,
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
  const [outcome, setOutcome] = useState<KalshiLinkOutcome>();

  // Read the verified email from MetaMask Auth when the session lacks one.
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
   * Runs an action. Quiet on cancel, refreshes a step that moved on, and
   * rethrows other failures.
   *
   * @param action - The controller call to run.
   * @returns Whether the action finished.
   */
  const runQuietly = async (
    action: () => Promise<unknown>,
  ): Promise<boolean> => {
    try {
      await action();
      return true;
    } catch (caught) {
      const underlying =
        caught instanceof StartSessionError ? caught.cause : caught;
      if (getMfaErrorCode(underlying) === 'flow_cancelled') {
        return false;
      }
      logKalshiError(underlying);
      if (isStepStale(underlying)) {
        await refreshKalshiStep();
        return false;
      }
      throw caught;
    }
  };

  /**
   * Makes sure the session exists and that a code is on its way to `email`.
   *
   * A new session sends its code to the verified MetaMask email on its own. A
   * resumed one sends nothing, so reopening the page would leave the user
   * without a code. Kalshi only asks for a token to create a session, so a
   * start without one has resumed.
   *
   * @param email - The address the code should go to.
   * @param aal2Token - The MetaMask token, needed only to create the session.
   */
  const startSessionWithEmail = async (
    email: string,
    aal2Token?: string,
  ): Promise<void> => {
    try {
      await runKalshiSignedAction(async () =>
        VendorOnboardingController.startSession({
          vendor: KALSHI_VENDOR,
          ...(aal2Token && { aal2Token }),
        }),
      );
    } catch (caught) {
      if (isAal2TokenRequiredError(caught)) {
        throw caught;
      }
      throw new StartSessionError(caught);
    }
    const resumed = !aal2Token;
    if (!resumed) {
      const verifiedEmail = await VendorOnboardingController.getPartnerEmail({
        vendor: KALSHI_VENDOR,
      });
      if (verifiedEmail?.trim().toLowerCase() === email.trim().toLowerCase()) {
        return;
      }
    }
    await runKalshiSignedAction(async () =>
      VendorOnboardingController.sendEmailOtp({
        vendor: KALSHI_VENDOR,
        email,
      }),
    );
  };

  /**
   * Opens the session on the first send, or sends a new code on it later.
   *
   * @param email - The address to send the code to.
   * @param canAskMetaMask - Whether MetaMask may be asked to confirm.
   * @returns Whether the code went out. False when MetaMask had to confirm
   * and may not be asked.
   */
  const deliverEmailCode = async (
    email: string,
    canAskMetaMask: boolean,
  ): Promise<boolean> => {
    if (emailSent) {
      await runKalshiSignedAction(async () =>
        VendorOnboardingController.sendEmailOtp({
          vendor: KALSHI_VENDOR,
          email,
        }),
      );
      return true;
    }
    const heldToken = mfaSession.getToken();
    if (heldToken) {
      await startSessionWithEmail(email, heldToken);
      mfaSession.setToken(undefined);
      return true;
    }
    try {
      await startSessionWithEmail(email);
      return true;
    } catch (caught) {
      if (!isAal2TokenRequiredError(caught)) {
        throw caught;
      }
      if (!canAskMetaMask) {
        return false;
      }
      await startSessionWithEmail(email, await verify());
      mfaSession.setToken(undefined);
      return true;
    }
  };

  /**
   * Sends a code, opening the session on the first send. MetaMask is asked to
   * confirm again only when `canAskMetaMask` is set, so opening the page never
   * shows its prompt. The code page stays busy until it ends, whichever page
   * started it.
   *
   * @param email - The address to send the code to.
   * @param options - Whether MetaMask may be asked to confirm.
   * @returns Whether the code went out. Throws when Kalshi refuses the email.
   */
  const sendEmailCode = async (
    email: string,
    { canAskMetaMask = true }: SendOptions = {},
  ): Promise<boolean> => {
    let sent = false;
    setIsSendingCode(true);
    try {
      const completed = await runQuietly(async () => {
        sent = await deliverEmailCode(email, canAskMetaMask);
        if (!sent) {
          return;
        }
        const now = Date.now();
        markKalshiEmailCodeSent(now);
        setResendAvailableAt(now + KALSHI_RESEND_COOLDOWN_MS);
        setEmailSent(true);
        setEditingEmail(false);
        setCodeEmail(email);
        setOutcome(undefined);
        mfaSession.setEmail(email);
      });
      return completed && sent;
    } finally {
      setIsSendingCode(false);
    }
  };

  /**
   * Sends to the code page's email, with the retry dialog if it fails.
   *
   * @param options - Whether MetaMask may be asked to confirm.
   * @returns Whether the code went out.
   */
  const sendCodeToCodeEmail = async (
    options?: SendOptions,
  ): Promise<boolean> => {
    const email = codeEmail;
    if (!email) {
      return false;
    }
    return sendCodeWithRetryDialog(async () => {
      try {
        return await sendEmailCode(email, options);
      } catch (caught) {
        if (caught instanceof StartSessionError) {
          showStartSessionErrorAlert(caught.cause, () => {
            void sendCodeToCodeEmail(options);
          });
          return false;
        }
        throw caught;
      }
    });
  };

  // Send the first code on open, at most once (the ref guards re-runs).
  useEffect(() => {
    if (editingEmail || emailSent || autoSendTried.current || !codeEmail) {
      return;
    }
    autoSendTried.current = true;
    void sendCodeToCodeEmail({ canAskMetaMask: false });
    // Intentionally omitted: the ref above makes this run once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingEmail, emailSent, codeEmail]);

  /**
   * Sends to an address typed on the email page.
   *
   * @param email - The address typed on the email page.
   * @returns The message to show under the field if Kalshi refused it.
   */
  const sendCodeToOtherEmail = async (
    email: string,
  ): Promise<string | undefined> => {
    try {
      await sendEmailCode(email);
      return undefined;
    } catch (caught) {
      if (caught instanceof StartSessionError) {
        showStartSessionErrorAlert(caught.cause, () => {
          void sendCodeToOtherEmail(email);
        });
        return undefined;
      }
      return errorMessage(caught);
    }
  };

  /**
   * Checks the code. The MetaMask code never reaches Kalshi: the user is told
   * they typed it instead.
   *
   * @param code - The code typed under the boxes.
   * @returns The message to show under the boxes if Kalshi refused it.
   */
  const verifyEmailCode = async (code: string): Promise<string | undefined> => {
    if (code === mfaSession.getMetaMaskCode()) {
      return strings('kyc.kalshi_email_code.metamask_code_entered');
    }
    try {
      await runQuietly(async () =>
        runKalshiSignedAction(async () =>
          VendorOnboardingController.verifyEmailOtp({
            vendor: KALSHI_VENDOR,
            code,
          }),
        ),
      );
      flushKalshiState();
      onVerified?.();
      return undefined;
    } catch (caught) {
      const linkOutcome = getKalshiLinkOutcome(caught);
      if (linkOutcome) {
        setOutcome(linkOutcome);
        return undefined;
      }
      return errorMessage(caught);
    }
  };

  // A new code on the session starts a new users/link, so either send leaves.
  if (outcome && !editingEmail) {
    return (
      <KalshiLinkOutcomePage
        outcome={outcome}
        onBack={onBack}
        busy={isSendingCode}
        onStartAgain={() => {
          void sendCodeToCodeEmail();
        }}
        onUseDifferentEmail={() => setEditingEmail(true)}
      />
    );
  }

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
    // Still reading the MetaMask email, or it is unavailable: the user types one.
    return emailChecked ? (
      <KalshiEmailEntry onSend={sendCodeToOtherEmail} onBack={onBack} />
    ) : (
      <KalshiOtpLayout onBack={onBack}>
        <Box
          alignItems={BoxAlignItems.Center}
          justifyContent={BoxJustifyContent.Center}
          className="flex-1"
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
