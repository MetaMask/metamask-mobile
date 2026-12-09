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
  createNavigationContainerRef,
  NavigationContainer,
  type NavigationContainerRefWithCurrent,
  type NavigationState,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { TransactionStatus } from '@metamask/transaction-controller';
import { Provider } from 'react-redux';
import { legacy_createStore as createStore } from 'redux';
import Routes from '../../../../../constants/navigation/Routes';
import Engine from '../../../../../core/Engine';
import { ConfirmationLoader } from '../../../../Views/confirmations/components/confirm/confirm-component';
import {
  BASE_DEPOSIT_NETWORK,
  BASE_SEPOLIA_DEPOSIT_NETWORK,
} from '../../config/depositEnvironment';
import { startPayDeposit } from '../../funding/payDeposit';
import { PredictNextRoutes } from '../../navigation/routes';
import type { PredictHex, PredictVenueId } from '../../types';
import { useDepositEnvironment } from './internal/DepositEnvironment';
import { usePredictDepositLauncher } from './usePredictDepositLauncher';

const FUNDING_WALLET: PredictHex = '0x1111111111111111111111111111111111111111';
const VENUE_ID = 'kalshi' as PredictVenueId;
const CONFIRMATIONS = Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS;
const WALLET = 'Wallet';
const OTHER = PredictNextRoutes.SEARCH;
const EARLIER = { id: 'earlier', status: TransactionStatus.unapproved };
const PLACEHOLDER = { id: 'new-deposit', status: TransactionStatus.unapproved };

interface TestTransaction {
  id: string;
  status: TransactionStatus;
}

interface TestState {
  engine: {
    backgroundState: {
      TransactionController: { transactions: TestTransaction[] };
    };
  };
}

interface NavigationTest extends RenderAPI {
  routeNames: () => { app: string[]; predict: string[] | undefined };
  setTransactions: (transactions: TestTransaction[]) => void;
  openedConfirmations: Set<string>;
  navigationRef: NavigationContainerRefWithCurrent<ReactNavigation.RootParamList>;
  openDepositScreen: jest.Mock;
}

jest.mock('../../../../../selectors/accountsController', () => ({
  ...jest.requireActual('../../../../../selectors/accountsController'),
  selectEvmAddress: (): PredictHex => FUNDING_WALLET,
}));
jest.mock('../../../../../core/Engine', () => ({
  context: { ApprovalController: { rejectRequest: jest.fn() } },
}));
jest.mock('./internal/DepositEnvironment', () => ({
  useDepositEnvironment: jest.fn(),
}));
jest.mock('../../funding/payDeposit', () => ({
  startPayDeposit: jest.fn(() => true),
}));

const mockStartPayDeposit = jest.mocked(startPayDeposit);
const mockRejectRequest = jest.mocked(
  Engine.context.ApprovalController.rejectRequest,
);

/** The confirmation callbacks the launcher handed to the last deposit. */
const lastDeposit = (): Parameters<typeof startPayDeposit>[0] => {
  const options = mockStartPayDeposit.mock.calls.at(-1)?.[0];
  if (!options) {
    throw new Error('No deposit was started');
  }
  return options;
};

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
      testID="launch-deposit"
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
  caller: 'home' | 'orderSheet',
  initialTransactions: TestTransaction[] = [],
  closeSheetOnLaunch = false,
): NavigationTest => {
  const stateWithTransactions = (
    transactions: TestTransaction[],
  ): TestState => ({
    engine: { backgroundState: { TransactionController: { transactions } } },
  });
  const store = createStore(
    (
      state: TestState | undefined,
      action: { type: string; transactions?: TestTransaction[] },
    ): TestState =>
      action.transactions
        ? stateWithTransactions(action.transactions)
        : (state ?? stateWithTransactions(initialTransactions)),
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
    caller === 'home' ? (
      <LaunchButton openDepositScreen={openDepositScreen} />
    ) : (
      <Empty />
    );
  const Predict = (): React.JSX.Element => {
    const [sheetOpen, setSheetOpen] = React.useState(caller === 'orderSheet');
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
          <PredictStack.Screen name={CONFIRMATIONS} component={Empty} />
          <PredictStack.Screen name={OTHER} component={Empty} />
        </PredictStack.Navigator>
      </>
    );
  };
  const screen = render(
    <Provider store={store}>
      <NavigationContainer
        ref={navigationRef}
        onStateChange={recordConfirmations}
      >
        <ParentStack.Navigator
          initialRouteName={Routes.PREDICT.ROOT}
          screenOptions={{ headerShown: false }}
        >
          <ParentStack.Screen name={WALLET} component={Empty} />
          <ParentStack.Screen name={Routes.PREDICT.ROOT} component={Predict} />
        </ParentStack.Navigator>
      </NavigationContainer>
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
  };
};

