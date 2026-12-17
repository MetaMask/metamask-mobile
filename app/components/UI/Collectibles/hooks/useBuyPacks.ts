import { useSelector, useStore } from 'react-redux';
import Engine from '#app/core/Engine';
import type { RootState } from '#app/reducers';
import { usePackPartnerCommand } from '#app/components/UI/Collectibles/providers/pack-partner/hooks/usePackPartnerCommands';
import { selectPackPartnerInternalAccount } from '#app/components/UI/Collectibles/providers/pack-partner/selectors/account';
import { selectPackPartnerOperations } from '#app/components/UI/Collectibles/providers/pack-partner/selectors/packPartner';
import {
  createPackPartnerError,
  isPackPartnerError,
  toPackPartnerError,
} from '#app/components/UI/Collectibles/providers/pack-partner/services/errors';
import type { PackPartnerPackOperation } from '#app/components/UI/Collectibles/providers/pack-partner/types/packPartner';
import { getPackPartnerSettlement } from '#app/components/UI/Collectibles/providers/pack-partner/utils/network';
import type { CataloguePack } from '#app/components/UI/Collectibles/services/clients/CollectiblesApi.types';
import { mockRevealedCard } from '#app/components/UI/Collectibles/mocks/revealedCard';
import {
  getCollectiblesMockPurchaseMode,
  mockPurchaseDelayMs,
} from '#app/components/UI/Collectibles/utils/mockPurchase';

type PurchaseRequest = { quantity: number } | { memo: string };

class UnsupportedPaymentAssetError extends Error {
  constructor() {
    super('Pack Partner cannot charge the selected payment asset');
    this.name = 'UnsupportedPaymentAssetError';
  }
}

function getPurchaseFailure(error: Error | null) {
  if (error instanceof UnsupportedPaymentAssetError) {
    return 'unsupportedPaymentAsset' as const;
  }

  if (error && !(isPackPartnerError(error) && error.code === 'OPEN_PENDING')) {
    return 'purchaseFailed' as const;
  }

  return undefined;
}

// The sheet can unmount while a purchase is still preparing or signing.
const activeCheckouts = new Set<string>();

function matchesPack(
  operation: PackPartnerPackOperation | undefined,
  pack: CataloguePack,
) {
  return (
    operation?.assetId === pack.assetId &&
    operation.packCode === pack.external_id
  );
}

function isAwaitingOpening(
  operation: PackPartnerPackOperation | undefined,
): operation is PackPartnerPackOperation {
  return operation?.status === 'submitted' || operation?.status === 'paid';
}

function findPendingOperation(
  operations: Record<string, PackPartnerPackOperation> | undefined,
  pack: CataloguePack,
) {
  return Object.values(operations ?? {}).find(
    (operation) => matchesPack(operation, pack) && isAwaitingOpening(operation),
  );
}

async function wait(ms: number) {
  await new Promise<void>((resolve) => setTimeout(resolve, ms));
}

export function useBuyPacks(pack: CataloguePack, paymentAssetId?: string) {
  const store = useStore<RootState>();
  const settlement = getPackPartnerSettlement(pack.assetId);
  const selectedAccount = useSelector((state: RootState) =>
    settlement
      ? selectPackPartnerInternalAccount(state, settlement.chainId)
      : undefined,
  );
  const pendingMemo = useSelector((state: RootState) => {
    const operations = selectPackPartnerOperations(
      state,
      selectedAccount?.address,
    );
    return findPendingOperation(operations, pack)?.memo;
  });

  const mutation = usePackPartnerCommand(async (request: PurchaseRequest) => {
    const mockMode = getCollectiblesMockPurchaseMode();
    if (mockMode === 'success') {
      await wait(mockPurchaseDelayMs);
      return { cardId: mockRevealedCard.cardId };
    }

    if (mockMode === 'failure') {
      await wait(mockPurchaseDelayMs);
      throw createPackPartnerError({ code: 'NOT_FOUND' });
    }

    const internalAccount = settlement
      ? selectPackPartnerInternalAccount(store.getState(), settlement.chainId)
      : undefined;
    if (!internalAccount) {
      throw createPackPartnerError({ code: 'CONFIGURATION_ERROR' });
    }

    const { id, address } = internalAccount;
    const account = { id, address };
    const controller = Engine.context.CollectiblesController;
    const checkoutKey = JSON.stringify([
      address,
      pack.assetId,
      pack.external_id,
    ]);
    if (activeCheckouts.has(checkoutKey)) {
      throw createPackPartnerError({ code: 'COMMAND_PENDING' });
    }

    activeCheckouts.add(checkoutKey);
    try {
      const previousOperations =
        controller.state.packPartner?.operations[address];
      const existingMemo =
        'memo' in request
          ? request.memo
          : findPendingOperation(previousOperations, pack)?.memo;
      let memo;
      let batchError;

      if (existingMemo !== undefined) {
        const existing = previousOperations?.[existingMemo];
        if (!matchesPack(existing, pack)) {
          throw createPackPartnerError({ code: 'NOT_FOUND' });
        }

        memo = existingMemo;
        const awaitingOpening = (existing?.batchMemos ?? [memo])
          .map((item) => previousOperations?.[item])
          .filter(isAwaitingOpening);
        // Only check transactions already submitted. Untouched packs never prompt
        // for a signature from the status action.
        const results = await Promise.allSettled(
          awaitingOpening.map(async (operation) =>
            controller.completePack({ account, memo: operation.memo }),
          ),
        );
        const failure = results.find((result) => result.status === 'rejected');
        if (failure) {
          batchError = toPackPartnerError(failure.reason);
        }
      } else {
        if (!('quantity' in request)) {
          throw createPackPartnerError({ code: 'NOT_FOUND' });
        }
        // The prepare request cannot pass a source asset to Pack Partner.
        if (paymentAssetId !== pack.assetId) {
          throw new UnsupportedPaymentAssetError();
        }

        memo = await controller.generatePack({
          account,
          pack,
          options: { quantity: request.quantity, turbo: false },
        });

        try {
          await controller.completePacks({ account, memo });
        } catch (error) {
          batchError = toPackPartnerError(error);
        }
      }

      // completePacks returns void, so read the batch outcome from controller state.
      const operations = controller.state.packPartner?.operations[address];
      const batch = (operations?.[memo]?.batchMemos ?? [memo]).map(
        (batchMemo) => operations?.[batchMemo],
      );
      const cardId = batch.find((operation) => operation?.result?.cardId)
        ?.result?.cardId;

      if (!cardId) {
        throw (
          batchError ??
          createPackPartnerError({
            code: batch.some(isAwaitingOpening) ? 'OPEN_PENDING' : 'NOT_FOUND',
          })
        );
      }

      const opened = batch.filter((operation) => operation?.result?.cardId);
      if (opened.length === batch.length) {
        return { cardId };
      }

      const purchased = batch.filter(
        (operation) =>
          operation?.status === 'paid' || operation?.status === 'opened',
      ).length;
      const pendingBatchMemo = batch.find(isAwaitingOpening)?.memo;
      return {
        cardId,
        partialPurchase: { purchased, quantity: batch.length },
        ...(pendingBatchMemo === undefined
          ? {}
          : { pendingMemo: pendingBatchMemo }),
      };
    } finally {
      activeCheckouts.delete(checkoutKey);
    }
  });

  return {
    ...mutation,
    pendingMemo,
    failure: getPurchaseFailure(mutation.error),
  };
}
