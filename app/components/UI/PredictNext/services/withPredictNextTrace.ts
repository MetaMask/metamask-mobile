import {
  endTrace,
  trace,
  type TraceName,
  type TraceOperation,
  type TraceValue,
} from '../../../../util/trace';
import { PREDICT_NEXT_FEATURE_NAME } from '../constants';

export interface WithPredictNextTraceOptions<T> {
  method: string;
  name: TraceName;
  op: TraceOperation;
  tags?: Record<string, TraceValue>;
  data?: Record<string, TraceValue>;
  resultData?: (result: T) => Record<string, TraceValue>;
}

let nextTraceSerial = 0;

/**
 * Starts a Sentry span around an async PredictNext operation and always ends it.
 * Each call receives a monotonic serial so concurrent calls to the same method
 * within one millisecond never collide in `tracesByKey`.
 */
export async function withPredictNextTrace<T>(
  options: WithPredictNextTraceOptions<T>,
  fn: () => Promise<T>,
): Promise<T> {
  nextTraceSerial += 1;
  const traceId = `${options.method}-${nextTraceSerial}`;
  let endData: Record<string, TraceValue> | undefined;

  trace({
    name: options.name,
    op: options.op,
    id: traceId,
    tags: {
      feature: PREDICT_NEXT_FEATURE_NAME,
      ...options.tags,
    },
    ...(options.data ? { data: options.data } : {}),
  });

  try {
    const result = await fn();
    endData = {
      success: true,
      ...(options.resultData ? options.resultData(result) : {}),
    };
    return result;
  } catch (error) {
    endData = {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
    throw error;
  } finally {
    endTrace({
      name: options.name,
      id: traceId,
      data: endData,
    });
  }
}
