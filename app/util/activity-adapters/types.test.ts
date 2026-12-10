import {
  PERPS_ACTIVITY_KINDS,
  PERPS_FUNDING_KINDS,
  PERPS_FUNDS_KINDS,
  PERPS_ORDER_KINDS,
  PERPS_TRADE_KINDS,
  isPerpsActivityKind,
  isPerpsOrderKind,
  type ActivityKind,
} from './types';

/**
 * Kinds `mapPerpsTransaction` can actually emit. The perps feed resolves ids
 * into these kinds, so anything missing here is a row whose details screen
 * would be gated out.
 */
const MAPPED_PERPS_KINDS: ActivityKind[] = [
  'perpsAddFunds',
  'perpsWithdraw',
  'perpsReceivedFundingFees',
  'perpsPaidFundingFees',
  'perpsOpenLong',
  'perpsOpenShort',
  'perpsCloseLong',
  'perpsCloseLongLiquidated',
  'perpsCloseLongStopLoss',
  'perpsCloseLongTakeProfit',
  'perpsCloseShort',
  'perpsCloseShortLiquidated',
  'perpsCloseShortStopLoss',
  'perpsCloseShortTakeProfit',
  ...PERPS_ORDER_KINDS,
];

describe('isPerpsActivityKind', () => {
  it.each(MAPPED_PERPS_KINDS)(
    'accepts %s, which the perps feed can produce',
    (kind) => {
      expect(isPerpsActivityKind(kind)).toBe(true);
    },
  );

  it('rejects kinds that only exist outside the perps feed', () => {
    // These share the Arbitrum chain with perps rows but have no perps record,
    // so the details screen must not page the Hyperliquid feed for them.
    const nonPerpsKinds: ActivityKind[] = [
      'send',
      'receive',
      'swap',
      'bridge',
      'approveSpendingCap',
      'contractInteraction',
      'predictionPlaced',
      'buy',
      'sell',
    ];

    for (const kind of nonPerpsKinds) {
      expect(isPerpsActivityKind(kind)).toBe(false);
    }
  });

  it('is a superset of the order kinds the details dispatch narrows on', () => {
    // `isPerpsOrderKind` is only the order lifecycle. Every order is still a
    // perps kind, so the broad check must not regress the narrow one.
    for (const kind of PERPS_ORDER_KINDS) {
      expect(isPerpsOrderKind(kind)).toBe(true);
      expect(isPerpsActivityKind(kind)).toBe(true);
    }
  });
});

describe('perps kind grouping', () => {
  it('covers every mapped kind exactly once across the groups', () => {
    const grouped = [
      ...PERPS_ORDER_KINDS,
      ...PERPS_TRADE_KINDS,
      ...PERPS_FUNDING_KINDS,
      ...PERPS_FUNDS_KINDS,
    ];

    expect(new Set(grouped).size).toBe(grouped.length);
    expect([...grouped].sort()).toEqual([...MAPPED_PERPS_KINDS].sort());
    expect([...PERPS_ACTIVITY_KINDS].sort()).toEqual(
      [...MAPPED_PERPS_KINDS].sort(),
    );
  });
});
