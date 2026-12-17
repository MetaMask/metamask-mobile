import { act, renderHook } from '@testing-library/react-native';
import {
  markPolymarketEdgeBlocked,
  beginPolymarketSession,
  setPolymarketUnavailable,
  resetPolymarketEdgeBlockedForTesting,
} from '../providers/polymarket/edgeBlock';
import { usePredictEdgeBlocked } from './usePredictEdgeBlocked';

describe('usePredictEdgeBlocked', () => {
  afterEach(() => {
    resetPolymarketEdgeBlockedForTesting();
  });

  it('does not report a pending first check as a connection failure', () => {
    beginPolymarketSession();
    const { result } = renderHook(() => usePredictEdgeBlocked());
    expect(result.current).toBe(false);
    act(() => setPolymarketUnavailable(true));
    expect(result.current).toBe(true);
  });

  it('re-renders with true once Polymarket is edge blocked', () => {
    const { result } = renderHook(() => usePredictEdgeBlocked());

    expect(result.current).toBe(false);

    act(() => {
      markPolymarketEdgeBlocked();
    });

    expect(result.current).toBe(true);
  });
});
