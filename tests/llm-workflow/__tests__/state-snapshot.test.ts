/* eslint-disable import-x/no-nodejs-modules */
import vm from 'vm';
import type { IPlatformDriver } from '@metamask/client-mcp-core';
import { MetaMaskMobileStateSnapshotCapability } from '../capabilities/state-snapshot';

jest.mock('@metamask/client-mcp-core', () => ({}));

type MockPlatformDriver = Pick<IPlatformDriver, 'getAppState' | 'cdp'>;

const ADDRESS = '0x1234567890abcdef1234567890abcdef1234abcd';

const BACKGROUND_STATE = {
  KeyringController: { isUnlocked: true, vault: 'secret', keyrings: [] },
  AccountsController: {
    internalAccounts: {
      accounts: { id1: { address: ADDRESS } },
      selectedAccount: 'id1',
    },
  },
  NetworkController: {
    selectedNetworkClientId: 'linea-mainnet',
    networkConfigurationsByChainId: {
      '0x1': {
        chainId: '0x1',
        name: 'Ethereum',
        rpcEndpoints: [{ networkClientId: 'mainnet' }],
      },
      '0xe708': {
        chainId: '0xe708',
        name: 'Linea',
        rpcEndpoints: [{ networkClientId: 'linea-mainnet' }],
      },
    },
  },
  MultichainNetworkController: {
    isEvmSelected: true,
    selectedMultichainNetworkChainId: 'solana:mainnet',
  },
};

const metroModule = (
  verboseName: string,
  moduleExports: unknown,
  isInitialized = true,
) => ({ verboseName, isInitialized, publicModule: { exports: moduleExports } });

function appModules({
  route = 'WalletView',
  backgroundState = BACKGROUND_STATE,
  navigationInitialized = true,
}: {
  route?: string;
  backgroundState?: object;
  navigationInitialized?: boolean;
} = {}) {
  return new Map([
    [1, metroModule('app/other.ts', {})],
    [
      2,
      metroModule('app/store/index.ts', {
        store: { getState: () => ({ engine: { backgroundState } }) },
      }),
    ],
    [
      3,
      metroModule(
        'app/core/NavigationService/NavigationService.ts',
        { default: { getCurrentRoute: () => ({ name: route }) } },
        navigationInitialized,
      ),
    ],
  ]);
}

