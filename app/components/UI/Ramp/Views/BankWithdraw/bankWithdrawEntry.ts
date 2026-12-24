import { createSelector } from 'reselect';
import Routes from '../../../../../constants/navigation/Routes';
import type { AppNavigationProp } from '../../../../../core/NavigationService/types';
import { selectUsableVbaAutoramp } from '../../../../../selectors/rampsController';
import { selectVbaOfframpMarket } from '../VirtualBankAccount/vbaMarket';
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

/**
 * Opens the bank withdrawal flow from a Money surface.
 *
 * @param navigation - Navigation of the screen the entry was tapped on.
 */
export const openBankWithdrawEntry = (navigation: AppNavigationProp): void => {
  navigation.navigate(Routes.RAMP.BANK_WITHDRAW, {
    screen: BankWithdrawRoutes.ACCOUNTS,
    params: { recipient: 'own' },
  });
};
