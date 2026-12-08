import React, { useState } from 'react';
import {
  FontWeight,
  Skeleton,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { useFormatters } from '../../../hooks/useFormatters';
import { collectiblesTestIds } from '../Collectibles.testIds';
import type { CollectiblesInventoryCard } from '../types/collectibles';
import { rarityBorderClassNames } from '../utils/rarity';
import { Image } from '../../primitives/Image';
import { Pressable } from '../../primitives/Pressable';
import { View } from '../../primitives/View';
import { ArtworkFallback } from './ArtworkFallback';

interface Props {
  card: CollectiblesInventoryCard;
  className?: string;
  onPress?: (card: CollectiblesInventoryCard) => void;
}

export function CardListItem({ card, className = '', onPress }: Props) {
  const { formatCurrency } = useFormatters();

  const [failedImageUrl, setFailedImageUrl] = useState<string>();

  const imageUrl = card.thumbnailUrl ?? card.imageUrl;
  const name = card.name ?? strings('collectibles.revealed_card.unnamed');
  const frameClassName = card.rarity
    ? rarityBorderClassNames[card.rarity]
    : 'border-muted';
  const identity = [card.year, card.set].filter(Boolean).join(' ');
  const grade = [card.gradingCompany, card.grade].filter(Boolean).join(' ');
  const rarity = card.rarity
    ? strings(`collectibles.rarity.${card.rarity}`)
    : undefined;
  const value =
    card.insuredValue == null
      ? strings('collectibles.pack_detail.no_value')
      : formatCurrency(Number(card.insuredValue) / 1e6, 'USD', {
          minimumFractionDigits: 0,
          maximumFractionDigits: 0,
        });
  const accessibilityLabel = [name, identity, rarity, value, grade]
    .filter(Boolean)
    .join(', ');

  const content = (
    <>
      <View
        className={`overflow-hidden rounded-xl border-2 bg-muted p-2 ${frameClassName}`}
      >
        {imageUrl && failedImageUrl !== imageUrl ? (
          <Image
            source={{ uri: imageUrl }}
            contentFit="contain"
            className="aspect-[2/3] w-full rounded-lg"
            onError={() => setFailedImageUrl(imageUrl)}
            testID={collectiblesTestIds.cardListItemArt(card.cardId)}
          />
        ) : (
          <ArtworkFallback
            className="aspect-[2/3] w-full rounded-lg"
            testID={collectiblesTestIds.cardListItemArtFallback(card.cardId)}
          />
        )}
      </View>
      <View>
        <Text
          variant={TextVariant.BodySm}
          fontWeight={FontWeight.Medium}
          numberOfLines={1}
        >
          {name}
        </Text>
        {identity ? (
          <Text
            variant={TextVariant.BodyXs}
            color={TextColor.TextAlternative}
            numberOfLines={1}
          >
            {identity}
          </Text>
        ) : null}
        <Text variant={TextVariant.BodyXs} numberOfLines={1}>
          {grade
            ? strings('collectibles.pack_detail.value_grade', { value, grade })
            : value}
        </Text>
      </View>
    </>
  );

  if (!onPress) {
    return (
      <View
        accessible
        accessibilityLabel={accessibilityLabel}
        className={`gap-2 ${className}`}
        testID={collectiblesTestIds.cardListItem(card.cardId)}
      >
        {content}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      className={`gap-2 ${className}`}
      pressedClassName="opacity-70"
      onPress={() => onPress(card)}
      testID={collectiblesTestIds.cardListItem(card.cardId)}
    >
      {content}
    </Pressable>
  );
}

interface SkeletonProps {
  className?: string;
}

export function CardListItemSkeleton({ className = '' }: SkeletonProps) {
  return (
    <View className={`gap-2 ${className}`}>
      <Skeleton className="aspect-[2/3] w-full rounded-xl" />
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="h-4 w-1/2" />
    </View>
  );
}
