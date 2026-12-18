import { renderHook, act } from '@testing-library/react-native';
import {
  HardwareWalletType,
  ConnectionStatus,
  ErrorCode,
  HardwareWalletError,
} from '@metamask/hw-wallet-sdk';
import { flushPromises as flushAllPromises } from '../../../util/test/utils';
import { useDeviceConnectionFlow } from './useDeviceConnectionFlow';
import { createHardwareWalletError } from '../errors';
import {
  HardwareWalletRefs,
  HardwareWalletStateSetters,
} from './useHardwareWalletStateManager';

jest.mock('../../SDKConnect/utils/DevLogger', () => ({
  log: jest.fn(),
}));

const mockGetBoundLedgerDeviceId = jest.fn();

jest.mock('../../Ledger/Ledger', () => ({
  getBoundLedgerDeviceId: () => mockGetBoundLedgerDeviceId(),
}));

const createMockAdapter = (overrides = {}) => ({
  walletType: HardwareWalletType.Ledger,
  requiresDeviceDiscovery: true,
  resetFlowState: jest.fn(),
  isTransportAvailable: jest.fn().mockResolvedValue(true),
  startDeviceDiscovery: jest.fn(),
  stopDeviceDiscovery: jest.fn(),
  connect: jest.fn().mockResolvedValue(undefined),
  disconnect: jest.fn().mockResolvedValue(undefined),
  getConnectedDeviceId: jest.fn().mockReturnValue('device-123'),
  ensureDeviceReady: jest.fn().mockResolvedValue(true),
  isConnected: jest.fn().mockReturnValue(true),
  backgroundReconnect: jest.fn().mockResolvedValue(false),
  getTransportDisabledErrorCode: jest.fn().mockReturnValue(null),
  markFlowComplete: jest.fn(),
  ensurePermissions: jest.fn().mockResolvedValue(true),
  reset: jest.fn(),
  isFlowComplete: jest.fn().mockReturnValue(false),
  onTransportStateChange: jest.fn(() => jest.fn()),
  destroy: jest.fn(),
  ...overrides,
});

const createMockRefs = (): HardwareWalletRefs => ({
  adapterRef: { current: null },
  isConnectingRef: { current: false },
  abortControllerRef: { current: null },
  targetWalletTypeRef: { current: null },
  pendingOperationWalletTypeRef: { current: null },
});

const createMockSetters = (): HardwareWalletStateSetters => ({
  setConnectionState: jest.fn(),
  setDeviceId: jest.fn(),
  setTargetWalletType: jest.fn(),
  setPendingOperationWalletType: jest.fn(),
});

const createDefaultOptions = (overrides = {}) => ({
  refs: createMockRefs(),
  setters: createMockSetters(),
  walletType: HardwareWalletType.Ledger as HardwareWalletType | null,
  deviceId: null as string | null,
  handleError: jest.fn(),
  updateConnectionState: jest.fn(),
  createAdapterWithCallbacks: jest.fn(),
  initializeAdapter: jest.fn(),
  checkTransportEnabledOrShowError: jest.fn().mockResolvedValue(false),
  flowActiveRef: { current: false },
  ...overrides,
});

const flushPromises = async () => {
  await act(async () => {
    await flushAllPromises();
  });
};

interface CapturePendingReadinessOptions {
  /**
   * When true (default), awaits one microtask inside `act` after starting
   * readiness (matches the majority of tests here).
   */
  flushMicrotaskInAct?: boolean;
}

/**
 * Runs `start` inside `act`. Returns the readiness promise without `let` +
 * definite assignment workarounds: TypeScript cannot prove a `let` is assigned
 * inside an `async` callback passed to `act`.
 */
async function capturePendingReadiness(
  start: () => Promise<boolean>,
  { flushMicrotaskInAct = true }: CapturePendingReadinessOptions = {},
): Promise<{ readyPromise: Promise<boolean> }> {
  let pending: Promise<boolean> | undefined;
  await act(async () => {
    pending = start();
    if (flushMicrotaskInAct) {
      await Promise.resolve();
    }
  });
  if (pending === undefined) {
    throw new Error('Expected ensureDeviceReady to return a promise');
  }
  return { readyPromise: pending };
}

