import React from 'react';
import { StyleSheet } from 'react-native';
import { act, render, type RenderResult } from '@testing-library/react-native';
import { RiveErrorType, type RiveError } from '@rive-app/react-native';
import VbaModuleAnimation from './VbaModuleAnimation';
import { VbaModuleAnimationTestIds } from './VbaModuleAnimation.testIds';
import {
  VBA_MODULE_ARTBOARD_HEIGHT,
  VBA_MODULE_ARTBOARD_INTRO,
  VBA_MODULE_ARTBOARD_PARALLAX,
  VBA_MODULE_ARTBOARD_WIDTH,
  VBA_MODULE_ASPECT_RATIO,
  VBA_MODULE_INTRO_REVEAL_DELAY_MS,
} from './vbaModuleRiveConstants';
import { useReduceMotionState } from '../../hooks/useReduceMotion';
import {
  setParallaxRestPose,
  useRiveParallaxTilt,
} from '../../hooks/useRiveParallaxTilt';
import { CARD_TILT_DEADZONE } from '../../utils/parallax';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import { RIVE_LOAD_TIMEOUT_MS } from '../../hooks/useMountedRiveView';
import VbaModuleRive from '../../../../../animations/vbas_module_v1.riv';
import {
  getUseRiveViewMethods,
  mockRiveTriggerPropertyFire,
  __resetRiveMocks,
} from '../../../../../__mocks__/rive-app-react-native';

jest.mock('../../hooks/useReduceMotion');
jest.mock('../../hooks/useRiveParallaxTilt');
jest.mock('../../../../../util/deviceCapability');

// The shared Nitro mock renders RiveView as a plain View and drops its props.
// This wrapper keeps the props of each mounted view, keyed by testID.
interface MockRiveViewRecordedProps {
  testID?: string;
  artboardName?: string;
  style?: unknown;
  onError?: (error: RiveError) => void;
}
const mockRiveViewProps: Record<string, MockRiveViewRecordedProps> = {};
// Keeps the native view from resolving, so `riveViewRef` stays null.
let mockRiveViewNeverReady = false;
let mockRiveFileError: Error | null = null;
const mockUseRiveFileCalls: unknown[] = [];

jest.mock('@rive-app/react-native', () => {
  const actual = jest.requireActual('@rive-app/react-native');
  const ReactActual = jest.requireActual('react');
  const MockRiveView = (props: {
    testID: string;
    hybridRef: { f: (node: unknown) => void };
  }): React.ReactElement => {
    mockRiveViewProps[props.testID] = props;
    // The shared mock reports the view's own methods, while `useRive` holds
    // the hook's, so report those.
    const hybridRef = {
      f: (node: unknown): void => {
        props.hybridRef.f(
          node === null ? null : actual.getUseRiveViewMethods()[0],
        );
      },
    };
    return ReactActual.createElement(actual.RiveView, { ...props, hybridRef });
  };
  const useRive = (): ReturnType<typeof actual.useRive> => {
    const rive = actual.useRive();
    return mockRiveViewNeverReady ? { ...rive, riveViewRef: null } : rive;
  };
  const useRiveFile = (
    input?: unknown,
    options?: unknown,
  ): ReturnType<typeof actual.useRiveFile> => {
    mockUseRiveFileCalls.push(input);
    // Match the real hook's behavior when no input is provided.
    if (input == null) {
      return {
        riveFile: null,
        isLoading: false,
        error: new Error('No Rive file input provided.'),
      };
    }
    if (mockRiveFileError) {
      return {
        riveFile: null,
        isLoading: false,
        error: mockRiveFileError,
      };
    }
    return actual.useRiveFile(input, options);
  };
  return {
    __esModule: true,
    ...actual,
    RiveView: MockRiveView,
    useRive,
    useRiveFile,
  };
});

let mockIsFocused = true;
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: (): boolean => mockIsFocused,
}));

const mockUseReduceMotionState = jest.mocked(useReduceMotionState);
const mockUseRiveParallaxTilt = jest.mocked(useRiveParallaxTilt);
const mockSetParallaxRestPose = jest.mocked(setParallaxRestPose);

const FALLBACK = { uri: 'fallback' };

const TILT_INSTANCE = { __tilt: true } as unknown as ReturnType<
  typeof useRiveParallaxTilt
>;

const renderAnimation = (
  mode: 'banner' | 'splash',
  props: { playDelayMs?: number; artboardScale?: number } = {},
): RenderResult =>
  render(<VbaModuleAnimation mode={mode} fallback={FALLBACK} {...props} />);

