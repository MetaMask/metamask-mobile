/**
 * Activity adapters for MetaMask Mobile.
 * Core transaction mappers come from `@metamask/client-utils`; mobile-only
 * adapters (perps/predict/ramp) and UI helpers remain local until shared.
 */
export type {
  ActivityFee,
  ActivityListItem,
  ActivityKind,
  PerpsOrderKind,
  PredictSettlementExtras,
  PredictTradeExtras,
  Status,
  TokenAmount,
} from './types';
export {
  KALSHI_VENUE_CHAIN_ID,
  PERPS_ACTIVITY_KINDS,
  PERPS_FUNDING_KINDS,
  PERPS_FUNDS_KINDS,
  PERPS_ORDER_KINDS,
  PERPS_TRADE_KINDS,
  isPerpsActivityKind,
  isPerpsOrderKind,
  isNftAssetType,
  isNftToken,
} from './types';
export { isNftTransferType, isSpendingCapUnlimited } from './adapters/helpers';
export {
  enrichLocalActivity,
  getBridgeActivityStatus,
  getSwapTokenEnrichment,
  prepareLocalTransactionGroup,
} from './adapters/enrich-local-activity';
export {
  classifyKeyringStakingActivity,
  classifyPooledStakingActivity,
} from './adapters/earn/staking-activity';
export {
  getPerpsActivityMappingIds,
  mapPerpsTransaction,
} from './adapters/perps/perps-transaction';
export { mapRampOrder } from './adapters/ramp-order';
export { mapRampsOrder } from './adapters/ramps-order';
export {
  isRampFiatOrder,
  isRampRampsOrder,
} from './adapters/ramp-order-guards';
export { mobileActivityAdapterEnvironment } from './adapters/environment';
export type { TransactionGroup } from './adapters/transaction-group';
export { GAS_FEE_SPONSORED } from './fees';
export {
  getHumanReadableTokenAmount,
  getDisplaySignPrefix,
  applyDisplaySign,
  toMarketRateLookupToken,
} from './fiat';
export { formatTokenDisplayAmount } from './token-display';
export {
  enrichTokenFromApi,
  formatActivityListDateHeader,
  getActivityFromTo,
  getActivityValue,
  getGroupedActivityListItemKey,
  groupActivityListItems,
  isFailedOrCancelledTransfer,
  preferLocalOrApiActivityItem,
  shouldShowPlusSign,
  type GroupedActivityListItem,
} from './activity-list-helpers';
