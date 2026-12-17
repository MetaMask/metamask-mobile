import { useSelector } from 'react-redux';
import { act } from '@testing-library/react-native';
import { renderHookWithRedux } from '#app/util/test/renderWithRedux';

interface CounterState {
  count: number;
}

describe('renderHookWithRedux', () => {
  it('reads preloaded state and updates after a real dispatch', () => {
    const { store, result } = renderHookWithRedux(
      () => useSelector((state: CounterState) => state.count),
      {
        reducer: (state: CounterState | undefined, action) => {
          const current = state ?? { count: 0 };
          return action.type === 'increment'
            ? { count: current.count + 1 }
            : current;
        },
        preloadedState: { count: 4 },
      },
    );

    expect(result.current).toBe(4);

    act(() => {
      store.dispatch({ type: 'increment' });
    });

    expect(result.current).toBe(5);
  });
});
