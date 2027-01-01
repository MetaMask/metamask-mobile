/**
 * E2E Perps Controller Mixin
 *
 * Applies E2E mocking methods to the existing PerpsController
 * during E2E test initialization. This approach allows us to override
 * controller methods without modifying production code.
 */

import { PerpsE2EMockService } from '../mock-responses/perps/perps-e2e-mocks';
import {
  type OrderParams,
  type OrderResult,
  type AccountState,
  type Position,
  type Order,
  type OrderFill,
  type PriceUpdate,
  type ClosePositionParams,
  type LiquidationPriceParams,
  type Funding,
  type UpdatePositionTPSLParams,
  type PerpsControllerState,
  type GetMarketsParams,
  type MarketInfo,
  type MarginAdjustmentLimits,
  type OrderBookData,
  type OrderBookLevel,
  TRADING_DEFAULTS,
  WebSocketConnectionState,
} from '@metamask/perps-controller';

// Interface for controller with update method access
interface ControllerWithUpdate {
  update: (fn: (state: PerpsControllerState) => void) => void;
}

type PerpsDepositTransactionType = 'perpsDepositAndOrder' | 'perpsDeposit';

type AddTransactionMessengerResult =
  | {
      result?: Promise<string>;
      transactionMeta?: { id?: string };
      transactionMetaId?: string;
      id?: string;
    }
  | undefined;

const PERPS_DEPOSIT_ADD_TRANSACTION_TIMEOUT_MS = 1200;

/** Deep mock book: 1 bp between levels, $10M per level. */
const E2E_ORDER_BOOK_LEVELS = 10;
const E2E_ORDER_BOOK_STEP = 0.0001;
const E2E_ORDER_BOOK_LEVEL_NOTIONAL_USD = 10_000_000;

/** Size decimals aligned with typical HyperLiquid main-DEX markets (used by order form). */
const E2E_MARKET_SZ_DECIMALS: Record<string, number> = {
  BTC: 3,
  ETH: 4,
  SOL: 2,
};

function parseMockMaxLeverageFormatted(maxLeverage: string): number {
  const match = /^(\d+)/.exec(maxLeverage.trim());
  return match ? Number.parseInt(match[1], 10) : 40;
}

/**
 * E2E Controller Method Overrides
 * These methods replace controller methods when applied via applyE2EPerpsControllerMocks
 */
export class E2EControllerOverrides {
  private mockService = PerpsE2EMockService.getInstance();
  private controller: unknown; // Reference to the actual controller for Redux updates

  constructor(controller: unknown) {
    this.controller = controller;
  }

  // Mock order placement
  async placeOrder(params: OrderParams): Promise<OrderResult> {
    console.log('E2E Mock: Intercepted placeOrder:', params.symbol);
    const result = this.mockService.mockPlaceOrder(params);

    // Update Redux state to reflect the new position/balance
    const mockAccount = this.mockService.getMockAccountState();

    try {
      (this.controller as ControllerWithUpdate).update(
        (state: PerpsControllerState) => {
          state.accountState = mockAccount;
          state.lastUpdateTimestamp = Date.now();
          state.lastError = null;
        },
      );
    } catch (e) {
      console.error('E2E Mock: placeOrder — controller.update() failed:', e);
    }

    return result;
  }

