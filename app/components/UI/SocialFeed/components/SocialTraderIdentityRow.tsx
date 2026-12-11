import {
  Box,
  BoxAlignItems,
  BoxFlexDirection,
  ButtonIcon,
  ButtonIconSize,
  FontWeight,
  IconColor,
  IconName,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import React, { useMemo } from 'react';
import { Pressable } from 'react-native';
import { strings } from '../../../../../locales/i18n';
import TraderAvatar from './TraderAvatar';
import type { SocialV1FeedAuthor } from '../types';
import RotatingTraderStat from './RotatingTraderStat';
import XTrustMark from './XTrustMark';
import ProfileVerifiedBadge from './ProfileVerifiedBadge';
import {
  buildInlineTraderStatLabels,
  buildTraderStatLabels,
} from '../utils/traderStats';
import FeedPostAge from './FeedPostAge';
import {
  SocialTraderIdentityRowSelectorsIDs,
  type SocialTraderIdentityRowTestIds,
} from './SocialTraderIdentityRow.testIds';

/** Matches `AvatarAccountSize.Lg`. */
const AVATAR_SIZE = 40;

/**
 * `rotating` cycles the stats one at a time. `inline` shows them all on one
 * static line, for surfaces where the rotation would hide stats.
 */
export type TraderStatDisplay = 'rotating' | 'inline';

export interface SocialTraderIdentityRowProps {
  author: SocialV1FeedAuthor;
  handle: string;
  imageUrl?: string | null;
  timestampMs: number;
  recyclingKey: string;
  onMorePress: () => void;
  onIdentityPress?: () => void;
  /** How the stat line under the handle is shown. Defaults to `rotating`. */
  statDisplay?: TraderStatDisplay;
  /**
   * Wall-clock instant for the relative timestamp. Defaults to `Date.now()`.
   */
  now?: number;
  testIDs?: SocialTraderIdentityRowTestIds;
  /** Additional Tailwind classes for the row. */
  className?: string;
  /** Post content, stacked under the header and aligned with the handle. */
  children?: React.ReactNode;
}

/**
 * Shared trader identity chrome for Social V1: the avatar in a left gutter,
 * then a column with the handle, relative age, rotating stat line and
 * overflow, followed by any content passed as children.
 */
const SocialTraderIdentityRow: React.FC<SocialTraderIdentityRowProps> = ({
  author,
  handle,
  imageUrl,
  timestampMs,
  recyclingKey,
  onMorePress,
  onIdentityPress,
  statDisplay = 'rotating',
  now,
  testIDs,
  className,
  children,
}) => {
  const tw = useTailwind();
  const statLabels = useMemo(
    () => (statDisplay === 'rotating' ? buildTraderStatLabels(author) : []),
    [author, statDisplay],
  );
  const inlineStatLabels = useMemo(
    () => (statDisplay === 'inline' ? buildInlineTraderStatLabels(author) : []),
    [author, statDisplay],
  );

  const avatar = (
    <TraderAvatar
      imageUrl={imageUrl}
      address={author.address}
      profileId={author.id}
      size={AVATAR_SIZE}
      recyclingKey={recyclingKey}
      testID={testIDs?.avatar ?? SocialTraderIdentityRowSelectorsIDs.AVATAR}
    />
  );

  const identity = (
    <Box className="min-w-0">
      <Box
        flexDirection={BoxFlexDirection.Row}
        alignItems={BoxAlignItems.Center}
        gap={2}
      >
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Center}
          gap={1}
          className="min-w-0 shrink"
        >
          <Text
            variant={TextVariant.BodySm}
            fontWeight={FontWeight.Bold}
            color={TextColor.TextDefault}
            numberOfLines={1}
            className="min-w-0 shrink"
            testID={
              testIDs?.handle ?? SocialTraderIdentityRowSelectorsIDs.HANDLE
            }
          >
            {handle}
          </Text>
          {author.verified ? (
            <ProfileVerifiedBadge
              testID={
                testIDs?.verifiedBadge ??
                SocialTraderIdentityRowSelectorsIDs.VERIFIED_BADGE
              }
            />
          ) : null}
          {author.xHandle ? <XTrustMark /> : null}
        </Box>
        <FeedPostAge
          timestampMs={timestampMs}
          now={now}
          variant={TextVariant.BodyXs}
          fontWeight={FontWeight.Medium}
          color={TextColor.TextMuted}
          className="shrink-0"
          testID={
            testIDs?.timestamp ?? SocialTraderIdentityRowSelectorsIDs.TIMESTAMP
          }
        />
      </Box>
      {statDisplay === 'inline' ? (
        inlineStatLabels.length > 0 ? (
          // Separate texts with a gap, not one joined string: a plain space
          // leaves the dot touching a negative P&L's minus sign.
          <Box
            flexDirection={BoxFlexDirection.Row}
            alignItems={BoxAlignItems.Center}
            gap={2}
            className="overflow-hidden"
            testID={
              testIDs?.traderStat ??
              SocialTraderIdentityRowSelectorsIDs.TRADER_STAT
            }
          >
            {inlineStatLabels.map((label, index) => (
              <React.Fragment key={label}>
                {index > 0 ? (
                  <Text
                    variant={TextVariant.BodyXs}
                    fontWeight={FontWeight.Medium}
                    color={TextColor.TextAlternative}
                  >
                    ·
                  </Text>
                ) : null}
                <Text
                  variant={TextVariant.BodyXs}
                  fontWeight={FontWeight.Medium}
                  color={TextColor.TextAlternative}
                  numberOfLines={1}
                  className="min-w-0 shrink"
                >
                  {label}
                </Text>
              </React.Fragment>
            ))}
          </Box>
        ) : null
      ) : (
        <RotatingTraderStat
          labels={statLabels}
          testID={
            testIDs?.traderStat ??
            SocialTraderIdentityRowSelectorsIDs.TRADER_STAT
          }
        />
      )}
    </Box>
  );

  return (
    <Box
      flexDirection={BoxFlexDirection.Row}
      alignItems={BoxAlignItems.Start}
      gap={3}
      className={className}
      testID={
        testIDs?.container ?? SocialTraderIdentityRowSelectorsIDs.CONTAINER
      }
    >
      {onIdentityPress ? (
        <Pressable
          onPress={onIdentityPress}
          accessibilityRole="button"
          accessibilityLabel={handle}
        >
          {avatar}
        </Pressable>
      ) : (
        avatar
      )}
      <Box className="min-w-0 flex-1">
        <Box
          flexDirection={BoxFlexDirection.Row}
          alignItems={BoxAlignItems.Start}
          gap={2}
        >
          {onIdentityPress ? (
            <Pressable
              onPress={onIdentityPress}
              accessibilityRole="button"
              testID={testIDs?.identityPress}
              style={tw.style('flex-1 min-w-0')}
            >
              {identity}
            </Pressable>
          ) : (
            <Box className="min-w-0 flex-1">{identity}</Box>
          )}
          <ButtonIcon
            iconName={IconName.MoreHorizontal}
            iconProps={{ color: IconColor.IconAlternative }}
            size={ButtonIconSize.Sm}
            onPress={onMorePress}
            accessibilityLabel={strings(
              'social_leaderboard.entry_options.title',
            )}
            className="shrink-0"
            testID={testIDs?.more ?? SocialTraderIdentityRowSelectorsIDs.MORE}
          />
        </Box>
        {children}
      </Box>
    </Box>
  );
};

export default SocialTraderIdentityRow;
