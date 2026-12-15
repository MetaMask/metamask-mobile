/**
 * `@metamask/client-utils` is the source of truth for activity types (same as
 * extension). Remaining mobile-only fields are leftovers to delete as call sites move over.
 */
import type {
  ActivityItem as ClientUtilsActivityItem,
  ActivityKind,
  Fee as ActivityFee,
  PerpsOrderKind,
  TokenAmount as ClientUtilsTokenAmount,
} from '@metamask/client-utils';
import type {
  PerpsProviderType,
  TriggerOrderType,
} from '@metamask/perps-controller';
import type { CaipChainId } from '@metamask/utils';

export type {
  ActivityKind,
  PerpsOrderKind,
  Status,
  Fee as ActivityFee,
} from '@metamask/client-utils';

export type TokenAmount = ClientUtilsTokenAmount & {
  /**
   * Keyring (non-EVM) amounts are already human-readable. Display/fiat must
   * not run `formatUnits` on them even when token metadata supplies decimals.
   */
  amountIsHumanReadable?: boolean;
};

/**
 * Returns whether an asset type represents an NFT standard supported by the
 * activity UI.
 *
 * @param assetType - The asset type to inspect.
 * @returns `true` for ERC-721 and ERC-1155 assets.
 */
export function isNftAssetType(
  assetType: string | undefined,
): assetType is 'erc721' | 'erc1155' {
  const normalizedAssetType = assetType?.toLowerCase();
  return normalizedAssetType === 'erc721' || normalizedAssetType === 'erc1155';
}

/**
 * Returns whether a token amount represents an NFT.
 *
 * @param token - The token amount to inspect.
 * @returns `true` when the token uses an NFT standard.
 */
export function isNftToken(token: TokenAmount | undefined): boolean {
  return isNftAssetType(token?.assetType);
}

/**
 * Perps order-lifecycle kinds (market/limit/stop, long/short, open/close).
 * The single source the `ActivityKind` union, the Perps "Order" sub-filter, and
 * the icon/details dispatch all derive from, so a new kind is wired in once.
 */
export const PERPS_ORDER_KINDS = [
  'marketShort',
  'stopMarketCloseShort',
  'marketCloseShort',
  'limitShort',
  'limitCloseShort',
  'marketLong',
  'stopMarketCloseLong',
  'marketCloseLong',
  'limitLong',
  'limitCloseLong',
] as const satisfies readonly PerpsOrderKind[];

const PERPS_ORDER_KIND_SET: ReadonlySet<string> = new Set(PERPS_ORDER_KINDS);

/**
 * Whether a kind is a perps order row. Type guard so callers can narrow the
 * union — e.g. keeping the icon/details switches exhaustive after an early
 * return.
 */
export function isPerpsOrderKind(kind: ActivityKind): kind is PerpsOrderKind {
  return PERPS_ORDER_KIND_SET.has(kind);
}

/**
 * Perps trade-fill kinds (open/close, long/short; closes split by exit reason).
 * Grouped here so the details gate and the Perps "Trades" sub-filter share one
 * list.
 */
export const PERPS_TRADE_KINDS = [
  'perpsOpenLong',
  'perpsCloseLong',
  'perpsCloseLongLiquidated',
  'perpsCloseLongStopLoss',
  'perpsCloseLongTakeProfit',
  'perpsOpenShort',
  'perpsCloseShort',
  'perpsCloseShortLiquidated',
  'perpsCloseShortStopLoss',
  'perpsCloseShortTakeProfit',
] as const satisfies readonly ActivityKind[];

/** Perps funding-fee kinds. */
export const PERPS_FUNDING_KINDS = [
  'perpsPaidFundingFees',
  'perpsReceivedFundingFees',
] as const satisfies readonly ActivityKind[];

/** Perps account money-in/money-out kinds (withdrawals sit under deposits). */
export const PERPS_FUNDS_KINDS = [
  'perpsAddFunds',
  'perpsWithdraw',
] as const satisfies readonly ActivityKind[];

/**
 * Every kind the perps activity feed can produce: orders, trades, funding and
 * funds. Use this to decide whether an id can exist in the perps feed at all —
 * `isPerpsOrderKind` is only the order lifecycle and excludes the rest.
 */
