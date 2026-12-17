import React from 'react';
import { BackHandler } from 'react-native';
import { render } from '@testing-library/react-native';
import ImportPrivateKeySuccess from './index';
import { mockTheme, ThemeContext } from '../../../util/theme';

jest.mock('../../UI/ScreenshotDeterrent', () => ({
  ScreenshotDeterrent: () => null,
}));

jest.mock('react-native-vector-icons/Ionicons', () => 'Icon');
jest.mock('react-native-vector-icons/MaterialIcons', () => 'MaterialIcon');

type TransitionListener = (event?: { data?: { closing?: boolean } }) => void;

describe('ImportPrivateKeySuccess hardware back', () => {
  const frames: FrameRequestCallback[] = [];
  const subscription = { remove: jest.fn() };

  const createNavigation = (focused = true) => {
    const listeners = new Map<string, TransitionListener>();
    let isFocused = focused;
    return {
      listeners,
      isFocused: () => isFocused,
      setFocused: (next: boolean) => {
        isFocused = next;
      },
      addListener: (event: string, listener: TransitionListener) => {
        listeners.set(event, listener);
        return () => {
          if (listeners.get(event) === listener) {
            listeners.delete(event);
          }
        };
      },
      popToTop: jest.fn(),
      canGoBack: jest.fn(() => false),
      goBack: jest.fn(),
    };
  };

  const renderSuccess = (
    navigation:
      | ReturnType<typeof createNavigation>
      | {
          popToTop: jest.Mock;
          canGoBack: jest.Mock;
          goBack: jest.Mock;
        },
  ) =>
    render(
      <ThemeContext.Provider value={mockTheme}>
        <ImportPrivateKeySuccess navigation={navigation} />
      </ThemeContext.Provider>,
    );

  beforeEach(() => {
    frames.length = 0;
    subscription.remove.mockClear();
    jest.spyOn(BackHandler, 'addEventListener').mockReturnValue(subscription);
    jest
      .spyOn(global, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        frames.push(callback);
        return frames.length;
      });
    jest
      .spyOn(global, 'cancelAnimationFrame')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('dismisses the import flow on hardware back after the opening transition', () => {
    const navigation = createNavigation(true);
    navigation.canGoBack.mockReturnValue(true);
    renderSuccess(navigation);

    expect(BackHandler.addEventListener).not.toHaveBeenCalled();

    navigation.listeners.get('transitionStart')?.({ data: { closing: false } });
    navigation.listeners.get('transitionEnd')?.({ data: { closing: false } });

    expect(BackHandler.addEventListener).toHaveBeenCalledTimes(1);
    const handler = jest.mocked(BackHandler.addEventListener).mock
      .calls[0]?.[1];
    expect(handler?.({ type: 'hardwareBackPress', timeStamp: 0 })).toBe(true);
    expect(navigation.popToTop).toHaveBeenCalledTimes(1);
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
    expect(navigation.popToTop.mock.invocationCallOrder[0]).toBeLessThan(
      navigation.goBack.mock.invocationCallOrder[0],
    );
  });

  it('registers on the next frame when no enter animation starts', () => {
    const navigation = createNavigation(true);
    renderSuccess(navigation);

    expect(BackHandler.addEventListener).not.toHaveBeenCalled();
    frames[0]?.(0);
    expect(BackHandler.addEventListener).toHaveBeenCalledTimes(1);
  });

  it('consumes hardware back when there is no parent route to return to', () => {
    const navigation = createNavigation(true);
    renderSuccess(navigation);
    frames[0]?.(0);
    const handler = jest.mocked(BackHandler.addEventListener).mock
      .calls[0]?.[1];

    const consumed = handler?.({ type: 'hardwareBackPress', timeStamp: 0 });

    expect(consumed).toBe(true);
    expect(navigation.popToTop).toHaveBeenCalledTimes(1);
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  it('registers immediately when navigation cannot report transitions', () => {
    const navigation = {
      popToTop: jest.fn(),
      canGoBack: jest.fn(() => false),
      goBack: jest.fn(),
    };
    renderSuccess(navigation);

    expect(BackHandler.addEventListener).toHaveBeenCalledTimes(1);
  });

  it('removes the hardware listener when the screen unmounts before the transition ends', () => {
    const navigation = createNavigation(true);
    const { unmount } = renderSuccess(navigation);
    const transitionEnd = navigation.listeners.get('transitionEnd');
    navigation.listeners.get('transitionStart')?.({ data: { closing: false } });

    unmount();
    transitionEnd?.({ data: { closing: false } });

    expect(BackHandler.addEventListener).not.toHaveBeenCalled();
    expect(subscription.remove).not.toHaveBeenCalled();
  });
});
