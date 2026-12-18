import ReduxService from '../../../../../core/redux';
import { readLegacyLinkFeeds } from './readLegacyLinkFeeds';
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
    // Only legacy sport actions need these flags. Read at dispatch time so
    // unrelated entry surfaces don't subscribe to sports configuration.
    let state;
    try {
      state = ReduxService.store.getState();
    } catch {
      return resolvePredictIntent(intent, implementation);
    }
    return resolvePredictIntent(
      intent,
      implementation,
      readLegacyLinkFeeds(state),
    );
  }
  return resolvePredictIntent(intent, implementation);
};