describe('MetaMaskMobileStateSnapshotCapability', () => {
  let stateSnapshotCapability: MetaMaskMobileStateSnapshotCapability;
  let mockPlatformDriver: jest.Mocked<MockPlatformDriver>;
  let getPlatformDriverMock: jest.MockedFunction<
    () => IPlatformDriver | undefined
  >;

  // Evaluates the expression the capability sends, against a fake registry.
  function evaluateIn(modules: Map<number, unknown>) {
    mockPlatformDriver.cdp.mockImplementation(async ({ params }) => {
      const expression = (params as { expression: string }).expression;
      const value = vm.runInNewContext(expression, {
        __r: { getModules: () => modules },
      });
      return { ok: true, result: { result: { type: 'string', value } } };
    });
  }

  beforeEach(() => {
    jest.clearAllMocks();

    mockPlatformDriver = {
      getAppState: jest.fn().mockResolvedValue({
        isLoaded: true,
        extensionId: 'io.metamask',
        source: 'stub',
      }),
      cdp: jest.fn(),
    };
    getPlatformDriverMock = jest.fn(
      () => mockPlatformDriver as unknown as IPlatformDriver,
    );
    stateSnapshotCapability = new MetaMaskMobileStateSnapshotCapability({
      getPlatformDriver: getPlatformDriverMock,
    });
  });

  describe('getState', () => {
    it.each([
      ['Login', 'unlock'],
      ['WalletView', 'home'],
      ['Settings', 'settings'],
      ['Onboarding', 'onboarding-welcome'],
      ['AccountsMenuView', 'AccountsMenuView'],
    ])(
      'reads the app state through Hermes on route %s',
      async (route, screen) => {
        evaluateIn(appModules({ route }));

        const result = await stateSnapshotCapability.getState(undefined, {
          extensionId: 'io.metamask',
        });

        expect(result).toStrictEqual({
          isLoaded: true,
          extensionId: 'io.metamask',
          isUnlocked: true,
          accountAddress: '0x1234\u2026abcd',
          chainId: 59144,
          networkName: 'Linea',
          currentScreen: screen,
        });
        expect(JSON.stringify(result)).not.toContain(ADDRESS);
        expect(JSON.stringify(result)).not.toContain('secret');
        expect(mockPlatformDriver.cdp).toHaveBeenCalledWith({
          method: 'Runtime.evaluate',
          params: { expression: expect.any(String), returnByValue: true },
          timeoutMs: 2000,
        });
      },
    );

    it('reports a non-EVM network by its chain id', async () => {
      evaluateIn(
        appModules({
          backgroundState: {
            ...BACKGROUND_STATE,
            MultichainNetworkController: {
              isEvmSelected: false,
              selectedMultichainNetworkChainId: 'solana:mainnet',
            },
          },
        }),
      );

      const result = await stateSnapshotCapability.getState(undefined, {});

      expect(result).toMatchObject({
        chainId: null,
        networkName: 'solana:mainnet',
      });
    });

    it.each([
      ['the store is empty', { backgroundState: {} }, 'the store is not ready'],
      [
        'a module is not initialized',
        { navigationInitialized: false },
        'app modules not initialized',
      ],
    ])('returns the loading hint when %s', async (_name, options, detail) => {
      evaluateIn(appModules(options));

      const result = await stateSnapshotCapability.getState(undefined, {});

      expect(result).toStrictEqual({
        isLoaded: true,
        extensionId: 'io.metamask',
        source: 'stub',
        hint: `The app's JS is still loading (${detail}). Retry mm get-state in a few seconds.`,
      });
    });

    it.each([
      [
        'the bundle is not loaded yet',
        {
          ok: true,
          result: {
            result: { type: 'object' },
            exceptionDetails: {
              exception: {
                description:
                  "ReferenceError: Property '__r' doesn't exist\n at x",
              },
            },
          },
        },
        "The app's JS is still loading (ReferenceError: Property '__r' doesn't exist). Retry mm get-state in a few seconds.",
      ],
      [
        'Metro is not reachable',
        {
          ok: false,
          code: 'MM_CDP_FAILED',
          message: '[HERMES_CONNECTION_FAILED] fetch failed (Metro port 8085)',
        },
        "The app's JS state could not be read ([HERMES_CONNECTION_FAILED] fetch failed (Metro port 8085)). Check that Metro runs on the session port and the app is attached (mm hermes-targets).",
      ],
      [
        'the JS thread is busy',
        {
          ok: false,
          code: 'MM_CDP_FAILED',
          message: '[HERMES_TIMEOUT] timed out after 2000ms',
        },
        "The app's JS state could not be read ([HERMES_TIMEOUT] timed out after 2000ms). Check that Metro runs on the session port and the app is attached (mm hermes-targets).",
      ],
      [
        'a module is missing',
        {
          ok: true,
          result: {
            result: {
              type: 'string',
              value: JSON.stringify({ missing: ['app/store/index.ts'] }),
            },
          },
        },
        "The app's JS state could not be read (modules not found: app/store/index.ts).",
      ],
    ])(
      'returns the driver state as a stub when %s',
      async (_name, outcome, hint) => {
        mockPlatformDriver.cdp.mockResolvedValue(outcome as never);

        const result = await stateSnapshotCapability.getState(undefined, {});

        expect(result).toStrictEqual({
          isLoaded: true,
          extensionId: 'io.metamask',
          source: 'stub',
          hint,
        });
      },
    );

    it('returns the driver state as a stub when the Hermes call throws', async () => {
      mockPlatformDriver.cdp.mockRejectedValue(new Error('socket closed'));

      const result = await stateSnapshotCapability.getState(undefined, {});

      expect(result).toStrictEqual({
        isLoaded: true,
        extensionId: 'io.metamask',
        source: 'stub',
        hint: "The app's JS state could not be read (socket closed).",
      });
    });

    it('returns default state when platform driver not available', async () => {
      getPlatformDriverMock.mockReturnValue(undefined);

      const result = await stateSnapshotCapability.getState(undefined, {});

      expect(result).toEqual({
        isLoaded: false,
        extensionId: '',
        source: 'stub',
      });
    });
  });

  describe('detectCurrentScreen', () => {
    it('returns the screen of the app state', async () => {
      evaluateIn(appModules({ route: 'Login' }));

      expect(await stateSnapshotCapability.detectCurrentScreen(undefined)).toBe(
        'unlock',
      );
    });

    it('returns unknown when the app cannot be read', async () => {
      mockPlatformDriver.cdp.mockRejectedValue(new Error('socket closed'));

      expect(await stateSnapshotCapability.detectCurrentScreen(undefined)).toBe(
        'unknown',
      );
    });
  });
});
