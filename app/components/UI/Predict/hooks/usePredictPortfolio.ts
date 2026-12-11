import { useCallback, useMemo } from 'react';
import {
  POLYMARKET_EDGE_BLOCK_STATUS,
  PolymarketEdgeBlockedError,
} from '../providers/polymarket/edgeBlock';
import {
  PredictPositionStatus,
  type AccountState,
  type PredictPosition,
} from '../types';
import { isActionableClaimablePosition } from '../utils/positions';
import { usePredictAccountState } from './usePredictAccountState';
import { usePredictBalance } from './usePredictBalance';
import { usePredictClaim } from './usePredictClaim';
import { usePredictDeposit } from './usePredictDeposit';
import { usePredictEdgeBlocked } from './usePredictEdgeBlocked';
import { usePredictPositions } from './usePredictPositions';
import { usePredictWithdraw } from './usePredictWithdraw';

const PNL_DISPLAY_THRESHOLD = 0.01;
const EMPTY_POSITIONS: PredictPosition[] = [];

const sumCurrentValue = (positions: PredictPosition[]) =>
  positions.reduce((sum, position) => sum + position.currentValue, 0);

export interface PredictPortfolioModel {
  activePositions: PredictPosition[];
  actionableClaimablePositions: PredictPosition[];
  accountStateError: Error | null;
  availableBalance: number;
  balanceError: Error | null;
  claim: ReturnType<typeof usePredictClaim>['claim'];
  claimableAmount: number;
  claimablePositionCount: number;
  claimablePositions: PredictPosition[];
  claimablePositionsError: Error | null;
  deposit: ReturnType<typeof usePredictDeposit>['deposit'];
  error: Error | null;
  hasClaimableWinnings: boolean;
  isBalanceLoading: boolean;
  isClaimPending: boolean;
  isDepositPending: boolean;
  isLoading: boolean;
  isOpenPositionsLoading: boolean;
  isPositionsLoading: boolean;
  isRefreshing: boolean;
  openPositionCount: number;
  openPositions: PredictPosition[];
  openPositionsError: Error | null;
  openPositionsValue: number;
  portfolioValue: number;
  positionsBadgeCount: number;
  /** Refreshes the portfolio and rejects if a required query fails. */
  refetch: () => Promise<void>;
  showPnlLine: boolean;
  showUnrealizedPnl: boolean;
  totalUnrealizedPnlAmount: number;
  totalUnrealizedPnlPercent?: number;
  walletType?: AccountState['walletType'];
  withdraw: ReturnType<typeof usePredictWithdraw>['withdraw'];
  withdrawTransaction: ReturnType<
    typeof usePredictWithdraw
  >['withdrawTransaction'];
}

interface UsePredictPortfolioOptions {
  enabled?: boolean;
  livePriceUpdates?: boolean;
}

const getPositionsPnl = (positions: PredictPosition[]) => {
  const totals = positions.reduce(
    (acc, position) => ({
      currentValue: acc.currentValue + position.currentValue,
      initialValue: acc.initialValue + position.initialValue,
    }),
    { currentValue: 0, initialValue: 0 },
  );
  const amount = totals.currentValue - totals.initialValue;

  return {
    amount,
    percent:
      totals.initialValue > 0
        ? (amount / totals.initialValue) * 100
        : undefined,
  };
};

