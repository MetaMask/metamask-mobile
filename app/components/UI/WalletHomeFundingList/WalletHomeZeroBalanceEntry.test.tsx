import React from 'react';
import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import WalletHomeZeroBalanceEntry from './WalletHomeZeroBalanceEntry';
import {
  HOME_FUNDING_LIST_AB_KEY,
  HOME_FUNDING_LIST_AB_TEST_EXPOSURE_OPTIONS,
  HOME_FUNDING_LIST_VARIANTS,
  HomeFundingListVariant,
} from './abTestConfig';

const mockUseABTest = jest.fn();
jest.mock('../../../hooks/useABTest', () => ({
  useABTest: (...args: unknown[]) => mockUseABTest(...args),
}));

jest.mock('../BalanceEmptyState', () => ({
  __esModule: true,
  default: ({ testID }: { testID?: string }) => {
    const { View } = jest.requireActual('react-native');
    return <View testID={testID} accessibilityLabel="balance-empty-state" />;
  },
}));

jest.mock('./WalletHomeFundingList', () => ({
  __esModule: true,
  default: ({ testID }: { testID?: string }) => {
    const { View } = jest.requireActual('react-native');
    return <View testID={testID} accessibilityLabel="funding-list" />;
  },
}));

const setVariant = (variantName: HomeFundingListVariant) => {
  mockUseABTest.mockReturnValue({
    variant: HOME_FUNDING_LIST_VARIANTS[variantName],
    variantName,
    isActive: true,
  });
};

describe('WalletHomeZeroBalanceEntry', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('wires useABTest for the home funding list flag', () => {
    setVariant(HomeFundingListVariant.Control);
    render(
      <WalletHomeZeroBalanceEntry
        testID="zero-balance-entry"
        balanceHeader={<Text testID="balance-header">$0.00</Text>}
      />,
    );

    expect(mockUseABTest).toHaveBeenCalledWith(
      HOME_FUNDING_LIST_AB_KEY,
      HOME_FUNDING_LIST_VARIANTS,
      HOME_FUNDING_LIST_AB_TEST_EXPOSURE_OPTIONS,
    );
  });

  it('keeps the Add-funds banner for control', () => {
    setVariant(HomeFundingListVariant.Control);
    render(
      <WalletHomeZeroBalanceEntry
        testID="zero-balance-entry"
        balanceHeader={<Text testID="balance-header">$0.00</Text>}
      />,
    );

    expect(screen.getByLabelText('balance-empty-state')).toBeOnTheScreen();
    expect(screen.getByTestId('zero-balance-entry')).toBeOnTheScreen();
  });

  it('hides the funding list for control', () => {
    setVariant(HomeFundingListVariant.Control);
    render(
      <WalletHomeZeroBalanceEntry
        testID="zero-balance-entry"
        balanceHeader={<Text testID="balance-header">$0.00</Text>}
      />,
    );

    expect(screen.queryByLabelText('funding-list')).not.toBeOnTheScreen();
  });

  it('hides the balance header for control', () => {
    setVariant(HomeFundingListVariant.Control);
    render(
      <WalletHomeZeroBalanceEntry
        testID="zero-balance-entry"
        balanceHeader={<Text testID="balance-header">$0.00</Text>}
      />,
    );

    expect(screen.queryByTestId('balance-header')).not.toBeOnTheScreen();
  });

  it('renders the funding list for treatment', () => {
    setVariant(HomeFundingListVariant.Treatment);
    render(
      <WalletHomeZeroBalanceEntry
        testID="zero-balance-entry"
        balanceHeader={<Text testID="balance-header">$0.00</Text>}
      />,
    );

    expect(screen.getByLabelText('funding-list')).toBeOnTheScreen();
    expect(screen.getByTestId('zero-balance-entry')).toBeOnTheScreen();
  });

  it('renders the balance header for treatment', () => {
    setVariant(HomeFundingListVariant.Treatment);
    render(
      <WalletHomeZeroBalanceEntry
        testID="zero-balance-entry"
        balanceHeader={<Text testID="balance-header">$0.00</Text>}
      />,
    );

    expect(screen.getByTestId('balance-header')).toBeOnTheScreen();
  });

  it('hides the Add-funds banner for treatment', () => {
    setVariant(HomeFundingListVariant.Treatment);
    render(
      <WalletHomeZeroBalanceEntry
        testID="zero-balance-entry"
        balanceHeader={<Text testID="balance-header">$0.00</Text>}
      />,
    );

    expect(
      screen.queryByLabelText('balance-empty-state'),
    ).not.toBeOnTheScreen();
  });
});
