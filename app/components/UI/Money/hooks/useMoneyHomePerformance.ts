import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { v4 as uuidv4 } from 'uuid';
import {
  endTrace,
  getPerformanceTimestamp,
  trace,
  TraceName,
  TraceOperation,
  type TraceValue,
} from '../../../../util/trace';

export interface MoneyHomeSegment {
  name: TraceName;
  /**
   * Whether this segment can appear for the current screen state.
   */
  enabled?: boolean;
  /** Backdate a late-enabled segment to screen mount. */
  backdateToMount?: boolean;
  /** Ends the span successfully the first time this flips true. */
  ready: boolean;
  /**
   * Ends the span as a failure if it flips true before `ready` does; a span
   * already ended successfully is never relabelled.
   */
  failed?: boolean;
  /**
   * What this segment showed, sampled at the moment the span ends — per
   * segment, so an early-ready segment can't latch a value derived from data
   * another segment is still loading.
   */
  contentState: 'empty' | 'filled' | 'error';
  /** Extra fields reported when the span ends. */
  data?: Record<string, TraceValue>;
}

interface UseMoneyHomePerformanceConfig {
  /**
   * Operation shared by every segment span. Defaults to
   * {@link TraceOperation.MoneyHomePerformance}.
   */
  op?: TraceOperation;
  /**
   * The parts of the screen to measure.
   **/
  segments: MoneyHomeSegment[];
}

interface SegmentTrace {
  id: string;
  ended: boolean;
  cancelled?: boolean;
}

function endSegment(
  name: TraceName,
  segmentTrace: SegmentTrace,
  data: Record<string, TraceValue>,
): void {
  endTrace({ name, id: segmentTrace.id, data });
  segmentTrace.ended = true;
}

function endInFlightSegments(
  traces: Map<TraceName, SegmentTrace>,
  reason: 'unmounted' | 'app_backgrounded',
): void {
  for (const [name, segmentTrace] of traces) {
    if (segmentTrace.ended) {
      continue;
    }
    endSegment(name, segmentTrace, { success: false, reason });
    segmentTrace.cancelled = reason === 'app_backgrounded';
  }
}

/**
 * Time-to-content telemetry for the Money home screen. Starts one
 * {@link TraceOperation.MoneyHomePerformance} span per {@link MoneyHomeSegment}
 * on mount and ends each when its `ready` flag flips true, reporting the
 * duration via the shared Sentry integration.
 */
export function useMoneyHomePerformance({
  op = TraceOperation.MoneyHomePerformance,
  segments,
}: UseMoneyHomePerformanceConfig): void {
  const tracesRef = useRef<Map<TraceName, SegmentTrace>>(new Map());
  const disabledSegmentsRef = useRef<Set<TraceName>>(new Set());
  const screenMountTimeRef = useRef(getPerformanceTimestamp());
  const segmentsRef = useRef(segments);
  const isBackgroundRef = useRef(AppState.currentState === 'background');

  segmentsRef.current = segments;

  // Start applicable segments and end each the first time it becomes ready or
  // fails. A segment may only become applicable after balance/activity data
  // settles; backdating preserves screen-visible-to-content semantics while
  // avoiding spans for sections that never render.
  // Failure is checked first: an error that arrives with (or before) readiness
  // means the content never truly loaded, while an error after a successful
  // end is ignored (the span is already closed with an accurate duration).
  const applySegments = useCallback(
    (current: MoneyHomeSegment[]) => {
      if (isBackgroundRef.current) {
        return;
      }
      const traces = tracesRef.current;
      for (const {
        name,
        enabled = true,
        backdateToMount = false,
        ready,
        failed,
        contentState,
        data,
      } of current) {
        if (!enabled) {
          disabledSegmentsRef.current.add(name);
          // A started segment keeps reporting when it stops being applicable;
          // only readiness or failure may close it.
          if (!traces.has(name)) {
            continue;
          }
        }

        let segmentTrace = traces.get(name);
        if (segmentTrace?.cancelled) {
          if (ready || failed) {
            segmentTrace.cancelled = false;
            continue;
          }
          traces.delete(name);
          segmentTrace = undefined;
        }

        if (!segmentTrace) {
          if (!enabled) {
            continue;
          }
          const id = uuidv4();
          trace({
            name,
            op,
            id,
            ...(backdateToMount && disabledSegmentsRef.current.has(name)
              ? { startTime: screenMountTimeRef.current }
              : {}),
          });
          segmentTrace = { id, ended: false };
          traces.set(name, segmentTrace);
        }

        if (segmentTrace.ended) {
          continue;
        }

        if (failed) {
          endSegment(name, segmentTrace, {
            ...data,
            success: false,
            reason: 'error',
          });
        } else if (ready) {
          endSegment(name, segmentTrace, {
            ...data,
            success: true,
            content_state: contentState,
          });
        }
      }
    },
    [op],
  );

  useEffect(() => {
    const traces = tracesRef.current;
    return () => {
      endInFlightSegments(traces, 'unmounted');
    };
  }, []);

  useEffect(() => {
    applySegments(segments);
  }, [segments, applySegments]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background') {
        isBackgroundRef.current = true;
        endInFlightSegments(tracesRef.current, 'app_backgrounded');
        return;
      }

      if (nextState !== 'active' || !isBackgroundRef.current) {
        return;
      }

      isBackgroundRef.current = false;
      screenMountTimeRef.current = getPerformanceTimestamp();
      applySegments(segmentsRef.current);
    });

    return () => subscription.remove();
  }, [applySegments]);
}
