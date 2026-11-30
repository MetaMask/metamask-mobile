import React from 'react';
import { render, screen } from '@testing-library/react-native';
import WindowSettlementSheet from './WindowSettlementSheet';
import { WindowSettlementSheetTestIds } from './WindowSettlementSheet.testIds';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(() => false),
}));

const windowInfo = {
  coin: 'BTC',
  indexName: 'CF Benchmarks BRTI',
  averagingSeconds: 60,
};

describe('WindowSettlementSheet', () => {
  it('names the coin, the index and the 60 seconds', () => {
    render(
      <WindowSettlementSheet
        isVisible
        window={windowInfo}
        onClose={jest.fn()}
      />,
    );

    expect(
      screen.getByTestId(WindowSettlementSheetTestIds.DESCRIPTION),
    ).toHaveTextContent(
      'This market settles on the average BTC price over the last 60 seconds before it closes, as reported by the CF Benchmarks BRTI index. It does not settle on the price at the exact moment it closes.',
    );
    expect(
      screen.getByTestId(WindowSettlementSheetTestIds.DISCLAIMER),
    ).toHaveTextContent(
      'This information may be incomplete. Kalshi sets the market rules and decides the final result.',
    );
  });

  it('follows the window it is given', () => {
    render(
      <WindowSettlementSheet
        isVisible
        window={{
          coin: 'ETH',
          indexName: 'CF Benchmarks ETHUSD_RTI',
          averagingSeconds: 30,
        }}
        onClose={jest.fn()}
      />,
    );

    expect(
      screen.getByTestId(WindowSettlementSheetTestIds.DESCRIPTION),
    ).toHaveTextContent(
      /average ETH price over the last 30 seconds before it closes, as reported by the CF Benchmarks ETHUSD_RTI index/u,
    );
  });

  it('renders nothing while hidden', () => {
    render(
      <WindowSettlementSheet
        isVisible={false}
        window={windowInfo}
        onClose={jest.fn()}
      />,
    );

    expect(
      screen.queryByTestId(WindowSettlementSheetTestIds.SHEET),
    ).not.toBeOnTheScreen();
  });

  it('has a close button', () => {
    render(
      <WindowSettlementSheet
        isVisible
        window={windowInfo}
        onClose={jest.fn()}
      />,
    );

    expect(
      screen.getByTestId(WindowSettlementSheetTestIds.CLOSE_BUTTON),
    ).toBeOnTheScreen();
  });

  it('labels the close button "Close", not "Close rules"', () => {
    render(
      <WindowSettlementSheet
        isVisible
        window={windowInfo}
        onClose={jest.fn()}
      />,
    );

    expect(
      screen.getByTestId(WindowSettlementSheetTestIds.CLOSE_BUTTON).props
        .accessibilityLabel,
    ).toBe('Close');
  });
});
