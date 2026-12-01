import type {
  FollowingTokenPositionsResponse,
  FollowingPositionActor,
} from './types';

/**
 * TEMPORARY (ASSETS-4102 spike): hand-built mock of the
 * `GET /api/v1/positions/{assetId}/followed-by-me` response so the chart avatar
 * markers can be exercised without an authenticated account that follows active
 * traders. Toggled by `SPIKE_USE_MOCK` in `fetchFollowingTokenPositions`.
 *
 * REMOVE this file (and the short-circuit that calls it) before merge.
 *
 * Every trade is pinned to WALL-CLOCK minutes relative to `H` = the start of
 * the previous full UTC hour, so the same trades aggregate naturally per
 * interval (1m / 5m / 15m / 1h / 4h / 1d / 1w) and the layout is predictable
 * whatever time you open the chart. All of them are on closed candles at
 * 1m-15m (the live candle is never used by hour H).
 *
 * See MOCK_SCENARIOS below for what each block is meant to exercise, and the
 * expected per-interval result in the comments.
 */

const MIN = 60;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

const AVATAR = {
  a: 'https://social-assets.dev-api.cx.metamask.io/t/sm/images/c0/c0b877a8-3d45-4892-aacc-eda69816c1e6',
  b: 'https://social-assets.dev-api.cx.metamask.io/t/sm/images/7d/7d049264-d445-404a-9690-11fab60ffdd2.png',
  c: 'https://social-assets.dev-api.cx.metamask.io/t/sm/images/89/893b14d1-b09c-4e70-8192-6ed580b1c40f',
  d: 'https://social-assets.api.cx.metamask.io/images/sndk.jpg',
};

/**
 * 12 followed traders. Only 4 avatar images exist on the CDN, so the rest are
 * initials-only (also realistic: many traders have no image set).
 */
export const MOCK_TRADERS: FollowingPositionActor[] = [
  { profileId: 'mock-alice', name: 'alice.eth', imageUrl: AVATAR.a },
  { profileId: 'mock-bob', name: 'bob.sol', imageUrl: AVATAR.b },
  { profileId: 'mock-carol', name: 'carol', imageUrl: AVATAR.c },
  { profileId: 'mock-sndk', name: 'sndk', imageUrl: AVATAR.d },
  { profileId: 'mock-dave', name: 'Dave Whale', imageUrl: null },
  { profileId: 'mock-erin', name: 'Erin Moon', imageUrl: null },
  { profileId: 'mock-frank', name: 'frank.base', imageUrl: null },
  { profileId: 'mock-gia', name: 'Gia Park', imageUrl: null },
  { profileId: 'mock-hugo', name: 'Hugo Lane', imageUrl: null },
  { profileId: 'mock-ivy', name: 'Ivy Chen', imageUrl: null },
  { profileId: 'mock-jay', name: 'jay.degen', imageUrl: null },
  { profileId: 'mock-kim', name: 'Kim Soto', imageUrl: null },
].map((a, i) => ({
  ...a,
  address: `0x${(i + 1).toString(16).padStart(40, '0')}`,
}));

/** One mock trade: seconds after `H`, trader index, buy/sell. */
export interface MockTradeSpec {
  atSec: number;
  trader: number;
  intent: 'enter' | 'exit';
}

/** Deterministic PRNG (mulberry32) so the mock is identical across reloads. */
function prng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * `count` trades inside the 1m candle starting at `minuteSec` (seconds after
 * H), spread over the minute, picked from `traders` (repeats allowed: the
 * same trader can trade several times in one candle).
 */
function candle(
  minuteSec: number,
  count: number,
  traders: readonly number[],
  rand: () => number,
): MockTradeSpec[] {
  return Array.from({ length: count }, (_, i) => ({
    atSec: minuteSec + Math.min(59, Math.floor(((i + 0.5) / count) * 60)),
    trader: traders[Math.floor(rand() * traders.length)],
    intent: rand() < 0.6 ? 'enter' : 'exit',
  }));
}

