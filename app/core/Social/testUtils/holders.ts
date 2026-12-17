import type { LargestPositionsResponse } from '../client/endpoints';
import { createTraderFeedItem } from './feed';
import { createFeedActor } from './profiles';

/** Mixed gains, losses and an exited position for the holder list. */
export const createTokenHoldersPage = (): LargestPositionsResponse => ({
  items: [
    {
      name: 'frogwhale.eth',
      followerCount: 48707,
      currentValueUSD: 2_400_000,
      pnlPercent: 212.48,
    },
    {
      name: 'degenmachine',
      followerCount: 12840,
      currentValueUSD: 884_200,
      pnlPercent: -18.03,
    },
    {
      name: 'liquidity.sol',
      followerCount: 7321,
      currentValueUSD: 412_900,
      pnlPercent: 64.9,
    },
    {
      name: 'tookprofit.eth',
      followerCount: 15230,
      currentValueUSD: 0,
      pnlPercent: 340.2,
    },
  ].map(({ name, followerCount, currentValueUSD, pnlPercent }, index) => {
    const profileId = `10000000-0000-4000-8000-00000000001${index + 1}`;
    const costBasis = currentValueUSD / (1 + pnlPercent / 100);
    return createTraderFeedItem({
      profileId,
      positionId: `30000000-0000-4000-8000-00000000001${index + 1}`,
      actor: createFeedActor({
        profileId,
        name,
        followerCount,
        imageUrl: null,
      }),
      isOpen: currentValueUSD > 0,
      positionAmount: currentValueUSD / 2,
      boughtUsd: costBasis,
      costBasis,
      currentValueUSD,
      positionValueUSD: currentValueUSD,
      pnlValueUsd: currentValueUSD - costBasis,
      pnlPercent,
      trades: [],
      authorComment: null,
      commentCount: 0,
    });
  }),
  pagination: { hasMore: false },
});