  /**
   * Best effort: if messenger returns a real transaction id, use it.
   * Never throw here; fallback keeps E2E stable.
   */
  private async mockPerpsDepositTransaction(params: {
    fallbackTxId: string;
    transactionType: PerpsDepositTransactionType;
  }): Promise<{ result: Promise<string> }> {
    const { fallbackTxId, transactionType } = params;
    const controllerRecord = this.controller as Record<string, unknown>;
    const messenger = controllerRecord.messenger as
      | { call: (...args: unknown[]) => unknown }
      | undefined;

    let resolvedTxId = fallbackTxId;

    if (messenger) {
      try {
        const selectedAccounts = messenger.call(
          'AccountTreeController:getAccountsFromSelectedAccountGroup',
        ) as { address?: string }[];
        const fromAddress = selectedAccounts?.[0]?.address;
        const networkClientId = messenger.call(
          'NetworkController:findNetworkClientIdByChainId',
          '0xa4b1',
        ) as string | undefined;

        if (fromAddress && networkClientId) {
          const recipientPadded = fromAddress
            .toLowerCase()
            .replace('0x', '')
            .padStart(64, '0');
          const amountPadded = '0'.padStart(64, '0');
          const transferData = `0xa9059cbb${recipientPadded}${amountPadded}`;

          const addTransactionCall = Promise.resolve(
            messenger.call(
              'TransactionController:addTransaction',
              {
                from: fromAddress,
                to: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
                value: '0x0',
                data: transferData,
                gas: '0x493e0',
              },
              {
                networkClientId,
                origin: 'metamask',
                skipInitialGasEstimate: true,
                type: transactionType,
              },
            ),
          ) as Promise<AddTransactionMessengerResult>;

          const addTransactionSafe = addTransactionCall.catch(
            (): AddTransactionMessengerResult => undefined,
          );

          const timeout = new Promise<undefined>((resolve) =>
            setTimeout(
              () => resolve(undefined),
              PERPS_DEPOSIT_ADD_TRANSACTION_TIMEOUT_MS,
            ),
          );
          const maybeAddResult = await Promise.race([
            addTransactionSafe,
            timeout,
          ]);

          resolvedTxId =
            maybeAddResult?.transactionMeta?.id ??
            maybeAddResult?.transactionMetaId ??
            maybeAddResult?.id ??
            fallbackTxId;
        }
      } catch (e) {
        console.warn(
          'E2E Mock: mockPerpsDepositTransaction messenger call failed, using fallback txId:',
          e,
        );
        resolvedTxId = fallbackTxId;
      }
    }

    try {
      (this.controller as ControllerWithUpdate).update(
        (state: PerpsControllerState) => {
          state.lastDepositTransactionId = resolvedTxId;
          state.lastUpdateTimestamp = Date.now();
          state.lastError = null;
        },
      );
    } catch (e) {
      console.error(
        'E2E Mock: mockPerpsDepositTransaction — controller.update() failed:',
        e,
      );
    }

    return { result: Promise.resolve(resolvedTxId) };
  }

  /**
   * Return MarketInfo for mock markets so usePerpsMarketData finds the asset by symbol
   * (MarketInfo.name is the universe / ticker, e.g. ETH). Without this, default HyperLiquid
   * HTTP mocks return empty meta and the order form shows "Invalid asset" before placing a trade.
   */
  async getMarkets(params?: GetMarketsParams): Promise<MarketInfo[]> {
    const mockMarkets = this.mockService.getMockMarkets();
    const marketInfos: MarketInfo[] = mockMarkets.map((m) => ({
      name: m.symbol,
      szDecimals: E2E_MARKET_SZ_DECIMALS[m.symbol] ?? 4,
      maxLeverage: parseMockMaxLeverageFormatted(m.maxLeverage),
      marginTableId: 1,
      minimumOrderSize: TRADING_DEFAULTS.amount.mainnet,
    }));

    const symbols = params?.symbols;
    if (symbols?.length) {
      const wanted = new Set(symbols.map((s) => s.toUpperCase()));
      return marketInfos.filter((mi) => wanted.has(mi.name.toUpperCase()));
    }

    return marketInfos;
  }

  // Mock one-click trade deposit initialization used by navigateToOrder()
  async depositWithOrder(): Promise<{ result: Promise<string> }> {
    return this.mockPerpsDepositTransaction({
      fallbackTxId: `0xmock_perps_deposit_with_order_${Date.now()}`,
      transactionType: 'perpsDepositAndOrder',
    });
  }

  // Mock deposit initialization; placeOrder mirrors the controller's deposit-and-order route
  async depositWithConfirmation(
    params: { placeOrder?: boolean } = {},
  ): Promise<{ result: Promise<string> }> {
    if (params.placeOrder) {
      return this.depositWithOrder();
    }
    return this.mockPerpsDepositTransaction({
      fallbackTxId: `0xmock_perps_deposit_with_confirmation_${Date.now()}`,
      transactionType: 'perpsDeposit',
    });
  }

