import type { PredictIndexLive } from '../../../../contracts/v1/liveData';
import type { PredictMarket } from '../../../../types';
import {
  UP_DOWN_FORMAT_TIME,
  UP_DOWN_FORMAT_VALUE,
  getCoinAccentColor,
  getSettledPrice,
  getUpDownChartHeight,
  getUpDownChartState,
  getUpDownChartWindowSecs,
  getUpDownLivelineProps,
  getUpDownPagePhase,
  parseWindowNumber,
  shouldRefreshOpenWindow,
  shouldRefreshWindowResult,
  toLivelinePoints,
} from './upDownModel';

const market = (overrides: Partial<PredictMarket> = {}): PredictMarket =>
  ({
    id: 'm1',
    question: 'BTC price up in next 15 mins?',
    status: 'active',
    outcomes: [
      { id: 'm1:yes', side: 'yes', label: 'Up', askPrice: '0.64' },
      { id: 'm1:no', side: 'no', label: 'Down', askPrice: '0.37' },
    ],
    ...overrides,
  }) as PredictMarket;

describe('getUpDownPagePhase', () => {
  it('is live while the window is open and the Market trades', () => {
    expect(getUpDownPagePhase(market(), false)).toBe('live');
  });

  it('is closed once the window is over with no result', () => {
    expect(getUpDownPagePhase(market(), true)).toBe('closed');
  });

  it.each(['closed', 'determined', 'finalized'] as const)(
    'is closed when the Market is %s with no result, even before the close time',
    (status) => {
      expect(getUpDownPagePhase(market({ status }), false)).toBe('closed');
    },
  );

  it('is resolved once the Market has a result', () => {
    expect(
      getUpDownPagePhase(market({ status: 'determined', result: 'no' }), true),
    ).toBe('resolved');
  });
});

describe('shouldRefreshOpenWindow', () => {
  it('is true while live without priceToBeat or while initialized', () => {
    expect(shouldRefreshOpenWindow('live', null, 'active')).toBe(true);
    expect(shouldRefreshOpenWindow('live', undefined, 'active')).toBe(true);
    expect(shouldRefreshOpenWindow('live', '60461.27', 'initialized')).toBe(
      true,
    );
  });

  it('is false once priced and active, or after the window closes', () => {
    expect(shouldRefreshOpenWindow('live', '60461.27', 'active')).toBe(false);
    expect(shouldRefreshOpenWindow('closed', null, 'closed')).toBe(false);
    expect(shouldRefreshOpenWindow('resolved', null, 'finalized')).toBe(false);
  });
});

describe('shouldRefreshWindowResult', () => {
  it('is true while closed, or resolved before settledPrice arrives', () => {
    expect(shouldRefreshWindowResult('closed', undefined)).toBe(true);
    expect(shouldRefreshWindowResult('resolved', undefined)).toBe(true);
    expect(shouldRefreshWindowResult('resolved', null)).toBe(true);
  });

  it('is false while live, or once resolved with settledPrice', () => {
    expect(shouldRefreshWindowResult('live', undefined)).toBe(false);
    expect(shouldRefreshWindowResult('resolved', '60461.27')).toBe(false);
  });
});

describe('getUpDownChartState', () => {
  it.each([
    [true, 'live', 5, 'live'],
    [true, 'loading', 0, 'loading'],
    [true, 'live', 1, 'loading'],
    [true, 'idle', 0, 'loading'],
    [true, 'idle', 5, 'paused'],
    [true, 'stale', 5, 'stale'],
    [true, 'stale', 1, 'disconnected'],
    [true, 'stopped', 5, 'disconnected'],
    [true, 'final', 5, 'paused'],
    [true, 'final', 0, 'empty'],
    [false, 'live', 5, 'disconnected'],
    [false, 'idle', 0, 'disconnected'],
  ] as const)(
    'allowed %s, status %s, %i points: %s',
    (isWatchAllowed, status, pointCount, expected) => {
      expect(getUpDownChartState({ isWatchAllowed, status, pointCount })).toBe(
        expected,
      );
    },
  );

  it('returns paused (not disconnected) when the watch is paused on a slow link', () => {
    expect(
      getUpDownChartState({
        isWatchAllowed: false,
        isOffline: false,
        status: 'idle',
        pointCount: 0,
      }),
    ).toBe('paused');
    expect(
      getUpDownChartState({
        isWatchAllowed: false,
        isOffline: false,
        status: 'idle',
        pointCount: 5,
      }),
    ).toBe('paused');
  });
});

describe('getUpDownChartState once the window is over', () => {
  it.each([
    ['stale', 5, 'paused'],
    ['stopped', 5, 'paused'],
    ['live', 5, 'paused'],
    ['stale', 0, 'empty'],
    ['stopped', 0, 'empty'],
    ['final', 0, 'empty'],
  ] as const)('status %s, %i points: %s', (status, pointCount, expected) => {
    expect(
      getUpDownChartState({
        isWatchAllowed: true,
        status,
        pointCount,
        isOver: true,
      }),
    ).toBe(expected);
  });
});

describe('toLivelinePoints', () => {
  it('turns ISO times into seconds and decimals into numbers', () => {
    expect(
      toLivelinePoints([
        { time: '2026-11-26T23:00:00.000Z', value: '60461.27' },
        { time: '2026-11-26T23:00:05.000Z', value: '60462.5' },
      ] as unknown as Parameters<typeof toLivelinePoints>[0]),
    ).toEqual([
      { time: Date.parse('2026-11-26T23:00:00.000Z') / 1000, value: 60461.27 },
      { time: Date.parse('2026-11-26T23:00:05.000Z') / 1000, value: 60462.5 },
    ]);
  });

  it('skips a point with a bad time or value', () => {
    expect(
      toLivelinePoints([
        { time: 'not a date', value: '1' },
        { time: '2026-11-26T23:00:00.000Z', value: 'abc' },
      ] as unknown as Parameters<typeof toLivelinePoints>[0]),
    ).toEqual([]);
  });
});

