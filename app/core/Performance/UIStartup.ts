import {
  TraceContext,
  TraceName,
  TraceOperation,
  getTraceContext,
  trace,
} from '../../util/trace';
import { markPreUnlockMilestone } from '../../util/startup/preUnlockStartupTelemetry';

// Tracks that UI Startup was requested, not what trace() returned. Before
// consent is known trace() buffers the start and returns undefined, and caching
// that would stop UI Startup from ever being resolved once the buffer flushes.
let hasStartedUIStartup = false;

const getUIStartupSpan = (startTime?: number): TraceContext => {
  if (!hasStartedUIStartup) {
    hasStartedUIStartup = true;
    const span = trace({
      name: TraceName.UIStartup,
      startTime,
      op: TraceOperation.UIStartup,
      // Own trace ID. Without it UI Startup joins the trace App Start is
      // already in, and both show up as one trace in Sentry and Spotlight.
      forceTransaction: true,
    });
    markPreUnlockMilestone('M0');
    return span;
  }

  // Resolves to the live span once the buffered start has flushed, and to
  // undefined while it is still buffered or after UI Startup has ended.
  return getTraceContext({ name: TraceName.UIStartup });
};

export default getUIStartupSpan;
