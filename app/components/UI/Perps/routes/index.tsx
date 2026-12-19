import {
  createNativeStackNavigator,
  type NativeStackNavigationOptions,
} from '@react-navigation/native-stack';
import React, { useEffect, useMemo } from 'react';
import { useSelector } from 'react-redux';
import type {
  PerpsNavigationParamList,
  PerpsStackParamList,
} from '../types/navigation';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StyleSheet, View } from 'react-native';
import { IconName } from '@metamask/design-system-react-native';
import { selectBasicFunctionalityEnabled } from '../../../../selectors/settings';
import BasicFunctionalityEmptyState from '../../../UI/BasicFunctionality/BasicFunctionalityEmptyState/BasicFunctionalityEmptyState';
import { strings } from '../../../../../locales/i18n';
import Routes from '../../../../constants/navigation/Routes';
import { PerpsConnectionProvider } from '../providers/PerpsConnectionProvider';
import { PerpsGlobalErrorGate } from '../components/PerpsGlobalErrorGate';
import { PerpsStreamProvider } from '../providers/PerpsStreamManager';
import PerpsHomeView from '../Views/PerpsHomeView/PerpsHomeView';
import PerpsSettingsView from '../Views/PerpsSettingsView';
import PerpsMarketDetailsRouter from '../Views/PerpsMarketDetailsRouter';
import PerpsOrderView from '../Views/PerpsOrderView';
import PerpsMarketListView from '../Views/PerpsMarketListView';
import PerpsRedirect from '../Views/PerpsRedirect';
import PerpsOrderRedirect from '../Views/PerpsOrderRedirect';
import PerpsPositionsView from '../Views/PerpsPositionsView';
import PerpsWithdrawView from '../Views/PerpsWithdrawView';
import PerpsClosePositionBottomSheet from '../Views/PerpsClosePositionBottomSheet';
import PerpsCloseAllPositionsView from '../Views/PerpsCloseAllPositionsView/PerpsCloseAllPositionsView';
import PerpsCancelAllOrdersView from '../Views/PerpsCancelAllOrdersView/PerpsCancelAllOrdersView';
import PerpsQuoteExpiredModal from '../components/PerpsQuoteExpiredModal';
import { Confirm } from '../../../Views/confirmations/components/confirm';
import { ConfirmationLaunchSource } from '../../../Views/confirmations/components/confirm/confirm-component';
import { useTheme } from '../../../../util/theme';
import PerpsGTMModal from '../components/PerpsGTMModal';
import PerpsTooltipView from '../Views/PerpsTooltipView/PerpsTooltipView';
import PerpsTPSLRouter from '../Views/PerpsTPSLRouter';
import PerpsAdjustMarginBottomSheet from '../components/PerpsAdjustMarginBottomSheet';
import PerpsSelectModifyActionView from '../Views/PerpsSelectModifyActionView';
import PerpsSelectOrderTypeView from '../Views/PerpsSelectOrderTypeView';
import PerpsOrderDetailsView from '../Views/PerpsOrderDetailsView';
import PerpsOrderBookView from '../Views/PerpsOrderBookView';
import PerpsHeroCardView from '../Views/PerpsHeroCardView';
import ActivityScreen from '../../../Views/ActivityScreen';
import PerpsStreamBridge from '../components/PerpsStreamBridge';
import PerpsChartPortalContainer from '../components/PerpsChartPortal/PerpsChartPortalContainer';
import { HIP3DebugView } from '../Debug';
import PerpsCrossMarginWarningBottomSheet from '../components/PerpsCrossMarginWarningBottomSheet';
import PerpsModeSelectionView from '../Views/PerpsModeSelectionView';
import PerpsOutreachDetailsView from '../Views/PerpsOutreachDetailsView';
import PerpsSharePositionView from '../Views/PerpsSharePositionView';
import { PayWithModal } from '../../../Views/confirmations/components/modals/pay-with-modal/pay-with-modal';
import { PayWithBottomSheet } from '../../../Views/confirmations/components/modals/pay-with-bottom-sheet/pay-with-bottom-sheet';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../core/NavigationService/types';
import { selectPerpsLastViewedMarketSymbol } from '../selectors/perpsController';
import {
  buildDefaultProMarket,
  useIsPerpsProModeActive,
} from '../utils/perpsModeSwitch';

