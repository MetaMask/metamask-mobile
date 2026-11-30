import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActivityIndicator, RefreshControl, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { ScrollView } from 'react-native-gesture-handler';
import {
  Box,
  Text,
  TextVariant,
  Icon,
  IconName,
  IconSize,
  FontWeight,
  Button,
  ButtonVariant,
  ButtonSize,
} from '@metamask/design-system-react-native';
import { RampsOrderStatus } from '@metamask/ramps-controller';
import { isBailedOrderStatus } from '../BuildQuote/BuildQuote';
import { extractOrderCode } from '../../utils/extractOrderCode';
import {
  getNavigateAfterExternalBrowserRoutes,
  type RampsOrderDetailsParams,
} from '../../utils/rampsNavigation';
import ScreenLayout from '../../Aggregator/components/ScreenLayout';
import { strings } from '../../../../../../locales/i18n';
import Routes from '../../../../../constants/navigation/Routes';
import {
  createNavigationDetails,
  useParams,
  resetWithRoutes,
} from '../../../../../util/navigation/navUtils';
import { useTheme } from '../../../../../util/theme';
import Logger from '../../../../../util/Logger';
import OrderContent from './OrderContent';
import {
  emitOrderConfirmedAnalyticsFromCallback,
  emitTerminalOrderAnalyticsFromCallback,
  isTerminalOrderStatus,
} from '../../../../../core/Engine/controllers/ramps-controller/event-handlers/analytics';
import { useRampsOrders } from '../../hooks/useRampsOrders';
import { showV2OrderToast } from '../../utils/v2OrderToast';
import { useAnalytics } from '../../../../hooks/useAnalytics/useAnalytics';
import { MetaMetricsEvents } from '../../../../../core/Analytics';
import { RampsOrderDetailsSelectorsIDs } from './OrderDetails.testIds';
import {
  buildRampsBuyOrderDetailsCufEndData,
  isRampsNativeProviderId,
  endOpenRampsBuyCufChildrenByName,
  endRampsBuyCufTrace,
} from '../../utils/rampsBuyCufTrace';
import { TraceName } from '../../../../../util/trace';
import {
  RAMPS_BUY_CUF_END_REASON,
  RAMPS_BUY_CUF_TAG,
} from '../../constants/rampsBuyCufTags';
import { setWalletHomeOnboardingFundFlowOrderAccepted } from '../../../WalletHomeOnboardingSteps/walletHomeOnboardingFundFlow';
import { useRampScreenPerformance } from '../../hooks/useRampScreenPerformance';
import {
  RAMP_SCREEN_CONTENT_STATE,
  RAMP_V2_SCREEN_ID,
} from '../../constants/rampScreenPerformance';
import { useSelector } from 'react-redux';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';

export const createRampsOrderDetailsNavDetails =
  createNavigationDetails<RampsOrderDetailsParams>(
    Routes.RAMP.RAMPS_ORDER_DETAILS,
  );

const PENDING_STATUSES = new Set([
  RampsOrderStatus.Pending,
  RampsOrderStatus.Created,
  RampsOrderStatus.Precreated,
  RampsOrderStatus.Unknown,
]);

/**
 * Whether an order counts as funding for the Wallet Home onboarding Fund step: every status
 * this screen shows as processing or complete.
 *
 * @param status - The order status shown.
 * @returns `true` for pending and completed orders.
 */
export function isWalletHomeOnboardingFundFlowOrderAccepted(
  status: RampsOrderStatus | undefined,
): boolean {
  return (
    status !== undefined &&
    (PENDING_STATUSES.has(status) || status === RampsOrderStatus.Completed)
  );
}

/**
 * V2 order detail screen. Reads RampsOrder from controller state only.
 * Legacy orders (DEPOSIT, RAMPS_V2 in Redux) are routed to the aggregator
 * detail screen by OrdersList — they never reach this component.
 */
const styles = StyleSheet.create({
  scrollContentContainer: {
    flexGrow: 1,
  },
  contentContainer: {
    flex: 1,
  },
});

