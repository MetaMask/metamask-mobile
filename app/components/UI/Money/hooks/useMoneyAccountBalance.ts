import { useDispatch, useSelector } from 'react-redux';
import { useEffect, useMemo, useCallback, useState } from 'react';
import { type CanonicalMoneyAccountBalanceResponse } from '@metamask/money-account-balance-service';
import { useQuery } from '@metamask/react-data-query';
import type { UseQueryResult } from '@tanstack/react-query';
import BigNumber from 'bignumber.js';
import { moneyFormatUsd } from '../utils/moneyFormatFiat';
import { selectCurrentCurrency } from '../../../../selectors/currencyRateController';
import { MUSD_DECIMALS } from '../../Earn/constants/musd';
import Engine from '../../../../core/Engine';
import { MONEY_BALANCE_POLL_INTERVAL_MS } from '../constants/polling';
import type { MoneyRefetchInterval } from '../utils/moneyPolling';
import { invalidateMoneyAccountBalanceCaches } from '../utils/invalidateMoneyAccountBalanceCaches';
import {
  FRESH_MONEY_BALANCE_WINDOW_MS,
  getFreshMoneyBalanceOptionsFromLocalFlow,
  getMoneyAccountBalanceQueryKey,
} from '../utils/moneyAccountBalanceQueryKey';
import { selectMoneyAccountDisplayAddress } from '../../../../selectors/moneyAccountLifecycleController';
import {
  getUsableLastLocalFlowConfirmedAt,
  isPersistedMoneyBalanceUsable,
  selectLastKnownMoneyBalance,
  selectLastLocalMoneyFlow,
  setLastKnownMoneyBalance,
  setMoneyAccountRedeemableRaw,
} from '../../../../core/redux/slices/moneyBalance';
import { MOCK_AVAILABLE_MUSD } from '../Views/MoneyBankWithdraw/mockBankWithdraw';

/**
 * Fetches the live exchange rate for the mUSD token.
 * This is necessary when we need the most current rate at runtime (e.g. Money account withdrawal).
 * @returns The live exchange rate for the mUSD token.
 */
export const getLiveVedaVaultExchangeRate = async () =>
  Engine.controllerMessenger
    .call('MoneyAccountBalanceService:getExchangeRate', { staleTime: 0 })
    .then(({ rate }) => rate);

interface UseMoneyAccountBalanceResult {
  moneyBalanceQuery: UseQueryResult<CanonicalMoneyAccountBalanceResponse>;
  isBalanceLoading: boolean;
  isBalanceFetchError: boolean;
  isBalanceUnavailable: boolean;
  /**
   * True when the canonical balance was served from the fallback source
   * (primary source failed and failover succeeded).
   */
  isBalanceDegraded: boolean;
  /** Provenance of the last successful balance: Money API or RPC. */
  balanceSource: 'api' | 'rpc' | undefined;
  /** Whether the last successful balance used the secondary source. */
  usedFallback: boolean;
  lastKnownTotalFiatFormatted: string | undefined;
  refetchBalance: () => Promise<void>;
  tokenTotal: BigNumber | undefined;
  totalFiatFormatted: string | undefined;
  totalFiatRaw: string | undefined;
  withdrawableFiatFormatted: string | undefined;
  withdrawableFiatRaw: string | undefined;
  withdrawableMusd: BigNumber | undefined;
  /**
   * Bare, unprocessed mUSD held outside the vault (`musdBalance` only).
   * This is the only sendable value for the rescue send — never derived from
   * the combined `tokenTotal` or the vmUSD-backed `withdrawableMusd`.
   */
  liquidMusd: BigNumber | undefined;
}

interface UseMoneyAccountBalanceOptions {
  enabled?: boolean;
  refetchInterval?: MoneyRefetchInterval;
}

