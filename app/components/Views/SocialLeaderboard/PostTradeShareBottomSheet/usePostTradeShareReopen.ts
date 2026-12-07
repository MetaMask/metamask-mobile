import { useEffect } from 'react';
import {
  consumePostTradeShareReopen,
  getPostTradeShareSession,
  registerPostTradeShareReopenOwner,
  subscribePostTradeShareSession,
  type PostTradeShareOwnerId,
  type PostTradeShareReopen,
} from './postTradeShareSession';

/**
 * Reopens Quick Buy when the post-trade failure CTA fires for `owner`.
 *
 * Other mounted Social screens ignore the retry. The session is consumed only
 * by the screen that started the swap.
 */
export const usePostTradeShareReopen = (
  onReopen: (retry: PostTradeShareReopen) => void,
  owner?: PostTradeShareOwnerId,
): void => {
  useEffect(() => {
    if (!owner) {
      return undefined;
    }
    const unregister = registerPostTradeShareReopenOwner(owner);
    const unsubscribe = subscribePostTradeShareSession(() => {
      const session = getPostTradeShareSession();
      if (
        !session?.reopenRequested ||
        session.product !== 'spot' ||
        session.owner !== owner
      ) {
        return;
      }
      const reopened = consumePostTradeShareReopen();
      if (reopened) {
        onReopen(reopened);
      }
    });
    return () => {
      unsubscribe();
      unregister();
    };
  }, [onReopen, owner]);
};
