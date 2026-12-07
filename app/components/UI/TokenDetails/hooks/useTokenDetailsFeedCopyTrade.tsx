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
  type PostTradeShareReopen,
} from '../../../Views/SocialLeaderboard/PostTradeShareBottomSheet';
import type { SocialV1FeedItem } from '../../SocialFeed/types';
import { toSpotCopyTradeEntry } from '../../SocialFeed/utils/copyTrade';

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
    copyTradeMode?: QuickBuyTradeMode;
    traderAddress?: string;
    isCopyTrade: boolean;
  } | null>(null);
  const handleFeedCopyTrade = useCallback(
    (item: SocialV1FeedItem, commentId?: string) => {
      const entry = toSpotCopyTradeEntry(item);
      if (!entry) {
        return;
      }
      setCopyTrade({
        ...entry,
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
    ({ isCopyTrade = true, ...retry }: PostTradeShareReopen) => {
      setCopyTrade({ ...retry, isCopyTrade });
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
        copyTradeMode={copyTrade?.copyTradeMode}
        analyticsContext={copyTradeAnalyticsContext}
        copyTradeOrigin={copyTrade?.copyTradeOrigin}
        postTradeShare={isCopyTrade}
        postTradeShareOwner={PostTradeShareOwner.tokenDetails}
      />
    ),
  };
}
