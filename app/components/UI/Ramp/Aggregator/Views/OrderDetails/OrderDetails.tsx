import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { ActivityIndicator, RefreshControl } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../../core/NavigationService/types';
import { Order, OrderOrderTypeEnum } from '@metamask/money-mvmt-sdk';
import { ScrollView } from 'react-native-gesture-handler';
import useAnalytics from '../../../hooks/useAnalytics';
import useThunkDispatch from '../../../../../hooks/useThunkDispatch';
import ScreenLayout from '../../components/ScreenLayout';
import OrderDetail from '../../components/OrderDetails';
import Row from '../../components/Row';
import Button, {
  ButtonSize,
  ButtonVariants,
  ButtonWidthTypes,
} from '../../../../../../component-library/components/Buttons/Button';
import {
  FiatOrder,
  getOrderById,
  updateFiatOrder,
} from '../../../../../../reducers/fiatOrders';
import { strings } from '../../../../../../../locales/i18n';
import Routes from '../../../../../../constants/navigation/Routes';
import { processFiatOrder } from '../../../index';
import {
  createNavigationDetails,
  useParams,
} from '../../../../../../util/navigation/navUtils';
import { useTheme } from '../../../../../../util/theme';
import Logger from '../../../../../../util/Logger';
import { RootState } from '../../../../../../reducers';
import { FIAT_ORDER_STATES } from '../../../../../../constants/on-ramp';
import ErrorView from '../../components/ErrorView';
import useInterval from '../../../../../hooks/useInterval';
import AppConstants from '../../../../../../core/AppConstants';
import { useRampNavigation } from '../../../hooks/useRampNavigation';
import { useAggregatorOrderNetworkName } from '../../hooks/useAggregatorOrderNetworkName';
import HeaderStandardGlass from '../../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../../../selectors/featureFlagController/glassHeaders';
import { AggregatorOrderDetailsSelectorsIDs } from './OrderDetails.testIds';

export interface OrderDetailsParams {
  orderId?: string;
  redirectToSendTransaction?: boolean;
}

export const createOrderDetailsNavDetails =
  createNavigationDetails<OrderDetailsParams>(Routes.RAMP.ORDER_DETAILS);

