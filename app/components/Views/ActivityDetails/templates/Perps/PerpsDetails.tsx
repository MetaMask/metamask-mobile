import React, { useCallback, useMemo } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import BigNumber from 'bignumber.js';
import {
  FontWeight,
  SectionDivider,
  Text,
  TextColor,
  TextVariant,
} from '@metamask/design-system-react-native';
import {
  hasTransactionType,
  type MetamaskPayMetadata,
} from '@metamask/transaction-controller';
import {
  ARBITRUM_MAINNET_CAIP_CHAIN_ID as arbitrumMainnetCaipChainId,
  ARBITRUM_TESTNET_CAIP_CHAIN_ID as arbitrumTestnetCaipChainId,
  PERPS_CONSTANTS,
  PERPS_EVENT_VALUE,
  getPerpsDisplaySymbol,
  type PerpsMarketData,
  type PerpsProviderType,
} from '@metamask/perps-controller';
import { isStrictHexString } from '@metamask/utils';
import { strings } from '../../../../../../locales/i18n';
import { formatFundingPayment } from '../../../../UI/Perps/utils/formatUtils';
import Routes from '../../../../../constants/navigation/Routes';
import { useNavigateToPerpsHome } from '../../../../UI/Perps/utils/perpsModeSwitch';
import type { ActivityListItem } from '../../../../../util/activity-adapters';
import {
  ActivityDetailRow,
  ActivityDetailSection,
  ActivityDetailsDoItAgainButton,
  ActivityDetailsPayFeesAndTotal,
  ActivityDetailsStatus,
  ActivityDetailsTemplateFrame,
  useActivityPayFiat,
  useFormatActivityTokenAmount,
} from '../../components';
import { ActivityDetailsSelectorsIDs } from '../../ActivityDetails.testIds';
import { ActivityDetailsPerpsExplorerButton } from './ActivityDetailsPerpsExplorerButton';
import { ActivityDetailsPerpsHero } from './ActivityDetailsPerpsHero';
import {
  ActivityDetailsPerpsMetadata,
  ActivityDetailsPerpsVenueRow,
} from './ActivityDetailsPerpsMetadata';
import { ActivityDetailsPerpsStepTimeline } from './ActivityDetailsPerpsStepTimeline';
import {
  formatPerpsFiat,
  formatPerpsOrderFee,
  formatPerpsTransactionDate,
  getPerpsDepositRoute,
  getPerpsFundsCtaLabel,
  getPerpsPositionSize,
  getPerpsPriceValue,
  shouldShowPerpsPnl,
  type PerpsActivityListItem,
  type PerpsDepositWithdrawalStatus,
  type PerpsTransaction,
} from './ActivityDetailsPerps.utils';
import { useActivityNetworkName } from '../../hooks/useActivityNetworkName';
import { useLocalTransactionMeta } from '../../hooks/useLocalTransactionMeta';
import { usePerpsDetailsItem } from './usePerpsDetailsItem';
import { DefaultDetails } from '../DefaultDetails';
// eslint-disable-next-line import-x/no-restricted-paths -- TODO(ADR-0020): route-isolation backlog
import { usePerpsRecordedOrderFees } from '../../../../UI/Perps/hooks';
import {
  getOrderPriceRowVisibility,
  getValidPerpsPrice,
  resolvePerpsTransactionOrderType,
} from '../../../../UI/Perps/utils/orderUtils';
import { resolvePerpsOrderStatusLabel } from '../../../../UI/ActivityListItemRow/titleLabels';
import { PERPS_LIGHTER_DEPOSIT_TYPES } from '../../../../../util/transactions/perps';

/**
 * The local row's activity status in the terms the step timeline speaks. A
 * cancelled deposit reads as failed — the timeline has no cancelled state, and
 * neither outcome credited the account.
 */
function toPerpsFundsStatus(
  status: ActivityListItem['status'],
): PerpsDepositWithdrawalStatus {
  if (status === 'success') {
    return 'completed';
  }
  if (status === 'failed' || status === 'cancelled') {
    return 'failed';
  }
  return 'pending';
}

