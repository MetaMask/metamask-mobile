import React, { useState } from 'react';
import {
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { useFormatters } from '#app/components/hooks/useFormatters';
import { collectiblesTestIds } from '#app/features/Collectibles/Collectibles.testIds';
import type { CollectiblesInventoryCard } from '#app/features/Collectibles/types/collectibles';
import CapsuleGlass from '#app/component-library/components-temp/CapsuleGlass';
import { Image } from '#app/components/UI/primitives/Image';
import { Pressable } from '#app/components/UI/primitives/Pressable';
import { View } from '#app/components/UI/primitives/View';
import { usdFromBaseUnits } from '#app/features/Collectibles/providers/pack-partner/utils/format';
import { slabAspectRatio } from '#app/features/Collectibles/Collectibles.constants';
import { ArtworkFallback } from '#app/features/Collectibles/components/ArtworkFallback';
import { CardRarityGlow } from '#app/features/Collectibles/components/cards/CardRarityGlow';

interface Props {
  card: CollectiblesInventoryCard;
  buybackLabel?: string;
  onPress?: () => void;
}

export function CardTile({ card, buybackLabel, onPress }: Readonly<Props>) {
  const { formatCurrency } = useFormatters();

  const [failedImageUrl, setFailedImageUrl] = useState<string>();

  const imageUrl = card.thumbnailUrl ?? card.imageUrl;
  const name = card.name ?? strings('collectibles.revealed_card.unnamed');
  const subtitle = [card.year, card.set].filter(Boolean).join(' ');
  const grading = [card.gradingCompany, card.grade].filter(Boolean).join(' ');
  const value =
    card.insuredValue == null
      ? strings('collectibles.collection.no_value')
      : formatCurrency(usdFromBaseUnits(card.insuredValue), 'USD');
  const valueLine = grading ? `${value} · ${grading}` : value;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={strings('collectibles.collection.card_label', {
        name,
        value,
      })}
      className="gap-2"
      pressedClassName="opacity-70"
      testID={collectiblesTestIds.collectionTile(card.cardId)}
    >
      <View className="overflow-hidden rounded-xl border border-muted bg-default">
        {card.rarity ? <CardRarityGlow rarity={card.rarity} /> : null}
        <View className="p-3">
          {imageUrl && failedImageUrl !== imageUrl ? (
            <Image
              source={{ uri: imageUrl }}
              recyclingKey={card.cardId}
              contentFit="contain"
              className="w-full rounded-lg"
              style={{ aspectRatio: slabAspectRatio }}
              onError={() => setFailedImageUrl(imageUrl)}
              testID={collectiblesTestIds.collectionTileArt(card.cardId)}
            />
          ) : (
            <ArtworkFallback
              className="w-full rounded-lg"
              style={{ aspectRatio: slabAspectRatio }}
              testID={collectiblesTestIds.collectionTileArtFallback(
                card.cardId,
              )}
            />
          )}
          {buybackLabel ? (
            <View
              className="absolute left-2 top-2"
              testID={collectiblesTestIds.collectionBuyback(card.cardId)}
            >
              <CapsuleGlass className="h-6 px-2">
                <Text
                  variant={TextVariant.BodyXs}
                  fontWeight={FontWeight.Medium}
                >
                  {buybackLabel}
                </Text>
              </CapsuleGlass>
            </View>
          ) : null}
        </View>
      </View>
      <View className="gap-0.5">
        <Text
          variant={TextVariant.BodySm}
          fontWeight={FontWeight.Medium}
          numberOfLines={1}
        >
          {name}
        </Text>
        {subtitle ? (
          <Text
            variant={TextVariant.BodyXs}
            color={TextColor.TextAlternative}
            numberOfLines={1}
          >
            {subtitle}
          </Text>
        ) : null}
        <Text variant={TextVariant.BodyXs} numberOfLines={1}>
          {valueLine}
        </Text>
      </View>
    </Pressable>
  );
}
