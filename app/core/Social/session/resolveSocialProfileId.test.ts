import { resolveSocialProfileId } from './resolveSocialProfileId';

describe('resolveSocialProfileId', () => {
  it('prefers the canonical profile ID over the pre-merge alias', () => {
    const profile = { profileId: 'alias', canonicalProfileId: 'canonical' };

    const id = resolveSocialProfileId(profile);

    expect(id).toBe('canonical');
  });

  it.each(['', undefined])(
    'falls back for canonical ID %p',
    (canonicalProfileId) => {
      const profile = { profileId: 'legacy', canonicalProfileId };

      const id = resolveSocialProfileId(profile);

      expect(id).toBe('legacy');
    },
  );

  it.each([undefined, null, { profileId: '' }])(
    'returns undefined for a missing identity: %p',
    (profile) => {
      const id = resolveSocialProfileId(profile);

      expect(id).toBeUndefined();
    },
  );
});
