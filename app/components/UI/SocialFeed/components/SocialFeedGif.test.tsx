import React from 'react';
import { Animated, StyleSheet } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../util/deviceCapability';
import SocialFeedGif, { clampGifAspectRatio } from './SocialFeedGif';

jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual('react-native-reanimated'),
  useReducedMotion: jest.fn(),
}));
jest.mock('../../../../hooks/useNetworkTier', () => ({
  useNetworkTier: jest.fn(),
}));
jest.mock('../../../../util/deviceCapability', () => ({
  getHardwareTier: jest.fn(),
}));

const getAspectRatio = (testID: string): number | undefined =>
  StyleSheet.flatten(screen.getByTestId(testID).props.style).aspectRatio;

const loadGif = (): void => {
  fireEvent(screen.getByTestId('gif'), 'load', {
    nativeEvent: { source: { width: 400, height: 300 } },
  });
};

describe('clampGifAspectRatio', () => {
  it('keeps a landscape ratio', () => {
    expect(clampGifAspectRatio(1600, 900)).toBeCloseTo(16 / 9);
  });

  it('stops tall GIFs at 4:5', () => {
    expect(clampGifAspectRatio(300, 900)).toBe(4 / 5);
  });

  it('falls back to square for a missing size', () => {
    expect(clampGifAspectRatio(0, 0)).toBe(1);
  });
});

