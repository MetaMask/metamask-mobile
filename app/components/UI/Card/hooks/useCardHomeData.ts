import { useCallback, useEffect, useMemo } from 'react';
import { useSelector } from 'react-redux';
import Engine from '../../../../core/Engine';
import Logger from '../../../../util/Logger';
import { areAddressesEqual } from '../../../../util/address';
import { selectLastLocalMoneyFlow } from '../../../../core/redux/slices/moneyBalance';
import {
  selectCardHomeData,
  selectCardHomeDataStatus,
  selectCardPrimaryToken,
  selectCardAvailableTokens,
  selectCardFundingTokens,
  selectIsCardAuthenticated,
  selectCardHomeDataFetchedThisSession,
} from '../../../../selectors/cardController';
import { getAssetBalanceKey } from '../util/getAssetBalanceKey';
import { useAssetBalances } from './useAssetBalances';
import { ensureCardFundingTokensImported } from '../util/ensureCardFundingTokensImported';
import { useEnsureCardNetworkExists } from './useEnsureCardNetworkExists';
import type { CardFundingTokenWithBalance } from '../types';

// A persisted Money confirmation outlives the process. Comparing it with a
// watermark that starts at 0 would force-fetch on every launch, including for
// a deposit from days ago, and that forced fetch shows a loading state.
// Only a confirmation from this process can still be ahead of card data.
export const cardMoneySyncSessionStartedAt = Date.now();

const CARD_MONEY_SYNC_MAX_ATTEMPTS = 3;

// Shared across mounted Card surfaces. A screen opened after the deposit still
// forces one refresh, and two mounted surfaces do not each refresh.
let lastSyncedMoneyFlowAt = 0;
let inFlightMoneyFlowAt = 0;

/** Clears the watermark so unit tests don't leak a confirmed flow across cases. */
export const resetMoneyFlowCardSyncForTests = (): void => {
  lastSyncedMoneyFlowAt = 0;
  inFlightMoneyFlowAt = 0;
};

const refreshCardHomeForMoneyFlow = (confirmedAt: number): void => {
  if (
    confirmedAt < cardMoneySyncSessionStartedAt ||
    confirmedAt <= lastSyncedMoneyFlowAt ||
    confirmedAt <= inFlightMoneyFlowAt
  ) {
    return;
  }
  // Recorded before the request resolves so a second mounted surface does not
  // start its own refresh. Moved to the synced watermark only after success,
  // so a failed refresh is tried again.
  inFlightMoneyFlowAt = confirmedAt;
  const run = async (): Promise<void> => {
    let lastError: unknown;
    for (let attempt = 0; attempt < CARD_MONEY_SYNC_MAX_ATTEMPTS; attempt++) {
      try {
        await Engine.context.CardController.fetchCardHomeData({ force: true });
        lastSyncedMoneyFlowAt = Math.max(lastSyncedMoneyFlowAt, confirmedAt);
        return;
      } catch (error) {
        lastError = error;
      }
    }
    Logger.error(
      lastError instanceof Error ? lastError : new Error(String(lastError)),
      'useCardHomeData: money flow card refresh failed',
    );
  };
  run()
    .catch((error: unknown) => {
      Logger.error(
        error instanceof Error ? error : new Error(String(error)),
        'useCardHomeData: money flow card refresh failed',
      );
    })
    .finally(() => {
      if (inFlightMoneyFlowAt === confirmedAt) {
        inFlightMoneyFlowAt = 0;
      }
    });
};

