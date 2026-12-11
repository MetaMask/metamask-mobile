import {
  setMeasurement,
  startSpan,
  startSpanManual,
} from '@sentry/react-native';
import {
  Scope,
  type Span,
  withIsolationScope,
  startNewTrace,
  SPAN_STATUS_ERROR,
  SPAN_STATUS_OK,
} from '@sentry/core';
import {
  endTrace,
  trace,
  annotateTrace,
  annotateTraceByRequest,
  getTraceContext,
  setTraceMeasurement,
  ONBOARDING_MACHINE_TIME_ATTRIBUTE,
  TraceName,
  TraceOperation,
  TRACES_CLEANUP_INTERVAL,
  flushBufferedTraces,
  bufferTraceStartCallLocal,
  bufferTraceEndCallLocal,
  discardBufferedTraces,
  applyPendingOnboardingMachineTime,
  _resetOnboardingMachineTimeForTesting,
  updateCachedConsent,
} from './trace';
import { AGREED, DENIED } from '../constants/storage';
import performance from 'react-native-performance';

jest.mock('react-native-performance', () => ({
  __esModule: true,
  default: {
    timeOrigin: 0,
    now: jest.fn(() => 0),
  },
}));

jest.mock('@sentry/react-native', () => ({
  startSpan: jest.fn(),
  startSpanManual: jest.fn(),
  setMeasurement: jest.fn(),
}));

jest.mock('@sentry/core', () => ({
  withIsolationScope: jest.fn(),
  startNewTrace: jest.fn((fn: () => unknown) => fn()),
  SPAN_STATUS_ERROR: 2,
  SPAN_STATUS_OK: 1,
}));

jest.mock('../store/storage-wrapper', () => ({
  getItem: jest.fn(),
}));

