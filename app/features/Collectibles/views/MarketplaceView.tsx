import React from 'react';
import {
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import { View } from '#app/components/UI/primitives/View';

interface Props {
  headerInset?: number;
}

export function MarketplaceView({ headerInset = 0 }: Props) {
  return (
    <View
      className="flex-1 items-center justify-center px-6"
      style={{ paddingTop: headerInset }}
    >
      <Text variant={TextVariant.HeadingSm} color={TextColor.TextAlternative}>
        {strings('collectibles.marketplace.coming_soon')}
      </Text>
    </View>
  );
}
