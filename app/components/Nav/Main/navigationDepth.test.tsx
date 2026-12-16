import React from 'react';
import { act } from '@testing-library/react-native';
import { PERFORMANCE_CONFIG } from '@metamask/perps-controller';
import {
  CommonActions,
  NavigationContainer,
  StackActions,
  createNavigationContainerRef,
  type NavigationProp,
  type NavigationState,
  type ParamListBase,
  type PartialState,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import Routes from '../../../constants/navigation/Routes';
import { createWebviewNavDetails } from '../../../util/navigation/webviewNavigation';
import initialRootState from '../../../util/test/initial-root-state';
import { createMockUIMessenger } from '../../../util/test/mock-ui-messenger';
import renderWithProvider from '../../../util/test/renderWithProvider';
import { NAVIGATION_CHILDREN_ROUTE } from '../NavigationProvider/constants';
import type { BrowserParams } from '../../Views/Browser/Browser.types';
import MainNavigator from './MainNavigator';

// Mounting MainNavigator and switching tabs takes longer on shared CI runners.
jest.setTimeout(20_000);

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

const mockOpenPerps = jest.fn();
const mockOpenNetworkSelector = jest.fn();
jest.mock('../../Views/Wallet', () => {
  const { useContext } = jest.requireActual<typeof React>('react');
  const { useNavigation } = jest.requireActual<
    typeof import('@react-navigation/native')
  >('@react-navigation/native');
  const { useHomeDeepLinkEffects } =
    jest.requireActual<typeof import('../../Views/Wallet')>(
      '../../Views/Wallet',
    );
  const { Text } =
    jest.requireActual<typeof import('react-native')>('react-native');
  const { TabSelectionContext } = jest.requireActual<
    typeof import('../../../contexts/TabSelectionContext')
  >('../../../contexts/TabSelectionContext');
  return {
    __esModule: true,
    default: function WalletProbe({
      route,
    }: {
      route: { name: string; params?: { initialTab?: string } };
    }): React.JSX.Element {
      const accessibilityState = { selected: useContext(TabSelectionContext) };
      const navigation = useNavigation<NavigationProp<ParamListBase>>();
      useHomeDeepLinkEffects({
        isPerpsEnabled: true,
        onPerpsTabSelected: mockOpenPerps,
        onNetworkSelectorSelected: mockOpenNetworkSelector,
        navigation,
      });
      return (
        <Text testID={route.name} accessibilityState={accessibilityState}>
          {route.params?.initialTab}
        </Text>
      );
    },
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
  const returnToWallet = async () =>
    dispatch({
      ...CommonActions.navigate(Routes.WALLET.HOME, undefined, { merge: true }),
      target: tabsState()?.key,
    });
  const pushMain = async (name: string, params?: object) => {
    await act(async () =>
      ref.dispatch({
        ...StackActions.push(name, params),
        target: mainState()?.key,
      }),
    );
  };
  const goBack = async () => {
    await act(async () => ref.goBack());
  };
  return {
    ...rendered,
    ref,
    mainState,
    selectTab,
    returnToWallet,
    pushMain,
    goBack,
  };
};

const loaderParams = { chainId: '0x1', address: '0x123' };

describe('flat home navigation', () => {
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => jest.useRealTimers());

  describe('signed-in Webview', () => {
    const params = {
      url: 'https://example.com/help',
      title: 'Help',
      hideShareButton: true,
    };
    const openWebview = async () => {
      const { ref, mainState, pushMain, goBack, findByTestId } =
        renderNavigation();
      await findByTestId(Routes.WALLET.HOME);
      const walletKey = ref.getCurrentRoute()?.key;

      await pushMain(...createWebviewNavDetails(params));
      return { ref, mainState, goBack, walletKey };
    };

    it('pushes the direct route with the supplied params and stack defaults', async () => {
      const { ref, mainState } = await openWebview();

      expect(focusedPath(ref.getRootState())).toEqual([
        NAVIGATION_CHILDREN_ROUTE,
        Routes.ONBOARDING.HOME_NAV,
        'Webview',
      ]);
      expect(ref.getCurrentRoute()?.params).toStrictEqual(params);
      expect(ref.getCurrentRoute()?.key).toBe(mainState()?.routes[1].key);
      expect(ref.getCurrentOptions()).not.toHaveProperty('presentation');
    });

    it('returns to the same Wallet on Back', async () => {
      const { ref, goBack, walletKey } = await openWebview();
      expect(ref.getCurrentRoute()?.name).toBe('Webview');

      await goBack();

      expect(ref.getCurrentRoute()?.key).toBe(walletKey);
    });
  });

  it('reports the selected Wallet or Trade slot even under a parent modal', async () => {
    const { getByTestId, selectTab, pushMain } = renderNavigation();
    const expectSelection = (name: string, selected: boolean): void => {
      const screen = getByTestId(name, { includeHiddenElements: true });
      expect(screen).toHaveProp('accessibilityState', { selected });
    };

    await selectTab(Routes.MODAL.TRADE_WALLET_ACTIONS);
    expectSelection(Routes.WALLET.HOME, false);
    expectSelection(Routes.MODAL.TRADE_WALLET_ACTIONS, true);
    await selectTab(Routes.WALLET.HOME);
    expectSelection(Routes.WALLET.HOME, true);
    expectSelection(Routes.MODAL.TRADE_WALLET_ACTIONS, false);
    await pushMain(Routes.BROWSER.ASSET_LOADER, loaderParams);
    expectSelection(Routes.WALLET.HOME, true);
  });

  it('uses four levels for Wallet and the tab Browser and reuses their route keys', async () => {
    jest.useFakeTimers();
    const {
      ref,
      mainState,
      selectTab,
      returnToWallet,
      findByTestId,
      findByText,
      getByText,
    } = renderNavigation();
    const advanceDeeplinkDelay = () =>
      act(() => {
        jest.advanceTimersByTime(PERFORMANCE_CONFIG.NavigationParamsDelayMs);
      });
    const expectTab = (name: string) => {
      expect(focusedPath(ref.getRootState())).toEqual([
        NAVIGATION_CHILDREN_ROUTE,
        Routes.ONBOARDING.HOME_NAV,
        Routes.HOME_TABS,
        name,
      ]);
    };

    await findByTestId(Routes.WALLET.HOME);
    expectTab(Routes.WALLET.HOME);
    const walletKey = ref.getCurrentRoute()?.key;
    await selectTab(Routes.WALLET.HOME, { initialTab: 'perps' });
    expect(getByText('perps')).toBeOnTheScreen();
    advanceDeeplinkDelay();
    expect(mockOpenPerps).toHaveBeenCalledTimes(1);

    const first = {
      newTabUrl: 'https://first.example',
      timestamp: 1,
      fromTrending: true,
    };
    await selectTab(Routes.BROWSER.HOME, first);
    expect(await findByText(first.newTabUrl)).toBeOnTheScreen();
    expectTab(Routes.BROWSER.HOME);
    const browserKey = ref.getCurrentRoute()?.key;
    expect(ref.getCurrentRoute()?.params).toEqual(first);
    const second = {
      newTabUrl: 'https://second.example',
      timestamp: 2,
      fromTrending: true,
    };
    await selectTab(Routes.BROWSER.HOME, second);
    expect(await findByText(second.newTabUrl)).toBeOnTheScreen();
    expect(ref.getCurrentRoute()?.key).toBe(browserKey);
    expect(ref.getCurrentRoute()?.params).toEqual(second);
    for (let reselect = 0; reselect < 2; reselect += 1) {
      await selectTab(Routes.BROWSER.HOME);
      expectTab(Routes.BROWSER.HOME);
      expect(mainState()?.routes.map(({ name }) => name)).toEqual([
        Routes.HOME_TABS,
      ]);
      expect(ref.getCurrentRoute()?.key).toBe(browserKey);
      expect(ref.getCurrentRoute()?.params).toBeUndefined();
    }

    await selectTab(Routes.MODAL.TRADE_WALLET_ACTIONS);
    expect(
      await findByTestId(Routes.MODAL.TRADE_WALLET_ACTIONS),
    ).toBeOnTheScreen();
    expect(mockBrowserUnmount).toHaveBeenCalledTimes(1);
    const tradeKey = ref.getCurrentRoute()?.key;
    await returnToWallet();
    expect(ref.getCurrentRoute()?.key).toBe(walletKey);
    const retainedParams = ref.getCurrentRoute()?.params;
    advanceDeeplinkDelay();
    expect(mockOpenPerps).toHaveBeenCalledTimes(1);
    expect(retainedParams).toEqual({ initialTab: null });
    await selectTab(Routes.WALLET.HOME);
    expect(ref.getCurrentRoute()?.params).toBeUndefined();
    await selectTab(Routes.MODAL.TRADE_WALLET_ACTIONS);
    expect(ref.getCurrentRoute()?.key).toBe(tradeKey);
  });

  it.each(['tab', 'root'] as const)(
    'returns from Browser assets to the %s Browser',
    async (host) => {
      const { ref, selectTab, pushMain, mainState, goBack, findByText } =
        renderNavigation();
      const tabParams = { newTabUrl: 'https://tab.example', timestamp: 1 };
      await selectTab(Routes.BROWSER.HOME, tabParams);
      const tabKey = ref.getCurrentRoute()?.key;
      const rootParams = { newTabUrl: 'https://root.example', timestamp: 2 };
      if (host === 'root') {
        await pushMain(Routes.BROWSER.HOME, rootParams);
        expect(await findByText(rootParams.newTabUrl)).toBeOnTheScreen();
        expect(ref.getCurrentRoute()?.key).not.toBe(tabKey);
      }
      const key = ref.getCurrentRoute()?.key;
      await pushMain(Routes.BROWSER.ASSET_LOADER, loaderParams);
      expect(ref.getCurrentRoute()?.name).toBe(Routes.BROWSER.ASSET_LOADER);
      expect(ref.getCurrentRoute()?.params).toEqual(loaderParams);

      const asset = { ...loaderParams, isFromSearch: true };
      await act(async () => {
        ref.dispatch({
          ...StackActions.replace(Routes.BROWSER.ASSET_VIEW, asset),
          target: mainState()?.key,
        });
      });
      expect(ref.getCurrentRoute()?.name).toBe(Routes.BROWSER.ASSET_VIEW);
      expect(ref.getCurrentRoute()?.params).toEqual(asset);
      await goBack();
      expect(ref.getCurrentRoute()).toMatchObject({
        key,
        name: Routes.BROWSER.HOME,
      });
      expect(ref.getCurrentRoute()?.params).toEqual(
        host === 'root' ? rootParams : tabParams,
      );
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
