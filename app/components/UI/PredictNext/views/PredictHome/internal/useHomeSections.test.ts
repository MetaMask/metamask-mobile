import { act, renderHook } from '@testing-library/react-native';
import { makePredictNextGameEvent } from '../../../../../../../tests/component-view/fixtures/predictNext';
import cryptoUpDownLiveFeed from '../../../contracts/v1/fixtures/crypto-up-down-live-feed.json';
import { parsePredictFeed } from '../../../contracts/v1/marketData';
import { CLOSED_WINDOW_GRACE_MS } from '../../../events/window/useWindowBoundaryTick';
import type {
  PredictEntityId,
  PredictEvent,
  PredictHomeSection,
  PredictTimestamp,
} from '../../../types';
import type { HomeFeedReadEvents } from './homeSections';
import { useHomeSections } from './useHomeSections';

const [TEMPLATE] = parsePredictFeed(cryptoUpDownLiveFeed).events;
const MINUTE = 60_000;
const WINDOW_MS = 15 * MINUTE;
const BASE = Date.parse('2026-11-30T12:00:00.000Z');
const iso = (ms: number) => new Date(ms).toISOString() as PredictTimestamp;

const windowEvent = (id: string, opensAt: number): PredictEvent => ({
  ...TEMPLATE,
  id: id as PredictEntityId,
  startsAt: iso(opensAt),
  closesAt: iso(opensAt + WINDOW_MS),
  window: {
    ...(TEMPLATE.window as NonNullable<PredictEvent['window']>),
    coin: 'BTC',
    next: undefined,
  },
});

const LIVE_NOW: PredictHomeSection[] = [
  {
    kind: 'trending',
    title: 'Live now',
    sources: ['crypto-up-down-live', 'live-games'],
    limit: 5,
  },
];

const read = (feedKey: string, events: PredictEvent[]): HomeFeedReadEvents => ({
  feedKey,
  events,
  isLoading: false,
  isError: false,
});

const liveGame = makePredictNextGameEvent('live-1', 'Away', 'Home', 'NBA', {
  status: 'in_progress',
});

/**
 * Renders Home's section choice over `reads`. Every rerender passes the same
 * `reads` object, as a refetch that returns the same payload does.
 */
const renderLiveNow = (reads: HomeFeedReadEvents[], isUpDownEnabled = true) => {
  const hook = renderHook(
    ({ current }: { current: HomeFeedReadEvents[] }) =>
      useHomeSections(LIVE_NOW, current, false, isUpDownEnabled),
    { initialProps: { current: reads } },
  );
  const liveNowIds = () => {
    const [section] = hook.result.current.sections;
    return section.kind === 'trending'
      ? section.events.map(({ id }) => id)
      : [];
  };
  const refetchSamePayload = () => hook.rerender({ current: reads });
  return { liveNowIds, refetchSamePayload };
};

describe('useHomeSections', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('drops the closed window when its successor opens, with no new Feed data', () => {
    jest.setSystemTime(BASE + 14 * MINUTE);
    const { liveNowIds, refetchSamePayload } = renderLiveNow([
      read('crypto-up-down-live', [
        windowEvent('btc-a', BASE),
        windowEvent('btc-b', BASE + WINDOW_MS),
      ]),
      read('live-games', [liveGame]),
    ]);

    expect(liveNowIds()).toEqual(['btc-a', 'btc-b', 'live-1']);

    act(() => {
      jest.advanceTimersByTime(MINUTE + 100);
    });
    refetchSamePayload();

    expect(liveNowIds()).toEqual(['btc-b', 'live-1']);
  });

  it('drops a lone closed window once its grace ends, with no new Feed data', () => {
    jest.setSystemTime(BASE + WINDOW_MS + 1_000);
    const { liveNowIds, refetchSamePayload } = renderLiveNow([
      read('crypto-up-down-live', [windowEvent('btc-a', BASE)]),
      read('live-games', [liveGame]),
    ]);

    expect(liveNowIds()).toEqual(['btc-a', 'live-1']);

    act(() => {
      jest.advanceTimersByTime(CLOSED_WINDOW_GRACE_MS);
    });
    refetchSamePayload();

    expect(liveNowIds()).toEqual(['live-1']);
  });

  it('sets no window timer and takes Games only while the flag is off', () => {
    jest.setSystemTime(BASE + 14 * MINUTE);
    const { liveNowIds } = renderLiveNow(
      [
        read('crypto-up-down-live', [windowEvent('btc-a', BASE)]),
        read('live-games', [liveGame]),
      ],
      false,
    );

    expect(liveNowIds()).toEqual(['live-1']);
    expect(jest.getTimerCount()).toBe(0);
  });
});
