import {
  chainNameToId,
  FEED_CAIP2_CHAINS,
  HYPERLIQUID_CAIP2_CHAIN_ID,
  HYPERLIQUID_CHAIN_NAME,
  isSupportedChain,
} from './feedNetworks';

describe('Social feed networks', () => {
  it('resolves known chain aliases without case sensitivity', () => {
    const alias = 'EtHeReUm';

    const chain = chainNameToId(alias);

    expect(chain).toBe('eip155:1');
    expect(isSupportedChain(alias)).toBe(true);
  });

  it.each(['unknown', 'constructor', HYPERLIQUID_CHAIN_NAME])(
    'does not resolve %s as a spot chain alias',
    (alias) => {
      const chain = chainNameToId(alias);

      expect(chain).toBeUndefined();
      expect(isSupportedChain(alias)).toBe(false);
    },
  );

  it('includes the explicit Hyperliquid chain ID in the feed defaults', () => {
    expect(FEED_CAIP2_CHAINS).toContain(HYPERLIQUID_CAIP2_CHAIN_ID);
  });
});
