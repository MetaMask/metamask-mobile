import { useReducer } from 'react';
import { useSelector } from 'react-redux';
import { isStrictHexString, type CaipAssetType } from '@metamask/utils';
import type { BridgeToken } from '../../Bridge/types';
import type { RootState } from '../../../../reducers';
import { getAssetsPrice } from '../../../../selectors/assets/assets-controller';
import { selectStablecoins } from '../../../../selectors/featureFlagController/stableTokens';
import { selectShowFiatInTestnets } from '../../../../selectors/settings';
import { isNetworkTestnet } from '../../../Views/confirmations/hooks/send/useNetworkFilter';

export interface BuyFlowState {
  status: 'idle' | 'addingFunds' | 'buying' | 'purchased' | 'failed';
}

const initialContext: BuyFlowState = { status: 'idle' };

const on = {
  addFundsStarted: (context: BuyFlowState): BuyFlowState =>
    context.status === 'idle' || context.status === 'failed'
      ? { status: 'addingFunds' }
      : context,
  addFundsSettled: (context: BuyFlowState): BuyFlowState =>
    context.status === 'addingFunds' ? { status: 'idle' } : context,
  buyStarted: (context: BuyFlowState): BuyFlowState =>
    context.status === 'idle' || context.status === 'failed'
      ? { status: 'buying' }
      : context,
  buySucceeded: (context: BuyFlowState): BuyFlowState =>
    context.status === 'buying' ? { status: 'purchased' } : context,
  buyFailed: (context: BuyFlowState): BuyFlowState =>
    context.status === 'buying' ? { status: 'failed' } : context,
};

export interface BuyFlowEvent {
  type: keyof typeof on;
}

export function buyFlowReducer(context: BuyFlowState, event: BuyFlowEvent) {
  return on[event.type](context);
}

export function usePackPayBalanceUsd(
  token?: Pick<BridgeToken, 'address' | 'chainId' | 'balance'> & {
    caipAssetId?: CaipAssetType;
  },
) {
  return useSelector((state: RootState) => {
    if (!token) return 0;
    if (isNetworkTestnet(token.chainId) && !selectShowFiatInTestnets(state)) {
      return undefined;
    }

    const { caipAssetId, chainId } = token;
    const address = token.address.toLowerCase();
    const price = caipAssetId ? getAssetsPrice(state)[caipAssetId] : undefined;
    const isStablecoin =
      isStrictHexString(chainId) &&
      isStrictHexString(address) &&
      selectStablecoins(state)[chainId]?.includes(address);
    const marketRateUsd =
      price && 'usdPrice' in price ? price.usdPrice : undefined;
    const usdRate = isStablecoin ? 1 : marketRateUsd;

    if (usdRate === undefined) return undefined;

    const balanceUsd = Number(token.balance) * usdRate;
    return Number.isFinite(balanceUsd) ? balanceUsd : undefined;
  });
}

export function getFundsStatus(
  balanceUsd: number | undefined,
  totalUsd: number,
) {
  if (balanceUsd === undefined) return { status: 'unknown' } as const;

  if (balanceUsd >= totalUsd) return { status: 'sufficient' } as const;

  return {
    status: 'short',
    shortfallUsd: totalUsd - balanceUsd,
  } as const;
}

export type FundsStatus = ReturnType<typeof getFundsStatus>;

export function useBuyFlow(balanceUsd: number | undefined, totalUsd: number) {
  const [flow, dispatch] = useReducer(buyFlowReducer, initialContext);

  return { flow, dispatch, funds: getFundsStatus(balanceUsd, totalUsd) };
}