describe('SocialFeedGif', () => {
  beforeEach(() => {
    jest.mocked(useReducedMotion).mockReturnValue(true);
    jest.mocked(useNetworkTier).mockReturnValue(null);
    jest.mocked(getHardwareTier).mockReturnValue('MID');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('starts square and takes the GIF ratio once it loads', () => {
    render(<SocialFeedGif uri="https://static.klipy.com/a.gif" testID="gif" />);

    expect(getAspectRatio('gif')).toBe(1);

    fireEvent(screen.getByTestId('gif'), 'load', {
      nativeEvent: { source: { width: 400, height: 300 } },
    });

    expect(getAspectRatio('gif')).toBeCloseTo(4 / 3);
  });

  it('drops the decoded image off screen and keeps the measured frame', () => {
    const uri = 'https://static.klipy.com/c.gif';
    const { rerender } = render(<SocialFeedGif uri={uri} testID="gif" />);
    fireEvent(screen.getByTestId('gif'), 'load', {
      nativeEvent: { source: { width: 400, height: 300 } },
    });

    rerender(<SocialFeedGif uri={uri} testID="gif" visible={false} />);

    expect(screen.getByTestId('gif').props.source).toBeUndefined();
    expect(getAspectRatio('gif')).toBeCloseTo(4 / 3);
  });

  it('reuses a measured ratio on the next mount', () => {
    const uri = 'https://static.klipy.com/b.gif';
    const { unmount } = render(<SocialFeedGif uri={uri} testID="gif" />);
    fireEvent(screen.getByTestId('gif'), 'load', {
      nativeEvent: { source: { width: 1600, height: 900 } },
    });
    unmount();

    render(<SocialFeedGif uri={uri} testID="gif" />);

    expect(getAspectRatio('gif')).toBeCloseTo(16 / 9);
  });

  it('shows a skeleton while the GIF is loading', () => {
    render(<SocialFeedGif uri="https://static.klipy.com/d.gif" testID="gif" />);

    expect(screen.getByTestId('gif-skeleton')).toBeOnTheScreen();
  });

  it('disables the native fade for the skeleton-to-GIF handoff', () => {
    const uri = 'https://static.klipy.com/no-fade.gif';

    render(<SocialFeedGif uri={uri} testID="gif" />);

    expect(screen.getByTestId('gif')).toHaveProp('fadeDuration', 0);
  });

  it('hides the skeleton immediately with Reduce Motion on', () => {
    const timing = jest.spyOn(Animated, 'timing');
    render(<SocialFeedGif uri="https://static.klipy.com/g.gif" testID="gif" />);

    loadGif();

    expect(screen.queryByTestId('gif-skeleton')).not.toBeOnTheScreen();
    expect(timing).not.toHaveBeenCalled();
  });

  describe('skeleton fade', () => {
    const uri = 'https://static.klipy.com/fade.gif';
    const start = jest.fn<
      void,
      Parameters<Animated.CompositeAnimation['start']>
    >();
    const stop = jest.fn();

    beforeEach(() => {
      jest.mocked(useReducedMotion).mockReturnValue(false);
      start.mockClear();
      stop.mockClear();
      jest.spyOn(Animated, 'timing').mockReturnValue({
        start,
        stop,
        reset: jest.fn(),
      });
    });

    it('starts a 150 ms native fade when the GIF loads', () => {
      render(<SocialFeedGif uri={uri} testID="gif" />);

      loadGif();

      expect(Animated.timing).toHaveBeenCalledWith(
        expect.any(Animated.Value),
        expect.objectContaining({
          toValue: 0,
          duration: 150,
          useNativeDriver: true,
          isInteraction: false,
        }),
      );
    });

    it('keeps the skeleton mounted while fading', () => {
      render(<SocialFeedGif uri={uri} testID="gif" />);

      loadGif();

      expect(screen.getByTestId('gif-skeleton')).toBeOnTheScreen();
    });

    it('removes the skeleton when the fade finishes', async () => {
      render(<SocialFeedGif uri={uri} testID="gif" />);
      loadGif();

      await act(async () => {
        start.mock.calls[0][0]?.({ finished: true });
      });

      expect(screen.queryByTestId('gif-skeleton')).not.toBeOnTheScreen();
    });

    it('uses a 100 ms fade on low-tier hardware on slow cellular', () => {
      jest.mocked(getHardwareTier).mockReturnValue('LOW');
      jest.mocked(useNetworkTier).mockReturnValue('SLOW_CELLULAR');
      render(<SocialFeedGif uri={uri} testID="gif" />);

      loadGif();

      expect(Animated.timing).toHaveBeenCalledWith(
        expect.any(Animated.Value),
        expect.objectContaining({ duration: 100 }),
      );
    });

    it('stops the fade when the GIF is hidden', () => {
      const { rerender } = render(<SocialFeedGif uri={uri} testID="gif" />);
      loadGif();

      rerender(<SocialFeedGif uri={uri} testID="gif" visible={false} />);

      expect(stop).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId('gif-skeleton')).not.toBeOnTheScreen();
    });
  });

  it('hides the skeleton when the GIF fails to load', () => {
    render(<SocialFeedGif uri="https://static.klipy.com/e.gif" testID="gif" />);

    fireEvent(screen.getByTestId('gif'), 'error');

    expect(screen.queryByTestId('gif-skeleton')).not.toBeOnTheScreen();
  });

  it('shows the skeleton again when the URI changes', () => {
    const { rerender } = render(
      <SocialFeedGif uri="https://static.klipy.com/f1.gif" testID="gif" />,
    );
    fireEvent(screen.getByTestId('gif'), 'load', {
      nativeEvent: { source: { width: 400, height: 300 } },
    });

    rerender(
      <SocialFeedGif uri="https://static.klipy.com/f2.gif" testID="gif" />,
    );

    expect(screen.getByTestId('gif-skeleton')).toBeOnTheScreen();
  });

  it('shows the skeleton when returning to the first GIF before the second loads', () => {
    const first = (
      <SocialFeedGif uri="https://static.klipy.com/first.gif" testID="gif" />
    );
    const { rerender } = render(first);
    fireEvent(screen.getByTestId('gif'), 'load', {
      nativeEvent: { source: { width: 400, height: 300 } },
    });

    rerender(
      <SocialFeedGif uri="https://static.klipy.com/second.gif" testID="gif" />,
    );
    rerender(first);

    expect(screen.getByTestId('gif-skeleton')).toBeOnTheScreen();
  });

  it('shows the skeleton again when the GIF is hidden and then visible', () => {
    const uri = 'https://static.klipy.com/h.gif';
    const { rerender } = render(<SocialFeedGif uri={uri} testID="gif" />);
    fireEvent(screen.getByTestId('gif'), 'load', {
      nativeEvent: { source: { width: 400, height: 300 } },
    });

    rerender(<SocialFeedGif uri={uri} testID="gif" visible={false} />);
    rerender(<SocialFeedGif uri={uri} testID="gif" visible />);

    expect(screen.getByTestId('gif-skeleton')).toBeOnTheScreen();
  });
});
