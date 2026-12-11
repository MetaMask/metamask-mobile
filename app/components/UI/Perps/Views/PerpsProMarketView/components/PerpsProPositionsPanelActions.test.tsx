import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import {
  PERPS_CONSTANTS,
  PERPS_EVENT_VALUE,
  type Order,
  type Position,
} from '@metamask/perps-controller';
import React from 'react';
import { useSelector } from 'react-redux';
import Routes from '../../../../../../constants/navigation/Routes';
import { ImpactMoment, playImpact } from '../../../../../../util/haptics';
import Logger from '../../../../../../util/Logger';
import { PerpsProMarketViewSelectorsIDs } from '../../../Perps.testIds';
import { usePerpsProPositionsPanelActions } from '../../../hooks/usePerpsProPositionsPanelActions';
import {
  selectPerpsEligibility,
  selectPerpsNetwork,
  selectPerpsProvider,
} from '../../../selectors/perpsController';
import { PERPS_SHARE_POSITION_SOURCE } from '../../PerpsSharePositionView/PerpsSharePositionView.constants';
import PerpsProPositionCard from './PerpsProPositionCard';
import PerpsProOrderCard from './PerpsProOrderCard';
import PerpsProUnrealizedPnl from './PerpsProUnrealizedPnl';

jest.mock('../../../components/PerpsTokenLogo', () => 'PerpsTokenLogo');
jest.mock('../../../../../../util/haptics');
jest.mock('../../../../../../util/Logger', () => ({
  __esModule: true,
  default: { error: jest.fn(), log: jest.fn() },
}));

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: jest.fn(() => true),
}));

const mockNavigate = jest.fn();
const mockNavigateToClosePosition = jest.fn();
const mockNavigateToAdjustMargin = jest.fn();
const mockSharePosition = jest.fn();
const mockScreenVsBottomSheetAbTest = { useBottomSheet: true };
const mockCancelOrder = jest.fn();
const mockEditOrder = jest.fn();
const mockShowToast = jest.fn();
const mockGate = jest.fn((callback: () => void | Promise<void>) => callback());

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate }),
}));

jest.mock('../../../../Compliance', () => ({
  useComplianceGate: () => ({ gate: mockGate }),
}));

jest.mock('../../../hooks/usePerpsEventTracking', () => ({
  usePerpsEventTracking: () => ({ track: jest.fn() }),
}));

jest.mock('../../../hooks/usePerpsNavigation', () => ({
  usePerpsNavigation: () => ({
    navigateToClosePosition: mockNavigateToClosePosition,
    navigateToAdjustMargin: mockNavigateToAdjustMargin,
  }),
}));

jest.mock('../../../hooks/usePerpsScreenVsBottomSheetAbTest', () => ({
  usePerpsScreenVsBottomSheetAbTest: () => mockScreenVsBottomSheetAbTest,
}));

jest.mock('../../../hooks/usePerpsSharePosition', () => ({
  usePerpsSharePosition: () => ({ sharePosition: mockSharePosition }),
}));

jest.mock('../../../hooks/usePerpsTrading', () => ({
  usePerpsTrading: () => ({
    cancelOrder: mockCancelOrder,
    editOrder: mockEditOrder,
  }),
}));

const mockHandleUpdateTPSL = jest.fn();
const mockUpdateOrderOptimistic = jest.fn();

jest.mock('../../../providers/PerpsStreamManager', () => ({
  usePerpsStream: () => ({
    orders: {
      updateOrderOptimistic: mockUpdateOrderOptimistic,
      getSnapshot: jest.fn(() => null),
    },
    positions: {
      getSnapshot: jest.fn(() => null),
      subscribe: jest.fn(() => jest.fn()),
    },
  }),
}));

jest.mock('../../../hooks/usePerpsSelector', () => ({
  usePerpsSelector: () => undefined,
}));

jest.mock('../../../hooks/stream/usePerpsLivePositions', () => ({
  usePerpsLivePositions: () => ({
    positions: [],
    isInitialLoading: false,
  }),
}));

jest.mock('../../../hooks/usePerpsTPSLUpdate', () => ({
  usePerpsTPSLUpdate: () => ({
    handleUpdateTPSL: mockHandleUpdateTPSL,
    isUpdating: false,
  }),
}));

