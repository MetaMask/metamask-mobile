import { renderHook } from '@testing-library/react-native';
import { QueryClient } from '@tanstack/react-query';
import cryptoUpDownLiveFeed from '../../../contracts/v1/fixtures/crypto-up-down-live-feed.json';
import { parsePredictFeed } from '../../../contracts/v1/marketData';
import { PredictErrorCode } from '../../../errors';
import { useUpDownEnabled } from '../../../events/window/useUpDownEnabled';
import type { PredictEntityId, PredictVenueId } from '../../../types';
import { useRefreshOnClosedMarket } from './useRefreshOnClosedMarket';

// No garbage-collection timer: it would keep Jest open after the tests.
const mockQueryClient = new QueryClient({
  defaultOptions: { queries: { gcTime: Infinity } },
});
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQueryClient: () => mockQueryClient,
}));
jest.mock('../../../events/window/useUpDownEnabled', () => ({
  useUpDownEnabled: jest.fn(),
}));

const KALSHI = 'kalshi' as PredictVenueId;
const [WINDOW_EVENT] = parsePredictFeed(cryptoUpDownLiveFeed).events;
const WINDOW_ID = WINDOW_EVENT.id;
const STANDARD_ID = 'standard-1' as PredictEntityId;
const NOT_TRADEABLE = PredictErrorCode.MARKET_NOT_TRADEABLE;

const seedFeed = () =>
  mockQueryClient.setQueryData(
    ['PredictMarketDataService:getFeed', KALSHI, 'live', { limit: 4 }],
    {
      pages: [
        {
          events: [
            WINDOW_EVENT,
            { ...WINDOW_EVENT, id: STANDARD_ID, window: undefined },
          ],
        },
      ],
    },
  );

describe('useRefreshOnClosedMarket', () => {
  let invalidate: jest.SpyInstance;

  beforeEach(() => {
    mockQueryClient.clear();
    seedFeed();
    jest.mocked(useUpDownEnabled).mockReturnValue(true);
    invalidate = jest
      .spyOn(mockQueryClient, 'invalidateQueries')
      .mockResolvedValue(undefined);
  });

  afterEach(() => {
    invalidate.mockRestore();
  });

  const render = (
    eventId: PredictEntityId | undefined,
    code: PredictErrorCode | undefined,
  ) =>
    renderHook(
      ({ id, refused }) => useRefreshOnClosedMarket(KALSHI, id, refused),
      { initialProps: { id: eventId, refused: code } },
    );

  it('reads the Feeds once when a window is refused as not tradeable', () => {
    render(WINDOW_ID, NOT_TRADEABLE);

    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it('reads once per Event, however many quotes are refused after amount edits', () => {
    const { rerender } = render(WINDOW_ID, NOT_TRADEABLE);

    // Each edit clears the error, then the next quote is refused again.
    rerender({ id: WINDOW_ID, refused: undefined });
    rerender({ id: WINDOW_ID, refused: NOT_TRADEABLE });
    rerender({ id: WINDOW_ID, refused: undefined });
    rerender({ id: WINDOW_ID, refused: NOT_TRADEABLE });

    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it('reads nothing for another error code', () => {
    render(WINDOW_ID, PredictErrorCode.QUOTE_UNAVAILABLE);

    expect(invalidate).not.toHaveBeenCalled();
  });

  it('reads nothing for a standard Market', () => {
    render(STANDARD_ID, NOT_TRADEABLE);

    expect(invalidate).not.toHaveBeenCalled();
  });

  it('reads nothing while the Up/Down flag is off', () => {
    jest.mocked(useUpDownEnabled).mockReturnValue(false);

    render(WINDOW_ID, NOT_TRADEABLE);

    expect(invalidate).not.toHaveBeenCalled();
  });
});
