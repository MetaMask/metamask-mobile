import type { CaipChainId } from '@metamask/utils';

/**
 * CAIP-2 chain ids requested on every Trader Feed fetch. Matches the feed
 * supported set in va-mmcx-social-api (`SUPPORTED_CAIP2_CHAIN_IDS`). Clicker
 * defaults to spot-only chains when `chains` is omitted, so we pass the full
 * set explicitly to include Hyperliquid perps.
 *
 * Also the fallback for `useFeedChains`, which fetches the live list from
 * `GET /v1/supportedNetworks` and uses this while it is loading or unavailable.
 */
export const FEED_CAIP2_CHAINS: readonly CaipChainId[] = [
  'eip155:8453', // base
  'eip155:1', // ethereum
  'eip155:56', // bsc
  'eip155:4663', // robinhood
  'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp', // solana mainnet
  'eip155:999', // hyperliquid
];

/** HyperEVM, the chain the feed files Hyperliquid perp markets under. */
export const HYPERLIQUID_CAIP2_CHAIN_ID: CaipChainId = 'eip155:999';

const CHAIN_NAME_TO_ID: Record<string, CaipChainId> = {
  ethereum: 'eip155:1',
  base: 'eip155:8453',
  arbitrum: 'eip155:42161',
  optimism: 'eip155:10',
  polygon: 'eip155:137',
  linea: 'eip155:59144',
  bsc: 'eip155:56',
  solana: 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
  robinhood: 'eip155:4663',
};

export const chainNameToId = (chainName: string): CaipChainId | undefined =>
  CHAIN_NAME_TO_ID[chainName.toLowerCase()];

export const isSupportedChain = (chainName: string): boolean =>
  chainName.toLowerCase() in CHAIN_NAME_TO_ID;

export const HYPERLIQUID_CHAIN_NAME = 'hyperliquid';
export const FEED_PAGE_LIMIT = 30;
