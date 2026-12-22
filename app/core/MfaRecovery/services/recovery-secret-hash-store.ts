import { sha256 } from '@metamask/utils';
import { bytesToHex } from '@metamask/byte-utils';
import StorageWrapper from '../../../store/storage-wrapper';

const STORAGE_KEY_PREFIX = 'MFA_RECOVERY_SECRET_HASH:';

/**
 * Remembers the hash of the Recovery Secret this device registered, per
 * wallet. `setup` compares an existing escrow secret against it, so a secret
 * registered by someone else (a compromised Auth API) is not sealed into the
 * vault.
 */
export interface RecoverySecretHashStore {
  /** Saves `hash` for the wallet at `address`, replacing any earlier one. */
  save: (address: string, hash: string) => Promise<void>;
  /** The hash saved for the wallet at `address`, if any. */
  get: (address: string) => Promise<string | undefined>;
}

const storageKey = (address: string) =>
  `${STORAGE_KEY_PREFIX}${address.toLowerCase()}`;

export const storageRecoverySecretHashStore: RecoverySecretHashStore = {
  async save(address, hash) {
    await StorageWrapper.setItem(storageKey(address), hash);
  },
  async get(address) {
    return (await StorageWrapper.getItem(storageKey(address))) ?? undefined;
  },
};

/**
 * @param recoverySecret - The Recovery Secret.
 * @returns The SHA-256 of the secret, as 0x-prefixed hex.
 */
export async function hashRecoverySecret(
  recoverySecret: Uint8Array,
): Promise<string> {
  return bytesToHex(await sha256(recoverySecret));
}
