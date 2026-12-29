import {
  TransactionType,
  WalletDevice,
} from '@metamask/transaction-controller';

import { ETH_ACTIONS } from '../../../../constants/deeplinks';

import Engine from '../../../../core/Engine';
import {
  generateApprovalData,
  generateTransferData,
} from '../../../../util/transactions';
import ppomUtil from '../../../../lib/ppom/ppom-util';

import {
  addTransactionForDeeplink,
  getDeeplinkChainId,
  validateWithPPOM,
  type DeeplinkRequest,
} from './deeplink';

const ORIGIN_MOCK = 'example.test-dapp.com';

jest.mock('../../../../core/Engine', () => ({
  context: {
    RemoteFeatureFlagController: {
      state: {
        remoteFeatureFlags: {},
      },
    },
    AccountsController: {
      getSelectedAccount: jest.fn(),
    },
    NetworkController: {
      state: {
        selectedNetworkClientId: 'mainnet',
        networkConfigurationsByChainId: {
          '0x1': {
            defaultRpcEndpointIndex: 0,
            rpcEndpoints: [{ networkClientId: 'mainnet' }],
          },
          '0x22': {
            defaultRpcEndpointIndex: 0,
            rpcEndpoints: [{ networkClientId: 'another-network' }],
          },
        },
      },
      findNetworkClientIdByChainId: jest.fn(),
      getNetworkClientById: jest.fn(),
    },
    TransactionController: {
      addTransaction: jest.fn(),
    },
  },
}));

jest.mock(
  '../../../../selectors/featureFlagController/confirmations',
  () => ({}),
);

jest.mock('../../../../util/transactions', () => ({
  generateApprovalData: jest.fn(),
  generateTransferData: jest.fn(),
}));

jest.mock('../../../../lib/ppom/ppom-util', () => ({
  validateRequest: jest.fn(),
}));

jest.mock('uuid', () => ({
  v4: jest.fn(),
}));

const SELECTED_CHAIN_ID_MOCK = '0xe708';

const mockSelectedNetwork = () =>
  jest
    .mocked(Engine.context.NetworkController.getNetworkClientById)
    .mockReturnValue({
      configuration: { chainId: SELECTED_CHAIN_ID_MOCK },
    } as unknown as ReturnType<
      typeof Engine.context.NetworkController.getNetworkClientById
    >);

describe('getDeeplinkChainId', () => {
  beforeEach(() => {
    mockSelectedNetwork();
  });

  it.each([ETH_ACTIONS.APPROVE, ETH_ACTIONS.TRANSFER, undefined])(
    'returns the chain in the link for %s',
    (functionName) => {
      expect(
        getDeeplinkChainId({ chain_id: '8453', function_name: functionName }),
      ).toBe('0x2105');
    },
  );

  it('returns the selected network for an approval without a chain', () => {
    expect(getDeeplinkChainId({ function_name: ETH_ACTIONS.APPROVE })).toBe(
      SELECTED_CHAIN_ID_MOCK,
    );
  });

  it.each([ETH_ACTIONS.TRANSFER, undefined])(
    'returns mainnet for %s without a chain',
    (functionName) => {
      expect(getDeeplinkChainId({ function_name: functionName })).toBe('0x1');
    },
  );
});

