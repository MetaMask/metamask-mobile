import { createSelector } from 'reselect';
import {
  getWithdrawalPayoutReadiness,
  type NeoBankCustomerAbilities,
  type NeoBankPayoutCurrency,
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
 * Whether this user can withdraw to a bank account.
 *
 * - `not-eligible`: no open withdrawal market serves the user's location.
 * - `no-vba`: the first release is for users with a VBA only.
 * - `loading`: the withdraw state has not loaded yet.
 * - `payout-unavailable`: MoonPay's payout ability is not active.
 * - `ready`: MoonPay can pay out to an account of their own.
 */
export type BankWithdrawReadiness =
  | { status: 'not-eligible' }
  | { status: 'no-vba' }
  | { status: 'loading' }
  | { status: 'payout-unavailable'; reason: BankWithdrawUnavailableReason }
  | { status: 'ready' };

interface WithdrawState {
  vbaCustomerAbilities?: NeoBankCustomerAbilities | null;
  withdrawalStateFetchedAt?: number | null;
}

/**
 * Reads whether this user can withdraw to a bank account.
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
  const abilities = withdrawState?.vbaCustomerAbilities;
  if (!abilities || !isLoaded) {
    return { status: 'loading' };
  }
  const payout = getWithdrawalPayoutReadiness(abilities, currency);
  return payout === 'active'
    ? { status: 'ready' }
    : { status: 'payout-unavailable', reason: payout };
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

/** MoonPay turns on payouts to other people's accounts separately. */
export const selectCanWithdrawToSomeoneElse = createSelector(
  [selectVbaOfframpMarket, selectRampsControllerState],
  (market, rampsState): boolean => {
    const currency = getPayoutCurrency(market?.currency);
    const abilities = rampsState?.vbaCustomerAbilities;
    if (!currency || !abilities) {
      return false;
    }
    return (
      getWithdrawalPayoutReadiness(abilities, currency, {
        thirdParty: true,
      }) === 'active'
    );
  },
);
