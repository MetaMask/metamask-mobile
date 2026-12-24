import { useEffect, useState } from 'react';
import { buildChannel, type LaunchpadTokenEvent } from '@metamask/core-backend';
import type { CaipAssetType } from '@metamask/utils';
import Engine from '../../../../core/Engine';
import { normalizeEvmAssetId } from '../../Bridge/utils/tokenUtils';

/**
 * The launchpad stream's latest readings for the stats this screen shows live.
 *
 * Each field is null until a `stats` event carries a valid value for it, so a
 * consumer can fall back to fetched data field by field.
 */
export interface LaunchpadLiveStats {
  /** Total liquidity in USD, as reported by the launchpad stream. */
  liquidityUsd: number | null;
  /** Number of holders, as reported by the launchpad stream. */
  holderCount: number | null;
}

export interface UseLaunchpadTokenDetailsOptions {
  /** CAIP-19 asset identifier of the launchpad token to track. */
  assetId: string | null;
  /** When false, skips the subscription entirely. */
  enabled: boolean;
}

/**
 * The stream sends numbers as strings. An empty or malformed one is treated as
 * absent rather than zero, so it cannot blank a value we already hold.
 *
 * @param value - Raw liquidity string from a `stats` event.
 * @returns A finite, non-negative number, or null.
 */
const parseLiquidity = (value: string | undefined): number | null => {
  if (value == null || value.trim() === '') {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
};

/**
 * @param value - Raw holder count from a `stats` event.
 * @returns A non-negative integer, or null.
 */
const parseHolderCount = (value: number | undefined): number | null =>
  value !== undefined && Number.isInteger(value) && value >= 0 ? value : null;

/**
 * Folds one batch of launchpad events into the live stats.
 *
 * Events apply in order. A `stats` event only overwrites the fields it carries
 * valid values for, since partial events are normal on this stream. A
 * `migrated` event ends the batch: the token has left its bonding curve, so
 * nothing after it describes the token this stream tracks. The last reading is
 * kept rather than cleared, because clearing would drop the stat bar back to
 * the data fetched when the screen opened, which is older than that reading.
 * Fresh post-migration data comes from the next fetch, when the screen is
 * reopened.
 *
 * Returns `previous` itself when nothing changed, so a state setter bails out
 * of the re-render.
 *
 * @param previous - The live stats before this batch.
 * @param events - The batch, in delivery order.
 * @returns The live stats after this batch.
 */
export const applyLaunchpadEvents = (
  previous: LaunchpadLiveStats | null,
  events: readonly LaunchpadTokenEvent[],
): LaunchpadLiveStats | null => {
  let next = previous;

  for (const event of events) {
    if (event.eventType === 'migrated') {
      break;
    }
    if (event.eventType !== 'stats') {
      continue;
    }

    const liquidityUsd = parseLiquidity(event.liquidity);
    const holderCount = parseHolderCount(event.holderCount);
    if (liquidityUsd == null && holderCount == null) {
      continue;
    }

    next = {
      liquidityUsd: liquidityUsd ?? next?.liquidityUsd ?? null,
      holderCount: holderCount ?? next?.holderCount ?? null,
    };
  }

  if (
    next !== null &&
    previous !== null &&
    next.liquidityUsd === previous.liquidityUsd &&
    next.holderCount === previous.holderCount
  ) {
    return previous;
  }
  return next;
};

type LaunchpadSubscriptionAction =
  | 'LaunchpadTokenDetailsService:subscribe'
  | 'LaunchpadTokenDetailsService:unsubscribe';

/**
 * Fires a subscription action without letting it fail the screen.
 *
 * The messenger throws synchronously when the action is not registered, and
 * the call rejects when the socket is down. Either way the stat bar keeps
 * showing fetched data, so both are swallowed here rather than escaping the
 * effect and unmounting the page.
 *
 * @param action - The subscribe or unsubscribe action.
 * @param assetId - CAIP-19 asset id of the token.
 */
const callSubscriptionAction = (
  action: LaunchpadSubscriptionAction,
  assetId: string,
): void => {
  try {
    Promise.resolve(Engine.controllerMessenger.call(action, { assetId })).catch(
      () => undefined,
    );
  } catch {
    // Non-fatal: see above.
  }
};

/**
 * Streams real-time launchpad stats for a token while its detail page is open.
 *
 * Subscribes to the token's `launchpad-tokens.v1` channel through
 * `LaunchpadTokenDetailsService` on mount and unsubscribes on unmount, the same
 * lifecycle as the OHLCV stream. The messenger listener is attached before the
 * WS subscribe call so the first batch cannot be missed.
 *
 * The live stats reset to null whenever the asset changes or the hook is
 * disabled. Once a `migrated` event arrives, the last values are kept and every
 * later batch is ignored until the screen subscribes again. If the connection
 * drops, the last values are kept, being the freshest reading available.
 *
 * @param options - Subscription options.
 * @param options.assetId - CAIP-19 asset id of the token to track.
 * @param options.enabled - When false, no subscription is created.
 * @returns The latest live stats, or null before the first usable event.
 */
export function useLaunchpadTokenDetails({
  assetId,
  enabled,
}: UseLaunchpadTokenDetailsOptions): LaunchpadLiveStats | null {
  const [liveStats, setLiveStats] = useState<LaunchpadLiveStats | null>(null);

  useEffect(() => {
    if (!enabled || !assetId) {
      return;
    }

    // The gateway acknowledges channels in lowercase and core-backend matches
    // unsubscribes against that list. A checksummed ERC-20 channel would never
    // be unsubscribed and would keep streaming after the page closes.
    const channelAssetId = normalizeEvmAssetId(assetId as CaipAssetType);
    const channel = buildChannel(channelAssetId);
    // Scoped to this subscription, so a new asset or a fresh visit starts over.
    let hasMigrated = false;

    const handleTokenUpdated = (payload: {
      channel: string;
      events: LaunchpadTokenEvent[];
    }): void => {
      if (payload.channel !== channel || hasMigrated) {
        return;
      }
      const { events } = payload;
      setLiveStats((previous) => applyLaunchpadEvents(previous, events));
      hasMigrated = events.some((event) => event.eventType === 'migrated');
    };

    Engine.controllerMessenger.subscribe(
      'LaunchpadTokenDetailsService:tokenUpdated',
      handleTokenUpdated,
    );

    callSubscriptionAction(
      'LaunchpadTokenDetailsService:subscribe',
      channelAssetId,
    );

    return (): void => {
      Engine.controllerMessenger.unsubscribe(
        'LaunchpadTokenDetailsService:tokenUpdated',
        handleTokenUpdated,
      );
      // A failed unsubscribe is left to the service's grace period.
      callSubscriptionAction(
        'LaunchpadTokenDetailsService:unsubscribe',
        channelAssetId,
      );
      setLiveStats(null);
    };
  }, [assetId, enabled]);

  return liveStats;
}
