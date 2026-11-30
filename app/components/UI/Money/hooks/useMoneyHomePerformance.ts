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
  contentState: 'empty' | 'filled';
}

interface UseMoneyHomePerformanceConfig {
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
  cancelled: boolean,
): void {
  for (const [name, segmentTrace] of traces) {
    if (segmentTrace.ended) {
      continue;
    }
    endSegment(name, segmentTrace, { success: false, reason });
    segmentTrace.cancelled = cancelled;
  }
}

/**
 * Time-to-content telemetry for the Money home screen. Starts one
 * {@link TraceOperation.MoneyHomePerformance} span per {@link MoneyHomeSegment}
 * on mount and ends each when its `ready` flag flips true, reporting the
 * duration via the shared Sentry integration.
 */
export function useMoneyHomePerformance({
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
  const applySegments = useCallback((current: MoneyHomeSegment[]) => {
    const traces = tracesRef.current;
    for (const {
      name,
      enabled = true,
      backdateToMount = false,
      ready,
      failed,
      contentState,
    } of current) {
      if (!enabled) {
        disabledSegmentsRef.current.add(name);
        const segmentTrace = traces.get(name);
        if (segmentTrace && !segmentTrace.ended) {
          endSegment(name, segmentTrace, {
            success: false,
            reason: 'disabled',
          });
        }
        continue;
      }

      let segmentTrace = traces.get(name);
      if (!segmentTrace) {
        const id = uuidv4();
        trace({
          name,
          op: TraceOperation.MoneyHomePerformance,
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
        endSegment(name, segmentTrace, { success: false, reason: 'error' });
      } else if (ready) {
        endSegment(name, segmentTrace, {
          success: true,
          content_state: contentState,
        });
      }
    }
  }, []);

  useEffect(() => {
    const traces = tracesRef.current;
    return () => {
      endInFlightSegments(traces, 'unmounted', false);
    };
  }, []);

  useEffect(() => {
    if (isBackgroundRef.current) {
      return;
    }
    applySegments(segments);
  }, [segments, applySegments]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background') {
        isBackgroundRef.current = true;
        endInFlightSegments(tracesRef.current, 'app_backgrounded', true);
        return;
      }

      if (nextState !== 'active' || !isBackgroundRef.current) {
        return;
      }

      isBackgroundRef.current = false;
      screenMountTimeRef.current = getPerformanceTimestamp();
      for (const [name, segmentTrace] of tracesRef.current) {
        if (!segmentTrace.cancelled) {
          continue;
        }
        const segment = segmentsRef.current.find(
          (candidate) => candidate.name === name,
        );
        if (segment?.ready || segment?.failed) {
          segmentTrace.cancelled = false;
          continue;
        }
        tracesRef.current.delete(name);
      }
      applySegments(segmentsRef.current);
    });

    return () => subscription.remove();
  }, [applySegments]);
}
