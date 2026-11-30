import { act, renderHook } from '@testing-library/react-native';
import { useIsFocused } from '@react-navigation/native';
import { QueryClient } from '@tanstack/react-query';
import cryptoUpDownPriceTbdFeed from '../../contracts/v1/fixtures/crypto-up-down-live-feed-price-tbd.json';
import { parsePredictFeed } from '../../contracts/v1/marketData';
import type { PredictTimestamp } from '../../types';
import {
  PRICE_TO_BEAT_WAIT_MS,
  usePriceToBeatRefresh,
} from './usePriceToBeatRefresh';
import { WINDOW_ROLLOVER_RETRY_MS } from './useWindowRollover';

// No garbage-collection timer: it would keep Jest open after the tests.
const mockQueryClient = new QueryClient({
  defaultOptions: { queries: { gcTime: Infinity } },
});
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQueryClient: () => mockQueryClient,
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: jest.fn(),
}));

const [TBD_EVENT] = parsePredictFeed(cryptoUpDownPriceTbdFeed).events;
const { venueId: VENUE, id: EVENT } = TBD_EVENT;
const OPENS_AT = TBD_EVENT.startsAt as PredictTimestamp;
const OPENS_AT_MS = Date.parse(OPENS_AT);

const seedFeed = () =>
  mockQueryClient.setQueryData(
    ['PredictMarketDataService:getFeed', VENUE, 'live', { limit: 4 }],
    { pages: [{ events: [TBD_EVENT] }] },
  );

const renderRefresh = (enabled = true) =>
  renderHook(
    ({ isWaiting }) =>
      usePriceToBeatRefresh(VENUE, EVENT, {
        opensAt: OPENS_AT,
        enabled: isWaiting,
      }),
    { initialProps: { isWaiting: enabled } },
  );

/** Lets each read settle: a read in flight is not repeated. */
const advance = async (ms: number) => {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
};

describe('usePriceToBeatRefresh', () => {
  let invalidate: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    // The hand-over: the window opened a few seconds ago, no price to beat.
    jest.setSystemTime(OPENS_AT_MS + 5_000);
    jest.mocked(useIsFocused).mockReturnValue(true);
    mockQueryClient.clear();
    seedFeed();
    invalidate = jest
      .spyOn(mockQueryClient, 'invalidateQueries')
      .mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('reads the Feed again every retry period while the price to beat is not set', async () => {
    renderRefresh();
    expect(invalidate).not.toHaveBeenCalled();

    await advance(WINDOW_ROLLOVER_RETRY_MS * 3);

    expect(invalidate).toHaveBeenCalledTimes(3);
    expect(invalidate.mock.calls[0][1]).toEqual({ cancelRefetch: false });
  });

  it('stops reading once the price to beat arrives', async () => {
    const { rerender } = renderRefresh();
    await advance(WINDOW_ROLLOVER_RETRY_MS * 2);
    expect(invalidate).toHaveBeenCalledTimes(2);

    rerender({ isWaiting: false });
    await advance(WINDOW_ROLLOVER_RETRY_MS * 5);

    expect(invalidate).toHaveBeenCalledTimes(2);
  });

  it('stops reading two minutes after the open', async () => {
    jest.setSystemTime(OPENS_AT_MS);
    renderRefresh();

    await advance(PRICE_TO_BEAT_WAIT_MS * 2);

    expect(invalidate).toHaveBeenCalledTimes(
      PRICE_TO_BEAT_WAIT_MS / WINDOW_ROLLOVER_RETRY_MS,
    );
  });

  it('reads nothing for a window that opened more than two minutes ago', async () => {
    jest.setSystemTime(OPENS_AT_MS + PRICE_TO_BEAT_WAIT_MS);
    renderRefresh();

    await advance(WINDOW_ROLLOVER_RETRY_MS * 5);

    expect(invalidate).not.toHaveBeenCalled();
  });

  it('waits for the open before the first read', async () => {
    jest.setSystemTime(OPENS_AT_MS - 60_000);
    renderRefresh();

    await advance(60_000);
    expect(invalidate).not.toHaveBeenCalled();

    await advance(WINDOW_ROLLOVER_RETRY_MS);
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it('stops reading when the card unmounts', async () => {
    const { unmount } = renderRefresh();
    await advance(WINDOW_ROLLOVER_RETRY_MS);
    expect(invalidate).toHaveBeenCalledTimes(1);

    unmount();
    await advance(WINDOW_ROLLOVER_RETRY_MS * 5);

    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it('reads nothing while the screen is not focused', async () => {
    jest.mocked(useIsFocused).mockReturnValue(false);
    renderRefresh();

    await advance(WINDOW_ROLLOVER_RETRY_MS * 5);

    expect(invalidate).not.toHaveBeenCalled();
  });

  it('reads nothing while disabled', async () => {
    renderRefresh(false);

    await advance(WINDOW_ROLLOVER_RETRY_MS * 5);

    expect(invalidate).not.toHaveBeenCalled();
  });
});
