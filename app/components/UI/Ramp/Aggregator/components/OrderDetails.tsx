import React, { useCallback } from 'react';
import {
  Image,
  Linking,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  Order,
  OrderStatusEnum,
  OrderOrderTypeEnum,
} from '@metamask/money-mvmt-sdk';
import Feather from 'react-native-vector-icons/Feather';
import Box from './Box';
import { toDateFormat } from '../../../../../util/date';
import { useTheme } from '../../../../../util/theme';
import { strings } from '../../../../../../locales/i18n';
import {
  renderFromTokenMinimalUnit,
  toTokenMinimalUnit,
} from '../../../../../util/number/bigint';
import { useFormatters } from '../../../../hooks/useFormatters';
import { FiatOrder, getProviderName } from '../../../../../reducers/fiatOrders';
import { useActivityBlockExplorer } from '../../../../Views/ActivityDetails/hooks/useActivityBlockExplorer';
import {
  getRampOrderTransactionHash,
  toFiatOrderCaipChainId,
} from '../../../../../util/activity-adapters/adapters/ramp-order-helpers';
import Spinner from '../../../AnimatedSpinner';
import useAnalytics from '../../hooks/useAnalytics';
import { analytics } from '../../../../../util/analytics/analytics';
import { AnalyticsEventBuilder } from '../../../../../util/analytics/AnalyticsEventBuilder';
import { trackBlockExplorerLinkClicked } from '../../../../../util/analytics/externalLinkTracking';
import { PROVIDER_LINKS } from '../types';
import Account from './Account';
import { FIAT_ORDER_STATES } from '../../../../../constants/on-ramp';
import { getOrderAmount, isSellFiatOrder } from '../utils';
import ListItem from '../../../../../component-library/components/List/ListItem';
import ListItemColumn, {
  WidthType,
} from '../../../../../component-library/components/List/ListItemColumn';
import Text, {
  TextColor,
  TextVariant,
} from '../../../../../component-library/components/Texts/Text';
import {
  Text as MMDSText,
  TextVariant as MMDSTextVariant,
} from '@metamask/design-system-react-native';
import ListItemColumnEnd from './ListItemColumnEnd';
import { AggregatorOrderDetailsSelectorsIDs } from '../Views/OrderDetails/OrderDetails.testIds';

/* eslint-disable-next-line import-x/no-commonjs, @typescript-eslint/no-var-requires, @typescript-eslint/no-require-imports */
const failedIcon = require('./images/TransactionIcon_Failed.png');

// TODO: Replace "any" with type
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const createStyles = (colors: any) =>
  StyleSheet.create({
    stage: {
      alignItems: 'center',
    },
    seperationBottom: {
      paddingVertical: 4,
      paddingBottom: 16,
    },
    transactionIdFlex: {
      textAlign: 'right',
    },
    line: {
      backgroundColor: colors.border.muted,
      height: 1,
      marginVertical: 12,
    },
    tokenAmount: {
      fontSize: 24,
      lineHeight: 32,
    },
    flexZero: {
      flex: 0,
    },
    row: {
      marginVertical: 4,
    },
    group: {
      marginVertical: 8,
    },
    textCenter: {
      textAlign: 'center',
    },
    textRight: {
      textAlign: 'right',
    },
    underline: {
      textDecorationLine: 'underline',
    },
    listItem: {
      paddingVertical: 0,
    },
  });

interface PropsStage {
  order: FiatOrder;
  isTransacted: boolean;
}

const Row: React.FC<{ children: React.ReactNode }> = (props) => {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  return <View style={styles.row} {...props} />;
};
const Group: React.FC<{ children: React.ReactNode }> = (props) => {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  return <View style={styles.group} {...props} />;
};

