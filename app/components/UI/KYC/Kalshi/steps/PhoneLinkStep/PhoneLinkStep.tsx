import React, { useState } from 'react';
import Engine from '../../../../../../core/Engine';
import {
  formatNational,
  getPhoneCountry,
  type PhoneNumberValue,
} from '../../../../../Views/Mfa/PhoneNumberEntry/phone';
import KalshiPhoneCode from '../../KalshiPhoneCode';
import KalshiPhoneEntry from '../../KalshiPhoneEntry';
import { KALSHI_RESEND_COOLDOWN_MS } from '../../KalshiEmailCode';
import { sendCodeWithRetryDialog } from '../../codeNotSentAlert';
import { errorMessage } from '../../hooks/useKalshiAction';
import {
  KALSHI_VENDOR,
  logKalshiError,
  refreshKalshiStep,
} from '../../kalshiFlow';
import { describeKalshiError, shouldRefreshAfter } from '../../kalshiErrors';
import type { KycStepMetadata } from '../../../utils/stepMetadata';

interface PhoneLinkStepProps {
  /** The step's own data, from `step.metadata`. */
  metadata?: KycStepMetadata<'kalshi_phone_link'>;
  onBack: () => void;
}

/** The number a code went to, as the code screen needs it. */
interface SentCode {
  /** In E.164 format, as kyc-api takes it. */
  phoneNumber: string;
  /** As the user entered it. */
  displayNumber: string;
}

/**
 * The number as the code screen shows it: the dial code, then the national
 * number in its country's format.
 *
 * @param phone - The number the user entered.
 * @returns e.g. `+1 (888) 888-8888`.
 */
const formatDisplayNumber = ({
  country,
  national,
}: PhoneNumberValue): string => {
  const phoneCountry = getPhoneCountry(country);
  return `+${phoneCountry.callingCode} ${formatNational(national, phoneCountry)}`;
};

/**
 * The phone number and, once it was sent, its code. kyc-api cannot tell those
 * apart, so only this page knows which is showing. Back on the code goes to
 * the number, to use another one.
 */
const PhoneLinkStep = ({ onBack }: PhoneLinkStepProps) => {
  const { VendorOnboardingController } = Engine.context;
  const [sent, setSent] = useState<SentCode>();
  const [resendAvailableAt, setResendAvailableAt] = useState<number>();
  // Codes that have gone to the number on the code screen. Back resets it.
  const [codesSent, setCodesSent] = useState(0);
  // True while a code is being texted, Try again included, so nothing is
  // sent twice.
  const [isSending, setIsSending] = useState(false);
  const [refusal, setRefusal] = useState<string>();

  /**
   * Texts a code to the number, with the retry dialog if it fails. Try again
   * runs this again, so the lock, the count and the cooldown are set on every
   * attempt, not only the first.
   *
   * A refusal Kalshi can explain goes to `onRefusal` when there is one, and
   * to the dialog otherwise. A session that has moved on is read again.
   *
   * @param phoneNumber - The number to text, in E.164 format.
   * @param onRefusal - Shows what Kalshi refused the number for.
   * @param onSent - Runs once a code has gone out.
   * @returns Whether the code went out.
   */
  const sendCode = async (
    phoneNumber: string,
    onRefusal?: (message: string) => void,
    onSent?: () => void,
  ): Promise<boolean> =>
    sendCodeWithRetryDialog(async () => {
      setIsSending(true);
      try {
        await VendorOnboardingController.sendPhoneOtp({
          vendor: KALSHI_VENDOR,
          phoneNumber,
        });
      } catch (caught) {
        logKalshiError(caught);
        if (shouldRefreshAfter(caught)) {
          await refreshKalshiStep();
          return false;
        }
        const message = describeKalshiError(caught);
        if (message === undefined || onRefusal === undefined) {
          throw caught;
        }
        onRefusal(message);
        return false;
      } finally {
        setIsSending(false);
      }
      setResendAvailableAt(Date.now() + KALSHI_RESEND_COOLDOWN_MS);
      setCodesSent((count) => count + 1);
      onSent?.();
      return true;
    }, 'phone');

  /**
   * Texts the first code. A refusal shows under the number.
   *
   * @param phone - The valid number the user entered.
   */
  const sendFirstCode = async (phone: PhoneNumberValue): Promise<void> => {
    setRefusal(undefined);
    await sendCode(phone.e164, setRefusal, () =>
      setSent({
        phoneNumber: phone.e164,
        displayNumber: formatDisplayNumber(phone),
      }),
    );
  };

  /**
   * Checks the code. The step it ends on is saved, so the router shows the
   * next page without a read here.
   *
   * @param code - The code typed under the boxes.
   * @returns The message to show under the boxes if Kalshi refused it.
   */
  const verifyCode = async (code: string): Promise<string | undefined> => {
    try {
      await VendorOnboardingController.verifyPhoneOtp({
        vendor: KALSHI_VENDOR,
        code,
      });
      return undefined;
    } catch (caught) {
      logKalshiError(caught);
      if (shouldRefreshAfter(caught)) {
        await refreshKalshiStep();
        return undefined;
      }
      return errorMessage(caught);
    }
  };

  return sent ? (
    <KalshiPhoneCode
      phoneNumber={sent.displayNumber}
      codesSent={codesSent}
      resendAvailableAt={resendAvailableAt}
      isSending={isSending}
      onSubmit={verifyCode}
      onResend={async () => {
        await sendCode(sent.phoneNumber);
      }}
      onBack={() => {
        setCodesSent(0);
        setSent(undefined);
      }}
    />
  ) : (
    <KalshiPhoneEntry
      onSubmit={sendFirstCode}
      isSubmitting={isSending}
      error={refusal}
      onBack={onBack}
    />
  );
};

export default PhoneLinkStep;
