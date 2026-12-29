import { strings } from '../../../../locales/i18n';
import Routes from '../../../constants/navigation/Routes';
import NavigationService from '../../../core/NavigationService';

/**
 * Shows the shared SuccessErrorSheet when existing-user QR sync import fails.
 *
 * Uses the root navigation ref so this still works after Add Device / scanner
 * have been popped (screen-scoped `navigation` is then unmounted).
 */
export const showImportFailedSheet = (): void => {
  NavigationService.navigation.navigate(Routes.MODAL.ROOT_MODAL_FLOW, {
    screen: Routes.SHEET.SUCCESS_ERROR_SHEET,
    params: {
      type: 'error',
      title: strings('app_settings.add_device.import_failed_title'),
      description: strings('app_settings.add_device.import_failed_description'),
      descriptionAlign: 'center',
      primaryButtonLabel: strings(
        'app_settings.add_device.import_failed_button',
      ),
      closeOnPrimaryButtonPress: true,
    },
  });
};
