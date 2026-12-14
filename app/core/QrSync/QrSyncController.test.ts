import {
  AccountWalletPayloadType,
  type AccountTreeControllerImportStateAction,
} from '@metamask/account-tree-controller';
import type { KeyringControllerWithKeyringV2Action } from '@metamask/keyring-controller';
import type {
  IKeyManager,
  SessionRequest,
} from '@metamask/mobile-wallet-protocol-core';
import { Messenger } from '@metamask/messenger';
import type { WalletClient } from '@metamask/mobile-wallet-protocol-wallet-client';

import {
  QrSyncActionTypes,
  QrSyncMessageVersion,
  QrSyncPhases,
  QrSyncProvisioningStatuses,
  QrSyncSyncFlows,
} from './constants';
import {
  QR_SYNC_CONTROLLER_NAME,
  type QrSyncControllerMessenger,
} from './controller-types';
import {
  defaultQrSyncControllerState,
  QrSyncController,
} from './QrSyncController';
import { createQrSyncWalletClient } from './services/create-qr-sync-wallet-client';
import { QR_SYNC_MWP_DEEPLINK_PREFIX } from './services/qr-sync-validation';
import type { QrSyncSyncReadyMessage } from './types';

jest.mock('@metamask/account-tree-controller', () => {
  const actual = jest.requireActual('@metamask/account-tree-controller');
  return {
    ...actual,
    AccountTreeSnapshot: {
      ...actual.AccountTreeSnapshot,
      deserialize: jest.fn(async (payload: unknown) => {
        const typedPayload = payload as {
          version?: number;
          wallets?: {
            value?: unknown;
            metadata?: unknown;
            groups?: { metadata?: unknown }[];
          }[];
        };
        const secretsStrippedWallets = typedPayload.wallets?.map(
          ({ value: _v, ...rest }) => rest,
        );
        const metadataStrippedWallets = typedPayload.wallets?.map(
          ({ metadata: _m, groups, ...rest }) => ({
            ...rest,
            groups: groups?.map(({ metadata: _gm, ...g }) => g),
          }),
        );
        const secretsStripped = {
          ...typedPayload,
          wallets: secretsStrippedWallets,
        };
        const metadataStripped = {
          ...typedPayload,
          wallets: metadataStrippedWallets,
        };
        const snapshot = {
          ...(payload as object),
          stripSecrets: jest.fn().mockReturnValue({
            ...secretsStripped,
            serialize: jest.fn().mockReturnValue(secretsStripped),
          }),
          stripMetadata: jest.fn().mockReturnValue({
            ...metadataStripped,
            serialize: jest.fn().mockReturnValue(metadataStripped),
          }),
          filterWallets: jest.fn().mockReturnThis(),
          serialize: jest.fn().mockReturnValue(payload),
        };
        return Promise.resolve(snapshot);
      }),
    },
  };
});

jest.mock('./services/create-qr-sync-wallet-client');

jest.mock('../../multichain-accounts/AccountTreeInitService', () => ({
  __esModule: true,
  default: { initializeAccountTree: jest.fn().mockResolvedValue(undefined) },
}));

const mockCreateQrSyncWalletClient =
  createQrSyncWalletClient as jest.MockedFunction<
    typeof createQrSyncWalletClient
  >;

const VALID_SESSION_ID = '11111111-2222-3333-4444-555555555555';
const SECOND_SESSION_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const VALID_CHANNEL = 'handshake:aabbccdd-1122-3344-5566-778899aabbcc';
const VALID_PUBLIC_KEY_B64 = 'AoBDLWxRbJNe8yUv5bmmoVnNo8DCilzbFz/nWD+RKC2V';
const TEST_RELAY_URL = 'wss://test-relay.example.com';
const FIXED_NOW = 1_800_000_000_000;

type WalletClientListener = (...args: unknown[]) => void;

const encodeBase64Json = (value: unknown): string =>
  Buffer.from(JSON.stringify(value), 'utf-8').toString('base64');

const createMwpDeeplink = (payload: string): string =>
  `${QR_SYNC_MWP_DEEPLINK_PREFIX}?p=${encodeURIComponent(payload)}`;

const createSessionRequest = (
  overrides: Partial<SessionRequest> = {},
): SessionRequest => ({
  id: VALID_SESSION_ID,
  publicKeyB64: VALID_PUBLIC_KEY_B64,
  channel: VALID_CHANNEL,
  mode: 'untrusted',
  expiresAt: Date.now() + 600_000,
  ...overrides,
});

