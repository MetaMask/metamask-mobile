import { pickTopPerCandle } from '../pickTopPerCandle';
import type { OHLCVBar } from '../../../core/types';
import type { AvatarMarker } from '../../../messages/contract';

const bar = (time: number): OHLCVBar => ({
  time,
  open: 1,
  high: 1,
  low: 1,
  close: 1,
});
const data = [bar(1_000), bar(2_000), bar(3_000)];

const marker = (
  id: string,
  time: number,
  rank?: number,
  intent: AvatarMarker['intent'] = 'enter',
): AvatarMarker => ({ id, time, rank, intent });

describe('pickTopPerCandle', () => {
  it('draws the lowest-rank trade on each candle and keeps every id', () => {
    const picks = pickTopPerCandle(
      [
        marker('a', 1_100, 3),
        marker('b', 1_500, 0),
        marker('c', 1_900, 1),
        marker('d', 2_500, 2),
      ],
      data,
    );

    expect(picks).toEqual([
      {
        barIdx: 0,
        top: expect.objectContaining({ id: 'b' }),
        ids: ['a', 'b', 'c'],
      },
      { barIdx: 1, top: expect.objectContaining({ id: 'd' }), ids: ['d'] },
    ]);
  });

  it('breaks rank ties with the latest trade and ranks missing rank last', () => {
    const [tie] = pickTopPerCandle(
      [marker('early', 1_100, 0), marker('late', 1_200, 0)],
      data,
    );
    const [missing] = pickTopPerCandle(
      [marker('none', 1_100), marker('ranked', 1_200, 5)],
      data,
    );

    expect(tie.top.id).toBe('late');
    expect(missing.top.id).toBe('ranked');
  });

  it('skips trades before the first loaded bar and maps later ones to the live bar', () => {
    const picks = pickTopPerCandle(
      [marker('old', 500, 0), marker('live', 9_000, 0)],
      data,
    );

    expect(picks).toEqual([
      {
        barIdx: 2,
        top: expect.objectContaining({ id: 'live' }),
        ids: ['live'],
      },
    ]);
  });
});