jest.mock('../../../hooks/usePerpsMarketData', () => ({
  usePerpsMarketData: () => ({
    marketData: { szDecimals: 3 },
    isLoading: false,
    error: null,
  }),
}));

jest.mock('../../../hooks/usePerpsToasts', () => ({
  __esModule: true,
  default: () => ({
    showToast: mockShowToast,
    PerpsToastOptions: {
      orderManagement: {
        shared: {
          submitting: jest.fn(() => ({ title: 'submitting' })),
          cancellationInProgress: jest.fn(() => ({ title: 'canceling' })),
          cancellationSuccess: jest.fn(() => ({ title: 'success' })),
          cancellationFailed: { title: 'failed' },
        },
        limit: {
          confirmed: jest.fn(() => ({ title: 'confirmed' })),
          creationFailed: jest.fn(() => ({ title: 'creation-failed' })),
          editSubmitting: jest.fn(() => ({ title: 'edit-submitting' })),
          editConfirmed: jest.fn(() => ({ title: 'edit-confirmed' })),
          editFailed: jest.fn(() => ({ title: 'edit-failed' })),
        },
      },
    },
  }),
}));

jest.mock(
  '../../../Views/PerpsCloseAllPositionsView/PerpsCloseAllPositionsView',
  () => {
    const { View } = jest.requireActual('react-native');
    return function PerpsCloseAllPositionsView({
      enableHaptics,
    }: {
      enableHaptics?: boolean;
    }) {
      return (
        <View
          testID="perps-close-all-positions-view"
          accessibilityLabel={enableHaptics ? 'haptics-enabled' : 'haptics-off'}
        />
      );
    };
  },
);

jest.mock(
  '../../../Views/PerpsCancelAllOrdersView/PerpsCancelAllOrdersView',
  () => {
    const { View } = jest.requireActual('react-native');
    return function PerpsCancelAllOrdersView(props: {
      orders?: { orderId: string }[];
      isFiltered?: boolean;
    }) {
      return (
        <View
          testID="perps-cancel-all-orders-view"
          orderIds={(props.orders ?? []).map((order) => order.orderId)}
          isFiltered={props.isFiltered}
        />
      );
    };
  },
);

jest.mock(
  '../../../components/PerpsFlipPositionConfirmSheet/PerpsFlipPositionConfirmSheet',
  () => {
    const { View } = jest.requireActual('react-native');
    return function PerpsFlipPositionConfirmSheet({
      enableHaptics,
    }: {
      enableHaptics?: boolean;
    }) {
      return (
        <View
          testID="perps-flip-position-confirm-sheet"
          accessibilityLabel={enableHaptics ? 'haptics-enabled' : 'haptics-off'}
        />
      );
    };
  },
);

jest.mock(
  '../../../Views/PerpsSelectAdjustMarginActionView/PerpsSelectAdjustMarginActionView',
  () => {
    const { View } = jest.requireActual('react-native');
    return function PerpsSelectAdjustMarginActionView({
      enableHaptics,
      useBottomSheet,
    }: {
      enableHaptics?: boolean;
      useBottomSheet?: boolean;
    }) {
      return (
        <View
          testID="perps-select-adjust-margin-action-view"
          accessibilityLabel={enableHaptics ? 'haptics-enabled' : 'haptics-off'}
          accessibilityHint={
            useBottomSheet ? 'bottom-sheet-treatment' : 'screen-control'
          }
        />
      );
    };
  },
);

jest.mock('../../../components/PerpsBottomSheetTooltip', () => {
  const { View } = jest.requireActual('react-native');
  return function PerpsBottomSheetTooltip() {
    return <View testID="perps-bottom-sheet-tooltip" />;
  };
});

jest.mock(
  '../../../components/PerpsLimitPriceBottomSheet/PerpsLimitPriceBottomSheet',
  () => {
    const { View, Pressable, Text } = jest.requireActual('react-native');
    return function PerpsLimitPriceBottomSheet({
      onConfirm,
    }: {
      onConfirm: (price: string) => void;
    }) {
      return (
        <View testID="perps-limit-price-bottom-sheet">
          <Pressable
            testID="perps-limit-price-confirm"
            onPress={() => onConfirm('170')}
          >
            <Text>Confirm</Text>
          </Pressable>
        </View>
      );
    };
  },
);

