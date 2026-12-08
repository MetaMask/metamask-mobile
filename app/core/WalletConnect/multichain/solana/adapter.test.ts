import {
  getCaipAccountIdsFromCaip25CaveatValue,
  type Caip25CaveatValue,
} from '@metamask/chain-agnostic-permission';
import { PermissionDoesNotExistError } from '@metamask/permission-controller';
import type { CaipAccountId, CaipChainId } from '@metamask/utils';

import { FeatureFlagNames } from '../../../../constants/featureFlags';
import { store } from '../../../../store';
import Engine from '../../../Engine';
import { getPermittedCaipChainIds } from '../../../Permissions';
import { createSnapCaller } from '../router';
import {
  enrichCaveatValue,
  getScopedPermissions,
  isEnabled,
  solanaAdapter,
} from './adapter';

jest.mock('../../../../store', () => ({
  store: {
    getState: jest.fn(),
  },
}));

jest.mock('@metamask/chain-agnostic-permission', () => ({
  ...jest.requireActual('@metamask/chain-agnostic-permission'),
  getCaipAccountIdsFromCaip25CaveatValue: jest.fn(),
}));

jest.mock('../../../Engine', () => ({
  __esModule: true,
  default: {
    context: {
      AccountTreeController: {
        getAccountsFromSelectedAccountGroup: jest.fn().mockReturnValue([]),
      },
      PermissionController: {
        getCaveat: jest.fn(),
      },
    },
  },
}));

jest.mock('../../../Permissions', () => ({
  getPermittedCaipChainIds: jest.fn(),
}));

jest.mock('../router', () => {
  const snapCallerMock = jest.fn();
  return {
    createSnapCaller: (): typeof snapCallerMock => snapCallerMock,
  };
});

jest.mock('../../../SDKConnect/utils/DevLogger', () => ({
  log: jest.fn(),
}));

const mockedGetAccountsFromSelectedAccountGroup = Engine.context
  .AccountTreeController.getAccountsFromSelectedAccountGroup as jest.Mock;
const mockedGetCaveat = Engine.context.PermissionController
  .getCaveat as jest.Mock;
const mockedGetPermittedCaipChainIds = getPermittedCaipChainIds as jest.Mock;
const mockedCallSolanaSnap = (createSnapCaller as unknown as () => jest.Mock)();
const mockedGetCaipAccountIdsFromCaip25CaveatValue =
  getCaipAccountIdsFromCaip25CaveatValue as jest.Mock;
const mockedGetState = store.getState as jest.Mock;

const SOLANA_MAINNET = 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp' as CaipChainId;
const SOLANA_DEVNET = 'solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1' as CaipChainId;
const SOLANA_DEPRECATED_MAINNET =
  'solana:4sGjMW1sUnHzSxGspuhpqLDx6wiyjNtZ' as CaipChainId;

const KEY_1 = '9C6hybhQ6Aycep9jaUnP6uL9ZYvDjUp1aSkFWPUFJtpj';
const KEY_2 = 'FgcwodK7aTtn3DgvqwPuSseKgTPcMpGmK6zdf7Ri9KXm';

const LEGACY_SINGLE_UNSIGNED_B64 =
  'AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAEDebVWLo/mVPlAeLES6KmLp5AfhTrmlb7X4OORC60ElmSn/Pfc7VUx1aw4XMe9oaTrfQDWJIp/j72Nu933OiHSoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAgIAAQwCAAAA6AMAAAAAAAA=';
const V0_SINGLE_SIGNED_B64 =
  'AY5CN45HeWDGw2WADLOF+Q6zGrqqGZ0+frIHbwrQUJFdSAS2ZDBeAqi9vRTfKfHdc/H0TrCIemMx+85N679LTAmAAQABA3m1Vi6P5lT5QHixEuipi6eQH4U65pW+1+DjkQutBJZkp/z33O1VMdWsOFzHvaGk630A1iSKf4+9jbvd9zoh0qAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQICAAEMAgAAANAHAAAAAAAAAA==';
