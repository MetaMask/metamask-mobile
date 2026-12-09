import React from 'react';
import { act } from '@testing-library/react-native';
import {
  CommonActions,
  NavigationContainer,
  StackActions,
  createNavigationContainerRef,
  type NavigationState,
  type PartialState,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import Routes from '../../../constants/navigation/Routes';
import initialRootState from '../../../util/test/initial-root-state';
import { createMockUIMessenger } from '../../../util/test/mock-ui-messenger';
import renderWithProvider from '../../../util/test/renderWithProvider';
import { NAVIGATION_CHILDREN_ROUTE } from '../NavigationProvider/constants';
import type { BrowserParams } from '../../Views/Browser/Browser.types';
import MainNavigator from './MainNavigator';

jest.mock('./HomeTabs/useIsNativeTabBar', () => ({
  useIsNativeTabBar: () => false,
}));
jest.mock('../../Views/Settings/SecuritySettings', () => () => null);
jest.mock('../../Views/TrendingView/TrendingView', () => ({
  ExploreFeed: () => null,
}));
jest.mock('../../Views/AssetLoader', () => ({ AssetLoader: () => null }));
jest.mock('../../UI/TokenDetails/Views/TokenDetails', () => ({
  TokenDetails: () => null,
}));

jest.mock('../../Views/Wallet', () => {
  const { createElement } = jest.requireActual<typeof React>('react');
  const { Text } =
    jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    default: ({
      route,
    }: {
      route: { name: string; params?: { initialTab?: string } };
    }) => createElement(Text, { testID: route.name }, route.params?.initialTab),
  };
});

const mockBrowserUnmount = jest.fn();
jest.mock('../../Views/Browser', () => {
  const { createElement, useEffect } =
    jest.requireActual<typeof React>('react');
  const { Text } =
    jest.requireActual<typeof import('react-native')>('react-native');
  const Browser = ({ route }: { route: { params?: BrowserParams } }) => {
    useEffect(() => () => mockBrowserUnmount(), []);
    return createElement(Text, null, route.params?.newTabUrl);
  };
  return { __esModule: true, default: Browser };
});

const Root = createNativeStackNavigator();
const App = createNativeStackNavigator();
const AppFlow = () => (
  <App.Navigator>
    <App.Screen name={Routes.ONBOARDING.HOME_NAV} component={MainNavigator} />
  </App.Navigator>
);

type State = NavigationState | PartialState<NavigationState>;

const focusedPath = (state: State): string[] => {
  const path: string[] = [];
  let current: State | undefined = state;
  while (current) {
    const route: State['routes'][number] = current.routes[current.index ?? 0];
    path.push(route.name);
    current = route.state;
  }
  return path;
};

const renderNavigation = () => {
  const ref = createNavigationContainerRef();
  const uiMessenger = createMockUIMessenger();
  uiMessenger.delegate = async () => undefined;
  const rendered = renderWithProvider(
    <NavigationContainer ref={ref}>
      <Root.Navigator>
        <Root.Screen name={NAVIGATION_CHILDREN_ROUTE} component={AppFlow} />
      </Root.Navigator>
    </NavigationContainer>,
    { state: initialRootState, uiMessenger },
    false,
  );
  const mainState = () => ref.getRootState().routes[0].state?.routes[0].state;
  const tabsState = () => mainState()?.routes[0].state;
  const dispatch = async (
    action: ReturnType<typeof CommonActions.navigate>,
  ) => {
    await act(async () => ref.dispatch(action));
  };
  const selectTab = async (name: string, params?: object) =>
    dispatch({
      ...CommonActions.navigate(name, params, {}),
      target: tabsState()?.key,
    });
  const push = async (
    name: string,
    params?: object,
    target = mainState()?.key,
  ) => {
    await act(async () =>
      ref.dispatch({
        ...StackActions.push(name, params),
        target,
      }),
    );
  };
  const goBack = async () => {
    await act(async () => ref.goBack());
  };
  const activeStack = () => {
    const main = mainState();
    const tabs = tabsState();
    return main?.index === 0
      ? tabs?.routes[tabs.index ?? 0].state
      : main?.routes[main.index ?? 0].state;
  };
  return { ...rendered, ref, selectTab, push, goBack, activeStack };
};