jest.mock(
  '../../../components/PerpsOrderSizeBottomSheet/PerpsOrderSizeBottomSheet',
  () => {
    const { View, Pressable, Text } = jest.requireActual('react-native');
    return function PerpsOrderSizeBottomSheet({
      onConfirm,
    }: {
      onConfirm: (size: string) => void;
    }) {
      return (
        <View testID="perps-order-size-bottom-sheet">
          <Pressable
            testID="perps-order-size-confirm"
            onPress={() => onConfirm('2')}
          >
            <Text>Confirm</Text>
          </Pressable>
        </View>
      );
    };
  },
);

const position: Position = {
  symbol: 'ETH',
  size: '1.5',
  entryPrice: '2900',
  positionValue: '4350',
  unrealizedPnl: '150',
  marginUsed: '1450',
  leverage: { type: 'isolated', value: 3 },
  liquidationPrice: '2500',
  maxLeverage: 50,
  returnOnEquity: '0.103',
  cumulativeFunding: { allTime: '0', sinceOpen: '0', sinceChange: '0' },
  takeProfitCount: 0,
  stopLossCount: 0,
};

const order: Order = {
  orderId: 'order-1',
  symbol: 'SOL',
  side: 'buy',
  size: '1',
  originalSize: '1',
  filledSize: '0',
  remainingSize: '1',
  price: '160.71',
  orderType: 'limit',
  status: 'open',
  timestamp: 1_711_756_800_000, // 2024-03-30T00:00:00.000Z — fixed for determinism
  reduceOnly: false,
  isTrigger: false,
};

const ActionHarness = ({
  onReady,
  renderSheetArgs,
}: {
  onReady: (
    actions: ReturnType<typeof usePerpsProPositionsPanelActions>,
  ) => void;
  renderSheetArgs?: Parameters<
    ReturnType<typeof usePerpsProPositionsPanelActions>['renderActionSheets']
  >;
}) => {
  const actions = usePerpsProPositionsPanelActions();
  React.useEffect(() => {
    onReady(actions);
  }, [actions, onReady]);

  return <>{actions.renderActionSheets(...(renderSheetArgs ?? []))}</>;
};

