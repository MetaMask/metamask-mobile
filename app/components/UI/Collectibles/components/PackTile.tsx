import React, { type ReactNode } from 'react';
import type { useLinkProps } from '@react-navigation/native';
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
import { PackArt } from './PackArt';

export const packTileWidth = 192;

interface Props {
  pack: HomePack;
  width?: number;
  badge?: ReactNode;
  caption?: string;
  ctaLink?: ReturnType<typeof useLinkProps>;
}

export function PackTile({
  pack,
  width = packTileWidth,
  badge,
  caption,
  ctaLink,
}: Props) {
  const { formatCurrency } = useFormatters();
  const priceLabel = formatCurrency(pack.priceUsd, 'USD', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });

  return (
    <View
      className="gap-2"
      style={{ width }}
      testID={collectiblesTestIds.tile(pack.code)}
    >
      <PackArt
        code={pack.code}
        imageUrl={pack.imageUrl}
        imageContentFit={pack.imageContentFit}
        className="p-3"
        artClassName="h-[276px]"
        badge={badge}
      />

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