const OrderDetails = () => {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const params = useParams<RampsOrderDetailsParams>();
  const { getOrderById, refreshOrder, getOrderFromCallback, addOrder } =
    useRampsOrders();
  const orderCode = params.orderId ? extractOrderCode(params.orderId) : '';
  const order = getOrderById(orderCode);
  const isPending = order ? PENDING_STATUSES.has(order.status) : false;
  const hasCallbackParams = Boolean(
    params.callbackUrl && params.providerCode && params.walletAddress,
  );

  const [isLoading, setIsLoading] = useState(isPending || hasCallbackParams);
  const [error, setError] = useState<string | null>(null);
  const theme = useTheme();
  const { colors } = theme;
  const navigation = useNavigation<AppNavigationProp>();
  const { trackEvent, createEventBuilder } = useAnalytics();

  const [isRefreshing, setIsRefreshing] = useState(false);
  const hasFetchedFromCallback = useRef(false);

  useRampScreenPerformance({
    screenId: RAMP_V2_SCREEN_ID.ORDER_DETAILS,
    contentReady: !isLoading && Boolean(order || error),
    contentState: error
      ? RAMP_SCREEN_CONTENT_STATE.ERROR
      : RAMP_SCREEN_CONTENT_STATE.POPULATED,
  });

  const executeCallbackFetch = useCallback(
    async (
      providerCode: string,
      callbackUrl: string,
      walletAddress: string,
      logContext: string,
    ) => {
      try {
        setError(null);
        const fetchedOrder = await getOrderFromCallback(
          providerCode,
          callbackUrl,
          walletAddress,
        );
        if (!fetchedOrder || isBailedOrderStatus(fetchedOrder.status)) {
          endRampsBuyCufTrace({
            data: {
              [RAMPS_BUY_CUF_TAG.SUCCESS]: false,
              [RAMPS_BUY_CUF_TAG.REASON]: RAMPS_BUY_CUF_END_REASON.BAILED,
            },
          });
          resetWithRoutes(navigation, {
            index: 0,
            routes: getNavigateAfterExternalBrowserRoutes({
              returnDestination: 'buildQuote',
            }),
          });
          return;
        }
        addOrder(fetchedOrder);

        // TRAM-3738: non-terminal callback orders emit Confirmed (payment
        // submitted). Terminal orders skip Confirmed and emit Completed/Failed
        // directly — see TRAM-3691.
        if (isTerminalOrderStatus(fetchedOrder.status)) {
          emitTerminalOrderAnalyticsFromCallback(fetchedOrder);
        } else {
          emitOrderConfirmedAnalyticsFromCallback(fetchedOrder, {
            rampType: 'UNIFIED_BUY_2',
          });
        }

        showV2OrderToast({
          orderId: fetchedOrder.providerOrderId,
          cryptocurrency:
            fetchedOrder.cryptoCurrency?.symbol ?? params.cryptocurrency ?? '',
          cryptoAmount: fetchedOrder.cryptoAmount,
          status: fetchedOrder.status,
        });
        navigation.setParams({
          orderId: fetchedOrder.providerOrderId,
          callbackUrl: undefined,
          providerCode: undefined,
          walletAddress: undefined,
        });
      } catch (fetchError) {
        const normalizedError =
          fetchError instanceof Error
            ? fetchError
            : new Error(String(fetchError));
        Logger.error(normalizedError, {
          message: `RampsOrderDetails: error fetching order from callback URL${logContext}`,
          callbackUrl,
        });
        setError(
          fetchError instanceof Error && fetchError.message
            ? fetchError.message
            : strings('ramps_order_details.error_message'),
        );
      } finally {
        setIsLoading(false);
      }
    },
    [getOrderFromCallback, addOrder, navigation, params.cryptocurrency],
  );

  const handleHeaderBack = useCallback(() => {
    navigation.goBack();
    trackEvent(
      createEventBuilder(MetaMetricsEvents.RAMPS_BACK_BUTTON_CLICKED)
        .addProperties({
          location: 'Order Details',
          ramp_type: 'UNIFIED_BUY_2',
        })
        .build(),
    );
  }, [navigation, trackEvent, createEventBuilder]);

  // Synced from the order shown, not from Close, so every way of leaving counts.
  const orderStatus = order?.status;
  useEffect(() => {
    if (!params.showCloseButton || orderStatus === undefined) {
      return;
    }
    setWalletHomeOnboardingFundFlowOrderAccepted(
      isWalletHomeOnboardingFundFlowOrderAccepted(orderStatus),
    );
  }, [orderStatus, params.showCloseButton]);

  const handleRetryCallbackFetch = useCallback(async () => {
    if (!params.callbackUrl || !params.providerCode || !params.walletAddress) {
      return;
    }
    setIsLoading(true);
    await executeCallbackFetch(
      params.providerCode,
      params.callbackUrl,
      params.walletAddress,
      ' (retry)',
    );
  }, [
    params.callbackUrl,
    params.providerCode,
    params.walletAddress,
    executeCallbackFetch,
  ]);

  const hasTrackedScreenView = useRef(false);
  const hasEndedBuyCuf = useRef(false);
  useEffect(() => {
    if (order && !hasTrackedScreenView.current) {
      hasTrackedScreenView.current = true;
      trackEvent(
        createEventBuilder(MetaMetricsEvents.RAMPS_SCREEN_VIEWED)
          .addProperties({
            location: 'Order Details',
            ramp_type: 'UNIFIED_BUY_2',
          })
          .build(),
      );
    }
  }, [order, createEventBuilder, trackEvent]);

  useEffect(() => {
    if (!order || hasEndedBuyCuf.current) {
      return;
    }
    hasEndedBuyCuf.current = true;
    // Ending the parent abandons any child still open (TRAM-4173), so close the
    // native child first. Only for native orders: a leftover native span from an
    // abandoned attempt must not be marked successful by a widget or aggregator
    // order. The order exists on this screen, so creation succeeded whatever its
    // current status is, matching Bank Details and Order Processing.
    if (isRampsNativeProviderId(order.provider?.id)) {
      endOpenRampsBuyCufChildrenByName(TraceName.RampBuyNativeToOrderCreated, {
        [RAMPS_BUY_CUF_TAG.SUCCESS]: true,
        orderId: order.providerOrderId,
      });
    }
    endRampsBuyCufTrace({
      data: buildRampsBuyOrderDetailsCufEndData(
        order.status,
        order.providerOrderId,
      ),
    });
  }, [order]);

  const handleOnRefresh = useCallback(async () => {
    if (!order) return;
    try {
      setError(null);
      setIsRefreshing(true);
      const providerCode = order.provider?.id ?? '';
      await refreshOrder(
        providerCode,
        order.providerOrderId,
        order.walletAddress,
      );
    } catch (fetchError) {
      Logger.error(fetchError as Error, {
        message: 'FiatOrders::RampsOrderDetails error while refreshing order',
        orderId: order.providerOrderId,
        provider: order.provider?.id,
        status: order.status,
      });
      setError(
        fetchError instanceof Error && fetchError.message
          ? fetchError.message
          : strings('ramps_order_details.error_message'),
      );
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [order, refreshOrder]);

  // Preserve prior mount-only semantics: evaluate once on first effect run.
  // Marking the ref before the condition matters — callback success clears
  // callback params via setParams while the order may still be pending; if we
  // only marked the ref when refreshing, that transition would spuriously
  // call handleOnRefresh.
  const hasAttemptedInitialPendingRefreshRef = useRef(false);

  useEffect(() => {
    if (hasAttemptedInitialPendingRefreshRef.current) {
      return;
    }
    hasAttemptedInitialPendingRefreshRef.current = true;
    if (isPending && !hasCallbackParams) {
      // handleOnRefresh reports its own errors; the catch only marks it handled.
      handleOnRefresh().catch(() => undefined);
    }
  }, [isPending, hasCallbackParams, handleOnRefresh]);

  useEffect(() => {
    if (
      !hasCallbackParams ||
      hasFetchedFromCallback.current ||
      !params.callbackUrl ||
      !params.providerCode ||
      !params.walletAddress
    ) {
      return;
    }
    hasFetchedFromCallback.current = true;

    // executeCallbackFetch reports its own errors; the catch only marks it handled.
    executeCallbackFetch(
      params.providerCode,
      params.callbackUrl,
      params.walletAddress,
      '',
    ).catch(() => undefined);
  }, [
    hasCallbackParams,
    params.callbackUrl,
    params.providerCode,
    params.walletAddress,
    executeCallbackFetch,
  ]);

  if (isLoading) {
    return (
      <ScreenLayout>
        <ScreenLayout.Body>
          <HeaderStandardGlass
            isGlass={isGlassHeader}
            isFloating={false}
            title={strings('ramps_order_details.title')}
            onBack={handleHeaderBack}
            backButtonProps={{
              testID: 'ramps-order-details-back-navbar-button',
            }}
            includesTopInset
          />
          <ScreenLayout.Content>
            <ActivityIndicator />
          </ScreenLayout.Content>
        </ScreenLayout.Body>
      </ScreenLayout>
    );
  }

  if (error) {
    const onRetry = hasCallbackParams
      ? handleRetryCallbackFetch
      : handleOnRefresh;
    return (
      <ScreenLayout>
        <ScreenLayout.Body>
          <HeaderStandardGlass
            isGlass={isGlassHeader}
            isFloating={false}
            title={strings('ramps_order_details.title')}
            onBack={handleHeaderBack}
            backButtonProps={{
              testID: 'ramps-order-details-back-navbar-button',
            }}
            includesTopInset
          />
          <Box twClassName="flex-1 items-center justify-center px-16 py-16">
            <Icon
              name={IconName.Danger}
              size={IconSize.Xl}
              twClassName="text-error-default mb-2"
            />
            <Text
              variant={TextVariant.HeadingSm}
              fontWeight={FontWeight.Bold}
              twClassName="text-center mb-2"
            >
              {strings('ramps_order_details.error_title')}
            </Text>
            <Text
              variant={TextVariant.BodyMd}
              twClassName="text-alternative text-center mb-8"
            >
              {error}
            </Text>
            <Button
              variant={ButtonVariant.Primary}
              size={ButtonSize.Lg}
              isFullWidth
              onPress={onRetry}
            >
              {strings('ramps_order_details.try_again')}
            </Button>
          </Box>
        </ScreenLayout.Body>
      </ScreenLayout>
    );
  }

  if (!order) {
    return (
      <ScreenLayout>
        <ScreenLayout.Body>
          <HeaderStandardGlass
            isGlass={isGlassHeader}
            isFloating={false}
            title={strings('ramps_order_details.title')}
            onBack={handleHeaderBack}
            backButtonProps={{
              testID: 'ramps-order-details-back-navbar-button',
            }}
            includesTopInset
          />
        </ScreenLayout.Body>
      </ScreenLayout>
    );
  }

  return (
    <ScreenLayout
      disableBottomInset
      testID={RampsOrderDetailsSelectorsIDs.CONTAINER}
    >
      <ScreenLayout.Body>
        <HeaderStandardGlass
          isGlass={isGlassHeader}
          isFloating={false}
          title={strings('ramps_order_details.title')}
          onBack={handleHeaderBack}
          backButtonProps={{
            testID: 'ramps-order-details-back-navbar-button',
          }}
          includesTopInset
        />
        <ScrollView
          contentContainerStyle={[
            styles.scrollContentContainer,
            { paddingBottom: bottomInset },
          ]}
          refreshControl={
            <RefreshControl
              colors={[colors.primary.default]}
              tintColor={colors.icon.default}
              refreshing={isRefreshing}
              onRefresh={handleOnRefresh}
            />
          }
        >
          <ScreenLayout.Content style={styles.contentContainer}>
            <OrderContent
              order={order}
              showCloseButton={params.showCloseButton}
            />
          </ScreenLayout.Content>
        </ScrollView>
      </ScreenLayout.Body>
    </ScreenLayout>
  );
};

export default OrderDetails;
