import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { render } from '@testing-library/react-native';
import { KalshiOnboardingTestIds } from '../KalshiOnboarding.testIds';
import KalshiStepLayout from './KalshiStepLayout';

describe('KalshiStepLayout accessibility', () => {
  let announce: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('marks the title as a header', () => {
    const { getByRole } = render(
      <KalshiStepLayout onBack={jest.fn()} title="Your email" />,
    );

    expect(getByRole('header', { name: 'Your email' })).toBeOnTheScreen();
  });

  it('marks the error as an alert and announces it', () => {
    const { getByTestId } = render(
      <KalshiStepLayout onBack={jest.fn()} error="Something went wrong." />,
    );

    expect(
      getByTestId(KalshiOnboardingTestIds.ERROR).props.accessibilityRole,
    ).toBe('alert');
    expect(announce).toHaveBeenCalledWith('Something went wrong.');
  });

  it('announces again only when the error changes', () => {
    const { rerender } = render(
      <KalshiStepLayout onBack={jest.fn()} error="First" />,
    );

    rerender(<KalshiStepLayout onBack={jest.fn()} error="First" />);
    rerender(<KalshiStepLayout onBack={jest.fn()} error="Second" />);

    expect(announce).toHaveBeenCalledTimes(2);
    expect(announce).toHaveBeenLastCalledWith('Second');
  });

  it('announces nothing without an error', () => {
    render(<KalshiStepLayout onBack={jest.fn()} title="Your email" />);

    expect(announce).not.toHaveBeenCalled();
  });
});
