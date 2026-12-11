import {
  normalizeProfileSearchQuery,
  PROFILE_SEARCH_MAX_QUERY_LENGTH,
  PROFILE_SEARCH_MIN_QUERY_LENGTH,
} from './normalizeProfileSearchQuery';

describe('normalizeProfileSearchQuery', () => {
  it('trims and lowercases the query', () => {
    expect(normalizeProfileSearchQuery('  Alice  ')).toBe('alice');
  });

  it('strips a leading @', () => {
    expect(normalizeProfileSearchQuery('@Alice')).toBe('alice');
  });

  it('trims the space a stripped @ reveals', () => {
    expect(normalizeProfileSearchQuery('@ Alice')).toBe('alice');
  });

  it('keeps an @ that is not leading', () => {
    expect(normalizeProfileSearchQuery('al@ice')).toBe('al@ice');
  });

  it('keeps underscores', () => {
    expect(normalizeProfileSearchQuery('alice_w')).toBe('alice_w');
  });

  it('returns null when the query is shorter than the minimum', () => {
    expect(
      normalizeProfileSearchQuery(
        'a'.repeat(PROFILE_SEARCH_MIN_QUERY_LENGTH - 1),
      ),
    ).toBeNull();
  });

  it('returns null when only a leading @ and one character remain', () => {
    expect(normalizeProfileSearchQuery('@a')).toBeNull();
  });

  it('returns null for an empty or blank query', () => {
    expect(normalizeProfileSearchQuery('')).toBeNull();
    expect(normalizeProfileSearchQuery('   ')).toBeNull();
  });

  it('accepts queries at both length limits', () => {
    const min = 'a'.repeat(PROFILE_SEARCH_MIN_QUERY_LENGTH);
    const max = 'a'.repeat(PROFILE_SEARCH_MAX_QUERY_LENGTH);

    expect(normalizeProfileSearchQuery(min)).toBe(min);
    expect(normalizeProfileSearchQuery(max)).toBe(max);
  });

  it('returns null when the query is longer than the maximum', () => {
    expect(
      normalizeProfileSearchQuery(
        'a'.repeat(PROFILE_SEARCH_MAX_QUERY_LENGTH + 1),
      ),
    ).toBeNull();
  });
});
