import { strings } from '../../../../../../locales/i18n';
import React from 'react';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import {
  TransactionStatus,
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import {
  PERPS_CONSTANTS,
  type OrdinaryOrderType,
} from '@metamask/perps-controller';
import { backgroundState } from '../../../../../util/test/initial-root-state';
import type { ActivityListItem } from '../../../../../util/activity-adapters';
import {
  FillType,
  PerpsOrderTransactionStatus,
  PerpsOrderTransactionStatusType,
  type PerpsTransaction,
} from '../../../../UI/Perps/types/transactionHistory';
import { usePerpsRecordedOrderFees } from '../../../../UI/Perps/hooks';
import { usePerpsDetailsItem } from './usePerpsDetailsItem';
import { ActivityDetailsSelectorsIDs } from '../../ActivityDetails.testIds';
import { PerpsDetails } from './PerpsDetails';

const mockPerpsConnectionProvider = jest.fn(
  ({ children }: { children: React.ReactNode }) => <>{children}</>,
);
const mockPerpsStreamProvider = jest.fn(
  ({ children }: { children: React.ReactNode }) => <>{children}</>,
);

jest.mock(
  '../../../../../selectors/multichainAccounts/accountTreeController',
  () => {
    const actual = jest.requireActual(
      '../../../../../selectors/multichainAccounts/accountTreeController',
    );
    return {
      ...actual,
      selectSelectedAccountGroupEvmInternalAccount: jest.fn(() => ({
        address: '0x0000000000000000000000000000000000000001',
        metadata: { name: 'Account 1' },
      })),
    };
  },
);

jest.mock('../../../../UI/Perps/providers/PerpsConnectionProvider', () => ({
  PerpsConnectionProvider: ({ children }: { children: React.ReactNode }) =>
    mockPerpsConnectionProvider({ children }),
}));

jest.mock('../../../../UI/Perps/providers/PerpsStreamManager', () => ({
  PerpsStreamProvider: ({ children }: { children: React.ReactNode }) =>
    mockPerpsStreamProvider({ children }),
}));

jest.mock('../../../../UI/Perps/hooks', () => ({
  usePerpsBlockExplorerUrl: () => ({
    getExplorerUrl: () => 'https://app.hyperliquid.xyz/explorer/address/0x1',
  }),
  usePerpsRecordedOrderFees: jest.fn(() => ({
    totalFee: 2.345,
    isLoading: false,
    hasError: false,
  })),
  usePerpsConnection: () => ({ isConnected: true }),
  usePerpsTransactionHistory: () => ({ transactions: [] }),
}));

jest.mock('./usePerpsDetailsItem', () => ({
  usePerpsDetailsItem: jest.fn(),
}));

const usePerpsDetailsItemMock = jest.mocked(usePerpsDetailsItem);

const mockUsePerpsRecordedOrderFees =
  usePerpsRecordedOrderFees as jest.MockedFunction<
    typeof usePerpsRecordedOrderFees
  >;

const baseTransaction: Pick<
  PerpsTransaction,
  'id' | 'category' | 'title' | 'subtitle' | 'timestamp' | 'asset'
> = {
  id: 'perps-1',
  category: 'position_open',
  title: 'Opened short',
  subtitle: '0.0001 BTC',
  timestamp: 1_765_361_640_000,
  asset: 'BTC',
};

const orderRowCases = [
  {
    orderType: 'market',
    executionType: 'market',
    limitPrice: undefined,
    triggerPrice: undefined,
  },
  {
    orderType: 'limit',
    executionType: 'limit',
    limitPrice: '98023',
    triggerPrice: undefined,
  },
  {
    orderType: 'stop_market',
    executionType: 'market',
    limitPrice: undefined,
    triggerPrice: '99000',
  },
  {
    orderType: 'stop_limit',
    executionType: 'limit',
    limitPrice: '98023',
    triggerPrice: '99000',
  },
  {
    orderType: 'take_profit_market',
    executionType: 'market',
    limitPrice: undefined,
    triggerPrice: '101000',
  },
  {
    orderType: 'take_profit_limit',
    executionType: 'limit',
    limitPrice: '102000',
    triggerPrice: '101000',
  },
] as const satisfies readonly {
  orderType: OrdinaryOrderType;
  executionType: 'market' | 'limit';
  limitPrice?: string;
  triggerPrice?: string;
}[];

const createOrderTransaction = ({
  orderType,
  executionType,
  limitPrice,
  triggerPrice,
}: (typeof orderRowCases)[number]): PerpsTransaction => ({
  ...baseTransaction,
  type: 'order',
  category: 'limit_order',
  title: `${orderType} order`,
  order: {
    orderId: `${orderType}-order`,
    text: PerpsOrderTransactionStatus.Filled,
    statusType: PerpsOrderTransactionStatusType.Filled,
    type: executionType,
    orderType,
    size: '10',
    limitPrice,
    triggerPrice,
    filled: '100%',
  },
});

/**
 * @param type - Activity kind the row maps to.
 * @param transaction - Source perps transaction the row wraps.
 * @param status - Activity status to render.
 * @returns A feed-backed perps row, on the injected Arbitrum chain id.
 */
function perpsItem(
  type: ActivityListItem['type'],
  transaction: PerpsTransaction,
  status: ActivityListItem['status'] = 'success',
): ActivityListItem {
  usePerpsDetailsItemMock.mockReturnValue({
    transaction,
    item: undefined,
    isLoading: false,
  });
  return {
    type,
    chainId: 'eip155:42161',
    status,
    timestamp: transaction.timestamp,
    hash: transaction.id,
    data: { token: { amount: '1', symbol: 'USD', direction: 'out' } },
  } as ActivityListItem;
}

const PAY_METADATA = {
  chainId: '0x1',
  networkFeeFiat: '1.23',
  bridgeFeeFiat: '0.09',
  totalFiat: '1001.24',
} as const;

/**
 * @param hash - Hash the activity row is matched by.
 * @returns State where the deposit's local transaction carries Pay fees.
 */
function stateWithPayTransaction(hash: string) {
  return {
    engine: {
      backgroundState: {
        ...backgroundState,
        TransactionController: {
          ...backgroundState.TransactionController,
          transactions: [
            {
              id: 'perps-deposit-tx',
              chainId: '0xa4b1',
              hash,
              metamaskPay: PAY_METADATA,
            } as unknown as TransactionMeta,
          ],
        },
      },
    },
  };
}

/** Real network configurations, so chain ids resolve to display names. */
const stateWithNetworks = { engine: { backgroundState } };

/**
 * A funds movement that only exists locally — the state the funding toast's
 * "Track" opens into, before the HyperLiquid feed returns the row.
 *
 * @param type - Whether the row is a deposit or a withdrawal.
 * @param status - Activity status to render.
 * @returns The activity row.
 */
function localPerpsFundsItem(
  type: 'perpsAddFunds' | 'perpsWithdraw' = 'perpsAddFunds',
  status: ActivityListItem['status'] = 'success',
): ActivityListItem {
  return {
    type,
    chainId: 'eip155:42161',
    status,
    timestamp: 1_765_361_640_000,
    hash: '0xperpsdeposit',
    data: {
      token: {
        amount: '100000',
        decimals: 6,
        symbol: 'USDC',
        direction: type === 'perpsAddFunds' ? 'in' : 'out',
      },
    },
  } as unknown as ActivityListItem;
}

const mockSelectPerpsEnabledFlag = jest.fn(() => true);
jest.mock('../../../../UI/Perps/selectors/featureFlags', () => ({
  ...jest.requireActual('../../../../UI/Perps/selectors/featureFlags'),
  selectPerpsEnabledFlag: () => mockSelectPerpsEnabledFlag(),
}));

describe('PerpsDetails', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    usePerpsDetailsItemMock.mockReturnValue({
      transaction: undefined,
      item: undefined,
      isLoading: false,
    });
  });

  it.each(orderRowCases)('renders the $orderType price rows', (orderCase) => {
    const transaction = createOrderTransaction(orderCase);

    const { getByTestId, queryByTestId } = renderWithProvider(
      <PerpsDetails item={perpsItem('marketShort', transaction)} />,
    );

    const triggerPriceRow = queryByTestId(
      ActivityDetailsSelectorsIDs.TRIGGER_PRICE_ROW,
    );
    const limitPriceRow = queryByTestId(
      ActivityDetailsSelectorsIDs.LIMIT_PRICE_ROW,
    );

    if (orderCase.triggerPrice) {
      expect(triggerPriceRow).toBeOnTheScreen();
    } else {
      expect(triggerPriceRow).not.toBeOnTheScreen();
    }

    if (orderCase.limitPrice) {
      expect(limitPriceRow).toBeOnTheScreen();
    } else {
      expect(limitPriceRow).not.toBeOnTheScreen();
    }

    expect(
      getByTestId(ActivityDetailsSelectorsIDs.FILLED_ROW),
    ).toBeOnTheScreen();
  });

  it('renders a trigger price row for a legacy stop-market transaction', () => {
    const transaction: PerpsTransaction = {
      ...baseTransaction,
      type: 'order',
      category: 'limit_order',
      title: 'Stop market order',
      order: {
        orderId: 'legacy-stop-market-order',
        text: PerpsOrderTransactionStatus.Filled,
        statusType: PerpsOrderTransactionStatusType.Filled,
        type: 'market',
        orderType: 'market',
        size: '10',
        triggerPrice: '99000',
        filled: '100%',
        isTrigger: true,
        detailedOrderType: 'Stop Market',
      },
    };

    const { getByTestId } = renderWithProvider(
      <PerpsDetails item={perpsItem('marketShort', transaction)} />,
    );

    expect(
      getByTestId(ActivityDetailsSelectorsIDs.TRIGGER_PRICE_ROW),
    ).toBeOnTheScreen();
  });

  // Preserve the legacy display string to verify the view derives Unknown from missing numeric PnL.
  it.each([
    {
      pnl: undefined,
      amountNumber: undefined,
      amount: '--',
      expected: strings('perps.transactions.unknown_pnl'),
    },
    { pnl: '0', amountNumber: 0, amount: '$0.00', expected: '$0.00' },
  ])(
    'renders $expected as net PnL',
    ({ pnl, amountNumber, amount, expected }) => {
      const transaction: PerpsTransaction = {
        ...baseTransaction,
        type: 'trade',
        category: 'position_close',
        fill: {
          shortTitle: 'Closed short',
          amount,
          amountNumber,
          size: '0.0001',
          entryPrice: '92113',
          points: '0',
          pnl,
          fee: '0',
          action: 'Closed',
          feeToken: 'USDC',
          fillType: FillType.Standard,
        },
      };

      const { getByTestId } = renderWithProvider(
        <PerpsDetails item={perpsItem('perpsCloseShort', transaction)} />,
      );

      expect(
        getByTestId(ActivityDetailsSelectorsIDs.PNL_ROW),
      ).toHaveTextContent(
        `${strings('perps.transactions.position.pnl')}${expected}`,
      );
    },
  );

  it('renders trade rows and trade-again CTA', () => {
    const transaction: PerpsTransaction = {
      ...baseTransaction,
      type: 'trade',
      fill: {
        shortTitle: 'Closed short',
        amount: '-$0.02',
        amountNumber: -0.02,
        isPositive: false,
        size: '0.0001',
        entryPrice: '92113',
        points: '0',
        pnl: '-$0.02',
        fee: '0.02',
        action: 'Closed',
        feeToken: 'USDC',
        fillType: FillType.Standard,
      },
    };

    const { getByText, getByTestId } = renderWithProvider(
      <PerpsDetails item={perpsItem('perpsCloseShort', transaction)} />,
    );

    expect(getByText('Size')).toBeOnTheScreen();
    expect(getByText('Close price')).toBeOnTheScreen();
    expect(getByText('Net P&L')).toBeOnTheScreen();
    expect(
      getByTestId(ActivityDetailsSelectorsIDs.DO_IT_AGAIN_BUTTON),
    ).toBeOnTheScreen();

    expect(
      getByTestId(ActivityDetailsSelectorsIDs.STATUS_PILL),
    ).toHaveTextContent('Confirmed');
  });

  it('renders canceled order rows and try-again CTA', () => {
    const transaction: PerpsTransaction = {
      ...baseTransaction,
      id: 'order-1',
      type: 'order',
      category: 'limit_order',
      title: 'Take profit close short',
      order: {
        orderId: 'order-1',
        text: PerpsOrderTransactionStatus.Canceled,
        statusType: PerpsOrderTransactionStatusType.Canceled,
        type: 'limit',
        size: '10.23',
        limitPrice: '98023',
        filled: '0%',
      },
    };

    const { getByText, getByTestId } = renderWithProvider(
      <PerpsDetails
        item={perpsItem('marketCloseShort', transaction, 'cancelled')}
      />,
    );

    expect(getByText('Limit price')).toBeOnTheScreen();
    expect(getByText('0%')).toBeOnTheScreen();
    expect(
      getByTestId(ActivityDetailsSelectorsIDs.DO_IT_AGAIN_BUTTON),
    ).toBeOnTheScreen();
  });

  it('renders the recorded fee for a partially filled canceled order', () => {
    const transaction: PerpsTransaction = {
      ...baseTransaction,
      id: 'order-partially-filled',
      type: 'order',
      category: 'limit_order',
      title: 'Take profit close short',
      order: {
        orderId: 'order-partially-filled',
        text: PerpsOrderTransactionStatus.Canceled,
        statusType: PerpsOrderTransactionStatusType.Canceled,
        type: 'limit',
        size: '10.23',
        limitPrice: '98023',
        filled: '45%',
      },
    };

    const { getByText } = renderWithProvider(
      <PerpsDetails
        item={perpsItem('marketCloseShort', transaction, 'cancelled')}
      />,
    );

    expect(getByText('45%')).toBeOnTheScreen();
    expect(getByText('Total fee')).toBeOnTheScreen();
    expect(getByText('$2.345')).toBeOnTheScreen();
    expect(mockUsePerpsRecordedOrderFees).toHaveBeenLastCalledWith(
      'order-partially-filled',
      'BTC',
      1_765_361_640_000,
    );
  });

  it('renders the shared placeholder while the order fee is loading', () => {
    mockUsePerpsRecordedOrderFees.mockReturnValueOnce({
      totalFee: undefined,
      isLoading: true,
      hasError: false,
    });
    const transaction: PerpsTransaction = {
      ...baseTransaction,
      id: 'order-fee-loading',
      type: 'order',
      category: 'limit_order',
      title: 'Take profit close short',
      order: {
        orderId: 'order-fee-loading',
        text: PerpsOrderTransactionStatus.Canceled,
        statusType: PerpsOrderTransactionStatusType.Canceled,
        type: 'limit',
        size: '10.23',
        limitPrice: '98023',
        filled: '45%',
      },
    };

    const { getByText, queryByText } = renderWithProvider(
      <PerpsDetails
        item={perpsItem('marketCloseShort', transaction, 'cancelled')}
      />,
    );

    expect(getByText(PERPS_CONSTANTS.FallbackDataDisplay)).toBeOnTheScreen();
    expect(queryByText('—')).toBeNull();
  });

  it('renders the funding rate and rounds funding below the display precision', () => {
    const transaction: PerpsTransaction = {
      ...baseTransaction,
      id: 'funding-1',
      type: 'funding',
      category: 'funding_fee',
      title: 'Received funding fee',
      fundingAmount: {
        isPositive: true,
        fee: '+$0.00000001',
        feeNumber: 0.00000001,
        rate: '-0.000000947%',
      },
    };

    const { getByText } = renderWithProvider(
      <PerpsDetails
        item={perpsItem('perpsReceivedFundingFees', transaction)}
      />,
    );

    expect(getByText('Rate')).toBeOnTheScreen();
    expect(getByText('Funding fee')).toBeOnTheScreen();
    expect(getByText('$0.00')).toBeOnTheScreen();
  });

  it('formats perps fiat rows with the shared Perps formatter (universal ranges)', () => {
    const transaction: PerpsTransaction = {
      ...baseTransaction,
      id: 'order-2',
      type: 'order',
      category: 'limit_order',
      title: 'Market short',
      order: {
        orderId: 'order-2',
        text: PerpsOrderTransactionStatus.Filled,
        statusType: PerpsOrderTransactionStatusType.Filled,
        type: 'limit',
        size: '10.239',
        limitPrice: '98023.456',
        filled: '100%',
      },
    };

    const { getByText, queryByText } = renderWithProvider(
      <PerpsDetails item={perpsItem('marketShort', transaction)} />,
    );

    expect(getByText('$10.239')).toBeOnTheScreen();
    expect(getByText('$98,023')).toBeOnTheScreen();
    expect(getByText('$2.345')).toBeOnTheScreen();
    expect(queryByText('MetaMask fee')).toBeNull();
    expect(queryByText('Hyperliquid fee')).toBeNull();
  });

  it('shows a filled order as "Filled" in the status row, not "Confirmed"', () => {
    const transaction: PerpsTransaction = {
      ...baseTransaction,
      id: 'order-filled',
      type: 'order',
      category: 'limit_order',
      title: 'Market short',
      order: {
        orderId: 'order-filled',
        text: PerpsOrderTransactionStatus.Filled,
        statusType: PerpsOrderTransactionStatusType.Filled,
        type: 'market',
        size: '10',
        limitPrice: '90000',
        filled: '100%',
      },
    };

    const { getByTestId } = renderWithProvider(
      <PerpsDetails item={perpsItem('marketShort', transaction)} />,
    );

    const statusPill = getByTestId(ActivityDetailsSelectorsIDs.STATUS_PILL);
    expect(statusPill).toHaveTextContent('Filled');
    expect(statusPill).not.toHaveTextContent('Confirmed');
  });

  it('renders the recorded fee for a triggered order', () => {
    const transaction: PerpsTransaction = {
      ...baseTransaction,
      id: 'order-triggered',
      type: 'order',
      category: 'limit_order',
      title: 'Stop market close short',
      order: {
        orderId: 'order-triggered',
        text: PerpsOrderTransactionStatus.Triggered,
        statusType: PerpsOrderTransactionStatusType.Filled,
        type: 'market',
        size: '10',
        limitPrice: '90000',
        filled: '100%',
      },
    };

    const { getByText } = renderWithProvider(
      <PerpsDetails item={perpsItem('marketCloseShort', transaction)} />,
    );

    expect(getByText('Total fee')).toBeOnTheScreen();
    expect(getByText('$2.345')).toBeOnTheScreen();
  });

  it('labels a rejected order "Rejected" in the status row (not "Failed")', () => {
    const transaction: PerpsTransaction = {
      ...baseTransaction,
      id: 'order-rejected',
      type: 'order',
      category: 'limit_order',
      title: 'Market short',
      order: {
        orderId: 'order-rejected',
        text: PerpsOrderTransactionStatus.Rejected,
        statusType: PerpsOrderTransactionStatusType.Canceled,
        type: 'market',
        size: '10',
        limitPrice: '90000',
        filled: '0%',
      },
    };

    const { getByTestId } = renderWithProvider(
      <PerpsDetails item={perpsItem('marketShort', transaction, 'failed')} />,
    );

    const statusPill = getByTestId(ActivityDetailsSelectorsIDs.STATUS_PILL);
    expect(statusPill).toHaveTextContent('Rejected');
    expect(statusPill).not.toHaveTextContent('Failed');
  });

  it('renders funds movement metadata and best-effort steps', () => {
    const transaction: PerpsTransaction = {
      ...baseTransaction,
      id: 'deposit-1',
      type: 'deposit',
      category: 'deposit',
      title: 'Account funded',
      asset: 'USDC',
      depositWithdrawal: {
        amount: '+$1,000',
        amountNumber: 1000,
        isPositive: true,
        asset: 'USDC',
        txHash: '0xdeposit',
        status: 'completed',
        type: 'deposit',
      },
    };

    const { getByText, queryByText } = renderWithProvider(
      <PerpsDetails item={perpsItem('perpsAddFunds', transaction)} />,
    );

    expect(getByText('Steps (4 completed)')).toBeOnTheScreen();
    expect(getByText('Approve funds')).toBeOnTheScreen();
    expect(getByText('Add funds')).toBeOnTheScreen();
    expect(getByText('Fund again')).toBeOnTheScreen();
    expect(queryByText('View on block explorer')).toBeNull();
  });

  describe('MetaMask Pay fees', () => {
    const fundsTransaction: PerpsTransaction = {
      ...baseTransaction,
      id: 'wallet-deposit-1',
      type: 'deposit',
      category: 'deposit',
      title: 'Account funded',
      asset: 'USDC',
      depositWithdrawal: {
        amount: '+$1,000',
        amountNumber: 1000,
        isPositive: true,
        asset: 'USDC',
        txHash: '0xperpsdeposit',
        status: 'completed',
        type: 'deposit',
      },
    };

    /** @returns The feed row, hash-matched to the local Pay transaction. */
    function feedItem(): ActivityListItem {
      return {
        ...perpsItem('perpsAddFunds', fundsTransaction),
        hash: '0xperpsdeposit',
      } as ActivityListItem;
    }

    it('shows the fee rows on a feed-backed deposit, resolved from its local transaction', () => {
      // The HyperLiquid row carries no `metamaskPay`; only its hash ties it to
      // the local transaction that does.
      const { getByText } = renderWithProvider(
        <PerpsDetails item={feedItem()} />,
        {
          state: stateWithPayTransaction('0xperpsdeposit'),
        },
      );

      expect(getByText('Transaction fee')).toBeOnTheScreen();
      expect(getByText('$1.23')).toBeOnTheScreen();
      expect(getByText('Bridge fee')).toBeOnTheScreen();
      expect(getByText('$0.09')).toBeOnTheScreen();
      expect(getByText('Total amount')).toBeOnTheScreen();
      expect(getByText('$1,001.24')).toBeOnTheScreen();
      // The steps still render below the fees.
      expect(getByText('Steps (4 completed)')).toBeOnTheScreen();
    });

    it('omits the fee rows when no local transaction backs the feed row', () => {
      const { queryByText, getByText } = renderWithProvider(
        <PerpsDetails item={feedItem()} />,
      );

      expect(queryByText('Transaction fee')).toBeNull();
      expect(queryByText('Total amount')).toBeNull();
      expect(getByText('Steps (4 completed)')).toBeOnTheScreen();
    });

    it('hides the Perps button on a local-only deposit when Perps is disabled', () => {
      mockSelectPerpsEnabledFlag.mockReturnValueOnce(false);

      const { getByText, queryByText } = renderWithProvider(
        <PerpsDetails item={localPerpsFundsItem()} />,
        { state: stateWithPayTransaction('0xperpsdeposit') },
      );

      expect(getByText('Steps (4 completed)')).toBeOnTheScreen();
      expect(queryByText('Fund again')).toBeNull();
    });

    it('renders the funding screen with fees for a local-only deposit', () => {
      // What "Track" opens: the feed has not returned the row yet, so the local
      // transaction is all there is. It must still be the Perps funding screen.
      const { getByText } = renderWithProvider(
        <PerpsDetails item={localPerpsFundsItem()} />,
        { state: stateWithPayTransaction('0xperpsdeposit') },
      );

      expect(getByText('Transaction fee')).toBeOnTheScreen();
      expect(getByText('$1.23')).toBeOnTheScreen();
      expect(getByText('Bridge fee')).toBeOnTheScreen();
      expect(getByText('Total amount')).toBeOnTheScreen();
      expect(getByText('Steps (4 completed)')).toBeOnTheScreen();
      expect(getByText('Add funds')).toBeOnTheScreen();
      expect(getByText('Fund again')).toBeOnTheScreen();
    });

    it('shows a local-only deposit still in flight as pending steps', () => {
      const { getByText } = renderWithProvider(
        <PerpsDetails item={localPerpsFundsItem('perpsAddFunds', 'pending')} />,
      );

      expect(getByText('Steps (1 completed, 3 pending)')).toBeOnTheScreen();
    });

    it('omits the fee rows for a local-only withdrawal', () => {
      // Withdrawals relabel these rows and have no redesigned copy yet.
      const { queryByText, getByText } = renderWithProvider(
        <PerpsDetails item={localPerpsFundsItem('perpsWithdraw')} />,
      );

      expect(queryByText('Transaction fee')).toBeNull();
      expect(queryByText('Total amount')).toBeNull();
      expect(getByText('Initiate withdrawal')).toBeOnTheScreen();
    });
  });

  describe('Network row', () => {
    // Every perps row carries the same injected chain id (Arbitrum), which the
    // Network row must never present as where the user transacted.
    const withdrawalTransaction: PerpsTransaction = {
      ...baseTransaction,
      id: 'wallet-withdrawal-1',
      type: 'withdrawal',
      category: 'withdrawal',
      title: 'Withdrawal',
      asset: 'USDC',
      depositWithdrawal: {
        amount: '-$1,000',
        amountNumber: 1000,
        isPositive: false,
        asset: 'USDC',
        txHash: '0xperpswithdrawal',
        status: 'completed',
        type: 'withdrawal',
      },
    };

    const depositTransaction: PerpsTransaction = {
      ...baseTransaction,
      id: 'wallet-deposit-network',
      type: 'deposit',
      category: 'deposit',
      title: 'Account funded',
      asset: 'USDC',
      depositWithdrawal: {
        amount: '+$1,000',
        amountNumber: 1000,
        isPositive: true,
        asset: 'USDC',
        txHash: '0xperpsdeposit',
        status: 'completed',
        type: 'deposit',
      },
    };

    it('omits the row entirely for a feed-backed deposit', () => {
      const item = {
        ...perpsItem('perpsAddFunds', depositTransaction),
        hash: '0xperpsdeposit',
      } as ActivityListItem;

      const { queryByTestId, queryByText } = renderWithProvider(
        <PerpsDetails item={item} />,
        { state: stateWithPayTransaction('0xperpsdeposit') },
      );

      expect(queryByTestId(ActivityDetailsSelectorsIDs.NETWORK_ROW)).toBeNull();
      expect(queryByText('Arbitrum')).toBeNull();
    });

    it('omits the row entirely for a local-only deposit', () => {
      const { queryByTestId, queryByText } = renderWithProvider(
        <PerpsDetails item={localPerpsFundsItem()} />,
        { state: stateWithNetworks },
      );

      expect(queryByTestId(ActivityDetailsSelectorsIDs.NETWORK_ROW)).toBeNull();
      expect(queryByText('Arbitrum')).toBeNull();
    });

    it('names the payment chain on a withdrawal, not the injected perps chain', () => {
      // PAY_METADATA pays from Ethereum while the row's chainId is Arbitrum.
      const { getByTestId, getByText, queryByText } = renderWithProvider(
        <PerpsDetails item={localPerpsFundsItem('perpsWithdraw')} />,
        { state: stateWithPayTransaction('0xperpsdeposit') },
      );

      expect(
        getByTestId(ActivityDetailsSelectorsIDs.NETWORK_ROW),
      ).toBeOnTheScreen();
      expect(getByText('Ethereum')).toBeOnTheScreen();
      expect(queryByText('Arbitrum')).toBeNull();
    });

    it("falls back to the row's chain on a withdrawal Pay did not route", () => {
      const item = {
        ...perpsItem('perpsWithdraw', withdrawalTransaction),
        hash: '0xperpswithdrawal',
      } as ActivityListItem;

      const { getByTestId, getByText } = renderWithProvider(
        <PerpsDetails item={item} />,
        { state: stateWithNetworks },
      );

      expect(
        getByTestId(ActivityDetailsSelectorsIDs.NETWORK_ROW),
      ).toBeOnTheScreen();
      expect(getByText('Arbitrum')).toBeOnTheScreen();
    });

    it('displays the transaction chainId network for non-Arbitrum withdrawals such as Ethereum', () => {
      const ethWithdrawalItem = {
        ...localPerpsFundsItem('perpsWithdraw'),
        chainId: 'eip155:1',
        hash: '0xlighterwithdraw',
      } as ActivityListItem;

      const { getByTestId, getByText, queryByText } = renderWithProvider(
        <PerpsDetails item={ethWithdrawalItem} />,
        { state: stateWithNetworks },
      );

      expect(
        getByTestId(ActivityDetailsSelectorsIDs.NETWORK_ROW),
      ).toBeOnTheScreen();
      expect(getByText('Ethereum')).toBeOnTheScreen();
      expect(queryByText('Arbitrum')).toBeNull();
    });
  });

  describe('Provider-agnostic deposit steps', () => {
    it('shows approve-route steps without Arbitrum copy for an Ethereum approve deposit', () => {
      const ethDepositItem = {
        ...localPerpsFundsItem('perpsAddFunds'),
        chainId: 'eip155:1',
        hash: '0xlighterdeposit',
      } as ActivityListItem;

      const state = {
        engine: {
          backgroundState: {
            ...backgroundState,
            TransactionController: {
              ...backgroundState.TransactionController,
              transactions: [
                {
                  id: 'lighter-deposit-tx',
                  chainId: '0x1',
                  hash: '0xlighterdeposit',
                  nestedTransactions: [{ data: '0x095ea7b30000' }],
                } as unknown as TransactionMeta,
              ],
            },
          },
        },
      };

      const { getByText, queryByText } = renderWithProvider(
        <PerpsDetails item={ethDepositItem} />,
        { state },
      );

      expect(getByText('Steps (2 completed)')).toBeOnTheScreen();
      expect(getByText('Approve funds')).toBeOnTheScreen();
      expect(getByText('Add funds')).toBeOnTheScreen();
      expect(queryByText('Bridge funds')).toBeNull();
      expect(queryByText('Receive USDC on Arbitrum')).toBeNull();
    });

    it('derives the destination network name for bridged Ethereum deposits', () => {
      const ethDepositItem = {
        ...localPerpsFundsItem('perpsAddFunds'),
        chainId: 'eip155:1',
        hash: '0xlighterbridged',
      } as ActivityListItem;

      const state = {
        engine: {
          backgroundState: {
            ...backgroundState,
            TransactionController: {
              ...backgroundState.TransactionController,
              transactions: [
                {
                  id: 'lighter-bridged-tx',
                  chainId: '0x1',
                  hash: '0xlighterbridged',
                  metamaskPay: {
                    bridgeFeeFiat: '0.25',
                    chainId: '0x89',
                    networkFeeFiat: '1.00',
                    totalFiat: '26.25',
                  },
                } as unknown as TransactionMeta,
              ],
            },
          },
        },
      };

      const { getByText, queryByText } = renderWithProvider(
        <PerpsDetails item={ethDepositItem} />,
        { state },
      );

      expect(getByText('Steps (4 completed)')).toBeOnTheScreen();
      expect(getByText('Receive USDC on Ethereum')).toBeOnTheScreen();
      expect(queryByText('Receive USDC on Arbitrum')).toBeNull();
    });

    it('keeps existing Hyperliquid Arbitrum deposits at 4 steps even with same-chain Pay metadata', () => {
      const hlDepositItem = {
        ...localPerpsFundsItem('perpsAddFunds'),
        chainId: 'eip155:42161',
        hash: '0xhldeposit',
      } as ActivityListItem;

      const state = {
        engine: {
          backgroundState: {
            ...backgroundState,
            TransactionController: {
              ...backgroundState.TransactionController,
              transactions: [
                {
                  id: 'hl-deposit-tx',
                  chainId: '0xa4b1',
                  hash: '0xhldeposit',
                  type: TransactionType.perpsDeposit,
                  metamaskPay: {
                    bridgeFeeFiat: '0',
                    chainId: '0xa4b1',
                    networkFeeFiat: '0.10',
                    totalFiat: '25.10',
                  },
                } as unknown as TransactionMeta,
              ],
            },
          },
        },
      };

      const { getByText } = renderWithProvider(
        <PerpsDetails item={hlDepositItem} />,
        { state },
      );

      expect(getByText('Steps (4 completed)')).toBeOnTheScreen();
      expect(getByText('Receive USDC on Arbitrum')).toBeOnTheScreen();
    });

    it('uses approve-route 2 steps for a Lighter deposit on Arbitrum', () => {
      const lighterArbDepositItem = {
        ...localPerpsFundsItem('perpsAddFunds'),
        chainId: 'eip155:42161',
        hash: '0xlighterarb',
      } as ActivityListItem;

      const state = {
        engine: {
          backgroundState: {
            ...backgroundState,
            TransactionController: {
              ...backgroundState.TransactionController,
              transactions: [
                {
                  id: 'lighter-arb-deposit-tx',
                  chainId: '0xa4b1',
                  hash: '0xlighterarb',
                  type: TransactionType.perpsLighterDeposit,
                  nestedTransactions: [{ data: '0x095ea7b30000' }],
                } as unknown as TransactionMeta,
              ],
            },
          },
        },
      };

      const { getByText, queryByText } = renderWithProvider(
        <PerpsDetails item={lighterArbDepositItem} />,
        { state },
      );

      expect(getByText('Steps (2 completed)')).toBeOnTheScreen();
      expect(queryByText('Receive USDC on Arbitrum')).toBeNull();
    });

    it('keeps Lighter deposit copy when an Arbitrum Lighter deposit is retried', () => {
      const lighterArbDepositItem = {
        ...localPerpsFundsItem('perpsAddFunds'),
        chainId: 'eip155:42161',
        hash: '0xlighter-replacement',
      } as ActivityListItem;

      const replacementTx: TransactionMeta = {
        chainId: '0xa4b1',
        hash: '0xlighter-replacement',
        id: 'lighter-arb-replacement-tx',
        networkClientId: 'arbitrum-mainnet',
        originalType: TransactionType.perpsLighterDeposit,
        status: TransactionStatus.submitted,
        time: 1_765_361_640_000,
        txParams: { from: '0x0000000000000000000000000000000000000001' },
        type: TransactionType.retry,
      };

      const state = {
        engine: {
          backgroundState: {
            ...backgroundState,
            TransactionController: {
              ...backgroundState.TransactionController,
              transactions: [replacementTx],
            },
          },
        },
      };

      const { getByText, queryByText } = renderWithProvider(
        <PerpsDetails item={lighterArbDepositItem} />,
        { state },
      );

      expect(getByText('Steps (2 completed)')).toBeOnTheScreen();
      expect(getByText('Initiate deposit')).toBeOnTheScreen();
      expect(queryByText('Receive USDC on Arbitrum')).toBeNull();
    });
  });
});
