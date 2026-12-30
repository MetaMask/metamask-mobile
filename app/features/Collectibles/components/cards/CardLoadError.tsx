import React from 'react';
import {
  Button,
  ButtonVariant,
  Icon,
  IconColor,
  IconName,
  IconSize,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { View } from '#app/components/UI/primitives/View';

interface Props {
  onRetry: () => void;
  isDisabled: boolean;
  testID?: string;
}

export function CardLoadError({ onRetry, isDisabled, testID }: Props) {
  return (
    <View
      className="items-center gap-2 rounded-xl bg-muted p-6"
      testID={testID}
    >
      <Icon
        name={IconName.Danger}
        size={IconSize.Lg}
        color={IconColor.IconAlternative}
      />
      <Text className="text-center">
        {strings('collectibles.revealed_card.load_error')}
      </Text>
      <Text
        variant={TextVariant.BodySm}
        color={TextColor.TextAlternative}
        className="text-center"
      >
        {strings('collectibles.revealed_card.card_safe')}
      </Text>
      <Button
        variant={ButtonVariant.Secondary}
        onPress={onRetry}
        isDisabled={isDisabled}
      >
        {strings('collectibles.revealed_card.retry')}
      </Button>
    </View>
  );
}