const createSyncReadyWireMessage = (
  options: { privateKeyOnly?: boolean } = {},
): QrSyncSyncReadyMessage => {
  if (options.privateKeyOnly) {
    return {
      type: QrSyncActionTypes.SYNC_READY,
      version: QrSyncMessageVersion.V1,
      deadline: Date.now() + 60_000,
      data: {
        version: 1,
        wallets: [
          {
            id: 'wallet:pk' as `wallet:${string}`,
            type: 'private-key',
            metadata: { name: 'Imported Accounts' },
            groups: [
              {
                id: 'wallet:pk/0xabc' as `wallet:${string}/${string}`,
                value: {
                  privateKey: [0x0, 0xa, 0xb, 0xc],
                  encoding: 'hexadecimal' as const,
                },
                metadata: {
                  name: 'Imported Account 1',
                  pinned: false,
                  hidden: false,
                },
              },
            ],
          },
        ],
      },
    };
  }

  return {
    type: QrSyncActionTypes.SYNC_READY,
    version: QrSyncMessageVersion.V1,
    deadline: Date.now() + 60_000,
    data: {
      version: 1,
      wallets: [
        {
          id: 'wallet:test-primary' as `wallet:${string}`,
          type: AccountWalletPayloadType.Mnemonic,
          value: [0, 1, 0, 2, 0, 3, 0, 4, 0, 5, 0, 6],
          metadata: { name: 'Wallet 1' },
          groups: [
            {
              id: 'wallet:test-primary/0' as `wallet:${string}/${string}`,
              groupIndex: 0,
              metadata: { name: 'Account 1', pinned: false, hidden: false },
            },
          ],
        },
      ],
    },
  };
};

const flushPromises = async (times = 5): Promise<void> => {
  for (let index = 0; index < times; index += 1) {
    await Promise.resolve();
  }
};

const buildMessenger = (): QrSyncControllerMessenger =>
  new Messenger({
    namespace: QR_SYNC_CONTROLLER_NAME,
  });

const buildMessengerWithImportState = (
  mockImportState: jest.Mock,
  mockWithKeyringV2: jest.Mock = jest.fn().mockResolvedValue(undefined),
): QrSyncControllerMessenger => {
  // Wire up both AccountTreeController:importState and KeyringController:withKeyringV2
  // via a shared root messenger so the QrSyncController child can call both.
  const rootMessenger = new Messenger({
    namespace: 'root',
  }) as unknown as Messenger<
    'root',
    | AccountTreeControllerImportStateAction
    | KeyringControllerWithKeyringV2Action,
    never
  >;

  const atcMessenger = rootMessenger.buildChild({
    namespace: 'AccountTreeController',
    actions: [],
    events: [],
  }) as unknown as Messenger<
    'AccountTreeController',
    AccountTreeControllerImportStateAction,
    never
  >;
  atcMessenger.registerActionHandler(
    'AccountTreeController:importState',
    mockImportState,
  );

  const kcMessenger = rootMessenger.buildChild({
    namespace: 'KeyringController',
    actions: [],
    events: [],
  }) as unknown as Messenger<
    'KeyringController',
    KeyringControllerWithKeyringV2Action,
    never
  >;
  kcMessenger.registerActionHandler(
    'KeyringController:withKeyringV2',
    mockWithKeyringV2,
  );

  return rootMessenger.buildChild({
    namespace: QR_SYNC_CONTROLLER_NAME,
    actions: [
      'AccountTreeController:importState',
      'KeyringController:withKeyringV2',
    ],
    events: [],
  }) as unknown as QrSyncControllerMessenger;
};

interface MockWalletClientHarness {
  client: jest.Mocked<WalletClient>;
  emit: (event: string, ...args: unknown[]) => void;
  completeOtpHandshake: () => void;
}

const buildMockWalletClient = (
  options: { deferOtpAck?: boolean } = {},
): MockWalletClientHarness => {
  const listeners = new Map<string, Set<WalletClientListener>>();
  let completeHandshake: (() => void) | undefined;

  const emit = (event: string, ...args: unknown[]) => {
    listeners.get(event)?.forEach((listener) => {
      listener(...args);
    });
  };

  const client = {
    on: jest.fn((event: string, listener: WalletClientListener) => {
      const eventListeners = listeners.get(event) ?? new Set();
      eventListeners.add(listener);
      listeners.set(event, eventListeners);
    }),
    off: jest.fn((event: string, listener: WalletClientListener) => {
      listeners.get(event)?.delete(listener);
    }),
    connect: jest.fn().mockImplementation(async () => {
      emit('display_otp', '123456', Date.now() + 30_000);

      if (options.deferOtpAck) {
        await new Promise<void>((resolve) => {
          completeHandshake = resolve;
        });
      }

      emit('connected');
    }),
    disconnect: jest.fn().mockResolvedValue(undefined),
    sendResponse: jest.fn().mockResolvedValue(undefined),
  } as unknown as jest.Mocked<WalletClient>;

  return {
    client,
    emit,
    completeOtpHandshake: () => {
      completeHandshake?.();
    },
  };
};

