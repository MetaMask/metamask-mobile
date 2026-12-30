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
  const { controllerMessenger, persistedState } = request;

  const defaultState = getDefaultPerpsControllerState();
  const baseState = persistedState.PerpsController ?? {
    ...defaultState,
    proLayoutPreferences: {
      ...defaultState.proLayoutPreferences,
      ...MOBILE_PRO_LAYOUT_DEFAULTS,
    },
  };
  // A provider picked in an older version must not block the controller's
  // switch to aggregated mode once the flag that drives it is on:
  // perpsLighterProviderEnabled since MetaMask/core#12262, and
  // perpsMultiProviderModeEnabled in earlier Core releases.
  const perpsControllerState = {
    ...baseState,
    hasExplicitProviderSelection: false,
  };

  const controller = new PerpsController({
    messenger: controllerMessenger,
    state: perpsControllerState,
    infrastructure: createMobileInfrastructure(),
    clientConfig: createMobileClientConfig(),
  });

  // Apply E2E mocks if configured via bridge
  applyE2EControllerMocks(controller);

  return { controller };
};
