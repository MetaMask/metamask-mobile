import {
  ProfileMetricsController,
  ProfileMetricsControllerMessenger,
} from '@metamask/profile-metrics-controller';
import { analyticsControllerSelectors } from '@metamask/analytics-controller';
import { selectBasicFunctionalityEnabled } from '../../../selectors/settings';
import { selectIsBasicFunctionalityConsolidationEnabled } from '../../../selectors/featureFlagController/basicFunctionalityConsolidation';
import { getProfileMetricsOptInBlockReason } from '../../../util/profileMetrics/getProfileMetricsOptInBlockReason';
import { MessengerClientInitFunction } from '../types';
import { ProfileMetricsControllerInitMessenger } from '../messengers/profile-metrics-controller-messenger';
import { subscribeToProfileMetricsTelemetry } from './profile-metrics-controller-telemetry';

/**
 * Initialize the profile metrics controller.
 *
 * @param request - The request object.
 * @param request.controllerMessenger - The messenger to use for the controller.
 * @param request.persistedState - The persisted state to use for the
 * controller.
 * @param request.getMessengerClient - A function to get other initialized controllers.
 * @returns The initialized controller.
 */
export const profileMetricsControllerInit: MessengerClientInitFunction<
  ProfileMetricsController,
  ProfileMetricsControllerMessenger,
  ProfileMetricsControllerInitMessenger
> = ({
  controllerMessenger,
  persistedState,
  analyticsId,
  getState,
  initMessenger,
}) => {
  const assertUserOptedIn = () => {
    const analyticsState = initMessenger.call('AnalyticsController:getState');
    const state = getState();
    return (
      getProfileMetricsOptInBlockReason({
        isPna25Acknowledged: state.legalNotices.isPna25Acknowledged === true,
        isBasicFunctionalityEnabled:
          selectBasicFunctionalityEnabled(state) === true,
        isBasicFunctionalityConsolidationEnabled:
          selectIsBasicFunctionalityConsolidationEnabled(state),
        isAnalyticsEnabled:
          analyticsControllerSelectors.selectEnabled(analyticsState) === true,
      }) === null
    );
  };

  const controller = new ProfileMetricsController({
    messenger: controllerMessenger,
    state: persistedState.ProfileMetricsController,
    assertUserOptedIn,
    getMetaMetricsId: () => analyticsId,
    initialDelayDuration: 60_000, // 1 minute delay
  });

  subscribeToProfileMetricsTelemetry(initMessenger);

  return {
    controller,
  };
};
