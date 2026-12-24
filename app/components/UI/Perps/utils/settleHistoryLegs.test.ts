import Logger from '../../../../util/Logger';
import { settleHistoryLegs } from './settleHistoryLegs';

jest.mock('../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

describe('settleHistoryLegs', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns every leg when all succeed', async () => {
    const result = await settleHistoryLegs(
      { a: Promise.resolve([1]), b: Promise.resolve(['x']) },
      'ctx',
    );

    expect(result).toEqual({ a: [1], b: ['x'] });
    expect(Logger.error).not.toHaveBeenCalled();
  });

  it('keeps healthy legs, leaves the failed one undefined and reports it', async () => {
    const result = await settleHistoryLegs(
      { a: Promise.resolve([1]), b: Promise.reject(new Error('venue down')) },
      'ctx',
    );

    expect(result).toStrictEqual({ a: [1], b: undefined });
    expect(Logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'venue down' }),
      { message: 'ctx b failed' },
    );
  });

  it('throws the first failure when every leg fails', async () => {
    const first = new Error('first');

    await expect(
      settleHistoryLegs(
        { a: Promise.reject(first), b: Promise.reject(new Error('second')) },
        'ctx',
      ),
    ).rejects.toBe(first);
  });
});
