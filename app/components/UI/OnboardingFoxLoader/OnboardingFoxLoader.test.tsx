import React, { createRef } from 'react';
import { act, render } from '@testing-library/react-native';
import { brandColor } from '@metamask/design-tokens';
import { RiveView } from '@rive-app/react-native';
import { mockTheme } from '../../../util/theme';
import { AppThemeKey } from '../../../util/theme/models';
import OnboardingFoxLoader, {
  getOnboardingFoxLoaderBackgroundColor,
  type OnboardingFoxLoaderRef,
} from './OnboardingFoxLoader';

const mockUseRiveMethods = {
  pause: jest.fn(),
  triggerInput: jest.fn(),
};
const mockUseTheme = jest.fn().mockReturnValue(mockTheme);

jest.mock('@rive-app/react-native', () => {
  const actual = jest.requireActual('../../../__mocks__/rive-app-react-native');
  return {
    ...actual,
    useRive: () => ({
      riveRef: { current: mockUseRiveMethods },
      riveViewRef: mockUseRiveMethods,
      setHybridRef: { f: jest.fn() },
    }),
  };
});

jest.mock('../../../util/theme', () => {
  const actual = jest.requireActual('../../../util/theme');
  return {
    ...actual,
    useTheme: () => mockUseTheme(),
  };
});

jest.mock('../../../animations/fox_loading.riv', () => 'mock-rive-file');

jest.mock('../../../util/onboarding', () => ({
  getScreenDimensions: () => ({
    screenWidth: 375,
    screenHeight: 812,
    animationHeight: 406,
  }),
}));

describe('OnboardingFoxLoader', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseTheme.mockReturnValue(mockTheme);
    mockUseRiveMethods.pause.mockResolvedValue(undefined);
    mockUseRiveMethods.triggerInput.mockReset();
  });

  it('centers the fox without an activity indicator', () => {
    const { getByTestId, toJSON } = render(<OnboardingFoxLoader />);

    expect(getByTestId('fox-rive-loader-animation')).toHaveStyle({
      alignItems: 'center',
      justifyContent: 'center',
    });
    expect(JSON.stringify(toJSON())).not.toContain('ActivityIndicator');
  });

  it('uses a white background in light mode', () => {
    const backgroundColor = getOnboardingFoxLoaderBackgroundColor(
      AppThemeKey.light,
    );

    expect(backgroundColor).toBe(brandColor.white);
  });

  it('uses a black background in dark mode', () => {
    const backgroundColor = getOnboardingFoxLoaderBackgroundColor(
      AppThemeKey.dark,
    );

    expect(backgroundColor).toBe(brandColor.black);
  });

  it('fires the loader animation trigger when the Rive view is ready', () => {
    render(<OnboardingFoxLoader />);

    expect(mockUseRiveMethods.triggerInput).toHaveBeenCalledWith('Loader2');
  });

  it('awaits Nitro pause and unmounts the Rive view when stop is called', async () => {
    const pauseResolved = jest.fn();
    mockUseRiveMethods.pause.mockImplementation(async (): Promise<void> => {
      pauseResolved();
    });
    const rafSpy = jest
      .spyOn(global, 'requestAnimationFrame')
      .mockImplementation((cb: FrameRequestCallback) => {
        cb(0);
        return 1;
      });
    const ref = createRef<OnboardingFoxLoaderRef>();
    const { queryByTestId, UNSAFE_queryAllByType } = render(
      <OnboardingFoxLoader ref={ref} />,
    );

    expect(queryByTestId('fox-rive-loader-animation')).toBeOnTheScreen();

    await act(async () => {
      await ref.current?.stop();
    });

    expect(mockUseRiveMethods.pause).toHaveBeenCalledTimes(1);
    expect(pauseResolved).toHaveBeenCalledTimes(1);
    expect(rafSpy).toHaveBeenCalled();
    // Solid loader shell remains; native RiveView is removed before navigate.
    expect(queryByTestId('fox-rive-loader-animation')).toBeOnTheScreen();
    expect(UNSAFE_queryAllByType(RiveView)).toHaveLength(0);

    rafSpy.mockRestore();
  });

  it('resolves stop when Nitro pause rejects', async () => {
    mockUseRiveMethods.pause.mockRejectedValueOnce(new Error('native dispose'));
    const rafSpy = jest
      .spyOn(global, 'requestAnimationFrame')
      .mockImplementation((cb: FrameRequestCallback) => {
        cb(0);
        return 1;
      });
    const ref = createRef<OnboardingFoxLoaderRef>();
    render(<OnboardingFoxLoader ref={ref} />);

    await act(async () => {
      await expect(ref.current?.stop()).resolves.toBeUndefined();
    });
    rafSpy.mockRestore();
  });
});
