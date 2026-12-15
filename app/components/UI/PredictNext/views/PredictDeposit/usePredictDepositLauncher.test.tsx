import React from 'react';
import { Pressable, Text } from 'react-native';
import {
  act,
  fireEvent,
  render,
  type RenderAPI,
} from '@testing-library/react-native';
import {
  CommonActions,
  StackActions,
  createNavigationContainerRef,
  NavigationContainer,
  type NavigationContainerRefWithCurrent,
  type NavigationState,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { toast, type ToastOptions } from '@metamask/design-system-react-native';
import {
  TransactionStatus,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { Provider } from 'react-redux';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { KALSHI_STATIC_VENUE_CATALOG } from '../../contracts/v1/fixtures/kalshiVenueCatalog';
import { marketDataQueries } from '../../queries/marketDataQueries';
import { legacy_createStore as createStore } from 'redux';
import Routes from '../../../../../constants/navigation/Routes';
import Engine from '../../../../../core/Engine';
import { ConfirmationLoader } from '../../../../Views/confirmations/components/confirm/confirm-component';
import type { PredictConfig } from '../../config/predictConfig';
import {
  BASE_DEPOSIT_NETWORK,
  BASE_SEPOLIA_DEPOSIT_NETWORK,
} from '../../config/depositEnvironment';
import {
  makePayDepositTx,
  preparePayDepositTestPlan,
  PAY_DEPOSIT,
  PAY_TRANSACTION_ID,
} from '../../funding/payDeposit/payDeposit.testUtils';
import {
  clearPayDepositSessions,
  listPayDepositSessions,
} from '../../funding/payDeposit/payDepositSessions';
import { PredictNextRoutes } from '../../navigation/routes';
import type { PredictHex, PredictVenueId } from '../../types';
import { useDepositEnvironment } from './internal/DepositEnvironment';
import { useCancelDepositOnPredictExit } from './internal/presentDepositConfirmation';
import { usePredictDepositLauncher } from './usePredictDepositLauncher';

const FUNDING_WALLET: PredictHex = '0x1111111111111111111111111111111111111111';
const VENUE_ID = 'kalshi' as PredictVenueId;
const CONFIRMATIONS = Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS;
const WALLET = 'Wallet';
const OTHER = PredictNextRoutes.SEARCH;
const EARLIER = { id: 'earlier', status: TransactionStatus.unapproved };
const catalogKey = marketDataQueries.getVenueCatalog(VENUE_ID).queryKey;
const PREDICT_CONFIG: PredictConfig = {
  enabled: true,
  venues: { kalshi: { enabled: true }, polymarket: { enabled: false } },
  venueSelection: { enabled: false },
};

interface TestTransaction {
  id: string;
  status: TransactionStatus;
}

interface TestState {
  engine: {
    backgroundState: {
      TransactionController: { transactions: TestTransaction[] };
      GeolocationController: { country: string };
      RemoteFeatureFlagController: {
        remoteFeatureFlags: { predictConfig: PredictConfig };
      };
    };
  };
}

interface NavigationTest extends RenderAPI {
  routeNames: () => { app: string[]; predict: string[] | undefined };
  setTransactions: (transactions: TestTransaction[]) => void;
  openedConfirmations: Set<string>;
  navigationRef: NavigationContainerRefWithCurrent<ReactNavigation.RootParamList>;
  openDepositScreen: jest.Mock;
  queryClient: QueryClient;
  setCountry: (country: string) => void;
}

jest.mock('../../../../../selectors/accountsController', () => ({
  ...jest.requireActual('../../../../../selectors/accountsController'),
  selectEvmAddress: (): PredictHex => FUNDING_WALLET,
  selectSelectedInternalAccountAddress: (): PredictHex => FUNDING_WALLET,
}));
jest.mock('../../../../../core/Engine', () => ({
  context: {
    TransactionController: {
      state: { transactions: [] },
      addTransaction: jest.fn(),
    },
    TransactionPayController: { setTransactionConfig: jest.fn() },
    ApprovalController: { hasRequest: jest.fn(), rejectRequest: jest.fn() },
    NetworkController: { findNetworkClientIdByChainId: jest.fn() },
  },
  controllerMessenger: {
    call: jest.fn(),
    subscribe: jest.fn(),
    unsubscribe: jest.fn(),
  },
}));
jest.mock('../../../../../core/redux', () => ({
  store: { getState: jest.fn() },
}));
jest.mock('./internal/DepositEnvironment', () => ({
  useDepositEnvironment: jest.fn(),
}));
const { ApprovalController, NetworkController, TransactionController } =
  Engine.context;
const mockRejectRequest = jest.mocked(ApprovalController.rejectRequest);
const mockAdd = jest.mocked(TransactionController.addTransaction);
const mockFindNetwork = jest.mocked(
  NetworkController.findNetworkClientIdByChainId,
);
const mockToast = jest.mocked(toast);

const LaunchButton = ({
  stack,
  onClose,
  openDepositScreen,
}: {
  stack?: string;
  onClose?: () => void;
  openDepositScreen: () => void;
}): React.JSX.Element => {
  const launch = usePredictDepositLauncher(VENUE_ID, {
    openDepositScreen,
    stack,
  });
  return (
    <Pressable
      testID={stack ? 'launch-order-deposit' : 'launch-deposit'}
      onPress={() => {
        onClose?.();
        launch();
      }}
    >
      <Text>Add funds</Text>
    </Pressable>
  );
};

const Empty = (): null => null;

const ParentStack = createNativeStackNavigator();
const PredictStack = createNativeStackNavigator();

/**
 * The app stack with the Predict route on top, and inside it a PredictNext
 * stack that registers the confirmation, like `PredictNextStack`.
 */
const renderNavigation = (
  caller: 'home' | 'orderSheet' | 'both',
  initialTransactions: TestTransaction[] = [],
  closeSheetOnLaunch = false,
  registerConfirmation = true,
): NavigationTest => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity } },
  });
  queryClient.setQueryData(catalogKey, KALSHI_STATIC_VENUE_CATALOG);
  const stateWithTransactions = (
    transactions: TestTransaction[],
    country: string,
  ): TestState => ({
    engine: {
      backgroundState: {
        TransactionController: { transactions },
        GeolocationController: { country },
        RemoteFeatureFlagController: {
          remoteFeatureFlags: { predictConfig: PREDICT_CONFIG },
        },
      },
    },
  });
  const store = createStore(
    (
      state: TestState | undefined,
      action: {
        type: string;
        transactions?: TestTransaction[];
        country?: string;
      },
    ): TestState =>
      stateWithTransactions(
        action.transactions ??
          state?.engine.backgroundState.TransactionController.transactions ??
          initialTransactions,
        action.country ??
          state?.engine.backgroundState.GeolocationController.country ??
          'US',
      ),
  );
  const setTransactions = (transactions: TestTransaction[]): void => {
    store.dispatch({ type: 'setTransactions', transactions });
  };
  const navigationRef = createNavigationContainerRef();
  const openDepositScreen = jest.fn();
  const openedConfirmations = new Set<string>();
  const recordConfirmations = (state: NavigationState | undefined): void => {
    const predict = state?.routes.find(
      (route) => route.name === Routes.PREDICT.ROOT,
    );
    predict?.state?.routes.forEach((route) => {
      if (route.name === CONFIRMATIONS && route.key) {
        openedConfirmations.add(route.key);
      }
    });
  };
  const PredictHome = (): React.JSX.Element =>
    caller !== 'orderSheet' ? (
      <LaunchButton openDepositScreen={openDepositScreen} />
    ) : (
      <Empty />
    );
  const Predict = (): React.JSX.Element => {
    useCancelDepositOnPredictExit();
    const [sheetOpen, setSheetOpen] = React.useState(caller !== 'home');
    return (
      <>
        {sheetOpen && (
          <LaunchButton
            stack={Routes.PREDICT.ROOT}
            onClose={
              closeSheetOnLaunch ? (): void => setSheetOpen(false) : undefined
            }
            openDepositScreen={openDepositScreen}
          />
        )}
        <PredictStack.Navigator screenOptions={{ headerShown: false }}>
          <PredictStack.Screen
            name={PredictNextRoutes.HOME}
            component={PredictHome}
          />
          {registerConfirmation && (
            <PredictStack.Screen name={CONFIRMATIONS} component={Empty} />
          )}
          <PredictStack.Screen name={OTHER} component={Empty} />
        </PredictStack.Navigator>
      </>
    );
  };
  const screen = render(
    <Provider store={store}>
      <QueryClientProvider client={queryClient}>
        <NavigationContainer
          ref={navigationRef}
          onStateChange={recordConfirmations}
          onUnhandledAction={jest.fn()}
        >
          <ParentStack.Navigator
            initialRouteName={Routes.PREDICT.ROOT}
            screenOptions={{ headerShown: false }}
          >
            <ParentStack.Screen name={WALLET} component={Empty} />
            <ParentStack.Screen
              name={Routes.PREDICT.ROOT}
              component={Predict}
            />
          </ParentStack.Navigator>
        </NavigationContainer>
      </QueryClientProvider>
    </Provider>,
  );
  // Open Predict above Wallet, as the app does.
  act(() => {
    navigationRef.reset({
      index: 1,
      routes: [{ name: WALLET }, { name: Routes.PREDICT.ROOT }],
    });
  });

  const routeNames: NavigationTest['routeNames'] = () => {
    const root = navigationRef.getRootState();
    const predict = root.routes.find(
      (route) => route.name === Routes.PREDICT.ROOT,
    );
    return {
      app: root.routes.map((route) => route.name),
      predict: (predict?.state as NavigationState | undefined)?.routes.map(
        (route) => route.name,
      ),
    };
  };
  return {
    ...screen,
    routeNames,
    setTransactions,
    openedConfirmations,
    navigationRef,
    openDepositScreen,
    queryClient,
    setCountry: (country) => {
      store.dispatch({ type: 'setCountry', country });
    },
  };
};

