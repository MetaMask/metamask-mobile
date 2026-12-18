import { useSelector } from 'react-redux';
import type { CaipAssetType, CaipChainId } from '@metamask/utils';
import { useQuoteTokensQuery } from '../../../Views/SocialLeaderboard/PostTradeShareBottomSheet/useQuoteTokensQuery';
import { isUnsupportedPostTradeAsset } from '../../../Views/SocialLeaderboard/PostTradeShareBottomSheet/quoteTokens';
import {
  FEED_CAIP2_CHAINS,
  HYPERLIQUID_CAIP2_CHAIN_ID,
} from '#app/core/Social';
import { selectSocialLeaderboardEnabled } from '../../../../selectors/featureFlagController/socialLeaderboard';
import { selectMemecoinTdpV1TabConfigOrder } from '../../../../selectors/featureFlagController/assetsMemecoinTdpV1';
import { STABLECOIN_TOKEN_SYMBOLS } from '../../Money/constants/moneyTokens';
import { getTopTenWalletHolders } from '../utils/securityFacts';

const isStablecoinSymbol = (symbol: string | undefined): boolean => {
  if (!symbol) {
    return false;
  }
  const normalizedSymbol = symbol.toUpperCase();
  return STABLECOIN_TOKEN_SYMBOLS.some(
    (stablecoinSymbol) => stablecoinSymbol.toUpperCase() === normalizedSymbol,
  );
};

export const useTokenDetailsSocialTabs = ({
  caip19AssetId,
  orderAssetChainId,
  topHolders,
  symbol,
}: {
  caip19AssetId: CaipAssetType | null;
  orderAssetChainId: CaipChainId | undefined;
  topHolders: Parameters<typeof getTopTenWalletHolders>[0];
  symbol?: string;
}): {
  tabConfigOrder: ReturnType<typeof selectMemecoinTdpV1TabConfigOrder>;
  showFeedTab: boolean;
  showHoldersTab: boolean;
} => {
  const tabConfigOrder = useSelector(selectMemecoinTdpV1TabConfigOrder);
  const socialEnabled = useSelector(selectSocialLeaderboardEnabled);
  const canCheckFeedEligibility =
    socialEnabled &&
    tabConfigOrder.includes('feed') &&
    caip19AssetId !== null &&
    orderAssetChainId !== undefined &&
    FEED_CAIP2_CHAINS.includes(orderAssetChainId) &&
    orderAssetChainId !== HYPERLIQUID_CAIP2_CHAIN_ID;
  const { data: quoteTokens } = useQuoteTokensQuery(canCheckFeedEligibility);
  const showFeedTab =
    canCheckFeedEligibility &&
    quoteTokens !== undefined &&
    !isUnsupportedPostTradeAsset(caip19AssetId, orderAssetChainId, quoteTokens);
  const isStablecoin = isStablecoinSymbol(symbol);
  const showHoldersTab =
    socialEnabled &&
    !isStablecoin &&
    getTopTenWalletHolders(topHolders).length > 0;
  return { tabConfigOrder, showFeedTab, showHoldersTab };
};
