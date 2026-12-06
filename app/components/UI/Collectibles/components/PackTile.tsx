import React, { type ReactNode } from 'react';
import { useLinkProps } from '@react-navigation/native';
import {
  Button,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import { useFormatters } from '../../../hooks/useFormatters';
import type { HomePack } from '../types/packs';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { View } from '../../primitives/View';
import { Pressable } from '../../primitives/Pressable';
import { collectiblesRoutes, type CollectiblesParamList } from '../routeNames';
import { trendingPackOpensThreshold } from '../Collectibles.constants';
import { PackArt } from './PackArt';

export const packTileWidth = 192;

interface Props {
  pack: HomePack;
  width?: number;
  badge?: ReactNode;
  caption?: string;
  badgeLabel?: string;
  ctaLink?: ReturnType<typeof useLinkProps>;
}

export function PackTile({
  pack,
  width = packTileWidth,
  badge,
  caption,
  badgeLabel,
  ctaLink,
}: Props) {
  const { formatCurrency, formatNumber } = useFormatters();

  const detailLink = useLinkProps<CollectiblesParamList>({
    screen: collectiblesRoutes.root,
    params: {
      screen: collectiblesRoutes.packDetail,
      params: { packCode: pack.code },
    },
  });

  const priceLabel = formatCurrency(pack.priceUsd, 'USD');
  const opensLabel = strings(
    pack.openedCount >= trendingPackOpensThreshold
      ? 'collectibles.home.opens_trending'
      : 'collectibles.home.opens',
    {
      count: pack.openedCount,
      formattedCount: formatNumber(pack.openedCount),
    },
  );

  return (
    <View
      className="gap-2"
      style={{ width }}
      testID={collectiblesTestIds.tile(pack.code)}
    >
      <Pressable
        {...detailLink}
        role="button"
        accessibilityRole="button"
        accessibilityLabel={strings('collectibles.packs.tile_label', {
          name: pack.name,
          opens: badgeLabel ?? opensLabel,
        })}
        pressedClassName="opacity-70"
        testID={collectiblesTestIds.tileDetail(pack.code)}
      >
        <PackArt
          code={pack.code}
          imageUrl={pack.imageUrl}
          imageContentFit={pack.imageContentFit}
          className="p-3"
          artClassName="h-[276px]"
          badge={badge}
        />
      </Pressable>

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

        {ctaLink && (
          <Button
            {...ctaLink}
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
