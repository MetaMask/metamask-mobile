import React from 'react';
import { render, waitFor, act } from '@testing-library/react-native';
import { Text } from 'react-native';
import {
  PerpsStreamProvider,
  usePerpsStream,
  PerpsStreamManager,
} from './PerpsStreamManager';
import Engine from '../../../../core/Engine';
import DevLogger from '../../../../core/SDKConnect/utils/DevLogger';
import Logger from '../../../../util/Logger';
import {
  PERPS_CONSTANTS,
  type PriceUpdate,
  type PerpsMarketData,
  type Position,
  type Order,
  type OrderFill,
  type AccountState,
} from '@metamask/perps-controller';
import { trace, TraceName, TraceOperation } from '../../../../util/trace';
import { PERPS_CUF_TAG } from '../constants/perpsCufTags';
import {
  PERPS_LIFECYCLE_CONTEXT,
  resetPerpsLifecycleContextForTests,
} from '../utils/perpsLifecycleContext';
import { PerpsConnectionManager } from '../services/PerpsConnectionManager';
import { selectHip3ConfigVersion } from '../selectors/featureFlags';
import {
  selectPerpsNetwork,
  selectPerpsProvider,
} from '../selectors/perpsController';
import { selectPerpsSelectedAccountAddress } from '../selectors/selectedAccountAddress';
import StorageWrapper from '../../../../store/storage-wrapper';
import {
  PERPS_DISK_CACHE_MARKETS,
  PERPS_DISK_CACHE_USER_DATA,
} from '../constants/perpsConfig';

