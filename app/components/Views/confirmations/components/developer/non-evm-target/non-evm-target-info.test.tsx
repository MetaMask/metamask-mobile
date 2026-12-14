import { render } from '@testing-library/react-native';
import React from 'react';
import { useSelector } from 'react-redux';
import { getAssetsBalance } from '../../../../../../selectors/assets/assets-controller';
import { NonEvmTargetInfo } from './non-evm-target-info';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));
jest.mock('../../../hooks/ui/useNavbar');
jest.mock('../../info/custom-amount-info', () => ({
  CustomAmountInfo: ({ footerText }: { footerText: string }) => {
    const { Text } = jest.requireActual('react-native');
    return <Text>{footerText}</Text>;
  },
}));

const SOLANA_NATIVE_ASSET_ID =
  'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/slip44:501';

describe('NonEvmTargetInfo', () => {
  function renderWithBalance(balance: Record<string, unknown>) {
    jest
      .mocked(useSelector)
      .mockImplementation((selector) =>
        selector === getAssetsBalance ? balance : () => ({ id: 'solana-id' }),
      );

    return render(<NonEvmTargetInfo />);
  }

  it('shows the Solana balance', () => {
    const { getByText } = renderWithBalance({
      'solana-id': { [SOLANA_NATIVE_ASSET_ID]: { amount: '1.5' } },
    });

    expect(getByText('Solana Balance: 1.5 SOL')).toBeOnTheScreen();
  });

  it('shows a zero Solana balance if none is known', () => {
    const { getByText } = renderWithBalance({});

    expect(getByText('Solana Balance: 0 SOL')).toBeOnTheScreen();
  });
});