  // Mock liquidation price calculation: return entry price (0% distance scenario)
  async calculateLiquidationPrice(
    params: LiquidationPriceParams,
  ): Promise<string> {
    const entry = Number(params.entryPrice);
    if (!Number.isFinite(entry)) {
      return '0.00';
    }
    // Provide deterministic, realistic liquidation distance for E2E:
    // Long: 20% below entry, Short: 20% above entry
    const isLong = params.direction === 'long';
    const liq = isLong ? entry * 0.8 : entry * 1.2;
    return liq.toFixed(2);
  }

  // Mock account state with Redux update
  async getAccountState(): Promise<AccountState> {
    console.log('E2E Mock: Intercepted getAccountState');
    const mockAccount = this.mockService.getMockAccountState();

    // Update Redux state just like the real controller does
    try {
      (this.controller as ControllerWithUpdate).update(
        (state: PerpsControllerState) => {
          state.accountState = mockAccount;
          state.lastUpdateTimestamp = Date.now();
          state.lastError = null;
        },
      );
    } catch (e) {
      console.error(
        'E2E Mock: getAccountState — controller.update() failed:',
        e,
      );
    }

    return mockAccount;
  }

  // Mock historical orders
  async getOrders(): Promise<Order[]> {
    // Return combined open orders and historical (canceled/filled) orders
    const openOrders = this.mockService.getMockOrders();
    const historicalOrders = this.mockService.getMockOrdersHistory();
    return [...openOrders, ...historicalOrders];
  }

  // Mock historical order fills (trades)
  async getOrderFills(): Promise<OrderFill[]> {
    const fills = this.mockService.getMockOrderFills();
    return fills;
  }

  // Mock funding history
  async getFunding(): Promise<Funding[]> {
    const funding = this.mockService.mockGetFunding();
    return funding;
  }

  // Mock positions with Redux update
  async getPositions(): Promise<Position[]> {
    console.log('E2E Mock: Intercepted getPositions');
    const mockPositions = this.mockService.getMockPositions();

    // Update Redux state
    try {
      (this.controller as ControllerWithUpdate).update(
        (state: PerpsControllerState) => {
          state.lastUpdateTimestamp = Date.now();
          state.lastError = null;
        },
      );
    } catch (e) {
      console.error('E2E Mock: getPositions — controller.update() failed:', e);
    }

    return mockPositions;
  }

  // Mock close position
  async closePosition(params: ClosePositionParams): Promise<OrderResult> {
    console.log('E2E Mock: Intercepted closePosition:', {
      symbol: params.symbol,
      size: params.size,
      orderType: params.orderType,
    });

    const result = this.mockService.mockClosePosition(
      params.symbol,
      params.size,
    );

    // Update Redux state to reflect the position closure
    const mockAccount = this.mockService.getMockAccountState();

    try {
      (this.controller as ControllerWithUpdate).update(
        (state: PerpsControllerState) => {
          state.accountState = mockAccount;
          state.lastUpdateTimestamp = Date.now();
          state.lastError = null;
        },
      );
    } catch (e) {
      console.error('E2E Mock: closePosition — controller.update() failed:', e);
    }

    return result;
  }

  // Mock cancel order
  async cancelOrder(params: {
    orderId: string;
    coin: string;
  }): Promise<OrderResult> {
    const result = this.mockService.mockCancelOrder(params.orderId);
    try {
      (this.controller as ControllerWithUpdate).update(
        (state: PerpsControllerState) => {
          state.lastUpdateTimestamp = Date.now();
          state.lastError = null;
        },
      );
    } catch (e) {
      console.error('E2E Mock: cancelOrder — controller.update() failed:', e);
    }
    return result;
  }

  // Mock TP/SL update creating trigger orders
  async updatePositionTPSL(
    params: UpdatePositionTPSLParams,
  ): Promise<OrderResult> {
    const result = this.mockService.mockUpdatePositionTPSL(params);
    // Refresh Redux timestamp after TP/SL changes
    try {
      (this.controller as ControllerWithUpdate).update(
        (state: PerpsControllerState) => {
          state.lastUpdateTimestamp = Date.now();
          state.lastError = null;
        },
      );
    } catch (e) {
      console.error(
        'E2E Mock: updatePositionTPSL — controller.update() failed:',
        e,
      );
    }
    return result;
  }

