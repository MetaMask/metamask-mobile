/**
 * Behavioural tests for `eth_sendTransaction` account and scope validation in
 * `WalletConnect2Session`.
 *
 * Unlike `WalletConnect2Session.test.ts`, the permission stack is NOT mocked:
 * `checkActiveAccountAndChainId`, `Permissions` and a real
 * `PermissionController` holding CAIP-25 permissions are exercised. Only the
 * WalletKit transport, BackgroundBridge, PPOM, the store and the network
 * selectors are mocked, and `addTransaction` is a recording sink.
 */
import WalletConnect2Session from './WalletConnect2Session';
import { IWalletKit, WalletKitTypes } from '@reown/walletkit';
import { SessionTypes } from '@walletconnect/types';
import { CaipChainId } from '@metamask/utils';
import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  type MockAnyNamespace,
} from '@metamask/messenger';
import { PermissionController } from '@metamask/permission-controller';
import {
  caip25CaveatBuilder,
  Caip25CaveatType,
  caip25EndowmentBuilder,
  Caip25EndowmentPermissionName,
} from '@metamask/chain-agnostic-permission';
import { unrestrictedMethods } from '../Permissions/specifications';
import { addTransaction } from '../../util/transaction-controller';

jest.mock('../../util/transaction-controller', () => ({
  __esModule: true,
  addTransaction: jest.fn(),
}));
jest.mock('../../lib/ppom/ppom-util', () => ({
  __esModule: true,
  default: { validateRequest: jest.fn() },
}));
jest.mock('../BackgroundBridge/BackgroundBridge', () =>
  jest.fn().mockImplementation(() => ({
    onMessage: jest.fn(),
    onDisconnect: jest.fn(),
  })),
);
jest.mock('../NativeModules', () => ({ Minimizer: { goBack: jest.fn() } }));
jest.mock('../Engine', () => {
  const mockEngine = {
    context: {},
    controllerMessenger: { call: jest.fn() },
  };
  return { __esModule: true, default: mockEngine, context: mockEngine.context };
});
jest.mock('../../store', () => ({
  store: { getState: jest.fn(), dispatch: jest.fn(), subscribe: jest.fn() },
}));
jest.mock('../../selectors/networkController', () => ({
  ...jest.requireActual('../../selectors/networkController'),
  selectEvmChainId: jest.fn(),
  selectNetworkConfigurationsByCaipChainId: jest.fn(),
  selectEvmNetworkConfigurationsByChainId: jest.fn(),
}));
jest.mock('../../selectors/selectedNetworkController', () => ({
  ...jest.requireActual('../../selectors/selectedNetworkController'),
  selectPerOriginChainId: jest.fn(),
}));
jest.mock('./wc-utils', () => ({
  ...jest.requireActual('./wc-utils'),
  hideWCLoadingState: jest.fn(),
  showWCLoadingState: jest.fn(),
}));

const CHANNEL_ID = 'wc-channel-test';
const TOPIC = 'topic-test';
const PERMISSION_ERROR_MESSAGE =
  'Invalid parameters: must provide a permitted Ethereum address.';

// Permitted on eip155:1 and eip155:137.
const ACCOUNT_BOTH_SCOPES = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';
// Present in the wallet but not permitted for this session.
const ACCOUNT_NOT_PERMITTED = '0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359';
// Permitted on eip155:1 only.
const ACCOUNT_MAINNET_ONLY = '0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB';

type PermissionControllerOptions = ConstructorParameters<
  typeof PermissionController
>[0];

