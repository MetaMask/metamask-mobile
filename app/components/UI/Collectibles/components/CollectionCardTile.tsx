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
import type { CollectiblesCard } from '../types/collectibles';
import { CapsuleGlass } from '../../primitives/CapsuleGlass';
import { Image } from '../../primitives/Image';
import { Pressable } from '../../primitives/Pressable';
import { View } from '../../primitives/View';
import { ArtworkFallback } from './ArtworkFallback';

interface Props {
  card: CollectiblesCard;
  buybackLabel?: string;
  onPress?: (card: CollectiblesCard) => void;
}

export function CollectionCardTile({ card, buybackLabel, onPress }: Props) {
  const { formatCurrency } = useFormatters();

  const [failedImageUrl, setFailedImageUrl] = useState<string>();

  const imageUrl = card.thumbnailUrl ?? card.imageUrl;
  const name = card.name ?? strings('collectibles.revealed_card.unnamed');
  const value =
    card.insuredValue == null
      ? strings('collectibles.collection.no_value')
      : formatCurrency(Number(card.insuredValue) / 1e6, 'USD', {
          minimumFractionDigits: 0,
          maximumFractionDigits: 0,
        });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={strings('collectibles.collection.card_label', {
        name,
        value,
      })}
      className="gap-2"
      pressedClassName="opacity-70"
      onPress={() => onPress?.(card)}
      testID={collectiblesTestIds.collectionTile(card.cardId)}
    >
      <View className="overflow-hidden rounded-xl bg-muted p-2">
        {imageUrl && failedImageUrl !== imageUrl ? (
          <Image
            source={{ uri: imageUrl }}
            contentFit="contain"
            className="h-56 w-full rounded-lg"
            onError={() => setFailedImageUrl(imageUrl)}
            testID={collectiblesTestIds.collectionTileArt(card.cardId)}
          />
        ) : (
          <ArtworkFallback
            className="h-56 w-full rounded-lg"
            testID={collectiblesTestIds.collectionTileArtFallback(card.cardId)}
          />
        )}
        {buybackLabel ? (
          <View
            className="absolute left-2 top-2"
            testID={collectiblesTestIds.collectionBuyback(card.cardId)}
          >
            <CapsuleGlass className="h-6 px-2">
              <Text variant={TextVariant.BodyXs} fontWeight={FontWeight.Medium}>
                {buybackLabel}
              </Text>
            </CapsuleGlass>
          </View>
        ) : null}
      </View>
      <View>
        <Text
          variant={TextVariant.BodySm}
          fontWeight={FontWeight.Medium}
          numberOfLines={1}
        >
          {name}
        </Text>
        <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
          {value}
        </Text>
      </View>
    </Pressable>
  );
}
