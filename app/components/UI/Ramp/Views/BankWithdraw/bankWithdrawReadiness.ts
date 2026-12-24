import { createSelector } from 'reselect';
import {
  getWithdrawableAccounts,
  getWithdrawalPayoutReadiness,
  type NeoBankCustomerAbilities,
  type NeoBankPayoutCurrency,
  type WithdrawalAccount,
  type WithdrawalAutoramp,
} from '@metamask/ramps-controller';
import {
  selectRampsControllerState,
  selectUsableVbaAutoramp,
} from '../../../../../selectors/rampsController';
import { selectVbaOfframpMarket } from '../VirtualBankAccount/vbaMarket';

const PAYOUT_CURRENCIES: ReadonlySet<string> = new Set(['USD', 'BRL']);

/**
 * The payout currency of a withdrawal market, or undefined for a market whose
 * currency cannot be paid out to a bank.
 *
 * @param currency - The market's currency.
 * @returns The payout currency, if any.
 */
export const getPayoutCurrency = (
  currency: string | undefined,
): NeoBankPayoutCurrency | undefined =>
  currency && PAYOUT_CURRENCIES.has(currency)
    ? (currency as NeoBankPayoutCurrency)
    : undefined;

/** Why a user with a VBA cannot withdraw yet, from MoonPay's payout abilities. */
export type BankWithdrawUnavailableReason =
  | 'pending'
  | 'blocked'
  | 'unavailable';

/**
 * Where a bank withdrawal can go for this user.
 *
 * - `not-eligible`: no open withdrawal market serves the user's location.
 * - `no-vba`: the first release is for users with a VBA only.
 * - `loading`: the withdraw state has not loaded yet.
 * - `payout-unavailable`: MoonPay's payout ability is not active.
 * - `add-account`: no own account saved in the market's currency.
 * - `ready`: with `accountId` when one own account can be paid now, so the
 * account list is skipped; otherwise the list.
 */
export type BankWithdrawReadiness =
  | { status: 'not-eligible' }
  | { status: 'no-vba' }
  | { status: 'loading' }
  | { status: 'payout-unavailable'; reason: BankWithdrawUnavailableReason }
  | { status: 'add-account' }
  | { status: 'ready'; accountId?: string };

interface WithdrawState {
  vbaCustomerAbilities?: NeoBankCustomerAbilities | null;
  withdrawalAccounts?: WithdrawalAccount[];
  withdrawalAutoramps?: WithdrawalAutoramp[];
  withdrawalStateFetchedAt?: number | null;
}

/**
 * Reads where a bank withdrawal can go for this user.
 *
 * @param inputs - Inputs of the rule.
 * @param inputs.market - The open withdrawal market serving the user.
 * @param inputs.usableVbaAutoramp - The user's VBA, if any.
 * @param inputs.withdrawState - `RampsController` state.
 * @param inputs.isLoaded - Whether the saved accounts and abilities are from a
 * withdraw load. Abilities alone may come from the deposit flow.
 * @returns The readiness.
 */
export const getBankWithdrawReadiness = ({
  market,
  usableVbaAutoramp,
  withdrawState,
  isLoaded,
}: {
  market: { currency: string } | undefined;
  usableVbaAutoramp: object | undefined;
  withdrawState: WithdrawState | undefined;
  isLoaded: boolean;
}): BankWithdrawReadiness => {
  const currency = getPayoutCurrency(market?.currency);
  if (!currency) {
    return { status: 'not-eligible' };
  }
  if (!usableVbaAutoramp) {
    return { status: 'no-vba' };
  }
  const {
    vbaCustomerAbilities: abilities,
    withdrawalAccounts = [],
    withdrawalAutoramps = [],
  } = withdrawState ?? {};
  if (!abilities || !isLoaded) {
    return { status: 'loading' };
  }
  const payout = getWithdrawalPayoutReadiness(abilities, currency);
  if (payout !== 'active') {
    return { status: 'payout-unavailable', reason: payout };
  }
  const ownAccounts = withdrawalAccounts.filter(
    (account) => !account.isThirdParty && account.currency === currency,
  );
  if (ownAccounts.length === 0) {
    return { status: 'add-account' };
  }
  const withdrawable = getWithdrawableAccounts(
    ownAccounts,
    withdrawalAutoramps,
  );
  return ownAccounts.length === 1 && withdrawable.length === 1
    ? { status: 'ready', accountId: withdrawable[0].account.id }
    : { status: 'ready' };
};

export const selectBankWithdrawReadiness = createSelector(
  [selectVbaOfframpMarket, selectUsableVbaAutoramp, selectRampsControllerState],
  (market, usableVbaAutoramp, rampsState): BankWithdrawReadiness =>
    getBankWithdrawReadiness({
      market,
      usableVbaAutoramp,
      withdrawState: rampsState,
      isLoaded: Boolean(rampsState?.withdrawalStateFetchedAt),
    }),
);
