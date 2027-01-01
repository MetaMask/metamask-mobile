import React from 'react';
import { useSelector } from 'react-redux';
import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import type { AuthorComment } from '@metamask/social-controllers';
import { selectAiSocialCommentTranslationEnabled } from '../../../../../selectors/featureFlagController/socialCommentTranslation';
import ProfileVerifiedBadge from '../../../../UI/SocialFeed/components/ProfileVerifiedBadge';
import SocialFeedGif from '../../../../UI/SocialFeed/components/SocialFeedGif';
import SocialFeedPostTranslation from '../../../../UI/SocialFeed/components/SocialFeedPostTranslation';
import TraderAvatar from '../../../../UI/SocialFeed/components/TraderAvatar';
import type { SocialV1FeedAuthor } from '../../../../UI/SocialFeed/types';
import { formatFeedPostAge } from '../../../../UI/SocialFeed/utils/formatters';
import { splitKlipyGifFromCommentText } from '../../../../UI/SocialFeed/utils/klipyGifComment';
import { PositionDetailsSheetSelectorsIDs } from '../PositionDetailsSheet.testIds';

const AVATAR_SIZE = 40;

interface PositionSheetPostRowProps {
  post: AuthorComment;
  author: SocialV1FeedAuthor;
  now?: number;
}

/** One author comment in the sheet's Posts tab, with its GIF when it has one. */
const PositionSheetPostRow: React.FC<PositionSheetPostRowProps> = ({
  post,
  author,
  now,
}) => {
  const { text, gifUrl } = splitKlipyGifFromCommentText(post.text);
  const translationEnabled = useSelector(
    selectAiSocialCommentTranslationEnabled,
  );
  // The comment's uid is the Call id the translate API expects. Sheet posts are
  // saved Calls, so they are never pending.
  const translatablePost = {
    id: post.uid,
    commentId: post.uid,
    isPending: false,
    sourceLanguage: post.sourceLanguage,
    translations: post.translations,
    item: { comment: text },
  };
  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Start}
      gap={4}
      className="px-4 py-3"
      testID={`${PositionDetailsSheetSelectorsIDs.POST_ROW}-${post.uid}`}
    >
      {/* Centred on the name and first text line, like a transaction row. */}
      <Box className="pt-1.5">
        <TraderAvatar
          imageUrl={author.avatarUri}
          address={author.address}
          profileId={author.id}
          size={AVATAR_SIZE}
        />
      </Box>
      <Box className="min-w-0 flex-1">
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          gap={2}
        >
          <Text
            variant={TextVariant.BodySm}
            fontWeight={FontWeight.Bold}
            numberOfLines={1}
            className="min-w-0 shrink"
          >
            {author.username}
          </Text>
          {author.verified ? (
            <ProfileVerifiedBadge
              testID={`${PositionDetailsSheetSelectorsIDs.POST_VERIFIED_BADGE}-${post.uid}`}
            />
          ) : null}
          <Text
            variant={TextVariant.BodyXs}
            fontWeight={FontWeight.Medium}
            color={TextColor.TextMuted}
            className="shrink-0"
          >
            {formatFeedPostAge(post.timestamp, now)}
          </Text>
        </Box>
        {text && translationEnabled ? (
          <SocialFeedPostTranslation post={translatablePost} />
        ) : null}
        {text && !translationEnabled ? (
          <Text variant={TextVariant.BodySm}>{text}</Text>
        ) : null}
        {gifUrl ? (
          <Box className="mt-2 overflow-hidden rounded-2xl">
            <SocialFeedGif
              uri={gifUrl}
              testID={`${PositionDetailsSheetSelectorsIDs.POST_GIF}-${post.uid}`}
            />
          </Box>
        ) : null}
      </Box>
    </Box>
  );
};

export default PositionSheetPostRow;
