import { act, renderHook } from '@testing-library/react-native';
import {
  markPolymarketEdgeBlocked,
  resetPolymarketEdgeBlockedForTesting,
} from '../providers/polymarket/edgeBlock';
import { usePredictEdgeBlocked } from './usePredictEdgeBlocked';

describe('usePredictEdgeBlocked', () => {
  afterEach(() => {
    resetPolymarketEdgeBlockedForTesting();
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