const ALL = MOCK_TRADERS.map((_, i) => i);
const m = (minutes: number) => minutes * MIN;

/*
 * Scenarios, times relative to H (start of the previous full hour).
 *
 * HOT HOUR (H .. H+60m) — the 1m / 5m / 15m playground:
 *  1. BURST     H+05m      15 trades, 8 traders on ONE 1m candle.
 *  2. RUN       H+20..27m  8 consecutive 1m candles, 1-4 trades each (17).
 *  3. GAPPED    H+40,42,44 1 trade each, every other minute.
 *  4. REPEAT    H+50m      the same trader 3x in one minute (1 face, "3").
 *  5. STRADDLE  H-10s / H+10s  2 trades either side of the hour boundary.
 *
 *  Per-candle counts (verified), candle open relative to H:
 *    1m  : -1m:1 0m:1 | 5m:15 | 20..27m: 1 3 2 4 1 2 3 1 | 40m:1 42m:1 44m:1
 *          | 50m:3
 *    5m  : -5m:1 0m:1 | 5m:15 | 20m:11 25m:6 | 40m:3 | 50m:3
 *    15m : -15m:1 | 0m:16 | 15m:17 | 30m:3 | 45m:3
 *    1h  : -1h:1 | 0h:39 (everything above on ONE candle)
 *
 * SPREAD (H-3h .. H-2h): one trade every 7 minutes (9 trades).
 *    1m / 5m: 9 isolated singles; 15m: 3,2,2,2; 1h: one group of 9.
 *
 * MEGA (H-5h+30m): 120 trades, all 12 traders, in ONE minute -> count caps
 *    at "99" (approach A) while the tap sheet lists all 120.
 *
 * LONELY (H-8h): one initials-only trade, nothing near it.
 *
 * WEEK (days 1-6): 1-3 bursts per day, 2-6 trades over ~an hour (different
 *    minutes) -> separate at 1m/15m, groups at 1h, merge at 4h, one per day
 *    at 1d.
 *
 * MONTH / YEAR (days 10-200): sparse singles and pairs for 4h / 1d / 1w.
 */
export function buildMockTradeSpecs(): MockTradeSpec[] {
  const rand = prng(4102);
  const out: MockTradeSpec[] = [];

  // 1. BURST: 15 trades / 8 traders on one 1m candle.
  out.push(...candle(m(5), 15, [0, 1, 2, 3, 4, 5, 6, 7], rand));
  // 2. RUN: 8 consecutive 1m candles.
  [1, 3, 2, 4, 1, 2, 3, 1].forEach((n, i) =>
    out.push(...candle(m(20 + i), n, ALL, rand)),
  );
  // 3. GAPPED singles.
  [40, 42, 44].forEach((min, i) =>
    out.push({ atSec: m(min) + 20, trader: 8 + i, intent: 'enter' }),
  );
  // 4. REPEAT: same trader 3x in one minute.
  out.push(
    { atSec: m(50) + 5, trader: 0, intent: 'enter' },
    { atSec: m(50) + 25, trader: 0, intent: 'enter' },
    { atSec: m(50) + 45, trader: 0, intent: 'exit' },
  );
  // 5. STRADDLE the hour boundary.
  out.push(
    { atSec: -10, trader: 1, intent: 'enter' },
    { atSec: 10, trader: 2, intent: 'exit' },
  );

  // SPREAD: every 7 min across H-3h .. H-2h.
  for (let t = -3 * HOUR; t < -2 * HOUR; t += m(7)) {
    out.push({
      atSec: t + 15,
      trader: Math.floor(rand() * ALL.length),
      intent: rand() < 0.5 ? 'enter' : 'exit',
    });
  }

  // MEGA: 120 trades in one minute.
  out.push(...candle(-5 * HOUR + m(30), 120, ALL, rand));

  // LONELY: initials-only single.
  out.push({ atSec: -8 * HOUR + m(12), trader: 4, intent: 'enter' });

  // WEEK: 1-3 bursts per day for days 1-6.
  for (let day = 1; day <= 6; day++) {
    const bursts = 1 + Math.floor(rand() * 3);
    for (let b = 0; b < bursts; b++) {
      const start = -day * DAY + m(Math.floor(rand() * 20 * 60));
      const n = 2 + Math.floor(rand() * 5);
      for (let i = 0; i < n; i++) {
        out.push({
          atSec: start + m(Math.floor(rand() * 60)) + 30,
          trader: Math.floor(rand() * ALL.length),
          intent: rand() < 0.6 ? 'enter' : 'exit',
        });
      }
    }
  }

  // MONTH / YEAR: sparse singles and pairs.
  for (const day of [10, 13, 17, 21, 25, 28, 45, 90, 140, 200]) {
    const n = 1 + Math.floor(rand() * 2);
    const start = -day * DAY + m(Math.floor(rand() * 20 * 60));
    for (let i = 0; i < n; i++) {
      out.push({
        atSec: start + m(i * 90) + 30,
        trader: Math.floor(rand() * ALL.length),
        intent: i === 0 ? 'enter' : 'exit',
      });
    }
  }

  return out;
}