describe('usePerpsProPositionsPanelActions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useSelector as jest.Mock).mockReturnValue(true);
    mockCancelOrder.mockResolvedValue({ success: true });
    mockEditOrder.mockResolvedValue({ success: true });
  });

  it('navigates to close position with existing flow attribution', async () => {
    let actions:
      | ReturnType<typeof usePerpsProPositionsPanelActions>
      | undefined;

    render(
      <ActionHarness
        onReady={(readyActions) => {
          actions = readyActions;
        }}
      />,
    );

    await act(async () => {
      actions?.handleClosePosition(position);
    });

    expect(mockGate).toHaveBeenCalled();
    expect(mockNavigateToClosePosition).toHaveBeenCalledWith(
      position,
      'perp_asset_screen',
      expect.objectContaining({
        buttonClicked: 'close',
        buttonLocation: 'perp_market_details',
        enableHaptics: true,
      }),
    );
    expect(playImpact).toHaveBeenCalledWith(ImpactMoment.PageNavigation);
  });

  it('keeps haptics silent when eligibility blocks an action', async () => {
    (useSelector as jest.Mock)
      .mockReset()
      .mockReturnValueOnce(false)
      .mockReturnValue('0x123');
    let actions:
      | ReturnType<typeof usePerpsProPositionsPanelActions>
      | undefined;
    render(
      <ActionHarness
        onReady={(readyActions) => {
          actions = readyActions;
        }}
      />,
    );

    await act(async () => {
      actions?.handleClosePosition(position);
    });

    expect(mockNavigateToClosePosition).not.toHaveBeenCalled();
    expect(playImpact).not.toHaveBeenCalled();
  });

  it('logs error with source, active provider, and Perps network when a gated action throws', async () => {
    (useSelector as jest.Mock).mockImplementation((selector: unknown) => {
      if (selector === selectPerpsEligibility) {
        return true;
      }
      if (selector === selectPerpsProvider) {
        return 'hyperliquid';
      }
      if (selector === selectPerpsNetwork) {
        return 'testnet';
      }
      return '0x123';
    });
    const error = new Error('navigation failed');
    mockNavigateToClosePosition.mockImplementationOnce(() => {
      throw error;
    });

    let actions:
      | ReturnType<typeof usePerpsProPositionsPanelActions>
      | undefined;
    render(
      <ActionHarness
        onReady={(readyActions) => {
          actions = readyActions;
        }}
      />,
    );

    await act(async () => {
      actions?.handleClosePosition(position);
    });

    await waitFor(() => {
      expect(Logger.error).toHaveBeenCalledWith(error, {
        tags: {
          feature: PERPS_CONSTANTS.FeatureName,
          provider: 'hyperliquid',
          network: 'testnet',
        },
        context: {
          name: 'usePerpsProPositionsPanelActions.runGatedEligibleAction',
          data: {
            source: PERPS_EVENT_VALUE.SOURCE.CLOSE_POSITION_ACTION,
            provider: 'hyperliquid',
            network: 'testnet',
          },
        },
      });
    });
  });

  it('opens reverse confirmation sheet for the selected position', async () => {
    let actions:
      | ReturnType<typeof usePerpsProPositionsPanelActions>
      | undefined;

    render(
      <ActionHarness
        onReady={(readyActions) => {
          actions = readyActions;
        }}
      />,
    );

    await act(async () => {
      actions?.handleReversePosition(position);
    });

    await waitFor(() => {
      expect(
        screen.getByTestId('perps-flip-position-confirm-sheet'),
      ).toHaveProp('accessibilityLabel', 'haptics-enabled');
    });
    expect(playImpact).toHaveBeenCalledWith(ImpactMoment.PageNavigation);
  });

  it('shares the position with its derived mark price', async () => {
    let actions:
      | ReturnType<typeof usePerpsProPositionsPanelActions>
      | undefined;

    render(
      <ActionHarness
        onReady={(readyActions) => {
          actions = readyActions;
        }}
      />,
    );

    await act(async () => {
      actions?.handleSharePosition(position);
    });

    expect(mockSharePosition).toHaveBeenCalledWith(
      position,
      '2900',
      PERPS_SHARE_POSITION_SOURCE.PRO_POSITIONS_PANEL,
    );
    expect(playImpact).toHaveBeenCalledWith(ImpactMoment.PageNavigation);
  });

  it('cancels an order using the existing trading flow', async () => {
    let actions:
      | ReturnType<typeof usePerpsProPositionsPanelActions>
      | undefined;

    render(
      <ActionHarness
        onReady={(readyActions) => {
          actions = readyActions;
        }}
      />,
    );

    await act(async () => {
      await actions?.handleCancelOrder(order);
    });

    expect(mockCancelOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: order.orderId,
        symbol: order.symbol,
        trackingData: expect.objectContaining({
          source: 'perp_asset_screen',
        }),
      }),
    );
    expect(mockShowToast).toHaveBeenCalled();
    expect(playImpact).toHaveBeenCalledTimes(1);
    expect(playImpact).toHaveBeenCalledWith(ImpactMoment.PrimaryCTA);
  });

  it('reports an accepted order cancellation to the panel', async () => {
    const onOrderCanceled = jest.fn();
    let actions:
      | ReturnType<typeof usePerpsProPositionsPanelActions>
      | undefined;
    render(
      <ActionHarness
        onReady={(readyActions) => {
          actions = readyActions;
        }}
      />,
    );

    await act(async () => {
      await actions?.handleCancelOrder(order, onOrderCanceled);
    });

    expect(onOrderCanceled).toHaveBeenCalledWith(order);
  });

  it('does not report a rejected order cancellation to the panel', async () => {
    const onOrderCanceled = jest.fn();
    mockCancelOrder.mockResolvedValueOnce({ success: false });
    let actions:
      | ReturnType<typeof usePerpsProPositionsPanelActions>
      | undefined;
    render(
      <ActionHarness
        onReady={(readyActions) => {
          actions = readyActions;
        }}
      />,
    );

    await act(async () => {
      await actions?.handleCancelOrder(order, onOrderCanceled);
    });

    expect(onOrderCanceled).not.toHaveBeenCalled();
  });

  it('keeps haptics silent for a non-cancelable order', async () => {
    let actions:
      | ReturnType<typeof usePerpsProPositionsPanelActions>
      | undefined;
    render(
      <ActionHarness
        onReady={(readyActions) => {
          actions = readyActions;
        }}
      />,
    );

    await act(async () => {
      await actions?.handleCancelOrder({
        ...order,
        orderId: 'order-1-synthetic-tp',
        isSynthetic: true,
      });
    });

    expect(mockCancelOrder).not.toHaveBeenCalled();
    expect(playImpact).not.toHaveBeenCalled();
  });

  it('edits an order price through the limit price sheet', async () => {
    let resolveEdit!: (value: { success: boolean }) => void;
    mockEditOrder.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveEdit = resolve;
        }),
    );
    let actions:
      | ReturnType<typeof usePerpsProPositionsPanelActions>
      | undefined;

    render(
      <ActionHarness
        onReady={(readyActions) => {
          actions = readyActions;
        }}
      />,
    );

    await act(async () => {
      actions?.handleEditOrderPrice(order);
    });

    await waitFor(() => {
      expect(
        screen.getByTestId('perps-limit-price-bottom-sheet'),
      ).toBeOnTheScreen();
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId('perps-limit-price-confirm'));
    });

    expect(
      screen.queryByTestId('perps-limit-price-bottom-sheet'),
    ).not.toBeOnTheScreen();
    expect(mockUpdateOrderOptimistic).toHaveBeenCalledWith(
      order.orderId,
      {
        limitPrice: '170',
      },
      order.providerId,
    );
    expect(mockEditOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: order.orderId,
        newOrder: expect.objectContaining({
          symbol: order.symbol,
          price: '170',
          orderType: 'limit',
        }),
      }),
    );

    await act(async () => {
      resolveEdit({ success: true });
    });

    expect(mockShowToast).toHaveBeenCalled();
    expect(playImpact).toHaveBeenNthCalledWith(1, ImpactMoment.PageNavigation);
    expect(playImpact).toHaveBeenNthCalledWith(2, ImpactMoment.PrimaryCTA);
  });

  it('edits an order size through the size bottom sheet', async () => {
    let resolveEdit!: (value: { success: boolean }) => void;
    mockEditOrder.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveEdit = resolve;
        }),
    );
    let actions:
      | ReturnType<typeof usePerpsProPositionsPanelActions>
      | undefined;

    render(
      <ActionHarness
        onReady={(readyActions) => {
          actions = readyActions;
        }}
      />,
    );

    await act(async () => {
      actions?.handleEditOrderSize(order);
    });

    await waitFor(() => {
      expect(
        screen.getByTestId('perps-order-size-bottom-sheet'),
      ).toBeOnTheScreen();
    });
    expect(playImpact).toHaveBeenCalledWith(ImpactMoment.PageNavigation);

    await act(async () => {
      fireEvent.press(screen.getByTestId('perps-order-size-confirm'));
    });

    expect(
      screen.queryByTestId('perps-order-size-bottom-sheet'),
    ).not.toBeOnTheScreen();
    expect(mockUpdateOrderOptimistic).toHaveBeenCalledWith(
      order.orderId,
      {
        size: '2',
      },
      order.providerId,
    );
    expect(mockEditOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: order.orderId,
        newOrder: expect.objectContaining({
          symbol: order.symbol,
          size: '2',
          orderType: 'limit',
        }),
      }),
    );

    await act(async () => {
      resolveEdit({ success: true });
    });

    expect(mockShowToast).toHaveBeenCalled();
  });

  it('renders close-all sheet when handler is invoked', async () => {
    let actions:
      | ReturnType<typeof usePerpsProPositionsPanelActions>
      | undefined;

    render(
      <ActionHarness
        onReady={(readyActions) => {
          actions = readyActions;
        }}
      />,
    );

    await act(async () => {
      actions?.handleCloseAllPress();
    });

    expect(mockGate).toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByTestId('perps-close-all-positions-view')).toHaveProp(
        'accessibilityLabel',
        'haptics-enabled',
      );
    });
    expect(playImpact).toHaveBeenCalledWith(ImpactMoment.PageNavigation);
  });

  it('renders cancel-all sheet scoped to the passed orders when handler is invoked', async () => {
    let actions:
      | ReturnType<typeof usePerpsProPositionsPanelActions>
      | undefined;
    const filteredOrders: Order[] = [
      { ...order, orderId: 'eth-1', symbol: 'ETH' },
    ];

    render(
      <ActionHarness
        onReady={(readyActions) => {
          actions = readyActions;
        }}
        renderSheetArgs={[undefined, undefined, filteredOrders, true]}
      />,
    );

    await act(async () => {
      actions?.handleCancelAllPress();
    });

    expect(mockGate).toHaveBeenCalled();
    await waitFor(() => {
      expect(
        screen.getByTestId('perps-cancel-all-orders-view'),
      ).toBeOnTheScreen();
    });
    const sheet = screen.getByTestId('perps-cancel-all-orders-view');
    expect(sheet.props.orderIds).toEqual(['eth-1']);
    expect(sheet.props.isFiltered).toBe(true);
  });
});

