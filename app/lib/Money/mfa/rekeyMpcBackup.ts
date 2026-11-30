import Engine from '../../../core/Engine';
import StorageWrapper from '../../../store/storage-wrapper';
import { isRealMpcMoneyKeyringBuildEnabled } from '../../../constants/featureFlags';
import { MpcMoneyKeyring } from '../../../core/MpcMoneyKeyring/MpcMoneyKeyring';

// Temporary: dev backups made before the SRP-derived backup key can't be restored. Remove once dev testers have rotated.
export const MPC_BACKUP_REKEYED_STORAGE_KEY = '@MetaMask:moneyMpcBackupRekeyed';

interface RotatableKeyring {
  rotateKeyShares: () => Promise<void>;
}

export const markMpcBackupRekeyed = async (): Promise<void> =>
  StorageWrapper.setItem(MPC_BACKUP_REKEYED_STORAGE_KEY, 'true');

export const clearMpcBackupRekeyed = async (): Promise<void> =>
  StorageWrapper.removeItem(MPC_BACKUP_REKEYED_STORAGE_KEY);

const rekey = async (): Promise<void> => {
  if (!isRealMpcMoneyKeyringBuildEnabled()) {
    return;
  }
  if (
    (await StorageWrapper.getItem(MPC_BACKUP_REKEYED_STORAGE_KEY)) === 'true'
  ) {
    return;
  }
  const { KeyringController } = Engine.context;
  const hasMpcAccount = KeyringController.state.keyrings.some(
    ({ type, accounts }) =>
      type === MpcMoneyKeyring.type && accounts.length > 0,
  );
  if (!hasMpcAccount) {
    return;
  }
  // Rotation stores the new share's backup under the current key; withKeyring persists the new share.
  await KeyringController.withKeyring(
    { type: MpcMoneyKeyring.type },
    async ({ keyring }) => {
      await (keyring as unknown as RotatableKeyring).rotateKeyShares();
    },
  );
  await markMpcBackupRekeyed();
};

let inFlight: Promise<void> | undefined;

/** Rotates a pre-existing MPC Money account once so its backup uses the current backup key. */
export const rekeyMpcBackup = async (): Promise<void> => {
  inFlight ??= rekey().finally(() => {
    inFlight = undefined;
  });
  return inFlight;
};
