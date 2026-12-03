import type { Position, Trade } from '@metamask/social-controllers';
import { mapFollowingPositionsToCandleAvatarMarkersWithLookup } from './mapFollowingPositionsToCandleAvatarMarkers';
import type { FollowingTokenPositionsResponse } from './types';

const BASE_TS = 1_700_000_000_000;

const makeTrade = (i: number): Trade => ({
  intent: i % 2 ? 'exit' : 'enter',
  direction: 'buy',
  tokenAmount: 1,
  usdCost: 100,
  timestamp: BASE_TS + i * 60_000,
  transactionHash: `0x${i}`,
});

const makeResponse = (tradeCount: number): FollowingTokenPositionsResponse => ({
  items: [
    {
      ...({
        positionId: 'p1',
        trades: Array.from({ length: tradeCount }, (_, i) => makeTrade(i)),
      } as unknown as Position),
      actor: {
        profileId: 'alice',
        address: '0xalice',
        name: 'Alice',
        imageUrl: 'https://cdn.example/alice.png',
      },
    },
  ],
  pagination: { hasMore: false },
});

describe('mapFollowingPositionsToCandleAvatarMarkersWithLookup', () => {
  it('returns empty values for missing data', () => {
    expect(
      mapFollowingPositionsToCandleAvatarMarkersWithLookup(undefined),
    ).toEqual({
      markers: [],
      byId: {},
    });
  });

  it('keeps every trade (no global cap) with a complete lookup', () => {
    const { markers, byId } =
      mapFollowingPositionsToCandleAvatarMarkersWithLookup(makeResponse(100));

    expect(markers).toHaveLength(100);
    expect(Object.keys(byId)).toHaveLength(100);
    for (const marker of markers) {
      expect(byId[marker.id].actor.profileId).toBe('alice');
      expect(byId[marker.id].id).toBe(marker.id);
    }
  });

  it('returns markers in chronological order with the avatar url as key', () => {
    const { markers } = mapFollowingPositionsToCandleAvatarMarkersWithLookup(
      makeResponse(5),
    );

    const times = markers.map((m) => m.time);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(markers[0].avatarUrl).toBe('https://cdn.example/alice.png');
  });

  it('ranks traders by positionValueUSD (biggest = 0, missing last)', () => {
    const position = (
      profileId: string,
      positionValueUSD: number | null,
      tradeIndex: number,
    ) => ({
      ...({
        positionId: profileId,
        positionValueUSD,
        trades: [makeTrade(tradeIndex)],
      } as unknown as Position),
      actor: { profileId, address: `0x${profileId}`, name: profileId },
    });
    const response: FollowingTokenPositionsResponse = {
      items: [
        position('small', 10, 0),
        position('unknown', null, 1),
        position('big', 1_000, 2),
      ],
      pagination: { hasMore: false },
    };

    const { markers } =
      mapFollowingPositionsToCandleAvatarMarkersWithLookup(response);

    const rankOf = (name: string) =>
      markers.find((m) => m.traderName === name)?.rank;
    expect(rankOf('big')).toBe(0);
    expect(rankOf('small')).toBe(1);
    expect(rankOf('unknown')).toBe(2);
  });

  it('gives every trade of a position the same rank', () => {
    const { markers } = mapFollowingPositionsToCandleAvatarMarkersWithLookup(
      makeResponse(3),
    );

    expect(markers.map((m) => m.rank)).toEqual([0, 0, 0]);
  });
});
