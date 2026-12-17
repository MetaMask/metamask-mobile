import React from 'react';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import CapsuleGlass from '../../../../../component-library/components-temp/CapsuleGlass';
import { useTheme } from '../../../../../util/theme';
import { ProHubTestIds } from '../../ProHub.testIds';
import {
  isActiveMembershipStatus,
  type MembershipBannerModel,
} from '../MembershipBanner/MembershipBanner.utils';
import StatusDot from './StatusDot';

interface MembershipStatusPillProps {
  model: MembershipBannerModel;
  /** True when the header uses the glass treatment. */
  isGlass: boolean;
}

/**
 * Header pill with the membership status. Shows only two states:
 * Active (green dot) or Deactivated (red dot).
 */
const MembershipStatusPill = ({
  model,
  isGlass,
}: MembershipStatusPillProps) => {
  const { colors } = useTheme();
  const isActive = isActiveMembershipStatus(model);
  const dotColor = isActive ? colors.success.default : colors.error.default;
  const labelKey = isActive
    ? 'pro_hub.membership_status.active'
    : 'pro_hub.membership_status.deactivated';

  const content = (
    <>
      <StatusDot
        color={dotColor}
        testID={ProHubTestIds.MEMBERSHIP_STATUS_DOT}
      />
      <Text
        variant={TextVariant.BodySm}
        fontWeight={FontWeight.Medium}
        color={TextColor.TextDefault}
        testID={ProHubTestIds.MEMBERSHIP_STATUS_LABEL}
      >
        {strings(labelKey)}
      </Text>
    </>
  );

  if (isGlass) {
    return (
      <CapsuleGlass
        className="gap-x-2 px-4"
        testID={ProHubTestIds.MEMBERSHIP_STATUS_PILL}
      >
        {content}
      </CapsuleGlass>
    );
  }

  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      className="h-10 gap-x-2 rounded-full bg-background-muted px-4"
      testID={ProHubTestIds.MEMBERSHIP_STATUS_PILL}
    >
      {content}
    </Box>
  );
};

export default MembershipStatusPill;
