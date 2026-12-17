import { useRef } from 'react';
import { useMutation, type UseMutationResult } from '@tanstack/react-query';
import Engine from '../../../../../../core/Engine';
import { useNetworkTier } from '../../../../../../hooks/useNetworkTier';
import type { CollectiblesController } from '../../../controllers/CollectiblesController';
import { createPackPartnerError } from '../services/errors';

type Command =
  | 'generatePack'
  | 'completePacks'
  | 'sellCard'
  | 'sellCards'
  | 'prepareIndexedOpening';
type Request<Method extends Command> = Parameters<
  CollectiblesController[Method]
>[0];

type CommandMutation<Method extends Command> = UseMutationResult<
  Awaited<ReturnType<CollectiblesController[Method]>>,
  Error,
  Request<Method>
>;

/**
 * Suppress repeated presses in this view; never queue or retry financial commands.
 * Cross-view/remount deduplication belongs to the controller-owned provider:
 * completePacks shares a run per account + batch/memo, sellCard per account + card.
 */
export function usePackPartnerCommand<Input, Output>(
  execute: (request: Input) => Promise<Output>,
): UseMutationResult<Output, Error, Input> {
  const offline = useNetworkTier() === 'NONE';
  const pending = useRef(false);
  return useMutation({
    retry: false,
    networkMode: 'always',
    mutationFn: async (request: Input) => {
      if (offline)
        throw createPackPartnerError({
          code: 'NETWORK_ERROR',
          retryable: false,
        });
      if (pending.current)
        throw createPackPartnerError({
          code: 'COMMAND_PENDING',
          retryable: false,
        });
      pending.current = true;
      try {
        return await execute(request);
      } finally {
        pending.current = false;
      }
    },
  });
}

/** Prepare the selected offer and return its memo before the user authorizes payment. */
export function usePreparePackPartnerPurchase(): CommandMutation<'generatePack'> {
  return usePackPartnerCommand(async (request: Request<'generatePack'>) =>
    Engine.context.CollectiblesController.generatePack(request),
  );
}

/** Restore an indexed paid pack after its buyer chooses to open it. */
export function usePrepareIndexedOpening(): CommandMutation<'prepareIndexedOpening'> {
  return usePackPartnerCommand(
    async (request: Request<'prepareIndexedOpening'>) =>
      Engine.context.CollectiblesController.prepareIndexedOpening(request),
  );
}

/** Complete the reviewed single-pack or multipack purchase for its original account. */
export function useCompletePackPartnerPurchase(): CommandMutation<'completePacks'> {
  return usePackPartnerCommand(async (request: Request<'completePacks'>) =>
    Engine.context.CollectiblesController.completePacks(request),
  );
}

/** Redeem a single card for its confirmed minimum refund in USDC base units. */
export function usePackPartnerSellCard(): CommandMutation<'sellCard'> {
  return usePackPartnerCommand(async (request: Request<'sellCard'>) =>
    Engine.context.CollectiblesController.sellCard(request),
  );
}

/** Redeem a batch using the individually confirmed card cardIds and minimum refunds. */
export function usePackPartnerSellCards(): CommandMutation<'sellCards'> {
  return usePackPartnerCommand(async (request: Request<'sellCards'>) =>
    Engine.context.CollectiblesController.sellCards(request),
  );
}
