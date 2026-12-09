import { ApprovalType } from '@metamask/controller-utils';
import { TransactionType } from '@metamask/transaction-controller';

export const MMM_ORIGIN = 'metamask';

/**
 * Placeholder transaction type of the Solana test deposit, which is not a
 * `TransactionType` in core.
 */
export const SOLANA_TEST_TRANSACTION_TYPE = 'solanaTest' as TransactionType;
export const MM_MOBILE_ORIGIN = 'Metamask Mobile';

export const SIGNATURE_APPROVAL_TYPES = [
  ApprovalType.EthSignTypedData,
  ApprovalType.PersonalSign,
];

// Buy crypto when a skipped prefill means nothing can fund the deposit.
// Money account deposit is excluded (CONF-2285, PRED-1533).
export const BUY_FALLBACK_PAY_TYPES: TransactionType[] = [
  TransactionType.perpsDeposit,
  TransactionType.predictDeposit,
];

export const MONEY_ACCOUNT_DEPOSIT_TYPES = [
  TransactionType.moneyAccountDeposit,
  TransactionType.membershipSubscription,
];

/**
 * Transaction types where Pay cannot resolve the source balance for Max, so
 * Max is requested as the entered balance net of fees instead of `isMaxAmount`.
 */
export const NO_PAY_MAX_BALANCE_TYPES = [TransactionType.perpsLighterWithdraw];

export const CONVERT_DEPOSIT_TYPES = [
  TransactionType.moneyAccountDeposit,
  TransactionType.perpsDeposit,
  TransactionType.predictDeposit,
];

export const PERPS_DEPOSIT_TYPES = [
  TransactionType.perpsDeposit,
  TransactionType.perpsLighterDeposit,
];

export const PERPS_DEPOSIT_AND_ORDER_TYPES = [
  TransactionType.perpsDepositAndOrder,
  TransactionType.perpsLighterDepositAndOrder,
];

export const PERPS_WITHDRAW_TYPES = [
  TransactionType.perpsWithdraw,
  TransactionType.perpsLighterWithdraw,
];

/**
 * Custom amount confirmations whose amount is provided by the caller and
 * cannot be edited by the user.
 */
export const FIXED_AMOUNT_TRANSACTION_TYPES = [
  TransactionType.membershipSubscription,
  SOLANA_TEST_TRANSACTION_TYPE,
];

export const CONFIRMATION_TRANSACTION_TYPES = [
  TransactionType.batch,
  TransactionType.contractInteraction,
  TransactionType.deployContract,
  ...MONEY_ACCOUNT_DEPOSIT_TYPES,
  TransactionType.moneyAccountWithdraw,
  TransactionType.musdClaim,
  ...PERPS_DEPOSIT_TYPES,
  ...PERPS_DEPOSIT_AND_ORDER_TYPES,
  TransactionType.predictDepositAndOrder,
  TransactionType.predictKalshiDeposit,
  TransactionType.revokeDelegation,
  TransactionType.simpleSend,
  SOLANA_TEST_TRANSACTION_TYPE,
  TransactionType.stakingClaim,
  TransactionType.stakingDeposit,
  TransactionType.stakingUnstake,
  TransactionType.tokenMethodApprove,
  TransactionType.tokenMethodIncreaseAllowance,
  TransactionType.tokenMethodSetApprovalForAll,
  TransactionType.tokenMethodTransfer,
  TransactionType.tokenMethodTransferFrom,
  TransactionType.tokenMethodSafeTransferFrom,
  TransactionType.lendingDeposit,
  TransactionType.lendingWithdraw,
];

export const APPROVE_TRANSACTION_TYPES = [
  TransactionType.tokenMethodApprove,
  TransactionType.tokenMethodIncreaseAllowance,
  TransactionType.tokenMethodSetApprovalForAll,
];

export const TRANSFER_TRANSACTION_TYPES = [
  TransactionType.simpleSend,
  TransactionType.tokenMethodTransfer,
  TransactionType.tokenMethodTransferFrom,
  TransactionType.tokenMethodSafeTransferFrom,
];

export const FULL_SCREEN_CONFIRMATIONS = [
  ...MONEY_ACCOUNT_DEPOSIT_TYPES,
  TransactionType.moneyAccountWithdraw,
  ...PERPS_DEPOSIT_TYPES,
  ...PERPS_DEPOSIT_AND_ORDER_TYPES,
  ...PERPS_WITHDRAW_TYPES,
  TransactionType.predictDepositAndOrder,
  TransactionType.predictDeposit,
  TransactionType.predictKalshiDeposit,
  TransactionType.predictClaim,
  TransactionType.predictWithdraw,
  TransactionType.simpleSend,
  SOLANA_TEST_TRANSACTION_TYPE,
  TransactionType.stakingClaim,
  TransactionType.stakingDeposit,
  TransactionType.stakingUnstake,
  TransactionType.tokenMethodTransfer,
  TransactionType.tokenMethodTransferFrom,
  TransactionType.tokenMethodSafeTransferFrom,
];

