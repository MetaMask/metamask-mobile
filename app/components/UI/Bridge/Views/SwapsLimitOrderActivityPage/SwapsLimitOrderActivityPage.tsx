import React, { useCallback } from 'react';
import { ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  parseCaipAccountId,
  parseCaipAssetType,
  type CaipAccountId,
  type CaipChainId,
  type Hex,
} from '@metamask/utils';
import {
  Box,
  FontWeight,
  SectionDivider,
  Text,
  TextVariant,
} from '@metamask/design-system-react-native';
import { useTailwind } from '@metamask/design-system-twrnc-preset';
import { strings } from '../../../../../../locales/i18n';
import Engine from '../../../../../core/Engine';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import {
  resetBridgeTokenInputs,
  setDestToken,
  setIsDestTokenManuallySet,
  setLimitOrderCostTolerance,
  setLimitOrderExpirationMinutes,
  setSourceAmount,
  setSourceToken,
} from '../../../../../core/redux/slices/bridge';
import { selectBridgeLimitOrderFeatureFlags } from '../../../../../selectors/bridge/featureFlags';
import { selectEvmNetworkConfigurationsByChainId } from '../../../../../selectors/networkController';
import type { TokenAmount } from '../../../../../util/activity-adapters';
import { formatTimestampToDateTime } from '../../../../../util/date';
import { useParams } from '../../../../../util/navigation/navUtils';
import { useFormatters } from '../../../../hooks/useFormatters';
/* eslint-disable import-x/no-restricted-paths -- reuse the shared Activity Details presentation */
import {
  ActivityDetailRow,
  ActivityDetailSection,
  ActivityDetailsAccountValue,
  ActivityDetailsBlockExplorerButton,
  ActivityDetailsDoItAgainButton,
  ActivityDetailsDualAmountHeader,
  ActivityDetailsFeeValue,
  ActivityDetailsNetworkValue,
  ActivityDetailsTemplateFrame,
  ActivityDetailsTransactionId,
} from '../../../../Views/ActivityDetails/components';
import { useActivityNetworkName } from '../../../../Views/ActivityDetails/hooks/useActivityNetworkName';
/* eslint-enable import-x/no-restricted-paths */
import type { CreatedLimitOrderTransaction } from '../../api/limitOrders/create/schema';
import { LimitOrderState } from '../../api/limitOrders/getLimitOrders/types';
import { TokenAmountValue } from '../../components/LimitOrderConfirmationModal/TokenAmountValue';
import { getUsdTriggerPrice } from '../../components/OpenLimitOrderDetailsModal/utils';
import { useLimitOrder } from '../../hooks/useLimitOrder';
import {
  useTokenFiatRate,
  useTokenUsdRate,
} from '../../hooks/useTokenFiatRate';
import { isCryptoDisplayCurrency } from '../../../../../util/isCryptoDisplayCurrency';
import { getUsdToFiatConversionRate } from '../../../Money/utils/moneyActivityFiat';
import {
  selectCurrencyRates,
  selectCurrentCurrency,
} from '../../../../../selectors/currencyRateController';
import {
  LIMIT_ORDER_DIRECTION,
  SWAPS_LIMIT_ORDER_DEFAULT_EXPIRATION_MINUTES,
} from '../../constants/limitOrders';
import type { BridgeToken } from '../../types';
import { formatLimitOrderAmount } from '../../utils/limitOrders/formatLimitOrderAmount';
import { getLimitOrderDuplicateParams } from '../../utils/limitOrders/getLimitOrderDuplicateParams';
import { getLimitOrderTokens } from '../../utils/limitOrders/getLimitOrderTokens';
import { SwapsLimitOrderActivityPageSelectorsIDs } from './SwapsLimitOrderActivityPage.testIds';
import type { SwapsLimitOrderActivityPageRouteParams } from './SwapsLimitOrderActivityPage.types';
import {
  getLimitOrderActivityNetworkFee,
  getLimitOrderActivityStatus,
  getLimitOrderActivityTitle,
  getLimitOrderActivityTransaction,
  getLimitOrderActivityFiatValue,
} from './SwapsLimitOrderActivityPage.utils';
import { useDispatch, useSelector } from 'react-redux';
import HeaderStandardGlass from '../../../../../component-library/components-temp/HeaderStandardGlass';
import { selectGlassHeadersEnabled } from '../../../../../selectors/featureFlagController/glassHeaders';

