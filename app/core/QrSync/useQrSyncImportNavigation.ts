import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';

import Routes from '../../constants/navigation/Routes';
import { selectCompletedOnboarding } from '../../selectors/onboarding';
import { selectQrSyncShouldNavigateToImport } from '../../selectors/qrSyncController';
import type { AppNavigationProp } from '../NavigationService/types';
import { useMessenger } from '../../hooks/useMessenger';
import { QrSyncSyncFlows } from './constants';
import type { RouteMessengerInstance } from './route-messenger';
import { navigateToQrSyncImport } from './navigateToQrSyncImport';
import { showAlreadySyncedSheet } from '../../components/Views/AddDeviceToWallet/showAlreadySyncedSheet';
import { showImportFailedSheet } from '../../components/Views/AddDeviceToWallet/showImportFailedSheet';
import { startExistingUserQrMetadataProvisioning } from './startExistingUserQrMetadataProvisioning';
import Logger from '../../util/Logger';
import Engine from '../Engine';
import ToastService from '../ToastService/ToastService';
import { ToastVariants } from '../../component-library/components/Toast/Toast.types';
import {
  IconColor,
  IconName,
} from '../../component-library/components/Icons/Icon';
import { strings } from '../../../locales/i18n';
import {
  QrSyncOperations,
  QrSyncSurfaces,
  QrSyncTelemetrySources,
  reportQrSyncFailure,
} from './qrSyncTelemetry';

interface UseQrSyncImportNavigationOptions {
  enabled: boolean;
  deferWhileScannerOpen?: boolean;
  isScannerOpen?: boolean;
}

/** Add Device + QR scanner both mount this hook; only one navigation pass may run. */
let inFlightImportNavigation: Promise<void> | null = null;

/**
 * Existing-user QR sync after SYNC_READY: two-phase flow matching new-user.
 *
 * Phase B — `importRemainingSecrets`: imports any missing wallet secrets via
 * `importState(stripMetadata)`. For existing users the primary wallet is already
 * in the keyring; `importState` skips it by entropy source ID. Status advances
 * to SECRETS_IMPORTED regardless.
 *
 * Phase C — `provisionFromMetadata`: always runs for existing users. Applies
 * wallet/account names, groups, and layout from the persisted secrets-stripped
 * `provisioningMetadata` payload — even when Phase B imported no new secrets
 * (the common case: primary-only payload, names/groups changed on extension).
 *
 * Account count before vs. after Phase B determines whether to show the
 * "already synced" sheet after navigation (Phase C always runs either way).
 */
const leaveExistingUserAddDeviceFlow = (
  navigation: AppNavigationProp,
): void => {
  // AppFlow still has Add Device + QRTabSwitcher on top of HomeNav. WalletTabHome
  // is nested under HomeNav, so navigate(HOME) leaves the waiting screen mounted.
  navigation.navigate(Routes.ONBOARDING.HOME_NAV, undefined, { pop: true });
};

const countPayloadAccounts = (
  payload: { wallets: { groups?: unknown[] }[] } | null | undefined,
): number =>
  payload?.wallets.reduce(
    (total, wallet) => total + (wallet.groups?.length ?? 0),
    0,
  ) ?? 0;

const showAccountsImportedToast = (importedCount: number): void => {
  try {
    ToastService.showToast({
      variant: ToastVariants.Icon,
      hasNoTimeout: false,
      iconName: IconName.Confirmation,
      iconColor: IconColor.Success,
      labelOptions: [
        {
          label:
            importedCount === 1
              ? strings(
                  'app_settings.add_device.import_summary.one_account_title',
                )
              : strings(
                  'app_settings.add_device.import_summary.accounts_title',
                  {
                    count: importedCount,
                  },
                ),
          isBold: true,
        },
      ],
    });
  } catch {
    // Homepage toast host may not be mounted yet.
  }
};

