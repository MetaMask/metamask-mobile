import { createSelector } from 'reselect';
import Routes from '../../../../../constants/navigation/Routes';
import Engine from '../../../../../core/Engine';
import type { RootState } from '../../../../../reducers';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import {
  selectRampsControllerState,
  selectUsableVbaAutoramp,
} from '../../../../../selectors/rampsController';
import Logger from '../../../../../util/Logger';
import { selectVbaOfframpMarket } from '../VirtualBankAccount/vbaMarket';
import {
  getBankWithdrawReadiness,
  getPayoutCurrency,
  selectBankWithdrawReadiness,
  type BankWithdrawReadiness,
  type BankWithdrawUnavailableReason,
} from './bankWithdrawReadiness';
import { BankWithdrawRoutes } from './routes';

/**
 * How the Move funds "Withdraw to bank" row renders.
 *
 * - `enabled`: the market serving the user is open and they have a VBA.
 * - `coming-soon`: anything else, the disabled row shown before rollout.
 */
export type BankWithdrawEntryVisibility = 'enabled' | 'coming-soon';

/**
 * The first release is for users who already have a VBA. MoonPay itself only
 * needs an active customer with a payout ability, so this condition is a
 * product choice that can be dropped on its own.
 */
export const selectBankWithdrawEntryVisibility = createSelector(
  [selectVbaOfframpMarket, selectUsableVbaAutoramp],
  (market, usableVbaAutoramp): BankWithdrawEntryVisibility =>
    market && usableVbaAutoramp ? 'enabled' : 'coming-soon',
);

/** Where the bank withdrawal entry leads. */
export type BankWithdrawDestination =
  | { to: 'amount'; accountId: string }
  | { to: 'accounts' }
  | { to: 'recipient-sheet' }
  | { to: 'unavailable-sheet'; reason: BankWithdrawUnavailableReason };

/**
 * Where the entry leads for a readiness. A state that never loaded opens the
 * saved accounts, which show their own loading and error states.
 *
 * @param readiness - From `selectBankWithdrawReadiness`.
 * @returns The destination, or undefined to stay put.
 */
export const getBankWithdrawDestination = (
  readiness: BankWithdrawReadiness,
): BankWithdrawDestination | undefined => {
  switch (readiness.status) {
    case 'ready':
      return readiness.accountId
        ? { to: 'amount', accountId: readiness.accountId }
        : { to: 'accounts' };
    case 'add-account':
      return { to: 'recipient-sheet' };
    case 'payout-unavailable':
      return { to: 'unavailable-sheet', reason: readiness.reason };
    case 'loading':
      return { to: 'accounts' };
    default:
      return undefined;
  }
};

/**
 * Opens the destination of the bank withdrawal entry.
 *
 * @param navigation - Navigation of the screen the entry was tapped on.
 * @param destination - From `resolveBankWithdrawDestination`.
 */
export const navigateToBankWithdraw = (
  navigation: AppNavigationProp,
  destination: BankWithdrawDestination,
): void => {
  switch (destination.to) {
    case 'amount':
      navigation.navigate(Routes.RAMP.BANK_WITHDRAW, {
        screen: BankWithdrawRoutes.AMOUNT,
        params: { accountId: destination.accountId },
      });
      return;
    case 'accounts':
      navigation.navigate(Routes.RAMP.BANK_WITHDRAW, {
        screen: BankWithdrawRoutes.ACCOUNTS,
        params: { recipient: 'own' },
      });
      return;
    case 'recipient-sheet':
      navigation.navigate(Routes.MONEY.MODALS.ROOT, {
        screen: Routes.MONEY.MODALS.BANK_WITHDRAW_RECIPIENT_SHEET,
      });
      return;
    case 'unavailable-sheet':
      navigation.navigate(Routes.MONEY.MODALS.ROOT, {
        screen: Routes.MONEY.MODALS.BANK_WITHDRAW_UNAVAILABLE_SHEET,
        params: { reason: destination.reason },
      });
  }
};

/**
 * Finds where the entry leads, loading the withdraw state first when it has
 * not loaded yet. Routing needs the saved accounts and abilities only, so a
 * failed limit does not change the destination.
 *
 * @param getState - Reads the store the screen renders from.
 * @returns The destination, or undefined to stay put.
 */
export const resolveBankWithdrawDestination = async (
  getState: () => RootState,
): Promise<BankWithdrawDestination | undefined> => {
  const readiness = selectBankWithdrawReadiness(getState());
  const currency = getPayoutCurrency(
    selectVbaOfframpMarket(getState())?.currency,
  );
  if (readiness.status !== 'loading' || !currency) {
    return getBankWithdrawDestination(readiness);
  }
  let isLoaded = false;
  try {
    const { failed } = await Engine.context.RampsController.loadWithdrawalState(
      {
        payoutCurrencies: [currency],
      },
    );
    isLoaded = !failed.includes('accounts') && !failed.includes('abilities');
  } catch (error) {
    Logger.error(error as Error, {
      tags: { feature: 'bank-withdraw' },
      context: { name: 'resolveBankWithdrawDestination' },
    });
  }
  const state = getState();
  return getBankWithdrawDestination(
    getBankWithdrawReadiness({
      market: selectVbaOfframpMarket(state),
      usableVbaAutoramp: selectUsableVbaAutoramp(state),
      withdrawState: selectRampsControllerState(state),
      isLoaded,
    }),
  );
};
