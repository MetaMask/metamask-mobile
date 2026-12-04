import React from 'react';
import { waitFor } from '@testing-library/react-native';
import { OrderOrderTypeEnum } from '@consensys/on-ramp-sdk/dist/API';
import { merge } from 'lodash';
import { AnyAction } from 'redux';
import { ThunkDispatch } from 'redux-thunk';
import {
  FIAT_ORDER_PROVIDERS,
  FIAT_ORDER_STATES,
} from '../../../constants/on-ramp';
import Routes from '../../../constants/navigation/Routes';
import { FiatOrder } from '../../../reducers/fiatOrders';
import { RootState } from '../../../reducers';
import { createMockInternalAccount } from '../../../util/test/accountsControllerTestUtils';
import initialRootState from '../../../util/test/initial-root-state';
import renderWithProvider from '../../../util/test/renderWithProvider';
import { ThunkAction } from '../../hooks/useThunkDispatch';
import processCustomOrderIdData from './Aggregator/orderProcessor/customOrderId';
import FiatOrders, { processFiatOrder } from './index';
import processOrder from './orderProcessor';
import { showV2OrderToast } from './utils/v2OrderToast';

const ACCOUNT = '0x0000000000000000000000000000000000000001';

jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({
      navigate: mockNavigate,
    }),
  };
});

jest.mock('@metamask/react-native-webview', () => () => null);

jest.mock('./Aggregator/hooks/useFetchRampNetworks', () => ({
  __esModule: true,
  default: () => undefined,
}));