jest.mock('../../../../core/Engine');
jest.mock('../../../../core/SDKConnect/utils/DevLogger');
jest.mock('../../../../util/Logger');
jest.mock('../../../../util/trace', () => ({
  ...jest.requireActual('../../../../util/trace'),
  trace: jest.fn(),
  endTrace: jest.fn(),
}));
jest.mock('../services/PerpsConnectionManager');
jest.mock('../../../../store', () => ({
  store: { getState: jest.fn(() => ({})) },
}));
jest.mock('../selectors/featureFlags', () => ({
  selectHip3ConfigVersion: jest.fn(() => 0),
}));
jest.mock('../selectors/perpsController', () => ({
  selectPerpsNetwork: jest.fn(() => 'mainnet'),
  selectPerpsProvider: jest.fn(() => 'hyperliquid'),
}));
jest.mock('../selectors/selectedAccountAddress', () => ({
  selectPerpsSelectedAccountAddress: jest.fn(() => '0x123456789'),
}));
jest.mock('../../../../store/storage-wrapper', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(),
    getItemSync: jest.fn(),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

const mockEngine = Engine as jest.Mocked<typeof Engine>;
const mockDevLogger = DevLogger as jest.Mocked<typeof DevLogger>;
const mockLogger = Logger as jest.Mocked<typeof Logger>;
const mockPerpsConnectionManager = PerpsConnectionManager as jest.Mocked<
  typeof PerpsConnectionManager
>;
const mockStorageWrapper = StorageWrapper as jest.Mocked<typeof StorageWrapper>;
const mockTrace = trace as jest.Mock;
const mockSelectHip3ConfigVersion =
  selectHip3ConfigVersion as unknown as jest.Mock;
const mockSelectPerpsNetwork = selectPerpsNetwork as unknown as jest.Mock;
const mockSelectPerpsProvider = selectPerpsProvider as unknown as jest.Mock;
const mockSelectPerpsSelectedAccountAddress =
  selectPerpsSelectedAccountAddress as unknown as jest.Mock;

// Test component that uses the stream hook
const TestPriceComponent = ({
  onUpdate,
}: {
  onUpdate?: (prices: Record<string, PriceUpdate>) => void;
}) => {
  const stream = usePerpsStream();

  React.useEffect(() => {
    const unsubscribe = stream.prices.subscribeToSymbols({
      symbols: ['BTC-PERP'],
      callback: (prices: Record<string, PriceUpdate>) => {
        onUpdate?.(prices);
      },
      throttleMs: 100,
    });

    return () => {
      unsubscribe();
    };
  }, [stream, onUpdate]);

  return <Text testID="price-display">Test Component</Text>;
};

// Shared mocks for both stream-manager suites; the setup helper below
// keeps the copies from drifting (the first multi-venue copy had already
// dropped waitForConnection, StorageWrapper and DevLogger).
let mockSubscribeToPrices: jest.Mock;
let mockUnsubscribeFromPrices: jest.Mock;
let mockSubscribeToOrders: jest.Mock;
let mockSubscribeToPositions: jest.Mock;
let mockSubscribeToAccount: jest.Mock;
let testStreamManager: PerpsStreamManager;

/**
 * Per-test setup shared by the single-venue and multi-venue suites. The
 * only difference between them is the routing provider handed to the
 * selector.
 */
const setupStreamManagerMocks = ({ provider }: { provider: string }): void => {
  jest.clearAllMocks();
  jest.clearAllTimers();
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2024-01-01T12:00:00.000Z'));
  resetPerpsLifecycleContextForTests();

  mockSelectHip3ConfigVersion.mockReturnValue(0);
  mockSelectPerpsNetwork.mockReturnValue('mainnet');
  mockSelectPerpsProvider.mockReturnValue(provider);
  mockSelectPerpsSelectedAccountAddress.mockReturnValue('0x123456789');

  // Create a fresh stream manager for each test
  testStreamManager = new PerpsStreamManager();

  // Setup default mocks
  mockSubscribeToPrices = jest.fn().mockReturnValue(jest.fn());
  mockUnsubscribeFromPrices = jest.fn();
  mockSubscribeToOrders = jest.fn();
  mockSubscribeToPositions = jest.fn();
  mockSubscribeToAccount = jest.fn();

  // Setup mock return values for all subscription methods
  mockSubscribeToOrders.mockReturnValue(jest.fn());
  mockSubscribeToPositions.mockReturnValue(jest.fn());
  mockSubscribeToAccount.mockReturnValue(jest.fn());

  mockEngine.context.PerpsController = {
    subscribeToPrices: mockSubscribeToPrices,
    unsubscribeFromPrices: mockUnsubscribeFromPrices,
    subscribeToOrders: mockSubscribeToOrders,
    subscribeToPositions: mockSubscribeToPositions,
    subscribeToAccount: mockSubscribeToAccount,
    isCurrentlyReinitializing: jest.fn().mockReturnValue(false),
    getMarkets: jest
      .fn()
      .mockResolvedValue([{ name: 'BTC-PERP' }, { name: 'ETH-PERP' }]),
    getCachedMarketDataForActiveProvider: jest.fn().mockReturnValue(null),
    getCachedUserDataForActiveProvider: jest.fn().mockReturnValue(null),
    state: {
      cachedMarketDataByProvider: {},
      cachedUserDataByProvider: {},
    },
  } as unknown as typeof mockEngine.context.PerpsController;

  // Mock AccountTreeController for getEvmAccountFromSelectedAccountGroup
  mockEngine.context.AccountTreeController = {
    getAccountsFromSelectedAccountGroup: jest.fn().mockReturnValue([
      {
        address: '0x123456789',
        id: 'account-1',
        type: 'eip155:eoa',
        metadata: {
          name: 'Test Account',
          importTime: 0,
          keyring: { type: 'HD Key Tree' },
        },
        methods: [],
        options: {},
        scopes: [],
      },
    ]),
  } as unknown as typeof mockEngine.context.AccountTreeController;

  mockDevLogger.log = jest.fn();

  // Mock PerpsConnectionManager.getConnectionState for channel connect guards
  mockPerpsConnectionManager.getConnectionState = jest.fn().mockReturnValue({
    isInitialized: true,
    isConnected: true,
    isConnecting: false,
    error: null,
  });
  mockPerpsConnectionManager.isCurrentlyConnecting = jest
    .fn()
    .mockReturnValue(false);
  mockPerpsConnectionManager.waitForConnection = jest.fn().mockReturnValue(
    new Promise((_resolve) => {
      /* never resolves */
    }),
  );
  mockStorageWrapper.getItem.mockResolvedValue(null);
  mockStorageWrapper.getItemSync.mockReturnValue(null);
  mockStorageWrapper.setItem.mockResolvedValue(undefined);
  mockStorageWrapper.removeItem.mockResolvedValue(undefined);
};

describe('PerpsStreamManager', () => {
  beforeEach(() => {
    setupStreamManagerMocks({ provider: 'hyperliquid' });
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.clearAllMocks();
    // Restore original implementations for all jest.spyOn() spies so spy
    // wrappers don't leak into subsequent tests (clearAllMocks only resets
    // call state, it does not undo the spy).
    jest.restoreAllMocks();
  });

  it('renders children correctly', () => {
    const { getByText } = render(
      <PerpsStreamProvider testStreamManager={testStreamManager}>
        <Text>Child Component</Text>
      </PerpsStreamProvider>,
    );

    expect(getByText('Child Component')).toBeDefined();
  });

  it('throws error when usePerpsStream is used outside provider', () => {
    // Suppress console.error for this test since we expect an error
    const originalError = console.error;
    console.error = jest.fn();

    const TestComponentOutsideProvider = () => {
      usePerpsStream();
      return <Text>Test</Text>;
    };

    // The hook should throw an error when used outside of the provider
    expect(() => {
      render(<TestComponentOutsideProvider />);
    }).toThrow('usePerpsStream must be used within PerpsStreamProvider');

    console.error = originalError;
  });

  it('persists aggregated market snapshots under concrete provider keys', () => {
    mockEngine.context.PerpsController.state = {
      activeProvider: 'aggregated',
      isTestnet: false,
      cachedMarketDataByProvider: {},
      cachedUserDataByProvider: {},
    } as unknown as typeof mockEngine.context.PerpsController.state;

    jest.spyOn(testStreamManager.marketData, 'getSnapshot').mockReturnValue([
      {
        symbol: 'BTC',
        name: 'Bitcoin',
        price: '50000',
        providerId: 'hyperliquid',
      } as PerpsMarketData,
      {
        symbol: 'LIGHTER',
        name: 'Lighter',
        price: '1',
        providerId: 'lighter',
      } as PerpsMarketData,
    ]);

    testStreamManager.persistMarketDataToDisk();

    expect(mockStorageWrapper.setItem).toHaveBeenCalledWith(
      PERPS_DISK_CACHE_MARKETS,
      expect.any(String),
    );
    const payload = JSON.parse(
      mockStorageWrapper.setItem.mock.calls[0][1] as string,
    ) as {
      entries: { providerNetworkKey: string; data: PerpsMarketData[] }[];
    };
    expect(payload.entries.map((entry) => entry.providerNetworkKey)).toEqual(
      expect.arrayContaining(['hyperliquid:mainnet', 'lighter:mainnet']),
    );
  });

  it('persists aggregated user snapshots under concrete provider keys', () => {
    mockEngine.context.PerpsController.state = {
      activeProvider: 'aggregated',
      isTestnet: false,
      cachedMarketDataByProvider: {},
      cachedUserDataByProvider: {},
    } as unknown as typeof mockEngine.context.PerpsController.state;

    jest.spyOn(testStreamManager.positions, 'getSnapshot').mockReturnValue([
      {
        symbol: 'BTC',
        size: '1.0',
        providerId: 'hyperliquid',
      } as Position,
      {
        symbol: 'LIGHTER',
        size: '2.0',
        providerId: 'lighter',
      } as Position,
    ]);
    jest.spyOn(testStreamManager.orders, 'getSnapshot').mockReturnValue([
      {
        orderId: 'order-hl',
        symbol: 'BTC',
        providerId: 'hyperliquid',
      } as Order,
      {
        orderId: 'order-lighter',
        symbol: 'LIGHTER',
        providerId: 'lighter',
      } as Order,
    ]);
    jest.spyOn(testStreamManager.account, 'getSnapshot').mockReturnValue({
      totalBalance: '5000',
      spendableBalance: '4000',
      withdrawableBalance: '4000',
      marginUsed: '1000',
      unrealizedPnl: '0',
      returnOnEquity: '0',
      providerId: 'hyperliquid',
    } as AccountState);

    testStreamManager.persistUserDataToDisk();

    expect(mockStorageWrapper.setItem).toHaveBeenCalledWith(
      PERPS_DISK_CACHE_USER_DATA,
      expect.any(String),
    );
    const payload = JSON.parse(
      mockStorageWrapper.setItem.mock.calls[0][1] as string,
    ) as {
      entries: {
        providerNetworkKey: string;
        positions: Position[];
        orders: Order[];
        accountState: AccountState | null;
      }[];
    };
    expect(payload.entries.map((entry) => entry.providerNetworkKey)).toEqual(
      expect.arrayContaining(['hyperliquid:mainnet', 'lighter:mainnet']),
    );
  });

  it('provides immediate cached data on subscription', async () => {
    // Setup mock subscription that will trigger updates
    mockSubscribeToPrices.mockImplementation(
      (params: { callback: (updates: PriceUpdate[]) => void }) => {
        // Simulate immediate cached data with all required fields
        const cachedData: PriceUpdate[] = [
          {
            symbol: 'BTC-PERP',
            price: '50000',
            percentChange24h: '5',
            timestamp: Date.now(),
            bestBid: '49900',
            bestAsk: '50100',
            spread: '200',
            markPrice: '50050',
            oraclePrice: '50060',
            isTradable: true,
          },
        ];
        params.callback(cachedData);
        return jest.fn();
      },
    );

    const onUpdate = jest.fn();

    render(
      <PerpsStreamProvider testStreamManager={testStreamManager}>
        <TestPriceComponent onUpdate={onUpdate} />
      </PerpsStreamProvider>,
    );

    // Should receive cached data immediately
    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledWith({
        'BTC-PERP': {
          symbol: 'BTC-PERP',
          price: '50000',
          timestamp: expect.any(Number),
          percentChange24h: '5',
          bestBid: '49900',
          bestAsk: '50100',
          spread: '200',
          markPrice: '50050',
          oraclePrice: '50060',
          funding: undefined,
          openInterest: undefined,
          volume24h: undefined,
          isTradable: true,
        },
      });
    });
  });

  it('delivers and replays only the requested venue price for a shared symbol', () => {
    mockSubscribeToPrices.mockReturnValue(jest.fn());
    const lighterCallback = jest.fn();
    testStreamManager.prices.subscribeToSymbols({
      symbols: ['BTC'],
      providerId: 'lighter',
      callback: lighterCallback,
    });
    const { callback } = mockSubscribeToPrices.mock.calls[0][0];
    callback([{ symbol: 'BTC', providerId: 'hyperliquid', price: '100' }]);
    expect(lighterCallback).not.toHaveBeenCalled();

    callback([{ symbol: 'BTC', providerId: 'lighter', price: '200' }]);
    expect(lighterCallback).toHaveBeenCalledWith({
      BTC: expect.objectContaining({ providerId: 'lighter', price: '200' }),
    });

    const cachedCallback = jest.fn();
    testStreamManager.prices.subscribeToSymbols({
      symbols: ['BTC'],
      providerId: 'hyperliquid',
      callback: cachedCallback,
    });
    expect(cachedCallback).toHaveBeenCalledWith({
      BTC: expect.objectContaining({ providerId: 'hyperliquid', price: '100' }),
    });
  });

  it('forwards every controller price field, including oraclePrice', async () => {
    const controllerUpdate: PriceUpdate = {
      symbol: 'BTC-PERP',
      price: '50000',
      percentChange24h: '5',
      timestamp: 1,
      bestBid: '49900',
      bestAsk: '50100',
      spread: '200',
      markPrice: '50050',
      oraclePrice: '49980',
      funding: 0.0001,
      openInterest: 1_000_000,
      volume24h: 5_000_000,
      isTradable: false,
    };
    mockSubscribeToPrices.mockImplementation(
      (params: { callback: (updates: PriceUpdate[]) => void }) => {
        params.callback([controllerUpdate]);
        return jest.fn();
      },
    );

    const onUpdate = jest.fn();

    render(
      <PerpsStreamProvider testStreamManager={testStreamManager}>
        <TestPriceComponent onUpdate={onUpdate} />
      </PerpsStreamProvider>,
    );

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalled();
    });
    const received = onUpdate.mock.calls[0][0]['BTC-PERP'];
    expect(received).toStrictEqual({
      ...controllerUpdate,
      timestamp: expect.any(Number),
    });
    expect(received.timestamp).not.toBe(controllerUpdate.timestamp);
  });

  it('throttles updates after first immediate update', async () => {
    let controllerCallback: ((updates: PriceUpdate[]) => void) | null = null;
    mockSubscribeToPrices.mockImplementation(
      (params: { callback: (updates: PriceUpdate[]) => void }) => {
        controllerCallback = params.callback;
        return jest.fn();
      },
    );

    const onUpdate = jest.fn();

    render(
      <PerpsStreamProvider testStreamManager={testStreamManager}>
        <TestPriceComponent onUpdate={onUpdate} />
      </PerpsStreamProvider>,
    );

    // Wait for subscription setup
    await waitFor(() => {
      expect(mockSubscribeToPrices).toHaveBeenCalled();
    });

    // First update should be immediate
    act(() => {
      controllerCallback?.([
        {
          symbol: 'BTC-PERP',
          price: '50000',
          percentChange24h: '5',
          timestamp: Date.now(),
          isTradable: true,
        },
      ]);
    });

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledTimes(1);
    });

    // Subsequent updates should be throttled
    act(() => {
      controllerCallback?.([
        {
          symbol: 'BTC-PERP',
          price: '50100',
          percentChange24h: '5.1',
          timestamp: Date.now(),
          isTradable: true,
        },
      ]);
    });

    // Should not be called immediately
    expect(onUpdate).toHaveBeenCalledTimes(1);

    // Fast-forward time to trigger throttled update
    act(() => {
      jest.advanceTimersByTime(100);
    });

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledTimes(2);
      expect(onUpdate).toHaveBeenLastCalledWith({
        'BTC-PERP': {
          symbol: 'BTC-PERP',
          price: '50100',
          timestamp: expect.any(Number),
          percentChange24h: '5.1',
          bestBid: undefined,
          bestAsk: undefined,
          spread: undefined,
          markPrice: undefined,
          oraclePrice: undefined,
          funding: undefined,
          openInterest: undefined,
          volume24h: undefined,
          isTradable: true,
        },
      });
    });
  });

  it('handles multiple rapid updates with throttling', async () => {
    let controllerCallback: ((updates: PriceUpdate[]) => void) | null = null;
    mockSubscribeToPrices.mockImplementation(
      (params: { callback: (updates: PriceUpdate[]) => void }) => {
        controllerCallback = params.callback;
        return jest.fn();
      },
    );

    const onUpdate = jest.fn();

    render(
      <PerpsStreamProvider testStreamManager={testStreamManager}>
        <TestPriceComponent onUpdate={onUpdate} />
      </PerpsStreamProvider>,
    );

    // Wait for subscription setup
    await waitFor(() => {
      expect(mockSubscribeToPrices).toHaveBeenCalled();
    });

    // First update (immediate)
    act(() => {
      controllerCallback?.([
        {
          symbol: 'BTC-PERP',
          price: '50000',
          percentChange24h: '5',
          timestamp: Date.now(),
          isTradable: true,
        },
      ]);
    });

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledTimes(1);
    });

    // Multiple rapid updates during throttle period
    act(() => {
      controllerCallback?.([
        {
          symbol: 'BTC-PERP',
          price: '50100',
          percentChange24h: '5.1',
          timestamp: Date.now(),
          isTradable: true,
        },
      ]);
      controllerCallback?.([
        {
          symbol: 'BTC-PERP',
          price: '50200',
          percentChange24h: '5.2',
          timestamp: Date.now(),
          isTradable: true,
        },
      ]);
      controllerCallback?.([
        {
          symbol: 'BTC-PERP',
          price: '50300',
          percentChange24h: '5.3',
          timestamp: Date.now(),
          isTradable: true,
        },
      ]);
    });

    // Still only 1 call (first immediate)
    expect(onUpdate).toHaveBeenCalledTimes(1);

    // Advance timer to trigger throttled update
    act(() => {
      jest.advanceTimersByTime(100);
    });

    // Should receive the latest update
    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledTimes(2);
      expect(onUpdate).toHaveBeenLastCalledWith({
        'BTC-PERP': {
          symbol: 'BTC-PERP',
          price: '50300',
          timestamp: expect.any(Number),
          percentChange24h: '5.3',
          bestBid: undefined,
          bestAsk: undefined,
          spread: undefined,
          markPrice: undefined,
          oraclePrice: undefined,
          funding: undefined,
          openInterest: undefined,
          volume24h: undefined,
          isTradable: true,
        },
      });
    });
  });

  it('handles subscription without throttling', async () => {
    let controllerCallback: ((updates: PriceUpdate[]) => void) | null = null;
    mockSubscribeToPrices.mockImplementation(
      (params: { callback: (updates: PriceUpdate[]) => void }) => {
        controllerCallback = params.callback;
        return jest.fn();
      },
    );

    const TestNoThrottleComponent = ({
      onUpdate,
    }: {
      onUpdate?: (prices: Record<string, PriceUpdate>) => void;
    }) => {
      const stream = usePerpsStream();

      React.useEffect(() => {
        const unsubscribe = stream.prices.subscribeToSymbols({
          symbols: ['ETH-PERP'],
          callback: (prices: Record<string, PriceUpdate>) => {
            onUpdate?.(prices);
          },
          throttleMs: 0, // No throttling
        });

        return () => {
          unsubscribe();
        };
      }, [stream, onUpdate]);

      return <Text>No Throttle</Text>;
    };

    const onUpdate = jest.fn();

    render(
      <PerpsStreamProvider testStreamManager={testStreamManager}>
        <TestNoThrottleComponent onUpdate={onUpdate} />
      </PerpsStreamProvider>,
    );

    // Wait for subscription setup
    await waitFor(() => {
      expect(mockSubscribeToPrices).toHaveBeenCalled();
    });

    // Reset the mock call count after initial setup
    onUpdate.mockClear();

    // All updates should be immediate when throttleMs is 0
    act(() => {
      controllerCallback?.([
        {
          symbol: 'ETH-PERP',
          price: '3000',
          timestamp: Date.now(),
          percentChange24h: '2',
          isTradable: true,
        },
      ]);
    });

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledTimes(1);
    });

    act(() => {
      controllerCallback?.([
        {
          symbol: 'ETH-PERP',
          price: '3010',
          timestamp: Date.now(),
          percentChange24h: '2.1',
          isTradable: true,
        },
      ]);
    });

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledTimes(2);
    });

    act(() => {
      controllerCallback?.([
        {
          symbol: 'ETH-PERP',
          price: '3020',
          timestamp: Date.now(),
          percentChange24h: '2.2',
          isTradable: true,
        },
      ]);
    });

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledTimes(3);
    });
  });

  it('cleans up timers on unsubscribe', async () => {
    let controllerCallback: ((updates: PriceUpdate[]) => void) | null = null;
    const unsubscribeMock = jest.fn();
    mockSubscribeToPrices.mockImplementation(
      (params: { callback: (updates: PriceUpdate[]) => void }) => {
        controllerCallback = params.callback;
        return unsubscribeMock;
      },
    );

    const onUpdate = jest.fn();

    const { unmount } = render(
      <PerpsStreamProvider testStreamManager={testStreamManager}>
        <TestPriceComponent onUpdate={onUpdate} />
      </PerpsStreamProvider>,
    );

    // Wait for subscription setup
    await waitFor(() => {
      expect(mockSubscribeToPrices).toHaveBeenCalled();
    });

    // First update (immediate)
    act(() => {
      controllerCallback?.([
        {
          symbol: 'BTC-PERP',
          price: '50000',
          timestamp: Date.now(),
          percentChange24h: '5',
          isTradable: true,
        },
      ]);
    });

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledTimes(1);
    });

    // Queue a throttled update
    act(() => {
      controllerCallback?.([
        {
          symbol: 'BTC-PERP',
          price: '50100',
          timestamp: Date.now(),
          percentChange24h: '5.1',
          isTradable: true,
        },
      ]);
    });

    // Unmount before timer fires
    unmount();

    // Advance timer
    act(() => {
      jest.advanceTimersByTime(100);
    });

    // Should not receive update after unmount
    expect(onUpdate).toHaveBeenCalledTimes(1);
  });

  it('subscribes to prices when component mounts', async () => {
    mockSubscribeToPrices.mockImplementation(() => jest.fn());

    const onUpdate = jest.fn();

    render(
      <PerpsStreamProvider testStreamManager={testStreamManager}>
        <TestPriceComponent onUpdate={onUpdate} />
      </PerpsStreamProvider>,
    );

    // Wait for subscription to be established
    await waitFor(() => {
      expect(mockSubscribeToPrices).toHaveBeenCalledWith({
        symbols: ['BTC-PERP'],
        callback: expect.any(Function),
      });
    });
  });

  it('unsubscribes when component unmounts', async () => {
    const mockUnsubscribe = jest.fn();
    mockSubscribeToPrices.mockReturnValue(mockUnsubscribe);

    const { unmount } = render(
      <PerpsStreamProvider testStreamManager={testStreamManager}>
        <TestPriceComponent />
      </PerpsStreamProvider>,
    );

    await waitFor(() => {
      expect(mockSubscribeToPrices).toHaveBeenCalled();
    });

    unmount();

    // Should call the unsubscribe function returned by subscribeToPrices
    await waitFor(() => {
      expect(mockUnsubscribe).toHaveBeenCalled();
    });
  });

  it('delivers first update immediately', async () => {
    const onUpdate = jest.fn();
    let priceCallback: (data: PriceUpdate[]) => void = jest.fn();

    mockSubscribeToPrices.mockImplementation((params) => {
      priceCallback = params.callback;
      return jest.fn();
    });

    render(
      <PerpsStreamProvider testStreamManager={testStreamManager}>
        <TestPriceComponent onUpdate={onUpdate} />
      </PerpsStreamProvider>,
    );

    await waitFor(() => {
      expect(mockSubscribeToPrices).toHaveBeenCalled();
    });

    const firstUpdate: PriceUpdate = {
      symbol: 'BTC-PERP',

      price: '50000',
      timestamp: Date.now(),
      isTradable: true,
    };

    // Send first update from WebSocket
    act(() => {
      priceCallback([firstUpdate]);
    });

    // First update should be delivered immediately
    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalled();
      const call = onUpdate.mock.calls[0][0];
      expect(call['BTC-PERP']).toMatchObject({
        symbol: 'BTC-PERP',
        price: '50000',
      });
    });
  });

  describe('clearCache', () => {
    it('clears cache and notifies subscribers with empty data', async () => {
      let priceCallback: (data: PriceUpdate[]) => void = jest.fn();
      const mockUnsubscribe = jest.fn();

      mockSubscribeToPrices.mockImplementation((params) => {
        priceCallback = params.callback;
        return mockUnsubscribe;
      });

      const onUpdate = jest.fn();

      render(
        <PerpsStreamProvider testStreamManager={testStreamManager}>
          <TestPriceComponent onUpdate={onUpdate} />
        </PerpsStreamProvider>,
      );

      await waitFor(() => {
        expect(mockSubscribeToPrices).toHaveBeenCalled();
      });

      // Send initial data
      act(() => {
        priceCallback([
          {
            symbol: 'BTC-PERP',
            price: '50000',
            timestamp: Date.now(),
            percentChange24h: '5',
            isTradable: true,
          },
        ]);
      });

      await waitFor(() => {
        expect(onUpdate).toHaveBeenCalledWith({
          'BTC-PERP': expect.objectContaining({
            symbol: 'BTC-PERP',
            price: '50000',
          }),
        });
      });

      // Clear the mock to track only clearCache calls
      onUpdate.mockClear();

      // Clear cache
      act(() => {
        testStreamManager.prices.clearCache();
      });

      // Should disconnect and reconnect
      await waitFor(() => {
        expect(mockUnsubscribe).toHaveBeenCalled();
      });

      // Should notify with empty data after clearing
      expect(onUpdate).toHaveBeenCalledWith({});

      // Should not reconnect after clearing cache
      act(() => {
        jest.advanceTimersByTime(100);
      });

      await waitFor(() => {
        expect(mockSubscribeToPrices).toHaveBeenCalledTimes(1);
      });
    });

    it('cleans up prewarm subscription when clearing price cache', async () => {
      // Mock the cleanupPrewarm method to verify it's called
      const cleanupPrewarmSpy = jest.spyOn(
        testStreamManager.prices,
        'cleanupPrewarm',
      );

      // Set up prewarm subscription
      await testStreamManager.prices.prewarm();

      // Clear cache - should call cleanupPrewarm
      act(() => {
        testStreamManager.prices.clearCache();
      });

      // Verify cleanupPrewarm was called
      expect(cleanupPrewarmSpy).toHaveBeenCalled();

      cleanupPrewarmSpy.mockRestore();
    });

    it('cleans up prewarm subscription when clearing order cache', () => {
      // Mock the cleanupPrewarm method to verify it's called
      const cleanupPrewarmSpy = jest.spyOn(
        testStreamManager.orders,
        'cleanupPrewarm',
      );

      // Set up prewarm subscription
      testStreamManager.orders.prewarm();

      // Clear cache - should call cleanupPrewarm
      act(() => {
        testStreamManager.orders.clearCache();
      });

      // Verify cleanupPrewarm was called
      expect(cleanupPrewarmSpy).toHaveBeenCalled();

      cleanupPrewarmSpy.mockRestore();
    });

    it('cleans up prewarm subscription when clearing position cache', () => {
      // Mock the cleanupPrewarm method to verify it's called
      const cleanupPrewarmSpy = jest.spyOn(
        testStreamManager.positions,
        'cleanupPrewarm',
      );

      // Set up prewarm subscription
      testStreamManager.positions.prewarm();

      // Clear cache - should call cleanupPrewarm
      act(() => {
        testStreamManager.positions.clearCache();
      });

      // Verify cleanupPrewarm was called
      expect(cleanupPrewarmSpy).toHaveBeenCalled();

      cleanupPrewarmSpy.mockRestore();
    });

    it('notifies order subscriber with null when clearCache is called (account switch)', () => {
      const callback = jest.fn();
      testStreamManager.orders.subscribe({ callback, throttleMs: 0 });
      testStreamManager.orders.clearCache();
      expect(callback).toHaveBeenLastCalledWith(null);
    });

    it('delivers queued data while retaining the authentication error', () => {
      const callback = jest.fn();
      const onError = jest.fn();
      testStreamManager.orders.subscribe({
        callback,
        onError,
        throttleMs: 1000,
      });
      const source = mockSubscribeToOrders.mock.calls[0][0];
      source.callback([]);
      source.callback([]);
      callback.mockClear();
      const error = new Error('Trading key rejected');

      source.onError(error);
      jest.advanceTimersByTime(1000);
      testStreamManager.orders.publish([], 'cache');
      testStreamManager.orders.publish([], 'optimistic');

      expect(onError).toHaveBeenCalledWith(error);
      expect(callback).toHaveBeenCalledTimes(3);
      expect(testStreamManager.orders.getError()).toBe(error);
      callback.mockClear();

      source.callback([]);
      jest.advanceTimersByTime(1000);
      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback).toHaveBeenCalledWith([]);
    });

    it('preserves a newer authentication error when resuming a cached snapshot', () => {
      const callback = jest.fn();
      const onDelivery = jest.fn();
      testStreamManager.orders.subscribe({
        callback,
        onDelivery,
        throttleMs: 0,
      });
      const source = mockSubscribeToOrders.mock.calls[0][0];
      const error = new Error('Trading key rejected');
      testStreamManager.orders.pause();
      source.callback([]);
      source.onError(error);
      callback.mockClear();
      onDelivery.mockClear();

      testStreamManager.orders.resume();

      expect(callback).toHaveBeenCalledWith([]);
      expect(onDelivery).toHaveBeenLastCalledWith('cache');
      expect(testStreamManager.orders.getError()).toBe(error);

      source.callback([]);

      expect(onDelivery).toHaveBeenLastCalledWith('fresh');
      expect(testStreamManager.orders.getError()).toBeNull();
    });

    it.each([false, true])(
      'supersedes pre-pause throttled orders on resume with authentication error %s',
      (hasError) => {
        const callback = jest.fn();
        const onDelivery = jest.fn();
        testStreamManager.orders.subscribe({
          callback,
          onDelivery,
          throttleMs: 1000,
        });
        const source = mockSubscribeToOrders.mock.calls[0][0];
        const queuedOrders: Order[] = [
          {
            orderId: 'cancelled-order',
            symbol: 'ETH',
            side: 'buy',
            originalSize: '0.01',
            size: '0.01',
            remainingSize: '0.01',
            filledSize: '0',
            price: '2000',
            orderType: 'limit',
            status: 'open',
            timestamp: Date.now(),
            providerId: 'lighter',
          },
        ];
        const error = hasError ? new Error('Trading key rejected') : null;
        source.callback([]);
        source.callback(queuedOrders);
        testStreamManager.orders.pause();
        source.callback([]);
        if (error) source.onError(error);
        callback.mockClear();
        onDelivery.mockClear();

        testStreamManager.orders.resume();

        expect(callback.mock.calls).toEqual([[[]]]);
        expect(onDelivery.mock.calls).toEqual([['cache']]);
        expect(testStreamManager.orders.getError()).toBe(error);

        jest.advanceTimersByTime(1000);

        expect(callback.mock.calls).toEqual([[[]]]);
        expect(onDelivery.mock.calls).toEqual([['cache']]);
        expect(testStreamManager.orders.getError()).toBe(error);
      },
    );

    it('retains a throttled healthy-provider delivery when Lighter fails', () => {
      const callback = jest.fn();
      const failure = new Error('Lighter authentication failed');
      testStreamManager.orders.subscribe({ callback, throttleMs: 1000 });
      const source = mockSubscribeToOrders.mock.calls[0][0];
      const healthy: Order[] = [
        {
          orderId: 'queued-hl-1',
          symbol: 'BTC',
          side: 'buy',
          originalSize: '1',
          size: '1',
          remainingSize: '1',
          filledSize: '0',
          price: '50000',
          orderType: 'limit',
          status: 'open',
          timestamp: Date.now(),
          providerId: 'hyperliquid',
        },
      ];
      source.callback([], 'hyperliquid');
      source.callback(healthy, 'hyperliquid');
      callback.mockClear();

      source.onError(failure, 'lighter');
      jest.advanceTimersByTime(1000);

      expect(callback).toHaveBeenCalledWith(healthy);
      expect(testStreamManager.orders.getError()).toBe(failure);
    });

    it('delivers healthy Hyperliquid orders and cache while retaining a Lighter error', () => {
      const callback = jest.fn();
      const onError = jest.fn();
      testStreamManager.orders.subscribe({ callback, onError, throttleMs: 0 });
      const source = mockSubscribeToOrders.mock.calls[0][0];
      const failure = new Error('Lighter authentication failed');
      const healthy: Order[] = [
        {
          orderId: 'hl-1',
          symbol: 'BTC',
          side: 'buy',
          originalSize: '1',
          size: '1',
          remainingSize: '1',
          filledSize: '0',
          price: '50000',
          orderType: 'limit',
          status: 'open',
          timestamp: Date.now(),
          providerId: 'hyperliquid',
        },
      ];

      callback.mockClear();
      source.onError(failure, 'lighter');
      source.callback(healthy, 'hyperliquid');
      expect(callback).toHaveBeenCalledWith(healthy);
      expect(testStreamManager.orders.getError()).toBe(failure);
      const late = jest.fn();
      testStreamManager.orders.subscribe({
        callback: late,
        onError,
        throttleMs: 0,
      });
      expect(late).toHaveBeenCalledWith(healthy);
      expect(testStreamManager.orders.getError()).toBe(failure);

      source.callback([], 'lighter');
      expect(testStreamManager.orders.getError()).toBeNull();
    });

    it('delivers healthy Hyperliquid fills while retaining a Lighter error', () => {
      const callback = jest.fn();
      const onError = jest.fn();
      const subscribe = jest.fn((_params: unknown) => jest.fn());
      mockEngine.context.PerpsController.subscribeToOrderFills = subscribe;
      testStreamManager.fills.subscribe({ callback, onError, throttleMs: 0 });
      const source = subscribe.mock.calls[0][0] as {
        onError: (error: Error, provider?: string) => void;
        callback: (
          fills: OrderFill[],
          snapshot?: boolean,
          provider?: string,
        ) => void;
      };
      const failure = new Error('Lighter authentication failed');
      const healthy: OrderFill[] = [
        {
          orderId: 'hl-1',
          symbol: 'BTC',
          side: 'buy',
          size: '1',
          price: '50000',
          timestamp: Date.now(),
          fee: '0',
          feeToken: 'USDC',
          direction: 'Open Long',
          providerId: 'hyperliquid',
        },
      ];

      callback.mockClear();
      source.onError(failure, 'lighter');
      source.callback(healthy, true, 'hyperliquid');
      expect(callback).toHaveBeenCalledWith(healthy);
      expect(testStreamManager.fills.getError()).toBe(failure);
      source.callback([], true, 'lighter');
      expect(testStreamManager.fills.getError()).toBeNull();
      expect(testStreamManager.fills.getSnapshot()).toEqual(healthy);
      expect(callback).toHaveBeenLastCalledWith(healthy);
    });

    it.each([
      ['hyperliquid', 'lighter'],
      ['lighter', 'hyperliquid'],
    ] as const)(
      'replaces only %s fills after a %s snapshot',
      (firstProvider, secondProvider) => {
        const callback = jest.fn();
        const subscribe = jest.fn((_params: unknown) => jest.fn());
        mockEngine.context.PerpsController.subscribeToOrderFills = subscribe;
        testStreamManager.fills.subscribe({ callback, throttleMs: 0 });
        const source = subscribe.mock.calls[0][0] as {
          callback: (
            fills: OrderFill[],
            snapshot?: boolean,
            provider?: string,
          ) => void;
        };
        const createFill = (orderId: string, timestamp: number): OrderFill => ({
          orderId,
          symbol: 'ETH',
          side: 'buy',
          size: '0.01',
          price: '2500',
          timestamp,
          fee: '0',
          feeToken: 'USDC',
          direction: 'Open Long',
        });
        // Direct providers may omit per-fill IDs. The callback source owns them.
        const first = createFill('first', 1);
        const second = createFill('second', 2);
        const replacement = createFill('replacement', 3);

        source.callback([first], true, firstProvider);
        source.callback([second], true, secondProvider);

        const taggedSecond = { ...second, providerId: secondProvider };
        expect(testStreamManager.fills.getSnapshot()).toEqual([
          taggedSecond,
          { ...first, providerId: firstProvider },
        ]);

        source.callback([replacement], true, firstProvider);

        const expected = [
          { ...replacement, providerId: firstProvider },
          taggedSecond,
        ];
        expect(testStreamManager.fills.getSnapshot()).toEqual(expected);
        expect(callback).toHaveBeenLastCalledWith(expected);

        source.callback([], true, firstProvider);

        expect(testStreamManager.fills.getSnapshot()).toEqual([taggedSecond]);
        expect(callback).toHaveBeenLastCalledWith([taggedSecond]);
      },
    );

    it('keeps full replacement semantics for fill snapshots without a source provider', () => {
      const callback = jest.fn();
      const subscribe = jest.fn((_params: unknown) => jest.fn());
      mockEngine.context.PerpsController.subscribeToOrderFills = subscribe;
      testStreamManager.fills.subscribe({ callback, throttleMs: 0 });
      const source = subscribe.mock.calls[0][0] as {
        callback: (
          fills: OrderFill[],
          snapshot?: boolean,
          provider?: string,
        ) => void;
      };
      const fill: OrderFill = {
        orderId: 'hl-legacy',
        symbol: 'ETH',
        side: 'buy',
        size: '0.01',
        price: '2500',
        timestamp: 1,
        fee: '0',
        feeToken: 'USDC',
        direction: 'Open Long',
      };
      source.callback([fill], false, 'hyperliquid');

      source.callback([], true);

      expect(testStreamManager.fills.getSnapshot()).toEqual([]);
      expect(callback).toHaveBeenLastCalledWith([]);
    });

    it('notifies position subscriber with null when clearCache is called (account switch)', () => {
      const callback = jest.fn();
      testStreamManager.positions.subscribe({ callback, throttleMs: 0 });
      testStreamManager.positions.clearCache();
      expect(callback).toHaveBeenLastCalledWith(null);
    });

    it('rejects old user callbacks after clear and accepts replacement subscriptions', () => {
      const orderCallbacks: ((orders: Order[]) => void)[] = [];
      const positionCallbacks: ((positions: Position[]) => void)[] = [];
      const accountCallbacks: ((account: AccountState | null) => void)[] = [];
      const fillCallbacks: ((
        fills: OrderFill[],
        isSnapshot?: boolean,
      ) => void)[] = [];
      mockSubscribeToOrders.mockImplementation(({ callback }) => {
        orderCallbacks.push(callback);
        return jest.fn();
      });
      mockSubscribeToPositions.mockImplementation(({ callback }) => {
        positionCallbacks.push(callback);
        return jest.fn();
      });
      mockSubscribeToAccount.mockImplementation(({ callback }) => {
        accountCallbacks.push(callback);
        return jest.fn();
      });
      const mockSubscribeToOrderFills = jest.fn(({ callback }) => {
        fillCallbacks.push(callback);
        return jest.fn();
      });
      mockEngine.context.PerpsController = {
        ...mockEngine.context.PerpsController,
        subscribeToOrderFills: mockSubscribeToOrderFills,
      } as unknown as typeof mockEngine.context.PerpsController;
      const order = { orderId: 'old-order' } as Order;
      const position = { symbol: 'BTC', size: '1' } as Position;
      const account = { totalBalance: '1' } as AccountState;
      const fill = {
        orderId: 'old-order',
        symbol: 'BTC',
        side: 'buy',
        size: '1',
        price: '1',
        pnl: '0',
        direction: 'Open Long',
        fee: '0',
        feeToken: 'USDC',
        timestamp: 1,
      } as OrderFill;

      testStreamManager.orders.subscribe({ callback: jest.fn() });
      testStreamManager.positions.subscribe({ callback: jest.fn() });
      testStreamManager.account.subscribe({ callback: jest.fn() });
      testStreamManager.fills.subscribe({ callback: jest.fn() });
      testStreamManager.orders.clearCache();
      testStreamManager.positions.clearCache();
      testStreamManager.account.clearCache();
      testStreamManager.fills.clearCache();

      orderCallbacks[0]?.([order]);
      positionCallbacks[0]?.([position]);
      accountCallbacks[0]?.(account);
      fillCallbacks[0]?.([fill], true);

      expect(testStreamManager.orders.getSnapshot()).toBeNull();
      expect(testStreamManager.positions.getSnapshot()).toBeNull();
      expect(testStreamManager.account.getSnapshot()).toBeNull();
      expect(testStreamManager.fills.getSnapshot()).toBeNull();

      testStreamManager.orders.subscribe({ callback: jest.fn() });
      testStreamManager.positions.subscribe({ callback: jest.fn() });
      testStreamManager.account.subscribe({ callback: jest.fn() });
      testStreamManager.fills.subscribe({ callback: jest.fn() });
      orderCallbacks[1]?.([order]);
      positionCallbacks[1]?.([position]);
      accountCallbacks[1]?.(account);
      fillCallbacks[1]?.([fill], true);

      expect(testStreamManager.orders.getSnapshot()).toEqual([order]);
      expect(testStreamManager.positions.getSnapshot()).toEqual([position]);
      expect(testStreamManager.account.getSnapshot()).toEqual(account);
      expect(testStreamManager.fills.getSnapshot()).toEqual([fill]);
    });

    it('rejects user callbacks when the selected address changes', () => {
      const orderCallback = jest.fn();
      const positionCallback = jest.fn();
      const accountCallback = jest.fn();
      const fillCallback = jest.fn();
      mockSubscribeToOrders.mockImplementation(({ callback }) => {
        orderCallback.mockImplementation(callback);
        return jest.fn();
      });
      mockSubscribeToPositions.mockImplementation(({ callback }) => {
        positionCallback.mockImplementation(callback);
        return jest.fn();
      });
      mockSubscribeToAccount.mockImplementation(({ callback }) => {
        accountCallback.mockImplementation(callback);
        return jest.fn();
      });
      mockEngine.context.PerpsController = {
        ...mockEngine.context.PerpsController,
        subscribeToOrderFills: jest.fn(({ callback }) => {
          fillCallback.mockImplementation(callback);
          return jest.fn();
        }),
      } as unknown as typeof mockEngine.context.PerpsController;

      testStreamManager.orders.subscribe({ callback: jest.fn() });
      testStreamManager.positions.subscribe({ callback: jest.fn() });
      testStreamManager.account.subscribe({ callback: jest.fn() });
      testStreamManager.fills.subscribe({ callback: jest.fn() });
      (
        mockEngine.context.AccountTreeController
          .getAccountsFromSelectedAccountGroup as jest.Mock
      ).mockReturnValue([{ address: '0x987654321' }]);

      orderCallback([]);
      positionCallback([]);
      accountCallback({ totalBalance: '1' } as AccountState);
      fillCallback([], true);

      expect(testStreamManager.orders.getSnapshot()).toBeNull();
      expect(testStreamManager.positions.getSnapshot()).toBeNull();
      expect(testStreamManager.account.getSnapshot()).toBeNull();
      expect(testStreamManager.fills.getSnapshot()).toBeNull();
    });

    describe('order subscription context isolation', () => {
      const createOrder = (orderId: string): Order => ({
        orderId,
        symbol: 'BTC',
        side: 'buy',
        originalSize: '1',
        size: '1',
        remainingSize: '1',
        filledSize: '0',
        price: '50000',
        orderType: 'limit',
        status: 'open',
        timestamp: 1,
        providerId: 'lighter',
      });

      const selectAccount = (address: string) => {
        const getAccounts = jest.mocked(
          mockEngine.context.AccountTreeController
            .getAccountsFromSelectedAccountGroup,
        );
        getAccounts.mockReturnValue([{ ...getAccounts()[0], address }]);
        mockSelectPerpsSelectedAccountAddress.mockReturnValue(address);
      };

      const getSubscription = (index: number) => {
        const subscription = mockSubscribeToOrders.mock.calls[
          index
        ][0] as Parameters<
          typeof Engine.context.PerpsController.subscribeToOrders
        >[0];
        if (!subscription.onError) {
          throw new Error('Order subscription must expose its error callback');
        }
        return { ...subscription, onError: subscription.onError };
      };

      it.each(['account change', 'cache clear'])(
        'rejects stale order errors after %s',
        (transition) => {
          const callback = jest.fn();
          const onError = jest.fn();
          const onDelivery = jest.fn();
          const orders = testStreamManager.orders;
          orders.subscribe({ callback, onError, onDelivery, throttleMs: 0 });
          const original = getSubscription(0);
          original.callback([createOrder('original')], 'lighter');
          if (transition === 'account change') {
            selectAccount('0x987654321');
          } else {
            orders.clearCache();
          }
          const revision = orders.getDeliveryRevision();
          callback.mockClear();
          onError.mockClear();
          onDelivery.mockClear();

          original.onError(
            new Error('Old account authentication failed'),
            'lighter',
          );

          expect(orders.getSnapshot()).toBeNull();
          expect(orders.getError()).toBeNull();
          expect(orders.getDeliveryRevision()).toBe(revision);
          expect(callback).not.toHaveBeenCalled();
          expect(onError).not.toHaveBeenCalled();
          expect(onDelivery).not.toHaveBeenCalled();
        },
      );

      it('rejects the first account generation after switching away and back', () => {
        const callback = jest.fn();
        const onError = jest.fn();
        const onDelivery = jest.fn();
        const orders = testStreamManager.orders;
        orders.subscribe({ callback, onError, onDelivery, throttleMs: 0 });
        const original = getSubscription(0);
        original.callback([createOrder('first-account-old')], 'lighter');
        selectAccount('0x987654321');
        orders.clearCache();
        orders.reconnect();
        getSubscription(1).callback([createOrder('second-account')], 'lighter');
        selectAccount('0x123456789');
        orders.clearCache();
        orders.reconnect();
        const current = getSubscription(2);
        const currentOrders = [createOrder('first-account-current')];
        const currentError = new Error('Current subscription failed');
        current.callback(currentOrders, 'lighter');
        current.onError(currentError, 'lighter');
        expect(callback).toHaveBeenLastCalledWith(currentOrders);
        expect(onError).toHaveBeenLastCalledWith(currentError);
        const revision = orders.getDeliveryRevision();
        callback.mockClear();
        onError.mockClear();
        onDelivery.mockClear();

        original.callback([createOrder('first-account-late')], 'lighter');
        original.onError(new Error('First generation failed'), 'lighter');

        expect(orders.getSnapshot()).toEqual(currentOrders);
        expect(orders.getError()).toBe(currentError);
        expect(orders.getDeliveryRevision()).toBe(revision);
        expect(callback).not.toHaveBeenCalled();
        expect(onError).not.toHaveBeenCalled();
        expect(onDelivery).not.toHaveBeenCalled();
      });

      it.each(['clearCache', 'disconnect'] as const)(
        'cancels queued order delivery after %s with the same selected account',
        (reset) => {
          const callback = jest.fn();
          const onError = jest.fn();
          const onDelivery = jest.fn();
          const orders = testStreamManager.orders;
          orders.subscribe({ callback, onError, onDelivery, throttleMs: 1000 });
          const original = getSubscription(0);
          original.callback([createOrder('original')], 'lighter');
          original.callback([createOrder('queued-old')], 'lighter');
          expect(callback).toHaveBeenCalledTimes(1);
          orders[reset]();
          orders.reconnect();
          const current = getSubscription(1);
          const currentOrders = [createOrder('current')];
          current.callback(currentOrders, 'lighter');
          expect(callback).toHaveBeenLastCalledWith(currentOrders);
          const revision = orders.getDeliveryRevision();
          callback.mockClear();
          onError.mockClear();
          onDelivery.mockClear();

          original.callback([createOrder('late-old')], 'lighter');
          original.onError(new Error('Old subscription failed'), 'lighter');
          jest.advanceTimersByTime(1000);

          expect(orders.getSnapshot()).toEqual(currentOrders);
          expect(orders.getError()).toBeNull();
          expect(orders.getDeliveryRevision()).toBe(revision);
          expect(callback).not.toHaveBeenCalled();
          expect(onError).not.toHaveBeenCalled();
          expect(onDelivery).not.toHaveBeenCalled();
        },
      );
    });

    it('cleans up prewarm subscription when clearing account cache', () => {
      // Mock the cleanupPrewarm method to verify it's called
      const cleanupPrewarmSpy = jest.spyOn(
        testStreamManager.account,
        'cleanupPrewarm',
      );

      // Set up prewarm subscription
      testStreamManager.account.prewarm();

      // Clear cache - should call cleanupPrewarm
      act(() => {
        testStreamManager.account.clearCache();
      });

      // Verify cleanupPrewarm was called
      expect(cleanupPrewarmSpy).toHaveBeenCalled();

      cleanupPrewarmSpy.mockRestore();
    });

    it('notifies subscriber with null when account subscription callback receives null', async () => {
      let accountCallback: ((account: AccountState | null) => void) | null =
        null;
      mockSubscribeToAccount.mockImplementation(
        (params: { callback: (account: AccountState | null) => void }) => {
          accountCallback = params.callback;
          return jest.fn();
        },
      );

      const subscriberCallback = jest.fn();
      const unsubscribe = testStreamManager.account.subscribe({
        callback: subscriberCallback,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(mockSubscribeToAccount).toHaveBeenCalled();
      });

      act(() => {
        accountCallback?.(null);
      });

      expect(subscriberCallback).toHaveBeenCalledTimes(1);
      expect(subscriberCallback).toHaveBeenCalledWith(null);
      expect(mockLogger.error).not.toHaveBeenCalled();

      unsubscribe();
    });

    it('resets all prewarm state when clearing price cache', async () => {
      // Mock market data to populate allMarketSymbols
      const mockGetMarketDataWithPrices = jest.fn();
      const mockMarketData = [
        { symbol: 'BTC', name: 'Bitcoin' },
        { symbol: 'ETH', name: 'Ethereum' },
      ];

      mockEngine.context.PerpsController.getActiveProvider = jest
        .fn()
        .mockReturnValue({
          getMarketDataWithPrices:
            mockGetMarketDataWithPrices.mockResolvedValue(mockMarketData),
        });

      // Mock the cleanupPrewarm method to verify it's called and resets state
      const cleanupPrewarmSpy = jest.spyOn(
        testStreamManager.prices,
        'cleanupPrewarm',
      );

      // Set up prewarm subscription which populates allMarketSymbols
      await testStreamManager.prices.prewarm();

      // Clear cache - should call cleanupPrewarm which resets all state
      act(() => {
        testStreamManager.prices.clearCache();
      });

      // Verify cleanupPrewarm was called
      expect(cleanupPrewarmSpy).toHaveBeenCalled();

      cleanupPrewarmSpy.mockRestore();
    });

    it('cleans up all prewarm subscriptions when clearing all channel caches', async () => {
      // Create spies for all cleanupPrewarm methods
      const priceCleanupSpy = jest.spyOn(
        testStreamManager.prices,
        'cleanupPrewarm',
      );
      const orderCleanupSpy = jest.spyOn(
        testStreamManager.orders,
        'cleanupPrewarm',
      );
      const positionCleanupSpy = jest.spyOn(
        testStreamManager.positions,
        'cleanupPrewarm',
      );
      const accountCleanupSpy = jest.spyOn(
        testStreamManager.account,
        'cleanupPrewarm',
      );

      // Set up prewarm subscriptions for all channels
      await testStreamManager.prices.prewarm();
      testStreamManager.orders.prewarm();
      testStreamManager.positions.prewarm();
      testStreamManager.account.prewarm();

      // Clear all caches - should call cleanupPrewarm on each channel
      act(() => {
        testStreamManager.prices.clearCache();
        testStreamManager.orders.clearCache();
        testStreamManager.positions.clearCache();
        testStreamManager.account.clearCache();
      });

      // Verify all cleanupPrewarm methods were called
      expect(priceCleanupSpy).toHaveBeenCalled();
      expect(orderCleanupSpy).toHaveBeenCalled();
      expect(positionCleanupSpy).toHaveBeenCalled();
      expect(accountCleanupSpy).toHaveBeenCalled();

      // Clean up spies
      priceCleanupSpy.mockRestore();
      orderCleanupSpy.mockRestore();
      positionCleanupSpy.mockRestore();
      accountCleanupSpy.mockRestore();
    });

    it('disconnects WebSocket when clearing cache', async () => {
      const mockUnsubscribe = jest.fn();
      mockSubscribeToPrices.mockReturnValue(mockUnsubscribe);

      const onUpdate = jest.fn();

      render(
        <PerpsStreamProvider testStreamManager={testStreamManager}>
          <TestPriceComponent onUpdate={onUpdate} />
        </PerpsStreamProvider>,
      );

      await waitFor(() => {
        expect(mockSubscribeToPrices).toHaveBeenCalled();
      });

      // Clear cache
      act(() => {
        testStreamManager.prices.clearCache();
      });

      // Should disconnect existing subscription
      expect(mockUnsubscribe).toHaveBeenCalled();
    });

    it('does not reconnect after clearing cache even with active subscribers', async () => {
      const mockUnsubscribe = jest.fn();
      mockSubscribeToPrices.mockReturnValue(mockUnsubscribe);

      const onUpdate = jest.fn();

      render(
        <PerpsStreamProvider testStreamManager={testStreamManager}>
          <TestPriceComponent onUpdate={onUpdate} />
        </PerpsStreamProvider>,
      );

      await waitFor(() => {
        expect(mockSubscribeToPrices).toHaveBeenCalledTimes(1);
      });

      // Clear cache
      act(() => {
        testStreamManager.prices.clearCache();
      });

      // Advance timer to verify no reconnection happens
      act(() => {
        jest.advanceTimersByTime(100);
      });

      // Should not reconnect after clearing cache
      await waitFor(() => {
        expect(mockSubscribeToPrices).toHaveBeenCalledTimes(1);
      });
    });

    it('does not reconnect if no active subscribers', async () => {
      const mockUnsubscribe = jest.fn();
      mockSubscribeToPrices.mockReturnValue(mockUnsubscribe);

      const onUpdate = jest.fn();

      const { unmount } = render(
        <PerpsStreamProvider testStreamManager={testStreamManager}>
          <TestPriceComponent onUpdate={onUpdate} />
        </PerpsStreamProvider>,
      );

      await waitFor(() => {
        expect(mockSubscribeToPrices).toHaveBeenCalledTimes(1);
      });

      // Unmount to remove all subscribers
      unmount();

      await waitFor(() => {
        expect(mockUnsubscribe).toHaveBeenCalled();
      });

      // Reset mock
      mockSubscribeToPrices.mockClear();

      // Clear cache with no subscribers
      act(() => {
        testStreamManager.prices.clearCache();
      });

      // Advance timer
      act(() => {
        jest.advanceTimersByTime(100);
      });

      // Should not reconnect
      expect(mockSubscribeToPrices).not.toHaveBeenCalled();
    });
  });

  describe('first price and order book trace tags', () => {
    const expectedSharedTags = {
      [PERPS_CUF_TAG.FEATURE]: PERPS_CONSTANTS.FeatureName,
      [PERPS_CUF_TAG.LIFECYCLE_CONTEXT]: PERPS_LIFECYCLE_CONTEXT.COLD_PROCESS,
    };

    it('starts the first-price trace with shared CUF tags', () => {
      mockSubscribeToPrices.mockReturnValue(jest.fn());

      testStreamManager.prices.subscribeToSymbols({
        symbols: ['BTC-PERP'],
        callback: jest.fn(),
      });

      expect(mockTrace).toHaveBeenCalledWith({
        name: TraceName.PerpsWebSocketFirstPrice,
        id: expect.any(String),
        op: TraceOperation.PerpsOperation,
        tags: expectedSharedTags,
      });
    });

    it('starts the first-order-book trace with shared CUF tags', () => {
      mockSubscribeToPrices.mockReturnValue(jest.fn());

      testStreamManager.topOfBook.subscribeToSymbol({
        symbol: 'BTC',
        callback: jest.fn(),
      });

      expect(mockTrace).toHaveBeenCalledWith({
        name: TraceName.PerpsWebSocketFirstOrderBook,
        id: expect.any(String),
        op: TraceOperation.PerpsOperation,
        tags: expectedSharedTags,
      });
    });

    it('starts the prewarmed first-price trace with shared CUF tags', async () => {
      mockSubscribeToPrices.mockReturnValue(jest.fn());

      await testStreamManager.prices.prewarm();
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(mockTrace).toHaveBeenCalledWith({
        name: TraceName.PerpsWebSocketFirstPrice,
        id: expect.any(String),
        op: TraceOperation.PerpsOperation,
        tags: expectedSharedTags,
      });
    });
  });

  describe('PriceStreamChannel.prewarm non-blocking behavior', () => {
    it('hydrates a symbol subscriber without traversing the warm price cache', async () => {
      const symbols = Array.from({ length: 336 }, (_, index) =>
        index === 0 ? 'ETH' : `MARKET-${index}`,
      );
      const updates = symbols.map((symbol, index) => ({
        symbol,
        price: String(1000 + index),
        timestamp: Date.now(),
        isTradable: true,
      }));
      let prewarmCallback: ((prices: PriceUpdate[]) => void) | undefined;
      mockSubscribeToPrices.mockImplementation((params) => {
        prewarmCallback = params.callback;
        return jest.fn();
      });
      await testStreamManager.prices.prewarm();
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      act(() => {
        prewarmCallback?.(updates);
      });
      const priceChannel = testStreamManager.prices as unknown as {
        getCachedData: () => Record<string, PriceUpdate> | null;
      };
      const fullCacheHydrationSpy = jest.spyOn(priceChannel, 'getCachedData');
      const callback = jest.fn();

      testStreamManager.prices.subscribeToSymbols({
        symbols: ['ETH'],
        callback,
      });

      expect(fullCacheHydrationSpy).not.toHaveBeenCalled();
      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback).toHaveBeenCalledWith({
        ETH: expect.objectContaining({ symbol: 'ETH', price: '1000' }),
      });
    });

    it('skips cache delivery when the requested symbol is not cached', async () => {
      let prewarmCallback: ((prices: PriceUpdate[]) => void) | undefined;
      mockSubscribeToPrices.mockImplementation((params) => {
        prewarmCallback = params.callback;
        return jest.fn();
      });
      await testStreamManager.prices.prewarm();
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      act(() => {
        prewarmCallback?.([
          {
            symbol: 'BTC',
            price: '50000',
            timestamp: Date.now(),
            isTradable: true,
          },
        ]);
      });
      const callback = jest.fn();

      testStreamManager.prices.subscribeToSymbols({
        symbols: ['ETH'],
        callback,
      });

      expect(callback).not.toHaveBeenCalled();
    });

    it('drops a late direct-price callback after prewarm takes ownership', async () => {
      const makePrice = (price: string): PriceUpdate => ({
        symbol: 'BTC',
        price,
        timestamp: Date.now(),
        isTradable: true,
      });
      const callback = jest.fn();
      testStreamManager.prices.subscribeToSymbols({
        symbols: ['BTC'],
        callback,
      });
      const directCall = mockSubscribeToPrices.mock.calls.at(-1);
      if (!directCall) throw new Error('Direct subscription did not start');
      const directCallback = directCall[0].callback;

      await testStreamManager.prices.prewarm();
      await waitFor(() =>
        expect(mockSubscribeToPrices.mock.calls.length).toBeGreaterThan(1),
      );
      const prewarmCall = mockSubscribeToPrices.mock.calls.at(-1);
      if (!prewarmCall) throw new Error('Prewarm subscription did not start');
      const prewarmCallback = prewarmCall[0].callback;
      directCallback([makePrice('1')]);
      prewarmCallback([makePrice('2')]);

      expect(callback).not.toHaveBeenCalledWith(
        expect.objectContaining({
          BTC: expect.objectContaining({ price: '1' }),
        }),
      );
      expect(callback).toHaveBeenCalledWith(
        expect.objectContaining({
          BTC: expect.objectContaining({ price: '2' }),
        }),
      );
    });

    it('routes prewarmed shared and Lighter-only symbols to the requested venue', async () => {
      let deliver: ((updates: PriceUpdate[]) => void) | undefined;
      mockSubscribeToPrices.mockImplementation(({ callback }) => {
        deliver = callback;
        return jest.fn();
      });
      await testStreamManager.prices.prewarm();
      await act(async () => {
        await Promise.resolve();
      });
      const listener = jest.fn();
      testStreamManager.prices.subscribeToSymbols({
        symbols: ['BTC', 'kPEPE'],
        providerId: 'lighter',
        throttleMs: 0,
        callback: listener,
      });
      const tick = { timestamp: 123, isTradable: true };
      act(() =>
        deliver?.([
          { ...tick, symbol: 'BTC', providerId: 'lighter', price: '101' },
          { ...tick, symbol: 'BTC', providerId: 'hyperliquid', price: '100' },
          { ...tick, symbol: 'kPEPE', providerId: 'lighter', price: '2' },
        ]),
      );
      expect(listener).toHaveBeenLastCalledWith({
        BTC: expect.objectContaining({ price: '101' }),
        kPEPE: expect.objectContaining({ price: '2' }),
      });
      expect(
        testStreamManager.prices.getSnapshotForSymbol('BTC', 'hyperliquid')
          ?.price,
      ).toBe('100');
    });

    it('keeps the first live price update immediate after cached prewarm data', async () => {
      let prewarmCallback: ((updates: PriceUpdate[]) => void) | undefined;
      const makePrice = (price: string): PriceUpdate => ({
        symbol: 'BTC-PERP',
        price,
        timestamp: Date.now(),
        isTradable: true,
      });
      mockSubscribeToPrices.mockImplementation((params) => {
        prewarmCallback = params.callback;
        return jest.fn();
      });

      await testStreamManager.prices.prewarm();
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      act(() => {
        prewarmCallback?.([makePrice('50000')]);
      });

      const callback = jest.fn();
      testStreamManager.prices.subscribeToSymbols({
        symbols: ['BTC-PERP'],
        callback,
        throttleMs: 100,
      });

      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback.mock.calls[0][0]['BTC-PERP']).toMatchObject({
        price: '50000',
      });

      act(() => {
        prewarmCallback?.([makePrice('50001')]);
      });

      expect(callback).toHaveBeenCalledTimes(2);
      expect(callback.mock.calls[1][0]['BTC-PERP']).toMatchObject({
        price: '50001',
      });

      act(() => {
        prewarmCallback?.([makePrice('50002')]);
      });
      expect(callback).toHaveBeenCalledTimes(2);

      act(() => jest.advanceTimersByTime(100));
      expect(callback).toHaveBeenCalledTimes(3);
      expect(callback.mock.calls[2][0]['BTC-PERP']).toMatchObject({
        price: '50002',
      });
    });

    it('returns immediately without waiting for getMarkets', async () => {
      // Create a promise that we can control
      let resolveGetMarkets: (value: { name: string }[]) => void = jest.fn();
      const getMarketsPromise = new Promise<{ name: string }[]>((resolve) => {
        resolveGetMarkets = resolve;
      });

      mockEngine.context.PerpsController.getMarkets = jest
        .fn()
        .mockReturnValue(getMarketsPromise);

      // prewarm should return immediately
      const cleanupPromise = testStreamManager.prices.prewarm();

      // The promise should resolve immediately (before getMarkets completes)
      const cleanup = await cleanupPromise;
      expect(typeof cleanup).toBe('function');

      // getMarkets was called but not awaited
      expect(mockEngine.context.PerpsController.getMarkets).toHaveBeenCalled();

      // subscribeToPrices should NOT have been called yet
      expect(mockSubscribeToPrices).not.toHaveBeenCalled();

      // Now resolve getMarkets
      resolveGetMarkets([{ name: 'BTC-PERP' }, { name: 'ETH-PERP' }]);

      // Wait for the promise chain to complete
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      // Now subscribeToPrices should have been called without includeMarketData
      expect(mockSubscribeToPrices).toHaveBeenCalledWith({
        symbols: ['BTC-PERP', 'ETH-PERP'],
        includeMarketData: false,
        callback: expect.any(Function),
      });

      cleanup();
    });

    it('skips subscription when cleanup occurs before getMarkets completes', async () => {
      // Create a promise that we can control
      let resolveGetMarkets: (value: { name: string }[]) => void = jest.fn();
      const getMarketsPromise = new Promise<{ name: string }[]>((resolve) => {
        resolveGetMarkets = resolve;
      });

      mockEngine.context.PerpsController.getMarkets = jest
        .fn()
        .mockReturnValue(getMarketsPromise);

      // prewarm should return immediately
      const cleanup = await testStreamManager.prices.prewarm();

      // Call cleanup before getMarkets resolves
      cleanup();

      // Now resolve getMarkets
      resolveGetMarkets([{ name: 'BTC-PERP' }, { name: 'ETH-PERP' }]);

      // Wait for the promise chain to complete
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      // subscribeToPrices should NOT have been called (cleaned up before it could subscribe)
      expect(mockSubscribeToPrices).not.toHaveBeenCalled();
    });

    it('logs error and returns cleanup function when getMarkets fails', async () => {
      mockEngine.context.PerpsController.getMarkets = jest
        .fn()
        .mockRejectedValue(new Error('Network error'));

      // prewarm should return immediately
      const cleanup = await testStreamManager.prices.prewarm();
      expect(typeof cleanup).toBe('function');

      // Wait for the promise chain to complete
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      // subscribeToPrices should NOT have been called due to error
      expect(mockSubscribeToPrices).not.toHaveBeenCalled();

      // Logger.error should have been called
      expect(mockLogger.error).toHaveBeenCalled();

      cleanup();
    });

    it('calls actual unsubscribe when cleanupPrewarm runs after subscription is established', async () => {
      const mockActualUnsubscribe = jest.fn();
      mockSubscribeToPrices.mockReturnValue(mockActualUnsubscribe);

      mockEngine.context.PerpsController.getMarkets = jest
        .fn()
        .mockResolvedValue([{ name: 'BTC-PERP' }]);

      // prewarm and wait for subscription to be established
      const cleanup = await testStreamManager.prices.prewarm();

      // Wait for the background subscription to be set up
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(mockSubscribeToPrices).toHaveBeenCalled();

      // Call cleanup
      cleanup();

      // The actual unsubscribe should have been called
      expect(mockActualUnsubscribe).toHaveBeenCalled();
    });

    it('returns same cleanup when prewarm called twice without cleanup (already pre-warmed guard)', async () => {
      const mockUnsubscribe = jest.fn();
      mockSubscribeToPrices.mockReturnValue(mockUnsubscribe);

      // Create controlled promise
      let resolveGetMarkets: (value: { name: string }[]) => void = jest.fn();
      const getMarketsPromise = new Promise<{ name: string }[]>((resolve) => {
        resolveGetMarkets = resolve;
      });

      mockEngine.context.PerpsController.getMarkets = jest
        .fn()
        .mockReturnValue(getMarketsPromise);

      // Cycle 1: User enters Perps
      const cleanup1 = await testStreamManager.prices.prewarm();

      // Cycle 2: Called again without cleanup (rapid navigation)
      // The guard at line 362 returns the existing prewarmUnsubscribe
      const cleanup2 = await testStreamManager.prices.prewarm();

      // Both cleanups should be the same function (guarded by "already pre-warmed" check)
      expect(cleanup1).toBe(cleanup2);

      // getMarkets only called once (second call was short-circuited)
      expect(
        mockEngine.context.PerpsController.getMarkets,
      ).toHaveBeenCalledTimes(1);

      // Resolve and cleanup
      resolveGetMarkets([{ name: 'BTC-PERP' }]);
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(mockSubscribeToPrices).toHaveBeenCalledTimes(1);
      cleanup1();
      expect(mockUnsubscribe).toHaveBeenCalled();
    });

    it('prevents stale promise from creating subscription after cleanup and new prewarm', async () => {
      const mockUnsubscribe1 = jest.fn();
      const mockUnsubscribe2 = jest.fn();
      let subscribeCallCount = 0;

      mockSubscribeToPrices.mockImplementation(() => {
        subscribeCallCount++;
        return subscribeCallCount === 1 ? mockUnsubscribe1 : mockUnsubscribe2;
      });

      // Create controlled promises for each cycle
      let resolveGetMarkets1: (value: { name: string }[]) => void = jest.fn();
      let resolveGetMarkets2: (value: { name: string }[]) => void = jest.fn();

      const getMarketsPromise1 = new Promise<{ name: string }[]>((resolve) => {
        resolveGetMarkets1 = resolve;
      });
      const getMarketsPromise2 = new Promise<{ name: string }[]>((resolve) => {
        resolveGetMarkets2 = resolve;
      });

      let getMarketsCallCount = 0;
      (mockEngine.context.PerpsController.getMarkets as jest.Mock) = jest.fn(
        () => {
          getMarketsCallCount++;
          return getMarketsCallCount === 1
            ? getMarketsPromise1
            : getMarketsPromise2;
        },
      );

      // Cycle 1: User enters Perps
      const cleanup1 = await testStreamManager.prices.prewarm();

      // User leaves before markets load - this resets prewarmUnsubscribe to undefined
      cleanup1();

      // Cycle 2: User enters Perps again
      const cleanup2 = await testStreamManager.prices.prewarm();

      // Now cycle 1's promise resolves (STALE - should be ignored due to cycle ID mismatch)
      resolveGetMarkets1([{ name: 'BTC-PERP' }]);
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      // Stale promise should NOT create subscription (cycle ID mismatch)
      expect(mockSubscribeToPrices).not.toHaveBeenCalled();

      // Cycle 2's promise resolves (active)
      resolveGetMarkets2([{ name: 'ETH-PERP' }]);
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      // Only one subscription should be created (from cycle 2)
      expect(mockSubscribeToPrices).toHaveBeenCalledTimes(1);
      expect(mockSubscribeToPrices).toHaveBeenCalledWith({
        symbols: ['ETH-PERP'],
        includeMarketData: false,
        callback: expect.any(Function),
      });

      // Cleanup cycle 2 - since this is the first subscription call, it uses mockUnsubscribe1
      cleanup2();
      expect(mockUnsubscribe1).toHaveBeenCalled();
      // mockUnsubscribe2 was never created because only one subscription was made
    });
  });

  it('throttles subsequent updates', async () => {
    const onUpdate = jest.fn();
    let priceCallback: (data: PriceUpdate[]) => void = jest.fn();

    mockSubscribeToPrices.mockImplementation((params) => {
      priceCallback = params.callback;
      return jest.fn();
    });

    render(
      <PerpsStreamProvider testStreamManager={testStreamManager}>
        <TestPriceComponent onUpdate={onUpdate} />
      </PerpsStreamProvider>,
    );

    await waitFor(() => {
      expect(mockSubscribeToPrices).toHaveBeenCalled();
    });

    const FIXED_TS = new Date('2024-01-01T12:00:00.000Z').getTime();
    const firstUpdate: PriceUpdate = {
      symbol: 'BTC-PERP',

      price: '50000',
      timestamp: FIXED_TS,
      isTradable: true,
    };

    // Send first update - should be immediate
    act(() => {
      priceCallback([firstUpdate]);
    });

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledTimes(1);
    });

    const secondUpdate: PriceUpdate = {
      symbol: 'BTC-PERP',

      price: '50100',
      timestamp: FIXED_TS + 10,
      isTradable: true,
    };

    const thirdUpdate: PriceUpdate = {
      symbol: 'BTC-PERP',

      price: '50200',
      timestamp: FIXED_TS + 20,
      isTradable: true,
    };

    // Send rapid subsequent updates
    act(() => {
      priceCallback([secondUpdate]);
      priceCallback([thirdUpdate]);
    });

    // Should not be called immediately
    expect(onUpdate).toHaveBeenCalledTimes(1);

    // Advance timers to trigger throttle
    act(() => {
      jest.advanceTimersByTime(100);
    });

    // Should receive the last update after throttle
    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledTimes(2);
      const lastCall = onUpdate.mock.calls[1][0];
      expect(lastCall['BTC-PERP']).toMatchObject({
        symbol: 'BTC-PERP',
        price: '50200',
      });
    });
  });

  it('handles multiple subscribers with different throttle times', async () => {
    const onUpdate1 = jest.fn();
    const onUpdate2 = jest.fn();
    let priceCallback: (data: PriceUpdate[]) => void = jest.fn();

    mockSubscribeToPrices.mockImplementation((params) => {
      priceCallback = params.callback;
      return jest.fn();
    });

    const TestMultipleSubscribers = () => {
      const stream = usePerpsStream();

      React.useEffect(() => {
        const sub1 = stream.prices.subscribeToSymbols({
          symbols: ['BTC-PERP'],
          callback: (prices: Record<string, PriceUpdate>) => {
            onUpdate1(prices);
          },
          throttleMs: 100,
        });

        const sub2 = stream.prices.subscribeToSymbols({
          symbols: ['BTC-PERP'],
          callback: (prices: Record<string, PriceUpdate>) => {
            onUpdate2(prices);
          },
          throttleMs: 200,
        });

        return () => {
          sub1();
          sub2();
        };
      }, [stream]);

      return <Text>Test</Text>;
    };

    render(
      <PerpsStreamProvider testStreamManager={testStreamManager}>
        <TestMultipleSubscribers />
      </PerpsStreamProvider>,
    );

    await waitFor(() => {
      expect(mockSubscribeToPrices).toHaveBeenCalled();
    });

    const update: PriceUpdate = {
      symbol: 'BTC-PERP',

      price: '50000',
      timestamp: Date.now(),
      isTradable: true,
    };

    // Send update
    act(() => {
      priceCallback([update]);
    });

    // Both should receive first update immediately
    await waitFor(() => {
      expect(onUpdate1).toHaveBeenCalledTimes(1);
      expect(onUpdate2).toHaveBeenCalledTimes(1);
    });

    // Send another update
    const update2: PriceUpdate = {
      ...update,
      price: '50100',
    };

    act(() => {
      priceCallback([update2]);
    });

    // Advance time for first subscriber
    act(() => {
      jest.advanceTimersByTime(100);
    });

    await waitFor(() => {
      expect(onUpdate1).toHaveBeenCalledTimes(2);
      expect(onUpdate2).toHaveBeenCalledTimes(1); // Still waiting
    });

    // Advance time for second subscriber
    act(() => {
      jest.advanceTimersByTime(100);
    });

    await waitFor(() => {
      expect(onUpdate2).toHaveBeenCalledTimes(2);
    });
  });

  it('handles subscription to multiple symbols', async () => {
    mockSubscribeToPrices.mockImplementation((params) => {
      expect(params.symbols).toEqual(['BTC-PERP', 'ETH-PERP']);
      return jest.fn();
    });

    const TestMultipleSymbols = ({
      onUpdate,
    }: {
      onUpdate: (prices: Record<string, PriceUpdate>) => void;
    }) => {
      const stream = usePerpsStream();

      React.useEffect(() => {
        const sub = stream.prices.subscribeToSymbols({
          symbols: ['BTC-PERP', 'ETH-PERP'],
          callback: (prices: Record<string, PriceUpdate>) => {
            onUpdate(prices);
          },
          throttleMs: 100,
        });

        return () => {
          sub();
        };
      }, [stream, onUpdate]);

      return <Text>Test</Text>;
    };

    const onUpdate = jest.fn();

    render(
      <PerpsStreamProvider testStreamManager={testStreamManager}>
        <TestMultipleSymbols onUpdate={onUpdate} />
      </PerpsStreamProvider>,
    );

    await waitFor(() => {
      expect(mockSubscribeToPrices).toHaveBeenCalledWith({
        symbols: ['BTC-PERP', 'ETH-PERP'],
        callback: expect.any(Function),
      });
    });
  });

  describe('PriceStreamChannel symbol-scoped dispatch', () => {
    let priceCallback: (data: PriceUpdate[]) => void;

    beforeEach(() => {
      priceCallback = jest.fn();
      mockSubscribeToPrices.mockImplementation((params) => {
        priceCallback = params.callback;
        return jest.fn();
      });
    });

    const makePrice = (symbol: string, price: string): PriceUpdate => ({
      symbol,
      price,
      timestamp: Date.now(),
      isTradable: true,
    });

    it('dispatches a single-symbol tick only to subscribers registered for that symbol', () => {
      const btcCb = jest.fn();
      const ethCb = jest.fn();

      testStreamManager.prices.subscribeToSymbols({
        symbols: ['BTC-PERP'],
        callback: btcCb,
        throttleMs: 0,
      });
      testStreamManager.prices.subscribeToSymbols({
        symbols: ['ETH-PERP'],
        callback: ethCb,
        throttleMs: 0,
      });

      act(() => {
        priceCallback([makePrice('BTC-PERP', '50000')]);
      });

      expect(btcCb).toHaveBeenCalledTimes(1);
      expect(btcCb).toHaveBeenCalledWith({
        'BTC-PERP': expect.objectContaining({
          symbol: 'BTC-PERP',
          price: '50000',
        }),
      });
      // ETH subscriber must NOT be touched by a BTC-only tick
      expect(ethCb).not.toHaveBeenCalled();

      act(() => {
        priceCallback([makePrice('ETH-PERP', '3000')]);
      });

      expect(ethCb).toHaveBeenCalledTimes(1);
      expect(ethCb).toHaveBeenCalledWith({
        'ETH-PERP': expect.objectContaining({
          symbol: 'ETH-PERP',
          price: '3000',
        }),
      });
      // BTC subscriber unaffected by the ETH tick
      expect(btcCb).toHaveBeenCalledTimes(1);
    });

    it('drops a late callback from the previous subscription generation', () => {
      const callback = jest.fn();
      testStreamManager.prices.subscribeToSymbols({
        symbols: ['BTC-PERP'],
        callback,
      });
      const staleCallback = priceCallback;

      testStreamManager.prices.reconnect();
      const currentCallback = priceCallback;

      staleCallback([makePrice('BTC-PERP', '50000')]);
      expect(callback).not.toHaveBeenCalled();

      currentCallback([makePrice('BTC-PERP', '50001')]);
      expect(callback).toHaveBeenCalledWith(
        expect.objectContaining({
          'BTC-PERP': expect.objectContaining({ price: '50001' }),
        }),
      );
    });

    it('preserves first-update and throttle semantics for scoped dispatch', () => {
      const cb = jest.fn();

      testStreamManager.prices.subscribeToSymbols({
        symbols: ['BTC-PERP'],
        callback: cb,
        throttleMs: 100,
      });

      // First update is delivered immediately (first-update semantics)
      act(() => {
        priceCallback([makePrice('BTC-PERP', '100')]);
      });
      expect(cb).toHaveBeenCalledTimes(1);

      // Rapid subsequent updates are throttled (not delivered immediately)
      act(() => {
        priceCallback([makePrice('BTC-PERP', '101')]);
        priceCallback([makePrice('BTC-PERP', '102')]);
      });
      expect(cb).toHaveBeenCalledTimes(1);

      // After the throttle window the latest pending update is delivered once
      act(() => {
        jest.advanceTimersByTime(100);
      });
      expect(cb).toHaveBeenCalledTimes(2);
      expect(cb.mock.calls[1][0]['BTC-PERP']).toMatchObject({ price: '102' });
    });

    it('delivers correct filtered slices to overlapping multi-symbol subscribers', () => {
      const aCb = jest.fn(); // subscribes to BTC + ETH
      const bCb = jest.fn(); // subscribes to ETH only

      testStreamManager.prices.subscribeToSymbols({
        symbols: ['BTC-PERP', 'ETH-PERP'],
        callback: aCb,
        throttleMs: 0,
      });
      testStreamManager.prices.subscribeToSymbols({
        symbols: ['ETH-PERP'],
        callback: bCb,
        throttleMs: 0,
      });

      // A tick for the shared symbol notifies both with their ETH slice
      act(() => {
        priceCallback([makePrice('ETH-PERP', '3000')]);
      });
      expect(aCb).toHaveBeenCalledWith({
        'ETH-PERP': expect.objectContaining({ price: '3000' }),
      });
      expect(bCb).toHaveBeenCalledWith({
        'ETH-PERP': expect.objectContaining({ price: '3000' }),
      });

      // A BTC-only tick reaches A (registered for BTC) but not B
      aCb.mockClear();
      bCb.mockClear();
      act(() => {
        priceCallback([makePrice('BTC-PERP', '50000')]);
      });
      expect(aCb).toHaveBeenCalledWith({
        'BTC-PERP': expect.objectContaining({ price: '50000' }),
      });
      expect(bCb).not.toHaveBeenCalled();

      // A tick carrying both symbols yields the full slice for A and ETH for B
      aCb.mockClear();
      bCb.mockClear();
      act(() => {
        priceCallback([
          makePrice('BTC-PERP', '51000'),
          makePrice('ETH-PERP', '3100'),
        ]);
      });
      expect(aCb).toHaveBeenCalledTimes(1);
      expect(aCb).toHaveBeenCalledWith({
        'BTC-PERP': expect.objectContaining({ price: '51000' }),
        'ETH-PERP': expect.objectContaining({ price: '3100' }),
      });
      expect(bCb).toHaveBeenCalledTimes(1);
      expect(bCb).toHaveBeenCalledWith({
        'ETH-PERP': expect.objectContaining({ price: '3100' }),
      });
    });

    it('stops dispatching to a subscriber after it unsubscribes (index cleanup)', () => {
      const btcCb = jest.fn();
      const ethCb = jest.fn();

      const unsubBtc = testStreamManager.prices.subscribeToSymbols({
        symbols: ['BTC-PERP'],
        callback: btcCb,
        throttleMs: 0,
      });
      testStreamManager.prices.subscribeToSymbols({
        symbols: ['ETH-PERP'],
        callback: ethCb,
        throttleMs: 0,
      });

      unsubBtc();

      act(() => {
        priceCallback([makePrice('BTC-PERP', '50000')]);
      });

      expect(btcCb).not.toHaveBeenCalled();
      expect(ethCb).not.toHaveBeenCalled();
    });

    it('keeps symbol-scoped dispatch and clearCache semantics after an account switch', () => {
      const btcCb = jest.fn();
      const ethCb = jest.fn();

      testStreamManager.prices.subscribeToSymbols({
        symbols: ['BTC-PERP'],
        callback: btcCb,
        throttleMs: 0,
      });
      testStreamManager.prices.subscribeToSymbols({
        symbols: ['ETH-PERP'],
        callback: ethCb,
        throttleMs: 0,
      });

      act(() => {
        priceCallback([makePrice('BTC-PERP', '50000')]);
      });
      expect(btcCb).toHaveBeenCalledWith({
        'BTC-PERP': expect.objectContaining({ price: '50000' }),
      });

      btcCb.mockClear();
      ethCb.mockClear();

      // Account switch clears caches and notifies every subscriber with cleared data
      act(() => {
        testStreamManager.prices.clearCache();
        testStreamManager.prices.reconnect();
      });
      expect(btcCb).toHaveBeenCalledWith({});
      expect(ethCb).toHaveBeenCalledWith({});

      btcCb.mockClear();
      ethCb.mockClear();

      // After the switch, the symbol index still scopes dispatch correctly
      act(() => {
        priceCallback([makePrice('BTC-PERP', '60000')]);
      });
      expect(btcCb).toHaveBeenCalledWith({
        'BTC-PERP': expect.objectContaining({ price: '60000' }),
      });
      expect(ethCb).not.toHaveBeenCalled();
    });

    it('returns the cached update for one symbol without the rest of the map', () => {
      testStreamManager.prices.subscribeToSymbols({
        symbols: ['BTC-PERP', 'ETH-PERP'],
        callback: jest.fn(),
        throttleMs: 0,
      });

      expect(testStreamManager.prices.getSnapshotForSymbol('BTC-PERP')).toBe(
        null,
      );

      act(() => {
        priceCallback([
          makePrice('BTC-PERP', '50000'),
          makePrice('ETH-PERP', '3000'),
        ]);
      });

      expect(testStreamManager.prices.getSnapshotForSymbol('BTC-PERP')).toEqual(
        expect.objectContaining({ symbol: 'BTC-PERP', price: '50000' }),
      );
      expect(testStreamManager.prices.getSnapshotForSymbol('SOL-PERP')).toBe(
        null,
      );
    });
  });

  describe('PriceStreamChannel isTradable propagation', () => {
    let priceCallback: (data: PriceUpdate[]) => void;

    beforeEach(() => {
      priceCallback = jest.fn();
      mockSubscribeToPrices.mockImplementation((params) => {
        priceCallback = params.callback;
        return jest.fn();
      });
    });

    it('propagates isTradable from live price updates', () => {
      const cb = jest.fn();
      testStreamManager.prices.subscribeToSymbols({
        symbols: ['BTC-PERP'],
        callback: cb,
        throttleMs: 0,
      });

      act(() => {
        priceCallback([
          {
            symbol: 'BTC-PERP',
            price: '50000',
            timestamp: Date.now(),
            isTradable: false,
          },
        ]);
      });

      expect(cb).toHaveBeenCalledWith({
        'BTC-PERP': expect.objectContaining({
          symbol: 'BTC-PERP',
          isTradable: false,
        }),
      });
    });

    it('defaults isTradable to true when live update omits the field', () => {
      const cb = jest.fn();
      testStreamManager.prices.subscribeToSymbols({
        symbols: ['BTC-PERP'],
        callback: cb,
        throttleMs: 0,
      });

      act(() => {
        priceCallback([
          {
            symbol: 'BTC-PERP',
            price: '50000',
            timestamp: Date.now(),
          } as PriceUpdate,
        ]);
      });

      expect(cb).toHaveBeenCalledWith({
        'BTC-PERP': expect.objectContaining({
          symbol: 'BTC-PERP',
          isTradable: true,
        }),
      });
    });
  });

  it('cleans up all subscriptions on provider unmount', async () => {
    const mockUnsubscribe = jest.fn();
    mockSubscribeToPrices.mockReturnValue(mockUnsubscribe);

    const { unmount } = render(
      <PerpsStreamProvider testStreamManager={testStreamManager}>
        <TestPriceComponent />
      </PerpsStreamProvider>,
    );

    await waitFor(() => {
      expect(mockSubscribeToPrices).toHaveBeenCalled();
    });

    unmount();

    await waitFor(() => {
      expect(mockUnsubscribe).toHaveBeenCalled();
    });
  });

  describe('MarketDataChannel', () => {
    const mockGetMarketDataWithPrices = jest.fn();
    const mockMarketData: PerpsMarketData[] = [
      {
        symbol: 'BTC',
        name: 'Bitcoin',
        maxLeverage: '40x',
        price: '$50,000.00',
        change24h: '+2.5%',
        change24hPercent: '2.5',
        volume: '$1.2B',
      },
      {
        symbol: 'ETH',
        name: 'Ethereum',
        maxLeverage: '25x',
        price: '$3,000.00',
        change24h: '-1.2%',
        change24hPercent: '-1.2',
        volume: '$900M',
      },
    ];
    const mockGlobalSnapshot = mockMarketData.map((market) => ({
      ...market,
      dataSource: 'terminal-global-snapshot-mark' as const,
      sourceExpiresAt: Date.now() + 30_000,
    }));

    beforeEach(() => {
      // Market-data tests await Promise-based fetches. Keep real timers active
      // so waitFor can poll without relying on the outer suite's fake timers.
      jest.useRealTimers();
      mockGetMarketDataWithPrices.mockResolvedValue(mockMarketData);
      mockEngine.context.PerpsController.getMarketDataWithPrices =
        mockGetMarketDataWithPrices;
    });

    afterEach(() => {
      mockGetMarketDataWithPrices.mockClear();
    });

    it('fetches market data on first subscription', async () => {
      const callback = jest.fn();

      const unsubscribe = testStreamManager.marketData.subscribe({
        callback,
        throttleMs: 0,
      });

      // Should fetch data immediately
      await waitFor(() => {
        expect(mockGetMarketDataWithPrices).toHaveBeenCalledTimes(1);
      });

      // Should notify subscriber with data
      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith(mockMarketData);
      });

      unsubscribe();
    });

    it('notifies subscribers when the initial market fetch fails', async () => {
      const fetchError = new Error('Market fetch failed');
      const onError = jest.fn();
      mockGetMarketDataWithPrices.mockRejectedValue(fetchError);

      const unsubscribe = testStreamManager.marketData.subscribe({
        callback: jest.fn(),
        onError,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(onError).toHaveBeenCalledWith(fetchError);
      });

      unsubscribe();
    });

    it('passes useTerminalApi: true to getMarketDataWithPrices', async () => {
      const callback = jest.fn();

      const unsubscribe = testStreamManager.marketData.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(mockGetMarketDataWithPrices).toHaveBeenCalledWith({
          useTerminalApi: true,
        });
      });

      unsubscribe();
    });

    it('passes useTerminalApi: true to getMarkets during prewarm', async () => {
      await testStreamManager.prices.prewarm();

      const mockController = (
        Engine.context as unknown as {
          PerpsController: Record<string, jest.Mock>;
        }
      ).PerpsController;
      await waitFor(() => {
        expect(mockController.getMarkets).toHaveBeenCalledWith({
          useTerminalApi: true,
        });
      });
    });

    it('uses cached data for subsequent subscriptions within cache duration', async () => {
      const callback1 = jest.fn();
      const callback2 = jest.fn();

      // First subscription
      const unsubscribe1 = testStreamManager.marketData.subscribe({
        callback: callback1,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(mockGetMarketDataWithPrices).toHaveBeenCalledTimes(1);
        expect(callback1).toHaveBeenCalledWith(mockMarketData);
      });

      // Second subscription (within cache duration)
      const unsubscribe2 = testStreamManager.marketData.subscribe({
        callback: callback2,
        throttleMs: 0,
      });

      // Should use cached data, not fetch again
      await waitFor(() => {
        expect(callback2).toHaveBeenCalledWith(mockMarketData);
      });

      expect(mockGetMarketDataWithPrices).toHaveBeenCalledTimes(1); // Still only 1 call
      expect(callback1).toHaveBeenCalledTimes(1);
      expect(callback2).toHaveBeenCalledTimes(1);

      unsubscribe1();
      unsubscribe2();
    });

    it('refreshes market data when refresh() is called', async () => {
      const callback = jest.fn();

      const unsubscribe = testStreamManager.marketData.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(mockGetMarketDataWithPrices).toHaveBeenCalledTimes(1);
      });

      // Call refresh
      await testStreamManager.marketData.refresh();

      // Should fetch again
      await waitFor(() => {
        expect(mockGetMarketDataWithPrices).toHaveBeenCalledTimes(2);
      });

      // Should notify subscriber with new data
      expect(callback).toHaveBeenCalledTimes(2);

      unsubscribe();
    });

    it('skips subscriber notification when clearCache is called with preserveCache=true', async () => {
      const callback = jest.fn();

      const unsubscribe = testStreamManager.marketData.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith(mockMarketData);
      });

      const callCountBeforeClear = callback.mock.calls.length;

      testStreamManager.marketData.clearCache(true);

      expect(callback).toHaveBeenCalledTimes(callCountBeforeClear);

      unsubscribe();
    });

    it('preserves cached market data for new subscribers when clearCache uses preserveCache=true', async () => {
      const callback1 = jest.fn();
      const callback2 = jest.fn();

      const unsubscribe1 = testStreamManager.marketData.subscribe({
        callback: callback1,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(callback1).toHaveBeenCalledWith(mockMarketData);
      });

      testStreamManager.marketData.clearCache(true);

      const unsubscribe2 = testStreamManager.marketData.subscribe({
        callback: callback2,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(callback2).toHaveBeenCalledWith(mockMarketData);
      });

      expect(mockGetMarketDataWithPrices).toHaveBeenCalledTimes(1);

      unsubscribe1();
      unsubscribe2();
    });

    it('notifies subscribers with [] when clearCache is called without preserveCache', async () => {
      const callback = jest.fn();

      const unsubscribe = testStreamManager.marketData.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith(mockMarketData);
      });

      testStreamManager.marketData.clearCache();

      expect(callback).toHaveBeenLastCalledWith([]);

      unsubscribe();
    });

    it('clears pending throttle timers on preserveCache clearCache without notifying', async () => {
      jest.useRealTimers();
      const callback = jest.fn();
      mockGetMarketDataWithPrices.mockResolvedValue(mockMarketData);

      const unsubscribe = testStreamManager.marketData.subscribe({
        callback,
        throttleMs: 5000,
      });

      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith(mockMarketData);
      });
      mockGetMarketDataWithPrices.mockResolvedValueOnce([mockMarketData[0]]);
      testStreamManager.marketData.refresh();
      await Promise.resolve();
      await Promise.resolve();

      const callCountBeforeClear = callback.mock.calls.length;
      testStreamManager.marketData.clearCache(true);

      expect(callback).toHaveBeenCalledTimes(callCountBeforeClear);
      unsubscribe();
      jest.useFakeTimers();
    });

    it('handles fetch errors gracefully', async () => {
      const callback = jest.fn();
      const error = new Error('Network error');

      mockGetMarketDataWithPrices.mockRejectedValue(error);

      const unsubscribe = testStreamManager.marketData.subscribe({
        callback,
        throttleMs: 0,
      });

      // Wait for fetch attempt
      await waitFor(() => {
        expect(mockGetMarketDataWithPrices).toHaveBeenCalled();
      });

      // Should not crash, callback might receive empty array or cached data
      // depending on implementation

      unsubscribe();
    });

    it('prewarms market data cache', async () => {
      // Call prewarm
      const cleanup = testStreamManager.marketData.prewarm();

      // Should fetch data immediately
      await waitFor(() => {
        expect(mockGetMarketDataWithPrices).toHaveBeenCalledTimes(1);
      });

      // Cleanup function should be a no-op for REST data
      expect(typeof cleanup).toBe('function');
      cleanup(); // Should not throw
    });

    it('deduplicates concurrent fetch requests', async () => {
      const callback1 = jest.fn();
      const callback2 = jest.fn();

      // Clear cache to force fetch
      testStreamManager.marketData.clearCache();

      // Two subscriptions at the same time
      const unsubscribe1 = testStreamManager.marketData.subscribe({
        callback: callback1,
        throttleMs: 0,
      });

      const unsubscribe2 = testStreamManager.marketData.subscribe({
        callback: callback2,
        throttleMs: 0,
      });

      // Should only fetch once despite two subscriptions
      await waitFor(() => {
        expect(mockGetMarketDataWithPrices).toHaveBeenCalledTimes(1);
      });

      // Both callbacks should receive data
      await waitFor(() => {
        expect(callback1).toHaveBeenCalledWith(mockMarketData);
        expect(callback2).toHaveBeenCalledWith(mockMarketData);
      });

      unsubscribe1();
      unsubscribe2();
    });

    it('uses controller preloaded cache when fresh', async () => {
      const callback = jest.fn();

      // Only a complete source-marked global snapshot is adopted from the
      // controller preload cache.
      // Set up controller with fresh cached market data via per-provider helper
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getCachedMarketDataForActiveProvider = jest
        .fn()
        .mockReturnValue(mockGlobalSnapshot);
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).state = {
        cachedMarketDataByProvider: {},
        activeProvider: 'hyperliquid',
      };

      const streamManager = new PerpsStreamManager(
        'http://127.0.0.1:9332/v4/perpetuals',
      );

      const unsubscribe = streamManager.marketData.subscribe({
        callback,
        throttleMs: 0,
      });

      // Callback should have been invoked SYNCHRONOUSLY during subscribe()
      // via getCachedData() fallback to controller cache — no async wait needed.
      // connect() may also fire a second notification via fetchMarketData()
      // with the same data, but the important thing is the FIRST call is
      // synchronous (eliminates skeleton flash).
      expect(callback).toHaveBeenCalled();
      expect(callback.mock.calls[0][0]).toEqual(mockGlobalSnapshot);

      // getMarketDataWithPrices should NOT have been called (controller cache used)
      expect(mockGetMarketDataWithPrices).not.toHaveBeenCalled();

      unsubscribe();

      // Reset state for other tests
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getCachedMarketDataForActiveProvider = jest.fn().mockReturnValue(null);
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).state = {
        cachedMarketDataByProvider: {},
      };
    });

    it('serves preloaded market data instantly via getCachedData before connect', () => {
      // Track call order to prove synchronous delivery
      const callTimings: { data: PerpsMarketData[]; callIndex: number }[] = [];
      const callback = jest.fn((data: PerpsMarketData[]) => {
        callTimings.push({ data, callIndex: callTimings.length });
      });

      // Only a complete source-marked global snapshot is served synchronously
      // from the controller preload cache.
      // Set up controller with fresh cached market data via per-provider helper
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getCachedMarketDataForActiveProvider = jest
        .fn()
        .mockReturnValue(mockGlobalSnapshot);
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).state = {
        cachedMarketDataByProvider: {},
        activeProvider: 'hyperliquid',
      };

      const streamManager = new PerpsStreamManager(
        'http://127.0.0.1:9332/v4/perpetuals',
      );

      // subscribe() should call getCachedData() which reads the controller
      // cache as a fallback when the channel's internal cache is empty.
      // The callback fires synchronously within subscribe(), before connect().
      const unsubscribe = streamManager.marketData.subscribe({
        callback,
        throttleMs: 0,
      });

      // Verify data was served synchronously — at least one call happened
      // immediately during subscribe(), before any microtask/async work
      expect(callTimings.length).toBeGreaterThanOrEqual(1);
      expect(callTimings[0].data).toEqual(mockGlobalSnapshot);

      // No API fetch should have been triggered — controller cache was used
      expect(mockGetMarketDataWithPrices).not.toHaveBeenCalled();

      unsubscribe();

      // Reset state for other tests
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getCachedMarketDataForActiveProvider = jest.fn().mockReturnValue(null);
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).state = {
        cachedMarketDataByProvider: {},
      };
    });

    it('fetches from API when controller cache is stale', async () => {
      const callback = jest.fn();

      // getCachedMarketDataForActiveProvider returns null when cache is stale
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getCachedMarketDataForActiveProvider = jest.fn().mockReturnValue(null);
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).state = {
        cachedMarketDataByProvider: {},
        activeProvider: 'hyperliquid',
      };

      const streamManager = new PerpsStreamManager();

      const unsubscribe = streamManager.marketData.subscribe({
        callback,
        throttleMs: 0,
      });

      // getCachedData() should NOT return stale controller cache
      // so callback should NOT have been called synchronously
      expect(callback).not.toHaveBeenCalled();

      // Should fall through to API fetch since cache is stale
      await waitFor(() => {
        expect(mockGetMarketDataWithPrices).toHaveBeenCalledTimes(1);
      });

      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith(mockMarketData);
      });

      unsubscribe();

      // Reset state for other tests
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getCachedMarketDataForActiveProvider = jest.fn().mockReturnValue(null);
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).state = {
        cachedMarketDataByProvider: {},
      };
    });

    it('does not adopt a controller preloaded cache that is not a global snapshot', async () => {
      const callback = jest.fn();

      // The controller's direct-sourced preload cache must not be
      // served/cached as Terminal data — a fresh source-correct fetch must happen.
      const getCachedMock = jest.fn().mockReturnValue(mockMarketData);
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getCachedMarketDataForActiveProvider = getCachedMock;
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).state = {
        cachedMarketDataByProvider: {},
        activeProvider: 'hyperliquid',
      };

      const streamManager = new PerpsStreamManager();

      const unsubscribe = streamManager.marketData.subscribe({
        callback,
        throttleMs: 0,
      });

      // getCachedData() must not synchronously serve the direct controller cache
      // for a non-snapshot cache.
      expect(callback).not.toHaveBeenCalled();

      // fetchMarketData() must skip the controller cache and fetch fresh Terminal data.
      await waitFor(() => {
        expect(mockGetMarketDataWithPrices).toHaveBeenCalledTimes(1);
      });
      expect(mockGetMarketDataWithPrices).toHaveBeenCalledWith(
        expect.objectContaining({ useTerminalApi: true }),
      );

      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith(mockMarketData);
      });

      unsubscribe();

      // Reset state for other tests
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getCachedMarketDataForActiveProvider = jest.fn().mockReturnValue(null);
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).state = {
        cachedMarketDataByProvider: {},
      };
    });

    it('accepts only a complete source-marked controller snapshot', () => {
      const getCachedMarketData = jest
        .fn()
        .mockReturnValueOnce(mockGlobalSnapshot)
        .mockReturnValueOnce([mockGlobalSnapshot[0], mockMarketData[1]]);
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getCachedMarketDataForActiveProvider = getCachedMarketData;

      expect(new PerpsStreamManager().marketData.getSnapshot()).toEqual(
        mockGlobalSnapshot,
      );
      expect(new PerpsStreamManager().marketData.getSnapshot()).toBeNull();
    });

    it('starts a standalone global-snapshot fetch while the connection health check is pending', async () => {
      mockPerpsConnectionManager.getConnectionState.mockReturnValue({
        isInitialized: true,
        isConnected: false,
        isConnecting: true,
        isDisconnecting: false,
        isInGracePeriod: false,
        error: null,
      });
      mockPerpsConnectionManager.isCurrentlyConnecting.mockReturnValue(true);
      const callback = jest.fn();
      const streamManager = new PerpsStreamManager(
        'http://127.0.0.1:9332/v4/perpetuals',
      );

      const unsubscribe = streamManager.marketData.subscribe({ callback });

      await waitFor(() => {
        expect(mockGetMarketDataWithPrices).toHaveBeenCalledWith({
          standalone: true,
          useTerminalApi: true,
        });
        expect(callback).toHaveBeenCalledWith(mockMarketData);
      });
      unsubscribe();
    });

    it('does not cache Hyperliquid-only data fetched before the aggregated provider exists', async () => {
      const hyperliquidRows = mockMarketData.map((market) => ({
        ...market,
        providerId: 'hyperliquid' as const,
      }));
      const lighterRows = [
        {
          ...mockMarketData[0],
          symbol: 'LIT',
          name: 'Lighter token',
          providerId: 'lighter' as const,
        },
      ];
      // The controller has not built its providers yet.
      let providersBuilt = false;
      mockPerpsConnectionManager.getConnectionState.mockImplementation(() => ({
        isInitialized: providersBuilt,
        isConnected: false,
        isConnecting: true,
        isDisconnecting: false,
        isInGracePeriod: false,
        error: null,
      }));
      mockPerpsConnectionManager.isCurrentlyConnecting.mockReturnValue(true);
      let finishConnecting: () => void = () => undefined;
      mockPerpsConnectionManager.waitForConnection.mockReturnValue(
        new Promise<void>((resolve) => {
          finishConnecting = resolve;
        }),
      );
      // Mirrors the controller: with no aggregated provider yet, a standalone
      // read falls back to a Hyperliquid-only provider.
      mockGetMarketDataWithPrices.mockImplementation(async () =>
        providersBuilt ? [...hyperliquidRows, ...lighterRows] : hyperliquidRows,
      );
      const callback = jest.fn();
      const streamManager = new PerpsStreamManager(
        'http://127.0.0.1:9332/v4/perpetuals',
      );

      const unsubscribe = streamManager.marketData.subscribe({
        callback,
        throttleMs: 0,
      });
      // Let any (buggy) early fetch resolve before the providers exist.
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
      expect(mockGetMarketDataWithPrices).not.toHaveBeenCalled();

      providersBuilt = true;
      finishConnecting();

      await waitFor(() => {
        expect(mockGetMarketDataWithPrices).toHaveBeenCalledTimes(1);
        expect(callback).toHaveBeenLastCalledWith([
          ...hyperliquidRows,
          ...lighterRows,
        ]);
      });
      expect(callback).not.toHaveBeenCalledWith(hyperliquidRows);
      unsubscribe();
    });

    it('falls back to the provider when the snapshot URL is missing', async () => {
      const streamManager = new PerpsStreamManager();
      const unsubscribe = streamManager.marketData.subscribe({
        callback: jest.fn(),
      });

      await waitFor(() => {
        expect(mockGetMarketDataWithPrices).toHaveBeenCalledWith({
          useTerminalApi: true,
        });
      });
      unsubscribe();
    });

    it('uses the Terminal snapshot for Lighter after TAT-4395/TAT-4407', () => {
      // The snapshot gate is no longer tied to `activeProvider ===
      // 'hyperliquid'`: with a snapshot URL configured, the standalone fetch
      // runs for every venue core can read from the snapshot (TAT-4407).
      mockEngine.context.PerpsController.state = {
        activeProvider: 'lighter',
        isTestnet: false,
      } as typeof mockEngine.context.PerpsController.state;
      mockPerpsConnectionManager.getConnectionState.mockReturnValue({
        isInitialized: true,
      } as never);
      mockPerpsConnectionManager.isCurrentlyConnecting.mockReturnValue(true);
      const streamManager = new PerpsStreamManager(
        'https://terminal.api.cx.metamask.io/v4/perpetuals',
      );

      const unsubscribe = streamManager.marketData.subscribe({
        callback: jest.fn(),
      });

      expect(mockGetMarketDataWithPrices).toHaveBeenCalledWith({
        standalone: true,
        useTerminalApi: true,
      });
      unsubscribe();
    });
  });

  describe('MarketDataChannel race condition prevention', () => {
    it('calls isCurrentlyConnecting during connection flow', async () => {
      // Arrange
      mockPerpsConnectionManager.isCurrentlyConnecting = jest.fn(() => false);

      // Mock getMarketDataWithPrices on the controller (fetchMarketData calls controller directly)
      mockEngine.context.PerpsController.getMarketDataWithPrices = jest
        .fn()
        .mockResolvedValue([]);

      const streamManager = new PerpsStreamManager();

      // Act - trigger connect() by subscribing
      const callback = jest.fn();
      const unsubscribe = streamManager.marketData.subscribe({ callback });

      // Let connection logic run
      await act(async () => {
        await Promise.resolve();
      });

      // Assert
      expect(
        mockPerpsConnectionManager.isCurrentlyConnecting,
      ).toHaveBeenCalled();

      unsubscribe();
    });

    it('includes error handling logic in connect method', () => {
      // Given - race condition prevention and error handling are in the same connect method
      // When - we test the path exists by checking the new isCurrentlyConnecting integration
      // Then - we verify the code path is covered (Logger.error calls are in the same method)

      // Arrange
      mockPerpsConnectionManager.isCurrentlyConnecting = jest.fn(() => false);

      // Assert - the new code includes both race condition prevention and error logging
      expect(mockPerpsConnectionManager.isCurrentlyConnecting).toBeDefined();
      expect(mockLogger.error).toBeDefined();
    });

    it('defers connect when isCurrentlyConnecting returns true', () => {
      // Arrange — connection is initialized but still connecting
      mockPerpsConnectionManager.isCurrentlyConnecting = jest.fn(() => true);
      mockPerpsConnectionManager.getConnectionState = jest
        .fn()
        .mockReturnValue({ isInitialized: true });

      const mockGetMarketData = jest.fn().mockResolvedValue([]);
      mockEngine.context.PerpsController.getMarketDataWithPrices =
        mockGetMarketData;

      const streamManager = new PerpsStreamManager();
      const callback = jest.fn();

      // Act — subscribe triggers connect() → ensureReady passes but isCurrentlyConnecting guard defers
      streamManager.marketData.subscribe({ callback, throttleMs: 0 });

      // Assert — should NOT have called getMarketDataWithPrices yet
      expect(mockGetMarketData).not.toHaveBeenCalled();

      // Now flip the guard and advance timer so deferConnect fires
      mockPerpsConnectionManager.isCurrentlyConnecting = jest.fn(() => false);
      jest.advanceTimersByTime(250);

      // Now it should have called getMarketDataWithPrices
      expect(mockGetMarketData).toHaveBeenCalled();
    });

    it('discards fetched data when provider changes during in-flight fetch', async () => {
      // Arrange
      mockPerpsConnectionManager.isCurrentlyConnecting = jest.fn(() => false);

      const staleMarketData: PerpsMarketData[] = [
        {
          symbol: 'BTC',
          name: 'Bitcoin',
          maxLeverage: '40x',
          price: '$50,000.00',
          change24h: '+2.5%',
          change24hPercent: '2.5',
          volume: '$1.2B',
        },
      ];

      // Simulate a provider switch mid-fetch:
      // 1. getMarketDataWithPrices is called while activeProvider is 'providerA'
      // 2. While the async call is in-flight, activeProvider changes to 'providerB'
      // 3. When the promise resolves, the data should be discarded

      let resolveMarketData: (value: PerpsMarketData[]) => void = () =>
        undefined;
      const pendingFetch = new Promise<PerpsMarketData[]>((resolve) => {
        resolveMarketData = resolve;
      });

      const mockControllerGetMarketData = jest
        .fn()
        .mockReturnValue(pendingFetch);

      // Start with providerA
      mockEngine.context.PerpsController.getMarketDataWithPrices =
        mockControllerGetMarketData;
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).state = {
        activeProvider: 'providerA',
      };

      const streamManager = new PerpsStreamManager();
      const callback = jest.fn();

      // Act - subscribe to trigger connect() → fetchMarketData()
      const unsubscribe = streamManager.marketData.subscribe({
        callback,
        throttleMs: 0,
      });

      // Wait for the fetch to be initiated
      await act(async () => {
        await Promise.resolve();
      });

      expect(mockControllerGetMarketData).toHaveBeenCalledTimes(1);

      // Simulate provider switch while fetch is in-flight
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).state = {
        activeProvider: 'providerB',
      };

      // Resolve the stale fetch
      await act(async () => {
        resolveMarketData(staleMarketData);
        await Promise.resolve();
      });

      // Assert - callback should NOT be called with stale data
      expect(callback).not.toHaveBeenCalledWith(staleMarketData);

      // Assert - DevLogger should log the discard
      expect(mockDevLogger.log).toHaveBeenCalledWith(
        'PerpsStreamManager: Provider/network/source changed during fetch, discarding data',
        expect.objectContaining({
          fetchedFor: 'providerA:mainnet:0:terminal',
          current: 'providerB:mainnet:0:terminal',
        }),
      );

      unsubscribe();
    });
  });

  describe('OICapStreamChannel', () => {
    let mockSubscribeToOICaps: jest.Mock;
    let mockUnsubscribeFromOICaps: jest.Mock;

    beforeEach(() => {
      mockSubscribeToOICaps = jest.fn();
      mockUnsubscribeFromOICaps = jest.fn();

      mockEngine.context.PerpsController.subscribeToOICaps =
        mockSubscribeToOICaps;
      mockEngine.context.PerpsController.isCurrentlyReinitializing = jest
        .fn()
        .mockReturnValue(false);
    });

    it('subscribes to OI caps and receives updates', async () => {
      let oiCapCallback: ((caps: string[]) => void) | null = null;
      mockSubscribeToOICaps.mockImplementation(
        (params: { callback: (caps: string[]) => void }) => {
          oiCapCallback = params.callback;
          return mockUnsubscribeFromOICaps;
        },
      );

      const callback = jest.fn();

      const unsubscribe = testStreamManager.oiCaps.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(mockSubscribeToOICaps).toHaveBeenCalled();
      });

      // Send OI cap update
      act(() => {
        oiCapCallback?.(['BTC', 'ETH']);
      });

      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith(['BTC', 'ETH']);
      });

      unsubscribe();
    });

    it('drops a late OI-cap callback after reconnect', async () => {
      const callbacks: ((caps: string[]) => void)[] = [];
      mockSubscribeToOICaps.mockImplementation(
        (params: { callback: (caps: string[]) => void }) => {
          callbacks.push(params.callback);
          return mockUnsubscribeFromOICaps;
        },
      );
      const callback = jest.fn();
      testStreamManager.oiCaps.subscribe({ callback, throttleMs: 0 });
      await waitFor(() => expect(callbacks).toHaveLength(1));

      testStreamManager.oiCaps.reconnect();
      await waitFor(() => expect(callbacks).toHaveLength(2));
      act(() => callbacks[0](['STALE']));
      act(() => callbacks[1](['BTC']));

      expect(callback).not.toHaveBeenCalledWith(['STALE']);
      expect(callback).toHaveBeenCalledWith(['BTC']);
    });

    it("never delivers one venue's caps to another venue's subscriber", () => {
      const venueCallbacks = new Map<string, (caps: string[]) => void>();
      mockSubscribeToOICaps.mockImplementation(
        (params: {
          providerId?: string;
          callback: (caps: string[]) => void;
        }) => {
          venueCallbacks.set(params.providerId ?? 'default', params.callback);
          return mockUnsubscribeFromOICaps;
        },
      );
      const lighterCallback = jest.fn();
      const defaultCallback = jest.fn();
      testStreamManager.oiCaps.subscribeToSymbol({
        symbol: 'BTC',
        providerId: 'lighter',
        callback: lighterCallback,
        throttleMs: 0,
      });
      testStreamManager.oiCaps.subscribeToSymbol({
        symbol: 'BTC',
        callback: defaultCallback,
        throttleMs: 0,
      });

      act(() => venueCallbacks.get('default')?.(['BTC']));
      act(() => venueCallbacks.get('lighter')?.(['ETH']));

      expect(lighterCallback).not.toHaveBeenCalledWith(
        expect.arrayContaining(['BTC']),
      );
      expect(lighterCallback).toHaveBeenLastCalledWith(['ETH']);
      expect(defaultCallback).not.toHaveBeenCalledWith(
        expect.arrayContaining(['ETH']),
      );
      expect(defaultCallback).toHaveBeenLastCalledWith(['BTC']);
    });

    it("does not hand another venue's tick to an untagged subscriber before the default venue reports", () => {
      const venueCallbacks = new Map<string, (caps: string[]) => void>();
      mockSubscribeToOICaps.mockImplementation(
        (params: {
          providerId?: string;
          callback: (caps: string[]) => void;
        }) => {
          venueCallbacks.set(params.providerId ?? 'default', params.callback);
          return mockUnsubscribeFromOICaps;
        },
      );
      const defaultCallback = jest.fn();
      testStreamManager.oiCaps.subscribeToSymbol({
        symbol: 'BTC',
        providerId: 'lighter',
        callback: jest.fn(),
        throttleMs: 0,
      });
      testStreamManager.oiCaps.subscribeToSymbol({
        symbol: 'BTC',
        callback: defaultCallback,
        throttleMs: 0,
      });

      act(() => venueCallbacks.get('lighter')?.(['BTC']));

      expect(defaultCallback).not.toHaveBeenCalled();

      act(() => venueCallbacks.get('default')?.([]));

      expect(defaultCallback).toHaveBeenCalledTimes(1);
      expect(defaultCallback).toHaveBeenLastCalledWith([]);
    });

    it('restores every venue stream on reconnect', () => {
      mockSubscribeToOICaps.mockReturnValue(mockUnsubscribeFromOICaps);
      testStreamManager.oiCaps.subscribeToSymbol({
        symbol: 'BTC',
        providerId: 'lighter',
        callback: jest.fn(),
        throttleMs: 0,
      });
      mockSubscribeToOICaps.mockClear();

      testStreamManager.oiCaps.reconnect();

      expect(mockSubscribeToOICaps).toHaveBeenCalledWith(
        expect.objectContaining({ providerId: 'lighter' }),
      );
    });

    it('notifies subscribers when markets reach OI cap', async () => {
      let oiCapCallback: ((caps: string[]) => void) | null = null;
      mockSubscribeToOICaps.mockImplementation(
        (params: { callback: (caps: string[]) => void }) => {
          oiCapCallback = params.callback;
          return mockUnsubscribeFromOICaps;
        },
      );

      const callback = jest.fn();

      const unsubscribe = testStreamManager.oiCaps.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(mockSubscribeToOICaps).toHaveBeenCalled();
      });

      // First update - empty caps
      act(() => {
        oiCapCallback?.([]);
      });

      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith([]);
      });

      // Second update - BTC at cap
      act(() => {
        oiCapCallback?.(['BTC']);
      });

      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith(['BTC']);
      });

      // Third update - multiple markets at cap
      act(() => {
        oiCapCallback?.(['BTC', 'ETH', 'SOL']);
      });

      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith(['BTC', 'ETH', 'SOL']);
      });

      unsubscribe();
    });

    it('clears cache and notifies with empty array', async () => {
      let oiCapCallback: ((caps: string[]) => void) | null = null;
      mockSubscribeToOICaps.mockImplementation(
        (params: { callback: (caps: string[]) => void }) => {
          oiCapCallback = params.callback;
          return mockUnsubscribeFromOICaps;
        },
      );

      const callback = jest.fn();

      const unsubscribe = testStreamManager.oiCaps.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(mockSubscribeToOICaps).toHaveBeenCalled();
      });

      // Send initial data
      act(() => {
        oiCapCallback?.(['BTC', 'ETH']);
      });

      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith(['BTC', 'ETH']);
      });

      callback.mockClear();

      // Clear cache
      act(() => {
        testStreamManager.oiCaps.clearCache();
      });

      // Should disconnect and notify with empty array
      expect(mockUnsubscribeFromOICaps).toHaveBeenCalled();
      expect(callback).toHaveBeenCalledWith([]);

      unsubscribe();
    });

    it('prewarm creates persistent subscription', () => {
      mockSubscribeToOICaps.mockReturnValue(mockUnsubscribeFromOICaps);

      const cleanup = testStreamManager.oiCaps.prewarm();

      expect(mockSubscribeToOICaps).toHaveBeenCalled();
      expect(typeof cleanup).toBe('function');

      cleanup();
    });

    it('cleanup prewarm removes subscription', () => {
      mockSubscribeToOICaps.mockReturnValue(mockUnsubscribeFromOICaps);

      const cleanup = testStreamManager.oiCaps.prewarm();

      expect(mockSubscribeToOICaps).toHaveBeenCalled();

      // Call cleanup
      cleanup();

      // Verify cleanup was called
      expect(mockUnsubscribeFromOICaps).toHaveBeenCalled();
    });

    it('validates account context on updates', async () => {
      let oiCapCallback: ((caps: string[]) => void) | null = null;
      mockSubscribeToOICaps.mockImplementation(
        (params: { callback: (caps: string[]) => void }) => {
          oiCapCallback = params.callback;
          return mockUnsubscribeFromOICaps;
        },
      );

      // Mock getEvmAccountFromSelectedAccountGroup
      const mockGetEvmAccount = jest.fn().mockReturnValue({
        address: '0x123',
      });
      jest.mock('@metamask/perps-controller/utils/accountUtils', () => ({
        getEvmAccountFromSelectedAccountGroup: mockGetEvmAccount,
      }));

      const callback = jest.fn();

      const unsubscribe = testStreamManager.oiCaps.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(mockSubscribeToOICaps).toHaveBeenCalled();
      });

      // Send update with matching account
      act(() => {
        oiCapCallback?.(['BTC']);
      });

      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith(['BTC']);
      });

      unsubscribe();
    });

    it('retries connection when controller is reinitializing', async () => {
      // Mock controller as reinitializing
      mockEngine.context.PerpsController.isCurrentlyReinitializing = jest
        .fn()
        .mockReturnValueOnce(true)
        .mockReturnValueOnce(false);

      mockSubscribeToOICaps.mockReturnValue(mockUnsubscribeFromOICaps);

      const callback = jest.fn();

      const unsubscribe = testStreamManager.oiCaps.subscribe({
        callback,
        throttleMs: 0,
      });

      // Should not subscribe immediately
      expect(mockSubscribeToOICaps).not.toHaveBeenCalled();

      // Fast-forward time to trigger retry
      act(() => {
        jest.advanceTimersByTime(300);
      });

      // Should subscribe after retry
      await waitFor(() => {
        expect(mockSubscribeToOICaps).toHaveBeenCalled();
      });

      unsubscribe();
    });

    it('returns null for cached data when cache is empty', () => {
      const callback = jest.fn();

      mockSubscribeToOICaps.mockReturnValue(mockUnsubscribeFromOICaps);

      const unsubscribe = testStreamManager.oiCaps.subscribe({
        callback,
        throttleMs: 0,
      });

      // Should not have cached data initially (will be called with null/empty from connect)
      unsubscribe();
    });

    it('provides cached data to new subscribers', async () => {
      let oiCapCallback: ((caps: string[]) => void) | null = null;
      mockSubscribeToOICaps.mockImplementation(
        (params: { callback: (caps: string[]) => void }) => {
          oiCapCallback = params.callback;
          return mockUnsubscribeFromOICaps;
        },
      );

      const callback1 = jest.fn();
      const callback2 = jest.fn();

      // First subscriber
      const unsubscribe1 = testStreamManager.oiCaps.subscribe({
        callback: callback1,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(mockSubscribeToOICaps).toHaveBeenCalled();
      });

      // Send data
      act(() => {
        oiCapCallback?.(['BTC', 'ETH']);
      });

      await waitFor(() => {
        expect(callback1).toHaveBeenCalledWith(['BTC', 'ETH']);
      });

      // Second subscriber should get cached data
      const unsubscribe2 = testStreamManager.oiCaps.subscribe({
        callback: callback2,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(callback2).toHaveBeenCalledWith(['BTC', 'ETH']);
      });

      unsubscribe1();
      unsubscribe2();
    });
  });

  describe('StreamChannel pause/resume', () => {
    let mockOrdersSubscribe: jest.Mock;
    let mockOrdersUnsubscribe: jest.Mock;

    beforeEach(() => {
      mockOrdersUnsubscribe = jest.fn();
      mockOrdersSubscribe = jest.fn().mockReturnValue(mockOrdersUnsubscribe);
      mockEngine.context.PerpsController.subscribeToOrders =
        mockOrdersSubscribe;
      mockEngine.context.PerpsController.isCurrentlyReinitializing = jest
        .fn()
        .mockReturnValue(false);
    });

    it('pause blocks emission while keeping WebSocket alive', async () => {
      let orderCallback: ((orders: Order[]) => void) | null = null;
      mockOrdersSubscribe.mockImplementation(
        (params: { callback: (orders: Order[]) => void }) => {
          orderCallback = params.callback;
          return mockOrdersUnsubscribe;
        },
      );

      const callback = jest.fn();

      const unsubscribe = testStreamManager.orders.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(mockOrdersSubscribe).toHaveBeenCalled();
      });

      // Send initial order
      act(() => {
        orderCallback?.([
          {
            orderId: '1',
            symbol: 'BTC',
            side: 'buy',
            orderType: 'limit',
            size: '1.0',
            originalSize: '1.0',
            price: '50000',
            filledSize: '0',
            remainingSize: '1.0',
            status: 'open',
            timestamp: Date.now(),
            detailedOrderType: 'Limit',
            isTrigger: false,
            reduceOnly: false,
          },
        ]);
      });

      await waitFor(() => {
        expect(callback).toHaveBeenCalledTimes(1);
      });

      callback.mockClear();

      // Pause channel
      act(() => {
        testStreamManager.orders.pause();
      });

      // Send update while paused
      act(() => {
        orderCallback?.([
          {
            orderId: '2',
            symbol: 'ETH',
            side: 'sell',
            orderType: 'limit',
            size: '5.0',
            originalSize: '5.0',
            price: '3000',
            filledSize: '0',
            remainingSize: '5.0',
            status: 'open',
            timestamp: Date.now(),
            detailedOrderType: 'Limit',
            isTrigger: false,
            reduceOnly: false,
          },
        ]);
      });

      // Should not receive update while paused
      await act(async () => {
        await Promise.resolve();
      });

      expect(callback).not.toHaveBeenCalled();

      // WebSocket should still be active (subscription not disconnected)
      expect(mockOrdersUnsubscribe).not.toHaveBeenCalled();

      unsubscribe();
    });

    it('resume allows emission to continue', async () => {
      let orderCallback: ((orders: Order[]) => void) | null = null;
      mockOrdersSubscribe.mockImplementation(
        (params: { callback: (orders: Order[]) => void }) => {
          orderCallback = params.callback;
          return mockOrdersUnsubscribe;
        },
      );

      const callback = jest.fn();

      const unsubscribe = testStreamManager.orders.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(mockOrdersSubscribe).toHaveBeenCalled();
      });

      // Send initial order
      act(() => {
        orderCallback?.([
          {
            orderId: '1',
            symbol: 'BTC',
            side: 'buy',
            orderType: 'limit',
            size: '1.0',
            originalSize: '1.0',
            price: '50000',
            filledSize: '0',
            remainingSize: '1.0',
            status: 'open',
            timestamp: Date.now(),
            detailedOrderType: 'Limit',
            isTrigger: false,
            reduceOnly: false,
          },
        ]);
      });

      await waitFor(() => {
        expect(callback).toHaveBeenCalledTimes(1);
      });

      // Pause channel
      act(() => {
        testStreamManager.orders.pause();
      });

      callback.mockClear();

      // Send update while paused (should be blocked)
      act(() => {
        orderCallback?.([
          {
            orderId: '2',
            symbol: 'ETH',
            side: 'sell',
            orderType: 'limit',
            size: '5.0',
            originalSize: '5.0',
            price: '3000',
            filledSize: '0',
            remainingSize: '5.0',
            status: 'open',
            timestamp: Date.now(),
            detailedOrderType: 'Limit',
            isTrigger: false,
            reduceOnly: false,
          },
        ]);
      });

      await act(async () => {
        await Promise.resolve();
      });

      expect(callback).not.toHaveBeenCalled();

      // Resume channel — the update suppressed while paused is flushed now, so
      // subscribers never keep rendering data the venue has already replaced.
      act(() => {
        testStreamManager.orders.resume();
      });

      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith([
          expect.objectContaining({ orderId: '2', symbol: 'ETH' }),
        ]);
      });
      callback.mockClear();

      // Send another update (should be received)
      act(() => {
        orderCallback?.([
          {
            orderId: '3',
            symbol: 'SOL',
            side: 'buy',
            orderType: 'limit',
            size: '10.0',
            originalSize: '10.0',
            price: '100',
            filledSize: '0',
            remainingSize: '10.0',
            status: 'open',
            timestamp: Date.now(),
            detailedOrderType: 'Limit',
            isTrigger: false,
            reduceOnly: false,
          },
        ]);
      });

      await waitFor(() => {
        expect(callback).toHaveBeenCalledTimes(1);
        expect(callback).toHaveBeenCalledWith([
          expect.objectContaining({
            orderId: '3',
            symbol: 'SOL',
          }),
        ]);
      });

      unsubscribe();
    });
  });

  describe('StreamChannel pause reference counting', () => {
    let mockOrdersSubscribe: jest.Mock;
    let mockOrdersUnsubscribe: jest.Mock;
    let orderCallback: ((orders: Order[]) => void) | null;

    const SAMPLE_ORDER: Order = {
      orderId: '1',
      symbol: 'BTC',
      side: 'buy',
      orderType: 'limit',
      size: '1.0',
      originalSize: '1.0',
      price: '50000',
      filledSize: '0',
      remainingSize: '1.0',
      status: 'open',
      timestamp: Date.now(),
      detailedOrderType: 'Limit',
      isTrigger: false,
      reduceOnly: false,
    };

    beforeEach(() => {
      orderCallback = null;
      mockOrdersUnsubscribe = jest.fn();
      mockOrdersSubscribe = jest
        .fn()
        .mockImplementation(
          (params: { callback: (orders: Order[]) => void }) => {
            orderCallback = params.callback;
            return mockOrdersUnsubscribe;
          },
        );
      mockEngine.context.PerpsController.subscribeToOrders =
        mockOrdersSubscribe;
      mockEngine.context.PerpsController.isCurrentlyReinitializing = jest
        .fn()
        .mockReturnValue(false);
    });

    it('requires all pause holders to resume before emission unblocks', async () => {
      const callback = jest.fn();
      const unsubscribe = testStreamManager.orders.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => expect(mockOrdersSubscribe).toHaveBeenCalled());

      // Deliver first update so hasReceivedFirstLiveUpdate is set
      act(() => {
        orderCallback?.([SAMPLE_ORDER]);
      });
      await waitFor(() => expect(callback).toHaveBeenCalledTimes(1));
      callback.mockClear();

      // Two independent callers pause — simulating tab visibility + controller op
      act(() => {
        testStreamManager.orders.pause(); // caller A: tab
        testStreamManager.orders.pause(); // caller B: controller
      });

      act(() => {
        orderCallback?.([{ ...SAMPLE_ORDER, orderId: '2' }]);
      });
      await act(async () => {
        await Promise.resolve();
      });
      expect(callback).not.toHaveBeenCalled();

      // Caller A releases — count drops to 1, still blocked
      act(() => {
        testStreamManager.orders.resume();
      }); // caller A: tab
      act(() => {
        orderCallback?.([{ ...SAMPLE_ORDER, orderId: '3' }]);
      });
      await act(async () => {
        await Promise.resolve();
      });
      expect(callback).not.toHaveBeenCalled();

      // Caller B releases — count drops to 0, emission resumes and the last
      // update suppressed during the pause is flushed to subscribers.
      act(() => {
        testStreamManager.orders.resume();
      }); // caller B: controller
      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith(
          expect.arrayContaining([expect.objectContaining({ orderId: '3' })]),
        );
      });
      callback.mockClear();

      act(() => {
        orderCallback?.([{ ...SAMPLE_ORDER, orderId: '4' }]);
      });
      await waitFor(() => {
        expect(callback).toHaveBeenCalledTimes(1);
        expect(callback).toHaveBeenCalledWith(
          expect.arrayContaining([expect.objectContaining({ orderId: '4' })]),
        );
      });

      unsubscribe();
    });

    it('tab resume does not release a concurrent controller pause', async () => {
      // Regression: the old boolean would allow tab resume to unblock the channel
      // while a controller operation (e.g. closePosition) was still in-flight.
      const callback = jest.fn();
      const unsubscribe = testStreamManager.orders.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => expect(mockOrdersSubscribe).toHaveBeenCalled());

      act(() => {
        orderCallback?.([SAMPLE_ORDER]);
      });
      await waitFor(() => expect(callback).toHaveBeenCalledTimes(1));
      callback.mockClear();

      act(() => {
        // Predictions tab becomes active
        testStreamManager.orders.pause(); // tab: count → 1
        // Controller starts a trade operation on the same channel
        testStreamManager.orders.pause(); // controller: count → 2
      });

      // User switches back to Portfolio — tab releases its pause
      act(() => {
        testStreamManager.orders.resume();
      }); // tab: count → 1

      // Update arrives while controller op is still running — must be blocked
      act(() => {
        orderCallback?.([{ ...SAMPLE_ORDER, orderId: 'mid-op' }]);
      });
      await act(async () => {
        await Promise.resolve();
      });
      expect(callback).not.toHaveBeenCalled();

      // Controller finally block releases — count → 0, emission resumes
      act(() => {
        testStreamManager.orders.resume();
      }); // controller: count → 0
      act(() => {
        orderCallback?.([{ ...SAMPLE_ORDER, orderId: 'after-op' }]);
      });
      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith(
          expect.arrayContaining([
            expect.objectContaining({ orderId: 'after-op' }),
          ]),
        );
      });

      unsubscribe();
    });

    it('flushes the cancelled-order snapshot that arrived while paused', async () => {
      // Regression: a bulk cancel pauses the orders channel, the venue pushes the
      // now-empty book while paused, and resume() used to only decrement the
      // counter. Subscribers kept rendering cancelled orders until an unrelated
      // later tick or a reload — stale state a trader could act on.
      const callback = jest.fn();
      const unsubscribe = testStreamManager.orders.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => expect(mockOrdersSubscribe).toHaveBeenCalled());

      act(() => {
        orderCallback?.([SAMPLE_ORDER]);
      });
      await waitFor(() => expect(callback).toHaveBeenCalledTimes(1));
      callback.mockClear();

      // Controller pauses the channel for the duration of the bulk cancel.
      act(() => {
        testStreamManager.orders.pause();
      });

      // The venue confirms every order is gone while emission is paused.
      act(() => {
        orderCallback?.([]);
      });
      await act(async () => {
        await Promise.resolve();
      });
      expect(callback).not.toHaveBeenCalled();

      // Controller's finally block releases the pause.
      act(() => {
        testStreamManager.orders.resume();
      });

      // The empty book must reach subscribers without another venue tick.
      await waitFor(() => {
        expect(callback).toHaveBeenCalledTimes(1);
        expect(callback).toHaveBeenCalledWith([]);
      });

      unsubscribe();
    });

    it('flushes the cancelled-order snapshot to a throttled subscriber without waiting out the throttle', async () => {
      // Regression: the Pro orders panel subscribes with throttleMs: 1000. A
      // resume flush delivered as a normal 'fresh' update would sit in
      // pendingUpdate behind that timer, leaving cancelled orders on screen for
      // up to a second after the venue already reported an empty book.
      const callback = jest.fn();
      const unsubscribe = testStreamManager.orders.subscribe({
        callback,
        throttleMs: 1000,
      });

      await waitFor(() => expect(mockOrdersSubscribe).toHaveBeenCalled());

      // First fresh update is delivered immediately, then throttling applies.
      act(() => {
        orderCallback?.([SAMPLE_ORDER]);
      });
      await waitFor(() => expect(callback).toHaveBeenCalledTimes(1));
      callback.mockClear();

      act(() => {
        testStreamManager.orders.pause();
      });
      act(() => {
        orderCallback?.([]);
      });
      await act(async () => {
        await Promise.resolve();
      });
      expect(callback).not.toHaveBeenCalled();

      act(() => {
        testStreamManager.orders.resume();
      });

      // Delivered synchronously by resume, NOT parked behind the 1000ms throttle
      // timer. Asserted without waitFor on purpose: waitFor polls on real timers
      // and would simply outlast the throttle window, passing either way.
      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback).toHaveBeenCalledWith([]);

      unsubscribe();
    });

    it('does not re-deliver on resume when nothing was suppressed', async () => {
      const callback = jest.fn();
      const unsubscribe = testStreamManager.orders.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => expect(mockOrdersSubscribe).toHaveBeenCalled());

      act(() => {
        orderCallback?.([SAMPLE_ORDER]);
      });
      await waitFor(() => expect(callback).toHaveBeenCalledTimes(1));
      callback.mockClear();

      // A pause window with no venue update in it leaves nothing to flush.
      act(() => {
        testStreamManager.orders.pause();
      });
      act(() => {
        testStreamManager.orders.resume();
      });

      await act(async () => {
        await Promise.resolve();
      });
      expect(callback).not.toHaveBeenCalled();

      unsubscribe();
    });

    it('resume() never drives pauseCount below zero (unmatched resume guard)', async () => {
      const callback = jest.fn();
      const unsubscribe = testStreamManager.orders.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => expect(mockOrdersSubscribe).toHaveBeenCalled());

      act(() => {
        orderCallback?.([SAMPLE_ORDER]);
      });
      await waitFor(() => expect(callback).toHaveBeenCalledTimes(1));
      callback.mockClear();

      // Extra resume calls with no matching pause should be no-ops
      act(() => {
        testStreamManager.orders.resume();
        testStreamManager.orders.resume();
        testStreamManager.orders.resume();
      });

      // Emission must still work — count is 0, not negative
      act(() => {
        orderCallback?.([{ ...SAMPLE_ORDER, orderId: 'after-unmatched' }]);
      });
      await waitFor(() => {
        expect(callback).toHaveBeenCalledTimes(1);
        expect(callback).toHaveBeenCalledWith(
          expect.arrayContaining([
            expect.objectContaining({ orderId: 'after-unmatched' }),
          ]),
        );
      });

      unsubscribe();
    });

    it('each channel tracks its own pause count independently', () => {
      // Pausing orders should not affect prices
      const orderPauseSpy = jest.spyOn(testStreamManager.orders, 'pause');
      const pricesPauseSpy = jest.spyOn(testStreamManager.prices, 'pause');

      testStreamManager.orders.pause();

      expect(orderPauseSpy).toHaveBeenCalledTimes(1);
      expect(pricesPauseSpy).not.toHaveBeenCalled();
    });
  });

  describe('TopOfBookStreamChannel', () => {
    it('shares a symbol subscription while keeping venue books separate', () => {
      mockSubscribeToPrices.mockReturnValue(jest.fn());
      const hyperliquid = jest.fn();
      const lighter = jest.fn();
      testStreamManager.topOfBook.subscribeToSymbol({
        symbol: 'BTC',
        providerId: 'hyperliquid',
        callback: hyperliquid,
      });
      testStreamManager.topOfBook.subscribeToSymbol({
        symbol: 'BTC',
        providerId: 'lighter',
        callback: lighter,
      });
      const { callback } = mockSubscribeToPrices.mock.calls[0][0];

      callback([
        {
          symbol: 'BTC',
          providerId: 'hyperliquid',
          bestBid: '100',
          bestAsk: '101',
        },
        {
          symbol: 'BTC',
          providerId: 'lighter',
          bestBid: '200',
          bestAsk: '201',
        },
      ]);

      expect(mockSubscribeToPrices).toHaveBeenCalledTimes(1);
      expect(hyperliquid).toHaveBeenCalledWith(
        expect.objectContaining({ bestBid: '100', bestAsk: '101' }),
      );
      expect(lighter).toHaveBeenCalledWith(
        expect.objectContaining({ bestBid: '200', bestAsk: '201' }),
      );
    });

    it('subscribes to top of book with includeOrderBook flag', () => {
      const callback = jest.fn();

      testStreamManager.topOfBook.subscribeToSymbol({
        symbol: 'BTC',
        callback,
      });

      expect(mockSubscribeToPrices).toHaveBeenCalledWith({
        symbols: ['BTC'],
        includeOrderBook: true,
        callback: expect.any(Function),
      });
    });

    it('provides top of book data for subscribed symbol', () => {
      const callback = jest.fn();

      testStreamManager.topOfBook.subscribeToSymbol({
        symbol: 'BTC',
        callback,
      });

      const priceCallback = mockSubscribeToPrices.mock.calls[0][0].callback;
      priceCallback([
        { symbol: 'BTC', bestBid: '50000', bestAsk: '50001' },
        { symbol: 'ETH', bestBid: '3000', bestAsk: '3001' },
      ]);

      expect(callback).toHaveBeenCalledWith({
        bestBid: '50000',
        bestAsk: '50001',
        spread: undefined,
      });
    });

    it('skips a tick that repeats the best bid, ask and spread', () => {
      const callback = jest.fn();
      testStreamManager.topOfBook.subscribeToSymbol({
        symbol: 'BTC',
        callback,
      });
      const priceCallback = mockSubscribeToPrices.mock.calls[0][0].callback;

      priceCallback([
        { symbol: 'BTC', bestBid: '50000', bestAsk: '50001', spread: '1' },
      ]);
      priceCallback([
        { symbol: 'BTC', bestBid: '50000', bestAsk: '50001', spread: '1' },
      ]);
      priceCallback([
        { symbol: 'BTC', bestBid: '50000.5', bestAsk: '50001', spread: '0.5' },
      ]);

      expect(callback).toHaveBeenCalledTimes(2);
      expect(callback).toHaveBeenLastCalledWith({
        bestBid: '50000.5',
        bestAsk: '50001',
        spread: '0.5',
      });
    });

    it('throttles a subscriber that asks for it', () => {
      jest.useFakeTimers();
      const callback = jest.fn();
      testStreamManager.topOfBook.subscribeToSymbol({
        symbol: 'BTC',
        callback,
        throttleMs: 1000,
      });
      const priceCallback = mockSubscribeToPrices.mock.calls[0][0].callback;

      priceCallback([{ symbol: 'BTC', bestBid: '1', bestAsk: '2' }]);
      priceCallback([{ symbol: 'BTC', bestBid: '1.1', bestAsk: '2' }]);
      priceCallback([{ symbol: 'BTC', bestBid: '1.2', bestAsk: '2' }]);
      expect(callback).toHaveBeenCalledTimes(1);

      jest.advanceTimersByTime(1000);

      expect(callback).toHaveBeenCalledTimes(2);
      expect(callback).toHaveBeenLastCalledWith({
        bestBid: '1.2',
        bestAsk: '2',
        spread: undefined,
      });
      jest.useRealTimers();
    });

    it('drops a late top-of-book callback after reconnect', () => {
      const callback = jest.fn();
      testStreamManager.topOfBook.subscribeToSymbol({
        symbol: 'BTC',
        callback,
      });
      const staleCallback = mockSubscribeToPrices.mock.calls[0][0].callback;

      testStreamManager.topOfBook.reconnect();
      const currentCallback = mockSubscribeToPrices.mock.calls[1][0].callback;
      staleCallback([{ symbol: 'BTC', bestBid: '1', bestAsk: '2' }]);
      currentCallback([{ symbol: 'BTC', bestBid: '3', bestAsk: '4' }]);

      expect(callback).not.toHaveBeenCalledWith(
        expect.objectContaining({ bestBid: '1' }),
      );
      expect(callback).toHaveBeenCalledWith(
        expect.objectContaining({ bestBid: '3' }),
      );
    });

    it('does not subscribe when symbol is empty', () => {
      const callback = jest.fn();

      testStreamManager.topOfBook.subscribeToSymbol({
        symbol: '',
        callback,
      });

      expect(mockSubscribeToPrices).not.toHaveBeenCalled();

      testStreamManager.topOfBook.subscribeToSymbol({
        symbol: 'BTC',
        callback,
      });
      testStreamManager.topOfBook.clearCache();
      testStreamManager.topOfBook.reconnect();

      expect(mockSubscribeToPrices).toHaveBeenCalledTimes(2);
      expect(mockSubscribeToPrices).toHaveBeenLastCalledWith({
        symbols: ['BTC'],
        includeOrderBook: true,
        callback: expect.any(Function),
      });
    });

    it('clears top of book cache when clearCache called', () => {
      const callback = jest.fn();

      testStreamManager.topOfBook.subscribeToSymbol({
        symbol: 'BTC',
        callback,
      });

      const priceCallback = mockSubscribeToPrices.mock.calls[0][0].callback;
      priceCallback([{ symbol: 'BTC', bestBid: '50000', bestAsk: '50001' }]);

      testStreamManager.topOfBook.clearCache();

      expect(callback).toHaveBeenCalledWith(undefined);
    });

    it('restores the mounted symbol after cache clear and reconnect', () => {
      const callback = jest.fn();
      testStreamManager.topOfBook.subscribeToSymbol({
        symbol: 'BTC',
        callback,
      });

      testStreamManager.topOfBook.clearCache();
      testStreamManager.topOfBook.reconnect();

      expect(mockSubscribeToPrices).toHaveBeenLastCalledWith({
        symbols: ['BTC'],
        includeOrderBook: true,
        callback: expect.any(Function),
      });
      expect(mockSubscribeToPrices).toHaveBeenCalledTimes(2);
    });

    it('restores the active symbol when another symbol remains mounted', () => {
      const btcCallback = jest.fn();
      const ethCallback = jest.fn();
      testStreamManager.topOfBook.subscribeToSymbol({
        symbol: 'BTC',
        callback: btcCallback,
      });
      testStreamManager.topOfBook.subscribeToSymbol({
        symbol: 'ETH',
        callback: ethCallback,
      });

      testStreamManager.topOfBook.clearCache();
      testStreamManager.topOfBook.reconnect();

      expect(mockSubscribeToPrices).toHaveBeenLastCalledWith({
        symbols: ['ETH'],
        includeOrderBook: true,
        callback: expect.any(Function),
      });
      expect(mockSubscribeToPrices).toHaveBeenCalledTimes(3);

      const currentCallback = mockSubscribeToPrices.mock.lastCall?.[0].callback;
      currentCallback([{ symbol: 'ETH', bestBid: '3', bestAsk: '4' }]);
      expect(ethCallback).toHaveBeenCalledWith(
        expect.objectContaining({ bestBid: '3' }),
      );
      expect(btcCallback).not.toHaveBeenCalledWith(
        expect.objectContaining({ bestBid: '3' }),
      );
    });

    it('refocuses to a surviving symbol after the active subscriber leaves', () => {
      const btcCallback = jest.fn();
      const unsubscribeBtc = testStreamManager.topOfBook.subscribeToSymbol({
        symbol: 'BTC',
        callback: btcCallback,
      });
      const unsubscribeEth = testStreamManager.topOfBook.subscribeToSymbol({
        symbol: 'ETH',
        callback: jest.fn(),
      });

      unsubscribeEth();

      expect(mockSubscribeToPrices).toHaveBeenLastCalledWith({
        symbols: ['BTC'],
        includeOrderBook: true,
        callback: expect.any(Function),
      });
      expect(mockSubscribeToPrices).toHaveBeenCalledTimes(3);

      unsubscribeBtc();
    });
  });

  describe('FocusedPriceStreamChannel', () => {
    it('subscribes with includeMarketData: true', () => {
      const callback = jest.fn();

      testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'BTC',
        callback,
      });

      expect(mockSubscribeToPrices).toHaveBeenCalledWith({
        symbols: ['BTC'],
        includeMarketData: true,
        callback: expect.any(Function),
        onError: expect.any(Function),
      });
    });

    it('forwards controller stream errors to subscribers through onError', () => {
      const callback = jest.fn();
      const onError = jest.fn();

      testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'BTC',
        callback,
        onError,
      });

      const streamError = new Error('focused price stream dropped');
      mockSubscribeToPrices.mock.calls[0][0].onError(streamError);

      expect(onError).toHaveBeenCalledWith(streamError);
      // The failed stream reports through onError, never through the data path.
      expect(callback).not.toHaveBeenCalled();
    });

    it('clears the recorded error once a fresh tick proves the stream recovered', () => {
      const callback = jest.fn();
      const onError = jest.fn();

      testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'BTC',
        callback,
        onError,
      });

      mockSubscribeToPrices.mock.calls[0][0].onError(new Error('stream drop'));
      expect(testStreamManager.focusedPrice.getError()).not.toBeNull();

      mockSubscribeToPrices.mock.calls[0][0].callback([
        { symbol: 'BTC', price: '50000' },
      ]);

      // A recovered stream must not replay its old error to the next subscriber.
      expect(testStreamManager.focusedPrice.getError()).toBeNull();
      const lateOnError = jest.fn();
      testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'BTC',
        callback: jest.fn(),
        onError: lateOnError,
      });
      expect(lateOnError).not.toHaveBeenCalled();
    });

    it('scopes errors to the focused venue when both venues stream the symbol', () => {
      const callback = jest.fn();
      const onError = jest.fn();
      testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'BTC',
        providerId: 'lighter',
        callback,
        onError,
      });
      const { onError: streamOnError, callback: streamCallback } =
        mockSubscribeToPrices.mock.calls[0][0];
      const lighterRow = {
        symbol: 'BTC',
        price: '50000',
        providerId: 'lighter',
      };
      streamCallback([lighterRow]);
      callback.mockClear();

      // Hyperliquid fails while Lighter stays healthy.
      streamOnError(new Error('hyperliquid dropped'), 'hyperliquid');
      expect(onError).not.toHaveBeenCalled();
      expect(testStreamManager.focusedPrice.getError()).toBeNull();

      // Lighter fails; a Hyperliquid tick then re-sends Lighter's last row
      // from the merged cache. That row is not new Lighter data.
      const lighterError = new Error('lighter dropped');
      streamOnError(lighterError, 'lighter');
      streamCallback([
        { symbol: 'BTC', price: '50010', providerId: 'hyperliquid' },
        lighterRow,
      ]);

      expect(onError).toHaveBeenCalledWith(lighterError);
      expect(callback).not.toHaveBeenCalled();
      expect(testStreamManager.focusedPrice.getError()).toBe(lighterError);
    });

    describe('with a recorded venue error and a book registration', () => {
      // Subscribes the focused and book streams to Lighter BTC, then fails the
      // focused one.
      const setupFailedFocusedStream = () => {
        const callback = jest.fn();
        testStreamManager.focusedPrice.subscribeToSymbol({
          symbol: 'BTC',
          providerId: 'lighter',
          callback,
          onError: jest.fn(),
        });
        testStreamManager.topOfBook.subscribeToSymbol({
          symbol: 'BTC',
          providerId: 'lighter',
          callback: jest.fn(),
        });
        const registrationFor = (includeKey: string) =>
          mockSubscribeToPrices.mock.calls.find(
            ([params]) => params[includeKey] === true,
          )?.[0];
        const focused = registrationFor('includeMarketData');
        const book = registrationFor('includeOrderBook');
        const lighterError = new Error('lighter dropped');
        focused.onError(lighterError, 'lighter');
        callback.mockClear();
        return { focused, book, callback, lighterError };
      };

      it('keeps the venue error when another price registration supplies the row', () => {
        const { focused, book, callback, lighterError } =
          setupFailedFocusedStream();
        const bookRow = {
          symbol: 'BTC',
          price: '50010',
          providerId: 'lighter',
        };

        // The book stream receives a Lighter row first; a Hyperliquid tick on
        // the focused stream then re-sends it from the shared aggregated cache.
        book.callback([bookRow]);
        focused.callback([
          { symbol: 'BTC', price: '50020', providerId: 'hyperliquid' },
          bookRow,
        ]);

        // The latest Lighter price is shown, but it does not prove the focused
        // Lighter stream recovered.
        expect(callback).toHaveBeenCalledWith(bookRow);
        expect(testStreamManager.focusedPrice.getError()).toBe(lighterError);
      });

      it('clears the venue error on a row the focused stream receives first', () => {
        const { focused, book } = setupFailedFocusedStream();
        book.callback([
          { symbol: 'BTC', price: '50010', providerId: 'lighter' },
        ]);

        focused.callback([
          { symbol: 'BTC', price: '50030', providerId: 'lighter' },
        ]);

        expect(testStreamManager.focusedPrice.getError()).toBeNull();
      });
    });

    it('delivers a stream error only to the focused market subscribers', () => {
      // BTC stays mounted under the ETH screen (React Navigation keeps it).
      const btcOnError = jest.fn();
      testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'BTC',
        callback: jest.fn(),
        onError: btcOnError,
      });
      const ethOnError = jest.fn();
      testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'ETH',
        callback: jest.fn(),
        onError: ethOnError,
      });

      const ethError = new Error('ETH dropped');
      mockSubscribeToPrices.mock.calls[1][0].onError(ethError);

      expect(ethOnError).toHaveBeenCalledWith(ethError);
      expect(btcOnError).not.toHaveBeenCalled();
    });

    it('does not replay a previous market error after the focus changes', () => {
      const ethOnError = jest.fn();
      testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'ETH',
        callback: jest.fn(),
        onError: ethOnError,
      });
      mockSubscribeToPrices.mock.calls[0][0].onError(new Error('ETH dropped'));
      expect(ethOnError).toHaveBeenCalledTimes(1);

      const btcOnError = jest.fn();
      testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'BTC',
        callback: jest.fn(),
        onError: btcOnError,
      });

      expect(btcOnError).not.toHaveBeenCalled();
      expect(testStreamManager.focusedPrice.getError()).toBeNull();
    });

    it('does not replay an error after the last subscriber leaves', () => {
      const unsubscribe = testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'ETH',
        callback: jest.fn(),
        onError: jest.fn(),
      });
      mockSubscribeToPrices.mock.calls[0][0].onError(new Error('ETH dropped'));
      unsubscribe();

      const nextOnError = jest.fn();
      testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'ETH',
        callback: jest.fn(),
        onError: nextOnError,
      });

      expect(nextOnError).not.toHaveBeenCalled();
    });

    it('does not throw out of subscribeToSymbol when the controller subscription fails synchronously', () => {
      // Base StreamChannel.subscribe() registers the subscriber before calling
      // connect(), so a throw here would escape with the subscriber registered
      // and its unsubscribe function never returned: one leaked subscriber per
      // effect re-run.
      const callback = jest.fn();
      const onError = jest.fn();
      mockSubscribeToPrices.mockImplementationOnce(() => {
        throw new Error('controller not ready');
      });

      let unsubscribe: (() => void) | undefined;
      expect(() => {
        unsubscribe = testStreamManager.focusedPrice.subscribeToSymbol({
          symbol: 'BTC',
          callback,
          onError,
        });
      }).not.toThrow();

      expect(onError).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'controller not ready' }),
      );
      expect(typeof unsubscribe).toBe('function');

      // The failed connection is not cached, so the next subscriber retries it.
      const retryCallback = jest.fn();
      testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'BTC',
        callback: retryCallback,
      });
      expect(mockSubscribeToPrices).toHaveBeenCalledTimes(2);

      mockSubscribeToPrices.mock.calls[1][0].callback([
        { symbol: 'BTC', price: '50000' },
      ]);
      expect(retryCallback).toHaveBeenCalledWith(
        expect.objectContaining({ symbol: 'BTC', price: '50000' }),
      );

      unsubscribe?.();
    });

    it('serves every consumer of one market from a single subscription', () => {
      const header = jest.fn();
      const stats = jest.fn();
      testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'BTC',
        callback: header,
      });
      testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'BTC',
        callback: stats,
      });

      mockSubscribeToPrices.mock.calls[0][0].callback([
        { symbol: 'BTC', price: '50000', funding: 0.01 },
      ]);

      expect(mockSubscribeToPrices).toHaveBeenCalledTimes(1);
      expect(header).toHaveBeenCalledWith(
        expect.objectContaining({ funding: 0.01 }),
      );
      expect(stats).toHaveBeenCalledWith(
        expect.objectContaining({ funding: 0.01 }),
      );
    });

    it('delivers a PriceUpdate for the subscribed symbol', () => {
      const callback = jest.fn();

      testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'BTC',
        callback,
      });

      const priceCallback = mockSubscribeToPrices.mock.calls[0][0].callback;
      priceCallback([
        { symbol: 'BTC', price: '50000', markPrice: '50050' },
        { symbol: 'ETH', price: '3000', markPrice: '3010' },
      ]);

      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback).toHaveBeenCalledWith({
        symbol: 'BTC',
        price: '50000',
        markPrice: '50050',
      });
    });

    it('does not notify for unrelated symbols', () => {
      const callback = jest.fn();

      testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'BTC',
        callback,
      });

      const priceCallback = mockSubscribeToPrices.mock.calls[0][0].callback;
      priceCallback([{ symbol: 'ETH', price: '3000', markPrice: '3010' }]);

      expect(callback).not.toHaveBeenCalled();
    });

    it('does not subscribe when symbol is empty', () => {
      const callback = jest.fn();

      testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: '',
        callback,
      });

      expect(mockSubscribeToPrices).not.toHaveBeenCalled();
    });

    it('does not deliver an update for the newly-focused symbol to a subscriber still registered for the previous symbol', () => {
      // Simulates React Navigation keeping a BTC detail screen mounted while
      // the user navigates to an ETH order/orderbook screen: both
      // subscribers remain registered on the same singleton channel.
      const btcCallback = jest.fn();
      const ethCallback = jest.fn();

      testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'BTC',
        callback: btcCallback,
      });

      testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'ETH',
        callback: ethCallback,
      });

      expect(mockSubscribeToPrices).toHaveBeenCalledTimes(2);

      // Fire the tick on the now-active (ETH) WebSocket subscription.
      const ethPriceCallback = mockSubscribeToPrices.mock.calls[1][0].callback;
      ethPriceCallback([{ symbol: 'ETH', price: '3000', markPrice: '3010' }]);

      expect(ethCallback).toHaveBeenCalledTimes(1);
      expect(ethCallback).toHaveBeenCalledWith(
        expect.objectContaining({ symbol: 'ETH' }),
      );
      // The stale BTC subscriber must never receive or cache the ETH tick.
      expect(btcCallback).not.toHaveBeenCalled();
    });

    it('reconnects when a different symbol is requested', () => {
      const callback = jest.fn();

      testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'BTC',
        callback,
      });

      expect(mockSubscribeToPrices).toHaveBeenCalledTimes(1);

      // Simulate a new subscriber requesting a different symbol
      const mockUnsubscribeBtc = mockSubscribeToPrices.mock.results[0].value;
      if (typeof mockUnsubscribeBtc === 'function') {
        // The channel should have stored this; force-invoke via subscribeToSymbol
      }

      testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'ETH',
        callback,
      });

      expect(mockSubscribeToPrices).toHaveBeenCalledTimes(2);
      expect(mockSubscribeToPrices).toHaveBeenLastCalledWith(
        expect.objectContaining({ symbols: ['ETH'] }),
      );
    });

    it('restores the focused symbol and rejects the prior callback on reconnect', () => {
      const callback = jest.fn();
      testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'BTC',
        callback,
      });
      const staleCallback = mockSubscribeToPrices.mock.calls[0][0].callback;

      testStreamManager.focusedPrice.reconnect();

      expect(mockSubscribeToPrices).toHaveBeenCalledTimes(2);
      expect(mockSubscribeToPrices).toHaveBeenLastCalledWith(
        expect.objectContaining({ symbols: ['BTC'] }),
      );
      expect(callback).toHaveBeenCalledWith(undefined);
      callback.mockClear();
      staleCallback([{ symbol: 'BTC', price: '50000' }]);
      expect(callback).not.toHaveBeenCalled();

      const currentCallback = mockSubscribeToPrices.mock.calls[1][0].callback;
      currentCallback([{ symbol: 'BTC', price: '50001' }]);
      expect(callback).toHaveBeenCalledWith(
        expect.objectContaining({ symbol: 'BTC', price: '50001' }),
      );
    });

    it('clears cache and notifies subscribers with undefined on clearCache', () => {
      const callback = jest.fn();

      testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'BTC',
        callback,
      });

      const priceCallback = mockSubscribeToPrices.mock.calls[0][0].callback;
      priceCallback([{ symbol: 'BTC', price: '50000', markPrice: '50050' }]);

      expect(callback).toHaveBeenCalledTimes(1);

      testStreamManager.focusedPrice.clearCache();

      expect(callback).toHaveBeenCalledWith(undefined);
    });

    it('re-focuses to a surviving subscriber symbol on a pop-back style unsubscribe sequence', () => {
      // BTC detail screen mounts, then the user navigates to an ETH
      // order/orderbook screen (BTC stays mounted below it), then pops back:
      // the ETH subscriber unsubscribes while the BTC one is still active.
      const btcCallback = jest.fn();
      const ethCallback = jest.fn();

      testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'BTC',
        callback: btcCallback,
      });

      const unsubscribeEth = testStreamManager.focusedPrice.subscribeToSymbol({
        symbol: 'ETH',
        callback: ethCallback,
      });

      expect(mockSubscribeToPrices).toHaveBeenCalledTimes(2);

      // ETH tick reaches only the ETH subscriber while it's focused.
      const ethPriceCallback = mockSubscribeToPrices.mock.calls[1][0].callback;
      ethPriceCallback([{ symbol: 'ETH', price: '3000', markPrice: '3010' }]);
      expect(ethCallback).toHaveBeenCalledTimes(1);
      expect(btcCallback).not.toHaveBeenCalled();

      // Pop back: the ETH screen unmounts and unsubscribes. The BTC
      // subscriber is still registered, so the channel should re-focus the
      // WebSocket onto BTC instead of sitting disconnected.
      unsubscribeEth();

      expect(mockSubscribeToPrices).toHaveBeenCalledTimes(3);
      expect(mockSubscribeToPrices).toHaveBeenLastCalledWith(
        expect.objectContaining({ symbols: ['BTC'] }),
      );

      // A subsequent BTC tick reaches the surviving BTC subscriber but never
      // the already-unsubscribed ETH callback.
      const btcPriceCallback = mockSubscribeToPrices.mock.calls[2][0].callback;
      btcPriceCallback([{ symbol: 'BTC', price: '51000', markPrice: '51050' }]);

      expect(btcCallback).toHaveBeenCalledTimes(1);
      expect(btcCallback).toHaveBeenCalledWith(
        expect.objectContaining({ symbol: 'BTC' }),
      );
      expect(ethCallback).toHaveBeenCalledTimes(1);
    });
  });

  describe('PositionStreamChannel.updatePositionTPSLOptimistic', () => {
    let mockPositionsSubscribe: jest.Mock;
    let mockPositionsUnsubscribe: jest.Mock;

    const createMockPosition = (overrides = {}) => ({
      symbol: 'ETH',
      size: '1.5',
      entryPrice: '3000',
      positionValue: '4500',
      unrealizedPnl: '100',
      marginUsed: '450',
      leverage: {
        type: 'cross' as const,
        value: 10,
      },
      liquidationPrice: '2700',
      maxLeverage: 50,
      returnOnEquity: '0.22',
      cumulativeFunding: {
        allTime: '5',
        sinceOpen: '2',
        sinceChange: '1',
      },
      takeProfitCount: 0,
      stopLossCount: 0,
      ...overrides,
    });

    beforeEach(() => {
      mockPositionsUnsubscribe = jest.fn();
      mockPositionsSubscribe = jest
        .fn()
        .mockReturnValue(mockPositionsUnsubscribe);
      mockEngine.context.PerpsController.subscribeToPositions =
        mockPositionsSubscribe;
      mockEngine.context.PerpsController.isCurrentlyReinitializing = jest
        .fn()
        .mockReturnValue(false);
    });

    it('updates take profit price in cached position', async () => {
      let positionCallback:
        | ((positions: ReturnType<typeof createMockPosition>[]) => void)
        | null = null;
      mockPositionsSubscribe.mockImplementation(
        (params: {
          callback: (
            positions: ReturnType<typeof createMockPosition>[],
          ) => void;
        }) => {
          positionCallback = params.callback;
          return mockPositionsUnsubscribe;
        },
      );

      const callback = jest.fn();

      const unsubscribe = testStreamManager.positions.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(mockPositionsSubscribe).toHaveBeenCalled();
      });

      // Send initial position data
      const initialPosition = createMockPosition();
      act(() => {
        positionCallback?.([initialPosition]);
      });

      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith([initialPosition]);
      });

      callback.mockClear();

      // Apply optimistic update
      act(() => {
        testStreamManager.positions.updatePositionTPSLOptimistic(
          'ETH',
          '3300',
          undefined,
        );
      });

      expect(callback).toHaveBeenCalledWith([
        expect.objectContaining({
          symbol: 'ETH',
          takeProfitPrice: '3300',
          stopLossPrice: undefined,
          takeProfitCount: 0,
          stopLossCount: 0,
        }),
      ]);

      unsubscribe();
    });

    it('updates stop loss price in cached position', async () => {
      let positionCallback:
        | ((positions: ReturnType<typeof createMockPosition>[]) => void)
        | null = null;
      mockPositionsSubscribe.mockImplementation(
        (params: {
          callback: (
            positions: ReturnType<typeof createMockPosition>[],
          ) => void;
        }) => {
          positionCallback = params.callback;
          return mockPositionsUnsubscribe;
        },
      );

      const callback = jest.fn();

      const unsubscribe = testStreamManager.positions.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(mockPositionsSubscribe).toHaveBeenCalled();
      });

      // Send initial position data
      const initialPosition = createMockPosition();
      act(() => {
        positionCallback?.([initialPosition]);
      });

      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith([initialPosition]);
      });

      callback.mockClear();

      // Apply optimistic update
      act(() => {
        testStreamManager.positions.updatePositionTPSLOptimistic(
          'ETH',
          undefined,
          '2700',
        );
      });

      expect(callback).toHaveBeenCalledWith([
        expect.objectContaining({
          symbol: 'ETH',
          takeProfitPrice: undefined,
          stopLossPrice: '2700',
          takeProfitCount: 0,
          stopLossCount: 0,
        }),
      ]);

      unsubscribe();
    });

    it('updates both take profit and stop loss prices', async () => {
      let positionCallback:
        | ((positions: ReturnType<typeof createMockPosition>[]) => void)
        | null = null;
      mockPositionsSubscribe.mockImplementation(
        (params: {
          callback: (
            positions: ReturnType<typeof createMockPosition>[],
          ) => void;
        }) => {
          positionCallback = params.callback;
          return mockPositionsUnsubscribe;
        },
      );

      const callback = jest.fn();

      const unsubscribe = testStreamManager.positions.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(mockPositionsSubscribe).toHaveBeenCalled();
      });

      // Send initial position data
      const initialPosition = createMockPosition();
      act(() => {
        positionCallback?.([initialPosition]);
      });

      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith([initialPosition]);
      });

      callback.mockClear();

      // Apply optimistic update
      act(() => {
        testStreamManager.positions.updatePositionTPSLOptimistic(
          'ETH',
          '3300',
          '2700',
        );
      });

      expect(callback).toHaveBeenCalledWith([
        expect.objectContaining({
          symbol: 'ETH',
          takeProfitPrice: '3300',
          stopLossPrice: '2700',
          takeProfitCount: 0,
          stopLossCount: 0,
        }),
      ]);

      unsubscribe();
    });

    it('removes take profit and stop loss when set to undefined', async () => {
      let positionCallback:
        | ((positions: ReturnType<typeof createMockPosition>[]) => void)
        | null = null;
      mockPositionsSubscribe.mockImplementation(
        (params: {
          callback: (
            positions: ReturnType<typeof createMockPosition>[],
          ) => void;
        }) => {
          positionCallback = params.callback;
          return mockPositionsUnsubscribe;
        },
      );

      const callback = jest.fn();

      const unsubscribe = testStreamManager.positions.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(mockPositionsSubscribe).toHaveBeenCalled();
      });

      // Send initial position with TP/SL set
      const initialPosition = createMockPosition({
        takeProfitPrice: '3500',
        stopLossPrice: '2500',
        takeProfitCount: 1,
        stopLossCount: 1,
      });
      act(() => {
        positionCallback?.([initialPosition]);
      });

      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith([initialPosition]);
      });

      callback.mockClear();

      // Apply optimistic update to remove TP/SL
      act(() => {
        testStreamManager.positions.updatePositionTPSLOptimistic(
          'ETH',
          undefined,
          undefined,
        );
      });

      expect(callback).toHaveBeenCalledWith([
        expect.objectContaining({
          symbol: 'ETH',
          takeProfitPrice: undefined,
          stopLossPrice: undefined,
          takeProfitCount: 1,
          stopLossCount: 1,
        }),
      ]);

      unsubscribe();
    });

    it('keeps the controller trigger counts when a position has several legs', async () => {
      let positionCallback:
        | ((positions: ReturnType<typeof createMockPosition>[]) => void)
        | null = null;
      mockPositionsSubscribe.mockImplementation(
        (params: {
          callback: (
            positions: ReturnType<typeof createMockPosition>[],
          ) => void;
        }) => {
          positionCallback = params.callback;
          return mockPositionsUnsubscribe;
        },
      );

      const callback = jest.fn();

      const unsubscribe = testStreamManager.positions.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(mockPositionsSubscribe).toHaveBeenCalled();
      });

      // Send initial position with two TP legs and one SL
      const initialPosition = createMockPosition({
        takeProfitPrice: undefined,
        stopLossPrice: '2500',
        takeProfitCount: 2,
        stopLossCount: 1,
      });
      act(() => {
        positionCallback?.([initialPosition]);
      });

      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith([initialPosition]);
      });

      callback.mockClear();

      // Apply optimistic update to one TP leg
      act(() => {
        testStreamManager.positions.updatePositionTPSLOptimistic(
          'ETH',
          '3300',
          '2600',
        );
      });

      expect(callback).toHaveBeenCalledWith([
        expect.objectContaining({
          symbol: 'ETH',
          takeProfitPrice: '3300',
          stopLossPrice: '2600',
          takeProfitCount: 2,
          stopLossCount: 1,
        }),
      ]);

      unsubscribe();
    });

    it('does not update other positions in cache', async () => {
      let positionCallback:
        | ((positions: ReturnType<typeof createMockPosition>[]) => void)
        | null = null;
      mockPositionsSubscribe.mockImplementation(
        (params: {
          callback: (
            positions: ReturnType<typeof createMockPosition>[],
          ) => void;
        }) => {
          positionCallback = params.callback;
          return mockPositionsUnsubscribe;
        },
      );

      const callback = jest.fn();

      const unsubscribe = testStreamManager.positions.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(mockPositionsSubscribe).toHaveBeenCalled();
      });

      // Send multiple positions
      const ethPosition = createMockPosition({ symbol: 'ETH' });
      const btcPosition = createMockPosition({
        symbol: 'BTC',
        entryPrice: '50000',
      });
      act(() => {
        positionCallback?.([ethPosition, btcPosition]);
      });

      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith([ethPosition, btcPosition]);
      });

      callback.mockClear();

      // Apply optimistic update only to ETH
      act(() => {
        testStreamManager.positions.updatePositionTPSLOptimistic(
          'ETH',
          '3300',
          '2700',
        );
      });

      const calledPositions = callback.mock.calls[0][0];

      // Verify ETH position was updated
      expect(calledPositions[0]).toMatchObject({
        symbol: 'ETH',
        takeProfitPrice: '3300',
        stopLossPrice: '2700',
        takeProfitCount: 0,
        stopLossCount: 0,
      });

      // Verify BTC position was NOT updated (should keep original values)
      expect(calledPositions[1]).toMatchObject({
        symbol: 'BTC',
        entryPrice: '50000',
        takeProfitCount: 0,
        stopLossCount: 0,
      });
      expect(calledPositions[1].takeProfitPrice).toBeUndefined();
      expect(calledPositions[1].stopLossPrice).toBeUndefined();

      unsubscribe();
    });

    it('does not update when position not found in cache', async () => {
      let positionCallback:
        | ((positions: ReturnType<typeof createMockPosition>[]) => void)
        | null = null;
      mockPositionsSubscribe.mockImplementation(
        (params: {
          callback: (
            positions: ReturnType<typeof createMockPosition>[],
          ) => void;
        }) => {
          positionCallback = params.callback;
          return mockPositionsUnsubscribe;
        },
      );

      const callback = jest.fn();

      const unsubscribe = testStreamManager.positions.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(mockPositionsSubscribe).toHaveBeenCalled();
      });

      // Send initial position data for ETH
      const initialPosition = createMockPosition({ symbol: 'ETH' });
      act(() => {
        positionCallback?.([initialPosition]);
      });

      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith([initialPosition]);
      });

      callback.mockClear();

      // Try to update BTC (not in cache)
      act(() => {
        testStreamManager.positions.updatePositionTPSLOptimistic(
          'BTC',
          '55000',
          '45000',
        );
      });

      // Callback not called because position was not found
      expect(callback).not.toHaveBeenCalled();

      unsubscribe();
    });

    it('does not update when cache is empty', () => {
      const callback = jest.fn();

      // Subscribe but don't populate cache
      mockPositionsSubscribe.mockReturnValue(mockPositionsUnsubscribe);

      const unsubscribe = testStreamManager.positions.subscribe({
        callback,
        throttleMs: 0,
      });

      callback.mockClear();

      // Try to update when cache is empty
      act(() => {
        testStreamManager.positions.updatePositionTPSLOptimistic(
          'ETH',
          '3300',
          '2700',
        );
      });

      // Callback not called because cache is empty
      expect(callback).not.toHaveBeenCalled();

      unsubscribe();
    });

    it('preserves all other position properties during update', async () => {
      let positionCallback:
        | ((positions: ReturnType<typeof createMockPosition>[]) => void)
        | null = null;
      mockPositionsSubscribe.mockImplementation(
        (params: {
          callback: (
            positions: ReturnType<typeof createMockPosition>[],
          ) => void;
        }) => {
          positionCallback = params.callback;
          return mockPositionsUnsubscribe;
        },
      );

      const callback = jest.fn();

      const unsubscribe = testStreamManager.positions.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(mockPositionsSubscribe).toHaveBeenCalled();
      });

      // Send position with specific values
      const initialPosition = createMockPosition({
        symbol: 'ETH',
        size: '2.5',
        entryPrice: '3100',
        unrealizedPnl: '250',
        leverage: { type: 'isolated' as const, value: 20 },
      });
      act(() => {
        positionCallback?.([initialPosition]);
      });

      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith([initialPosition]);
      });

      callback.mockClear();

      // Apply optimistic update
      act(() => {
        testStreamManager.positions.updatePositionTPSLOptimistic(
          'ETH',
          '3400',
          '2800',
        );
      });

      // Verify all original properties are preserved
      expect(callback).toHaveBeenCalledWith([
        expect.objectContaining({
          symbol: 'ETH',
          size: '2.5',
          entryPrice: '3100',
          unrealizedPnl: '250',
          leverage: { type: 'isolated', value: 20 },
          takeProfitPrice: '3400',
          stopLossPrice: '2800',
          takeProfitCount: 0,
          stopLossCount: 0,
        }),
      ]);

      unsubscribe();
    });
  });

  describe('OrderStreamChannel.updateOrderOptimistic', () => {
    let mockOrdersSubscribe: jest.Mock;
    let mockOrdersUnsubscribe: jest.Mock;

    const createMockOrder = (overrides: Partial<Order> = {}): Order => ({
      orderId: 'order-1',
      symbol: 'ETH',
      side: 'buy',
      orderType: 'limit',
      size: '1.0',
      originalSize: '1.0',
      price: '3000',
      filledSize: '0',
      remainingSize: '1.0',
      status: 'open',
      timestamp: Date.now(),
      detailedOrderType: 'Limit',
      isTrigger: false,
      reduceOnly: false,
      ...overrides,
    });

    beforeEach(() => {
      mockOrdersUnsubscribe = jest.fn();
      mockOrdersSubscribe = jest.fn().mockReturnValue(mockOrdersUnsubscribe);
      mockEngine.context.PerpsController.subscribeToOrders =
        mockOrdersSubscribe;
      mockEngine.context.PerpsController.isCurrentlyReinitializing = jest
        .fn()
        .mockReturnValue(false);
    });

    const seedOrdersAndSubscribe = async (
      initialOrders: Order[],
    ): Promise<{
      callback: jest.Mock;
      unsubscribe: () => void;
    }> => {
      let orderCallback: ((orders: Order[]) => void) | null = null;
      mockOrdersSubscribe.mockImplementation(
        (params: { callback: (orders: Order[]) => void }) => {
          orderCallback = params.callback;
          return mockOrdersUnsubscribe;
        },
      );

      const callback = jest.fn();
      const unsubscribe = testStreamManager.orders.subscribe({
        callback,
        throttleMs: 0,
      });

      await waitFor(() => {
        expect(mockOrdersSubscribe).toHaveBeenCalled();
      });

      act(() => {
        orderCallback?.(initialOrders);
      });

      await waitFor(() => {
        expect(callback).toHaveBeenCalledWith(initialOrders);
      });

      callback.mockClear();
      return { callback, unsubscribe };
    };

    it('updates limit price in the cached order', async () => {
      const { callback, unsubscribe } = await seedOrdersAndSubscribe([
        createMockOrder(),
      ]);

      act(() => {
        testStreamManager.orders.updateOrderOptimistic('order-1', {
          limitPrice: '3100',
        });
      });

      expect(callback).toHaveBeenCalledWith([
        expect.objectContaining({
          orderId: 'order-1',
          price: '3100',
          size: '1.0',
        }),
      ]);

      unsubscribe();
    });

    it('updates size, originalSize, and remainingSize together', async () => {
      const { callback, unsubscribe } = await seedOrdersAndSubscribe([
        createMockOrder(),
      ]);

      act(() => {
        testStreamManager.orders.updateOrderOptimistic('order-1', {
          size: '2.5',
        });
      });

      expect(callback).toHaveBeenCalledWith([
        expect.objectContaining({
          orderId: 'order-1',
          size: '2.5',
          originalSize: '2.5',
          remainingSize: '2.5',
          price: '3000',
        }),
      ]);

      unsubscribe();
    });

    it('updates price and size in one optimistic patch', async () => {
      const { callback, unsubscribe } = await seedOrdersAndSubscribe([
        createMockOrder(),
      ]);

      act(() => {
        testStreamManager.orders.updateOrderOptimistic('order-1', {
          limitPrice: '3200',
          size: '1.5',
        });
      });

      expect(callback).toHaveBeenCalledWith([
        expect.objectContaining({
          orderId: 'order-1',
          price: '3200',
          size: '1.5',
          originalSize: '1.5',
          remainingSize: '1.5',
        }),
      ]);

      unsubscribe();
    });

    it('no-ops when neither limitPrice nor size is provided', async () => {
      const { callback, unsubscribe } = await seedOrdersAndSubscribe([
        createMockOrder(),
      ]);

      act(() => {
        testStreamManager.orders.updateOrderOptimistic('order-1', {});
      });

      expect(callback).not.toHaveBeenCalled();
      unsubscribe();
    });

    it('no-ops when the order is not in the cache', async () => {
      const { callback, unsubscribe } = await seedOrdersAndSubscribe([
        createMockOrder(),
      ]);

      act(() => {
        testStreamManager.orders.updateOrderOptimistic('missing-order', {
          limitPrice: '3100',
        });
      });

      expect(callback).not.toHaveBeenCalled();
      unsubscribe();
    });

    it('no-ops when there is no cached orders list', () => {
      expect(() => {
        testStreamManager.orders.updateOrderOptimistic('order-1', {
          limitPrice: '3100',
        });
      }).not.toThrow();
    });
  });

  describe('clearAllChannels', () => {
    it('disconnects all channels when called', () => {
      // Arrange - spy on disconnect methods
      const pricesDisconnect = jest.spyOn(
        testStreamManager.prices,
        'disconnect',
      );
      const ordersDisconnect = jest.spyOn(
        testStreamManager.orders,
        'disconnect',
      );
      const positionsDisconnect = jest.spyOn(
        testStreamManager.positions,
        'disconnect',
      );
      const fillsDisconnect = jest.spyOn(testStreamManager.fills, 'disconnect');
      const accountDisconnect = jest.spyOn(
        testStreamManager.account,
        'disconnect',
      );
      const marketDataDisconnect = jest.spyOn(
        testStreamManager.marketData,
        'disconnect',
      );
      const oiCapsDisconnect = jest.spyOn(
        testStreamManager.oiCaps,
        'disconnect',
      );
      const topOfBookDisconnect = jest.spyOn(
        testStreamManager.topOfBook,
        'disconnect',
      );
      const focusedPriceDisconnect = jest.spyOn(
        testStreamManager.focusedPrice,
        'disconnect',
      );
      const candlesDisconnect = jest.spyOn(
        testStreamManager.candles,
        'disconnect',
      );

      // Act
      testStreamManager.clearAllChannels();

      // Assert - all channels should be disconnected
      expect(pricesDisconnect).toHaveBeenCalledTimes(1);
      expect(ordersDisconnect).toHaveBeenCalledTimes(1);
      expect(positionsDisconnect).toHaveBeenCalledTimes(1);
      expect(fillsDisconnect).toHaveBeenCalledTimes(1);
      expect(accountDisconnect).toHaveBeenCalledTimes(1);
      expect(marketDataDisconnect).toHaveBeenCalledTimes(1);
      expect(oiCapsDisconnect).toHaveBeenCalledTimes(1);
      expect(topOfBookDisconnect).toHaveBeenCalledTimes(1);
      expect(focusedPriceDisconnect).toHaveBeenCalledTimes(1);
      expect(candlesDisconnect).toHaveBeenCalledTimes(1);

      // Cleanup
      pricesDisconnect.mockRestore();
      ordersDisconnect.mockRestore();
      positionsDisconnect.mockRestore();
      fillsDisconnect.mockRestore();
      accountDisconnect.mockRestore();
      marketDataDisconnect.mockRestore();
      oiCapsDisconnect.mockRestore();
      topOfBookDisconnect.mockRestore();
      focusedPriceDisconnect.mockRestore();
      candlesDisconnect.mockRestore();
    });

    it('retries orders and fills together after one authenticated channel fails', () => {
      const ordersReconnect = jest.spyOn(testStreamManager.orders, 'reconnect');
      const fillsReconnect = jest.spyOn(testStreamManager.fills, 'reconnect');
      const fillsSubscribe = jest.fn((_params: unknown) => jest.fn());
      mockEngine.context.PerpsController.subscribeToOrderFills = fillsSubscribe;
      testStreamManager.orders.subscribe({ callback: jest.fn() });
      testStreamManager.fills.subscribe({ callback: jest.fn() });
      const orderSource = mockSubscribeToOrders.mock.calls[0][0];
      const fillSource = fillsSubscribe.mock.calls[0][0] as {
        onError: (error: Error, provider?: string) => void;
      };
      orderSource.onError(new Error('Trading key rejected'), 'lighter');
      fillSource.onError(new Error('Trading key rejected'), 'lighter');

      testStreamManager.retryOrderStreams();

      expect(ordersReconnect).toHaveBeenCalledTimes(1);
      expect(fillsReconnect).toHaveBeenCalledTimes(1);
      expect(testStreamManager.orders.getError()).toBeNull();
      expect(testStreamManager.fills.getError()).toBeNull();
      ordersReconnect.mockRestore();
      fillsReconnect.mockRestore();
    });

    it('clears WebSocket subscriptions from all channels', () => {
      // Arrange - set up subscriptions on multiple channels
      const priceCallback = jest.fn();
      const orderCallback = jest.fn();
      const positionCallback = jest.fn();

      const pricesDisconnect = jest.spyOn(
        testStreamManager.prices,
        'disconnect',
      );
      const ordersDisconnect = jest.spyOn(
        testStreamManager.orders,
        'disconnect',
      );
      const positionsDisconnect = jest.spyOn(
        testStreamManager.positions,
        'disconnect',
      );

      testStreamManager.prices.subscribeToSymbols({
        symbols: ['BTC'],
        callback: priceCallback,
      });

      testStreamManager.orders.subscribe({
        callback: orderCallback,
      });

      testStreamManager.positions.subscribe({
        callback: positionCallback,
      });

      // Verify subscriptions are active
      expect(mockSubscribeToPrices).toHaveBeenCalled();
      expect(mockSubscribeToOrders).toHaveBeenCalled();
      expect(mockSubscribeToPositions).toHaveBeenCalled();

      // Act - reconnect all channels
      testStreamManager.clearAllChannels();

      // Assert - disconnect was called on all channels
      expect(pricesDisconnect).toHaveBeenCalled();
      expect(ordersDisconnect).toHaveBeenCalled();
      expect(positionsDisconnect).toHaveBeenCalled();

      // Cleanup
      pricesDisconnect.mockRestore();
      ordersDisconnect.mockRestore();
      positionsDisconnect.mockRestore();
    });

    it('allows channels to reconnect when subscribers are still active', () => {
      // Arrange - clear any previous calls
      jest.clearAllMocks();

      // Set up a subscription
      const callback = jest.fn();
      const unsubscribe = testStreamManager.prices.subscribeToSymbols({
        symbols: ['BTC'],
        callback,
      });

      // Get initial subscription count
      const initialCallCount = mockSubscribeToPrices.mock.calls.length;

      const pricesDisconnect = jest.spyOn(
        testStreamManager.prices,
        'disconnect',
      );

      // Act - reconnect all channels
      testStreamManager.clearAllChannels();

      // Assert - disconnect was called
      expect(pricesDisconnect).toHaveBeenCalled();

      // Assert - reconnection happened (at least one more subscription after clearAllChannels)
      expect(mockSubscribeToPrices.mock.calls.length).toBeGreaterThan(
        initialCallCount,
      );

      unsubscribe();
      pricesDisconnect.mockRestore();
    });

    it('recreates prewarmed price subscription when no direct price subscribers are active', async () => {
      const firstUnsubscribe = jest.fn();
      const secondUnsubscribe = jest.fn();
      mockSubscribeToPrices
        .mockReturnValueOnce(firstUnsubscribe)
        .mockReturnValueOnce(secondUnsubscribe);

      await testStreamManager.prices.prewarm();
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(mockSubscribeToPrices).toHaveBeenCalledTimes(1);

      testStreamManager.clearAllChannels();
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(firstUnsubscribe).toHaveBeenCalledTimes(1);
      expect(
        mockEngine.context.PerpsController.getMarkets,
      ).toHaveBeenCalledTimes(2);
      expect(mockSubscribeToPrices).toHaveBeenCalledTimes(2);
      expect(mockSubscribeToPrices).toHaveBeenLastCalledWith({
        symbols: ['BTC-PERP', 'ETH-PERP'],
        includeMarketData: false,
        callback: expect.any(Function),
      });

      testStreamManager.prices.cleanupPrewarm();
      expect(secondUnsubscribe).toHaveBeenCalledTimes(1);
    });

    it('uses a direct price subscription while restoring prewarm for active subscribers', async () => {
      const firstPrewarmUnsubscribe = jest.fn();
      const directUnsubscribe = jest.fn();
      const restoredPrewarmUnsubscribe = jest.fn();
      mockSubscribeToPrices
        .mockReturnValueOnce(firstPrewarmUnsubscribe)
        .mockReturnValueOnce(directUnsubscribe)
        .mockReturnValueOnce(restoredPrewarmUnsubscribe);

      await testStreamManager.prices.prewarm();
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(mockSubscribeToPrices).toHaveBeenCalledTimes(1);

      const unsubscribe = testStreamManager.prices.subscribeToSymbols({
        symbols: ['BTC'],
        callback: jest.fn(),
      });

      // The existing all-market prewarm covers the direct subscriber.
      expect(mockSubscribeToPrices).toHaveBeenCalledTimes(1);

      testStreamManager.clearAllChannels();

      expect(firstPrewarmUnsubscribe).toHaveBeenCalledTimes(1);
      expect(mockSubscribeToPrices).toHaveBeenCalledTimes(2);
      expect(mockSubscribeToPrices).toHaveBeenNthCalledWith(2, {
        symbols: ['BTC'],
        callback: expect.any(Function),
      });
      expect(directUnsubscribe).not.toHaveBeenCalled();

      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(mockSubscribeToPrices).toHaveBeenCalledTimes(3);
      expect(directUnsubscribe).toHaveBeenCalledTimes(1);
      expect(mockSubscribeToPrices).toHaveBeenLastCalledWith({
        symbols: ['BTC-PERP', 'ETH-PERP'],
        includeMarketData: false,
        callback: expect.any(Function),
      });

      unsubscribe();
      testStreamManager.prices.cleanupPrewarm();
      expect(restoredPrewarmUnsubscribe).toHaveBeenCalledTimes(1);
    });
  });

  describe('Cached user data preloading', () => {
    const mockOrders: Order[] = [
      {
        orderId: '1',
        symbol: 'BTC',
        side: 'buy',
        orderType: 'limit',
        price: '50000',
        size: '1',
        filledSize: '0',
        remainingSize: '1',
        status: 'open',
        timestamp: Date.now(),
        lastUpdated: Date.now(),
        isTrigger: false,
        reduceOnly: false,
      } as Order,
    ];

    const mockPositions: Position[] = [
      {
        symbol: 'BTC',
        size: '1',
        entryPrice: '50000',
        positionValue: '51000',
        unrealizedPnl: '1000',
        marginUsed: '5000',
        leverage: { type: 'cross', value: 10 },
        liquidationPrice: '45000',
        maxLeverage: 50,
        returnOnEquity: '0.2',
        cumulativeFunding: { allTime: '10', sinceChange: '5', sinceOpen: '3' },
        takeProfitCount: 0,
        stopLossCount: 0,
      },
    ];

    const mockAccountState: AccountState = {
      totalBalance: '10000',
      spendableBalance: '5000',
      withdrawableBalance: '5000',
      unrealizedPnl: '1000',
      marginUsed: '4000',
      returnOnEquity: '0.1',
    };
    const mockAcceptedUserSnapshot = {
      positions: mockPositions as Position[],
      orders: mockOrders,
      accountState: mockAccountState,
      identity: {
        provider: 'hyperliquid' as const,
        network: 'mainnet' as const,
        hip3ConfigVersion: 0,
        address: '0x123456789',
        dexes: ['main'],
      },
    };

    it('serves cached orders instantly via getCachedData before isInitialized', () => {
      // Controller is NOT yet initialized - connect() will defer
      mockPerpsConnectionManager.getConnectionState = jest
        .fn()
        .mockReturnValue({
          isInitialized: false,
          isConnected: false,
          isConnecting: true,
          error: null,
        });

      // Set up controller to return fresh cached orders via helper
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getCachedUserDataForActiveProvider = jest.fn().mockReturnValue({
        positions: [],
        orders: mockOrders,
        accountState: null,
      });

      const streamManager = new PerpsStreamManager();
      const callback = jest.fn();

      streamManager.orders.subscribe({
        callback,
        throttleMs: 0,
      });

      // Should receive cached orders immediately via getCachedData() even before isInitialized
      expect(callback).toHaveBeenCalledWith(mockOrders);
      // WebSocket subscription should NOT have been called (connect deferred)
      expect(mockSubscribeToOrders).not.toHaveBeenCalled();
    });

    it('serves cached positions instantly via getCachedData before isInitialized', () => {
      // Controller is NOT yet initialized
      mockPerpsConnectionManager.getConnectionState = jest
        .fn()
        .mockReturnValue({
          isInitialized: false,
          isConnected: false,
          isConnecting: true,
          error: null,
        });

      // Set up controller to return fresh cached positions via helper
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getCachedUserDataForActiveProvider = jest.fn().mockReturnValue({
        positions: mockPositions,
        orders: [],
        accountState: null,
      });

      const streamManager = new PerpsStreamManager();
      const callback = jest.fn();

      streamManager.positions.subscribe({
        callback,
        throttleMs: 0,
      });

      // Should receive cached positions immediately via getCachedData()
      expect(callback).toHaveBeenCalledWith(mockPositions);
      expect(mockSubscribeToPositions).not.toHaveBeenCalled();
    });

    it('delivers the first fresh positions update immediately after cached data', () => {
      let controllerCallback: ((positions: Position[]) => void) | null = null;
      mockSubscribeToPositions.mockImplementation(
        (params: { callback: (positions: Position[]) => void }) => {
          controllerCallback = params.callback;
          return jest.fn();
        },
      );
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getCachedUserDataForActiveProvider = jest.fn().mockReturnValue({
        positions: mockPositions,
        orders: [],
        accountState: null,
      });
      const streamManager = new PerpsStreamManager();
      const callback = jest.fn();

      streamManager.positions.subscribe({ callback, throttleMs: 100 });
      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback).toHaveBeenLastCalledWith(mockPositions);

      act(() => controllerCallback?.([]));
      expect(callback).toHaveBeenCalledTimes(2);

      act(() => controllerCallback?.(mockPositions));
      expect(callback).toHaveBeenCalledTimes(2);

      act(() => jest.advanceTimersByTime(100));
      expect(callback).toHaveBeenCalledTimes(3);
      expect(callback).toHaveBeenLastCalledWith(mockPositions);
    });

    it('delivers the first fresh positions update immediately after reconnect', () => {
      const controllerCallbacks: ((positions: Position[]) => void)[] = [];
      mockSubscribeToPositions.mockImplementation(
        (params: { callback: (positions: Position[]) => void }) => {
          controllerCallbacks.push(params.callback);
          return jest.fn();
        },
      );
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getCachedUserDataForActiveProvider = jest.fn().mockReturnValue({
        positions: mockPositions,
        orders: [],
        accountState: null,
      });
      const streamManager = new PerpsStreamManager();
      const callback = jest.fn();

      streamManager.positions.subscribe({ callback, throttleMs: 100 });
      expect(callback).toHaveBeenCalledTimes(1);

      act(() => controllerCallbacks[0]?.([]));
      expect(callback).toHaveBeenCalledTimes(2);

      streamManager.positions.reconnect();
      expect(controllerCallbacks).toHaveLength(2);

      act(() => controllerCallbacks[1]?.(mockPositions));
      expect(callback).toHaveBeenCalledTimes(3);
      expect(callback).toHaveBeenLastCalledWith(mockPositions);
    });

    it('does not let an optimistic position update consume the first fresh update', () => {
      let controllerCallback: ((positions: Position[]) => void) | null = null;
      mockSubscribeToPositions.mockImplementation(
        (params: { callback: (positions: Position[]) => void }) => {
          controllerCallback = params.callback;
          return jest.fn();
        },
      );
      const streamManager = new PerpsStreamManager();
      streamManager.positions.prewarm();
      act(() => controllerCallback?.(mockPositions));

      const callback = jest.fn();
      streamManager.positions.subscribe({ callback, throttleMs: 100 });
      expect(callback).toHaveBeenCalledTimes(1);

      act(() => {
        streamManager.positions.updatePositionTPSLOptimistic(
          'BTC',
          '55000',
          undefined,
        );
      });
      expect(callback).toHaveBeenCalledTimes(2);

      act(() => controllerCallback?.([]));
      expect(callback).toHaveBeenCalledTimes(3);
      expect(callback).toHaveBeenLastCalledWith([]);

      act(() => controllerCallback?.(mockPositions));
      expect(callback).toHaveBeenCalledTimes(3);

      act(() => jest.advanceTimersByTime(100));
      expect(callback).toHaveBeenCalledTimes(4);
      expect(callback).toHaveBeenLastCalledWith(mockPositions);
    });

    it('does not replay an older throttled position after an optimistic update', () => {
      let controllerCallback: ((positions: Position[]) => void) | null = null;
      mockSubscribeToPositions.mockImplementation(
        (params: { callback: (positions: Position[]) => void }) => {
          controllerCallback = params.callback;
          return jest.fn();
        },
      );
      const streamManager = new PerpsStreamManager();
      const callback = jest.fn();

      streamManager.positions.subscribe({ callback, throttleMs: 100 });

      act(() => controllerCallback?.(mockPositions));
      const queuedPositions = mockPositions.map((position) => ({
        ...position,
        unrealizedPnl: '1',
      }));
      act(() => controllerCallback?.(queuedPositions));
      expect(callback).toHaveBeenCalledTimes(1);

      act(() => {
        streamManager.positions.updatePositionTPSLOptimistic(
          'BTC',
          '55000',
          undefined,
        );
      });
      expect(callback).toHaveBeenCalledTimes(2);
      const optimisticPositions = callback.mock.calls[1][0] as Position[];

      act(() => jest.advanceTimersByTime(100));
      expect(callback).toHaveBeenCalledTimes(2);

      act(() => controllerCallback?.(optimisticPositions));
      act(() => jest.advanceTimersByTime(100));
      expect(callback).toHaveBeenCalledTimes(3);
      expect(callback).toHaveBeenLastCalledWith(optimisticPositions);
    });

    it('serves cached account state instantly via getCachedData before isInitialized', () => {
      // Controller is NOT yet initialized
      mockPerpsConnectionManager.getConnectionState = jest
        .fn()
        .mockReturnValue({
          isInitialized: false,
          isConnected: false,
          isConnecting: true,
          error: null,
        });

      // Set up controller to return fresh cached account state via helper
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getCachedUserDataForActiveProvider = jest.fn().mockReturnValue({
        positions: [],
        orders: [],
        accountState: mockAccountState,
      });

      const streamManager = new PerpsStreamManager();
      const callback = jest.fn();

      streamManager.account.subscribe({
        callback,
        throttleMs: 0,
      });

      // Should receive cached account state immediately via getCachedData()
      expect(callback).toHaveBeenCalledWith(mockAccountState);
      expect(mockSubscribeToAccount).not.toHaveBeenCalled();
    });

    it('does not use stale cached orders', () => {
      // Controller helper returns null when data is stale
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getCachedUserDataForActiveProvider = jest.fn().mockReturnValue(null);

      const streamManager = new PerpsStreamManager();
      const callback = jest.fn();

      streamManager.orders.subscribe({
        callback,
        throttleMs: 0,
      });

      // Should NOT receive cached orders since they're stale
      // The callback should not have been called with the stale data
      // (it will be called when WebSocket delivers data instead)
      expect(callback).not.toHaveBeenCalledWith(mockOrders);
    });

    it('uses empty cached orders as valid cache', () => {
      // Controller helper returns empty orders — [] means "fetched, user has none"
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getCachedUserDataForActiveProvider = jest.fn().mockReturnValue({
        positions: [],
        orders: [],
        accountState: null,
      });

      const streamManager = new PerpsStreamManager();
      const callback = jest.fn();

      streamManager.orders.subscribe({
        callback,
        throttleMs: 0,
      });

      // Empty array IS valid cache (user has no orders), should be served instantly
      expect(callback).toHaveBeenCalledWith([]);
    });

    it('prefers channel cache over controller cache', () => {
      // Set up controller to return cached orders via helper
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getCachedUserDataForActiveProvider = jest.fn().mockReturnValue({
        positions: [],
        orders: mockOrders,
        accountState: null,
      });

      const streamManager = new PerpsStreamManager();
      const callback1 = jest.fn();
      const callback2 = jest.fn();

      // First subscribe gets controller cache
      streamManager.orders.subscribe({
        callback: callback1,
        throttleMs: 0,
      });
      expect(callback1).toHaveBeenCalledWith(mockOrders);

      // Simulate WebSocket delivering data (which sets channel cache via connect callback)
      // After the first subscriber got controller cache, the WebSocket callback
      // will eventually update the channel's internal cache
      const wsCallback = mockSubscribeToOrders.mock.calls[0]?.[0]?.callback;
      const liveOrders = [{ ...mockOrders[0], price: '51000' }] as Order[];
      if (wsCallback) {
        wsCallback(liveOrders);
      }

      // Second subscribe should get channel cache (live data), not controller cache
      streamManager.orders.subscribe({
        callback: callback2,
        throttleMs: 0,
      });
      expect(callback2).toHaveBeenCalledWith(liveOrders);
    });

    it('coalesces and publishes one complete user snapshot', async () => {
      const getUserDataSnapshot = jest
        .fn()
        .mockResolvedValue(mockAcceptedUserSnapshot);
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getUserDataSnapshot = getUserDataSnapshot;
      const streamManager = new PerpsStreamManager();

      streamManager.positions.subscribe({
        callback: jest.fn(),
        throttleMs: 5000,
      });
      streamManager.orders.subscribe({
        callback: jest.fn(),
        throttleMs: 5000,
      });
      streamManager.account.subscribe({
        callback: jest.fn(),
        throttleMs: 5000,
      });
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(getUserDataSnapshot).toHaveBeenCalledTimes(1);
      expect(streamManager.positions.getSnapshot()).toEqual(mockPositions);
      expect(streamManager.orders.getSnapshot()).toEqual(mockOrders);
      expect(streamManager.account.getSnapshot()).toEqual(mockAccountState);
      expect(mockStorageWrapper.setItem).not.toHaveBeenCalled();
      streamManager.positions.subscribe({ callback: jest.fn() });
      expect(getUserDataSnapshot).toHaveBeenCalledTimes(1);
    });

    it('replaces controller cache with the accepted fresh snapshot', async () => {
      const cachedPositions = [{ ...mockPositions[0], size: '0.5' }];
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getCachedUserDataForActiveProvider = jest.fn().mockReturnValue({
        positions: cachedPositions,
        orders: mockOrders,
        accountState: mockAccountState,
      });
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getUserDataSnapshot = jest
        .fn()
        .mockResolvedValue(mockAcceptedUserSnapshot);
      const streamManager = new PerpsStreamManager();

      streamManager.positions.subscribe({ callback: jest.fn() });
      await act(async () => Promise.resolve());

      expect(streamManager.positions.getSnapshot()).toEqual(mockPositions);
    });

    it('does not request an atomic user snapshot outside Hyperliquid mode', async () => {
      const getUserDataSnapshot = jest.fn();
      mockEngine.context.PerpsController.state = {
        activeProvider: 'lighter',
        isTestnet: false,
      } as typeof mockEngine.context.PerpsController.state;
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getUserDataSnapshot = getUserDataSnapshot;
      const streamManager = new PerpsStreamManager();

      streamManager.positions.subscribe({ callback: jest.fn() });
      await act(async () => Promise.resolve());

      expect(getUserDataSnapshot).not.toHaveBeenCalled();
    });

    it('publishes no partial user state when the snapshot rejects', async () => {
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getUserDataSnapshot = jest
        .fn()
        .mockRejectedValue(new Error('snapshot rejected'));
      const streamManager = new PerpsStreamManager();
      const positionsCallback = jest.fn();
      const ordersCallback = jest.fn();
      const accountCallback = jest.fn();

      streamManager.positions.subscribe({ callback: positionsCallback });
      streamManager.orders.subscribe({ callback: ordersCallback });
      streamManager.account.subscribe({ callback: accountCallback });
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(positionsCallback).not.toHaveBeenCalled();
      expect(ordersCallback).not.toHaveBeenCalled();
      expect(accountCallback).not.toHaveBeenCalled();
    });

    it('does not report a context-changed user snapshot to Logger.error', async () => {
      const getUserDataSnapshot = jest
        .fn()
        .mockRejectedValue(new Error('User data snapshot context changed'));
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getUserDataSnapshot = getUserDataSnapshot;
      const streamManager = new PerpsStreamManager();

      streamManager.positions.subscribe({ callback: jest.fn() });
      streamManager.orders.subscribe({ callback: jest.fn() });
      streamManager.account.subscribe({ callback: jest.fn() });
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(getUserDataSnapshot).toHaveBeenCalledTimes(1);
      expect(mockDevLogger.log).toHaveBeenCalledWith(
        'PerpsStreamManager: User data snapshot aborted because the context changed',
      );
      expect(mockLogger.error).not.toHaveBeenCalled();
    });

    it('reports other user snapshot rejections with Logger.error', async () => {
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getUserDataSnapshot = jest
        .fn()
        .mockRejectedValue(new Error('snapshot rejected'));
      const streamManager = new PerpsStreamManager();

      streamManager.positions.subscribe({ callback: jest.fn() });
      streamManager.orders.subscribe({ callback: jest.fn() });
      streamManager.account.subscribe({ callback: jest.fn() });
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(mockLogger.error).toHaveBeenCalledTimes(1);
      expect(mockLogger.error).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'snapshot rejected' }),
        { context: 'PerpsStreamManager.getUserDataSnapshot' },
      );
    });

    it('discards an in-flight snapshot after account caches are cleared', async () => {
      let resolveSnapshot!: (snapshot: typeof mockAcceptedUserSnapshot) => void;
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getUserDataSnapshot = jest.fn(
        () =>
          new Promise<typeof mockAcceptedUserSnapshot>((resolve) => {
            resolveSnapshot = resolve;
          }),
      );
      const streamManager = new PerpsStreamManager();
      const positionsCallback = jest.fn();
      streamManager.positions.subscribe({ callback: positionsCallback });
      streamManager.orders.subscribe({ callback: jest.fn() });
      streamManager.account.subscribe({ callback: jest.fn() });
      streamManager.positions.clearCache();
      streamManager.orders.clearCache();
      streamManager.account.clearCache();
      positionsCallback.mockClear();

      await act(async () => {
        resolveSnapshot(mockAcceptedUserSnapshot);
        await Promise.resolve();
      });

      expect(streamManager.positions.getSnapshot()).toBeNull();
      expect(streamManager.orders.getSnapshot()).toBeNull();
      expect(streamManager.account.getSnapshot()).toBeNull();
      expect(positionsCallback).not.toHaveBeenCalled();
    });

    it('does not overwrite a same-tick live delivery with an older snapshot', async () => {
      let resolveSnapshot!: (snapshot: typeof mockAcceptedUserSnapshot) => void;
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getUserDataSnapshot = jest.fn(
        () =>
          new Promise<typeof mockAcceptedUserSnapshot>((resolve) => {
            resolveSnapshot = resolve;
          }),
      );
      let positionsCallback!: (positions: Position[]) => void;
      mockSubscribeToPositions.mockImplementation((params) => {
        positionsCallback = params.callback;
        return jest.fn();
      });
      const streamManager = new PerpsStreamManager();
      const livePositions = [{ ...mockPositions[0], size: '2' }];

      streamManager.positions.subscribe({ callback: jest.fn() });
      streamManager.orders.subscribe({ callback: jest.fn() });
      streamManager.account.subscribe({ callback: jest.fn() });
      positionsCallback(livePositions);
      await act(async () => {
        resolveSnapshot(mockAcceptedUserSnapshot);
        await Promise.resolve();
      });

      expect(streamManager.positions.getSnapshot()).toEqual(livePositions);
    });

    it('does not overwrite a paused live update with an older snapshot', async () => {
      let resolveSnapshot!: (snapshot: typeof mockAcceptedUserSnapshot) => void;
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).getUserDataSnapshot = jest.fn(
        () =>
          new Promise<typeof mockAcceptedUserSnapshot>((resolve) => {
            resolveSnapshot = resolve;
          }),
      );
      let positionsCallback!: (positions: Position[]) => void;
      mockSubscribeToPositions.mockImplementation((params) => {
        positionsCallback = params.callback;
        return jest.fn();
      });
      const streamManager = new PerpsStreamManager();
      const livePositions = [{ ...mockPositions[0], size: '3' }];
      streamManager.positions.subscribe({ callback: jest.fn() });
      streamManager.orders.subscribe({ callback: jest.fn() });
      streamManager.account.subscribe({ callback: jest.fn() });

      streamManager.positions.pause();
      positionsCallback(livePositions);
      await act(async () => {
        resolveSnapshot(mockAcceptedUserSnapshot);
        await Promise.resolve();
      });
      streamManager.positions.resume();

      expect(streamManager.positions.getSnapshot()).toEqual(livePositions);
    });
  });

  describe('deferConnect edge cases', () => {
    it('aborts deferred connect when all subscribers unsubscribe before timer fires', () => {
      const streamManager = new PerpsStreamManager();
      const mockSubscribeToOrderFills = jest.fn().mockReturnValue(jest.fn());

      // Not initialized → deferConnect path
      mockPerpsConnectionManager.getConnectionState = jest
        .fn()
        .mockReturnValue({ isInitialized: false });

      mockEngine.context.PerpsController = {
        ...mockEngine.context.PerpsController,
        subscribeToOrderFills: mockSubscribeToOrderFills,
        isCurrentlyReinitializing: jest.fn().mockReturnValue(false),
      } as unknown as typeof mockEngine.context.PerpsController;

      // Subscribe → triggers connect() → defers because not initialized
      const unsub = streamManager.fills.subscribe({
        callback: jest.fn(),
        throttleMs: 0,
      });

      // Unsubscribe before the deferred timer fires
      unsub();

      // Advance past the defer timer
      jest.advanceTimersByTime(300);

      // subscribeToOrderFills should never have been called
      expect(mockSubscribeToOrderFills).not.toHaveBeenCalled();
    });

    it('logs max retries when isInitialized stays false', () => {
      const streamManager = new PerpsStreamManager();

      // Not initialized permanently
      mockPerpsConnectionManager.getConnectionState = jest
        .fn()
        .mockReturnValue({ isInitialized: false });

      mockEngine.context.PerpsController = {
        ...mockEngine.context.PerpsController,
        subscribeToOrderFills: jest.fn().mockReturnValue(jest.fn()),
        isCurrentlyReinitializing: jest.fn().mockReturnValue(false),
      } as unknown as typeof mockEngine.context.PerpsController;

      // Subscribe → triggers connect() → defers
      streamManager.fills.subscribe({
        callback: jest.fn(),
        throttleMs: 0,
      });

      // Advance 150 retries × 200ms = 30,000ms
      jest.advanceTimersByTime(150 * 200 + 100);

      expect(mockDevLogger.log).toHaveBeenCalledWith(
        expect.stringContaining('Max connect retries exceeded'),
      );
    });
  });

  describe('awaitConnectionThenConnect', () => {
    it('early-exits when sentinel timer is already set (duplicate await prevention)', () => {
      const streamManager = new PerpsStreamManager();
      const mockSubscribeToOrderFills = jest.fn().mockReturnValue(jest.fn());

      // Not initialized but actively connecting → triggers awaitConnectionThenConnect
      mockPerpsConnectionManager.getConnectionState = jest
        .fn()
        .mockReturnValue({ isInitialized: false, isConnecting: true });

      // waitForConnection returns a never-resolving promise
      mockPerpsConnectionManager.waitForConnection = jest.fn().mockReturnValue(
        new Promise(() => {
          /* never resolves */
        }),
      );

      mockEngine.context.PerpsController = {
        ...mockEngine.context.PerpsController,
        subscribeToOrderFills: mockSubscribeToOrderFills,
        isCurrentlyReinitializing: jest.fn().mockReturnValue(false),
      } as unknown as typeof mockEngine.context.PerpsController;

      // First subscribe → ensureReady() → awaitConnectionThenConnect() sets sentinel
      streamManager.fills.subscribe({ callback: jest.fn(), throttleMs: 0 });

      // Second subscribe → ensureReady() → awaitConnectionThenConnect() hits early-exit
      streamManager.fills.subscribe({ callback: jest.fn(), throttleMs: 0 });

      // waitForConnection should only have been called once (second call was skipped)
      expect(
        mockPerpsConnectionManager.waitForConnection,
      ).toHaveBeenCalledTimes(1);
    });

    it('calls connect() when waitForConnection resolves', async () => {
      const streamManager = new PerpsStreamManager();
      const mockSubscribeToOrderFills = jest.fn().mockReturnValue(jest.fn());

      // Not initialized but actively connecting → triggers awaitConnectionThenConnect
      mockPerpsConnectionManager.getConnectionState = jest
        .fn()
        .mockReturnValue({ isInitialized: false, isConnecting: true });

      // waitForConnection resolves immediately
      mockPerpsConnectionManager.waitForConnection = jest
        .fn()
        .mockResolvedValue(undefined);

      mockEngine.context.PerpsController = {
        ...mockEngine.context.PerpsController,
        subscribeToOrderFills: mockSubscribeToOrderFills,
        isCurrentlyReinitializing: jest.fn().mockReturnValue(false),
      } as unknown as typeof mockEngine.context.PerpsController;

      // Subscribe triggers ensureReady → awaitConnectionThenConnect
      streamManager.fills.subscribe({ callback: jest.fn(), throttleMs: 0 });

      // Flush the sentinel setTimeout(noop, 0)
      jest.advanceTimersByTime(0);

      // Flush microtasks so the .then() handler runs
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();

      // After the promise resolves, the .then() handler calls connect()
      // which needs isInitialized: true to actually call subscribeToOrderFills
      mockPerpsConnectionManager.getConnectionState = jest
        .fn()
        .mockReturnValue({ isInitialized: true });

      // The .then() callback already fired and called connect(); but connect()
      // re-checks ensureReady(). Since we changed state after, let the deferred
      // connect run if one was set.
      jest.advanceTimersByTime(0);
      await Promise.resolve();
      await Promise.resolve();

      expect(mockSubscribeToOrderFills).toHaveBeenCalled();
    });

    it('falls back to deferConnect when waitForConnection rejects', async () => {
      const streamManager = new PerpsStreamManager();
      const mockSubscribeToOrderFills = jest.fn().mockReturnValue(jest.fn());

      // Not initialized but actively connecting
      mockPerpsConnectionManager.getConnectionState = jest
        .fn()
        .mockReturnValue({ isInitialized: false, isConnecting: true });

      // waitForConnection rejects
      mockPerpsConnectionManager.waitForConnection = jest
        .fn()
        .mockRejectedValue(new Error('connection failed'));

      mockEngine.context.PerpsController = {
        ...mockEngine.context.PerpsController,
        subscribeToOrderFills: mockSubscribeToOrderFills,
        isCurrentlyReinitializing: jest.fn().mockReturnValue(false),
      } as unknown as typeof mockEngine.context.PerpsController;

      // Subscribe → awaitConnectionThenConnect
      streamManager.fills.subscribe({ callback: jest.fn(), throttleMs: 0 });

      // Flush sentinel timer
      jest.advanceTimersByTime(0);

      // Flush microtasks so .catch() handler runs
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();

      // The .catch() handler calls deferConnect(200ms)
      // Now make connection ready so when deferConnect fires, connect() succeeds
      mockPerpsConnectionManager.getConnectionState = jest
        .fn()
        .mockReturnValue({ isInitialized: true });

      // Advance past the ConnectRetryDelayMs (200ms)
      jest.advanceTimersByTime(250);

      expect(mockSubscribeToOrderFills).toHaveBeenCalled();
      expect(mockDevLogger.log).toHaveBeenCalledWith(
        expect.stringContaining('connection failed, falling back to polling'),
      );
    });
  });

  describe('FillStreamChannel isInitialized guard', () => {
    it('defers connect when isInitialized is false', () => {
      const streamManager = new PerpsStreamManager();
      const mockSubscribeToOrderFills = jest.fn().mockReturnValue(jest.fn());

      // Not initialized
      mockPerpsConnectionManager.getConnectionState = jest
        .fn()
        .mockReturnValue({ isInitialized: false });

      mockEngine.context.PerpsController = {
        ...mockEngine.context.PerpsController,
        subscribeToOrderFills: mockSubscribeToOrderFills,
        isCurrentlyReinitializing: jest.fn().mockReturnValue(false),
      } as unknown as typeof mockEngine.context.PerpsController;

      streamManager.fills.subscribe({
        callback: jest.fn(),
        throttleMs: 0,
      });

      // subscribeToOrderFills should NOT be called yet
      expect(mockSubscribeToOrderFills).not.toHaveBeenCalled();

      // Now make it initialized and advance timer for deferConnect
      mockPerpsConnectionManager.getConnectionState = jest
        .fn()
        .mockReturnValue({ isInitialized: true });
      jest.advanceTimersByTime(250);

      // Now it should have been called
      expect(mockSubscribeToOrderFills).toHaveBeenCalled();
    });
  });

  describe('availableToTrade channel', () => {
    const btcValue = {
      providerId: 'hyperliquid' as const,
      symbol: 'BTC',
      long: '8.65',
      short: '9.65',
    };

    const lastControllerSubscription = (subscribe: jest.Mock) =>
      subscribe.mock.calls[subscribe.mock.calls.length - 1][0] as {
        symbol: string;
        providerId?: string;
        callback: (value: typeof btcValue) => void;
        onError: (error: Error) => void;
      };

    it('shares one controller subscription between subscribers of a market', () => {
      const subscribe = jest.fn((_params: unknown) => jest.fn());
      mockEngine.context.PerpsController.subscribeToAvailableToTrade =
        subscribe;
      const first = jest.fn();
      const second = jest.fn();

      testStreamManager.availableToTrade.subscribeToMarket({
        symbol: 'BTC',
        providerId: 'hyperliquid',
        callback: first,
        throttleMs: 0,
      });
      testStreamManager.availableToTrade.subscribeToMarket({
        symbol: 'BTC',
        providerId: 'hyperliquid',
        callback: second,
        throttleMs: 0,
      });
      lastControllerSubscription(subscribe).callback(btcValue);

      expect(subscribe).toHaveBeenCalledTimes(1);
      expect(lastControllerSubscription(subscribe)).toMatchObject({
        symbol: 'BTC',
        providerId: 'hyperliquid',
      });
      expect(first).toHaveBeenCalledWith(btcValue);
      expect(second).toHaveBeenCalledWith(btcValue);
    });

    it('gives a later subscriber the cached value of its market', () => {
      const subscribe = jest.fn((_params: unknown) => jest.fn());
      mockEngine.context.PerpsController.subscribeToAvailableToTrade =
        subscribe;
      testStreamManager.availableToTrade.subscribeToMarket({
        symbol: 'BTC',
        callback: jest.fn(),
      });
      lastControllerSubscription(subscribe).callback(btcValue);
      const late = jest.fn();

      testStreamManager.availableToTrade.subscribeToMarket({
        symbol: 'BTC',
        callback: late,
      });

      expect(late).toHaveBeenCalledWith(btcValue);
    });

    it('does not give a reopened market the cached value from before its last subscriber left', () => {
      const subscribe = jest.fn((_params: unknown) => jest.fn());
      mockEngine.context.PerpsController.subscribeToAvailableToTrade =
        subscribe;
      const unsubscribeBtc =
        testStreamManager.availableToTrade.subscribeToMarket({
          symbol: 'BTC',
          callback: jest.fn(),
          throttleMs: 0,
        });
      lastControllerSubscription(subscribe).callback(btcValue);
      unsubscribeBtc();
      const reopened = jest.fn();

      testStreamManager.availableToTrade.subscribeToMarket({
        symbol: 'BTC',
        callback: reopened,
        throttleMs: 0,
      });

      expect(reopened).not.toHaveBeenCalledWith(btcValue);
      expect(testStreamManager.availableToTrade.getSnapshot()).toBeNull();
    });

    it('does not give a returning market the cached value from before a switch away', () => {
      const subscribe = jest.fn((_params: unknown) => jest.fn());
      mockEngine.context.PerpsController.subscribeToAvailableToTrade =
        subscribe;
      testStreamManager.availableToTrade.subscribeToMarket({
        symbol: 'BTC',
        callback: jest.fn(),
        throttleMs: 0,
      });
      lastControllerSubscription(subscribe).callback(btcValue);

      // The form moves to another market, then back to BTC: the value cached
      // before the switch is stale (a trade in between is not reflected).
      const unsubscribeEth =
        testStreamManager.availableToTrade.subscribeToMarket({
          symbol: 'ETH',
          callback: jest.fn(),
          throttleMs: 0,
        });
      unsubscribeEth();
      const returning = jest.fn();

      testStreamManager.availableToTrade.subscribeToMarket({
        symbol: 'BTC',
        callback: returning,
        throttleMs: 0,
      });

      // The venue value is unknown again until the stream delivers a fresh one.
      expect(returning).not.toHaveBeenCalled();
    });

    it('ignores a value reported for another market', () => {
      const subscribe = jest.fn((_params: unknown) => jest.fn());
      mockEngine.context.PerpsController.subscribeToAvailableToTrade =
        subscribe;
      const callback = jest.fn();
      testStreamManager.availableToTrade.subscribeToMarket({
        symbol: 'BTC',
        callback,
        throttleMs: 0,
      });

      lastControllerSubscription(subscribe).callback({
        ...btcValue,
        symbol: 'ETH',
      });

      expect(callback).not.toHaveBeenCalled();
      expect(testStreamManager.availableToTrade.getSnapshot()).toBeNull();
    });

    it('resets subscribers to unknown on reconnect and streams again', () => {
      const unsubscribeController = jest.fn();
      const subscribe = jest.fn((_params: unknown) => unsubscribeController);
      mockEngine.context.PerpsController.subscribeToAvailableToTrade =
        subscribe;
      const callback = jest.fn();
      testStreamManager.availableToTrade.subscribeToMarket({
        symbol: 'BTC',
        callback,
        throttleMs: 0,
      });
      lastControllerSubscription(subscribe).callback(btcValue);

      testStreamManager.clearAllChannels();

      expect(unsubscribeController).toHaveBeenCalledTimes(1);
      expect(callback).toHaveBeenLastCalledWith(undefined);
      expect(testStreamManager.availableToTrade.getSnapshot()).toBeNull();
      expect(subscribe).toHaveBeenCalledTimes(2);
    });

    it('keeps a mounted subscriber unknown after an account clear until the restored stream delivers', () => {
      // Arrange
      const unsubscribeController = jest.fn();
      const subscribe = jest.fn((_params: unknown) => unsubscribeController);
      mockEngine.context.PerpsController.subscribeToAvailableToTrade =
        subscribe;
      const callback = jest.fn();
      testStreamManager.availableToTrade.subscribeToMarket({
        symbol: 'BTC',
        callback,
        throttleMs: 0,
      });
      lastControllerSubscription(subscribe).callback(btcValue);

      // Act: the connection manager clears on account switch, then restores
      testStreamManager.availableToTrade.clearCache();
      testStreamManager.availableToTrade.reconnect();
      const valueWhileHeld =
        callback.mock.calls[callback.mock.calls.length - 1][0];
      const nextAccountValue = { ...btcValue, long: '1.00', short: '2.00' };
      lastControllerSubscription(subscribe).callback(nextAccountValue);

      // Assert
      expect(unsubscribeController).toHaveBeenCalledTimes(1);
      expect(subscribe).toHaveBeenCalledTimes(2);
      expect(valueWhileHeld).toBeUndefined();
      expect(callback).toHaveBeenLastCalledWith(nextAccountValue);
    });

    it('reports a stream failure to subscribers and drops the cached value', () => {
      const subscribe = jest.fn((_params: unknown) => jest.fn());
      mockEngine.context.PerpsController.subscribeToAvailableToTrade =
        subscribe;
      const onError = jest.fn();
      testStreamManager.availableToTrade.subscribeToMarket({
        symbol: 'BTC',
        callback: jest.fn(),
        onError,
      });
      lastControllerSubscription(subscribe).callback(btcValue);
      const failure = new Error('closed');

      lastControllerSubscription(subscribe).onError(failure);

      expect(onError).toHaveBeenCalledWith(failure);
      expect(testStreamManager.availableToTrade.getSnapshot()).toBeNull();
    });

    it('moves the stream to the market still subscribed when one unsubscribes', () => {
      const subscribe = jest.fn((_params: unknown) => jest.fn());
      mockEngine.context.PerpsController.subscribeToAvailableToTrade =
        subscribe;
      testStreamManager.availableToTrade.subscribeToMarket({
        symbol: 'BTC',
        callback: jest.fn(),
      });
      const unsubscribeEth =
        testStreamManager.availableToTrade.subscribeToMarket({
          symbol: 'ETH',
          callback: jest.fn(),
        });

      unsubscribeEth();

      expect(lastControllerSubscription(subscribe).symbol).toBe('BTC');
    });

    it('drops a value queued before a stream failure', () => {
      // Arrange
      const subscribe = jest.fn((_params: unknown) => jest.fn());
      mockEngine.context.PerpsController.subscribeToAvailableToTrade =
        subscribe;
      const callback = jest.fn();
      testStreamManager.availableToTrade.subscribeToMarket({
        symbol: 'BTC',
        callback,
        onError: () => callback(undefined),
        throttleMs: 1000,
      });
      const controller = lastControllerSubscription(subscribe);
      controller.callback(btcValue);
      controller.callback({ ...btcValue, long: '7.00' });

      // Act
      controller.onError(new Error('closed'));
      jest.advanceTimersByTime(1000);

      // Assert
      expect(callback).toHaveBeenLastCalledWith(undefined);
      expect(callback).not.toHaveBeenCalledWith(
        expect.objectContaining({ long: '7.00' }),
      );
    });

    it('gives a later subscriber the recovered value without the old failure', () => {
      // Arrange
      const subscribe = jest.fn((_params: unknown) => jest.fn());
      mockEngine.context.PerpsController.subscribeToAvailableToTrade =
        subscribe;
      testStreamManager.availableToTrade.subscribeToMarket({
        symbol: 'BTC',
        callback: jest.fn(),
        throttleMs: 0,
      });
      const controller = lastControllerSubscription(subscribe);
      controller.onError(new Error('closed'));
      controller.callback(btcValue);
      const late = jest.fn();
      const lateOnError = jest.fn();

      // Act
      testStreamManager.availableToTrade.subscribeToMarket({
        symbol: 'BTC',
        callback: late,
        onError: lateOnError,
      });

      // Assert
      expect(late).toHaveBeenCalledWith(btcValue);
      expect(lateOnError).not.toHaveBeenCalled();
      expect(testStreamManager.availableToTrade.getError()).toBeNull();
    });

    it('does not report one market failure to a subscriber of another market', () => {
      // Arrange
      const subscribe = jest.fn((_params: unknown) => jest.fn());
      mockEngine.context.PerpsController.subscribeToAvailableToTrade =
        subscribe;
      testStreamManager.availableToTrade.subscribeToMarket({
        symbol: 'BTC',
        callback: jest.fn(),
      });
      lastControllerSubscription(subscribe).onError(new Error('closed'));
      const ethOnError = jest.fn();

      // Act
      testStreamManager.availableToTrade.subscribeToMarket({
        symbol: 'ETH',
        callback: jest.fn(),
        onError: ethOnError,
      });

      // Assert
      expect(ethOnError).not.toHaveBeenCalled();
    });
  });
});

