import {
  Box,
  BoxAlignItems,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import { parseCaipAssetType, type CaipAssetType } from '@metamask/utils';
import React, { useCallback, useMemo } from 'react';
import { strings } from '../../../../../../locales/i18n';
import {
  SocialEvent,
  useSocialScreenAnalytics,
} from '../../../../Views/SocialLeaderboard/analytics';
import { useSocialFeedPostNavigation } from '../../../../Views/SocialLeaderboard/hooks/useSocialFeedPostNavigation';
import { SocialEntryOptionsProvider, SocialFeed } from '../../../SocialFeed';
import type { SocialFeedPostShellProps } from '../../../SocialFeed/components/SocialFeedPostShell';
import type { SocialFeedListState } from '../../../SocialFeed/utils/getSocialFeedListState';
import type { TokenDetailsRouteParams } from '../../constants/constants';
import TokenDetailsFeedEmptyState from './TokenDetailsFeedEmptyState';

interface TokenDetailsFeedTabProps {
  assetId: CaipAssetType;
  onCopyTrade?: SocialFeedPostShellProps['onCopyTrade'];
  /** The visible tab pages alone follow the page scroll for more posts. */
  isActive?: boolean;
  animateEmptyState?: boolean;
  /** True when this wallet holds the token. Picks the empty-state copy. */
  hasBalance?: boolean;
  /** Token on screen, so the empty-state post opens on this holding. */
  token?: TokenDetailsRouteParams;
  /** Reports whether the feed is showing its empty state. */
  onEmptyChange?: (isEmpty: boolean) => void;
  /**
   * List only posts from the traders the viewer follows (`following_v1`)
   * instead of every post about the token. Defaults to false.
   */
  followingOnly?: boolean;
}

const TokenDetailsFeedTab: React.FC<TokenDetailsFeedTabProps> = ({
  assetId,
  onCopyTrade,
  isActive,
  animateEmptyState = true,
  hasBalance = false,
  token,
  onEmptyChange,
  followingOnly = false,
}) => {
  useSocialScreenAnalytics(SocialEvent.Screen.TOKEN_DETAILS_FEED, {
    source: SocialEvent.Source.TOKEN_DETAILS_FEED,
    isActive,
  });
  const { onAuthorPress, onPositionPress } =
    useSocialFeedPostNavigation('token_details');
  const query = useMemo(() => {
    const { chainId } = parseCaipAssetType(assetId);
    return {
      scope: followingOnly ? ('following_v1' as const) : ('all' as const),
      chains: [chainId],
      assetIds: [assetId],
    };
  }, [assetId, followingOnly]);
  const emptyState = useMemo(
    () =>
      followingOnly ? (
        <Box className="w-full px-4 py-8" alignItems={BoxAlignItems.Center}>
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {strings('token_details_v1.following.feed_empty')}
          </Text>
        </Box>
      ) : (
        <TokenDetailsFeedEmptyState
          hasBalance={hasBalance}
          token={token}
          animate={animateEmptyState}
        />
      ),
    [animateEmptyState, followingOnly, hasBalance, token],
  );
  const handleListStateChange = useCallback(
    (state: SocialFeedListState) => {
      onEmptyChange?.(state.showEmpty);
    },
    [onEmptyChange],
  );

  return (
    <SocialEntryOptionsProvider>
      <Box className="pt-4">
        <SocialFeed
          {...query}
          location="token_details"
          isActive={isActive}
          realtime
          onAuthorPress={onAuthorPress}
          onCopyTrade={onCopyTrade}
          onPositionPress={onPositionPress}
          emptyState={emptyState}
          onListStateChange={handleListStateChange}
        />
      </Box>
    </SocialEntryOptionsProvider>
  );
};

export default TokenDetailsFeedTab;
