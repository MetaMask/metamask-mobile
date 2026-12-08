import React from 'react';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FontWeight,
  IconColor,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import CapsuleGlass from '../../../../../component-library/components-temp/CapsuleGlass';
import { useTheme } from '../../../../../util/theme';
import { ProHubTestIds } from '../../ProHub.testIds';
import {
  MembershipStatusKind,
  type MembershipBannerModel,
} from '../MembershipBanner/MembershipBanner.utils';
import StatusDot from './StatusDot';

interface MembershipStatusPillProps {
  model: MembershipBannerModel;
  /** True when the header uses the glass treatment. */
  isGlass: boolean;
}

/**
 * Header pill with the membership status. The dot is lime for a healthy
 * membership and takes the alert color when the banner model has one.
 */
const MembershipStatusPill = ({
  model,
  isGlass,
}: MembershipStatusPillProps) => {
  const { colors } = useTheme();

  const dotColorByIconColor: Partial<Record<IconColor, string>> = {
    [IconColor.WarningDefault]: colors.warning.default,
    [IconColor.ErrorDefault]: colors.error.default,
    [IconColor.PrimaryDefault]: colors.primary.default,
  };
  // A healthy status is green. An unavailable status is not healthy, so it
  // gets a neutral dot.
  const fallbackDotColor =
    model.statusKind === MembershipStatusKind.Unavailable
      ? colors.icon.muted
      : colors.success.default;
  const dotColor =
    (model.iconColor && dotColorByIconColor[model.iconColor]) ??
    fallbackDotColor;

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
        {strings(model.statusKey)}
      </Text>
    </>
  );

  if (isGlass) {
    return (
      <CapsuleGlass
        twClassName="gap-x-2 px-4"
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
