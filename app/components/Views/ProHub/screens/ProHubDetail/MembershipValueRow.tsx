import React from 'react';
import { Pressable } from 'react-native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { ProHubDetailTestIds } from './ProHubDetail.testIds';

interface MembershipValueRowProps {
  id: string;
  label: string;
  /** Line under the label. */
  subtitle: string;
  /** Earned amount before the arrow. A row with no value shows only the arrow. */
  value?: string;
  /** Leading icon. A row with an icon is taller than a row without one. */
  iconName?: IconName;
  onPress: () => void;
}

const MembershipValueRow = ({
  id,
  label,
  subtitle,
  value,
  iconName,
  onPress,
}: MembershipValueRowProps) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    testID={ProHubDetailTestIds.ROW(id)}
  >
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      className={`gap-x-3 ${iconName ? 'py-4' : 'py-3'}`}
    >
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Start}
        className="min-w-0 flex-1 gap-x-3"
      >
        {iconName ? (
          <Icon
            name={iconName}
            size={IconSize.Lg}
            color={IconColor.IconDefault}
          />
        ) : null}
        <Box className="min-w-0 flex-1 gap-y-1">
          <Text
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            color={TextColor.TextDefault}
          >
            {label}
          </Text>
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            testID={ProHubDetailTestIds.ROW_SUBTITLE(id)}
          >
            {subtitle}
          </Text>
        </Box>
      </Box>
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        className="gap-x-1"
      >
        {value ? (
          <Text
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            color={TextColor.SuccessDefault}
            testID={ProHubDetailTestIds.ROW_VALUE(id)}
          >
            {value}
          </Text>
        ) : null}
        <Icon
          name={IconName.ArrowRight}
          size={IconSize.Md}
          color={IconColor.IconDefault}
        />
      </Box>
    </Box>
  </Pressable>
);

export default MembershipValueRow;
