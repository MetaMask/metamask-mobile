import React from 'react';
import {
  hasTransactionType,
  type MetamaskPayMetadata,
} from '@metamask/transaction-controller';
import {
  ARBITRUM_MAINNET_CAIP_CHAIN_ID as arbitrumMainnetCaipChainId,
  ARBITRUM_TESTNET_CAIP_CHAIN_ID as arbitrumTestnetCaipChainId,
} from '@metamask/perps-controller';
import { SectionDivider } from '@metamask/design-system-react-native';
import { strings } from '../../../../../../locales/i18n';
import { useNavigateToPerpsHome } from '../../../../UI/Perps/utils/perpsModeSwitch';
import type { ActivityListItem } from '../../../../../util/activity-adapters';
import {
  ActivityDetailsDoItAgainButton,
  ActivityDetailsPayFeesAndTotal,
  ActivityDetailsTemplateFrame,
  useActivityPayFiat,
  useFormatActivityTokenAmount,
} from '../../components';
import { ActivityDetailsPerpsExplorerButton } from './ActivityDetailsPerpsExplorerButton';
import { ActivityDetailsPerpsHero } from './ActivityDetailsPerpsHero';
import { ActivityDetailsPerpsMetadata } from './ActivityDetailsPerpsMetadata';
import { ActivityDetailsPerpsStepTimeline } from './ActivityDetailsPerpsStepTimeline';
import {
  getPerpsDepositRoute,
  getPerpsFundsCtaLabel,
  type PerpsActivityListItem,
  type PerpsDepositWithdrawalStatus,
  type PerpsTransaction,
} from './ActivityDetailsPerps.utils';
import { useActivityNetworkName } from '../../hooks/useActivityNetworkName';
import { useLocalTransactionMeta } from '../../hooks/useLocalTransactionMeta';
import { usePerpsFundsExplorerTargets } from './usePerpsFundsExplorerTargets';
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

export function FundsDetails({
  item,
  transaction,
}: {
  item: PerpsActivityListItem;
  transaction: PerpsTransaction;
}) {
  const depositWithdrawal = transaction.depositWithdrawal;
  const openPerpsHome = useNavigateToPerpsHome();
  const pay = useActivityPayFiat(item);
  const { depositRoute, destinationNetwork } =
    usePerpsDepositTimelineConfig(item);
  const { stepExplorerTarget, transactionTarget } =
    usePerpsFundsExplorerTargets(item, transaction);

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
          {transactionTarget || transaction.providerId ? (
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
export function LocalFundsDetails({ item }: { item: PerpsActivityListItem }) {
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
