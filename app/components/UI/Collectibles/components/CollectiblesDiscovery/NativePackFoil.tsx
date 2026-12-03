import React from 'react';
import { StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { Box } from '@metamask/design-system-react-native';

const styles = StyleSheet.create({
  artwork: { width: '100%', height: '100%' },
});

/** Full designer-supplied artwork, including its transparent margins. */
export function NativePackFoil({
  source,
  name,
  height,
  aspectRatio = 3 / 5,
  testID,
}: {
  source: string;
  name: string;
  height?: number;
  aspectRatio?: number;
  testID?: string;
}) {
  return (
    <Box
      twClassName={`overflow-hidden${height === undefined ? ' w-full' : ''}`}
      style={
        height === undefined
          ? { aspectRatio }
          : { width: height * aspectRatio, height }
      }
    >
      <Image
        source={{ uri: source }}
        style={styles.artwork}
        contentFit="contain"
        cachePolicy="memory-disk"
        recyclingKey={source}
        accessibilityLabel={name}
        testID={testID}
      />
    </Box>
  );
}
