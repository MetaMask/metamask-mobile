import type { VerificationToken } from '@metamask/profile-sync-controller/sdk';
import { LockedVerificationScope } from './lockedVerificationScope';

const makeToken = (accessToken: string): VerificationToken => ({
  accessToken,
  expiresIn: 300,
  obtainedAt: 1_700_000_000_000,
  claims: { sub: 'user-id', amr: ['totp'], exp: 1_700_000_300 },
});

describe('LockedVerificationScope', () => {
  let scope: LockedVerificationScope;

  beforeEach(() => {
    scope = new LockedVerificationScope();
  });

  it('exposes the token only while the work runs', async () => {
    const token = makeToken('verification-token');
    let seenDuringWork: VerificationToken | null = null;

    await scope.run(token, async () => {
      seenDuringWork = scope.current();
    });

    expect(seenDuringWork).toBe(token);
    expect(scope.current()).toBeNull();
  });

  it('clears the token and rethrows when the work fails', async () => {
    await expect(
      scope.run(makeToken('verification-token'), async () => {
        throw new Error('read failed');
      }),
    ).rejects.toThrow('read failed');

    expect(scope.current()).toBeNull();
  });

  it('rejects an overlapping run without running its work or clearing the outer token', async () => {
    const outerToken = makeToken('outer-token');
    const overlappingWork = jest.fn();
    let tokenAfterOverlap: VerificationToken | null = null;

    await scope.run(outerToken, async () => {
      await expect(
        scope.run(makeToken('inner-token'), overlappingWork),
      ).rejects.toThrow('A locked recovery is already in progress');
      tokenAfterOverlap = scope.current();
    });

    expect(overlappingWork).not.toHaveBeenCalled();
    expect(tokenAfterOverlap).toBe(outerToken);
    expect(scope.current()).toBeNull();
  });
});
