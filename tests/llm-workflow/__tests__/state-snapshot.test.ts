/* eslint-disable import-x/no-nodejs-modules */
import vm from 'vm';
import type { IPlatformDriver } from '@metamask/client-mcp-core';
import { MetaMaskMobileStateSnapshotCapability } from '../capabilities/state-snapshot';

jest.mock('@metamask/client-mcp-core', () => ({}));

type MockPlatformDriver = Pick<
  IPlatformDriver,
  'getAppState' | 'getTestIds' | 'cdp'
>;
type TestIdItem = Awaited<ReturnType<IPlatformDriver['getTestIds']>>[number];

const createTestIdItem = (testId: string): TestIdItem => ({
  testId,
  tag: 'View',
  visible: true,
});

describe('MetaMaskMobileStateSnapshotCapability', () => {
  let stateSnapshotCapability: MetaMaskMobileStateSnapshotCapability;
  let mockPlatformDriver: jest.Mocked<MockPlatformDriver>;
  let getPlatformDriverMock: jest.MockedFunction<
    () => IPlatformDriver | undefined
  >;

  beforeEach(() => {
    jest.clearAllMocks();

    mockPlatformDriver = {
      getAppState: jest.fn().mockResolvedValue({
        isLoaded: true,
        extensionId: 'io.metamask',
        source: 'stub',
      }),
      getTestIds: jest.fn().mockResolvedValue([]),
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
    const ADDRESS = '0x1234567890abcdef1234567890abcdef1234abcd';

    function appModules({
      route = 'WalletView',
      engineReady = true,
      isEvmSelected = true,
    }: {
      route?: string;
      engineReady?: boolean;
      isEvmSelected?: boolean;
    }) {
      const backgroundState = {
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
          isEvmSelected,
          selectedMultichainNetworkChainId: 'solana:mainnet',
        },
      };
      const engine = {
        get context() {
          if (!engineReady) throw new Error('Engine does not exist');
          return {};
        },
      };
      const metroModule = (verboseName: string, moduleExports: unknown) => ({
        verboseName,
        isInitialized: true,
        publicModule: { exports: moduleExports },
      });
      return new Map([
        [1, metroModule('app/other.ts', {})],
        [2, metroModule('app/core/Engine/Engine.ts', { default: engine })],
        [
          3,
          metroModule('app/store/index.ts', {
            store: { getState: () => ({ engine: { backgroundState } }) },
          }),
        ],
        [
          4,
          metroModule('app/core/NavigationService/NavigationService.ts', {
            default: { getCurrentRoute: () => ({ name: route }) },
          }),
        ],
      ]);
    }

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

    it.each([
      ['Login', 'unlock'],
      ['WalletView', 'home'],
      ['SettingsView', 'settings'],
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
          engineReady: true,
          currentScreen: screen,
        });
        expect(JSON.stringify(result)).not.toContain(ADDRESS);
        expect(JSON.stringify(result)).not.toContain('secret');
        expect(mockPlatformDriver.cdp).toHaveBeenCalledWith({
          method: 'Runtime.evaluate',
          params: { expression: expect.any(String), returnByValue: true },
          timeoutMs: 2000,
        });
        expect(mockPlatformDriver.getTestIds).not.toHaveBeenCalled();
      },
    );

    it('reports a non-EVM network by its chain id, and an Engine that is not ready', async () => {
      evaluateIn(appModules({ engineReady: false, isEvmSelected: false }));

      const result = await stateSnapshotCapability.getState(undefined, {});

      expect(result).toMatchObject({
        chainId: null,
        networkName: 'solana:mainnet',
        engineReady: false,
      });
    });

    it.each([
      [
        'the Hermes call fails',
        { ok: false, code: 'MM_CDP_FAILED', message: 'no target' },
        'no target',
      ],
      [
        'the expression throws',
        {
          ok: true,
          result: {
            result: { type: 'object' },
            exceptionDetails: {
              exception: {
                description: 'ReferenceError: __r is not defined\n at x',
              },
            },
          },
        },
        'ReferenceError: __r is not defined',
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
        'modules not found: app/store/index.ts',
      ],
    ])(
      'falls back to the test ID screen as a stub when %s',
      async (_name, outcome, reason) => {
        mockPlatformDriver.cdp.mockResolvedValue(outcome as never);
        mockPlatformDriver.getTestIds.mockResolvedValue([
          createTestIdItem('login-password-input'),
        ]);

        const result = await stateSnapshotCapability.getState(undefined, {});

        expect(result).toStrictEqual({
          isLoaded: true,
          extensionId: 'io.metamask',
          currentScreen: 'unlock',
          source: 'stub',
          hint: expect.stringContaining(`(${reason})`),
        });
      },
    );

    it('omits currentScreen in the fallback when no known testId is visible', async () => {
      mockPlatformDriver.cdp.mockRejectedValue(new Error('socket closed'));

      const result = await stateSnapshotCapability.getState(undefined, {});

      expect(result).toStrictEqual({
        isLoaded: true,
        extensionId: 'io.metamask',
        source: 'stub',
        hint: expect.stringContaining('(socket closed)'),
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
    it('detects unlock screen from login testId', async () => {
      mockPlatformDriver.getTestIds.mockResolvedValue([
        createTestIdItem('login'),
      ]);

      const result =
        await stateSnapshotCapability.detectCurrentScreen(undefined);

      expect(result).toBe('unlock');
    });

    it('detects unlock screen from login-with-biometric-switch', async () => {
      mockPlatformDriver.getTestIds.mockResolvedValue([
        createTestIdItem('login-with-biometric-switch'),
      ]);

      const result =
        await stateSnapshotCapability.detectCurrentScreen(undefined);

      expect(result).toBe('unlock');
    });

    it('detects onboarding-welcome screen from onboarding-screen', async () => {
      mockPlatformDriver.getTestIds.mockResolvedValue([
        createTestIdItem('onboarding-screen'),
      ]);

      const result =
        await stateSnapshotCapability.detectCurrentScreen(undefined);

      expect(result).toBe('onboarding-welcome');
    });

    it('detects onboarding-welcome screen from create wallet button', async () => {
      mockPlatformDriver.getTestIds.mockResolvedValue([
        createTestIdItem('wallet-setup-screen-create-new-wallet-button-id'),
      ]);

      const result =
        await stateSnapshotCapability.detectCurrentScreen(undefined);

      expect(result).toBe('onboarding-welcome');
    });

    it('detects home screen from wallet-screen testId', async () => {
      mockPlatformDriver.getTestIds.mockResolvedValue([
        createTestIdItem('wallet-screen'),
      ]);

      const result =
        await stateSnapshotCapability.detectCurrentScreen(undefined);

      expect(result).toBe('home');
    });

    it('detects home screen from tab bar wallet testId', async () => {
      mockPlatformDriver.getTestIds.mockResolvedValue([
        createTestIdItem('tab-bar-item-Wallet'),
      ]);

      const result =
        await stateSnapshotCapability.detectCurrentScreen(undefined);

      expect(result).toBe('home');
    });

    it('detects settings screen', async () => {
      mockPlatformDriver.getTestIds.mockResolvedValue([
        createTestIdItem('settings-scroll'),
      ]);

      const result =
        await stateSnapshotCapability.detectCurrentScreen(undefined);

      expect(result).toBe('settings');
    });

    it('returns unknown when no matching testIds found', async () => {
      mockPlatformDriver.getTestIds.mockResolvedValue([
        createTestIdItem('unknown-screen'),
      ]);

      const result =
        await stateSnapshotCapability.detectCurrentScreen(undefined);

      expect(result).toBe('unknown');
    });

    it('returns unknown when platform driver not available', async () => {
      getPlatformDriverMock.mockReturnValue(undefined);

      const result =
        await stateSnapshotCapability.detectCurrentScreen(undefined);

      expect(result).toBe('unknown');
    });

    it('returns unknown when getTestIds throws error', async () => {
      mockPlatformDriver.getTestIds.mockRejectedValue(
        new Error('Failed to get testIds'),
      );

      const result =
        await stateSnapshotCapability.detectCurrentScreen(undefined);

      expect(result).toBe('unknown');
    });

    it('detects first matching screen when multiple testIds present', async () => {
      mockPlatformDriver.getTestIds.mockResolvedValue([
        createTestIdItem('unknown-id'),
        createTestIdItem('wallet-screen'),
        createTestIdItem('settings-scroll'),
      ]);

      const result =
        await stateSnapshotCapability.detectCurrentScreen(undefined);

      expect(result).toBe('home');
    });
  });
});
