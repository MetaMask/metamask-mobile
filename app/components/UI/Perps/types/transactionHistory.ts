import { RouteProp } from '@react-navigation/native';
import type { OrderType, PerpsProviderType } from '@metamask/perps-controller';
import type { CaipChainId } from '@metamask/utils';
import type { PerpsNavigationParamList } from './navigation';

export enum PerpsOrderTransactionStatus {
  Filled = 'Filled',
  Canceled = 'Canceled',
  Rejected = 'Rejected',
  Triggered = 'Triggered',
  Queued = 'Queued',
  Open = '',
}

export enum PerpsOrderTransactionStatusType {
  Filled = 'filled',
  Canceled = 'canceled',
  Pending = 'pending',
}

export enum FillType {
  Standard = 'standard',
  Liquidation = 'liquidation',
  TakeProfit = 'take_profit',
  StopLoss = 'stop_loss',
  AutoDeleveraging = 'auto_deleveraging',
}

export enum PerpsTransactionType {
  Trade = 'trade',
  Order = 'order',
  Funding = 'funding',
  Deposit = 'deposit',
  Withdrawal = 'withdrawal',
}

export interface PerpsTransaction {
  id: string;
  type: `${PerpsTransactionType}`;
  category:
    | 'position_open'
    | 'position_close'
    | 'limit_order'
    | 'funding_fee'
    | 'deposit'
    | 'withdrawal';
  title: string;
  subtitle: string; // Asset amount (e.g., "2.01 ETH")
  timestamp: number;
  asset: string;
  chainId?: CaipChainId;
  /** Venue the row came from. Set only when the provider reports it (aggregated mode). */
  providerId?: PerpsProviderType;
  // For trades: fill info
  fill?: {
    shortTitle: string; // e.g., "Opened long" or "Closed long"
    amount: string; // e.g., "+$43.99" or "-$400"
    amountNumber?: number; // Unknown when the venue omits realized PnL
    isPositive?: boolean;
    size: string;
    entryPrice: string;
    points: string;
    pnl?: string; // Absent when the venue does not report realized PnL
    fee: string;
    action: string;
    feeToken: string;
    liquidation?: {
      liquidatedUser?: string; // Address of the liquidated user, omitted by HyperLiquid on some fills. liquidatedUser isn't always the current user. It can also mean the fill filled another user's liquidation.
      markPx: string; // Mark price at liquidation
      method: string; // Liquidation method (e.g., 'market')
    };
    fillType: FillType;
  };
  // For orders: order info
  order?: {
    /** Hyperliquid order ID used to correlate recorded execution fills. */
    orderId?: string;
    text: PerpsOrderTransactionStatus;
    statusType: PerpsOrderTransactionStatusType;
    /** Legacy execution type retained for activity adapter compatibility. */
    type: 'limit' | 'market';
    /** Normalized order placement type, including trigger variants. */
    orderType?: OrderType;
    size: string;
    limitPrice?: string;
    triggerPrice?: string;
    filled: string;
    side?: 'buy' | 'sell';
    reduceOnly?: boolean;
    isTrigger?: boolean;
    detailedOrderType?: string;
  };
  // For funding: funding info
  fundingAmount?: {
    isPositive: boolean;
    fee: string;
    feeNumber: number;
    rate: string;
  };
  // For deposits/withdrawals: deposit/withdrawal info
  depositWithdrawal?: {
    amount: string;
    amountNumber: number;
    isPositive: boolean;
    asset: string;
    txHash: string;
    status: 'completed' | 'failed' | 'pending' | 'bridging';
    type: 'deposit' | 'withdrawal';
  };
}

// Helper interface for date-grouped data
export interface TransactionSection {
  title: string; // "Today", "Jul 26", etc.
  data: PerpsTransaction[];
}

// Union type for FlashList items (headers + transactions)
export type ListItem =
  | { type: 'header'; title: string; id: string }
  | { type: 'transaction'; transaction: PerpsTransaction; id: string };

export type FilterTab = 'Trades' | 'Orders' | 'Funding' | 'Deposits';

export type PerpsPositionTransactionRouteProp = RouteProp<
  PerpsNavigationParamList,
  'PerpsPositionTransaction'
>;

export type PerpsOrderTransactionRouteProp = RouteProp<
  PerpsNavigationParamList,
  'PerpsOrderTransaction'
>;

export type PerpsFundingTransactionRouteProp = RouteProp<
  PerpsNavigationParamList,
  'PerpsFundingTransaction'
>;
