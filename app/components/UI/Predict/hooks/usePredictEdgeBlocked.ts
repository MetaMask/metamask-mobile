import { useSyncExternalStore } from 'react';
import {
  isPolymarketEdgeBlocked,
  subscribePolymarketEdgeBlocked,
} from '../providers/polymarket/edgeBlock';

/**
 * Whether Polymarket has been edge blocked (HTTP 451) this session. Once true,
 * background Predict reads such as homepage queries, price polling and live
 * price sockets stop, because every further request would fail the same way.
 *
 * @returns true after the first edge-blocked Polymarket response.
 */
export const usePredictEdgeBlocked = (): boolean =>
  useSyncExternalStore(
    subscribePolymarketEdgeBlocked,
    isPolymarketEdgeBlocked,
    isPolymarketEdgeBlocked,
  );