  // Mock account subscription
  subscribeToAccount(params: {
    callback: (data: AccountState) => void;
  }): () => void {
    console.log('E2E Mock: Intercepted subscribeToAccount');
    const mockAccount = this.mockService.getMockAccountState();

    // Register for live updates
    this.mockService.registerAccountCallback(params.callback);

    // Send initial data
    setTimeout(() => params.callback(mockAccount), 0);
    return () => this.mockService.unregisterAccountCallback(params.callback);
  }

  // Mock positions subscription
  subscribeToPositions(params: {
    callback: (data: Position[]) => void;
  }): () => void {
    console.log('E2E Mock: Intercepted subscribeToPositions');
    const mockPositions = this.mockService.getMockPositions();

    // Register for live updates
    this.mockService.registerPositionCallback(params.callback);

    // Send initial data
    setTimeout(() => params.callback(mockPositions), 0);
    return () => this.mockService.unregisterPositionCallback(params.callback);
  }

  // Mock orders subscription
  subscribeToOrders(params: { callback: (data: Order[]) => void }): () => void {
    console.log('E2E Mock: Intercepted subscribeToOrders');
    this.mockService.registerOrderCallback(params.callback);
    setTimeout(() => params.callback(this.mockService.getMockOrders()), 0);
    return () => this.mockService.unregisterOrderCallback(params.callback);
  }

  // Mock order fills subscription
  subscribeToOrderFills(params: {
    callback: (data: OrderFill[]) => void;
  }): () => void {
    console.log('E2E Mock: Intercepted subscribeToOrderFills');
    const mockFills = this.mockService.getMockOrderFills();
    setTimeout(() => params.callback(mockFills), 0);
    return () => undefined;
  }

  // Mock price subscription
  subscribeToPrices(params: {
    symbols: string[];
    callback: (data: PriceUpdate[]) => void;
  }): () => void {
    console.log('E2E Mock: Intercepted subscribeToPrices:', params.symbols);
    const allPrices = this.mockService.getMockPrices();

    const filteredPrices: PriceUpdate[] = params.symbols
      .map((symbol) => allPrices[symbol])
      .filter(Boolean);

    setTimeout(() => params.callback(filteredPrices), 0);
    return () => undefined;
  }

  // Mock L2 order book subscription. Market-order liquidity checks block
  // submission on an empty book, so E2E needs depth that fills any test size
  // well within the default slippage cap.
  subscribeToOrderBook(params: {
    symbol: string;
    levels?: number;
    callback: (data: OrderBookData) => void;
  }): () => void {
    console.log('E2E Mock: Intercepted subscribeToOrderBook:', params.symbol);
    const midPrice = Number(
      this.mockService.getMockPrices()[params.symbol]?.price,
    );
    if (!(midPrice > 0)) {
      return () => undefined;
    }

    const levelCount = params.levels ?? E2E_ORDER_BOOK_LEVELS;
    const sizePerLevel = E2E_ORDER_BOOK_LEVEL_NOTIONAL_USD / midPrice;
    const buildSide = (direction: 1 | -1): OrderBookLevel[] => {
      let totalNotional = 0;
      return Array.from({ length: levelCount }, (_, index) => {
        const price =
          midPrice * (1 + direction * (index + 1) * E2E_ORDER_BOOK_STEP);
        const notional = sizePerLevel * price;
        totalNotional += notional;
        return {
          price: price.toPrecision(8),
          size: sizePerLevel.toString(),
          total: (sizePerLevel * (index + 1)).toString(),
          notional: notional.toString(),
          totalNotional: totalNotional.toString(),
        };
      });
    };
    const bids = buildSide(-1);
    const asks = buildSide(1);
    const spread = Number(asks[0].price) - Number(bids[0].price);
    const orderBook: OrderBookData = {
      bids,
      asks,
      spread: spread.toString(),
      spreadPercentage: ((spread / midPrice) * 100).toString(),
      midPrice: midPrice.toString(),
      lastUpdated: Date.now(),
      maxTotal: (sizePerLevel * levelCount).toString(),
    };

    setTimeout(() => params.callback(orderBook), 0);
    return () => undefined;
  }
}

/**
 * Apply E2E mocks to PerpsController
 * This function should be called during E2E test initialization
 */
