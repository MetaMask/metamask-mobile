import { useCallback, useEffect, useRef } from 'react';
import { smoothParallaxTilt } from '../utils/parallax';

type TiltShaper = (tilt: number) => number;
type SmoothedTiltCallback = (
  x: number,
  y: number,
  hz: number,
) => { x: number; y: number };

/**
 * Maintains smoothed `{ x, y }` tilt state for `useRiveParallaxTilt` and
 * returns a referentially stable `shapeTilt` callback. Resets the stored tilt
 * to rest whenever `resetKey` changes, so a newly bound or remounted artboard
 * starts from rest rather than carrying a stale tilt value across.
 */
export function useSmoothedTiltShaper(
  shapeAxisTilt: TiltShaper,
  resetKey: unknown,
): SmoothedTiltCallback {
  // Kept in a ref rather than state so per-frame smoothing costs no re-renders.
  const smoothedTilt = useRef({ x: 0, y: 0 });

  useEffect(() => {
    smoothedTilt.current = { x: 0, y: 0 };
  }, [resetKey]);

  return useCallback(
    (x: number, y: number, hz: number) => {
      smoothedTilt.current = {
        x: smoothParallaxTilt(smoothedTilt.current.x, shapeAxisTilt(x), hz),
        y: smoothParallaxTilt(smoothedTilt.current.y, shapeAxisTilt(y), hz),
      };
      return smoothedTilt.current;
    },
    [shapeAxisTilt],
  );
}
