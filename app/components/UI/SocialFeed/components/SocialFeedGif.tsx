import React, { useCallback, useState } from 'react';
import { Image, StyleSheet, View, type ImageLoadEvent } from 'react-native';
import { Skeleton } from '../../../../component-library/components-temp/Skeleton';

/** Used until the GIF reports its size. */
const DEFAULT_ASPECT_RATIO = 1;
/** Portrait GIFs stop at 4:5 so a tall one cannot take over the feed. */
const MIN_ASPECT_RATIO = 4 / 5;
const MAX_ASPECT_RATIO = 3;

const styles = StyleSheet.create({
  fullWidth: { width: '100%' },
});

/**
 * Measured ratios by URI, so a recycled or remounted row lays out at the right
 * height straight away instead of jumping from square.
 */
const aspectRatioCache = new Map<string, number>();
const getCachedAspectRatio = (uri: string): number =>
  aspectRatioCache.get(uri) ?? DEFAULT_ASPECT_RATIO;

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

/** One mounted image request and its loading overlay. */
const SocialFeedGifImage: React.FC<
  Pick<SocialFeedGifProps, 'uri' | 'testID'>
> = ({ uri, testID }) => {
  const [measuredAspectRatio, setMeasuredAspectRatio] = useState<number>();
  const [isLoading, setIsLoading] = useState(true);
  const aspectRatio = measuredAspectRatio ?? getCachedAspectRatio(uri);

  const handleLoad = useCallback(
    (event: ImageLoadEvent) => {
      const { width, height } = event.nativeEvent.source;
      const ratio = clampGifAspectRatio(width, height);
      aspectRatioCache.set(uri, ratio);
      setMeasuredAspectRatio(ratio);
      setIsLoading(false);
    },
    [uri],
  );

  const handleError = useCallback(() => {
    setIsLoading(false);
  }, []);

  return (
    <View style={styles.fullWidth}>
      <Image
        source={{ uri }}
        onLoad={handleLoad}
        onError={handleError}
        fadeDuration={0}
        resizeMode="cover"
        style={[styles.fullWidth, { aspectRatio }]}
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

/** A feed or composer GIF at its own aspect ratio, full width. */
const SocialFeedGif: React.FC<SocialFeedGifProps> = ({
  uri,
  testID,
  visible = true,
}) => {
  if (!visible) {
    return (
      <View
        style={[styles.fullWidth, { aspectRatio: getCachedAspectRatio(uri) }]}
        testID={testID}
      />
    );
  }

  // Remount the image and its loading state when the source changes.
  return <SocialFeedGifImage key={uri} uri={uri} testID={testID} />;
};

export default SocialFeedGif;
