import { useSyncExternalStore } from 'react';
import {
  isPolymarketEdgeBlocked,
  subscribePolymarketEdgeBlocked,
} from '../providers/polymarket/edgeBlock';

/**
 * Whether Polymarket is edge blocked (HTTP 451) right now. Once true,
 * background Predict reads such as homepage queries, price polling and live
 * price sockets stop, because every further request would fail the same way.
 *
 * The block lapses on its own after `POLYMARKET_EDGE_BLOCK_TTL_MS`, so leaving
 * the region recovers without restarting the app. The snapshot is a plain
 * boolean, so a re-render only happens when that boolean actually flips.
 *
 * @returns true while Polymarket is blocked for this network.
 */
export const usePredictEdgeBlocked = (): boolean =>
  useSyncExternalStore(
    subscribePolymarketEdgeBlocked,
    isPolymarketEdgeBlocked,
    isPolymarketEdgeBlocked,
  );