const buildController = (
  options: {
    getIsOnboardingCompleted?: () => boolean;
  } = {},
): QrSyncController => {
  const keyManager = {} as IKeyManager;

  return new QrSyncController({
    messenger: buildMessenger(),
    keyManager,
    relayUrl: TEST_RELAY_URL,
    getIsOnboardingCompleted: options.getIsOnboardingCompleted ?? (() => false),
  });
};

const buildValidScanPayload = (sessionId: string = VALID_SESSION_ID): string =>
  createMwpDeeplink(encodeBase64Json(createSessionRequest({ id: sessionId })));

const startSession = async (
  controller: QrSyncController,
  walletClient: MockWalletClientHarness,
): Promise<void> => {
  mockCreateQrSyncWalletClient.mockResolvedValue({
    sessionId: VALID_SESSION_ID,
    client: walletClient.client,
  });

  await controller.handleScannedQrPayload(buildValidScanPayload());
  await flushPromises();
};

describe('QrSyncController', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Date, 'now').mockReturnValue(FIXED_NOW);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('initial state', () => {
    it('starts idle with no OTP, import plan, or error', () => {
      const controller = buildController();

      expect(controller.state).toEqual(defaultQrSyncControllerState);
    });
  });

  describe('handleScannedQrPayload', () => {
    it('creates a wallet client, connects, and sends sync-offer for a valid deeplink', async () => {
      const controller = buildController({
        getIsOnboardingCompleted: () => true,
      });
      const walletClient = buildMockWalletClient();

      mockCreateQrSyncWalletClient.mockResolvedValue({
        sessionId: VALID_SESSION_ID,
        client: walletClient.client,
      });

      await controller.handleScannedQrPayload(buildValidScanPayload());
      await flushPromises();

      expect(mockCreateQrSyncWalletClient).toHaveBeenCalledWith({
        sessionId: VALID_SESSION_ID,
        keyManager: expect.any(Object),
        relayUrl: TEST_RELAY_URL,
      });
      expect(walletClient.client.connect).toHaveBeenCalledWith({
        sessionRequest: createSessionRequest(),
      });
      expect(walletClient.client.sendResponse).toHaveBeenCalledWith({
        type: QrSyncActionTypes.SYNC_OFFER,
        version: QrSyncMessageVersion.V1,
        data: {
          sessionId: VALID_SESSION_ID,
          isOnboardingCompleted: true,
        },
      });
      expect(walletClient.client.sendResponse).toHaveBeenCalledTimes(1);
      expect(controller.state.phase).toBe(QrSyncPhases.AWAITING_SYNC_READY);
      expect(controller.state.connectionStatus).toBe('connected');
      expect(controller.state.syncFlow).toBe(QrSyncSyncFlows.EXISTING_USER);
    });

    it('captures NEW_USER syncFlow when onboarding is incomplete', async () => {
      const controller = buildController({
        getIsOnboardingCompleted: () => false,
      });
      const walletClient = buildMockWalletClient();

      mockCreateQrSyncWalletClient.mockResolvedValue({
        sessionId: VALID_SESSION_ID,
        client: walletClient.client,
      });

      await controller.handleScannedQrPayload(buildValidScanPayload());
      await flushPromises();

      expect(controller.state.syncFlow).toBe(QrSyncSyncFlows.NEW_USER);
    });

    it('throws when the scan payload cannot be parsed', async () => {
      const controller = buildController();

      await expect(
        controller.handleScannedQrPayload('not-a-deeplink'),
      ).rejects.toThrow('QR sync scan payload is not a valid MWP deeplink.');

      expect(mockCreateQrSyncWalletClient).not.toHaveBeenCalled();
      expect(controller.state.phase).toBe(QrSyncPhases.IDLE);
      expect(controller.state.error).toBeNull();
    });

    it('enters failed phase when wallet client creation throws', async () => {
      const controller = buildController();

      mockCreateQrSyncWalletClient.mockRejectedValue(
        new Error('Relay unavailable'),
      );

      await controller.handleScannedQrPayload(buildValidScanPayload());
      await flushPromises();

      expect(controller.state.phase).toBe(QrSyncPhases.FAILED);
      expect(controller.state.error).toEqual({
        code: 'CHANNEL_INIT_FAILED',
        message: 'Relay unavailable',
      });
    });

    it('clears an existing session before starting a new scan', async () => {
      const controller = buildController();
      const firstClient = buildMockWalletClient();
      const secondClient = buildMockWalletClient();

      mockCreateQrSyncWalletClient
        .mockResolvedValueOnce({
          sessionId: VALID_SESSION_ID,
          client: firstClient.client,
        })
        .mockResolvedValueOnce({
          sessionId: VALID_SESSION_ID,
          client: secondClient.client,
        });

      await controller.handleScannedQrPayload(buildValidScanPayload());
      await flushPromises();

      await controller.handleScannedQrPayload(buildValidScanPayload());
      await flushPromises();

      expect(firstClient.client.disconnect).toHaveBeenCalledTimes(1);
      expect(secondClient.client.connect).toHaveBeenCalledTimes(1);
    });
  });

  describe('cancelSession', () => {
    it('clears local state when no wallet client is attached', () => {
      const controller = new QrSyncController({
        messenger: buildMessenger(),
        keyManager: {} as IKeyManager,
        relayUrl: TEST_RELAY_URL,
        getIsOnboardingCompleted: () => false,
        state: { phase: QrSyncPhases.COMPLETED },
      });

      controller.cancelSession();

      expect(controller.state).toEqual(defaultQrSyncControllerState);
    });

    it('notifies the extension with sync-cancel and returns to idle', async () => {
      const controller = buildController();
      const walletClient = buildMockWalletClient();

      await startSession(controller, walletClient);

      controller.cancelSession();
      await flushPromises();

      expect(walletClient.client.sendResponse).toHaveBeenCalledWith({
        type: QrSyncActionTypes.SYNC_CANCEL,
        version: QrSyncMessageVersion.V1,
      });
      expect(walletClient.client.disconnect).toHaveBeenCalled();
      expect(controller.state.phase).toBe(QrSyncPhases.IDLE);
      expect(controller.state.connectionStatus).toBe('disconnected');
    });

    it('does not clear a newer scan started during cancel peer notification', async () => {
      const controller = buildController();
      const firstClient = buildMockWalletClient();
      const secondClient = buildMockWalletClient();
      let resolveFirstSend: (() => void) | undefined;

      mockCreateQrSyncWalletClient
        .mockResolvedValueOnce({
          sessionId: VALID_SESSION_ID,
          client: firstClient.client,
        })
        .mockResolvedValueOnce({
          sessionId: SECOND_SESSION_ID,
          client: secondClient.client,
        });

      await controller.handleScannedQrPayload(buildValidScanPayload());
      await flushPromises();

      firstClient.client.sendResponse.mockImplementation(
        async () =>
          new Promise<void>((resolve) => {
            resolveFirstSend = resolve;
          }),
      );
      controller.cancelSession();

      await controller.handleScannedQrPayload(
        buildValidScanPayload(SECOND_SESSION_ID),
      );
      await flushPromises();

      expect(controller.state.phase).toBe(QrSyncPhases.AWAITING_SYNC_READY);
      expect(controller.state.syncFlow).not.toBeNull();

      resolveFirstSend?.();
      await flushPromises();

      expect(controller.state.phase).toBe(QrSyncPhases.AWAITING_SYNC_READY);
      expect(controller.state.syncFlow).not.toBeNull();
      expect(secondClient.client.disconnect).not.toHaveBeenCalled();
    });
  });

  describe('wallet client events', () => {
    it('stores OTP details while connect waits for extension OTP verification', async () => {
      const controller = buildController();
      const walletClient = buildMockWalletClient({ deferOtpAck: true });

      mockCreateQrSyncWalletClient.mockResolvedValue({
        sessionId: VALID_SESSION_ID,
        client: walletClient.client,
      });

      const scanPromise = controller.handleScannedQrPayload(
        buildValidScanPayload(),
      );
      await flushPromises();

      expect(controller.state.phase).toBe(QrSyncPhases.DISPLAYING_OTP);
      expect(controller.state.otp).toEqual({
        otp: '123456',
        deadline: expect.any(Number),
      });
      expect(controller.state.otp?.deadline).toBeGreaterThan(Date.now());
      expect(walletClient.client.sendResponse).not.toHaveBeenCalled();

      walletClient.completeOtpHandshake();
      await scanPromise;
      await flushPromises();

      expect(controller.state.phase).toBe(QrSyncPhases.AWAITING_SYNC_READY);
      expect(walletClient.client.sendResponse).toHaveBeenCalledTimes(1);
    });

    it('sends sync-offer once after connect completes the OTP handshake', async () => {
      const controller = buildController();
      const walletClient = buildMockWalletClient();

      mockCreateQrSyncWalletClient.mockResolvedValue({
        sessionId: VALID_SESSION_ID,
        client: walletClient.client,
      });

      await controller.handleScannedQrPayload(buildValidScanPayload());
      await flushPromises();

      expect(controller.state.phase).toBe(QrSyncPhases.AWAITING_SYNC_READY);
      expect(controller.state.connectionStatus).toBe('connected');
      expect(walletClient.client.sendResponse).toHaveBeenCalledWith({
        type: QrSyncActionTypes.SYNC_OFFER,
        version: QrSyncMessageVersion.V1,
        data: {
          sessionId: VALID_SESSION_ID,
          isOnboardingCompleted: false,
        },
      });
      expect(walletClient.client.sendResponse).toHaveBeenCalledTimes(1);
    });

    it('stores pending secrets and completes the session after sync-ready message', async () => {
      const controller = buildController();
      const walletClient = buildMockWalletClient();

      await startSession(controller, walletClient);

      walletClient.emit('message', createSyncReadyWireMessage());
      await flushPromises();

      expect(controller.state.phase).toBe(QrSyncPhases.COMPLETED);
      expect(controller.state.pendingSecretImports).toMatchObject({
        version: 1,
        wallets: [
          {
            type: AccountWalletPayloadType.Mnemonic,
            value: expect.any(Array),
          },
        ],
      });
      expect(
        controller.state.pendingSecretImports?.wallets[0],
      ).not.toHaveProperty('metadata');
      expect(
        controller.state.pendingSecretImports?.wallets[0].groups?.[0],
      ).not.toHaveProperty('metadata');
      expect(controller.state.provisioningMetadata).toMatchObject({
        version: 1,
        wallets: [{ type: AccountWalletPayloadType.Mnemonic }],
      });
      expect(
        controller.state.provisioningMetadata?.wallets[0],
      ).not.toHaveProperty('value');
      expect(controller.state.provisioningStatus).toBe(
        QrSyncProvisioningStatuses.AWAITING_PASSWORD,
      );
      expect(walletClient.client.sendResponse).toHaveBeenCalledWith({
        type: QrSyncActionTypes.SYNC_COMPLETED,
        version: QrSyncMessageVersion.V1,
      });
      expect(walletClient.client.disconnect).toHaveBeenCalled();
    });

    it('fails when sync-ready omits a primary mnemonic during onboarding', async () => {
      const controller = buildController({
        getIsOnboardingCompleted: () => false,
      });
      const walletClient = buildMockWalletClient();

      await startSession(controller, walletClient);

      walletClient.emit(
        'message',
        createSyncReadyWireMessage({ privateKeyOnly: true }),
      );
      await flushPromises();

      expect(controller.state.phase).toBe(QrSyncPhases.FAILED);
      expect(controller.state.error).toEqual({
        code: 'INVALID_PAYLOAD',
        message:
          'QR sync payload must include a primary mnemonic for new-user onboarding.',
      });
      expect(controller.state.pendingSecretImports).toBeNull();
      expect(controller.state.provisioningStatus).toBeNull();
      expect(walletClient.client.sendResponse).toHaveBeenCalledWith({
        type: QrSyncActionTypes.SYNC_ERROR,
        version: QrSyncMessageVersion.V1,
        data: {
          code: 'INVALID_PAYLOAD',
          message:
            'QR sync payload must include a primary mnemonic for new-user onboarding.',
        },
      });
    });

    it('accepts sync-ready without a primary mnemonic when onboarding is completed', async () => {
      const controller = buildController({
        getIsOnboardingCompleted: () => true,
      });
      const walletClient = buildMockWalletClient();

      await startSession(controller, walletClient);

      walletClient.emit(
        'message',
        createSyncReadyWireMessage({ privateKeyOnly: true }),
      );
      await flushPromises();

      expect(controller.state.phase).toBe(QrSyncPhases.COMPLETED);
      expect(controller.state.pendingSecretImports).toMatchObject({
        version: 1,
        wallets: [{ type: 'private-key' }],
      });
      expect(controller.state.provisioningStatus).toBe(
        QrSyncProvisioningStatuses.AWAITING_PASSWORD,
      );
    });

    it('enters failed phase when the extension sends sync-cancel', async () => {
      const controller = buildController();
      const walletClient = buildMockWalletClient();

      await startSession(controller, walletClient);

      walletClient.emit('message', {
        type: QrSyncActionTypes.SYNC_CANCEL,
        version: QrSyncMessageVersion.V1,
      });
      await flushPromises();

      expect(controller.state.phase).toBe(QrSyncPhases.FAILED);
      expect(controller.state.error).toEqual({
        code: 'SYNC_REJECTED',
        message: 'Sync was canceled on the extension.',
      });
      expect(walletClient.client.disconnect).toHaveBeenCalled();
    });

    it('enters failed phase when the extension sends sync-error', async () => {
      const controller = buildController();
      const walletClient = buildMockWalletClient();
      const peerError = {
        code: 'SYNC_REJECTED' as const,
        message: 'User rejected sync on extension',
      };

      await startSession(controller, walletClient);
      walletClient.client.sendResponse.mockClear();

      walletClient.emit('message', {
        type: QrSyncActionTypes.SYNC_ERROR,
        version: QrSyncMessageVersion.V1,
        data: peerError,
      });
      await flushPromises();

      expect(controller.state.phase).toBe(QrSyncPhases.FAILED);
      expect(controller.state.error).toEqual(peerError);
      expect(walletClient.client.sendResponse).toHaveBeenCalledWith({
        type: QrSyncActionTypes.SYNC_ERROR,
        version: QrSyncMessageVersion.V1,
        data: peerError,
      });
    });

    it('enters failed phase with CHANNEL_DISCONNECTED when the client disconnects mid-session', async () => {
      const controller = buildController();
      const walletClient = buildMockWalletClient();

      await startSession(controller, walletClient);

      walletClient.emit('disconnected');
      await flushPromises();

      expect(controller.state.phase).toBe(QrSyncPhases.FAILED);
      expect(controller.state.error).toEqual({
        code: 'CHANNEL_DISCONNECTED',
        message: 'QR sync connection was lost.',
      });
    });

    it('keeps CHANNEL_DISCONNECTED when disconnect happens before OTP deadline', async () => {
      const controller = buildController();
      const walletClient = buildMockWalletClient({ deferOtpAck: true });

      mockCreateQrSyncWalletClient.mockResolvedValue({
        sessionId: VALID_SESSION_ID,
        client: walletClient.client,
      });

      controller
        .handleScannedQrPayload(buildValidScanPayload())
        .catch(() => undefined);
      await flushPromises();

      expect(controller.state.phase).toBe(QrSyncPhases.DISPLAYING_OTP);
      expect(controller.state.otp?.deadline).toBeGreaterThan(Date.now());

      walletClient.emit('disconnected');
      await flushPromises();

      expect(controller.state.phase).toBe(QrSyncPhases.FAILED);
      expect(controller.state.error).toEqual({
        code: 'CHANNEL_DISCONNECTED',
        message: 'QR sync connection was lost.',
      });
    });

    it('enters failed phase with SESSION_EXPIRED when disconnect happens after OTP deadline', async () => {
      jest.useFakeTimers({ now: FIXED_NOW });
      const controller = buildController();
      const walletClient = buildMockWalletClient({ deferOtpAck: true });

      mockCreateQrSyncWalletClient.mockResolvedValue({
        sessionId: VALID_SESSION_ID,
        client: walletClient.client,
      });

      controller
        .handleScannedQrPayload(buildValidScanPayload())
        .catch(() => undefined);
      await flushPromises();

      expect(controller.state.phase).toBe(QrSyncPhases.DISPLAYING_OTP);

      // Advance just past the OTP deadline without letting the local timer fire
      // first — disconnect should still classify as SESSION_EXPIRED.
      jest.setSystemTime(FIXED_NOW + 30_001);
      walletClient.emit('disconnected');
      await flushPromises();

      expect(controller.state.phase).toBe(QrSyncPhases.FAILED);
      expect(controller.state.error).toEqual({
        code: 'SESSION_EXPIRED',
        message: 'QR sync verification code has expired.',
      });

      jest.useRealTimers();
    });

    it('keeps SESSION_EXPIRED when connect rejects after an OTP timeout', async () => {
      jest.useFakeTimers({ now: FIXED_NOW });
      const controller = buildController();
      let rejectConnect: ((error: Error) => void) | undefined;
      const listeners = new Map<string, Set<(...args: unknown[]) => void>>();

      const emit = (event: string, ...args: unknown[]) => {
        listeners.get(event)?.forEach((listener) => {
          listener(...args);
        });
      };

      const client = {
        on: jest.fn((event: string, listener: (...args: unknown[]) => void) => {
          const eventListeners = listeners.get(event) ?? new Set();
          eventListeners.add(listener);
          listeners.set(event, eventListeners);
        }),
        off: jest.fn(),
        connect: jest.fn().mockImplementation(async () => {
          emit('display_otp', '123456', FIXED_NOW + 30_000);
          await new Promise<void>((_resolve, reject) => {
            rejectConnect = reject;
          });
        }),
        disconnect: jest.fn().mockResolvedValue(undefined),
        sendResponse: jest.fn().mockResolvedValue(undefined),
      } as unknown as jest.Mocked<WalletClient>;

      mockCreateQrSyncWalletClient.mockResolvedValue({
        sessionId: VALID_SESSION_ID,
        client,
      });

      const scanPromise = controller.handleScannedQrPayload(
        buildValidScanPayload(),
      );
      await flushPromises();

      expect(controller.state.phase).toBe(QrSyncPhases.DISPLAYING_OTP);

      jest.setSystemTime(FIXED_NOW + 30_001);
      emit('disconnected');
      await flushPromises();
      rejectConnect?.(new Error('Connection closed'));
      await scanPromise;
      await flushPromises();

      expect(controller.state.phase).toBe(QrSyncPhases.FAILED);
      expect(controller.state.error).toEqual({
        code: 'SESSION_EXPIRED',
        message: 'QR sync verification code has expired.',
      });

      jest.useRealTimers();
    });

    it('enters failed phase with SESSION_EXPIRED when the OTP deadline elapses', async () => {
      jest.useFakeTimers({ now: FIXED_NOW });
      const controller = buildController();
      const walletClient = buildMockWalletClient({ deferOtpAck: true });

      mockCreateQrSyncWalletClient.mockResolvedValue({
        sessionId: VALID_SESSION_ID,
        client: walletClient.client,
      });

      const scanPromise = controller.handleScannedQrPayload(
        buildValidScanPayload(),
      );
      await flushPromises();

      expect(controller.state.phase).toBe(QrSyncPhases.DISPLAYING_OTP);

      jest.advanceTimersByTime(30_000);
      await flushPromises();

      expect(controller.state.phase).toBe(QrSyncPhases.FAILED);
      expect(controller.state.error).toEqual({
        code: 'SESSION_EXPIRED',
        message: 'QR sync verification code has expired.',
      });

      walletClient.completeOtpHandshake();
      await scanPromise.catch(() => undefined);
      jest.useRealTimers();
    });

    it('ignores disconnect events after the session already completed', async () => {
      const controller = buildController();
      const walletClient = buildMockWalletClient();

      await startSession(controller, walletClient);

      walletClient.emit('message', createSyncReadyWireMessage());
      await flushPromises();

      walletClient.emit('disconnected');
      await flushPromises();

      expect(controller.state.phase).toBe(QrSyncPhases.COMPLETED);
      expect(controller.state.error).toBeNull();
    });

    it('enters failed phase when onboarding validation throws unexpectedly', async () => {
      let throwOnOnboardingCheck = false;
      const controller = buildController({
        getIsOnboardingCompleted: () => {
          if (throwOnOnboardingCheck) {
            throw new Error('Onboarding state unavailable');
          }
          return false;
        },
      });
      const walletClient = buildMockWalletClient();

      await startSession(controller, walletClient);

      throwOnOnboardingCheck = true;
      walletClient.emit('message', createSyncReadyWireMessage());
      await flushPromises();

      expect(controller.state.phase).toBe(QrSyncPhases.FAILED);
      expect(controller.state.error).toEqual({
        code: 'SYNC_FAILED',
        message: 'Onboarding state unavailable',
      });
    });

    it('resetState clears import plan and returns to idle', async () => {
      const controller = buildController();
      const walletClient = buildMockWalletClient();

      await startSession(controller, walletClient);

      walletClient.emit('message', createSyncReadyWireMessage());
      await flushPromises();

      expect(controller.state.pendingSecretImports).not.toBeNull();

      controller.resetState();
      await flushPromises();

      expect(controller.state).toEqual(defaultQrSyncControllerState);
      expect(walletClient.client.disconnect).toHaveBeenCalled();
    });

    it('hasPendingSecretImports is true only while secrets are in memory', async () => {
      const controller = buildController();
      const walletClient = buildMockWalletClient();

      expect(controller.hasPendingSecretImports()).toBe(false);

      await startSession(controller, walletClient);
      walletClient.emit('message', createSyncReadyWireMessage());
      await flushPromises();

      expect(controller.hasPendingSecretImports()).toBe(true);

      controller.resetState();
      await flushPromises();

      expect(controller.hasPendingSecretImports()).toBe(false);
    });

    it('marks the connection errored and failed when the wallet client emits error', async () => {
      const controller = buildController();
      const walletClient = buildMockWalletClient();

      await startSession(controller, walletClient);
      walletClient.client.sendResponse.mockClear();

      walletClient.emit('error', new Error('Handshake failed'));
      await flushPromises();

      expect(controller.state.connectionStatus).toBe('errored');
      expect(controller.state.phase).toBe(QrSyncPhases.FAILED);
      expect(controller.state.error).toEqual({
        code: 'SYNC_FAILED',
        message: 'Handshake failed',
      });
    });

    it('marks the session failed without waiting for peer notification', async () => {
      const controller = buildController();
      const walletClient = buildMockWalletClient();

      await startSession(controller, walletClient);
      walletClient.client.sendResponse.mockImplementation(
        async () => new Promise(() => undefined),
      );

      walletClient.emit('error', new Error('Handshake failed'));

      expect(controller.state.phase).toBe(QrSyncPhases.FAILED);
      expect(controller.state.error).toEqual({
        code: 'SYNC_FAILED',
        message: 'Handshake failed',
      });
    });

    it('does not tear down a replacement session after delayed peer notification', async () => {
      const controller = buildController();
      const firstClient = buildMockWalletClient();
      const secondClient = buildMockWalletClient();
      let resolveFirstSend: (() => void) | undefined;

      mockCreateQrSyncWalletClient
        .mockResolvedValueOnce({
          sessionId: VALID_SESSION_ID,
          client: firstClient.client,
        })
        .mockResolvedValueOnce({
          sessionId: SECOND_SESSION_ID,
          client: secondClient.client,
        });

      await controller.handleScannedQrPayload(buildValidScanPayload());
      await flushPromises();

      firstClient.client.sendResponse.mockImplementation(
        async () =>
          new Promise<void>((resolve) => {
            resolveFirstSend = resolve;
          }),
      );
      firstClient.emit('error', new Error('Handshake failed'));

      expect(controller.state.phase).toBe(QrSyncPhases.FAILED);

      await controller.handleScannedQrPayload(
        buildValidScanPayload(SECOND_SESSION_ID),
      );
      await flushPromises();

      expect(secondClient.client.connect).toHaveBeenCalledTimes(1);
      expect(controller.state.phase).toBe(QrSyncPhases.AWAITING_SYNC_READY);

      resolveFirstSend?.();
      await flushPromises();

      expect(firstClient.client.disconnect).toHaveBeenCalled();
      expect(secondClient.client.disconnect).not.toHaveBeenCalled();
      expect(controller.state.phase).toBe(QrSyncPhases.AWAITING_SYNC_READY);
      expect(controller.state.syncFlow).not.toBeNull();
    });
  });

  describe('provisioning mutations', () => {
    it('clears pending payload and sets failed via markProvisioningFailed', async () => {
      const controller = buildController({
        getIsOnboardingCompleted: () => false,
      });
      const walletClient = buildMockWalletClient();

      await startSession(controller, walletClient);
      walletClient.emit('message', createSyncReadyWireMessage());
      await flushPromises();

      expect(controller.state.pendingSecretImports).not.toBeNull();

      controller.markProvisioningFailed();

      expect(controller.state.pendingSecretImports).toBeNull();
      expect(controller.state.provisioningStatus).toBe(
        QrSyncProvisioningStatuses.FAILED,
      );
    });

    it('importRemainingSecrets sets SECRETS_IMPORTED, calls importState, and clears pendingSecretImports', async () => {
      const mockImportState = jest.fn().mockResolvedValue(undefined);
      // For new users (onboarding not completed), withKeyringV2 is called to get
      // the primary wallet ID. Return a different ID so the test wallet is kept.
      const mockWithKeyringV2 = jest.fn().mockResolvedValue('wallet:other');
      const messenger = buildMessengerWithImportState(
        mockImportState,
        mockWithKeyringV2,
      );
      const controller = new QrSyncController({
        messenger,
        keyManager: {} as IKeyManager,
        relayUrl: TEST_RELAY_URL,
        getIsOnboardingCompleted: () => false,
      });
      const walletClient = buildMockWalletClient();

      await startSession(controller, walletClient);
      walletClient.emit('message', createSyncReadyWireMessage());
      await flushPromises();

      expect(controller.state.provisioningStatus).toBe(
        QrSyncProvisioningStatuses.AWAITING_PASSWORD,
      );
      expect(controller.state.pendingSecretImports).not.toBeNull();

      await controller.importRemainingSecrets();

      expect(mockWithKeyringV2).toHaveBeenCalledTimes(1);
      expect(controller.state.provisioningStatus).toBe(
        QrSyncProvisioningStatuses.SECRETS_IMPORTED,
      );
      expect(controller.state.pendingSecretImports).toBeNull();
      expect(mockImportState).toHaveBeenCalledTimes(1);
      expect(mockImportState).toHaveBeenCalledWith(
        expect.objectContaining({ serialize: expect.any(Function) }),
      );
    });

    it('importRemainingSecrets leaves state in AWAITING_PASSWORD when importState throws', async () => {
      const mockImportState = jest
        .fn()
        .mockRejectedValue(new Error('vault locked'));
      const mockWithKeyringV2 = jest.fn().mockResolvedValue('wallet:other');
      const messenger = buildMessengerWithImportState(
        mockImportState,
        mockWithKeyringV2,
      );
      const controller = new QrSyncController({
        messenger,
        keyManager: {} as IKeyManager,
        relayUrl: TEST_RELAY_URL,
        getIsOnboardingCompleted: () => false,
      });
      const walletClient = buildMockWalletClient();

      await startSession(controller, walletClient);
      walletClient.emit('message', createSyncReadyWireMessage());
      await flushPromises();

      await expect(controller.importRemainingSecrets()).rejects.toThrow(
        'vault locked',
      );

      expect(controller.state.provisioningStatus).toBe(
        QrSyncProvisioningStatuses.AWAITING_PASSWORD,
      );
      expect(controller.state.pendingSecretImports).not.toBeNull();
    });

    it('importRemainingSecrets is a no-op when not in AWAITING_PASSWORD', async () => {
      const controller = buildController();

      await controller.importRemainingSecrets();

      expect(controller.state.provisioningStatus).toBeNull();
    });
  });
});
