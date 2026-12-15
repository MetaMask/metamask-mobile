import type {
  PredictIndexLive,
  PredictIndexPoint,
} from '../contracts/v1/liveData';
import type { PredictEntityId, PredictVenueId } from '../types';
import {
  appendIndexPoint,
  mergeIndexHistory,
  PREDICT_INDEX_SERIES_MAX_POINTS,
  PREDICT_INDEX_SERIES_MIN_POINT_GAP_MS,
  toIndexPoint,
  toOrderedIndexPoints,
  withSettledValue,
} from './indexSeries';

const START = Date.parse('2026-11-26T23:00:00.000Z');

const point = (seconds: number, value = String(60000 + seconds)) =>
  ({
    time: new Date(START + seconds * 1000).toISOString(),
    value,
  }) as PredictIndexPoint;

const live = (
  seconds: number,
  extra: Partial<PredictIndexLive> = {},
): PredictIndexLive => ({
  venueId: 'kalshi' as PredictVenueId,
  eventId: 'KXBTC15M-26NOV261815' as PredictEntityId,
  coin: 'BTC',
  average60s: String(60000 + seconds),
  observedAt: point(seconds).time,
  ...extra,
});

describe('mergeIndexHistory', () => {
  it('puts the history first and keeps the held points after it, thinned', () => {
    const merged = mergeIndexHistory(
      [point(0), point(5)],
      [point(7), point(12), point(13)],
    );

    expect(merged).toEqual([point(0), point(5), point(12)]);
  });

  it('keeps the settlement point when it falls inside the gap of the last history point', () => {
    const settled = point(8, '60100');

    const merged = mergeIndexHistory(
      [point(0), point(5)],
      [settled],
      {},
      settled.time,
    );

    expect(merged).toEqual([point(0), settled]);
  });

  it('thins a held point that is not the settlement point', () => {
    const merged = mergeIndexHistory(
      [point(0), point(5)],
      [point(8, '60100')],
      {},
      point(20).time,
    );

    expect(merged).toEqual([point(0), point(5)]);
  });

  it('returns the same series when the history is the held series', () => {
    const held = [point(0), point(5)];

    expect(mergeIndexHistory(held, held)).toEqual(held);
  });
});

describe('withSettledValue', () => {
  const settled = { samples: 59, final: true };

  it('fills a missing final value from the previous average', () => {
    expect(
      withSettledValue(live(7, { settlementAverage: settled }), live(5))
        .settlementAverage,
    ).toEqual({ ...settled, value: '60005' });
  });

  it('leaves a frame with a value, a non-final frame or no previous alone', () => {
    const withValue = live(7, {
      settlementAverage: { ...settled, value: '60007' },
    });
    const notFinal = live(7, {
      settlementAverage: { samples: 50, final: false },
    });
    const first = live(7, { settlementAverage: settled });

    expect(withSettledValue(withValue, live(5))).toBe(withValue);
    expect(withSettledValue(notFinal, live(5))).toBe(notFinal);
    expect(withSettledValue(first, undefined)).toBe(first);
  });
});

describe('toIndexPoint', () => {
  it('uses the settled value on the final frame, else the average', () => {
    expect(
      toIndexPoint(
        live(7, {
          settlementAverage: { value: '1', samples: 60, final: true },
        }),
      ),
    ).toEqual(point(7, '1'));
    expect(toIndexPoint(live(7))).toEqual(point(7));
  });
});