function useTradeAgain(
  asset: string | undefined,
  providerId?: PerpsProviderType,
) {
  const navigation = useNavigation<AppNavigationProp>();
  const market = useMemo<Partial<PerpsMarketData> | undefined>(
    () =>
      asset
        ? { symbol: asset, name: asset, ...(providerId && { providerId }) }
        : undefined,
    [asset, providerId],
  );

  return useCallback(() => {
    if (!market) {
      return;
    }

    navigation.navigate(Routes.PERPS.ROOT, {
      screen: Routes.PERPS.MARKET_DETAILS,
      params: {
        market: market as PerpsMarketData,
        source: PERPS_EVENT_VALUE.SOURCE.TRADE_DETAILS,
      },
    });
  }, [market, navigation]);
}

function StatusAndDateRows({
  item,
  statusLabel,
}: {
  item: PerpsActivityListItem;
  statusLabel?: string;
}) {
  return (
    <>
      <ActivityDetailRow
        label={strings('activity_details.status')}
        value={
          <ActivityDetailsStatus status={item.status} label={statusLabel} />
        }
        testID={ActivityDetailsSelectorsIDs.STATUS_ROW}
      />
      <ActivityDetailRow
        label={strings('activity_details.date')}
        value={formatPerpsTransactionDate(item.timestamp)}
        testID={ActivityDetailsSelectorsIDs.DATE_ROW}
      />
    </>
  );
}

function getPerpsPriceLabel(fill: PerpsTransaction['fill']) {
  return fill?.action === 'Closed' || fill?.action === 'Flipped'
    ? strings('perps.transactions.position.close_price')
    : strings('perps.transactions.position.entry_price');
}

function TradeDetails({
  item,
  transaction,
}: {
  item: PerpsActivityListItem;
  transaction: PerpsTransaction;
}) {
  const fill = transaction.fill;
  const handleTradeAgain = useTradeAgain(
    transaction.asset,
    transaction.providerId,
  );

  return (
    <ActivityDetailsTemplateFrame
      hero={
        <ActivityDetailsPerpsHero
          amount={transaction.subtitle}
          isPositive
          symbol={transaction.asset}
        />
      }
      metadata={
        <ActivityDetailSection>
          <StatusAndDateRows item={item} />
          <ActivityDetailsPerpsVenueRow providerId={transaction.providerId} />
          <ActivityDetailRow
            label={strings('perps.transactions.position.size')}
            value={getPerpsPositionSize(fill)}
            testID={ActivityDetailsSelectorsIDs.SIZE_ROW}
          />
          <ActivityDetailRow
            label={getPerpsPriceLabel(fill)}
            value={getPerpsPriceValue(fill?.entryPrice)}
            testID={ActivityDetailsSelectorsIDs.PRICE_ROW}
          />
        </ActivityDetailSection>
      }
      details={
        <ActivityDetailSection>
          <ActivityDetailRow
            label={strings('perps.transactions.position.fees')}
            value={fill?.fee ? formatPerpsFiat(fill.fee) : undefined}
            testID={ActivityDetailsSelectorsIDs.FEES_ROW}
          />
          {shouldShowPerpsPnl(fill) ? (
            <ActivityDetailRow
              label={strings('perps.transactions.position.pnl')}
              value={
                <Text
                  variant={TextVariant.BodyMd}
                  fontWeight={FontWeight.Medium}
                  color={
                    fill?.amountNumber === undefined
                      ? TextColor.TextDefault
                      : BigNumber(fill.amountNumber).isGreaterThanOrEqualTo(0)
                        ? TextColor.SuccessDefault
                        : TextColor.ErrorDefault
                  }
                >
                  {fill?.amountNumber === undefined
                    ? strings('perps.transactions.unknown_pnl')
                    : fill.amount}
                </Text>
              }
              testID={ActivityDetailsSelectorsIDs.PNL_ROW}
            />
          ) : null}
        </ActivityDetailSection>
      }
      footer={
        <>
          <ActivityDetailsPerpsExplorerButton
            providerId={transaction.providerId}
          />
          <ActivityDetailsDoItAgainButton
            label={strings('perps.transactions.trade_again')}
            onPress={handleTradeAgain}
          />
        </>
      }
    />
  );
}

