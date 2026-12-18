import DevLogger from '../../../../../core/SDKConnect/utils/DevLogger';
import {
  endTrace,
  getPerformanceTimestamp,
  setTraceMeasurement,
  trace,
  TraceName,
  TraceOperation,
  type TraceContext,
  type TraceValue,
} from '../../../../../util/trace';
import { getVbaCufLifecycleContext } from './vbaCufLifecycle';
import { VBA_CUF_FEATURE, VBA_CUF_FLOW, VBA_CUF_TAG } from './vbaCufTags';

export const VBA_JS_STALL_THRESHOLD_MS = 50;
export const VBA_STALL_SAMPLE_INTERVAL_MS = 16;
export const VBA_INTERACTION_TIMEOUT_MS = 15_000;
export const VBA_INTERACTION_LOG_MARKER = '[VbaInteractionPerf]';

export type VbaInteractionSurface =
  | 'money_home_card'
  | 'vba_splash'
  | 'vba_vendor_terms'
  | 'vba_email'
  | 'vba_kyc'
  | 'vba_choose_currency'
  | 'vba_details';

export interface StartVbaInteractionParams {
  surface: VbaInteractionSurface;
  action: string;
  targetScreen?: string;
  timestamp?: number;
}

export interface VbaInteractionResult {
  interactionId: string;
  surface: VbaInteractionSurface;
  action: string;
  targetScreen?: string;
  tapToFeedbackMs: number | null;
  ttnsiMs: number | null;
  jsStallCount: number;
  maxJsStallMs: number;
  totalJsStallMs: number;
  completed: boolean;
}

interface ActiveVbaInteraction {
  interactionId: string;
  surface: VbaInteractionSurface;
  action: string;
  targetScreen?: string;
  startedAt: number;
  tapToFeedbackMs: number | null;
  jsStallCount: number;
  maxJsStallMs: number;
  totalJsStallMs: number;
  lastTickAt: number;
  span: TraceContext;
  stallInterval: ReturnType<typeof setInterval> | null;
  timeoutId: ReturnType<typeof setTimeout> | null;
}

let interactionCounter = 0;
const activeInteractions = new Map<string, ActiveVbaInteraction>();

const nextInteractionId = (): string => {
  interactionCounter += 1;
  return `vba-interaction-${interactionCounter}`;
};

const logInteraction = (
  phase: 'started' | 'feedback' | 'completed' | 'cancelled',
  fields: Record<string, TraceValue>,
): void => {
  DevLogger?.log?.(
    `${VBA_INTERACTION_LOG_MARKER} ${phase} ${JSON.stringify(fields)}`,
  );
};

const clearInteractionTimers = (entry: ActiveVbaInteraction): void => {
  if (entry.stallInterval !== null) {
    clearInterval(entry.stallInterval);
    entry.stallInterval = null;
  }
  if (entry.timeoutId !== null) {
    clearTimeout(entry.timeoutId);
    entry.timeoutId = null;
  }
};

/**
 * Cancels an active VBA interaction without recording TTNSI completion.
 *
 * @param interactionId - Interaction id returned by {@link startVbaInteraction}.
 * @param reason - Optional cancellation reason tag.
 */
export const cancelVbaInteraction = (
  interactionId: string,
  reason = 'cancelled',
): void => {
  const entry = activeInteractions.get(interactionId);
  if (!entry) {
    return;
  }

  clearInteractionTimers(entry);
  activeInteractions.delete(interactionId);

  endTrace({
    name: TraceName.VbaScreenLoad,
    id: interactionId,
    tags: {
      end_reason: reason,
      js_stall_count: entry.jsStallCount,
    },
  });

  logInteraction('cancelled', {
    interaction_id: interactionId,
    surface: entry.surface,
    action: entry.action,
    reason,
  });
};

/**
 * Starts tracking a VBA user interaction from button tap through visual
 * feedback and destination screen interactivity (TTNSI), including JS-thread
 * stalls exceeding {@link VBA_JS_STALL_THRESHOLD_MS}.
 *
 * @param params - Interaction metadata and optional start timestamp.
 * @returns Unique interaction id to pass to feedback/completion calls.
 */
export const startVbaInteraction = ({
  surface,
  action,
  targetScreen,
  timestamp = getPerformanceTimestamp(),
}: StartVbaInteractionParams): string => {
  const interactionId = nextInteractionId();
  const tags: Record<string, TraceValue> = {
    [VBA_CUF_TAG.FEATURE]: VBA_CUF_FEATURE,
    [VBA_CUF_TAG.FLOW]: VBA_CUF_FLOW,
    [VBA_CUF_TAG.LIFECYCLE_CONTEXT]: getVbaCufLifecycleContext(),
    metric_type: 'interaction',
    surface,
    action,
    ...(targetScreen ? { target_screen: targetScreen } : undefined),
  };

  const span = trace({
    name: TraceName.VbaScreenLoad,
    op: TraceOperation.VbaOperation,
    id: interactionId,
    startTime: timestamp,
    tags,
  });

  const entry: ActiveVbaInteraction = {
    interactionId,
    surface,
    action,
    targetScreen,
    startedAt: timestamp,
    tapToFeedbackMs: null,
    jsStallCount: 0,
    maxJsStallMs: 0,
    totalJsStallMs: 0,
    lastTickAt: timestamp,
    span,
    stallInterval: null,
    timeoutId: null,
  };

  entry.stallInterval = setInterval(() => {
    const now = getPerformanceTimestamp();
    const elapsed = Math.max(0, now - entry.lastTickAt);
    const stallMs = Math.max(0, elapsed - VBA_STALL_SAMPLE_INTERVAL_MS);
    if (stallMs > VBA_JS_STALL_THRESHOLD_MS) {
      entry.jsStallCount += 1;
      entry.totalJsStallMs += stallMs;
      if (stallMs > entry.maxJsStallMs) {
        entry.maxJsStallMs = stallMs;
      }
    }
    entry.lastTickAt = now;
  }, VBA_STALL_SAMPLE_INTERVAL_MS);

  entry.timeoutId = setTimeout(() => {
    cancelVbaInteraction(interactionId, 'timeout');
  }, VBA_INTERACTION_TIMEOUT_MS);

  activeInteractions.set(interactionId, entry);

  logInteraction('started', {
    interaction_id: interactionId,
    surface,
    action,
    ...(targetScreen ? { target_screen: targetScreen } : undefined),
  });

  return interactionId;
};

