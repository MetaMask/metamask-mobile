import { useEffect, useRef } from 'react';
import { v4 as uuidv4 } from 'uuid';
import {
  endTrace,
  trace,
  TraceName,
  TraceOperation,
  type TraceValue,
} from '../../../../util/trace';
import { PREDICT_NEXT_FEATURE_NAME } from '../constants';

export interface UsePredictNextMeasurementOptions {
  traceName: TraceName;
  op?: TraceOperation;
  /** Ends the span when every condition is true. Must represent data-loaded, not mount. */
  conditions: boolean[];
  debugContext?: Record<string, TraceValue>;
}

/**
 * Starts a PredictNext screen span on mount and ends it when `conditions` are all true.
 * If the screen unmounts first, the open span ends with `success: false, reason: unmounted`.
 * Start/end and unmount cleanup are split so `shouldEnd` updates do not fire unmount cleanup.
 */
export const usePredictNextMeasurement = ({
  traceName,
  op = TraceOperation.PredictOperation,
  conditions,
  debugContext,
}: UsePredictNextMeasurementOptions): void => {
  const hasCompleted = useRef(false);
  const traceStarted = useRef(false);
  const traceId = useRef(uuidv4());
  const traceNameRef = useRef(traceName);
  traceNameRef.current = traceName;
  const debugContextRef = useRef(debugContext);
  debugContextRef.current = debugContext;

  const shouldEnd = conditions.length > 0 && conditions.every(Boolean);

  useEffect(() => {
    if (!traceStarted.current && !hasCompleted.current) {
      trace({
        name: traceName,
        op,
        id: traceId.current,
        tags: {
          feature: PREDICT_NEXT_FEATURE_NAME,
        },
        data: debugContextRef.current,
      });
      traceStarted.current = true;
    }

    if (shouldEnd && traceStarted.current && !hasCompleted.current) {
      endTrace({
        name: traceName,
        id: traceId.current,
        data: {
          ...debugContextRef.current,
          success: true,
        },
      });
      traceStarted.current = false;
      hasCompleted.current = true;
    }
  }, [op, shouldEnd, traceName]);

  useEffect(
    () => () => {
      if (!traceStarted.current) {
        return;
      }

      endTrace({
        name: traceNameRef.current,
        id: traceId.current,
        data: {
          ...debugContextRef.current,
          success: false,
          reason: 'unmounted',
        },
      });
      traceStarted.current = false;
    },
    [],
  );
};