/* eslint-disable-next-line */
import { NavigationContext } from '@react-navigation/core';
import { CONFIRMATION_HEADER_CONFIG } from '../constants/perpsConfig';
import {
  clearNativeStackNavigatorOptions,
  transparentModalScreenOptions,
  transparentModalStackOptions,
} from '../../../../constants/navigation/clearStackNavigatorOptions';
import { getEmptyNavHeader } from '../../../Views/confirmations/components/UI/navbar/navbar';
import { ConfirmationContextProvider } from '../../../Views/confirmations/context/confirmation-context';
import { AlertsContextProvider } from '../../../Views/confirmations/context/alert-system-context';
import { QRHardwareContextProvider } from '../../../Views/confirmations/context/qr-hardware-context';
import { ConfirmationAssetPollingProvider } from '../../../Views/confirmations/components/confirmation-asset-polling-provider/confirmation-asset-polling-provider';
import useConfirmationAlerts from '../../../Views/confirmations/hooks/alerts/useConfirmationAlerts';
import useApprovalRequest from '../../../Views/confirmations/hooks/useApprovalRequest';
import ConfirmationInfo from '../../../Views/confirmations/components/info-root';

const Stack = createNativeStackNavigator<PerpsStackParamList>();
const ModalStack = createNativeStackNavigator();

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});

export function getConfirmationsHeaderOptions(
  params: PerpsNavigationParamList['Confirmations'] = {},
  screenBackgroundColor?: string,
): NativeStackNavigationOptions {
  if (params?.useBottomSheet) {
    return {
      ...transparentModalScreenOptions,
      ...clearNativeStackNavigatorOptions,
      title: '',
      headerBackVisible: false,
    };
  }
  const showPerpsHeader =
    params?.showPerpsHeader ??
    CONFIRMATION_HEADER_CONFIG.DefaultShowPerpsHeader;
  const headerOptions: NativeStackNavigationOptions = showPerpsHeader
    ? {
        ...getEmptyNavHeader(),
        headerBackVisible: false,
      }
    : {
        headerShown: false,
        title: '',
        headerBackVisible: false,
      };

  // The adjust-margin sheet is a transparent modal. A card or page sheet
  // leaves that sheet's rounded top visible above the deposit screen.
  if (params?.launchedFrom !== ConfirmationLaunchSource.PerpsAdjustMargin) {
    return headerOptions;
  }

  return {
    ...headerOptions,
    presentation: 'fullScreenModal',
    headerTransparent: false,
    // iOS 26 otherwise draws a transparent edge that shows the screen behind.
    scrollEdgeEffects: { top: 'hidden' },
    ...(screenBackgroundColor
      ? {
          contentStyle: { backgroundColor: screenBackgroundColor },
          headerStyle: { backgroundColor: screenBackgroundColor },
        }
      : {}),
  };
}

const PerpsConfirmationAlerts = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const alerts = useConfirmationAlerts();

  return (
    <AlertsContextProvider alerts={alerts}>{children}</AlertsContextProvider>
  );
};

export const shouldRenderPerpsConfirmationLoader = (
  useBottomSheet: boolean | undefined,
  approvalRequest: unknown,
) => Boolean(useBottomSheet && !approvalRequest);

/**
 * Back from a Lite market replaces the stack with Perps home
 * (`resetToPerpsHomeTarget`) because the Lite -> Pro switch dropped Home from
 * history. Native stack replaces screens with a push animation by default, so
 * Back slid the market page left as if the user moved forward.
 */
export const getPerpsHomeScreenOptions = (): NativeStackNavigationOptions => ({
  title: strings('perps.markets.title'),
  headerShown: false,
  animationTypeForReplace: 'pop',
});

export const getMarketListOptions = (
  animation: NativeStackNavigationOptions['animation'] | undefined,
  animationDuration: NativeStackNavigationOptions['animationDuration'],
): NativeStackNavigationOptions => ({
  title: strings('perps.home.markets'),
  headerShown: false,
  animation: animation ?? 'slide_from_right',
  // native-stack passes undefined through to its own default, so no need to
  // omit the key when the caller (e.g. the chart header's market picker)
  // hasn't set a duration.
  animationDuration,
});

