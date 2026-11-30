import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Linking, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import type { OnboardingVendorState } from '@metamask/kyc-controller';
import {
  Box,
  BoxAlignItems,
  BoxJustifyContent,
  Button,
  ButtonSize,
  ButtonVariant,
  Text,
  TextColor,
  TextField,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { getMfaErrorCode } from '@metamask/profile-sync-controller/sdk';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';
import I18n, { strings } from '../../../../../locales/i18n';
import type { RootState } from '../../../../reducers';
import { useMfa } from '../../../../util/identity/mfa';
import { resolveGeoCountry } from '../utils/resolveGeoCountry';
import { toSumSubLocale } from '../utils/toSumSubLocale';
import { KALSHI_KYC_VENDOR } from '../vendors/kalshi';
import { sendCodeWithRetryDialog } from './codeNotSentAlert';
import KalshiEmailCode, { KALSHI_RESEND_COOLDOWN_MS } from './KalshiEmailCode';
import KalshiEmailEntry from './KalshiEmailEntry';
import {
  describeKalshiError,
  isAal2TokenRequiredError,
  shouldRefreshAfter,
} from './kalshiErrors';
import {
  clearKalshiEmailCodeSent,
  getKalshiEmailCodeSentAt,
  markKalshiEmailCodeSent,
} from './kalshiEmailCodeSent';
import { deriveKalshiScreen, type KalshiScreen } from './kalshiScreen';
import { runKalshiSignedAction } from './kalshiVendorRequestSigner';
import { nextWaitingPollDelayMs } from './waitingPoll';
import VbaFoxLoader from '../../Ramp/Views/VirtualBankAccount/VbaFoxLoader';
import KycVerifyIdentity from '../Views/SumSub/VerifyIdentity';
import KycPartnerTerms from '../Views/SumSub/PartnerTerms';
import type { KycCatalogDisclaimerLink } from '../hooks/useKycSessionDisclaimers';
import { groupDisclaimers } from '../Views/SumSub/partnerDisclaimers';
const VENDOR = KALSHI_KYC_VENDOR.id;

/**
 * TODO: as it has been done with Iron inside app/components/UI/KYC/utils/identityTermsAnalytics.ts,
 * we also need a handler for the Predict terms tracking.
 */
const reportKalshiMetaMaskTerms = () => undefined;

/**
 * Kalshi consent is three pages: MetaMask, the verification partners, then
 * Kalshi. VBA stops after the first two.
 */
const KALSHI_CONSENT_TOTAL_STEPS = 3;

const KALSHI_TERMS_PAGE = {
  metamask: 0,
  partners: 1,
  kalshi: 2,
} as const;

export const KalshiOnboardingTestIds = {
  CONTAINER: 'kalshi-onboarding',
  INPUT: 'kalshi-onboarding-input',
  PRIMARY: 'kalshi-onboarding-primary',
  SECONDARY: 'kalshi-onboarding-secondary',
  ERROR: 'kalshi-onboarding-error',
  LOADER: 'kalshi-onboarding-loader',
} as const;

const selectKalshiFlow = (
  state: RootState,
): OnboardingVendorState | undefined =>
  state.engine.backgroundState.VendorOnboardingController?.vendors?.[VENDOR];

interface TermsDocument {
  key: string;
  title: string;
  url: string;
}

interface KalshiVendorTerms {
  documents: TermsDocument[];
  vendorDisclaimerIds: string[];
}

const getKycService = () => {
  const { KycService } = Engine.context;
  if (!KycService) {
    throw new Error('KYC service is unavailable');
  }
  return KycService;
};

/**
 * TODO: Temporary. `getPartnerEmail` records no identity-sharing consent, and
 * MetaMask Auth refuses the partner token for an audience the user has not
 * granted, so the email cannot be read before `startSession` (which grants it)
 * has run. This grants the Kalshi consent from the phone until we find a better
 * fix, such as asking for the consent inside `getPartnerEmail` on the core side.
 */
const grantKalshiIdentitySharingConsent = (): Promise<void> =>
  Engine.controllerMessenger.call(
    'AuthenticatedUserStorageService:putIdentitySharingConsent',
    { audience: VENDOR, granted: true },
  );

const errorMessage = (error: unknown): string => {
  const kalshiMessage = describeKalshiError(error);
  if (kalshiMessage) {
    return kalshiMessage;
  }
  if (error instanceof Error && error.message) {
    const { status, code } = error as Error & {
      status?: number;
      code?: string;
    };
    return [error.message, code, status].filter(Boolean).join(' · ');
  }
  return 'Something went wrong.';
};

const KALSHI_TERMS_COPY = {
  title: 'Kalshi terms',
  body: 'Review Kalshi’s agreements to open a Kalshi account.',
};

/** Email screens have their own components and copy. */
const SCREEN_COPY: Record<
  Exclude<KalshiScreen, 'loading' | 'email' | 'email_code'>,
  { title: string; body: string }
> = {
  terms: {
    title: 'Terms',
    body: 'Review and accept the terms to continue.',
  },
  confirm: {
    title: 'Confirm with MetaMask',
    body: 'MetaMask confirms it’s you. Then you choose the email for Kalshi.',
  },
  phone: {
    title: 'Your phone',
    body: `Kalshi texts a code to this number. Demo: ${KALSHI_KYC_VENDOR.demoValues.phone}.`,
  },
  phone_code: {
    title: 'Check your phone',
    body: `Enter the code Kalshi texted you. Demo: ${KALSHI_KYC_VENDOR.demoValues.code}.`,
  },
  sumsub: {
    title: 'Verify your identity',
    body: 'Scan an ID and take a selfie with SumSub. idOS shares the result with Kalshi.',
  },
  waiting: {
    title: 'Verifying your identity',
    body: 'This usually takes a few minutes. You can leave and come back.',
  },
  rejected: {
    title: 'Verification failed',
    body: 'Kalshi could not verify your identity. Contact Kalshi support.',
  },
  done: {
    title: 'Identity verified',
    body: 'Kalshi has your verified identity. Predict activates your account when you start trading.',
  },
  error: {
    title: 'Can’t finish setup',
    body: 'Something went wrong with this step. Try again in a moment.',
  },
};

const FIELDS: Partial<
  Record<KalshiScreen, { placeholder: string; keyboard: string }>
> = {
  phone: { placeholder: '+18888888888', keyboard: 'phone-pad' },
  phone_code: { placeholder: '888888', keyboard: 'number-pad' },
};

/**
 * Kalshi onboarding through `VendorOnboardingController`. One screen that shows
 * whatever step kyc-api says the user is on, so it resumes wherever they left
 * off, on any device. The phone keeps the terms the user accepted and the
 * code fields only while this screen is open.
 */
const KalshiOnboarding = () => {
  const tw = useTailwind();
  const navigation = useNavigation();
  const { verifyOrEnroll } = useMfa();
  const flowState = useSelector(selectKalshiFlow);
  const [phoneCodeSent, setPhoneCodeSent] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [isSendingCode, setIsSendingCode] = useState(false);
  /**
   * The MFA token, held until the Kalshi email opens the session. Kept in a
   * ref so it never reaches state or storage.
   */
  const aal2Token = useRef<string | undefined>(undefined);
  /** Tracks the saved flag so a retry can see it even from an older render. */
  const mfaCompleted = useRef(false);
  mfaCompleted.current = flowState?.mfaCompleted === true;
  const [editingEmail, setEditingEmail] = useState(false);
  /**
   * The verified MetaMask email, where the first code goes. Always read from
   * MetaMask Auth, never from the MFA result: the MFA token is gone when the
   * app is killed between MFA and this step.
   */
  const [partnerEmail, setPartnerEmail] = useState<string>();
  const [partnerEmailChecked, setPartnerEmailChecked] = useState(false);
  /** Bumped to read the MetaMask email again. */
  const [partnerEmailAttempt, setPartnerEmailAttempt] = useState(0);
  const [otherEmail, setOtherEmail] = useState<string>();
  const codeEmail = otherEmail ?? partnerEmail;
  const autoSendTried = useRef(false);
  /**
   * When "Resend code" turns on again. Every code that goes out starts it,
   * the first one the screen sends on its own included. Held here, not by the
   * code screen, which starts over when the address changes. It starts from
   * the last send of this app run, so it keeps running when the screen is
   * opened again, and is unset after the app was killed.
   */
  const [resendAvailableAt, setResendAvailableAt] = useState<
    number | undefined
  >(() => {
    const sentAt = getKalshiEmailCodeSentAt();
    return sentAt === undefined
      ? undefined
      : sentAt + KALSHI_RESEND_COOLDOWN_MS;
  });
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [terms, setTerms] = useState<KalshiVendorTerms>();
  /**
   * Which of the three consent pages is showing. Nothing is sent until the
   * Kalshi page, the last one.
   */
  const [termsPage, setTermsPage] = useState<number>(
    KALSHI_TERMS_PAGE.metamask,
  );
  /** idOS and SumSub documents from the MetaMask page, shown on page two. */
  const [partnerDisclaimers, setPartnerDisclaimers] =
    useState<KycCatalogDisclaimerLink[]>();
  /**
   * Set when Confirm is pressed and cleared only once the terms page is
   * ready. The step arrives from the controller a moment after the button
   * stops waiting, and that gap was painting Confirm again.
   */
  const [awaitingTerms, setAwaitingTerms] = useState(false);
  const step = flowState?.step;
  const status = flowState?.status ?? 'none';
  const screen = deriveKalshiScreen(step, status, {
    editingEmail,
    phoneCodeSent,
  });
  // Hold one screen from the confirm press until the step is terms.
  // The MetaMask page loads its own catalog, so the document list can
  // arrive after it is already on screen.
  const holding =
    awaitingTerms ||
    // The code screen names the address, so it waits for it.
    (screen === 'email_code' && !codeEmail && !partnerEmailChecked) ||
    (screen === 'confirm' && busy) ||
    (screen === 'terms' &&
      termsPage === KALSHI_TERMS_PAGE.kalshi &&
      !terms &&
      !error);
  const { VendorOnboardingController } = Engine.context;

  useEffect(() => {
    setInput('');
  }, [screen]);

  // The "code sent" flag only matters on the email steps. Anywhere else the
  // email step is over (verified) or the flow started again (reset, another
  // wallet), so the next visit must send the first code again.
  useEffect(() => {
    if (screen !== 'loading' && screen !== 'email_code' && screen !== 'email') {
      clearKalshiEmailCodeSent();
    }
  }, [screen]);

  // The screen can open long after MFA, and after the app was killed, so the
  // email is read from MetaMask Auth here. The consent comes first because
  // `getPartnerEmail` records none and the token is refused without it.
  useEffect(() => {
    if (screen !== 'email_code' || partnerEmail) {
      return undefined;
    }
    let cancelled = false;
    grantKalshiIdentitySharingConsent()
      .then(() =>
        VendorOnboardingController.getPartnerEmail({ vendor: VENDOR }),
      )
      .then((email) => {
        if (cancelled) {
          return;
        }
        if (email) {
          setPartnerEmail((held) => held ?? email);
        }
        setPartnerEmailChecked(true);
      })
      .catch((caught) => {
        Logger.error(caught as Error, {
          tags: { feature: KALSHI_KYC_VENDOR.loggerFeature },
        });
        if (!cancelled) {
          setPartnerEmailChecked(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [screen, partnerEmail, partnerEmailAttempt, VendorOnboardingController]);

  const checkPartnerEmailAgain = () => {
    setPartnerEmailChecked(false);
    setPartnerEmailAttempt((count) => count + 1);
  };

  // Ask kyc-api for the step. For opening the screen and for polling.
  const refresh = useCallback(async () => {
    try {
      await VendorOnboardingController.refreshStep({ vendor: VENDOR });
    } catch (caught) {
      Logger.error(caught as Error, {
        tags: { feature: KALSHI_KYC_VENDOR.loggerFeature },
      });
    }
  }, [VendorOnboardingController]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!awaitingTerms) {
      return;
    }
    if (error || screen === 'terms') {
      setAwaitingTerms(false);
    }
  }, [awaitingTerms, error, screen]);

  // Every controller action saves the step it ended on, so there is nothing
  // to read after one.
  /**
   * Runs a controller action. A cancelled prompt or a step that moved on stops
   * quietly; other failures are thrown.
   */
  const runQuietly = useCallback(
    async (action: () => Promise<unknown>): Promise<boolean> => {
      try {
        await action();
        return true;
      } catch (caught) {
        if (getMfaErrorCode(caught) === 'flow_cancelled') {
          return false;
        }
        Logger.error(caught as Error, {
          tags: { feature: KALSHI_KYC_VENDOR.loggerFeature },
        });
        if (shouldRefreshAfter(caught)) {
          await refresh();
          return false;
        }
        throw caught;
      }
    },
    [refresh],
  );

  const run = useCallback(
    async (action: () => Promise<unknown>) => {
      setBusy(true);
      setError(undefined);
      try {
        await runQuietly(action);
      } catch (caught) {
        setError(errorMessage(caught));
      } finally {
        setBusy(false);
      }
    },
    [runQuietly],
  );

  // Kalshi's own agreements. idOS and SumSub come from the shared pages.
  // The country catalog needs no session, so this can load before one exists.
  useEffect(() => {
    if (screen !== 'terms' || terms) {
      return;
    }
    run(async () => {
      // Same country as the shared pages, since one submitTerms sends both.
      const country = await resolveGeoCountry();
      const vendorDocuments = await getKycService().fetchVendorDisclaimers({
        vendor: VENDOR,
        country,
      });
      setTerms({
        documents: vendorDocuments.map(
          ({ id, display_name: displayName, url }) => ({
            key: id,
            title: displayName,
            url,
          }),
        ),
        vendorDisclaimerIds: vendorDocuments.map(({ id }) => id),
      });
    });
  }, [run, screen, terms]);

  // While the decision is pending, keep asking kyc-api for the step. The pace
  // slows down because every read makes kyc-api read the idOS relay.
  useEffect(() => {
    if (screen !== 'waiting') {
      return undefined;
    }
    let reads = 0;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      timer = setTimeout(async () => {
        await refresh();
        reads += 1;
        if (!stopped) {
          schedule();
        }
      }, nextWaitingPollDelayMs(reads));
    };
    schedule();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [refresh, screen]);

  // The first two pages only advance. Everything is sent from the last page.
  const acceptKalshiTerms = (
    vendorTerms: KalshiVendorTerms,
    partners: KycCatalogDisclaimerLink[],
  ) => {
    const { idos, kycProvider } = groupDisclaimers(partners);
    return run(() =>
      VendorOnboardingController.submitTerms({
        vendor: VENDOR,
        disclaimerIds: vendorTerms.vendorDisclaimerIds,
        idOS: idos.map(({ key, version }) => ({ key, version })),
        kycProvider: kycProvider.map(({ key, version }) => ({ key, version })),
        // Demo choice. Whether the user is asked is a product decision.
        credentialReusabilityConsentGiven: false,
      }),
    );
  };

  /**
   * MetaMask MFA, which comes before any session. The token stays in memory
   * until the Kalshi email opens the session, and the phone tells kyc-api MFA
   * is done so the next step is the terms.
   *
   * A second tap skips MFA. The token is already held, and opening the
   * MetaMask prompt again is what fails after a confirm that did not move
   * the step.
   */
  const recordMfa = async () => {
    if (!aal2Token.current && !mfaCompleted.current) {
      const result = await verifyOrEnroll({
        methods: ['email_otp'],
        verifyWith: 'email_otp',
        reason: {
          operation: 'ukyc.kalshi.verifyEmail',
          presentation: 'card',
        },
      });
      const token = result.token?.accessToken;
      if (!token) {
        throw new Error('MetaMask couldn’t confirm your email.');
      }
      aal2Token.current = token;
    }
    return VendorOnboardingController.recordMfaCompleted({ vendor: VENDOR });
  };

  /**
   * When kyc-api still asks for MFA after it was recorded, a session is
   * already open and its capability authorization expired or was wiped.
   * Resuming the session submits fresh authorizations.
   */
  const confirmWithMetaMask = () => {
    setAwaitingTerms(true);
    return run(async () => {
      try {
        let next = await recordMfa();
        if (next === 'mfa') {
          next = await VendorOnboardingController.startSession({
            vendor: VENDOR,
          });
        }
        if (next === 'mfa') {
          throw new Error(
            'MetaMask confirmed you, but setup didn’t move on. Try again.',
          );
        }
        if (next !== 'terms') {
          setAwaitingTerms(false);
        }
      } catch (caught) {
        setAwaitingTerms(false);
        throw caught;
      }
    });
  };

  /**
   * Runs MFA again when the token from the confirm step is gone, which
   * happens when the screen was left and opened again.
   */
  const ensureAal2Token = async (): Promise<string> => {
    const held = aal2Token.current;
    if (held) {
      return held;
    }
    const result = await verifyOrEnroll({
      methods: ['email_otp'],
      verifyWith: 'email_otp',
      reason: { operation: 'ukyc.kalshi.verifyEmail', presentation: 'card' },
    });
    const token = result.token?.accessToken;
    if (!token) {
      throw new Error('MetaMask couldn’t confirm your email.');
    }
    aal2Token.current = token;
    return token;
  };

  const startSessionWithEmail = (email: string, token?: string) =>
    runKalshiSignedAction(() =>
      VendorOnboardingController.startSession({
        vendor: VENDOR,
        ...(token && { aal2Token: token }),
        email,
      }),
    );

  /**
   * The first send opens the session, or resumes the one kyc-api already has,
   * which sends the code without a new MetaMask prompt. When no session exists
   * and the token from the confirm step is gone, MetaMask has to confirm the
   * user again; without `canAskMetaMask` nothing is sent and this resolves
   * `false`. Later sends ask Kalshi for a new code. Throws when Kalshi refuses
   * the email.
   */
  const sendEmailCode = async (
    email: string,
    { canAskMetaMask = true }: { canAskMetaMask?: boolean } = {},
  ): Promise<boolean> => {
    let sent = false;
    const completed = await runQuietly(async () => {
      if (emailSent) {
        await runKalshiSignedAction(() =>
          VendorOnboardingController.sendEmailOtp({ vendor: VENDOR, email }),
        );
      } else if (aal2Token.current) {
        await startSessionWithEmail(email, aal2Token.current);
        aal2Token.current = undefined;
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
          await startSessionWithEmail(email, await ensureAal2Token());
          aal2Token.current = undefined;
        }
      }
      sent = true;
      const now = Date.now();
      markKalshiEmailCodeSent(now);
      setResendAvailableAt(now + KALSHI_RESEND_COOLDOWN_MS);
      setEmailSent(true);
      setEditingEmail(false);
      setOtherEmail(email === partnerEmail ? undefined : email);
    });
    return completed && sent;
  };

  /** Sends with the spinner on, and the retry dialog if it fails. */
  const sendCodeToCodeEmail = (
    options?: Parameters<typeof sendEmailCode>[1],
  ): Promise<boolean> => {
    const email = codeEmail;
    if (!email) {
      return Promise.resolve(false);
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

  /** Returns Kalshi's refusal to the email screen, to show under the field. */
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

  // The first code goes to the MetaMask email as soon as the screen opens, and
  // only that one: once a code was sent from this app run, "Resend code" is
  // the only way to send another, also when the screen is opened again. After
  // the app was killed the flag is gone, so the first code is sent again.
  // Opening the screen never shows MetaMask's prompt on top of it: when
  // MetaMask has to confirm the user again, "Resend code" asks.
  useEffect(() => {
    if (
      screen !== 'email_code' ||
      emailSent ||
      autoSendTried.current ||
      !codeEmail
    ) {
      return;
    }
    autoSendTried.current = true;
    if (getKalshiEmailCodeSentAt() !== undefined) {
      // A resend then asks for a new code on the session the first one opened.
      setEmailSent(true);
      return;
    }
    sendCodeToCodeEmail({ canAskMetaMask: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, emailSent, codeEmail]);

  /** Checks the code. Resolves the message to show under the boxes if refused. */
  const verifyEmailCode = async (code: string): Promise<string | undefined> => {
    try {
      await runQuietly(() =>
        runKalshiSignedAction(() =>
          VendorOnboardingController.verifyEmailOtp({
            vendor: VENDOR,
            code,
          }),
        ),
      );
      return undefined;
    } catch (caught) {
      return errorMessage(caught);
    }
  };

  const submitPhone = () =>
    run(async () => {
      await VendorOnboardingController.sendPhoneOtp({
        vendor: VENDOR,
        phoneNumber: input.trim(),
      });
      setPhoneCodeSent(true);
    });

  const submitPhoneCode = () =>
    run(() =>
      VendorOnboardingController.verifyPhoneOtp({
        vendor: VENDOR,
        code: input.trim(),
      }),
    );

  const launchSumSub = () =>
    run(async () => {
      const outcome = await VendorOnboardingController.launchProviderFlow({
        vendor: VENDOR,
        locale: toSumSubLocale(I18n.locale),
      });
      if (outcome === 'failed') {
        throw new Error('SumSub could not finish.');
      }
    });

  const checkAgain = () =>
    run(() => VendorOnboardingController.refreshStep({ vendor: VENDOR }));

  const field = FIELDS[screen];

  const primary: { label: string; onPress: () => void } | undefined =
    useMemo(() => {
      switch (screen) {
        case 'loading':
          return undefined;
        case 'terms':
          return terms && partnerDisclaimers
            ? {
                label: 'Accept and submit',
                onPress: () => acceptKalshiTerms(terms, partnerDisclaimers),
              }
            : undefined;
        case 'email':
          return undefined;
        case 'email_code':
          // The code screen has its own buttons once it names the address.
          return codeEmail
            ? undefined
            : { label: 'Check again', onPress: checkPartnerEmailAgain };
        case 'confirm':
          return {
            label: flowState?.mfaCompleted
              ? 'Continue'
              : 'Confirm with MetaMask',
            onPress: confirmWithMetaMask,
          };
        case 'phone':
          return { label: 'Send code', onPress: submitPhone };
        case 'phone_code':
          return { label: 'Verify phone', onPress: submitPhoneCode };
        case 'sumsub':
          return { label: 'Start verification', onPress: launchSumSub };
        case 'waiting':
        case 'error':
          return { label: 'Check again', onPress: checkAgain };
        default:
          return { label: 'Close', onPress: () => navigation.goBack() };
      }
      // The handlers close over the current input and terms.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
      screen,
      terms,
      partnerDisclaimers,
      input,
      navigation,
      flowState?.mfaCompleted,
      codeEmail,
    ]);

  const secondary: { label: string; onPress: () => void } | undefined =
    screen === 'terms' && termsPage === KALSHI_TERMS_PAGE.kalshi
      ? {
          label: 'Back',
          onPress: () => setTermsPage(KALSHI_TERMS_PAGE.partners),
        }
      : screen === 'phone_code'
        ? {
            label: 'Use another number',
            onPress: () => setPhoneCodeSent(false),
          }
        : undefined;

  if (screen === 'email_code' && codeEmail) {
    return (
      <KalshiEmailCode
        // A new address starts the screen over.
        key={codeEmail}
        email={codeEmail}
        isCodeSent={emailSent}
        isSending={isSendingCode}
        resendAvailableAt={resendAvailableAt}
        onSubmit={verifyEmailCode}
        onResend={() => sendCodeToCodeEmail()}
        onUseDifferentEmail={() => setEditingEmail(true)}
        onBack={() => navigation.goBack()}
      />
    );
  }

  if (screen === 'email') {
    return (
      <KalshiEmailEntry
        initialEmail={otherEmail}
        onSend={sendCodeToOtherEmail}
        onBack={() => setEditingEmail(false)}
      />
    );
  }

  const copy = holding
    ? undefined
    : screen === 'loading'
      ? undefined
      : screen === 'confirm' && flowState?.mfaCompleted
        ? {
            title: 'Confirm with MetaMask',
            body: 'MetaMask confirmed you. Continue to the terms.',
          }
        : screen === 'terms'
          ? KALSHI_TERMS_COPY
          : screen === 'email_code'
            ? {
                title: strings('kyc.kalshi_email_code.title'),
                body: strings('kyc.kalshi_email_code.email_unavailable'),
              }
            : SCREEN_COPY[screen];

  if (
    screen === 'terms' &&
    termsPage === KALSHI_TERMS_PAGE.metamask &&
    !holding
  ) {
    return (
      <KycVerifyIdentity
        onContinue={(disclaimers) => {
          setPartnerDisclaimers(disclaimers);
          setTermsPage(KALSHI_TERMS_PAGE.partners);
        }}
        onExit={() => navigation.goBack()}
        totalSteps={KALSHI_CONSENT_TOTAL_STEPS}
        dataRecipient="kalshi"
        onTermsProgress={reportKalshiMetaMaskTerms}
      />
    );
  }

  if (
    screen === 'terms' &&
    termsPage === KALSHI_TERMS_PAGE.partners &&
    partnerDisclaimers &&
    !holding
  ) {
    return (
      <KycPartnerTerms
        disclaimers={partnerDisclaimers}
        onAgree={() => setTermsPage(KALSHI_TERMS_PAGE.kalshi)}
        onBack={() => setTermsPage(KALSHI_TERMS_PAGE.metamask)}
        totalSteps={KALSHI_CONSENT_TOTAL_STEPS}
        onTermsProgress={reportKalshiMetaMaskTerms}
      />
    );
  }

  return (
    <SafeAreaView
      style={tw.style('flex-1 bg-default')}
      testID={KalshiOnboardingTestIds.CONTAINER}
    >
      <Box paddingHorizontal={4} twClassName="flex-row justify-between py-2">
        <Button
          variant={ButtonVariant.Tertiary}
          size={ButtonSize.Sm}
          onPress={() => navigation.goBack()}
        >
          Back
        </Button>
        <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
          {holding ? '…' : (step ?? '…')}
        </Text>
      </Box>
      <ScrollView
        style={tw.style('flex-1')}
        contentContainerStyle={tw.style(
          'px-4 pb-4',
          holding && 'flex-grow justify-center',
        )}
      >
        {holding ? (
          <Box
            alignItems={BoxAlignItems.Center}
            justifyContent={BoxJustifyContent.Center}
          >
            <VbaFoxLoader testID={KalshiOnboardingTestIds.LOADER} />
          </Box>
        ) : (
          copy && (
            <>
              {screen === 'terms' ? (
                <Text
                  variant={TextVariant.BodySm}
                  color={TextColor.TextAlternative}
                  twClassName="mt-2"
                >
                  {strings('kyc.verify_identity.step_indicator', {
                    current: KALSHI_TERMS_PAGE.kalshi + 1,
                    total: KALSHI_CONSENT_TOTAL_STEPS,
                  })}
                </Text>
              ) : null}
              <Text variant={TextVariant.HeadingLg} twClassName="mt-2">
                {copy.title}
              </Text>
              <Text
                variant={TextVariant.BodyMd}
                color={TextColor.TextAlternative}
                twClassName="mt-2"
              >
                {copy.body}
              </Text>
            </>
          )
        )}

        {!holding &&
          screen === 'terms' &&
          terms?.documents.map((document) => (
            <Button
              key={document.key}
              variant={ButtonVariant.Tertiary}
              size={ButtonSize.Sm}
              twClassName="mt-3 self-start"
              onPress={() => Linking.openURL(document.url)}
            >
              {document.title}
            </Button>
          ))}

        {field && (
          <Box twClassName="mt-6">
            <TextField
              testID={KalshiOnboardingTestIds.INPUT}
              value={input}
              onChangeText={setInput}
              placeholder={field.placeholder}
              inputProps={{
                autoCapitalize: 'none',
                autoCorrect: false,
                keyboardType: field.keyboard as 'default',
              }}
            />
          </Box>
        )}

        {error && (
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.ErrorDefault}
            twClassName="mt-4"
            testID={KalshiOnboardingTestIds.ERROR}
          >
            {error}
          </Text>
        )}
      </ScrollView>
      <Box twClassName="p-4 gap-2">
        {primary && !holding && (
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            isFullWidth
            isLoading={busy}
            isDisabled={
              busy || (field !== undefined && input.trim().length === 0)
            }
            onPress={primary.onPress}
            testID={KalshiOnboardingTestIds.PRIMARY}
          >
            {primary.label}
          </Button>
        )}
        {secondary && (
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Lg}
            isFullWidth
            isDisabled={busy}
            onPress={secondary.onPress}
            testID={KalshiOnboardingTestIds.SECONDARY}
          >
            {secondary.label}
          </Button>
        )}
      </Box>
    </SafeAreaView>
  );
};

export default KalshiOnboarding;
