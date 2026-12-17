import { createFeedItem, createTrade } from '../testUtils';
import { isFeedEvent, normalizeFeedEvent } from './normalizeFeedEvent';

const item = createFeedItem();
const event = {
  kind: 'feed-item',
  version: 1,
  eventId: item.eventId,
  feedItemId: item.feedItemId,
  occurredAt: item.occurredAt,
  revision: item.revision,
  data: item,
};

const hydrated = {
  itemId: item.positionId,
  timestamp: item.timestamp,
  cardLatestTradeAt: item.lastTradeAt,
  metadata: {
    tokenChain: item.chain,
    tokenAddress: item.tokenAddress,
    tokenSymbol: item.tokenSymbol,
    tokenName: item.tokenName,
    positionAmount: item.positionAmount,
    positionStats: {
      boughtUSD: 18,
      receivedCostBasisUSD: 2,
      holdingsCostBasisUSD: 19,
      holdingReceivedCostBasisUSD: 1,
      soldUSD: 0,
      realizedGainsUSD: 0,
      isOpen: true,
    },
    trades: [
      {
        ...createTrade(),
        lifecycle: 'added',
        comments: [
          {
            uid: item.authorComment?.uid,
            commentText: item.authorComment?.text,
            timestamp: item.authorComment?.timestamp,
            metrics: item.authorComment?.engagement,
            replies: [{}],
          },
        ],
      },
    ],
  },
  actor: {
    name: item.actor.name,
    address: item.actor.address,
    images: { raw: item.actor.imageUrl, sm: null },
    profile: {
      id: item.actor.profileId,
      verified: false,
      metadata: { winRate30d: 0 },
    },
    followerCount: 12,
  },
  metrics: { commentCount: 1, replyCount: 1 },
  flags: ['insider'],
};

describe('normalizeFeedEvent', () => {
  it('keeps a flat event and its distinct card, position and comment IDs', () => {
    const normalized = normalizeFeedEvent(event);

    expect(normalized).toEqual(event);
    expect(normalized && isFeedEvent(normalized)).toBe(true);
  });

  it('maps hydrated fills, profile identity, cost bases and comments to the HTTP vocabulary', () => {
    const normalized = normalizeFeedEvent({ ...event, data: hydrated });

    expect(normalized?.data).toMatchObject({
      positionId: item.positionId,
      chain: item.chain,
      boughtUsd: 20,
      costBasis: 20,
      marginUsd: 19,
      lastTradeAt: item.lastTradeAt,
      flags: ['insider'],
      copyCount: 0,
      actor: {
        profileId: item.actor.profileId,
        imageUrl: item.actor.imageUrl,
        verified: false,
        winRate30d: 0,
        followerCount: 12,
      },
      trades: [
        {
          action: 'added',
          comments: [
            {
              uid: item.authorComment?.uid,
              text: item.authorComment?.text,
              engagement: { replyCount: 1, userReaction: null },
            },
          ],
        },
      ],
    });
    expect(normalized?.data).not.toHaveProperty('authorComment');
    expect(normalized?.data).not.toHaveProperty('pnlValueUsd');
    expect(normalized?.data.actor).not.toHaveProperty('bio');
  });

  it('preserves explicit nulls and leveraged pricing fields', () => {
    const data = {
      ...hydrated,
      authorComment: null,
      pnlPercent: null,
      currentValueUSD: 30,
      metadata: {
        ...hydrated.metadata,
        positionAmountWithLeverage: 30,
        positionStats: {
          ...hydrated.metadata.positionStats,
          boughtUSD: null,
          holdingsCostBasisUSDWithLeverage: 60,
        },
      },
    };

    const normalized = normalizeFeedEvent({ ...event, data });

    expect(normalized?.data).toMatchObject({
      authorComment: null,
      pnlPercent: null,
      boughtUsd: null,
      currentValueUSD: 30,
      positionAmountWithLeverage: 30,
      costBasisWithLeverage: 60,
    });
  });

  it('keeps partial position patches out of the new-card path', () => {
    const data = {
      positionId: item.positionId,
      lastTradeAt: item.lastTradeAt,
      copyCount: 7,
    };

    const normalized = normalizeFeedEvent({ ...event, data });

    expect(normalized?.data).toEqual(data);
    expect(normalized && isFeedEvent(normalized)).toBe(false);
  });

  it.each([
    { kind: 'future' },
    { version: 2 },
    { revision: -1 },
    { revision: 1.1 },
    { occurredAt: 'yesterday' },
    { feedItemId: '' },
    { eventId: null },
    { data: null },
    { data: {} },
    { data: { metadata: {} } },
    { data: { ...item, pnlValueUsd: Infinity } },
    { data: { ...item, trades: false } },
  ])('drops malformed envelopes or payloads (%#)', (override) => {
    const malformed = { ...event, ...override };

    const normalized = normalizeFeedEvent(malformed);

    expect(normalized).toBeUndefined();
  });
});
