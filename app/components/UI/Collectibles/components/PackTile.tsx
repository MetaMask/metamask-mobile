import React, { type ReactNode } from 'react';
import { useLinkProps } from '@react-navigation/native';
import {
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
import { PackArt } from './PackArt';

export const packTileWidth = 192;

interface Props {
  pack: HomePack;
  width?: number;
  badge?: ReactNode;
  caption?: string;
}

export function PackTile({
  pack,
  width = packTileWidth,
  badge,
  caption,
}: Props) {
  const { formatCurrency } = useFormatters();

  const buySheetLink = useLinkProps<CollectiblesParamList>({
    screen: collectiblesRoutes.buySheet,
    params: { packCode: pack.code, name: pack.name, priceUsd: pack.priceUsd },
  });

  const priceLabel = formatCurrency(pack.priceUsd, 'USD');

  return (
    <View
      className="gap-2"
      style={{ width }}
      testID={collectiblesTestIds.tile(pack.code)}
    >
      <PackArt
        code={pack.code}
        openedCount={pack.openedCount}
        imageUrl={pack.imageUrl}
        imageContentFit={pack.imageContentFit}
        className="p-3"
        artClassName="h-[276px]"
        badge={badge}
      />
      <View>
        <Text variant={TextVariant.BodyMd} numberOfLines={1}>
          {pack.name}
        </Text>
        {caption ? (
          <Text
            variant={TextVariant.BodySm}
            color={TextColor.TextAlternative}
            numberOfLines={1}
          >
            {caption}
          </Text>
        ) : null}
        <Pressable
          {...buySheetLink}
          role="button"
          accessibilityRole="button"
          className="mt-1 self-center rounded-full bg-background-alternative px-3 py-1"
          pressedClassName="opacity-70"
          accessibilityHint={strings('collectibles.buy_sheet.open_hint', {
            name: pack.name,
          })}
          hitSlop={11}
        >
          <Text variant={TextVariant.BodySm} color={TextColor.TextDefault}>
            {strings('collectibles.packs.open_price', { price: priceLabel })}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