const buildPermissionController = (
  accountsByScope: Record<string, string[]>,
) => {
  const rootMessenger = new Messenger<MockAnyNamespace>({
    namespace: MOCK_ANY_NAMESPACE,
  });
  const optionalScopes = Object.fromEntries(
    Object.entries(accountsByScope).map(([scope, accounts]) => [
      scope,
      { accounts: accounts.map((account) => `${scope}:${account}`) },
    ]),
  );

  return new PermissionController({
    messenger: new Messenger<
      'PermissionController',
      never,
      never,
      typeof rootMessenger
    >({
      namespace: 'PermissionController',
      parent: rootMessenger,
    }),
    caveatSpecifications: {
      [Caip25CaveatType]: caip25CaveatBuilder({
        listAccounts: () => [],
        findNetworkClientIdByChainId: () => 'mainnet',
        isNonEvmScopeSupported: () => false,
        getNonEvmAccountAddresses: () => [],
      }),
    },
    permissionSpecifications: {
      [caip25EndowmentBuilder.targetName]:
        caip25EndowmentBuilder.specificationBuilder({}),
    },
    unrestrictedMethods,
    state: {
      subjects: {
        [CHANNEL_ID]: {
          origin: CHANNEL_ID,
          permissions: {
            [Caip25EndowmentPermissionName]: {
              id: 'permission-1',
              parentCapability: Caip25EndowmentPermissionName,
              invoker: CHANNEL_ID,
              date: 1,
              caveats: [
                {
                  type: Caip25CaveatType,
                  value: {
                    requiredScopes: {},
                    optionalScopes,
                    sessionProperties: {},
                    isMultichainOrigin: false,
                  },
                },
              ],
            },
          },
        },
      },
    } as unknown as PermissionControllerOptions['state'],
  });
};

const buildSendTransactionRequest = (
  id: number,
  scope: CaipChainId,
  txParams: Record<string, unknown>,
) =>
  ({
    id,
    topic: TOPIC,
    params: {
      request: { method: 'eth_sendTransaction', params: [txParams] },
      chainId: scope,
    },
    verifyContext: {
      verified: {
        origin: 'https://example.com',
        validation: 'UNKNOWN',
        verifyUrl: '',
      },
    },
  }) as unknown as WalletKitTypes.SessionRequest;

const buildTxParams = (from: string) => ({
  from,
  to: '0x0000000000000000000000000000000000000001',
  value: '0x1',
  data: '0x',
});

