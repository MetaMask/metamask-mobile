import type {
  PredictAmount,
  PredictEntityId,
  PredictPosition,
  PredictVenueId,
} from '../../../types';
import {
  findOppositeOpenPosition,
  getOppositePositionNote,
  oppositeOutcomeSide,
  resolveOppositePositionSideLabels,
} from './oppositePositionNote';

const VENUE_ID = 'kalshi' as PredictVenueId;
const MARKET_ID = 'KXBTC15M-26NOV261815-15' as PredictEntityId;

const makePosition = (
  overrides: Partial<PredictPosition> = {},
): PredictPosition => ({
  venueId: VENUE_ID,
  marketId: MARKET_ID,
  side: 'no',
  status: 'open',
  shares: '5.00' as PredictAmount,
  ...overrides,
});

const noteFor = ({
  heldShares = '5.00',
  orderShares = 2,
  heldSideLabel = 'Down',
  boughtSideLabel = 'Up',
}: {
  heldShares?: string;
  orderShares?: number | string;
  heldSideLabel?: string;
  boughtSideLabel?: string;
}) =>
  getOppositePositionNote({
    heldShares: heldShares as PredictAmount,
    orderShares,
    heldSideLabel,
    boughtSideLabel,
  });

describe('oppositeOutcomeSide', () => {
  it('maps each binary side to the other', () => {
    expect(oppositeOutcomeSide('yes')).toBe('no');
    expect(oppositeOutcomeSide('no')).toBe('yes');
  });
});

describe('findOppositeOpenPosition', () => {
  const identity = {
    venueId: VENUE_ID,
    marketId: MARKET_ID,
    side: 'yes' as const,
  };

  it('returns the open Position on the opposite side of the same Market', () => {
    const held = makePosition();

    expect(findOppositeOpenPosition([held], identity)).toBe(held);
  });

  it('ignores a Position on the side being bought', () => {
    const sameSide = makePosition({ side: 'yes' });

    expect(findOppositeOpenPosition([sameSide], identity)).toBeUndefined();
  });

  it('ignores Positions in another Market or Venue', () => {
    const otherMarket = makePosition({
      marketId: 'KXBTC15M-26NOV261830-15' as PredictEntityId,
    });
    const otherVenue = makePosition({
      venueId: 'polymarket' as PredictVenueId,
    });

    expect(
      findOppositeOpenPosition([otherMarket, otherVenue], identity),
    ).toBeUndefined();
  });

  it('ignores a resolved opposite-side Position', () => {
    const settled = makePosition({ status: 'settled' });

    expect(findOppositeOpenPosition([settled], identity)).toBeUndefined();
  });

  it('returns undefined without Positions', () => {
    expect(findOppositeOpenPosition([], identity)).toBeUndefined();
  });
});

describe('resolveOppositePositionSideLabels', () => {
  it('uses the first non-blank label in precedence order', () => {
    expect(
      resolveOppositePositionSideLabels({
        boughtSide: 'yes',
        boughtLabels: ['Draw', 'Tie'],
        heldLabels: ['Down', 'No'],
      }),
    ).toEqual({ heldSideLabel: 'Down', boughtSideLabel: 'Draw' });
  });

  it('trims labels and skips blank candidates before falling back', () => {
    expect(
      resolveOppositePositionSideLabels({
        boughtSide: 'yes',
        boughtLabels: ['  Up  '],
        heldLabels: ['', '   ', ' Down '],
      }),
    ).toEqual({ heldSideLabel: 'Down', boughtSideLabel: 'Up' });
  });

  it('falls back to the localized binary sides for blank labels', () => {
    expect(
      resolveOppositePositionSideLabels({
        boughtSide: 'yes',
        boughtLabels: ['', '   '],
        heldLabels: [],
      }),
    ).toEqual({ heldSideLabel: 'No', boughtSideLabel: 'Yes' });
  });

  it('replaces matching labels with the localized binary sides', () => {
    expect(
      resolveOppositePositionSideLabels({
        boughtSide: 'yes',
        boughtLabels: ['Wolves'],
        heldLabels: ['wolves'],
      }),
    ).toEqual({ heldSideLabel: 'No', boughtSideLabel: 'Yes' });
  });

  it('keeps distinct labels such as Up and Down', () => {
    expect(
      resolveOppositePositionSideLabels({
        boughtSide: 'yes',
        boughtLabels: ['Up'],
        heldLabels: ['Down'],
      }),
    ).toEqual({ heldSideLabel: 'Down', boughtSideLabel: 'Up' });
  });
});