describe('home navigation', () => {
  beforeEach(() => jest.clearAllMocks());

  it('restores a Browser asset route and returns to a single Browser leaf on reselection', async () => {
    const { ref, selectTab, activeStack } = renderNavigation();
    const params = { newTabUrl: 'https://restored.example', timestamp: 3 };

    await selectTab(Routes.BROWSER.HOME, {
      state: {
        index: 1,
        routes: [
          { name: Routes.BROWSER_VIEW, params },
          { name: Routes.BROWSER.ASSET_LOADER },
        ],
      },
    });

    expect(ref.getCurrentRoute()?.name).toBe(Routes.BROWSER.ASSET_LOADER);
    const browser = activeStack()?.routes[0];
    expect(browser?.params).toEqual(params);

    await selectTab(Routes.BROWSER.HOME);
    expect(activeStack()?.index).toBe(0);
    expect(activeStack()?.routes).toHaveLength(1);
    expect(ref.getCurrentRoute()?.key).toBe(browser?.key);

    await selectTab(Routes.BROWSER.HOME);
    expect(activeStack()?.index).toBe(0);
    expect(activeStack()?.routes).toHaveLength(1);
    expect(ref.getCurrentRoute()?.key).toBe(browser?.key);
  });

  it('passes flat and nested requests to the Wallet and Browser leaves without duplicating them', async () => {
    const { ref, selectTab, findByTestId, findByText, activeStack } =
      renderNavigation();
    const expectTab = (name: string, leaf: string) => {
      expect(focusedPath(ref.getRootState())).toEqual([
        NAVIGATION_CHILDREN_ROUTE,
        Routes.ONBOARDING.HOME_NAV,
        Routes.HOME_TABS,
        name,
        leaf,
      ]);
    };

    await findByTestId(Routes.WALLET_VIEW);
    expectTab(Routes.WALLET.HOME, Routes.WALLET_VIEW);
    const walletKey = ref.getCurrentRoute()?.key;
    await selectTab(Routes.WALLET.HOME, { initialTab: 'perps' });
    expect(await findByText('perps')).toBeOnTheScreen();
    for (const [screen, initialTab] of [
      [Routes.WALLET_VIEW, 'tokens'],
      [Routes.WALLET.TAB_STACK_FLOW, 'nfts'],
    ]) {
      const request = { screen: Routes.WALLET_VIEW, params: { initialTab } };
      await selectTab(
        Routes.WALLET.HOME,
        screen === Routes.WALLET_VIEW ? request : { screen, params: request },
      );
      expect(await findByText(initialTab)).toBeOnTheScreen();
      expect(activeStack()?.routes).toHaveLength(1);
      expect(ref.getCurrentRoute()?.key).toBe(walletKey);
    }

    const first = {
      newTabUrl: 'https://first.example',
      timestamp: 1,
      showTabsView: true,
      fromMoney: true,
    };
    await selectTab(Routes.BROWSER.HOME, first);
    expect(await findByText(first.newTabUrl)).toBeOnTheScreen();
    expectTab(Routes.BROWSER.HOME, Routes.BROWSER_VIEW);
    const browserKey = ref.getCurrentRoute()?.key;
    expect(ref.getCurrentRoute()?.params).toEqual(first);
    const second = {
      newTabUrl: 'https://second.example',
      timestamp: 2,
      fromTrending: true,
    };
    await selectTab(Routes.BROWSER.HOME, {
      screen: Routes.BROWSER_VIEW,
      params: second,
    });
    expect(await findByText(second.newTabUrl)).toBeOnTheScreen();
    expect(ref.getCurrentRoute()).toMatchObject({
      key: browserKey,
      params: second,
    });
    await selectTab(Routes.BROWSER.HOME);
    expect(ref.getCurrentRoute()?.key).toBe(browserKey);
    expect(activeStack()?.routes).toHaveLength(1);

    await selectTab(Routes.MODAL.TRADE_WALLET_ACTIONS);
    expect(mockBrowserUnmount).toHaveBeenCalledTimes(1);
    const tradeKey = ref.getCurrentRoute()?.key;
    expect(focusedPath(ref.getRootState()).slice(-2)).toEqual([
      Routes.MODAL.TRADE_WALLET_ACTIONS,
      Routes.WALLET_VIEW,
    ]);
    await selectTab(Routes.WALLET.HOME);
    expect(ref.getCurrentRoute()?.key).toBe(walletKey);
    await selectTab(Routes.MODAL.TRADE_WALLET_ACTIONS);
    expect(ref.getCurrentRoute()?.key).toBe(tradeKey);
  });

  it.each(['tab', 'root'] as const)(
    'returns from Browser assets to the %s Browser',
    async (host) => {
      const { ref, selectTab, push, activeStack, goBack, findByText } =
        renderNavigation();
      const tabParams = { newTabUrl: 'https://tab.example', timestamp: 1 };
      await selectTab(Routes.BROWSER.HOME, tabParams);
      const tabKey = ref.getCurrentRoute()?.key;
      const rootParams = { newTabUrl: 'https://root.example', timestamp: 2 };
      if (host === 'root') {
        await push(Routes.BROWSER.HOME, rootParams);
        expect(await findByText(rootParams.newTabUrl)).toBeOnTheScreen();
        expect(ref.getCurrentRoute()?.key).not.toBe(tabKey);
      }
      const key = ref.getCurrentRoute()?.key;
      const asset = { chainId: '0x1', address: '0x123', isFromSearch: true };
      const stackKey = activeStack()?.key;
      await push(Routes.BROWSER.ASSET_LOADER, asset, stackKey);
      expect(ref.getCurrentRoute()?.name).toBe(Routes.BROWSER.ASSET_LOADER);
      await act(async () => {
        ref.dispatch({
          ...StackActions.replace(Routes.BROWSER.ASSET_VIEW, asset),
          target: stackKey,
        });
      });
      expect(ref.getCurrentRoute()?.name).toBe(Routes.BROWSER.ASSET_VIEW);
      expect(ref.getCurrentRoute()?.params).toEqual({
        ...(host === 'root' ? rootParams : tabParams),
        ...asset,
      });
      await goBack();
      expect(ref.getCurrentRoute()).toMatchObject({
        key,
        name: Routes.BROWSER_VIEW,
        params: host === 'root' ? rootParams : tabParams,
      });
      expect(mockBrowserUnmount).not.toHaveBeenCalled();
      if (host === 'root') {
        await goBack();
        expect(ref.getCurrentRoute()).toMatchObject({
          key: tabKey,
          params: tabParams,
        });
        expect(mockBrowserUnmount).toHaveBeenCalledTimes(1);
      }
    },
  );
});
