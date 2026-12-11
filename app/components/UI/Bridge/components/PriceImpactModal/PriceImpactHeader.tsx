import React from 'react';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  BoxJustifyContent,
  ButtonIcon,
  ButtonIconSize,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import CapsuleGlass from '../../../../../component-library/components-temp/CapsuleGlass';

interface PriceImpactHeaderProps {
  onClose: () => void;
  iconName?: IconName;
  iconColor?: IconColor;
  content: string;
}

export function PriceImpactHeader({
  onClose,
  iconColor,
  iconName,
  content,
}: PriceImpactHeaderProps) {
  return (
    <Box
      paddingHorizontal={2}
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Start}
      className={'py-2'}
    >
      <Box className="flex-1" />
      <Box alignItems={BoxAlignItems.Center}>
        {iconColor && iconName && (
          <Icon name={iconName} size={IconSize.Xl} color={iconColor} />
        )}
        <Text variant={TextVariant.HeadingMd} className={'mt-4 text-center'}>
          {strings(content)}
        </Text>
      </Box>
      <Box
        className="flex-1"
        flexDirection={BoxFlexDirection.Row}
        justifyContent={BoxJustifyContent.End}
      >
        <CapsuleGlass className="size-10 justify-center">
          <ButtonIcon
            iconName={IconName.Close}
            size={ButtonIconSize.Md}
            onPress={onClose}
          />
        </CapsuleGlass>
      </Box>
    </Box>
  );
}
