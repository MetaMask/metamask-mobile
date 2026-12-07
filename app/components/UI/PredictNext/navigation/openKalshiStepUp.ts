import type { NavigationProp } from '@react-navigation/native';
import { PredictNextRoutes } from './routes';
import type { PredictNextStackParamList } from './types';

type StepUpNavigation = Pick<
  NavigationProp<PredictNextStackParamList>,
  'getState' | 'reset'
>;

/**
 * Replaces the funding screen with the step-up page directly above Home.
 *
 * Keeping Home's route key leaves the mounted screen (and its scroll
 * position) alone; dropping everything else removes the refused operation
 * and any sheet it opened. The step-up page and the KYC flow it hands off to
 * then both exit to Home.
 */
export const openKalshiStepUp = (navigation: StepUpNavigation): void => {
  const home = navigation
    .getState()
    .routes.find((route) => route.name === PredictNextRoutes.HOME);

  navigation.reset({
    index: 1,
    routes: [
      { name: PredictNextRoutes.HOME, key: home?.key },
      { name: PredictNextRoutes.KALSHI_STEP_UP },
    ],
  });
};
