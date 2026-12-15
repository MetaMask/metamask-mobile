import { useTailwind } from '@metamask/design-system-twrnc-preset';
import React, { useCallback, useEffect, useState } from 'react';
import { Image, StyleSheet, View, type ImageLoadEvent } from 'react-native';
import { Skeleton } from '../../../../component-library/components-temp/Skeleton';

/** Used until the GIF reports its size. */
const DEFAULT_ASPECT_RATIO = 1;
/** Portrait GIFs stop at 4:5 so a tall one cannot take over the feed. */
const MIN_ASPECT_RATIO = 4 / 5;
const MAX_ASPECT_RATIO = 3;

/**
 * Measured ratios by URI, so a recycled or remounted row lays out at the right
 * height straight away instead of jumping from square.
 */
const aspectRatioCache = new Map<string, number>();

export const clampGifAspectRatio = (width: number, height: number): number => {
  if (!(width > 0) || !(height > 0)) {
    return DEFAULT_ASPECT_RATIO;
  }
  return Math.min(MAX_ASPECT_RATIO, Math.max(MIN_ASPECT_RATIO, width / height));
};

export interface SocialFeedGifProps {
  uri: string;
  testID?: string;
  /**
   * When false, keep the sized frame and unmount the image so Android can
   * release the decoded GIF. Defaults to visible for embeds that are not in a
   * virtualized list.
   */
  visible?: boolean;
}

/** A feed or composer GIF at its own aspect ratio, full width. */
const SocialFeedGif: React.FC<SocialFeedGifProps> = ({
  uri,
  testID,
  visible = true,
}) => {
  const tw = useTailwind();
  const [measured, setMeasured] = useState<{
    uri: string;
    ratio: number;
  } | null>(null);
  const [settledUri, setSettledUri] = useState<string | null>(null);
  const isLoading = settledUri !== uri;
  const aspectRatio =
    (measured?.uri === uri ? measured.ratio : undefined) ??
    aspectRatioCache.get(uri) ??
    DEFAULT_ASPECT_RATIO;

  useEffect(() => {
    if (!visible) {
      setSettledUri(null);
    }
  }, [visible]);

  const handleLoad = useCallback(
    (event: ImageLoadEvent) => {
      const { width, height } = event.nativeEvent.source;
      const ratio = clampGifAspectRatio(width, height);
      aspectRatioCache.set(uri, ratio);
      setMeasured({ uri, ratio });
      setSettledUri(uri);
    },
    [uri],
  );

  const handleError = useCallback(() => {
    setSettledUri(uri);
  }, [uri]);

  const frameStyle = [tw.style('w-full'), { aspectRatio }];
  if (!visible) {
    return <View style={frameStyle} testID={testID} />;
  }

  return (
    <View style={tw.style('relative w-full')}>
      <Image
        source={{ uri }}
        onLoad={handleLoad}
        onError={handleError}
        resizeMode="cover"
        style={frameStyle}
        testID={testID}
      />
      {isLoading ? (
        <View
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
          testID={testID ? `${testID}-skeleton` : undefined}
        >
          <Skeleton width="100%" height="100%" />
        </View>
      ) : null}
    </View>
  );
};

export default SocialFeedGif;
