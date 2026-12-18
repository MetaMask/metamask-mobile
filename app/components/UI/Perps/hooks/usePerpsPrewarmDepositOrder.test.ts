import { renderHook } from '@testing-library/react-hooks';
import { useSelector } from 'react-redux';
import type { TransactionActiveAbTestEntry } from '../../../../util/transactions/transaction-active-ab-test-attribution-registry';
import { PROVIDER_CONFIG } from '../constants/perpsConfig';
import {
  selectPerpsDefaultProvider,
  selectPerpsProvider,
} from '../selectors/perpsController';
import { selectPerpsSelectedAccountAddress } from '../selectors/selectedAccountAddress';
import {
  discardPrewarmedDepositOrder,
  prewarmDepositOrder,
  releasePrewarmedDepositOrderClaim,
} from '../utils/prewarmedDepositOrder';
import { usePerpsConnection } from './usePerpsConnection';
import { usePerpsLighterAvailable } from './usePerpsLighterAvailable';
import { usePerpsPrewarmDepositOrder } from './usePerpsPrewarmDepositOrder';
import { usePerpsTrading } from './usePerpsTrading';

jest.mock('react-redux', () => ({ useSelector: jest.fn() }));

jest.mock('@react-navigation/native', () => {
  const { useEffect } = jest.requireActual('react');
  // Mirrors useFocusEffect's own `useEffect(callback, [callback])`, so the
  // callback's identity decides re-runs just as it does in the app. Focus is
  // implied by mounting: the effect runs on mount and cleans up on unmount.
  return {
    useFocusEffect: (callback: React.EffectCallback) =>
      useEffect(callback, [callback]),
  };
});

jest.mock('./usePerpsTrading', () => ({ usePerpsTrading: jest.fn() }));
jest.mock('./usePerpsConnection', () => ({ usePerpsConnection: jest.fn() }));
jest.mock('./usePerpsLighterAvailable', () => ({
  usePerpsLighterAvailable: jest.fn(),
}));

jest.mock('../utils/prewarmedDepositOrder', () => ({
  ...jest.requireActual('../utils/prewarmedDepositOrder'),
  prewarmDepositOrder: jest.fn(),
  discardPrewarmedDepositOrder: jest.fn(),
  releasePrewarmedDepositOrderClaim: jest.fn(),
}));

const mockUseSelector = jest.mocked(useSelector);
const mockUsePerpsTrading = jest.mocked(usePerpsTrading);
const mockUsePerpsConnection = jest.mocked(usePerpsConnection);
const mockUsePerpsLighterAvailable = jest.mocked(usePerpsLighterAvailable);
const mockPrewarmDepositOrder = jest.mocked(prewarmDepositOrder);
const mockDiscardPrewarmedDepositOrder = jest.mocked(
  discardPrewarmedDepositOrder,
);
const mockReleasePrewarmedDepositOrderClaim = jest.mocked(
  releasePrewarmedDepositOrderClaim,
);

