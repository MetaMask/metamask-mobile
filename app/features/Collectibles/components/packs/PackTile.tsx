import React, { type ReactNode } from 'react';
import {
  Button,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { useFormatters } from '#app/components/hooks/useFormatters';
import type { HomePack } from '#app/features/Collectibles/types/packs';
import { collectiblesTestIds } from '#app/features/Collectibles/Collectibles.testIds';
import { Pressable } from '#app/components/UI/primitives/Pressable';
import { View } from '#app/components/UI/primitives/View';
import { PackArt } from '#app/features/Collectibles/components/packs/PackArt';

export const packTileWidth = 192;

interface Props {
  pack: HomePack;
  width?: number;
  badge?: ReactNode;
  caption?: string;
  onPress?: () => void;
  onBuyPress?: () => void;
}

export function PackTile({
  pack,
  width = packTileWidth,
  badge,
  caption,
  onPress,
  onBuyPress,
}: Props) {
  const { formatCurrency } = useFormatters();
  const priceLabel = formatCurrency(pack.priceUsd, 'USD', {
    maximumFractionDigits: 0,
  });

  return (
    <View
      className="gap-2"
      style={{ width }}
      testID={collectiblesTestIds.tile(pack.code)}
    >
      <View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={pack.name}
          disabled={!onPress}
          pressedClassName="opacity-70"
          onPress={onPress}
        >
          <PackArt
            code={pack.code}
            imageUrl={pack.imageUrl}
            imageContentFit={pack.imageContentFit}
            className="p-3"
            artClassName="h-[276px]"
          />
        </Pressable>
        {badge && <View className="absolute left-2 top-2">{badge}</View>}
      </View>

      <View className="gap-2">
        <View>
          <Text numberOfLines={1}>{pack.name}</Text>

          {caption ? (
            <Text
              variant={TextVariant.BodySm}
              color={TextColor.TextAlternative}
              numberOfLines={1}
            >
              {caption}
            </Text>
          ) : null}
        </View>

        {onBuyPress && (
          <Button
            onPress={onBuyPress}
            variant="secondary"
            size="sm"
            isFullWidth
            accessibilityHint={strings('collectibles.buy_sheet.open_hint', {
              name: pack.name,
            })}
          >
            {strings('collectibles.packs.open_price', { price: priceLabel })}
          </Button>
        )}
      </View>
    </View>
  );
}
