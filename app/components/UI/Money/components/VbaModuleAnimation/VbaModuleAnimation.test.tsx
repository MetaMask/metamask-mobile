import React from 'react';
import { act, render } from '@testing-library/react-native';
import { RiveErrorType, type RiveError } from '@rive-app/react-native';
import VbaModuleAnimation from './VbaModuleAnimation';
import { VbaModuleAnimationTestIds } from './VbaModuleAnimation.testIds';
import {
  VBA_MODULE_ARTBOARD_INTRO,
  VBA_MODULE_ARTBOARD_PARALLAX,
  VBA_MODULE_INTRO_DURATION_MS,
  VBA_MODULE_INTRO_HANDOVER_MARGIN_MS,
  VBA_MODULE_TRIGGER_INTRO,
} from './vbaModuleRiveConstants';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { useRiveParallaxTilt } from '../../hooks/useRiveParallaxTilt';
import { useRiveRevealTrigger } from '../../hooks/useRiveRevealTrigger';

jest.mock('../../hooks/useReduceMotion');
jest.mock('../../hooks/useRiveParallaxTilt');
jest.mock('../../hooks/useRiveRevealTrigger');

// The shared Nitro mock renders RiveView as a plain View and drops its props.
// This wrapper keeps the props of each mounted view, keyed by testID.
interface MockRiveViewRecordedProps {
  testID?: string;
  artboardName?: string;
  onError?: (error: RiveError) => void;
}
const mockRiveViewProps: Record<string, MockRiveViewRecordedProps> = {};

jest.mock('@rive-app/react-native', () => {
  const actual = jest.requireActual('@rive-app/react-native');
  const ReactActual = jest.requireActual('react');
  const MockRiveView = (props: { testID: string }) => {
    mockRiveViewProps[props.testID] = props;
    return ReactActual.createElement(actual.RiveView, props);
  };
  return { __esModule: true, ...actual, RiveView: MockRiveView };
});

let mockIsFocused = true;
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => mockIsFocused,
}));

const mockUseReduceMotion = jest.mocked(useReduceMotion);
const mockUseRiveParallaxTilt = jest.mocked(useRiveParallaxTilt);
const mockUseRiveRevealTrigger = jest.mocked(useRiveRevealTrigger);

const FALLBACK = { uri: 'fallback' };
const HANDOVER_MS =
  VBA_MODULE_INTRO_DURATION_MS + VBA_MODULE_INTRO_HANDOVER_MARGIN_MS;

const TILT_INSTANCE = { __tilt: true } as unknown as ReturnType<
  typeof useRiveParallaxTilt
>;

const renderAnimation = (mode: 'banner' | 'splash') =>
  render(<VbaModuleAnimation mode={mode} fallback={FALLBACK} />);

const lastTiltOptions = () => {
  const calls = mockUseRiveParallaxTilt.mock.calls;
  return calls[calls.length - 1]?.[1];
};

