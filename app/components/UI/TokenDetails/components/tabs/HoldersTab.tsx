import {
  Box,
  BoxAlignItems,
  BoxJustifyContent,
  Button,
  ButtonSize,
  ButtonVariant,
  FontWeight,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import type { CaipAssetType } from '@metamask/utils';
import { useNavigation } from '@react-navigation/native';
import React, { useCallback } from 'react';
import { ActivityIndicator } from 'react-native';
import { useSelector } from 'react-redux';
import { strings } from '../../../../../../locales/i18n';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { selectSocialLeaderboardEnabled } from '../../../../../selectors/featureFlagController/socialLeaderboard';
import { playSelection } from '../../../../../util/haptics';
import {
  SocialEvent,
  useSocialScreenAnalytics,
} from '../../../../Views/SocialLeaderboard/analytics';
import { useMyProfile } from '../../../../Views/SocialLeaderboard/MyProfileView/hooks';
import { navigateToSocialV1Profile } from '../../../../Views/SocialLeaderboard/navigation/navigateToSocialV1Profile';
import SocialFeedSkeleton from '../../../SocialFeed/components/SocialFeedSkeleton';
import type { TraderFeedRow } from '../../../SocialFeed/types';
import { useLoadMoreOnScroll } from '../tokenDetailsScroll';
import TokenHolderRow from './holders/TokenHolderRow';
import { useTokenHolders } from './holders/useTokenHolders';

export const TokenDetailsHoldersTabSelectorsIDs = {
  CONTAINER: 'token-details-v1-holders-list',
  EMPTY: 'token-details-v1-holders-empty',
  ERROR: 'token-details-v1-holders-error',
  RETRY: 'token-details-v1-holders-retry',
  NEXT_PAGE: 'token-details-v1-holders-next-page',
} as const;

interface TokenDetailsHoldersTabProps {
  assetId: CaipAssetType;
  /** The visible tab pages alone follow the page scroll for more rows. */
  isActive?: boolean;
  /**
   * List only the followed traders holding the token instead of every holder.
   * Defaults to false.
   */
  followingOnly?: boolean;
}

/**
 * Holders of the token on screen: each trader's position value, with their
 * unrealized P&L percent under it, highest holding first.
 *
 * The list is its own component rather than Social's `SocialLeaderboard`,
 * which ranks traders globally and has no asset-scoped route. Its data comes
 * from `useTokenHolders`; while the holders route is undeployed that is a dev
 * fixture, and an empty page everywhere else.
 */
const TokenDetailsHoldersTab: React.FC<TokenDetailsHoldersTabProps> = ({
  assetId,
  isActive = true,
  followingOnly = false,
}) => {
  const socialEnabled = useSelector(selectSocialLeaderboardEnabled);
  useSocialScreenAnalytics(SocialEvent.Screen.TOKEN_DETAILS_HOLDERS, {
    source: SocialEvent.Source.TOKEN_DETAILS_HOLDERS,
    isActive,
  });
  const {
    rows,
    isLoading,
    isFetchingNextPage,
    hasNextPage,
    loadMore,
    error,
    refresh,
  } = useTokenHolders({ assetId, enabled: socialEnabled, followingOnly });
  const navigation = useNavigation<AppNavigationProp>();
  const { profile: myProfile } = useMyProfile();
  const openHolderProfile = useCallback(
    (row: TraderFeedRow) => {
      playSelection().catch(() => undefined);
      navigateToSocialV1Profile(navigation, {
        traderId: row.item.traderId,
        traderName: row.item.username,
        traderAddress: row.item.traderAddress,
        traderAvatarUri: row.item.avatarUri,
        source: 'trader_feed',
        viewerProfileId: myProfile?.profileId ?? undefined,
        viewerAddress: myProfile?.linkedAccountAddress ?? undefined,
      });
    },
    [myProfile, navigation],
  );

  useLoadMoreOnScroll({
    enabled: isActive && hasNextPage && !isFetchingNextPage,
    onLoadMore: loadMore,
  });

  const showSkeleton = isLoading && rows.length === 0;
  const showEmpty = !isLoading && !error && rows.length === 0;

  return (
    <Box className="pt-4" testID={TokenDetailsHoldersTabSelectorsIDs.CONTAINER}>
      {showSkeleton ? <SocialFeedSkeleton /> : null}
      {rows.map((row) => (
        <TokenHolderRow
          key={row.item.id}
          row={row}
          onPress={() => openHolderProfile(row)}
        />
      ))}
      {showEmpty ? (
        <Box
          alignItems={BoxAlignItems.Center}
          justifyContent={BoxJustifyContent.Center}
          className="w-full px-4 py-8"
          testID={TokenDetailsHoldersTabSelectorsIDs.EMPTY}
        >
          <Text
            variant={TextVariant.BodyMd}
            color={TextColor.TextAlternative}
            className="text-center"
          >
            {strings(
              followingOnly
                ? 'token_details_v1.following.holders_empty'
                : 'token_details_v1.holders_tab.empty',
            )}
          </Text>
        </Box>
      ) : null}
      {error ? (
        <Box
          alignItems={BoxAlignItems.Center}
          justifyContent={BoxJustifyContent.Center}
          className="w-full gap-3 px-4 py-16"
          testID={TokenDetailsHoldersTabSelectorsIDs.ERROR}
        >
          <Text
            variant={TextVariant.BodyMd}
            fontWeight={FontWeight.Medium}
            color={TextColor.TextDefault}
            className="text-center"
          >
            {strings('token_details_v1.holders_tab.error.title')}
          </Text>
          <Button
            variant={ButtonVariant.Secondary}
            size={ButtonSize.Sm}
            onPress={() => refresh()}
            className="self-center"
            testID={TokenDetailsHoldersTabSelectorsIDs.RETRY}
          >
            {strings('token_details_v1.holders_tab.error.retry')}
          </Button>
        </Box>
      ) : null}
      {isFetchingNextPage ? (
        <Box
          alignItems={BoxAlignItems.Center}
          className="py-2"
          testID={TokenDetailsHoldersTabSelectorsIDs.NEXT_PAGE}
        >
          <ActivityIndicator size="small" />
        </Box>
      ) : null}
    </Box>
  );
};

export default TokenDetailsHoldersTab;
