import type { Asset } from '@metamask/assets-controller';
import { SolScope } from '@metamask/keyring-api';
import type { BridgeToken } from '../Bridge/types';

// Non-EVM BridgeToken.address holds the full CAIP-19 asset ID
export const usdcSolanaAssetId =
  'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp/token:EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

export const usdcSolana: BridgeToken = {
  address: usdcSolanaAssetId,
  symbol: 'USDC',
  name: 'USD Coin',
  decimals: 6,
  chainId: SolScope.Mainnet,
  tokenFiatAmount: 0,
};

export const usdcSolanaAsset = {
  id: usdcSolanaAssetId,
  chainId: SolScope.Mainnet,
  metadata: {
    type: 'spl',
    symbol: usdcSolana.symbol,
    name: usdcSolana.name ?? usdcSolana.symbol,
    decimals: usdcSolana.decimals,
  },
  balance: { amount: '0' },
  price: { assetPriceType: 'fungible', price: 0, usdPrice: 0, lastUpdated: 0 },
  fiatValue: 0,
} satisfies Asset;
