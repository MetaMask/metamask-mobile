import { act, renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';
import {
  useAppLifecycleState,
  useOnAppBackground,
  useOnAppForeground,
} from '.';
import { createFakeAppLifecycle } from './testUtils';

describe('app lifecycle hooks', () => {
  const lifecycle = createFakeAppLifecycle();

  beforeEach(() => {
    (AppState.addEventListener as jest.Mock).mockImplementation(() => ({
      remove: jest.fn(),
    }));
    lifecycle.reset('active');
  });

  describe('useAppLifecycleState', () => {
    it('returns the current normalized state and updates on transitions', () => {
      const { result } = renderHook(() => useAppLifecycleState());
      expect(result.current).toBe('active');

      act(() => {
        lifecycle.inactive();
      });
      expect(result.current).toBe('inactive');

      act(() => {
        lifecycle.background();
      });
      expect(result.current).toBe('background');

      act(() => {
        lifecycle.foreground();
      });
      expect(result.current).toBe('active');
    });
  });

  describe('useOnAppForeground', () => {
    it('ignores cold start by default and runs on resume', () => {
      const handler = jest.fn();
      renderHook(() => useOnAppForeground(handler));

      expect(handler).not.toHaveBeenCalled();

      act(() => {
        lifecycle.background();
        lifecycle.foreground();
      });

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith('resume');
    });

    it('runs on cold start when includeColdStart is true', () => {
      const handler = jest.fn();
      renderHook(() => useOnAppForeground(handler, { includeColdStart: true }));

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith('cold-start');

      act(() => {
        lifecycle.background();
        lifecycle.foreground();
      });

      expect(handler).toHaveBeenCalledTimes(2);
      expect(handler).toHaveBeenLastCalledWith('resume');
    });

    it('does not treat inactive -> active as a foreground event', () => {
      const handler = jest.fn();
      renderHook(() => useOnAppForeground(handler));

      act(() => {
        lifecycle.inactive();
        lifecycle.foreground();
      });

      expect(handler).not.toHaveBeenCalled();
    });

    it('does not deliver cold start to a subscriber mounted after background', () => {
      act(() => {
        lifecycle.background();
        lifecycle.foreground();
      });

      const handler = jest.fn();
      renderHook(() => useOnAppForeground(handler, { includeColdStart: true }));

      expect(handler).not.toHaveBeenCalled();
    });

    it('calls the latest handler without resubscribing on foreground', () => {
      const first = jest.fn();
      const second = jest.fn();
      const { rerender } = renderHook(
        ({ handler }) => useOnAppForeground(handler),
        { initialProps: { handler: first } },
      );

      rerender({ handler: second });

      act(() => {
        lifecycle.background();
        lifecycle.foreground();
      });

      expect(first).not.toHaveBeenCalled();
      expect(second).toHaveBeenCalledWith('resume');
    });

    it('stops handling after unmount', () => {
      const handler = jest.fn();
      const { unmount } = renderHook(() => useOnAppForeground(handler));

      unmount();

      act(() => {
        lifecycle.background();
        lifecycle.foreground();
      });

      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe('useOnAppBackground', () => {
    it('runs on entering background from active or inactive, once per background', () => {
      const handler = jest.fn();
      renderHook(() => useOnAppBackground(handler));

      act(() => {
        lifecycle.inactive();
      });
      expect(handler).not.toHaveBeenCalled();

      act(() => {
        lifecycle.background();
      });
      expect(handler).toHaveBeenCalledTimes(1);

      act(() => {
        lifecycle.background();
      });
      expect(handler).toHaveBeenCalledTimes(1);

      act(() => {
        lifecycle.foreground();
        lifecycle.background();
      });
      expect(handler).toHaveBeenCalledTimes(2);
    });

    it('runs on Android active -> background', () => {
      const handler = jest.fn();
      renderHook(() => useOnAppBackground(handler));

      act(() => {
        lifecycle.background();
      });

      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('stops handling after unmount', () => {
      const handler = jest.fn();
      const { unmount } = renderHook(() => useOnAppBackground(handler));

      unmount();

      act(() => {
        lifecycle.background();
      });

      expect(handler).not.toHaveBeenCalled();
    });
  });
});