export const getTpslOptions = (): NativeStackNavigationOptions => ({
  // The sheet draws its own backdrop fade and slide. Leaving the stack
  // animation on would slide the whole transparent screen, backdrop included.
  ...clearNativeStackNavigatorOptions,
  ...transparentModalScreenOptions,
  title: strings('perps.tpsl.title'),
});

const PerpsConfirmationSheetProviders = ({
  children,
  withAlerts = true,
}: {
  children: React.ReactElement;
  /** Alerts read the pending approval, so approval-less sheets must skip them. */
  withAlerts?: boolean;
}) => {
  const content = (
    <QRHardwareContextProvider>{children}</QRHardwareContextProvider>
  );

  return (
    <ConfirmationContextProvider>
      <ConfirmationAssetPollingProvider>
        {withAlerts ? (
          <PerpsConfirmationAlerts>{content}</PerpsConfirmationAlerts>
        ) : (
          content
        )}
      </ConfirmationAssetPollingProvider>
    </ConfirmationContextProvider>
  );
};

export const PerpsConfirmScreen = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const { params } =
    useRoute<RouteProp<PerpsNavigationParamList, 'Confirmations'>>();
  const { approvalRequest } = useApprovalRequest();
  const showPerpsHeader =
    params?.showPerpsHeader ??
    CONFIRMATION_HEADER_CONFIG.DefaultShowPerpsHeader;

  useEffect(() => {
    if (params?.useBottomSheet) {
      navigation.setOptions({
        gestureEnabled: Boolean(approvalRequest ?? params.dismissibleLoader),
      });
    }
  }, [
    approvalRequest,
    navigation,
    params?.useBottomSheet,
    params?.dismissibleLoader,
  ]);

  if (
    !params?.dismissibleLoader &&
    shouldRenderPerpsConfirmationLoader(params?.useBottomSheet, approvalRequest)
  ) {
    return <Confirm />;
  }

  if (params?.useBottomSheet) {
    // PerpsOrderView does not consume confirmation alerts. Keeping them off for
    // its dismissible loader avoids approval-less alert hooks and keeps the
    // provider tree stable when the approval arrives.
    return (
      <PerpsConfirmationSheetProviders withAlerts={!params.dismissibleLoader}>
        {params.dismissibleLoader ? (
          <PerpsOrderView waitForApproval={!approvalRequest} />
        ) : (
          <ConfirmationInfo />
        )}
      </PerpsConfirmationSheetProviders>
    );
  }

  // When showPerpsHeader is false (deposit-and-trade / long-short flow), Confirm internally
  // calls navigation.setOptions({ headerShown: true }) for full-screen confirmations, which
  // would cause the native nav bar to animate in. We intercept setOptions via NavigationContext
  // so headerShown: true is never passed to the native stack, preventing any header animation
  // or reserved header space. This is scoped only to this screen and does not affect Confirm
  // or any other shared component.
  const noHeaderNavigation = useMemo(
    () =>
      Object.assign({}, navigation, {
        setOptions: (options: Parameters<typeof navigation.setOptions>[0]) =>
          navigation.setOptions({ ...options, headerShown: false }),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      }) as any,
    [navigation],
  );

  if (showPerpsHeader) {
    return <Confirm />;
  }

  return (
    <NavigationContext.Provider value={noHeaderNavigation}>
      <Confirm disableSafeArea />
    </NavigationContext.Provider>
  );
};

/**
 * `BALANCE_ORDER` mounts the shared Trade sheet (no deposit transaction) for
 * venue-balance orders such as Lighter.
 */
export const PerpsBalanceOrderRouter = () => (
  <PerpsConfirmationSheetProviders withAlerts={false}>
    <PerpsOrderView />
  </PerpsConfirmationSheetProviders>
);

export const PerpsAdjustMarginRouter = () => {
  const navigation = useNavigation<AppNavigationProp>();
  const { params } =
    useRoute<RouteProp<PerpsNavigationParamList, 'PerpsAdjustMargin'>>();
  const position = params?.position;
  const mode = params?.mode;
  const hasParams = Boolean(position && mode);

  useEffect(() => {
    if (!hasParams && navigation.canGoBack()) {
      navigation.goBack();
    }
  }, [hasParams, navigation]);

  if (!position || !mode) {
    return null;
  }

  return (
    <PerpsAdjustMarginBottomSheet
      position={position}
      initialMode={mode}
      enableHaptics={params?.enableHaptics}
    />
  );
};