const Stage: React.FC<PropsStage> = ({ order, isTransacted }: PropsStage) => {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const orderData = order.data as Order;

  if (
    order.providerRemoved &&
    (order.state === FIAT_ORDER_STATES.CREATED ||
      order.state === FIAT_ORDER_STATES.PENDING)
  ) {
    return (
      <View style={styles.stage}>
        <Feather name="alert-circle" size={32} color={colors.warning.default} />
        <Group>
          <Text
            variant={TextVariant.BodyLGMedium}
            style={styles.textCenter}
            testID={AggregatorOrderDetailsSelectorsIDs.PROVIDER_REMOVED_TITLE}
          >
            {strings('fiat_on_ramp_aggregator.order_details.provider_removed')}
          </Text>
          {order.statusDescription ? (
            <Text
              variant={TextVariant.BodySM}
              color={TextColor.Alternative}
              style={styles.textCenter}
              testID={
                AggregatorOrderDetailsSelectorsIDs.PROVIDER_REMOVED_DESCRIPTION
              }
            >
              {order.statusDescription}
            </Text>
          ) : null}
        </Group>
      </View>
    );
  }

  switch (order.state) {
    case FIAT_ORDER_STATES.COMPLETED: {
      return (
        <View style={styles.stage}>
          <Feather
            name="check-circle"
            size={32}
            color={colors.success.default}
          />
          <Group>
            <Text variant={TextVariant.BodyLGMedium} style={styles.textCenter}>
              {strings('fiat_on_ramp_aggregator.order_details.successful')}
            </Text>
            {orderData.statusDescription ? (
              <Text
                variant={TextVariant.BodySM}
                color={TextColor.Alternative}
                style={styles.textCenter}
              >
                {orderData.statusDescription}
              </Text>
            ) : null}
          </Group>
        </View>
      );
    }
    case FIAT_ORDER_STATES.CANCELLED:
    case FIAT_ORDER_STATES.FAILED: {
      return (
        <View style={styles.stage}>
          <Image source={failedIcon} />
          <Group>
            <Text variant={TextVariant.BodyLGMedium} style={styles.textCenter}>
              {order.state === 'FAILED'
                ? strings('fiat_on_ramp_aggregator.order_details.failed')
                : strings('fiat_on_ramp_aggregator.order_details.cancelled')}
            </Text>

            {orderData.statusDescription ? (
              <Text
                variant={TextVariant.BodySM}
                color={TextColor.Alternative}
                style={styles.textCenter}
              >
                {orderData.statusDescription}
              </Text>
            ) : null}
          </Group>
        </View>
      );
    }
    case FIAT_ORDER_STATES.CREATED:
      return (
        <View style={styles.stage}>
          <Spinner />
          <Group>
            <Text variant={TextVariant.BodyLGMedium} style={styles.textCenter}>
              {strings(
                isTransacted
                  ? 'transaction.submitted'
                  : 'fiat_on_ramp_aggregator.order_details.pending',
              )}
            </Text>
            {isTransacted && Boolean(orderData.timeDescriptionPending) ? (
              <Text
                variant={TextVariant.BodySM}
                style={styles.textCenter}
                color={TextColor.Alternative}
              >
                {orderData.timeDescriptionPending}
              </Text>
            ) : null}
            {!isTransacted && Boolean(orderData.statusDescription) ? (
              <Text
                variant={TextVariant.BodySM}
                style={styles.textCenter}
                color={TextColor.Alternative}
              >
                {orderData.statusDescription}
              </Text>
            ) : null}
          </Group>
        </View>
      );

    case FIAT_ORDER_STATES.PENDING:
    default: {
      return (
        <View style={styles.stage}>
          <Spinner />
          <Group>
            <Text variant={TextVariant.BodyLGMedium} style={styles.textCenter}>
              {order.state === FIAT_ORDER_STATES.PENDING
                ? strings('fiat_on_ramp_aggregator.order_details.processing')
                : strings('transaction.submitted')}
            </Text>

            {orderData.statusDescription ? (
              <Text
                variant={TextVariant.BodySM}
                style={styles.textCenter}
                color={TextColor.Alternative}
              >
                {orderData.statusDescription}
              </Text>
            ) : null}
          </Group>
        </View>
      );
    }
  }
};

