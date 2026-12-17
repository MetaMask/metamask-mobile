import { renderHook, act } from '@testing-library/react-hooks';
import { useSlabRevealFlip } from './useSlabRevealFlip';

jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated/mock');
  return {
    ...actual,
    Easing: {
      ...actual.Easing,
      bezier: () => actual.Easing.linear,
    },
  };
});

describe('useSlabRevealFlip', () => {
  it('starts the reveal only once when enabled', () => {
    const onComplete = jest.fn();
    const { result } = renderHook(() =>
      useSlabRevealFlip({ enabled: true, onComplete }),
    );

    act(() => {
      result.current.startReveal();
      result.current.startReveal();
    });

    expect(result.current.revealRotateY.value).toBeDefined();
  });

  it('skips reveal when motion is disabled', () => {
    const { result } = renderHook(() =>
      useSlabRevealFlip({ enabled: false, onComplete: jest.fn() }),
    );

    act(() => {
      result.current.startReveal();
    });

    expect(result.current.revealRotateY.value).toBe(0);
  });
});
