import React, { useState, type ReactNode } from 'react';
import { strings } from '../../../../../locales/i18n';
import { collectiblesTestIds } from '../Collectibles.testIds';
import { trendingPackOpensThreshold } from '../Collectibles.constants';
import { CapsuleGlass } from '../../primitives/CapsuleGlass';
import { Image } from '../../primitives/Image';
import { View } from '../../primitives/View';
import { ArtworkFallback } from './ArtworkFallback';
import { FlameCounter } from './FlameCounter';

interface Props {
  code: string;
  openedCount: number;
  imageUrl?: string;
  imageContentFit?: 'contain' | 'cover';
  className?: string;
  artClassName?: string;
  isBadgeAccessible?: boolean;
  badge?: ReactNode;
}

export function PackArt({
  code,
  openedCount,
  imageUrl,
  imageContentFit = 'contain',
  className = 'p-2',
  artClassName = 'h-56',
  isBadgeAccessible = true,
  badge,
}: Props) {
  const [failedImageUrl, setFailedImageUrl] = useState<string>();
  const hasArtFailed = failedImageUrl === imageUrl;

  return (
    <View className={`overflow-hidden rounded-xl bg-muted ${className}`}>
      {imageUrl && !hasArtFailed ? (
        <Image
          source={{ uri: imageUrl }}
          contentFit={imageContentFit}
          className={`w-full rounded-lg ${artClassName}`}
          onError={() => setFailedImageUrl(imageUrl)}
          testID={collectiblesTestIds.packsTileArt(code)}
        />
      ) : (
        <ArtworkFallback
          className={`w-full rounded-lg ${artClassName}`}
          testID={collectiblesTestIds.packsTileArtPlaceholder(code)}
        />
      )}
      {badge ? (
        <View className="absolute left-2 top-2">{badge}</View>
      ) : (
        <View className="absolute left-2 top-2">
          <CapsuleGlass className="h-6 flex-row items-center gap-0.5 px-2">
            <FlameCounter
              compact
              value={openedCount}
              thresholds={[trendingPackOpensThreshold]}
              testID={collectiblesTestIds.flame(code)}
              accessibilityLabel={
                isBadgeAccessible
                  ? (formattedCount) =>
                      strings(
                        openedCount >= trendingPackOpensThreshold
                          ? 'collectibles.home.opens_trending'
                          : 'collectibles.home.opens',
                        { count: openedCount, formattedCount },
                      )
                  : undefined
              }
            />
          </CapsuleGlass>
        </View>
      )}
    </View>
  );
}