describe('appendIndexPoint', () => {
  it('replaces the last point with a final point inside the minimum gap', () => {
    const buffer: PredictIndexPoint[] = [point(0), point(5)];

    const changed = appendIndexPoint(buffer, point(7, 'final'), {
      final: true,
    });

    expect(changed).toBe(true);
    expect(buffer).toEqual([point(0), point(7, 'final')]);
  });

  it('appends a final point that is past the minimum gap', () => {
    const buffer: PredictIndexPoint[] = [point(0)];

    appendIndexPoint(buffer, point(6, 'final'), { final: true });

    expect(buffer).toEqual([point(0), point(6, 'final')]);
  });

  it('drops a final point that is older than the last point', () => {
    const buffer: PredictIndexPoint[] = [point(10)];

    expect(appendIndexPoint(buffer, point(8), { final: true })).toBe(false);
    expect(buffer).toEqual([point(10)]);
  });

  it('drops a non-final point inside the minimum gap', () => {
    const buffer: PredictIndexPoint[] = [point(0), point(5)];

    expect(appendIndexPoint(buffer, point(7))).toBe(false);
    expect(buffer).toEqual([point(0), point(5)]);
  });

  it('appends ticks in time order', () => {
    const buffer: PredictIndexPoint[] = [];

    appendIndexPoint(buffer, point(0), { minPointGapMs: 0 });
    appendIndexPoint(buffer, point(1), { minPointGapMs: 0 });
    appendIndexPoint(buffer, point(2), { minPointGapMs: 0 });

    expect(buffer.map(({ value }) => value)).toEqual([
      '60000',
      '60001',
      '60002',
    ]);
  });

  it('reports whether the buffer changed', () => {
    const buffer: PredictIndexPoint[] = [point(5)];

    expect(appendIndexPoint(buffer, point(10))).toBe(true);
    expect(appendIndexPoint(buffer, point(3))).toBe(false);
  });

  it('drops a late tick', () => {
    const buffer: PredictIndexPoint[] = [point(10)];

    appendIndexPoint(buffer, point(4), { minPointGapMs: 0 });

    expect(buffer).toEqual([point(10)]);
  });

  it('drops a repeated tick', () => {
    const buffer: PredictIndexPoint[] = [point(10)];

    appendIndexPoint(buffer, point(10, '1'), { minPointGapMs: 0 });

    expect(buffer).toEqual([point(10)]);
  });

  it('drops a point with an invalid time', () => {
    const buffer: PredictIndexPoint[] = [];

    const changed = appendIndexPoint(buffer, {
      time: 'not a time',
      value: '1',
    } as PredictIndexPoint);

    expect(changed).toBe(false);
    expect(buffer).toEqual([]);
  });

  it('thins ticks that come inside the minimum gap', () => {
    const buffer: PredictIndexPoint[] = [];

    [0, 1, 2, 3, 4, 5, 6, 10].forEach((seconds) =>
      appendIndexPoint(buffer, point(seconds)),
    );

    expect(PREDICT_INDEX_SERIES_MIN_POINT_GAP_MS).toBe(5000);
    expect(buffer.map(({ time }) => (Date.parse(time) - START) / 1000)).toEqual(
      [0, 5, 10],
    );
  });

  it('trims the oldest points when the buffer is over its size', () => {
    const buffer: PredictIndexPoint[] = [];

    for (let seconds = 0; seconds < 7; seconds += 1) {
      appendIndexPoint(buffer, point(seconds), {
        maxPoints: 3,
        minPointGapMs: 0,
      });
    }

    expect(buffer.map(({ value }) => value)).toEqual([
      '60004',
      '60005',
      '60006',
    ]);
  });

  it('keeps the default size bound', () => {
    const buffer: PredictIndexPoint[] = [];

    for (let seconds = 0; seconds < 400; seconds += 1) {
      appendIndexPoint(buffer, point(seconds * 5));
    }

    expect(buffer).toHaveLength(PREDICT_INDEX_SERIES_MAX_POINTS);
    expect(buffer[buffer.length - 1]).toEqual(point(399 * 5));
  });

  it('appends in place without replacing the buffer', () => {
    const buffer: PredictIndexPoint[] = [point(0)];
    const same = buffer;

    appendIndexPoint(buffer, point(5));

    expect(buffer).toBe(same);
  });
});

describe('toOrderedIndexPoints', () => {
  it('keeps points that are in order', () => {
    expect(toOrderedIndexPoints([point(0), point(5), point(10)])).toEqual([
      point(0),
      point(5),
      point(10),
    ]);
  });

  it('drops out-of-order, repeated and invalid points', () => {
    const result = toOrderedIndexPoints([
      point(0),
      point(10),
      point(5),
      point(10),
      { time: 'bad', value: '1' } as PredictIndexPoint,
      point(15),
    ]);

    expect(result).toEqual([point(0), point(10), point(15)]);
  });

  it('keeps the newest points up to the size bound', () => {
    const result = toOrderedIndexPoints(
      [point(0), point(5), point(10), point(15)],
      { maxPoints: 2 },
    );

    expect(result).toEqual([point(10), point(15)]);
  });

  it('returns a new array', () => {
    const points = [point(0)];

    expect(toOrderedIndexPoints(points)).not.toBe(points);
  });
});
