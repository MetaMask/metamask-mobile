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

export type MembershipValueRowTone = 'earned' | 'action';

interface MembershipValueRowProps {
  id: string;
  iconName: IconName;
  label: string;
  /** Text before the arrow. A row with no value shows only the arrow. */
  value?: string;
  /** `earned` is green. `action` is blue and asks the user to start. */
  tone?: MembershipValueRowTone;
  onPress: () => void;
}

const MembershipValueRow = ({
  id,
  iconName,
  label,
  value,
  tone = 'earned',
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
      className="gap-x-3 py-4"
    >
      <Icon name={iconName} size={IconSize.Lg} color={IconColor.IconDefault} />
      <Box className="min-w-0 flex-1">
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          color={TextColor.TextDefault}
        >
          {label}
        </Text>
      </Box>
      {value ? (
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          color={
            tone === 'earned'
              ? TextColor.SuccessDefault
              : TextColor.PrimaryDefault
          }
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
  </Pressable>
);

export default MembershipValueRow;
