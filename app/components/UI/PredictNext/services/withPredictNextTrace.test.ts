import {
  endTrace,
  trace,
  type TraceName,
  type TraceOperation,
  type TraceRequest,
} from '../../../../util/trace';
import { PREDICT_NEXT_FEATURE_NAME } from '../constants';
import { withPredictNextTrace } from './withPredictNextTrace';

jest.mock('../../../../util/trace', () => ({
  trace: jest.fn(),
  endTrace: jest.fn(),
}));

const TRACE_NAME = 'PredictNext Get Events' as TraceName;
const TRACE_OPERATION = 'predict.data_fetch' as TraceOperation;

describe('withPredictNextTrace', () => {
  const mockTrace = jest.mocked(trace);
  const mockEndTrace = jest.mocked(endTrace);
  const getStartedTraceIds = (): (string | undefined)[] =>
    (mockTrace.mock.calls as [TraceRequest][]).map(([request]) => request.id);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns the function result and ends the trace with success data', async () => {
    const result = { items: 2 };

    const output = await withPredictNextTrace(
      {
        method: 'getEvents',
        name: TRACE_NAME,
        op: TRACE_OPERATION,
        tags: { venueId: 'kalshi' },
        data: { hasCursor: false },
        resultData: (value) => ({ itemCount: value.items }),
      },
      async () => result,
    );

    const [traceId] = getStartedTraceIds();
    expect(output).toEqual(result);
    expect(traceId).toMatch(/^getEvents-\d+$/u);
    expect(mockTrace).toHaveBeenCalledWith({
      name: TRACE_NAME,
      op: TRACE_OPERATION,
      id: traceId,
      tags: { feature: PREDICT_NEXT_FEATURE_NAME, venueId: 'kalshi' },
      data: { hasCursor: false },
    });
    expect(mockEndTrace).toHaveBeenCalledWith({
      name: TRACE_NAME,
      id: traceId,
      data: { success: true, itemCount: 2 },
    });
  });

  it('assigns distinct trace ids to concurrent same-millisecond calls so spans do not collide', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(1000);
    let resolveFirst: (value: { items: number }) => void = () => undefined;
    let resolveSecond: (value: { items: number }) => void = () => undefined;

    const firstCall = withPredictNextTrace(
      {
        method: 'getFeed',
        name: TRACE_NAME,
        op: TRACE_OPERATION,
        tags: { feedId: 'feed-a' },
        resultData: (value) => ({ itemCount: value.items }),
      },
      async () =>
        new Promise<{ items: number }>((resolve) => {
          resolveFirst = resolve;
        }),
    );
    const secondCall = withPredictNextTrace(
      {
        method: 'getFeed',
        name: TRACE_NAME,
        op: TRACE_OPERATION,
        tags: { feedId: 'feed-b' },
        resultData: (value) => ({ itemCount: value.items }),
      },
      async () =>
        new Promise<{ items: number }>((resolve) => {
          resolveSecond = resolve;
        }),
    );

    expect(mockTrace).toHaveBeenCalledTimes(2);
    const [firstId, secondId] = getStartedTraceIds();
    expect(firstId).toMatch(/^getFeed-\d+$/u);
    expect(secondId).toMatch(/^getFeed-\d+$/u);
    expect(secondId).not.toBe(firstId);

    // Resolve out of order: each call must close only its own span.
    resolveSecond({ items: 7 });
    await secondCall;
    expect(mockEndTrace).toHaveBeenNthCalledWith(1, {
      name: TRACE_NAME,
      id: secondId,
      data: { success: true, itemCount: 7 },
    });

    resolveFirst({ items: 3 });
    await firstCall;
    expect(mockEndTrace).toHaveBeenNthCalledWith(2, {
      name: TRACE_NAME,
      id: firstId,
      data: { success: true, itemCount: 3 },
    });
  });

  it('re-throws errors and ends the trace with failure data', async () => {
    const thrownError = new Error('network failed');

    await expect(
      withPredictNextTrace(
        {
          method: 'getVenueStatus',
          name: TRACE_NAME,
          op: TRACE_OPERATION,
        },
        async () => {
          throw thrownError;
        },
      ),
    ).rejects.toBe(thrownError);

    const [traceId] = getStartedTraceIds();
    expect(traceId).toMatch(/^getVenueStatus-\d+$/u);
    expect(mockEndTrace).toHaveBeenCalledWith({
      name: TRACE_NAME,
      id: traceId,
      data: { success: false, error: 'network failed' },
    });
  });

  it('ends the trace when the function throws a non-Error value', async () => {
    await expect(
      withPredictNextTrace(
        {
          method: 'getEvent',
          name: TRACE_NAME,
          op: TRACE_OPERATION,
        },
        async () => {
          throw 'boom';
        },
      ),
    ).rejects.toBe('boom');

    const [traceId] = getStartedTraceIds();
    expect(traceId).toMatch(/^getEvent-\d+$/u);
    expect(mockEndTrace).toHaveBeenCalledWith({
      name: TRACE_NAME,
      id: traceId,
      data: { success: false, error: 'Unknown error' },
    });
  });
});
