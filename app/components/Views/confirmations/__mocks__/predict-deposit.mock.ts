import type { PredictDepositConfirmation } from '../../../UI/PredictNext';

export const PREDICT_DEPOSIT_MOCK = {
  isPredictDeposit: true,
  isAccountSupported: true,
  minimumAmountUsd: 1,
  depositToken: {
    chainId: '0x2105',
    tokenAddress: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913',
    symbol: 'USDC',
    name: 'USD Coin',
    decimals: 6,
  },
  submit: 'not_ready',
} satisfies PredictDepositConfirmation;
