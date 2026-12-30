import React from 'react';
import { screen } from '@testing-library/react-native';
import render from '#app/util/test/renderWithProvider';
import { brandColor, lightTheme } from '@metamask/design-tokens';
import { Theme, ThemeProvider } from '@metamask/design-system-twrnc-preset';
import { mockTheme } from '#app/util/theme';
import { FlameCounter } from '#app/features/Collectibles/components/FlameCounter';
import {
  gaugeRatioThresholds,
  trendingPackOpensThreshold,
} from '#app/features/Collectibles/Collectibles.constants';

describe('FlameCounter', () => {
  it('uses default text without a flame when below average', () => {
    render(
      <FlameCounter
        value={0.94}
        displayText="-6"
        thresholds={gaugeRatioThresholds}
        testID="flame"
      />,
    );

    expect(screen.getByText('-6')).toBeOnTheScreen();
    expect(screen.getByText('-6')).toHaveStyle({
      color: mockTheme.colors.text.alternative,
    });
    expect(screen.queryByTestId('flame')).not.toBeOnTheScreen();
  });

  it('shows a flame at average with warning styling', () => {
    render(
      <FlameCounter
        value={1}
        displayText="0"
        thresholds={gaugeRatioThresholds}
        testID="flame"
      />,
    );

    expect(screen.getByText('0')).toBeOnTheScreen();
    expect(screen.getByText('0')).toHaveStyle({
      color: lightTheme.colors.warning.default,
    });
    expect(screen.getByTestId('flame')).toBeOnTheScreen();
  });

  it('is error with a flame when the gauge ratio is well overdue', () => {
    render(
      <FlameCounter
        value={1.6}
        displayText="+16"
        thresholds={gaugeRatioThresholds}
        testID="flame"
      />,
    );

    expect(screen.getByText('+16')).toBeOnTheScreen();
    expect(screen.getByText('+16')).toHaveStyle({
      color: lightTheme.colors.error.default,
    });
    expect(screen.getByTestId('flame')).toBeOnTheScreen();
  });

  it('renders one flame for a yellow epic display just above average', () => {
    render(
      <FlameCounter
        compact
        value={1.06}
        displayText="+6"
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
        value={1.16}
        displayText="+16"
        thresholds={gaugeRatioThresholds}
        testID="flame"
      />,
    );

    expect(screen.getByText('+16')).toBeOnTheScreen();
    expect(screen.getByText('+16')).toHaveStyle({
      color: brandColor.orange500,
    });
    expect(screen.getByTestId('flame')).toBeOnTheScreen();
  });

  it('is error with a flame at the high gauge threshold', () => {
    render(
      <FlameCounter
        value={1.5}
        displayText="+50"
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

  it('uses the dark warm color in dark theme', () => {
    render(
      <ThemeProvider theme={Theme.Dark}>
        <FlameCounter
          value={1}
          displayText="0"
          thresholds={gaugeRatioThresholds}
          testID="flame"
        />
      </ThemeProvider>,
    );

    expect(screen.getByText('0')).toHaveStyle({
      color: brandColor.orange200,
    });
  });

  it('uses the dark hot color in dark theme', () => {
    render(
      <ThemeProvider theme={Theme.Dark}>
        <FlameCounter
          compact
          value={1.16}
          displayText="+16"
          thresholds={gaugeRatioThresholds}
          testID="flame"
        />
      </ThemeProvider>,
    );

    expect(screen.getByText('+16')).toHaveStyle({
      color: brandColor.orange300,
    });
  });

  it('uses the dark blazing color in dark theme', () => {
    render(
      <ThemeProvider theme={Theme.Dark}>
        <FlameCounter
          value={1.6}
          displayText="+16"
          thresholds={gaugeRatioThresholds}
          testID="flame"
        />
      </ThemeProvider>,
    );

    expect(screen.getByText('+16')).toHaveStyle({
      color: brandColor.orange500,
    });
  });
});
