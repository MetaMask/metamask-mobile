import React from 'react';
import {
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';

export interface SocialTermsFootnoteProps {
  /** Opens the Social terms sheet from the terms link. */
  onOpenTerms: () => void;
  /** Test ID of the footnote text. */
  testID: string;
  /** Test ID of the terms link. */
  linkTestID: string;
  /** Opens the privacy notice. Omit when the screen does not show it. */
  privacyNotice?: {
    onOpen: () => void;
    testID: string;
  };
  className?: string;
}

/**
 * Terms footnote shared by the Social onboarding and the contextual gate sheet.
 * The copy and the link styling live here, so a change needs one edit.
 */
const SocialTermsFootnote = ({
  onOpenTerms,
  testID,
  linkTestID,
  privacyNotice,
  className,
}: SocialTermsFootnoteProps) => (
  <Text
    variant={TextVariant.BodySm}
    color={TextColor.TextAlternative}
    className={className}
    testID={testID}
  >
    {strings(
      'social_leaderboard.profile_onboarding.terms_footnote_before_link',
    )}
    <Text
      variant={TextVariant.BodySm}
      color={TextColor.PrimaryDefault}
      accessibilityRole="link"
      onPress={onOpenTerms}
      testID={linkTestID}
    >
      {strings('social_leaderboard.profile_onboarding.terms_footnote_link')}
    </Text>
    {privacyNotice ? (
      <>
        {strings(
          'social_leaderboard.profile_onboarding.terms_footnote_privacy_before_link',
        )}
        <Text
          variant={TextVariant.BodySm}
          color={TextColor.PrimaryDefault}
          accessibilityRole="link"
          onPress={privacyNotice.onOpen}
          testID={privacyNotice.testID}
        >
          {strings('social_leaderboard.profile_onboarding.privacy_notice_link')}
        </Text>
      </>
    ) : null}
    {strings('social_leaderboard.profile_onboarding.terms_footnote_after_link')}
  </Text>
);

export default SocialTermsFootnote;
