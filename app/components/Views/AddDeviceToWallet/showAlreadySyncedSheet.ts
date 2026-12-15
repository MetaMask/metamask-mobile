import { strings } from '../../../../locales/i18n';
import Routes from '../../../constants/navigation/Routes';
import NavigationService from '../../../core/NavigationService';

/**
 * Shows the shared SuccessErrorSheet when QR sync finds accounts already on device.
 *
 * Uses the root navigation ref so this still works after Add Device / scanner
 * have been popped (screen-scoped `navigation` is then unmounted).
 */
export const showAlreadySyncedSheet = (): void => {
  NavigationService.navigation.navigate(Routes.MODAL.ROOT_MODAL_FLOW, {
    screen: Routes.SHEET.SUCCESS_ERROR_SHEET,
    params: {
      type: 'success',
      title: strings('app_settings.add_device.already_synced_title'),
      description: strings(
        'app_settings.add_device.already_synced_description',
      ),
      descriptionAlign: 'center',
      primaryButtonLabel: strings(
        'app_settings.add_device.already_synced_button',
      ),
      closeOnPrimaryButtonPress: true,
    },
  });
};