describe('WalletConnect2Session eth_sendTransaction account scoping', () => {
  const Engine = jest.requireMock('../Engine').default;
  const { store } = jest.requireMock('../../store');
  const networkSelectors = jest.requireMock(
    '../../selectors/networkController',
  );
  const { selectPerOriginChainId } = jest.requireMock(
    '../../selectors/selectedNetworkController',
  );
  const mockAddTransaction = jest.mocked(addTransaction);

  let respondSessionRequest: jest.Mock;
  let session: WalletConnect2Session;
  let nextRequestId = 1;

  const sendTransaction = async (
    scope: CaipChainId,
    txParams: Record<string, unknown>,
  ) => {
    const id = nextRequestId++;

    await session.handleRequest(
      buildSendTransactionRequest(id, scope, txParams),
    );

    return respondSessionRequest.mock.calls.at(-1)?.[0]?.response;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    nextRequestId = 1;

    Engine.context.PermissionController = buildPermissionController({
      'eip155:1': [
        ACCOUNT_BOTH_SCOPES.toLowerCase(),
        ACCOUNT_MAINNET_ONLY.toLowerCase(),
      ],
      'eip155:137': [ACCOUNT_BOTH_SCOPES.toLowerCase()],
    });
    Engine.context.KeyringController = { isUnlocked: () => true };
    Engine.context.AccountsController = {
      getAccountByAddress: () => undefined,
      getSelectedAccount: () => ({ address: ACCOUNT_BOTH_SCOPES }),
    };
    Engine.context.AccountTreeController = {};
    Engine.context.ApprovalController = { clearRequests: jest.fn() };
    Engine.context.NetworkController = {
      getNetworkConfigurationByNetworkClientId: (networkClientId: string) =>
        ({
          mainnet: { chainId: '0x1' },
          'polygon-mainnet': { chainId: '0x89' },
        })[networkClientId],
      getNetworkClientById: (networkClientId: string) => ({
        configuration: {
          chainId: networkClientId === 'mainnet' ? '0x1' : '0x89',
        },
      }),
    };

    store.getState.mockReturnValue({
      sdk: {},
      engine: { backgroundState: {} },
    });
    networkSelectors.selectNetworkConfigurationsByCaipChainId.mockReturnValue({
      'eip155:1': { chainId: '0x1' },
      'eip155:137': { chainId: '0x89' },
    });
    networkSelectors.selectEvmNetworkConfigurationsByChainId.mockReturnValue({
      '0x1': { rpcEndpoints: [{ networkClientId: 'mainnet' }] },
      '0x89': { rpcEndpoints: [{ networkClientId: 'polygon-mainnet' }] },
    });
    selectPerOriginChainId.mockReturnValue('0x89');

    mockAddTransaction.mockResolvedValue({
      result: Promise.resolve('0xhash'),
      transactionMeta: { id: 'tx-1' },
    } as unknown as Awaited<ReturnType<typeof addTransaction>>);

    respondSessionRequest = jest.fn().mockResolvedValue(undefined);
    session = new WalletConnect2Session({
      web3Wallet: {
        respondSessionRequest,
        getPendingSessionRequests: jest.fn().mockReturnValue([]),
      } as unknown as IWalletKit,
      session: {
        topic: TOPIC,
        pairingTopic: 'pairing-test',
        peer: {
          metadata: { url: 'https://example.com', name: 'Dapp', icons: [] },
        },
        namespaces: {},
      } as unknown as SessionTypes.Struct,
      channelId: CHANNEL_ID,
      deeplink: false,
      navigation: { navigate: jest.fn() } as unknown as ConstructorParameters<
        typeof WalletConnect2Session
      >[0]['navigation'],
    });
  });

  it('forwards a transaction from a permitted account', async () => {
    const response = await sendTransaction(
      'eip155:137',
      buildTxParams(ACCOUNT_BOTH_SCOPES),
    );

    expect(mockAddTransaction).toHaveBeenCalledTimes(1);
    expect(response.result).toBe('0xhash');
  });

  it('forwards a permitted account regardless of address casing', async () => {
    await sendTransaction(
      'eip155:137',
      buildTxParams(ACCOUNT_BOTH_SCOPES.toLowerCase()),
    );

    expect(mockAddTransaction).toHaveBeenCalledTimes(1);
  });

  it('rejects an account that is not permitted for the session', async () => {
    const response = await sendTransaction(
      'eip155:137',
      buildTxParams(ACCOUNT_NOT_PERMITTED),
    );

    expect(mockAddTransaction).not.toHaveBeenCalled();
    expect(response.error.message).toBe(PERMISSION_ERROR_MESSAGE);
  });

  it('rejects an unpermitted account regardless of address casing', async () => {
    const response = await sendTransaction(
      'eip155:137',
      buildTxParams(ACCOUNT_NOT_PERMITTED.toLowerCase()),
    );

    expect(mockAddTransaction).not.toHaveBeenCalled();
    expect(response.error.message).toBe(PERMISSION_ERROR_MESSAGE);
  });

  it('rejects an account that is only permitted on a different scope', async () => {
    const response = await sendTransaction(
      'eip155:137',
      buildTxParams(ACCOUNT_MAINNET_ONLY),
    );

    expect(mockAddTransaction).not.toHaveBeenCalled();
    expect(response.error.message).toBe(PERMISSION_ERROR_MESSAGE);
  });

  it('forwards an account on the scope where it is permitted', async () => {
    selectPerOriginChainId.mockReturnValue('0x1');

    await sendTransaction('eip155:1', buildTxParams(ACCOUNT_MAINNET_ONLY));

    expect(mockAddTransaction).toHaveBeenCalledTimes(1);
  });

  it('rejects a transaction with an empty from address', async () => {
    const response = await sendTransaction('eip155:137', buildTxParams(''));

    expect(mockAddTransaction).not.toHaveBeenCalled();
    expect(response.error.message).toBe(
      'Invalid parameters: must provide an Ethereum address.',
    );
  });

  it('rejects a transaction with a missing from address', async () => {
    const response = await sendTransaction('eip155:137', {
  it('rejects a transaction with an empty from address', async () => {
    const response = await sendTransaction('eip155:137', buildTxParams(''));

    expect(mockAddTransaction).not.toHaveBeenCalled();
    expect(response.error.message).toBe(
      'Invalid parameters: must provide an Ethereum address.',
    );
  });

  it('rejects a transaction on a chain the session is not permitted for', async () => {
    networkSelectors.selectNetworkConfigurationsByCaipChainId.mockReturnValue({
      'eip155:1': { chainId: '0x1' },
      'eip155:137': { chainId: '0x89' },
      'eip155:10': { chainId: '0xa' },
    });

    await expect(
      sendTransaction('eip155:10', buildTxParams(ACCOUNT_BOTH_SCOPES)),
    ).rejects.toThrow(
      'Invalid parameters: active chainId is different than the one provided.',
    );
    expect(mockAddTransaction).not.toHaveBeenCalled();
  });
});