export function applyE2EPerpsControllerMocks(controller: unknown): void {
  console.log('Applying E2E mocks to PerpsController...');

  const overrides = new E2EControllerOverrides(controller);

  // Override key methods with E2E mocks
  const methodsToOverride = [
    'placeOrder',
    'depositWithOrder',
    'depositWithConfirmation',
    'cancelOrder',
    'getAccountState',
    'getPositions',
    'getMarkets',
    'closePosition',
    'updatePositionTPSL',
    'calculateLiquidationPrice',
    'getOrders',
    'getOrderFills',
    'getFunding',
    'subscribeToAccount',
    'subscribeToPositions',
    'subscribeToOrders',
    'subscribeToOrderFills',
    'subscribeToPrices',
    'subscribeToOrderBook',
  ];

  methodsToOverride.forEach((method) => {
    try {
      const controllerRecord = controller as unknown as Record<string, unknown>;
      const overridesRecord = overrides as unknown as Record<string, unknown>;
      if (overridesRecord[method]) {
        // Store original if it exists
        if (controllerRecord[method]) {
          controllerRecord[`_original_${method}`] = controllerRecord[method];
        }
        // Own-property override so Engine.context.PerpsController.placeOrder
        // cannot fall through to TradingService → real HyperLiquidProvider
        // (which surfaces the "Order failed / funds returned" toast).
        const mockFn = (
          overridesRecord[method] as (...args: unknown[]) => unknown
        ).bind(overrides);
        Object.defineProperty(controllerRecord, method, {
          value: mockFn,
          writable: true,
          configurable: true,
          enumerable: true,
        });
        console.log(`Mocked ${method} method`);
      } else {
        console.warn(
          `E2E Mock: Override for '${method}' not found in E2EControllerOverrides — skipping`,
        );
      }
    } catch (e) {
      console.error(
        `E2E Mock: Failed to override '${method}' on PerpsController:`,
        e,
      );
    }
  });

  // Wrap getActiveProvider so history calls made via provider use mocks too
  const controllerRecord = controller as unknown as Record<string, unknown>;
  const originalGetActiveProvider = controllerRecord.getActiveProvider as
    | (() => unknown)
    | undefined;
  controllerRecord._original_getActiveProvider = originalGetActiveProvider;
  controllerRecord.getActiveProvider = function getActiveProviderMocked() {
    const provider = originalGetActiveProvider
      ? originalGetActiveProvider.call(controller)
      : {};
    const providerRecord = provider as Record<string, unknown>;

    // Keep connection manager healthy in E2E by forcing provider health/status to connected.
    providerRecord.ping = async () => undefined;
    providerRecord.getWebSocketConnectionState = () =>
      WebSocketConnectionState.Connected;
    providerRecord.subscribeToConnectionState = (
      listener: (state: WebSocketConnectionState, attempt: number) => void,
    ) => {
      setTimeout(() => listener(WebSocketConnectionState.Connected, 0), 0);
      return () => undefined;
    };

    // Patch trading + history methods so provider path also uses E2E mocks.
    // PerpsController.placeOrder delegates to TradingService → provider.placeOrder;
    // if the controller-level override is skipped, this still intercepts.
    providerRecord.placeOrder = (
      overrides.placeOrder as (...args: unknown[]) => unknown
    ).bind(overrides);
    providerRecord.cancelOrder = (
      overrides.cancelOrder as (...args: unknown[]) => unknown
    ).bind(overrides);
    providerRecord.closePosition = (
      overrides.closePosition as (...args: unknown[]) => unknown
    ).bind(overrides);
    providerRecord.updatePositionTPSL = (
      overrides.updatePositionTPSL as (...args: unknown[]) => unknown
    ).bind(overrides);
    providerRecord.getOrders = (
      overrides.getOrders as (...args: unknown[]) => unknown
    ).bind(overrides);
    providerRecord.getOrderFills = (
      overrides.getOrderFills as (...args: unknown[]) => unknown
    ).bind(overrides);
    providerRecord.getFunding = (
      overrides.getFunding as (...args: unknown[]) => unknown
    ).bind(overrides);
    providerRecord.getMarkets = (
      overrides.getMarkets as (...args: unknown[]) => unknown
    ).bind(overrides);
    providerRecord.getUserHistory = () => {
      const service = PerpsE2EMockService.getInstance();
      return service.getMockUserHistory();
    };

    // Pass-through others unchanged
    return providerRecord;
  };

  // Initialize Redux state with mock data immediately
  const mockService = PerpsE2EMockService.getInstance();

  // If the controller has a mockProfile in its state (injected via Fixture), apply it
  try {
    const maybeState = (controller as { state?: { mockProfile?: string } })
      ?.state;
    if (maybeState?.mockProfile) {
      console.log(
        'E2E Mock: Applying profile from fixture:',
        maybeState.mockProfile,
      );
      PerpsE2EMockService.setProfile(maybeState.mockProfile);
      mockService.reset();
    }
  } catch (e) {
    console.warn(
      'E2E Mock: Failed to read mockProfile from controller state — using default profile:',
      e,
    );
  }
  const mockAccount = mockService.getMockAccountState();
  const mockPositions = mockService.getMockPositions();

  console.log('Initializing Redux state with mock data:', {
    spendableBalance: mockAccount.spendableBalance,
    withdrawableBalance: mockAccount.spendableBalance,
    totalBalance: mockAccount.totalBalance,
    positionsCount: mockPositions.length,
  });

  try {
    (controller as ControllerWithUpdate).update(
      (state: PerpsControllerState) => {
        state.accountState = mockAccount;
        state.lastUpdateTimestamp = Date.now();
        state.lastError = null;
        state.isEligible = true;
      },
    );
  } catch (e) {
    console.error(
      'E2E Mock: applyE2EPerpsControllerMocks — initial controller.update() failed. ' +
        'This may cause the app to crash or display stale state:',
      e,
    );
  }

  keepMockAccountStateOnController(controller, mockService);

  console.log('✅ E2E PerpsController mocks applied with initial state');
}

