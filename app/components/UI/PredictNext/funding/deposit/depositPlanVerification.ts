import Engine from '../../../../../core/Engine';
import type { RootState } from '../../../../../reducers';
import { selectKalshiDepositSigningKeySet } from '../../selectors/predictConfig';
import type { DepositPlanVerificationDeps } from './checkDepositPlan';

/** Read both trust inputs at verification time, never when opening a sheet. */
export const createDepositPlanVerification = (
  getState: () => RootState,
): Omit<DepositPlanVerificationDeps, 'now'> => ({
  getExpectedSubject: async () => {
    const profile = await Engine.controllerMessenger.call(
      'AuthenticationController:getSessionProfile',
    );
    return profile?.canonicalProfileId || undefined;
  },
  getSigningKeySet: () => selectKalshiDepositSigningKeySet(getState()),
});
