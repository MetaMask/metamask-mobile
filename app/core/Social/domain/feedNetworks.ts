import type { CaipChainId } from '@metamask/utils';

/**
 * Default feed networks, also used when the supported-networks response is
 * unavailable. Send the full set explicitly so the feed includes perps.
 */
export const FEED_CAIP2_CHAINS: readonly CaipChainId[] = [
  'eip155:8453', // base
  'eip155:1', // ethereum
  'eip155:56', // bsc
  'eip155:4663', // robinhood
  'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
  'eip155:999', // hyperliquid
];

/** HyperEVM, the chain the feed files Hyperliquid perp markets under. */
export const HYPERLIQUID_CAIP2_CHAIN_ID: CaipChainId = 'eip155:999';
export const HYPERLIQUID_CHAIN_NAME = 'hyperliquid';

const chainIds = new Map<string, CaipChainId>([
  ['ethereum', 'eip155:1'],
  ['base', 'eip155:8453'],
  ['arbitrum', 'eip155:42161'],
  ['optimism', 'eip155:10'],
  ['polygon', 'eip155:137'],
  ['linea', 'eip155:59144'],
  ['bsc', 'eip155:56'],
  ['solana', 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp'],
  ['robinhood', 'eip155:4663'],
]);

/** Convert spot chain aliases. Hyperliquid perps use the explicit chain ID above. */
export const chainNameToId = (chainName: string): CaipChainId | undefined =>
  chainIds.get(chainName.toLowerCase());

/** Check whether a name is a recognized spot chain alias. */
export const isSupportedChain = (chainName: string): boolean =>
  chainNameToId(chainName) !== undefined;
