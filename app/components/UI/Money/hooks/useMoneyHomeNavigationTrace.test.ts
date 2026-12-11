import { act, renderHook } from '@testing-library/react-native';
import { useMoneyHomeNavigationTrace } from './useMoneyHomeNavigationTrace';

jest.mock('@react-navigation/native', () => {
  let focusCallback: (() => void) | undefined;
  return {
    useFocusEffect: (callback: () => void) => {
      focusCallback = callback;
    },
    getFocusCallback: () => focusCallback,
  };
});

jest.mock('../navigation/moneyHomeNavigationTrace', () => ({
  completeMoneyHomeNavigationTrace: jest.fn(),
}));

const { completeMoneyHomeNavigationTrace: mockComplete } = jest.requireMock(
  '../navigation/moneyHomeNavigationTrace',
);
const { getFocusCallback } = jest.requireMock('@react-navigation/native');

describe('useMoneyHomeNavigationTrace', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('completes on the first layout and not on a later one', () => {
    const { result } = renderHook(() => useMoneyHomeNavigationTrace(false));

    act(() => result.current.onLayout());
    expect(mockComplete).toHaveBeenCalledWith({
      already_mounted: false,
      content_state: 'empty',
    });

    act(() => result.current.onLayout());
    expect(mockComplete).toHaveBeenCalledTimes(1);
  });

  it('completes as already mounted on a later focus with the current funded state', () => {
    const { result, rerender } = renderHook(
      ({ isFunded }) => useMoneyHomeNavigationTrace(isFunded),
      { initialProps: { isFunded: false } },
    );

    act(() => result.current.onLayout());
    mockComplete.mockClear();

    rerender({ isFunded: true });
    act(() => {
      getFocusCallback()?.();
    });

    expect(mockComplete).toHaveBeenCalledWith({
      already_mounted: true,
      content_state: 'filled',
    });
  });

  it('does not complete on focus before the first layout', () => {
    renderHook(() => useMoneyHomeNavigationTrace(true));

    act(() => {
      getFocusCallback()?.();
    });

    expect(mockComplete).not.toHaveBeenCalled();
  });
});
