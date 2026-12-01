import React from 'react';
import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import WalletHomePostOnboardingEntry from './WalletHomePostOnboardingEntry';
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

jest.mock('../WalletHomeOnboardingSteps', () => ({
  __esModule: true,
  default: (props: { testID?: string }) => {
    const { View, Text } = jest.requireActual('react-native');
    return (
      <View testID="legacy-checklist">
        <Text>{props.testID ?? 'legacy'}</Text>
      </View>
    );
  },
}));

jest.mock('./WalletHomeFundingList', () => ({
  __esModule: true,
  default: (props: { testID?: string; isAwaitingBalance?: boolean }) => {
    const { View, Text } = jest.requireActual('react-native');
    return (
      <View testID="funding-list">
        <Text>{`awaiting:${String(props.isAwaitingBalance)}`}</Text>
      </View>
    );
  },
}));

const setVariant = (variantName: HomeFundingListVariant) => {
  mockUseABTest.mockReturnValue({
    variant: HOME_FUNDING_LIST_VARIANTS[variantName],
    variantName,
    isActive: true,
  });
};

describe('WalletHomePostOnboardingEntry', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('resolves the assignment with the TMCU-1950 flag, variants, and exposure options', () => {
    setVariant(HomeFundingListVariant.Control);
    render(<WalletHomePostOnboardingEntry isAwaitingBalance={false} />);

    expect(mockUseABTest).toHaveBeenCalledWith(
      HOME_FUNDING_LIST_AB_KEY,
      HOME_FUNDING_LIST_VARIANTS,
      HOME_FUNDING_LIST_AB_TEST_EXPOSURE_OPTIONS,
    );
  });

  it('renders the existing checklist for control', () => {
    setVariant(HomeFundingListVariant.Control);
    render(
      <WalletHomePostOnboardingEntry
        isAwaitingBalance={false}
        balanceHeader={<Text testID="balance-header">$0.00</Text>}
      />,
    );

    expect(screen.getByTestId('legacy-checklist')).toBeOnTheScreen();
    expect(screen.queryByTestId('funding-list')).toBeNull();
    expect(screen.queryByTestId('balance-header')).toBeNull();
  });

  it('renders balance header and the static funding list for treatment', () => {
    setVariant(HomeFundingListVariant.Treatment);
    render(
      <WalletHomePostOnboardingEntry
        isAwaitingBalance
        balanceHeader={<Text testID="balance-header">$0.00</Text>}
      />,
    );

    expect(screen.getByTestId('balance-header')).toBeOnTheScreen();
    expect(screen.getByTestId('funding-list')).toBeOnTheScreen();
    expect(screen.getByText('awaiting:true')).toBeOnTheScreen();
    expect(screen.queryByTestId('legacy-checklist')).toBeNull();
  });
});
