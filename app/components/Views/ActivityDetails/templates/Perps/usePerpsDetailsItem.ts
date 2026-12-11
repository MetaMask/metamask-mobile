import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import {
  ARBITRUM_MAINNET_CAIP_CHAIN_ID as arbitrumMainnetCaipChainId,
  ARBITRUM_TESTNET_CAIP_CHAIN_ID as arbitrumTestnetCaipChainId,
} from '@metamask/perps-controller';
import { type CaipChainId } from '@metamask/utils';
import { selectSelectedAccountCaipId } from '../../../../../selectors/activity';
import { selectPerpsEnabledFlag } from '../../../../UI/Perps/selectors/featureFlags';
import { selectPerpsNetwork } from '../../../../UI/Perps/selectors/perpsController';
import {
  getPerpsActivityMappingIds,
  isPerpsActivityKind,
  mapPerpsTransaction,
  type ActivityKind,
} from '../../../../../util/activity-adapters';
import { usePerpsActivityQuery } from './usePerpsActivityQuery';
import type { RootState } from '../../../../../reducers';
import { type PerpsTransaction } from './ActivityDetailsPerps.utils';
import { equalsIgnoreCase } from '../../../../../util/string';

function getPerpsTransaction(
  transactions: PerpsTransaction[],
  identifier: string | undefined,
) {
  if (!identifier) {
    return undefined;
  }

  return transactions.find(
    (transaction) =>
      equalsIgnoreCase(transaction.id, identifier) ||
      equalsIgnoreCase(transaction.depositWithdrawal?.txHash, identifier),
  );
}

export function usePerpsDetailsItem(
  identifier: string | undefined,
  chainId: CaipChainId = arbitrumMainnetCaipChainId as CaipChainId,
  /** Row kind from the activity list; see `activityKind`. */
  activityKind?: ActivityKind,
) {
  const isPerpsEnabled = useSelector(selectPerpsEnabledFlag);
  // A plain Arbitrum transfer (send, swap, ERC-20 approval) shares the perps
  // chain but has no perps record. Without the kind hint the screen would page
  // the Hyperliquid activity feed for an id that cannot exist there, forcing a
  // network round-trip before the details can render.
  //
  // Must accept every perps kind, not just orders: fills, funding and
  // deposit/withdraw rows all resolve through this same feed.
  const kindAllowsPerps =
    activityKind === undefined || isPerpsActivityKind(activityKind);
  const isPerpsFundsKind =
    activityKind === 'perpsAddFunds' || activityKind === 'perpsWithdraw';
  const isArbitrumPerpsChain =
    chainId === arbitrumMainnetCaipChainId ||
    chainId === arbitrumTestnetCaipChainId;
  const shouldResolve =
    Boolean(identifier) &&
    isPerpsEnabled &&
    kindAllowsPerps &&
    (isArbitrumPerpsChain || isPerpsFundsKind);
  const isPerpsTestnet = useSelector(selectPerpsNetwork) === 'testnet';
  const { chainId: perpsChainId, collateralAssetId } =
    getPerpsActivityMappingIds(isPerpsTestnet);
  const accountId = useSelector((state: RootState) =>
    selectSelectedAccountCaipId(state, perpsChainId),
  );
  const isQueryEnabled = shouldResolve && Boolean(accountId);
  const { isFetching, transactions } = usePerpsActivityQuery(
    shouldResolve ? accountId : undefined,
    isQueryEnabled,
  );
  // Row ids differ between the two views: an aggregated row is keyed on the order, an
  // unaggregated one on the individual fill. The list can be in either state when a row is
  // tapped, so resolve against both. Both calls share one react-query cache entry, so this
  // costs a second memo rather than a second fetch.
  const { transactions: unaggregatedTransactions } = usePerpsActivityQuery(
    shouldResolve ? accountId : undefined,
    isQueryEnabled,
    { fillDisplay: 'individual' },
  );
  const transaction = useMemo(() => {
    const target = shouldResolve ? identifier : undefined;
    return (
      getPerpsTransaction(transactions, target) ??
      getPerpsTransaction(unaggregatedTransactions, target)
    );
  }, [identifier, shouldResolve, transactions, unaggregatedTransactions]);

  const item = useMemo(() => {
    if (!transaction) {
      return undefined;
    }
    return (
      mapPerpsTransaction({
        chainId: perpsChainId,
        collateralAssetId,
        transaction,
      }) ?? undefined
    );
  }, [collateralAssetId, perpsChainId, transaction]);

  return {
    item,
    transaction,
    isLoading: shouldResolve && !item && isFetching,
  };
}
