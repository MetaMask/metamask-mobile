import { queryOptions } from '@tanstack/react-query';
import Engine from '../../../../core/Engine';
import type { CardRefundWindowPreview } from '../../../../core/Engine/controllers/card-controller/types';

/** card-api caches a 200 for a minute; asking more often gains nothing. */
export const REFUND_WINDOW_STALE_TIME_MS = 60_000;

export const refundWindowKeys = {
  all: () => ['card', 'refund-window'] as const,
  preview: () => [...refundWindowKeys.all(), 'preview'] as const,
};

/**
 * The cashback waiting for the end of the subscription's refund window
 * (CARD-788). The controller never throws and returns null when the block
 * must stay hidden, so there is nothing to retry.
 */
export const refundWindowPreviewOptions = ({ enabled }: { enabled: boolean }) =>
  queryOptions({
    queryKey: refundWindowKeys.preview(),
    queryFn: async (): Promise<CardRefundWindowPreview | null> =>
      Engine.context.CardController.getRefundWindowPreview(),
    enabled,
    staleTime: REFUND_WINDOW_STALE_TIME_MS,
    retry: false,
  });