describe('usePredictDepositLauncher', () => {
  let failTransfer: (error: Error) => void;

  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .mocked(Engine.controllerMessenger.call)
      .mockImplementation(async (...[action]: [string, ...unknown[]]) => {
        if (action === 'PredictFundingService:getDeposit') {
          return PAY_DEPOSIT;
        }
        if (action === 'PredictFundingService:cancelDeposit') {
          return { ...PAY_DEPOSIT, status: 'cancelled', next: null };
        }
        return undefined;
      });
    clearPayDepositSessions();
    mockRejectRequest.mockReset();
    mockFindNetwork.mockReset().mockReturnValue('base-mainnet');
    Object.assign(TransactionController, { state: { transactions: [] } });
    mockAdd.mockReset().mockImplementation(async () => ({
      transactionMeta: {
        id:
          mockAdd.mock.calls.length === 1
            ? PAY_TRANSACTION_ID
            : 'second-transfer',
      } as TransactionMeta,
      result: new Promise<string>((_resolve, reject) => {
        failTransfer = reject;
      }),
    }));
    jest.mocked(ApprovalController.hasRequest).mockReturnValue(true);
    jest.mocked(useDepositEnvironment).mockReturnValue({
      status: 'ready',
      environment: { transferMode: 'wallet', network: BASE_DEPOSIT_NETWORK },
    });
  });

  const launch = async (view: NavigationTest): Promise<void> => {
    await act(async () =>
      fireEvent.press(
        view.queryByTestId('launch-deposit') ??
          view.getByTestId('launch-order-deposit'),
      ),
    );
  };

  const openOther = (view: NavigationTest): void => {
    act(() =>
      view.navigationRef.navigate(Routes.PREDICT.ROOT, {
        screen: OTHER,
        params: { venueId: VENUE_ID },
      }),
    );
  };

  it.each([
    'the failed confirmation',
    'another Predict route',
    'Wallet after Predict unmounts',
  ])(
    'opens one new confirmation and creates one transfer when retried from %s',
    async (destination) => {
      const view = renderNavigation('home');
      await launch(view);
      expect(view.openedConfirmations.size).toBe(1);
      expect(listPayDepositSessions()).toMatchObject([
        { transactionId: PAY_TRANSACTION_ID },
      ]);
      preparePayDepositTestPlan();
      Object.assign(TransactionController, {
        state: {
          transactions: [
            makePayDepositTx({
              status: TransactionStatus.failed,
              hash: undefined,
            }),
          ],
        },
      });
      await act(async () => failTransfer(new Error('Quote expired')));
      if (destination === 'another Predict route') {
        act(() => view.navigationRef.goBack());
        openOther(view);
      } else if (destination === 'Wallet after Predict unmounts') {
        act(() => view.navigationRef.goBack());
        act(() => view.navigationRef.goBack());
        expect(view.queryByTestId('launch-deposit')).not.toBeOnTheScreen();
      }
      const failedToast = mockToast.mock.calls[0][0];
      expect(failedToast.actionButtonLabel).toBe('Try again');

      await act(async () => {
        const event = {} as Parameters<
          NonNullable<ToastOptions['actionButtonOnPress']>
        >[0];
        failedToast.actionButtonOnPress?.(event);
        failedToast.actionButtonOnPress?.(event);
      });

      expect(mockAdd).toHaveBeenCalledTimes(2);
      expect(listPayDepositSessions()).toMatchObject([
        { transactionId: 'second-transfer' },
      ]);
      expect(view.openedConfirmations.size).toBe(2);
      expect(view.navigationRef.getCurrentRoute()?.name).toBe(CONFIRMATIONS);
      act(() => view.navigationRef.goBack());
      expect(view.navigationRef.getCurrentRoute()?.name).toBe(
        destination === 'another Predict route'
          ? OTHER
          : PredictNextRoutes.HOME,
      );
    },
  );

  it('abandons a deferred launch when leaving the origin and allows the next Add funds', async () => {
    const view = renderNavigation('home', [EARLIER]);
    await launch(view);

    openOther(view);
    act(() => view.navigationRef.goBack());
    await act(async () => view.setTransactions([]));

    expect(view.openedConfirmations.size).toBe(0);
    expect(mockAdd).not.toHaveBeenCalled();
    expect(listPayDepositSessions()).toStrictEqual([]);

    await launch(view);
    expect(view.openedConfirmations.size).toBe(1);
    expect(mockAdd).toHaveBeenCalledTimes(1);
    expect(listPayDepositSessions()).toHaveLength(1);
  });

  describe.each(['at tap', 'after the approval wait'])(
    'retry eligibility %s',
    (timing) => {
      it.each([
        'sandbox',
        'deposit removed',
        'blocked location',
        'unknown location',
        'missing catalog',
        'invalidated catalog',
        'unknown region with a regional restriction',
      ])('does not retry when eligibility changes to %s', async (change) => {
        const afterWait = timing === 'after the approval wait';
        const view = renderNavigation('home');
        await launch(view);
        preparePayDepositTestPlan();
        Object.assign(TransactionController, {
          state: {
            transactions: [
              makePayDepositTx({
                status: TransactionStatus.failed,
                hash: undefined,
              }),
            ],
          },
        });
        await act(async () => failTransfer(new Error('Quote expired')));
        const action = mockToast.mock.lastCall?.[0].actionButtonOnPress;
        expect(action).toBeDefined();
        const changeEligibility = async (): Promise<void> => {
          if (change === 'blocked location' || change === 'unknown location') {
            view.setCountry(change === 'blocked location' ? 'CA' : '');
          } else if (change === 'missing catalog') {
            view.queryClient.removeQueries({ queryKey: catalogKey });
          } else if (change === 'invalidated catalog') {
            await view.queryClient.invalidateQueries({ queryKey: catalogKey });
          } else if (change === 'unknown region with a regional restriction') {
            view.queryClient.setQueryData(catalogKey, {
              ...KALSHI_STATIC_VENUE_CATALOG,
              restrictions: [
                { effect: 'deny', country: 'US', region: 'US-UT' },
              ],
            });
          } else {
            view.queryClient.setQueryData(catalogKey, {
              ...KALSHI_STATIC_VENUE_CATALOG,
              ...(change === 'sandbox'
                ? { environment: 'sandbox' }
                : { actions: ['buy'] }),
            });
          }
        };
        await act(async () =>
          afterWait ? view.setTransactions([EARLIER]) : changeEligibility(),
        );
        await act(async () =>
          action?.({} as Parameters<NonNullable<typeof action>>[0]),
        );
        if (afterWait) {
          await act(async () => {
            await changeEligibility();
            view.setTransactions([]);
          });
        }
        expect(mockAdd).toHaveBeenCalledTimes(1);
        expect(view.openedConfirmations.size).toBe(1);
        expect(listPayDepositSessions()).toHaveLength(0);
      });
    },
  );

  it('shares the pending Home launch with an order-sheet tap', async () => {
    const view = renderNavigation('both', [EARLIER], true);
    await launch(view);
    await act(async () =>
      fireEvent.press(view.getByTestId('launch-order-deposit')),
    );
    await act(async () => view.setTransactions([]));
    expect(view.openedConfirmations.size).toBe(1);
    expect(mockAdd).toHaveBeenCalledTimes(1);
    expect(listPayDepositSessions()).toHaveLength(1);
  });

  it('releases a stuck approval wait and lets the user start again', async () => {
    jest.useFakeTimers();
    try {
      mockRejectRequest.mockImplementationOnce(() => {
        throw new Error('Request not registered');
      });
      const view = renderNavigation('home', [EARLIER]);
      await launch(view);
      await act(async () => {
        jest.advanceTimersByTime(5_000);
      });
      expect(mockToast).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Couldn't open deposit" }),
      );
      await act(async () => view.setTransactions([]));
      expect(mockAdd).not.toHaveBeenCalled();
      await launch(view);
      expect(mockAdd).toHaveBeenCalledTimes(1);
      expect(listPayDepositSessions()).toHaveLength(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('waits only for launch-time transfers and opens once after the Order sheet unmounts', async () => {
    const other = { ...EARLIER, id: 'new-request' };
    const view = renderNavigation('orderSheet', [EARLIER], true);

    await launch(view);
    expect(view.queryByTestId('launch-order-deposit')).not.toBeOnTheScreen();
    expect(mockAdd).not.toHaveBeenCalled();
    await act(async () => view.setTransactions([other]));

    expect(view.openedConfirmations.size).toBe(1);
    expect(mockAdd).toHaveBeenCalledTimes(1);
    expect(listPayDepositSessions()).toHaveLength(1);
    expect(mockRejectRequest.mock.calls.map(([id]) => id)).toEqual([
      EARLIER.id,
    ]);
  });

  it('releases the launch when the confirmation route is unavailable', async () => {
    const view = renderNavigation('home', [], false, false);
    await launch(view);

    expect(view.openedConfirmations.size).toBe(0);
    expect(mockAdd).not.toHaveBeenCalled();
    expect(listPayDepositSessions()).toStrictEqual([]);

    view.unmount();
    const next = renderNavigation('home');
    await launch(next);
    expect(next.openedConfirmations.size).toBe(1);
    expect(mockAdd).toHaveBeenCalledTimes(1);
  });

  it('releases a deferred launch when the navigator unmounts', async () => {
    const view = renderNavigation('home', [EARLIER]);
    await launch(view);

    await act(async () => view.unmount());
    const next = renderNavigation('home');
    await launch(next);

    expect(view.openedConfirmations.size).toBe(0);
    expect(next.openedConfirmations.size).toBe(1);
    expect(mockAdd).toHaveBeenCalledTimes(1);
    expect(listPayDepositSessions()).toHaveLength(1);
  });

  it.each(['home', 'orderSheet'] as const)(
    'dismisses the failed confirmation without popping Predict from %s',
    async (caller) => {
      mockAdd.mockRejectedValueOnce(new Error('Controller failed'));
      const view = renderNavigation(caller);

      await launch(view);

      expect(view.openedConfirmations.size).toBe(1);
      expect(view.routeNames()).toEqual({
        app: [WALLET, Routes.PREDICT.ROOT],
        predict: [PredictNextRoutes.HOME],
      });
      expect(listPayDepositSessions()).toStrictEqual([]);
    },
  );

  it.each(['rejects', 'resolves'] as const)(
    'leaves the replacement confirmation alone when late addTransaction %s',
    async (outcome) => {
      let complete: () => void = () => undefined;
      mockAdd.mockImplementationOnce(
        async () =>
          new Promise((resolve, reject) => {
            complete =
              outcome === 'rejects'
                ? (): void => reject(new Error('Controller failed'))
                : (): void =>
                    resolve({
                      transactionMeta: {
                        id: PAY_TRANSACTION_ID,
                      } as TransactionMeta,
                      result: new Promise(() => undefined),
                    });
          }),
      );
      const view = renderNavigation('orderSheet');
      await launch(view);
      expect(mockAdd).toHaveBeenCalledTimes(1);
      act(() => view.navigationRef.goBack());
      act(() =>
        view.navigationRef.dispatch(
          CommonActions.navigate(Routes.PREDICT.ROOT, {
            screen: CONFIRMATIONS,
            params: { loader: ConfirmationLoader.CustomAmount },
          }),
        ),
      );

      await act(async () => complete());

      expect(view.openedConfirmations.size).toBe(2);
      expect(view.navigationRef.getCurrentRoute()?.name).toBe(CONFIRMATIONS);
      expect(listPayDepositSessions()).toStrictEqual([]);
      expect(mockRejectRequest.mock.calls.map(([id]) => id)).toEqual(
        outcome === 'resolves' ? [PAY_TRANSACTION_ID] : [],
      );
    },
  );

  it('removes only the covered deposit when setup finishes under another confirmation', async () => {
    let complete: () => void = () => undefined;
    mockAdd.mockImplementationOnce(
      async () =>
        new Promise((resolve) => {
          complete = () =>
            resolve({
              transactionMeta: { id: PAY_TRANSACTION_ID } as TransactionMeta,
              result: new Promise(() => undefined),
            });
        }),
    );
    const view = renderNavigation('home');
    await launch(view);
    const predict = view.navigationRef
      .getRootState()
      .routes.find((route) => route.name === Routes.PREDICT.ROOT);
    act(() =>
      view.navigationRef.dispatch({
        ...StackActions.push(CONFIRMATIONS),
        target: predict?.state?.key,
      }),
    );
    const coveringKey = view.navigationRef.getCurrentRoute()?.key;
    expect(view.routeNames().predict).toEqual([
      PredictNextRoutes.HOME,
      CONFIRMATIONS,
      CONFIRMATIONS,
    ]);

    await act(async () => complete());
    expect(view.navigationRef.getCurrentRoute()?.key).toBe(coveringKey);
    expect(mockRejectRequest).toHaveBeenCalledWith(
      PAY_TRANSACTION_ID,
      expect.anything(),
    );
    act(() => view.navigationRef.goBack());
    expect(view.navigationRef.getCurrentRoute()?.name).toBe(
      PredictNextRoutes.HOME,
    );
    expect(listPayDepositSessions()).toHaveLength(0);
  });

  it('falls back to the deposit screen for a sandbox catalog', () => {
    jest.mocked(useDepositEnvironment).mockReturnValue({
      status: 'ready',
      environment: {
        transferMode: 'simulated',
        network: BASE_SEPOLIA_DEPOSIT_NETWORK,
      },
    });
    const view = renderNavigation('home');

    fireEvent.press(view.getByTestId('launch-deposit'));

    expect(view.openDepositScreen).toHaveBeenCalledTimes(1);
    expect(mockAdd).not.toHaveBeenCalled();
  });

  it('falls back to the deposit screen when MetaMask Pay cannot start', () => {
    mockFindNetwork.mockReturnValueOnce('');
    const view = renderNavigation('home', [EARLIER]);

    fireEvent.press(view.getByTestId('launch-deposit'));

    expect(view.openDepositScreen).toHaveBeenCalledTimes(1);
    expect(mockRejectRequest).not.toHaveBeenCalled();
  });
});
