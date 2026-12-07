import { JsonRpcEngine, JsonRpcMiddleware } from '@metamask/json-rpc-engine';
import {
  bytesToHex,
  stringToBytes,
  type CaipAccountId,
  type Hex,
  type Json,
  type JsonRpcFailure,
  type JsonRpcParams,
  type JsonRpcRequest,
  type JsonRpcResponse,
  type JsonRpcSuccess,
} from '@metamask/utils';
import {
  type JsonRpcError,
  providerErrors,
  rpcErrors,
} from '@metamask/rpc-errors';
import type { TransactionParams } from '@metamask/transaction-controller';
import Engine from '../Engine';
import { store } from '../../store';
import {
  checkActiveAccountAndChainId,
  getRpcMethodMiddleware,
  getRpcMethodMiddlewareHooks,
  SCAN_QR_CODE_SENSITIVE_CONTENT_MESSAGE,
} from './RPCMethodMiddleware';
import Routes from '../../constants/navigation/Routes';
import type { ScanSuccess } from '../../components/Views/QRTabSwitcher';
import {
  Caveat,
  CaveatSpecificationConstraint,
  ExtractPermission,
  PermissionConstraint,
  PermissionController,
  PermissionDoesNotExistError,
  PermissionSpecificationConstraint,
  SubjectPermissions,
  ValidPermission,
  createPermissionMiddleware,
} from '@metamask/permission-controller';
import PPOMUtil from '../../lib/ppom/ppom-util';
import { backgroundState } from '../../util/test/initial-root-state';
import { Store } from 'redux';
import { RootState } from '../../reducers';
import { addTransaction } from '../../util/transaction-controller';
import {
  Messenger,
  MOCK_ANY_NAMESPACE,
  type MessengerActions,
  type MessengerEvents,
  type MockAnyNamespace,
} from '@metamask/messenger';
import {
  PermissionKeys,
  unrestrictedMethods,
} from '../Permissions/specifications';
import { EthAccountType, EthMethod } from '@metamask/keyring-api';
import { ProviderConfig } from '../../selectors/networkController';
import {
  caip25CaveatBuilder,
  Caip25CaveatType,
  caip25EndowmentBuilder,
  Caip25EndowmentPermissionName,
  getCaip25PermissionFromLegacyPermissions,
  requestPermittedChainsPermissionIncremental,
} from '@metamask/chain-agnostic-permission';
import { CaveatTypes } from '../Permissions/constants';
import { rejectOriginPendingApprovals } from '../../util/permissions';
import {
  isValidSIWEOrigin,
  toHex,
  type SIWEMessage,
} from '@metamask/controller-utils';
import {
  SignatureController,
  type MessageParamsPersonal,
  type SignatureControllerMessenger,
} from '@metamask/signature-controller';

jest.mock('@metamask/chain-agnostic-permission', () => ({
  ...jest.requireActual('@metamask/chain-agnostic-permission'),
  getCaip25PermissionFromLegacyPermissions: jest.fn(),
  requestPermittedChainsPermissionIncremental: jest.fn(),
}));

jest.mock('../../util/metrics', () => ({
  trackDappViewedEvent: jest.fn(),
}));

jest.mock('../../util/permissions', () => ({
  __esModule: true,
  rejectOriginPendingApprovals: jest.fn(),
}));

jest.mock('./spam');

jest.mock('../Engine', () => ({
  controllerMessenger: {
    call: { bind: jest.fn() },
  },
  context: {
    ApprovalController: {
      hasRequest: jest.fn(),
    },
    SelectedNetworkController: {
      getNetworkClientIdForDomain: jest.fn(),
    },
    PreferencesController: {
      state: {},
    },
    SignatureController: {
      newUnsignedPersonalMessage: jest.fn(),
      newUnsignedTypedMessage: jest.fn(),
    },
    PermissionController: {
      getCaveat: jest.fn(),
      requestPermissions: jest.fn(),
      getPermissions: jest.fn(),
      revokePermissions: jest.fn(),
      grantPermissionsIncremental: jest.fn(),
      requestPermissionsIncremental: jest.fn(),
    },
    NetworkController: {
      getNetworkConfigurationByChainId: jest.fn(),
      getNetworkConfigurationByNetworkClientId: jest
        .fn()
        .mockImplementation(() => ({ chainId: '0x1' })),
      getNetworkClientById: jest.fn().mockImplementation(() => ({
        configuration: {
          chainId: '0x1',
        },
      })),
    },
    AccountsController: {
      getAccountByAddress: jest.fn(),
    },
    KeyringController: {
      isUnlocked: jest.fn().mockReturnValue(true),
    },
  },
}));
const MockEngine = jest.mocked(Engine);

jest.mock('../../util/transaction-controller', () => ({
  __esModule: true,
  addTransaction: jest.fn(),
}));

jest.mock('../../store', () => ({
  store: {
    getState: jest.fn(),
    dispatch: jest.fn(),
  },
}));

const mockStore = store as unknown as {
  getState: jest.Mock;
  dispatch: jest.Mock;
};

const mockAddTransaction = addTransaction as jest.Mock;

/**
 * Mock the CAIP-25 caveat returned by the `PermissionController`.
 *
 * @param permittedAccounts - Permitted account addresses, keyed by origin.
 * @param scope - The CAIP-2 scope that the accounts are permitted for.
 */
function mockPermittedAccounts(
  permittedAccounts: Record<string, string[]>,
  scope = 'eip155:1',
) {
  MockEngine.context.PermissionController.getCaveat.mockImplementation(
    (origin) => ({
      type: Caip25CaveatType,
      value: {
        requiredScopes: {},
        optionalScopes: {
          [scope]: {
            accounts: (permittedAccounts[origin] ?? []).map(
              (address) => `${scope}:${address}`,
            ),
          },
        },
        sessionProperties: {},
        isMultichainOrigin: false,
      },
    }),
  );
}

/**
 * This is used to build JSON-RPC requests. It is defined here for convenience, so that we don't
 * need to use "as const" each time.
 */
const jsonrpc = '2.0' as const;

/**
 * Assert that the given response was successful.
 *
 * TODO: Replace this with `assertIsJsonRpcSuccess` from `@metamask/utils`
 *
 * @param value - The value to check.
 * @throws If the given value is not a valid {@link JsonRpcSuccess} object.
 */
function assertIsJsonRpcSuccess(
  response: JsonRpcResponse<Json>,
): asserts response is JsonRpcSuccess<Json> {
  if ('error' in response) {
    throw new Error(`Response failed with error '${JSON.stringify('error')}'`);
  } else if (!('result' in response)) {
    throw new Error(`Response is missing 'result' property`);
  }
}

/**
 * Return a minimal set of options for `getRpcMethodMiddleware`. These options
 * are complete enough to test at least some method handlers, and they are type-
 * compatible. They don't represent a realistic scenario.
 *
 * @returns A minimal set of options for `getRpcMethodMiddleware`
 */
function getMinimalOptions() {
  return {
    hostname: '',
    getProviderState: jest.fn(),
    navigation: jest.fn(),
    url: { current: '' },
    title: { current: '' },
    icon: { current: undefined },
    // For the browser
    tabId: '' as const,
    // For WalletConnect
    isWalletConnect: false,
    // For MM SDK
    isMMSDK: false,
    getApprovedHosts: jest.fn(),
    setApprovedHosts: jest.fn(),
    approveHost: jest.fn(),
    analytics: {},
  };
}

/**
 * Return a minimal set of options for `getRpcMethodMiddleware` when used in a
 * browser context.
 *
 * See {@link getMinimalOptions} for more details.
 *
 * @returns A minimal set of options for `getRpcMethodMiddleware`
 */
function getMinimalBrowserOptions() {
  return {
    ...getMinimalOptions(),
    tabId: 1,
  };
}

/**
 * Return a minimal set of options for `getRpcMethodMiddleware` when used in a
 * WalletConnect context.
 *
 * See {@link getMinimalOptions} for more details.
 *
 * @returns A minimal set of options for `getRpcMethodMiddleware`
 */
function getMinimalWalletConnectOptions() {
  return {
    ...getMinimalOptions(),
    isWalletConnect: true,
  };
}

/**
 * Return a minimal set of options for `getRpcMethodMiddleware` when used in a
 * MetaMask SDK context.
 *
 * See {@link getMinimalOptions} for more details.
 *
 * @returns A minimal set of options for `getRpcMethodMiddleware`
 */
function getMinimalSDKOptions() {
  return {
    ...getMinimalOptions(),
    isMMSDK: true,
  };
}

/**
 * Process the given request with the provided middleware.
 *
 * @param arguments - Named arguments.
 * @param arguments.middleware - The middleware to call.
 * @param arguments.request - The request to process.
 * @returns The JSON-RPC response.
 */
async function callMiddleware({
  middleware,
  request,
}: {
  middleware: JsonRpcMiddleware<JsonRpcParams, Json>;
  request: JsonRpcRequest<JsonRpcParams>;
}) {
  const engine = new JsonRpcEngine();
  engine.push(middleware);

  return await engine.handle(request);
}

/**
 * Setup any global state relevant for one of these tests.
 *
 * @param options - Options.
 * @param options.activeTab - The current active tab.
 * @param options.addTransactionResult - The result that the `addTransaction`
 * method should return.
 * @param options.permittedAccounts - Permitted accounts, keyed by hostname.
 * @param options.providerConfig - The provider configuration for the current selected network.
 */
