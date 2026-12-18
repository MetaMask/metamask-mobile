import '../mocks';
import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useRoute } from '@react-navigation/native';
import renderWithProvider, {
  type DeepPartial,
} from '../../../app/util/test/renderWithProvider';
import type { RootState } from '../../../app/reducers';
import Routes from '../../../app/constants/navigation/Routes';
import ActivityScreen from '../../../app/components/Views/ActivityScreen/ActivityScreen';
import ActivityList from '../../../app/components/Views/ActivityList';
import ActivityDetails from '../../../app/components/Views/ActivityDetails';
import { TemplateLoader } from '../../../app/components/Views/ActivityDetails/templates/TemplateLoader';
import ActivityTypeFilterSheet from '../../../app/components/Views/ActivityScreen/components/ActivityTypeFilterSheet';
import PerpsActivityFilterSheet from '../../../app/components/Views/ActivityScreen/components/PerpsActivityFilterSheet';
import ActivityNetworkFilterSheet from '../../../app/components/Views/ActivityScreen/components/ActivityNetworkFilterSheet';
import { HardwareWalletProvider } from '../../../app/core/HardwareWallet/HardwareWalletProvider';
import {
  createRouteNameAndParamsProbe,
  createRouteParamsProbe,
  getRouteProbeTestId,
  QueryClientBoundary,
  renderComponentViewScreen,
  renderScreenWithRoutes,
} from '../render';
import {
  buildActivityCvPerpsOverviewEngineSeed,
  initialStateActivityWithRedesignEnabled,
} from '../presets/activity';
import type { ActivityDetailsParams } from '../../../app/components/Views/ActivityDetails/ActivityDetails.types';
import type { ActivityListItem } from '../../../app/util/activity-adapters';
import type { ActivityTypeFilter } from '../../../app/components/Views/ActivityScreen/types';
import { getActivityDetailsRoute } from '../../../app/components/Views/ActivityList/getActivityDetailsRoute';
import { Text } from 'react-native';
import Engine from '../../../app/core/Engine';

interface RenderActivityScreenViewOptions {
  overrides?: DeepPartial<RootState>;
  state?: DeepPartial<RootState>;
  params?: Record<string, unknown>;
}

interface RenderActivityScreenViewWithRoutesOptions
  extends RenderActivityScreenViewOptions {
  extraRoutes: { name: string; Component?: React.ComponentType<object> }[];
}

interface RenderActivityListViewOptions {
  overrides?: DeepPartial<RootState>;
  state?: DeepPartial<RootState>;
  /** Forwarded as a route param so the list renders that type filter. */
  typeFilter?: ActivityTypeFilter;
}

interface RenderActivityListViewWithRoutesOptions
  extends RenderActivityListViewOptions {
  extraRoutes: { name: string; Component?: React.ComponentType<object> }[];
}

interface RenderActivityDetailsViewOptions {
  overrides?: DeepPartial<RootState>;
  state?: DeepPartial<RootState>;
  params: ActivityDetailsParams;
  extraRoutes?: { name: string; Component?: React.ComponentType<object> }[];
}

function ActivityScreenWithProviders() {
  return React.createElement(
    HardwareWalletProvider,
    null,
    React.createElement(ActivityScreen),
  );
}

function ActivityListWithProviders() {
  const route = useRoute();
  const typeFilter = (
    route.params as { typeFilter?: ActivityTypeFilter } | undefined
  )?.typeFilter;
  return React.createElement(
    HardwareWalletProvider,
    null,
    React.createElement(ActivityList, { typeFilter }),
  );
}

function ActivityDetailsWithProviders() {
  return React.createElement(
    HardwareWalletProvider,
    null,
    React.createElement(ActivityDetails),
  );
}

/** ActivityDetails wrapped for CV route registration (HardwareWalletProvider). */
export { ActivityDetailsWithProviders };

