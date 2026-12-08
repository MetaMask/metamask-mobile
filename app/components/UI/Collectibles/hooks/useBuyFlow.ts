import { useReducer } from 'react';
import type { BridgeToken } from '../../Bridge/types';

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

export function getFundsStatus(payToken: BridgeToken, totalUsd: number) {
  if (payToken.tokenFiatAmount === undefined)
    return { status: 'unknown' } as const;

  if (payToken.tokenFiatAmount >= totalUsd)
    return { status: 'sufficient' } as const;

  return {
    status: 'short',
    shortfallUsd: totalUsd - payToken.tokenFiatAmount,
  } as const;
}

export type FundsStatus = ReturnType<typeof getFundsStatus>;

export function useBuyFlow(payToken: BridgeToken, totalUsd: number) {
  const [flow, dispatch] = useReducer(buyFlowReducer, initialContext);

  return { flow, dispatch, funds: getFundsStatus(payToken, totalUsd) };
}