export const EARN_CONTRACT_INTERACTION_TYPES = [
  TransactionType.lendingDeposit,
  TransactionType.lendingWithdraw,
];

/**
 * Transaction types for which the Pay With modal hides the network filter.
 * Used when pay token selection is constrained to a single network (e.g. Perps).
 */
export const HIDE_NETWORK_FILTER_TYPES = [
  ...PERPS_DEPOSIT_AND_ORDER_TYPES,
  TransactionType.predictDepositAndOrder,
];

/**
 * Post-quote transaction types that use a "Receive as" token picker
 * instead of "Pay with" for selecting the destination token.
 */
export const POST_QUOTE_TRANSACTION_TYPES = [
  TransactionType.predictWithdraw,
  TransactionType.perpsWithdraw,
  TransactionType.perpsLighterWithdraw,
  TransactionType.moneyAccountWithdraw,
] as const;

/**
 * Transaction types that use user's currency instead of USD for display.
 * mUSD is a stablecoin pegged to USD, so we convert to user's local currency.
 */
export const USER_CURRENCY_TYPES = [TransactionType.musdClaim] as const;

/**
 * Decimals every fiat amount on the activity details screen renders with.
 * Pinned so the same value reads identically whichever row or transaction type
 * produced it, rather than dropping decimals whenever the amount is a whole
 * number.
 */
export const ACTIVITY_FIAT_FRACTION_DIGITS = 2;

/**
 * Transaction types that participate in the pay flow (deposits, orders,
 * conversions, withdrawals). Token/amount displays inside these confirmations
 * are priced in USD unless the type is also in {@link USER_CURRENCY_TYPES}.
 */
export const PAY_TRANSACTION_TYPES = [
  ...MONEY_ACCOUNT_DEPOSIT_TYPES,
  TransactionType.moneyAccountWithdraw,
  ...PERPS_DEPOSIT_TYPES,
  ...PERPS_DEPOSIT_AND_ORDER_TYPES,
  ...PERPS_WITHDRAW_TYPES,
  TransactionType.predictDeposit,
  TransactionType.predictDepositAndOrder,
  TransactionType.predictKalshiDeposit,
  TransactionType.predictWithdraw,
] as const;

export const RELAY_DEPOSIT_TYPES = [
  TransactionType.relayDeposit,
  TransactionType.musdRelayDeposit,
  TransactionType.perpsRelayDeposit,
  TransactionType.predictRelayDeposit,
];

export const MM_PAY_TRANSACTION_TYPES = [
  ...MONEY_ACCOUNT_DEPOSIT_TYPES,
  TransactionType.moneyAccountWithdraw,
  TransactionType.musdClaim,
  ...PERPS_DEPOSIT_TYPES,
  ...PERPS_DEPOSIT_AND_ORDER_TYPES,
  ...PERPS_WITHDRAW_TYPES,
  TransactionType.predictClaim,
  TransactionType.predictDeposit,
  TransactionType.predictDepositAndOrder,
  TransactionType.predictKalshiDeposit,
  TransactionType.predictWithdraw,
  SOLANA_TEST_TRANSACTION_TYPE,
];

/**
 * Transaction types that require a Pay quote before publishing.
 * These transactions will fail if no quotes are available.
 */
export const QUOTE_REQUIRED_TRANSACTION_TYPES = [
  ...MONEY_ACCOUNT_DEPOSIT_TYPES,
  SOLANA_TEST_TRANSACTION_TYPE,
] as const;

/**
 * MetaMask Pay transaction types that cannot work without a payment token
 * (unless paying with fiat). Confirmation is blocked and publish throws when
 * no payment token is set. Claims and withdraws are excluded because they can
 * legitimately submit without engaging MetaMask Pay.
 */
export const PAY_TOKEN_REQUIRED_TRANSACTION_TYPES = [
  ...PERPS_DEPOSIT_TYPES,
  ...PERPS_DEPOSIT_AND_ORDER_TYPES,
  TransactionType.predictDeposit,
  TransactionType.predictDepositAndOrder,
  TransactionType.predictKalshiDeposit,
  SOLANA_TEST_TRANSACTION_TYPE,
] as const;