function buildActivityState(options: {
  overrides?: DeepPartial<RootState>;
  state?: DeepPartial<RootState>;
}) {
  if (options.state) {
    return options.state;
  }

  const builder = initialStateActivityWithRedesignEnabled();
  if (options.overrides) {
    builder.withOverrides(options.overrides);
  }

  return builder.build();
}

/**
 * Hosts Activity filter sheets on RootModalFlow (matches production) so chip
 * presses open above the screen / tab bar. Kept as createElement to stay .ts
 * like main.
 */
function renderActivityScreenWithFilterModals(
  options: RenderActivityScreenViewOptions & {
    extraRoutes?: { name: string; Component?: React.ComponentType<object> }[];
  },
): ReturnType<typeof renderWithProvider> {
  const state = buildActivityState(options);
  const RootStack = createNativeStackNavigator();
  const ModalStack = createNativeStackNavigator();

  // Cast Navigators so createElement children args type-check without JSX (.ts).
  interface NavigatorProps {
    screenOptions?: { headerShown: boolean };
  }
  const ModalNavigator =
    ModalStack.Navigator as unknown as React.FC<NavigatorProps>;
  const RootNavigator =
    RootStack.Navigator as unknown as React.FC<NavigatorProps>;

  const RootModalFlow = () =>
    React.createElement(
      ModalNavigator,
      { screenOptions: { headerShown: false } },
      React.createElement(ModalStack.Screen, {
        name: Routes.SHEET.ACTIVITY_TYPE_FILTER,
        component: ActivityTypeFilterSheet,
      }),
      React.createElement(ModalStack.Screen, {
        name: Routes.SHEET.ACTIVITY_PERPS_FILTER,
        component: PerpsActivityFilterSheet,
      }),
      React.createElement(ModalStack.Screen, {
        name: Routes.SHEET.ACTIVITY_NETWORK_FILTER,
        component: ActivityNetworkFilterSheet,
      }),
    );

  const DefaultRouteProbe =
    (routeName: string): React.FC =>
    () =>
      React.createElement(
        Text,
        { testID: getRouteProbeTestId(routeName) },
        routeName,
      );

  const stackTree = React.createElement(
    QueryClientBoundary,
    null,
    React.createElement(
      RootNavigator,
      { screenOptions: { headerShown: false } },
      React.createElement(RootStack.Screen, {
        name: Routes.TRANSACTIONS_VIEW,
        component: ActivityScreenWithProviders,
        initialParams: options.params,
      }),
      React.createElement(RootStack.Screen, {
        name: Routes.MODAL.ROOT_MODAL_FLOW,
        component: RootModalFlow,
      }),
      ...(options.extraRoutes ?? []).map(({ name, Component: Extra }) =>
        React.createElement(RootStack.Screen, {
          key: name,
          name,
          component: Extra ?? DefaultRouteProbe(name),
        }),
      ),
    ),
  );

  return renderWithProvider(stackTree, { state });
}

export function renderActivityScreenView(
  options: RenderActivityScreenViewOptions = {},
): ReturnType<typeof renderWithProvider> {
  return renderActivityScreenWithFilterModals(options);
}

export function renderActivityScreenViewWithRoutes(
  options: RenderActivityScreenViewWithRoutesOptions,
): ReturnType<typeof renderWithProvider> {
  return renderActivityScreenWithFilterModals(options);
}

export function renderActivityListView(
  options: RenderActivityListViewOptions = {},
): ReturnType<typeof renderComponentViewScreen> {
  const state = buildActivityState(options);

  return renderComponentViewScreen(
    ActivityListWithProviders,
    { name: Routes.TRANSACTIONS_VIEW },
    { state },
    options.typeFilter ? { typeFilter: options.typeFilter } : undefined,
  );
}

export function renderActivityListViewWithRoutes(
  options: RenderActivityListViewWithRoutesOptions,
): ReturnType<typeof renderScreenWithRoutes> {
  const state = buildActivityState(options);

  return renderScreenWithRoutes(
    ActivityListWithProviders,
    { name: Routes.TRANSACTIONS_VIEW },
    options.extraRoutes,
    { state },
    options.typeFilter ? { typeFilter: options.typeFilter } : undefined,
  );
}

