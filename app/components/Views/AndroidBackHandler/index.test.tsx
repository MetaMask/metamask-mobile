import React from 'react';
import { BackHandler } from 'react-native';
import { render } from '@testing-library/react-native';
import AndroidBackHandler from './index';

type TransitionListener = (event?: { data?: { closing?: boolean } }) => void;

const listeners = new Map<string, TransitionListener>();

const mockNavigation = {
  isFocused: jest.fn(() => true),
  goBack: jest.fn(),
  addListener: jest.fn((event: string, listener: TransitionListener) => {
    listeners.set(event, listener);
    return () => {
      if (listeners.get(event) === listener) {
        listeners.delete(event);
      }
    };
  }),
};

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNavigation,
}));

describe('AndroidBackHandler', () => {
  const frames: FrameRequestCallback[] = [];
  const subscription = { remove: jest.fn() };

  beforeEach(() => {
    listeners.clear();
    frames.length = 0;
    subscription.remove.mockClear();
    mockNavigation.isFocused.mockReturnValue(true);
    mockNavigation.goBack.mockClear();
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

  it('registers after the opening transition and consumes the back event', () => {
    const customBackPress = jest.fn();
    render(<AndroidBackHandler customBackPress={customBackPress} />);

    expect(BackHandler.addEventListener).not.toHaveBeenCalled();

    listeners.get('transitionStart')?.({ data: { closing: false } });
    listeners.get('transitionEnd')?.({ data: { closing: false } });

    expect(BackHandler.addEventListener).toHaveBeenCalledTimes(1);
    const handler = jest.mocked(BackHandler.addEventListener).mock
      .calls[0]?.[1];
    expect(handler?.({ type: 'hardwareBackPress', timeStamp: 0 })).toBe(true);
    expect(customBackPress).toHaveBeenCalledTimes(1);
  });

  it('registers on the next frame when no enter animation starts', () => {
    render(<AndroidBackHandler customBackPress={jest.fn()} />);

    expect(BackHandler.addEventListener).not.toHaveBeenCalled();

    frames[0]?.(0);

    expect(BackHandler.addEventListener).toHaveBeenCalledTimes(1);
  });

  it('drops a pending registration when the screen unmounts before the transition ends', () => {
    const { unmount } = render(
      <AndroidBackHandler customBackPress={jest.fn()} />,
    );
    const transitionEnd = listeners.get('transitionEnd');
    listeners.get('transitionStart')?.({ data: { closing: false } });

    unmount();
    transitionEnd?.({ data: { closing: false } });

    expect(BackHandler.addEventListener).not.toHaveBeenCalled();
  });

  it('removes the hardware listener when the screen unmounts', () => {
    const { unmount } = render(
      <AndroidBackHandler customBackPress={jest.fn()} />,
    );
    frames[0]?.(0);

    unmount();

    expect(subscription.remove).toHaveBeenCalledTimes(1);
  });
});
