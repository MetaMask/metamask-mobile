import Routes from '../../../../constants/navigation/Routes';
import { selectProSubscriptionEnabled } from '../../../../selectors/featureFlagController/moneyAccount';
import NavigationService from '../../../NavigationService';
import ReduxService from '../../../redux';

/**
 * Handles the `/orange` universal link by opening the MetaMask Orange
 * onboarding screen when the Pro subscription feature flag is enabled.
 */
export const handleOrangeUrl = (): void => {
  if (!selectProSubscriptionEnabled(ReduxService.store.getState())) {
    return;
  }

  NavigationService.navigation.navigate(Routes.PRO_SUBSCRIPTION.ROOT, {
    source: 'deeplink',
  });
};
