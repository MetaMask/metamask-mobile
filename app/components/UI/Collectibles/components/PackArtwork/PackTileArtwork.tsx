import React from 'react';
import { Image } from 'expo-image';
import { Box } from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import type { PackArtwork } from '../../constants/packArtwork';
import { NativePackFoil } from '../CollectiblesDiscovery/NativePackFoil';
import { PACK_TILE_ARTWORK_ASPECT_RATIO } from '../PackCard/PackCard.layout';

/** Pack artwork in a stable 203:338 frame with the list-specific inset; export margins are preserved. */
export function PackTileArtwork({
  artwork,
  name,
  testID,
  padding = 2,
}: {
  artwork: PackArtwork;
  name: string;
  testID: string;
  padding?: 2 | 3;
}) {
  const tw = useTailwind();
  return (
    <Box padding={padding} twClassName="w-full overflow-hidden">
      <Image
        source={{ uri: artwork.image }}
        style={tw.style('absolute inset-0 h-full w-full', {
          opacity: 0.15,
          transform: [{ scale: 1.1 }],
        })}
        contentFit="cover"
        blurRadius={16}
        cachePolicy="memory-disk"
        recyclingKey={artwork.image}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
      <NativePackFoil
        source={artwork.image}
        name={name}
        aspectRatio={PACK_TILE_ARTWORK_ASPECT_RATIO}
        testID={testID}
      />
    </Box>
  );
}