describe('getOppositePositionNote', () => {
  it('describes a partial sale that leaves a smaller opposite Position', () => {
    expect(noteFor({ heldShares: '5.00', orderShares: 2 })).toBe(
      "This will sell 2 of your 5 Down shares. You'll hold 3 Down shares.",
    );
  });

  it('describes a partial sale that leaves exactly one opposite share', () => {
    expect(noteFor({ heldShares: '5.00', orderShares: 4 })).toBe(
      "This will sell 4 of your 5 Down shares. You'll hold 1 Down share.",
    );
  });

  it('uses a singular held share for a fractional sale from one share', () => {
    expect(noteFor({ heldShares: '1.00', orderShares: 0.5 })).toBe(
      "This will sell 0.5 of your 1 Down share. You'll hold 0.5 Down shares.",
    );
  });

  it('describes closing the whole opposite Position', () => {
    expect(noteFor({ heldShares: '5.00', orderShares: 5 })).toBe(
      "This will sell all 5 of your Down shares. You won't hold any shares in this market.",
    );
  });

  it('describes closing a single opposite share', () => {
    expect(noteFor({ heldShares: '1.00', orderShares: 1 })).toBe(
      "This will sell your 1 Down share. You won't hold any shares in this market.",
    );
  });

  it('describes flipping the Position to the bought side', () => {
    expect(noteFor({ heldShares: '2.00', orderShares: 5 })).toBe(
      "This will sell your 2 Down shares. You'll hold 3 Up shares.",
    );
  });

  it('uses a singular held share when flipping one held share', () => {
    expect(noteFor({ heldShares: '1.00', orderShares: 3 })).toBe(
      "This will sell your 1 Down share. You'll hold 2 Up shares.",
    );
  });

  it('uses a singular remaining share when flipping to one bought share', () => {
    expect(noteFor({ heldShares: '2.00', orderShares: 3 })).toBe(
      "This will sell your 2 Down shares. You'll hold 1 Up share.",
    );
  });

  it('uses singular forms on both sides when flipping one share to one share', () => {
    expect(noteFor({ heldShares: '1.00', orderShares: 2 })).toBe(
      "This will sell your 1 Down share. You'll hold 1 Up share.",
    );
  });

  it('formats fractional held, sold, and remaining counts exactly', () => {
    expect(noteFor({ heldShares: '6.45', orderShares: 2.5 })).toBe(
      "This will sell 2.5 of your 6.45 Down shares. You'll hold 3.95 Down shares.",
    );
  });

  it('treats an order equal to a fractional holding as closing it', () => {
    expect(noteFor({ heldShares: '6.45', orderShares: '6.45' })).toBe(
      "This will sell all 6.45 of your Down shares. You won't hold any shares in this market.",
    );
  });

  it('returns undefined without a positive order share count', () => {
    expect(noteFor({ orderShares: 0 })).toBeUndefined();
    expect(noteFor({ orderShares: -1 })).toBeUndefined();
    expect(noteFor({ orderShares: 'not-a-number' })).toBeUndefined();
  });

  it('returns undefined without a positive held share count', () => {
    expect(noteFor({ heldShares: '0' })).toBeUndefined();
    expect(noteFor({ heldShares: '-5' })).toBeUndefined();
    expect(noteFor({ heldShares: 'not-a-number' })).toBeUndefined();
  });
});
