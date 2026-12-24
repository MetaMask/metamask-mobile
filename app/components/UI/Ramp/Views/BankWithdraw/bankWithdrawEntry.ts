import { createSelector } from 'reselect';
import {
  getWithdrawableAccounts,
  type NeoBankPayoutCurrency,
} from '@metamask/ramps-controller';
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
import { BankWithdrawRoutes, type BankWithdrawRecipient } from './routes';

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

/** A screen or sheet outside Move funds that the bank withdrawal opens. */
export type BankWithdrawScreen =
  | { to: 'amount'; accountId: string }
  | { to: 'accounts'; recipient: BankWithdrawRecipient }
  | {
      to: 'add-account';
      recipient: BankWithdrawRecipient;
      currency: NeoBankPayoutCurrency;
    }
  | { to: 'unavailable-sheet'; reason: BankWithdrawUnavailableReason };

/**
 * Where the bank withdrawal entry leads. `recipient` is the choice of whose
 * account it goes to, shown inside the Move funds sheet.
 */
export type BankWithdrawDestination = { to: 'recipient' } | BankWithdrawScreen;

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
      return { to: 'recipient' };
    case 'payout-unavailable':
      return { to: 'unavailable-sheet', reason: readiness.reason };
    case 'loading':
      return { to: 'accounts', recipient: 'own' };
    default:
      return undefined;
  }
};

/**
 * Where picking a recipient leads. One own account that can be paid skips the
 * list. An account of someone else is always picked from the list, so money is
 * never sent to another person by default.
 *
 * @param state - Redux state with the withdraw state loaded.
 * @param recipient - Whose account the withdrawal goes to.
 * @returns The screen, or undefined when no open market serves the user.
 */
export const getBankWithdrawRecipientDestination = (
  state: RootState,
  recipient: BankWithdrawRecipient,
): BankWithdrawScreen | undefined => {
  const currency = getPayoutCurrency(selectVbaOfframpMarket(state)?.currency);
  if (!currency) {
    return undefined;
  }
  const { withdrawalAccounts = [], withdrawalAutoramps = [] } =
    selectRampsControllerState(state) ?? {};
  const isThirdParty = recipient === 'someone_else';
  const accounts = withdrawalAccounts.filter(
    (account) =>
      account.currency === currency && account.isThirdParty === isThirdParty,
  );
  if (accounts.length === 0) {
    return { to: 'add-account', recipient, currency };
  }
  const [withdrawable] = getWithdrawableAccounts(accounts, withdrawalAutoramps);
  return !isThirdParty && accounts.length === 1 && withdrawable
    ? { to: 'amount', accountId: withdrawable.account.id }
    : { to: 'accounts', recipient };
};

/**
 * Opens a screen or sheet of the bank withdrawal.
 *
 * @param navigation - Navigation of the screen the entry was tapped on.
 * @param destination - The screen to open.
 */
export const navigateToBankWithdraw = (
  navigation: AppNavigationProp,
  destination: BankWithdrawScreen,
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
        params: { recipient: destination.recipient },
      });
      return;
    case 'add-account':
      navigation.navigate(Routes.RAMP.BANK_WITHDRAW, {
        screen:
          destination.currency === 'BRL'
            ? BankWithdrawRoutes.ADD_PIX_RECIPIENT
            : BankWithdrawRoutes.ADD_US_ACCOUNT,
        params: { recipient: destination.recipient },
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
