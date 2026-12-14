import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import BigNumber from 'bignumber.js';
import useMoneyAccountBalance from '../../../../../UI/Money/hooks/useMoneyAccountBalance';
import { floorToCents } from '../../../../../UI/Money/utils/moneyFormatFiat';
import useMoneyVaultApy from '../../../../../UI/Money/hooks/useMoneyVaultApy';
import useMoneyAccountInfo from '../../../../../UI/Money/hooks/useMoneyAccountInfo';
import { selectIsMoneyAccountVisible } from '../../../../../UI/Money/selectors/visibility';
import {
  MONEY_BALANCE_POLL_DEADLINE,
  MONEY_VAULT_POLL_DEADLINE,
} from '../../../../../UI/Money/utils/moneyPolling';
import { useNetworkTier } from '../../../../../../hooks/useNetworkTier';
import { useIsScreenFocused } from '../../../../../../hooks/useIsScreenFocused';
import type { BalanceSlice, FiatConverter, SliceStatus } from '../../types';

export function getMoneySliceStatus({
  isMoneyAccountVisible,
  hasMoneyAccount,
  isBalanceLoading,
  isBalanceFetchError,
  hasTokenTotal,
}: {
  isMoneyAccountVisible: boolean;
  hasMoneyAccount: boolean;
  isBalanceLoading: boolean;
  isBalanceFetchError: boolean;
  hasTokenTotal: boolean;
}): SliceStatus {
  if (!isMoneyAccountVisible || !hasMoneyAccount) {
    return 'ineligible';
  }
  if (isBalanceFetchError) return 'error';
  if (isBalanceLoading || !hasTokenTotal) return 'loading';
  return 'ready';
}

export function useMoneySlice(toUserCurrency: FiatConverter): BalanceSlice {
  const { isMoneyAccountFeatureEnabled, hasMoneyAccount } =
    useMoneyAccountInfo();
  const isMoneyAccountAvailable = useSelector(selectIsMoneyAccountVisible);
  const isFocused = useIsScreenFocused();
  const networkTier = useNetworkTier();
  const shouldPoll = isFocused && networkTier !== 'NONE';
  const vaultRefetchInterval = shouldPoll ? MONEY_VAULT_POLL_DEADLINE : false;
  const { tokenTotal, isBalanceLoading, isBalanceFetchError } =
    useMoneyAccountBalance({
      enabled: isMoneyAccountFeatureEnabled,
      refetchInterval: shouldPoll ? MONEY_BALANCE_POLL_DEADLINE : false,
    });
  const { apyPercent, vaultApyQuery } = useMoneyVaultApy({
    enabled: isMoneyAccountFeatureEnabled,
    baseVaultRefetchInterval: vaultRefetchInterval,
    positionsRefetchInterval: vaultRefetchInterval,
  });
  const hasNonZeroBalance = tokenTotal?.isZero() === false;
  const isMoneyAccountVisible =
    isMoneyAccountAvailable ||
    (isMoneyAccountFeatureEnabled && hasMoneyAccount && hasNonZeroBalance);
  const moneyStatus = getMoneySliceStatus({
    isMoneyAccountVisible,
    hasMoneyAccount,
    isBalanceLoading,
    isBalanceFetchError,
    hasTokenTotal: tokenTotal !== undefined,
  });

  // Floor after conversion so the homepage never shows more than the balance.
  const converted =
    moneyStatus === 'ready'
      ? toUserCurrency(tokenTotal?.toNumber() ?? 0)
      : undefined;
  const convertedValue =
    converted === undefined
      ? undefined
      : floorToCents(new BigNumber(converted)).toNumber();
  const status =
    moneyStatus === 'ready' && convertedValue === undefined
      ? 'error'
      : moneyStatus;
  const valueFiat = status === 'ready' ? (convertedValue ?? 0) : 0;
  const apyLoading = isMoneyAccountVisible && vaultApyQuery.isLoading;
  const visibleApyPercent =
    isMoneyAccountVisible && !apyLoading && apyPercent !== undefined
      ? apyPercent
      : undefined;

  return useMemo(
    () => ({
      key: 'money',
      isVisible: isMoneyAccountVisible,
      valueFiat,
      status,
      apyPercent: visibleApyPercent,
      apyLoading,
    }),
    [apyLoading, isMoneyAccountVisible, status, valueFiat, visibleApyPercent],
  );
}