describe('addTransactionForDeeplink', () => {
  const TO_ADDRESS_MOCK = '0x6D404AfE1a6A07Aa3CbcBf9Fd027671Df628ebFc';
  const FROM_ADDRESS_MOCK = '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85';

  const mockEngine = jest.mocked(Engine);
  const mockGenerateTransferData = jest.mocked(generateTransferData);
  const mockGetSelectedAccount =
    mockEngine.context.AccountsController.getSelectedAccount;
  const mockAddTransaction =
    mockEngine.context.TransactionController.addTransaction;
  const mockFindNetworkClientIdByChainId =
    mockEngine.context.NetworkController.findNetworkClientIdByChainId;

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetSelectedAccount.mockReturnValue({
      address: FROM_ADDRESS_MOCK,
    } as ReturnType<
      typeof Engine.context.AccountsController.getSelectedAccount
    >);
    mockFindNetworkClientIdByChainId.mockReturnValue('mainnet');
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it('adds a native transfer transaction', async () => {
    mockFindNetworkClientIdByChainId.mockReturnValue('another-network');
    await addTransactionForDeeplink({
      chain_id: '0x22',
      parameters: {
        value: '1000',
      },
      target_address: TO_ADDRESS_MOCK,
      origin: ORIGIN_MOCK,
    } as unknown as DeeplinkRequest);

    expect(mockAddTransaction).toHaveBeenCalledWith(
      {
        from: FROM_ADDRESS_MOCK,
        to: TO_ADDRESS_MOCK,
        value: '0x3e8', // 1000 in hex
      },
      {
        networkClientId: 'another-network',
        origin: ORIGIN_MOCK,
        type: TransactionType.simpleSend,
        securityAlertResponse: {
          securityAlertId: undefined,
        },
      },
    );
  });

  it('adds a transaction to mainnet if chain_id is not provided', async () => {
    await addTransactionForDeeplink({
      parameters: {
        value: '1000',
      },
      target_address: TO_ADDRESS_MOCK,
      origin: ORIGIN_MOCK,
    } as unknown as DeeplinkRequest);

    expect(mockAddTransaction).toHaveBeenCalledWith(
      {
        from: FROM_ADDRESS_MOCK,
        to: TO_ADDRESS_MOCK,
        value: '0x3e8', // 1000 in hex
      },
      {
        networkClientId: 'mainnet',
        origin: ORIGIN_MOCK,
        type: TransactionType.simpleSend,
        securityAlertResponse: {
          securityAlertId: undefined,
        },
      },
    );
  });

  it('does not call addTransaction if it is already processing another transaction', async () => {
    const firstCall = addTransactionForDeeplink({
      parameters: {
        value: '1000',
      },
      target_address: TO_ADDRESS_MOCK,
      origin: ORIGIN_MOCK,
    } as unknown as DeeplinkRequest);

    expect(mockAddTransaction).toHaveBeenCalledTimes(1);

    addTransactionForDeeplink({
      parameters: {
        value: '9999',
      },
      target_address: TO_ADDRESS_MOCK,
      origin: ORIGIN_MOCK,
    } as unknown as DeeplinkRequest);

    expect(mockAddTransaction).toHaveBeenCalledTimes(1);

    await firstCall;
  });

  it('throws and does not add a transaction when the chain is not in the wallet', async () => {
    mockFindNetworkClientIdByChainId.mockReturnValue('');

    await expect(
      addTransactionForDeeplink({
        chain_id: '10',
        parameters: {
          value: '1000',
        },
        target_address: TO_ADDRESS_MOCK,
        origin: ORIGIN_MOCK,
      } as unknown as DeeplinkRequest),
    ).rejects.toThrow('Unable to find network with chain id 0xa');

    expect(mockAddTransaction).not.toHaveBeenCalled();
  });

  it('adds an ERC20 transfer transaction', async () => {
    const mockGeneratedDataForTransfer = 'generated-data-for-transfer';

    mockGenerateTransferData.mockReturnValue(mockGeneratedDataForTransfer);

    const ERC20_ADDRESS_MOCK = '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85';
    await addTransactionForDeeplink({
      function_name: 'transfer',
      parameters: {
        address: TO_ADDRESS_MOCK,
        uint256: '1000',
      },
      target_address: ERC20_ADDRESS_MOCK,
      origin: ORIGIN_MOCK,
    } as unknown as DeeplinkRequest);

    expect(mockGenerateTransferData).toHaveBeenCalledWith(
      'transfer',
      expect.objectContaining({
        toAddress: TO_ADDRESS_MOCK,
        amount: '0x3e8', // 1000 in hex
      }),
    );

    expect(mockAddTransaction).toHaveBeenCalledWith(
      {
        from: FROM_ADDRESS_MOCK,
        to: ERC20_ADDRESS_MOCK,
        data: mockGeneratedDataForTransfer,
      },
      {
        networkClientId: 'mainnet',
        origin: ORIGIN_MOCK,
        type: TransactionType.tokenMethodTransfer,
        securityAlertResponse: {
          securityAlertId: undefined,
        },
      },
    );
  });

  describe('approve', () => {
    const TOKEN_ADDRESS_MOCK = '0x833589fCD6eDb6e08F4C7C32d4F71b315da02913';
    const SPENDER_ADDRESS_MOCK = '0x000000000000000000000000000000000000dEaD';
    const APPROVAL_DATA_MOCK = 'generated-data-for-approve';
    const mockGenerateApprovalData = jest.mocked(generateApprovalData);

    const approveRequest = (overrides: Partial<DeeplinkRequest> = {}) =>
      ({
        function_name: ETH_ACTIONS.APPROVE,
        parameters: {
          address: SPENDER_ADDRESS_MOCK.toLowerCase(),
          uint256: '1000',
        },
        target_address: TOKEN_ADDRESS_MOCK,
        origin: ORIGIN_MOCK,
        ...overrides,
      }) as DeeplinkRequest;

    beforeEach(() => {
      mockSelectedNetwork();
      mockGenerateApprovalData.mockReturnValue(APPROVAL_DATA_MOCK);
    });

    it('adds an approval on the chain in the link', async () => {
      mockFindNetworkClientIdByChainId.mockReturnValue('base-mainnet');

      await addTransactionForDeeplink(approveRequest({ chain_id: '8453' }));

      expect(mockFindNetworkClientIdByChainId).toHaveBeenCalledWith('0x2105');
      expect(mockGenerateApprovalData).toHaveBeenCalledWith({
        spender: SPENDER_ADDRESS_MOCK,
        value: '0x3e8',
      });
      expect(mockAddTransaction).toHaveBeenCalledWith(
        {
          from: FROM_ADDRESS_MOCK,
          to: TOKEN_ADDRESS_MOCK,
          value: '0x0',
          data: APPROVAL_DATA_MOCK,
        },
        {
          deviceConfirmedOn: WalletDevice.MM_MOBILE,
          networkClientId: 'base-mainnet',
          origin: ORIGIN_MOCK,
          type: TransactionType.tokenMethodApprove,
          securityAlertResponse: {
            securityAlertId: undefined,
          },
        },
      );
    });

    it('adds an approval on the selected network when the link has no chain', async () => {
      mockFindNetworkClientIdByChainId.mockReturnValue('linea-mainnet');

      await addTransactionForDeeplink(approveRequest());

      expect(mockFindNetworkClientIdByChainId).toHaveBeenCalledWith(
        SELECTED_CHAIN_ID_MOCK,
      );
      expect(mockAddTransaction).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ networkClientId: 'linea-mainnet' }),
      );
    });

    it('keeps every digit of an amount larger than a JavaScript number can hold', async () => {
      await addTransactionForDeeplink(
        approveRequest({
          chain_id: '1',
          parameters: {
            address: SPENDER_ADDRESS_MOCK,
            uint256:
              '115792089237316195423570985008687907853269984665640564039457584007913129639935',
          },
        }),
      );

      expect(mockGenerateApprovalData).toHaveBeenCalledWith({
        spender: SPENDER_ADDRESS_MOCK,
        value: `0x${'f'.repeat(64)}`,
      });
    });
  });
});

describe('validateWithPPOM', () => {
  const mockPpomUtil = jest.mocked(ppomUtil);
  const mockUuid = jest.requireMock('uuid').v4;

  const txParams = {
    from: '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85',
    to: '0x6D404AfE1a6A07Aa3CbcBf9Fd027671Df628ebFc',
    value: '0x3e8',
  };
  const origin = 'example.test-dapp.com';
  const chainId = '0x1';
  const networkClientId = 'mainnet';

  beforeEach(() => {
    jest.clearAllMocks();
    mockUuid.mockReturnValue('test-uuid-123');
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it('calls ppomUtil.validateRequest with correct parameters', () => {
    validateWithPPOM({ txParams, origin, chainId, networkClientId });

    expect(mockPpomUtil.validateRequest).toHaveBeenCalledWith(
      {
        id: 'test-uuid-123',
        jsonrpc: '2.0',
        method: 'eth_sendTransaction',
        origin: 'example.test-dapp.com',
        params: [txParams],
      },
      {
        transactionMeta: {
          chainId: '0x1',
          networkClientId: 'mainnet',
          txParams,
        },
        securityAlertId: 'test-uuid-123',
      },
    );
  });
});
