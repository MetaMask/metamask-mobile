import type { RootState } from '../../../../../reducers';
import { createDepositPlanVerification } from './depositPlanVerification';
import { depositTestFeatureFlags } from './depositSignature.testUtils';

const withFlags = (cacheTimestamp: number): RootState =>
  ({
    engine: {
      backgroundState: {
        RemoteFeatureFlagController: {
          cacheTimestamp,
          remoteFeatureFlags: depositTestFeatureFlags,
        },
      },
    },
  }) as unknown as RootState;

describe('createDepositPlanVerification', () => {
  it.each([null, '', undefined])(
    'returns no expected subject for a %p profile ID',
    async (canonicalProfileId) => {
      const getSessionProfile = jest.fn(async () => ({ canonicalProfileId }));
      const deps = createDepositPlanVerification(
        () => withFlags(1),
        getSessionProfile,
      );

      const subject = await deps.getExpectedSubject();

      expect(subject).toBeUndefined();
      expect(getSessionProfile).toHaveBeenCalledTimes(1);
    },
  );

  it('reads the current flag state on every selection, not when creating the dependencies', () => {
    const getState = jest
      .fn()
      .mockReturnValueOnce(withFlags(0))
      .mockReturnValueOnce(withFlags(1));
    const deps = createDepositPlanVerification(getState, async () => null);
    expect(getState).not.toHaveBeenCalled();

    const first = deps.getSigningKeySet();
    const second = deps.getSigningKeySet();

    expect(first).toStrictEqual({
      status: 'unverified',
      reason: 'flags-not-loaded',
    });
    expect(second.status).toBe('ready');
    expect(getState).toHaveBeenCalledTimes(2);
  });
});
