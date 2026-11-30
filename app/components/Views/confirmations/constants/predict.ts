import { Hex } from '@metamask/utils';

export const PREDICT_CURRENCY = 'usd';
export const PREDICT_MINIMUM_DEPOSIT = 0.01;

export const POLYGON_USDCE = {
  address: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as Hex,
  decimals: 6,
  name: 'USD Coin (PoS)',
  symbol: 'USDC.e',
};

export const POLYGON_PUSD = {
  address: '0xC011a7E12a19f7B1f670d46F03B03f3342E82DFB' as Hex,
  decimals: 6,
  name: 'Polymarket USD',
  symbol: 'pUSD',
};

export const BASE_CHAIN_ID = '0x2105' as Hex;

export const BASE_USDC = {
  address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' as Hex,
  decimals: 6,
  name: 'USD Coin',
  symbol: 'USDC',
};
