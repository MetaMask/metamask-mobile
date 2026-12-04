import {
  buildComment,
  buildPosition,
  buildTrade,
} from '../positionDetailsSheet.fixtures';
import {
  getPositionPosts,
  getPositionTransactionDays,
  getPositionTransactions,
} from './positionPosts';
import {
  formatTradeDayLabel,
  getTradeDayKey,
} from '../../../../UI/SocialFeed/utils/formatters';

describe('getPositionPosts', () => {
  it('flattens every trade comment, newest first', () => {
    const position = buildPosition({
      trades: [
        buildTrade({
          comments: [buildComment({ uid: 'a1', timestamp: 100 })],
        }),
        buildTrade({
          comments: [
            buildComment({ uid: 'b2', timestamp: 300 }),
            buildComment({ uid: 'b1', timestamp: 200 }),
          ],
        }),
      ],
    });

    expect(getPositionPosts(position).map((post) => post.uid)).toStrictEqual([
      'b2',
      'b1',
      'a1',
    ]);
    const shared = buildComment({ uid: 'shared' });
    const duplicatePosition = buildPosition({
      trades: [
        buildTrade({ comments: [shared] }),
        buildTrade({ comments: [shared] }),
      ],
    });
    expect(getPositionPosts(duplicatePosition)).toStrictEqual([shared]);
  });
});

describe('getPositionTransactions', () => {
  it('orders fills newest first without mutating the position', () => {
    const older = buildTrade({ transactionHash: '0xold', timestamp: 1 });
    const newer = buildTrade({ transactionHash: '0xnew', timestamp: 2 });
    const position = buildPosition({ trades: [older, newer] });

    expect(getPositionTransactions(position)).toStrictEqual([newer, older]);
    expect(position.trades).toStrictEqual([older, newer]);
  });
});

describe('getPositionTransactionDays', () => {
  // Local noon keeps each fill on its intended calendar day in any timezone.
  const localNoon = (day: number, hour = 12) =>
    new Date(2026, 10, day, hour, 0, 0).getTime();

  it('groups fills under their calendar day, newest day first', () => {
    const nov28Evening = buildTrade({
      transactionHash: '0xnov28-pm',
      timestamp: localNoon(28, 20),
    });
    const nov28Morning = buildTrade({
      transactionHash: '0xnov28-am',
      timestamp: localNoon(28, 8),
    });
    const nov27 = buildTrade({
      transactionHash: '0xnov27',
      timestamp: localNoon(27),
    });
    const position = buildPosition({
      trades: [nov27, nov28Morning, nov28Evening],
    });

    const days = getPositionTransactionDays(position);

    expect(days.map((day) => day.trades)).toStrictEqual([
      [nov28Evening, nov28Morning],
      [nov27],
    ]);
    expect(days.map((day) => day.dayKey)).toStrictEqual([
      getTradeDayKey(nov28Evening.timestamp),
      getTradeDayKey(nov27.timestamp),
    ]);
    expect(days[0].dayLabel).toBe(formatTradeDayLabel(nov28Evening.timestamp));
  });

  it('returns no days for a position without fills', () => {
    expect(getPositionTransactionDays(undefined)).toStrictEqual([]);
    expect(getPositionTransactionDays(buildPosition({ trades: [] }))).toEqual(
      [],
    );
  });
});
