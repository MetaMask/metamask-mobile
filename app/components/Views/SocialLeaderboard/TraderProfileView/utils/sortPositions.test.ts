import type { Position } from '@metamask/social-controllers';
import {
  CLOSED_SORT_CYCLE,
  OPEN_SORT_CYCLE,
  getPositionOpenedAt,
  sortPositions,
} from './sortPositions';

const withFirstTradeAt = (
  position: Position,
  firstTradeAt: number | null | undefined,
): Position => ({ ...position, firstTradeAt }) as Position;

const makeOpen = (overrides: Partial<Position> = {}): Position => ({
  positionId: 'p',
  tokenSymbol: 'TKN',
  tokenName: 'Token',
  tokenAddress: '0x1',
  chain: 'base',
  positionAmount: 100,
  boughtUsd: 100,
  soldUsd: 0,
  realizedPnl: 0,
  costBasis: 100,
  trades: [],
  lastTradeAt: 0,
  currentValueUSD: 0,
  pnlValueUsd: 0,
  pnlPercent: 0,
  ...overrides,
});

const makeClosed = (overrides: Partial<Position> = {}): Position =>
  makeOpen({
    positionAmount: 0,
    soldUsd: 100,
    realizedPnl: 0,
    boughtUsd: 100,
    currentValueUSD: 0,
    pnlPercent: null,
    ...overrides,
  });

