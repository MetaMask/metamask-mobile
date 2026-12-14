import { useMemo } from 'react';
import { useSelector } from 'react-redux';
import useMoneyAccountBalance from '../../../../../UI/Money/hooks/useMoneyAccountBalance';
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
  isBalanceFetchError,
  hasTokenTotal,
  hasCachedTotal,
}: {
  isMoneyAccountVisible: boolean;
  hasMoneyAccount: boolean;
  isBalanceFetchError: boolean;
  hasTokenTotal: boolean;
  hasCachedTotal: boolean;
}): SliceStatus {
  if (!isMoneyAccountVisible || !hasMoneyAccount) {
    return 'ineligible';
  }
  if (hasTokenTotal || hasCachedTotal) return 'ready';
  if (isBalanceFetchError) return 'error';
  return 'loading';
}

export function useMoneySlice(toUserCurrency: FiatConverter): BalanceSlice {
  const { isMoneyAccountFeatureEnabled, hasMoneyAccount } =
    useMoneyAccountInfo();
  const isMoneyAccountAvailable = useSelector(selectIsMoneyAccountVisible);
  const isFocused = useIsScreenFocused();
  const networkTier = useNetworkTier();
  const shouldPoll = isFocused && networkTier !== 'NONE';
  const vaultRefetchInterval = shouldPoll ? MONEY_VAULT_POLL_DEADLINE : false;
  const { tokenTotal, isBalanceFetchError, lastKnownTotalFiat } =
    useMoneyAccountBalance({
      enabled: isMoneyAccountFeatureEnabled,
      refetchInterval: shouldPoll ? MONEY_BALANCE_POLL_DEADLINE : false,
    });
  const { apyPercent, apySource, vaultApyQuery } = useMoneyVaultApy({
    enabled: isMoneyAccountFeatureEnabled,
    baseVaultRefetchInterval: vaultRefetchInterval,
    positionsRefetchInterval: vaultRefetchInterval,
  });
  const hasNonZeroBalance =
    tokenTotal?.isZero() === false || (lastKnownTotalFiat ?? 0) > 0;
  const isBalanceUnknown =
    tokenTotal === undefined &&
    lastKnownTotalFiat === undefined &&
    !isBalanceFetchError;
  const isMoneyAccountVisible =
    isMoneyAccountAvailable ||
    (isMoneyAccountFeatureEnabled &&
      hasMoneyAccount &&
      (hasNonZeroBalance || isBalanceUnknown));
  const moneyStatus = getMoneySliceStatus({
    isMoneyAccountVisible,
    hasMoneyAccount,
    isBalanceFetchError,
    hasTokenTotal: tokenTotal !== undefined,
    hasCachedTotal: lastKnownTotalFiat !== undefined,
  });

  const balanceValue = tokenTotal?.toNumber() ?? lastKnownTotalFiat;
  const convertedValue =
    moneyStatus === 'ready' ? toUserCurrency(balanceValue ?? 0) : undefined;
  const status =
    moneyStatus === 'ready' && convertedValue === undefined
      ? 'error'
      : moneyStatus;
  const valueFiat = status === 'ready' ? (convertedValue ?? 0) : 0;
  const valueSource =
    tokenTotal !== undefined
      ? 'live'
      : lastKnownTotalFiat !== undefined
        ? 'cached'
        : 'none';
  const apyLoading =
    isMoneyAccountVisible &&
    apyPercent === undefined &&
    vaultApyQuery.isLoading;
  const visibleApyPercent =
    isMoneyAccountVisible && !apyLoading && apyPercent !== undefined
      ? apyPercent
      : undefined;

  return useMemo(
    () => ({
      key: 'money',
      isVisible: isMoneyAccountVisible,
      valueFiat,
      valueSource,
      status,
      apyPercent: visibleApyPercent,
      apyLoading,
      apySource: visibleApyPercent !== undefined ? apySource : undefined,
    }),
    [
      apyLoading,
      apySource,
      isMoneyAccountVisible,
      status,
      valueFiat,
      valueSource,
      visibleApyPercent,
    ],
  );
}
