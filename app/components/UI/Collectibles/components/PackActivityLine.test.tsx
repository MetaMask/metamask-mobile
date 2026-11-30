import React from 'react';
import { act, screen } from '@testing-library/react-native';
import { useReducedMotion } from 'react-native-reanimated';
import render from '#app/util/test/renderWithProvider';
import type { PackActivity } from '#app/components/UI/Collectibles/types/packs';
import { PackActivityLine } from '#app/components/UI/Collectibles/components/PackActivityLine';

jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual('react-native-reanimated/mock'),
  useReducedMotion: jest.fn(() => false),
}));

const mockUseReducedMotion = jest.mocked(useReducedMotion);

const activity: PackActivity = {
  openerName: 'Lorem',
  otherOpeners: 1240,
  pullerName: 'Ipsum',
  pulledRarity: 'rare',
};

describe('PackActivityLine', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockUseReducedMotion.mockReturnValue(false);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('starts with who opened the pack', () => {
    render(<PackActivityLine activity={activity} />);

    expect(
      screen.getByText('Opened by Lorem and 1.24K others'),
    ).toBeOnTheScreen();
  });

  it('rotates to the latest pull', () => {
    render(<PackActivityLine activity={activity} />);

    act(() => {
      jest.advanceTimersByTime(4500);
    });

    expect(screen.getByText('Ipsum pulled a Rare card')).toBeOnTheScreen();
  });

  it('stays on the first message when reduce motion is on', () => {
    mockUseReducedMotion.mockReturnValue(true);
    render(<PackActivityLine activity={activity} />);

    act(() => {
      jest.advanceTimersByTime(4500);
    });

    expect(
      screen.getByText('Opened by Lorem and 1.24K others'),
    ).toBeOnTheScreen();
  });
});
