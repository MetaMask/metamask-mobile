import DevLogger from '../../../../../core/SDKConnect/utils/DevLogger';
import {
  endTrace,
  getPerformanceTimestamp,
  setTraceMeasurement,
  trace,
  TraceName,
  TraceOperation,
} from '../../../../../util/trace';
import {
  cancelVbaInteraction,
  completeVbaInteraction,
  recordVbaTapFeedback,
  resetVbaInteractionPerformanceForTests,
  startVbaInteraction,
  VBA_INTERACTION_LOG_MARKER,
  VBA_INTERACTION_TIMEOUT_MS,
  VBA_STALL_SAMPLE_INTERVAL_MS,
} from './vbaInteractionPerformance';

jest.mock('../../../../../core/SDKConnect/utils/DevLogger', () => ({
  __esModule: true,
  default: {
    log: jest.fn(),
  },
}));

jest.mock('../../../../../util/trace', () => ({
  trace: jest.fn(),
  endTrace: jest.fn(),
  setTraceMeasurement: jest.fn(),
  getPerformanceTimestamp: jest.fn(() => 1000),
  TraceName: { VbaScreenLoad: 'VBA Screen Load' },
  TraceOperation: { VbaOperation: 'vba.operation' },
}));

jest.mock('./vbaCufLifecycle', () => ({
  getVbaCufLifecycleContext: jest.fn(() => 'warm'),
}));

const mockTrace = jest.mocked(trace);
const mockEndTrace = jest.mocked(endTrace);
const mockSetTraceMeasurement = jest.mocked(setTraceMeasurement);
const mockGetPerformanceTimestamp = jest.mocked(getPerformanceTimestamp);
const mockDevLoggerLog = jest.mocked(DevLogger.log);

const startInteractionAt = (timestamp: number): string =>
  startVbaInteraction({
    surface: 'money_home_card',
    action: 'open_vba',
    targetScreen: 'account_details',
    timestamp,
  });