/**
 * `@metamask/perps-controller` >= 25 clears `state.accountState` (and
 * `perpsBalances`) whenever the selected trading account changes, which
 * happens right after login once the account tree resolves the selected
 * account. The E2E stream mocks never write account data back to the
 * controller (the real `subscribeToAccount` does), so the seeded mock account
 * is lost. Redux consumers such as
 * `useDefaultPayWithTokenWhenNoPerpsBalance` then see a zero spendable
 * balance and default the order sheet to a pay-with token (ETH). That puts
 * Transaction Pay in the critical path of order entry and withdrawals, where
 * no quotes are mocked, so the fees row never resolves and the CTA /
 * Continue button stays disabled.
 *
 * Re-seed the mock account whenever the controller clears it.
 */
function keepMockAccountStateOnController(
  controller: unknown,
  mockService: PerpsE2EMockService,
): void {
  const messenger = (
    controller as {
      messenger?: {
        subscribe: (event: string, handler: () => void) => void;
      };
    }
  ).messenger;

  if (typeof messenger?.subscribe !== 'function') {
    console.warn(
      'E2E Mock: controller messenger unavailable — cannot protect mock accountState from being cleared',
    );
    return;
  }

  const reseedWhenCleared = (): void => {
    // Read the live state rather than the event payload: `BaseController`
    // publishes both events for one update, each carrying that update's
    // (cleared) payload, so the payload would trigger a redundant re-seed.
    const currentState = (controller as { state?: PerpsControllerState }).state;
    if (currentState?.accountState) {
      return;
    }
    try {
      (controller as ControllerWithUpdate).update(
        (draft: PerpsControllerState) => {
          draft.accountState = mockService.getMockAccountState();
          draft.lastUpdateTimestamp = Date.now();
        },
      );
    } catch (e) {
      console.error('E2E Mock: failed to re-seed mock accountState:', e);
    }
  };

  // `BaseController` publishes `stateChange` (legacy name, still used by the
  // Engine allowlist) and `stateChanged` (its replacement) on every update.
  // Listen to both so this keeps working whichever one a future
  // `@metamask/base-controller` stops publishing; the handler is idempotent.
  messenger.subscribe('PerpsController:stateChange', reseedWhenCleared);
  messenger.subscribe('PerpsController:stateChanged', reseedWhenCleared);
}

