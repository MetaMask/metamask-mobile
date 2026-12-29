import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import type BigNumber from 'bignumber.js';
import type { NeoBankPayoutCurrency } from '@metamask/ramps-controller';
import Engine from '../../../../../core/Engine';
import { useNetworkTier } from '../../../../../hooks/useNetworkTier';
import Logger from '../../../../../util/Logger';
import { useDebouncedValue } from '../../../../hooks/useDebouncedValue';
import type { AmountCheck } from './withdrawAmount';

/** Any amount over the minimum gives the rate. */
const RATE_AMOUNT = '100';
const DEBOUNCE_MS = 300;
const SLOW_DEBOUNCE_MS = 1000;
const STALE_MS = 30_000;

type Quote = { check: 'too_low' } | { check: 'ok'; rate: string };

interface QuoteRequest {
  currency: NeoBankPayoutCurrency;
  isThirdParty: boolean;
}

const fetchQuote = async (
  { currency, isThirdParty }: QuoteRequest,
  amountIn: string,
): Promise<Quote> => {
  try {
    const { rate } =
      await Engine.context.NeoBankService.getWithdrawalQuotePreview({
        destinationCurrency: currency,
        isThirdParty,
        amountIn,
      });
    return { check: 'ok', rate };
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

const useQuote = (request: QuoteRequest, amountIn: string, enabled: boolean) =>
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
    // The service already retries what is worth retrying.
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: STALE_MS,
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