describe('VbaModuleAnimation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    mockIsFocused = true;
    Object.keys(mockRiveViewProps).forEach((key) => {
      delete mockRiveViewProps[key];
    });
    mockUseReduceMotion.mockReturnValue(false);
    mockUseRiveParallaxTilt.mockReturnValue(TILT_INSTANCE);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('Intro', () => {
    it('mounts the Intro artboard and enables the intro trigger', () => {
      const { getByTestId } = renderAnimation('banner');

      expect(getByTestId(VbaModuleAnimationTestIds.INTRO)).toBeOnTheScreen();
      expect(
        mockRiveViewProps[VbaModuleAnimationTestIds.INTRO]?.artboardName,
      ).toBe(VBA_MODULE_ARTBOARD_INTRO);
      expect(mockUseRiveRevealTrigger).toHaveBeenLastCalledWith(
        expect.objectContaining({
          triggerName: VBA_MODULE_TRIGGER_INTRO,
          artboardName: VBA_MODULE_ARTBOARD_INTRO,
          enabled: true,
        }),
      );
    });

    it('hides the static fallback once the Intro view is ready', () => {
      const { queryByTestId } = renderAnimation('splash');

      expect(
        queryByTestId(VbaModuleAnimationTestIds.FALLBACK),
      ).not.toBeOnTheScreen();
    });
  });

  describe('splash mode', () => {
    it('keeps the Intro and never mounts or enables the tilt artboard', () => {
      const { getByTestId, queryByTestId } = renderAnimation('splash');

      act(() => {
        jest.advanceTimersByTime(HANDOVER_MS * 3);
      });

      expect(getByTestId(VbaModuleAnimationTestIds.INTRO)).toBeOnTheScreen();
      expect(
        queryByTestId(VbaModuleAnimationTestIds.PARALLAX),
      ).not.toBeOnTheScreen();
      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: false }),
      );
    });
  });

  describe('banner mode', () => {
    it('mounts the tilt artboard hidden under the Intro and keeps tilt off', () => {
      const { getByTestId } = renderAnimation('banner');

      const tiltView = getByTestId(VbaModuleAnimationTestIds.PARALLAX);
      expect(
        mockRiveViewProps[VbaModuleAnimationTestIds.PARALLAX]?.artboardName,
      ).toBe(VBA_MODULE_ARTBOARD_PARALLAX);
      expect(tiltView).toHaveStyle({ opacity: 0 });
      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({
          artboardName: VBA_MODULE_ARTBOARD_PARALLAX,
          enabled: false,
        }),
      );
    });

    it('swaps the Intro for the tilt artboard after the Intro has played', () => {
      const { getByTestId, queryByTestId } = renderAnimation('banner');

      act(() => {
        jest.advanceTimersByTime(HANDOVER_MS - 1);
      });
      expect(getByTestId(VbaModuleAnimationTestIds.INTRO)).toBeOnTheScreen();

      act(() => {
        jest.advanceTimersByTime(1);
      });

      expect(
        queryByTestId(VbaModuleAnimationTestIds.INTRO),
      ).not.toBeOnTheScreen();
      expect(getByTestId(VbaModuleAnimationTestIds.PARALLAX)).not.toHaveStyle({
        opacity: 0,
      });
      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: true }),
      );
    });

    it('turns tilt off while the screen is not focused', () => {
      mockIsFocused = false;
      renderAnimation('banner');

      act(() => {
        jest.advanceTimersByTime(HANDOVER_MS);
      });

      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: false }),
      );
    });

    it('keeps the Intro on screen when the tilt artboard errors', () => {
      const { getByTestId } = renderAnimation('banner');

      act(() => {
        mockRiveViewProps[VbaModuleAnimationTestIds.PARALLAX]?.onError?.({
          message: 'tilt failed',
          type: RiveErrorType.IncorrectArtboardName,
        });
      });
      act(() => {
        jest.advanceTimersByTime(HANDOVER_MS);
      });

      expect(getByTestId(VbaModuleAnimationTestIds.INTRO)).toBeOnTheScreen();
    });
  });

  describe('fallbacks', () => {
    it.each(['banner', 'splash'] as const)(
      'renders only the static art in %s mode when Reduce Motion is on',
      (mode) => {
        mockUseReduceMotion.mockReturnValue(true);

        const { getByTestId, queryByTestId } = renderAnimation(mode);

        expect(
          getByTestId(VbaModuleAnimationTestIds.FALLBACK),
        ).toBeOnTheScreen();
        expect(
          queryByTestId(VbaModuleAnimationTestIds.INTRO),
        ).not.toBeOnTheScreen();
        expect(
          queryByTestId(VbaModuleAnimationTestIds.PARALLAX),
        ).not.toBeOnTheScreen();
      },
    );

    it('shows the static art when the Intro view reports an error', () => {
      const { getByTestId, queryByTestId } = renderAnimation('splash');

      act(() => {
        mockRiveViewProps[VbaModuleAnimationTestIds.INTRO]?.onError?.({
          message: 'boom',
          type: RiveErrorType.MalformedFile,
        });
      });

      expect(getByTestId(VbaModuleAnimationTestIds.FALLBACK)).toBeOnTheScreen();
      expect(
        queryByTestId(VbaModuleAnimationTestIds.INTRO),
      ).not.toBeOnTheScreen();
    });
  });
});
