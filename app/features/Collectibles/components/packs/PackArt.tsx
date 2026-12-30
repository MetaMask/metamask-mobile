import React, { useState, type ReactNode } from 'react';
import { collectiblesTestIds } from '#app/features/Collectibles/Collectibles.testIds';
import { Image } from '#app/components/UI/primitives/Image';
import { View } from '#app/components/UI/primitives/View';
import { ArtworkFallback } from '#app/features/Collectibles/components/ArtworkFallback';

interface Props {
  code: string;
  imageUrl?: string;
  imageContentFit?: 'contain' | 'cover';
  className?: string;
  artClassName?: string;
  badge?: ReactNode;
}

export function PackArt({
  code,
  imageUrl,
  imageContentFit = 'contain',
  className = 'p-2',
  artClassName = 'h-56',
  badge,
}: Props) {
  const [failedImageUrl, setFailedImageUrl] = useState<string>();
  const hasArtFailed = failedImageUrl === imageUrl;

  return (
    <View className={`overflow-hidden rounded-xl bg-muted ${className}`}>
      {imageUrl && !hasArtFailed ? (
        <Image
          source={{ uri: imageUrl }}
          recyclingKey={code}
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
      {badge && <View className="absolute left-2 top-2">{badge}</View>}
    </View>
  );
}
