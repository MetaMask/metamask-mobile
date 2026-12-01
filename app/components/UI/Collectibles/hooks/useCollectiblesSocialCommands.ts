import { useLayoutEffect, useMemo, useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import Engine from '../../../../core/Engine';
import type { CollectiblesSocialApiClient } from '../services/clients/CollectiblesSocialApiClient';
import { usePackPartnerAccount } from '../providers/pack-partner/hooks/usePackPartnerAccount';
import { collectiblesDataScope } from '../services/data/queryKeys';
import { useNetworkTier } from '../../../../hooks/useNetworkTier';

type Request<Method extends keyof CollectiblesSocialApiClient> = Parameters<
  CollectiblesSocialApiClient[Method]
>[0];

/** Commands use the current viewer scope; cache policy belongs entirely to the service. */
function useSocialCommand<RequestValue, Result>(
  execute: (scope: string, request: RequestValue) => Promise<Result>,
  targetIdentity = '',
) {
  const online = useNetworkTier() !== 'NONE';
  const account = usePackPartnerAccount();
  const scope = collectiblesDataScope(account);
  const enabled = online && Boolean(account);
  const pending = useRef(new Set<string>());
  const view = useMemo(
    () => [scope, targetIdentity] as const,
    [scope, targetIdentity],
  );
  const activeView = useRef<typeof view | null>(null);
  useLayoutEffect(() => {
    activeView.current = view;
    return (): void => {
      activeView.current = null;
    };
  }, [view]);
  const mutation = useMutation({
    mutationKey: view,
    // Reject offline commands immediately rather than queueing them for reconnect.
    networkMode: 'always',
    retry: false,
    mutationFn: async (request: RequestValue) => {
      if (!enabled) {
        throw new Error(
          'Social is unavailable while offline or without an account.',
        );
      }
      const ensureCurrentView = (): void => {
        if (activeView.current !== view) {
          throw new Error('The Social command view has changed.');
        }
      };
      ensureCurrentView();
      const identity = JSON.stringify(view);
      if (pending.current.has(identity)) {
        throw new Error('A Social command is already pending.');
      }
      pending.current.add(identity);
      try {
        // A write belongs to the view that started it, even after switching away and back.
        return await execute(scope, request).finally(ensureCurrentView);
      } finally {
        pending.current.delete(identity);
      }
    },
  });
  return { ...mutation, enabled };
}

export function useCollectiblesAddComment() {
  return useSocialCommand(async (scope, request: Request<'addComment'>) =>
    Engine.context.CollectiblesSocialApiDataService.addComment(scope, request),
  );
}

export function useCollectiblesSetReaction() {
  return useSocialCommand(async (scope, request: Request<'setReaction'>) =>
    Engine.context.CollectiblesSocialApiDataService.setReaction(scope, request),
  );
}

export function useCollectiblesShareCards() {
  return useSocialCommand(async (scope, request: Request<'shareCards'>) =>
    Engine.context.CollectiblesSocialApiDataService.shareCards(scope, request),
  );
}

export function useCollectiblesFollow(profileId: string) {
  return useSocialCommand(
    async (scope, following: boolean) =>
      Engine.context.CollectiblesSocialApiDataService.setFollow(scope, {
        profileId,
        following,
      }),
    profileId,
  );
}
