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
