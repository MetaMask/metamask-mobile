import React from 'react';
import {
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../locales/i18n';
import { useFormatters } from '#app/components/hooks/useFormatters';
import type { ListedPack } from '../types/packs';
import { collectiblesTestIds } from '../Collectibles.testIds';
import CapsuleGlass from '../../../component-library/components-temp/CapsuleGlass';
import { Pressable } from '#app/components/UI/primitives/Pressable';
import { View } from '#app/components/UI/primitives/View';
import { FlameCounter } from './FlameCounter';
import { PackArt } from './PackArt';
import { trendingPackOpensThreshold } from '../Collectibles.constants';

interface Props {
  pack: ListedPack;
  onPress?: (pack: ListedPack) => void;
  onBuyPress?: (pack: ListedPack) => void;
}

export function PackListingTile({ pack, onPress, onBuyPress }: Props) {
  const { formatCurrency, formatNumber } = useFormatters();
  const price = formatCurrency(pack.priceUsd, 'USD', {
    maximumFractionDigits: 0,
  });

  return (
    <View className="gap-2" testID={collectiblesTestIds.packsTile(pack.code)}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={strings('collectibles.packs.tile_label', {
          name: pack.name,
          opens: strings(
            pack.openedCount >= trendingPackOpensThreshold
              ? 'collectibles.home.opens_trending'
              : 'collectibles.home.opens',
            {
              count: pack.openedCount,
              formattedCount: formatNumber(pack.openedCount),
            },
          ),
        })}
        className="gap-2"
        pressedClassName="opacity-70"
        onPress={() => onPress?.(pack)}
        testID={collectiblesTestIds.packsTileDetail(pack.code)}
      >
        <PackArt
          code={pack.code}
          imageUrl={pack.imageUrl}
          badge={
            <CapsuleGlass className="h-6 px-2">
              <FlameCounter
                compact
                value={pack.openedCount}
                thresholds={[trendingPackOpensThreshold]}
                testID={collectiblesTestIds.flame(pack.code)}
              />
            </CapsuleGlass>
          }
        />
        <Text
          variant={TextVariant.BodySm}
          fontWeight={FontWeight.Medium}
          numberOfLines={1}
        >
          {pack.name}
        </Text>
      </Pressable>
      <Button
        variant={ButtonVariant.Secondary}
        size={ButtonSize.Sm}
        isFullWidth
        accessibilityLabel={strings('collectibles.packs.open_pack_price', {
          name: pack.name,
          price,
        })}
        onPress={() => onBuyPress?.(pack)}
        testID={collectiblesTestIds.packsTileBuy(pack.code)}
      >
        {strings('collectibles.packs.open_price', { price })}
      </Button>
    </View>
  );
}
