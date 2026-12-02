import React, { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import {
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  HelpText,
  HelpTextSeverity,
  TextField,
} from '@metamask/design-system-react-native';
import StepLayout from '../../../Views/Mfa/MfaFlowHost/steps/StepLayout';
import { strings } from '../../../../../locales/i18n';
import KalshiOtpLayout from './KalshiOtpLayout';

export const KalshiEmailEntrySelectorsIDs = {
  INPUT: 'kalshi-email-entry-input',
  SEND_BUTTON: 'kalshi-email-entry-send-button',
  ERROR: 'kalshi-email-entry-error',
} as const;

// Something, an @, then a domain with a dot.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

// Nothing to report; the shared layout needs a handler.
const noAction = () => undefined;

interface KalshiEmailEntryProps {
  /** Pre-fills the field. */
  initialEmail?: string;
  /** Sends the code. Resolves a message to show if Kalshi refuses it. */
  onSend: (email: string) => Promise<string | undefined>;
  onBack: () => void;
}

/** Asks for another email to send the Kalshi code to. */
const KalshiEmailEntry = ({
  initialEmail,
  onSend,
  onBack,
}: KalshiEmailEntryProps) => {
  const [email, setEmail] = useState(initialEmail ?? '');
  const [isInvalidShown, setIsInvalidShown] = useState(false);
  const [refusedMessage, setRefusedMessage] = useState<string>();
  const [isSending, setIsSending] = useState(false);

  const trimmed = email.trim();
  const isValid = EMAIL_PATTERN.test(trimmed);
  const errorMessage =
    refusedMessage ??
    (isInvalidShown ? strings('kyc.kalshi_email_entry.invalid') : undefined);

  // An alert role alone is not read out on iOS, so speak the error.
  useEffect(() => {
    if (errorMessage) {
      AccessibilityInfo.announceForAccessibility(errorMessage);
    }
  }, [errorMessage]);

  const handleChange = (text: string) => {
    setEmail(text);
    setIsInvalidShown(false);
    setRefusedMessage(undefined);
  };

  const handleSend = async () => {
    if (!isValid) {
      setIsInvalidShown(true);
      return;
    }
    setIsSending(true);
    try {
      setRefusedMessage(await onSend(trimmed));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <KalshiOtpLayout onBack={onBack}>
      <StepLayout
        onAction={noAction}
        title={strings('kyc.kalshi_email_entry.title')}
        description={strings('kyc.kalshi_email_entry.description')}
        footer={
          <Button
            variant={ButtonVariant.Primary}
            size={ButtonSize.Lg}
            isFullWidth
            isDisabled={trimmed.length === 0}
            isLoading={isSending}
            onPress={() => void handleSend()}
            testID={KalshiEmailEntrySelectorsIDs.SEND_BUTTON}
          >
            {strings('kyc.kalshi_email_entry.send_code')}
          </Button>
        }
      >
        <Box twClassName="gap-2">
          <TextField
            testID={KalshiEmailEntrySelectorsIDs.INPUT}
            value={email}
            onChangeText={handleChange}
            onBlur={() => setIsInvalidShown(trimmed.length > 0 && !isValid)}
            placeholder={strings('kyc.kalshi_email_entry.placeholder')}
            isError={errorMessage !== undefined}
            autoFocus
            inputProps={{
              // The placeholder goes once the user types.
              accessibilityLabel: strings('kyc.kalshi_email_entry.placeholder'),
              keyboardType: 'email-address',
              textContentType: 'emailAddress',
              autoComplete: 'email',
              autoCapitalize: 'none',
              autoCorrect: false,
            }}
          />
          {errorMessage ? (
            <HelpText
              severity={HelpTextSeverity.Danger}
              accessibilityRole="alert"
              testID={KalshiEmailEntrySelectorsIDs.ERROR}
            >
              {errorMessage}
            </HelpText>
          ) : null}
        </Box>
      </StepLayout>
    </KalshiOtpLayout>
  );
};

export default KalshiEmailEntry;
