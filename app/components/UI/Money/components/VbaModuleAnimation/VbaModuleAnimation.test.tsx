import React from 'react';
import { act, render, type RenderResult } from '@testing-library/react-native';
import { RiveErrorType, type RiveError } from '@rive-app/react-native';
import VbaModuleAnimation from './VbaModuleAnimation';
import { VbaModuleAnimationTestIds } from './VbaModuleAnimation.testIds';
import {
  VBA_MODULE_ARTBOARD_INTRO,
  VBA_MODULE_ARTBOARD_PARALLAX,
  VBA_MODULE_HANDOFF_FADE_MS,
  VBA_MODULE_HANDOFF_SETTLE_MS,
  VBA_MODULE_INTRO_DURATION_MS,
  VBA_MODULE_INTRO_REVEAL_DELAY_MS,
} from './vbaModuleRiveConstants';
import { useReduceMotionState } from '../../hooks/useReduceMotion';
import { useRiveParallaxTilt } from '../../hooks/useRiveParallaxTilt';
import { CARD_TILT_DEADZONE } from '../../utils/parallax';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import { RIVE_LOAD_TIMEOUT_MS } from '../MoneyNextBestActionParallax/MoneyNextBestActionParallax';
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
  onError?: (error: RiveError) => void;
}
const mockRiveViewProps: Record<string, MockRiveViewRecordedProps> = {};
// Keeps the native view from resolving, so `riveViewRef` stays null.
let mockRiveViewNeverReady = false;
const mockDisposedViews = new Set<string>();
// How long a tilt view mounted after a disposed one takes to be ready.
let mockTiltReadyMs = 1;

jest.mock('@rive-app/react-native', () => {
  const actual = jest.requireActual('@rive-app/react-native');
  const ReactActual = jest.requireActual('react');
  const MockRiveView = (props: {
    testID: string;
    hybridRef: { f: (node: unknown) => void };
  }): React.ReactElement => {
    mockRiveViewProps[props.testID] = props;
    // The shared mock reports the view's own methods, while `useRive` holds
    // the hook's, so report those. Like the real view, an unmounted one is
    // disposed (its native methods stop working), `useRive` keeps pointing at
    // it, and the next view takes a moment to be ready.
    const hookMethods = (): { awaitViewReady: jest.Mock } =>
      actual.getUseRiveViewMethods()[
        props.testID === 'vba-module-animation-intro' ? 0 : 1
      ];
    ReactActual.useEffect(
      () => (): void => {
        mockDisposedViews.add(props.testID);
        hookMethods().awaitViewReady.mockRejectedValue(
          new TypeError('view disposed'),
        );
      },
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [],
    );
    const report = (): void => {
      hookMethods().awaitViewReady.mockResolvedValue(undefined);
      mockDisposedViews.delete(props.testID);
      props.hybridRef.f(hookMethods());
    };
    const hybridRef = {
      f: (node: unknown): void => {
        if (node === null) {
          props.hybridRef.f(null);
        } else if (mockDisposedViews.has(props.testID)) {
          setTimeout(
            report,
            props.testID === 'vba-module-animation-parallax'
              ? mockTiltReadyMs
              : 1,
          );
        } else {
          report();
        }
      },
    };
    return ReactActual.createElement(actual.RiveView, { ...props, hybridRef });
  };
  const useRive = (): ReturnType<typeof actual.useRive> => {
    const rive = actual.useRive();
    return mockRiveViewNeverReady ? { ...rive, riveViewRef: null } : rive;
  };
  return { __esModule: true, ...actual, RiveView: MockRiveView, useRive };
});

let mockIsFocused = true;
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: (): boolean => mockIsFocused,
}));

const mockUseReduceMotionState = jest.mocked(useReduceMotionState);
const mockUseRiveParallaxTilt = jest.mocked(useRiveParallaxTilt);

const FALLBACK = { uri: 'fallback' };
const HANDOFF_MS = VBA_MODULE_HANDOFF_SETTLE_MS + VBA_MODULE_HANDOFF_FADE_MS;

const TILT_INSTANCE = { __tilt: true } as unknown as ReturnType<
  typeof useRiveParallaxTilt
>;

const renderAnimation = (
  mode: 'banner' | 'splash',
  props: { playDelayMs?: number } = {},
): RenderResult =>
  render(<VbaModuleAnimation mode={mode} fallback={FALLBACK} {...props} />);

