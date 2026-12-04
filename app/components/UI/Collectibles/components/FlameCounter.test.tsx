import React from 'react';
import { screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { FlameCounter } from '#app/components/UI/Collectibles/components/FlameCounter';
import { gaugeRatioThresholds } from '#app/components/UI/Collectibles/Collectibles.constants';
import { trendingPackOpensThreshold } from '#app/components/UI/Collectibles/Collectibles.constants';

describe('FlameCounter', () => {
  it('uses default text without a flame when below average', () => {
    render(
      <FlameCounter
        display={-6}
        value={0.94}
        thresholds={gaugeRatioThresholds}
        testID="flame"
      />,
    );

    expect(screen.getByText('-6')).toBeOnTheScreen();
    expect(screen.queryByTestId('flame')).not.toBeOnTheScreen();
  });

  it('shows a flame at average with warning styling', () => {
    render(
      <FlameCounter
        display={0}
        value={1}
        thresholds={gaugeRatioThresholds}
        testID="flame"
      />,
    );

    expect(screen.getByText('0')).toBeOnTheScreen();
    expect(screen.getByTestId('flame')).toBeOnTheScreen();
  });

  it('is error with a flame when the gauge ratio is well overdue', () => {
    render(
      <FlameCounter
        display={16}
        value={1.6}
        thresholds={gaugeRatioThresholds}
        testID="flame"
      />,
    );

    expect(screen.getByText('+16')).toBeOnTheScreen();
    expect(screen.getByTestId('flame')).toBeOnTheScreen();
  });

  it('renders one flame for a yellow epic display just above average', () => {
    render(
      <FlameCounter
        compact
        display={6}
        value={1.06}
        thresholds={gaugeRatioThresholds}
        testID="flame"
      />,
    );

    expect(screen.getByText('+6')).toBeOnTheScreen();
    expect(screen.getByTestId('flame')).toBeOnTheScreen();
  });

  it('stays warning with a flame below the high gauge threshold', () => {
    render(
      <FlameCounter
        compact
        display={16}
        value={1.16}
        thresholds={gaugeRatioThresholds}
        testID="flame"
      />,
    );

    expect(screen.getByText('+16')).toBeOnTheScreen();
    expect(screen.getByTestId('flame')).toBeOnTheScreen();
  });

  it('is error with a flame at the high gauge threshold', () => {
    render(
      <FlameCounter
        display={50}
        value={1.5}
        thresholds={gaugeRatioThresholds}
        testID="flame"
      />,
    );

    expect(screen.getByText('+50')).toBeOnTheScreen();
    expect(screen.getByTestId('flame')).toBeOnTheScreen();
  });

  it('omits the flame for a mid-size open count', () => {
    render(
      <FlameCounter
        value={1234}
        thresholds={[trendingPackOpensThreshold]}
        compact
        testID="flame"
      />,
    );

    expect(screen.getByText('1,234')).toBeOnTheScreen();
    expect(screen.queryByTestId('flame')).not.toBeOnTheScreen();
  });

  it('renders the flame from trending opens', () => {
    render(
      <FlameCounter
        value={20_000}
        thresholds={[trendingPackOpensThreshold]}
        compact
        testID="flame"
      />,
    );

    expect(screen.getByText('20,000')).toBeOnTheScreen();
    expect(screen.getByTestId('flame')).toBeOnTheScreen();
  });
});
