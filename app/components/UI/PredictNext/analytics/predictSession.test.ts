import { AppState, type AppStateStatus } from 'react-native';
import {
  getPredictSessionId,
  hasViewedPredictEvent,
  markPredictEventViewed,
  markPredictSessionView,
  PREDICT_SESSION_BACKGROUND_TIMEOUT_MS,
  resetPredictSessionForTesting,
} from './predictSession';

describe('getPredictSessionId', () => {
  let changeAppState: (status: AppStateStatus) => void;

  beforeAll(() => {
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_type, listener) => {
        changeAppState = listener;
        return { remove: jest.fn() };
      });
    // The first call subscribes to app state changes.
    getPredictSessionId();
  });

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-12-07T12:00:00Z') });
    resetPredictSessionForTesting();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  afterAll(() => {
    jest.restoreAllMocks();
  });

  const advance = (ms: number) => jest.setSystemTime(Date.now() + ms);

  it('keeps one ID for every event of a visit', () => {
    const first = getPredictSessionId();

    expect(first).toEqual(expect.any(String));
    expect(getPredictSessionId()).toBe(first);
  });

  it('keeps the visit through a short trip to the background', () => {
    const first = getPredictSessionId();

    changeAppState('background');
    advance(PREDICT_SESSION_BACKGROUND_TIMEOUT_MS - 1);
    changeAppState('active');

    expect(getPredictSessionId()).toBe(first);
  });

  it('starts a new visit after 30 minutes in the background', () => {
    const first = getPredictSessionId();

    changeAppState('background');
    advance(PREDICT_SESSION_BACKGROUND_TIMEOUT_MS);
    changeAppState('active');

    expect(getPredictSessionId()).not.toBe(first);
  });

  it('starts a new visit for an event sent after 30 minutes in the background', () => {
    const first = getPredictSessionId();

    changeAppState('background');
    advance(PREDICT_SESSION_BACKGROUND_TIMEOUT_MS);
    const second = getPredictSessionId();

    expect(second).not.toBe(first);
    expect(getPredictSessionId()).toBe(second);
  });

  it('does not count time in the foreground', () => {
    const first = getPredictSessionId();

    advance(PREDICT_SESSION_BACKGROUND_TIMEOUT_MS * 2);

    expect(getPredictSessionId()).toBe(first);
  });

  it('reports only the first screen view of a visit as its start', () => {
    getPredictSessionId();

    expect(markPredictSessionView()).toBe(true);
    expect(markPredictSessionView()).toBe(false);
  });

  it('reports the first screen view of a new visit as its start', () => {
    markPredictSessionView();

    changeAppState('background');
    advance(PREDICT_SESSION_BACKGROUND_TIMEOUT_MS);
    changeAppState('active');

    expect(markPredictSessionView()).toBe(true);
  });

  describe('viewed Events', () => {
    it('remembers an Event screen for the rest of the visit, per Venue', () => {
      markPredictEventViewed('kalshi', 'event-1');

      expect(hasViewedPredictEvent('kalshi', 'event-1')).toBe(true);
      expect(hasViewedPredictEvent('polymarket', 'event-1')).toBe(false);
      expect(hasViewedPredictEvent('kalshi', 'event-2')).toBe(false);
      expect(hasViewedPredictEvent('kalshi', undefined)).toBe(false);
    });

    it('resets with a new visit even after other visit state was read', () => {
      markPredictEventViewed('kalshi', 'event-1');
      const firstVisit = getPredictSessionId();

      resetPredictSessionForTesting();
      const secondVisit = getPredictSessionId();

      expect(secondVisit).not.toBe(firstVisit);
      expect(hasViewedPredictEvent('kalshi', 'event-1')).toBe(false);
    });

    it('forgets them when the visit ends', () => {
      markPredictEventViewed('kalshi', 'event-1');

      resetPredictSessionForTesting();

      expect(hasViewedPredictEvent('kalshi', 'event-1')).toBe(false);
    });
  });
});