function OrderDetails({
  item,
  transaction,
}: {
  item: PerpsActivityListItem;
  transaction: PerpsTransaction;
}) {
  const order = transaction.order;
  const handleTryAgain = useTradeAgain(
    transaction.asset,
    transaction.providerId,
  );
  const shouldShowTryAgain =
    item.status === 'cancelled' || item.status === 'failed';
  const {
    totalFee,
    isLoading: isFeeLoading,
    hasError: hasFeeError,
  } = usePerpsRecordedOrderFees(
    order?.orderId,
    transaction.asset,
    transaction.timestamp,
  );
  const totalFeeValue =
    isFeeLoading || hasFeeError || totalFee === undefined
      ? PERPS_CONSTANTS.FallbackDataDisplay
      : formatPerpsOrderFee(totalFee);
  const orderType = order ? resolvePerpsTransactionOrderType(order) : undefined;
  const { showTriggerPrice, showLimitPrice } =
    getOrderPriceRowVisibility(orderType);
  const priceRows: React.ReactElement[] = [];

  const validTriggerPrice = getValidPerpsPrice(order?.triggerPrice);
  if (order && showTriggerPrice && validTriggerPrice !== null) {
    priceRows.push(
      <ActivityDetailRow
        key="trigger-price"
        label={strings('perps.order.trigger_price')}
        value={getPerpsPriceValue(order.triggerPrice)}
        testID={ActivityDetailsSelectorsIDs.TRIGGER_PRICE_ROW}
      />,
    );
  }

  const validLimitPrice = getValidPerpsPrice(order?.limitPrice);
  if (order && showLimitPrice && validLimitPrice !== null) {
    priceRows.push(
      <ActivityDetailRow
        key="limit-price"
        label={strings('perps.transactions.order.limit_price')}
        value={getPerpsPriceValue(order.limitPrice)}
        testID={ActivityDetailsSelectorsIDs.LIMIT_PRICE_ROW}
      />,
    );
  }

  return (
    <ActivityDetailsTemplateFrame
      hero={
        <ActivityDetailsPerpsHero
          amount={transaction.subtitle}
          isPositive
          symbol={transaction.asset}
        />
      }
      metadata={
        <ActivityDetailSection>
          <StatusAndDateRows
            item={item}
            statusLabel={resolvePerpsOrderStatusLabel(item.status)}
          />
          <ActivityDetailsPerpsVenueRow providerId={transaction.providerId} />
          <ActivityDetailRow
            label={strings('perps.transactions.order.size')}
            value={order?.size ? getPerpsPriceValue(order.size) : undefined}
            testID={ActivityDetailsSelectorsIDs.SIZE_ROW}
          />
          {priceRows}
          <ActivityDetailRow
            label={strings('perps.transactions.order.filled')}
            value={order?.filled}
            testID={ActivityDetailsSelectorsIDs.FILLED_ROW}
          />
        </ActivityDetailSection>
      }
      details={
        <ActivityDetailSection>
          <ActivityDetailRow
            label={strings('perps.transactions.order.total_fee')}
            value={totalFeeValue}
            testID={ActivityDetailsSelectorsIDs.TOTAL_FEE_ROW}
          />
        </ActivityDetailSection>
      }
      footer={
        <>
          <ActivityDetailsPerpsExplorerButton
            providerId={transaction.providerId}
          />
          {shouldShowTryAgain ? (
            <ActivityDetailsDoItAgainButton
              label={strings('perps.transactions.try_again')}
              onPress={handleTryAgain}
            />
          ) : null}
        </>
      }
    />
  );
}