describe('useDeviceConnectionFlow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('ensureDeviceReady', () => {
    it('throws when no wallet type is available', async () => {
      const options = createDefaultOptions({ walletType: null });
      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const rejection = await act(() =>
        result.current.ensureDeviceReady().catch((error: unknown) => error),
      );

      expect(rejection).toBeInstanceOf(HardwareWalletError);
      expect(rejection).toMatchObject({
        code: ErrorCode.Unknown,
        message: 'ensureDeviceReady called without a wallet type',
      });
    });

    it('uses targetWalletTypeRef when walletType is null', async () => {
      const refs = createMockRefs();
      refs.targetWalletTypeRef.current = HardwareWalletType.Ledger;
      const mockAdapter = createMockAdapter();
      const createAdapterWithCallbacks = jest.fn().mockReturnValue(mockAdapter);
      const options = createDefaultOptions({
        refs,
        walletType: null,
        deviceId: 'device-123',
        createAdapterWithCallbacks,
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(() =>
        result.current.ensureDeviceReady('device-123'),
      );

      expect(createAdapterWithCallbacks).toHaveBeenCalledWith(
        HardwareWalletType.Ledger,
      );

      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
    });

    it('uses pendingOperationWalletTypeRef before the render catches up', async () => {
      const refs = createMockRefs();
      refs.pendingOperationWalletTypeRef.current = HardwareWalletType.Qr;
      const mockAdapter = createMockAdapter({
        walletType: HardwareWalletType.Qr,
        requiresDeviceDiscovery: false,
      });
      const createAdapterWithCallbacks = jest.fn().mockReturnValue(mockAdapter);
      const options = createDefaultOptions({
        refs,
        walletType: HardwareWalletType.Ledger,
        createAdapterWithCallbacks,
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      await expect(result.current.ensureDeviceReady()).resolves.toBe(true);

      expect(createAdapterWithCallbacks).toHaveBeenCalledWith(
        HardwareWalletType.Qr,
      );
      expect(mockAdapter.ensureDeviceReady).toHaveBeenCalledWith(
        'default',
        undefined,
      );
    });

    it('calls onFlowStart callback', async () => {
      const mockAdapter = createMockAdapter();
      const onFlowStart = jest.fn();
      const options = createDefaultOptions({
        onFlowStart,
        createAdapterWithCallbacks: jest.fn().mockReturnValue(mockAdapter),
        checkTransportEnabledOrShowError: jest.fn().mockResolvedValue(true),
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(() =>
        result.current.ensureDeviceReady('device-123'),
      );

      expect(onFlowStart).toHaveBeenCalled();

      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
    });

    it('cancels previous pending readiness check when a new flow starts', async () => {
      const mockAdapter = createMockAdapter();
      const options = createDefaultOptions({
        createAdapterWithCallbacks: jest.fn().mockReturnValue(mockAdapter),
        checkTransportEnabledOrShowError: jest.fn().mockResolvedValue(true),
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      // Start first flow
      const { readyPromise: firstPromise } = await capturePendingReadiness(() =>
        result.current.ensureDeviceReady(),
      );

      // Start second flow (cancels first)
      const { readyPromise: secondPromise } = await capturePendingReadiness(
        () => result.current.ensureDeviceReady(),
      );

      await expect(firstPromise).resolves.toBe(false);

      await act(async () => {
        result.current.closeFlow();
        await expect(secondPromise).resolves.toBe(false);
      });
    });

    it('sets deviceId to null when no targetDeviceId provided', async () => {
      const mockAdapter = createMockAdapter();
      const options = createDefaultOptions({
        createAdapterWithCallbacks: jest.fn().mockReturnValue(mockAdapter),
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(() =>
        result.current.ensureDeviceReady(),
      );

      expect(options.setters.setDeviceId).toHaveBeenCalledWith(null);

      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
    });

    it('reuses existing adapter when wallet type matches', async () => {
      const mockAdapter = createMockAdapter();
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const createAdapterWithCallbacks = jest.fn();
      const options = createDefaultOptions({
        refs,
        createAdapterWithCallbacks,
        checkTransportEnabledOrShowError: jest.fn().mockResolvedValue(true),
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(() =>
        result.current.ensureDeviceReady(),
      );

      expect(createAdapterWithCallbacks).not.toHaveBeenCalled();

      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
    });

    it('creates new adapter and disconnects old when wallet type differs', async () => {
      const oldAdapter = createMockAdapter({
        walletType: HardwareWalletType.Ledger,
      });
      const refs = createMockRefs();
      refs.adapterRef.current = oldAdapter;
      const newAdapter = createMockAdapter({
        walletType: HardwareWalletType.Qr,
      });
      const createAdapterWithCallbacks = jest.fn().mockReturnValue(newAdapter);
      const options = createDefaultOptions({
        refs,
        walletType: HardwareWalletType.Qr,
        createAdapterWithCallbacks,
        checkTransportEnabledOrShowError: jest.fn().mockResolvedValue(true),
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(() =>
        result.current.ensureDeviceReady(),
      );

      expect(oldAdapter.disconnect).toHaveBeenCalled();
      expect(createAdapterWithCallbacks).toHaveBeenCalledWith(
        HardwareWalletType.Qr,
      );

      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
    });

    it('calls resetFlowState on adapter', async () => {
      const mockAdapter = createMockAdapter();
      const options = createDefaultOptions({
        createAdapterWithCallbacks: jest.fn().mockReturnValue(mockAdapter),
        checkTransportEnabledOrShowError: jest.fn().mockResolvedValue(true),
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(() =>
        result.current.ensureDeviceReady(),
      );

      expect(mockAdapter.resetFlowState).toHaveBeenCalled();

      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
    });

    it('returns blocking promise when transport is unavailable', async () => {
      const mockAdapter = createMockAdapter();
      const options = createDefaultOptions({
        createAdapterWithCallbacks: jest.fn().mockReturnValue(mockAdapter),
        checkTransportEnabledOrShowError: jest.fn().mockResolvedValue(true),
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(() =>
        result.current.ensureDeviceReady(),
      );

      // closeFlow resolves the pending promise with false
      await act(async () => {
        result.current.closeFlow();
        const resolved = await readyPromise;
        expect(resolved).toBe(false);
      });
    });

    it('enters scanning mode when no device ID and discovery required', async () => {
      const mockAdapter = createMockAdapter({
        requiresDeviceDiscovery: true,
        ensureDeviceReady: jest.fn().mockResolvedValue(false),
      });
      const options = createDefaultOptions({
        createAdapterWithCallbacks: jest.fn().mockReturnValue(mockAdapter),
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(() =>
        result.current.ensureDeviceReady(),
      );

      expect(options.updateConnectionState).toHaveBeenCalledWith({
        status: ConnectionStatus.Scanning,
      });

      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
    });

    it('enters connecting mode when device ID provided', async () => {
      const mockAdapter = createMockAdapter({
        isConnected: jest.fn().mockReturnValue(false),
        getConnectedDeviceId: jest.fn().mockReturnValue(null),
        ensureDeviceReady: jest.fn().mockResolvedValue(false),
      });
      const options = createDefaultOptions({
        createAdapterWithCallbacks: jest.fn().mockReturnValue(mockAdapter),
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(() =>
        result.current.ensureDeviceReady('device-123'),
      );

      await flushPromises();

      expect(options.updateConnectionState).toHaveBeenCalledWith({
        status: ConnectionStatus.Connecting,
      });

      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
    });

    it('handles QR flow without device discovery', async () => {
      const mockAdapter = createMockAdapter({
        walletType: HardwareWalletType.Qr,
        requiresDeviceDiscovery: false,
        ensureDeviceReady: jest.fn().mockResolvedValue(true),
      });
      const options = createDefaultOptions({
        walletType: HardwareWalletType.Qr,
        createAdapterWithCallbacks: jest.fn().mockReturnValue(mockAdapter),
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(
        () => result.current.ensureDeviceReady(),
        { flushMicrotaskInAct: false },
      );

      expect(options.updateConnectionState).toHaveBeenCalledWith({
        status: ConnectionStatus.Connecting,
      });

      // QR path resolves the pending promise directly on success
      const resolved = await readyPromise;
      expect(resolved).toBe(true);
    });

    it('handles error in QR no-discovery path', async () => {
      const mockAdapter = createMockAdapter({
        walletType: HardwareWalletType.Qr,
        requiresDeviceDiscovery: false,
        ensureDeviceReady: jest.fn().mockRejectedValue(new Error('QR error')),
      });
      const options = createDefaultOptions({
        walletType: HardwareWalletType.Qr,
        createAdapterWithCallbacks: jest.fn().mockReturnValue(mockAdapter),
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(
        () => result.current.ensureDeviceReady(),
        { flushMicrotaskInAct: false },
      );

      await flushPromises();

      expect(options.handleError).toHaveBeenCalledWith(expect.any(Error));

      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
    });

    it('surfaces live-session readiness errors without starting a new connect', async () => {
      const mockAdapter = createMockAdapter({
        ensureDeviceReady: jest
          .fn()
          .mockRejectedValue(new Error('ready check failed')),
      });
      const options = createDefaultOptions({
        createAdapterWithCallbacks: jest.fn().mockReturnValue(mockAdapter),
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(
        () => result.current.ensureDeviceReady('device-123'),
        { flushMicrotaskInAct: false },
      );

      await flushPromises();

      expect(options.handleError).toHaveBeenCalledTimes(1);
      expect(options.handleError).toHaveBeenCalledWith(expect.any(Error));
      expect(mockAdapter.ensureDeviceReady).toHaveBeenCalledTimes(1);
      expect(options.updateConnectionState).not.toHaveBeenCalledWith({
        status: ConnectionStatus.Connecting,
      });

      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
    });

    it('does not pre-check transport when entering scan mode without deviceId', async () => {
      const mockAdapter = {
        walletType: HardwareWalletType.Ledger,
        requiresDeviceDiscovery: true,
        resetFlowState: jest.fn(),
        isTransportAvailable: jest.fn().mockResolvedValue(true),
        startDeviceDiscovery: jest.fn(),
        stopDeviceDiscovery: jest.fn(),
        connect: jest.fn().mockResolvedValue(undefined),
        disconnect: jest.fn(),
        getConnectedDeviceId: jest.fn().mockReturnValue(null),
      };
      const checkTransportEnabledOrShowError = jest.fn();
      const options = createDefaultOptions({
        createAdapterWithCallbacks: jest.fn().mockReturnValue(mockAdapter),
        checkTransportEnabledOrShowError,
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(
        () => result.current.ensureDeviceReady(),
        { flushMicrotaskInAct: false },
      );

      expect(checkTransportEnabledOrShowError).not.toHaveBeenCalled();
      expect(options.updateConnectionState).toHaveBeenCalledWith({
        status: ConnectionStatus.Scanning,
      });

      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
    });
  });

  describe('tryEnsureReady via ensureDeviceReady', () => {
    it('updates connection state to Ready for non-QR device', async () => {
      const mockAdapter = createMockAdapter({
        walletType: HardwareWalletType.Ledger,
        ensureDeviceReady: jest.fn().mockResolvedValue(true),
      });
      const options = createDefaultOptions({
        createAdapterWithCallbacks: jest.fn().mockReturnValue(mockAdapter),
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(
        () => result.current.ensureDeviceReady('device-123'),
        { flushMicrotaskInAct: false },
      );

      await flushPromises();

      expect(options.updateConnectionState).toHaveBeenCalledWith({
        status: ConnectionStatus.Ready,
        deviceId: 'device-123',
      });
      expect(mockAdapter.markFlowComplete).toHaveBeenCalled();

      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
    });

    it('sets Ready on already-connected fast path (not Connected)', async () => {
      const mockAdapter = createMockAdapter({
        walletType: HardwareWalletType.Ledger,
        isConnected: jest.fn().mockReturnValue(true),
        getConnectedDeviceId: jest.fn().mockReturnValue('device-123'),
        ensureDeviceReady: jest.fn().mockResolvedValue(true),
      });
      const options = createDefaultOptions({
        createAdapterWithCallbacks: jest.fn().mockReturnValue(mockAdapter),
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      await act(async () => {
        await expect(
          result.current.ensureDeviceReady('device-123', {
            requireBlindSigning: true,
          }),
        ).resolves.toBe(true);
      });

      expect(options.updateConnectionState).toHaveBeenCalledWith({
        status: ConnectionStatus.Ready,
        deviceId: 'device-123',
      });
      expect(mockAdapter.markFlowComplete).toHaveBeenCalled();
      // Readiness options must reach the adapter on this path too.
      expect(mockAdapter.ensureDeviceReady).toHaveBeenCalledWith('device-123', {
        requireBlindSigning: true,
      });
      // Must not fall through to the scanning/connecting blocking UI.
      expect(options.updateConnectionState).not.toHaveBeenCalledWith(
        expect.objectContaining({ status: ConnectionStatus.Scanning }),
      );
      expect(options.updateConnectionState).not.toHaveBeenCalledWith(
        expect.objectContaining({ status: ConnectionStatus.Connecting }),
      );
      expect(options.flowActiveRef.current).toBe(false);
    });

    it('sets Ready after background reconnect succeeds', async () => {
      const mockAdapter = createMockAdapter({
        walletType: HardwareWalletType.Ledger,
        isConnected: jest.fn().mockReturnValue(false),
        getConnectedDeviceId: jest.fn().mockReturnValue(null),
        backgroundReconnect: jest.fn().mockResolvedValue(true),
        ensureDeviceReady: jest.fn().mockResolvedValue(true),
      });
      const options = createDefaultOptions({
        createAdapterWithCallbacks: jest.fn().mockReturnValue(mockAdapter),
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      await act(async () => {
        await expect(
          result.current.ensureDeviceReady('device-123', {
            requireBlindSigning: true,
          }),
        ).resolves.toBe(true);
      });

      expect(mockAdapter.backgroundReconnect).toHaveBeenCalledWith(
        'device-123',
      );
      expect(options.updateConnectionState).toHaveBeenCalledWith({
        status: ConnectionStatus.Ready,
        deviceId: 'device-123',
      });
      expect(mockAdapter.markFlowComplete).toHaveBeenCalled();
      expect(options.flowActiveRef.current).toBe(false);
      // Options are re-forwarded on the post-reconnect re-check.
      expect(mockAdapter.ensureDeviceReady).toHaveBeenCalledWith('device-123', {
        requireBlindSigning: true,
      });
    });

    it('waits on the live session when already-connected readiness returns false', async () => {
      const options = createDefaultOptions({
        checkTransportEnabledOrShowError: jest.fn().mockResolvedValue(false),
      });
      const awaitingAppState = {
        status: ConnectionStatus.AwaitingApp,
        deviceId: 'device-123',
        appName: 'Ethereum',
      };
      const mockAdapter = createMockAdapter({
        walletType: HardwareWalletType.Ledger,
        isConnected: jest.fn().mockReturnValue(true),
        getConnectedDeviceId: jest.fn().mockReturnValue('device-123'),
        ensureDeviceReady: jest.fn().mockImplementation(async () => {
          options.updateConnectionState(awaitingAppState);
          return false;
        }),
      });
      options.createAdapterWithCallbacks = jest
        .fn()
        .mockReturnValue(mockAdapter);

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(
        () => result.current.ensureDeviceReady('device-123'),
        { flushMicrotaskInAct: false },
      );

      await flushPromises();

      expect(options.handleError).not.toHaveBeenCalled();
      expect(mockAdapter.ensureDeviceReady).toHaveBeenCalledTimes(1);
      expect(options.updateConnectionState).toHaveBeenCalledWith(
        awaitingAppState,
      );
      expect(options.updateConnectionState).not.toHaveBeenCalledWith({
        status: ConnectionStatus.Connecting,
      });
      expect(options.flowActiveRef.current).toBe(true);

      await act(async () => {
        result.current.closeFlow();
        await expect(readyPromise).resolves.toBe(false);
      });
    });

    it('waits on the live session when background reconnect readiness returns false', async () => {
      const options = createDefaultOptions({
        checkTransportEnabledOrShowError: jest.fn().mockResolvedValue(false),
      });
      const awaitingAppState = {
        status: ConnectionStatus.AwaitingApp,
        deviceId: 'device-123',
        appName: 'Ethereum',
      };
      const mockAdapter = createMockAdapter({
        walletType: HardwareWalletType.Ledger,
        isConnected: jest.fn().mockReturnValue(false),
        getConnectedDeviceId: jest.fn().mockReturnValue(null),
        backgroundReconnect: jest.fn().mockResolvedValue(true),
        ensureDeviceReady: jest.fn().mockImplementation(async () => {
          options.updateConnectionState(awaitingAppState);
          return false;
        }),
      });
      options.createAdapterWithCallbacks = jest
        .fn()
        .mockReturnValue(mockAdapter);

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(
        () => result.current.ensureDeviceReady('device-123'),
        { flushMicrotaskInAct: false },
      );

      await flushPromises();

      expect(mockAdapter.ensureDeviceReady).toHaveBeenCalledTimes(1);
      expect(options.updateConnectionState).not.toHaveBeenCalledWith({
        status: ConnectionStatus.Connecting,
      });
      expect(options.flowActiveRef.current).toBe(true);

      await act(async () => {
        result.current.closeFlow();
        await expect(readyPromise).resolves.toBe(false);
      });
    });

    it('surfaces blind-signing failure when already connected and resolves false', async () => {
      const mockAdapter = createMockAdapter({
        isConnected: jest.fn().mockReturnValue(true),
        // Rejects on both the fast-path call and the fall-through re-check.
        ensureDeviceReady: jest
          .fn()
          .mockRejectedValue(new Error('Blind signing is not enabled')),
      });
      const options = createDefaultOptions({
        createAdapterWithCallbacks: jest.fn().mockReturnValue(mockAdapter),
      });
      const { result } = renderHook(() => useDeviceConnectionFlow(options));
      const { readyPromise } = await capturePendingReadiness(async () =>
        result.current.ensureDeviceReady('device-123', {
          requireBlindSigning: true,
        }),
      );
      await flushPromises();
      // The rejection must reach handleError (via the guided re-check) instead
      // of being silently swallowed.
      expect(options.handleError).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Blind signing is not enabled' }),
      );
      await act(async () => {
        result.current.closeFlow();
        await expect(readyPromise).resolves.toBe(false);
      });
    });

    it('resolves pending for QR device when ready', async () => {
      const mockAdapter = createMockAdapter({
        walletType: HardwareWalletType.Qr,
        requiresDeviceDiscovery: false,
        ensureDeviceReady: jest.fn().mockResolvedValue(true),
      });
      const options = createDefaultOptions({
        walletType: HardwareWalletType.Qr,
        createAdapterWithCallbacks: jest.fn().mockReturnValue(mockAdapter),
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(
        () => result.current.ensureDeviceReady(),
        { flushMicrotaskInAct: false },
      );

      const resolved = await readyPromise;
      expect(resolved).toBe(true);
      expect(mockAdapter.markFlowComplete).toHaveBeenCalled();
    });

    it('does not update state to Ready when device is not ready', async () => {
      const mockAdapter = createMockAdapter({
        ensureDeviceReady: jest.fn().mockResolvedValue(false),
      });
      const options = createDefaultOptions({
        createAdapterWithCallbacks: jest.fn().mockReturnValue(mockAdapter),
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(
        () => result.current.ensureDeviceReady('device-123'),
        { flushMicrotaskInAct: false },
      );

      await flushPromises();

      const calls = (options.updateConnectionState as jest.Mock).mock.calls;
      const readyCalls = calls.filter(
        (c: [Record<string, unknown>]) =>
          c[0]?.status === ConnectionStatus.Ready,
      );
      expect(readyCalls).toHaveLength(0);

      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
    });
  });

  describe('connect', () => {
    it('returns early when already connecting', async () => {
      const refs = createMockRefs();
      refs.isConnectingRef.current = true;
      const options = createDefaultOptions({ refs });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      await act(async () => {
        await result.current.connect('device-123');
      });

      expect(options.updateConnectionState).not.toHaveBeenCalled();
    });

    it('throws when no adapter available', async () => {
      const refs = createMockRefs();
      const options = createDefaultOptions({
        refs,
        createAdapterWithCallbacks: jest
          .fn()
          .mockReturnValue(createMockAdapter()),
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      // Arm the flow first — connect is only invoked from the bottom sheet
      // while a connection flow is active.
      const { readyPromise } = await capturePendingReadiness(() =>
        result.current.ensureDeviceReady(),
      );
      expect(options.flowActiveRef.current).toBe(true);
      // The mocked initializeAdapter never assigns the adapter, so connect
      // runs with no adapter available.
      expect(refs.adapterRef.current).toBeNull();

      await act(async () => {
        await result.current.connect('device-123');
      });

      expect(options.handleError).toHaveBeenCalledWith(
        expect.objectContaining({
          code: ErrorCode.DeviceNotReady,
          message: 'No adapter available',
        }),
      );

      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
    });

    it('connects and runs readiness check', async () => {
      // Report "not ready" so the pending promise stays unresolved; otherwise
      // connect() treats the already-resolved flow as cancelled and bails early.
      const mockAdapter = createMockAdapter({
        ensureDeviceReady: jest.fn().mockResolvedValue(false),
      });
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({ refs });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      // Set up a pending resolve via ensureDeviceReady so connect continues
      const { readyPromise } = await capturePendingReadiness(() =>
        result.current.ensureDeviceReady('device-123'),
      );

      await act(async () => {
        await result.current.connect('device-123');
      });

      expect(mockAdapter.connect).toHaveBeenCalledWith('device-123');
      expect(options.setters.setDeviceId).toHaveBeenCalledWith('device-123');

      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
    });

    it('forwards active readiness options after device selection', async () => {
      const ensureDeviceReadyOptions = { requireBlindSigning: true };
      const mockAdapter = createMockAdapter();
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({ refs });
      const { result } = renderHook(() => useDeviceConnectionFlow(options));
      const { readyPromise } = await capturePendingReadiness(() =>
        result.current.ensureDeviceReady(null, ensureDeviceReadyOptions),
      );
      await act(async () => {
        await result.current.connect('device-123');
      });
      expect(mockAdapter.ensureDeviceReady).toHaveBeenCalledWith(
        'device-123',
        ensureDeviceReadyOptions,
      );
      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
    });

    it('returns early when flow cancelled after connect', async () => {
      const mockAdapter = createMockAdapter();
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({ refs });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      // Close flow first so pendingReadyResolveRef is null
      act(() => {
        result.current.closeFlow();
      });

      await act(async () => {
        await result.current.connect('device-123');
      });

      expect(options.setters.setDeviceId).not.toHaveBeenCalled();
    });

    it('handles connect error and resets isConnecting', async () => {
      const mockAdapter = createMockAdapter({
        isConnected: jest.fn().mockReturnValue(false),
        getConnectedDeviceId: jest.fn().mockReturnValue(null),
        ensureDeviceReady: jest.fn().mockResolvedValue(false),
        connect: jest.fn().mockRejectedValue(new Error('connect failed')),
      });
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({ refs });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(() =>
        result.current.ensureDeviceReady('device-123'),
      );

      await act(async () => {
        await result.current.connect('device-123');
      });

      expect(options.handleError).toHaveBeenCalledWith(expect.any(Error));
      expect(refs.isConnectingRef.current).toBe(false);

      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
    });

    it('handles readiness check error after connect', async () => {
      const mockAdapter = createMockAdapter({
        ensureDeviceReady: jest
          .fn()
          .mockRejectedValue(new Error('readiness failed')),
      });
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({ refs });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(() =>
        result.current.ensureDeviceReady('device-123'),
      );

      await act(async () => {
        await result.current.connect('device-123');
      });

      expect(options.handleError).toHaveBeenCalledWith(expect.any(Error));

      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
    });
  });

  describe('connect multi-Ledger gate', () => {
    /**
     * Ledger adapter that keeps the flow pending so `connect` runs a full
     * pass instead of bailing out on an already-resolved readiness flow.
     */
    const createBlockingLedgerAdapter = (overrides = {}) =>
      createMockAdapter({
        walletType: HardwareWalletType.Ledger,
        isConnected: jest.fn().mockReturnValue(false),
        getConnectedDeviceId: jest.fn().mockReturnValue(null),
        backgroundReconnect: jest.fn().mockResolvedValue(false),
        ensureDeviceReady: jest.fn().mockResolvedValue(false),
        ...overrides,
      });

    it('blocks a different Ledger device and surfaces DeviceMultipleConnected', async () => {
      mockGetBoundLedgerDeviceId.mockResolvedValue('other-device');
      const mockAdapter = createBlockingLedgerAdapter();
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({ refs });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(async () =>
        result.current.ensureDeviceReady('device-123'),
      );
      expect(options.flowActiveRef.current).toBe(true);

      await act(async () => {
        await result.current.connect('device-123');
      });

      expect(mockAdapter.connect).not.toHaveBeenCalled();
      expect(options.setters.setDeviceId).not.toHaveBeenCalled();
      expect(options.handleError).toHaveBeenCalledTimes(1);

      const surfacedError = options.handleError.mock.calls[0][0];
      expect(surfacedError).toBeInstanceOf(HardwareWalletError);
      expect(surfacedError).toMatchObject({
        code: ErrorCode.DeviceMultipleConnected,
        message:
          'A different Ledger is already bound; multi-device is not supported',
      });
      expect(refs.isConnectingRef.current).toBe(false);

      await act(async () => {
        result.current.closeFlow();
        await expect(readyPromise).resolves.toBe(false);
      });
    });

    it('does not connect when the flow closes during the device id lookup', async () => {
      let resolveLookup: (deviceId: string) => void = () => undefined;
      mockGetBoundLedgerDeviceId.mockReturnValue(
        new Promise<string>((resolve) => {
          resolveLookup = resolve;
        }),
      );
      const mockAdapter = createBlockingLedgerAdapter();
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({ refs });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(async () =>
        result.current.ensureDeviceReady('device-123'),
      );

      let connectPromise: Promise<void> = Promise.resolve();
      act(() => {
        connectPromise = result.current.connect('device-123');
      });
      await act(async () => {
        result.current.closeFlow();
        await expect(readyPromise).resolves.toBe(false);
      });
      await act(async () => {
        resolveLookup('');
        await connectPromise;
      });

      expect(mockAdapter.connect).not.toHaveBeenCalled();
      expect(refs.isConnectingRef.current).toBe(false);
    });

    it('does not connect for a closed flow when a new flow starts during the lookup', async () => {
      let resolveLookup: (deviceId: string) => void = () => undefined;
      mockGetBoundLedgerDeviceId.mockReturnValue(
        new Promise<string>((resolve) => {
          resolveLookup = resolve;
        }),
      );
      const mockAdapter = createBlockingLedgerAdapter();
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({ refs });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(async () =>
        result.current.ensureDeviceReady('device-123'),
      );

      let connectPromise: Promise<void> = Promise.resolve();
      act(() => {
        connectPromise = result.current.connect('device-123');
      });
      await act(async () => {
        result.current.closeFlow();
        await expect(readyPromise).resolves.toBe(false);
      });
      const { readyPromise: nextReadyPromise } = await capturePendingReadiness(
        async () => result.current.ensureDeviceReady('device-123'),
      );
      await act(async () => {
        resolveLookup('');
        await connectPromise;
      });

      expect(mockAdapter.connect).not.toHaveBeenCalled();

      await act(async () => {
        result.current.closeFlow();
        await expect(nextReadyPromise).resolves.toBe(false);
      });
    });

    it('connects when the bound device id matches the target', async () => {
      mockGetBoundLedgerDeviceId.mockResolvedValue('device-123');
      const mockAdapter = createBlockingLedgerAdapter();
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({ refs });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(async () =>
        result.current.ensureDeviceReady('device-123'),
      );

      await act(async () => {
        await result.current.connect('device-123');
      });

      expect(mockAdapter.connect).toHaveBeenCalledWith('device-123');
      expect(options.setters.setDeviceId).toHaveBeenCalledWith('device-123');
      expect(options.handleError).not.toHaveBeenCalled();

      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
    });

    it.each(['', undefined])(
      'connects when no device is bound (%p)',
      async (boundDeviceId) => {
        mockGetBoundLedgerDeviceId.mockResolvedValue(boundDeviceId);
        const mockAdapter = createBlockingLedgerAdapter();
        const refs = createMockRefs();
        refs.adapterRef.current = mockAdapter;
        const options = createDefaultOptions({ refs });

        const { result } = renderHook(() => useDeviceConnectionFlow(options));

        const { readyPromise } = await capturePendingReadiness(async () =>
          result.current.ensureDeviceReady('device-123'),
        );

        await act(async () => {
          await result.current.connect('device-123');
        });

        expect(mockAdapter.connect).toHaveBeenCalledWith('device-123');
        expect(options.handleError).not.toHaveBeenCalled();

        await act(async () => {
          result.current.closeFlow();
          await readyPromise;
        });
      },
    );

    it('skips the gate for non-Ledger adapters', async () => {
      mockGetBoundLedgerDeviceId.mockResolvedValue('other-device');
      const mockAdapter = createBlockingLedgerAdapter({
        walletType: HardwareWalletType.Qr,
        requiresDeviceDiscovery: false,
      });
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({
        refs,
        walletType: HardwareWalletType.Qr,
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(async () =>
        result.current.ensureDeviceReady('device-123'),
      );

      await act(async () => {
        await result.current.connect('device-123');
      });

      expect(mockGetBoundLedgerDeviceId).not.toHaveBeenCalled();
      expect(mockAdapter.connect).toHaveBeenCalledWith('device-123');
      expect(options.handleError).not.toHaveBeenCalled();

      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
    });

    it('fails open when the device id lookup rejects', async () => {
      mockGetBoundLedgerDeviceId.mockRejectedValue(new Error('keyring busy'));
      const mockAdapter = createBlockingLedgerAdapter();
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({ refs });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(async () =>
        result.current.ensureDeviceReady('device-123'),
      );

      await act(async () => {
        await result.current.connect('device-123');
      });

      expect(mockAdapter.connect).toHaveBeenCalledWith('device-123');
      expect(options.handleError).not.toHaveBeenCalled();

      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
    });

    it('fails open when the device id lookup times out', async () => {
      jest.useFakeTimers();
      try {
        mockGetBoundLedgerDeviceId.mockReturnValue(
          new Promise<string>(() => undefined),
        );

        const mockAdapter = createBlockingLedgerAdapter();
        const refs = createMockRefs();
        refs.adapterRef.current = mockAdapter;
        const options = createDefaultOptions({ refs });

        const { result } = renderHook(() => useDeviceConnectionFlow(options));

        let readyPromise: Promise<boolean> | undefined;
        await act(async () => {
          readyPromise = result.current.ensureDeviceReady('device-123');
          await jest.advanceTimersByTimeAsync(0);
        });

        await act(async () => {
          const connectPromise = result.current.connect('device-123');
          await jest.advanceTimersByTimeAsync(5000);
          await connectPromise;
        });

        expect(mockAdapter.connect).toHaveBeenCalledWith('device-123');
        expect(options.handleError).not.toHaveBeenCalled();

        await act(async () => {
          result.current.closeFlow();
          await readyPromise;
        });
      } finally {
        jest.useRealTimers();
      }
    });

    it('forgets the device the keyring rejected after the pre-check fails open', async () => {
      mockGetBoundLedgerDeviceId.mockRejectedValueOnce(
        new Error('keyring busy'),
      );
      const rebindError = createHardwareWalletError(
        ErrorCode.DeviceMultipleConnected,
        HardwareWalletType.Ledger,
        'A different Ledger is already bound; multi-device is not supported',
      );
      const mockAdapter = createBlockingLedgerAdapter({
        ensureDeviceReady: jest.fn().mockRejectedValue(rebindError),
      });
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({ refs });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(async () =>
        result.current.ensureDeviceReady(),
      );

      await act(async () => {
        await result.current.connect('device-123');
      });

      expect(mockAdapter.connect).toHaveBeenCalledWith('device-123');
      expect(options.setters.setDeviceId).toHaveBeenLastCalledWith(null);
      expect(options.handleError).toHaveBeenCalledWith(rebindError);

      // Retry re-scans instead of re-targeting the rejected device.
      await act(async () => {
        await result.current.retryEnsureDeviceReady();
      });
      expect(mockAdapter.ensureDeviceReady).toHaveBeenCalledTimes(1);
      expect(options.updateConnectionState).toHaveBeenLastCalledWith({
        status: ConnectionStatus.Scanning,
      });

      await act(async () => {
        result.current.closeFlow();
        await expect(readyPromise).resolves.toBe(false);
      });
    });

    it('keeps the device id when readiness fails for another reason', async () => {
      mockGetBoundLedgerDeviceId.mockRejectedValueOnce(
        new Error('keyring busy'),
      );
      const mockAdapter = createBlockingLedgerAdapter({
        ensureDeviceReady: jest.fn().mockRejectedValue(new Error('Locked')),
      });
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({ refs });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(async () =>
        result.current.ensureDeviceReady(),
      );

      await act(async () => {
        await result.current.connect('device-123');
      });

      expect(options.setters.setDeviceId).toHaveBeenLastCalledWith(
        'device-123',
      );

      // Retry still targets the same device.
      await act(async () => {
        await result.current.retryEnsureDeviceReady();
      });
      expect(mockAdapter.ensureDeviceReady).toHaveBeenLastCalledWith(
        'device-123',
        undefined,
      );

      await act(async () => {
        result.current.closeFlow();
        await expect(readyPromise).resolves.toBe(false);
      });
    });

    it('forgets the device even when the flow closed mid-check', async () => {
      mockGetBoundLedgerDeviceId.mockResolvedValueOnce(undefined);
      let rejectReadiness: ((error: unknown) => void) | undefined;
      const readiness = new Promise<never>((_, reject) => {
        rejectReadiness = reject;
      });
      const mockAdapter = createBlockingLedgerAdapter({
        ensureDeviceReady: jest.fn().mockReturnValue(readiness),
      });
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({ refs });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(async () =>
        result.current.ensureDeviceReady(),
      );

      let connecting: Promise<void> = Promise.resolve();
      act(() => {
        connecting = result.current.connect('device-123');
      });
      await flushPromises();

      act(() => {
        result.current.closeFlow();
      });
      await act(async () => {
        rejectReadiness?.(
          createHardwareWalletError(
            ErrorCode.DeviceMultipleConnected,
            HardwareWalletType.Ledger,
            'A different Ledger is already bound; multi-device is not supported',
          ),
        );
        await connecting;
      });

      expect(options.setters.setDeviceId).toHaveBeenLastCalledWith(null);
      expect(options.handleError).not.toHaveBeenCalled();
      await expect(readyPromise).resolves.toBe(false);
    });

    it('forgets the device when a targeted readiness check is rejected', async () => {
      const rebindError = createHardwareWalletError(
        ErrorCode.DeviceMultipleConnected,
        HardwareWalletType.Ledger,
        'A different Ledger is already bound; multi-device is not supported',
      );
      const mockAdapter = createBlockingLedgerAdapter({
        ensureDeviceReady: jest.fn().mockRejectedValue(rebindError),
      });
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({ refs });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(async () =>
        result.current.ensureDeviceReady('device-123'),
      );
      await flushPromises();

      expect(options.handleError).toHaveBeenCalledWith(rebindError);
      expect(options.setters.setDeviceId).toHaveBeenLastCalledWith(null);

      await act(async () => {
        await result.current.retryEnsureDeviceReady();
      });
      expect(mockAdapter.ensureDeviceReady).toHaveBeenCalledTimes(1);
      expect(options.updateConnectionState).toHaveBeenLastCalledWith({
        status: ConnectionStatus.Scanning,
      });

      await act(async () => {
        result.current.closeFlow();
        await expect(readyPromise).resolves.toBe(false);
      });
    });
  });

  describe('retryEnsureDeviceReady', () => {
    it('forgets the device when the retry itself is rejected', async () => {
      const rebindError = createHardwareWalletError(
        ErrorCode.DeviceMultipleConnected,
        HardwareWalletType.Ledger,
        'A different Ledger is already bound; multi-device is not supported',
      );
      const mockAdapter = createMockAdapter({
        ensureDeviceReady: jest.fn().mockRejectedValue(rebindError),
      });
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({ refs, deviceId: 'device-123' });
      // Retry is pressed from the error sheet, so the flow is active.
      options.flowActiveRef.current = true;

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      await act(async () => {
        await result.current.retryEnsureDeviceReady();
      });

      expect(options.handleError).toHaveBeenCalledWith(rebindError);
      expect(options.setters.setDeviceId).toHaveBeenLastCalledWith(null);

      // The next retry re-scans instead of re-targeting the rejected device.
      await act(async () => {
        await result.current.retryEnsureDeviceReady();
      });
      expect(mockAdapter.ensureDeviceReady).toHaveBeenCalledTimes(1);
      expect(options.updateConnectionState).toHaveBeenLastCalledWith({
        status: ConnectionStatus.Scanning,
      });
    });
    it('resets flow state when adapter exists', async () => {
      const mockAdapter = createMockAdapter();
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({ refs, deviceId: 'device-123' });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      await act(async () => {
        await result.current.retryEnsureDeviceReady();
      });

      expect(mockAdapter.resetFlowState).toHaveBeenCalled();
    });

    it('returns early when permissions denied', async () => {
      const mockAdapter = createMockAdapter({
        ensurePermissions: jest.fn().mockResolvedValue(false),
      });
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({ refs, deviceId: 'device-123' });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      await act(async () => {
        await result.current.retryEnsureDeviceReady();
      });

      const calls = (options.updateConnectionState as jest.Mock).mock.calls;
      const connectingCalls = calls.filter(
        (c: [Record<string, unknown>]) =>
          c[0]?.status === ConnectionStatus.Connecting,
      );
      expect(connectingCalls).toHaveLength(0);
    });

    it('returns early when transport unavailable', async () => {
      const mockAdapter = createMockAdapter();
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({
        refs,
        deviceId: 'device-123',
        checkTransportEnabledOrShowError: jest.fn().mockResolvedValue(true),
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      await act(async () => {
        await result.current.retryEnsureDeviceReady();
      });

      const calls = (options.updateConnectionState as jest.Mock).mock.calls;
      const connectingCalls = calls.filter(
        (c: [Record<string, unknown>]) =>
          c[0]?.status === ConnectionStatus.Connecting,
      );
      expect(connectingCalls).toHaveLength(0);
    });

    it('enters connecting when deviceId and adapter present', async () => {
      const mockAdapter = createMockAdapter();
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({ refs, deviceId: 'device-123' });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      await act(async () => {
        await result.current.retryEnsureDeviceReady();
      });

      expect(options.updateConnectionState).toHaveBeenCalledWith({
        status: ConnectionStatus.Connecting,
      });
      expect(mockAdapter.ensureDeviceReady).toHaveBeenCalledWith(
        'device-123',
        undefined,
      );
    });

    it('forwards active readiness options when retrying after an error', async () => {
      const ensureDeviceReadyOptions = { requireBlindSigning: true };
      const mockAdapter = createMockAdapter({
        ensureDeviceReady: jest
          .fn()
          .mockRejectedValueOnce(new Error('retryable readiness error'))
          .mockResolvedValue(true),
      });
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({ refs, deviceId: 'device-123' });
      const { result } = renderHook(() => useDeviceConnectionFlow(options));
      const { readyPromise } = await capturePendingReadiness(async () =>
        result.current.ensureDeviceReady(
          'device-123',
          ensureDeviceReadyOptions,
        ),
      );
      mockAdapter.ensureDeviceReady.mockClear();
      await act(async () => {
        await result.current.retryEnsureDeviceReady();
      });
      expect(mockAdapter.ensureDeviceReady).toHaveBeenCalledWith(
        'device-123',
        ensureDeviceReadyOptions,
      );

      // Flow resolved — a late retry must not re-forward the dead flow's options.
      mockAdapter.ensureDeviceReady.mockClear();
      await act(async () => {
        await result.current.retryEnsureDeviceReady();
      });
      expect(mockAdapter.ensureDeviceReady).toHaveBeenCalledWith(
        'device-123',
        undefined,
      );
      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
    });
    it('enters scanning when no deviceId or no adapter', async () => {
      const mockAdapter = createMockAdapter();
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({ refs, deviceId: null });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      await act(async () => {
        await result.current.retryEnsureDeviceReady();
      });

      expect(options.updateConnectionState).toHaveBeenCalledWith({
        status: ConnectionStatus.Scanning,
      });
    });

    it('handles error during retry readiness check', async () => {
      const mockAdapter = createMockAdapter({
        ensureDeviceReady: jest
          .fn()
          .mockRejectedValue(new Error('retry error')),
      });
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({ refs, deviceId: 'device-123' });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      // Arm the flow first — the retry button only exists while the flow is
      // active (bottom sheet mounted).
      const { readyPromise } = await capturePendingReadiness(async () =>
        result.current.ensureDeviceReady('device-123'),
      );
      await flushPromises();
      expect(options.flowActiveRef.current).toBe(true);
      (options.handleError as jest.Mock).mockClear();

      await act(async () => {
        await result.current.retryEnsureDeviceReady();
      });

      expect(options.handleError).toHaveBeenCalledWith(expect.any(Error));

      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
    });
  });

  describe('closeFlow', () => {
    it('clears targetWalletType and disconnects', () => {
      const options = createDefaultOptions();
      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      act(() => {
        result.current.closeFlow();
      });

      expect(options.setters.setTargetWalletType).toHaveBeenCalledWith(null);
      expect(options.updateConnectionState).toHaveBeenCalledWith({
        status: ConnectionStatus.Disconnected,
      });
    });

    it('resolves pending promise with false', async () => {
      const mockAdapter = createMockAdapter();
      const options = createDefaultOptions({
        createAdapterWithCallbacks: jest.fn().mockReturnValue(mockAdapter),
        checkTransportEnabledOrShowError: jest.fn().mockResolvedValue(true),
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(() =>
        result.current.ensureDeviceReady(),
      );

      await act(async () => {
        result.current.closeFlow();
        const resolved = await readyPromise;
        expect(resolved).toBe(false);
      });
    });
  });

  describe('handleConnectionSuccess', () => {
    it('does not clear targetWalletType', () => {
      const options = createDefaultOptions();
      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      act(() => {
        result.current.handleConnectionSuccess();
      });

      expect(options.setters.setTargetWalletType).not.toHaveBeenCalled();
      expect(options.updateConnectionState).toHaveBeenCalledWith({
        status: ConnectionStatus.Disconnected,
      });
    });

    it('resolves pending readiness with true on connection success', async () => {
      const mockAdapter = createMockAdapter();
      const options = createDefaultOptions({
        createAdapterWithCallbacks: jest.fn().mockReturnValue(mockAdapter),
        checkTransportEnabledOrShowError: jest.fn().mockResolvedValue(true),
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(() =>
        result.current.ensureDeviceReady(),
      );

      await act(async () => {
        result.current.handleConnectionSuccess();
        const resolved = await readyPromise;
        expect(resolved).toBe(true);
      });
    });
  });

  describe('flowActiveRef gating', () => {
    it('arms flowActiveRef when a flow starts and clears it when closeFlow resolves the pending promise false', async () => {
      const mockAdapter = createMockAdapter();
      const options = createDefaultOptions({
        createAdapterWithCallbacks: jest.fn().mockReturnValue(mockAdapter),
        checkTransportEnabledOrShowError: jest.fn().mockResolvedValue(true),
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      const { readyPromise } = await capturePendingReadiness(() =>
        result.current.ensureDeviceReady(),
      );

      expect(options.flowActiveRef.current).toBe(true);

      await act(async () => {
        result.current.closeFlow();
        const resolved = await readyPromise;
        expect(resolved).toBe(false);
      });

      expect(options.flowActiveRef.current).toBe(false);
    });

    it('does not route a late failure through handleError once the flow is closed', async () => {
      const mockAdapter = createMockAdapter({
        ensureDeviceReady: jest.fn().mockRejectedValue(new Error('late fail')),
      });
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({ refs, deviceId: 'device-123' });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      // While the flow is active, the readiness failure surfaces normally.
      const { readyPromise } = await capturePendingReadiness(() =>
        result.current.ensureDeviceReady('device-123'),
      );
      await flushPromises();
      expect(options.handleError).toHaveBeenCalledTimes(1);
      expect(options.flowActiveRef.current).toBe(true);

      // Closing the flow arms the guard.
      await act(async () => {
        result.current.closeFlow();
        await readyPromise;
      });
      expect(options.flowActiveRef.current).toBe(false);
      (options.handleError as jest.Mock).mockClear();

      // A failure routed through the internal handleError after closeFlow
      // must not surface an error state (guard active).
      await act(async () => {
        await result.current.retryEnsureDeviceReady();
      });

      expect(options.handleError).not.toHaveBeenCalled();
    });

    it('clears flowActiveRef when closeFlow runs during already-connected tryEnsureReady', async () => {
      let resolveReady: ((value: boolean) => void) | undefined;
      const mockAdapter = createMockAdapter({
        isConnected: jest.fn().mockReturnValue(true),
        getConnectedDeviceId: jest.fn().mockReturnValue('device-123'),
        ensureDeviceReady: jest.fn().mockImplementation(
          () =>
            new Promise<boolean>((resolve) => {
              resolveReady = resolve;
            }),
        ),
      });
      const refs = createMockRefs();
      refs.adapterRef.current = mockAdapter;
      const options = createDefaultOptions({
        refs,
        createAdapterWithCallbacks: jest.fn().mockReturnValue(mockAdapter),
      });

      const { result } = renderHook(() => useDeviceConnectionFlow(options));

      let readyPromise: Promise<boolean> | undefined;
      await act(async () => {
        readyPromise = result.current.ensureDeviceReady('device-123');
        await Promise.resolve();
      });

      expect(options.flowActiveRef.current).toBe(true);
      expect(resolveReady).toBeDefined();

      await act(async () => {
        result.current.closeFlow();
      });

      expect(options.flowActiveRef.current).toBe(false);

      await act(async () => {
        resolveReady?.(true);
        const resolved = await readyPromise;
        expect(resolved).toBe(false);
      });

      expect(options.updateConnectionState).not.toHaveBeenCalledWith({
        status: ConnectionStatus.Ready,
        deviceId: 'device-123',
      });
      expect(options.updateConnectionState).not.toHaveBeenCalledWith(
        expect.objectContaining({ status: ConnectionStatus.Connecting }),
      );
    });
  });
});
