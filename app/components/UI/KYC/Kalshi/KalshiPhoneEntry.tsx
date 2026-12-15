import React, { useEffect } from 'react';
import { AccessibilityInfo } from 'react-native';
import PhoneNumberEntry from '../../../Views/Mfa/PhoneNumberEntry/PhoneNumberEntry';
import { getPhoneNumberEntryTestIds } from '../../../Views/Mfa/PhoneNumberEntry/PhoneNumberEntry.testIds';
import type { PhoneNumberValue } from '../../../Views/Mfa/PhoneNumberEntry/phone';
import { strings } from '../../../../../locales/i18n';
import KalshiOtpLayout from './KalshiOtpLayout';

const TEST_ID_PREFIX = 'kalshi-phone-entry';

export const KalshiPhoneEntrySelectorsIDs =
  getPhoneNumberEntryTestIds(TEST_ID_PREFIX);

interface KalshiPhoneEntryProps {
  /** Sends the code to a valid number. Never rejects: failures go in `error`. */
  onSubmit: (phone: PhoneNumberValue) => Promise<void>;
  isSubmitting: boolean;
  /** What Kalshi refused the number for, shown under the field. */
  error?: string;
  onBack: () => void;
}

/**
 * The Kalshi phone step: the shared phone number entry (formatting,
 * validation) under the Kalshi logo, with Kalshi's copy, locked to US (+1)
 * numbers.
 */
const KalshiPhoneEntry = ({
  onSubmit,
  isSubmitting,
  error,
  onBack,
}: KalshiPhoneEntryProps) => {
  // An alert role alone is not read out on iOS, so speak the error.
  useEffect(() => {
    if (error) {
      AccessibilityInfo.announceForAccessibility(error);
    }
  }, [error]);

  return (
    <KalshiOtpLayout onBack={onBack}>
      <PhoneNumberEntry
        title={strings('kyc.kalshi_phone_entry.title')}
        description={strings('kyc.kalshi_phone_entry.description')}
        ctaLabel={strings('kyc.kalshi_phone_entry.send_code')}
        onSubmit={onSubmit}
        isSubmitting={isSubmitting}
        error={error}
        testIdPrefix={TEST_ID_PREFIX}
        // Kalshi accepts US numbers only.
        defaultCountry="US"
        isCountryLocked
      />
    </KalshiOtpLayout>
  );
};

export default KalshiPhoneEntry;
