import React from 'react';
import {
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { View } from '../../primitives/View';

interface Props {
  icon?: IconName;
  title: string;
  description: string;
  actionLabel: string;
  onAction: () => void;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}: Props) {
  return (
    <View className="items-center gap-2 px-6 py-10">
      {icon && (
        <Icon
          name={icon}
          size={IconSize.Xl}
          color={IconColor.IconAlternative}
        />
      )}
      <Text
        variant={TextVariant.HeadingSm}
        fontWeight={FontWeight.Bold}
        className="text-center"
      >
        {title}
      </Text>
      <Text
        variant={TextVariant.BodyMd}
        color={TextColor.TextAlternative}
        className="text-center"
      >
        {description}
      </Text>
      <View className="mt-2 items-center">
        <Button
          variant={ButtonVariant.Secondary}
          size={ButtonSize.Md}
          onPress={onAction}
        >
          {actionLabel}
        </Button>
      </View>
    </View>
  );
}