describe('vbaInteractionPerformance', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockGetPerformanceTimestamp.mockReturnValue(1000);
    resetVbaInteractionPerformanceForTests();
  });

  afterEach(() => {
    resetVbaInteractionPerformanceForTests();
    jest.useRealTimers();
  });

  it('starts a trace with interaction tags at the tap timestamp', () => {
    const id = startInteractionAt(1000);

    expect(mockTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: TraceName.VbaScreenLoad,
        op: TraceOperation.VbaOperation,
        id,
        startTime: 1000,
        tags: expect.objectContaining({
          metric_type: 'interaction',
          surface: 'money_home_card',
          action: 'open_vba',
          target_screen: 'account_details',
        }),
      }),
    );
  });

  it('returns tap-to-feedback latency relative to the start timestamp', () => {
    const id = startInteractionAt(1000);

    expect(recordVbaTapFeedback(id, 1012)).toBe(12);
  });

  it('preserves the first feedback latency when feedback is recorded again', () => {
    const id = startInteractionAt(1000);
    recordVbaTapFeedback(id, 1012);

    expect(recordVbaTapFeedback(id, 1050)).toBe(12);
  });

  it('records the tap-to-feedback measurement on the trace', () => {
    const id = startInteractionAt(1000);

    recordVbaTapFeedback(id, 1012);

    expect(mockSetTraceMeasurement).toHaveBeenCalledWith(
      { name: TraceName.VbaScreenLoad, id },
      'vba.tap_to_feedback_ms',
      12,
      'millisecond',
    );
  });

  it('returns the completed interaction metrics with TTNSI', () => {
    const id = startInteractionAt(1000);
    recordVbaTapFeedback(id, 1012);

    const result = completeVbaInteraction(id, { timestamp: 1180 });

    expect(result).toEqual({
      interactionId: id,
      surface: 'money_home_card',
      action: 'open_vba',
      targetScreen: 'account_details',
      tapToFeedbackMs: 12,
      ttnsiMs: 180,
      jsStallCount: 0,
      maxJsStallMs: 0,
      totalJsStallMs: 0,
      completed: true,
    });
  });

  it('records the TTNSI measurement on the trace at completion', () => {
    const id = startInteractionAt(1000);

    completeVbaInteraction(id, { timestamp: 1180 });

    expect(mockSetTraceMeasurement).toHaveBeenCalledWith(
      { name: TraceName.VbaScreenLoad, id },
      'vba.ttnsi_ms',
      180,
      'millisecond',
    );
  });

  it('ends the trace at the completion timestamp with stall tags', () => {
    const id = startInteractionAt(1000);

    completeVbaInteraction(id, { timestamp: 1180 });

    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        name: TraceName.VbaScreenLoad,
        id,
        timestamp: 1180,
        data: expect.objectContaining({
          target_screen: 'account_details',
          js_stall_count: 0,
          had_js_stall: false,
        }),
      }),
    );
  });

  it('logs the completed interaction', () => {
    const id = startInteractionAt(1000);

    completeVbaInteraction(id, { timestamp: 1180 });

    expect(mockDevLoggerLog).toHaveBeenCalledWith(
      expect.stringContaining(`${VBA_INTERACTION_LOG_MARKER} completed`),
    );
  });

  it('counts JS-thread stalls exceeding 50ms during an active interaction', () => {
    let now = 2000;
    mockGetPerformanceTimestamp.mockImplementation(() => now);

    const id = startVbaInteraction({
      surface: 'vba_splash',
      action: 'continue',
      timestamp: now,
    });

    // Normal 16ms tick -> no stall.
    now += VBA_STALL_SAMPLE_INTERVAL_MS;
    jest.advanceTimersByTime(VBA_STALL_SAMPLE_INTERVAL_MS);

    // 96ms elapsed -> 80ms stall (> 50ms threshold).
    now += VBA_STALL_SAMPLE_INTERVAL_MS + 80;
    jest.advanceTimersByTime(VBA_STALL_SAMPLE_INTERVAL_MS);

    // 136ms elapsed -> 120ms stall (> 50ms threshold).
    now += VBA_STALL_SAMPLE_INTERVAL_MS + 120;
    jest.advanceTimersByTime(VBA_STALL_SAMPLE_INTERVAL_MS);

    const result = completeVbaInteraction(id, { timestamp: now });
    expect(result?.jsStallCount).toBe(2);
    expect(result?.maxJsStallMs).toBe(120);
    expect(result?.totalJsStallMs).toBe(200);
  });

  it('flags the trace when a JS-thread stall occurred', () => {
    let now = 2000;
    mockGetPerformanceTimestamp.mockImplementation(() => now);

    const id = startVbaInteraction({
      surface: 'vba_splash',
      action: 'continue',
      timestamp: now,
    });

    now += VBA_STALL_SAMPLE_INTERVAL_MS + 80;
    jest.advanceTimersByTime(VBA_STALL_SAMPLE_INTERVAL_MS);

    completeVbaInteraction(id, { timestamp: now });

    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        id,
        data: expect.objectContaining({
          js_stall_count: 1,
          had_js_stall: true,
        }),
      }),
    );
  });

  it('does not count a stall caused by a stale caller-supplied start timestamp', () => {
    let now = 2000;
    mockGetPerformanceTimestamp.mockImplementation(() => now);

    const id = startVbaInteraction({
      surface: 'vba_splash',
      action: 'continue',
      timestamp: 500,
    });

    now += VBA_STALL_SAMPLE_INTERVAL_MS;
    jest.advanceTimersByTime(VBA_STALL_SAMPLE_INTERVAL_MS);

    expect(completeVbaInteraction(id, { timestamp: now })?.jsStallCount).toBe(
      0,
    );
  });

  it('auto-cancels stale interactions after the timeout', () => {
    const id = startVbaInteraction({
      surface: 'vba_details',
      action: 'copy_pix',
      timestamp: 3000,
    });

    jest.advanceTimersByTime(VBA_INTERACTION_TIMEOUT_MS);

    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        id,
        data: expect.objectContaining({
          end_reason: 'timeout',
        }),
      }),
    );
  });

  it('ignores feedback recorded after the timeout cancelled the interaction', () => {
    const id = startVbaInteraction({
      surface: 'vba_details',
      action: 'copy_pix',
      timestamp: 3000,
    });
    jest.advanceTimersByTime(VBA_INTERACTION_TIMEOUT_MS);

    expect(recordVbaTapFeedback(id, 3050)).toBeNull();
  });

  it('ignores completion recorded after the timeout cancelled the interaction', () => {
    const id = startVbaInteraction({
      surface: 'vba_details',
      action: 'copy_pix',
      timestamp: 3000,
    });
    jest.advanceTimersByTime(VBA_INTERACTION_TIMEOUT_MS);

    expect(completeVbaInteraction(id, { timestamp: 3100 })).toBeNull();
  });

  it('cancels explicitly with the given reason', () => {
    const id = startVbaInteraction({
      surface: 'vba_kyc',
      action: 'start_kyc',
      timestamp: 4000,
    });

    cancelVbaInteraction(id, 'unmounted');

    expect(mockEndTrace).toHaveBeenCalledWith(
      expect.objectContaining({
        id,
        data: expect.objectContaining({
          end_reason: 'unmounted',
        }),
      }),
    );
  });

  it('removes explicitly cancelled interactions from active state', () => {
    const id = startVbaInteraction({
      surface: 'vba_kyc',
      action: 'start_kyc',
      timestamp: 4000,
    });
    cancelVbaInteraction(id, 'unmounted');

    expect(completeVbaInteraction(id, { timestamp: 4100 })).toBeNull();
  });
});