/**
 * Advances fake time and lets the async Intro preparation finish. The Intro
 * timers are scheduled after the preparation awaits, so the first timer tick
 * is taken on its own before the rest of the time is advanced.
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

describe('VbaModuleAnimation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    __resetRiveMocks();
    jest.useFakeTimers();
    mockIsFocused = true;
    mockRiveViewNeverReady = false;
    mockDisposedViews.clear();
    mockTiltReadyMs = 1;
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

  describe('Intro', () => {
    it('mounts the Intro artboard', () => {
      const { getByTestId } = renderAnimation('banner');

      expect(getByTestId(VbaModuleAnimationTestIds.INTRO)).toBeOnTheScreen();
      expect(
        mockRiveViewProps[VbaModuleAnimationTestIds.INTRO]?.artboardName,
      ).toBe(VBA_MODULE_ARTBOARD_INTRO);
    });

    it('prepares the view, binds the instance, plays, then fires the trigger', async () => {
      renderAnimation('splash');

      await advance(0);

      const [introMethods] = getUseRiveViewMethods();
      expect(introMethods.awaitViewReady).toHaveBeenCalledTimes(1);
      expect(introMethods.reset).toHaveBeenCalledTimes(1);
      expect(introMethods.bindViewModelInstance).toHaveBeenCalledTimes(1);
      expect(introMethods.play).toHaveBeenCalledTimes(1);
      expect(mockRiveTriggerPropertyFire).toHaveBeenCalledTimes(1);
      expect(introMethods.reset.mock.invocationCallOrder[0]).toBeLessThan(
        introMethods.bindViewModelInstance.mock.invocationCallOrder[0],
      );
      expect(
        introMethods.bindViewModelInstance.mock.invocationCallOrder[0],
      ).toBeLessThan(introMethods.play.mock.invocationCallOrder[0]);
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
      renderAnimation('banner');

      await advance(VBA_MODULE_INTRO_DURATION_MS * 2);

      expect(mockRiveTriggerPropertyFire).not.toHaveBeenCalled();
      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: false }),
      );
    });
  });

  describe('splash mode', () => {
    it('keeps the Intro and never mounts or enables the tilt artboard', async () => {
      const { getByTestId, queryByTestId } = renderAnimation('splash');

      await advance(VBA_MODULE_INTRO_DURATION_MS * 3);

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
    it('keeps tilt off and unmounted while the Intro plays', async () => {
      const { queryByTestId } = renderAnimation('banner');

      await advance(VBA_MODULE_INTRO_DURATION_MS - 1);

      expect(
        queryByTestId(VbaModuleAnimationTestIds.PARALLAX),
      ).not.toBeOnTheScreen();
      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({
          artboardName: VBA_MODULE_ARTBOARD_PARALLAX,
          enabled: false,
        }),
      );
    });

    it('mounts the tilt artboard once the Intro has played', async () => {
      const { getByTestId } = renderAnimation('banner');

      await advance(VBA_MODULE_INTRO_DURATION_MS);

      expect(getByTestId(VbaModuleAnimationTestIds.PARALLAX)).toBeOnTheScreen();
      expect(
        mockRiveViewProps[VbaModuleAnimationTestIds.PARALLAX]?.artboardName,
      ).toBe(VBA_MODULE_ARTBOARD_PARALLAX);
      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: true }),
      );
    });

    it('removes the Intro only after the tilt artboard has faded in', async () => {
      const { getByTestId, queryByTestId } = renderAnimation('banner');

      await advance(VBA_MODULE_INTRO_DURATION_MS);
      await advance(HANDOFF_MS - 1);
      expect(getByTestId(VbaModuleAnimationTestIds.INTRO)).toBeOnTheScreen();

      await advance(1);
      expect(
        queryByTestId(VbaModuleAnimationTestIds.INTRO),
      ).not.toBeOnTheScreen();
      expect(getByTestId(VbaModuleAnimationTestIds.PARALLAX)).toBeOnTheScreen();
    });

    it('mounts the tilt artboard again after a tilt error once focus returns', async () => {
      const { getByTestId, rerender } = renderAnimation('banner');
      await advance(VBA_MODULE_INTRO_DURATION_MS);
      await act(async () => {
        mockRiveViewProps[VbaModuleAnimationTestIds.PARALLAX]?.onError?.({
          message: 'tilt failed',
          type: RiveErrorType.IncorrectArtboardName,
        });
      });
      mockIsFocused = false;
      rerender(<VbaModuleAnimation mode="banner" fallback={FALLBACK} />);
      mockIsFocused = true;
      rerender(<VbaModuleAnimation mode="banner" fallback={FALLBACK} />);

      await advance(VBA_MODULE_INTRO_DURATION_MS);

      expect(getByTestId(VbaModuleAnimationTestIds.PARALLAX)).toBeOnTheScreen();
    });

    it('shapes the device tilt with the card deadzone', () => {
      renderAnimation('banner');
      const insideCardDeadzone = (CARD_TILT_DEADZONE * 0.9) ** 2;

      const shaped = lastTiltOptions()?.shapeTilt(insideCardDeadzone, 0, 60);

      expect(shaped).toEqual({ x: 0, y: 0 });
    });

    it('keeps the tilt artboard instead of the Intro when focus is lost after the handoff', async () => {
      const { getByTestId, queryByTestId, rerender } =
        renderAnimation('banner');
      await advance(VBA_MODULE_INTRO_DURATION_MS);
      await advance(HANDOFF_MS);

      mockIsFocused = false;
      rerender(<VbaModuleAnimation mode="banner" fallback={FALLBACK} />);
      await advance(HANDOFF_MS);

      expect(getByTestId(VbaModuleAnimationTestIds.PARALLAX)).toBeOnTheScreen();
      expect(
        queryByTestId(VbaModuleAnimationTestIds.INTRO),
      ).not.toBeOnTheScreen();
    });

    it('stops the tilt sensor when focus is lost after the handoff', async () => {
      const { rerender } = renderAnimation('banner');
      await advance(VBA_MODULE_INTRO_DURATION_MS);
      await advance(HANDOFF_MS);

      mockIsFocused = false;
      rerender(<VbaModuleAnimation mode="banner" fallback={FALLBACK} />);

      expect(lastTiltOptions()).toEqual(
        expect.objectContaining({ enabled: false }),
      );
    });

    describe('after the views are disposed', () => {
      const playBannerThenSwitchTabs = async (): Promise<RenderResult> => {
        const result = renderAnimation('banner');
        await advance(VBA_MODULE_INTRO_DURATION_MS);
        await advance(HANDOFF_MS);
        mockIsFocused = false;
        result.rerender(
          <VbaModuleAnimation mode="banner" fallback={FALLBACK} />,
        );
        mockIsFocused = true;
        result.rerender(
          <VbaModuleAnimation mode="banner" fallback={FALLBACK} />,
        );
        // The remounted Intro view becomes ready a moment after it mounts.
        await advance(1);
        return result;
      };

      it('replays the Intro when focus returns instead of settling on the static art', async () => {
        const { getByTestId, queryByTestId } = await playBannerThenSwitchTabs();

        await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS + 10);

        expect(mockRiveTriggerPropertyFire).toHaveBeenCalledTimes(2);
        expect(getByTestId(VbaModuleAnimationTestIds.INTRO)).toBeOnTheScreen();
        expect(
          queryByTestId(VbaModuleAnimationTestIds.FALLBACK),
        ).not.toBeOnTheScreen();
      });

      it('keeps the Intro until the remounted tilt view is ready', async () => {
        mockTiltReadyMs = 2000;
        const { getByTestId, queryByTestId } = await playBannerThenSwitchTabs();

        await advance(VBA_MODULE_INTRO_DURATION_MS + HANDOFF_MS + 100);
        expect(getByTestId(VbaModuleAnimationTestIds.INTRO)).toBeOnTheScreen();

        await advance(mockTiltReadyMs);
        await advance(HANDOFF_MS);
        expect(
          queryByTestId(VbaModuleAnimationTestIds.INTRO),
        ).not.toBeOnTheScreen();
        expect(
          getByTestId(VbaModuleAnimationTestIds.PARALLAX),
        ).toBeOnTheScreen();
      });
    });

    it('keeps the Intro on screen when the tilt artboard errors', async () => {
      const { getByTestId, queryByTestId } = renderAnimation('banner');
      await advance(VBA_MODULE_INTRO_DURATION_MS);

      await act(async () => {
        mockRiveViewProps[VbaModuleAnimationTestIds.PARALLAX]?.onError?.({
          message: 'tilt failed',
          type: RiveErrorType.IncorrectArtboardName,
        });
      });
      await advance(HANDOFF_MS * 2);

      expect(getByTestId(VbaModuleAnimationTestIds.INTRO)).toBeOnTheScreen();
      expect(
        queryByTestId(VbaModuleAnimationTestIds.PARALLAX),
      ).not.toBeOnTheScreen();
    });
  });

  describe('fallbacks', () => {
    it.each(['banner', 'splash'] as const)(
      'renders only the static art in %s mode when Reduce Motion is on',
      (mode) => {
        mockUseReduceMotionState.mockReturnValue(true);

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

    it('renders nothing, not the static art, while Reduce Motion is unresolved', () => {
      mockUseReduceMotionState.mockReturnValue(null);

      const { queryByTestId } = renderAnimation('banner');

      expect(
        queryByTestId(VbaModuleAnimationTestIds.FALLBACK),
      ).not.toBeOnTheScreen();
      expect(
        queryByTestId(VbaModuleAnimationTestIds.INTRO),
      ).not.toBeOnTheScreen();
    });

    it('shows the static art when the Intro preparation fails', async () => {
      const { getByTestId, queryByTestId } = renderAnimation('banner');
      const [introMethods] = getUseRiveViewMethods();
      introMethods.awaitViewReady.mockRejectedValueOnce(new Error('not ready'));

      await advance(VBA_MODULE_INTRO_DURATION_MS);

      expect(getByTestId(VbaModuleAnimationTestIds.FALLBACK)).toBeOnTheScreen();
      expect(
        queryByTestId(VbaModuleAnimationTestIds.INTRO),
      ).not.toBeOnTheScreen();
      expect(
        queryByTestId(VbaModuleAnimationTestIds.PARALLAX),
      ).not.toBeOnTheScreen();
    });

    it('does not fire the Intro trigger when the Intro preparation fails', async () => {
      renderAnimation('splash');
      const [introMethods] = getUseRiveViewMethods();
      introMethods.play.mockRejectedValueOnce(new Error('play failed'));

      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);

      expect(mockRiveTriggerPropertyFire).not.toHaveBeenCalled();
    });

    it('shows the static art until the Intro draws, and again when it restarts on focus', async () => {
      const { getByTestId, queryByTestId, rerender } =
        renderAnimation('banner');
      const fallback = (): ReturnType<typeof queryByTestId> =>
        queryByTestId(VbaModuleAnimationTestIds.FALLBACK);
      expect(fallback()).toBeOnTheScreen();

      await advance(VBA_MODULE_INTRO_REVEAL_DELAY_MS);
      expect(fallback()).not.toBeOnTheScreen();
      await advance(VBA_MODULE_INTRO_DURATION_MS + HANDOFF_MS);
      expect(getByTestId(VbaModuleAnimationTestIds.PARALLAX)).toBeOnTheScreen();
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
      expect(getByTestId(VbaModuleAnimationTestIds.INTRO)).toBeOnTheScreen();

      await advance(1);
      await advance(VBA_MODULE_INTRO_DURATION_MS * 2);
      expect(getByTestId(VbaModuleAnimationTestIds.FALLBACK)).toBeOnTheScreen();
      expect(
        queryByTestId(VbaModuleAnimationTestIds.INTRO),
      ).not.toBeOnTheScreen();
      expect(mockRiveTriggerPropertyFire).not.toHaveBeenCalled();
    });

    it('does not apply the load timeout once the view is ready', async () => {
      const { getByTestId, queryByTestId } = renderAnimation('banner');

      await advance(VBA_MODULE_INTRO_DURATION_MS + HANDOFF_MS);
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
        await advance(VBA_MODULE_INTRO_DURATION_MS * 2);

        expect(
          getByTestId(VbaModuleAnimationTestIds.FALLBACK),
        ).toBeOnTheScreen();
        expect(
          queryByTestId(VbaModuleAnimationTestIds.INTRO),
        ).not.toBeOnTheScreen();
        expect(mockRiveTriggerPropertyFire).not.toHaveBeenCalled();
      },
    );

    it('shows the static art when the Intro view reports an error', async () => {
      const { getByTestId, queryByTestId } = renderAnimation('splash');

      await act(async () => {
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
