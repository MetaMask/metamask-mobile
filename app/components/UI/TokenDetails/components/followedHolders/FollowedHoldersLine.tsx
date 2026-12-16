import React from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { TokenDetailsIds } from '../../testIds';
import { FOLLOWED_HOLDER_FACE_LIMIT } from './useFollowedHoldersSummary';

export interface FollowedHoldersLineProps {
  /** Followed traders holding the token. Always at least one when rendered. */
  count: number;
  /** Avatar URLs of the first followed holders. */
  avatarUrls: string[];
  /** Ticker of the token on screen, for the copy. */
  symbol: string;
  onPress: () => void;
}

const FACE_SIZE = 24;

const styles = StyleSheet.create({
  faces: {
    flexDirection: 'row',
  },
  face: {
    width: FACE_SIZE,
    height: FACE_SIZE,
    borderRadius: FACE_SIZE / 2,
  },
  faceOverlap: {
    marginLeft: -8,
  },
});

/**
 * "N people you follow hold TOKEN", with the first faces. A tap turns the
 * following filter on, so the page shows who the count is about.
 */
const FollowedHoldersLine: React.FC<FollowedHoldersLineProps> = ({
  count,
  avatarUrls,
  symbol,
  onPress,
}) => {
  const label =
    count === 1
      ? strings('token_details_v1.following.proof_one', { count, symbol })
      : strings('token_details_v1.following.proof_other', { count, symbol });

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={TokenDetailsIds.followedHoldersLine}
    >
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        className="gap-2"
      >
        <View style={styles.faces}>
          {avatarUrls.slice(0, FOLLOWED_HOLDER_FACE_LIMIT).map((uri, index) => (
            <Image
              key={`${uri}-${index}`}
              source={{ uri }}
              style={[styles.face, index > 0 && styles.faceOverlap]}
            />
          ))}
        </View>
        <Text
          variant={TextVariant.BodyMd}
          fontWeight={FontWeight.Medium}
          color={TextColor.TextDefault}
          className="flex-1"
        >
          {label}
        </Text>
      </Box>
    </Pressable>
  );
};

export default FollowedHoldersLine;
