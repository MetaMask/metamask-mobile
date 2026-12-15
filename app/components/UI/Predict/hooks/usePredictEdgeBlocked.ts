import { useSyncExternalStore } from 'react';
import {
  arePolymarketRequestsPaused,
  subscribePolymarketEdgeBlocked,
} from '../providers/polymarket/edgeBlock';

/** Pauses reads on lock, regional blocks and failed eligibility checks. */
export const usePredictEdgeBlocked = (): boolean =>
  useSyncExternalStore(
    subscribePolymarketEdgeBlocked,
    arePolymarketRequestsPaused,
    arePolymarketRequestsPaused,
  );
