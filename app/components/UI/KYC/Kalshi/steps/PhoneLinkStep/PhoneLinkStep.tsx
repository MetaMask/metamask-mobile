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

interface PhoneLinkStepProps {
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
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [refusal, setRefusal] = useState<string>();

  /**
   * Texts a code, and holds "Resend code" back once it is out.
   *
   * @param phoneNumber - The number to text, in E.164 format.
   */
  const deliverCode = async (phoneNumber: string): Promise<void> => {
    try {
      await VendorOnboardingController.sendPhoneOtp({
        vendor: KALSHI_VENDOR,
        phoneNumber,
      });
    } catch (caught) {
      logKalshiError(caught);
      throw caught;
    }
    setResendAvailableAt(Date.now() + KALSHI_RESEND_COOLDOWN_MS);
  };

  /**
   * Texts the first code. A refusal that says something to the user shows
   * under the number; any other failure gets the retry dialog.
   *
   * @param phone - The valid number the user entered.
   */
  const sendFirstCode = async (phone: PhoneNumberValue): Promise<void> => {
    setIsSubmitting(true);
    setRefusal(undefined);
    try {
      await sendCodeWithRetryDialog(async () => {
        try {
          await deliverCode(phone.e164);
        } catch (caught) {
          if (shouldRefreshAfter(caught)) {
            await refreshKalshiStep();
            return false;
          }
          const message = describeKalshiError(caught);
          if (message === undefined) {
            throw caught;
          }
          setRefusal(message);
          return false;
        }
        setSent({
          phoneNumber: phone.e164,
          displayNumber: formatDisplayNumber(phone),
        });
        return true;
      }, 'phone');
    } finally {
      setIsSubmitting(false);
    }
  };

  /**
   * Texts the same number a new code, with the retry dialog if it fails.
   *
   * @param phoneNumber - The number the first code went to.
   * @returns Whether the code went out.
   */
  const resendCode = async (phoneNumber: string): Promise<boolean> =>
    sendCodeWithRetryDialog(async () => {
      await deliverCode(phoneNumber);
      return true;
    }, 'phone');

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
      resendAvailableAt={resendAvailableAt}
      onSubmit={verifyCode}
      onResend={async () => resendCode(sent.phoneNumber)}
      onBack={() => setSent(undefined)}
    />
  ) : (
    <KalshiPhoneEntry
      onSubmit={sendFirstCode}
      isSubmitting={isSubmitting}
      error={refusal}
      onBack={onBack}
    />
  );
};

export default PhoneLinkStep;
