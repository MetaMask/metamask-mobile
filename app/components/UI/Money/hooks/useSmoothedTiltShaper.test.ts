import { renderHook } from '@testing-library/react-native';
import {
  PARALLAX_SMOOTHING_REFERENCE_HZ,
  smoothParallaxTilt,
} from '../utils/parallax';
import { useSmoothedTiltShaper } from './useSmoothedTiltShaper';

const identityShape = (tilt: number): number => tilt;

describe('useSmoothedTiltShaper', () => {
  it('shapes and smooths consecutive samples on both axes', () => {
    const doubleShape = (tilt: number): number => tilt * 2;
    const { result } = renderHook(() =>
      useSmoothedTiltShaper(doubleShape, 'key-1'),
    );

    const first = result.current(0.2, -0.1, PARALLAX_SMOOTHING_REFERENCE_HZ);
    expect(first.x).toBeCloseTo(
      smoothParallaxTilt(0, 0.4, PARALLAX_SMOOTHING_REFERENCE_HZ),
      10,
    );
    expect(first.y).toBeCloseTo(
      smoothParallaxTilt(0, -0.2, PARALLAX_SMOOTHING_REFERENCE_HZ),
      10,
    );

    const second = result.current(0.2, -0.1, PARALLAX_SMOOTHING_REFERENCE_HZ);
    expect(second.x).toBeCloseTo(
      smoothParallaxTilt(first.x, 0.4, PARALLAX_SMOOTHING_REFERENCE_HZ),
      10,
    );
    expect(second.y).toBeCloseTo(
      smoothParallaxTilt(first.y, -0.2, PARALLAX_SMOOTHING_REFERENCE_HZ),
      10,
    );
  });

  it('resets the smoothed tilt back to rest when resetKey changes', () => {
    const { result, rerender } = renderHook(
      (props: { resetKey: string }) =>
        useSmoothedTiltShaper(identityShape, props.resetKey),
      { initialProps: { resetKey: 'artboard-1' } },
    );

    result.current(1, -1, PARALLAX_SMOOTHING_REFERENCE_HZ);

    rerender({ resetKey: 'artboard-2' });

    const afterReset = result.current(0, 0, PARALLAX_SMOOTHING_REFERENCE_HZ);
    expect(afterReset).toEqual({ x: 0, y: 0 });
  });

  it('keeps the returned callback referentially stable across resetKey changes', () => {
    const { result, rerender } = renderHook(
      (props: { resetKey: boolean }) =>
        useSmoothedTiltShaper(identityShape, props.resetKey),
      { initialProps: { resetKey: true } },
    );

    const firstCallback = result.current;
    rerender({ resetKey: false });

    expect(result.current).toBe(firstCallback);
  });
});