const finishExistingUserSyncWithoutMnemonic = async (
  navigation: AppNavigationProp,
): Promise<void> => {
  // Import through Engine, not the route messenger. Popping HomeNav unmounts
  // Add Device / QRTabSwitcher and revokes that messenger.
  const qrSyncController = Engine.context.QrSyncController;
  const payloadAccountCount = countPayloadAccounts(
    qrSyncController.state.provisioningMetadata ??
      qrSyncController.state.pendingSecretImports,
  );
  const accountsBefore = await Engine.context.KeyringController.getAccounts();

  let importFailed = false;

  try {
    await qrSyncController.importRemainingSecrets();
  } catch (error) {
    importFailed = true;
    reportQrSyncFailure(error, {
      surface: QrSyncSurfaces.IMPORT,
      operation: QrSyncOperations.IMPORT_REMAINING_SECRETS,
      source: QrSyncTelemetrySources.FINISH_EXISTING_USER_WITHOUT_MNEMONIC,
      syncFlow: QrSyncSyncFlows.EXISTING_USER,
    });
  }

  const accountsAfter = await Engine.context.KeyringController.getAccounts();
  const addedNewAccounts = accountsAfter.length > accountsBefore.length;

  // Keep waiting (and the fox animation) until secrets are imported, then pop
  // Add Device + scanner so WalletTabHome is actually visible.
  leaveExistingUserAddDeviceFlow(navigation);

  if (importFailed && !addedNewAccounts) {
    qrSyncController.resetState();
    // Root ref — screen navigation is gone after leaveExistingUserAddDeviceFlow.
    showImportFailedSheet();
    return;
  }

  // Phase C: non-blocking, matches new-user finalizeOnboardingCompletion pattern.
  // Always runs for existing users — applies names/groups/layout even when no new
  // secrets were imported (the common case: primary-only payload, metadata changed).
  // Do NOT resetState here — that would clear provisioningMetadata before Phase C reads it.
  startExistingUserQrMetadataProvisioning(
    QrSyncTelemetrySources.FINISH_EXISTING_USER_WITHOUT_MNEMONIC,
  );

  if (!addedNewAccounts) {
    // Root ref — screen navigation is gone after leaveExistingUserAddDeviceFlow.
    showAlreadySyncedSheet();
    return;
  }

  showAccountsImportedToast(
    payloadAccountCount > 0
      ? payloadAccountCount
      : accountsAfter.length - accountsBefore.length,
  );
};

/**
 * Drives vault import / onboarding navigation after QR sync Phase A
 * (SYNC_READY → awaiting_password with pending secrets).
 */
export const useQrSyncImportNavigation = ({
  enabled,
  // Kept for call-site compatibility; secrets ready must not wait on scanner.
  deferWhileScannerOpen: _deferWhileScannerOpen = false,
  isScannerOpen: _isScannerOpen = false,
}: UseQrSyncImportNavigationOptions): void => {
  const navigation = useNavigation<AppNavigationProp>();
  const messenger = useMessenger<RouteMessengerInstance>();
  const completedOnboarding = useSelector(selectCompletedOnboarding);
  const shouldNavigateToImport = useSelector(
    selectQrSyncShouldNavigateToImport,
  );
  const hasHandledImportNavigationRef = useRef(false);

  useEffect(() => {
    if (!enabled || !shouldNavigateToImport) {
      // Do not clear the handled flag while a pass is in flight — existing-user
      // Phase B clears pending secrets (flipping shouldNavigateToImport off)
      // before navigate(HOME) finishes.
      if (!inFlightImportNavigation) {
        hasHandledImportNavigationRef.current = false;
      }
      return;
    }

    if (hasHandledImportNavigationRef.current || inFlightImportNavigation) {
      return;
    }

    // AddDevice and QRTabSwitcher both mount this hook during waiting.
    // One module lock + defer off the SYNC_READY Redux commit prevents
    // double navigate(pop) / nested setState → "Maximum update depth exceeded".
    hasHandledImportNavigationRef.current = true;

    const runImportNavigation = async () => {
      if (!completedOnboarding) {
        navigateToQrSyncImport(navigation);
        return;
      }

      let hasPendingSecretImports: boolean;
      try {
        // Live controller check — Redux can lag/strip ephemeral secrets.
        hasPendingSecretImports = await messenger.call(
          'QrSyncController:hasPendingSecretImports',
        );
      } catch (error: unknown) {
        hasHandledImportNavigationRef.current = false;
        reportQrSyncFailure(error, {
          surface: QrSyncSurfaces.IMPORT,
          operation: QrSyncOperations.EXISTING_USER_IMPORT_NAVIGATION,
          source: QrSyncTelemetrySources.USE_QR_SYNC_IMPORT_NAVIGATION,
          syncFlow: QrSyncSyncFlows.EXISTING_USER,
        });
        return;
      }

      if (!hasPendingSecretImports) {
        Logger.log(
          'QR sync existing-user import: no pending secrets in sync data',
        );
        Engine.context.QrSyncController.resetState();
        leaveExistingUserAddDeviceFlow(navigation);
        return;
      }

      try {
        await finishExistingUserSyncWithoutMnemonic(navigation);
      } catch (error: unknown) {
        hasHandledImportNavigationRef.current = false;
        Engine.context.QrSyncController.resetState();
        reportQrSyncFailure(error, {
          surface: QrSyncSurfaces.IMPORT,
          operation: QrSyncOperations.EXISTING_USER_IMPORT_NAVIGATION,
          source: QrSyncTelemetrySources.USE_QR_SYNC_IMPORT_NAVIGATION,
          syncFlow: QrSyncSyncFlows.EXISTING_USER,
        });
      }
    };

    inFlightImportNavigation = new Promise<void>((resolve) => {
      setTimeout(() => {
        void runImportNavigation().finally(resolve);
      }, 0);
    }).finally(() => {
      inFlightImportNavigation = null;
    });
  }, [
    completedOnboarding,
    enabled,
    messenger,
    navigation,
    shouldNavigateToImport,
  ]);
};
