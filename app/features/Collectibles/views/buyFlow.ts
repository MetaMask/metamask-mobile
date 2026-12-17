import BigNumber from 'bignumber.js';
import type { Asset } from '@metamask/assets-controller';
import { usdcSolanaAssetId } from '#app/components/UI/PayWith/constants';

interface BuyFlowInput {
  isBuying: boolean;
  isAddingFunds: boolean;
  purchaseResult?: {
    cardId: string;
    pendingMemo?: string;
    partialPurchase?: { purchased: number; quantity: number };
  };
  pendingMemo?: string;
  paymentToken?: Asset;
  packAssetId: string;
  totalAmount: bigint;
  isMockPurchase?: boolean;
}

function parseTokenBaseUnits(amount: string, decimals: number) {
  const value = new BigNumber(amount);
  if (!value.isFinite() || value.isNegative()) {
    return undefined;
  }

  return BigInt(
    value.shiftedBy(decimals).integerValue(BigNumber.ROUND_DOWN).toFixed(),
  );
}

export function getBuyFlowState({
  isBuying,
  isAddingFunds,
  purchaseResult,
  pendingMemo,
  paymentToken,
  packAssetId,
  totalAmount,
  isMockPurchase = false,
}: BuyFlowInput) {
  if (isBuying) {
    return { state: 'buying' } as const;
  }

  if (isAddingFunds) {
    return { state: 'addingFunds' } as const;
  }

  if (purchaseResult) {
    return { state: 'purchased', result: purchaseResult } as const;
  }

  if (pendingMemo !== undefined) {
    return { state: 'awaitingPurchase', memo: pendingMemo } as const;
  }

  if (isMockPurchase) {
    return { state: 'ready' } as const;
  }

  if (!paymentToken) {
    return { state: 'paymentTokenUnavailable' } as const;
  }

  if (paymentToken.id !== packAssetId) {
    return { state: 'unsupportedPaymentToken' } as const;
  }

  const balanceBaseUnits = parseTokenBaseUnits(
    paymentToken.balance.amount,
    paymentToken.metadata.decimals,
  );
  if (balanceBaseUnits === undefined) {
    return { state: 'balanceUnknown' } as const;
  }

  const shortfall = totalAmount - balanceBaseUnits;
  if (shortfall > 0n) {
    return packAssetId === usdcSolanaAssetId
      ? ({ state: 'needsFunds', shortfall } as const)
      : ({ state: 'insufficientFunds' } as const);
  }

  return { state: 'ready' } as const;
}

export type BuyFlowState = ReturnType<typeof getBuyFlowState>;
