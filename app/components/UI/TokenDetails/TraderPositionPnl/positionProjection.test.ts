import {
  createClosedPosition,
  createPerpPosition,
  createPosition,
  createTrade,
} from '#app/core/Social/testUtils';
import {
  toTraderPosition,
  TraderPositionMalformedError,
} from './positionProjection';

describe('toTraderPosition', () => {
  it('keeps trade timestamps and represents missing prices as null', () => {
    const position = createClosedPosition();

    const result = toTraderPosition(position);

    expect(result).toMatchObject({
      isOpen: false,
      currentValueUSD: null,
      pnlValueUsd: null,
      pnlPercent: null,
    });
    expect(result?.trades).toEqual(
      position.trades.map(({ timestamp }) => ({ timestamp })),
    );
  });

  it('defaults an omitted open flag to open', () => {
    const position = createPosition({ isOpen: undefined });

    const result = toTraderPosition(position);

    expect(result?.isOpen).toBe(true);
  });

  it.each(['short', 'long'] as const)('projects %s perp metrics', (side) => {
    const position = createPerpPosition({ perpPositionType: side });

    const result = toTraderPosition(position);

    expect(result).toMatchObject({
      perpPositionType: side,
      perpLeverage: position.perpLeverage,
      positionAmountWithLeverage: position.positionAmountWithLeverage,
      costBasisWithLeverage: position.costBasisWithLeverage,
      marginUsd: position.marginUsd,
    });
  });

  it.each([
    { positionId: '' },
    { boughtUsd: null },
    { costBasis: Number.NaN },
    { currentValueUSD: Infinity },
    { trades: [createTrade({ timestamp: Number.NaN })] },
  ])('rejects a malformed position (case %#)', (overrides) => {
    const position = createPosition(overrides);

    expect(() => toTraderPosition(position)).toThrow(
      TraderPositionMalformedError,
    );
  });
});
