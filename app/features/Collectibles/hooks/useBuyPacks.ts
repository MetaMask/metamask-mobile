import { useSelector, useStore } from 'react-redux';
import Engine from '../../../core/Engine';
import type { RootState } from '../../../reducers';
import { selectIsUnlocked } from '../../../selectors/keyringController';
import type { UsdcBalance } from '../providers/pack-partner/hooks/useUsdcBalance';
import { parseBaseUnits } from '../providers/pack-partner/utils/format';
import { usePackPartnerCommand } from '../providers/pack-partner/hooks/usePackPartnerCommands';
import { selectPackPartnerInternalAccount } from '../providers/pack-partner/selectors/account';
import { selectPackPartnerOperations } from '../providers/pack-partner/selectors/packPartner';
import {
  createPackPartnerError,
  isPackPartnerError,
  toPackPartnerError,
} from '../providers/pack-partner/services/errors';
import type { PackPartnerPackOperation } from '../providers/pack-partner/types/packPartner';
import { getPackPartnerSettlement } from '../providers/pack-partner/utils/network';
import type { CataloguePack } from '../services/clients/CollectiblesApi.types';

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

export function useBuyPacks(
  pack: CataloguePack,
  paymentAssetId: string | undefined,
  refreshBalance: UsdcBalance['refresh'],
) {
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
    const internalAccount = settlement
      ? selectPackPartnerInternalAccount(store.getState(), settlement.chainId)
      : undefined;
    if (!internalAccount || !settlement) {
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

        // A status check above must still work when the original payment emptied the wallet.
        const balance = await refreshBalance();
        const state = store.getState();
        const current = selectPackPartnerInternalAccount(
          state,
          settlement.chainId,
        );
        const matchesAccount = (candidate: typeof selectedAccount) =>
          candidate?.id === id && candidate.address === address;
        if (
          !selectIsUnlocked(state) ||
          !matchesAccount(selectedAccount) ||
          !matchesAccount(current)
        ) {
          throw createPackPartnerError({ code: 'CONFIGURATION_ERROR' });
        }
        const total =
          parseBaseUnits(pack.priceAmount) * BigInt(request.quantity);
        if (balance.status !== 'ready' || balance.baseUnits < total) {
          throw new Error('Insufficient or unavailable USDC balance');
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
