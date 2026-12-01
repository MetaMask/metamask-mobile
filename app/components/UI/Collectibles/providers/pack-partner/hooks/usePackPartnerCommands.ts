import { useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import Engine from '../../../../../../core/Engine';
import { useNetworkTier } from '../../../../../../hooks/useNetworkTier';
import type { CollectiblesController } from '../../../controllers/CollectiblesController';
import { createPackPartnerError } from '../services/errors';

type Command = 'generatePack' | 'completePacks' | 'sellCard' | 'sellCards';
type Request<Method extends Command> = Parameters<
  CollectiblesController[Method]
>[0];

/** A user confirmation may run once. Reconnection must never replay it. */
function usePackPartnerCommand<Input, Output>(
  execute: (request: Input) => Promise<Output>,
) {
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
        throw new Error('A Pack Partner command is already pending.');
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
export function usePreparePackPartnerPurchase() {
  return usePackPartnerCommand(async (request: Request<'generatePack'>) =>
    Engine.context.CollectiblesController.generatePack(request),
  );
}

/** Complete the reviewed single-pack or multipack purchase for its original account. */
export function useCompletePackPartnerPurchase() {
  return usePackPartnerCommand(async (request: Request<'completePacks'>) =>
    Engine.context.CollectiblesController.completePacks(request),
  );
}

/** Redeem a single card for its confirmed minimum refund in USDC base units. */
export function usePackPartnerSellCard() {
  return usePackPartnerCommand(async (request: Request<'sellCard'>) =>
    Engine.context.CollectiblesController.sellCard(request),
  );
}

/** Redeem a batch using the individually confirmed card mints and minimum refunds. */
export function usePackPartnerSellCards() {
  return usePackPartnerCommand(async (request: Request<'sellCards'>) =>
    Engine.context.CollectiblesController.sellCards(request),
  );
}