/** Start of the previous full UTC hour (seconds). */
export function mockAnchorSec(nowMs: number = Date.now()): number {
  const nowSec = Math.floor(nowMs / 1000);
  return Math.floor(nowSec / HOUR) * HOUR - HOUR;
}

/**
 * Builds a realistic followed-by-me response. `assetId` is accepted for parity
 * with the real client but ignored — every token shows the same mock set.
 */
export const buildMockFollowingTokenPositions = (
  assetId: string,
  nowMs: number = Date.now(),
): FollowingTokenPositionsResponse => {
  const anchor = mockAnchorSec(nowMs);
  const byTrader = new Map<number, MockTradeSpec[]>();
  for (const spec of buildMockTradeSpecs()) {
    const list = byTrader.get(spec.trader) ?? [];
    list.push(spec);
    byTrader.set(spec.trader, list);
  }

  const items = [...byTrader.entries()].map(([traderIndex, specs]) => {
    const actor = MOCK_TRADERS[traderIndex];
    return {
      chain: 'solana',
      tokenAddress: assetId.split(':').pop() ?? 'mock-token',
      tokenSymbol: 'MOCK',
      tokenName: 'Mock Token',
      positionAmount: 1000 + traderIndex * 250,
      boughtUsd: 500 + traderIndex * 100,
      soldUsd: 200 + traderIndex * 50,
      realizedPnl: 123.45 * (traderIndex + 1),
      costBasis: 0.42,
      marginUsd: 0,
      copyCount: 0,
      positionId: `mock-pos-${actor.profileId}`,
      profileId: actor.profileId,
      isOpen: true,
      flags: [],
      perpPositionType: null,
      perpLeverage: null,
      positionAmountWithLeverage: null,
      costBasisWithLeverage: null,
      actor,
      trades: specs
        .sort((x, y) => x.atSec - y.atSec)
        .map((spec, tradeIndex) => ({
          direction: spec.intent === 'enter' ? 'buy' : 'sell',
          intent: spec.intent,
          action: spec.intent === 'enter' ? 'opened' : 'reduced',
          category: 'spot',
          classification: 'spot',
          perpPositionType: null,
          perpLeverage: null,
          tokenAmount: spec.intent === 'enter' ? 1000 : -500,
          usdCost: spec.intent === 'enter' ? 420 : -210,
          marketCap: null,
          timestamp: anchor + spec.atSec,
          transactionHash: `mock-tx-${actor.profileId}-${tradeIndex}`,
          comment: null,
          comments: [],
        })),
    };
  });

  return {
    items,
    pagination: { hasMore: false },
  } as unknown as FollowingTokenPositionsResponse;
};
