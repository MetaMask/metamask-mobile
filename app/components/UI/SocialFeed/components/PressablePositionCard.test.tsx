import {
  act,
  fireEvent,
  render,
  screen,
  userEvent,
} from '@testing-library/react-native';
import React from 'react';
import { Text } from 'react-native';
import { useReducedMotion, withSpring } from 'react-native-reanimated';
import { getHardwareTier } from '#app/util/deviceCapability';
import PressablePositionCard from './PressablePositionCard';

jest.mock('react-native-reanimated', () => {
  const reanimated = jest.requireActual('react-native-reanimated/mock');
  return {
    ...reanimated,
    useReducedMotion: jest.fn(() => false),
    withSpring: jest.fn(reanimated.withSpring),
  };
});

jest.mock('#app/util/deviceCapability', () => ({
  getHardwareTier: jest.fn(),
}));

const CARD_TEST_ID = 'pressable-position-card';
const mockWithSpring = jest.mocked(withSpring);
const mockUseReducedMotion = jest.mocked(useReducedMotion);
const mockGetHardwareTier = jest.mocked(getHardwareTier);

const renderCard = (): {
  card: ReturnType<typeof screen.getByTestId>;
  onPress: jest.Mock;
} => {
  const onPress = jest.fn();
  render(
    <PressablePositionCard
      postId="post-1"
      testID={CARD_TEST_ID}
      onPress={onPress}
    >
      <Text>Position</Text>
    </PressablePositionCard>,
  );
  return { card: screen.getByTestId(CARD_TEST_ID), onPress };
};

describe('PressablePositionCard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    mockUseReducedMotion.mockReturnValue(false);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it.each([null, 'LOW'] as const)(
    'springs in and back out on a tap with hardware tier %s',
    async (hardwareTier) => {
      mockGetHardwareTier.mockReturnValue(hardwareTier);
      const { card, onPress } = renderCard();
      const user = userEvent.setup();

      await user.press(card);
      act(() => jest.runOnlyPendingTimers());

      expect(mockWithSpring).toHaveBeenNthCalledWith(1, 1, expect.any(Object));
      expect(mockWithSpring).toHaveBeenNthCalledWith(2, 0, expect.any(Object));
      expect(onPress).toHaveBeenCalledTimes(1);
    },
  );

  it('opens the position without animating when Reduce Motion is on', async () => {
    mockUseReducedMotion.mockReturnValue(true);
    const { card, onPress } = renderCard();
    const user = userEvent.setup();

    await user.press(card);

    expect(mockWithSpring).not.toHaveBeenCalled();
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('springs back out when scrolling cancels a press', () => {
    const { card, onPress } = renderCard();
    const event = {
      persist: jest.fn(),
      nativeEvent: { pageX: 10, pageY: 10 },
    };

    fireEvent(card, 'responderGrant', event);
    fireEvent(card, 'responderTerminate', event);
    act(() => jest.runOnlyPendingTimers());

    expect(mockWithSpring).toHaveBeenNthCalledWith(1, 1, expect.any(Object));
    expect(mockWithSpring).toHaveBeenNthCalledWith(2, 0, expect.any(Object));
    expect(onPress).not.toHaveBeenCalled();
  });
});
