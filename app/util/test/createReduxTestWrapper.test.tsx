import { useSelector } from 'react-redux';
import { act, renderHook } from '@testing-library/react-native';
import { createReduxTestWrapper } from '#app/util/test/createReduxTestWrapper';

it('reads preloaded state and updates when the supplied reducer handles an action', () => {
  const { store, wrapper } = createReduxTestWrapper(
    (state: number | undefined, action) =>
      (state ?? 0) + (action.type === 'increment' ? 1 : 0),
    4,
  );
  const { result } = renderHook(() => useSelector((state: number) => state), {
    wrapper,
  });

  expect(result.current).toBe(4);

  act(() => {
    store.dispatch({ type: 'increment' });
  });

  expect(result.current).toBe(5);
});