const OrderDetails = () => {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const trackEvent = useAnalytics();
  const params = useParams<OrderDetailsParams>();
  const order = useSelector((state: RootState) =>
    getOrderById(state, params.orderId),
  );
  const [isLoading, setIsLoading] = useState(
    order?.state === FIAT_ORDER_STATES.CREATED,
  );
  const [error, setError] = useState<string | null>(null);
  const theme = useTheme();
  const { colors } = theme;
  const navigation = useNavigation<AppNavigationProp>();
  const dispatch = useDispatch();
  const dispatchThunk = useThunkDispatch();
  const getAggregatorOrderNetworkName = useAggregatorOrderNetworkName();
  const { goToAggregator, goToSell } = useRampNavigation();

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isRefreshingInterval, setIsRefreshingInterval] = useState(false);

  const navigateToSendTransaction = useCallback(() => {
    if (order?.id) {
      navigation.navigate(Routes.RAMP.SEND_TRANSACTION, {
        orderId: order.id,
      });
    }
  }, [navigation, order?.id]);

  useEffect(() => {
    if (
      order?.state === FIAT_ORDER_STATES.CREATED &&
      !order.sellTxHash &&
      params.redirectToSendTransaction
    ) {
      navigateToSendTransaction();
    }
  }, [
    order?.state,
    params.redirectToSendTransaction,
    navigateToSendTransaction,
    order?.sellTxHash,
  ]);

  const hasTrackedDetailsViewRef = useRef(false);

  useEffect(() => {
    if (!order || hasTrackedDetailsViewRef.current) {
      return;
    }
    hasTrackedDetailsViewRef.current = true;

    const { data, state, cryptocurrency, orderType, currency, network } = order;

    const providerName = (data as Order).provider?.name;

    const payload = {
      status: state,
      payment_method_id: (data as Order).paymentMethod?.id,
      order_type: orderType,
    };
    if (order.orderType === OrderOrderTypeEnum.Buy) {
      trackEvent('ONRAMP_PURCHASE_DETAILS_VIEWED', {
        ...payload,
        currency_destination: cryptocurrency,
        currency_destination_symbol: cryptocurrency,
        currency_destination_network: getAggregatorOrderNetworkName(
          data as Order,
        ),
        currency_source: currency,
        provider_onramp: providerName,
        chain_id_destination: network,
      });
    } else {
      trackEvent('OFFRAMP_PURCHASE_DETAILS_VIEWED', {
        ...payload,
        currency_source: cryptocurrency,
        currency_source_symbol: cryptocurrency,
        currency_source_network: getAggregatorOrderNetworkName(data as Order),
        currency_destination: currency,
        provider_offramp: providerName,
        chain_id_source: network,
      });
    }
  }, [order, trackEvent, getAggregatorOrderNetworkName]);

  const dispatchUpdateFiatOrder = useCallback(
    (updatedOrder: FiatOrder) => {
      dispatch(updateFiatOrder(updatedOrder));
    },
    [dispatch],
  );

  const handleOnRefresh = useCallback(
    async ({ fromInterval }: { fromInterval?: boolean } = {}) => {
      if (!order) return;
      try {
        setError(null);
        if (fromInterval) {
          setIsRefreshingInterval(true);
        } else {
          setIsRefreshing(true);
        }
        await processFiatOrder(order, dispatchUpdateFiatOrder, dispatchThunk, {
          forced: true,
        });
      } catch (fetchError) {
        Logger.error(fetchError as Error, {
          message: 'FiatOrders::OrderDetails error while processing order',
          orderId: order.id,
        });
        setError((fetchError as Error).message || 'An error as occurred');
      } finally {
        if (fromInterval) {
          setIsRefreshingInterval(false);
        } else {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [dispatchThunk, dispatchUpdateFiatOrder, order],
  );

  // Preserve prior mount-only semantics: evaluate once on first effect run so
  // a later transition into CREATED cannot trigger a second auto-refresh.
  const hasAttemptedInitialCreatedRefreshRef = useRef(false);

  useEffect(() => {
    if (hasAttemptedInitialCreatedRefreshRef.current) {
      return;
    }
    hasAttemptedInitialCreatedRefreshRef.current = true;
    if (order?.state === FIAT_ORDER_STATES.CREATED) {
      // eslint-disable-next-line no-void -- handleOnRefresh logs its own errors.
      void handleOnRefresh();
    }
  }, [order?.state, handleOnRefresh]);

  const handleMakeAnotherPurchase = useCallback(() => {
    navigation.goBack();
    if (order?.orderType === OrderOrderTypeEnum.Buy) {
      goToAggregator();
    } else {
      goToSell();
    }
  }, [navigation, order?.orderType, goToAggregator, goToSell]);

  useInterval(
    () => {
      // eslint-disable-next-line no-void -- handleOnRefresh logs its own errors.
      void handleOnRefresh({ fromInterval: true });
    },
    {
      delay:
        !isLoading &&
        !isRefreshingInterval &&
        order &&
        order.state === FIAT_ORDER_STATES.CREATED &&
        order.sellTxHash
          ? AppConstants.FIAT_ORDERS.POLLING_FREQUENCY
          : null,
    },
  );

  if (!order) {
    return (
      <ScreenLayout>
        <HeaderStandardGlass
          isGlass={isGlassHeader}
          isFloating={false}
          includesTopInset
          title={strings('fiat_on_ramp_aggregator.order_details.details_main')}
          onBack={() => navigation.goBack()}
        />
      </ScreenLayout>
    );
  }

  if (isLoading) {
    return (
      <ScreenLayout>
        <HeaderStandardGlass
          isGlass={isGlassHeader}
          isFloating={false}
          includesTopInset
          title={strings('fiat_on_ramp_aggregator.order_details.details_main')}
          onBack={() => navigation.goBack()}
        />
        <ScreenLayout.Body>
          <ScreenLayout.Content>
            <ActivityIndicator />
          </ScreenLayout.Content>
        </ScreenLayout.Body>
      </ScreenLayout>
    );
  }

  if (error) {
    return (
      <ScreenLayout>
        <HeaderStandardGlass
          isGlass={isGlassHeader}
          isFloating={false}
          includesTopInset
          title={strings('fiat_on_ramp_aggregator.order_details.details_main')}
          onBack={() => navigation.goBack()}
        />
        <ScreenLayout.Body>
          <ErrorView
            description={error}
            ctaOnPress={handleOnRefresh}
            location="Order Details Screen"
          />
        </ScreenLayout.Body>
      </ScreenLayout>
    );
  }

  return (
    <ScreenLayout>
      <HeaderStandardGlass
        isGlass={isGlassHeader}
        isFloating={false}
        includesTopInset
        title={strings('fiat_on_ramp_aggregator.order_details.details_main')}
        onBack={() => navigation.goBack()}
      />
      <ScrollView
        testID={AggregatorOrderDetailsSelectorsIDs.SCROLL_VIEW}
        refreshControl={
          <RefreshControl
            colors={[colors.primary.default]}
            tintColor={colors.icon.default}
            refreshing={isRefreshing}
            onRefresh={handleOnRefresh}
          />
        }
      >
        <ScreenLayout.Body>
          <ScreenLayout.Content>
            <OrderDetail order={order} />
          </ScreenLayout.Content>
        </ScreenLayout.Body>
        <ScreenLayout.Footer>
          <ScreenLayout.Content>
            {order.orderType === OrderOrderTypeEnum.Sell &&
            !order.sellTxHash &&
            !order.providerRemoved &&
            order.state === FIAT_ORDER_STATES.CREATED ? (
              <Row>
                <Button
                  size={ButtonSize.Lg}
                  onPress={navigateToSendTransaction}
                  label={strings(
                    'fiat_on_ramp_aggregator.order_details.continue_order',
                  )}
                  variant={ButtonVariants.Primary}
                  width={ButtonWidthTypes.Full}
                />
              </Row>
            ) : null}

            {(Boolean(order.providerRemoved) ||
              (order.state !== FIAT_ORDER_STATES.CREATED &&
                order.state !== FIAT_ORDER_STATES.PENDING)) && (
              <Button
                size={ButtonSize.Lg}
                onPress={handleMakeAnotherPurchase}
                label={strings(
                  'fiat_on_ramp_aggregator.order_details.start_new_order',
                )}
                variant={ButtonVariants.Primary}
                width={ButtonWidthTypes.Full}
              />
            )}
          </ScreenLayout.Content>
        </ScreenLayout.Footer>
      </ScrollView>
    </ScreenLayout>
  );
};

export default OrderDetails;
