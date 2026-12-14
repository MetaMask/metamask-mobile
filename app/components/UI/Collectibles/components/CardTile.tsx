import React, { useState } from 'react';
import {
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { useFormatters } from '../../../hooks/useFormatters';
import { collectiblesTestIds } from '../Collectibles.testIds';
import type { CollectiblesInventoryCard } from '../types/collectibles';
import { CapsuleGlass } from '../../primitives/CapsuleGlass';
import { Image } from '../../primitives/Image';
import { Pressable } from '../../primitives/Pressable';
import { View } from '../../primitives/View';
import { usdFromBaseUnits } from '../providers/pack-partner/utils/format';
import { ArtworkFallback } from './ArtworkFallback';
import { CardRarityGlow } from './CardRarityGlow';

interface Props {
  card: CollectiblesInventoryCard;
  buybackLabel?: string;
  onPress?: () => void;
}

export function CardTile({ card, buybackLabel, onPress }: Props) {
  const { formatCurrency } = useFormatters();

  const [failedImageUrl, setFailedImageUrl] = useState<string>();
  const [aspectRatio, setAspectRatio] = useState<number>();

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
      accessibilityRole="button"
      accessibilityLabel={strings('collectibles.collection.card_label', {
        name,
        value,
      })}
      className="gap-2"
      pressedClassName="opacity-70"
      onPress={onPress}
      testID={collectiblesTestIds.collectionTile(card.cardId)}
    >
      <View className="overflow-hidden rounded-xl border border-muted bg-default">
        {card.rarity ? <CardRarityGlow rarity={card.rarity} /> : null}
        <View className="p-3">
          {imageUrl && failedImageUrl !== imageUrl ? (
            <Image
              source={{ uri: imageUrl }}
              contentFit="contain"
              className={
                aspectRatio ? 'w-full rounded-lg' : 'h-56 w-full rounded-lg'
              }
              style={{ aspectRatio }}
              onLoad={({ source }) =>
                setAspectRatio(source.width / source.height)
              }
              onError={() => setFailedImageUrl(imageUrl)}
              testID={collectiblesTestIds.collectionTileArt(card.cardId)}
            />
          ) : (
            <ArtworkFallback
              className="h-56 w-full rounded-lg"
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
