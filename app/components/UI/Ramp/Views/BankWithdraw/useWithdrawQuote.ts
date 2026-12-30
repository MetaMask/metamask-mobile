import { useCallback, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import BigNumber from 'bignumber.js';
import type {
  NeoBankPayoutCurrency,
  NeoBankWithdrawalQuotePreview,
} from '@metamask/ramps-controller';
import Engine from '../../../../../core/Engine';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import { getHardwareTier } from '../../../../../util/deviceCapability';
import Logger from '../../../../../util/Logger';
import { useDebouncedValue } from '../../../../hooks/useDebouncedValue';
import type { AmountCheck } from './withdrawAmount';

/** Any amount over the minimum gives the rate. */
const RATE_AMOUNT = '100';
const DEBOUNCE_MS = 300;
const SLOW_DEBOUNCE_MS = 1000;
const STALE_MS = 30_000;
const SLOW_REFRESH_MS = 60_000;

export interface WithdrawEstimate {
  /** Payout currency per mUSD. */
  rate: string;
  /** Everything taken from the withdrawal, in mUSD. */
  fee: string;
  /** What arrives, in the payout currency. */
  received: string;
}

type Quote = { check: 'too_low' } | ({ check: 'ok' } & WithdrawEstimate);

interface QuoteRequest {
  currency: NeoBankPayoutCurrency;
  isThirdParty: boolean;
}

const readFee = ({ customer_fees }: NeoBankWithdrawalQuotePreview): string => {
  const fee = (customer_fees as { total?: { amount?: string } } | undefined)
    ?.total?.amount;
  if (!new BigNumber(fee ?? Number.NaN).isFinite()) {
    throw new Error('Withdrawal quote has no readable fee');
  }
  return fee as string;
};

const fetchQuote = async (
  { currency, isThirdParty }: QuoteRequest,
  amountIn: string,
): Promise<Quote> => {
  try {
    const quote = await Engine.context.NeoBankService.getWithdrawalQuotePreview(
      {
        destinationCurrency: currency,
        isThirdParty,
        amountIn,
      },
    );
    return {
      check: 'ok',
      rate: quote.rate,
      fee: readFee(quote),
      received: quote.amount_out.amount,
    };
  } catch (error) {
    if ((error as Error).message?.includes('AMOUNT_TOO_LOW')) {
      return { check: 'too_low' };
    }
    Logger.error(error as Error, {
      tags: { feature: 'bank-withdraw' },
      context: { name: 'useWithdrawQuote' },
    });
    throw error;
  }
};

const useQuote = (
  request: QuoteRequest,
  amountIn: string,
  enabled: boolean,
  {
    refetchInterval = false,
    staleTime = STALE_MS,
  }: { refetchInterval?: number | false; staleTime?: number } = {},
) =>
  useQuery({
    queryKey: [
      'bank-withdraw',
      'quote',
      request.currency,
      request.isThirdParty,
      amountIn,
    ],
    queryFn: async () => fetchQuote(request, amountIn),
    enabled,
    refetchInterval,
    // The service already retries what is worth retrying.
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime,
    gcTime: STALE_MS,
  });

/**
 * MoonPay's rate for a withdrawal, and whether it accepts the amount. The
 * minimum is MoonPay's own and it does not say what it is.
 *
 * @param options - What to quote.
 * @param options.currency - The payout currency.
 * @param options.isThirdParty - Whether the account belongs to someone else.
 * @param options.musd - The mUSD to check, or undefined to only read the rate.
 * @returns The rate, the check of `musd` once there is one, and `retry`.
 */
export const useWithdrawQuote = ({
  currency,
  isThirdParty,
  musd,
}: QuoteRequest & { musd: BigNumber | undefined }): {
  rate: string | undefined;
  check: AmountCheck | undefined;
  hasFailed: boolean;
  retry: () => void;
} => {
  const networkTier = useNetworkTier();
  const isOnline = networkTier !== 'NONE';
  const amount = musd?.toFixed() ?? '';
  const settledAmount = useDebouncedValue(
    amount,
    networkTier === 'SLOW_CELLULAR' ? SLOW_DEBOUNCE_MS : DEBOUNCE_MS,
  );
  const isSettled = amount !== '' && amount === settledAmount;

  const request = { currency, isThirdParty };
  const rateQuery = useQuote(request, RATE_AMOUNT, isOnline);
  const checkQuery = useQuote(
    request,
    settledAmount || RATE_AMOUNT,
    isOnline && isSettled,
  );

  const rate = rateQuery.data?.check === 'ok' ? rateQuery.data.rate : undefined;
  const check = isSettled ? checkQuery.data?.check : undefined;
  const isMissingData = !rate || (isSettled && !check);
  const hasFailed =
    isMissingData &&
    (!isOnline || rateQuery.isError || (isSettled && checkQuery.isError));

  const { refetch: refetchRate } = rateQuery;
  const { refetch: refetchCheck } = checkQuery;
  const retry = useCallback(() => {
    if (!isOnline) {
      return;
    }
    if (!rate) {
      refetchRate().catch(() => undefined);
    }
    if (isSettled && !check) {
      refetchCheck().catch(() => undefined);
    }
  }, [check, isOnline, isSettled, rate, refetchCheck, refetchRate]);

  return { rate, check, hasFailed, retry };
};

/**
 * What a withdrawal costs and what arrives, refreshed while the screen shows.
 * Only an estimate: MoonPay sets the final rate when the mUSD lands.
 *
 * @param options - What to estimate.
 * @param options.currency - The payout currency.
 * @param options.isThirdParty - Whether the account belongs to someone else.
 * @param options.musdAmount - The mUSD to withdraw, as a decimal string.
 * @returns The last estimate, whether it is out of date, and `retry`.
 */
export const useWithdrawEstimate = ({
  currency,
  isThirdParty,
  musdAmount,
}: QuoteRequest & { musdAmount: string }): {
  estimate: WithdrawEstimate | undefined;
  isTooLow: boolean;
  isStale: boolean;
  hasFailed: boolean;
  retry: () => void;
} => {
  const networkTier = useNetworkTier();
  const isOnline = networkTier !== 'NONE';
  const isSlow = networkTier === 'SLOW_CELLULAR' || getHardwareTier() === 'LOW';
  const isFocused = useIsFocused();
  const [hasDisconnected, setHasDisconnected] = useState(false);
  const { data, dataUpdatedAt, isError, refetch } = useQuote(
    { currency, isThirdParty },
    musdAmount,
    isOnline && isFocused,
    {
      refetchInterval: isSlow ? SLOW_REFRESH_MS : STALE_MS,
      // Asks again as soon as the connection is back.
      staleTime: hasDisconnected ? 0 : STALE_MS,
    },
  );
  const estimate = data?.check === 'ok' ? data : undefined;
  const isUnavailable = isError || !isOnline;

  // An estimate from before a disconnection is out of date until the next one.
  const [lastUpdate, setLastUpdate] = useState(dataUpdatedAt);
  if (!isOnline && !hasDisconnected) {
    setHasDisconnected(true);
  }
  if (dataUpdatedAt !== lastUpdate) {
    setLastUpdate(dataUpdatedAt);
    setHasDisconnected(!isOnline);
  }

  const retry = useCallback(() => {
    if (isOnline) {
      refetch().catch(() => undefined);
    }
  }, [isOnline, refetch]);

  return {
    estimate,
    isTooLow: data?.check === 'too_low',
    isStale: Boolean(estimate) && (isUnavailable || hasDisconnected),
    hasFailed: !data && isUnavailable,
    retry,
  };
};