function FundingDetails({
  item,
  transaction,
}: {
  item: PerpsActivityListItem;
  transaction: PerpsTransaction;
}) {
  const funding = transaction.fundingAmount;
  const isPositive = Boolean(funding?.isPositive);
  const headerAmount =
    transaction.subtitle || getPerpsDisplaySymbol(transaction.asset);

  return (
    <ActivityDetailsTemplateFrame
      hero={
        <ActivityDetailsPerpsHero
          amount={headerAmount}
          isPositive
          symbol={transaction.asset}
        />
      }
      metadata={
        <ActivityDetailSection>
          <StatusAndDateRows item={item} />
          <ActivityDetailsPerpsVenueRow providerId={transaction.providerId} />
          <ActivityDetailRow
            label={strings('perps.transactions.funding.rate')}
            value={funding?.rate}
            testID={ActivityDetailsSelectorsIDs.RATE_ROW}
          />
          <ActivityDetailRow
            label={strings('perps.transactions.funding.funding_fee')}
            value={
              funding ? (
                <Text
                  variant={TextVariant.BodyMd}
                  fontWeight={FontWeight.Medium}
                  color={
                    isPositive
                      ? TextColor.SuccessDefault
                      : TextColor.TextDefault
                  }
                >
                  {formatFundingPayment(funding.feeNumber)}
                </Text>
              ) : undefined
            }
            testID={ActivityDetailsSelectorsIDs.FUNDING_FEE_ROW}
          />
        </ActivityDetailSection>
      }
      footer={
        <ActivityDetailsPerpsExplorerButton
          providerId={transaction.providerId}
        />
      }
    />
  );
}

/**
 * The MetaMask Pay fee block above the step timeline, with the divider only
 * when both are present. Perps labels the network fee "Transaction fee".
 */
function PerpsFundsDetailsBody({
  pay,
  timeline,
}: {
  pay: MetamaskPayMetadata | undefined;
  timeline: React.ReactNode;
}) {
  if (!pay) {
    return <>{timeline}</>;
  }

  return (
    <>
      <ActivityDetailsPayFeesAndTotal
        pay={pay}
        networkFeeLabel={strings('activity_details.transaction_fee')}
      />
      <SectionDivider marginVertical={0} />
      {timeline}
    </>
  );
}

function usePerpsDepositTimelineConfig(item: PerpsActivityListItem) {
  const localTx = useLocalTransactionMeta(item.hash);
  const networkName = useActivityNetworkName(item.chainId);
  const isLighterDeposit =
    localTx !== undefined &&
    (hasTransactionType(localTx, PERPS_LIGHTER_DEPOSIT_TYPES) ||
      (localTx.originalType !== undefined &&
        PERPS_LIGHTER_DEPOSIT_TYPES.includes(localTx.originalType)));
  const isLighterOrNonArbitrum =
    isLighterDeposit ||
    (item.chainId !== arbitrumMainnetCaipChainId &&
      item.chainId !== arbitrumTestnetCaipChainId);

  if (!isLighterOrNonArbitrum) {
    return {};
  }

  const destinationNetwork =
    networkName !== item.chainId ? networkName : undefined;

  return {
    depositRoute: getPerpsDepositRoute(item.chainId, localTx),
    destinationNetwork,
  };
}

function FundsDetails({
  item,
  transaction,
}: {
  item: PerpsActivityListItem;
  transaction: PerpsTransaction;
}) {
  const depositWithdrawal = transaction.depositWithdrawal;
  const openPerpsHome = useNavigateToPerpsHome();
  const ledgerHash = depositWithdrawal?.txHash;
  // Tagged ledger rows use the venue-scoped ID for navigation. Use the
  // underlying hash only to look up local wallet metadata.
  const walletItem = ledgerHash ? { ...item, hash: ledgerHash } : item;
  const localTx = useLocalTransactionMeta(ledgerHash);
  const pay = useActivityPayFiat(walletItem);
  const { depositRoute, destinationNetwork } =
    usePerpsDepositTimelineConfig(walletItem);
  const stepExplorerTarget =
    transaction.id.startsWith('wallet-') && ledgerHash
      ? { chainId: item.chainId, hash: ledgerHash }
      : undefined;
  // A venue ledger hash can be an internal reference. Use a direct link only
  // when the wallet confirms the hash and supplies the chain.
  const walletHash = localTx?.hash;
  const transactionTarget =
    localTx?.chainId &&
    walletHash?.length === 66 &&
    isStrictHexString(walletHash)
      ? { chainId: localTx.chainId, hash: walletHash }
      : undefined;

  if (!depositWithdrawal) {
    return null;
  }

  const isDeposit = transaction.type === 'deposit';

  return (
    <ActivityDetailsTemplateFrame
      hero={
        <ActivityDetailsPerpsHero
          amount={depositWithdrawal.amount}
          isPositive={depositWithdrawal.isPositive}
          symbol={depositWithdrawal.asset}
        />
      }
      metadata={
        <ActivityDetailsPerpsMetadata
          item={item}
          isDeposit={isDeposit}
          providerId={transaction.providerId}
        />
      }
      details={
        <PerpsFundsDetailsBody
          pay={isDeposit ? pay : undefined}
          timeline={
            <ActivityDetailsPerpsStepTimeline
              depositRoute={isDeposit ? depositRoute : undefined}
              destinationNetwork={isDeposit ? destinationNetwork : undefined}
              explorerTarget={stepExplorerTarget}
              status={depositWithdrawal.status}
              timestamp={item.timestamp}
              type={depositWithdrawal.type}
            />
          }
        />
      }
      footer={
        <>
          {transaction.providerId ? (
            <ActivityDetailsPerpsExplorerButton
              providerId={transaction.providerId}
              transactionTarget={transactionTarget}
            />
          ) : null}
          <ActivityDetailsDoItAgainButton
            label={getPerpsFundsCtaLabel(item.status, isDeposit)}
            onPress={openPerpsHome}
          />
        </>
      }
    />
  );
}

