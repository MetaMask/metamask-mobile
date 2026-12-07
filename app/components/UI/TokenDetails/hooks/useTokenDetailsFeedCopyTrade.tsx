import React, { useCallback, useMemo, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import type { CopyTradeOrigin } from '../../../../util/social/copyTradeIntent';
import {
  QuickBuy,
  TOP_TRADERS_QUICK_BUY_FEATURES,
  type QuickBuyTarget,
  type QuickBuyTradeMode,
} from '../../QuickBuy';
import {
  PostTradeShareOwner,
  usePostTradeShareReopen,
} from '../../../Views/SocialLeaderboard/PostTradeShareBottomSheet';
import type { SocialV1FeedItem } from '../../SocialFeed/types';
import { chainNameToId } from '../../SocialFeed/utils/chainMapping';

interface TokenDetailsFeedCopyTrade {
  handleFeedCopyTrade: (item: SocialV1FeedItem, commentId?: string) => void;
  feedCopyTradeSheet: React.ReactElement;
}

export function useTokenDetailsFeedCopyTrade(): TokenDetailsFeedCopyTrade {
  const isFocused = useIsFocused();
  const [copyTrade, setCopyTrade] = useState<{
    target: QuickBuyTarget;
    copyTradeOrigin?: CopyTradeOrigin;
    tradeMode?: QuickBuyTradeMode;
    traderAddress?: string;
    isCopyTrade: boolean;
  } | null>(null);
  const handleFeedCopyTrade = useCallback(
    (item: SocialV1FeedItem, commentId?: string) => {
      if (item.variant !== 'spotOpen' && item.variant !== 'spotShare') {
        return;
      }
      const chain = chainNameToId(item.asset.avatar.chain);
      const tokenAddress = item.asset.avatar.tokenAddress.trim();
      if (!chain || !tokenAddress) {
        return;
      }
      setCopyTrade({
        target: {
          tokenAddress,
          tokenSymbol: item.asset.symbol,
          tokenName: item.asset.name ?? item.asset.symbol,
          chain,
        },
        copyTradeOrigin: commentId
          ? { commentId, authorId: item.author.id }
          : undefined,
        traderAddress: item.author.address,
        isCopyTrade: true,
      });
    },
    [],
  );
  const closeCopyTrade = useCallback(() => setCopyTrade(null), []);
  const copyTradeTraderAddress = copyTrade?.traderAddress;
  const isCopyTrade = copyTrade?.isCopyTrade ?? true;
  const copyTradeAnalyticsContext = useMemo(
    () => ({
      source: 'trader_feed' as const,
      isCopyTrade,
      ...(copyTradeTraderAddress
        ? { traderAddress: copyTradeTraderAddress }
        : {}),
    }),
    [copyTradeTraderAddress, isCopyTrade],
  );
  const handlePostTradeShareReopen = useCallback(
    (
      target: QuickBuyTarget,
      copyTradeOrigin?: CopyTradeOrigin,
      tradeMode?: QuickBuyTradeMode,
      traderAddress?: string,
      isCopyTrade = true,
    ) => {
      setCopyTrade({
        target,
        copyTradeOrigin,
        tradeMode,
        traderAddress,
        isCopyTrade,
      });
    },
    [],
  );
  usePostTradeShareReopen(
    handlePostTradeShareReopen,
    isFocused ? PostTradeShareOwner.tokenDetails : undefined,
  );
  return {
    handleFeedCopyTrade,
    feedCopyTradeSheet: (
      <QuickBuy.Root
        isVisible={copyTrade !== null}
        target={copyTrade?.target ?? null}
        onClose={closeCopyTrade}
        features={TOP_TRADERS_QUICK_BUY_FEATURES}
        initialTradeMode={copyTrade?.tradeMode ?? 'buy'}
        analyticsContext={copyTradeAnalyticsContext}
        copyTradeOrigin={copyTrade?.copyTradeOrigin}
        postTradeShare={isCopyTrade}
        postTradeShareOwner={PostTradeShareOwner.tokenDetails}
      />
    ),
  };
}
