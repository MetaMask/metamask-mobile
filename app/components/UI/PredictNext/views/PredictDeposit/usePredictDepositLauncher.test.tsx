import React from 'react';
import { Pressable, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import {
  createNavigationContainerRef,
  NavigationContainer,
  type NavigationState,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { TransactionStatus } from '@metamask/transaction-controller';
import Routes from '../../../../../constants/navigation/Routes';
import { BASE_DEPOSIT_NETWORK } from '../../config/depositEnvironment';
import { startPayDeposit } from '../../funding/payDeposit';
import { PredictNextRoutes } from '../../navigation/routes';
import type { PredictHex, PredictVenueId } from '../../types';
import { usePredictDepositLauncher } from './usePredictDepositLauncher';

const FUNDING_WALLET: PredictHex = '0x1111111111111111111111111111111111111111';
const VENUE_ID = 'kalshi' as PredictVenueId;
const CONFIRMATIONS = Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS;
const WALLET = 'Wallet';

let mockTransactions: { id: string; status: TransactionStatus }[] = [];

jest.mock('react-redux', () => ({
  ...jest.requireActual('react-redux'),
  useSelector: (selector: (state: unknown) => unknown) => selector({}),
}));
jest.mock('../../../../../selectors/accountsController', () => ({
  ...jest.requireActual('../../../../../selectors/accountsController'),
  selectEvmAddress: () => FUNDING_WALLET,
}));
jest.mock('../../../../../selectors/transactionController', () => ({
  ...jest.requireActual('../../../../../selectors/transactionController'),
  selectTransactions: () => mockTransactions,
}));
jest.mock('../../../../../core/Engine', () => ({
  context: { ApprovalController: { rejectRequest: jest.fn() } },
}));
jest.mock('./internal/DepositEnvironment', () => ({
  useDepositEnvironment: () => ({
    status: 'ready',
    environment: {
      transferMode: 'wallet',
      network: jest.requireActual('../../config/depositEnvironment')
        .BASE_DEPOSIT_NETWORK,
    },
  }),
}));
jest.mock('../../funding/payDeposit', () => ({
  startPayDeposit: jest.fn(() => true),
}));

const mockStartPayDeposit = jest.mocked(startPayDeposit);

/** The confirmation callbacks the launcher handed to the last deposit. */
const lastDeposit = () => {
  const options = mockStartPayDeposit.mock.calls.at(-1)?.[0];
  if (!options) {
    throw new Error('No deposit was started');
  }
  return options;
};

const LaunchButton = ({ stack }: { stack?: string }) => {
  const launch = usePredictDepositLauncher(VENUE_ID, {
    openDepositScreen: jest.fn(),
    ...(stack ? { stack } : {}),
  });
  return (
    <Pressable testID="launch-deposit" onPress={launch}>
      <Text>Add funds</Text>
    </Pressable>
  );
};

const Empty = () => null;

const ParentStack = createNativeStackNavigator();
const PredictStack = createNativeStackNavigator();

/**
 * The app stack with the Predict route on top, and inside it a PredictNext
 * stack that registers the confirmation, like `PredictNextStack`.
 */
const renderNavigation = (caller: 'home' | 'orderSheet') => {
  const navigationRef = createNavigationContainerRef();
  const PredictHome = () => (caller === 'home' ? <LaunchButton /> : <Empty />);
  const Predict = () => (
    <>
      {caller === 'orderSheet' && <LaunchButton stack={Routes.PREDICT.ROOT} />}
      <PredictStack.Navigator screenOptions={{ headerShown: false }}>
        <PredictStack.Screen
          name={PredictNextRoutes.HOME}
          component={PredictHome}
        />
        <PredictStack.Screen name={CONFIRMATIONS} component={Empty} />
      </PredictStack.Navigator>
    </>
  );
  const screen = render(
    <NavigationContainer ref={navigationRef}>
      <ParentStack.Navigator
        initialRouteName={Routes.PREDICT.ROOT}
        screenOptions={{ headerShown: false }}
      >
        <ParentStack.Screen name={WALLET} component={Empty} />
        <ParentStack.Screen name={Routes.PREDICT.ROOT} component={Predict} />
      </ParentStack.Navigator>
    </NavigationContainer>,
  );
  // Open Predict above Wallet, as the app does.
  act(() => {
    navigationRef.reset({
      index: 1,
      routes: [{ name: WALLET }, { name: Routes.PREDICT.ROOT }],
    });
  });

  const routeNames = () => {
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
  return { ...screen, routeNames };
};

describe('usePredictDepositLauncher', () => {
  beforeEach(() => {
    mockTransactions = [];
    mockStartPayDeposit.mockClear();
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

  it('pops nothing when the confirmation waits on rejected transfers', () => {
    mockTransactions = [
      { id: 'earlier', status: TransactionStatus.unapproved },
    ];
    const { getByTestId, routeNames } = renderNavigation('orderSheet');
    fireEvent.press(getByTestId('launch-deposit'));

    act(() => lastDeposit().presentConfirmation());
    act(() => lastDeposit().dismissConfirmation());

    expect(routeNames()).toEqual({
      app: [WALLET, Routes.PREDICT.ROOT],
      predict: [PredictNextRoutes.HOME],
    });
  });
});
