import React from 'react';
import { Platform, StyleSheet } from 'react-native';
import { act, render, type RenderResult } from '@testing-library/react-native';
import {
  RiveErrorType,
  type RiveError,
  type ViewModelInstance,
} from '@rive-app/react-native';
import VbaModuleAnimation from './VbaModuleAnimation';
import { VbaModuleAnimationTestIds } from './VbaModuleAnimation.testIds';
import {
  VBA_MODULE_ARTBOARD_HEIGHT,
  VBA_MODULE_ARTBOARD_INTRO,
  VBA_MODULE_ARTBOARD_PARALLAX,
  VBA_MODULE_ARTBOARD_WIDTH,
  VBA_MODULE_ASPECT_RATIO,
  VBA_MODULE_INTRO_REVEAL_DELAY_MS,
  VBA_MODULE_STATE_MACHINE,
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
  mockRiveTriggerPropertyFire,
  __getUseRiveFileCalls,
  __resetRiveMocks,
  __setRiveFileError,
} from '../../../../../__mocks__/rive-app-react-native';

jest.mock('../../hooks/useReduceMotion');
jest.mock('../../hooks/useRiveParallaxTilt');
jest.mock('../../../../../util/deviceCapability');

const mockLog = jest.fn();
jest.mock('@metamask/utils', () => ({
  ...jest.requireActual('@metamask/utils'),
  createProjectLogger:
    () =>
    (...args: unknown[]): void =>
      mockLog(...args),
}));

interface MockRiveViewRecordedProps {
  testID?: string;
  artboardName?: string;
  stateMachineName?: string;
  autoPlay?: boolean;
  dataBind?: unknown;
  style?: unknown;
  onError?: (error: RiveError) => void;
}

interface MockMountedRiveView {
  testID?: string;
  play: jest.Mock<Promise<void>, []>;
  reset: jest.Mock;
  bindViewModelInstance: jest.Mock;
  awaitViewReady: jest.Mock<Promise<boolean>, []>;
}

// The shared Nitro mock hands every view the same methods and drops its props.
// This wrapper records the props of the latest render per testID and gives
// each mount its own methods, so remounts can be counted.
const mockRiveViewProps: Record<string, MockRiveViewRecordedProps> = {};
const mockMountedViews: MockMountedRiveView[] = [];
const mockOnRiveViewMount = jest.fn();
// Keeps each native view from resolving awaitViewReady().
let mockRiveViewNeverReady = false;
// Hands each awaitViewReady() resolver to the test instead of resolving it.
let mockDeferViewReady = false;
const mockViewReadyResolvers: ((ready: boolean) => void)[] = [];
let mockPlayError: Error | null = null;

