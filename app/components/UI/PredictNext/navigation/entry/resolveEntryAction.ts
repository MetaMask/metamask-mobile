import ReduxService from '../../../../../core/redux';
import {
  selectPredictHomeRedesignEnabledFlag,
  selectPredictSportsFeedConfig,
} from '../../../Predict/selectors/featureFlags';
import type { PredictImplementationResolution } from '../../implementation';
import type { PredictIntent } from './intents';
import { resolvePredictIntent } from './resolvePredictIntent';

export const resolveEntryAction = (
  intent: PredictIntent,
  implementation: PredictImplementationResolution,
) => {
  if (
    intent.type === 'sport' &&
    implementation.status === 'ready' &&
    implementation.implementation === 'legacy'
  ) {
    const state = ReduxService.store.getState();
    return resolvePredictIntent(intent, implementation, {
      homeRedesignEnabled: selectPredictHomeRedesignEnabledFlag(state),
      sportsFeedConfig: selectPredictSportsFeedConfig(state),
    });
  }
  return resolvePredictIntent(intent, implementation);
};
