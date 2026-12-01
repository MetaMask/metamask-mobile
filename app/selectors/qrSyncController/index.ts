import { createSelector } from 'reselect';
import {
  AccountWalletPayloadType,
  type AccountWalletMnemonicPayload,
} from '@metamask/account-tree-controller';
import { encodeMnemonicWords } from '@metamask/keyring-sdk';
import type { RootState } from '../../reducers';
import {
  QrSyncPhases,
  QrSyncProvisioningStatuses,
} from '../../core/QrSync/constants';
import type { QrSyncControllerState } from '../../core/QrSync/controller-types';

const selectQrSyncControllerState = (state: RootState): QrSyncControllerState =>
  state.engine.backgroundState.QrSyncController;

/** Display shape for the Sync Summary UI, derived from AccountTreePayload. */
export interface QrSyncImportSummaryAccount {
  id: string;
  name: string | null;
}

export interface QrSyncImportSummaryWallet {
  id: string;
  name: string | null;
  accounts: QrSyncImportSummaryAccount[];
}

export interface QrSyncImportSummary {
  accountCount: number;
  walletCount: number;
  wallets: QrSyncImportSummaryWallet[];
}

const toImportSummary = (
  wallets: QrSyncImportSummaryWallet[],
): QrSyncImportSummary => ({
  accountCount: wallets.reduce(
    (total, wallet) => total + wallet.accounts.length,
    0,
  ),
  walletCount: wallets.length,
  wallets,
});

export const selectQrSyncPhase = createSelector(
  selectQrSyncControllerState,
  (qrSyncState) => qrSyncState.phase,
);

export const selectQrSyncOtp = createSelector(
  selectQrSyncControllerState,
  (qrSyncState) => qrSyncState.otp?.otp ?? null,
);

export const selectQrSyncOtpDeadline = createSelector(
  selectQrSyncControllerState,
  (qrSyncState) => qrSyncState.otp?.deadline ?? null,
);

export const selectQrSyncError = createSelector(
  selectQrSyncControllerState,
  (qrSyncState) => qrSyncState.error,
);

export const selectQrSyncImportMnemonic = createSelector(
  selectQrSyncControllerState,
  (qrSyncState) => {
    const primaryWallet = qrSyncState.pendingSecretImports?.wallets.find(
      (w): w is AccountWalletMnemonicPayload =>
        w.type === AccountWalletPayloadType.Mnemonic,
    );
    if (!primaryWallet?.value) {
      return null;
    }
    try {
      return encodeMnemonicWords(new Uint8Array(primaryWallet.value));
    } catch {
      return null;
    }
  },
);

/**
 * Sync Summary display data from the synced AccountTreePayload.
 * Prefers secrets-stripped provisioning metadata when present.
 */
export const selectQrSyncImportSummary = createSelector(
  selectQrSyncControllerState,
  (qrSyncState): QrSyncImportSummary => {
    const payload =
      qrSyncState.provisioningMetadata ?? qrSyncState.pendingSecretImports;
    const wallets =
      payload?.wallets
        .map((wallet) => ({
          id: wallet.id,
          name: wallet.metadata?.name ?? null,
          accounts: wallet.groups.map((group) => ({
            id: group.id,
            name: group.metadata?.name ?? null,
          })),
        }))
        .filter((wallet) => wallet.accounts.length > 0) ?? [];

    return toImportSummary(wallets);
  },
);

export const selectQrSyncHasPendingSecrets = createSelector(
  selectQrSyncControllerState,
  (qrSyncState) =>
    qrSyncState.pendingSecretImports !== null &&
    qrSyncState.pendingSecretImports.wallets.length > 0,
);

export const selectQrSyncIsBusy = createSelector(
  selectQrSyncPhase,
  (phase) =>
    phase === QrSyncPhases.INITIALIZING ||
    phase === QrSyncPhases.DISPLAYING_OTP,
);

export const selectQrSyncIsSessionActive = createSelector(
  selectQrSyncPhase,
  (phase) =>
    phase !== QrSyncPhases.IDLE &&
    phase !== QrSyncPhases.COMPLETED &&
    phase !== QrSyncPhases.FAILED,
);

export const selectQrSyncShouldShowOtpSheet = createSelector(
  selectQrSyncPhase,
  (phase) => phase === QrSyncPhases.DISPLAYING_OTP,
);

export const selectQrSyncShouldNavigateToImport = createSelector(
  selectQrSyncControllerState,
  (qrSyncState) =>
    qrSyncState.provisioningStatus ===
      QrSyncProvisioningStatuses.AWAITING_PASSWORD &&
    qrSyncState.pendingSecretImports !== null &&
    qrSyncState.pendingSecretImports.wallets.length > 0,
);

export const selectQrSyncNeedsProvisioning = createSelector(
  selectQrSyncControllerState,
  (qrSyncState) =>
    qrSyncState.provisioningStatus ===
      QrSyncProvisioningStatuses.SECRETS_IMPORTED &&
    qrSyncState.provisioningMetadata !== null,
);

export type QrSyncPresentation = 'instructions' | 'device-linked' | 'error';

/** Maps controller phase to the add-device screen body (OTP uses a separate sheet). */
export const selectQrSyncPresentation = createSelector(
  selectQrSyncPhase,
  selectQrSyncHasPendingSecrets,
  selectQrSyncNeedsProvisioning,
  (phase, hasPendingSecrets, needsProvisioning): QrSyncPresentation => {
    switch (phase) {
      case QrSyncPhases.AWAITING_SYNC_READY:
      case QrSyncPhases.REVIEWING_IMPORT:
        return 'device-linked';
      case QrSyncPhases.COMPLETED:
        // Keep waiting UI through existing-user Phase B/C. Flipping to
        // instructions when secrets clear remounts the native header mid-Redux
        // cascade and can throw "Maximum update depth exceeded" on iOS 26.
        return hasPendingSecrets || needsProvisioning
          ? 'device-linked'
          : 'instructions';
      case QrSyncPhases.FAILED:
        return 'error';
      default:
        return 'instructions';
    }
  },
);