export const useCardHomeData = () => {
  const data = useSelector(selectCardHomeData);
  const status = useSelector(selectCardHomeDataStatus);
  const primaryTokenRaw = useSelector(selectCardPrimaryToken);
  const availableTokensRaw = useSelector(selectCardAvailableTokens);
  const fundingTokensRaw = useSelector(selectCardFundingTokens);
  const isCardAuthenticated = useSelector(selectIsCardAuthenticated);
  const fetchedThisSession = useSelector(selectCardHomeDataFetchedThisSession);
  const lastLocalMoneyFlow = useSelector(selectLastLocalMoneyFlow);
  const { ensureNetworkExists } = useEnsureCardNetworkExists();

  // A confirmed Money deposit or withdrawal moves funds the card can spend, but
  // card home data keeps its own 60s cache. Force one refresh per confirmation
  // so the spending limit (the live cap) and the provider balance catch up.
  // The provider balance is what the user sees when the card is linked to a
  // Money account that is not on this device.
  useEffect(() => {
    if (!isCardAuthenticated || !primaryTokenRaw?.isMoneyAccountEntry) {
      return;
    }
    if (typeof lastLocalMoneyFlow !== 'object' || lastLocalMoneyFlow === null) {
      return;
    }
    const { address, confirmedAt } = lastLocalMoneyFlow;
    if (
      !primaryTokenRaw.walletAddress ||
      !areAddressesEqual(address, primaryTokenRaw.walletAddress) ||
      !Number.isFinite(confirmedAt)
    ) {
      return;
    }
    refreshCardHomeForMoneyFlow(confirmedAt);
  }, [isCardAuthenticated, lastLocalMoneyFlow, primaryTokenRaw]);

  // Logged-out cardholders no longer have a dashboard, so there is nothing
  // to fetch until a provider session exists.
  useEffect(() => {
    if (
      isCardAuthenticated &&
      (status === 'idle' || status === 'error' || !fetchedThisSession)
    ) {
      Engine.context.CardController.fetchCardHomeData();
    }
  }, [isCardAuthenticated, status, fetchedThisSession]);

  const refetch = useCallback(() => {
    if (!isCardAuthenticated) {
      return Promise.resolve();
    }
    return Engine.context.CardController.fetchCardHomeData({ force: true });
  }, [isCardAuthenticated]);

  // One useAssetBalances call covering all known card tokens, deduplicated by key.
  const tokensForBalanceLookup = useMemo(() => {
    const seen = new Set<string>();
    return [
      ...(primaryTokenRaw ? [primaryTokenRaw] : []),
      ...availableTokensRaw,
      ...fundingTokensRaw,
    ].filter((token) => {
      const key = getAssetBalanceKey(token);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [primaryTokenRaw, availableTokensRaw, fundingTokensRaw]);

  useEffect(() => {
    ensureCardFundingTokensImported(
      tokensForBalanceLookup,
      ensureNetworkExists,
    );
  }, [tokensForBalanceLookup, ensureNetworkExists]);

  const balanceMap = useAssetBalances(tokensForBalanceLookup);

  // Merge balance info into enriched token objects.
  const primaryToken = useMemo((): CardFundingTokenWithBalance | null => {
    if (!primaryTokenRaw) return null;
    const info = balanceMap.get(getAssetBalanceKey(primaryTokenRaw));
    return {
      ...primaryTokenRaw,
      asset: info?.asset,
      balanceFiat: info?.balanceFiat,
      balanceFormatted: info?.balanceFormatted,
      rawFiatNumber: info?.rawFiatNumber,
      rawTokenBalance: info?.rawTokenBalance,
      isUnavailable: info?.isUnavailable,
    };
  }, [primaryTokenRaw, balanceMap]);

  const availableTokens = useMemo(
    (): CardFundingTokenWithBalance[] =>
      availableTokensRaw.map((token) => {
        const info = balanceMap.get(getAssetBalanceKey(token));
        return {
          ...token,
          asset: info?.asset,
          balanceFiat: info?.balanceFiat,
          balanceFormatted: info?.balanceFormatted,
          rawFiatNumber: info?.rawFiatNumber,
          rawTokenBalance: info?.rawTokenBalance,
          isUnavailable: info?.isUnavailable,
        };
      }),
    [availableTokensRaw, balanceMap],
  );

  const fundingTokens = useMemo(
    (): CardFundingTokenWithBalance[] =>
      fundingTokensRaw.map((token) => {
        const info = balanceMap.get(getAssetBalanceKey(token));
        return {
          ...token,
          asset: info?.asset,
          balanceFiat: info?.balanceFiat,
          balanceFormatted: info?.balanceFormatted,
          rawFiatNumber: info?.rawFiatNumber,
          rawTokenBalance: info?.rawTokenBalance,
          isUnavailable: info?.isUnavailable,
        };
      }),
    [fundingTokensRaw, balanceMap],
  );

  const hasData = data !== null;

  // Idle with no session never starts a fetch. Treating it as loading left
  // the signed-out identity-review layout on a skeleton instead of the card.
  const isAwaitingHomeData =
    isCardAuthenticated &&
    !hasData &&
    (status === 'loading' || status === 'idle');

  return {
    data,
    isLoading: isAwaitingHomeData,
    isRefreshing: hasData && status === 'loading',
    isError: !hasData && status === 'error',
    refetch,
    primaryToken,
    availableTokens,
    fundingTokens,
    balanceMap,
  };
};
