import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { TraceName, TraceOperation } from '../../../../util/trace';
import {
  useMoneyHomePerformance,
  type MoneyHomeSegment,
} from './useMoneyHomePerformance';

jest.mock('../../../../util/trace', () => ({
  trace: jest.fn(),
  endTrace: jest.fn(),
  getPerformanceTimestamp: jest.fn(),
  TraceName: {
    MoneyHomeTimeToContent: 'Money Home Time To Content',
    MoneyHomeBalanceTimeToContent: 'Money Home Balance Time To Content',
    MoneyHomeActivityTimeToContent: 'Money Home Activity Time To Content',
    MoneyHomeEarningsTimeToContent: 'Money Home Earnings Time To Content',
    MoneyHomeApyTimeToContent: 'Money Home APY Time To Content',
  },
  TraceOperation: {
    MoneyHomePerformance: 'money.home.performance',
    HomepageMoneyRowPerformance: 'homepage.money_row.performance',
  },
}));

const {
  trace: mockTrace,
  endTrace: mockEndTrace,
  getPerformanceTimestamp: mockGetPerformanceTimestamp,
} = jest.requireMock('../../../../util/trace');

const BALANCE = TraceName.MoneyHomeBalanceTimeToContent;
const ACTIVITY = TraceName.MoneyHomeActivityTimeToContent;
const EARNINGS = TraceName.MoneyHomeEarningsTimeToContent;

const segments = (
  balanceReady: boolean,
  activityReady: boolean,
  overrides: Partial<
    Record<'balance' | 'activity', Partial<MoneyHomeSegment>>
  > = {},
): MoneyHomeSegment[] => [
  {
    name: BALANCE,
    ready: balanceReady,
    contentState: 'filled',
    ...overrides.balance,
  },
  {
    name: ACTIVITY,
    ready: activityReady,
    contentState: 'filled',
    ...overrides.activity,
  },
];

