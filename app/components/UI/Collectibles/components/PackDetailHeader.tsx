import React, { useState } from 'react';
import {
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { useFormatters } from '../../../hooks/useFormatters';
import type { CollectiblesPack } from '../types/collectibles';
import { useCollectiblesPacks } from '../hooks/collectibles-api/useCollectiblesPacks';
import { openingsFrom, topOpeningRequest } from '../utils/packOpenings';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { Image } from '../../primitives/Image';
import { View } from '../../primitives/View';
import { ArtworkFallback } from './ArtworkFallback';
import { PackActivityLine } from './PackActivityLine';

interface Props {
  pack: CollectiblesPack;
}

export function PackDetailHeader({ pack }: Props) {
  const { formatCurrency, formatNumber } = useFormatters();

  const [failedImageUrl, setFailedImageUrl] = useState<string | null>();

  const { data: topOpenings } = useCollectiblesPacks(
    topOpeningRequest(pack.packType),
  );

  const noValue = strings('collectibles.pack_detail.no_value');
  const formatUsd = (baseUnits?: string | null) =>
    baseUnits == null
      ? noValue
      : formatCurrency(Number(baseUnits) / 1e6, 'USD');
  const stats = [
    {
      key: 'buyback',
      label: strings('collectibles.pack_detail.buyback_rate'),
      value: formatNumber(pack.instantBuybackPercent / 100, {
        style: 'percent',
        maximumFractionDigits: 2,
      }),
    },
    {
      key: 'average',
      label: strings('collectibles.pack_detail.avg_card_value'),
      value: formatUsd(pack.expectedValue),
    },
    {
      key: 'top',
      label: strings('collectibles.pack_detail.top_card'),
      value: formatUsd(openingsFrom(topOpenings)[0]?.card.insuredValue),
    },
  ];

  return (
    <View className="items-center gap-3 px-2">
      {pack.imageUrl && failedImageUrl !== pack.imageUrl ? (
        <Image
          source={{ uri: pack.imageUrl }}
          contentFit="contain"
          className="h-80 w-56 rounded-xl"
          onError={() => setFailedImageUrl(pack.imageUrl)}
          testID={collectiblesTestIds.packDetailArt}
        />
      ) : (
        <ArtworkFallback
          className="h-80 w-56 rounded-xl"
          testID={collectiblesTestIds.packDetailArtFallback}
        />
      )}
      <View className="items-center gap-1">
        <Text variant={TextVariant.BodySm} color={TextColor.TextAlternative}>
          {pack.category}
        </Text>
        <Text
          variant={TextVariant.HeadingLg}
          className="text-center"
          accessibilityRole="header"
        >
          {pack.name}
        </Text>
      </View>
      <View className="w-full flex-row">
        {stats.map((stat, index) => (
          <View
            key={stat.key}
            className={`flex-1 items-center gap-1 px-1 py-3 ${index < stats.length - 1 ? 'border-r border-muted' : ''}`}
          >
            <Text variant={TextVariant.BodyMd} fontWeight={FontWeight.Bold}>
              {stat.value}
            </Text>
            <Text
              variant={TextVariant.BodyXs}
              color={TextColor.TextAlternative}
              className="text-center"
            >
              {stat.label}
            </Text>
          </View>
        ))}
      </View>
      <PackActivityLine packType={pack.packType} />
    </View>
  );
}