export function usePredictPortfolio({
  enabled = true,
  livePriceUpdates = true,
}: UsePredictPortfolioOptions = {}): PredictPortfolioModel {
  // Keep balance enabled so on-chain collateral stays visible during an edge
  // block, while pausing Polymarket API reads (positions, account state)
  // until the latch expires.
  const isEdgeBlocked = usePredictEdgeBlocked();
  const polymarketApiEnabled = enabled && !isEdgeBlocked;
  // Pausing positions queries avoids 451 retries, but callers (Predict tab,
  // positions view) still need to know positions could not be loaded.
  const edgeBlockedError = useMemo(
    () =>
      enabled && isEdgeBlocked
        ? new PolymarketEdgeBlockedError(POLYMARKET_EDGE_BLOCK_STATUS)
        : null,
    [enabled, isEdgeBlocked],
  );

  const {
    data: availableBalance = 0,
    isLoading: isBalanceLoading,
    isRefetching: isBalanceRefetching,
    error: balanceError,
    refetch: refetchBalance,
  } = usePredictBalance({ enabled });

  const activePositionsQuery = usePredictPositions({
    claimable: false,
    enabled: polymarketApiEnabled,
    livePriceUpdates,
  });
  const claimablePositionsQuery = usePredictPositions({
    claimable: true,
    enabled: polymarketApiEnabled,
  });

  const activePositions = activePositionsQuery.data ?? EMPTY_POSITIONS;
  const claimablePositions = claimablePositionsQuery.data ?? EMPTY_POSITIONS;
  const refetchActivePositions = activePositionsQuery.refetch;
  const refetchClaimablePositions = claimablePositionsQuery.refetch;
  const openPositions = useMemo(
    () =>
      activePositions.filter(
        (position) => position.status === PredictPositionStatus.OPEN,
      ),
    [activePositions],
  );
  const actionableClaimablePositions = useMemo(
    () => claimablePositions.filter(isActionableClaimablePosition),
    [claimablePositions],
  );
  const openPositionsValue = useMemo(
    () => sumCurrentValue(openPositions),
    [openPositions],
  );
  const claimableAmount = useMemo(
    () => sumCurrentValue(actionableClaimablePositions),
    [actionableClaimablePositions],
  );
  const portfolioValue =
    availableBalance + openPositionsValue + claimableAmount;

  const hasOpenPositions = openPositions.length > 0;
  const { claim, isClaimPending } = usePredictClaim();
  const { deposit, isDepositPending } = usePredictDeposit();
  const { withdraw, withdrawTransaction } = usePredictWithdraw();

  const accountStateQuery = usePredictAccountState({
    enabled: polymarketApiEnabled && portfolioValue > 0,
  });
  const refetchAccountState = accountStateQuery.refetch;
  const totalUnrealizedPnl = useMemo(
    () => getPositionsPnl(openPositions),
    [openPositions],
  );

  const totalUnrealizedPnlAmount = hasOpenPositions
    ? totalUnrealizedPnl.amount
    : 0;
  const totalUnrealizedPnlPercent = hasOpenPositions
    ? totalUnrealizedPnl.percent
    : undefined;
  const openPositionCount = openPositions.length;
  const claimablePositionCount = actionableClaimablePositions.length;
  const positionsBadgeCount = openPositionCount + claimablePositionCount;
  const isOpenPositionsLoading = activePositionsQuery.isLoading;
  const isPositionsLoading =
    isOpenPositionsLoading || claimablePositionsQuery.isLoading;
  const showUnrealizedPnl =
    Math.abs(totalUnrealizedPnlAmount) >= PNL_DISPLAY_THRESHOLD;

  const refetch = useCallback(async () => {
    const [balance, activePositionsResult, claimablePositionsResult] =
      await Promise.allSettled([
        refetchBalance(),
        refetchActivePositions(),
        // Both positions observers share a query key. Join the refresh started
        // above instead of canceling it and masking its result.
        refetchClaimablePositions({ cancelRefetch: false }),
        refetchAccountState(),
      ]);

    for (const result of [
      balance,
      activePositionsResult,
      claimablePositionsResult,
    ]) {
      if (result.status === 'rejected') {
        throw result.reason;
      }
      if (result.value.isError) {
        throw result.value.error;
      }
    }
  }, [
    refetchBalance,
    refetchActivePositions,
    refetchClaimablePositions,
    refetchAccountState,
  ]);

  return {
    activePositions,
    actionableClaimablePositions,
    accountStateError: accountStateQuery.error ?? null,
    availableBalance,
    balanceError,
    claim,
    claimableAmount,
    claimablePositionCount,
    claimablePositions,
    claimablePositionsError: claimablePositionsQuery.error ?? edgeBlockedError,
    deposit,
    error:
      balanceError ??
      activePositionsQuery.error ??
      claimablePositionsQuery.error ??
      edgeBlockedError,
    hasClaimableWinnings: actionableClaimablePositions.length > 0,
    isBalanceLoading,
    isClaimPending,
    isDepositPending,
    isLoading: isBalanceLoading || isPositionsLoading,
    isOpenPositionsLoading,
    isPositionsLoading,
    isRefreshing:
      isBalanceRefetching ||
      activePositionsQuery.isRefetching ||
      claimablePositionsQuery.isRefetching ||
      accountStateQuery.isRefetching,
    openPositionCount,
    openPositions,
    openPositionsError: activePositionsQuery.error ?? edgeBlockedError,
    openPositionsValue,
    portfolioValue,
    positionsBadgeCount,
    refetch,
    showPnlLine: showUnrealizedPnl,
    showUnrealizedPnl,
    totalUnrealizedPnlAmount,
    totalUnrealizedPnlPercent,
    walletType: accountStateQuery.data?.walletType,
    withdraw,
    withdrawTransaction,
  };
}
