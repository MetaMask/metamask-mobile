import React from 'react';
import {
  BottomSheet,
  Box,
  Button,
  ButtonSize,
  ButtonVariant,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';

export const ResumeMembershipSheetTestIds = {
  SHEET: 'resume-membership-sheet',
  TITLE: 'resume-membership-sheet-title',
  DESCRIPTION: 'resume-membership-sheet-description',
  BUTTON: 'resume-membership-sheet-button',
} as const;

export interface ResumeMembershipSheetProps {
  /** Called when the user dismisses the sheet. */
  onClose: () => void;
  /** Formatted premium vault APY, for example `7%`. */
  apy: string;
  /** Formatted cashback rate, for example `3%`. */
  rate: string;
}

/**
 * Confirmation shown after a canceled membership is resumed.
 */
const ResumeMembershipSheet = ({
  onClose,
  apy,
  rate,
}: ResumeMembershipSheetProps) => (
  <BottomSheet goBack={onClose} testID={ResumeMembershipSheetTestIds.SHEET}>
    <Box className="gap-y-4 px-6 pb-4 pt-2">
      <Text
        variant={TextVariant.HeadingMd}
        accessibilityRole="header"
        testID={ResumeMembershipSheetTestIds.TITLE}
      >
        {strings('pro_hub.membership.resume_sheet.title')}
      </Text>
      <Text
        variant={TextVariant.BodyMd}
        color={TextColor.TextAlternative}
        testID={ResumeMembershipSheetTestIds.DESCRIPTION}
      >
        {strings('pro_hub.membership.resume_sheet.description', { apy, rate })}
      </Text>
    </Box>
    <Box className="px-6 pb-6">
      <Button
        variant={ButtonVariant.Primary}
        size={ButtonSize.Lg}
        onPress={onClose}
        isFullWidth
        testID={ResumeMembershipSheetTestIds.BUTTON}
      >
        {strings('pro_hub.membership.resume_sheet.cta')}
      </Button>
    </Box>
  </BottomSheet>
);

export default ResumeMembershipSheet;
