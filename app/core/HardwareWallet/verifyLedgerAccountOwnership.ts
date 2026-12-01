import { ErrorCode, HardwareWalletType } from '@metamask/hw-wallet-sdk';
import DevLogger from '../SDKConnect/utils/DevLogger';
import { parseErrorByType } from './errors';
import { withLedgerDeviceIdLookupTimeout } from './helpers';
import { getDeviceId, unlockLedgerAccountByAddress } from '../Ledger/Ledger';

// shortcut: keyed on the BLE id, so a re-seeded device that keeps its id hits the
// memo until restart; the keyring's sign-time check still fires
const verifiedAccounts = new Set<string>();

/**
 * Fail open: only a positive seed mismatch rejects.
 */
export const verifyLedgerAccountOwnership = async (
  address: string,
): Promise<void> => {
  const accountAddress = address.toLowerCase();
  try {
    const deviceId = await withLedgerDeviceIdLookupTimeout(getDeviceId());
    if (deviceId && verifiedAccounts.has(`${deviceId}:${accountAddress}`)) {
      return;
    }
    await withLedgerDeviceIdLookupTimeout(
      unlockLedgerAccountByAddress(accountAddress),
    );
    if (deviceId) {
      verifiedAccounts.add(`${deviceId}:${accountAddress}`);
    }
  } catch (error) {
    const parsed = parseErrorByType(error, HardwareWalletType.Ledger);
    if (parsed.code === ErrorCode.DeviceUsedElsewhere) {
      throw parsed;
    }
    DevLogger.log(
      '[HardwareWallet] Ledger account ownership check skipped:',
      error,
    );
  }
};
