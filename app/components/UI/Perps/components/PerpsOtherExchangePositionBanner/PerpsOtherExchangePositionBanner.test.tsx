import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import PerpsOtherExchangePositionBanner from './PerpsOtherExchangePositionBanner';
import { PerpsOtherExchangePositionBannerSelectorsIDs } from '../../Perps.testIds';
import { strings } from '../../../../../../locales/i18n';

describe('PerpsOtherExchangePositionBanner', () => {
  const onViewPosition = jest.fn();
  const onDismiss = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('names the market and the exchange that holds the position', () => {
    render(
      <PerpsOtherExchangePositionBanner
        symbol="BTC"
        providerId="hyperliquid"
        onViewPosition={onViewPosition}
        onDismiss={onDismiss}
      />,
    );

    expect(
      screen.getByTestId(
        PerpsOtherExchangePositionBannerSelectorsIDs.CONTAINER,
      ),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(
        strings('perps.other_exchange_position.message', {
          symbol: 'BTC',
          exchange: 'HyperLiquid',
        }),
        { exact: false },
      ),
    ).toBeOnTheScreen();
  });

  it('shows the display symbol for a builder-deployed market', () => {
    render(
      <PerpsOtherExchangePositionBanner
        symbol="xyz:TSLA"
        providerId="lighter"
        onViewPosition={onViewPosition}
        onDismiss={onDismiss}
      />,
    );

    expect(
      screen.getByText(
        strings('perps.other_exchange_position.message', {
          symbol: 'TSLA',
          exchange: 'Lighter',
        }),
        { exact: false },
      ),
    ).toBeOnTheScreen();
  });

  it('calls onViewPosition when View position is pressed', () => {
    render(
      <PerpsOtherExchangePositionBanner
        symbol="BTC"
        providerId="hyperliquid"
        onViewPosition={onViewPosition}
        onDismiss={onDismiss}
      />,
    );

    const link = screen.getByTestId(
      PerpsOtherExchangePositionBannerSelectorsIDs.VIEW_POSITION,
    );
    expect(link).toHaveTextContent(
      strings('perps.other_exchange_position.view'),
    );
    expect(link.props.accessibilityRole).toBe('link');
    fireEvent.press(link);

    expect(onViewPosition).toHaveBeenCalledTimes(1);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('calls onDismiss when the close button is pressed', () => {
    render(
      <PerpsOtherExchangePositionBanner
        symbol="BTC"
        providerId="hyperliquid"
        onViewPosition={onViewPosition}
        onDismiss={onDismiss}
      />,
    );

    const close = screen.getByTestId(
      PerpsOtherExchangePositionBannerSelectorsIDs.CLOSE_BUTTON,
    );
    expect(close.props.accessibilityLabel).toBe(strings('navigation.close'));
    fireEvent.press(close);

    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onViewPosition).not.toHaveBeenCalled();
  });
});