/**
 * Plain channel map before Proxy wrapping (used for contract checks and stream mock shape).
 */
export function buildE2EMockStreamManagerPlain(): Record<
  string,
  Record<string, unknown>
> {
  // Use centralized E2E mock service for consistent state
  const mockService = PerpsE2EMockService.getInstance();
  const mockMarkets = mockService.getMockMarkets();
  const mockPrices = mockService.getMockPrices();
  const subscribeToEmptyCaps = ({
    callback,
  }: {
    callback: (data: string[]) => void;
  }) => {
    const timer = setTimeout(() => callback([]), 0);
    return () => clearTimeout(timer);
  };

  /**
   * Production stream channels expose sync `getSnapshot()` for cold-start reads.
   * Hooks (e.g. usePerpsMarkets, usePerpsLivePositions) call it on every render.
   * Without these methods the E2E mock throws: TypeError: undefined is not a function
   * when the wallet home mounts after login.
   */
  return {
    prices: {
      getSnapshot: (): Record<string, PriceUpdate> => mockPrices,
      getSnapshotForSymbol: (symbol: string): PriceUpdate | null =>
        mockPrices[symbol] ?? null,
      subscribe: (params: {
        callback: (data: Record<string, PriceUpdate>) => void;
      }) => {
        setTimeout(() => params.callback(mockPrices), 0);
        return () => undefined;
      },
      subscribeToSymbols: (params: {
        callback: (data: Record<string, PriceUpdate>) => void;
        symbols: string[];
      }) => {
        const filteredPrices = Object.fromEntries(
          params.symbols
            .map((symbol) => [symbol, mockPrices[symbol]])
            .filter(([, price]) => price),
        );
        setTimeout(() => params.callback(filteredPrices), 0);
        return () => undefined;
      },
    },
    /**
     * Focused single-symbol price channel (production FocusedPriceStreamChannel).
     * `usePerpsLiveFocusedPrice` calls `focusedPrice.subscribeToSymbol` on mount
     * for detail/ticket/order-book screens; omitting it made those screens throw
     * `TypeError: undefined is not a function` right after tapping a market row,
     * which surfaced as "market row not found" in Detox/Appium perps flows.
     */
    focusedPrice: {
      getSnapshot: (): PriceUpdate | undefined | null => null,
      getError: (): Error | null => null,
      clearCache: (): void => undefined,
      subscribeToSymbol: (params: {
        symbol: string;
        callback: (update: PriceUpdate | undefined) => void;
      }) => {
        setTimeout(() => params.callback(mockPrices[params.symbol]), 0);
        return () => undefined;
      },
    },
    marketData: {
      getSnapshot: () => mockService.getMockMarkets(),
      refresh: async (): Promise<void> => {
        await Promise.resolve();
      },
      subscribe: (params: { callback: (data: unknown[]) => void }) => {
        console.log('E2E Mock: marketData.subscribe called');
        console.log(
          'E2E Mock: Providing markets:',
          mockMarkets.length,
          'markets',
        );
        console.log(
          'E2E Mock: Market symbols:',
          mockMarkets.map((m) => m.symbol),
        );
        setTimeout(() => {
          console.log(
            'E2E Mock: Calling market data callback with',
            mockMarkets.length,
            'markets',
          );
          params.callback(mockMarkets);
        }, 0);
        return () => undefined;
      },
    },
    account: {
      getAggregateMetadata: (): null => null,
      getLastFreshDeliveryAt: (): number | null => Date.now(),
      getSnapshot: () => mockService.getMockAccountState(),
      // Production StreamChannel API — place-order CUF ends read this after
      // a successful submit. Missing → TypeError → "Order failed" toast even
      // though mockPlaceOrder already succeeded.
      getLastDeliveredAt: (): number | null => Date.now(),
      subscribe: (params: {
        callback: (data: AccountState | null) => void;
      }) => {
        // Register callback for live updates
        mockService.registerAccountCallback(params.callback);
        // Send initial data
        setTimeout(() => params.callback(mockService.getMockAccountState()), 0);
        return () => mockService.unregisterAccountCallback(params.callback);
      },
    },
    orders: {
      getSnapshot: () => mockService.getMockOrders(),
      getError: (): Error | null => null,
      getLastDeliveredAt: (): number | null => Date.now(),
      subscribe: (params: { callback: (data: Order[]) => void }) => {
        // Register for live updates
        mockService.registerOrderCallback(params.callback);
        // Send initial snapshot
        setTimeout(() => params.callback(mockService.getMockOrders()), 0);
        return () => mockService.unregisterOrderCallback(params.callback);
      },
    },
    positions: {
      getSnapshot: () => mockService.getMockPositions(),
      getLastDeliveredAt: (): number | null => Date.now(),
      subscribe: (params: { callback: (data: Position[]) => void }) => {
        // Register callback for live updates when positions change
        mockService.registerPositionCallback(params.callback);
        // Send initial data
        setTimeout(() => params.callback(mockService.getMockPositions()), 0);
        return () => mockService.unregisterPositionCallback(params.callback);
      },
      updatePositionTPSLOptimistic: (
        _coin: string,
        _takeProfitPrice: string | undefined,
        _stopLossPrice: string | undefined,
      ): void => {
        // No-op: E2E mock has no WebSocket position cache like production.
      },
    },
    fills: {
      getSnapshot: () => mockService.getMockOrderFills(),
      getError: (): Error | null => null,
      subscribe: (params: { callback: (data: OrderFill[]) => void }) => {
        setTimeout(() => params.callback(mockService.getMockOrderFills()), 0);
        return () => undefined;
      },
    },
    oiCaps: {
      subscribe: subscribeToEmptyCaps,
      subscribeToSymbol: subscribeToEmptyCaps,
    },
    topOfBook: {
      subscribeToSymbol: (params: {
        symbol: string;
        callback: (
          data:
            | { bestBid?: string; bestAsk?: string; spread?: string }
            | undefined,
        ) => void;
      }) => {
        // Return undefined - no top of book data in E2E tests by default
        setTimeout(() => params.callback(undefined), 0);
        return () => undefined;
      },
    },
    marginLimits: {
      subscribeToSymbol: (params: {
        callback: (limits: MarginAdjustmentLimits) => void;
      }) => {
        params.callback({ status: 'unavailable', reason: 'provider' });
        return () => undefined;
      },
      reopenFailed: (): void => undefined,
    },
    candles: {
      subscribe: (params: { callback: (data: unknown) => void }) => {
        // Return CandleData-like payload to match consumers that access
        // candleData.candles on homepage sparklines.
        setTimeout(() => params.callback({ candles: [] }), 0);
        return () => undefined;
      },
      // PerpsOrderView reads the cached chart close synchronously for the
      // trade sheet header; no cached chart exists in E2E mocks.
      getCachedData: (): null => null,
      isChartCacheFresh: (): boolean => false,
      fetchHistoricalCandles: async (
        _symbol: string,
        _interval: unknown,
        _duration: unknown,
      ): Promise<void> => {
        await Promise.resolve();
      },
    },
  };
}