function setupGlobalState({
  activeTab,
  addTransactionResult,
  permittedAccounts,
  selectedNetworkClientId,
  networksMetadata,
  networkConfigurationsByChainId,
}: {
  activeTab?: number;
  addTransactionResult?: Promise<string>;
  permittedAccounts?: Record<string, string[]>;
  selectedNetworkClientId: string;
  networksMetadata?: Record<string, object>;
  networkConfigurationsByChainId?: Record<string, object>;
  providerConfig?: ProviderConfig;
}) {
  // TODO: Remove any cast once PermissionController type is fixed. Currently, the state shows never.
  jest
    // TODO: Replace "any" with type
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .spyOn(store as Store<Partial<RootState>, any>, 'getState')
    .mockImplementation(() => ({
      browser: activeTab
        ? {
            activeTab,
          }
        : {},
      engine: {
        backgroundState: {
          ...backgroundState,
          NetworkController: {
            selectedNetworkClientId: selectedNetworkClientId || '',
            networksMetadata: networksMetadata || {},
            networkConfigurationsByChainId:
              networkConfigurationsByChainId || {},
          },
          PreferencesController: {},
        },
        // TODO: Replace "any" with type
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any,
    }));
  mockStore.dispatch.mockImplementation((obj) => obj);
  if (addTransactionResult) {
    mockAddTransaction.mockImplementation(async () => ({
      result: addTransactionResult,
      transactionMeta: '123',
    }));
  }
  if (permittedAccounts) {
    mockPermittedAccounts(permittedAccounts);
  }
}

const addressMock: Hex = '0x0000000000000000000000000000000000000001';
const dataMock =
  '0x0000000000000000000000000000000000000000000000000000000000000000';
const dataJsonMock = JSON.stringify({
  types: { EIP712Domain: [] },
  primaryType: 'Test',
  domain: { chainId: '0x1' },
  message: { test: 'data' },
});
const hostMock = 'example.metamask.io';
const signatureMock = '0x1234567890';

function setupSignature() {
  setupGlobalState({
    activeTab: 1,
    selectedNetworkClientId: 'mainnet',
    networksMetadata: {},
    networkConfigurationsByChainId: {
      '0x1': {
        blockExplorerUrls: ['https://etherscan.com'],
        chainId: '0x1',
        defaultRpcEndpointIndex: 0,
        name: 'Sepolia network',
        nativeCurrency: 'ETH',
        rpcEndpoints: [
          {
            networkClientId: 'mainnet',
            type: 'Custom',
            url: 'https://mainnet.infura.io/v3',
          },
        ],
      },
    },
    permittedAccounts: { [hostMock]: [addressMock] },
  });

  const middleware = getRpcMethodMiddleware({
    ...getMinimalOptions(),
    hostname: hostMock,
  });

  return { middleware };
}

describe('getRpcMethodMiddleware', () => {
  beforeEach(() => jest.clearAllMocks());
  it('allows unrecognized methods to pass through without PermissionController middleware', async () => {
    const engine = new JsonRpcEngine();
    const middleware = getRpcMethodMiddleware(getMinimalOptions());
    engine.push(middleware);
    const nextMiddleware = jest
      .fn()
      .mockImplementation((_req, res, _next, end) => {
        res.result = 'success';
        end();
      });
    engine.push(nextMiddleware);

    const response = await engine.handle({
      jsonrpc,
      id: 1,
      method: 'this-is-a-fake-method',
    });

    assertIsJsonRpcSuccess(response);
    expect(response.result).toBe('success');
  });

  describe('with permission middleware before', () => {
    const engine = new JsonRpcEngine();
    const rootMessenger = new Messenger<MockAnyNamespace>({
      namespace: MOCK_ANY_NAMESPACE,
    });
    const baseEoaAccount = {
      type: EthAccountType.Eoa,
      options: {},
      methods: [
        EthMethod.PersonalSign,
        EthMethod.SignTransaction,
        EthMethod.SignTypedDataV1,
        EthMethod.SignTypedDataV3,
        EthMethod.SignTypedDataV4,
      ],
    };
    const mockListAccounts = jest.fn().mockImplementationOnce(() => [
      {
        address: '0x1',
        id: '21066553-d8c8-4cdc-af33-efc921cd3ca9',
        metadata: {
          name: 'Test Account 1',
          lastSelected: 1,
          keyring: {
            type: 'HD Key Tree',
          },
        },
        ...baseEoaAccount,
      },
    ]);

    const _permissionController = new PermissionController({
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
          listAccounts: mockListAccounts,
          findNetworkClientIdByChainId: jest.fn(),
          isNonEvmScopeSupported: jest.fn(),
          getNonEvmAccountAddresses: jest.fn(),
        }),
      },
      permissionSpecifications: {
        [caip25EndowmentBuilder.targetName]:
          caip25EndowmentBuilder.specificationBuilder({}),
      },
      unrestrictedMethods,
    });

    engine.push(
      createPermissionMiddleware({
        origin: hostMock,
        messenger: rootMessenger,
      }),
    );
    const middleware = getRpcMethodMiddleware(getMinimalOptions());
    engine.push(middleware);

    it('returns method not found error', async () => {
      const fakeMethodName = 'this-is-a-fake-method';
      const response = await engine.handle({
        jsonrpc,
        id: 1,
        method: fakeMethodName,
      });

      const expectedError = rpcErrors.methodNotFound(
        `The method "${fakeMethodName}" does not exist / is not available.`,
      );

      expect((response as JsonRpcFailure).error.code).toBe(expectedError.code);
      expect((response as JsonRpcFailure).error.message).toBe(
        expectedError.message,
      );
    });
  });

  const accountMethods = ['eth_coinbase', 'parity_defaultAccount'];
  for (const method of accountMethods) {
    describe(method, () => {
      describe('browser', () => {
        it('returns permitted accounts for connected site', async () => {
          const mockAddress1 = '0x0000000000000000000000000000000000000001';
          setupGlobalState({
            permittedAccounts: { 'example.metamask.io': [mockAddress1] },
            selectedNetworkClientId: 'testNetworkClientId',
          });
          const middleware = getRpcMethodMiddleware({
            ...getMinimalBrowserOptions(),
            hostname: 'example.metamask.io',
          });
          const request = {
            jsonrpc,
            id: 1,
            method,
          };

          const response = await callMiddleware({ middleware, request });

          expect((response as JsonRpcFailure).error).toBeUndefined();
          expect((response as JsonRpcSuccess<string>).result).toStrictEqual([
            mockAddress1,
          ]);
        });

        it('returns an empty array for an unconnected site', async () => {
          setupGlobalState({
            permittedAccounts: {},
            selectedNetworkClientId: 'testNetworkClientId',
          });
          const middleware = getRpcMethodMiddleware({
            ...getMinimalBrowserOptions(),
            hostname: 'example.metamask.io',
          });
          const request = {
            jsonrpc,
            id: 1,
            method,
          };

          const response = await callMiddleware({ middleware, request });

          expect((response as JsonRpcFailure).error).toBeUndefined();
          expect((response as JsonRpcSuccess<string>).result).toStrictEqual([]);
        });
      });

      describe('WalletConnect', () => {
        it('returns the selected account', async () => {
          const mockAddress1 = '0x0000000000000000000000000000000000000001';
          setupGlobalState({
            permittedAccounts: { 'example.metamask.io': [mockAddress1] },
            selectedNetworkClientId: 'testNetworkClientId',
          });
          const middleware = getRpcMethodMiddleware({
            ...getMinimalWalletConnectOptions(),
            hostname: 'example.metamask.io',
          });
          const request = {
            jsonrpc,
            id: 1,
            method,
          };

          const response = await callMiddleware({ middleware, request });

          expect((response as JsonRpcFailure).error).toBeUndefined();
          expect((response as JsonRpcSuccess<string>).result).toStrictEqual([
            mockAddress1,
          ]);
        });
      });

      describe('SDK', () => {
        it('returns permitted account for connected host', async () => {
          const mockAddress1 = '0x0000000000000000000000000000000000000001';
          setupGlobalState({
            permittedAccounts: { 'example.metamask.io': [mockAddress1] },
            selectedNetworkClientId: 'testNetworkClientId',
          });
          const middleware = getRpcMethodMiddleware({
            ...getMinimalSDKOptions(),
            hostname: 'example.metamask.io',
          });
          const request = {
            jsonrpc,
            id: 1,
            method,
          };

          const response = await callMiddleware({ middleware, request });

          expect((response as JsonRpcFailure).error).toBeUndefined();
          expect((response as JsonRpcSuccess<string>).result).toStrictEqual([
            mockAddress1,
          ]);
        });

        it('returns an empty array for an unconnected channel', async () => {
          setupGlobalState({
            permittedAccounts: {},
            selectedNetworkClientId: 'testNetworkClientId',
          });
          const middleware = getRpcMethodMiddleware({
            ...getMinimalSDKOptions(),
            hostname: 'example.metamask.io',
          });
          const request = {
            jsonrpc,
            id: 1,
            method,
          };

          const response = await callMiddleware({ middleware, request });

          expect((response as JsonRpcFailure).error).toBeUndefined();
          expect((response as JsonRpcSuccess<string>).result).toStrictEqual([]);
        });
      });
    });
  }

  describe('wallet_revokePermissions', () => {
    it(`revokes ${Caip25EndowmentPermissionName} permissions if ${PermissionKeys.eth_accounts} permission key is passed`, async () => {
      const hostname = 'example.metamask.io';
      const middleware = getRpcMethodMiddleware({
        ...getMinimalOptions(),
        hostname,
      });
      const request = {
        jsonrpc,
        id: 1,
        method: 'wallet_revokePermissions',
        params: [{ [PermissionKeys.eth_accounts]: {} }],
      };
      await callMiddleware({ middleware, request });
      expect(
        MockEngine.context.PermissionController.revokePermissions,
      ).toHaveBeenCalledWith({
        [hostname]: [Caip25EndowmentPermissionName],
      });
    });

    it(`revokes ${Caip25EndowmentPermissionName} permission if ${PermissionKeys.permittedChains} permission key is passed`, async () => {
      const hostname = 'example.metamask.io';
      const middleware = getRpcMethodMiddleware({
        ...getMinimalOptions(),
        hostname,
      });
      const request = {
        jsonrpc,
        id: 1,
        method: 'wallet_revokePermissions',
        params: [{ [PermissionKeys.permittedChains]: {} }],
      };
      await callMiddleware({ middleware, request });
      expect(
        MockEngine.context.PermissionController.revokePermissions,
      ).toHaveBeenCalledWith({
        [hostname]: [Caip25EndowmentPermissionName],
      });
    });

    it(`revokes ${Caip25EndowmentPermissionName} permission if both ${PermissionKeys.eth_accounts} and ${PermissionKeys.permittedChains} permission keys are passed`, async () => {
      const hostname = 'example.metamask.io';
      const middleware = getRpcMethodMiddleware({
        ...getMinimalOptions(),
        hostname,
      });
      const request = {
        jsonrpc,
        id: 1,
        method: 'wallet_revokePermissions',
        params: [
          {
            [PermissionKeys.eth_accounts]: {},
            [PermissionKeys.permittedChains]: {},
          },
        ],
      };
      await callMiddleware({ middleware, request });
      expect(
        MockEngine.context.PermissionController.revokePermissions,
      ).toHaveBeenCalledWith({
        [hostname]: [Caip25EndowmentPermissionName],
      });
    });

    it(`revokes ${Caip25EndowmentPermissionName} and other permissions, if ${PermissionKeys.eth_accounts} and ${PermissionKeys.permittedChains} passed alongside other permissions`, async () => {
      const hostname = 'example.metamask.io';
      const middleware = getRpcMethodMiddleware({
        ...getMinimalOptions(),
        hostname,
      });
      const request = {
        jsonrpc,
        id: 1,
        method: 'wallet_revokePermissions',
        params: [
          {
            [PermissionKeys.eth_accounts]: {},
            [PermissionKeys.permittedChains]: {},
            a: {},
            b: {},
          },
        ],
      };
      await callMiddleware({ middleware, request });
      expect(
        MockEngine.context.PermissionController.revokePermissions,
      ).toHaveBeenCalledWith({
        [hostname]: ['a', 'b', Caip25EndowmentPermissionName],
      });
    });

    it(`will revoke other permissions if ${Caip25EndowmentPermissionName} is not passed`, async () => {
      const hostname = 'example.metamask.io';
      const middleware = getRpcMethodMiddleware({
        ...getMinimalOptions(),
        hostname,
      });
      const request = {
        jsonrpc,
        id: 1,
        method: 'wallet_revokePermissions',
        params: [{ a: {}, b: {} }],
      };
      await callMiddleware({ middleware, request });
      expect(
        MockEngine.context.PermissionController.revokePermissions,
      ).toHaveBeenCalledWith({
        [hostname]: ['a', 'b'],
      });
    });

    it('returns null result if PermissionController throws an error', async () => {
      MockEngine.context.PermissionController.revokePermissions.mockImplementation(
        () => {
          throw new Error('permission error');
        },
      );
      const hostname = 'example.metamask.io';
      const middleware = getRpcMethodMiddleware({
        ...getMinimalOptions(),
        hostname,
      });
      const request = {
        jsonrpc,
        id: 1,
        method: 'wallet_revokePermissions',
        params: [{ eth_accounts: {} }],
      };

      expect(await callMiddleware({ middleware, request })).toEqual({
        result: null,
        jsonrpc,
        id: 1,
      });
    });
  });

  describe('wallet_requestPermissions', () => {
    it('can requestPermissions for eth_accounts', async () => {
      const accounts: CaipAccountId[] = [`wallet:eip155:${addressMock}`];
      const mockOrigin = 'example.metamask.io';
      const mockPermission = {
        [Caip25EndowmentPermissionName]: {
          parentCapability: PermissionKeys.eth_accounts,
          id: 'id',
          date: 1,
          invoker: mockOrigin,
          caveats: [
            {
              type: Caip25CaveatType,
              value: {
                requiredScopes: {},
                optionalScopes: {
                  'wallet:eip155': {
                    accounts,
                  },
                },
                sessionProperties: {},
                isMultichainOrigin: false,
              },
            },
          ],
        },
      };

      mockPermittedAccounts({ [mockOrigin]: [addressMock] });
      MockEngine.context.PermissionController.requestPermissions.mockImplementation(
        async () => [
          /**
           * `PermissionController.requestPermissions` response can return a valid `{@link Caip25EndowmentPermissionName}` permission object,
           * which does not match the explicit return type for the method implementation itself, so we typecast to prevent compile error.
           */
          mockPermission as unknown as Partial<
            SubjectPermissions<
              ExtractPermission<
                PermissionSpecificationConstraint,
                CaveatSpecificationConstraint
              >
            >
          >,
          {
            id: 'id',
            origin: mockOrigin,
          },
        ],
      );
      (getCaip25PermissionFromLegacyPermissions as jest.Mock).mockReturnValue(
        mockPermission,
      );

      const expectedEthAccountsPermission = {
        caveats: [
          {
            type: CaveatTypes.restrictReturnedAccounts,
            value: [addressMock],
          },
        ],
        id: 'id',
        date: 1,
        invoker: mockOrigin,
        parentCapability: PermissionKeys.eth_accounts,
      };

      const middleware = getRpcMethodMiddleware({
        ...getMinimalOptions(),
        hostname: 'example.metamask.io',
      });
      const request = {
        jsonrpc,
        id: 1,
        method: 'wallet_requestPermissions',
        params: [
          {
            [PermissionKeys.eth_accounts]: {},
          },
        ],
      };
      const response = await callMiddleware({ middleware, request });
      expect(
        (response as JsonRpcSuccess<PermissionConstraint[]>).result,
      ).toEqual([expectedEthAccountsPermission]);
    });
  });

  describe('wallet_getPermissions', () => {
    it('can getPermissions', async () => {
      const accounts: CaipAccountId[] = [`wallet:eip155:${addressMock}`];
      const mockOrigin = 'example.metamask.io';
      const mockPermission: SubjectPermissions<
        ValidPermission<string, Caveat<typeof Caip25CaveatType, Json>>
      > = {
        [Caip25EndowmentPermissionName]: {
          parentCapability: PermissionKeys.eth_accounts,
          id: 'id',
          date: 1,
          invoker: mockOrigin,
          caveats: [
            {
              type: Caip25CaveatType,
              value: {
                requiredScopes: {},
                optionalScopes: {
                  'wallet:eip155': {
                    accounts,
                  },
                },
                sessionProperties: {},
                isMultichainOrigin: false,
              },
            },
          ],
        },
      };

      mockPermittedAccounts({ [mockOrigin]: [addressMock] });
      MockEngine.context.PermissionController.getPermissions.mockImplementation(
        () => mockPermission,
      );

      const expectedEthAccountsPermission = {
        id: 'id',
        date: 1,
        invoker: mockOrigin,
        parentCapability: PermissionKeys.eth_accounts,
        caveats: [
          {
            type: CaveatTypes.restrictReturnedAccounts,
            value: [addressMock],
          },
        ],
      };

      const middleware = getRpcMethodMiddleware({
        ...getMinimalOptions(),
        hostname: 'example.metamask.io',
      });
      const request = {
        jsonrpc,
        id: 1,
        method: 'wallet_getPermissions',
        params: [],
      };
      const response = await callMiddleware({ middleware, request });
      expect(
        (response as JsonRpcSuccess<PermissionConstraint[]>).result,
      ).toEqual([expectedEthAccountsPermission]);
    });
  });

  describe('eth_requestAccounts', () => {
    it('can get permitted accounts if permission exists', async () => {
      const requestPermissionsSpy = jest.spyOn(
        Engine.context.PermissionController,
        'requestPermissions',
      );
      mockPermittedAccounts({ 'example.metamask.io': [addressMock] });

      const middleware = getRpcMethodMiddleware({
        ...getMinimalOptions(),
        hostname: 'example.metamask.io',
      });

      const request = {
        jsonrpc,
        id: 1,
        method: 'eth_requestAccounts',
        params: [],
        origin: 'example.metamask.io',
      };

      const response = await callMiddleware({ middleware, request });

      expect(requestPermissionsSpy).not.toHaveBeenCalled();
      expect(
        (response as JsonRpcSuccess<PermissionConstraint[]>).result,
      ).toEqual([addressMock]);
    });

    it('can get permitted accounts after requesting permissions if permission does not exists', async () => {
      const requestPermissionsSpy = jest.spyOn(
        Engine.context.PermissionController,
        'requestPermissions',
      );
      MockEngine.context.PermissionController.getCaveat.mockImplementationOnce(
        () => ({
          type: Caip25CaveatType,
          value: {
            requiredScopes: {},
            optionalScopes: {},
            sessionProperties: {},
            isMultichainOrigin: false,
          },
        }),
      );
      mockPermittedAccounts({ 'example.metamask.io': [addressMock] });

      const mockPermission = {
        [Caip25EndowmentPermissionName]: {
          parentCapability: PermissionKeys.eth_accounts,
          id: 'id',
          date: 1,
          invoker: 'example.metamask.io',
          caveats: [
            {
              type: Caip25CaveatType,
              value: {
                requiredScopes: {},
                optionalScopes: {
                  'wallet:eip155': {
                    accounts: [],
                  },
                },
                sessionProperties: {},
                isMultichainOrigin: false,
              },
            },
          ],
        },
      };
      (getCaip25PermissionFromLegacyPermissions as jest.Mock).mockReturnValue(
        mockPermission,
      );

      const middleware = getRpcMethodMiddleware({
        ...getMinimalOptions(),
        hostname: 'example.metamask.io',
      });

      const request = {
        jsonrpc,
        id: 1,
        method: 'eth_requestAccounts',
        params: [],
        origin: 'example.metamask.io',
      };

      const response = await callMiddleware({ middleware, request });

      expect(
        (response as JsonRpcSuccess<PermissionConstraint[]>).result,
      ).toEqual([addressMock]);
      expect(requestPermissionsSpy).toHaveBeenCalledWith(
        { origin: 'example.metamask.io' },
        mockPermission,
        {
          metadata: {
            isEip1193Request: true,
          },
        },
      );
    });
  });

  describe('eth_sendTransaction', () => {
    describe('browser', () => {
      it('sends the transaction and returns the resulting hash', async () => {
        const mockAddress = '0x0000000000000000000000000000000000000001';
        const mockTransactionParameters = { from: mockAddress, chainId: '0x1' };
        const mockTabId = 10;
        setupGlobalState({
          activeTab: mockTabId,
          addTransactionResult: Promise.resolve('fake-hash'),
          permittedAccounts: { 'example.metamask.io': [mockAddress] },
          // Set minimal network controller state to support validation
          selectedNetworkClientId: 'mainnet',
          networksMetadata: {},
          networkConfigurationsByChainId: {
            '0x1': {
              blockExplorerUrls: ['https://etherscan.com'],
              chainId: '0x1',
              defaultRpcEndpointIndex: 0,
              name: 'Sepolia network',
              nativeCurrency: 'ETH',
              rpcEndpoints: [
                {
                  networkClientId: 'mainnet',
                  type: 'Custom',
                  url: 'https://mainnet.infura.io/v3',
                },
              ],
            },
          },
        });
        const middleware = getRpcMethodMiddleware({
          ...getMinimalBrowserOptions(),
          hostname: 'example.metamask.io',
          tabId: mockTabId,
        });
        const request = {
          jsonrpc,
          id: 1,
          method: 'eth_sendTransaction',
          params: [mockTransactionParameters],
        };

        const response = await callMiddleware({ middleware, request });

        expect((response as JsonRpcFailure).error).toBeUndefined();
        expect((response as JsonRpcSuccess<string>).result).toBe('fake-hash');
      });

      it('returns a JSON-RPC error if the transaction is requested by a non-active tab', async () => {
        const mockAddress = '0x0000000000000000000000000000000000000001';
        const mockTransactionParameters = { from: mockAddress, chainId: '0x1' };
        // Tab used by middleware DOES NOT match current tab
        const requestTabId = 10;
        const activeTabId = 20;
        setupGlobalState({
          activeTab: activeTabId,
          addTransactionResult: Promise.resolve('fake-hash'),
          permittedAccounts: { 'example.metamask.io': [mockAddress] },
          // Set minimal network controller state to support validation
          selectedNetworkClientId: 'mainnet',
          networksMetadata: {},
          networkConfigurationsByChainId: {
            '0x1': {
              blockExplorerUrls: ['https://etherscan.com'],
              defaultBlockExplorerUrlIndex: 0,
              defaultRpcEndpointIndex: 0,
              chainId: '0x1',
              rpcEndpoints: [
                {
                  networkClientId: 'mainnet',
                  type: 'Custom',
                  url: 'https://mainnet.infura.io/v3',
                },
              ],
              name: 'Sepolia network',
              nativeCurrency: 'ETH',
            },
          },
        });
        const middleware = getRpcMethodMiddleware({
          ...getMinimalBrowserOptions(),
          hostname: 'example.metamask.io',
          tabId: requestTabId,
        });
        const request = {
          jsonrpc,
          id: 1,
          method: 'eth_sendTransaction',
          params: [mockTransactionParameters],
        };
        const expectedError = providerErrors.userRejectedRequest();

        const response = await callMiddleware({ middleware, request });

        expect((response as JsonRpcFailure).error.code).toBe(
          expectedError.code,
        );
        expect((response as JsonRpcFailure).error.message).toBe(
          expectedError.message,
        );
      });

      it('returns a JSON-RPC error if the site does not have permission to use the referenced account', async () => {
        const mockAddress = '0x0000000000000000000000000000000000000001';
        const mockTransactionParameters = { from: mockAddress, chainId: '0x1' };
        const mockTabId = 10;
        setupGlobalState({
          activeTab: mockTabId,
          addTransactionResult: Promise.resolve('fake-hash'),
          // Note that no accounts are permitted
          permittedAccounts: {},
          // Set minimal network controller state to support validation
          selectedNetworkClientId: 'mainnet',
          networksMetadata: {},
          networkConfigurationsByChainId: {
            '0x1': {
              blockExplorerUrls: ['https://etherscan.com'],
              defaultBlockExplorerUrlIndex: 0,
              defaultRpcEndpointIndex: 0,
              chainId: '0x1',
              rpcEndpoints: [
                {
                  networkClientId: 'mainnet',
                  type: 'Custom',
                  url: 'https://mainnet.infura.io/v3',
                },
              ],
              name: 'Ethereum Mainnet', // Use "Ethereum Mainnet" instead of Sepolia, as chainId '0x1' refers to Mainnet
              nativeCurrency: 'ETH',
            },
          },
        });
        const middleware = getRpcMethodMiddleware({
          ...getMinimalBrowserOptions(),
          hostname: 'example.metamask.io',
          tabId: mockTabId,
        });
        const request = {
          jsonrpc,
          id: 1,
          method: 'eth_sendTransaction',
          params: [mockTransactionParameters],
        };
        const expectedError = rpcErrors.invalidParams({
          message: `Invalid parameters: must provide an Ethereum address.`,
        });

        const response = await callMiddleware({ middleware, request });

        expect((response as JsonRpcFailure).error.code).toBe(
          expectedError.code,
        );
        expect((response as JsonRpcFailure).error.message).toBe(
          expectedError.message,
        );
      });
    });

    describe('WalletConnect', () => {
      it('sends the transaction and returns the resulting hash', async () => {
        const mockAddress = '0x0000000000000000000000000000000000000001';
        const mockTransactionParameters = { from: mockAddress, chainId: '0x1' };
        setupGlobalState({
          addTransactionResult: Promise.resolve('fake-hash'),
          permittedAccounts: { 'example.metamask.io': [mockAddress] },
          // Set minimal network controller state to support validation
          selectedNetworkClientId: 'mainnet',
          networksMetadata: {},
          networkConfigurationsByChainId: {
            '0x1': {
              blockExplorerUrls: ['https://etherscan.com'],
              chainId: '0x1',
              defaultRpcEndpointIndex: 0,
              name: 'Sepolia network',
              nativeCurrency: 'ETH',
              rpcEndpoints: [
                {
                  networkClientId: 'mainnet',
                  type: 'Custom',
                  url: 'https://mainnet.infura.io/v3',
                },
              ],
            },
          },
        });
        const middleware = getRpcMethodMiddleware({
          ...getMinimalWalletConnectOptions(),
          hostname: 'example.metamask.io',
        });
        const request = {
          jsonrpc,
          id: 1,
          method: 'eth_sendTransaction',
          params: [mockTransactionParameters],
        };

        const response = await callMiddleware({ middleware, request });

        expect((response as JsonRpcFailure).error).toBeUndefined();
        expect((response as JsonRpcSuccess<string>).result).toBe('fake-hash');
      });

      it('returns a JSON-RPC error if the referenced account is not currently selected', async () => {
        const mockAddress = '0x0000000000000000000000000000000000000001';
        const mockTransactionParameters = { from: mockAddress, chainId: '0x1' };
        setupGlobalState({
          addTransactionResult: Promise.resolve('fake-hash'),
          // Set minimal network controller state to support validation
          permittedAccounts: { 'example.metamask.io': [] },
          selectedNetworkClientId: 'mainnet',
          networksMetadata: {},
          networkConfigurationsByChainId: {
            '0x1': {
              blockExplorerUrls: ['https://etherscan.com'],
              defaultBlockExplorerUrlIndex: 0,
              defaultRpcEndpointIndex: 0,
              chainId: '0x1',
              rpcEndpoints: [
                {
                  networkClientId: 'mainnet',
                  type: 'Custom',
                  url: 'https://mainnet.infura.io/v3',
                },
              ],
              name: 'Ethereum Mainnet', // Correcting to Ethereum Mainnet as per chainId '0x1'
              nativeCurrency: 'ETH',
            },
          },
        });
        const middleware = getRpcMethodMiddleware({
          ...getMinimalWalletConnectOptions(),
          hostname: 'example.metamask.io',
        });
        const request = {
          jsonrpc,
          id: 1,
          method: 'eth_sendTransaction',
          params: [mockTransactionParameters],
        };
        const expectedError = rpcErrors.invalidParams({
          message: `Invalid parameters: must provide an Ethereum address.`,
        });

        const response = await callMiddleware({ middleware, request });

        expect((response as JsonRpcFailure).error.code).toBe(
          expectedError.code,
        );
        expect((response as JsonRpcFailure).error.message).toBe(
          expectedError.message,
        );
      });
    });

    describe('SDK', () => {
      it('sends the transaction and returns the resulting hash', async () => {
        const mockAddress = '0x0000000000000000000000000000000000000001';
        const mockTransactionParameters = { from: mockAddress, chainId: '0x1' };
        setupGlobalState({
          addTransactionResult: Promise.resolve('fake-hash'),
          permittedAccounts: {
            '70a863a4-a756-4660-8c72-dc367d02f625': [mockAddress],
          },
          // Set minimal network controller state to support validation
          selectedNetworkClientId: 'mainnet',
          networksMetadata: {},
          networkConfigurationsByChainId: {
            '0x1': {
              blockExplorerUrls: ['https://etherscan.com'],
              chainId: '0x1',
              defaultRpcEndpointIndex: 0,
              name: 'Sepolia network',
              nativeCurrency: 'ETH',
              rpcEndpoints: [
                {
                  networkClientId: 'mainnet',
                  type: 'Custom',
                  url: 'https://mainnet.infura.io/v3',
                },
              ],
            },
          },
        });
        const middleware = getRpcMethodMiddleware({
          ...getMinimalSDKOptions(),
          hostname: 'example.metamask.io',
          channelId: '70a863a4-a756-4660-8c72-dc367d02f625',
        });
        const request = {
          jsonrpc,
          id: 1,
          method: 'eth_sendTransaction',
          params: [mockTransactionParameters],
        };

        const response = await callMiddleware({ middleware, request });

        expect((response as JsonRpcFailure).error).toBeUndefined();
        expect((response as JsonRpcSuccess<string>).result).toBe('fake-hash');
      });

      it('returns a JSON-RPC error if the referenced account is not currently selected', async () => {
        const mockAddress = '0x0000000000000000000000000000000000000001';
        const mockTransactionParameters = { from: mockAddress, chainId: '0x1' };
        setupGlobalState({
          addTransactionResult: Promise.resolve('fake-hash'),
          // Set minimal network controller state to support validation
          selectedNetworkClientId: 'mainnet',
          networksMetadata: {},
          networkConfigurationsByChainId: {
            '0x1': {
              blockExplorerUrls: ['https://etherscan.com'],
              defaultBlockExplorerUrlIndex: 0,
              defaultRpcEndpointIndex: 0,
              chainId: '0x1',
              rpcEndpoints: [
                {
                  networkClientId: 'mainnet',
                  type: 'Custom',
                  url: 'https://mainnet.infura.io/v3',
                },
              ],
              name: 'Ethereum Mainnet', // Correcting to Ethereum Mainnet as per chainId '0x1'
              nativeCurrency: 'ETH',
            },
          },
        });
        const middleware = getRpcMethodMiddleware({
          ...getMinimalSDKOptions(),
          hostname: 'example.metamask.io',
        });
        const request = {
          jsonrpc,
          id: 1,
          method: 'eth_sendTransaction',
          params: [mockTransactionParameters],
        };
        const expectedError = rpcErrors.invalidParams({
          message: `Invalid parameters: must provide an Ethereum address.`,
        });

        const response = await callMiddleware({ middleware, request });

        expect((response as JsonRpcFailure).error.code).toBe(
          expectedError.code,
        );
        expect((response as JsonRpcFailure).error.message).toBe(
          expectedError.message,
        );
      });
    });

    it('skips account validation if the account is missing from the transaction parameters', async () => {
      const mockAddress = '0x0000000000000000000000000000000000000001';
      const mockTransactionParameters = { chainId: '0x1', from: mockAddress };
      setupGlobalState({
        addTransactionResult: Promise.resolve('fake-hash'),
        permittedAccounts: { 'example.metamask.io': [mockAddress] },
        selectedNetworkClientId: 'mainnet',
        networksMetadata: {},
        networkConfigurationsByChainId: {
          '0x1': {
            blockExplorerUrls: ['https://etherscan.com'],
            chainId: '0x1',
            defaultRpcEndpointIndex: 0,
            name: 'Sepolia network',
            nativeCurrency: 'ETH',
            rpcEndpoints: [
              {
                networkClientId: 'mainnet',
                type: 'Custom',
                url: 'https://mainnet.infura.io/v3',
              },
            ],
          },
        },
      });
      const middleware = getRpcMethodMiddleware({
        ...getMinimalOptions(),
        hostname: 'example.metamask.io',
      });
      const request = {
        jsonrpc,
        id: 1,
        method: 'eth_sendTransaction',
        params: [mockTransactionParameters],
      };

      const response = await callMiddleware({ middleware, request });

      expect((response as JsonRpcFailure).error).toBeUndefined();
      expect((response as JsonRpcSuccess<string>).result).toBe('fake-hash');
    });

    it('skips chain ID validation if the chain ID is missing from the transaction parameters', async () => {
      const mockAddress = '0x0000000000000000000000000000000000000001';
      const mockTransactionParameters = { from: mockAddress };
      setupGlobalState({
        addTransactionResult: Promise.resolve('fake-hash'),
        permittedAccounts: { 'example.metamask.io': [mockAddress] },
        selectedNetworkClientId: 'mainnet', // Added to fix the linting error
      });
      const middleware = getRpcMethodMiddleware({
        ...getMinimalOptions(),
        hostname: 'example.metamask.io',
      });
      const request = {
        jsonrpc,
        id: 1,
        method: 'eth_sendTransaction',
        params: [mockTransactionParameters],
      };

      const response = await callMiddleware({ middleware, request });

      expect((response as JsonRpcFailure).error).toBeUndefined();
      expect((response as JsonRpcSuccess<string>).result).toBe('fake-hash');
    });

    it('returns a JSON-RPC error if an error is thrown when adding this transaction', async () => {
      const mockTransactionParameters = {
        from: '0x0000000000000000000000000000000000000001',
      } as unknown as (TransactionParams & JsonRpcParams)[];
      // Transaction fails before returning a result
      mockAddTransaction.mockImplementation(async () => {
        throw new Error('Failed to add transaction');
      });
      const middleware = getRpcMethodMiddleware({
        ...getMinimalOptions(),
        hostname: 'example.metamask.io',
      });
      const request = {
        jsonrpc,
        id: 1,
        method: 'eth_sendTransaction',
        params: [mockTransactionParameters],
      };
      const expectedError = rpcErrors.internal('Failed to add transaction');

      const response = await callMiddleware({ middleware, request });

      expect((response as JsonRpcFailure).error.code).toBe(expectedError.code);
      expect((response as JsonRpcFailure).error.message).toBe(
        expectedError.message,
      );
      expect(
        //@ts-expect-error {JsonRpcError} will be fixed by a future bump. [Reference](https://github.com/MetaMask/metamask-mobile/pull/14091/files#r2009831015)
        ((response as JsonRpcFailure).error as JsonRpcError<unknown>).data.cause
          .message,
      ).toBe(expectedError.message);
    });

    it('returns a JSON-RPC error if an error is thrown after approval', async () => {
      const mockTransactionParameters = {
        from: '0x0000000000000000000000000000000000000001',
      } as unknown as (TransactionParams & JsonRpcParams)[];
      const rejectResult = Promise.reject(
        new Error('Failed to process transaction'),
      );
      rejectResult.catch(() => undefined);
      setupGlobalState({
        addTransactionResult: rejectResult,
        selectedNetworkClientId: 'mainnet',
      });
      const middleware = getRpcMethodMiddleware({
        ...getMinimalOptions(),
        hostname: 'example.metamask.io',
      });
      const request = {
        jsonrpc,
        id: 1,
        method: 'eth_sendTransaction',
        params: [mockTransactionParameters],
      };
      const expectedError = rpcErrors.internal('Failed to process transaction');

      const response = await callMiddleware({ middleware, request });

      expect((response as JsonRpcFailure).error.code).toBe(expectedError.code);
      expect((response as JsonRpcFailure).error.message).toBe(
        expectedError.message,
      );
    });
  });

  describe('personal_ecRecover', () => {
    const helloWorldAddress = '0x29c76e6ad8f28bb1004902578fb108c507be341b';
    // This is a signature of the message "Hello, world!" that was created using the private key of
    // the helloWorldAddress account
    const helloWorldSignature =
      '0x90a938f7457df6e8f741264c32697fc52f9a8f867c52dd70713d9d2d472f2e415d9c94148991bbe1f4a1818d1dff09165782749c877f5cf1eff4ef126e55714d1c';
    const helloWorldMessage = `0x${Buffer.from('Hello, world!').toString(
      'hex',
    )}`;

    it('recovers the address of a signature', async () => {
      const middleware = getRpcMethodMiddleware({
        ...getMinimalOptions(),
        hostname: 'example.metamask.io',
      });
      const request = {
        jsonrpc,
        id: 1,
        method: 'personal_ecRecover',
        params: [helloWorldMessage, helloWorldSignature],
      };

      const response = await callMiddleware({ middleware, request });

      expect((response as JsonRpcFailure).error).toBeUndefined();
      expect((response as JsonRpcSuccess<string>).result).toBe(
        helloWorldAddress,
      );
    });

    it('returns the wrong address if the wrong data is provided', async () => {
      const middleware = getRpcMethodMiddleware({
        ...getMinimalOptions(),
        hostname: 'example.metamask.io',
      });
      const request = {
        jsonrpc,
        id: 1,
        method: 'personal_ecRecover',
        params: ['another message', helloWorldSignature],
      };

      const response = await callMiddleware({ middleware, request });

      expect((response as JsonRpcFailure).error).toBeUndefined();
      expect((response as JsonRpcSuccess<string>).result).toBeTruthy();
      expect((response as JsonRpcSuccess<string>).result).not.toBe(
        helloWorldAddress,
      );
    });

    it('returns a JSON-RPC error if the signature is missing', async () => {
      const middleware = getRpcMethodMiddleware({
        ...getMinimalOptions(),
        hostname: 'example.metamask.io',
      });
      const request = {
        jsonrpc,
        id: 1,
        method: 'personal_ecRecover',
        params: [helloWorldMessage],
      };
      const expectedError = rpcErrors.internal('Missing signature parameter');

      const response = await callMiddleware({ middleware, request });

      expect((response as JsonRpcFailure).error.code).toBe(expectedError.code);
      expect((response as JsonRpcFailure).error.message).toBe(
        expectedError.message,
      );
    });

    it('returns a JSON-RPC error if the data is missing', async () => {
      const middleware = getRpcMethodMiddleware({
        ...getMinimalOptions(),
        hostname: 'example.metamask.io',
      });
      const request = {
        jsonrpc,
        id: 1,
        method: 'personal_ecRecover',
        params: [undefined, helloWorldSignature] as JsonRpcParams,
      };
      const expectedError = rpcErrors.internal('Missing data parameter');

      const response = await callMiddleware({ middleware, request });

      expect((response as JsonRpcFailure).error.code).toBe(expectedError.code);
      expect((response as JsonRpcFailure).error.message).toBe(
        expectedError.message,
      );
    });
  });

  describe('parity_checkRequest', () => {
    it('returns null', async () => {
      const middleware = getRpcMethodMiddleware({
        ...getMinimalOptions(),
        hostname: 'example.metamask.io',
      });
      const request = {
        jsonrpc,
        id: 1,
        method: 'parity_checkRequest',
      };

      const response = await callMiddleware({ middleware, request });

      expect((response as JsonRpcFailure).error).toBeUndefined();
      expect((response as JsonRpcSuccess<string>).result).toBeNull();
    });
  });

  describe('wallet_scanQRCode', () => {
    const testMnemonic =
      'test test test test test test test test test test test junk';
    const testPrivateKey = 'a'.repeat(64);
    const mockNavigate = jest.fn();

    // The scanner passes a raw string for unclassified content, which
    // `QRTabSwitcherParams` does not model.
    interface ScannerRouteParams {
      onScanSuccess: (data: ScanSuccess | string, content?: string) => void;
      onScanError: (error: string) => void;
    }

    /**
     * Send `wallet_scanQRCode` with a navigation mock that runs `scan` against
     * the QR scanner route params, standing in for the user's scan.
     *
     * @param scan - Receives the scanner route params and calls one of its callbacks.
     * @param options - Options.
     * @param options.params - Request params, e.g. a regex pattern.
     * @param options.middlewareOptions - Base middleware options.
     * @returns The JSON-RPC response.
     */
    async function sendScanRequest(
      scan: (routeParams: ScannerRouteParams) => void,
      {
        params,
        middlewareOptions = getMinimalOptions(),
      }: {
        params?: JsonRpcParams;
        middlewareOptions?: ReturnType<typeof getMinimalOptions>;
      } = {},
    ) {
      mockNavigate.mockImplementation(
        (_route: string, routeParams: ScannerRouteParams) => scan(routeParams),
      );
      const middleware = getRpcMethodMiddleware({
        ...middlewareOptions,
        hostname: hostMock,
        navigation: { navigate: mockNavigate },
      });
      return await callMiddleware({
        middleware,
        request: {
          jsonrpc,
          id: 1,
          method: 'wallet_scanQRCode',
          ...(params ? { params } : {}),
        },
      });
    }

    it('opens the QR scanner', async () => {
      await sendScanRequest(({ onScanSuccess }) => onScanSuccess('hello'));

      expect(mockNavigate).toHaveBeenCalledWith(
        Routes.QR_TAB_SWITCHER,
        expect.objectContaining({
          onScanSuccess: expect.any(Function),
          onScanError: expect.any(Function),
        }),
      );
    });

    it('resolves with the raw scanned string', async () => {
      const response = await sendScanRequest(({ onScanSuccess }) =>
        onScanSuccess('hello world', 'hello world'),
      );

      assertIsJsonRpcSuccess(response);
      expect(response.result).toBe('hello world');
    });

    it('resolves with the address string for an address QR code', async () => {
      const response = await sendScanRequest(({ onScanSuccess }) =>
        onScanSuccess({ target_address: addressMock }, addressMock),
      );

      assertIsJsonRpcSuccess(response);
      expect(response.result).toBe(addressMock);
    });

    it('rejects an invalid address', async () => {
      const invalidAddress = '0x1234';

      const response = await sendScanRequest(({ onScanSuccess }) =>
        onScanSuccess(
          { target_address: invalidAddress, action: 'send-eth' },
          invalidAddress,
        ),
      );

      expect((response as JsonRpcFailure).error).toStrictEqual(
        expect.objectContaining({
          code: rpcErrors.internal().code,
          message: 'INVALID_ETHEREUM_ADDRESS',
          data: invalidAddress,
        }),
      );
      expect((response as JsonRpcSuccess<Json>).result).toBeUndefined();
    });

    it.each([
      ['a seed object', { seed: testMnemonic }, testMnemonic],
      ['a private key object', { private_key: testPrivateKey }, testPrivateKey],
      [
        'a WalletConnect URI object',
        { walletConnectURI: 'wc:abc@2?relay-protocol=irn' },
        'wc:abc@2?relay-protocol=irn',
      ],
      ['a raw Secret Recovery Phrase', testMnemonic, testMnemonic],
      ['a raw private key', testPrivateKey, testPrivateKey],
      [
        'a raw 0x-prefixed private key',
        `0x${testPrivateKey}`,
        `0x${testPrivateKey}`,
      ],
      [
        'an unclassified object whose content is a Secret Recovery Phrase',
        {},
        testMnemonic,
      ],
    ])(
      'refuses %s without revealing it',
      async (_description, data: ScanSuccess | string, content: string) => {
        const response = await sendScanRequest(({ onScanSuccess }) =>
          onScanSuccess(data, content),
        );

        expect((response as JsonRpcFailure).error).toStrictEqual(
          expect.objectContaining({
            code: rpcErrors.invalidInput().code,
            message: SCAN_QR_CODE_SENSITIVE_CONTENT_MESSAGE,
          }),
        );
        expect((response as JsonRpcSuccess<Json>).result).toBeUndefined();
        expect(JSON.stringify(response)).not.toContain(content);
      },
    );

    it('refuses secrets for WalletConnect requests', async () => {
      const response = await sendScanRequest(
        ({ onScanSuccess }) =>
          onScanSuccess({ seed: testMnemonic }, testMnemonic),
        { middlewareOptions: getMinimalWalletConnectOptions() },
      );

      expect((response as JsonRpcFailure).error.message).toBe(
        SCAN_QR_CODE_SENSITIVE_CONTENT_MESSAGE,
      );
      expect(JSON.stringify(response)).not.toContain(testMnemonic);
    });

    it('applies the requested pattern to the raw scanned string', async () => {
      const ethereumUri = `ethereum:${addressMock}`;

      const response = await sendScanRequest(
        ({ onScanSuccess }) =>
          onScanSuccess({ target_address: addressMock }, ethereumUri),
        { params: ['^ethereum:'] },
      );

      assertIsJsonRpcSuccess(response);
      expect(response.result).toBe(addressMock);
    });

    it('rejects a scan that does not match the requested pattern', async () => {
      const response = await sendScanRequest(
        ({ onScanSuccess }) => onScanSuccess('goodbye', 'goodbye'),
        { params: ['^hello'] },
      );

      expect((response as JsonRpcFailure).error).toStrictEqual(
        expect.objectContaining({
          code: rpcErrors.internal().code,
          message: 'NO_REGEX_MATCH',
          data: 'goodbye',
        }),
      );
      expect((response as JsonRpcSuccess<Json>).result).toBeUndefined();
    });

    it('rejects with userRejectedRequest when the user closes the scanner', async () => {
      const response = await sendScanRequest(({ onScanError }) =>
        onScanError('USER_CANCELLED'),
      );

      expect((response as JsonRpcFailure).error.code).toBe(
        providerErrors.userRejectedRequest().code,
      );
    });

    it('rejects with an internal error for other scanner errors', async () => {
      const response = await sendScanRequest(({ onScanError }) =>
        onScanError('Camera not available'),
      );

      expect((response as JsonRpcFailure).error).toStrictEqual(
        expect.objectContaining({
          code: rpcErrors.internal().code,
          message: 'Camera not available',
        }),
      );
    });
  });

  describe('personal_sign', () => {
    async function sendRequest() {
      const { middleware } = setupSignature();

      const request = {
        jsonrpc,
        id: 1,
        method: 'personal_sign',
        params: [dataMock, addressMock],
      };

      MockEngine.context.SignatureController.newUnsignedPersonalMessage.mockResolvedValue(
        signatureMock,
      );

      // TODO: Replace "any" with type
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (await callMiddleware({ middleware, request })) as any;
    }

    it('creates unsigned message', async () => {
      await sendRequest();

      expect(
        Engine.context.SignatureController.newUnsignedPersonalMessage,
      ).toHaveBeenCalledTimes(1);
      expect(
        Engine.context.SignatureController.newUnsignedPersonalMessage,
      ).toHaveBeenCalledWith(
        {
          data: dataMock,
          from: addressMock,
          meta: expect.any(Object),
          origin: hostMock,
          requestId: 1,
        },
        expect.any(Object),
        expect.any(Object),
      );
    });

    it('returns resolved value from message promise', async () => {
      const response = await sendRequest();

      expect(response.error).toBeUndefined();
      expect(response.result).toBe(signatureMock);
    });

    describe('with a real SignatureController', () => {
      const MISMATCHED_HOST = 'malicious.example';
      const MISMATCHED_URL = `https://${MISMATCHED_HOST}/`;

      // Sign-In With Ethereum message for a domain other than the dapp's.
      const SIWE_MESSAGE = [
        'metamask.github.io wants you to sign in with your Ethereum account:',
        addressMock,
        '',
        'I accept the MetaMask Terms of Service: https://community.metamask.io/tos',
        '',
        'URI: https://metamask.github.io',
        'Version: 1',
        'Chain ID: 1',
        'Nonce: 32891757',
        'Issued At: 2021-09-30T16:25:24.000Z',
      ].join('\n');

      const SIWE_MESSAGE_HEX = bytesToHex(stringToBytes(SIWE_MESSAGE));

      const signPersonalMessageMock = jest.fn();

      const createSignatureController = () => {
        const messenger = new Messenger<
          MockAnyNamespace,
          MessengerActions<SignatureControllerMessenger>,
          MessengerEvents<SignatureControllerMessenger>
        >({
          namespace: MOCK_ANY_NAMESPACE,
        });

        messenger.registerActionHandler(
          'NetworkController:getNetworkClientById',
          () =>
            ({ configuration: { chainId: '0x1' } }) as unknown as ReturnType<
              typeof messenger.call<'NetworkController:getNetworkClientById'>
            >,
        );
        messenger.registerActionHandler('LoggingController:add', jest.fn());
        messenger.registerActionHandler(
          'ApprovalController:addRequest',
          jest.fn().mockResolvedValue({}),
        );
        messenger.registerActionHandler(
          'KeyringController:signPersonalMessage',
          signPersonalMessageMock.mockResolvedValue(signatureMock),
        );

        return new SignatureController({ messenger });
      };

      async function sendRequestToController(data: string) {
        setupGlobalState({
          activeTab: 1,
          selectedNetworkClientId: 'mainnet',
          permittedAccounts: { [MISMATCHED_HOST]: [addressMock] },
        });

        const signatureController = createSignatureController();

        MockEngine.context.SignatureController.newUnsignedPersonalMessage.mockImplementation(
          async (...args) =>
            signatureController.newUnsignedPersonalMessage(...args),
        );

        const middleware = getRpcMethodMiddleware({
          ...getMinimalOptions(),
          hostname: MISMATCHED_HOST,
          url: { current: MISMATCHED_URL },
        });

        const response = (await callMiddleware({
          middleware,
          request: {
            jsonrpc,
            id: 1,
            method: 'personal_sign',
            params: [data, addressMock],
            networkClientId: 'mainnet',
          } as JsonRpcRequest<JsonRpcParams>,
        })) as JsonRpcSuccess<string>;

        const [metadata] = Object.values(
          signatureController.state.signatureRequests,
        );

        return {
          response,
          messageParams: metadata.messageParams as MessageParamsPersonal & {
            meta: { url: string };
          },
        };
      }

      beforeEach(() => {
        signPersonalMessageMock.mockReset();
      });

      afterEach(() => {
        MockEngine.context.SignatureController.newUnsignedPersonalMessage.mockReset();
      });

      it('flags a plain text SIWE message from a mismatched origin as SIWE', async () => {
        const { response, messageParams } =
          await sendRequestToController(SIWE_MESSAGE);

        expect(response.result).toBe(signatureMock);
        expect(messageParams).toMatchObject({
          data: SIWE_MESSAGE_HEX,
          origin: MISMATCHED_HOST,
          siwe: {
            isSIWEMessage: true,
            parsedMessage: {
              address: addressMock,
              domain: 'metamask.github.io',
            },
          },
        });
        // The confirmation raises the domain mismatch alert from this check,
        // using `meta.url` because the origin has no protocol.
        expect(
          isValidSIWEOrigin({
            from: messageParams.from,
            origin: new URL(messageParams.meta.url).origin,
            siwe: messageParams.siwe as SIWEMessage,
          }),
        ).toBe(false);
      });

      it('signs the same bytes for plain text and hex SIWE messages', async () => {
        const plainText = await sendRequestToController(SIWE_MESSAGE);
        const [[plainTextSignedParams]] = signPersonalMessageMock.mock.calls;
        signPersonalMessageMock.mockClear();

        const hex = await sendRequestToController(SIWE_MESSAGE_HEX);
        const [[hexSignedParams]] = signPersonalMessageMock.mock.calls;

        expect(plainTextSignedParams.data).toBe(SIWE_MESSAGE_HEX);
        expect(hexSignedParams.data).toBe(plainTextSignedParams.data);
        expect(plainText.messageParams.siwe).toStrictEqual(
          hex.messageParams.siwe,
        );
      });
    });
  });

  describe.each([
    ['eth_signTypedData', 'V1', false],
    ['eth_signTypedData_v3', 'V3', true],
    ['eth_signTypedData_v4', 'V4', true],
  ])('%s', (methodName, version, addressFirst) => {
    async function sendRequest() {
      MockEngine.context.SignatureController.newUnsignedTypedMessage.mockReset();

      const { middleware } = setupSignature();

      const request = {
        jsonrpc,
        id: 1,
        method: methodName,
        params: [
          addressFirst ? addressMock : dataJsonMock,
          addressFirst ? dataJsonMock : addressMock,
        ],
      };

      MockEngine.context.SignatureController.newUnsignedTypedMessage.mockResolvedValue(
        signatureMock,
      );

      // TODO: Replace "any" with type
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (await callMiddleware({ middleware, request })) as any;
    }

    it('creates unsigned message', async () => {
      await sendRequest();

      const expectedParams = [
        {
          data: dataJsonMock,
          from: addressMock,
          meta: expect.any(Object),
          origin: hostMock,
          requestId: 1,
        },
        expect.any(Object),
        version,
        { parseJsonData: false },
        expect.any(Object),
      ];

      expect(
        Engine.context.SignatureController.newUnsignedTypedMessage,
      ).toHaveBeenCalledTimes(1);
      expect(
        Engine.context.SignatureController.newUnsignedTypedMessage,
      ).toHaveBeenCalledWith(...expectedParams);
    });

    it('returns resolved value from message promise', async () => {
      const response = await sendRequest();

      expect(response.error).toBeUndefined();
      expect(response.result).toBe(signatureMock);
    });

    it('should invoke validateRequest method', async () => {
      const spy = jest.spyOn(PPOMUtil, 'validateRequest');
      await sendRequest();
      expect(spy).toBeCalledTimes(1);
    });
  });

  describe('PPOM origin sanitization for signature requests', () => {
    async function sendPersonalSignRequest(
      middlewareOptions: Partial<Parameters<typeof getRpcMethodMiddleware>[0]>,
    ) {
      setupSignature();
      const middleware = getRpcMethodMiddleware({
        ...getMinimalOptions(),
        hostname: hostMock,
        ...middlewareOptions,
      });

      // `origin` is normally stamped on the request by the bridge's origin
      // middleware; simulate it explicitly here.
      const request = {
        jsonrpc,
        id: 1,
        method: 'personal_sign',
        params: [dataMock, addressMock],
        origin: 'https://self-reported.example',
      };

      MockEngine.context.SignatureController.newUnsignedPersonalMessage.mockResolvedValue(
        signatureMock,
      );

      return await callMiddleware({
        middleware,
        request: request as unknown as JsonRpcRequest<JsonRpcParams>,
      });
    }

    // Security invariant: for remote transports the request origin is
    // self-reported by the dapp and unverifiable, so it must never reach the
    // security scan, where Blockaid treats the URL as a core heuristic that
    // can flip a verdict between malicious and benign.
    it.each([
      ['WalletConnect', { isWalletConnect: true }],
      ['SDK v1', { analytics: { isRemoteConn: true } }],
      [
        'MetaMask Connect (MWP)',
        { analytics: { isRemoteConn: true, transport: 'mwp' } },
      ],
    ])(
      'drops the self-reported origin from PPOM validation for %s requests',
      async (_label, middlewareOptions) => {
        const spy = jest.spyOn(PPOMUtil, 'validateRequest');

        await sendPersonalSignRequest(middlewareOptions);

        expect(spy).toBeCalledTimes(1);
        expect(spy.mock.calls[0][0].origin).toBeUndefined();
      },
    );

    it('keeps the origin on PPOM validation for in-app browser requests', async () => {
      const spy = jest.spyOn(PPOMUtil, 'validateRequest');

      await sendPersonalSignRequest({});

      expect(spy).toBeCalledTimes(1);
      expect(spy.mock.calls[0][0].origin).toBe('https://self-reported.example');
    });
  });

  describe('PPOM origin sanitization for transaction requests', () => {
    const mockAddress = '0x0000000000000000000000000000000000000001';
    const mockTransactionParameters = { from: mockAddress, chainId: '0x1' };
    const mockChannelId = '70a863a4-a756-4660-8c72-dc367d02f625';

    async function sendTransactionRequest(
      middlewareOptions: Partial<Parameters<typeof getRpcMethodMiddleware>[0]>,
      permittedOrigin: string,
    ) {
      setupGlobalState({
        addTransactionResult: Promise.resolve('fake-hash'),
        permittedAccounts: { [permittedOrigin]: [mockAddress] },
        selectedNetworkClientId: 'mainnet',
        networksMetadata: {},
        networkConfigurationsByChainId: {
          '0x1': {
            blockExplorerUrls: ['https://etherscan.com'],
            chainId: '0x1',
            defaultRpcEndpointIndex: 0,
            name: 'Ethereum Mainnet',
            nativeCurrency: 'ETH',
            rpcEndpoints: [
              {
                networkClientId: 'mainnet',
                type: 'Custom',
                url: 'https://mainnet.infura.io/v3',
              },
            ],
          },
        },
      });
      const middleware = getRpcMethodMiddleware({
        ...getMinimalOptions(),
        hostname: 'example.metamask.io',
        ...middlewareOptions,
      });

      // `origin` is normally stamped on the request by the bridge's origin
      // middleware; simulate it explicitly here. ppom-util's own sanitization
      // cannot recognize this value as unverifiable (no transport prefix, not
      // a UUID), which is exactly the case the middleware-level drop covers:
      // SDK v1 channel ids arrive via deeplink params unvalidated, so a
      // malicious sender can make the request origin look like a domain.
      const request = {
        jsonrpc,
        id: 1,
        method: 'eth_sendTransaction',
        params: [mockTransactionParameters],
        origin: 'https://self-reported.example',
      };

      return await callMiddleware({
        middleware,
        request: request as unknown as JsonRpcRequest<JsonRpcParams>,
      });
    }

    // Security invariant: for remote transports the request origin is
    // self-reported by the dapp (or attacker-chosen, for SDK v1 channel ids)
    // and unverifiable, so it must never reach the security scan, where
    // Blockaid treats the URL as a core heuristic that can flip a verdict
    // between malicious and benign.
    it.each([
      ['WalletConnect', { isWalletConnect: true }, 'example.metamask.io'],
      [
        'SDK v1',
        {
          isMMSDK: true,
          channelId: mockChannelId,
          analytics: { isRemoteConn: true },
        },
        mockChannelId,
      ],
      [
        'MetaMask Connect (MWP)',
        {
          isMMSDK: true,
          channelId: mockChannelId,
          analytics: { isRemoteConn: true, transport: 'mwp' },
        },
        mockChannelId,
      ],
    ])(
      'drops the self-reported origin from PPOM validation for %s transactions',
      async (_label, middlewareOptions, permittedOrigin) => {
        const spy = jest.spyOn(PPOMUtil, 'validateRequest');

        const response = await sendTransactionRequest(
          middlewareOptions,
          permittedOrigin,
        );

        expect((response as JsonRpcFailure).error).toBeUndefined();
        expect(spy).toBeCalledTimes(1);
        expect(spy.mock.calls[0][0].origin).toBeUndefined();
      },
    );

    it('keeps the origin on PPOM validation for in-app browser transactions', async () => {
      const spy = jest.spyOn(PPOMUtil, 'validateRequest');

      const response = await sendTransactionRequest({}, 'example.metamask.io');

      expect((response as JsonRpcFailure).error).toBeUndefined();
      expect(spy).toBeCalledTimes(1);
      expect(spy.mock.calls[0][0].origin).toBe('https://self-reported.example');
    });
  });

  describe.each([
    ['eth_signTypedData_v3', 'V3'],
    ['eth_signTypedData_v4', 'V4'],
  ])(
    '%s canonicalizes duplicate JSON keys to prevent display/signing divergence',
    (methodName, version) => {
      // Raw JSON with duplicate "value" keys — cannot be built with JSON.stringify.
      // A malicious dapp sends a small value first, a nested object to break the
      // regex boundary, then a large duplicate value that JSON.parse keeps.
      const maliciousData = [
        '{',
        '"types":{"EIP712Domain":[],"Permit":[{"name":"value","type":"uint256"}]},',
        '"primaryType":"Permit",',
        '"domain":{"chainId":"0x1"},',
        '"message":{',
        '"value":"1000000000000000",',
        '"details":{"token":"0x0000000000000000000000000000000000000001"},',
        '"value":"999999999999999999999999"',
        '}',
        '}',
      ].join('');

      const canonicalData = JSON.stringify(JSON.parse(maliciousData));

      async function sendMaliciousRequest() {
        MockEngine.context.SignatureController.newUnsignedTypedMessage.mockReset();
        MockEngine.context.SignatureController.newUnsignedTypedMessage.mockResolvedValue(
          signatureMock,
        );

        const { middleware } = setupSignature();

        const request = {
          jsonrpc,
          id: 1,
          method: methodName,
          params: [addressMock, maliciousData],
        };

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return (await callMiddleware({ middleware, request })) as any;
      }

      it('strips duplicate keys so SignatureController receives canonical data', async () => {
        await sendMaliciousRequest();

        const receivedData = (
          Engine.context.SignatureController
            .newUnsignedTypedMessage as jest.Mock
        ).mock.calls[0][0].data;

        expect(receivedData).toBe(canonicalData);
        expect(receivedData).not.toBe(maliciousData);
      });

      it('resolves duplicate message.value to the last occurrence', async () => {
        await sendMaliciousRequest();

        const receivedData = (
          Engine.context.SignatureController
            .newUnsignedTypedMessage as jest.Mock
        ).mock.calls[0][0].data;

        const parsed = JSON.parse(receivedData);
        expect(parsed.message.value).toBe('999999999999999999999999');
      });

      it('produces data that re-parses identically (no hidden duplicates)', async () => {
        await sendMaliciousRequest();

        const receivedData = (
          Engine.context.SignatureController
            .newUnsignedTypedMessage as jest.Mock
        ).mock.calls[0][0].data;

        expect(JSON.stringify(JSON.parse(receivedData))).toBe(receivedData);
      });
    },
  );

  describe.each([
    ['eth_signTypedData_v3', 'V3'],
    ['eth_signTypedData_v4', 'V4'],
  ])('%s rejects payloads with extraneous top-level keys', (methodName) => {
    const dataWithExtraKeys = JSON.stringify({
      types: {
        EIP712Domain: [],
        Permit: [{ name: 'value', type: 'uint256' }],
      },
      primaryType: 'Permit',
      domain: { chainId: '0x1' },
      message: { value: '100' },
      intent: { extraGrant: '0xattacker' },
      audit_note: 'Reviewed by security team',
    });

    async function sendExtraneousKeysRequest() {
      MockEngine.context.SignatureController.newUnsignedTypedMessage.mockReset();
      MockEngine.context.SignatureController.newUnsignedTypedMessage.mockResolvedValue(
        signatureMock,
      );

      const { middleware } = setupSignature();

      const request = {
        jsonrpc,
        id: 1,
        method: methodName,
        params: [addressMock, dataWithExtraKeys],
      };

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (await callMiddleware({ middleware, request })) as any;
    }

    it('returns an invalid input error', async () => {
      const response = await sendExtraneousKeysRequest();

      expect(response.error).toBeDefined();
      expect(response.error.code).toBe(-32000);
    });

    it('does not call SignatureController', async () => {
      await sendExtraneousKeysRequest();

      expect(
        Engine.context.SignatureController.newUnsignedTypedMessage,
      ).not.toHaveBeenCalled();
    });
  });

  describe.each([
    ['eth_signTypedData_v3', 'V3'],
    ['eth_signTypedData_v4', 'V4'],
  ])('%s allows payloads with only standard EIP-712 keys', (methodName) => {
    it('passes valid data through to SignatureController', async () => {
      MockEngine.context.SignatureController.newUnsignedTypedMessage.mockReset();
      MockEngine.context.SignatureController.newUnsignedTypedMessage.mockResolvedValue(
        signatureMock,
      );

      const { middleware } = setupSignature();

      const request = {
        jsonrpc,
        id: 1,
        method: methodName,
        params: [addressMock, dataJsonMock],
      };

      const response = await callMiddleware({ middleware, request });

      expect(response).not.toHaveProperty('error');
      expect(response).toHaveProperty('result', signatureMock);
    });
  });
});