describe('usePredictDepositLauncher', () => {
  beforeEach(() => {
    mockStartPayDeposit.mockReset().mockReturnValue(true);
    mockRejectRequest.mockReset();
    jest.mocked(useDepositEnvironment).mockReturnValue({
      status: 'ready',
      environment: { transferMode: 'wallet', network: BASE_DEPOSIT_NETWORK },
    });
  });

  it('starts a MetaMask Pay deposit on the deposit network', () => {
    const { getByTestId } = renderNavigation('home');

    fireEvent.press(getByTestId('launch-deposit'));

    expect(lastDeposit()).toMatchObject({
      venueId: VENUE_ID,
      from: FUNDING_WALLET,
      network: BASE_DEPOSIT_NETWORK,
    });
  });

  it('dismisses only the confirmation it opened from Home', () => {
    const { getByTestId, routeNames } = renderNavigation('home');
    fireEvent.press(getByTestId('launch-deposit'));

    act(() => lastDeposit().presentConfirmation());
    expect(routeNames().predict).toEqual([
      PredictNextRoutes.HOME,
      CONFIRMATIONS,
    ]);

    act(() => lastDeposit().dismissConfirmation());
    expect(routeNames()).toEqual({
      app: [WALLET, Routes.PREDICT.ROOT],
      predict: [PredictNextRoutes.HOME],
    });
  });

  it('dismisses the confirmation, not Predict, from the Order sheet', () => {
    const { getByTestId, routeNames } = renderNavigation('orderSheet');
    fireEvent.press(getByTestId('launch-deposit'));

    act(() => lastDeposit().presentConfirmation());
    expect(routeNames().predict).toEqual([
      PredictNextRoutes.HOME,
      CONFIRMATIONS,
    ]);

    act(() => lastDeposit().dismissConfirmation());
    expect(routeNames()).toEqual({
      app: [WALLET, Routes.PREDICT.ROOT],
      predict: [PredictNextRoutes.HOME],
    });
  });

  it('never opens a dismissed confirmation when the earlier transfer clears', async () => {
    const { getByTestId, routeNames, setTransactions, openedConfirmations } =
      renderNavigation('orderSheet', [EARLIER]);
    fireEvent.press(getByTestId('launch-deposit'));

    act(() => lastDeposit().presentConfirmation());
    act(() => lastDeposit().dismissConfirmation());
    await act(async () => {
      setTransactions([]);
    });

    expect(openedConfirmations.size).toBe(0);
    expect(routeNames()).toEqual({
      app: [WALLET, Routes.PREDICT.ROOT],
      predict: [PredictNextRoutes.HOME],
    });
  });

  it('opens once after the launch-time transfers clear, even after the Order sheet unmounts', async () => {
    const second = { ...EARLIER, id: 'second-earlier' };
    const view = renderNavigation('orderSheet', [EARLIER, second], true);
    mockStartPayDeposit.mockImplementationOnce((options) => {
      options.presentConfirmation();
      return true;
    });

    fireEvent.press(view.getByTestId('launch-deposit'));
    expect(view.queryByTestId('launch-deposit')).not.toBeOnTheScreen();
    act(() => view.setTransactions([second, PLACEHOLDER]));
    expect(view.openedConfirmations.size).toBe(0);
    await act(async () => {
      view.setTransactions([
        { ...second, status: TransactionStatus.rejected },
        PLACEHOLDER,
      ]);
    });
    expect(view.routeNames().predict).toEqual([
      PredictNextRoutes.HOME,
      CONFIRMATIONS,
    ]);
    act(() => view.navigationRef.goBack());
    act(() => view.setTransactions([]));

    expect(view.openedConfirmations.size).toBe(1);
    expect(view.routeNames().predict).toEqual([PredictNextRoutes.HOME]);
    expect(mockRejectRequest.mock.calls.map(([id]) => id)).toEqual([
      EARLIER.id,
      second.id,
    ]);
  });

  it('opens when the rejection clears the earlier transfer synchronously', () => {
    const view = renderNavigation('home', [EARLIER]);
    fireEvent.press(view.getByTestId('launch-deposit'));
    mockRejectRequest.mockImplementationOnce(() => {
      view.setTransactions([]);
    });

    act(() => lastDeposit().presentConfirmation());

    expect(view.routeNames().predict).toEqual([
      PredictNextRoutes.HOME,
      CONFIRMATIONS,
    ]);
  });

  it('never opens after leaving and returning to the origin screen', async () => {
    const view = renderNavigation('orderSheet', [EARLIER]);
    fireEvent.press(view.getByTestId('launch-deposit'));
    act(() => lastDeposit().presentConfirmation());

    act(() =>
      view.navigationRef.navigate(Routes.PREDICT.ROOT, {
        screen: OTHER,
        params: { venueId: VENUE_ID },
      }),
    );
    expect(view.routeNames().predict).toEqual([PredictNextRoutes.HOME, OTHER]);
    act(() => view.navigationRef.goBack());
    await act(async () => {
      view.setTransactions([]);
    });

    expect(view.openedConfirmations.size).toBe(0);
  });

  it('keeps the first wait when the deposit setup ignores a repeated tap', () => {
    const view = renderNavigation('home', [EARLIER]);
    fireEvent.press(view.getByTestId('launch-deposit'));
    act(() => lastDeposit().presentConfirmation());

    fireEvent.press(view.getByTestId('launch-deposit'));
    act(() => view.setTransactions([]));

    expect(view.routeNames().predict).toEqual([
      PredictNextRoutes.HOME,
      CONFIRMATIONS,
    ]);
    expect(mockRejectRequest).toHaveBeenCalledTimes(1);
  });

  it('keeps a superseding wait when the previous attempt dismisses', () => {
    const view = renderNavigation('home', [EARLIER]);
    fireEvent.press(view.getByTestId('launch-deposit'));
    const first = lastDeposit();
    act(() => first.presentConfirmation());
    fireEvent.press(view.getByTestId('launch-deposit'));

    act(() => lastDeposit().presentConfirmation());
    act(() => first.dismissConfirmation());
    act(() => view.setTransactions([PLACEHOLDER]));

    expect(view.routeNames().predict).toEqual([
      PredictNextRoutes.HOME,
      CONFIRMATIONS,
    ]);
    expect(view.openedConfirmations.size).toBe(1);
  });

  it('leaves a replacement confirmation on screen when the first attempt dismisses', () => {
    const view = renderNavigation('orderSheet');
    fireEvent.press(view.getByTestId('launch-deposit'));
    const first = lastDeposit();
    act(() => first.presentConfirmation());
    act(() => view.navigationRef.goBack());
    act(() =>
      view.navigationRef.dispatch(
        CommonActions.navigate(Routes.PREDICT.ROOT, {
          screen: CONFIRMATIONS,
          params: { loader: ConfirmationLoader.CustomAmount },
        }),
      ),
    );

    act(() => first.dismissConfirmation());

    expect(view.openedConfirmations.size).toBe(2);
    expect(view.routeNames().predict).toEqual([
      PredictNextRoutes.HOME,
      CONFIRMATIONS,
    ]);
  });

  it('can present a retry using the same callbacks after dismissal', () => {
    const view = renderNavigation('home', [EARLIER]);
    fireEvent.press(view.getByTestId('launch-deposit'));
    const attempt = lastDeposit();
    act(() => attempt.presentConfirmation());
    act(() => attempt.dismissConfirmation());
    act(() => view.setTransactions([]));

    act(() => attempt.presentConfirmation());

    expect(view.routeNames().predict).toEqual([
      PredictNextRoutes.HOME,
      CONFIRMATIONS,
    ]);
    expect(view.openedConfirmations.size).toBe(1);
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
    expect(mockStartPayDeposit).not.toHaveBeenCalled();
  });

  it('falls back to the deposit screen when MetaMask Pay cannot start', () => {
    mockStartPayDeposit.mockReturnValueOnce(false);
    const view = renderNavigation('home', [EARLIER]);

    fireEvent.press(view.getByTestId('launch-deposit'));

    expect(view.openDepositScreen).toHaveBeenCalledTimes(1);
    expect(mockRejectRequest).not.toHaveBeenCalled();
  });
});