export function renderActivityDetailsView(
  options: RenderActivityDetailsViewOptions,
): ReturnType<typeof renderScreenWithRoutes> {
  const state = buildActivityState({
    overrides: options.overrides,
    state: options.state,
  });

  return renderScreenWithRoutes(
    ActivityDetailsWithProviders,
    { name: Routes.ACTIVITY_DETAILS },
    [
      {
        name: Routes.BRIDGE.MODALS.ROOT,
        Component: createRouteParamsProbe(Routes.BRIDGE.MODALS.ROOT),
      },
      { name: Routes.BRIDGE.MODALS.TRANSACTION_DETAILS_BLOCK_EXPLORER },
      { name: Routes.PERPS.ROOT },
      {
        name: Routes.WEBVIEW.MAIN,
        Component: createRouteNameAndParamsProbe(Routes.WEBVIEW.MAIN),
      },
      ...(options.extraRoutes ?? []),
    ],
    { state },
    options.params as unknown as Record<string, unknown>,
  );
}

interface RenderActivityDetailsTemplateViewOptions {
  overrides?: DeepPartial<RootState>;
  state?: DeepPartial<RootState>;
  item: ActivityListItem;
}

/**
 * Renders the details template for `item` through `TemplateLoader`, without
 * resolving it from a data source. For kinds whose details lookup does not
 * exist yet.
 */
export function renderActivityDetailsTemplateView(
  options: RenderActivityDetailsTemplateViewOptions,
): ReturnType<typeof renderComponentViewScreen> {
  const state = buildActivityState(options);
  const TemplateScreen = () =>
    React.createElement(TemplateLoader, { item: options.item });

  return renderComponentViewScreen(
    TemplateScreen,
    { name: Routes.ACTIVITY_DETAILS },
    { state },
  );
}

/**
 * Builds Activity Details route params the same way ActivityList navigates.
 */
export function getActivityDetailsViewParams(
  item: ActivityListItem,
): ActivityDetailsParams {
  const params = getActivityDetailsRoute(item);
  if (!params) {
    throw new Error(
      `Unable to build Activity Details route for ${item.hash ?? item.type}`,
    );
  }
  return params;
}

export interface PerpsControllerOverviewStubs {
  getActiveProvider: jest.Mock;
  getActiveProviderOrNull: jest.Mock;
  getOrderFills: jest.Mock;
  getOrders: jest.Mock;
  getFunding: jest.Mock;
}

/**
 * Stubs `Engine.context.PerpsController` with the Activity CV perps overview
 * seed so activity tests can render ledger deposit/trade/funding rows.
 * Call `restorePerpsOverviewEngine` in `finally`.
 */
export const stubPerpsOverviewEngine = () => {
  const seed = buildActivityCvPerpsOverviewEngineSeed();
  const perpsController = Engine.context
    .PerpsController as unknown as PerpsControllerOverviewStubs;
  const provider = {
    ping: jest.fn().mockResolvedValue(true),
    getUserHistory: jest.fn().mockResolvedValue(seed.userHistory),
    getFunding: jest.fn().mockResolvedValue(seed.funding),
    getOrderFills: jest.fn().mockResolvedValue(seed.fills),
  };

  perpsController.getActiveProvider.mockReturnValue(provider);
  perpsController.getActiveProviderOrNull.mockReturnValue(provider);
  perpsController.getOrderFills.mockResolvedValue(seed.fills);
  perpsController.getOrders.mockResolvedValue(seed.orders);
  perpsController.getFunding.mockResolvedValue(seed.funding);

  return { perpsController, provider, seed };
};

export const restorePerpsOverviewEngine = (
  perpsController: PerpsControllerOverviewStubs,
) => {
  perpsController.getActiveProviderOrNull.mockReturnValue(null);
  perpsController.getOrderFills.mockResolvedValue([]);
  perpsController.getOrders.mockResolvedValue([]);
  perpsController.getFunding.mockResolvedValue([]);
};
