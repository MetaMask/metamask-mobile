import { ButtonVariant } from '@metamask/design-system-react-native';
import { render, screen } from '@testing-library/react-native';
import React from 'react';
import { useSelector } from 'react-redux';
import { PerpsProMarketViewSelectorsIDs } from '../../../Perps.testIds';
import PerpsProUnrealizedPnl from './PerpsProUnrealizedPnl';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(() => false),
}));

describe('PerpsProUnrealizedPnl', () => {
  const DOTS_SHORT = '•'.repeat(6);

  beforeEach(() => {
    jest.clearAllMocks();
    (useSelector as jest.Mock).mockReturnValue(false);
  });

  it('renders aggregate PnL and close-all control', () => {
    render(
      <PerpsProUnrealizedPnl
        unrealizedPnl="150.5"
        returnOnEquity="12.3"
        positionCount={2}
      />,
    );

    expect(screen.getByText('Unrealized P&L')).toBeOnTheScreen();
    expect(screen.getByText('+$150.50 (+12.3%)')).toBeOnTheScreen();
    expect(screen.getByText('Close all')).toBeOnTheScreen();
  });

  it('shows a loss that rounds to zero percent as Core formats it', () => {
    render(
      <PerpsProUnrealizedPnl
        unrealizedPnl="-0.01"
        returnOnEquity="-0.04"
        positionCount={1}
      />,
    );

    expect(screen.getByText('-$0.01 (+0.0%)')).toBeOnTheScreen();
  });

  it('renders the placeholder when the aggregate is unknown', () => {
    render(<PerpsProUnrealizedPnl positionCount={2} />);

    expect(screen.getByText('$--- (--%)')).toBeOnTheScreen();
    expect(screen.queryByText('+$0.00 (+0.0%)')).toBeNull();
  });

  it('renders the close-all control as a tertiary button', () => {
    render(
      <PerpsProUnrealizedPnl
        unrealizedPnl="150.5"
        returnOnEquity="12.3"
        positionCount={2}
      />,
    );

    expect(
      screen.UNSAFE_getByProps({
        testID: PerpsProMarketViewSelectorsIDs.POSITIONS_CLOSE_ALL,
      }).props.variant,
    ).toBe(ButtonVariant.Tertiary);
  });

  it('hides PnL value when privacy mode is enabled', () => {
    (useSelector as jest.Mock).mockReturnValue(true);

    render(
      <PerpsProUnrealizedPnl
        unrealizedPnl="150.5"
        returnOnEquity="12.3"
        positionCount={2}
      />,
    );

    expect(screen.getByText('Unrealized P&L')).toBeOnTheScreen();
    expect(screen.queryByText('+$150.50 (+12.3%)')).toBeNull();
    expect(screen.getByText(DOTS_SHORT)).toBeOnTheScreen();
  });
});
