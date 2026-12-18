import type { Asset } from '@metamask/assets-controller';
import { usdcSolanaAssetId } from '#app/components/UI/PayWith/constants';
import { parseUsdcAmount } from '../providers/pack-partner/utils/format';

export function getBuyFlowState({
  isBuying,
  isAddingFunds,
  purchaseResult,
  pendingMemo,
  paymentToken,
  settlementAssetId = usdcSolanaAssetId,
  isBalanceLoading,
  totalUsdc,
}: {
  isBuying: boolean;
  isAddingFunds: boolean;
  purchaseResult?: {
    cardId: string;
    pendingMemo?: string;
    partialPurchase?: { purchased: number; quantity: number };
  };
  pendingMemo?: string;
  paymentToken?: Asset;
  settlementAssetId?: string;
  isBalanceLoading?: boolean;
  totalUsdc: bigint;
}) {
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

  if (isBalanceLoading) {
    return { state: 'loadingBalance' } as const;
  }

  if (!paymentToken) {
    return { state: 'paymentTokenUnavailable' } as const;
  }

  const isUsdcSolana = paymentToken.id === settlementAssetId;
  const { balance, price } = paymentToken;
  const balanceInUsd = isUsdcSolana
    ? balance.amount
    : price.assetPriceType === 'fungible' && price.usdPrice > 0
      ? Number(balance.amount) * price.usdPrice
      : undefined;

  if (balanceInUsd === undefined) {
    return { state: 'balanceUnknown' } as const;
  }

  const shortfall = totalUsdc - parseUsdcAmount(balanceInUsd);
  if (shortfall > 0n) {
    return isUsdcSolana && paymentToken.id === usdcSolanaAssetId
      ? ({ state: 'needsFunds', shortfall } as const)
      : ({ state: 'insufficientFunds' } as const);
  }

  return { state: 'ready' } as const;
}

export type BuyFlowState = ReturnType<typeof getBuyFlowState>;
