import type { NavigationProp } from '@react-navigation/native';
import { PredictError, PredictErrorCode } from '../errors';
import type { PredictWithdrawReceipt } from '../types';
import { PredictNextRoutes } from './routes';
import type { PredictNextStackParamList } from './types';

type StepUpNavigation = Pick<
  NavigationProp<PredictNextStackParamList>,
  'getState' | 'isFocused' | 'reset'
>;

/** A step-up refusal is a handoff, not a screen error: KYC owns what happens
 * next, so the refusal never enters a state machine and nothing flashes
 * before the redirect. */
export const isStepUpRefusal = (error: PredictError): boolean =>
  error.code === PredictErrorCode.STEP_UP_VERIFICATION_REQUIRED;

/** A receipt can only refuse with a step-up once the Venue has seen it. */
export const isStepUpRejection = (receipt: PredictWithdrawReceipt): boolean =>
  receipt.status === 'rejected' &&
  receipt.rejectionCode === 'step_up_verification_required';

/**
 * Replaces the funding screen with the step-up page directly above Home.
 *
 * Keeping Home's route key leaves the mounted screen (and its scroll
 * position) alone; dropping everything else removes the refused operation
 * and any sheet it opened. The step-up page and the KYC flow it hands off to
 * then both exit to Home.
 *
 * Does nothing once the screen that met the refusal has lost focus: the
 * refusal can land after the person left, and resetting the stack then would
 * pull them into Predict from wherever they went. Nothing is dismissed and
 * nothing is shown, because no screen is there to show it on.
 *
 * Does nothing once the stack already holds the step-up page or the KYC flow
 * it opens, so a late or repeated refusal cannot pull the person out of the
 * flow it already started.
 *
 * @returns Whether the stack was reset, so a caller only drops the state its
 * own screen would have shown had it stayed.
 */
export const openKalshiStepUp = (navigation: StepUpNavigation): boolean => {
  if (!navigation.isFocused()) {
    return false;
  }
  const { routes } = navigation.getState();
  const alreadyOpen = routes.some(
    (route) =>
      route.name === PredictNextRoutes.KALSHI_STEP_UP ||
      route.name === PredictNextRoutes.KALSHI_ONBOARDING,
  );
  if (alreadyOpen) {
    return false;
  }
  const home = routes.find((route) => route.name === PredictNextRoutes.HOME);

  navigation.reset({
    index: 1,
    routes: [
      { name: PredictNextRoutes.HOME, key: home?.key },
      { name: PredictNextRoutes.KALSHI_STEP_UP },
    ],
  });
  return true;
};
