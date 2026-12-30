import type { QuickBuyTarget, QuickBuyTradeMode } from '../../../UI/QuickBuy';
import type { CopyTradeOrigin } from '../../../../util/social/copyTradeIntent';
import type {
  SocialPostPerpsPreview,
  SocialPostTradePreview,
} from '../SocialPostComposerView/SocialPostComposerView.types';
import type { SocialEventSource } from '../analytics/socialEvents';

export type PostTradeShareStatus = 'pending' | 'complete' | 'failed';

/**
 * `share` asks a user with a social profile to post the trade.
 * `create_profile` asks a user without one to create a profile.
 */
export type PostTradeShareVariant = 'share' | 'create_profile';

/**
 * Screen that opened Quick Buy. Try again reopens only that screen, because
 * several Social screens can stay mounted at once.
 */
export const PostTradeShareOwner = {
  socialV1Feed: 'social-v1-feed',
  socialV1Profile: 'social-v1-profile',
  socialPost: 'social-post',
  traderPosition: 'trader-position',
  tokenDetails: 'token-details',
} as const;

export type PostTradeShareOwnerId =
  (typeof PostTradeShareOwner)[keyof typeof PostTradeShareOwner];

interface PostTradeShareSessionBase {
  sessionId: string;
  status: PostTradeShareStatus;
  variant: PostTradeShareVariant;
  pairLabel?: string;
  tradeInFlightChain?: string;
  reopenRequested: boolean;
  /**
   * Social Screen Viewed source for the share sheet and composer.
   * Set from the trade that opened the session.
   */
  analyticsSource?: SocialEventSource;
}

export interface SpotPostTradeShareSession extends PostTradeShareSessionBase {
  product: 'spot';
  transactionHash?: string;
  target: QuickBuyTarget;
  preview: SocialPostTradePreview;
  tradeMode: QuickBuyTradeMode;
  /** Post copied by the submitted swap. */
  copyTradeOrigin?: CopyTradeOrigin;
  /** True when the submitted swap matches the side being copied. */
  isCopyTrade?: boolean;
  /** Original sheet attribution, even if the submitted swap was reversed. */
  copyTradeEntry?: { tradeMode: QuickBuyTradeMode; origin?: CopyTradeOrigin };
  /** Trader copied by this swap. Restored when Try again reopens Quick Buy. */
  traderAddress?: string;
  /** Screen that should reopen Quick Buy after a failure. */
  owner?: string;
}

export interface PerpsPostTradeShareSession extends PostTradeShareSessionBase {
  product: 'perps';
  /** Hyperliquid order id. Absent until the exchange accepts the order. */
  orderId?: string;
  preview: SocialPostPerpsPreview;
}

export type PostTradeShareSession =
  | SpotPostTradeShareSession
  | PerpsPostTradeShareSession;

type BeginSpotPostTradeShareSession = Omit<
  SpotPostTradeShareSession,
  'reopenRequested' | 'sessionId' | 'status' | 'product' | 'variant'
> & {
  status?: PostTradeShareStatus;
  product?: 'spot';
  variant?: PostTradeShareVariant;
};

type BeginPerpsPostTradeShareSession = Omit<
  PerpsPostTradeShareSession,
  'reopenRequested' | 'sessionId' | 'status' | 'product' | 'variant'
> & {
  status?: PostTradeShareStatus;
  product: 'perps';
  variant?: PostTradeShareVariant;
};

export type BeginPostTradeShareSession =
  | BeginSpotPostTradeShareSession
  | BeginPerpsPostTradeShareSession;

export interface PostTradeShareSessionPatch {
  status?: PostTradeShareStatus;
  pairLabel?: string;
  tradeInFlightChain?: string;
  transactionHash?: string;
  orderId?: string;
  preview?: SocialPostTradePreview | SocialPostPerpsPreview;
}

export interface PostTradeShareReopen {
  target: QuickBuyTarget;
  copyTradeOrigin?: CopyTradeOrigin;
  tradeMode: QuickBuyTradeMode;
  isCopyTrade?: boolean;
  copyTradeMode?: QuickBuyTradeMode;
  /** Trader the original Quick Buy was copying. Restored on Try again. */
  traderAddress?: string;
}