/**
 * Create E2E mock stream manager for PerpsStreamProvider
 */
export function createE2EMockStreamManager(): unknown {
  console.log('Creating E2E mock stream manager');

  const streamManager = buildE2EMockStreamManagerPlain();

  // Wrap each channel in a Proxy so any missing property access is logged
  // immediately — no static list to maintain, catches anything production
  // hooks call regardless of when new methods are added.
  const wrapChannel = (
    channel: Record<string, unknown>,
    channelName: string,
  ): Record<string, unknown> =>
    new Proxy(channel, {
      get(target, prop: string | symbol) {
        const value = Reflect.get(target, prop);
        if (typeof prop === 'string' && value === undefined) {
          console.error(
            `E2E Mock: createE2EMockStreamManager — '${channelName}.${prop}' is missing. ` +
              'This will crash when production hooks call it.',
          );
        }
        return value;
      },
    });

  const managerRecord = streamManager as Record<
    string,
    Record<string, unknown>
  >;
  for (const channelName of Object.keys(managerRecord)) {
    managerRecord[channelName] = wrapChannel(
      managerRecord[channelName],
      channelName,
    );
  }

  return streamManager;
}

export default {
  applyE2EPerpsControllerMocks,
  createE2EMockStreamManager,
  PerpsE2EMockService,
};