const V0_MULTI_UNSIGNED_B64 =
  'AgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAIAAQR5tVYuj+ZU+UB4sRLoqYunkB+FOuaVvtfg45ELrQSWZNop6VsC4A/6FWRXdfsdK6IioZQzle6ga5TiwFe3vmnQp/z33O1VMdWsOFzHvaGk630A1iSKf4+9jbvd9zoh0qAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQMCAQIMAgAAALgLAAAAAAAAAA==';

const MOCK_ORIGIN_METADATA = {
  transport: 'WalletConnect',
  selfReportedOrigin: 'https://solana.example.com',
};

describe('multichain/solana', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedGetState.mockReturnValue({});
    mockedGetAccountsFromSelectedAccountGroup.mockReturnValue([]);
    mockedGetCaveat.mockReturnValue(undefined);
    mockedGetPermittedCaipChainIds.mockResolvedValue([]);
    mockedCallSolanaSnap.mockResolvedValue(undefined);
    mockedGetCaipAccountIdsFromCaip25CaveatValue.mockReturnValue([]);
  });

  describe('isEnabled', () => {
    it('returns false by default when store state is partial or flag is unset', () => {
      mockedGetState.mockReturnValue({});
      expect(isEnabled()).toBe(false);

      mockedGetState.mockReturnValue({
        engine: { backgroundState: {} },
      });
      expect(isEnabled()).toBe(false);
    });

    it('returns true only when walletConnectSolanaEnabled is enabled and basic functionality is on', () => {
      mockedGetState.mockReturnValue({
        settings: { basicFunctionalityEnabled: true },
        engine: {
          backgroundState: {
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                [FeatureFlagNames.walletConnectSolanaEnabled]: true,
              },
              cacheTimestamp: 0,
            },
          },
        },
      });
      expect(isEnabled()).toBe(true);

      mockedGetState.mockReturnValue({
        settings: { basicFunctionalityEnabled: false },
        engine: {
          backgroundState: {
            RemoteFeatureFlagController: {
              remoteFeatureFlags: {
                [FeatureFlagNames.walletConnectSolanaEnabled]: true,
              },
              cacheTimestamp: 0,
            },
          },
        },
      });
      expect(isEnabled()).toBe(false);
    });
  });

  describe('enrichCaveatValue', () => {
    const baseCaveatValue = {
      requiredScopes: {},
      optionalScopes: {},
      isMultichainOrigin: true,
      sessionProperties: {},
    } as Caip25CaveatValue;

    it('adds Solana Mainnet when requested (with or without deprecated/devnet ids)', () => {
      expect(
        enrichCaveatValue({
          proposal: {
            requiredNamespaces: {},
            optionalNamespaces: {
              solana: {
                chains: [
                  SOLANA_MAINNET,
                  SOLANA_DEPRECATED_MAINNET,
                  SOLANA_DEVNET,
                ],
                methods: ['solana_signTransaction'],
                events: [],
              },
            },
          },
          caveatValue: baseCaveatValue,
        }),
      ).toStrictEqual({
        ...baseCaveatValue,
        optionalScopes: {
          [SOLANA_MAINNET]: { accounts: [] },
        },
      });
    });

    it('omits Solana without falling back to Mainnet when only non-Mainnet or deprecated chains are requested', () => {
      expect(
        enrichCaveatValue({
          proposal: {
            requiredNamespaces: {},
            optionalNamespaces: {
              solana: {
                chains: [SOLANA_DEVNET],
                methods: ['solana_signMessage'],
                events: [],
              },
            },
          },
          caveatValue: baseCaveatValue,
        }),
      ).toBe(baseCaveatValue);

      expect(
        enrichCaveatValue({
          proposal: {
            requiredNamespaces: {},
            optionalNamespaces: {
              solana: {
                chains: [SOLANA_DEPRECATED_MAINNET],
                methods: ['solana_signMessage'],
                events: [],
              },
            },
          },
          caveatValue: baseCaveatValue,
        }),
      ).toBe(baseCaveatValue);
    });
  });

  describe('getScopedPermissions', () => {
    it('returns Mainnet-only scoped permissions with prioritized accounts', async () => {
      mockedGetPermittedCaipChainIds.mockResolvedValue([
        'eip155:1',
        SOLANA_MAINNET,
        SOLANA_DEVNET,
      ]);
      mockedGetCaveat.mockReturnValue({ value: {} });
      mockedGetCaipAccountIdsFromCaip25CaveatValue.mockReturnValue([
        'eip155:1:0xabc',
        `${SOLANA_MAINNET}:${KEY_1}`,
        `${SOLANA_MAINNET}:${KEY_2}`,
        `${SOLANA_DEVNET}:${KEY_1}`,
      ]);
      mockedGetAccountsFromSelectedAccountGroup.mockReturnValue([
        { address: KEY_2, scopes: [SOLANA_MAINNET] },
      ]);

      await expect(
        getScopedPermissions({ channelId: 'wc-topic' }),
      ).resolves.toStrictEqual({
        chains: [SOLANA_MAINNET],
        methods: [
          'solana_signTransaction',
          'solana_signAndSendTransaction',
          'solana_signMessage',
        ],
        events: [],
        accounts: [`${SOLANA_MAINNET}:${KEY_2}`, `${SOLANA_MAINNET}:${KEY_1}`],
      });
    });

    it('returns undefined when only non-Mainnet chains are permitted or caveat throws PermissionDoesNotExistError', async () => {
      mockedGetPermittedCaipChainIds.mockResolvedValue([SOLANA_DEVNET]);
      mockedGetCaveat.mockReturnValue({ value: {} });
      mockedGetCaipAccountIdsFromCaip25CaveatValue.mockReturnValue([
        `${SOLANA_DEVNET}:${KEY_1}`,
      ]);

      await expect(
        getScopedPermissions({ channelId: 'wc-topic' }),
      ).resolves.toBeUndefined();

      mockedGetPermittedCaipChainIds.mockResolvedValue([SOLANA_MAINNET]);
      mockedGetCaveat.mockImplementation(() => {
        throw new PermissionDoesNotExistError('wc-topic', 'endowment:caip25');
      });

      await expect(
        getScopedPermissions({ channelId: 'wc-topic' }),
      ).resolves.toBeUndefined();
    });
  });

  describe('solanaAdapter', () => {
    it('declares only the 3 approved Solana methods and omits signAll/signIn', () => {
      expect(solanaAdapter.namespace).toBe('solana');
      expect(solanaAdapter.redirectMethods).toStrictEqual([
        'solana_signTransaction',
        'solana_signAndSendTransaction',
        'solana_signMessage',
      ]);
      expect(solanaAdapter.approvedMethods).toStrictEqual([
        'solana_signTransaction',
        'solana_signAndSendTransaction',
        'solana_signMessage',
      ]);
      expect(solanaAdapter.isEnabled).toBe(isEnabled);
    });

    it('routes solana_signTransaction with channelId origin and single authorized account', async () => {
      mockedCallSolanaSnap.mockResolvedValue({
        signedTransaction: V0_SINGLE_SIGNED_B64,
      });

      const result = await solanaAdapter.handleRequest({
        origin: 'wc-channel-id',
        originMetadata: MOCK_ORIGIN_METADATA,
        connectedAddresses: [
          `${SOLANA_MAINNET}:${KEY_2}` as CaipAccountId,
          `${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId,
        ],
        scope: SOLANA_MAINNET,
        requestId: 11,
        method: 'solana_signTransaction',
        params: { transaction: LEGACY_SINGLE_UNSIGNED_B64 },
      });

      // KEY_2 was first in connectedAddresses, but tx requires KEY_1:
      // only KEY_1 may be passed as connectedAddresses to Snap router.
      expect(mockedCallSolanaSnap).toHaveBeenCalledWith({
        origin: 'wc-channel-id',
        originMetadata: MOCK_ORIGIN_METADATA,
        connectedAddresses: [`${SOLANA_MAINNET}:${KEY_1}`],
        scope: SOLANA_MAINNET,
        requestId: 11,
        request: {
          method: 'signTransaction',
          params: {
            account: { address: KEY_1 },
            transaction: LEGACY_SINGLE_UNSIGNED_B64,
            scope: SOLANA_MAINNET,
          },
        },
      });
      expect(result).toStrictEqual({
        signature: expect.any(String),
        transaction: V0_SINGLE_SIGNED_B64,
      });
    });

    it('routes solana_signAndSendTransaction and solana_signMessage with channelId origin', async () => {
      mockedCallSolanaSnap.mockResolvedValueOnce({ signature: 'txSig58' });
      const sendResult = await solanaAdapter.handleRequest({
        origin: 'wc-channel-id',
        originMetadata: MOCK_ORIGIN_METADATA,
        connectedAddresses: [`${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId],
        scope: SOLANA_MAINNET,
        requestId: 12,
        method: 'solana_signAndSendTransaction',
        params: { transaction: LEGACY_SINGLE_UNSIGNED_B64 },
      });
      expect(sendResult).toStrictEqual({ signature: 'txSig58' });

      mockedCallSolanaSnap.mockResolvedValueOnce({
        signature: 'msgSig58',
        signedMessage: 'aGVsbG8=',
        signatureType: 'ed25519',
      });
      const msgResult = await solanaAdapter.handleRequest({
        origin: 'wc-channel-id',
        originMetadata: MOCK_ORIGIN_METADATA,
        connectedAddresses: [`${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId],
        scope: SOLANA_MAINNET,
        requestId: 13,
        method: 'solana_signMessage',
        params: { pubkey: KEY_1, message: 'Cn8eVZg' },
      });
      expect(msgResult).toStrictEqual({ signature: 'msgSig58' });
    });

    it('rejects non-Mainnet scopes and unsupported methods without calling the Snap', async () => {
      await expect(
        solanaAdapter.handleRequest({
          origin: 'wc-channel-id',
          originMetadata: MOCK_ORIGIN_METADATA,
          connectedAddresses: [`${SOLANA_DEVNET}:${KEY_1}` as CaipAccountId],
          scope: SOLANA_DEVNET,
          requestId: 14,
          method: 'solana_signMessage',
          params: { pubkey: KEY_1, message: 'Cn8eVZg' },
        }),
      ).rejects.toMatchObject({
        code: 5100,
        message: `Unsupported Solana scope: ${SOLANA_DEVNET}`,
      });

      for (const method of [
        'solana_signAllTransactions',
        'solana_signAndSendAllTransactions',
        'solana_signIn',
        'solana_unknownMethod',
      ]) {
        await expect(
          solanaAdapter.handleRequest({
            origin: 'wc-channel-id',
            originMetadata: MOCK_ORIGIN_METADATA,
            connectedAddresses: [`${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId],
            scope: SOLANA_MAINNET,
            requestId: 15,
            method,
            params: {},
          } as unknown as Parameters<typeof solanaAdapter.handleRequest>[0]),
        ).rejects.toMatchObject({
          code: 5101,
          message: `WalletConnect Solana method ${method} is not supported`,
        });
      }

      expect(mockedCallSolanaSnap).not.toHaveBeenCalled();
    });

    it('returns invalid params (-32602) and unauthorized (4100) errors from request mapping', async () => {
      await expect(
        solanaAdapter.handleRequest({
          origin: 'wc-channel-id',
          originMetadata: MOCK_ORIGIN_METADATA,
          connectedAddresses: [`${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId],
          scope: SOLANA_MAINNET,
          requestId: 16,
          method: 'solana_signTransaction',
          params: { transaction: 'not base64!' },
        }),
      ).rejects.toMatchObject({
        code: -32602,
        message: 'Invalid base64 Solana transaction',
      });

      await expect(
        solanaAdapter.handleRequest({
          origin: 'wc-channel-id',
          originMetadata: MOCK_ORIGIN_METADATA,
          connectedAddresses: [],
          scope: SOLANA_MAINNET,
          requestId: 17,
          method: 'solana_signMessage',
          params: { pubkey: KEY_1, message: 'Cn8eVZg' },
        }),
      ).rejects.toMatchObject({
        code: 4100,
        message: 'Requested Solana pubkey is not connected for this scope',
      });
      expect(mockedCallSolanaSnap).not.toHaveBeenCalled();
    });

    it('rejects solana_signAndSendTransaction needing more than one connected signer without calling the Snap', async () => {
      await expect(
        solanaAdapter.handleRequest({
          origin: 'wc-channel-id',
          originMetadata: MOCK_ORIGIN_METADATA,
          connectedAddresses: [
            `${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId,
            `${SOLANA_MAINNET}:${KEY_2}` as CaipAccountId,
          ],
          scope: SOLANA_MAINNET,
          requestId: 18,
          method: 'solana_signAndSendTransaction',
          params: { transaction: V0_MULTI_UNSIGNED_B64 },
        }),
      ).rejects.toMatchObject({
        code: -32602,
        message:
          'Solana transaction requires signatures from more than one of your connected accounts and cannot be signed and sent in one request',
      });
      expect(mockedCallSolanaSnap).not.toHaveBeenCalled();
    });

    it('rejects solana_signAndSendTransaction with an unconnected unsigned co-signer without calling the Snap', async () => {
      await expect(
        solanaAdapter.handleRequest({
          origin: 'wc-channel-id',
          originMetadata: MOCK_ORIGIN_METADATA,
          connectedAddresses: [`${SOLANA_MAINNET}:${KEY_1}` as CaipAccountId],
          scope: SOLANA_MAINNET,
          requestId: 19,
          method: 'solana_signAndSendTransaction',
          params: { transaction: V0_MULTI_UNSIGNED_B64 },
        }),
      ).rejects.toMatchObject({
        code: -32602,
        message:
          'Solana transaction is missing required signatures from accounts not connected for this scope and cannot be signed and sent in one request',
      });
      expect(mockedCallSolanaSnap).not.toHaveBeenCalled();
    });
  });

  describe('getUnsupportedRequiredNamespaceError', () => {
    const METHODS = [
      'solana_signTransaction',
      'solana_signAndSendTransaction',
      'solana_signMessage',
    ];

    it.each([
      [
        'Mainnet',
        { solana: { chains: [SOLANA_MAINNET], methods: METHODS, events: [] } },
      ],
      [
        'a chain-scoped Mainnet key',
        { [SOLANA_MAINNET]: { methods: METHODS, events: [] } },
      ],
      [
        'only other namespaces',
        { eip155: { chains: ['eip155:1'], methods: [], events: [] } },
      ],
    ])('accepts required %s', (_label, requiredNamespaces) => {
      expect(
        solanaAdapter.getUnsupportedRequiredNamespaceError?.({
          proposal: { requiredNamespaces, optionalNamespaces: {} },
        }),
      ).toBeUndefined();
    });

    it.each([
      [
        'Devnet',
        { solana: { chains: [SOLANA_DEVNET], methods: METHODS, events: [] } },
        5100,
      ],
      [
        'the legacy Mainnet genesis id',
        {
          solana: {
            chains: ['solana:4sGjMW1sUnHzSxGspuhpqLDx6wiyjNtZ'],
            methods: METHODS,
            events: [],
          },
        },
        5100,
      ],
      [
        'a chain-scoped Devnet key',
        { [SOLANA_DEVNET]: { methods: METHODS, events: [] } },
        5100,
      ],
      [
        'solana_signAllTransactions',
        {
          solana: {
            chains: [SOLANA_MAINNET],
            methods: ['solana_signAllTransactions'],
            events: [],
          },
        },
        5101,
      ],
      [
        'an event',
        {
          solana: {
            chains: [SOLANA_MAINNET],
            methods: METHODS,
            events: ['accountsChanged'],
          },
        },
        5102,
      ],
    ])('rejects required %s', (_label, requiredNamespaces, code) => {
      expect(
        solanaAdapter.getUnsupportedRequiredNamespaceError?.({
          proposal: { requiredNamespaces, optionalNamespaces: {} },
        }),
      ).toMatchObject({ code });
    });

    it('ignores unsupported chains that are only optional', () => {
      expect(
        solanaAdapter.getUnsupportedRequiredNamespaceError?.({
          proposal: {
            requiredNamespaces: {},
            optionalNamespaces: {
              solana: { chains: [SOLANA_DEVNET], methods: METHODS, events: [] },
            },
          },
        }),
      ).toBeUndefined();
    });
  });
});