jest.mock('@rive-app/react-native', () => {
  const actual = jest.requireActual('@rive-app/react-native');
  const ReactActual = jest.requireActual('react');
  const MockRiveView = ({
    hybridRef,
    ...props
  }: MockRiveViewRecordedProps & {
    hybridRef: { f: (node: unknown) => void };
  }): React.ReactElement => {
    if (props.testID) {
      mockRiveViewProps[props.testID] = props;
    }
    const [methods] = ReactActual.useState(
      (): MockMountedRiveView => ({
        testID: props.testID,
        play: mockPlayError
          ? jest.fn().mockRejectedValue(mockPlayError)
          : jest.fn().mockResolvedValue(undefined),
        reset: jest.fn().mockResolvedValue(undefined),
        bindViewModelInstance: jest.fn(),
        awaitViewReady: jest.fn(async (): Promise<boolean> => {
          if (mockDeferViewReady) {
            return new Promise((resolve) => {
              mockViewReadyResolvers.push(resolve);
            });
          }
          return mockRiveViewNeverReady ? new Promise(() => undefined) : true;
        }),
      }),
    );
    ReactActual.useEffect(() => {
      mockMountedViews.push(methods);
      mockOnRiveViewMount(props.testID);
      hybridRef.f(methods);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return ReactActual.createElement(actual.RiveView, props);
  };
  // Readiness comes only from each view's own awaitViewReady().
  const useRive = (): ReturnType<typeof actual.useRive> => ({
    ...actual.useRive(),
    riveViewRef: undefined,
  });
  return {
    __esModule: true,
    ...actual,
    RiveView: MockRiveView,
    useRive,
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

const TILT_INSTANCE = { __tilt: true } as unknown as ViewModelInstance;

type Mode = 'banner' | 'splash';

const renderAnimation = (
  mode: Mode,
  props: { playDelayMs?: number; artboardScale?: number } = {},
): RenderResult =>
  render(<VbaModuleAnimation mode={mode} fallback={FALLBACK} {...props} />);

const rerenderFocused = (
  rerender: RenderResult['rerender'],
  mode: Mode,
  isFocused: boolean,
): void => {
  mockIsFocused = isFocused;
  rerender(<VbaModuleAnimation mode={mode} fallback={FALLBACK} />);
};

/**
 * Advances fake time after letting the native view resolve awaitViewReady().
 * The first tick runs on its own so the start timer is scheduled before the
 * rest of the time is advanced.
 */
const advance = async (ms: number): Promise<void> => {
  await act(async () => {
    jest.advanceTimersByTime(0);
  });
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
};

/** Lets a freshly mounted view resolve awaitViewReady() inside act(). */
const flushViewReady = async (): Promise<void> => {
  await act(async () => undefined);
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

const lastMountedView = (): MockMountedRiveView | undefined =>
  mockMountedViews[mockMountedViews.length - 1];

describe('VbaModuleAnimation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    __resetRiveMocks();
    jest.useFakeTimers();
    mockIsFocused = true;
    mockRiveViewNeverReady = false;
    mockDeferViewReady = false;
    mockViewReadyResolvers.length = 0;
    mockPlayError = null;
    mockMountedViews.length = 0;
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

  describe.each([
    ['banner', VbaModuleAnimationTestIds.PARALLAX],
    ['splash', VbaModuleAnimationTestIds.INTRO],
  ] as const)('%s mode lifecycle', (mode, viewTestId) => {
    it('binds the instance through RiveView and never resets or rebinds it', async () => {
      renderAnimation(mode);

      await advance(5000);

      const props = mockRiveViewProps[viewTestId];
      expect(props?.dataBind).toBeTruthy();
      expect(props?.autoPlay).toBe(true);
      expect(props?.stateMachineName).toBe(VBA_MODULE_STATE_MACHINE);
      expect(mockMountedViews).toHaveLength(1);
      expect(lastMountedView()?.reset).not.toHaveBeenCalled();
      expect(lastMountedView()?.bindViewModelInstance).not.toHaveBeenCalled();
    });

    it('mounts the view once on the first focus', async () => {
      const { rerender } = renderAnimation(mode);

      await advance(5000);
      rerender(<VbaModuleAnimation mode={mode} fallback={FALLBACK} />);
      await advance(5000);

      expect(mockOnRiveViewMount).toHaveBeenCalledTimes(1);
    });

    it('does not mount the view until the screen is focused, then mounts it once', async () => {
      mockIsFocused = false;
      const { queryByTestId, rerender } = renderAnimation(mode);
      await advance(5000);
      expect(queryByTestId(viewTestId)).not.toBeOnTheScreen();
      expect(mockOnRiveViewMount).not.toHaveBeenCalled();

      rerenderFocused(rerender, mode, true);
      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);

      expect(queryByTestId(viewTestId)).toBeOnTheScreen();
      expect(mockOnRiveViewMount).toHaveBeenCalledTimes(1);
      expect(queryByTestId(viewTestId)).not.toHaveStyle({ opacity: 0 });
    });

    it('remounts the view when focus returns', async () => {
      const { rerender } = renderAnimation(mode);
      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);

      rerenderFocused(rerender, mode, false);
      await advance(5000);
      expect(mockOnRiveViewMount).toHaveBeenCalledTimes(1);

      rerenderFocused(rerender, mode, true);
      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);

      expect(mockOnRiveViewMount).toHaveBeenCalledTimes(2);
    });

    it('gives the next focus return its own load attempt after a load timeout', async () => {
      mockRiveViewNeverReady = true;
      const { getByTestId, queryByTestId, rerender } = renderAnimation(mode);
      await advance(RIVE_LOAD_TIMEOUT_MS);
      expect(getByTestId(VbaModuleAnimationTestIds.FALLBACK)).toBeOnTheScreen();
      expect(queryByTestId(viewTestId)).not.toBeOnTheScreen();

      mockRiveViewNeverReady = false;
      rerenderFocused(rerender, mode, false);
      rerenderFocused(rerender, mode, true);
      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);

      expect(getByTestId(viewTestId)).not.toHaveStyle({ opacity: 0 });
      expect(
        queryByTestId(VbaModuleAnimationTestIds.FALLBACK),
      ).not.toBeOnTheScreen();
    });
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

    it('fires the intro trigger and then plays once playDelayMs has passed', async () => {
      renderAnimation('splash', { playDelayMs: 220 });

      await advance(219);
      expect(mockRiveTriggerPropertyFire).not.toHaveBeenCalled();
      expect(lastMountedView()?.play).not.toHaveBeenCalled();

      await advance(1);
      const play = lastMountedView()?.play;
      expect(mockRiveTriggerPropertyFire).toHaveBeenCalledTimes(1);
      expect(play).toHaveBeenCalledTimes(1);
      expect(
        mockRiveTriggerPropertyFire.mock.invocationCallOrder[0],
      ).toBeLessThan(play?.mock.invocationCallOrder[0] ?? 0);
    });

    it('logs a rejected play and still reveals the Intro', async () => {
      mockPlayError = new Error('play failed');
      const { getByTestId, queryByTestId } = renderAnimation('splash');

      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);

      expect(mockLog).toHaveBeenCalledWith(
        expect.stringContaining('play failed'),
      );
      expect(getByTestId(VbaModuleAnimationTestIds.INTRO)).not.toHaveStyle({
        opacity: 0,
      });
      expect(
        queryByTestId(VbaModuleAnimationTestIds.FALLBACK),
      ).not.toBeOnTheScreen();
    });

    it('does not write the parallax rest pose', async () => {
      const { rerender } = renderAnimation('splash');
      await advance(0);

      rerenderFocused(rerender, 'splash', false);
      rerenderFocused(rerender, 'splash', true);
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

    it('does not start while the screen is not focused', async () => {
      mockIsFocused = false;
      renderAnimation('splash');

      await advance(5000);

      expect(mockRiveTriggerPropertyFire).not.toHaveBeenCalled();
    });

    it('fires the trigger and plays again on the remounted view when focus returns', async () => {
      const { rerender } = renderAnimation('splash');
      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);
      const firstView = lastMountedView();

      rerenderFocused(rerender, 'splash', false);
      rerenderFocused(rerender, 'splash', true);
      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);

      const secondView = lastMountedView();
      expect(secondView).not.toBe(firstView);
      expect(mockRiveTriggerPropertyFire).toHaveBeenCalledTimes(2);
      expect(firstView?.play).toHaveBeenCalledTimes(1);
      expect(secondView?.play).toHaveBeenCalledTimes(1);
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

    it('drives the ParallaxInteraction view model for the tilt', async () => {
      renderAnimation('banner');
      await flushViewReady();

      expect(lastTiltFile()).not.toBeNull();
      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ artboardName: VBA_MODULE_ARTBOARD_PARALLAX }),
      );
    });

    it('binds the tilt instance through RiveView and does not play it imperatively', async () => {
      renderAnimation('banner');

      await advance(5000);

      expect(
        mockRiveViewProps[VbaModuleAnimationTestIds.PARALLAX]?.dataBind,
      ).toBe(TILT_INSTANCE);
      expect(lastMountedView()?.play).not.toHaveBeenCalled();
    });

    it('writes the rest pose on each new tilt instance before it is bound', async () => {
      renderAnimation('banner');
      await flushViewReady();

      lastTiltOptions()?.onInit?.(TILT_INSTANCE);

      expect(mockSetParallaxRestPose).toHaveBeenCalledWith(TILT_INSTANCE);
    });

    it('does not fire the intro trigger, since the artboard plays it itself', async () => {
      renderAnimation('banner');

      await advance(5000);

      expect(mockRiveTriggerPropertyFire).not.toHaveBeenCalled();
    });

    it('keeps the tilt off until the view is ready', async () => {
      renderAnimation('banner');
      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: false }),
      );

      await advance(0);

      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: true }),
      );
    });

    it('enables the tilt without waiting for the entrance', async () => {
      renderAnimation('banner');

      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);

      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: true }),
      );
    });

    it('waits for playDelayMs before tilting', async () => {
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

    it('does not mount or tilt while the screen is not focused', async () => {
      mockIsFocused = false;
      const { queryByTestId } = renderAnimation('banner');

      await advance(5000);

      expect(
        queryByTestId(VbaModuleAnimationTestIds.PARALLAX),
      ).not.toBeOnTheScreen();
      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: false }),
      );
    });

    it('stops the tilt sensor when focus is lost and keeps the view mounted', async () => {
      const { getByTestId, rerender } = renderAnimation('banner');
      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);

      rerenderFocused(rerender, 'banner', false);

      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: false }),
      );
      expect(getByTestId(VbaModuleAnimationTestIds.PARALLAX)).toBeOnTheScreen();
      expect(mockOnRiveViewMount).toHaveBeenCalledTimes(1);
    });

    it('writes the rest pose before remounting the view when focus returns', async () => {
      const { rerender } = renderAnimation('banner');
      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);
      expect(mockSetParallaxRestPose).not.toHaveBeenCalled();

      rerenderFocused(rerender, 'banner', false);
      rerenderFocused(rerender, 'banner', true);
      await advance(0);

      expect(mockSetParallaxRestPose).toHaveBeenCalledTimes(1);
      expect(mockSetParallaxRestPose).toHaveBeenCalledWith(TILT_INSTANCE);
      expect(mockOnRiveViewMount).toHaveBeenCalledTimes(2);
      expect(mockSetParallaxRestPose.mock.invocationCallOrder[0]).toBeLessThan(
        mockOnRiveViewMount.mock.invocationCallOrder[1],
      );
    });

    it('turns the tilt back on only once the remounted view is ready', async () => {
      const { rerender } = renderAnimation('banner');
      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);

      rerenderFocused(rerender, 'banner', false);
      rerenderFocused(rerender, 'banner', true);
      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: false }),
      );

      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);

      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: true }),
      );
    });

    it('starts the remounted view when focus returns before the first view is ready, even if the first resolves late', async () => {
      mockDeferViewReady = true;
      const { getByTestId, rerender } = renderAnimation('banner');
      await flushViewReady();
      rerenderFocused(rerender, 'banner', false);
      rerenderFocused(rerender, 'banner', true);
      await flushViewReady();
      expect(mockOnRiveViewMount).toHaveBeenCalledTimes(2);
      const [resolveFirst, resolveSecond] = mockViewReadyResolvers;

      await act(async () => {
        resolveSecond?.(true);
      });
      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);
      await act(async () => {
        resolveFirst?.(true);
      });
      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);

      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: true }),
      );
      expect(getByTestId(VbaModuleAnimationTestIds.PARALLAX)).not.toHaveStyle({
        opacity: 0,
      });
    });

    it('shapes the device tilt with the card deadzone', async () => {
      renderAnimation('banner');
      await flushViewReady();
      const insideCardDeadzone = (CARD_TILT_DEADZONE * 0.9) ** 2;

      const shaped = lastTiltOptions()?.shapeTilt(insideCardDeadzone, 0, 60);

      expect(shaped).toEqual({ x: 0, y: 0 });
    });

    describe('sizing', () => {
      it('fits the artboard aspect ratio when no height is given', async () => {
        const { getByTestId } = renderAnimation('banner');
        await flushViewReady();

        expect(
          StyleSheet.flatten(
            getByTestId(VbaModuleAnimationTestIds.CONTAINER).props.style,
          ),
        ).toMatchObject({ aspectRatio: VBA_MODULE_ASPECT_RATIO });
        expect(VBA_MODULE_ASPECT_RATIO).toBeCloseTo(728 / 516);
      });

      it('draws the artboard at the given scale instead of fitting it to the box', async () => {
        renderAnimation('banner', { artboardScale: 0.5 });
        await flushViewReady();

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

      rerenderFocused(rerender, 'banner', false);
      rerenderFocused(rerender, 'banner', true);
      expect(fallback()).toBeOnTheScreen();
      await flushViewReady();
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

    it('does not run the load timeout while the screen is blurred', async () => {
      mockRiveViewNeverReady = true;
      const { getByTestId, rerender } = renderAnimation('banner');
      await advance(RIVE_LOAD_TIMEOUT_MS - 1);

      rerenderFocused(rerender, 'banner', false);
      await advance(RIVE_LOAD_TIMEOUT_MS * 2);

      expect(getByTestId(VbaModuleAnimationTestIds.PARALLAX)).toBeOnTheScreen();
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

        const calls = __getUseRiveFileCalls();
        expect(calls.length).toBeGreaterThan(0);
        expect(calls.every((arg) => arg === undefined)).toBe(true);
      },
    );

    it('loads the Rive file only when Reduce Motion is off and hardware is not LOW', async () => {
      renderAnimation('banner');
      await flushViewReady();

      const calls = __getUseRiveFileCalls();
      expect(calls).toContain(VbaModuleRive);
      expect(calls.every((arg) => arg === VbaModuleRive)).toBe(true);
    });

    it('shows the static art when loading the Rive file fails', () => {
      __setRiveFileError(new Error('load failed'));

      const { getByTestId, queryByTestId } = renderAnimation('banner');

      expect(getByTestId(VbaModuleAnimationTestIds.FALLBACK)).toBeOnTheScreen();
      expect(
        queryByTestId(VbaModuleAnimationTestIds.PARALLAX),
      ).not.toBeOnTheScreen();
    });

    it('reads the hardware tier only once across re-renders', async () => {
      const { rerender } = renderAnimation('banner');
      rerender(<VbaModuleAnimation mode="banner" fallback={FALLBACK} />);
      await flushViewReady();

      expect(getHardwareTier).toHaveBeenCalledTimes(1);
    });
  });

  describe('Android focus retention', () => {
    const originalPlatformOs = Platform.OS;

    beforeEach(() => {
      Platform.OS = 'android';
    });

    afterEach(() => {
      Platform.OS = originalPlatformOs;
    });

    it('keeps a warm banner RiveView mounted on focus return without remounting', async () => {
      const { rerender, queryByTestId } = renderAnimation('banner');
      await flushViewReady();
      act(() => {
        jest.advanceTimersByTime(VBA_MODULE_INTRO_REVEAL_DELAY_MS);
      });
      expect(mockOnRiveViewMount).toHaveBeenCalledTimes(1);
      expect(
        queryByTestId(VbaModuleAnimationTestIds.FALLBACK),
      ).not.toBeOnTheScreen();

      mockIsFocused = false;
      rerender(<VbaModuleAnimation mode="banner" fallback={FALLBACK} />);
      mockIsFocused = true;
      rerender(<VbaModuleAnimation mode="banner" fallback={FALLBACK} />);

      expect(mockOnRiveViewMount).toHaveBeenCalledTimes(1);
      expect(
        queryByTestId(VbaModuleAnimationTestIds.FALLBACK),
      ).not.toBeOnTheScreen();
      expect(mockUseRiveParallaxTilt).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({ enabled: true }),
      );
    });

    it('still remounts on focus return after a load timeout on Android', async () => {
      mockRiveViewNeverReady = true;
      const { rerender } = renderAnimation('banner');
      act(() => {
        jest.advanceTimersByTime(RIVE_LOAD_TIMEOUT_MS);
      });
      expect(mockOnRiveViewMount).toHaveBeenCalledTimes(1);

      mockRiveViewNeverReady = false;
      mockIsFocused = false;
      rerender(<VbaModuleAnimation mode="banner" fallback={FALLBACK} />);
      mockIsFocused = true;
      rerender(<VbaModuleAnimation mode="banner" fallback={FALLBACK} />);
      await flushViewReady();

      expect(mockOnRiveViewMount).toHaveBeenCalledTimes(2);
    });
  });
});
