import BigNumber from 'bignumber.js';
import { IconName } from '@metamask/design-system-react-native';
import { strings } from '../../../../../locales/i18n';
import type { AccountsApiActivity } from '../types/moneyActivity';
import type { MoneyTransactionDisplayInfo } from '../hooks/useMoneyTransactionDisplayInfo';
import { moneyFormatUsd } from './moneyFormatFiat';
import type { CardTransaction } from '../../../../core/Engine/controllers/card-controller/provider-types';
import { formatCardAmount } from '../../Card/utils/cardTransactionAmount';
import { isUnsuccessfulCardTransactionStatus } from '../../Card/utils/cardTransactionDisplayInfo';

const KIND_LABEL_KEY: Record<AccountsApiActivity['kind'], string> = {
  card: 'money.transaction.purchase',
  cashback: 'money.transaction.musd_back',
  refund: 'money.transaction.refund',
  subscription: 'money.transaction.membership',
  subscription_refund: 'money.transaction.membership_refund',
  bank_transfer: 'money.transaction.deposited',
};

const KIND_DESCRIPTION_KEY: Record<AccountsApiActivity['kind'], string> = {
  card: 'money.transaction.card',
  cashback: 'money.transaction.card',
  refund: 'money.transaction.card',
  subscription: 'money.transaction.metamask',
  subscription_refund: 'money.transaction.metamask',
  bank_transfer: 'money.transaction.bank_transfer',
};

const KIND_ICON: Record<AccountsApiActivity['kind'], IconName> = {
  card: IconName.Card,
  cashback: IconName.Card,
  refund: IconName.Card,
  subscription: IconName.Tag,
  subscription_refund: IconName.Tag,
  bank_transfer: IconName.Add,
};

interface ResolvedAccountsApiAmount {
  /** Big amount for the details screen: the signed dollar line or a placeholder. */
  primaryAmount: string;
  /**
   * Signed dollar line for the activity list, e.g. "-$6.57". Empty while the
   * valuation is pending or unavailable.
   */
  dollarAmount: string;
  isAmountPending: boolean;
}

/**
 * Card and cashback rows prefer a historical or approximate valuation over
 * the raw settlement amount. Refunds and bank transfers ignore that valuation
 * and use the settlement amount.
 */
function resolveAccountsApiAmount(
  activity: AccountsApiActivity,
): ResolvedAccountsApiAmount {
  const isIncoming =
    activity.kind === 'cashback' ||
    activity.kind === 'refund' ||
    activity.kind === 'subscription_refund' ||
    activity.kind === 'bank_transfer';
  const sign = isIncoming ? '+' : '-';
  const displayAmount =
    activity.kind === 'card' ||
    activity.kind === 'cashback' ||
    activity.kind === 'subscription'
      ? activity.displayAmount
      : undefined;
  const usdValue =
    displayAmount &&
    (displayAmount.type === 'historical' ||
      displayAmount.type === 'approximate')
      ? new BigNumber(displayAmount.value).shiftedBy(-displayAmount.decimals)
      : new BigNumber(activity.amount).shiftedBy(-activity.token.decimals);
  const approximatePrefix = displayAmount?.type === 'approximate' ? '≈' : '';
  const amountUnavailable =
    displayAmount?.type === 'unavailable'
      ? strings('money.api_activity_details.amount_unavailable')
      : undefined;
  const isAmountPending = displayAmount?.type === 'pending';
  const hasDollarAmount = amountUnavailable === undefined && !isAmountPending;
  const dollarAmount = hasDollarAmount
    ? `${approximatePrefix}${sign}${moneyFormatUsd(usdValue.abs())}`
    : '';

  return {
    primaryAmount:
      dollarAmount || (isAmountPending ? '—' : (amountUnavailable ?? '')),
    dollarAmount,
    isAmountPending,
  };
}

function withCardEnrichment(
  base: MoneyTransactionDisplayInfo,
  enrichment: CardTransaction,
): MoneyTransactionDisplayInfo {
  // originalAmount is the merchant-currency amount from the Card provider.
  const original = enrichment.originalAmount;
  const secondaryAmount =
    original && original.currency.toUpperCase() !== 'USD'
      ? formatCardAmount(original, enrichment.isDebit)
      : '';

  return {
    ...base,
    description: enrichment.merchant?.name ?? base.description,
    fiatAmount: secondaryAmount,
    // A declined or reversed purchase can still settle on-chain, so the
    // Accounts-API row is indistinguishable from a successful spend — the
    // data service only sees the transfer. The card provider holds the real
    // outcome, so let the enrichment override the status.
    status: isUnsuccessfulCardTransactionStatus(enrichment.status)
      ? 'failed'
      : base.status,
  };
}

/**
 * Full presentation for an Accounts API activity. The transaction details
 * screen reads `primaryAmount` and `fiatAmount` from here. The activity list
 * uses {@link accountsApiActivityListDisplayInfo} so the row shows dollars only.
 */
export function accountsApiActivityDisplayInfo(
  activity: AccountsApiActivity,
  enrichment?: CardTransaction,
): MoneyTransactionDisplayInfo {
  const isIncoming =
    activity.kind === 'cashback' ||
    activity.kind === 'refund' ||
    activity.kind === 'subscription_refund' ||
    activity.kind === 'bank_transfer';
  const { primaryAmount, dollarAmount, isAmountPending } =
    resolveAccountsApiAmount(activity);
  const displayAmount =
    activity.kind === 'card' ||
    activity.kind === 'cashback' ||
    activity.kind === 'subscription'
      ? activity.displayAmount
      : undefined;

  const base: MoneyTransactionDisplayInfo = {
    description: strings(KIND_DESCRIPTION_KEY[activity.kind]),
    label: strings(KIND_LABEL_KEY[activity.kind]),
    primaryAmount,
    fiatAmount: activity.kind === 'card' ? '' : dollarAmount,
    isIncoming,
    icon: KIND_ICON[activity.kind],
    status: 'confirmed',
    showPrimaryAmount:
      activity.kind === 'bank_transfer' || displayAmount !== undefined,
    isPrimaryAmountPending: isAmountPending,
    isFiatAmountMuted:
      activity.kind === 'bank_transfer' ||
      (displayAmount !== undefined && activity.kind === 'card'),
  };

  if (activity.kind !== 'card' || !enrichment) {
    return base;
  }

  return withCardEnrichment(base, enrichment);
}

/**
 * Activity-list presentation for an Accounts API row.
 *
 * The Money activity list is a neobanking ledger: one dollar amount per row,
 * with the same sign and colour as other inflows and outflows. Any
 * merchant-currency secondary line stays on
 * {@link accountsApiActivityDisplayInfo} for the details screen.
 */
export function accountsApiActivityListDisplayInfo(
  activity: AccountsApiActivity,
  enrichment?: CardTransaction,
): MoneyTransactionDisplayInfo {
  const details = accountsApiActivityDisplayInfo(activity, enrichment);
  const { dollarAmount } = resolveAccountsApiAmount(activity);

  if (!dollarAmount) {
    // A pending or unavailable valuation has no USD figure yet. Drop any
    // merchant-currency amount enrichment put on the details fiat line so the
    // list shows only the placeholder.
    return {
      ...details,
      fiatAmount: '',
      isFiatAmountMuted: false,
    };
  }

  return {
    ...details,
    fiatAmount: dollarAmount,
    showPrimaryAmount: false,
    isFiatAmountMuted: false,
    isPrimaryAmountPending: false,
  };
}
