import { InternalAccount } from '@metamask/keyring-internal-api';
import { SolScope } from '@metamask/keyring-api';
import { render } from '@testing-library/react-native';
import React from 'react';
import { useSelector } from 'react-redux';
import { getAssetsBalance } from '../../../../../../selectors/assets/assets-controller';
import { selectSelectedInternalAccountByScope } from '../../../../../../selectors/multichainAccounts/accounts';
import useNavbar from '../../../hooks/ui/useNavbar';
import { NonEvmTargetInfo } from './non-evm-target-info';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

jest.mock('../../../hooks/ui/useNavbar');

jest.mock('../../info/custom-amount-info', () => ({
  CustomAmountInfo: ({ footerText }: { footerText: string }) => {
    const { Text: MockText } = jest.requireActual('react-native');
    return <MockText>{footerText}</MockText>;
  },
}));

const SOLANA_ACCOUNT_MOCK = { id: 'solana-account-id' } as InternalAccount;

describe('NonEvmTargetInfo', () => {
  const useSelectorMock = jest.mocked(useSelector);

  function mockSelectors(amount?: string) {
    useSelectorMock.mockImplementation((selector) => {
      if (selector === selectSelectedInternalAccountByScope) {
        return () => SOLANA_ACCOUNT_MOCK;
      }

      if (selector === getAssetsBalance) {
        return amount
          ? {
              [SOLANA_ACCOUNT_MOCK.id]: {
                [`${SolScope.Mainnet}/slip44:501`]: { amount },
              },
            }
          : {};
      }

      return undefined;
    });
  }

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('sets the navbar title', () => {
    mockSelectors();

    render(<NonEvmTargetInfo />);

    expect(useNavbar).toHaveBeenCalledWith('Non-EVM Target');
  });

  it('shows the Solana balance', () => {
    mockSelectors('1.5');

    const { getByText } = render(<NonEvmTargetInfo />);

    expect(getByText('Solana Balance: 1.5 SOL')).toBeOnTheScreen();
  });

  it('shows a zero Solana balance if none is known', () => {
    mockSelectors();

    const { getByText } = render(<NonEvmTargetInfo />);

    expect(getByText('Solana Balance: 0 SOL')).toBeOnTheScreen();
  });
});
