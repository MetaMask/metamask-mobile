import { useLocalTransactionMeta } from '../../hooks/useLocalTransactionMeta';
import type {
  PerpsActivityListItem,
  PerpsTransaction,
} from './ActivityDetailsPerps.utils';

export interface PerpsFundsExplorerTarget {
  chainId: string;
  hash: string;
}

/**
 * Resolves the two explorer links a funds row can offer: the timeline step link
 * for a wallet-originated movement, and the footer transaction link once the
 * wallet confirms the ledger hash on a known chain.
 */
export function usePerpsFundsExplorerTargets(
  item: PerpsActivityListItem,
  transaction: PerpsTransaction,
): {
  stepExplorerTarget?: PerpsFundsExplorerTarget;
  transactionTarget?: PerpsFundsExplorerTarget;
} {
  const ledgerHash = transaction.depositWithdrawal?.txHash;
  const localTx = useLocalTransactionMeta(ledgerHash);

  // The perps source prefixes wallet-originated funds movements with
  // `wallet-`; only those carry a real on-chain `txHash` for the step link.
  const stepExplorerTarget =
    transaction.id.startsWith('wallet-') && ledgerHash
      ? { chainId: item.chainId, hash: ledgerHash }
      : undefined;

  // A venue ledger hash can be an internal reference. Use a direct link only
  // when the wallet confirms the hash and supplies the chain.
  const transactionTarget =
    localTx?.hash && localTx.chainId
      ? { chainId: localTx.chainId, hash: localTx.hash }
      : undefined;

  return { stepExplorerTarget, transactionTarget };
}