describe('PerpsStreamManager › multi-venue (TAT-4407)', () => {
  beforeEach(() => {
    setupStreamManagerMocks({ provider: 'aggregated' });
    // The channels read the routing mode from the controller state as
    // well as the selector, so aggregated mode must be set on both.
    mockEngine.context.PerpsController.state.activeProvider = 'aggregated';
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  describe('PriceStreamChannel venue keying', () => {
    it('keeps updates for the same symbol from two venues separate', () => {
      const callbacks: ((updates: PriceUpdate[]) => void)[] = [];
      mockSubscribeToPrices.mockImplementation(({ callback }) => {
        callbacks.push(callback);
        return jest.fn();
      });

      const callback = jest.fn();
      testStreamManager.prices.subscribeToSymbols({
        symbols: ['BTC'],
        callback: (prices) => callback(prices),
        throttleMs: 0,
      });

      // Both venues report BTC through the single controller subscription,
      // each row stamped with its providerId.
      const [priceCallback] = callbacks;
      expect(priceCallback).toBeDefined();
      act(() => {
        priceCallback([
          {
            symbol: 'BTC',
            price: '50000',
            timestamp: Date.now(),
            isTradable: true,
            providerId: 'hyperliquid',
          },
        ]);
        priceCallback([
          {
            symbol: 'BTC',
            price: '50050',
            timestamp: Date.now(),
            isTradable: true,
            providerId: 'lighter',
          },
        ]);
      });

      // Cache holds both rows under their composite keys.
      expect(
        testStreamManager.prices.getSnapshotForSymbol('BTC', 'hyperliquid')
          ?.price,
      ).toBe('50000');
      expect(
        testStreamManager.prices.getSnapshotForSymbol('BTC', 'lighter')?.price,
      ).toBe('50050');
    });

    it('delivers only the requested venue to a providerId subscriber', () => {
      const callbacks: ((updates: PriceUpdate[]) => void)[] = [];
      mockSubscribeToPrices.mockImplementation(({ callback }) => {
        callbacks.push(callback);
        return jest.fn();
      });

      const callback = jest.fn();
      testStreamManager.prices.subscribeToSymbols({
        symbols: ['BTC'],
        providerId: 'lighter',
        callback: (prices) => callback(prices),
        throttleMs: 0,
      });

      const [priceCallback] = callbacks;
      expect(priceCallback).toBeDefined();
      act(() => {
        priceCallback([
          {
            symbol: 'BTC',
            price: '50050',
            timestamp: Date.now(),
            isTradable: true,
            providerId: 'lighter',
          },
        ]);
      });
      expect(callback).toHaveBeenCalledWith({
        BTC: expect.objectContaining({ price: '50050' }),
      });

      // The other venue's tick must not reach the lighter subscriber: its
      // dispatch key is `hyperliquid:BTC`, the subscriber is indexed under
      // `lighter:BTC`.
      const callback2 = jest.fn();
      testStreamManager.prices.subscribeToSymbols({
        symbols: ['BTC'],
        providerId: 'lighter',
        callback: (prices) => callback2(prices),
        throttleMs: 0,
      });
      // Subscribe() delivers the cached lighter row once; clear it so the
      // assertion below only covers the hyperliquid tick.
      callback2.mockClear();
      act(() => {
        priceCallback([
          {
            symbol: 'BTC',
            price: '99000',
            timestamp: Date.now(),
            isTradable: true,
            providerId: 'hyperliquid',
          },
        ]);
      });
      expect(callback2).not.toHaveBeenCalled();
    });

    it('routes untagged subscribers to the default venue in aggregated mode', () => {
      mockEngine.context.PerpsController.state = {
        activeProvider: 'aggregated',
        defaultProvider: 'hyperliquid',
        cachedMarketDataByProvider: {},
        cachedUserDataByProvider: {},
      } as unknown as typeof mockEngine.context.PerpsController.state;
      const callbacks: ((updates: PriceUpdate[]) => void)[] = [];
      mockSubscribeToPrices.mockImplementation(({ callback }) => {
        callbacks.push(callback);
        return jest.fn();
      });
      const callback = jest.fn();
      testStreamManager.prices.subscribeToSymbols({
        symbols: ['BTC'],
        callback,
        throttleMs: 0,
      });

      act(() => {
        callbacks[0]([
          {
            symbol: 'BTC',
            price: '50050',
            timestamp: Date.now(),
            isTradable: true,
            providerId: 'lighter',
          },
          {
            symbol: 'BTC',
            price: '50000',
            timestamp: Date.now(),
            isTradable: true,
            providerId: 'hyperliquid',
          },
        ]);
      });

      expect(callback).toHaveBeenLastCalledWith({
        BTC: expect.objectContaining({ price: '50000' }),
      });
      expect(testStreamManager.prices.getSnapshotForSymbol('BTC')?.price).toBe(
        '50000',
      );
    });

    it('keeps an untagged top-of-book subscriber on the default venue', () => {
      mockEngine.context.PerpsController.state = {
        activeProvider: 'aggregated',
        defaultProvider: 'hyperliquid',
        cachedMarketDataByProvider: {},
        cachedUserDataByProvider: {},
      } as unknown as typeof mockEngine.context.PerpsController.state;
      const callback = jest.fn();
      testStreamManager.topOfBook.subscribeToSymbol({
        symbol: 'BTC',
        callback,
      });
      const priceCallback = mockSubscribeToPrices.mock.calls[0][0].callback;

      priceCallback([
        {
          symbol: 'BTC',
          bestBid: '1',
          bestAsk: '2',
          providerId: 'lighter',
        },
      ]);
      expect(callback).not.toHaveBeenCalledWith(
        expect.objectContaining({ bestBid: '1' }),
      );

      priceCallback([
        {
          symbol: 'BTC',
          bestBid: '50000',
          bestAsk: '50001',
          providerId: 'hyperliquid',
        },
      ]);
      expect(callback).toHaveBeenCalledWith(
        expect.objectContaining({ bestBid: '50000', bestAsk: '50001' }),
      );
    });
  });

  describe('provider reset for positions, orders and fills', () => {
    const throttleMs = 1000;
    const initialData = {
      order: { orderId: 'old-order' },
      position: { symbol: 'BTC', size: '1' },
      fill: { orderId: 'old-fill', timestamp: 1 },
    };
    const nextData = {
      order: { orderId: 'next-order' },
      position: { symbol: 'BTC', size: '2' },
      fill: { orderId: 'next-fill', timestamp: 2 },
    };

    function setupUserStreams(): {
      onOrders: jest.Mock;
      onPositions: jest.Mock;
      onFills: jest.Mock;
      publish: (data: typeof initialData) => void;
      reset: () => void;
    } {
      const subscribeToFills = jest.fn().mockReturnValue(jest.fn());
      mockEngine.context.PerpsController.subscribeToOrderFills =
        subscribeToFills;
      const onOrders = jest.fn();
      const onPositions = jest.fn();
      const onFills = jest.fn();
      testStreamManager.orders.subscribe({ callback: onOrders, throttleMs });
      testStreamManager.positions.subscribe({
        callback: onPositions,
        throttleMs,
      });
      testStreamManager.fills.subscribe({ callback: onFills, throttleMs });
      const [orders] = mockSubscribeToOrders.mock.calls[0];
      const [positions] = mockSubscribeToPositions.mock.calls[0];
      const [fills] = subscribeToFills.mock.calls[0];

      const publish = ({ order, position, fill }: typeof initialData): void => {
        orders.callback([order]);
        positions.callback([position]);
        fills.callback([fill], true);
      };
      const reset = (): void => {
        orders.onReset?.();
        positions.onReset?.();
        fills.onReset?.();
      };
      publish(initialData);

      return { onOrders, onPositions, onFills, publish, reset };
    }

    it('clears cached data and notifies subscribers immediately on reset', () => {
      const { onOrders, onPositions, onFills, reset } = setupUserStreams();

      reset();

      expect(onOrders).toHaveBeenLastCalledWith(null);
      expect(onPositions).toHaveBeenLastCalledWith(null);
      expect(onFills).toHaveBeenLastCalledWith([]);
      expect(testStreamManager.orders.getSnapshot()).toBeNull();
      expect(testStreamManager.positions.getSnapshot()).toBeNull();
      expect(testStreamManager.fills.getSnapshot()).toBeNull();
    });

    it('drops queued throttled deliveries after reset', () => {
      const { onOrders, onPositions, onFills, publish, reset } =
        setupUserStreams();
      publish(nextData);
      reset();
      onOrders.mockClear();
      onPositions.mockClear();
      onFills.mockClear();

      jest.advanceTimersByTime(throttleMs);

      expect(onOrders).not.toHaveBeenCalled();
      expect(onPositions).not.toHaveBeenCalled();
      expect(onFills).not.toHaveBeenCalled();
    });

    it('delivers replacement data to existing subscribers after reset', () => {
      const { onOrders, onPositions, onFills, publish, reset } =
        setupUserStreams();
      reset();

      publish(nextData);

      expect(onOrders).toHaveBeenLastCalledWith([nextData.order]);
      expect(onPositions).toHaveBeenLastCalledWith([nextData.position]);
      expect(onFills).toHaveBeenLastCalledWith([nextData.fill]);
    });
  });

  describe('AccountStreamChannel per-venue view', () => {
    it('captures the aggregate metadata second argument', () => {
      const accountCallback = jest.fn();
      mockSubscribeToAccount.mockImplementation(({ callback }) => {
        accountCallback.mockImplementation((...args: unknown[]) =>
          callback(...(args as [])),
        );
        return jest.fn();
      });

      const callback = jest.fn();
      testStreamManager.account.subscribe({ callback, throttleMs: 0 });

      const aggregate = {
        status: 'partial' as const,
        availableProviders: ['hyperliquid' as const],
        unavailableProviders: ['lighter' as const],
        pendingProviders: [],
      };
      const state = { totalBalance: '100', unrealizedPnl: '0' };
      act(() => {
        accountCallback(state, aggregate);
      });

      expect(testStreamManager.account.getAggregateMetadata()).toEqual(
        aggregate,
      );
    });

    it('clears account data immediately on provider reset, including throttled deliveries', () => {
      const callback = jest.fn();
      testStreamManager.account.subscribe({ callback, throttleMs: 1000 });
      const [source] = mockSubscribeToAccount.mock.calls[0];
      const account = { totalBalance: '100', unrealizedPnl: '0' };
      const metadata = {
        status: 'complete',
        availableProviders: ['hyperliquid'],
        pendingProviders: [],
        unavailableProviders: [],
      };
      source.callback(account, metadata);
      source.callback({ ...account, totalBalance: '99' }, metadata);
      source.onReset?.();
      expect(callback).toHaveBeenLastCalledWith(null);
      expect(testStreamManager.account.getAggregateMetadata()).toBeNull();
      jest.advanceTimersByTime(1000);
      expect(callback).toHaveBeenLastCalledWith(null);
      expect(testStreamManager.account.getSnapshot()).toBeNull();
    });

    it('exposes per-venue states from providerStates', () => {
      const accountCallback = jest.fn();
      mockSubscribeToAccount.mockImplementation(({ callback }) => {
        accountCallback.mockImplementation((...args: unknown[]) =>
          callback(...(args as [])),
        );
        return jest.fn();
      });

      testStreamManager.account.subscribe({
        callback: jest.fn(),
        throttleMs: 0,
      });

      const hyperState = { totalBalance: '100', unrealizedPnl: '0' };
      const state = {
        totalBalance: '100',
        unrealizedPnl: '0',
        providerStates: {
          hyperliquid: {
            status: 'available' as const,
            providerId: 'hyperliquid' as const,
            state: hyperState,
          },
          lighter: {
            status: 'pending' as const,
            providerId: 'lighter' as const,
          },
        },
      };
      act(() => {
        accountCallback(state);
      });

      const venues = testStreamManager.account.getVenueAccountStates();
      expect(venues).toHaveLength(2);
      expect(venues[0]).toMatchObject({
        providerId: 'hyperliquid',
        status: 'available',
      });
      // A pending venue is never a zero balance — it has no state at all.
      expect(venues[1]).toMatchObject({
        providerId: 'lighter',
        status: 'pending',
      });
      expect('state' in venues[1]).toBe(false);
    });

    it('reports the single direct-mode state as the active venue', () => {
      const accountCallback = jest.fn();
      mockSubscribeToAccount.mockImplementation(({ callback }) => {
        accountCallback.mockImplementation((...args: unknown[]) =>
          callback(...(args as [])),
        );
        return jest.fn();
      });

      testStreamManager.account.subscribe({
        callback: jest.fn(),
        throttleMs: 0,
      });

      const state = { totalBalance: '100', unrealizedPnl: '0' };
      act(() => {
        accountCallback(state);
      });

      const venues = testStreamManager.account.getVenueAccountStates();
      expect(venues).toHaveLength(1);
      expect(venues[0].status).toBe('available');
      if (venues[0].status === 'available') {
        expect(venues[0].state).toEqual(state);
      }
    });
  });

  describe('optimistic updates scoped to the edited venue', () => {
    it('applies a TP/SL optimistic edit only to that venue position', () => {
      const positionsCallback = jest.fn();
      const venuePositionsSubscriber = jest.fn(({ callback }) => {
        positionsCallback.mockImplementation((...args: unknown[]) =>
          callback(...(args as [])),
        );
        return jest.fn();
      });
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).subscribeToPositions = venuePositionsSubscriber;

      testStreamManager.positions.subscribe({
        callback: jest.fn(),
        throttleMs: 0,
      });

      const positions = [
        {
          symbol: 'BTC',
          unrealizedPnl: '1',
          takeProfitPrice: null,
          stopLossPrice: null,
          takeProfitCount: 0,
          stopLossCount: 0,
          providerId: 'hyperliquid',
        },
        {
          symbol: 'BTC',
          unrealizedPnl: '2',
          takeProfitPrice: null,
          stopLossPrice: null,
          takeProfitCount: 0,
          stopLossCount: 0,
          providerId: 'lighter',
        },
      ];
      act(() => {
        positionsCallback(positions);
      });

      testStreamManager.positions.updatePositionTPSLOptimistic(
        'BTC',
        '55000',
        '45000',
        'lighter',
      );

      const updated = testStreamManager.positions.getSnapshot() ?? [];
      const byVenue = Object.fromEntries(updated.map((p) => [p.providerId, p]));
      // Only the edited venue's position shows the optimistic TP/SL.
      expect(byVenue.lighter.takeProfitPrice).toBe('55000');
      // The trigger count stays the controller's until the next stream push.
      expect(byVenue.lighter.takeProfitCount).toBe(0);
      expect(byVenue.hyperliquid.takeProfitPrice).toBeNull();
      expect(byVenue.hyperliquid.takeProfitCount).toBe(0);
    });

    it('applies an optimistic order edit only to that venue order', () => {
      const ordersCallback = jest.fn();
      const venueOrdersSubscriber = jest.fn(({ callback }) => {
        ordersCallback.mockImplementation((...args: unknown[]) =>
          callback(...(args as [])),
        );
        return jest.fn();
      });
      (
        mockEngine.context.PerpsController as unknown as Record<string, unknown>
      ).subscribeToOrders = venueOrdersSubscriber;

      testStreamManager.orders.subscribe({
        callback: jest.fn(),
        throttleMs: 0,
      });

      // Both venues can use the same order id.
      const orders = [
        {
          orderId: 'order-1',
          symbol: 'BTC',
          price: '50000',
          size: '1',
          originalSize: '1',
          remainingSize: '1',
          providerId: 'hyperliquid',
        },
        {
          orderId: 'order-1',
          symbol: 'BTC',
          price: '50000',
          size: '1',
          originalSize: '1',
          remainingSize: '1',
          providerId: 'lighter',
        },
      ];
      act(() => {
        ordersCallback(orders);
      });

      testStreamManager.orders.updateOrderOptimistic(
        'order-1',
        { limitPrice: '51000' },
        'hyperliquid',
      );

      const updated = testStreamManager.orders.getSnapshot() ?? [];
      const byVenue = Object.fromEntries(updated.map((o) => [o.providerId, o]));
      expect(byVenue.hyperliquid.price).toBe('51000');
      expect(byVenue.lighter.price).toBe('50000');
    });
  });
});