/**
 * A perps deposit/withdrawal that only exists as a local transaction — the
 * HyperLiquid feed has not returned it yet, which is the state the funding
 * toast's "Track" opens into. Renders the same shape as {@link FundsDetails}
 * from the local row, so both entry points land on the same screen.
 */
function LocalFundsDetails({ item }: { item: PerpsActivityListItem }) {
  const openPerpsHome = useNavigateToPerpsHome();
  const pay = useActivityPayFiat(item);
  const { depositRoute, destinationNetwork } =
    usePerpsDepositTimelineConfig(item);
  const formatActivityTokenAmount = useFormatActivityTokenAmount();
  const isDeposit = item.type === 'perpsAddFunds';
  const token = 'token' in item.data ? item.data.token : undefined;

  return (
    <ActivityDetailsTemplateFrame
      hero={
        <ActivityDetailsPerpsHero
          amount={formatActivityTokenAmount(token)}
          isPositive={isDeposit && item.status !== 'failed'}
          symbol={token?.symbol}
        />
      }
      metadata={
        <ActivityDetailsPerpsMetadata item={item} isDeposit={isDeposit} />
      }
      details={
        <PerpsFundsDetailsBody
          pay={isDeposit ? pay : undefined}
          timeline={
            <ActivityDetailsPerpsStepTimeline
              depositRoute={isDeposit ? depositRoute : undefined}
              destinationNetwork={isDeposit ? destinationNetwork : undefined}
              explorerTarget={
                item.hash
                  ? { chainId: item.chainId, hash: item.hash }
                  : undefined
              }
              status={toPerpsFundsStatus(item.status)}
              timestamp={item.timestamp}
              type={isDeposit ? 'deposit' : 'withdrawal'}
            />
          }
        />
      }
      footer={
        <ActivityDetailsDoItAgainButton
          label={getPerpsFundsCtaLabel(item.status, isDeposit)}
          onPress={openPerpsHome}
        />
      }
    />
  );
}

export function PerpsDetails({ item }: { item: ActivityListItem }) {
  const perpsItem = item as PerpsActivityListItem;
  const { transaction, isLoading } = usePerpsDetailsItem(
    item.hash,
    item.chainId,
    item.type,
  );

  if (!transaction) {
    if (isLoading) {
      return null;
    }
    if (item.type === 'perpsAddFunds' || item.type === 'perpsWithdraw') {
      return <LocalFundsDetails item={perpsItem} />;
    }
    return <DefaultDetails item={item} />;
  }

  if (transaction.type === 'trade') {
    return <TradeDetails item={perpsItem} transaction={transaction} />;
  }

  if (transaction.type === 'order') {
    return <OrderDetails item={perpsItem} transaction={transaction} />;
  }

  if (transaction.type === 'funding') {
    return <FundingDetails item={perpsItem} transaction={transaction} />;
  }

  if (transaction.type === 'deposit' || transaction.type === 'withdrawal') {
    return <FundsDetails item={perpsItem} transaction={transaction} />;
  }

  return null;
}