const PerpsModalStack = () => {
  const isBasicFunctionalityEnabled = useSelector(
    selectBasicFunctionalityEnabled,
  );
  const { colors } = useTheme();
  if (!isBasicFunctionalityEnabled) {
    return (
      <SafeAreaView style={styles.container}>
        <BasicFunctionalityEmptyState
          title={strings('perps.basic_functionality_disabled_title')}
          iconName={IconName.Warning}
        />
      </SafeAreaView>
    );
  }

  return (
    <PerpsConnectionProvider isFullScreen suppressErrorView>
      <PerpsStreamProvider>
        <ModalStack.Navigator
          screenOptions={{
            ...clearNativeStackNavigatorOptions,
            ...transparentModalScreenOptions,
          }}
        >
          <ModalStack.Screen
            name={Routes.PERPS.MODALS.QUOTE_EXPIRED_MODAL}
            component={PerpsQuoteExpiredModal}
          />
          <ModalStack.Screen
            name={Routes.PERPS.MODALS.GTM_MODAL}
            component={PerpsGTMModal}
          />
          <ModalStack.Screen
            name={Routes.PERPS.MODALS.CLOSE_ALL_POSITIONS}
            component={PerpsCloseAllPositionsView}
            options={{
              title: strings('perps.close_all_modal.title'),
            }}
          />
          <ModalStack.Screen
            name={Routes.PERPS.MODALS.CANCEL_ALL_ORDERS}
            component={PerpsCancelAllOrdersView}
            options={{
              title: strings('perps.cancel_all_modal.title'),
            }}
          />
          <ModalStack.Screen
            name={Routes.PERPS.MODALS.CROSS_MARGIN_WARNING}
            component={PerpsCrossMarginWarningBottomSheet}
            options={{
              title: strings('perps.crossMargin.title'),
            }}
          />
          <ModalStack.Screen
            name={Routes.PERPS.MODALS.MODE_SELECTION}
            component={PerpsModeSelectionView}
            options={{
              title: strings('perps.mode.selection_title'),
            }}
          />
          <ModalStack.Screen
            name={Routes.PERPS.MODALS.OUTREACH_DETAILS}
            component={PerpsOutreachDetailsView}
            options={{
              title: strings('perps.outreach_details.title'),
            }}
          />
          <ModalStack.Screen
            name={Routes.PERPS.MODALS.SHARE_POSITION}
            component={PerpsSharePositionView}
          />
          {/* Action Selection Modals */}
          <ModalStack.Screen
            name={Routes.PERPS.SELECT_MODIFY_ACTION}
            component={PerpsSelectModifyActionView}
          />
          {/* Close from outside the Perps stack (Social position sheet, and
              Reduce in the modify sheet opened there). */}
          <ModalStack.Screen
            name={Routes.PERPS.CLOSE_POSITION}
            component={PerpsClosePositionBottomSheet}
            options={transparentModalStackOptions}
          />
          <ModalStack.Screen
            name={Routes.PERPS.SELECT_ORDER_TYPE}
            component={PerpsSelectOrderTypeView}
          />
          {/* Trade sheet from outside the Perps stack (Social copy trade). The
              redirect waits for the connection this stack provides, then
              replaces itself with the sheet confirmation, so the sheet opens
              over the page the user pressed on instead of a Perps screen. */}
          <ModalStack.Screen
            name={Routes.PERPS.ORDER_REDIRECT}
            component={PerpsOrderRedirect}
          />
          <ModalStack.Screen
            name={Routes.PERPS.BALANCE_ORDER}
            component={PerpsBalanceOrderRouter}
            options={transparentModalStackOptions}
          />
          <ModalStack.Screen
            name={Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS}
            component={PerpsConfirmScreen}
            options={({ route }) =>
              getConfirmationsHeaderOptions(
                route.params as PerpsNavigationParamList['Confirmations'],
                colors.background.default,
              )
            }
          />
        </ModalStack.Navigator>
      </PerpsStreamProvider>
    </PerpsConnectionProvider>
  );
};

