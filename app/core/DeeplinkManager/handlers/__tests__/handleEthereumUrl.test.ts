import { getNativeTokenAddress } from '@metamask/assets-controllers';
import { toHex } from '@metamask/controller-utils';
import type { Hex } from '@metamask/byte-utils';
import { parse, type ParseOutput } from 'eth-url-parser';
import { Alert } from 'react-native';
import { ETH_ACTIONS } from '../../../../constants/deeplinks';
import handleEthereumUrl from '../handleEthereumUrl';
import { getDecimalChainId } from '../../../../util/networks';
import Engine from '../../../Engine';
import {
  addTransactionForDeeplink,
  getDeeplinkChainId,
} from '../../../../components/Views/confirmations/utils/deeplink';
import NavigationService from '../../../NavigationService';
import Routes from '../../../../constants/navigation/Routes';
import { getAddress } from '../../../../util/address';
import { handleSendPageNavigation } from '../../../../components/Views/confirmations/utils/send';
import { selectAssetsBySelectedAccountGroup } from '../../../../selectors/assets/assets-list';
import AppConstants from '../../../AppConstants';
import NotificationManager from '../../../NotificationManager';
import { getPermittedAccounts } from '../../../Permissions';

jest.mock('../../../NotificationManager', () => ({
  showSimpleNotification: jest.fn(),
}));

jest.mock('../../../Permissions', () => ({
  getPermittedAccounts: jest.fn(),
}));

const MOCK_SELECTED_ADDRESS = '0xAbCdEf0000000000000000000000000000000001';
const MOCK_SPENDER_ADDRESS = '0x000000000000000000000000000000000000dEaD';

jest.mock('../../../NavigationService', () => ({
  navigation: {
    navigate: jest.fn(),
  },
}));

jest.mock('react-native');

jest.mock('../../../../util/address', () => ({
  ...jest.requireActual('../../../../util/address'),
  getAddress: jest.fn(),
}));

jest.mock('eth-url-parser', () => ({
  parse: jest.fn(),
}));

jest.mock('../../../../util/networks', () => ({
  getDecimalChainId: jest.fn(),
}));

jest.mock('../../../../../locales/i18n', () => ({
  strings: jest.fn((key) => key),
}));

jest.mock('../../../Engine', () => ({
  context: {
    MultichainNetworkController: {
      state: {
        isEvmSelected: true,
      },
      setActiveNetwork: jest.fn(),
    },
    AccountsController: {
      getSelectedAccount: jest.fn(() => ({ address: MOCK_SELECTED_ADDRESS })),
    },
    KeyringController: {
      isUnlocked: jest.fn(() => true),
    },
    NetworkController: {
      state: { selectedNetworkClientId: 'linea-mainnet' },
      getNetworkClientById: jest.fn(() => ({
        configuration: { chainId: '0xe708' },
      })),
      findNetworkClientIdByChainId: jest.fn(),
      setActiveNetwork: jest.fn(),
      setProviderType: jest.fn(),
    },
  },
}));

jest.mock('../../../redux', () => ({
  store: { getState: jest.fn(() => ({})) },
}));

jest.mock('../../../../selectors/assets/assets-list', () => ({
  selectAssetsBySelectedAccountGroup: jest.fn(),
}));

jest.mock('../../../../components/Views/confirmations/utils/send', () => ({
  ...jest.requireActual(
    '../../../../components/Views/confirmations/utils/send',
  ),
  handleSendPageNavigation: jest.fn(),
}));

jest.mock('../handleSolanaUrl', () => ({
  mapDeeplinkOriginToInitSendLocation: jest.fn(() => 'Deeplink'),
}));

jest.mock('../../../../components/Views/confirmations/utils/deeplink');

