import { LockedVerificationScope } from './lockedVerificationScope';

describe('LockedVerificationScope', () => {
  let scope: LockedVerificationScope;

  beforeEach(() => {
    scope = new LockedVerificationScope();
  });

  it('exposes the token only while the work runs', async () => {
    let seenDuringWork: string | null = null;

    await scope.run('verification-token', async () => {
      seenDuringWork = scope.current();
    });

    expect(seenDuringWork).toBe('verification-token');
    expect(scope.current()).toBeNull();
  });

  it('clears the token and rethrows when the work fails', async () => {
    await expect(
      scope.run('verification-token', async () => {
        throw new Error('read failed');
      }),
    ).rejects.toThrow('read failed');

    expect(scope.current()).toBeNull();
  });

  it('rejects an overlapping run without running its work or clearing the outer token', async () => {
    const overlappingWork = jest.fn();
    let tokenAfterOverlap: string | null = null;

    await scope.run('outer-token', async () => {
      await expect(scope.run('inner-token', overlappingWork)).rejects.toThrow(
        'A locked recovery is already in progress',
      );
      tokenAfterOverlap = scope.current();
    });

    expect(overlappingWork).not.toHaveBeenCalled();
    expect(tokenAfterOverlap).toBe('outer-token');
    expect(scope.current()).toBeNull();
  });
});