const useMoneyAccountBalance = ({
  enabled = true,
  refetchInterval = MONEY_BALANCE_POLL_INTERVAL_MS,
}: UseMoneyAccountBalanceOptions = {}): UseMoneyAccountBalanceResult => {
  const dispatch = useDispatch();
  const moneyAccountAddress = useSelector(selectMoneyAccountDisplayAddress);

  const currentCurrency = useSelector(selectCurrentCurrency);
  const lastKnownBalance = useSelector(selectLastKnownMoneyBalance);
  const lastLocalFlow = useSelector(selectLastLocalMoneyFlow);
  // Bumped when the post-confirm fresh window elapses so the query key drops
  // `{ fresh, minBlock }` without waiting for the next 30s poll.
  const [freshWindowGeneration, setFreshWindowGeneration] = useState(0);

  const freshOptions = useMemo(
    () =>
      getFreshMoneyBalanceOptionsFromLocalFlow(
        lastLocalFlow,
        moneyAccountAddress,
      ),
    // freshWindowGeneration forces recomputation when the window timer fires.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional
    [lastLocalFlow, moneyAccountAddress, freshWindowGeneration],
  );

  useEffect(() => {
    const confirmedAt = getUsableLastLocalFlowConfirmedAt(
      lastLocalFlow,
      moneyAccountAddress,
    );
    if (confirmedAt === undefined) {
      return;
    }
    const remaining = confirmedAt + FRESH_MONEY_BALANCE_WINDOW_MS - Date.now();
    if (remaining <= 0) {
      return;
    }
    const timeoutId = setTimeout(() => {
      setFreshWindowGeneration((generation) => generation + 1);
    }, remaining);
    return () => clearTimeout(timeoutId);
  }, [lastLocalFlow, moneyAccountAddress]);

  const moneyBalanceQuery = useQuery({
    queryKey: getMoneyAccountBalanceQueryKey(
      moneyAccountAddress as string,
      freshOptions,
    ),
    enabled: enabled && Boolean(moneyAccountAddress),
    refetchInterval,
  }) as UseQueryResult<CanonicalMoneyAccountBalanceResponse>;

  /**
   * True while the balance query is loading with no cached data (even if stale).
   */
  const isBalanceLoading = moneyBalanceQuery.isLoading;

  /** Any balance fetch failure → full error state. */
  const isBalanceFetchError = moneyBalanceQuery.isError;

  const balanceSource = moneyBalanceQuery.data?.source;
  const usedFallback = moneyBalanceQuery.data?.usedFallback === true;
  const isBalanceDegraded = usedFallback;

  const refetchBalance = useCallback(
    () =>
      enabled && moneyAccountAddress
        ? invalidateMoneyAccountBalanceCaches(moneyAccountAddress)
        : Promise.resolve(),
    [enabled, moneyAccountAddress],
  );

  const {
    tokenTotal,
    totalFiat,
    withdrawableFiat,
    withdrawableMusd,
    liquidMusd,
  } = useMemo(() => {
    // Missing cache is not a zero balance. A new post-confirm query key has
    // no data until the fresh read lands; treating that as 0 flashes $0.00.
    const hasBalanceData = moneyBalanceQuery.data !== undefined;
    const totalDecimal = hasBalanceData
      ? new BigNumber(moneyBalanceQuery.data.totalBalance).shiftedBy(
          -MUSD_DECIMALS,
        )
      : undefined;

    const vmusdDecimal = hasBalanceData
      ? new BigNumber(moneyBalanceQuery.data.vmusdValueInMusd).shiftedBy(
          -MUSD_DECIMALS,
        )
      : undefined;

    // Bare mUSD sitting outside the vault. Sourced only from `musdBalance` —
    // never from the combined total or the vmUSD-backed value — so it is the
    // sole sendable balance for the rescue send.
    const musdDecimal = hasBalanceData
      ? new BigNumber(moneyBalanceQuery.data.musdBalance).shiftedBy(
          -MUSD_DECIMALS,
        )
      : undefined;

    // Undefined while loading, on error, or with no cached data so callers
    // can distinguish that from a genuine zero.
    const computedWithdrawableMusd =
      isBalanceLoading || isBalanceFetchError ? undefined : vmusdDecimal;

    const computedTokenTotal =
      isBalanceLoading || isBalanceFetchError ? undefined : totalDecimal;

    const computedLiquidMusd =
      isBalanceLoading || isBalanceFetchError ? undefined : musdDecimal;

    // mUSD is USD-pegged 1:1, so the dollar value equals the token amount —
    // no conversion rate is needed to show the balance in dollars.
    return {
      tokenTotal: computedTokenTotal,
      totalFiat: computedTokenTotal,
      withdrawableFiat: computedWithdrawableMusd,
      withdrawableMusd: computedWithdrawableMusd,
      liquidMusd: computedLiquidMusd,
    };
  }, [isBalanceLoading, isBalanceFetchError, moneyBalanceQuery.data]);

  const totalFiatFormatted =
    !isBalanceFetchError && totalFiat ? moneyFormatUsd(totalFiat) : undefined;

  const totalFiatRaw =
    !isBalanceFetchError && totalFiat ? totalFiat.toString() : undefined;

  const withdrawableFiatFormatted =
    !isBalanceFetchError && withdrawableFiat
      ? moneyFormatUsd(withdrawableFiat)
      : undefined;

  const withdrawableFiatRaw =
    !isBalanceFetchError && withdrawableFiat
      ? withdrawableFiat.toString()
      : undefined;

  // Persist every successful balance so it can be shown as the "last known"
  // figure (for the current account/currency) the next time the live balance
  // is unavailable — including after an app restart.
  useEffect(() => {
    if (
      enabled &&
      moneyAccountAddress &&
      !isBalanceFetchError &&
      !isBalanceLoading &&
      totalFiatFormatted !== undefined
    ) {
      dispatch(
        setLastKnownMoneyBalance({
          address: moneyAccountAddress,
          value: totalFiatFormatted,
          currency: currentCurrency,
          updatedAt: Date.now(),
        }),
      );
    }
  }, [
    dispatch,
    enabled,
    moneyAccountAddress,
    isBalanceFetchError,
    totalFiatFormatted,
    currentCurrency,
    isBalanceLoading,
  ]);

  // Stash the exact atomic redeemable (vmusdValueInMusd, already raw mUSD) so
  // the transaction-pay resolveSourceAmount callback can read it synchronously
  // from Redux (it runs outside React and cannot use this hook). Only write on
  // a successful fetch, so an error/loading state never clobbers the last known
  // value (mirrors the lastKnownBalance persistence above).
  const withdrawableMusdRaw = moneyBalanceQuery.data?.vmusdValueInMusd;

  useEffect(() => {
    if (!enabled || isBalanceFetchError || isBalanceLoading) {
      return;
    }
    dispatch(
      setMoneyAccountRedeemableRaw(
        moneyAccountAddress && withdrawableMusdRaw
          ? { address: moneyAccountAddress, raw: withdrawableMusdRaw }
          : null,
      ),
    );
  }, [
    dispatch,
    moneyAccountAddress,
    withdrawableMusdRaw,
    enabled,
    isBalanceFetchError,
    isBalanceLoading,
  ]);

  // True whenever there is no fresh balance to show — still loading or a fetch
  // error.
  const isBalanceUnavailable = totalFiatFormatted === undefined;

  // Last successfully fetched balance, but only when it still matches the
  // account and currency in view; otherwise it would be misleading.
  const lastKnownTotalFiatFormatted = isPersistedMoneyBalanceUsable(
    lastKnownBalance,
    { address: moneyAccountAddress, currency: currentCurrency },
  )
    ? lastKnownBalance.value
    : undefined;

  // PROTOTYPE(VBA-withdraw): show the same mock balance the bank withdraw
  // flow lets you send, so Money home and Withdraw always match.
  const prototypeBalance = new BigNumber(MOCK_AVAILABLE_MUSD);
  const prototypeBalanceFormatted = moneyFormatUsd(prototypeBalance);

  return {
    moneyBalanceQuery,
    isBalanceLoading: false,
    isBalanceFetchError: false,
    isBalanceUnavailable: false,
    isBalanceDegraded: false,
    balanceSource,
    usedFallback,
    lastKnownTotalFiatFormatted,
    refetchBalance,
    tokenTotal: prototypeBalance,
    totalFiatFormatted: prototypeBalanceFormatted,
    totalFiatRaw: prototypeBalance.toString(),
    withdrawableFiatFormatted: prototypeBalanceFormatted,
    withdrawableFiatRaw: prototypeBalance.toString(),
    withdrawableMusd: prototypeBalance,
    liquidMusd,
  };
};

export default useMoneyAccountBalance;