describe('usePerpsPrewarmDepositOrder', () => {
  const mockDepositWithOrder = jest.fn();
  let mockActiveProvider: string | undefined;
  let mockDefaultProvider: string | undefined;
  let mockAccountAddress: string | undefined;
  let mockIsInitialized: boolean;
  let deferredIdleTask: (() => void) | undefined;
  const cancelIdleCallback = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockActiveProvider = PROVIDER_CONFIG.DefaultProvider;
    mockDefaultProvider = undefined;
    mockAccountAddress = '0xabc';
    mockIsInitialized = true;
    mockUsePerpsLighterAvailable.mockReturnValue(true);
    deferredIdleTask = undefined;
    Reflect.set(globalThis, 'requestIdleCallback', (callback: () => void) => {
      callback();
      return 1;
    });
    Reflect.set(globalThis, 'cancelIdleCallback', cancelIdleCallback);

    mockUseSelector.mockImplementation((selector: unknown) => {
      if (selector === selectPerpsProvider) return mockActiveProvider;
      if (selector === selectPerpsDefaultProvider) return mockDefaultProvider;
      if (selector === selectPerpsSelectedAccountAddress)
        return mockAccountAddress;
      return undefined;
    });
    mockUsePerpsTrading.mockReturnValue({
      depositWithOrder: mockDepositWithOrder,
    } as unknown as ReturnType<typeof usePerpsTrading>);
    mockUsePerpsConnection.mockImplementation(
      () =>
        ({ isInitialized: mockIsInitialized }) as ReturnType<
          typeof usePerpsConnection
        >,
    );
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'requestIdleCallback');
    Reflect.deleteProperty(globalThis, 'cancelIdleCallback');
  });

  it('prewarms for the active account and provider', () => {
    renderHook(() => usePerpsPrewarmDepositOrder({ enabled: true }));

    expect(mockPrewarmDepositOrder).toHaveBeenCalledWith(
      {
        accountAddress: '0xabc',
        providerId: PROVIDER_CONFIG.DefaultProvider,
      },
      expect.any(Function),
    );
  });

  it('prewarms against the default provider while aggregated', () => {
    mockActiveProvider = PROVIDER_CONFIG.AggregatedProvider;

    renderHook(() => usePerpsPrewarmDepositOrder({ enabled: true }));

    expect(mockPrewarmDepositOrder).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: PROVIDER_CONFIG.DefaultProvider }),
      expect.any(Function),
    );
  });

  it('does not prewarm while aggregated with Lighter saved as the default, which has no deposit-with-order route', () => {
    mockActiveProvider = PROVIDER_CONFIG.AggregatedProvider;
    mockDefaultProvider = PROVIDER_CONFIG.LighterProvider;

    renderHook(() => usePerpsPrewarmDepositOrder({ enabled: true }));

    expect(mockPrewarmDepositOrder).not.toHaveBeenCalled();
  });

  it('prewarms against Hyperliquid when the saved Lighter default is unavailable', () => {
    mockActiveProvider = PROVIDER_CONFIG.AggregatedProvider;
    mockDefaultProvider = PROVIDER_CONFIG.LighterProvider;
    mockUsePerpsLighterAvailable.mockReturnValue(false);

    renderHook(() => usePerpsPrewarmDepositOrder({ enabled: true }));

    expect(mockPrewarmDepositOrder).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: PROVIDER_CONFIG.DefaultProvider }),
      expect.any(Function),
    );
  });

  it('prewarms against the saved default while aggregated', () => {
    mockActiveProvider = PROVIDER_CONFIG.AggregatedProvider;
    mockDefaultProvider = PROVIDER_CONFIG.DefaultProvider;

    renderHook(() => usePerpsPrewarmDepositOrder({ enabled: true }));

    expect(mockPrewarmDepositOrder).toHaveBeenCalledWith(
      expect.objectContaining({ providerId: PROVIDER_CONFIG.DefaultProvider }),
      expect.any(Function),
    );
  });

  it('does not prewarm when disabled', () => {
    renderHook(() => usePerpsPrewarmDepositOrder({ enabled: false }));

    expect(mockPrewarmDepositOrder).not.toHaveBeenCalled();
  });

  it('does not prewarm before the Perps connection is initialized', () => {
    mockIsInitialized = false;

    renderHook(() => usePerpsPrewarmDepositOrder({ enabled: true }));

    expect(mockPrewarmDepositOrder).not.toHaveBeenCalled();
  });

  it('does not prewarm without an EVM account address', () => {
    mockAccountAddress = undefined;

    renderHook(() => usePerpsPrewarmDepositOrder({ enabled: true }));

    expect(mockPrewarmDepositOrder).not.toHaveBeenCalled();
  });

  it('does not prewarm for a market pinned to another provider', () => {
    renderHook(() =>
      usePerpsPrewarmDepositOrder({
        enabled: true,
        marketProviderId: 'other-provider',
      }),
    );

    expect(mockPrewarmDepositOrder).not.toHaveBeenCalled();
  });

  it('prewarms for a market pinned to the deposit provider', () => {
    renderHook(() =>
      usePerpsPrewarmDepositOrder({
        enabled: true,
        marketProviderId: PROVIDER_CONFIG.DefaultProvider,
      }),
    );

    expect(mockPrewarmDepositOrder).toHaveBeenCalled();
  });

  it('does not prewarm for Lighter, which has no deposit-with-order route', () => {
    mockActiveProvider = PROVIDER_CONFIG.LighterProvider;

    renderHook(() => usePerpsPrewarmDepositOrder({ enabled: true }));

    expect(mockPrewarmDepositOrder).not.toHaveBeenCalled();
  });

  it('releases a claim left by an earlier Long/Short tap before scheduling', () => {
    Reflect.set(globalThis, 'requestIdleCallback', (callback: () => void) => {
      deferredIdleTask = callback;
      return 3;
    });

    renderHook(() => usePerpsPrewarmDepositOrder({ enabled: true }));

    expect(mockReleasePrewarmedDepositOrderClaim).toHaveBeenCalledTimes(1);
    expect(mockPrewarmDepositOrder).not.toHaveBeenCalled();
    deferredIdleTask?.();
    expect(mockPrewarmDepositOrder).toHaveBeenCalledTimes(1);
  });

  it('does not release a claim when it cannot prewarm', () => {
    renderHook(() => usePerpsPrewarmDepositOrder({ enabled: false }));

    expect(mockReleasePrewarmedDepositOrderClaim).not.toHaveBeenCalled();
  });

  it('discards an unclaimed transaction when leaving the screen', () => {
    const { unmount } = renderHook(() =>
      usePerpsPrewarmDepositOrder({ enabled: true }),
    );

    unmount();

    expect(cancelIdleCallback).toHaveBeenCalledWith(1);
    expect(mockDiscardPrewarmedDepositOrder).toHaveBeenCalledTimes(1);
  });

  it('does not discard on leave when it never prewarmed', () => {
    const { unmount } = renderHook(() =>
      usePerpsPrewarmDepositOrder({ enabled: false }),
    );

    unmount();

    expect(mockDiscardPrewarmedDepositOrder).not.toHaveBeenCalled();
  });

  it('does not re-prewarm when only the AB test array identity changes', () => {
    const abTests = () => [{ key: 'experiment', value: 'treatment' }];
    const { rerender } = renderHook(
      (props: { transactionActiveAbTests: TransactionActiveAbTestEntry[] }) =>
        usePerpsPrewarmDepositOrder({ enabled: true, ...props }),
      { initialProps: { transactionActiveAbTests: abTests() } },
    );

    rerender({ transactionActiveAbTests: abTests() });

    expect(mockPrewarmDepositOrder).toHaveBeenCalledTimes(1);
    expect(mockDiscardPrewarmedDepositOrder).not.toHaveBeenCalled();
  });

  it('swallows a prewarm failure so the tap can still create the transaction', () => {
    mockPrewarmDepositOrder.mockReturnValue(
      Promise.reject(new Error('prep failed')),
    );

    expect(() =>
      renderHook(() => usePerpsPrewarmDepositOrder({ enabled: true })),
    ).not.toThrow();
  });

  it('does not prewarm after leaving if the idle callback still fires', () => {
    Reflect.set(globalThis, 'requestIdleCallback', (callback: () => void) => {
      deferredIdleTask = callback;
      return 2;
    });
    const { unmount } = renderHook(() =>
      usePerpsPrewarmDepositOrder({ enabled: true }),
    );

    unmount();
    deferredIdleTask?.();

    expect(mockPrewarmDepositOrder).not.toHaveBeenCalled();
    expect(mockDiscardPrewarmedDepositOrder).toHaveBeenCalledTimes(1);
  });
});
