import '../mocks';
import React from 'react';
import { Text } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Engine from '../../../app/core/Engine';
import { MoneySplashView } from '../../../app/components/UI/Money/Views/MoneySplashView/MoneySplashView';
import Routes from '../../../app/constants/navigation/Routes';
import NavigationService from '../../../app/core/NavigationService/NavigationService';
import type { AppNavigationProp } from '../../../app/core/NavigationService/types';
import {
  createRouteParamsProbe,
  getRouteParamsProbeTestId,
  renderScreenWithRoutes,
} from '../render';
import { MONAD_VAULT } from '../presets/moneyAccount';
import { moneySplashViewState } from '../presets/moneySplash';

const engineCall = Engine.controllerMessenger.call as jest.Mock;
const baseEngineCall = engineCall.getMockImplementation();

function installNetworkClientMock() {
  jest
    .spyOn(Engine.context.NetworkController, 'findNetworkClientIdByChainId')
    .mockReturnValue('monad');
}

export interface RenderMoneySplashViewOptions {
  splashSeen?: boolean;
  /** APY decimal, or null to simulate a missing APY. */
  apy?: number | null;
  /** Omit the vault config so deposit setup fails and falls back to Money home. */
  hasVaultConfig?: boolean;
  params?: Record<string, unknown>;
  /** Push the splash over a host screen so dismissal can be asserted. */
  pushedOverHost?: boolean;
  /** Push the splash over a confirmation probe so a second redirect is observable. */
  pushedOverProbe?: boolean;
}

const createMoneySplashHost = (params?: Record<string, unknown>) =>
  function MoneySplashHost() {
    const navigation = useNavigation<AppNavigationProp>();

    React.useEffect(() => {
      if (params) {
        navigation.navigate(Routes.MONEY.SPLASH, params);
        return;
      }

      navigation.navigate(Routes.MONEY.SPLASH);
    }, [navigation]);

    return <Text>home</Text>;
  };

const createMoneySplashProbeHost = () =>
  function MoneySplashProbeHost() {
    const navigation = useNavigation<AppNavigationProp>();

    React.useEffect(() => {
      navigation.navigate(Routes.MONEY.CONFIRMATIONS_ROOT);
    }, [navigation]);

    return <Text>home</Text>;
  };

const createMoneySplashProbe = (params?: Record<string, unknown>) =>
  function MoneySplashProbe() {
    const navigation = useNavigation<AppNavigationProp>();

    React.useEffect(() => {
      if (params) {
        navigation.navigate(Routes.MONEY.SPLASH, params);
        return;
      }

      navigation.navigate(Routes.MONEY.SPLASH);
    }, [navigation]);

    return (
      <Text testID={getRouteParamsProbeTestId(Routes.MONEY.CONFIRMATIONS_ROOT)}>
        confirmation
      </Text>
    );
  };

/**
 * Hands the navigator to `NavigationService`, which is how the splash reaches
 * Money home outside the React Navigation context.
 */
const MoneySplashScreen = () => {
  const navigation = useNavigation<AppNavigationProp>();

  React.useEffect(() => {
    NavigationService.navigation =
      navigation as unknown as typeof NavigationService.navigation;
  }, [navigation]);

  return <MoneySplashView />;
};

export function renderMoneySplashView({
  splashSeen = false,
  apy = 0.062,
  hasVaultConfig = true,
  params,
  pushedOverHost = false,
  pushedOverProbe = false,
}: RenderMoneySplashViewOptions = {}) {
  installNetworkClientMock();
  engineCall.mockReset();
  engineCall.mockImplementation((action: string, ...args: unknown[]) => {
    if (action === 'MoneyAccountApiDataService:fetchVaults') {
      return Promise.resolve({
        vaults:
          apy === null
            ? []
            : [
                {
                  vault_address: MONAD_VAULT.boringVault,
                  vault_key: 'standard',
                  current_apy: String(apy),
                },
              ],
      });
    }
    if (baseEngineCall) {
      return baseEngineCall(action, ...args);
    }
    return Promise.resolve(undefined);
  });

  const state = moneySplashViewState({
    splashSeen,
    hasVaultConfig,
  });
  const routes = [
    {
      name: Routes.MONEY.CONFIRMATIONS_ROOT,
      Component: createRouteParamsProbe(Routes.MONEY.CONFIRMATIONS_ROOT),
    },
    {
      name: Routes.CARD.ROOT,
      Component: createRouteParamsProbe(Routes.CARD.ROOT),
    },
    { name: Routes.HOME_TABS },
  ];

  if (pushedOverHost) {
    return renderScreenWithRoutes(
      createMoneySplashHost(params) as unknown as React.ComponentType,
      { name: Routes.MONEY.HOME },
      [
        {
          name: Routes.MONEY.SPLASH,
          Component:
            MoneySplashScreen as unknown as React.ComponentType<object>,
        },
        ...routes,
      ],
      { state },
    );
  }

  if (pushedOverProbe) {
    return renderScreenWithRoutes(
      createMoneySplashProbeHost(),
      { name: Routes.MONEY.HOME },
      [
        {
          name: Routes.MONEY.CONFIRMATIONS_ROOT,
          Component: createMoneySplashProbe(params),
        },
        {
          name: Routes.MONEY.SPLASH,
          Component: MoneySplashScreen,
        },
        {
          name: Routes.CARD.ROOT,
          Component: createRouteParamsProbe(Routes.CARD.ROOT),
        },
        { name: Routes.HOME_TABS },
      ],
      { state },
    );
  }

  return renderScreenWithRoutes(
    MoneySplashScreen,
    { name: Routes.MONEY.SPLASH },
    routes,
    { state },
    params,
  );
}
