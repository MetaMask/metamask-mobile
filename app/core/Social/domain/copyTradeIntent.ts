import type {
  CopyTradeExecution,
  CreateCopyTradeIntentOptions,
} from '../client/types/copyTrade';

/**
 * Social post a trade is being copied from. Threaded from the feed into the
 * trade surfaces so they can record a copy-trade intent on submit.
 */
export interface CopyTradeOrigin {
  /** Comment (Call) id of the post. */
  commentId: string;
  /** Perps market symbol of the post; only an order on this market counts. */
  asset?: string;
  /**
   * Social trader id of the post's author. Analytics only; the copy-trade
   * intent is keyed by `commentId`.
   */
  authorId?: string;
}

export interface CopyTradeIntent {
  origin: CopyTradeOrigin;
  caip10: string;
  execution: CopyTradeExecution;
}

export const buildCopyTradeIntentOptions = ({
  origin,
  caip10,
  execution,
}: CopyTradeIntent): CreateCopyTradeIntentOptions => ({
  origin: { kind: 'comment', id: origin.commentId },
  copierAccount: { caip10 },
  execution,
});
