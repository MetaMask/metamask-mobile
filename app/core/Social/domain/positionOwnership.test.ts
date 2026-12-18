import { resolvePositionAuthorProfileId } from './positionOwnership';

describe('resolvePositionAuthorProfileId', () => {
  it('uses the actual owner when the link address has no resolved profile', () => {
    const position = { profileId: 'owner-profile' };

    const author = resolvePositionAuthorProfileId(position, '0xabc');

    expect(author).toBe('owner-profile');
  });

  it('keeps the link trader when the position has no owner', () => {
    expect(
      resolvePositionAuthorProfileId({}, 'trader-profile', {
        profileId: 'trader-profile',
      }),
    ).toBe('trader-profile');
  });

  it('keeps the link trader when its resolved profile owns the position', () => {
    expect(
      resolvePositionAuthorProfileId({ profileId: 'trader-profile' }, '0xabc', {
        profileId: 'trader-profile',
      }),
    ).toBe('0xabc');
  });

  it('returns the owner profile id when the link trader does not own the position', () => {
    expect(
      resolvePositionAuthorProfileId(
        { profileId: 'owner-profile' },
        'trader-profile',
        { profileId: 'trader-profile' },
      ),
    ).toBe('owner-profile');
  });

  it('compares traderId itself when the profile could not be fetched', () => {
    expect(
      resolvePositionAuthorProfileId(
        { profileId: 'trader-profile' },
        'trader-profile',
        null,
      ),
    ).toBe('trader-profile');
    expect(
      resolvePositionAuthorProfileId(
        { profileId: 'owner-profile' },
        'trader-profile',
        null,
      ),
    ).toBe('owner-profile');
  });
});