describe('useMoneyHomePerformance', () => {
  let appState: AppStateStatus;
  let appStateListener: (state: AppStateStatus) => void;

  const setAppState = (nextState: AppStateStatus) => {
    appState = nextState;
    act(() => {
      appStateListener(nextState);
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetPerformanceTimestamp.mockReturnValue(1_786_370_400_000);
    appState = 'active';
    Object.defineProperty(AppState, 'currentState', {
      configurable: true,
      get: () => appState,
    });
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_event, listener) => {
        appStateListener = listener;
        return { remove: jest.fn() };
      });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('starts one span per segment on mount, none ended yet', () => {
    renderHook(() =>
      useMoneyHomePerformance({ segments: segments(false, false) }),
    );

    expect(mockTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: BALANCE,
        op: TraceOperation.MoneyHomePerformance,
      }),
    );
    expect(mockTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: ACTIVITY,
        op: TraceOperation.MoneyHomePerformance,
      }),
    );
    expect(mockTrace.mock.calls[0][0]).not.toHaveProperty('startTime');
    expect(mockTrace.mock.calls[1][0]).not.toHaveProperty('startTime');
    expect(mockEndTrace).not.toHaveBeenCalled();
  });

  it('does not start a disabled optional segment', () => {
    renderHook(() =>
      useMoneyHomePerformance({
        segments: [
          {
            name: EARNINGS,
            enabled: false,
            ready: false,
            contentState: 'empty',
          },
        ],
      }),
    );

    expect(mockTrace).not.toHaveBeenCalled();
    expect(mockEndTrace).not.toHaveBeenCalled();
  });

  it('does not backdate an optional segment enabled on mount', () => {
    renderHook(() =>
      useMoneyHomePerformance({
        segments: [
          {
            name: EARNINGS,
            enabled: true,
            backdateToMount: true,
            ready: false,
            contentState: 'empty',
          },
        ],
      }),
    );

    expect(mockTrace).toHaveBeenCalledTimes(1);
    expect(mockTrace.mock.calls[0][0]).not.toHaveProperty('startTime');
  });

  it('backdates a segment that becomes enabled after mount', () => {
    const mountTime = 1_786_370_400_000;
    mockGetPerformanceTimestamp.mockReturnValue(mountTime);
    const { rerender } = renderHook(
      ({ enabled, ready }) =>
        useMoneyHomePerformance({
          segments: [
            {
              name: EARNINGS,
              enabled,
              backdateToMount: true,
              ready,
              contentState: 'filled',
            },
          ],
        }),
      { initialProps: { enabled: false, ready: false } },
    );

    expect(mockTrace).not.toHaveBeenCalled();

    rerender({ enabled: true, ready: true });

    expect(mockTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: EARNINGS,
        op: TraceOperation.MoneyHomePerformance,
        startTime: mountTime,
      }),
    );
    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: EARNINGS,
        data: expect.objectContaining({
          success: true,
          content_state: 'filled',
        }),
      }),
    );
  });

  it('keeps a started segment reporting when it becomes disabled', () => {
    const { rerender, unmount } = renderHook(
      ({ enabled, ready }) =>
        useMoneyHomePerformance({
          segments: [
            {
              name: EARNINGS,
              enabled,
              ready,
              contentState: 'empty',
            },
          ],
        }),
      { initialProps: { enabled: true, ready: false } },
    );

    rerender({ enabled: false, ready: false });
    expect(mockEndTrace).not.toHaveBeenCalled();

    rerender({ enabled: false, ready: true });
    expect(mockEndTrace).toHaveBeenCalledTimes(1);
    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: EARNINGS,
        data: expect.objectContaining({ success: true }),
      }),
    );

    mockEndTrace.mockClear();
    unmount();
    expect(mockEndTrace).not.toHaveBeenCalled();
  });

  it('merges segment data into the ended span', () => {
    renderHook(() =>
      useMoneyHomePerformance({
        segments: segments(true, true, {
          balance: { data: { button_count: 3, details_present: false } },
        }),
      }),
    );

    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: BALANCE,
        data: expect.objectContaining({
          button_count: 3,
          details_present: false,
          success: true,
        }),
      }),
    );
  });

  it('uses the caller op and reports an error content state', () => {
    renderHook(() =>
      useMoneyHomePerformance({
        op: TraceOperation.HomepageMoneyRowPerformance,
        segments: [
          {
            name: BALANCE,
            ready: true,
            contentState: 'error',
          },
        ],
      }),
    );

    expect(mockTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: BALANCE,
        op: TraceOperation.HomepageMoneyRowPerformance,
      }),
    );
    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: BALANCE,
        data: expect.objectContaining({ content_state: 'error' }),
      }),
    );
  });

  it('ends each segment independently as its ready flag flips', () => {
    const { rerender } = renderHook(
      ({ b, a }) => useMoneyHomePerformance({ segments: segments(b, a) }),
      { initialProps: { b: false, a: false } },
    );

    // Balance resolves first.
    rerender({ b: true, a: false });
    expect(mockEndTrace).toHaveBeenCalledTimes(1);
    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: BALANCE,
        data: expect.objectContaining({
          success: true,
          content_state: 'filled',
        }),
      }),
    );

    // Activity resolves later — only the activity span ends now.
    rerender({ b: true, a: true });
    expect(mockEndTrace).toHaveBeenCalledTimes(2);
    expect(mockEndTrace).toHaveBeenLastCalledWith(
      expect.objectContaining({
        name: ACTIVITY,
        data: expect.objectContaining({ success: true }),
      }),
    );
  });

  it('reports each segment’s own content_state at its end time', () => {
    renderHook(() =>
      useMoneyHomePerformance({
        segments: segments(true, true, {
          balance: { contentState: 'empty' },
        }),
      }),
    );

    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: BALANCE,
        data: expect.objectContaining({ content_state: 'empty' }),
      }),
    );
    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: ACTIVITY,
        data: expect.objectContaining({ content_state: 'filled' }),
      }),
    );
  });

  it('ends a segment as a failure when it fails before becoming ready', () => {
    const { rerender } = renderHook(
      ({ ready, failed }) =>
        useMoneyHomePerformance({
          segments: segments(false, ready, { activity: { failed } }),
        }),
      { initialProps: { ready: false, failed: true } },
    );

    expect(mockEndTrace).toHaveBeenCalledTimes(1);
    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: ACTIVITY,
        data: expect.objectContaining({ success: false, reason: 'error' }),
      }),
    );

    // A later ready flip must not re-end (or relabel) the failed span.
    rerender({ ready: true, failed: false });
    expect(mockEndTrace).toHaveBeenCalledTimes(1);
  });

  it('marks failure even when ready flips true in the same render', () => {
    // An error can flip the "settling" state off, making the segment look
    // ready — failure must win so the error is not recorded as a fast render.
    renderHook(() =>
      useMoneyHomePerformance({
        segments: segments(true, true, { activity: { failed: true } }),
      }),
    );

    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: ACTIVITY,
        data: expect.objectContaining({ success: false, reason: 'error' }),
      }),
    );
  });

  it('does not relabel a successfully-ended segment when a later error arrives', () => {
    const { rerender } = renderHook(
      ({ failed }) =>
        useMoneyHomePerformance({
          segments: segments(true, true, { activity: { failed } }),
        }),
      { initialProps: { failed: false } },
    );

    expect(mockEndTrace).toHaveBeenCalledTimes(2);
    mockEndTrace.mockClear();

    rerender({ failed: true });
    expect(mockEndTrace).not.toHaveBeenCalled();
  });

  it('ends each segment only once across re-renders', () => {
    const { rerender } = renderHook(
      ({ b, a }) => useMoneyHomePerformance({ segments: segments(b, a) }),
      { initialProps: { b: true, a: true } },
    );

    rerender({ b: true, a: true });
    rerender({ b: true, a: true });

    expect(mockEndTrace).toHaveBeenCalledTimes(2);
  });

  it('ends in-flight segments as failures on unmount', () => {
    const { unmount } = renderHook(() =>
      useMoneyHomePerformance({ segments: segments(true, false) }),
    );

    // Balance ended successfully on mount-render; activity is still in flight.
    mockEndTrace.mockClear();
    unmount();

    expect(mockEndTrace).toHaveBeenCalledTimes(1);
    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: ACTIVITY,
        data: expect.objectContaining({ success: false, reason: 'unmounted' }),
      }),
    );
  });

  it('ends only in-flight segments when the app goes to the background', () => {
    renderHook(() =>
      useMoneyHomePerformance({ segments: segments(true, false) }),
    );

    mockEndTrace.mockClear();
    setAppState('background');

    expect(mockEndTrace).toHaveBeenCalledTimes(1);
    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: ACTIVITY,
        data: { success: false, reason: 'app_backgrounded' },
      }),
    );
  });

  it('restarts a cancelled segment on foreground without re-measuring a completed one', () => {
    renderHook(() =>
      useMoneyHomePerformance({ segments: segments(true, false) }),
    );

    setAppState('background');
    mockTrace.mockClear();
    mockEndTrace.mockClear();
    setAppState('active');

    expect(mockTrace).toHaveBeenCalledTimes(1);
    expect(mockTrace).toHaveBeenCalledWith(
      expect.objectContaining({ name: ACTIVITY }),
    );
    expect(mockEndTrace).not.toHaveBeenCalled();
  });

  it('ends the restarted segment when it becomes ready', () => {
    const { rerender } = renderHook(
      ({ b, a }) => useMoneyHomePerformance({ segments: segments(b, a) }),
      { initialProps: { b: true, a: false } },
    );

    setAppState('background');
    setAppState('active');
    mockEndTrace.mockClear();

    rerender({ b: true, a: true });

    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: ACTIVITY,
        data: expect.objectContaining({ success: true }),
      }),
    );
  });

  it('does not restart a segment that settled while backgrounded', () => {
    const { rerender } = renderHook(
      ({ b, a }) => useMoneyHomePerformance({ segments: segments(b, a) }),
      { initialProps: { b: true, a: false } },
    );

    setAppState('background');
    rerender({ b: true, a: true });
    mockTrace.mockClear();
    setAppState('active');

    expect(mockTrace).not.toHaveBeenCalled();
  });

  it('starts no spans while backgrounded and picks up a newly enabled segment on resume', () => {
    const { rerender } = renderHook(
      ({ enabled }) =>
        useMoneyHomePerformance({
          segments: [
            { name: BALANCE, ready: true, contentState: 'filled' },
            { name: EARNINGS, enabled, ready: false, contentState: 'empty' },
          ],
        }),
      { initialProps: { enabled: false } },
    );

    setAppState('background');
    mockTrace.mockClear();

    rerender({ enabled: true });
    expect(mockTrace).not.toHaveBeenCalled();

    setAppState('active');
    expect(mockTrace).toHaveBeenCalledTimes(1);
    expect(mockTrace).toHaveBeenCalledWith(
      expect.objectContaining({ name: EARNINGS }),
    );
  });

  it('does not end a cancelled segment again on a second background', () => {
    renderHook(() =>
      useMoneyHomePerformance({ segments: segments(true, false) }),
    );

    setAppState('background');
    mockEndTrace.mockClear();
    setAppState('background');

    expect(mockEndTrace).not.toHaveBeenCalled();
  });

  it('does not relabel a cancelled segment when unmounting while backgrounded', () => {
    const { unmount } = renderHook(() =>
      useMoneyHomePerformance({ segments: segments(true, false) }),
    );

    setAppState('background');
    mockEndTrace.mockClear();
    unmount();

    expect(mockEndTrace).not.toHaveBeenCalled();
  });

  it('starts no spans when mounted while backgrounded', () => {
    appState = 'background';

    renderHook(() =>
      useMoneyHomePerformance({ segments: segments(false, false) }),
    );

    expect(mockTrace).not.toHaveBeenCalled();

    setAppState('active');

    expect(mockTrace).toHaveBeenCalledTimes(2);
  });

  it('backdates a late-enabled segment to the foreground time after a background cycle', () => {
    const mountTime = 1_786_370_400_000;
    const resumeTime = mountTime + 60_000;
    mockGetPerformanceTimestamp.mockReturnValue(mountTime);

    const { rerender } = renderHook(
      ({ enabled, ready }) =>
        useMoneyHomePerformance({
          segments: [
            {
              name: EARNINGS,
              enabled,
              backdateToMount: true,
              ready,
              contentState: 'filled',
            },
          ],
        }),
      { initialProps: { enabled: false, ready: false } },
    );

    setAppState('background');
    mockGetPerformanceTimestamp.mockReturnValue(resumeTime);
    setAppState('active');
    rerender({ enabled: true, ready: false });

    expect(mockTrace).toHaveBeenCalledWith(
      expect.objectContaining({ name: EARNINGS, startTime: resumeTime }),
    );
  });
});