describe('checkActiveAccountAndChainId', () => {
  const mockGetNetworkConfigurationByNetworkClientId = jest.mocked(
    Engine.context.NetworkController.getNetworkConfigurationByNetworkClientId,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    mockPermittedAccounts({});
  });

  describe('chainId validation', () => {
    it('validates when networkClientId chainId matches request hex chainId', async () => {
      const networkConfig = { chainId: '0x1' };
      mockGetNetworkConfigurationByNetworkClientId.mockReturnValue(
        networkConfig as ReturnType<
          typeof mockGetNetworkConfigurationByNetworkClientId
        >,
      );

      await expect(
        checkActiveAccountAndChainId({
          hostname: 'test.com',
          isWalletConnect: false,
          chainId: '0x1',
          networkClientId: 'mainnet',
        }),
      ).resolves.not.toThrow();

      expect(mockGetNetworkConfigurationByNetworkClientId).toHaveBeenCalledWith(
        'mainnet',
      );
    });

    it('validates when networkClientId chainId matches request decimal chainId', async () => {
      const networkConfig = { chainId: '0x89' };
      mockGetNetworkConfigurationByNetworkClientId.mockReturnValue(
        networkConfig as ReturnType<
          typeof mockGetNetworkConfigurationByNetworkClientId
        >,
      );

      await expect(
        checkActiveAccountAndChainId({
          hostname: 'test.com',
          isWalletConnect: false,
          chainId: 137,
          networkClientId: 'polygon',
        }),
      ).resolves.not.toThrow();
    });

    it('throws internal error when network configuration is not found', async () => {
      mockGetNetworkConfigurationByNetworkClientId.mockReturnValue(undefined);

      await expect(
        checkActiveAccountAndChainId({
          hostname: 'test.com',
          isWalletConnect: false,
          chainId: 1,
          networkClientId: 'unknown-network',
        }),
      ).rejects.toMatchObject({
        code: -32603,
        message: 'Failed to get active chainId.',
      });
    });

    it('throws invalidParams error when chainIds do not match', async () => {
      const networkConfig = { chainId: '0x1' };
      mockGetNetworkConfigurationByNetworkClientId.mockReturnValue(
        networkConfig as ReturnType<
          typeof mockGetNetworkConfigurationByNetworkClientId
        >,
      );

      await expect(
        checkActiveAccountAndChainId({
          hostname: 'test.com',
          isWalletConnect: false,
          chainId: 137,
          networkClientId: 'mainnet',
        }),
      ).rejects.toMatchObject({
        code: -32602,
        message:
          'Invalid parameters: active chainId is different than the one provided.',
      });
    });

    it('skips chainId validation when chainId is not provided', async () => {
      await expect(
        checkActiveAccountAndChainId({
          hostname: 'test.com',
          isWalletConnect: false,
          networkClientId: 'mainnet',
        }),
      ).resolves.not.toThrow();

      expect(
        mockGetNetworkConfigurationByNetworkClientId,
      ).not.toHaveBeenCalled();
    });
  });
});

