import { InternalAccount } from '@metamask/keyring-internal-api';
import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { useSelector } from 'react-redux';
import Routes from '../../../../../../constants/navigation/Routes';
import { selectSelectedInternalAccountAddress } from '../../../../../../selectors/accountsController';
import { selectSelectedInternalAccountByScope } from '../../../../../../selectors/multichainAccounts/accounts';
import Logger from '../../../../../../util/Logger';
import { useConfirmNavigation } from '../../../hooks/useConfirmNavigation';
import { startNonEvmTarget } from './non-evm-target';
import { NonEvmTargetOption } from './non-evm-target-option';

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(),
}));

jest.mock('../../../../../../util/Logger', () => ({
  error: jest.fn(),
  log: jest.fn(),
}));

jest.mock('../../../hooks/useConfirmNavigation');
jest.mock('./non-evm-target');

const EVM_ADDRESS_MOCK = '0x1234567890abcdef1234567890abcdef12345678';
const NETWORK_CLIENT_ID_MOCK = 'arbitrum';

const SOLANA_ACCOUNT_MOCK = {
  id: 'solana-account-id',
} as InternalAccount;

describe('NonEvmTargetOption', () => {
  const navigateToConfirmationMock = jest.fn();
  const startNonEvmTargetMock = jest.mocked(startNonEvmTarget);
  const useConfirmNavigationMock = jest.mocked(useConfirmNavigation);
  const useSelectorMock = jest.mocked(useSelector);

  function mockSelectors({
    evmAddress,
    solanaAccount,
  }: {
    evmAddress?: string;
    solanaAccount?: InternalAccount;
  }) {
    useSelectorMock.mockImplementation((selector) => {
      if (selector === selectSelectedInternalAccountAddress) {
        return evmAddress;
      }

      if (selector === selectSelectedInternalAccountByScope) {
        return () => solanaAccount;
      }

      return { networkClientId: NETWORK_CLIENT_ID_MOCK };
    });
  }

  async function press() {
    const { getByText } = render(<NonEvmTargetOption />);

    await act(async () => {
      fireEvent.press(getByText('Non-EVM Target'));
    });
  }

  beforeEach(() => {
    jest.resetAllMocks();

    useConfirmNavigationMock.mockReturnValue({
      navigateToConfirmation: navigateToConfirmationMock,
    });

    startNonEvmTargetMock.mockResolvedValue({ transactionId: 'id' });

    mockSelectors({
      evmAddress: EVM_ADDRESS_MOCK,
      solanaAccount: SOLANA_ACCOUNT_MOCK,
    });
  });

  it('starts the non-EVM target transaction and navigates to the confirmation', async () => {
    await press();

    expect(startNonEvmTargetMock).toHaveBeenCalledWith({
      evmAddress: EVM_ADDRESS_MOCK,
      networkClientId: NETWORK_CLIENT_ID_MOCK,
      solanaAccount: SOLANA_ACCOUNT_MOCK,
    });

    expect(navigateToConfirmationMock).toHaveBeenCalledWith({
      stack: Routes.PREDICT.ROOT,
    });
  });

  it('does nothing without a Solana account', async () => {
    mockSelectors({ evmAddress: EVM_ADDRESS_MOCK });

    await press();

    expect(startNonEvmTargetMock).not.toHaveBeenCalled();
    expect(Logger.log).toHaveBeenCalled();
  });

  it('logs an error if the transaction cannot be started', async () => {
    const error = new Error('Start error');
    startNonEvmTargetMock.mockRejectedValue(error);

    await press();

    expect(navigateToConfirmationMock).not.toHaveBeenCalled();
    expect(Logger.error).toHaveBeenCalledWith(error, expect.any(String));
  });
});
