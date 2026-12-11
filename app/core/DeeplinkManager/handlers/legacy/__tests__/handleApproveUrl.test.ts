/* eslint-disable import-x/no-namespace */
import * as AddressUtilsModule from '../../../../../util/address';
import * as TransactionsUtilsModule from '../../../../../util/transactions';
import Engine from '../../../../Engine';
import NotificationManager from '../../../../NotificationManager';
import handleApproveUrl from '../handleApproveUrl';
import { addTransaction } from '../../../../../util/transaction-controller';
import { createMockInternalAccount } from '../../../../../util/test/accountsControllerTestUtils';
import { toHex } from '@metamask/controller-utils';
import { validateWithPPOM } from '../../../../../components/Views/confirmations/utils/deeplink';
import NavigationService from '../../../../NavigationService';
import Routes from '../../../../../constants/navigation/Routes';

const MOCK_SENDER_ADDRESS = '0xMockSenderAddress';
const MOCK_TARGET_ADDRESS = '0xTargetAddress';

const MOCK_INTERNAL_ACCOUNT = createMockInternalAccount(
  MOCK_SENDER_ADDRESS,
  'Account 1',
);

jest.mock('../../../../../util/transactions');
jest.mock('../../../../../util/address');
jest.mock('../../../../Engine', () => ({
  context: {
    NetworkController: {
      state: { selectedNetworkClientId: 'linea-mainnet' },
      getNetworkClientById: jest.fn(() => ({
        configuration: { chainId: '0xe708' },
      })),
      setActiveNetwork: jest.fn(),
      setProviderType: jest.fn(),
      findNetworkClientIdByChainId: jest.fn(),
    },
    MultichainNetworkController: {
      setActiveNetwork: jest.fn(),
    },
    PreferencesController: {
      state: { selectedAddress: MOCK_SENDER_ADDRESS },
    },
    TransactionController: {
      addTransaction: jest.fn(),
    },
    AccountsController: {
      internalAccounts: MOCK_INTERNAL_ACCOUNT,
      getSelectedAccount: jest.fn(() => MOCK_INTERNAL_ACCOUNT),
    },
  },
}));
jest.mock('../../../../NotificationManager');
jest.mock('../../../../../../locales/i18n', () => ({
  strings: jest.fn().mockImplementation((key) => key),
}));
jest.mock('../../../../../util/transaction-controller', () => ({
  __esModule: true,
  addTransaction: jest.fn(),
}));
jest.mock('../../../../../components/Views/confirmations/utils/deeplink');

const mockEthUrl = {
  parameters: { uint256: '123', address: '0xMockAddress' },
  target_address: MOCK_TARGET_ADDRESS,
  chain_id: '1',
};

jest.mock('../../../../NavigationService', () => ({
  navigation: {
    navigate: jest.fn(),
  },
}));

const mockOrigin = 'testOrigin';