export const PERPS_ACTIVITY_KINDS = [
  ...PERPS_ORDER_KINDS,
  ...PERPS_TRADE_KINDS,
  ...PERPS_FUNDING_KINDS,
  ...PERPS_FUNDS_KINDS,
] as const satisfies readonly ActivityKind[];

const PERPS_ACTIVITY_KIND_SET: ReadonlySet<string> = new Set(
  PERPS_ACTIVITY_KINDS,
);

/** Whether a kind is row data that only the perps feed can resolve. */
export function isPerpsActivityKind(kind: ActivityKind): boolean {
  return PERPS_ACTIVITY_KIND_SET.has(kind);
}

type WithMobileTokenAmount<T> = T extends ClientUtilsTokenAmount
  ? TokenAmount
  : T extends object
    ? { [P in keyof T]: WithMobileTokenAmount<T[P]> }
    : T;

type PredictActivityKind =
  | 'predictionPlaced'
  | 'predictionCashedOut'
  | 'predictionClaimWinnings'
  | 'predictionSettled';

interface PredictDataExtras {
  eventTitle?: string;
  icon?: string;
}

/**
 * Venue-scoped CAIP-2 `chainId` for Kalshi Predict rows. Kalshi has no chain,
 * so this is never Polygon or any real chain: it only keys the details source.
 * The row hides the network badge for `prediction*` kinds and the details
 * screen fetches a transaction only for `eip155:` chains.
 */
export const KALSHI_VENUE_CHAIN_ID: CaipChainId = 'kalshi:mainnet';

/**
 * Settlement details, carried on the item so the details screen renders
 * without a lookup. Amounts are plain decimal strings: shared activity code
 * must not import PredictNext types (ADR-0020). Proceeds are `data.token`.
 */
export interface PredictSettlementExtras {
  outcomeLabel?: string;
  marketQuestion?: string;
  /** Side the Predict User held. */
  side: 'yes' | 'no';
  /** The Market's result. `scalar` is a non-binary payout per share. */
  result: 'yes' | 'no' | 'scalar';
  shares: string;
  /** Signed. Absent when the backend cannot establish the cost basis. */
  realizedPnl?: string;
}

/**
 * Trade details, carried on the item so the details template renders without
 * its own Activity lookup. `outcomeLabel` and `marketQuestion` are absent when
 * there is no catalog context. Amounts are plain decimal strings. The Balance
 * movement is `data.token`. Legacy Polymarket rows omit these fields and keep
 * their own details source.
 */
export interface PredictTradeExtras {
  outcomeLabel?: string;
  marketQuestion?: string;
  /** Outcome side. Absent on legacy Polymarket rows. */
  side?: 'yes' | 'no';
  /** Fee-exclusive price per share. */
  price?: string;
  shares?: string;
  /** Signed. Sells only, and absent when the cost basis cannot be established. */
  realizedPnl?: string;
}

type ActivityDataExtras<ActivityType> = ActivityType extends 'predictionSettled'
  ? PredictSettlementExtras & PredictDataExtras & ActivityDataExtrasCommon
  : ActivityType extends 'predictionPlaced' | 'predictionCashedOut'
    ? PredictTradeExtras & PredictDataExtras & ActivityDataExtrasCommon
    : ActivityType extends PredictActivityKind
      ? PredictDataExtras & ActivityDataExtrasCommon
      : ActivityDataExtrasCommon;

interface ActivityDataExtrasCommon {
  fees?: ActivityFee[];
  perpsTriggerOrderType?: TriggerOrderType;
  /** Perps venue the row came from; drives the venue badge on the row avatar. */
  perpsProviderId?: PerpsProviderType;
}

type ActivityItemForKind<T, Kind extends ActivityKind> = T extends {
  type: infer ActivityType;
  data: infer D;
}
  ? Kind extends Extract<ActivityType, ActivityKind>
    ? Omit<T, 'type' | 'data'> & {
        type: Kind;
        data: WithMobileTokenAmount<D> & ActivityDataExtras<Kind>;
      }
    : never
  : never;

type SplitByKind<T> = {
  [Kind in ActivityKind]: ActivityItemForKind<T, Kind>;
}[ActivityKind];

type WithMobileFields<T> = T extends unknown
  ? T & { isEarliestNonce?: boolean }
  : never;

export type ActivityListItem = WithMobileFields<
  SplitByKind<ClientUtilsActivityItem>
>;