function LimitOrderFeesAndTotal({
  chainId,
  transaction,
  sourceToken,
}: {
  chainId: CaipChainId;
  transaction: CreatedLimitOrderTransaction;
  sourceToken: BridgeToken;
}) {
  const { formatCurrencyWithMinThreshold } = useFormatters();
  const currentCurrency = useSelector(selectCurrentCurrency) || 'USD';
  // A crypto display currency would round to `<BTC 0.01`, so it keeps USD.
  const isCryptoCurrency = isCryptoDisplayCurrency(currentCurrency);
  const displayCurrency = isCryptoCurrency ? 'usd' : currentCurrency;
  const currencyRates = useSelector(selectCurrencyRates);
  const sourceTokenFiatRate = useTokenFiatRate(sourceToken);
  const sourceTokenUsdRate = useTokenUsdRate(sourceToken);
  const networkFee = getLimitOrderActivityNetworkFee(transaction);
  const totalFiat = getLimitOrderActivityFiatValue(
    transaction.src.amount,
    transaction.src.asset.decimals,
    isCryptoCurrency ? sourceTokenUsdRate : sourceTokenFiatRate,
  );
  const total =
    totalFiat === undefined
      ? undefined
      : formatCurrencyWithMinThreshold(totalFiat, displayCurrency);
  // The API only reports the fee in USD. Convert it, or keep USD without a rate.
  const usdToFiatRate =
    displayCurrency.toLowerCase() === 'usd'
      ? 1
      : getUsdToFiatConversionRate(currencyRates);
  const feeCurrency = usdToFiatRate === undefined ? 'usd' : displayCurrency;

  if (!networkFee && !total) {
    return null;
  }

  return (
    <>
      <SectionDivider marginVertical={0} />
      <ActivityDetailSection
        testID={SwapsLimitOrderActivityPageSelectorsIDs.FEES_AND_TOTAL}
      >
        {networkFee ? (
          <ActivityDetailRow
            label={strings('activity_details.network_fee')}
            value={
              <ActivityDetailsFeeValue
                fee={{
                  type: 'base',
                  amount: networkFee.amount,
                  decimals: networkFee.asset.decimals,
                  symbol: networkFee.asset.symbol,
                  assetId: networkFee.asset.assetId,
                }}
                value={
                  formatCurrencyWithMinThreshold(
                    Number(networkFee.usd) * (usdToFiatRate ?? 1),
                    feeCurrency,
                  ) ||
                  formatLimitOrderAmount(
                    networkFee.amount,
                    networkFee.asset.decimals,
                  )
                }
                chainId={chainId}
              />
            }
            testID={SwapsLimitOrderActivityPageSelectorsIDs.NETWORK_FEE_ROW}
          />
        ) : null}
        <ActivityDetailRow
          label={strings('activity_details.total_amount')}
          value={total}
          testID={SwapsLimitOrderActivityPageSelectorsIDs.TOTAL_ROW}
        />
      </ActivityDetailSection>
    </>
  );
}

