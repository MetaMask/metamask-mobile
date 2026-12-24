import type { TransactionMeta } from '@metamask/transaction-controller';
import { renderHook } from '@testing-library/react-native';
import { useLocalTransactionMeta } from '../../hooks/useLocalTransactionMeta';
import { usePerpsFundsExplorerTargets } from './usePerpsFundsExplorerTargets';
import type {
  PerpsActivityListItem,
  PerpsTransaction,
} from './ActivityDetailsPerps.utils';

jest.mock('../../hooks/useLocalTransactionMeta', () => ({
  useLocalTransactionMeta: jest.fn(),
}));

const useLocalTransactionMetaMock = jest.mocked(useLocalTransactionMeta);

const ledgerHash = `0x${'a'.repeat(64)}`;

const item = {
  hash: ledgerHash,
  chainId: 'eip155:42161',
} as unknown as PerpsActivityListItem;

const fundsTransaction = (
  id: string,
  txHash: string = ledgerHash,
): PerpsTransaction =>
  ({
    id,
    type: 'deposit',
    depositWithdrawal: { txHash },
  }) as unknown as PerpsTransaction;

describe('usePerpsFundsExplorerTargets', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('links the step timeline for a wallet-originated movement', () => {
    useLocalTransactionMetaMock.mockReturnValue(undefined);

    const { result } = renderHook(() =>
      usePerpsFundsExplorerTargets(item, fundsTransaction('wallet-deposit-1')),
    );

    expect(result.current).toEqual({
      stepExplorerTarget: { chainId: 'eip155:42161', hash: ledgerHash },
      transactionTarget: undefined,
    });
  });

  it('links the footer transaction once the wallet confirms the ledger hash', () => {
    useLocalTransactionMetaMock.mockReturnValue({
      hash: ledgerHash,
      chainId: '0xa4b1',
    } as unknown as TransactionMeta);

    const { result } = renderHook(() =>
      usePerpsFundsExplorerTargets(
        item,
        fundsTransaction('deposit-hyperliquid-ledger-1'),
      ),
    );

    expect(result.current).toEqual({
      stepExplorerTarget: undefined,
      transactionTarget: { chainId: '0xa4b1', hash: ledgerHash },
    });
  });

  it('omits the footer link for an unconfirmed venue ledger hash', () => {
    useLocalTransactionMetaMock.mockReturnValue(undefined);

    const { result } = renderHook(() =>
      usePerpsFundsExplorerTargets(
        item,
        fundsTransaction('deposit-lighter-ledger-1', 'lighter-internal-ref'),
      ),
    );

    expect(result.current.transactionTarget).toBeUndefined();
  });

  it('omits the step link when a wallet movement has no ledger hash', () => {
    useLocalTransactionMetaMock.mockReturnValue(undefined);

    const { result } = renderHook(() =>
      usePerpsFundsExplorerTargets(
        item,
        fundsTransaction('wallet-deposit-1', ''),
      ),
    );

    expect(result.current.stepExplorerTarget).toBeUndefined();
  });
});