/**
 * Records the first visual press-feedback frame for an active VBA interaction.
 * Subsequent calls for the same interaction are ignored so the first feedback
 * latency is preserved.
 *
 * @param interactionId - Interaction id returned by {@link startVbaInteraction}.
 * @param timestamp - Optional feedback timestamp in ms.
 * @returns Tap-to-feedback duration in ms, or null if interaction is inactive.
 */
export const recordVbaTapFeedback = (
  interactionId: string,
  timestamp = getPerformanceTimestamp(),
): number | null => {
  const entry = activeInteractions.get(interactionId);
  if (!entry) {
    return null;
  }
  if (entry.tapToFeedbackMs !== null) {
    return entry.tapToFeedbackMs;
  }

  const tapToFeedbackMs = Math.max(0, timestamp - entry.startedAt);
  entry.tapToFeedbackMs = tapToFeedbackMs;

  setTraceMeasurement({
    name: TraceName.VbaScreenLoad,
    id: interactionId,
    measurementName: 'vba.tap_to_feedback_ms',
    value: tapToFeedbackMs,
    unit: 'millisecond',
  });

  logInteraction('feedback', {
    interaction_id: interactionId,
    surface: entry.surface,
    action: entry.action,
    tap_to_feedback_ms: tapToFeedbackMs,
  });

  return tapToFeedbackMs;
};

/**
 * Completes an active VBA interaction when the destination screen becomes
 * interactive (TTNSI), emits measurements to the active trace, and cleans up
 * timers.
 *
 * @param interactionId - Interaction id returned by {@link startVbaInteraction}.
 * @param options - Optional resolved target screen and completion timestamp.
 * @returns Final interaction metrics, or null if interaction is inactive.
 */
export const completeVbaInteraction = (
  interactionId: string,
  options?: { targetScreen?: string; timestamp?: number },
): VbaInteractionResult | null => {
  const entry = activeInteractions.get(interactionId);
  if (!entry) {
    return null;
  }

  const timestamp = options?.timestamp ?? getPerformanceTimestamp();
  const targetScreen = options?.targetScreen ?? entry.targetScreen;
  const ttnsiMs = Math.max(0, timestamp - entry.startedAt);

  clearInteractionTimers(entry);
  activeInteractions.delete(interactionId);

  setTraceMeasurement({
    name: TraceName.VbaScreenLoad,
    id: interactionId,
    measurementName: 'vba.ttnsi_ms',
    value: ttnsiMs,
    unit: 'millisecond',
  });
  setTraceMeasurement({
    name: TraceName.VbaScreenLoad,
    id: interactionId,
    measurementName: 'vba.js_stall_count',
    value: entry.jsStallCount,
    unit: 'none',
  });
  setTraceMeasurement({
    name: TraceName.VbaScreenLoad,
    id: interactionId,
    measurementName: 'vba.max_js_stall_ms',
    value: entry.maxJsStallMs,
    unit: 'millisecond',
  });

  endTrace({
    name: TraceName.VbaScreenLoad,
    id: interactionId,
    timestamp,
    tags: {
      ...(targetScreen ? { target_screen: targetScreen } : undefined),
      js_stall_count: entry.jsStallCount,
      had_js_stall: entry.jsStallCount > 0,
    },
  });

  logInteraction('completed', {
    interaction_id: interactionId,
    surface: entry.surface,
    action: entry.action,
    ...(targetScreen ? { target_screen: targetScreen } : undefined),
    tap_to_feedback_ms: entry.tapToFeedbackMs ?? -1,
    ttnsi_ms: ttnsiMs,
    js_stall_count: entry.jsStallCount,
    max_js_stall_ms: entry.maxJsStallMs,
    total_js_stall_ms: entry.totalJsStallMs,
  });

  return {
    interactionId,
    surface: entry.surface,
    action: entry.action,
    targetScreen,
    tapToFeedbackMs: entry.tapToFeedbackMs,
    ttnsiMs,
    jsStallCount: entry.jsStallCount,
    maxJsStallMs: entry.maxJsStallMs,
    totalJsStallMs: entry.totalJsStallMs,
    completed: true,
  };
};

/**
 * Clears all active interaction state and timers. Intended for unit tests.
 */
export const resetVbaInteractionPerformanceForTests = (): void => {
  for (const entry of activeInteractions.values()) {
    clearInteractionTimers(entry);
  }
  activeInteractions.clear();
  interactionCounter = 0;
};
