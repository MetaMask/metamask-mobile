import type { RootState } from '../../../../../reducers';
import {
  selectPredictSportsFeedConfig,
  selectPredictHomeCategoriesConfig,
  selectPredictHomeRedesignEnabledFlag,
} from '../../../Predict/selectors/featureFlags';
import type { LegacyLinkFeedContext } from './internal/legacy/resolveLegacyIntent';

export const readLegacyLinkFeeds = (
  state: RootState,
): LegacyLinkFeedContext => {
  const read = <T>(select: (rootState: RootState) => T): T | undefined => {
    try {
      return select(state);
    } catch {
      return undefined;
    }
  };
  return {
    homeRedesignEnabled: read(selectPredictHomeRedesignEnabledFlag) ?? false,
    sportsFeedConfig: read(selectPredictSportsFeedConfig),
    homeCategories: read(selectPredictHomeCategoriesConfig),
  };
};