describe('sortPositions', () => {
  describe('cycles', () => {
    it('exposes the Open tab cycle as [recent, value, pnl] so Recent is the default', () => {
      expect(OPEN_SORT_CYCLE).toEqual(['recent', 'value', 'pnl']);
    });

    it('exposes the Closed tab cycle as [recent, value, pnl] so Recent is the default', () => {
      expect(CLOSED_SORT_CYCLE).toEqual(['recent', 'value', 'pnl']);
    });
  });

  describe('getPositionOpenedAt', () => {
    it('returns firstTradeAt when the API sends it', () => {
      const position = withFirstTradeAt(
        makeOpen({ lastTradeAt: 5_000 }),
        1_000,
      );

      expect(getPositionOpenedAt(position)).toBe(1_000);
    });

    it.each([
      ['is absent', undefined],
      ['is null', null],
    ])(
      'falls back to lastTradeAt when firstTradeAt %s',
      (_label, firstTradeAt) => {
        const position = withFirstTradeAt(
          makeOpen({ lastTradeAt: 5_000 }),
          firstTradeAt,
        );

        expect(getPositionOpenedAt(position)).toBe(5_000);
      },
    );
  });

  describe('open tab', () => {
    const a = makeOpen({
      positionId: 'a',
      currentValueUSD: 100,
      pnlPercent: 5,
      lastTradeAt: 1_000,
    });
    const b = makeOpen({
      positionId: 'b',
      currentValueUSD: 300,
      pnlPercent: 1,
      lastTradeAt: 3_000,
    });
    const c = makeOpen({
      positionId: 'c',
      currentValueUSD: 200,
      pnlPercent: 10,
      lastTradeAt: 2_000,
    });

    it('sorts by currentValueUSD descending when sortKey is value', () => {
      const result = sortPositions([a, b, c], 'value', 'open');

      expect(result.map((p) => p.positionId)).toEqual(['b', 'c', 'a']);
    });

    it('sorts by pnlPercent descending when sortKey is pnl', () => {
      const result = sortPositions([a, b, c], 'pnl', 'open');

      expect(result.map((p) => p.positionId)).toEqual(['c', 'a', 'b']);
    });

    it('sorts by lastTradeAt descending when sortKey is recent and firstTradeAt is absent', () => {
      const result = sortPositions([a, b, c], 'recent', 'open');

      expect(result.map((p) => p.positionId)).toEqual(['b', 'c', 'a']);
    });

    it('sorts by firstTradeAt (open time) descending when sortKey is recent', () => {
      // The position traded most recently is not the one opened most recently.
      const opened = withFirstTradeAt(a, 9_000);
      const traded = withFirstTradeAt(b, 2_000);
      const middle = withFirstTradeAt(c, 5_000);

      const result = sortPositions([traded, opened, middle], 'recent', 'open');

      expect(result.map((p) => p.positionId)).toEqual(['a', 'c', 'b']);
    });

    it('treats null currentValueUSD as 0 for value sort', () => {
      const nullValue = makeOpen({
        positionId: 'z',
        currentValueUSD: null,
        pnlPercent: 0,
      });

      const result = sortPositions([a, nullValue], 'value', 'open');

      expect(result.map((p) => p.positionId)).toEqual(['a', 'z']);
    });

    it('treats null pnlPercent as 0 for pnl sort', () => {
      const nullPnl = makeOpen({
        positionId: 'z',
        currentValueUSD: 0,
        pnlPercent: null,
      });

      const result = sortPositions([a, nullPnl], 'pnl', 'open');

      expect(result.map((p) => p.positionId)).toEqual(['a', 'z']);
    });
  });

  describe('closed tab', () => {
    const a = makeClosed({
      positionId: 'a',
      soldUsd: 1000,
      realizedPnl: 100,
      boughtUsd: 500,
      lastTradeAt: 1_000,
    });
    const b = makeClosed({
      positionId: 'b',
      soldUsd: 3000,
      realizedPnl: 30,
      boughtUsd: 1000,
      lastTradeAt: 3_000,
    });
    const c = makeClosed({
      positionId: 'c',
      soldUsd: 2000,
      realizedPnl: 500,
      boughtUsd: 1000,
      lastTradeAt: 2_000,
    });

    it('sorts by realized $ P&L descending when sortKey is value', () => {
      // realizedPnl: a=100, b=30, c=500 → c, a, b
      const result = sortPositions([a, b, c], 'value', 'closed');

      expect(result.map((p) => p.positionId)).toEqual(['c', 'a', 'b']);
    });

    it('sorts by realized P&L percent descending when sortKey is pnl', () => {
      const result = sortPositions([a, b, c], 'pnl', 'closed');

      expect(result.map((p) => p.positionId)).toEqual(['c', 'a', 'b']);
    });

    it('sorts by lastTradeAt (close time) descending when sortKey is recent', () => {
      const result = sortPositions([a, b, c], 'recent', 'closed');

      expect(result.map((p) => p.positionId)).toEqual(['b', 'c', 'a']);
    });

    it('ignores firstTradeAt on the closed tab', () => {
      // `a` opened latest, but closed earliest, so it sorts last.
      const openedLatest = withFirstTradeAt(a, 9_000);

      const result = sortPositions([openedLatest, b, c], 'recent', 'closed');

      expect(result.map((p) => p.positionId)).toEqual(['b', 'c', 'a']);
    });

    it('treats boughtUsd === 0 as 0 P&L', () => {
      const zeroBought = makeClosed({
        positionId: 'z',
        soldUsd: 100,
        realizedPnl: 100,
        boughtUsd: 0,
        lastTradeAt: 5_000,
      });

      const result = sortPositions([zeroBought, a], 'pnl', 'closed');

      expect(result.map((p) => p.positionId)).toEqual(['a', 'z']);
    });

    it('treats null realizedPnl as 0 for value sort', () => {
      const nullPnl = makeClosed({
        positionId: 'z',
        realizedPnl: null,
        lastTradeAt: 5_000,
      });

      const result = sortPositions([nullPnl, a], 'value', 'closed');

      expect(result.map((p) => p.positionId)).toEqual(['a', 'z']);
    });

    it('treats null boughtUsd as 0 P&L percent', () => {
      const nullBought = makeClosed({
        positionId: 'z',
        realizedPnl: 100,
        boughtUsd: null,
        lastTradeAt: 5_000,
      });

      const result = sortPositions([nullBought, a], 'pnl', 'closed');

      expect(result.map((p) => p.positionId)).toEqual(['a', 'z']);
    });
  });

  describe('immutability', () => {
    it('does not mutate the input array', () => {
      const input = [
        makeOpen({ positionId: 'a', currentValueUSD: 1 }),
        makeOpen({ positionId: 'b', currentValueUSD: 2 }),
      ];
      const before = input.map((p) => p.positionId);

      sortPositions(input, 'value', 'open');

      expect(input.map((p) => p.positionId)).toEqual(before);
    });
  });
});
