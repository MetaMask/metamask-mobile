import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import PerpsLeverageExchangePrompt from './PerpsLeverageExchangePrompt';
import { PerpsLeverageExchangePromptSelectorsIDs } from '../../Perps.testIds';
import { strings } from '../../../../../../locales/i18n';

describe('PerpsLeverageExchangePrompt', () => {
  const onSwitch = jest.fn();
  const onDismiss = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('suggests Lighter when it offers more leverage', () => {
    render(
      <PerpsLeverageExchangePrompt
        currentMaxLeverage={20}
        otherProviderId="lighter"
        otherMaxLeverage={50}
        onSwitch={onSwitch}
        onDismiss={onDismiss}
      />,
    );

    expect(
      screen.getByTestId(PerpsLeverageExchangePromptSelectorsIDs.CONTAINER),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        'This exchange supports 20x max leverage. Use Lighter for up to 50x leverage.',
        { exact: false },
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PerpsLeverageExchangePromptSelectorsIDs.SWITCH),
    ).toHaveTextContent('Switch to Lighter');
  });

  it('suggests HyperLiquid the other way round', () => {
    render(
      <PerpsLeverageExchangePrompt
        currentMaxLeverage={20}
        otherProviderId="hyperliquid"
        otherMaxLeverage={40}
        onSwitch={onSwitch}
        onDismiss={onDismiss}
      />,
    );

    expect(
      screen.getByText(
        'This exchange supports 20x max leverage. Use HyperLiquid for up to 40x leverage.',
        { exact: false },
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(PerpsLeverageExchangePromptSelectorsIDs.SWITCH),
    ).toHaveTextContent('Switch to HyperLiquid');
  });

  it('calls onSwitch when the switch link is pressed', () => {
    render(
      <PerpsLeverageExchangePrompt
        currentMaxLeverage={20}
        otherProviderId="lighter"
        otherMaxLeverage={50}
        onSwitch={onSwitch}
        onDismiss={onDismiss}
      />,
    );

    const link = screen.getByTestId(
      PerpsLeverageExchangePromptSelectorsIDs.SWITCH,
    );
    expect(link.props.accessibilityRole).toBe('link');
    fireEvent.press(link);

    expect(onSwitch).toHaveBeenCalledTimes(1);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('calls onDismiss when the close button is pressed', () => {
    render(
      <PerpsLeverageExchangePrompt
        currentMaxLeverage={20}
        otherProviderId="lighter"
        otherMaxLeverage={50}
        onSwitch={onSwitch}
        onDismiss={onDismiss}
      />,
    );

    const close = screen.getByTestId(
      PerpsLeverageExchangePromptSelectorsIDs.CLOSE_BUTTON,
    );
    expect(close.props.accessibilityLabel).toBe(strings('navigation.close'));
    fireEvent.press(close);

    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onSwitch).not.toHaveBeenCalled();
  });
});