const PerpsClosePositionBottomSheetStack = () => {
  const isBasicFunctionalityEnabled = useSelector(
    selectBasicFunctionalityEnabled,
  );

  if (!isBasicFunctionalityEnabled) {
    return (
      <SafeAreaView style={styles.container}>
        <BasicFunctionalityEmptyState
          title={strings('perps.basic_functionality_disabled_title')}
          iconName={IconName.Warning}
        />
      </SafeAreaView>
    );
  }

  return (
    <PerpsConnectionProvider isFullScreen suppressErrorView>
      <PerpsStreamProvider>
        <ModalStack.Navigator
          screenOptions={{
            ...clearNativeStackNavigatorOptions,
            ...transparentModalScreenOptions,
          }}
        >
          <ModalStack.Screen
            name={Routes.PERPS.MODALS.TOOLTIP}
            component={PerpsTooltipView}
          />
        </ModalStack.Navigator>
      </PerpsStreamProvider>
    </PerpsConnectionProvider>
  );
};

const PerpsScreenStack = () => {
  const isBasicFunctionalityEnabled = useSelector(
    selectBasicFunctionalityEnabled,
  );
  const { colors } = useTheme();
  // While Pro mode is active, `PerpsHomeView` must never be the landing
  // screen (TAT-3612): default straight to the Pro market instead.
  const isProModeActive = useIsPerpsProModeActive();
  const lastViewedMarketSymbol = useSelector(selectPerpsLastViewedMarketSymbol);
  const initialRouteName = isProModeActive
    ? Routes.PERPS.MARKET_DETAILS
    : Routes.PERPS.PERPS_HOME;

  if (!isBasicFunctionalityEnabled) {
    return (
      <SafeAreaView style={styles.container}>
        <BasicFunctionalityEmptyState
          title={strings('perps.basic_functionality_disabled_title')}
          iconName={IconName.Warning}
        />
      </SafeAreaView>
    );
  }

  return (
    <PerpsGlobalErrorGate>
      <PerpsConnectionProvider isFullScreen suppressErrorView>
        <PerpsStreamProvider>
          <PerpsStreamBridge />
          <PerpsChartPortalContainer style={styles.container}>
            <Stack.Navigator initialRouteName={initialRouteName}>
              {/* Redirect to wallet perps tab */}
              <Stack.Screen
                name={Routes.PERPS.PERPS_TAB}
                component={PerpsRedirect}
                options={{
                  title: strings('perps.perps_trading'),
                  headerShown: false,
                }}
              />

              <Stack.Screen
                name={Routes.PERPS.PERPS_HOME}
                component={PerpsHomeView}
                options={getPerpsHomeScreenOptions}
              />

              <Stack.Screen
                name={Routes.PERPS.SETTINGS}
                component={PerpsSettingsView}
                options={{
                  title: strings('perps.settings.title'),
                  headerShown: false,
                }}
              />

              <Stack.Screen
                name={Routes.PERPS.MARKET_LIST}
                component={PerpsMarketListView}
                options={({ route }) =>
                  getMarketListOptions(
                    route.params?.animation,
                    route.params?.animationDuration,
                  )
                }
                initialParams={{
                  variant: 'full',
                  title: strings('perps.home.markets'),
                  showBalanceActions: false,
                  showBottomNav: false,
                }}
              />

              {/* Withdrawal flow screens */}
              <Stack.Screen
                name={Routes.PERPS.BALANCE_ORDER}
                component={PerpsBalanceOrderRouter}
                options={transparentModalStackOptions}
              />
              <Stack.Screen
                name={Routes.PERPS.WITHDRAW}
                component={PerpsWithdrawView}
                options={{
                  title: strings('perps.withdrawal.title'),
                  headerShown: false,
                }}
              />

              <Stack.Screen
                name={Routes.PERPS.MARKET_DETAILS}
                component={PerpsMarketDetailsRouter}
                options={{
                  title: strings('perps.market.details.title'),
                  headerShown: false,
                }}
                initialParams={
                  isProModeActive
                    ? {
                        market: buildDefaultProMarket(lastViewedMarketSymbol),
                      }
                    : undefined
                }
              />
              <Stack.Screen
                name={Routes.PERPS.POSITIONS}
                component={PerpsPositionsView}
                options={{
                  title: strings('perps.position.title'),
                  headerShown: false,
                }}
              />

              <Stack.Screen
                name={Routes.PERPS.CLOSE_POSITION}
                component={PerpsClosePositionBottomSheet}
                options={{
                  title: strings('perps.close_position.title'),
                  ...transparentModalStackOptions,
                }}
              />

              {/* Debug tools - only available in development builds */}
              {__DEV__ && (
                <Stack.Screen
                  name={Routes.PERPS.HIP3_DEBUG}
                  component={HIP3DebugView}
                  options={{
                    title: 'HIP-3 Debug Tools',
                    headerShown: false,
                  }}
                />
              )}

              {/* TP/SL sheet */}
              <Stack.Screen
                name={Routes.PERPS.TPSL}
                component={PerpsTPSLRouter}
                options={getTpslOptions()}
              />

              {/* Adjust Margin sheet */}
              <Stack.Screen
                name={Routes.PERPS.ADJUST_MARGIN}
                component={PerpsAdjustMarginRouter}
                options={{ ...transparentModalStackOptions, title: '' }}
              />

              {/* Order Details View */}
              <Stack.Screen
                name={Routes.PERPS.ORDER_DETAILS}
                component={PerpsOrderDetailsView}
                options={{
                  title: strings('perps.order_details.title'),
                  headerShown: false,
                }}
              />

              {/* Order Book View */}
              <Stack.Screen
                name={Routes.PERPS.ORDER_BOOK}
                component={PerpsOrderBookView}
                options={{
                  title: strings('perps.order_book.title'),
                  headerShown: false,
                }}
              />

              <Stack.Screen
                name={Routes.PERPS.PNL_HERO_CARD}
                component={PerpsHeroCardView}
                options={{
                  title: strings('perps.pnl_hero_card.title'),
                  headerShown: false,
                }}
              />
              <Stack.Screen
                name={Routes.PERPS.ACTIVITY}
                component={ActivityScreen}
                options={{
                  title: strings('activity_view.title'),
                  headerShown: false,
                }}
              />

              {/* Modal stack for ClosePosition bottom sheets (triggered by tooltip) */}
              <Stack.Screen
                name={Routes.PERPS.MODALS.CLOSE_POSITION_MODALS}
                component={PerpsClosePositionBottomSheetStack}
                options={{
                  ...clearNativeStackNavigatorOptions,
                  ...transparentModalScreenOptions,
                }}
              />

              {/* Modal stack for bottom sheet modals */}
              <Stack.Screen
                name={Routes.PERPS.MODALS.ROOT}
                component={PerpsModalStack}
                options={{
                  ...clearNativeStackNavigatorOptions,
                  ...transparentModalScreenOptions,
                }}
              />

              {/* Pay-with token selector (lives in App stack for other flows, duplicated here so the
                navigate action is handled inside the native stack instead of being lost
                when dispatched from a transparentModal screen) */}
              <Stack.Screen
                name={Routes.CONFIRMATION_PAY_WITH_MODAL}
                component={PayWithModal}
                options={{
                  headerShown: false,
                  ...clearNativeStackNavigatorOptions,
                  ...transparentModalScreenOptions,
                }}
              />
              <Stack.Screen
                name={Routes.CONFIRMATION_PAY_WITH_BOTTOM_SHEET}
                component={PayWithBottomSheet}
                options={{
                  ...clearNativeStackNavigatorOptions,
                  ...transparentModalScreenOptions,
                }}
              />

              {/* Order redirect screen - handles one-click trade from token details */}
              <Stack.Screen
                name={Routes.PERPS.ORDER_REDIRECT}
                component={PerpsOrderRedirect}
                options={{
                  headerShown: false,
                }}
              />

              <Stack.Screen
                name={Routes.FULL_SCREEN_CONFIRMATIONS.CONFIRMATIONS}
                component={PerpsConfirmScreen}
                options={({ route }) =>
                  getConfirmationsHeaderOptions(
                    route.params,
                    colors.background.default,
                  )
                }
              />
            </Stack.Navigator>
          </PerpsChartPortalContainer>
        </PerpsStreamProvider>
      </PerpsConnectionProvider>
    </PerpsGlobalErrorGate>
  );
};

const PerpsModalStackWithErrorGate = () => (
  <PerpsGlobalErrorGate>
    <PerpsModalStack />
  </PerpsGlobalErrorGate>
);

// Export the stack wrapped with provider
export default PerpsScreenStack;
export {
  PerpsClosePositionBottomSheetStack,
  PerpsModalStack,
  PerpsModalStackWithErrorGate,
};
