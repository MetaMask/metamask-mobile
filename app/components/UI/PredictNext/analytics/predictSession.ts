import { AppState, type AppStateStatus } from 'react-native';
import { v4 as uuidv4 } from 'uuid';

/** A visit ends after this long in the background. */
export const PREDICT_SESSION_BACKGROUND_TIMEOUT_MS = 30 * 60 * 1000;

let sessionId: string | undefined;
let backgroundedAt: number | undefined;
let isListening = false;

const hasTimedOut = (now: number): boolean =>
  backgroundedAt !== undefined &&
  now - backgroundedAt >= PREDICT_SESSION_BACKGROUND_TIMEOUT_MS;

const handleAppStateChange = (status: AppStateStatus): void => {
  if (status === 'background') {
    backgroundedAt ??= Date.now();
    return;
  }
  if (status === 'active') {
    if (hasTimedOut(Date.now())) {
      sessionId = undefined;
    }
    backgroundedAt = undefined;
  }
};

/**
 * `predict_session_id`: groups one Predict visit. A visit starts with the
 * first Predict event when none is active, and ends after 30 minutes in the
 * background. Independent of the legacy feed `session_id`.
 */
export const getPredictSessionId = (): string => {
  if (!isListening) {
    AppState.addEventListener('change', handleAppStateChange);
    isListening = true;
  }
  const now = Date.now();
  if (hasTimedOut(now)) {
    sessionId = undefined;
    // Still in the background: the new visit times out on its own clock.
    backgroundedAt = now;
  }
  sessionId ??= uuidv4();
  return sessionId;
};

/** Ends the current visit. For tests. */
export const resetPredictSessionForTesting = (): void => {
  sessionId = undefined;
  backgroundedAt = undefined;
};
