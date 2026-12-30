import { useSelector } from 'react-redux';
import useMoneyAccountBalance from './useMoneyAccountBalance';
import { selectIsMoneyAccountVisible } from '../selectors/visibility';

export interface UseMoneyAccountFundedOptions {
  /**
   * Extra gate for surfaces that only need the funded decision once the wallet
   * would otherwise look empty. Defaults to true.
   */
  enabled?: boolean;
}

export interface UseMoneyAccountFundedResult {
  /** The account holds a positive Money balance. */
  isMoneyFunded: boolean;
  /** The Money balance read has not resolved yet, so an empty decision would be premature. */
  isMoneyBalanceLoading: boolean;
}

/**
 * Whether the account holds value in Money.
 *
 * Money sits outside the account group, so `selectIsAccountGroupFunded` — and
 * every wallet-home empty state built on it — reports an empty wallet for an
 * account funded only through Money. Wallet-home surfaces combine this signal
 * with the account-group balance so a Money-funded wallet is not sent back
 * through "fund your wallet".
 *
 * Shares `useMoneyAccountBalance`'s query cache but does not poll: the funded
 * decision is a one-shot read, refreshed by the Money flow's cache invalidation.
 */
export const useMoneyAccountFunded = ({
  enabled = true,
}: UseMoneyAccountFundedOptions = {}): UseMoneyAccountFundedResult => {
  const isMoneyAccountVisible = useSelector(selectIsMoneyAccountVisible);
  const isEnabled = enabled && isMoneyAccountVisible;
  const { tokenTotal, isBalanceLoading } = useMoneyAccountBalance({
    enabled: isEnabled,
    refetchInterval: false,
  });

  return {
    isMoneyFunded: isEnabled && (tokenTotal?.gt(0) ?? false),
    isMoneyBalanceLoading: isEnabled && isBalanceLoading,
  };
};

export default useMoneyAccountFunded;
