import React, { type Ref } from 'react';
import {
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { Pressable } from '../../primitives/Pressable';
import { View } from '../../primitives/View';
import { Sheet, type SheetRef } from './Sheet';

interface CardOption {
  iconName: IconName;
  label: string;
  description: string;
}

interface Props {
  ref?: Ref<SheetRef>;
  showTransfer: boolean;
  showReplay: boolean;
}

export function CardOptionsSheet({ ref, showTransfer, showReplay }: Props) {
  const transfer = {
    iconName: IconName.Send,
    label: strings('collectibles.card_details.transfer'),
    description: strings('collectibles.card_details.transfer_description'),
  };
  const replay = {
    iconName: IconName.Refresh,
    label: strings('collectibles.card_details.replay_reveal'),
    description: strings('collectibles.card_details.replay_reveal_description'),
  };
  const options: CardOption[] = [
    ...(showTransfer ? [transfer] : []),
    {
      iconName: IconName.Mail,
      label: strings('collectibles.card_details.redeem'),
      description: strings('collectibles.card_details.redeem_description'),
    },
    {
      iconName: IconName.Tag,
      label: strings('collectibles.card_details.marketplace'),
      description: strings('collectibles.card_details.marketplace_description'),
    },
    ...(showReplay ? [replay] : []),
  ];

  return (
    <Sheet ref={ref}>
      <Text variant={TextVariant.HeadingSm} className="px-4 pb-2 text-center">
        {strings('collectibles.card_details.options')}
      </Text>
      {options.map((option) => (
        <Pressable
          key={option.label}
          accessibilityRole="button"
          className="flex-row items-center gap-4 px-4 py-3"
          pressedClassName="bg-pressed"
        >
          <Icon
            name={option.iconName}
            size={IconSize.Md}
            color={IconColor.IconDefault}
          />
          <View className="flex-1">
            <Text variant={TextVariant.BodyMd}>{option.label}</Text>
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
            >
              {option.description}
            </Text>
          </View>
          <Icon
            name={IconName.ArrowRight}
            size={IconSize.Sm}
            color={IconColor.IconAlternative}
          />
        </Pressable>
      ))}
    </Sheet>
  );
}