describe('handleApproveUrl', () => {
  // Spies are created per test and restored in afterEach, so an implementation
  // set by one test (e.g. spyGetAddress.mockResolvedValue) cannot bleed into the
  // next one — jest.clearAllMocks() only clears calls, not implementations.
  let spyGenerateApproveData: jest.SpyInstance;
  let spyGetAddress: jest.SpyInstance;
  let spyShowSimpleNotification: jest.SpyInstance;
  let spyFindNetworkClientIdByChainId: jest.SpyInstance;

  const spyAddTransaction = addTransaction as jest.Mock;

  const spyValidateWithPPOM = validateWithPPOM as jest.Mock;

  const expectSelectedNetworkUnchanged = () => {
    const { MultichainNetworkController, NetworkController } = Engine.context;
    expect(MultichainNetworkController.setActiveNetwork).not.toHaveBeenCalled();
    expect(NetworkController.setActiveNetwork).not.toHaveBeenCalled();
    expect(NetworkController.setProviderType).not.toHaveBeenCalled();
  };

  beforeEach(() => {
    jest.clearAllMocks();

    spyGenerateApproveData = jest.spyOn(
      TransactionsUtilsModule,
      'generateApprovalData',
    );
    spyGetAddress = jest.spyOn(AddressUtilsModule, 'getAddress');
    spyShowSimpleNotification = jest.spyOn(
      NotificationManager,
      'showSimpleNotification',
    );
    spyFindNetworkClientIdByChainId = jest.spyOn(
      Engine.context.NetworkController,
      'findNetworkClientIdByChainId',
    );

    spyGenerateApproveData.mockReturnValue('fakeApproveData');
    spyFindNetworkClientIdByChainId.mockReturnValue('mockNetworkClientId');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('adds the approval on the chain in the link without changing the selected network', async () => {
    spyGetAddress.mockResolvedValue('0xMockAddress');

    await handleApproveUrl({
      // TODO: Replace "any" with type
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ethUrl: { ...mockEthUrl, chain_id: '8453' } as any,
      origin: mockOrigin,
    });

    expect(spyFindNetworkClientIdByChainId).toHaveBeenCalledWith(toHex('8453'));
    expect(spyAddTransaction).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ networkClientId: 'mockNetworkClientId' }),
    );
    expectSelectedNetworkUnchanged();
  });

  it('uses the selected network when the link has no chain', async () => {
    spyGetAddress.mockResolvedValue('0xMockAddress');

    await handleApproveUrl({
      // TODO: Replace "any" with type
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ethUrl: { ...mockEthUrl, chain_id: undefined } as any,
      origin: mockOrigin,
    });

    expect(spyGetAddress).toHaveBeenCalledWith('0xMockAddress', '0xe708');
    expect(spyFindNetworkClientIdByChainId).not.toHaveBeenCalled();
    expect(spyAddTransaction).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ networkClientId: 'linea-mainnet' }),
    );
    expectSelectedNetworkUnchanged();
  });

  it.each([
    { name: 'is not in the wallet', chainId: '137' },
    { name: 'is invalid', chainId: 'invalidChainId' },
  ])(
    'throws before doing anything else when the chain $name',
    async ({ chainId }) => {
      spyFindNetworkClientIdByChainId.mockImplementation(() => {
        throw new Error(`Invalid chain ID "${chainId}"`);
      });

      await expect(
        handleApproveUrl({
          // TODO: Replace "any" with type
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ethUrl: { ...mockEthUrl, chain_id: chainId } as any,
          origin: mockOrigin,
        }),
      ).rejects.toThrow('Invalid chain ID');

      expect(spyGetAddress).not.toHaveBeenCalled();
      expect(spyAddTransaction).not.toHaveBeenCalled();
      expectSelectedNetworkUnchanged();
    },
  );

  it('calls generateApprovalData with the correct parameters', async () => {
    spyGetAddress.mockResolvedValue('0xMockAddress');

    await handleApproveUrl({
      // TODO: Replace "any" with type
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ethUrl: mockEthUrl as any,
      origin: mockOrigin,
    });

    expect(spyGenerateApproveData).toHaveBeenCalledWith({
      spender: '0xMockAddress',
      value: '7b',
    });
  });

  it('calls addTransaction with the correct parameters', async () => {
    await handleApproveUrl({
      // TODO: Replace "any" with type
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ethUrl: mockEthUrl as any,
      origin: mockOrigin,
    });

    expect(spyAddTransaction).toHaveBeenCalledWith(
      {
        to: MOCK_TARGET_ADDRESS,
        from: MOCK_SENDER_ADDRESS,
        value: '0x0',
        data: 'fakeApproveData',
      },
      {
        deviceConfirmedOn: 'metamask_mobile',
        networkClientId: 'mockNetworkClientId',
        origin: mockOrigin,
        securityAlertResponse: undefined,
      },
    );
  });

  it('calls getAddress with the correct parameters', async () => {
    await handleApproveUrl({
      // TODO: Replace "any" with type
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ethUrl: mockEthUrl as any,
      origin: mockOrigin,
    });

    expect(spyGetAddress).toHaveBeenCalledWith(
      mockEthUrl.parameters?.address as string,
      toHex(mockEthUrl.chain_id),
    );
  });

  it('calls showSimpleNotification with the correct parameters if the spender address is invalid', async () => {
    spyGetAddress.mockResolvedValue('');

    await handleApproveUrl({
      // TODO: Replace "any" with type
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ethUrl: mockEthUrl as any,
      origin: mockOrigin,
    });

    expect(spyShowSimpleNotification).toHaveBeenCalledWith({
      status: 'simple_notification_rejected',
      duration: 5000,
      title: 'transaction.invalid_recipient',
      description: 'transaction.invalid_recipient_description',
    });
  });

  it('calls navigate with the correct parameters if the spender address is invalid', async () => {
    spyGetAddress.mockResolvedValue('');

    await handleApproveUrl({
      // TODO: Replace "any" with type
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ethUrl: mockEthUrl as any,
      origin: mockOrigin,
    });

    expect(NavigationService.navigation.navigate).toHaveBeenCalledWith(
      Routes.WALLET.HOME,
    );
    expect(spyGenerateApproveData).not.toHaveBeenCalled();
    expect(spyAddTransaction).not.toHaveBeenCalled();
  });

  it('does not call showSimpleNotification if the spender address is valid', async () => {
    spyGetAddress.mockResolvedValue('0xMockAddress');

    await handleApproveUrl({
      // TODO: Replace "any" with type
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ethUrl: mockEthUrl as any,
      origin: mockOrigin,
    });

    expect(spyShowSimpleNotification).not.toHaveBeenCalled();
  });

  it('does not call navigate if the spender address is valid', async () => {
    spyGetAddress.mockResolvedValue('0xMockAddress');

    await handleApproveUrl({
      // TODO: Replace "any" with type
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ethUrl: mockEthUrl as any,
      origin: mockOrigin,
    });

    expect(NavigationService.navigation.navigate).not.toHaveBeenCalled();
  });

  it('throws an error if the uint256 parameter is not a number', async () => {
    const mockEthUrlWithInvalidUint256 = {
      ...mockEthUrl,
      parameters: { uint256: 'invalidUint256', address: '0xMockAddress' },
    };

    await expect(
      handleApproveUrl({
        // TODO: Replace "any" with type
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ethUrl: mockEthUrlWithInvalidUint256 as any,
        origin: mockOrigin,
      }),
    ).rejects.toThrow('The parameter uint256 should be a number');
  });

  it('throws an error if the uint256 parameter is not an integer', async () => {
    const mockEthUrlWithInvalidUint256 = {
      ...mockEthUrl,
      parameters: { uint256: '1.23', address: '0xMockAddress' },
    };

    await expect(
      handleApproveUrl({
        // TODO: Replace "any" with type
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ethUrl: mockEthUrlWithInvalidUint256 as any,
        origin: mockOrigin,
      }),
    ).rejects.toThrow('The parameter uint256 should be an integer');
  });

  it('calls validateWithPPOM with the correct parameters', async () => {
    spyGetAddress.mockResolvedValue('0xMockAddress');

    await handleApproveUrl({
      // TODO: Replace "any" with type
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ethUrl: mockEthUrl as any,
      origin: mockOrigin,
    });

    expect(spyValidateWithPPOM).toHaveBeenCalledWith({
      txParams: {
        to: MOCK_TARGET_ADDRESS,
        from: MOCK_SENDER_ADDRESS,
        value: '0x0',
        data: 'fakeApproveData',
      },
      origin: mockOrigin,
      chainId: toHex(mockEthUrl.chain_id),
      networkClientId: 'mockNetworkClientId',
    });
  });
});