describe('getUpDownChartWindowSecs', () => {
  const startsAt = '2026-11-26T23:00:00.000Z';
  const endsAt = '2026-11-26T23:15:00.000Z';
  const startSecs = Date.parse(startsAt) / 1000;

  it('spans the whole window with no points', () => {
    expect(getUpDownChartWindowSecs(startsAt, endsAt, undefined)).toBe(900);
  });

  it('spans from the open to the newest point, rounded up to a minute', () => {
    expect(getUpDownChartWindowSecs(startsAt, endsAt, startSecs + 130)).toBe(
      180,
    );
  });

  it('never spans less than a minute', () => {
    expect(getUpDownChartWindowSecs(startsAt, endsAt, startSecs + 5)).toBe(60);
  });

  it('never spans more than the window', () => {
    expect(getUpDownChartWindowSecs(startsAt, endsAt, startSecs + 2000)).toBe(
      900,
    );
  });

  it('falls back to 15 minutes when the times are not usable', () => {
    expect(getUpDownChartWindowSecs('bad', 'bad', undefined)).toBe(900);
  });
});

describe('getUpDownLivelineProps', () => {
  const base = {
    data: [{ time: 1, value: 2 }],
    value: 2,
    windowSecs: 300,
    color: 'rgb(247, 147, 26)',
    height: 480,
    isPaused: false,
    targetLabel: 'Target',
  };

  it('draws a reference line at the price to beat, with the Polymarket look', () => {
    const props = getUpDownLivelineProps({ ...base, priceToBeat: 60461.27 });

    expect(props).toEqual(
      expect.objectContaining({
        referenceLine: { value: 60461.27, label: 'Target' },
        window: 300,
        grid: true,
        hideControls: true,
        badge: false,
        momentum: false,
        paused: false,
        lineWidth: 2,
        formatValue: UP_DOWN_FORMAT_VALUE,
        formatTime: UP_DOWN_FORMAT_TIME,
        padding: { top: 8, right: 64, bottom: 72 },
      }),
    );
  });

  it('has no reference line without a price to beat, and pauses on request', () => {
    const props = getUpDownLivelineProps({
      ...base,
      priceToBeat: undefined,
      isPaused: true,
    });

    expect(props.referenceLine).toBeUndefined();
    expect(props.paused).toBe(true);
  });

  it('formats values as whole dollars in the WebView', () => {
    // The WebView runs this string as code: the test runs it the same way.
    // eslint-disable-next-line no-new-func
    // oxlint-disable-next-line eslint/no-new-func, typescript/no-implied-eval
    const format = new Function('v', UP_DOWN_FORMAT_VALUE);

    expect(format(60461.27)).toBe('$60,461');
    expect(format(-1234.6)).toBe('-$1,235');
  });
});

describe('parseWindowNumber', () => {
  it.each([
    ['60461.27', 60461.27],
    [null, undefined],
    [undefined, undefined],
    ['', undefined],
    ['abc', undefined],
  ])('%p is %p', (value, expected) => {
    expect(parseWindowNumber(value)).toBe(expected);
  });
});

describe('getSettledPrice', () => {
  const tick = {
    venueId: 'kalshi',
    eventId: 'e1',
    coin: 'BTC',
    average60s: '60400.00',
    observedAt: '2026-11-26T23:15:00.000Z',
  } as unknown as PredictIndexLive;

  it("prefers the backend's settled price", () => {
    expect(getSettledPrice('60461.27', tick)).toBe('60461.27');
  });

  it('uses the final settlement average of the live series next', () => {
    expect(
      getSettledPrice(null, {
        ...tick,
        settlementAverage: { value: '60410.00', samples: 60, final: true },
      }),
    ).toBe('60410.00');
  });

  it('uses the last average when the final tick has no value', () => {
    expect(
      getSettledPrice(undefined, {
        ...tick,
        settlementAverage: { samples: 59, final: true },
      }),
    ).toBe('60400.00');
  });

  it('is unknown before the final tick', () => {
    expect(
      getSettledPrice(null, {
        ...tick,
        settlementAverage: { value: '60410.00', samples: 30, final: false },
      }),
    ).toBeUndefined();
    expect(getSettledPrice(null, undefined)).toBeUndefined();
  });
});

describe('getCoinAccentColor', () => {
  it('uses the coin colour, and a default for another coin', () => {
    expect(getCoinAccentColor('BTC')).toBe('rgb(247, 147, 26)');
    expect(getCoinAccentColor('eth')).toBe('rgb(94, 109, 183)');
    expect(getCoinAccentColor('SOL')).toBe('rgb(245, 158, 11)');
  });
});

describe('getUpDownChartHeight', () => {
  it('takes about half the screen with no Positions, within bounds', () => {
    expect(getUpDownChartHeight(800, false)).toBe(440);
    expect(getUpDownChartHeight(500, false)).toBe(420);
    expect(getUpDownChartHeight(1400, false)).toBe(560);
  });

  it('is smaller when Positions follow', () => {
    expect(getUpDownChartHeight(800, true)).toBe(352);
    expect(getUpDownChartHeight(500, true)).toBe(280);
    expect(getUpDownChartHeight(1400, true)).toBe(430);
  });
});
