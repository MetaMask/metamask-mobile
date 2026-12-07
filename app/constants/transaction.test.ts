import { INTERNAL_ORIGINS, matchesInternalOrigin } from './transaction';

describe('matchesInternalOrigin', () => {
  it.each(INTERNAL_ORIGINS as string[])(
    'returns true for the exact internal origin %s',
    (internalOrigin) => {
      expect(matchesInternalOrigin(internalOrigin)).toBe(true);
    },
  );

  it.each(INTERNAL_ORIGINS as string[])(
    'returns true for case variants of %s',
    (internalOrigin) => {
      expect(matchesInternalOrigin(internalOrigin.toLowerCase())).toBe(true);
      expect(matchesInternalOrigin(internalOrigin.toUpperCase())).toBe(true);
    },
  );

  it('returns true for a mixed-case spelling of the mobile origin', () => {
    expect(matchesInternalOrigin('Metamask Mobile')).toBe(true);
  });

  it('returns true when the value has surrounding whitespace', () => {
    expect(matchesInternalOrigin('  MetaMask Mobile\n')).toBe(true);
  });

  it('returns false for unrelated origins', () => {
    expect(matchesInternalOrigin('uniswap.org')).toBe(false);
    expect(matchesInternalOrigin('https://metamask.io')).toBe(false);
    expect(matchesInternalOrigin('Metamask Mobile App')).toBe(false);
  });

  it('returns false for empty and non-string values', () => {
    expect(matchesInternalOrigin('')).toBe(false);
    expect(matchesInternalOrigin(undefined)).toBe(false);
    expect(matchesInternalOrigin(null)).toBe(false);
    expect(matchesInternalOrigin(123)).toBe(false);
    expect(matchesInternalOrigin({})).toBe(false);
  });
});
