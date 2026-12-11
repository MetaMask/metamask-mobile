import React from 'react';
import { Button, View } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import {
  NavigationContainer,
  createNavigationContainerRef,
  useNavigation,
  type NavigationState,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSelector } from 'react-redux';
import type { Position } from '@metamask/perps-controller';
import Routes from '../../../../../constants/navigation/Routes';
import { selectPerpsProvider } from '../../selectors/perpsController';
import PerpsSelectModifyActionView from './PerpsSelectModifyActionView';

jest.mock('react-redux', () => ({
  useSelector: jest.fn(),
}));

jest.mock('../../hooks/usePerpsTrading', () => ({
  usePerpsTrading: () => ({ depositWithOrder: jest.fn() }),
}));

jest.mock('../../hooks/usePerpsToasts', () => ({
  __esModule: true,
  default: () => ({
    showToast: jest.fn(),
    PerpsToastOptions: {
      accountManagement: { oneClickTrade: { txCreationFailed: {} } },
    },
  }),
}));

jest.mock('../../hooks/usePerpsEventTracking', () => ({
  usePerpsEventTracking: () => ({ track: jest.fn() }),
}));

jest.mock('../../../../hooks/useAnalytics/useAnalytics', () => ({
  useAnalytics: () => ({
    trackEvent: jest.fn(),
    createEventBuilder: () => ({
      addProperties: () => ({ build: () => ({}) }),
    }),
  }),
}));

const mockSheetClose = jest.fn();

jest.mock(
  '../../components/PerpsModifyActionSheet',
  () =>
    function MockPerpsModifyActionSheet({
      onClose,
      onActionSelect,
      sheetRef,
    }: {
      onClose: () => void;
      onActionSelect: (action: string) => void;
      sheetRef?: React.RefObject<{
        onOpenBottomSheet: () => void;
        onCloseBottomSheet: (callback?: () => void) => void;
      } | null>;
    }) {
      const ReactModule = jest.requireActual('react');
      const { TouchableOpacity, Text } = jest.requireActual('react-native');
      if (sheetRef) {
        sheetRef.current = {
          onOpenBottomSheet: jest.fn(),
          onCloseBottomSheet: (callback?: () => void) => {
            mockSheetClose();
            onClose();
            callback?.();
          },
        };
      }
      return ReactModule.createElement(
        TouchableOpacity,
        {
          onPress: () => onActionSelect('add_to_position'),
          testID: 'add-to-position',
        },
        ReactModule.createElement(Text, null, 'Add to Position'),
      );
    },
);

const lighterPosition: Position = {
  symbol: 'ETH',
  providerId: 'lighter',
  size: '2.5',
  marginUsed: '500',
  entryPrice: '2000',
  liquidationPrice: '1900',
  unrealizedPnl: '100',
  returnOnEquity: '0.20',
  leverage: { value: 10, type: 'isolated' },
  cumulativeFunding: { sinceOpen: '5', allTime: '10', sinceChange: '2' },
  positionValue: '5000',
  maxLeverage: 50,
  takeProfitCount: 0,
  stopLossCount: 0,
};

const FEED = 'Feed';
const RootStack = createNativeStackNavigator();
const PerpsStack = createNativeStackNavigator();
const ModalStack = createNativeStackNavigator();

const Feed = () => {
  const navigation = useNavigation();
  return (
    <Button
      title="open-modify"
      onPress={() =>
        navigation.navigate(Routes.PERPS.MODALS.ROOT, {
          screen: Routes.PERPS.SELECT_MODIFY_ACTION,
          params: {
            position: lighterPosition,
            useBottomSheet: true,
            stayOnCurrentScreen: true,
          },
        })
      }
    />
  );
};

const BalanceOrder = () => {
  const navigation = useNavigation();
  // Like the order form with `stayOnCurrentScreen` after the order is in.
  return <Button title="submit-order" onPress={() => navigation.goBack()} />;
};

const PerpsRoot = () => (
  <PerpsStack.Navigator initialRouteName={Routes.PERPS.PERPS_HOME}>
    <PerpsStack.Screen name={Routes.PERPS.PERPS_HOME} component={View} />
    <PerpsStack.Screen
      name={Routes.PERPS.BALANCE_ORDER}
      component={BalanceOrder}
    />
  </PerpsStack.Navigator>
);

const PerpsModals = () => (
  <ModalStack.Navigator>
    <ModalStack.Screen
      name={Routes.PERPS.SELECT_MODIFY_ACTION}
      component={PerpsSelectModifyActionView}
    />
  </ModalStack.Navigator>
);

const routeNames = (state?: Pick<NavigationState, 'routes'>) =>
  state?.routes.map((route) => route.name);

describe('PerpsSelectModifyActionView in the Perps modal stack', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .mocked(useSelector)
      .mockImplementation((selector: unknown) =>
        selector === selectPerpsProvider ? 'lighter' : undefined,
      );
  });

  it('returns to the presenting screen after a Lighter add from outside Perps', () => {
    const navigationRef = createNavigationContainerRef();
    render(
      <NavigationContainer ref={navigationRef}>
        <RootStack.Navigator>
          <RootStack.Screen name={FEED} component={Feed} />
          <RootStack.Screen name={Routes.PERPS.ROOT} component={PerpsRoot} />
          <RootStack.Screen
            name={Routes.PERPS.MODALS.ROOT}
            component={PerpsModals}
          />
        </RootStack.Navigator>
      </NavigationContainer>,
    );

    fireEvent.press(screen.getByText('open-modify'));
    fireEvent.press(screen.getByTestId('add-to-position'));

    const rootState = navigationRef.getRootState();
    expect(routeNames(rootState)).toEqual([
      FEED,
      Routes.PERPS.MODALS.ROOT,
      Routes.PERPS.ROOT,
    ]);
    // The Perps stack opens on the order screen alone, not over Perps Home.
    expect(
      routeNames(rootState.routes[2].state as NavigationState | undefined),
    ).toEqual([Routes.PERPS.BALANCE_ORDER]);
    expect(mockSheetClose).toHaveBeenCalledTimes(1);

    fireEvent.press(screen.getByText('submit-order'));

    expect(routeNames(navigationRef.getRootState())).toEqual([FEED]);
  });
});