jest.mock('./orderProcessor', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('./Aggregator/orderProcessor/customOrderId', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('./utils/v2OrderToast', () => ({
  showV2OrderToast: jest.fn(),
}));

const mockNavigate = jest.fn();

const buildOrder = (state: FIAT_ORDER_STATES): FiatOrder => ({
  id: 'order-1',
  provider: FIAT_ORDER_PROVIDERS.WYRE_APPLE_PAY,
  createdAt: 1,
  amount: '10',
  cryptoAmount: '0.01',
  currency: 'USD',
  cryptocurrency: 'ETH',
  state,
  account: ACCOUNT,
  network: '1',
  excludeFromPurchases: false,
  orderType: OrderOrderTypeEnum.Buy,
  data: {} as FiatOrder['data'],
});

const runProcess = async (
  existingState: FIAT_ORDER_STATES,
  nextState: FIAT_ORDER_STATES,
) => {
  const existing = buildOrder(existingState);
  const updated = buildOrder(nextState);
  jest.mocked(processOrder).mockResolvedValue(updated);
  const dispatchUpdateFiatOrder = jest.fn();
  const state = {
    fiatOrders: { orders: [existing] },
  } as RootState;
  const dispatch = jest.fn() as ThunkDispatch<RootState, unknown, AnyAction>;

  await processFiatOrder(
    existing,
    dispatchUpdateFiatOrder,
    (thunk: ThunkAction) => {
      thunk(dispatch, () => state, undefined);
    },
  );

  return { updated, dispatchUpdateFiatOrder };
};

const customOrderState = (orderType: OrderOrderTypeEnum) => {
  const internalAccount = {
    ...createMockInternalAccount(ACCOUNT, 'Account 1'),
    id: 'account1',
  };

  const mergedState = merge({}, initialRootState, {
    engine: {
      backgroundState: {
        AccountTreeController: {
          accountTree: {
            wallets: {
              'keyring:test-wallet': {
                id: 'keyring:test-wallet',
                metadata: { name: 'Test wallet' },
                groups: {
                  'keyring:test-wallet/ethereum': {
                    id: 'keyring:test-wallet/ethereum',
                    type: 'single-account',
                    accounts: ['account1'],
                    metadata: { name: 'Test Group' },
                  },
                },
              },
            },
          },
          selectedAccountGroup: 'keyring:test-wallet/ethereum',
        },
        AccountsController: {
          internalAccounts: {
            accounts: {
              account1: internalAccount,
            },
            selectedAccount: 'account1',
          },
        },
      },
    },
    fiatOrders: {
      orders: [],
      customOrderIds: [
        {
          id: 'custom-order-1',
          chainId: '1',
          account: ACCOUNT,
          createdAt: 1,
          lastTimeFetched: 0,
          errorCount: 0,
          orderType,
        },
      ],
      authenticationUrls: [],
    },
  });
  const { sampleCounter: _sampleCounter, ...state } = mergedState;
  void _sampleCounter;
  return state;
};

const mockCustomOrder = (orderType: OrderOrderTypeEnum, status: string) => {
  jest.mocked(processCustomOrderIdData).mockResolvedValue([
    {
      id: 'custom-order-1',
      chainId: '1',
      account: ACCOUNT,
      createdAt: 1,
      lastTimeFetched: 0,
      errorCount: 0,
      orderType,
    },
    {
      id: 'custom-order-1',
      isOnlyLink: false,
      provider: { id: 'test-provider', name: 'Test Provider' },
      createdAt: 1,
      fiatAmount: 50,
      totalFeesFiat: 1,
      cryptoAmount: 0.02,
      cryptoCurrency: { symbol: 'ETH' },
      fiatCurrency: { symbol: 'USD', denomSymbol: '$' },
      network: '1',
      status,
      orderType,
      walletAddress: ACCOUNT,
      txHash: '0xabc',
      excludeFromPurchases: false,
    } as Awaited<ReturnType<typeof processCustomOrderIdData>>[1] & object,
  ]);
};

describe('fiat order toast ordering', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows the completed toast after the order update in the same turn', async () => {
    const { updated, dispatchUpdateFiatOrder } = await runProcess(
      FIAT_ORDER_STATES.PENDING,
      FIAT_ORDER_STATES.COMPLETED,
    );

    expect(dispatchUpdateFiatOrder).toHaveBeenCalledWith(updated);
    expect(showV2OrderToast).toHaveBeenCalledWith({
      orderId: updated.id,
      cryptocurrency: updated.cryptocurrency,
      cryptoAmount: updated.cryptoAmount,
      status: FIAT_ORDER_STATES.COMPLETED,
    });
    expect(dispatchUpdateFiatOrder.mock.invocationCallOrder[0]).toBeLessThan(
      jest.mocked(showV2OrderToast).mock.invocationCallOrder[0],
    );
  });

  it('shows the failed toast after the order update', async () => {
    const { updated } = await runProcess(
      FIAT_ORDER_STATES.PENDING,
      FIAT_ORDER_STATES.FAILED,
    );

    expect(showV2OrderToast).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: updated.id,
        status: FIAT_ORDER_STATES.FAILED,
      }),
    );
  });

  it('shows the cancelled toast after the order update', async () => {
    const { updated } = await runProcess(
      FIAT_ORDER_STATES.PENDING,
      FIAT_ORDER_STATES.CANCELLED,
    );

    expect(showV2OrderToast).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: updated.id,
        status: FIAT_ORDER_STATES.CANCELLED,
      }),
    );
  });

  it('leaves the toast unsent when the processed state is unchanged', async () => {
    const { dispatchUpdateFiatOrder } = await runProcess(
      FIAT_ORDER_STATES.PENDING,
      FIAT_ORDER_STATES.PENDING,
    );

    expect(dispatchUpdateFiatOrder).toHaveBeenCalledTimes(1);
    expect(showV2OrderToast).not.toHaveBeenCalled();
  });

  it('shows a custom sell toast after the order is stored and navigation starts', async () => {
    mockCustomOrder(OrderOrderTypeEnum.Sell, 'COMPLETED');

    const view = renderWithProvider(<FiatOrders />, {
      state: customOrderState(OrderOrderTypeEnum.Sell),
    });

    await waitFor(() => {
      expect(showV2OrderToast).toHaveBeenCalled();
    });
    expect(mockNavigate).toHaveBeenCalledWith(Routes.TRANSACTIONS_VIEW, {
      screen: Routes.RAMP.ORDER_DETAILS,
      initial: false,
      params: {
        orderId: 'custom-order-1',
        redirectToSendTransaction: true,
      },
    });
    expect(mockNavigate.mock.invocationCallOrder[0]).toBeLessThan(
      jest.mocked(showV2OrderToast).mock.invocationCallOrder[0],
    );
    expect(showV2OrderToast).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: 'custom-order-1',
        cryptocurrency: 'ETH',
        status: FIAT_ORDER_STATES.COMPLETED,
      }),
    );
    expect(
      view.store
        .getState()
        .fiatOrders.orders.some((order) => order.id === 'custom-order-1'),
    ).toBe(true);

    view.unmount();
  });

  it('shows a custom buy toast after the order is stored without opening sell details', async () => {
    mockCustomOrder(OrderOrderTypeEnum.Buy, 'FAILED');

    const view = renderWithProvider(<FiatOrders />, {
      state: customOrderState(OrderOrderTypeEnum.Buy),
    });

    await waitFor(() => {
      expect(showV2OrderToast).toHaveBeenCalled();
    });
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(showV2OrderToast).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: 'custom-order-1',
        status: FIAT_ORDER_STATES.FAILED,
      }),
    );

    view.unmount();
  });
});