describe('PerpsProPositionsPanel action callbacks', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useSelector as jest.Mock).mockReturnValue(true);
    mockCancelOrder.mockResolvedValue({ success: true });
    mockEditOrder.mockResolvedValue({ success: true });
    mockScreenVsBottomSheetAbTest.useBottomSheet = true;
  });

  it('invokes position action callbacks from card controls', () => {
    const onClose = jest.fn();
    const onReverse = jest.fn();
    const onShare = jest.fn();

    render(
      <PerpsProPositionCard
        position={position}
        onClose={onClose}
        onReverse={onReverse}
        onShare={onShare}
      />,
    );

    fireEvent.press(
      screen.getByTestId(PerpsProMarketViewSelectorsIDs.POSITION_CLOSE),
    );
    fireEvent.press(
      screen.getByTestId(PerpsProMarketViewSelectorsIDs.POSITION_REVERSE),
    );
    fireEvent.press(
      screen.getByTestId(PerpsProMarketViewSelectorsIDs.POSITION_SHARE),
    );

    expect(onClose).toHaveBeenCalledWith(position);
    expect(onReverse).toHaveBeenCalledWith(position);
    expect(onShare).toHaveBeenCalledWith(position);
  });

  it('opens the action-choice sheet when edit margin is pressed for control', async () => {
    mockScreenVsBottomSheetAbTest.useBottomSheet = false;

    let actions:
      | ReturnType<typeof usePerpsProPositionsPanelActions>
      | undefined;

    render(
      <ActionHarness
        onReady={(readyActions) => {
          actions = readyActions;
        }}
      />,
    );

    await act(async () => {
      actions?.handleEditPositionMargin(position);
    });

    await waitFor(() => {
      expect(
        screen.getByTestId('perps-select-adjust-margin-action-view'),
      ).toHaveProp('accessibilityLabel', 'haptics-enabled');
    });
    expect(
      screen.getByTestId('perps-select-adjust-margin-action-view'),
    ).toHaveProp('accessibilityHint', 'screen-control');
    expect(mockNavigateToAdjustMargin).not.toHaveBeenCalled();
    expect(playImpact).toHaveBeenCalledWith(ImpactMoment.PageNavigation);
  });

  it('skips the action-choice sheet when edit margin is pressed for treatment', async () => {
    let actions:
      | ReturnType<typeof usePerpsProPositionsPanelActions>
      | undefined;

    render(
      <ActionHarness
        onReady={(readyActions) => {
          actions = readyActions;
        }}
      />,
    );

    await act(async () => {
      actions?.handleEditPositionMargin(position);
    });

    expect(mockNavigateToAdjustMargin).toHaveBeenCalledWith(position, 'add', {
      enableHaptics: true,
      useBottomSheet: true,
    });
    expect(
      screen.queryByTestId('perps-select-adjust-margin-action-view'),
    ).toBeNull();
    expect(playImpact).toHaveBeenCalledWith(ImpactMoment.PageNavigation);
  });

  it('keeps haptics silent for a non-editable cross-margin position', async () => {
    let actions:
      | ReturnType<typeof usePerpsProPositionsPanelActions>
      | undefined;
    render(
      <ActionHarness
        onReady={(readyActions) => {
          actions = readyActions;
        }}
      />,
    );

    await act(async () => {
      actions?.handleEditPositionMargin({
        ...position,
        leverage: { ...position.leverage, type: 'cross' },
      });
    });

    expect(playImpact).not.toHaveBeenCalled();
  });

  it('navigates to TP/SL screen when edit control is pressed', () => {
    let actions:
      | ReturnType<typeof usePerpsProPositionsPanelActions>
      | undefined;

    render(
      <ActionHarness
        onReady={(readyActions) => {
          actions = readyActions;
        }}
      />,
    );

    actions?.handleEditPositionTpSl(position);

    expect(mockGate).toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith(
      Routes.PERPS.TPSL,
      expect.objectContaining({
        asset: position.symbol,
        position,
        initialTakeProfitPrice: position.takeProfitPrice,
        initialStopLossPrice: position.stopLossPrice,
        leverage: position.leverage.value,
        enableHaptics: true,
      }),
    );
    expect(playImpact).toHaveBeenCalledWith(ImpactMoment.PageNavigation);
  });

  it('invokes edit TP/SL callback from position card control', () => {
    const onEditTpSl = jest.fn();

    render(
      <PerpsProPositionCard position={position} onEditTpSl={onEditTpSl} />,
    );

    fireEvent.press(
      screen.getByTestId(PerpsProMarketViewSelectorsIDs.POSITION_EDIT_TPSL),
    );

    expect(onEditTpSl).toHaveBeenCalledWith(position);
  });

  it('invokes edit margin callback from position card control', () => {
    const onEditMargin = jest.fn();

    render(
      <PerpsProPositionCard position={position} onEditMargin={onEditMargin} />,
    );

    fireEvent.press(
      screen.getByTestId(PerpsProMarketViewSelectorsIDs.POSITION_EDIT_MARGIN),
    );

    expect(onEditMargin).toHaveBeenCalledWith(position);
  });

  it('does not render margin edit control for cross margin positions', () => {
    render(
      <PerpsProPositionCard
        position={{
          ...position,
          leverage: { type: 'cross', value: 3 },
        }}
        onEditMargin={jest.fn()}
      />,
    );

    expect(
      screen.queryByTestId(PerpsProMarketViewSelectorsIDs.POSITION_EDIT_MARGIN),
    ).toBeNull();
  });

  it('invokes cancel callback from order card control', () => {
    const onCancel = jest.fn();

    render(<PerpsProOrderCard order={order} onCancel={onCancel} />);

    fireEvent.press(
      screen.getByTestId(PerpsProMarketViewSelectorsIDs.ORDER_CANCEL),
    );

    expect(onCancel).toHaveBeenCalledWith(order);
  });

  it('invokes edit price callback from order card price control', () => {
    const onEditPrice = jest.fn();

    render(<PerpsProOrderCard order={order} onEditPrice={onEditPrice} />);

    fireEvent.press(
      screen.getByTestId(PerpsProMarketViewSelectorsIDs.ORDER_PRICE_EDIT),
    );

    expect(onEditPrice).toHaveBeenCalledWith(order);
  });

  it('invokes edit size callback from order card size control', () => {
    const onEditSize = jest.fn();

    render(<PerpsProOrderCard order={order} onEditSize={onEditSize} />);

    fireEvent.press(
      screen.getByTestId(PerpsProMarketViewSelectorsIDs.ORDER_SIZE_EDIT),
    );

    expect(onEditSize).toHaveBeenCalledWith(order);
  });

  it('invokes close-all callback from positions summary header', () => {
    const onCloseAll = jest.fn();

    render(
      <PerpsProUnrealizedPnl
        unrealizedPnl="150"
        returnOnEquity="10"
        positionCount={1}
        onCloseAll={onCloseAll}
      />,
    );

    fireEvent.press(
      screen.getByTestId(PerpsProMarketViewSelectorsIDs.POSITIONS_CLOSE_ALL),
    );

    expect(onCloseAll).toHaveBeenCalled();
  });
});
