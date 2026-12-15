import { useSyncExternalStore } from 'react';
import {
  arePolymarketReadsBlocked,
  subscribePolymarketEdgeBlocked,
} from '../providers/polymarket/edgeBlock';

/** Pauses reads on lock, regional blocks and failed eligibility checks. */
export const usePredictEdgeBlocked = (): boolean =>
  useSyncExternalStore(
    subscribePolymarketEdgeBlocked,
    arePolymarketReadsBlocked,
    arePolymarketReadsBlocked,
  );
