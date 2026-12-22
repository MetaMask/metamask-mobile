import type { RootState } from '../../../../../reducers';
import { selectKalshiDepositSigningKeySet } from '../../selectors/predictConfig';
import type { DepositPlanVerificationDeps } from './checkDepositPlan';

/** Read both trust inputs at verification time, never when opening a sheet. */
export const createDepositPlanVerification = (
  getState: () => RootState,
  getSessionProfile: () => Promise<
    { canonicalProfileId?: string | null } | null | undefined
  >,
): Omit<DepositPlanVerificationDeps, 'now'> => ({
  getExpectedSubject: async () => {
    const profile = await getSessionProfile();
    const id = profile?.canonicalProfileId;
    return id?.trim() ? id : undefined;
  },
  getSigningKeySet: () => selectKalshiDepositSigningKeySet(getState()),
});