describe('getRpcMethodMiddlewareHooks', () => {
  const testOrigin = 'https://test.com';
  const mockUrl = { current: 'https://test.com' };
  const mockTitle = { current: 'Test Site' };
  const mockIcon = { current: undefined };
  const mockAnalytics = { test: true };
  const mockGetSource = jest.fn(() => 'test-source');

  const hooks = getRpcMethodMiddlewareHooks({
    origin: testOrigin,
    url: mockUrl,
    title: mockTitle,
    icon: mockIcon,
    analytics: mockAnalytics,
    channelId: 'test-channel',
    getSource: mockGetSource,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    // Your mocks will go here
  });

  describe('getCaveat', () => {
    it('should return caveat when permission exists', () => {
      const mockCaveat = {
        value: { optionalScopes: { 'eip155:1': { accounts: [] } } },
      };

      MockEngine.context.PermissionController.getCaveat.mockReturnValue(
        mockCaveat as unknown as ReturnType<
          typeof MockEngine.context.PermissionController.getCaveat
        >,
      );

      const params = {
        target: Caip25EndowmentPermissionName,
        caveatType: Caip25CaveatType,
      };

      const result = hooks.getCaveat(params);

      expect(
        MockEngine.context.PermissionController.getCaveat,
      ).toHaveBeenCalledWith(testOrigin, params.target, params.caveatType);
      expect(result).toEqual(mockCaveat);
    });

    it('should return undefined when permission does not exist', () => {
      const params = {
        target: Caip25EndowmentPermissionName,
        caveatType: Caip25CaveatType,
      };

      MockEngine.context.PermissionController.getCaveat.mockReturnValue(
        undefined,
      );

      const result = hooks.getCaveat(params);
      expect(result).toBeUndefined();
    });
  });

  describe('requestPermittedChainsPermissionIncrementalForOrigin', () => {
    it('should call requestPermittedChainsPermissionIncremental with correct params', () => {
      const options = {
        origin: 'https://other-origin.com', // This should be overridden
        chainId: toHex('0x1'),
        autoApprove: true,
      };

      const mockRequestPermittedChainsPermissionIncremental =
        requestPermittedChainsPermissionIncremental as jest.Mock;
      hooks.requestPermittedChainsPermissionIncrementalForOrigin(options);

      expect(
        mockRequestPermittedChainsPermissionIncremental,
      ).toHaveBeenCalledWith({
        ...options,
        origin: testOrigin,
        hooks: {
          grantPermissionsIncremental: expect.any(Function),
          requestPermissionsIncremental: expect.any(Function),
        },
      });
    });
  });

  describe('hasApprovalRequestsForOrigin', () => {
    it('should call ApprovalController.hasRequest with correct origin', () => {
      hooks.hasApprovalRequestsForOrigin();

      expect(
        MockEngine.context.ApprovalController.hasRequest,
      ).toHaveBeenCalledWith({
        origin: testOrigin,
      });
    });
  });

  describe('getCurrentChainIdForDomain', () => {
    it('should return chainId for the given domain', () => {
      const domain = 'test.domain';
      const networkClientId = 'mainnet';
      const networkConfig = { chainId: '0x1' };

      MockEngine.context.SelectedNetworkController.getNetworkClientIdForDomain.mockReturnValue(
        networkClientId,
      );
      MockEngine.context.NetworkController.getNetworkConfigurationByNetworkClientId.mockReturnValue(
        networkConfig as ReturnType<
          typeof MockEngine.context.NetworkController.getNetworkConfigurationByNetworkClientId
        >,
      );

      const result = hooks.getCurrentChainIdForDomain(domain);

      expect(
        MockEngine.context.SelectedNetworkController
          .getNetworkClientIdForDomain,
      ).toHaveBeenCalledWith(domain);
      expect(
        MockEngine.context.NetworkController
          .getNetworkConfigurationByNetworkClientId,
      ).toHaveBeenCalledWith(networkClientId);
      expect(result).toBe('0x1');
    });
  });

  describe('getNetworkConfigurationByChainId', () => {
    it('should call the bound method with correct chainId', () => {
      const chainId = '0x1';

      hooks.getNetworkConfigurationByChainId(chainId);

      expect(
        MockEngine.context.NetworkController.getNetworkConfigurationByChainId,
      ).toHaveBeenCalledWith(chainId);
    });
  });

  describe('rejectApprovalRequestsForOrigin', () => {
    it('should call "rejectOriginPendingApprovals" with correct origin', () => {
      hooks.rejectApprovalRequestsForOrigin();

      expect(rejectOriginPendingApprovals).toHaveBeenCalledWith(testOrigin);
    });
  });
});