type Listener = () => void;

const STORE_GLOBAL_KEY = '__mmPostTradeShareSession__';

interface StoreState {
  session: PostTradeShareSession | null;
  listeners: Set<Listener>;
  /** Mounted screens able to reopen Quick Buy, ref-counted per owner. */
  reopenOwners: Map<string, number>;
}

const bootstrap = (): StoreState => ({
  session: null,
  listeners: new Set(),
  reopenOwners: new Map(),
});

const globalScope = globalThis as unknown as Record<string, StoreState>;
const state: StoreState = globalScope[STORE_GLOBAL_KEY] ?? bootstrap();
state.reopenOwners ??= new Map();
globalScope[STORE_GLOBAL_KEY] = state;
let nextSessionId = 0;

const notify = () => {
  state.listeners.forEach((listener) => listener());
};

export const subscribePostTradeShareSession = (
  listener: Listener,
): (() => void) => {
  state.listeners.add(listener);
  return () => {
    state.listeners.delete(listener);
  };
};

export const getPostTradeShareSession = (): PostTradeShareSession | null =>
  state.session;

export const beginPostTradeShareSession = (
  session: BeginPostTradeShareSession,
): string => {
  const sessionId = String(nextSessionId++);
  const status = session.status ?? 'pending';
  const variant = session.variant ?? 'share';
  if (session.product === 'perps') {
    state.session = {
      ...session,
      product: 'perps',
      sessionId,
      status,
      variant,
      reopenRequested: false,
    };
  } else {
    state.session = {
      ...session,
      product: 'spot',
      sessionId,
      status,
      variant,
      reopenRequested: false,
    };
  }
  notify();
  return sessionId;
};

export const patchPostTradeShareSession = (
  sessionId: string,
  patch: PostTradeShareSessionPatch,
): boolean => {
  if (!state.session || state.session.sessionId !== sessionId) {
    return false;
  }
  const current = state.session;
  if (current.product === 'perps') {
    state.session = {
      ...current,
      ...patch,
      product: 'perps',
      preview:
        patch.preview && 'product' in patch.preview
          ? patch.preview
          : current.preview,
    };
  } else {
    state.session = {
      ...current,
      ...patch,
      product: 'spot',
      preview:
        patch.preview && !('product' in patch.preview)
          ? patch.preview
          : current.preview,
    };
  }
  notify();
  return true;
};

export const clearPostTradeShareSession = (): void => {
  state.session = null;
  notify();
};

export const requestPostTradeShareReopen = (): void => {
  if (!state.session) {
    return;
  }
  state.session = { ...state.session, reopenRequested: true };
  notify();
};

/**
 * Marks `owner` as able to reopen Quick Buy until the returned function runs.
 * The sheet offers Try again only while the session's owner is registered.
 */
export const registerPostTradeShareReopenOwner = (
  owner: string,
): (() => void) => {
  state.reopenOwners.set(owner, (state.reopenOwners.get(owner) ?? 0) + 1);
  notify();
  let isRegistered = true;
  return () => {
    if (!isRegistered) {
      return;
    }
    isRegistered = false;
    const count = (state.reopenOwners.get(owner) ?? 0) - 1;
    if (count > 0) {
      state.reopenOwners.set(owner, count);
    } else {
      state.reopenOwners.delete(owner);
    }
    notify();
  };
};

export const hasPostTradeShareReopenOwner = (owner: string): boolean =>
  state.reopenOwners.has(owner);

export const consumePostTradeShareReopen = (): PostTradeShareReopen | null => {
  if (!state.session?.reopenRequested || state.session.product !== 'spot') {
    return null;
  }
  const {
    target,
    copyTradeOrigin,
    tradeMode,
    traderAddress,
    isCopyTrade,
    copyTradeEntry,
  } = state.session;
  state.session = null;
  notify();
  return {
    target,
    tradeMode,
    traderAddress,
    copyTradeOrigin: copyTradeEntry?.origin ?? copyTradeOrigin,
    isCopyTrade: copyTradeEntry ? true : isCopyTrade,
    ...(copyTradeEntry && { copyTradeMode: copyTradeEntry.tradeMode }),
  };
};
