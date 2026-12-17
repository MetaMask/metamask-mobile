import { FEED_CAIP2_CHAINS } from '#app/core/Social';
import { resolveFeedChains } from './supportedNetworks';

const SUPPORTED = {
  fullSupport: ['eip155:1', 'eip155:999'],
  partialSupport: ['eip155:137'],
} as const;

describe('resolveFeedChains', () => {
  it('returns the fully supported networks, in the order social-api lists them', () => {
    expect(
      resolveFeedChains({
        fullSupport: [...SUPPORTED.fullSupport],
        partialSupport: [...SUPPORTED.partialSupport],
      }),
    ).toEqual(['eip155:1', 'eip155:999']);
  });

  it('does not request partially supported networks', () => {
    const chains = resolveFeedChains({
      fullSupport: ['eip155:1'],
      partialSupport: ['eip155:137'],
    });

    expect(chains).not.toContain('eip155:137');
  });

  it('falls back while the list is not loaded', () => {
    expect(resolveFeedChains(undefined)).toBe(FEED_CAIP2_CHAINS);
  });

  it('falls back on an empty list rather than sending no chains', () => {
    expect(resolveFeedChains({ fullSupport: [], partialSupport: [] })).toBe(
      FEED_CAIP2_CHAINS,
    );
  });
});