/**
 * Advances fake time and lets the async preparation finish. The reveal timer
 * is scheduled after the preparation awaits, so the first timer tick is taken
 * on its own before the rest of the time is advanced.
 */
const advance = async (ms: number): Promise<void> => {
  await act(async () => {
    jest.advanceTimersByTime(0);
  });
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
};

const lastTiltOptions = ():
  | Parameters<typeof useRiveParallaxTilt>[1]
  | undefined => {
  const calls = mockUseRiveParallaxTilt.mock.calls;
  return calls[calls.length - 1]?.[1];
};

const lastTiltFile = (): unknown => {
  const calls = mockUseRiveParallaxTilt.mock.calls;
  return calls[calls.length - 1]?.[0];
};

describe('VbaModuleAnimation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    __resetRiveMocks();
    jest.useFakeTimers();
    mockIsFocused = true;
    mockRiveViewNeverReady = false;
    mockRiveFileError = null;
    mockUseRiveFileCalls.length = 0;
    jest.mocked(getHardwareTier).mockReturnValue('HIGH');
    Object.keys(mockRiveViewProps).forEach((key) => {
      delete mockRiveViewProps[key];
    });
    mockUseReduceMotionState.mockReturnValue(false);
    mockUseRiveParallaxTilt.mockReturnValue(TILT_INSTANCE);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('splash mode', () => {
    it('mounts only the Intro artboard', async () => {
      const { getByTestId, queryByTestId } = renderAnimation('splash');

      await advance(5000);

      expect(getByTestId(VbaModuleAnimationTestIds.INTRO)).toBeOnTheScreen();
      expect(
        mockRiveViewProps[VbaModuleAnimationTestIds.INTRO]?.artboardName,
      ).toBe(VBA_MODULE_ARTBOARD_INTRO);
      expect(
        queryByTestId(VbaModuleAnimationTestIds.PARALLAX),
      ).not.toBeOnTheScreen();
    });

    it('never loads or enables the tilt artboard', async () => {
      renderAnimation('splash');

      await advance(5000);

      expect(lastTiltFile()).toBeNull();
      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: false }),
      );
    });

    it('prepares the view, binds the instance, plays, then fires the trigger', async () => {
      renderAnimation('splash');

      await advance(0);

      const [methods] = getUseRiveViewMethods();
      expect(methods.awaitViewReady).toHaveBeenCalledTimes(1);
      expect(methods.reset).toHaveBeenCalledTimes(1);
      expect(methods.bindViewModelInstance).toHaveBeenCalledTimes(1);
      expect(methods.play).toHaveBeenCalledTimes(1);
      expect(mockRiveTriggerPropertyFire).toHaveBeenCalledTimes(1);
      expect(methods.reset.mock.invocationCallOrder[0]).toBeLessThan(
        methods.bindViewModelInstance.mock.invocationCallOrder[0],
      );
      expect(
        methods.bindViewModelInstance.mock.invocationCallOrder[0],
      ).toBeLessThan(methods.play.mock.invocationCallOrder[0]);
      expect(methods.play.mock.invocationCallOrder[0]).toBeLessThan(
        mockRiveTriggerPropertyFire.mock.invocationCallOrder[0],
      );
    });

    it('does not write the parallax rest pose', async () => {
      renderAnimation('splash');

      await advance(0);

      expect(mockSetParallaxRestPose).not.toHaveBeenCalled();
    });

    it('keeps the Intro invisible until a few frames after the trigger', async () => {
      const { getByTestId } = renderAnimation('splash');

      await advance(0);
      expect(getByTestId(VbaModuleAnimationTestIds.INTRO)).toHaveStyle({
        opacity: 0,
      });

      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);
      expect(getByTestId(VbaModuleAnimationTestIds.INTRO)).not.toHaveStyle({
        opacity: 0,
      });
    });

    it('waits for playDelayMs before starting', async () => {
      renderAnimation('splash', { playDelayMs: 220 });

      await advance(219);
      expect(mockRiveTriggerPropertyFire).not.toHaveBeenCalled();

      await advance(1);
      expect(mockRiveTriggerPropertyFire).toHaveBeenCalledTimes(1);
    });

    it('does not start while the screen is not focused', async () => {
      mockIsFocused = false;
      renderAnimation('splash');

      await advance(5000);

      expect(mockRiveTriggerPropertyFire).not.toHaveBeenCalled();
    });

    it('does not fire the trigger when the preparation fails', async () => {
      renderAnimation('splash');
      const [methods] = getUseRiveViewMethods();
      methods.play.mockRejectedValueOnce(new Error('play failed'));

      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);

      expect(mockRiveTriggerPropertyFire).not.toHaveBeenCalled();
    });

    it('fires the trigger again when focus returns', async () => {
      const { rerender } = renderAnimation('splash');
      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);
      mockIsFocused = false;
      rerender(<VbaModuleAnimation mode="splash" fallback={FALLBACK} />);
      mockIsFocused = true;
      rerender(<VbaModuleAnimation mode="splash" fallback={FALLBACK} />);

      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);

      expect(mockRiveTriggerPropertyFire).toHaveBeenCalledTimes(2);
    });
  });

  describe('banner mode', () => {
    it('mounts only the ParallaxInteraction artboard, with no handoff', async () => {
      const { getByTestId, queryByTestId } = renderAnimation('banner');

      await advance(5000);

      expect(getByTestId(VbaModuleAnimationTestIds.PARALLAX)).toBeOnTheScreen();
      expect(
        mockRiveViewProps[VbaModuleAnimationTestIds.PARALLAX]?.artboardName,
      ).toBe(VBA_MODULE_ARTBOARD_PARALLAX);
      expect(
        queryByTestId(VbaModuleAnimationTestIds.INTRO),
      ).not.toBeOnTheScreen();
      expect(
        mockRiveViewProps[VbaModuleAnimationTestIds.INTRO],
      ).toBeUndefined();
    });

    it('drives the ParallaxInteraction view model for the tilt', () => {
      renderAnimation('banner');

      expect(lastTiltFile()).not.toBeNull();
      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ artboardName: VBA_MODULE_ARTBOARD_PARALLAX }),
      );
    });

    it('does not fire the intro trigger, since the artboard plays it itself', async () => {
      renderAnimation('banner');

      await advance(5000);

      expect(mockRiveTriggerPropertyFire).not.toHaveBeenCalled();
    });

    it('resets, binds the instance, writes the rest pose, then plays', async () => {
      renderAnimation('banner');

      await advance(0);

      const [methods] = getUseRiveViewMethods();
      expect(methods.reset).toHaveBeenCalledTimes(1);
      expect(methods.bindViewModelInstance).toHaveBeenCalledWith(TILT_INSTANCE);
      expect(mockSetParallaxRestPose).toHaveBeenCalledWith(TILT_INSTANCE);
      expect(methods.play).toHaveBeenCalledTimes(1);
      expect(methods.reset.mock.invocationCallOrder[0]).toBeLessThan(
        methods.bindViewModelInstance.mock.invocationCallOrder[0],
      );
      expect(
        methods.bindViewModelInstance.mock.invocationCallOrder[0],
      ).toBeLessThan(mockSetParallaxRestPose.mock.invocationCallOrder[0]);
      expect(mockSetParallaxRestPose.mock.invocationCallOrder[0]).toBeLessThan(
        methods.play.mock.invocationCallOrder[0],
      );
    });

    it('keeps the tilt off until the instance is bound', async () => {
      renderAnimation('banner');
      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: false }),
      );

      await advance(0);

      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: true }),
      );
    });

    it('enables the tilt right after binding, without waiting for the entrance', async () => {
      renderAnimation('banner');

      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);

      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: true }),
      );
    });

    it('waits for playDelayMs before binding and tilting', async () => {
      renderAnimation('banner', { playDelayMs: 220 });

      await advance(219);
      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: false }),
      );

      await advance(1);
      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: true }),
      );
    });

    it('does not start or tilt while the screen is not focused', async () => {
      mockIsFocused = false;
      renderAnimation('banner');

      await advance(5000);

      const [methods] = getUseRiveViewMethods();
      expect(methods.play).not.toHaveBeenCalled();
      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: false }),
      );
    });

    it('stops the tilt sensor when focus is lost and keeps the view mounted', async () => {
      const { getByTestId, rerender } = renderAnimation('banner');
      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);

      mockIsFocused = false;
      rerender(<VbaModuleAnimation mode="banner" fallback={FALLBACK} />);

      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: false }),
      );
      expect(getByTestId(VbaModuleAnimationTestIds.PARALLAX)).toBeOnTheScreen();
    });

    it('replays the entrance and rebinds before tilting again when focus returns', async () => {
      const { rerender } = renderAnimation('banner');
      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);
      mockIsFocused = false;
      rerender(<VbaModuleAnimation mode="banner" fallback={FALLBACK} />);
      mockIsFocused = true;
      rerender(<VbaModuleAnimation mode="banner" fallback={FALLBACK} />);
      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: false }),
      );

      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);

      const [methods] = getUseRiveViewMethods();
      expect(methods.reset).toHaveBeenCalledTimes(2);
      expect(methods.bindViewModelInstance).toHaveBeenCalledTimes(2);
      expect(methods.play).toHaveBeenCalledTimes(2);
      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: true }),
      );
    });

    it('shapes the device tilt with the card deadzone', () => {
      renderAnimation('banner');
      const insideCardDeadzone = (CARD_TILT_DEADZONE * 0.9) ** 2;

      const shaped = lastTiltOptions()?.shapeTilt(insideCardDeadzone, 0, 60);

      expect(shaped).toEqual({ x: 0, y: 0 });
    });

    it('never enables the tilt when the preparation fails', async () => {
      const { getByTestId } = renderAnimation('banner');
      const [methods] = getUseRiveViewMethods();
      methods.play.mockRejectedValueOnce(new Error('play failed'));

      await advance(5000);

      expect(getByTestId(VbaModuleAnimationTestIds.FALLBACK)).toBeOnTheScreen();
      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: false }),
      );
    });

    describe('sizing', () => {
      it('fits the artboard aspect ratio when no height is given', () => {
        const { getByTestId } = renderAnimation('banner');

        expect(
          StyleSheet.flatten(
            getByTestId(VbaModuleAnimationTestIds.CONTAINER).props.style,
          ),
        ).toMatchObject({ aspectRatio: VBA_MODULE_ASPECT_RATIO });
        expect(VBA_MODULE_ASPECT_RATIO).toBeCloseTo(728 / 516);
      });

      it('draws the artboard at the given scale instead of fitting it to the box', () => {
        renderAnimation('banner', { artboardScale: 0.5 });

        expect(
          StyleSheet.flatten(
            mockRiveViewProps[VbaModuleAnimationTestIds.PARALLAX]?.style as
              | object
              | undefined,
          ),
        ).toMatchObject({
          width: VBA_MODULE_ARTBOARD_WIDTH * 0.5,
          height: VBA_MODULE_ARTBOARD_HEIGHT * 0.5,
        });
      });
    });
  });

  describe('fallbacks', () => {
    it.each(['banner', 'splash'] as const)(
      'renders only the static art in %s mode when Reduce Motion is on',
      async (mode) => {
        mockUseReduceMotionState.mockReturnValue(true);

        const { getByTestId, queryByTestId } = renderAnimation(mode);
        await advance(5000);

        expect(
          getByTestId(VbaModuleAnimationTestIds.FALLBACK),
        ).toBeOnTheScreen();
        expect(
          queryByTestId(VbaModuleAnimationTestIds.INTRO),
        ).not.toBeOnTheScreen();
        expect(
          queryByTestId(VbaModuleAnimationTestIds.PARALLAX),
        ).not.toBeOnTheScreen();
        expect(lastTiltOptions()).toEqual(
          expect.objectContaining({ enabled: false }),
        );
        expect(mockSetParallaxRestPose).not.toHaveBeenCalled();
      },
    );

    it('renders nothing, not the static art, while Reduce Motion is unresolved', () => {
      mockUseReduceMotionState.mockReturnValue(null);

      const { queryByTestId } = renderAnimation('banner');

      expect(
        queryByTestId(VbaModuleAnimationTestIds.FALLBACK),
      ).not.toBeOnTheScreen();
      expect(
        queryByTestId(VbaModuleAnimationTestIds.PARALLAX),
      ).not.toBeOnTheScreen();
    });

    it('shows the static art until the animation draws, and again when it restarts on focus', async () => {
      const { queryByTestId, rerender } = renderAnimation('banner');
      const fallback = (): ReturnType<typeof queryByTestId> =>
        queryByTestId(VbaModuleAnimationTestIds.FALLBACK);
      expect(fallback()).toBeOnTheScreen();

      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);
      expect(fallback()).not.toBeOnTheScreen();

      mockIsFocused = false;
      rerender(<VbaModuleAnimation mode="banner" fallback={FALLBACK} />);
      mockIsFocused = true;
      rerender(<VbaModuleAnimation mode="banner" fallback={FALLBACK} />);
      expect(fallback()).toBeOnTheScreen();
    });

    it('settles on the static art when the native view is not ready by the load timeout', async () => {
      mockRiveViewNeverReady = true;
      const { getByTestId, queryByTestId } = renderAnimation('banner');

      await advance(RIVE_LOAD_TIMEOUT_MS - 1);
      expect(getByTestId(VbaModuleAnimationTestIds.PARALLAX)).toBeOnTheScreen();

      await advance(1);
      await advance(5000);
      expect(getByTestId(VbaModuleAnimationTestIds.FALLBACK)).toBeOnTheScreen();
      expect(
        queryByTestId(VbaModuleAnimationTestIds.PARALLAX),
      ).not.toBeOnTheScreen();
      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: false }),
      );
    });

    it('does not apply the load timeout once the view is ready', async () => {
      const { getByTestId, queryByTestId } = renderAnimation('banner');

      await advance(RIVE_LOAD_TIMEOUT_MS * 2);

      expect(getByTestId(VbaModuleAnimationTestIds.PARALLAX)).toBeOnTheScreen();
      expect(
        queryByTestId(VbaModuleAnimationTestIds.FALLBACK),
      ).not.toBeOnTheScreen();
    });

    it.each(['banner', 'splash'] as const)(
      'renders only the static art in %s mode on LOW hardware',
      async (mode) => {
        jest.mocked(getHardwareTier).mockReturnValue('LOW');

        const { getByTestId, queryByTestId } = renderAnimation(mode);
        await advance(5000);

        expect(
          getByTestId(VbaModuleAnimationTestIds.FALLBACK),
        ).toBeOnTheScreen();
        expect(
          queryByTestId(VbaModuleAnimationTestIds.INTRO),
        ).not.toBeOnTheScreen();
        expect(
          queryByTestId(VbaModuleAnimationTestIds.PARALLAX),
        ).not.toBeOnTheScreen();
        expect(mockRiveTriggerPropertyFire).not.toHaveBeenCalled();
        expect(lastTiltOptions()).toEqual(
          expect.objectContaining({ enabled: false }),
        );
      },
    );

    it.each([
      ['banner', VbaModuleAnimationTestIds.PARALLAX],
      ['splash', VbaModuleAnimationTestIds.INTRO],
    ] as const)(
      'shows the static art in %s mode when the view reports an error',
      async (mode, viewTestId) => {
        const { getByTestId, queryByTestId } = renderAnimation(mode);

        await act(async () => {
          mockRiveViewProps[viewTestId]?.onError?.({
            message: 'boom',
            type: RiveErrorType.MalformedFile,
          });
        });

        expect(
          getByTestId(VbaModuleAnimationTestIds.FALLBACK),
        ).toBeOnTheScreen();
        expect(queryByTestId(viewTestId)).not.toBeOnTheScreen();
      },
    );

    it.each([
      ['reduce motion is unresolved', null, 'HIGH'],
      ['reduce motion is on', true, 'HIGH'],
      ['hardware tier is LOW', false, 'LOW'],
    ] as const)(
      'does not load the Rive file when %s',
      (_label, reduceMotion, hardwareTier) => {
        mockUseReduceMotionState.mockReturnValue(reduceMotion);
        jest.mocked(getHardwareTier).mockReturnValue(hardwareTier);

        renderAnimation('banner');

        expect(mockUseRiveFileCalls.length).toBeGreaterThan(0);
        expect(mockUseRiveFileCalls.every((arg) => arg === undefined)).toBe(
          true,
        );
      },
    );

    it('loads the Rive file only when Reduce Motion is off and hardware is not LOW', () => {
      renderAnimation('banner');

      expect(mockUseRiveFileCalls).toContain(VbaModuleRive);
      expect(mockUseRiveFileCalls.every((arg) => arg === VbaModuleRive)).toBe(
        true,
      );
    });

    it('shows the static art when loading the Rive file fails', () => {
      mockRiveFileError = new Error('load failed');

      const { getByTestId, queryByTestId } = renderAnimation('banner');

      expect(getByTestId(VbaModuleAnimationTestIds.FALLBACK)).toBeOnTheScreen();
      expect(
        queryByTestId(VbaModuleAnimationTestIds.PARALLAX),
      ).not.toBeOnTheScreen();
    });

    it('reads the hardware tier only once across re-renders', () => {
      const { rerender } = renderAnimation('banner');
      rerender(<VbaModuleAnimation mode="banner" fallback={FALLBACK} />);

      expect(getHardwareTier).toHaveBeenCalledTimes(1);
    });
  });
});
