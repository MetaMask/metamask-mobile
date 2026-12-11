import {
  Box,
  BoxAlignItems,
  BoxJustifyContent,
  Button,
  ButtonSize,
  ButtonVariant,
  Spinner,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import React, { useEffect } from 'react';
import { AccessibilityInfo } from 'react-native';
import { strings } from '../../../../../locales/i18n';
import {
  getAccountVerificationErrorKey,
  type AccountVerificationFailureReason,
} from './accountVerification';
import { SocialProfileOnboardingSelectorsIDs } from './SocialProfileOnboardingView.testIds';

interface AccountVerificationStatusProps {
  /** `running` shows the wait; the others show the error and a retry. */
  status: 'running' | 'failed' | 'timed_out';
  failureReason?: AccountVerificationFailureReason;
  onRetry: () => void;
}

/** Replaces the account picker while accounts verify and none is ready. */
const AccountVerificationStatus: React.FC<AccountVerificationStatusProps> = ({
  status,
  failureReason,
  onRetry,
}) => {
  const errorMessage =
    status === 'running'
      ? null
      : strings(getAccountVerificationErrorKey(failureReason));

  useEffect(() => {
    if (errorMessage) {
      AccessibilityInfo.announceForAccessibility(errorMessage);
    }
  }, [errorMessage]);

  if (status === 'running') {
    return (
      <Box
        alignItems={BoxAlignItems.Center}
        justifyContent={BoxJustifyContent.Center}
        gap={4}
        className="flex-1 px-6"
        testID={SocialProfileOnboardingSelectorsIDs.VERIFYING_ACCOUNTS}
      >
        <Spinner />
        <Text
          variant={TextVariant.HeadingMd}
          className="text-center"
          accessibilityRole="header"
        >
          {strings('social_leaderboard.profile_onboarding.verifying_accounts')}
        </Text>
        <Text
          variant={TextVariant.BodyMd}
          color={TextColor.TextAlternative}
          className="text-center"
        >
          {strings(
            'social_leaderboard.profile_onboarding.verifying_accounts_description',
          )}
        </Text>
      </Box>
    );
  }
  return (
    <Box
      alignItems={BoxAlignItems.Center}
      justifyContent={BoxJustifyContent.Center}
      gap={4}
      className="flex-1 px-6"
      testID={SocialProfileOnboardingSelectorsIDs.VERIFICATION_ERROR}
    >
      <Text
        variant={TextVariant.HeadingMd}
        className="text-center"
        accessibilityRole="header"
      >
        {strings('social_leaderboard.profile_onboarding.verification_failed')}
      </Text>
      <Text
        variant={TextVariant.BodyMd}
        color={TextColor.ErrorDefault}
        className="text-center"
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        testID={SocialProfileOnboardingSelectorsIDs.VERIFICATION_ERROR_MESSAGE}
      >
        {errorMessage}
      </Text>
      <Button
        variant={ButtonVariant.Secondary}
        size={ButtonSize.Lg}
        onPress={onRetry}
        testID={SocialProfileOnboardingSelectorsIDs.VERIFICATION_RETRY_BUTTON}
      >
        {strings('social_leaderboard.profile_onboarding.try_again')}
      </Button>
    </Box>
  );
};

export default AccountVerificationStatus;