jest.mock('redux-persist-filesystem-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

jest.mock('../store', () => ({
  store: {
    dispatch: jest.fn(),
    getState: jest.fn(),
  },
}));

jest.mock('../core/redux/ReduxService', () => ({
  store: {
    dispatch: jest.fn(),
    getState: jest.fn(),
  },
}));

const NAME_MOCK = TraceName.Middleware;
const ID_MOCK = 'testId';
const PARENT_CONTEXT_MOCK = {
  spanContext: () => ({
    spanId: 'parentSpanId',
  }),
} as Span;

const TAGS_MOCK = {
  tag1: 'value1',
  tag2: true,
  tag3: 123,
};

const DATA_MOCK = {
  data1: 'value1',
  data2: true,
  data3: 123,
};

describe('Trace', () => {
  const startSpanMock = jest.mocked(startSpan);
  const startSpanManualMock = jest.mocked(startSpanManual);
  // mockImplementation doesn't choose the correct overload, so we ignore the types by casting to jest.Mock
  const withIsolationScopeMock = jest.mocked(withIsolationScope) as jest.Mock;
  const startNewTraceMock = jest.mocked(startNewTrace) as jest.Mock;
  const setMeasurementMock = jest.mocked(setMeasurement);
  const setTagMock = jest.fn();

  beforeEach(() => {
    jest.resetAllMocks();

    startSpanMock.mockImplementation((_, fn) => fn({} as Span));

    startSpanManualMock.mockImplementation((_, fn) =>
      fn(
        {
          end: jest.fn(),
          setStatus: jest.fn(),
          setAttribute: jest.fn(),
        } as unknown as Span,
        () => {
          // Intentionally empty
        },
      ),
    );

    withIsolationScopeMock.mockImplementation((fn: (arg: Scope) => unknown) =>
      fn({ setTag: setTagMock } as unknown as Scope),
    );
    startNewTraceMock.mockImplementation((fn: () => unknown) => fn());

    // Discard rather than flush: flushing replays whatever the previous test
    // left buffered, and with the consent it left cached, so those replays land
    // on the mocks this test is about to assert against.
    discardBufferedTraces();
    updateCachedConsent(false);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('trace', () => {
    it('executes callback', () => {
      let callbackExecuted = false;

      trace({ name: NAME_MOCK }, () => {
        callbackExecuted = true;
      });

      endTrace({ name: NAME_MOCK });

      expect(callbackExecuted).toBe(true);
    });

    it('returns value from callback', () => {
      const result = trace({ name: NAME_MOCK }, () => true);
      endTrace({ name: NAME_MOCK });
      expect(result).toBe(true);
    });

    it('keeps callback trace tags on span attributes and off the shared scope', () => {
      updateCachedConsent(true);

      trace(
        {
          name: NAME_MOCK,
          tags: TAGS_MOCK,
          data: DATA_MOCK,
          parentContext: PARENT_CONTEXT_MOCK,
        },
        () => true,
      );

      endTrace({ name: NAME_MOCK });

      expect(withIsolationScopeMock).toHaveBeenCalledTimes(1);

      expect(startSpanMock).toHaveBeenCalledTimes(1);
      expect(startSpanMock).toHaveBeenCalledWith(
        {
          name: NAME_MOCK,
          parentSpan: PARENT_CONTEXT_MOCK,
          attributes: { ...TAGS_MOCK, ...DATA_MOCK },
          op: 'custom',
        },
        expect.any(Function),
      );

      expect(setTagMock).not.toHaveBeenCalled();

      expect(setMeasurementMock).toHaveBeenCalledTimes(1);
      expect(setMeasurementMock).toHaveBeenCalledWith('tag3', 123, 'none');
    });

    it('keeps manual trace tags on span attributes and off the shared scope', () => {
      updateCachedConsent(true);

      trace({
        id: ID_MOCK,
        name: NAME_MOCK,
        tags: TAGS_MOCK,
        data: DATA_MOCK,
        parentContext: PARENT_CONTEXT_MOCK,
      });

      endTrace({ name: NAME_MOCK, id: ID_MOCK });

      expect(withIsolationScopeMock).toHaveBeenCalledTimes(1);

      expect(startSpanManualMock).toHaveBeenCalledTimes(1);
      expect(startSpanManualMock).toHaveBeenCalledWith(
        {
          name: NAME_MOCK,
          parentSpan: PARENT_CONTEXT_MOCK,
          attributes: { ...TAGS_MOCK, ...DATA_MOCK },
          op: 'custom',
        },
        expect.any(Function),
      );

      expect(setTagMock).not.toHaveBeenCalled();

      expect(setMeasurementMock).toHaveBeenCalledTimes(1);
      expect(setMeasurementMock).toHaveBeenCalledWith('tag3', 123, 'none');
    });

    it('uses data when tags and data contain the same attribute', () => {
      updateCachedConsent(true);

      trace(
        {
          name: NAME_MOCK,
          tags: { shared: 'tag' },
          data: { shared: 'data' },
        },
        () => true,
      );

      expect(startSpanMock).toHaveBeenCalledWith(
        expect.objectContaining({ attributes: { shared: 'data' } }),
        expect.any(Function),
      );
      expect(setTagMock).not.toHaveBeenCalled();
    });

    it('buffers traces when consent is not given', () => {
      updateCachedConsent(false);

      trace({
        id: ID_MOCK,
        name: NAME_MOCK,
        tags: TAGS_MOCK,
        data: DATA_MOCK,
        parentContext: PARENT_CONTEXT_MOCK,
      });
      endTrace({ name: NAME_MOCK });

      // Sentry functions should not be called when consent is denied
      expect(withIsolationScopeMock).toHaveBeenCalledTimes(0);
      expect(startSpanMock).toHaveBeenCalledTimes(0);
      expect(startSpanManualMock).toHaveBeenCalledTimes(0);
      expect(setTagMock).toHaveBeenCalledTimes(0);
      expect(setMeasurementMock).toHaveBeenCalledTimes(0);
    });

    it('invokes Sentry if no callback provided with custom start time', () => {
      updateCachedConsent(true);

      trace({
        id: ID_MOCK,
        name: NAME_MOCK,
        tags: TAGS_MOCK,
        data: DATA_MOCK,
        parentContext: PARENT_CONTEXT_MOCK,
        startTime: 123,
      });
      endTrace({ name: NAME_MOCK, id: ID_MOCK });

      expect(withIsolationScopeMock).toHaveBeenCalledTimes(1);

      expect(startSpanManualMock).toHaveBeenCalledTimes(1);
      expect(startSpanManualMock).toHaveBeenCalledWith(
        {
          name: NAME_MOCK,
          parentSpan: PARENT_CONTEXT_MOCK,
          attributes: { ...TAGS_MOCK, ...DATA_MOCK },
          op: 'custom',
          startTime: 123,
        },
        expect.any(Function),
      );

      expect(setTagMock).not.toHaveBeenCalled();

      expect(setMeasurementMock).toHaveBeenCalledTimes(1);
      expect(setMeasurementMock).toHaveBeenCalledWith('tag3', 123, 'none');
    });

    it('starts a new trace when forceTransaction is set without parentContext', () => {
      updateCachedConsent(true);

      trace({ id: ID_MOCK, name: NAME_MOCK, forceTransaction: true });
      endTrace({ name: NAME_MOCK, id: ID_MOCK });

      expect(startNewTraceMock).toHaveBeenCalledTimes(1);
      expect(startSpanManualMock).toHaveBeenCalledWith(
        expect.objectContaining({
          name: NAME_MOCK,
          forceTransaction: true,
          parentSpan: null,
        }),
        expect.any(Function),
      );
    });

    it('does not start a new trace when forceTransaction has parentContext', () => {
      updateCachedConsent(true);

      trace({
        id: ID_MOCK,
        name: NAME_MOCK,
        forceTransaction: true,
        parentContext: PARENT_CONTEXT_MOCK,
      });
      endTrace({ name: NAME_MOCK, id: ID_MOCK });

      expect(startNewTraceMock).not.toHaveBeenCalled();
    });

    it('falls back to Date.now when performance.timeOrigin is broken (RN Android)', () => {
      updateCachedConsent(true);
      const dateNowSpy = jest
        .spyOn(Date, 'now')
        .mockReturnValue(1_784_058_945_744);
      const originalTimeOrigin = performance.timeOrigin;
      const originalNow = performance.now;
      Object.defineProperty(performance, 'timeOrigin', {
        configurable: true,
        value: 0,
      });
      performance.now = jest.fn(() => 20_863_969.339);

      try {
        trace({
          id: ID_MOCK,
          name: NAME_MOCK,
        });

        expect(startSpanManualMock).toHaveBeenCalledWith(
          expect.objectContaining({
            startTime: 1_784_058_945_744,
          }),
          expect.any(Function),
        );
      } finally {
        Object.defineProperty(performance, 'timeOrigin', {
          configurable: true,
          value: originalTimeOrigin,
        });
        performance.now = originalNow;
        dateNowSpy.mockRestore();
        endTrace({ name: NAME_MOCK, id: ID_MOCK });
      }
    });
  });

  describe('annotateTrace', () => {
    it('sets attributes on the provided span context', () => {
      const setAttributeMock = jest.fn();
      const spanMock = {
        setAttribute: setAttributeMock,
      } as unknown as Span;

      annotateTrace(spanMock, {
        'onboarding.method': 'social',
        account_type: 'imported_telegram',
      });

      expect(setAttributeMock).toHaveBeenCalledWith(
        'onboarding.method',
        'social',
      );
      expect(setAttributeMock).toHaveBeenCalledWith(
        'account_type',
        'imported_telegram',
      );
    });

    it('no-ops when context is undefined', () => {
      expect(() =>
        annotateTrace(undefined, { 'onboarding.method': 'srp' }),
      ).not.toThrow();
    });
  });

  describe('getTraceContext', () => {
    it('returns the pending span for an open manual trace', () => {
      updateCachedConsent(true);

      const spanEndMock = jest.fn();
      const spanMock = { end: spanEndMock } as unknown as Span;

      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(spanMock, () => {
          // Intentionally empty
        }),
      );

      trace({ name: NAME_MOCK });

      expect(getTraceContext({ name: NAME_MOCK })).toBe(spanMock);
      endTrace({ name: NAME_MOCK });
    });

    it('returns undefined when no pending trace matches', () => {
      expect(getTraceContext({ name: NAME_MOCK })).toBeUndefined();
    });

    // perf_fix: trace-registry-v1 — verify trace registry parent linkage
    it('enables child spans to look up parent by TraceName for parent linkage', () => {
      updateCachedConsent(true);

      const parentEnd = jest.fn();
      const parentSpan = {
        end: parentEnd,
        setAttribute: jest.fn(),
      } as unknown as Span;

      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(parentSpan, () => {
          // Intentionally empty
        }),
      );

      trace({
        name: TraceName.OnboardingJourneyOverall,
        op: TraceOperation.OnboardingUserJourney,
      });

      const lookedUp = getTraceContext({
        name: TraceName.OnboardingJourneyOverall,
      });
      expect(lookedUp).toBe(parentSpan);

      const childEnd = jest.fn();
      const childSpan = { end: childEnd } as unknown as Span;
      startSpanManualMock.mockImplementationOnce((opts, fn) => {
        expect(opts.parentSpan).toBe(parentSpan);
        return fn(childSpan, () => {
          // Intentionally empty
        });
      });

      trace({
        name: TraceName.OnboardingPasswordSetupAttempt,
        op: TraceOperation.OnboardingUserJourney,
        parentContext: lookedUp,
      });

      endTrace({ name: TraceName.OnboardingPasswordSetupAttempt });
      endTrace({ name: TraceName.OnboardingJourneyOverall });
    });

    it('returns undefined after the parent trace is ended', () => {
      updateCachedConsent(true);

      const parentEnd = jest.fn();
      const parentSpan = {
        end: parentEnd,
        setAttribute: jest.fn(),
      } as unknown as Span;

      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(parentSpan, () => {
          // Intentionally empty
        }),
      );

      trace({
        name: TraceName.OnboardingJourneyOverall,
        op: TraceOperation.OnboardingUserJourney,
      });

      expect(
        getTraceContext({ name: TraceName.OnboardingJourneyOverall }),
      ).toBe(parentSpan);

      endTrace({ name: TraceName.OnboardingJourneyOverall });

      expect(
        getTraceContext({ name: TraceName.OnboardingJourneyOverall }),
      ).toBeUndefined();
    });
  });

  describe('targeted trace metadata', () => {
    it('targets the default trace when the request omits an id', () => {
      updateCachedConsent(true);
      const spanMock = {
        end: jest.fn(),
        setAttribute: jest.fn(),
      } as unknown as Span;
      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(spanMock, () => undefined),
      );
      trace({ name: NAME_MOCK });

      setTraceMeasurement({ name: NAME_MOCK }, 'ready_ms', 10, 'millisecond');
      annotateTraceByRequest({ name: NAME_MOCK }, { lifecycle: 'warm' });

      expect(setMeasurement).toHaveBeenCalledWith(
        'ready_ms',
        10,
        'millisecond',
        spanMock,
      );
      expect(spanMock.setAttribute).toHaveBeenCalledWith('lifecycle', 'warm');
      endTrace({ name: NAME_MOCK });
    });

    it('isolates measurements and attributes across overlapping trace ids', () => {
      updateCachedConsent(true);
      const firstSpan = {
        end: jest.fn(),
        setAttribute: jest.fn(),
      } as unknown as Span;
      const secondSpan = {
        end: jest.fn(),
        setAttribute: jest.fn(),
      } as unknown as Span;
      startSpanManualMock
        .mockImplementationOnce((_, fn) => fn(firstSpan, () => undefined))
        .mockImplementationOnce((_, fn) => fn(secondSpan, () => undefined));
      trace({ name: NAME_MOCK, id: 'first' });
      trace({ name: NAME_MOCK, id: 'second' });

      setTraceMeasurement(
        { name: NAME_MOCK, id: 'first' },
        'ready_ms',
        20,
        'millisecond',
      );
      annotateTraceByRequest(
        { name: NAME_MOCK, id: 'second' },
        { lifecycle: 'cold_no_cache' },
      );

      expect(setMeasurement).toHaveBeenCalledWith(
        'ready_ms',
        20,
        'millisecond',
        firstSpan,
      );
      expect(secondSpan.setAttribute).toHaveBeenCalledWith(
        'lifecycle',
        'cold_no_cache',
      );
      expect(firstSpan.setAttribute).not.toHaveBeenCalled();
      endTrace({ name: NAME_MOCK, id: 'first' });
      endTrace({ name: NAME_MOCK, id: 'second' });
    });

    it('does not write metadata when no trace matches the request', () => {
      updateCachedConsent(true);
      const spanMock = {
        end: jest.fn(),
        setAttribute: jest.fn(),
      } as unknown as Span;
      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(spanMock, () => undefined),
      );
      trace({ name: NAME_MOCK, id: ID_MOCK });
      jest.mocked(setMeasurement).mockClear();

      setTraceMeasurement(
        { name: NAME_MOCK, id: 'missing' },
        'ready_ms',
        30,
        'millisecond',
      );
      annotateTraceByRequest(
        { name: NAME_MOCK, id: 'missing' },
        { lifecycle: 'warm' },
      );

      expect(setMeasurement).not.toHaveBeenCalled();
      expect(spanMock.setAttribute).not.toHaveBeenCalled();
      endTrace({ name: NAME_MOCK, id: ID_MOCK });
    });

    it('writes a measurement to the matching pending span', () => {
      updateCachedConsent(true);

      const spanEndMock = jest.fn();
      const spanMock = { end: spanEndMock } as unknown as Span;

      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(spanMock, () => {
          // Intentionally empty
        }),
      );

      trace({ name: NAME_MOCK, id: ID_MOCK });

      setTraceMeasurement(
        { name: NAME_MOCK, id: ID_MOCK },
        'ready_ms',
        123,
        'millisecond',
      );

      expect(setMeasurement).toHaveBeenCalledWith(
        'ready_ms',
        123,
        'millisecond',
        spanMock,
      );
      endTrace({ name: NAME_MOCK, id: ID_MOCK });
    });

    it('replays buffered measurements and attributes when consent becomes available', async () => {
      trace({ name: NAME_MOCK, id: ID_MOCK });
      setTraceMeasurement(
        { name: NAME_MOCK, id: ID_MOCK },
        'ready_ms',
        123,
        'millisecond',
      );
      annotateTraceByRequest(
        { name: NAME_MOCK, id: ID_MOCK },
        { lifecycle: 'cold_no_cache' },
      );

      updateCachedConsent(true);
      await flushBufferedTraces();

      expect(setMeasurement).toHaveBeenCalledWith(
        'ready_ms',
        123,
        'millisecond',
        expect.anything(),
      );
      expect(startSpanManualMock).toHaveBeenCalledWith(
        expect.objectContaining({
          attributes: expect.objectContaining({
            lifecycle: 'cold_no_cache',
          }),
        }),
        expect.any(Function),
      );
      endTrace({ name: NAME_MOCK, id: ID_MOCK });
    });

    it('ignores metadata added after a buffered trace ends', async () => {
      trace({ name: NAME_MOCK, id: ID_MOCK });
      endTrace({ name: NAME_MOCK, id: ID_MOCK });

      setTraceMeasurement(
        { name: NAME_MOCK, id: ID_MOCK },
        'ready_ms',
        123,
        'millisecond',
      );
      annotateTraceByRequest(
        { name: NAME_MOCK, id: ID_MOCK },
        { lifecycle: 'late' },
      );
      updateCachedConsent(true);
      await flushBufferedTraces();

      expect(setMeasurement).not.toHaveBeenCalled();
      expect(startSpanManualMock).toHaveBeenCalledWith(
        expect.not.objectContaining({
          attributes: expect.objectContaining({ lifecycle: 'late' }),
        }),
        expect.any(Function),
      );
    });

    it('preserves buffered onboarding account type inheritance', async () => {
      trace({
        name: TraceName.OnboardingJourneyOverall,
        op: TraceOperation.OnboardingUserJourney,
      });
      annotateTraceByRequest(
        { name: TraceName.OnboardingJourneyOverall },
        { account_type: 'imported_google' },
      );
      trace({
        name: TraceName.OnboardingPasswordSetupAttempt,
        op: TraceOperation.OnboardingUserJourney,
      });
      endTrace({ name: TraceName.OnboardingPasswordSetupAttempt });
      endTrace({ name: TraceName.OnboardingJourneyOverall });

      updateCachedConsent(true);
      await flushBufferedTraces();

      expect(startSpanManualMock).toHaveBeenCalledWith(
        expect.objectContaining({
          name: TraceName.OnboardingPasswordSetupAttempt,
          attributes: expect.objectContaining({
            account_type: 'imported_google',
          }),
        }),
        expect.any(Function),
      );
    });
  });

  describe('endTrace', () => {
    it('ends Sentry span matching name and specified ID', () => {
      updateCachedConsent(true);

      const spanEndMock = jest.fn();
      const spanMock = {
        end: spanEndMock,
        setStatus: jest.fn(),
        setAttribute: jest.fn(),
      } as unknown as Span;

      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(spanMock, () => {
          // Intentionally empty
        }),
      );

      trace({
        name: NAME_MOCK,
        id: ID_MOCK,
        tags: TAGS_MOCK,
        data: DATA_MOCK,
        parentContext: PARENT_CONTEXT_MOCK,
      });

      endTrace({ name: NAME_MOCK, id: ID_MOCK });

      expect(spanEndMock).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['ok', { code: SPAN_STATUS_OK }],
      ['error', { code: SPAN_STATUS_ERROR }],
      ['cancelled', { code: SPAN_STATUS_ERROR, message: 'cancelled' }],
    ] as const)(
      'sets the Sentry span status to %s before ending it',
      (status, expectedStatus) => {
        updateCachedConsent(true);

        const spanEndMock = jest.fn();
        const setStatusMock = jest.fn();
        const spanMock = {
          end: spanEndMock,
          setStatus: setStatusMock,
          setAttribute: jest.fn(),
        } as unknown as Span;

        startSpanManualMock.mockImplementationOnce((_, fn) =>
          fn(spanMock, () => {
            // Intentionally empty
          }),
        );

        trace({ name: NAME_MOCK, id: ID_MOCK });
        endTrace({ name: NAME_MOCK, id: ID_MOCK, status });

        expect(setStatusMock).toHaveBeenCalledWith(expectedStatus);
        expect(setStatusMock.mock.invocationCallOrder[0]).toBeLessThan(
          spanEndMock.mock.invocationCallOrder[0],
        );
      },
    );

    it('does not set span status when status is omitted', () => {
      updateCachedConsent(true);

      const spanEndMock = jest.fn();
      const setStatusMock = jest.fn();
      const spanMock = {
        end: spanEndMock,
        setStatus: setStatusMock,
        setAttribute: jest.fn(),
      } as unknown as Span;

      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(spanMock, () => {
          // Intentionally empty
        }),
      );

      trace({ name: NAME_MOCK, id: ID_MOCK });
      endTrace({ name: NAME_MOCK, id: ID_MOCK });

      expect(setStatusMock).not.toHaveBeenCalled();
      expect(spanEndMock).toHaveBeenCalledTimes(1);
    });

    it('ends Sentry span matching name and default ID', () => {
      updateCachedConsent(true);

      const spanEndMock = jest.fn();
      const spanMock = {
        end: spanEndMock,
        setStatus: jest.fn(),
        setAttribute: jest.fn(),
      } as unknown as Span;

      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(spanMock, () => {
          // Intentionally empty
        }),
      );

      trace({
        name: NAME_MOCK,
        tags: TAGS_MOCK,
        data: DATA_MOCK,
        parentContext: PARENT_CONTEXT_MOCK,
      });

      endTrace({ name: NAME_MOCK });

      expect(spanEndMock).toHaveBeenCalledTimes(1);
    });

    it('ends Sentry span with custom timestamp', () => {
      updateCachedConsent(true);

      const spanEndMock = jest.fn();
      const spanMock = {
        end: spanEndMock,
        setStatus: jest.fn(),
        setAttribute: jest.fn(),
      } as unknown as Span;

      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(spanMock, () => {
          // Intentionally empty
        }),
      );

      trace({
        name: NAME_MOCK,
        id: ID_MOCK,
        tags: TAGS_MOCK,
        data: DATA_MOCK,
        parentContext: PARENT_CONTEXT_MOCK,
      });

      endTrace({ name: NAME_MOCK, id: ID_MOCK, timestamp: 123 });

      expect(spanEndMock).toHaveBeenCalledTimes(1);
      expect(spanEndMock).toHaveBeenCalledWith(123);
    });

    it('does not end Sentry span if name and ID does not match', () => {
      const spanEndMock = jest.fn();
      const spanMock = {
        end: spanEndMock,
        setStatus: jest.fn(),
        setAttribute: jest.fn(),
      } as unknown as Span;

      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(spanMock, () => {
          // Intentionally empty
        }),
      );

      trace({
        name: NAME_MOCK,
        id: ID_MOCK,
        tags: TAGS_MOCK,
        data: DATA_MOCK,
        parentContext: PARENT_CONTEXT_MOCK,
      });

      endTrace({ name: NAME_MOCK, id: 'invalidId' });

      expect(spanEndMock).toHaveBeenCalledTimes(0);

      // Clean up the pending trace/timeout to prevent Jest open-handle warnings
      endTrace({ name: NAME_MOCK, id: ID_MOCK });
    });

    it('clears timeout when trace ends', () => {
      updateCachedConsent(true);

      const spanEndMock = jest.fn();
      const spanMock = {
        end: spanEndMock,
        setStatus: jest.fn(),
        setAttribute: jest.fn(),
      } as unknown as Span;
      const clearTimeoutSpy = jest.spyOn(global, 'clearTimeout');

      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(spanMock, () => {
          // Intentionally empty
        }),
      );

      trace({
        name: NAME_MOCK,
        id: ID_MOCK,
        tags: TAGS_MOCK,
        data: DATA_MOCK,
        parentContext: PARENT_CONTEXT_MOCK,
      });

      endTrace({ name: NAME_MOCK, id: ID_MOCK });

      expect(clearTimeoutSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('onboarding account type', () => {
    const startJourney = (accountType?: string) => {
      trace({
        name: TraceName.OnboardingJourneyOverall,
        op: TraceOperation.OnboardingUserJourney,
        tags: accountType ? { account_type: accountType } : undefined,
      });
    };

    const attributesOf = (name: TraceName) =>
      startSpanManualMock.mock.calls.find(
        ([spanOptions]) => spanOptions.name === name,
      )?.[0].attributes;

    beforeEach(() => updateCachedConsent(true));
    afterEach(() => endTrace({ name: TraceName.OnboardingJourneyOverall }));

    it('propagates account_type from the journey to onboarding child spans', () => {
      startJourney('metamask_google');

      const childSpans: [TraceName, string, string | undefined][] = [
        [
          TraceName.OnboardingOAuthSeedlessAuthenticate,
          TraceOperation.OnboardingSecurityOp,
          undefined,
        ],
        [
          TraceName.OnboardingSocialLoginError,
          TraceOperation.OnboardingError,
          undefined,
        ],
        [
          TraceName.OnboardingScreenTimeToContent,
          TraceOperation.OnboardingScreenPerformance,
          'choose_password',
        ],
      ];

      childSpans.forEach(([name, op, id]) => {
        trace({ name, op, ...(id ? { id } : {}) });
        expect(attributesOf(name)).toStrictEqual({
          account_type: 'metamask_google',
        });
        endTrace({ name, ...(id ? { id } : {}) });
      });
    });

    it('picks up account_type annotated after the journey span exists', () => {
      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(
          { setAttribute: jest.fn(), end: jest.fn() } as unknown as Span,
          () => {
            // Intentionally empty
          },
        ),
      );
      startJourney();
      annotateTrace(
        getTraceContext({ name: TraceName.OnboardingJourneyOverall }),
        { account_type: 'imported_apple' },
      );
      trace({
        name: TraceName.OnboardingPasswordLoginAttempt,
        op: TraceOperation.OnboardingUserJourney,
      });
      expect(
        attributesOf(TraceName.OnboardingPasswordLoginAttempt),
      ).toStrictEqual({ account_type: 'imported_apple' });
      endTrace({ name: TraceName.OnboardingPasswordLoginAttempt });
    });

    it('keeps a span-specific account_type over the journey default', () => {
      startJourney('imported_google');
      trace({
        name: TraceName.OnboardingSRPAccountImportTime,
        op: TraceOperation.OnboardingUserJourney,
        data: { account_type: 'srp_import' },
      });
      expect(
        attributesOf(TraceName.OnboardingSRPAccountImportTime),
      ).toStrictEqual({ account_type: 'srp_import' });
      endTrace({ name: TraceName.OnboardingSRPAccountImportTime });
    });

    it('does not tag non-onboarding spans or carry account_type into the next journey', () => {
      startJourney('metamask_apple');
      trace({ name: TraceName.Login, op: TraceOperation.Login });
      expect(attributesOf(TraceName.Login)).toBeUndefined();
      endTrace({ name: TraceName.Login });
      endTrace({ name: TraceName.OnboardingJourneyOverall });

      startJourney();
      trace({
        name: TraceName.OnboardingSocialLoginAttempt,
        op: TraceOperation.OnboardingUserJourney,
      });
      expect(
        attributesOf(TraceName.OnboardingSocialLoginAttempt),
      ).toBeUndefined();
      endTrace({ name: TraceName.OnboardingSocialLoginAttempt });
      endTrace({ name: TraceName.OnboardingJourneyOverall });
    });
  });

  describe('onboarding machine time', () => {
    type JourneySpanMock = ReturnType<typeof createSpanMock>;

    const createSpanMock = () => {
      const callOrder: string[] = [];
      const setAttributeMock = jest.fn(() => {
        callOrder.push('setAttribute');
      });
      const spanEndMock = jest.fn(() => {
        callOrder.push('end');
      });

      return {
        callOrder,
        setAttributeMock,
        spanEndMock,
        spanMock: {
          end: spanEndMock,
          setAttribute: setAttributeMock,
        } as unknown as Span,
      };
    };

    const queueSpans = (spans: JourneySpanMock[]) => {
      spans.forEach(({ spanMock }) => {
        startSpanManualMock.mockImplementationOnce((_, fn) =>
          fn(spanMock, () => {
            // Intentionally empty
          }),
        );
      });
    };

    const expectMachineTime = (journey: JourneySpanMock, expected: number) => {
      expect(journey.setAttributeMock).toHaveBeenCalledWith(
        ONBOARDING_MACHINE_TIME_ATTRIBUTE,
        expected,
      );
    };

    const endScreenTtc = (
      id: string,
      start: number,
      end: number,
      success = true,
    ) => {
      trace({
        name: TraceName.OnboardingScreenTimeToContent,
        id,
        startTime: start,
      });
      endTrace({
        name: TraceName.OnboardingScreenTimeToContent,
        id,
        timestamp: end,
        data: success
          ? { success: true }
          : { success: false, reason: 'unmounted' },
      });
    };

    const bufferLandingTtc = (duration = 275) => {
      updateCachedConsent(false);
      bufferTraceStartCallLocal({
        name: TraceName.OnboardingScreenTimeToContent,
        id: 'onboarding_landing',
        startTime: 0,
      });
      bufferTraceEndCallLocal({
        name: TraceName.OnboardingScreenTimeToContent,
        id: 'onboarding_landing',
        timestamp: duration,
        data: { success: true, screen_id: 'onboarding_landing' },
      });
      updateCachedConsent(true);
    };

    beforeEach(() => {
      _resetOnboardingMachineTimeForTesting();
      updateCachedConsent(true);
    });

    it('sums successful machine-time spans and writes the attribute before end', () => {
      const journey = createSpanMock();
      queueSpans([
        journey,
        createSpanMock(),
        createSpanMock(),
        createSpanMock(),
        createSpanMock(),
        createSpanMock(),
      ]);

      trace({ name: TraceName.OnboardingJourneyOverall, startTime: 0 });
      endScreenTtc('onboarding_landing', 0, 300);
      trace({
        name: TraceName.OnboardingOAuthBYOAServerGetAuthTokens,
        startTime: 1_000,
      });
      endTrace({
        name: TraceName.OnboardingOAuthBYOAServerGetAuthTokens,
        timestamp: 1_700,
        data: { success: true },
      });
      trace({
        name: TraceName.OnboardingOAuthSeedlessAuthenticate,
        startTime: 2_000,
      });
      endTrace({
        name: TraceName.OnboardingOAuthSeedlessAuthenticate,
        timestamp: 3_200,
        data: { success: true },
      });
      trace({
        name: TraceName.OnboardingFetchSrps,
        startTime: 4_000,
      });
      endTrace({
        name: TraceName.OnboardingFetchSrps,
        timestamp: 4_500,
        data: { success: true },
      });
      endScreenTtc('choose_password', 5_000, 5_150);
      endTrace({ name: TraceName.OnboardingJourneyOverall });

      expectMachineTime(journey, 300 + 700 + 1_200 + 500 + 150);
      expect(journey.callOrder).toStrictEqual(['setAttribute', 'end']);
    });

    it.each([
      [
        'failed spans',
        400,
        false,
        (journey: JourneySpanMock) => {
          queueSpans([
            journey,
            createSpanMock(),
            createSpanMock(),
            createSpanMock(),
          ]);
          trace({ name: TraceName.OnboardingJourneyOverall, startTime: 0 });
          endScreenTtc('onboarding_landing', 0, 400);
          endScreenTtc(
            'choose_password',
            1_000,
            1_000 + TRACES_CLEANUP_INTERVAL,
            false,
          );
          trace({
            name: TraceName.OnboardingOAuthSeedlessAuthenticate,
            startTime: 2_000,
          });
          endTrace({
            name: TraceName.OnboardingOAuthSeedlessAuthenticate,
            timestamp: 2_000 + TRACES_CLEANUP_INTERVAL,
            data: { success: false, abandoned: true },
          });
        },
      ],
      [
        'human-dominated spans',
        0,
        false,
        (journey: JourneySpanMock) => {
          queueSpans([journey, createSpanMock(), createSpanMock()]);
          trace({ name: TraceName.OnboardingJourneyOverall, startTime: 0 });
          trace({ name: TraceName.OnboardingOAuthProviderLogin, startTime: 0 });
          endTrace({
            name: TraceName.OnboardingOAuthProviderLogin,
            timestamp: 8_000,
            data: { success: true },
          });
          trace({
            name: TraceName.OnboardingPasswordSetupAttempt,
            startTime: 0,
          });
          endTrace({
            name: TraceName.OnboardingPasswordSetupAttempt,
            timestamp: 30_000,
          });
        },
      ],
      [
        'completed spans on an abandoned journey',
        275,
        true,
        (journey: JourneySpanMock) => {
          queueSpans([journey, createSpanMock()]);
          trace({ name: TraceName.OnboardingJourneyOverall, startTime: 0 });
          endScreenTtc('onboarding_landing', 0, 275);
        },
      ],
      [
        'still-open spans on an abandoned journey',
        0,
        true,
        (journey: JourneySpanMock) => {
          queueSpans([journey, createSpanMock()]);
          trace({ name: TraceName.OnboardingJourneyOverall, startTime: 0 });
          trace({
            name: TraceName.OnboardingScreenTimeToContent,
            id: 'onboarding_landing',
            startTime: 100,
          });
        },
      ],
    ])('excludes %s', (_label, expected, abandoned, runScenario) => {
      const journey = createSpanMock();
      runScenario(journey);
      endTrace({
        name: TraceName.OnboardingJourneyOverall,
        ...(abandoned ? { data: { success: false } } : {}),
      });
      if (_label === 'still-open spans on an abandoned journey') {
        endTrace({
          name: TraceName.OnboardingScreenTimeToContent,
          id: 'onboarding_landing',
          data: { success: false, reason: 'unmounted' },
        });
      }
      expectMachineTime(journey, expected);
    });

    it('counts open spans on a successful journey end', () => {
      const journey = createSpanMock();
      queueSpans([journey, createSpanMock()]);

      trace({ name: TraceName.OnboardingJourneyOverall, startTime: 0 });
      trace({
        name: TraceName.OnboardingSRPAccountCreationTime,
        startTime: 1_000,
      });
      endTrace({
        name: TraceName.OnboardingJourneyOverall,
        timestamp: 3_000,
      });

      expectMachineTime(journey, 2_000);
      endTrace({
        name: TraceName.OnboardingSRPAccountCreationTime,
        timestamp: 2_500,
      });
    });

    it('does not count nested machine-time spans twice', () => {
      const journey = createSpanMock();
      queueSpans([journey, createSpanMock(), createSpanMock()]);

      trace({ name: TraceName.OnboardingJourneyOverall, startTime: 0 });
      trace({
        name: TraceName.OnboardingSRPAccountCreationTime,
        startTime: 1_000,
      });
      trace({
        name: TraceName.OnboardingCreateKeyAndBackupSrp,
        startTime: 1_200,
      });
      endTrace({
        name: TraceName.OnboardingCreateKeyAndBackupSrp,
        timestamp: 1_800,
        data: { success: true },
      });
      endTrace({
        name: TraceName.OnboardingSRPAccountCreationTime,
        timestamp: 2_500,
      });
      endTrace({ name: TraceName.OnboardingJourneyOverall });

      expectMachineTime(journey, 1_500);
    });

    it('counts only the latest successful duration for a retried social login span', () => {
      const journey = createSpanMock();
      queueSpans([
        journey,
        createSpanMock(),
        createSpanMock(),
        createSpanMock(),
        createSpanMock(),
      ]);

      trace({ name: TraceName.OnboardingJourneyOverall, startTime: 0 });
      trace({
        name: TraceName.OnboardingOAuthBYOAServerGetAuthTokens,
        startTime: 1_000,
      });
      endTrace({
        name: TraceName.OnboardingOAuthBYOAServerGetAuthTokens,
        timestamp: 1_505,
        data: { success: true },
      });
      trace({
        name: TraceName.OnboardingOAuthSeedlessAuthenticate,
        startTime: 1_600,
      });
      endTrace({
        name: TraceName.OnboardingOAuthSeedlessAuthenticate,
        timestamp: 8_241,
        data: { success: true },
      });
      trace({
        name: TraceName.OnboardingOAuthBYOAServerGetAuthTokens,
        startTime: 10_000,
      });
      endTrace({
        name: TraceName.OnboardingOAuthBYOAServerGetAuthTokens,
        timestamp: 10_535,
        data: { success: true },
      });
      trace({
        name: TraceName.OnboardingOAuthSeedlessAuthenticate,
        startTime: 10_600,
      });
      endTrace({
        name: TraceName.OnboardingOAuthSeedlessAuthenticate,
        timestamp: 12_702,
        data: { success: true },
      });
      endTrace({ name: TraceName.OnboardingJourneyOverall });

      expectMachineTime(journey, 535 + 2_102);
    });

    it('rounds machine time to whole milliseconds', () => {
      const journey = createSpanMock();
      queueSpans([journey, createSpanMock()]);

      trace({ name: TraceName.OnboardingJourneyOverall, startTime: 0 });
      trace({
        name: TraceName.OnboardingSRPAccountCreationTime,
        startTime: 1_000.25,
      });
      endTrace({
        name: TraceName.OnboardingSRPAccountCreationTime,
        timestamp: 1_900.9,
      });
      endTrace({ name: TraceName.OnboardingJourneyOverall });

      expectMachineTime(journey, 901);
    });

    it('seeds a recreated journey with machine time harvested on discard', () => {
      updateCachedConsent(false);
      bufferLandingTtc();
      bufferTraceStartCallLocal({
        name: TraceName.OnboardingJourneyOverall,
        startTime: 0,
      });
      discardBufferedTraces();

      const journey = createSpanMock();
      queueSpans([journey, createSpanMock()]);
      trace({ name: TraceName.OnboardingJourneyOverall, startTime: 300 });
      endScreenTtc('choose_pw', 300, 700);
      endTrace({ name: TraceName.OnboardingJourneyOverall });

      expectMachineTime(journey, 675);
    });

    it.each([
      ['reused journey with applyPending', true, 275, 1],
      ['reused journey without applyPending', false, 0, 1],
    ])('%s', (_label, applyPending, expected, expectedStarts) => {
      const journey = createSpanMock();
      queueSpans([journey]);
      trace({ name: TraceName.OnboardingJourneyOverall, startTime: 0 });
      bufferLandingTtc();
      discardBufferedTraces();
      if (applyPending) {
        applyPendingOnboardingMachineTime();
      }
      endTrace({ name: TraceName.OnboardingJourneyOverall });

      expectMachineTime(journey, expected);
      expect(startSpanManualMock).toHaveBeenCalledTimes(expectedStarts);
    });

    it('starts each journey from zero', () => {
      const firstJourney = createSpanMock();
      const secondJourney = createSpanMock();
      queueSpans([
        firstJourney,
        createSpanMock(),
        secondJourney,
        createSpanMock(),
      ]);

      trace({ name: TraceName.OnboardingJourneyOverall, startTime: 0 });
      trace({
        name: TraceName.OnboardingSRPAccountCreationTime,
        startTime: 0,
      });
      endTrace({
        name: TraceName.OnboardingSRPAccountCreationTime,
        timestamp: 900,
      });
      endTrace({ name: TraceName.OnboardingJourneyOverall });

      trace({ name: TraceName.OnboardingJourneyOverall, startTime: 10_000 });
      trace({
        name: TraceName.OnboardingSRPAccountImportTime,
        startTime: 10_000,
      });
      endTrace({
        name: TraceName.OnboardingSRPAccountImportTime,
        timestamp: 10_100,
      });
      endTrace({ name: TraceName.OnboardingJourneyOverall });

      expectMachineTime(firstJourney, 900);
      expectMachineTime(secondJourney, 100);
    });
  });

  describe('trace lifecycle limits', () => {
    const createSpanMock = () => {
      const spanEndMock = jest.fn();
      const setStatusMock = jest.fn();
      const setAttributeMock = jest.fn();
      const spanMock = {
        end: spanEndMock,
        setStatus: setStatusMock,
        setAttribute: setAttributeMock,
      } as unknown as Span;
      return { spanEndMock, setStatusMock, setAttributeMock, spanMock };
    };

    const expectTimedOutBeforeEnd = (
      span: ReturnType<typeof createSpanMock>,
      expectedEndTime: number,
    ) => {
      expect(span.setStatusMock).toHaveBeenLastCalledWith({
        code: SPAN_STATUS_ERROR,
        message: 'deadline_exceeded',
      });
      expect(span.setAttributeMock).toHaveBeenCalledWith(
        'trace.timed_out',
        true,
      );
      expect(span.spanEndMock).toHaveBeenCalledTimes(1);
      expect(span.spanEndMock).toHaveBeenCalledWith(expectedEndTime);
      expect(
        span.setStatusMock.mock.invocationCallOrder[
          span.setStatusMock.mock.invocationCallOrder.length - 1
        ],
      ).toBeLessThan(span.spanEndMock.mock.invocationCallOrder[0]);
      expect(
        span.setAttributeMock.mock.invocationCallOrder[
          span.setAttributeMock.mock.invocationCallOrder.length - 1
        ],
      ).toBeLessThan(span.spanEndMock.mock.invocationCallOrder[0]);
    };

    afterEach(() => {
      jest.useRealTimers();
    });

    it('ends an active span even if cached consent changes after the trace started', () => {
      updateCachedConsent(true);

      const { spanEndMock, spanMock } = createSpanMock();
      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(spanMock, () => {
          // Intentionally empty
        }),
      );

      trace({ name: NAME_MOCK, id: ID_MOCK });

      // Consent changes during onboarding (e.g. cached consent reset) while
      // the span started under enabled consent is still active.
      updateCachedConsent(false);

      endTrace({ name: NAME_MOCK, id: ID_MOCK });

      expect(spanEndMock).toHaveBeenCalledTimes(1);
    });

    it('buffers the end request only when no active trace exists and consent is not enabled', async () => {
      updateCachedConsent(false);
      discardBufferedTraces();

      endTrace({ name: NAME_MOCK, id: ID_MOCK });

      // The buffered end call is replayed on flush once consent is enabled.
      updateCachedConsent(true);
      await flushBufferedTraces();

      // No span was ever started, so nothing is sent to Sentry.
      expect(startSpanManualMock).not.toHaveBeenCalled();
    });

    it('caps a requested end timestamp and marks the span timed out at the five-minute maximum lifetime', () => {
      updateCachedConsent(true);

      const startTime = 1_000;
      const span = createSpanMock();
      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(span.spanMock, () => {
          // Intentionally empty
        }),
      );

      trace({ name: NAME_MOCK, id: ID_MOCK, startTime });

      // Simulates endTrace running hours late after the app was backgrounded.
      endTrace({
        name: NAME_MOCK,
        id: ID_MOCK,
        timestamp: startTime + TRACES_CLEANUP_INTERVAL + 3 * 60 * 60 * 1000,
      });

      expectTimedOutBeforeEnd(span, startTime + TRACES_CLEANUP_INTERVAL);
    });

    it('marks the span timed out when endTrace runs at the exact maximum lifetime boundary', () => {
      updateCachedConsent(true);

      const startTime = 1_000;
      const span = createSpanMock();
      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(span.spanMock, () => {
          // Intentionally empty
        }),
      );

      trace({ name: NAME_MOCK, id: ID_MOCK, startTime });
      endTrace({
        name: NAME_MOCK,
        id: ID_MOCK,
        timestamp: startTime + TRACES_CLEANUP_INTERVAL,
      });

      expectTimedOutBeforeEnd(span, startTime + TRACES_CLEANUP_INTERVAL);
    });

    it('does not mark the span timed out when endTrace finishes before the maximum lifetime', () => {
      updateCachedConsent(true);

      const startTime = 1_000;
      const endTime = startTime + TRACES_CLEANUP_INTERVAL - 1;
      const span = createSpanMock();
      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(span.spanMock, () => {
          // Intentionally empty
        }),
      );

      trace({ name: NAME_MOCK, id: ID_MOCK, startTime });
      endTrace({ name: NAME_MOCK, id: ID_MOCK, timestamp: endTime });

      expect(span.setStatusMock).not.toHaveBeenCalled();
      expect(span.setAttributeMock).not.toHaveBeenCalledWith(
        'trace.timed_out',
        true,
      );
      expect(span.spanEndMock).toHaveBeenCalledWith(endTime);
    });

    it('overrides an ok status with deadline_exceeded when endTrace runs past the maximum lifetime', () => {
      updateCachedConsent(true);

      const startTime = 1_000;
      const span = createSpanMock();
      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(span.spanMock, () => {
          // Intentionally empty
        }),
      );

      trace({ name: NAME_MOCK, id: ID_MOCK, startTime });
      endTrace({
        name: NAME_MOCK,
        id: ID_MOCK,
        status: 'ok',
        timestamp: startTime + TRACES_CLEANUP_INTERVAL + 1,
      });

      expectTimedOutBeforeEnd(span, startTime + TRACES_CLEANUP_INTERVAL);
    });

    it('marks OnboardingJourneyOverall timed out when endTrace runs past the maximum lifetime', () => {
      updateCachedConsent(true);

      const startTime = 1_000;
      const span = createSpanMock();
      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(span.spanMock, () => {
          // Intentionally empty
        }),
      );

      trace({ name: TraceName.OnboardingJourneyOverall, startTime });
      endTrace({
        name: TraceName.OnboardingJourneyOverall,
        timestamp: startTime + TRACES_CLEANUP_INTERVAL + 10_000,
      });

      expectTimedOutBeforeEnd(span, startTime + TRACES_CLEANUP_INTERVAL);
    });

    it('records at most five minutes and marks the span timed out when the cleanup timer runs after an extended background period', () => {
      jest.useFakeTimers();
      updateCachedConsent(true);

      const startTime = 5_000;
      const span = createSpanMock();
      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(span.spanMock, () => {
          // Intentionally empty
        }),
      );

      trace({ name: NAME_MOCK, id: ID_MOCK, startTime });

      // Timers can execute hours late after backgrounding; regardless of when
      // the cleanup runs, the recorded end time is the capped maximum.
      jest.advanceTimersByTime(TRACES_CLEANUP_INTERVAL + 1);

      expectTimedOutBeforeEnd(span, startTime + TRACES_CLEANUP_INTERVAL);
    });

    it('caps a trace and marks it timed out at its custom maximum lifetime', () => {
      updateCachedConsent(true);

      const startTime = 2_000;
      const maxLifetimeMs = 30 * 60 * 1000;
      const span = createSpanMock();
      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(span.spanMock, () => {
          // Intentionally empty
        }),
      );

      trace({
        name: NAME_MOCK,
        id: ID_MOCK,
        startTime,
        maxLifetimeMs,
      });
      endTrace({
        name: NAME_MOCK,
        id: ID_MOCK,
        timestamp: startTime + maxLifetimeMs + 1,
      });

      expectTimedOutBeforeEnd(span, startTime + maxLifetimeMs);
    });

    it('runs cleanup and marks the span timed out at a trace custom maximum lifetime', () => {
      jest.useFakeTimers();
      updateCachedConsent(true);

      const startTime = 3_000;
      const maxLifetimeMs = 10 * 60 * 1000;
      const span = createSpanMock();
      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(span.spanMock, () => {
          // Intentionally empty
        }),
      );

      trace({
        name: NAME_MOCK,
        id: ID_MOCK,
        startTime,
        maxLifetimeMs,
      });
      jest.advanceTimersByTime(maxLifetimeMs - 1);

      expect(span.spanEndMock).not.toHaveBeenCalled();

      jest.advanceTimersByTime(1);

      expectTimedOutBeforeEnd(span, startTime + maxLifetimeMs);
    });

    it('finishes the previous span with a capped timestamp and marks it timed out when a duplicate trace key replaces an expired trace', () => {
      updateCachedConsent(true);

      const startTime = 1_000;
      const dateNowSpy = jest
        .spyOn(Date, 'now')
        .mockReturnValue(startTime + TRACES_CLEANUP_INTERVAL + 60_000);
      const first = createSpanMock();
      const second = createSpanMock();
      startSpanManualMock
        .mockImplementationOnce((_, fn) =>
          fn(first.spanMock, () => {
            // Intentionally empty
          }),
        )
        .mockImplementationOnce((_, fn) =>
          fn(second.spanMock, () => {
            // Intentionally empty
          }),
        );

      try {
        trace({ name: NAME_MOCK, id: ID_MOCK, startTime });
        trace({ name: NAME_MOCK, id: ID_MOCK, startTime });

        // The previous span exceeded its cap and is flagged as timed out.
        expectTimedOutBeforeEnd(first, startTime + TRACES_CLEANUP_INTERVAL);
        expect(second.spanEndMock).not.toHaveBeenCalled();

        // The new trace remains active and closable.
        endTrace({ name: NAME_MOCK, id: ID_MOCK });
        expect(second.spanEndMock).toHaveBeenCalledTimes(1);
      } finally {
        dateNowSpy.mockRestore();
        endTrace({ name: NAME_MOCK, id: ID_MOCK });
      }
    });

    it('does not mark the previous span timed out when a duplicate trace key replaces it within the maximum lifetime', () => {
      updateCachedConsent(true);

      const now = 1_750_000_000_000;
      const dateNowSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
      const first = createSpanMock();
      const second = createSpanMock();
      startSpanManualMock
        .mockImplementationOnce((_, fn) =>
          fn(first.spanMock, () => {
            // Intentionally empty
          }),
        )
        .mockImplementationOnce((_, fn) =>
          fn(second.spanMock, () => {
            // Intentionally empty
          }),
        );

      try {
        trace({ name: NAME_MOCK, id: ID_MOCK, startTime: now - 1_000 });
        trace({ name: NAME_MOCK, id: ID_MOCK, startTime: now });

        expect(first.setStatusMock).not.toHaveBeenCalled();
        expect(first.setAttributeMock).not.toHaveBeenCalledWith(
          'trace.timed_out',
          true,
        );
        expect(first.spanEndMock).toHaveBeenCalledWith(now);
      } finally {
        dateNowSpy.mockRestore();
        endTrace({ name: NAME_MOCK, id: ID_MOCK });
      }
    });

    it('does not let an old duplicate-key timeout delete the newer span', () => {
      jest.useFakeTimers();
      updateCachedConsent(true);

      const first = createSpanMock();
      const second = createSpanMock();
      startSpanManualMock
        .mockImplementationOnce((_, fn) =>
          fn(first.spanMock, () => {
            // Intentionally empty
          }),
        )
        .mockImplementationOnce((_, fn) =>
          fn(second.spanMock, () => {
            // Intentionally empty
          }),
        );

      trace({ name: NAME_MOCK, id: ID_MOCK, startTime: 0 });

      // Four minutes later the same key is started again.
      jest.advanceTimersByTime(4 * 60 * 1000);
      trace({ name: NAME_MOCK, id: ID_MOCK, startTime: 4 * 60 * 1000 });

      expect(first.spanEndMock).toHaveBeenCalledTimes(1);

      // Two more minutes pass — past the first trace's original five-minute
      // mark. Its (cleared) timer must not end or delete the newer trace.
      jest.advanceTimersByTime(2 * 60 * 1000);
      expect(second.spanEndMock).not.toHaveBeenCalled();

      // The newer trace is still tracked and ends normally.
      endTrace({ name: NAME_MOCK, id: ID_MOCK });
      expect(second.spanEndMock).toHaveBeenCalledTimes(1);

      // No further cleanup fires for either trace.
      jest.advanceTimersByTime(TRACES_CLEANUP_INTERVAL + 1);
      expect(first.spanEndMock).toHaveBeenCalledTimes(1);
      expect(second.spanEndMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('single clock domain timing', () => {
    const performanceMock = performance as unknown as {
      timeOrigin: number;
      now: jest.Mock;
    };

    beforeEach(() => {
      performanceMock.timeOrigin = 1_750_000_000_000;
      performanceMock.now.mockReset();
    });

    it('produces a non-negative duration with start <= end for a back-to-back trace', () => {
      updateCachedConsent(true);

      // Performance clock: start reads now()=10, later reads (span end + log) read now()=20
      performanceMock.now.mockReturnValueOnce(10).mockReturnValue(20);

      const spanEndMock = jest.fn();
      const spanMock = {
        end: spanEndMock,
        setStatus: jest.fn(),
        setAttribute: jest.fn(),
      } as unknown as Span;

      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(spanMock, () => {
          // Intentionally empty
        }),
      );

      trace({ name: NAME_MOCK, id: ID_MOCK });
      endTrace({ name: NAME_MOCK, id: ID_MOCK });

      // Start time is stamped from the performance clock (timeOrigin + first now())
      const startTime = 1_750_000_000_000 + 10;
      const endTime = spanEndMock.mock.calls[0][0] as number;

      expect(typeof endTime).toBe('number');
      // Both start and end come from the same (performance) clock domain
      expect(endTime).toBeGreaterThanOrEqual(startTime);
      expect(endTime - startTime).toBeGreaterThanOrEqual(0);
    });

    it('defaults the span end time to the performance clock, not the wall clock', () => {
      updateCachedConsent(true);

      const dateNowSpy = jest.spyOn(Date, 'now');
      performanceMock.now.mockReturnValue(750);

      const spanEndMock = jest.fn();
      const spanMock = {
        end: spanEndMock,
        setStatus: jest.fn(),
        setAttribute: jest.fn(),
      } as unknown as Span;

      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(spanMock, () => {
          // Intentionally empty
        }),
      );

      trace({ name: NAME_MOCK, id: ID_MOCK });
      // No explicit timestamp -> should default to getPerformanceTimestamp()
      endTrace({ name: NAME_MOCK, id: ID_MOCK });

      // 1_750_000_000_000 (timeOrigin) + 750 (now) === performance clock, never Date.now
      expect(spanEndMock).toHaveBeenCalledWith(1_750_000_000_750);
      expect(dateNowSpy).not.toHaveBeenCalled();

      dateNowSpy.mockRestore();
    });
  });

  describe('trace timeout cleanup', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('removes trace after timeout period', () => {
      updateCachedConsent(true);

      const spanEndMock = jest.fn();
      const spanMock = {
        end: spanEndMock,
        setStatus: jest.fn(),
        setAttribute: jest.fn(),
      } as unknown as Span;

      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(spanMock, () => {
          // Intentionally empty
        }),
      );

      trace({
        name: NAME_MOCK,
        id: ID_MOCK,
        tags: TAGS_MOCK,
        data: DATA_MOCK,
        parentContext: PARENT_CONTEXT_MOCK,
      });

      endTrace({ name: NAME_MOCK });

      jest.advanceTimersByTime(TRACES_CLEANUP_INTERVAL + 1000);

      expect(spanEndMock).toHaveBeenCalledTimes(1);
    });

    it('marks span as timed out with deadline_exceeded status when cleanup fires for open span', () => {
      updateCachedConsent(true);

      const spanEndMock = jest.fn();
      const setStatusMock = jest.fn();
      const setAttributeMock = jest.fn();
      const spanMock = {
        end: spanEndMock,
        setStatus: setStatusMock,
        setAttribute: setAttributeMock,
      } as unknown as Span;

      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(spanMock, () => {
          // Intentionally empty
        }),
      );

      trace({
        name: NAME_MOCK,
        id: ID_MOCK,
        tags: TAGS_MOCK,
        data: DATA_MOCK,
      });

      jest.advanceTimersByTime(TRACES_CLEANUP_INTERVAL);

      expect(setStatusMock).toHaveBeenCalledWith({
        code: SPAN_STATUS_ERROR,
        message: 'deadline_exceeded',
      });
      expect(setAttributeMock).toHaveBeenCalledWith('trace.timed_out', true);
      expect(spanEndMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('flushBufferedTraces', () => {
    const StorageWrapper = jest.requireMock('../store/storage-wrapper');
    const storageGetItemMock = jest.mocked(StorageWrapper.getItem);

    beforeEach(() => {
      jest.resetAllMocks();
      discardBufferedTraces();

      const mockSpanEnd = jest.fn();
      const mockSpan = {
        end: mockSpanEnd,
      } as unknown as Span;

      startSpanMock.mockImplementation((_, fn) => fn(mockSpan));
      startSpanManualMock.mockImplementation((_, fn) =>
        fn(mockSpan, () => undefined),
      );
      withIsolationScopeMock.mockImplementation((fn: (arg: Scope) => unknown) =>
        fn({ setTag: setTagMock } as unknown as Scope),
      );
    });

    it('should clear buffer and not process traces when consent is not given', async () => {
      storageGetItemMock.mockResolvedValue(DENIED);

      bufferTraceStartCallLocal({ name: TraceName.Middleware });
      bufferTraceEndCallLocal({ name: TraceName.Middleware });

      await flushBufferedTraces();

      storageGetItemMock.mockResolvedValue(AGREED);
      jest.clearAllMocks();

      await flushBufferedTraces();

      // No Sentry functions should be called in second flush since buffer was cleared
      expect(startSpanManualMock).not.toHaveBeenCalled();
      expect(withIsolationScopeMock).not.toHaveBeenCalled();
    });

    it('should flush buffered traces when consent is given', async () => {
      storageGetItemMock.mockResolvedValue(DENIED);

      // Mock selectBufferedTraces to return the buffered traces we expect
      const mockBufferedTraces = [
        {
          type: 'start',
          request: { name: TraceName.Middleware, id: 'test1' },
        },
        {
          type: 'start',
          request: { name: TraceName.NestedTest1, id: 'test2' },
        },
        {
          type: 'end',
          request: { name: TraceName.Middleware, id: 'test1' },
        },
        {
          type: 'end',
          request: { name: TraceName.NestedTest1, id: 'test2' },
        },
      ];

      mockBufferedTraces.forEach((t) => {
        t.type === 'start'
          ? bufferTraceStartCallLocal(t.request)
          : bufferTraceEndCallLocal(t.request);
      });

      storageGetItemMock.mockResolvedValue(AGREED);
      updateCachedConsent(true);

      await flushBufferedTraces();

      expect(startSpanManualMock).toHaveBeenCalledTimes(2);
      expect(withIsolationScopeMock).toHaveBeenCalledTimes(2);
    });

    it('should handle traces with same name but different IDs correctly', async () => {
      const mockBufferedTraces = [
        {
          type: 'start',
          request: { name: TraceName.NetworkSwitch, id: 'request1' },
        },
        {
          type: 'start',
          request: { name: TraceName.NetworkSwitch, id: 'request2' },
        },
        {
          type: 'end',
          request: { name: TraceName.NetworkSwitch, id: 'request1' },
        },
        {
          type: 'end',
          request: { name: TraceName.NetworkSwitch, id: 'request2' },
        },
      ];

      mockBufferedTraces.forEach((t) => {
        t.type === 'start'
          ? bufferTraceStartCallLocal(t.request)
          : bufferTraceEndCallLocal(t.request);
      });

      updateCachedConsent(true);

      await flushBufferedTraces();

      // Both traces should be processed (2 start calls)
      expect(startSpanManualMock).toHaveBeenCalledTimes(2);
      expect(withIsolationScopeMock).toHaveBeenCalledTimes(2);
    });

    it('re-attaches a buffered child to its flushed parent by parentTraceName', async () => {
      const createSpan = () =>
        ({
          end: jest.fn(),
          setStatus: jest.fn(),
          setAttribute: jest.fn(),
        }) as unknown as Span;
      const parentSpan = createSpan();
      const childSpan = createSpan();
      startSpanManualMock.mockImplementation((options, fn) =>
        fn(
          options.name === TraceName.NestedTest1 ? childSpan : parentSpan,
          () => undefined,
        ),
      );

      // Consent is not known yet, so both starts buffer. The child has no
      // parentContext because its parent's trace() call returned undefined.
      trace({ name: TraceName.Middleware });
      trace({
        name: TraceName.NestedTest1,
        parentTraceName: TraceName.Middleware,
      });

      updateCachedConsent(true);
      await flushBufferedTraces();

      expect(startSpanManualMock).toHaveBeenCalledTimes(2);
      expect(startSpanManualMock).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          name: TraceName.NestedTest1,
          parentSpan,
        }),
        expect.any(Function),
      );
    });

    it('uses getPerformanceTimestamp (not Date.now) for buffered start and end timing', async () => {
      const performanceMock = performance as unknown as {
        timeOrigin: number;
        now: jest.Mock;
      };
      performanceMock.timeOrigin = 1_750_000_000_000;
      performanceMock.now.mockReturnValue(500);
      const dateNowSpy = jest.spyOn(Date, 'now');

      storageGetItemMock.mockResolvedValue(AGREED);
      updateCachedConsent(true);

      bufferTraceStartCallLocal({
        name: TraceName.Middleware,
        id: 'buffer-clock',
      });
      bufferTraceEndCallLocal({
        name: TraceName.Middleware,
        id: 'buffer-clock',
      });

      // Buffered timing must be stamped from the performance clock, never Date.now
      expect(dateNowSpy).not.toHaveBeenCalled();

      await flushBufferedTraces();

      // Performance-clock start time (timeOrigin 1_750_000_000_000 + now 500) flows into span start options
      expect(startSpanManualMock).toHaveBeenCalledWith(
        expect.objectContaining({ startTime: 1_750_000_000_500 }),
        expect.any(Function),
      );

      dateNowSpy.mockRestore();
    });

    it('preserves cancelled status on buffered endTrace calls when flushed', async () => {
      const setStatusMock = jest.fn();
      const spanEndMock = jest.fn();
      const spanMock = {
        end: spanEndMock,
        setStatus: setStatusMock,
        setAttribute: jest.fn(),
      } as unknown as Span;

      startSpanManualMock.mockImplementationOnce((_, fn) =>
        fn(spanMock, () => undefined),
      );

      updateCachedConsent(false);
      trace({ name: TraceName.HomepageReady, id: 'buffered-cancel' });
      endTrace({
        name: TraceName.HomepageReady,
        id: 'buffered-cancel',
        status: 'cancelled',
        data: { success: false, reason: 'unlock_failed' },
      });

      updateCachedConsent(true);
      await flushBufferedTraces();

      expect(setStatusMock).toHaveBeenCalledWith({
        code: SPAN_STATUS_ERROR,
        message: 'cancelled',
      });
      expect(spanEndMock).toHaveBeenCalledTimes(1);
    });

    it('reconnects buffered manual child spans to their buffered parent via parentTraceName', async () => {
      const parentSpan = {
        end: jest.fn(),
        setStatus: jest.fn(),
        setAttribute: jest.fn(),
      } as unknown as Span;
      const childSpan = {
        end: jest.fn(),
        setStatus: jest.fn(),
        setAttribute: jest.fn(),
      } as unknown as Span;
      startSpanManualMock
        .mockImplementationOnce((_, fn) => fn(parentSpan, () => undefined))
        .mockImplementationOnce((_, fn) => fn(childSpan, () => undefined));

      trace({ name: TraceName.UIStartup, op: TraceOperation.UIStartup });
      trace({
        name: TraceName.StoreInit,
        parentContext: undefined,
        parentTraceName: TraceName.UIStartup,
        op: TraceOperation.StoreInit,
      });
      endTrace({ name: TraceName.StoreInit });
      endTrace({ name: TraceName.UIStartup });

      updateCachedConsent(true);
      await flushBufferedTraces();

      expect(startSpanManualMock).toHaveBeenCalledTimes(2);
      expect(startSpanManualMock).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          name: TraceName.UIStartup,
          parentSpan: null,
        }),
        expect.any(Function),
      );
      expect(startSpanManualMock).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          name: TraceName.StoreInit,
          parentSpan,
        }),
        expect.any(Function),
      );
    });

    it('reconnects buffered callback child spans to their buffered parent via parentTraceName', async () => {
      const parentSpan = {
        end: jest.fn(),
        setStatus: jest.fn(),
        setAttribute: jest.fn(),
      } as unknown as Span;
      const childSpan = {
        end: jest.fn(),
        setStatus: jest.fn(),
        setAttribute: jest.fn(),
      } as unknown as Span;
      startSpanManualMock
        .mockImplementationOnce((_, fn) => fn(parentSpan, () => undefined))
        .mockImplementationOnce((_, fn) => fn(childSpan, () => undefined));

      trace({ name: TraceName.UIStartup, op: TraceOperation.UIStartup });
      const result = trace(
        {
          name: TraceName.NestedTest1,
          parentContext: undefined,
          parentTraceName: TraceName.UIStartup,
        },
        () => 'ok',
      );
      endTrace({ name: TraceName.UIStartup });

      expect(result).toBe('ok');

      updateCachedConsent(true);
      await flushBufferedTraces();

      expect(startSpanManualMock).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          name: TraceName.NestedTest1,
          parentSpan,
        }),
        expect.any(Function),
      );
    });

    it('reconnects buffered child spans to an already-active parent trace via parentTraceName', async () => {
      const parentSpan = {
        end: jest.fn(),
        setStatus: jest.fn(),
        setAttribute: jest.fn(),
      } as unknown as Span;
      const childSpan = {
        end: jest.fn(),
        setStatus: jest.fn(),
        setAttribute: jest.fn(),
      } as unknown as Span;
      startSpanManualMock
        .mockImplementationOnce((_, fn) => fn(parentSpan, () => undefined))
        .mockImplementationOnce((_, fn) => fn(childSpan, () => undefined));

      updateCachedConsent(true);
      trace({ name: TraceName.UIStartup, op: TraceOperation.UIStartup });

      updateCachedConsent(false);
      trace({
        name: TraceName.StoreInit,
        parentContext: undefined,
        parentTraceName: TraceName.UIStartup,
      });
      endTrace({ name: TraceName.StoreInit });

      updateCachedConsent(true);
      await flushBufferedTraces();

      expect(startSpanManualMock).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          name: TraceName.StoreInit,
          parentSpan,
        }),
        expect.any(Function),
      );
      endTrace({ name: TraceName.UIStartup });
    });

    it('falls back to parentContext._name when buffering without explicit parentTraceName', async () => {
      const parentSpan = {
        _name: TraceName.UIStartup,
        end: jest.fn(),
        setStatus: jest.fn(),
        setAttribute: jest.fn(),
      } as unknown as Span;
      const childSpan = {
        end: jest.fn(),
        setStatus: jest.fn(),
        setAttribute: jest.fn(),
      } as unknown as Span;
      startSpanManualMock
        .mockImplementationOnce((_, fn) => fn(parentSpan, () => undefined))
        .mockImplementationOnce((_, fn) => fn(childSpan, () => undefined));

      trace({ name: TraceName.UIStartup, op: TraceOperation.UIStartup });
      trace({
        name: TraceName.StoreInit,
        parentContext: parentSpan,
      });
      endTrace({ name: TraceName.StoreInit });
      endTrace({ name: TraceName.UIStartup });

      updateCachedConsent(true);
      await flushBufferedTraces();

      expect(startSpanManualMock).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          name: TraceName.StoreInit,
          parentSpan,
        }),
        expect.any(Function),
      );
    });
  });

  describe('performance timeline', () => {
    // Jest's console has no timeStamp; React Native's runtime console does.
    const consoleMock = console as { timeStamp?: unknown };
    const originalTimeStamp = consoleMock.timeStamp;
    let timeStampSpy: jest.Mock;
    let nowSpy: jest.SpyInstance;

    beforeEach(() => {
      timeStampSpy = jest.fn();
      consoleMock.timeStamp = timeStampSpy;
      nowSpy = jest.spyOn(globalThis.performance, 'now').mockReturnValue(0);
    });

    afterEach(() => {
      nowSpy.mockRestore();
      if (originalTimeStamp === undefined) {
        delete consoleMock.timeStamp;
      } else {
        consoleMock.timeStamp = originalTimeStamp;
      }
    });

    it('adds a manual trace from trace() to endTrace()', () => {
      nowSpy.mockReturnValueOnce(100).mockReturnValueOnce(250);

      trace({ name: NAME_MOCK, id: 'timeline-manual' });
      expect(timeStampSpy).not.toHaveBeenCalled();
      endTrace({ name: NAME_MOCK, id: 'timeline-manual' });

      expect(timeStampSpy).toHaveBeenCalledTimes(1);
      expect(timeStampSpy).toHaveBeenCalledWith(
        NAME_MOCK,
        100,
        250,
        'Traces',
        'MetaMask',
        'tertiary',
      );
    });

    it('marks a manual trace that ends with an error status', () => {
      updateCachedConsent(true);
      nowSpy.mockReturnValueOnce(100).mockReturnValueOnce(250);

      trace({ name: NAME_MOCK, id: 'timeline-manual-error' });
      endTrace({
        name: NAME_MOCK,
        id: 'timeline-manual-error',
        status: 'error',
      });

      expect(timeStampSpy).toHaveBeenCalledWith(
        NAME_MOCK,
        100,
        250,
        'Traces',
        'MetaMask',
        'error',
      );
    });

    it.each([true, false])(
      'adds a synchronous callback trace (consent %s)',
      (consent) => {
        updateCachedConsent(consent);
        nowSpy.mockReturnValueOnce(10).mockReturnValueOnce(30);

        const result = trace({ name: NAME_MOCK }, () => 'done');

        expect(result).toBe('done');
        expect(timeStampSpy).toHaveBeenCalledTimes(1);
        expect(timeStampSpy).toHaveBeenCalledWith(
          NAME_MOCK,
          10,
          30,
          'Traces',
          'MetaMask',
          'tertiary',
        );
      },
    );

    it('adds an asynchronous callback trace once its promise settles', async () => {
      updateCachedConsent(true);
      nowSpy.mockReturnValueOnce(10).mockReturnValueOnce(40);
      let resolve: (value: string) => void = () => undefined;

      const promise = trace(
        { name: NAME_MOCK },
        () =>
          new Promise<string>((resolver) => {
            resolve = resolver;
          }),
      );

      expect(timeStampSpy).not.toHaveBeenCalled();
      resolve('done');
      await expect(promise).resolves.toBe('done');
      expect(timeStampSpy).toHaveBeenCalledTimes(1);
      expect(timeStampSpy).toHaveBeenCalledWith(
        NAME_MOCK,
        10,
        40,
        'Traces',
        'MetaMask',
        'tertiary',
      );
    });

    it('marks a callback trace that throws and rethrows its error', () => {
      nowSpy.mockReturnValueOnce(10).mockReturnValueOnce(20);
      const error = new Error('callback failed');

      expect(() =>
        trace({ name: NAME_MOCK }, () => {
          throw error;
        }),
      ).toThrow(error);
      expect(timeStampSpy).toHaveBeenCalledWith(
        NAME_MOCK,
        10,
        20,
        'Traces',
        'MetaMask',
        'error',
      );
    });

    it('never lets a failing console.timeStamp break a trace', async () => {
      updateCachedConsent(true);
      timeStampSpy.mockImplementation(() => {
        throw new Error('timeline failed');
      });

      expect(trace({ name: NAME_MOCK }, () => 'sync')).toBe('sync');
      await expect(
        trace({ name: NAME_MOCK }, async () => 'async'),
      ).resolves.toBe('async');
      expect(trace({ name: NAME_MOCK, id: 'timeline-throws' })).toBeDefined();
      expect(() =>
        endTrace({ name: NAME_MOCK, id: 'timeline-throws' }),
      ).not.toThrow();
      expect(timeStampSpy).toHaveBeenCalledTimes(3);
    });

    it('skips the timeline when console.timeStamp is unavailable', () => {
      delete consoleMock.timeStamp;

      expect(trace({ name: NAME_MOCK }, () => 'done')).toBe('done');
      trace({ name: NAME_MOCK, id: 'timeline-unavailable' });
      endTrace({ name: NAME_MOCK, id: 'timeline-unavailable' });

      expect(nowSpy).not.toHaveBeenCalled();
    });

    it('does not add buffered traces again when they are flushed', async () => {
      trace({ name: NAME_MOCK, id: 'timeline-flush' });
      endTrace({ name: NAME_MOCK, id: 'timeline-flush' });
      expect(timeStampSpy).toHaveBeenCalledTimes(1);

      updateCachedConsent(true);
      await flushBufferedTraces();

      expect(startSpanManualMock).toHaveBeenCalledTimes(1);
      expect(timeStampSpy).toHaveBeenCalledTimes(1);
    });
  });
});
