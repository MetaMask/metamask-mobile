import { useCallback } from 'react';
import type { SocialV1FeedPost } from '../../../UI/SocialFeed/types';
import { chainNameToId } from '../../../UI/SocialFeed/utils/chainMapping';
import {
  isClosedPosition,
  isPerpPosition,
} from '../../../UI/SocialFeed/utils/perp';
import { socialFeedPostSubject } from '../../../UI/SocialFeed/utils/socialPositionAnalytics';
import {
  SocialEvent,
  type SocialEventSource,
  type SocialScreenName,
  type SocialShareDestination,
} from '../analytics/socialEvents';
import { useSocialAnalytics } from '../analytics/useSocialV1Analytics';
import {
  buildSocialTradeOgImageRequest,
  fetchPerpOgSeries,
  getEarliestTradeMs,
} from '../navigation/socialOgImageCards';
import {
  buildSocialPositionOpenGraph,
  buildSocialPostOpenGraph,
} from '../navigation/socialShareOpenGraph';
import {
  copySocialPostLink,
  shareSocialPost,
  shareSocialTraderPosition,
  type BuildSocialOgImageRequest,
} from '../navigation/socialTraderDeeplink';
import { useSocialShareInProgress } from '../navigation/useSocialShareInProgress';
import { fetchSpotTraderPositionPrices } from '../TraderPositionView/useSpotTraderPositionPrices';

export interface UseSocialPostShareOptions {
  post: SocialV1FeedPost | null | undefined;
  source: SocialEventSource;
  /** Screen the share reports from. Defaults to the overflow sheet or the post page. */
  screenName?: SocialScreenName;
}

export interface UseSocialPostShareResult {
  /** `onOpened` runs only once the native share sheet has been requested. */
  share: (onOpened?: () => void) => void;
  isSharing: boolean;
  canShare: boolean;
  canCopyLink: boolean;
  copyLink: (onCopied?: () => void) => void;
}

const buildPostCard =
  ({ item, position }: SocialV1FeedPost): BuildSocialOgImageRequest =>
  async ({ promoCode }) => {
    if (!position) {
      return undefined;
    }

    const isPerp = isPerpPosition(position);
    const isClosed = isClosedPosition(position);
    const chain = isPerp ? undefined : chainNameToId(position.chain);
    const realizedPnl = position.realizedPnl;
    const realizedPnlPct =
      position.boughtUsd && realizedPnl != null
        ? (realizedPnl / position.boughtUsd) * 100
        : undefined;
    const pnlUsd = isPerp
      ? (position.pnlValueUsd ?? realizedPnl)
      : isClosed
        ? realizedPnl
        : position.pnlValueUsd;
    const pnlPct = isPerp
      ? (position.pnlPercent ?? realizedPnlPct)
      : isClosed
        ? realizedPnlPct
        : position.pnlPercent;
    if (pnlUsd == null || pnlPct == null) {
      return undefined;
    }

    const prices = await (
      isPerp
        ? fetchPerpOgSeries(
            position.tokenSymbol,
            getEarliestTradeMs(position.trades),
            Date.now(),
          )
        : chain
          ? fetchSpotTraderPositionPrices({
              caipChainId: chain,
              tokenAddress: position.tokenAddress,
              period: '1D',
              currency: 'usd',
            })
          : Promise.resolve([])
    ).catch(() => []);

    return buildSocialTradeOgImageRequest({
      traderId: item.author.id,
      positionId: position.positionId,
      username: item.author.username,
      avatarUrl: item.author.avatarUri,
      market: item.asset.symbol,
      marketIconUrl: position.tokenImageUrl ?? item.asset.avatar.tokenImageUrl,
      position,
      isPerp,
      isClosed,
      pnlUsd,
      pnlPct,
      prices,
      promoCode,
    });
  };

/** Shares published posts and falls back to a position link for trade-only rows. */
export const useSocialPostShare = ({
  post,
  source,
  screenName,
}: UseSocialPostShareOptions): UseSocialPostShareResult => {
  const { trackInteraction } = useSocialAnalytics();
  const { isSharing, runShare } = useSocialShareInProgress();
  const canShare = Boolean(
    post?.item.author.id &&
      !post.isPending &&
      (Boolean(post.commentId) || Boolean(post.position?.positionId)),
  );
  const canCopyLink = canShare && Boolean(post?.commentId);
  const trackShare = useCallback(
    (shareDestination: SocialShareDestination) => {
      if (post) {
        trackInteraction({
          interaction_type: SocialEvent.Interaction.POST_SHARED,
          screen_name:
            screenName ??
            (source === SocialEvent.Source.FEED_OVERFLOW_MENU
              ? SocialEvent.Screen.POST_OPTIONS_SHEET
              : SocialEvent.Screen.POST_VIEWED),
          source,
          share_destination: shareDestination,
          ...socialFeedPostSubject(post),
        });
      }
    },
    [post, screenName, source, trackInteraction],
  );

  const share = useCallback(
    (onOpened?: () => void) => {
      if (!canShare || !post) {
        return;
      }
      const { commentId, item, position } = post;
      const { id: traderId, username } = item.author;
      const onShared = (): void =>
        trackShare(SocialEvent.ShareDestination.EXTERNAL);
      if (commentId) {
        runShare(async () => {
          const opened = await shareSocialPost(
            commentId,
            traderId,
            onShared,
            buildSocialPostOpenGraph({
              traderName: username,
              text: item.comment,
            }),
            buildPostCard(post),
          );
          if (opened) {
            onOpened?.();
          }
        });
      } else if (position?.positionId) {
        const { positionId } = position;
        runShare(async () => {
          const opened = await shareSocialTraderPosition(
            positionId,
            traderId,
            onShared,
            buildSocialPositionOpenGraph({
              traderName: username,
              assetSymbol: item.asset.symbol,
            }),
            buildPostCard(post),
          );
          if (opened) {
            onOpened?.();
          }
        });
      }
    },
    [canShare, post, runShare, trackShare],
  );

  const copyLink = useCallback(
    (onCopied?: () => void) => {
      if (!canCopyLink || !post?.commentId) {
        return;
      }
      const { commentId, item } = post;
      const { id: traderId, username } = item.author;
      runShare(async () => {
        const copied = await copySocialPostLink(
          commentId,
          traderId,
          buildSocialPostOpenGraph({
            traderName: username,
            text: item.comment,
          }),
          buildPostCard(post),
        );
        if (copied) {
          trackShare(SocialEvent.ShareDestination.COPY_LINK);
          onCopied?.();
        }
      });
    },
    [canCopyLink, post, runShare, trackShare],
  );

  return { share, isSharing, canShare, canCopyLink, copyLink };
};