describe('handleEthereumUrl', () => {
  const mockParse = jest.mocked(parse);
  const mockGetDecimalChainId = jest.mocked(getDecimalChainId);
  const mockGetDeeplinkChainId = jest.mocked(getDeeplinkChainId);
  const mockGetAddress = jest.mocked(getAddress);
  const mockFindNetworkClientIdByChainId = jest.mocked(
    Engine.context.NetworkController.findNetworkClientIdByChainId,
  );
  const mockAddTransactionForDeeplink = jest.mocked(addTransactionForDeeplink);
  const mockNavigate = jest.mocked(NavigationService.navigation.navigate);
  const mockGetPermittedAccounts = jest.mocked(getPermittedAccounts);
  const mockShowSimpleNotification = jest.mocked(
    NotificationManager.showSimpleNotification,
  );
  const parsedUrl = (value: object) => value as ParseOutput;
  const expectSelectedNetworkUnchanged = () => {
    const { MultichainNetworkController, NetworkController } = Engine.context;
    expect(MultichainNetworkController.setActiveNetwork).not.toHaveBeenCalled();
    expect(NetworkController.setActiveNetwork).not.toHaveBeenCalled();
    expect(NetworkController.setProviderType).not.toHaveBeenCalled();
  };

  beforeEach(() => {
    jest.clearAllMocks();

    // Reset shared mock state mutated by other tests (e.g. the non-EVM test
    // sets isEvmSelected = false). jest.clearAllMocks() does not restore plain
    // object properties.
    (
      Engine.context.MultichainNetworkController.state as {
        isEvmSelected: boolean;
      }
    ).isEvmSelected = true;
    Engine.context.MultichainNetworkController.setActiveNetwork = jest.fn();

    mockParse.mockReturnValue(
      parsedUrl({
        function_name: ETH_ACTIONS.TRANSFER,
        chain_id: 1,
        parameters: { uint256: '1' },
      }),
    );

    mockGetDeeplinkChainId.mockReturnValue('0x1');
    mockGetAddress.mockResolvedValue(MOCK_SPENDER_ADDRESS);
    mockFindNetworkClientIdByChainId.mockReturnValue('mainnet');
    mockAddTransactionForDeeplink.mockResolvedValue(
      {} as ReturnType<typeof addTransactionForDeeplink>,
    );
    jest
      .mocked(Engine.context.AccountsController.getSelectedAccount)
      .mockReturnValue({ address: MOCK_SELECTED_ADDRESS } as ReturnType<
        typeof Engine.context.AccountsController.getSelectedAccount
      >);
    mockGetPermittedAccounts.mockReturnValue([]);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('alerts and throws on invalid URL', () => {
    const spyAlert = jest.spyOn(Alert, 'alert');

    const url = 'invalid_url';
    const origin = 'test_origin';

    mockParse.mockImplementation(() => {
      throw new Error('Invalid URL');
    });

    handleEthereumUrl({ url, origin });

    expect(spyAlert).toHaveBeenCalledWith(
      'deeplink.invalid',
      'Error: Invalid URL',
    );
  });

  it('shows deprecation modal if url is a goerli url', () => {
    const url = 'ethereum:transfer';
    const origin = 'test_origin';
    mockParse.mockReturnValue(
      parsedUrl({
        function_name: ETH_ACTIONS.TRANSFER,
        chain_id: 5,
      }),
    );

    mockGetDecimalChainId.mockReturnValue(5);

    handleEthereumUrl({ url, origin });

    expect(NavigationService.navigation.navigate).toHaveBeenCalledWith(
      'DeprecatedNetworkDetails',
      {},
    );
    expectSelectedNetworkUnchanged();
  });

  it('adds the approval with the resolved spender without changing the selected network', async () => {
    mockGetDeeplinkChainId.mockReturnValue('0x2105');
    mockParse.mockReturnValue(
      parsedUrl({
        function_name: ETH_ACTIONS.APPROVE,
        chain_id: '8453',
        parameters: { address: 'spender.eth', uint256: '1' },
      }),
    );

    await handleEthereumUrl({ url: 'ethereum:approve', origin: 'test_origin' });

    expect(mockFindNetworkClientIdByChainId).toHaveBeenCalledWith('0x2105');
    expect(mockGetAddress).toHaveBeenCalledWith('spender.eth', '0x2105');
    expect(mockAddTransactionForDeeplink).toHaveBeenCalledWith({
      function_name: ETH_ACTIONS.APPROVE,
      chain_id: '8453',
      parameters: { address: MOCK_SPENDER_ADDRESS, uint256: '1' },
      origin: 'test_origin',
    });
    expectSelectedNetworkUnchanged();
  });

  it('keeps an approval without a chain on the network selected when the link was opened', async () => {
    const selectedChainIds: Hex[] = ['0xe708', '0x2105'];
    mockGetDeeplinkChainId.mockImplementation(({ chain_id }) =>
      chain_id ? toHex(chain_id) : (selectedChainIds.shift() as Hex),
    );
    mockGetPermittedAccounts.mockReturnValue([MOCK_SELECTED_ADDRESS]);
    mockParse.mockReturnValue(
      parsedUrl({
        function_name: ETH_ACTIONS.APPROVE,
        parameters: { address: 'spender.eth', uint256: '1' },
      }),
    );

    await handleEthereumUrl({
      url: 'ethereum:approve',
      origin: 'https://dapp.example',
    });

    expect(mockGetPermittedAccounts).toHaveBeenCalledWith(
      'https://dapp.example',
      { scope: 'eip155:59144' },
    );
    expect(mockGetAddress).toHaveBeenCalledWith('spender.eth', '0xe708');
    expect(mockAddTransactionForDeeplink).toHaveBeenCalledWith(
      expect.objectContaining({ chain_id: '59144' }),
    );
  });

  it('shows network not found alert before resolving the spender when the approval chain is not in the wallet', async () => {
    const spyAlert = jest.spyOn(Alert, 'alert');
    mockFindNetworkClientIdByChainId.mockImplementation(() => {
      throw new Error('Invalid chain ID "0x89"');
    });
    mockParse.mockReturnValue(
      parsedUrl({
        function_name: ETH_ACTIONS.APPROVE,
        chain_id: '137',
        parameters: { address: MOCK_SPENDER_ADDRESS, uint256: '1' },
      }),
    );

    await handleEthereumUrl({ url: 'ethereum:approve', origin: 'test_origin' });

    expect(spyAlert).toHaveBeenCalledWith(
      'send.network_not_found_title',
      'send.network_not_found_description',
    );
    expect(mockGetAddress).not.toHaveBeenCalled();
    expect(mockAddTransactionForDeeplink).not.toHaveBeenCalled();
  });

  it('rejects an approval with an invalid spender and returns to the wallet', async () => {
    mockGetAddress.mockResolvedValue(null);
    mockParse.mockReturnValue(
      parsedUrl({
        function_name: ETH_ACTIONS.APPROVE,
        chain_id: '1',
        parameters: { address: 'not-an-address', uint256: '1' },
      }),
    );

    await handleEthereumUrl({ url: 'ethereum:approve', origin: 'test_origin' });

    expect(mockShowSimpleNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'simple_notification_rejected',
        title: 'transaction.invalid_recipient',
        description: 'transaction.invalid_recipient_description',
      }),
    );
    expect(mockNavigate).toHaveBeenCalledWith(Routes.WALLET.HOME);
    expect(mockAddTransactionForDeeplink).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'a transfer', functionName: ETH_ACTIONS.TRANSFER },
    { name: 'another function call', functionName: 'unknown' },
  ])(
    'passes $name to addTransactionForDeeplink unchanged',
    async ({ functionName }) => {
      const url = 'ethereum:x';
      const origin = 'test_origin';
      mockParse.mockReturnValue(
        parsedUrl({
          function_name: functionName,
          chain_id: '1',
          parameters: { address: 'not-resolved.eth', uint256: '1' },
        }),
      );

      await handleEthereumUrl({ url, origin });

      expect(mockGetAddress).not.toHaveBeenCalled();
      expect(mockAddTransactionForDeeplink).toHaveBeenCalledWith({
        function_name: functionName,
        chain_id: '1',
        parameters: { address: 'not-resolved.eth', uint256: '1' },
        origin,
      });
    },
  );

  it('shows network not found alert when send cannot resolve chain', async () => {
    const spyAlert = jest.spyOn(Alert, 'alert');
    const url = 'ethereum:transfer';
    const origin = 'test_origin';

    mockAddTransactionForDeeplink.mockRejectedValue(
      new Error('Unable to find network with chain id 0xa'),
    );
    mockParse.mockReturnValue(
      parsedUrl({
        function_name: ETH_ACTIONS.TRANSFER,
        chain_id: 10,
        parameters: { uint256: '1' },
      }),
    );

    await handleEthereumUrl({ url, origin });

    expect(spyAlert).toHaveBeenCalledWith(
      'send.network_not_found_title',
      'send.network_not_found_description',
    );
    expect(NavigationService.navigation.navigate).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'an approval', functionName: ETH_ACTIONS.APPROVE },
    { name: 'a transfer', functionName: ETH_ACTIONS.TRANSFER },
  ])('keeps a non-EVM network selected for $name', async ({ functionName }) => {
    mockParse.mockReturnValue(
      parsedUrl({
        function_name: functionName,
        chain_id: '8453',
        parameters: { uint256: '1' },
      }),
    );

    // Override the mock for this specific test
    const mockState = Engine.context.MultichainNetworkController.state as {
      isEvmSelected: boolean;
    };
    mockState.isEvmSelected = false;

    await handleEthereumUrl({ url: 'ethereum:x', origin: 'test_origin' });

    expect(mockAddTransactionForDeeplink).toHaveBeenCalled();
    expectSelectedNetworkUnchanged();
  });

  // Regression test for https://github.com/MetaMask/metamask-mobile/issues/23672
  it('sanitizes scientific notation uint256 before forwarding to addTransactionForDeeplink', async () => {
    mockParse.mockReturnValue(
      parsedUrl({
        function_name: ETH_ACTIONS.TRANSFER,
        target_address: '0xE7C3D8C9a439feDe00D2600032D5dB0Be71C3c29',
        chain_id: '137',
        parameters: {
          address: '0xacdba8db799eff1e83b6aa95b493790f7a3df86b',
          uint256: '1e+21',
        },
      }),
    );

    await handleEthereumUrl({
      url: 'ethereum:transfer',
      origin: 'test_origin',
    });

    const forwardedUint256 =
      mockAddTransactionForDeeplink.mock.calls[0][0].parameters?.uint256;
    expect(forwardedUint256).toBe('1000000000000000000000');
  });

  describe('in-app browser origins', () => {
    const pageOrigin = 'https://dapp.example';

    it.each([
      { name: 'a page that is not connected', origin: pageOrigin },
      {
        name: 'a request the browser could not attribute to a page',
        origin: AppConstants.DEEPLINKS.ORIGIN_IN_APP_BROWSER,
      },
    ])('rejects a transaction from $name', async ({ origin }) => {
      await handleEthereumUrl({ url: 'ethereum:transfer', origin });

      expect(mockAddTransactionForDeeplink).not.toHaveBeenCalled();
      expectSelectedNetworkUnchanged();
      expect(mockShowSimpleNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'simple_notification_rejected',
          title: 'deeplink.site_not_connected_title',
          description: 'deeplink.site_not_connected_description',
        }),
      );
    });

    it('rejects a transaction when the page is connected to a different account', async () => {
      mockGetPermittedAccounts.mockReturnValue([
        '0x0000000000000000000000000000000000000002',
      ]);

      await handleEthereumUrl({ url: 'ethereum:transfer', origin: pageOrigin });

      expect(mockGetPermittedAccounts).toHaveBeenCalledWith(pageOrigin, {
        scope: 'eip155:1',
      });
      expect(mockAddTransactionForDeeplink).not.toHaveBeenCalled();
      expect(mockShowSimpleNotification).toHaveBeenCalled();
    });

    it('checks permitted accounts on the chain the request runs on', async () => {
      const ethUrl = parsedUrl({ function_name: ETH_ACTIONS.APPROVE });
      mockGetDeeplinkChainId.mockReturnValue('0xe708');
      mockParse.mockReturnValue(ethUrl);

      await handleEthereumUrl({ url: 'ethereum:x', origin: pageOrigin });

      expect(mockGetDeeplinkChainId).toHaveBeenCalledWith(ethUrl);
      expect(mockGetPermittedAccounts).toHaveBeenCalledWith(pageOrigin, {
        scope: 'eip155:59144',
      });
    });

    it('ignores the request without a notification while the wallet is locked', async () => {
      jest
        .mocked(Engine.context.KeyringController.isUnlocked)
        .mockReturnValueOnce(false);

      await handleEthereumUrl({ url: 'ethereum:transfer', origin: pageOrigin });

      expect(mockGetPermittedAccounts).not.toHaveBeenCalled();
      expect(mockAddTransactionForDeeplink).not.toHaveBeenCalled();
      expect(mockShowSimpleNotification).not.toHaveBeenCalled();
    });

    it('rejects an approval from a page that is not connected', async () => {
      mockParse.mockReturnValue(
        parsedUrl({ function_name: ETH_ACTIONS.APPROVE, chain_id: 1 }),
      );

      await handleEthereumUrl({ url: 'ethereum:approve', origin: pageOrigin });

      expect(mockGetAddress).not.toHaveBeenCalled();
      expect(mockAddTransactionForDeeplink).not.toHaveBeenCalled();
      expect(mockShowSimpleNotification).toHaveBeenCalled();
    });

    it('does not open Send for a link without an amount from a page that is not connected', async () => {
      mockParse.mockReturnValue(
        parsedUrl({
          target_address: '0xacdba8db799eff1e83b6aa95b493790f7a3df86b',
          chain_id: '1',
        }),
      );

      await handleEthereumUrl({ url: 'ethereum:x', origin: pageOrigin });

      expect(jest.mocked(handleSendPageNavigation)).not.toHaveBeenCalled();
      expect(mockShowSimpleNotification).toHaveBeenCalled();
    });

    it('adds the transaction when the page is connected to the selected account', async () => {
      mockGetPermittedAccounts.mockReturnValue([
        MOCK_SELECTED_ADDRESS.toLowerCase(),
      ]);

      await handleEthereumUrl({ url: 'ethereum:transfer', origin: pageOrigin });

      expect(mockAddTransactionForDeeplink).toHaveBeenCalledWith(
        expect.objectContaining({ origin: pageOrigin }),
      );
      expect(mockShowSimpleNotification).not.toHaveBeenCalled();
    });

    it.each([
      AppConstants.DEEPLINKS.ORIGIN_DEEPLINK,
      AppConstants.DEEPLINKS.ORIGIN_QR_CODE,
    ])('does not require a connection for origin %s', async (origin) => {
      await handleEthereumUrl({ url: 'ethereum:transfer', origin });

      expect(mockGetPermittedAccounts).not.toHaveBeenCalled();
      expect(mockAddTransactionForDeeplink).toHaveBeenCalledWith(
        expect.objectContaining({ origin }),
      );
    });
  });

  // Regression tests for https://github.com/MetaMask/metamask-mobile/issues/37818
  describe('links without an amount', () => {
    const RECIPIENT = '0xacdba8db799eff1e83b6aa95b493790f7a3df86b';
    const USDC = '0xA0b86991c6218b36c1d19d4a2e9eB0cE3606eB48';
    const nativeEthAsset = {
      assetId: getNativeTokenAddress('0x1'),
      chainId: '0x1',
      symbol: 'ETH',
    };
    const usdcAsset = {
      assetId: USDC.toLowerCase(),
      chainId: '0x1',
      symbol: 'USDC',
    };

    const mockHandleSendPageNavigation = jest.mocked(handleSendPageNavigation);
    const mockSelectAssets = jest.mocked(selectAssetsBySelectedAccountGroup);

    beforeEach(() => {
      mockSelectAssets.mockReturnValue({
        '0x1': [nativeEthAsset, usdcAsset],
      } as unknown as ReturnType<typeof selectAssetsBySelectedAccountGroup>);
    });

    it('opens the Send flow with native asset and recipient for a plain send without value', async () => {
      mockParse.mockReturnValue(
        parsedUrl({ target_address: RECIPIENT, chain_id: '1' }),
      );

      await handleEthereumUrl({
        url: `ethereum:${RECIPIENT}@1`,
        origin: 'test_origin',
      });

      expect(mockHandleSendPageNavigation).toHaveBeenCalledWith(mockNavigate, {
        location: 'Deeplink',
        asset: nativeEthAsset,
        predefinedRecipient: { address: RECIPIENT, chainType: 'evm' },
      });
      expect(mockAddTransactionForDeeplink).not.toHaveBeenCalled();
    });

    it('opens the Send flow with the token and recipient for a transfer without uint256', async () => {
      mockParse.mockReturnValue(
        parsedUrl({
          function_name: ETH_ACTIONS.TRANSFER,
          target_address: USDC,
          chain_id: '1',
          parameters: { address: RECIPIENT },
        }),
      );

      await handleEthereumUrl({
        url: `ethereum:${USDC}@1/transfer?address=${RECIPIENT}`,
        origin: 'test_origin',
      });

      expect(mockHandleSendPageNavigation).toHaveBeenCalledWith(mockNavigate, {
        location: 'Deeplink',
        asset: usdcAsset,
        predefinedRecipient: { address: RECIPIENT, chainType: 'evm' },
      });
      expect(mockAddTransactionForDeeplink).not.toHaveBeenCalled();
    });

    it('starts at asset selection when the account does not hold the token', async () => {
      mockSelectAssets.mockReturnValue({
        '0x1': [nativeEthAsset],
      } as unknown as ReturnType<typeof selectAssetsBySelectedAccountGroup>);
      mockParse.mockReturnValue(
        parsedUrl({
          function_name: ETH_ACTIONS.TRANSFER,
          target_address: USDC,
          chain_id: '1',
          parameters: { address: RECIPIENT },
        }),
      );

      await handleEthereumUrl({
        url: `ethereum:${USDC}@1/transfer?address=${RECIPIENT}`,
        origin: 'test_origin',
      });

      expect(mockHandleSendPageNavigation).toHaveBeenCalledWith(mockNavigate, {
        location: 'Deeplink',
        asset: undefined,
        predefinedRecipient: { address: RECIPIENT, chainType: 'evm' },
      });
    });

    it('falls back to mainnet when the link has no chain id', async () => {
      mockParse.mockReturnValue(parsedUrl({ target_address: RECIPIENT }));

      await handleEthereumUrl({
        url: `ethereum:${RECIPIENT}`,
        origin: 'test_origin',
      });

      expect(mockFindNetworkClientIdByChainId).toHaveBeenCalledWith('0x1');
      expect(mockHandleSendPageNavigation).toHaveBeenCalledWith(
        mockNavigate,
        expect.objectContaining({ asset: nativeEthAsset }),
      );
    });

    it('shows network not found alert when the chain is not in the wallet', async () => {
      const spyAlert = jest.spyOn(Alert, 'alert');
      mockFindNetworkClientIdByChainId.mockReturnValue(
        undefined as unknown as string,
      );
      mockParse.mockReturnValue(
        parsedUrl({ target_address: RECIPIENT, chain_id: '10' }),
      );

      await handleEthereumUrl({
        url: `ethereum:${RECIPIENT}@10`,
        origin: 'test_origin',
      });

      expect(spyAlert).toHaveBeenCalledWith(
        'send.network_not_found_title',
        'send.network_not_found_description',
      );
      expect(mockHandleSendPageNavigation).not.toHaveBeenCalled();
    });

    it('still builds the transaction when the link has an amount', async () => {
      mockParse.mockReturnValue(
        parsedUrl({
          target_address: RECIPIENT,
          chain_id: '1',
          parameters: { value: '1000' },
        }),
      );

      await handleEthereumUrl({
        url: `ethereum:${RECIPIENT}@1?value=1000`,
        origin: 'test_origin',
      });

      expect(mockAddTransactionForDeeplink).toHaveBeenCalled();
      expect(mockHandleSendPageNavigation).not.toHaveBeenCalled();
    });
  });
});
