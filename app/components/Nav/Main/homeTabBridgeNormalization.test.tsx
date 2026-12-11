import { renderHook } from '@testing-library/react-native';
import Routes from '../../../constants/navigation/Routes';
import {
  normalizeBrowserTabHomeParams,
  normalizeWalletTabHomeParams,
  useHomeTabFlatParamsBridge,
} from './homeTabFlatParamsBridge';
import type {
  BrowserTabHomeRouteParams,
  WalletTabHomeRouteParams,
} from './types/navigation';

describe('home tab bridge normalization', () => {
  it('normalizes home requests while preserving child and state payloads', () => {
    const params = { openNetworkSelector: true };
    const direct = { screen: Routes.WALLET_VIEW, params };
    const state = {
      state: { index: 0, routes: [{ name: Routes.WALLET_VIEW }] },
    };
    const reveal = { screen: Routes.SETTINGS.REVEAL_PRIVATE_CREDENTIAL };

    expect(
      normalizeWalletTabHomeParams(direct as WalletTabHomeRouteParams),
    ).toEqual({ ...direct, pop: true });
    expect(
      normalizeWalletTabHomeParams({
        screen: Routes.WALLET.TAB_STACK_FLOW,
        params: direct,
      }),
    ).toEqual({ ...direct, pop: true });
    expect(
      normalizeWalletTabHomeParams(state as WalletTabHomeRouteParams),
    ).toBe(state);
    expect(
      normalizeWalletTabHomeParams(reveal as WalletTabHomeRouteParams),
    ).toBe(reveal);
    const browser = { newTabUrl: 'https://browser.test', timestamp: 1 };
    expect(normalizeBrowserTabHomeParams(browser)).toEqual({
      screen: Routes.BROWSER_VIEW,
      params: browser,
      pop: true,
    });
    const asset = { screen: Routes.BROWSER.ASSET_LOADER };
    expect(
      normalizeBrowserTabHomeParams(asset as BrowserTabHomeRouteParams),
    ).toBe(asset);
  });

  it('persists the same normalized object passed to the child', () => {
    const replaceParams = jest.fn();
    const navigation = { replaceParams } as unknown as Parameters<
      typeof useHomeTabFlatParamsBridge
    >[0]['navigation'];
    const route = { key: 'wallet', name: Routes.WALLET.HOME, params: {} };

    const { result } = renderHook(() =>
      useHomeTabFlatParamsBridge({
        route,
        navigation,
        targetChild: Routes.WALLET_VIEW,
      }),
    );

    expect(replaceParams).toHaveBeenCalledTimes(1);
    expect(replaceParams.mock.calls[0][0]).toBe(
      result.current.normalizedRoute.params,
    );
  });
});
