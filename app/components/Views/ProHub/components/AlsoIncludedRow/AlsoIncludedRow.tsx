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
import { strings } from '../../../../../../locales/i18n';
import type { AlsoIncludedItem } from '../../ProHub.constants';
import { AlsoIncludedRowTestIds } from './AlsoIncludedRow.testIds';

interface AlsoIncludedRowProps {
  item: AlsoIncludedItem;
  /** Opens the detail screen for this benefit. */
  onPress?: () => void;
  testID?: string;
}

const AlsoIncludedRow = ({ item, onPress, testID }: AlsoIncludedRowProps) => (
  <Pressable
    onPress={onPress}
    disabled={!onPress}
    accessibilityRole={onPress ? 'button' : undefined}
    testID={testID ?? AlsoIncludedRowTestIds.ROW(item.id)}
  >
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Center}
      className="gap-x-3 py-4"
    >
      <Icon
        name={item.iconName}
        size={IconSize.Lg}
        color={IconColor.IconDefault}
      />
      <Box className="min-w-0 flex-1">
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          color={TextColor.TextDefault}
        >
          {strings(item.titleKey)}
        </Text>
      </Box>
      <Icon
        name={IconName.ArrowRight}
        size={IconSize.Md}
        color={IconColor.IconAlternative}
      />
    </Box>
  </Pressable>
);

export default AlsoIncludedRow;
