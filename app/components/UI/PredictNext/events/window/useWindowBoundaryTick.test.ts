import { act, renderHook } from '@testing-library/react-native';
import cryptoUpDownLiveFeed from '../../contracts/v1/fixtures/crypto-up-down-live-feed.json';
import { parsePredictFeed } from '../../contracts/v1/marketData';
import type {
  PredictEntityId,
  PredictEvent,
  PredictTimestamp,
} from '../../types';
import { useWindowBoundaryTick } from './useWindowBoundaryTick';

const [TEMPLATE] = parsePredictFeed(cryptoUpDownLiveFeed).events;
const MINUTE = 60_000;
const BASE = Date.parse('2026-11-30T12:00:00.000Z');
const iso = (ms: number) => new Date(ms).toISOString() as PredictTimestamp;

const windowEvent = (opensAt: number): PredictEvent => ({
  ...TEMPLATE,
  id: 'btc-next' as PredictEntityId,
  startsAt: iso(opensAt),
  closesAt: iso(opensAt + 15 * MINUTE),
  window: {
    ...(TEMPLATE.window as NonNullable<PredictEvent['window']>),
    next: undefined,
  },
});

describe('useWindowBoundaryTick', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(BASE);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('changes nothing before the next boundary, then ticks once it passes', () => {
    const events = [windowEvent(BASE + 3 * MINUTE)];
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useWindowBoundaryTick(events);
    });
    const firstTick = result.current;
    const firstRenders = renders;

    // Two capped one-minute timers fire before the window opens.
    act(() => {
      jest.advanceTimersByTime(3 * MINUTE - 1_000);
    });
    expect(result.current).toBe(firstTick);
    expect(renders).toBe(firstRenders);

    act(() => {
      jest.advanceTimersByTime(2_000);
    });
    expect(result.current).toBeGreaterThanOrEqual(BASE + 3 * MINUTE);
  });
});
