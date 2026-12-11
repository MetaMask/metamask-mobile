import Routes from '../../constants/navigation/Routes';
import type { AppNavigationProp } from '../NavigationService/types';

/** Must match `QR_SYNC_IMPORT_SUMMARY_STEP` in ImportFromSecretRecoveryPhrase. */
const QR_SYNC_IMPORT_SUMMARY_STEP = 2;

export const navigateToQrSyncImport = (navigation: AppNavigationProp): void => {
  navigation.navigate(
    Routes.ONBOARDING.IMPORT_FROM_SECRET_RECOVERY_PHRASE,
    {
      initialStep: QR_SYNC_IMPORT_SUMMARY_STEP,
      qrSyncImport: true,
    },
    { pop: true },
  );
};
