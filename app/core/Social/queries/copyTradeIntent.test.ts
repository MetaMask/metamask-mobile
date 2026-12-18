import { createCopyTradeIntent } from './sharing';
import { createCopyTradeIntentResponse } from '../testUtils';
import Logger from '#app/util/Logger';
import { buildCopyTradeIntentOptions } from '../domain/copyTradeIntent';
import type { CreateCopyTradeIntentOptions } from '../client/types';
import { postCopyTradeIntent } from './copyTradeIntent';

jest.mock('./sharing', () => ({ createCopyTradeIntent: jest.fn() }));
jest.mock('#app/util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

const mockCreateIntent = jest.mocked(createCopyTradeIntent);
const { origin, copierAccount, execution } = createCopyTradeIntentResponse();
const buildIntent = (): CreateCopyTradeIntentOptions =>
  buildCopyTradeIntentOptions(
    { commentId: origin.id, asset: 'BTC', authorId: 'author' },
    copierAccount.caip10,
    execution,
  );

describe('postCopyTradeIntent', () => {
  beforeEach(() => {
    mockCreateIntent.mockReset();
    jest.mocked(Logger.error).mockReset();
  });

  it('dispatches only the comment, copier and execution without waiting', () => {
    mockCreateIntent.mockReturnValue(new Promise(() => undefined));

    const result = postCopyTradeIntent(buildIntent);

    expect(result).toBeUndefined();
    expect(mockCreateIntent).toHaveBeenCalledWith({
      origin,
      copierAccount: { caip10: copierAccount.caip10 },
      execution,
    });
  });

  it('skips an ineligible trade', () => {
    postCopyTradeIntent(() => undefined);

    expect(mockCreateIntent).not.toHaveBeenCalled();
  });

  it('isolates a rejected request without reporting the HTTP attempt twice', async () => {
    mockCreateIntent.mockRejectedValue(
      Object.assign(new Error('private detail'), {
        socialAttempt: true,
        httpStatus: 503,
      }),
    );

    postCopyTradeIntent(buildIntent);
    await Promise.resolve();

    expect(mockCreateIntent).toHaveBeenCalledTimes(1);
    expect(Logger.error).not.toHaveBeenCalled();
  });

  it('reports a builder failure without exposing its input', () => {
    const build = (): never => {
      throw new Error(copierAccount.caip10);
    };

    postCopyTradeIntent(build);

    expect(mockCreateIntent).not.toHaveBeenCalled();
    expect(Logger.error).toHaveBeenCalledTimes(1);
    expect(Logger.error).toHaveBeenCalledWith(
      new Error('Social operation failed'),
      {
        tags: {
          feature: 'social',
          operation: 'create_copy_trade_intent',
          kind: 'unknown',
        },
      },
    );
  });

  it('keeps synchronous dispatch and reporting failures out of the trade flow', () => {
    mockCreateIntent.mockImplementation(() => {
      throw new Error('Dispatch failed');
    });
    jest.mocked(Logger.error).mockImplementation(() => {
      throw new Error('Reporting failed');
    });

    expect(() => postCopyTradeIntent(buildIntent)).not.toThrow();
  });
});
