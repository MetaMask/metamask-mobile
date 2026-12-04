import { mapLocalTransaction } from '@metamask/client-utils';
import type { TransactionMeta } from '@metamask/transaction-controller';
import type { BridgeHistoryItem } from '@metamask/bridge-status-controller';
import type { Hex } from '@metamask/utils';
import {
  enrichLocalActivity,
  getBridgeActivityStatus,
  getSwapTokenEnrichment,
  prepareLocalTransactionGroup,
  type ActivityListItem,
  type TransactionGroup,
} from '../../../util/activity-adapters';

export type TransactionWithImportTime = TransactionMeta & {
  insertImportTime?: boolean;
};

export const mapTransactionToActivityItem = ({
  transaction: tx,
  assetSymbol,
  assetDecimals,
  assetAddress,
  nativeAssetSymbol,
  currentChainId,
  tokenChainId,
  bridgeHistoryItem,
  selectedAddress,
}: {
  transaction: TransactionWithImportTime;
  assetSymbol?: string;
  assetDecimals?: number;
  assetAddress?: string;
  nativeAssetSymbol?: string;
  currentChainId?: Hex;
  tokenChainId?: Hex;
  bridgeHistoryItem?: BridgeHistoryItem;
  selectedAddress?: string;
}): ActivityListItem => {
  const chainId = tx.chainId ?? tokenChainId ?? currentChainId;
  const transaction = {
    ...tx,
    chainId,
    txParams: {
      ...tx.txParams,
      chainId: tx.txParams?.chainId ?? chainId,
    },
  };

  // Attach the asset's metadata only when the tx targets its contract
  // (transfer/approve: txParams.to === token address), mirroring the
  // enrichment in useLocalActivityItems. Prevents mislabeling router/swap
  // txs with this token's decimals.
  const isAssetContractTx =
    assetAddress !== undefined &&
    transaction.txParams?.to?.toLowerCase() === assetAddress.toLowerCase();

  // Legacy callers passed the asset symbol here; keep that behavior when no
  // explicit native symbol is provided.
  const resolvedNativeAssetSymbol = nativeAssetSymbol ?? assetSymbol;

  const { sourceToken, destinationToken } = getSwapTokenEnrichment(
    transaction,
    resolvedNativeAssetSymbol,
    bridgeHistoryItem,
  );
  const activityStatus = getBridgeActivityStatus(
    transaction,
    bridgeHistoryItem,
  );

  const transactionGroup: TransactionGroup = {
    initialTransaction: transaction,
    primaryTransaction: transaction,
    nativeAssetSymbol: resolvedNativeAssetSymbol,
    ...(sourceToken ? { sourceToken } : {}),
    ...(destinationToken ? { destinationToken } : {}),
    ...(activityStatus ? { activityStatus } : {}),
    ...(isAssetContractTx
      ? {
          contractTokenMetadata: {
            symbol: assetSymbol,
            decimals: assetDecimals,
          },
        }
      : {}),
  };

  const prepared = prepareLocalTransactionGroup(transactionGroup);

  let activity = enrichLocalActivity(
    mapLocalTransaction(
      prepared as Parameters<typeof mapLocalTransaction>[0],
    ) as ActivityListItem,
    prepared,
  );

  // Correct type for token receives: when the selected account is the token
  // recipient but not the sender, this is a receive, not a send
  if (
    activity.type === 'send' &&
    selectedAddress &&
    'token' in activity.data &&
    activity.data.token
  ) {
    const from = transaction.txParams?.from?.toLowerCase();
    const to = activity.data.to?.toLowerCase();
    const selectedLower = selectedAddress.toLowerCase();

    if (from !== selectedLower && to === selectedLower) {
      activity = {
        ...activity,
        type: 'receive',
        data: {
          ...activity.data,
          token: {
            ...activity.data.token,
            direction: 'in',
          },
        },
      };
    }
  }

  return activity;
};