function SwapsLimitOrderActivityPage() {
  const isGlassHeader = useSelector(selectGlassHeadersEnabled) === true;
  const tw = useTailwind();
  const navigation = useNavigation<AppNavigationProp>();
  const { order } = useParams<SwapsLimitOrderActivityPageRouteParams>();
  const { sourceToken, destinationToken } = getLimitOrderTokens(order);
  const chainId = parseCaipAssetType(order.src.asset.assetId).chainId;
  const networkName = useActivityNetworkName(chainId);
  const { triggerPrice, triggerToken, triggerDirection } = getUsdTriggerPrice(
    order,
    sourceToken,
    destinationToken,
  );
  // The orders list carries neither the transaction nor the amounts a fill
  // actually moved, so the order is fetched on its own for them.
  const { data: orderDetails } = useLimitOrder({
    orderId: order.id,
    accountAddress: order.account,
  });
  const transaction = getLimitOrderActivityTransaction(
    orderDetails?.transactions,
  );
  const txHash = transaction?.txHash;
  const isFilled = order.state === LimitOrderState.Filled;
  const status = getLimitOrderActivityStatus(order);

  // Only a filled order moved any funds. Until the fill is fetched, the order's
  // own amounts stand in, the destination one being the guaranteed minimum.
  const sentToken: TokenAmount = {
    amount: isFilled ? (transaction?.src.amount ?? order.src.amount) : '0',
    decimals: sourceToken.decimals,
    symbol: sourceToken.symbol,
    assetId: order.src.asset.assetId,
    direction: 'out',
  };
  const receivedToken: TokenAmount | undefined = isFilled
    ? {
        amount: transaction?.dest.amount ?? order.dest.amount,
        decimals: destinationToken.decimals,
        symbol: destinationToken.symbol,
        assetId: order.dest.asset.assetId,
        direction: 'in',
      }
    : undefined;

  const handleBack = useCallback(() => {
    navigation.goBack();
  }, [navigation]);

  const dispatch = useDispatch();
  const limitOrderFeatureFlags = useSelector(
    selectBridgeLimitOrderFeatureFlags,
  );
  const evmNetworkConfigurations = useSelector(
    selectEvmNetworkConfigurationsByChainId,
  );

  // The Limit tab stays mounted under this page and only reconciles its
  // inputs when it's first shown, so the order's pair is checked here and an
  // unsupported one leaves the tab as it was.
  const handleDuplicateOrder = useCallback(() => {
    const duplicateParams = getLimitOrderDuplicateParams({
      order,
      enabledChainIds: limitOrderFeatureFlags?.enabledChainIds ?? [],
    });
    const isNetworkAdded = Boolean(
      duplicateParams &&
        evmNetworkConfigurations[duplicateParams.sourceToken.chainId as Hex],
    );

    if (duplicateParams && isNetworkAdded) {
      Engine.context.BridgeController?.resetState?.();
      dispatch(resetBridgeTokenInputs());
      dispatch(setSourceToken(duplicateParams.sourceToken));
      dispatch(setDestToken(duplicateParams.destToken));
      dispatch(setIsDestTokenManuallySet(true));
      dispatch(setSourceAmount(duplicateParams.sourceAmount));
      dispatch(
        setLimitOrderExpirationMinutes(
          duplicateParams.expirationMinutes ??
            SWAPS_LIMIT_ORDER_DEFAULT_EXPIRATION_MINUTES,
        ),
      );
      dispatch(setLimitOrderCostTolerance(duplicateParams.costTolerance));
    }

    navigation.goBack();
  }, [
    dispatch,
    evmNetworkConfigurations,
    limitOrderFeatureFlags?.enabledChainIds,
    navigation,
    order,
  ]);

  return (
    <SafeAreaView
      edges={{ bottom: 'additive' }}
      style={tw.style('flex-1 bg-default')}
      testID={SwapsLimitOrderActivityPageSelectorsIDs.SCREEN}
    >
      <Box className="flex-1 bg-default">
        <HeaderStandardGlass
          isGlass={isGlassHeader}
          isFloating={false}
          includesTopInset
          title={getLimitOrderActivityTitle(
            order.state,
            sourceToken.symbol,
            destinationToken.symbol,
          )}
          onBack={handleBack}
          backButtonProps={{
            testID: SwapsLimitOrderActivityPageSelectorsIDs.BACK_BUTTON,
          }}
        />
        <ScrollView
          style={tw.style('flex-1')}
          contentContainerStyle={tw.style('grow p-4')}
          showsVerticalScrollIndicator={false}
        >
          <ActivityDetailsTemplateFrame
            heroDividerMarginVertical={2}
            heroDividerTestID={
              SwapsLimitOrderActivityPageSelectorsIDs.AMOUNT_DIVIDER
            }
            hero={
              <ActivityDetailsDualAmountHeader
                sentToken={sentToken}
                receivedToken={receivedToken}
                // An order that never filled sent nothing, which reads as
                // `0 ETH` rather than an outgoing `-0 ETH`.
                signZeroAmounts={false}
                useSubscriptNotation
              />
            }
            metadata={
              <>
                <ActivityDetailSection>
                  <ActivityDetailRow
                    label={strings('bridge.limit.status')}
                    value={
                      <Text
                        variant={TextVariant.BodyMd}
                        fontWeight={FontWeight.Medium}
                        color={status.color}
                      >
                        {status.label}
                      </Text>
                    }
                    testID={SwapsLimitOrderActivityPageSelectorsIDs.STATUS_ROW}
                  />
                  <ActivityDetailRow
                    label={strings('bridge.limit.date_created')}
                    value={formatTimestampToDateTime(
                      Date.parse(order.timingData.createdAt),
                    )}
                    testID={
                      SwapsLimitOrderActivityPageSelectorsIDs.DATE_CREATED_ROW
                    }
                  />
                  <ActivityDetailRow
                    label={strings('activity_details.account')}
                    value={
                      <ActivityDetailsAccountValue
                        address={
                          parseCaipAccountId(order.account as CaipAccountId)
                            .address
                        }
                        chainId={chainId}
                      />
                    }
                    testID={SwapsLimitOrderActivityPageSelectorsIDs.ACCOUNT_ROW}
                  />
                  <ActivityDetailRow
                    label={strings('bridge.limit.order_type')}
                    value={strings('bridge.limit.order_type_limit')}
                    testID={
                      SwapsLimitOrderActivityPageSelectorsIDs.ORDER_TYPE_ROW
                    }
                  />
                  <ActivityDetailRow
                    label={strings('bridge.limit.trigger_condition')}
                    value={
                      <TokenAmountValue
                        amount={triggerPrice}
                        prefix={
                          triggerDirection &&
                          strings(
                            LIMIT_ORDER_DIRECTION[triggerDirection].signKey,
                          )
                        }
                        token={triggerToken}
                        fontWeight={FontWeight.Medium}
                      />
                    }
                    testID={
                      SwapsLimitOrderActivityPageSelectorsIDs.TRIGGER_CONDITION_ROW
                    }
                  />
                  <ActivityDetailRow
                    label={strings('activity_details.network')}
                    value={
                      <ActivityDetailsNetworkValue
                        chainId={chainId}
                        name={networkName}
                      />
                    }
                    testID={SwapsLimitOrderActivityPageSelectorsIDs.NETWORK_ROW}
                  />
                  <ActivityDetailRow
                    label={strings('activity_details.transaction_id')}
                    value={
                      txHash ? (
                        <ActivityDetailsTransactionId hash={txHash} />
                      ) : undefined
                    }
                    testID={
                      SwapsLimitOrderActivityPageSelectorsIDs.TRANSACTION_ID_ROW
                    }
                  />
                </ActivityDetailSection>
                {isFilled && transaction ? (
                  <LimitOrderFeesAndTotal
                    chainId={chainId}
                    transaction={transaction}
                    sourceToken={sourceToken}
                  />
                ) : null}
              </>
            }
            footer={
              isFilled ? (
                <ActivityDetailsBlockExplorerButton
                  chainId={chainId}
                  hash={txHash}
                />
              ) : (
                <ActivityDetailsDoItAgainButton
                  label={strings('bridge.limit.duplicate_order')}
                  onPress={handleDuplicateOrder}
                />
              )
            }
          />
        </ScrollView>
      </Box>
    </SafeAreaView>
  );
}

export default SwapsLimitOrderActivityPage;