interface Props {
  /**
   * Object that represents the current route info like params passed to it
   */
  order: FiatOrder;
}

const OrderDetails: React.FC<Props> = ({ order }: Props) => {
  const {
    data,
    createdAt,
    amount,
    cryptoFee,
    cryptoAmount,
    currency,
    cryptocurrency,
  } = order;
  const { colors } = useTheme();
  const trackEvent = useAnalytics();
  const transactionHash = getRampOrderTransactionHash(
    order,
    isSellFiatOrder(order) ? 'sell' : 'buy',
  );
  const explorerLink = useActivityBlockExplorer(
    toFiatOrderCaipChainId(order) ?? undefined,
    transactionHash,
  );
  const styles = createStyles(colors);
  const date = createdAt && toDateFormat(createdAt);
  const renderAmount = getOrderAmount(order);
  const amountOut = Number(amount) - Number(cryptoFee);

  const exchangeRate =
    (order.data as Order)?.exchangeRate ??
    Number(amountOut) / Number(cryptoAmount);
  const providerName = getProviderName(order.provider, data);
  const { formatCurrency, formatCurrencyWithMinThreshold } = useFormatters();
  // An empty string would become 0 through Number(), so treat it as missing.
  const formatFiat = (value: number | string | undefined) =>
    (currency && value !== '' && formatCurrency(Number(value), currency)) ||
    '...';
  const formatRate = (value: number) =>
    (currency && formatCurrencyWithMinThreshold(value, currency)) || '...';

  const handleExplorerLinkPress = useCallback(
    (url: string) => {
      trackBlockExplorerLinkClicked(
        analytics.trackEvent,
        AnalyticsEventBuilder.createEventBuilder,
        {
          location: 'ramp_order_details',
          text: 'Etherscan Transaction',
          url,
        },
      );
      // eslint-disable-next-line no-void -- URL open stays fire-and-forget.
      void Linking.openURL(url);
      trackEvent('ONRAMP_EXTERNAL_LINK_CLICKED', {
        location: 'Order Details Screen',
        text: 'Etherscan Transaction',
        url_domain: url,
      });
    },
    [trackEvent],
  );

  const handleProviderLinkPress = useCallback(
    (url: string) => {
      // eslint-disable-next-line no-void -- URL open stays fire-and-forget.
      void Linking.openURL(url);
      trackEvent('ONRAMP_EXTERNAL_LINK_CLICKED', {
        location: 'Order Details Screen',
        text: 'Provider Order Tracking',
        url_domain: url,
      });
    },
    [trackEvent],
  );

  const orderData = data as Order;

  const supportLinkUrl = orderData?.provider?.links?.find(
    (link) => link.name === PROVIDER_LINKS.SUPPORT,
  )?.url;
  const orderLink = orderData?.providerOrderLink;

  return (
    <View>
      <Group>
        <Stage order={order} isTransacted={Boolean(order.sellTxHash)} />
        <Group>
          <Text
            variant={TextVariant.BodyLGMedium}
            style={{
              ...styles.tokenAmount,
              ...styles.textCenter,
            }}
          >
            {renderAmount} {cryptocurrency}
          </Text>
          <Text
            variant={TextVariant.BodySM}
            color={TextColor.Alternative}
            style={styles.textCenter}
          >
            {formatFiat(amountOut)}
          </Text>
        </Group>

        {Boolean(orderLink) && (
          <Row>
            <TouchableOpacity
              onPress={() => handleProviderLinkPress(orderLink as string)}
            >
              <Text
                variant={TextVariant.BodySM}
                color={TextColor.Primary}
                style={styles.textCenter}
              >
                {strings(
                  'fiat_on_ramp_aggregator.order_details.view_order_status',
                  { provider: providerName },
                )}
              </Text>
            </TouchableOpacity>
          </Row>
        )}
      </Group>
      <Group>
        <Box thin compact>
          <Row>
            <Account address={order.account} transparent />
          </Row>
          <Row>
            <ListItem style={styles.listItem}>
              <ListItemColumn widthType={WidthType.Fill}>
                <MMDSText variant={MMDSTextVariant.BodySm}>
                  {strings('fiat_on_ramp_aggregator.order_details.id')}
                </MMDSText>
              </ListItemColumn>
              <ListItemColumn widthType={WidthType.Fill}>
                <Text
                  variant={TextVariant.BodySMBold}
                  selectable
                  style={styles.transactionIdFlex}
                >
                  {orderData?.providerOrderId}
                </Text>
              </ListItemColumn>
            </ListItem>
          </Row>
          {Boolean(date) && (
            <Row>
              <ListItem style={styles.listItem}>
                <ListItemColumn widthType={WidthType.Fill}>
                  <Text variant={TextVariant.BodySM}>
                    {strings(
                      'fiat_on_ramp_aggregator.order_details.date_and_time',
                    )}
                  </Text>
                </ListItemColumn>
                <ListItemColumn>
                  <Text variant={TextVariant.BodySMBold}>{date}</Text>
                </ListItemColumn>
              </ListItem>
            </Row>
          )}
          {Boolean(orderData?.paymentMethod?.name) && (
            <ListItem style={styles.listItem}>
              <ListItemColumn widthType={WidthType.Fill}>
                <Text variant={TextVariant.BodySM}>
                  {strings(
                    order.orderType === OrderOrderTypeEnum.Buy
                      ? 'fiat_on_ramp_aggregator.order_details.payment_method'
                      : 'fiat_on_ramp_aggregator.order_details.destination',
                  )}
                </Text>
              </ListItemColumn>
              <ListItemColumn>
                <Text variant={TextVariant.BodySMBold}>
                  {orderData.paymentMethod.name}
                </Text>
              </ListItemColumn>
            </ListItem>
          )}
          {Boolean(order.provider) && (
            <ListItem style={styles.listItem}>
              <ListItemColumnEnd widthType={WidthType.Fill}>
                <Text variant={TextVariant.BodySM}>
                  {providerName}
                  {supportLinkUrl ? (
                    <>
                      {' '}
                      •{' '}
                      <Text
                        variant={TextVariant.BodySM}
                        style={styles.underline}
                        onPress={() =>
                          handleExplorerLinkPress(supportLinkUrl as string)
                        }
                      >
                        {strings(
                          'fiat_on_ramp_aggregator.order_details.contact_support',
                        )}
                      </Text>
                    </>
                  ) : null}
                </Text>
              </ListItemColumnEnd>
            </ListItem>
          )}
          <Row>
            <ListItem style={styles.listItem}>
              <ListItemColumn widthType={WidthType.Fill}>
                <Text variant={TextVariant.BodySM}>
                  {strings(
                    order.orderType === OrderOrderTypeEnum.Buy
                      ? 'fiat_on_ramp_aggregator.order_details.token_amount'
                      : 'fiat_on_ramp_aggregator.order_details.token_quantity_sold',
                  )}
                </Text>
              </ListItemColumn>
              <ListItemColumn>
                {cryptoAmount &&
                orderData?.cryptoCurrency?.decimals !== undefined ? (
                  <Text variant={TextVariant.BodySMBold}>
                    {renderFromTokenMinimalUnit(
                      toTokenMinimalUnit(
                        cryptoAmount,
                        orderData.cryptoCurrency.decimals,
                      ).toString(),
                      orderData.cryptoCurrency.decimals,
                    )}{' '}
                    {cryptocurrency}
                  </Text>
                ) : (
                  <Text variant={TextVariant.BodySMBold}>...</Text>
                )}
              </ListItemColumn>
            </ListItem>
          </Row>
          <Group>
            <Row>
              <ListItem style={styles.listItem}>
                <ListItemColumn widthType={WidthType.Fill}>
                  <Text variant={TextVariant.BodySM}>
                    {strings(
                      'fiat_on_ramp_aggregator.order_details.exchange_rate',
                    )}
                  </Text>
                </ListItemColumn>
                <ListItemColumn style={styles.flexZero}>
                  {order.cryptocurrency && isFinite(exchangeRate) ? (
                    <Text variant={TextVariant.BodySMBold}>
                      1 {order.cryptocurrency} @ {formatRate(exchangeRate)}
                    </Text>
                  ) : (
                    <Text variant={TextVariant.BodySMBold}>...</Text>
                  )}
                </ListItemColumn>
              </ListItem>
            </Row>
            <Row>
              <ListItem style={styles.listItem}>
                <ListItemColumn widthType={WidthType.Fill}>
                  <Text variant={TextVariant.BodySM}>
                    {currency}{' '}
                    {strings(
                      order.orderType === OrderOrderTypeEnum.Buy
                        ? 'fiat_on_ramp_aggregator.order_details.amount'
                        : 'fiat_on_ramp_aggregator.order_details.value',
                    )}
                  </Text>
                </ListItemColumn>
                <ListItemColumn>
                  {amountOut ? (
                    <Text variant={TextVariant.BodySMBold}>
                      {formatFiat(
                        order.orderType === OrderOrderTypeEnum.Buy
                          ? amountOut
                          : amount,
                      )}
                    </Text>
                  ) : (
                    <Text variant={TextVariant.BodySMBold}>...</Text>
                  )}
                </ListItemColumn>
              </ListItem>
            </Row>
          </Group>
          <Row>
            <ListItem style={styles.listItem}>
              <ListItemColumn widthType={WidthType.Fill}>
                <Text variant={TextVariant.BodySM}>
                  {strings('fiat_on_ramp_aggregator.order_details.total_fees')}
                </Text>
              </ListItemColumn>
              <ListItemColumn>
                {/* No truthy check: a 0 fee is real, and formatFiat shows "..." when the fee is missing. */}
                <Text variant={TextVariant.BodySMBold}>
                  {formatFiat(
                    order.orderType === OrderOrderTypeEnum.Buy
                      ? cryptoFee
                      : orderData?.totalFeesFiat,
                  )}
                </Text>
              </ListItemColumn>
            </ListItem>
          </Row>

          <View style={styles.line} />
          <Row>
            <ListItem style={styles.listItem}>
              <ListItemColumn widthType={WidthType.Fill}>
                <Text variant={TextVariant.BodySM}>
                  {strings(
                    order.orderType === OrderOrderTypeEnum.Buy
                      ? 'fiat_on_ramp_aggregator.order_details.purchase_amount'
                      : 'fiat_on_ramp_aggregator.order_details.amount_received_total',
                  )}
                </Text>
              </ListItemColumn>
              <ListItemColumn>
                {amount ? (
                  <Text variant={TextVariant.BodySMBold}>
                    {formatFiat(
                      order.orderType === OrderOrderTypeEnum.Buy
                        ? amount
                        : amountOut,
                    )}
                  </Text>
                ) : (
                  <Text variant={TextVariant.BodySMBold}>...</Text>
                )}
              </ListItemColumn>
            </ListItem>
          </Row>
          {Boolean(
            order.state === OrderStatusEnum.Completed &&
              transactionHash &&
              explorerLink,
          ) && (
            <Group>
              <TouchableOpacity
                onPress={() =>
                  explorerLink && handleExplorerLinkPress(explorerLink.url)
                }
              >
                <Text
                  variant={TextVariant.BodySM}
                  color={TextColor.Primary}
                  style={styles.textCenter}
                >
                  {strings('fiat_on_ramp_aggregator.order_details.etherscan')}{' '}
                  {explorerLink?.title ||
                    strings(
                      'fiat_on_ramp_aggregator.order_details.a_block_explorer',
                    )}
                </Text>
              </TouchableOpacity>
            </Group>
          )}
        </Box>
      </Group>
    </View>
  );
};

export default OrderDetails;
