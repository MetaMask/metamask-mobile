import { cachePolicy } from './cachePolicy';
import {
  sharedPostOptions,
  socialFeedOptions,
  toSocialFeedRequest,
} from './feed';
import {
  followersOptions,
  followingOptions,
  traderFollowingOptions,
} from './following';
import { followingTokenPositionsOptions, tokenHoldersOptions } from './holders';
import { blockListOptions, moderationStatusOptions } from './moderation';
import { openPositionForAssetOptions, positionByIdOptions } from './positions';
import {
  paginatedTraderPositionsOptions,
  traderPositionsOptions,
  traderProfileOptions,
} from './profiles';
import { quoteTokensOptions, supportedNetworksOptions } from './rankings';
import { leaderboardOptions } from './leaderboard';
import { gifPagesOptions } from './gifs';

describe('Social query retention', () => {
  const assetId = 'eip155:1/slip44:60';
  const policies = [
    ['feed', socialFeedOptions(toSocialFeedRequest({ scope: 'all' }))],
    ['sharedPost', sharedPostOptions('comment')],
    ['position', positionByIdOptions('position')],
    [
      'position',
      openPositionForAssetOptions({ walletAddress: 'wallet', assetId }),
    ],
    ['openPositions', traderPositionsOptions('open', 'trader')],
    ['closedPositions', traderPositionsOptions('closed', 'trader')],
    ['holders', tokenHoldersOptions(assetId)],
    ['markers', followingTokenPositionsOptions(assetId)],
    ['traderProfile', traderProfileOptions('trader')],
    ['leaderboard', leaderboardOptions()],
    ['following', followingOptions()],
    ['following', traderFollowingOptions('trader')],
    ['followers', followersOptions()],
    ['moderation', moderationStatusOptions()],
    ['moderation', blockListOptions('profiles')],
    ['moderation', blockListOptions('comments')],
    ['gifs', gifPagesOptions('fox', 'US')],
    ['supportedNetworks', supportedNetworksOptions()],
    ['quoteTokens', quoteTokensOptions()],
  ] as const;

  it.each(policies)(
    'uses the named %s policy instead of app defaults (case %#)',
    (name, options) => {
      const policy = cachePolicy[name];

      expect(options).toMatchObject(policy);
    },
  );

  it('retains reachable history for readers without backward navigation', () => {
    const request = {
      action: 'fetchTraderFeed',
      options: { addressOrId: 'trader' },
    } as const;

    const feed = socialFeedOptions(request, 30, undefined, { windowed: false });
    const open = paginatedTraderPositionsOptions('open', 'trader');
    const closed = paginatedTraderPositionsOptions('closed', 'trader');

    expect(feed).not.toHaveProperty('maxPages');
    expect(feed).not.toHaveProperty('getPreviousPageParam');
    expect(open).not.toHaveProperty('maxPages');
    expect(closed).not.toHaveProperty('maxPages');
  });
});
