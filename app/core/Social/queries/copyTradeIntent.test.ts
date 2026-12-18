import { createDeferredPromise } from '@metamask/utils';
import { act, waitFor } from '@testing-library/react-native';
import Logger from '#app/util/Logger';
import type { CopyTradeIntent } from '../domain/copyTradeIntent';
import {
  clearSocialTestSession,
  createCopyTradeIntentResponse,
  getSocialScope,
  SocialApiError,
  setupSocialTestSession,
  spyOnCopyTradeIntent,
} from '../testUtils';
import { postCopyTradeIntent } from './copyTradeIntent';

jest.mock('#app/store/persistConfig', () => ({
  ControllerStorage: { removeItem: jest.fn().mockResolvedValue(undefined) },
}));
jest.mock('#app/util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn() },
}));

const { origin, copierAccount, execution } = createCopyTradeIntentResponse();
const buildIntent = (): CopyTradeIntent => ({
  origin: { commentId: origin.id, asset: 'BTC', authorId: 'author' },
  caip10: copierAccount.caip10,
  execution,
});

describe('postCopyTradeIntent', () => {
  let mockCreateIntent: ReturnType<typeof spyOnCopyTradeIntent>;

  beforeEach(async () => {
    mockCreateIntent = spyOnCopyTradeIntent();
    await setupSocialTestSession();
    jest.mocked(Logger.error).mockReset();
  });

  afterEach(() => {
    mockCreateIntent.mockRestore();
    clearSocialTestSession();
  });

  it('dispatches only the comment, copier and execution without waiting', () => {
    const response = createCopyTradeIntentResponse();
    const pending = createDeferredPromise<typeof response>();
    mockCreateIntent.mockReturnValue(pending.promise);

    const result = postCopyTradeIntent(buildIntent);
    pending.resolve(response);

    expect(result).toBeUndefined();
    expect(mockCreateIntent).toHaveBeenCalledWith(getSocialScope(), {
      origin,
      copierAccount: { caip10: copierAccount.caip10 },
      execution,
    });
  });

  it('skips an ineligible trade', () => {
    postCopyTradeIntent(() => undefined);

    expect(mockCreateIntent).not.toHaveBeenCalled();
  });

  it('reports a rejected command once without exposing private details', async () => {
    mockCreateIntent.mockRejectedValue(
      Object.assign(new Error('private detail'), { httpStatus: 503 }),
    );

    postCopyTradeIntent(buildIntent);

    await waitFor(() => expect(Logger.error).toHaveBeenCalledTimes(1));
    expect(Logger.error).toHaveBeenCalledWith(
      new Error('Social operation failed'),
      {
        tags: {
          feature: 'social',
          operation: 'create_copy_trade_intent',
          kind: 'http',
          httpStatus: 503,
        },
      },
    );
    expect(mockCreateIntent).toHaveBeenCalledTimes(1);
  });

  it('ignores a cancelled intent when the viewer retires', async () => {
    mockCreateIntent.mockRejectedValue(
      new SocialApiError('cancellation', true),
    );

    await act(async () => postCopyTradeIntent(buildIntent));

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

  it('keeps synchronous dispatch failures out of the trade flow', () => {
    mockCreateIntent.mockImplementation(() => {
      throw new Error('Dispatch failed');
    });

    expect(() => postCopyTradeIntent(buildIntent)).not.toThrow();
    expect(mockCreateIntent).toHaveBeenCalledTimes(1);
  });

  it('keeps reporting failures out of the trade flow', () => {
    jest.mocked(Logger.error).mockImplementation(() => {
      throw new Error('Reporting failed');
    });
    const build = (): never => {
      throw new Error('Builder failed');
    };

    expect(() => postCopyTradeIntent(build)).not.toThrow();
    expect(Logger.error).toHaveBeenCalledTimes(1);
  });
});
