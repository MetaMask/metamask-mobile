import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  blockListOptions,
  changeSocialBlock,
  useSocialReady,
  useSocialScope,
} from '#app/core/Social';
import { SocialEntryReportReason } from '#app/components/UI/SocialFeed/reportReasons';

export interface UseTraderBlockResult {
  isBlocked: boolean;
  /**
   * Resolves `true` when the block was recorded.
   * Pass a report category to store it on the block.
   */
  block: (reason?: string) => Promise<boolean>;
  /** Resolves `true` when the block was removed. */
  unblock: () => Promise<boolean>;
}

/**
 * Block state for one trader, keyed by Clicker `profileId` (UUID).
 *
 * The initial state is read from the viewer's fully paginated blocked-profile
 * list. Writes flip an optimistic override that rolls back on failure and is
 * dropped once the refetched list agrees with it.
 *
 * @param profileId - Trader profile id; `undefined` until the profile loads.
 * @returns Block state and block/unblock actions.
 */
export const useTraderBlock = (
  profileId: string | undefined,
): UseTraderBlockResult => {
  const scope = useSocialScope();
  const ready = useSocialReady();
  const client = useQueryClient();
  const { data } = useQuery({
    ...blockListOptions('profiles', scope),
    enabled: Boolean(profileId) && ready,
  });
  const override = data?.changes.find((change) => change.id === profileId);

  const write = useCallback(
    async (nextBlocked: boolean, reason?: string): Promise<boolean> => {
      if (
        !ready ||
        !profileId ||
        reason === SocialEntryReportReason.Impersonation
      ) {
        return false;
      }
      return changeSocialBlock(
        client,
        nextBlocked
          ? { block: { profileId, ...(reason && { reason }) } }
          : { unblock: { profileId } },
        scope,
      ).catch(() => false);
    },
    [client, profileId, ready, scope],
  );

  const block = useCallback((reason?: string) => write(true, reason), [write]);
  const unblock = useCallback(() => write(false), [write]);

  return {
    isBlocked:
      override?.blocked ??
      Boolean(profileId && data?.serverIds?.includes(profileId)),
    block,
    unblock,
  };
};

export default useTraderBlock;
