import type { MessengerClientInitFunction } from '../../types';
import {
  PerpsController,
  PerpsControllerMessenger,
  getDefaultPerpsControllerState,
} from '@metamask/perps-controller';
import { applyE2EControllerMocks } from '../../../../components/UI/Perps/utils/e2eBridgePerps';
import {
  createMobileInfrastructure,
  createMobileClientConfig,
} from '../../../../components/UI/Perps/adapters/mobileInfrastructure';
import { MOBILE_PRO_LAYOUT_DEFAULTS } from '../../../../components/UI/Perps/constants/perpsConfig';
import { selectBasicFunctionalityEnabled } from '../../../../selectors/settings';

/**
 * Initialize the PerpsController.
 *
 * @param request - The request object.
 * @returns The PerpsController.
 */
export const perpsControllerInit: MessengerClientInitFunction<
  PerpsController,
  PerpsControllerMessenger
> = (request) => {
  const { controllerMessenger, getState, persistedState } = request;

  const defaultState = getDefaultPerpsControllerState();
  const baseState = persistedState.PerpsController ?? {
    ...defaultState,
    proLayoutPreferences: {
      ...defaultState.proLayoutPreferences,
      ...MOBILE_PRO_LAYOUT_DEFAULTS,
    },
  };
  // A provider picked in an older version must not block the controller's
  // switch to aggregated mode once perpsMultiProviderModeEnabled is on.
  const perpsControllerState = {
    ...baseState,
    hasExplicitProviderSelection: false,
  };

  const controller = new PerpsController({
    messenger: controllerMessenger,
    state: perpsControllerState,
    infrastructure: createMobileInfrastructure(),
    clientConfig: createMobileClientConfig(),
    // The eligibility check calls the geolocation API. Engine starts it when
    // Basic functionality is turned back on.
    deferEligibilityCheck: !selectBasicFunctionalityEnabled(getState()),
  });

  // Apply E2E mocks if configured via bridge
  applyE2EControllerMocks(controller);

  return { controller };
};
