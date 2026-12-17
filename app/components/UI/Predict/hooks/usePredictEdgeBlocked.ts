import { useMemo, useSyncExternalStore } from 'react';
import {
  arePolymarketReadsBlocked,
  isPolymarketEdgeBlocked,
  isPolymarketUnavailable,
  isPredictWalletLocked,
  polymarketPauseError,
  subscribePolymarketEdgeBlocked,
} from '../providers/polymarket/edgeBlock';

// A lock pauses silently. Lists must also react when the reason changes
// without the boolean gate changing, e.g. unlocking during an outage.
const getListPause = (): 'locked' | 'unavailable' | 'regional' | null => {
  if (isPredictWalletLocked()) return 'locked';
  if (isPolymarketUnavailable()) return 'unavailable';
  if (isPolymarketEdgeBlocked()) return 'regional';
  return null;
};

export const usePredictListPause = (): {
  paused: boolean;
  error: Error | null;
} => {
  const reason = useSyncExternalStore(
    subscribePolymarketEdgeBlocked,
    getListPause,
  );
  const error = useMemo(
    () => (reason && reason !== 'locked' ? polymarketPauseError() : null),
    [reason],
  );
  return { paused: reason !== null, error };
};

/** Pauses reads on lock, regional blocks and failed eligibility checks. */
export const usePredictEdgeBlocked = (): boolean =>
  useSyncExternalStore(
    subscribePolymarketEdgeBlocked,
    arePolymarketReadsBlocked,
    arePolymarketReadsBlocked,
  );
