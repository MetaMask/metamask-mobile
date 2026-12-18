import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import { isHardwareAccount } from '../../util/address';
import ExtendedKeyringTypes from '../../constants/keyringTypes';
import {
  Category,
  ErrorCode,
  HardwareWalletError,
  HardwareWalletType,
  Severity,
} from '@metamask/hw-wallet-sdk';
import { strings } from '../../../locales/i18n';
import { getDeviceId } from '../Ledger/Ledger';

const LEDGER_DEVICE_ID_LOOKUP_TIMEOUT_MS = 5000;

type NoEmptyAddress<T extends string> = T extends '' ? never : T;

const createLedgerDeviceIdLookupTimeoutError = () =>
  new HardwareWalletError('Ledger device id lookup timed out', {
    code: ErrorCode.DeviceUnresponsive,
    severity: Severity.Warning,
    category: Category.Connection,
    userMessage: strings('hardware_wallet.errors.connection_timeout'),
    metadata: {
      walletType: HardwareWalletType.Ledger,
      errorName: 'LedgerDeviceIdLookupTimeoutError',
    },
  });

export const withLedgerDeviceIdLookupTimeout = async <Result>(
  promise: Promise<Result>,
): Promise<Result> => {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(
      () => reject(createLedgerDeviceIdLookupTimeoutError()),
      LEDGER_DEVICE_ID_LOOKUP_TIMEOUT_MS,
    );
  });

  return await Promise.race([promise, timeoutPromise]).finally(() => {
    // This only releases the caller. If another keyring operation already holds
    // the mutex, it still releases when that underlying operation settles.
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  });
};

const isLedgerDeviceIdLookupTimeoutError = (error: unknown): boolean =>
  error instanceof HardwareWalletError &&
  error.code === ErrorCode.DeviceUnresponsive &&
  error.metadata?.errorName === 'LedgerDeviceIdLookupTimeoutError';

/**
 * Helper to get wallet type display name
 */
export const getHardwareWalletTypeName = (
  walletType?: HardwareWalletType | null,
): string => {
  switch (walletType) {
    case HardwareWalletType.Ledger:
      return strings('hardware_wallet.device_names.ledger');
    case HardwareWalletType.Qr:
      return strings('hardware_wallet.device_names.qr');
    default:
      return strings('hardware_wallet.device_names.hardware_wallet');
  }
};

/**
 * Get the hardware wallet type for a given address.
 *
 * @param address - The wallet address to check
 * @returns The HardwareWalletType if it's a hardware wallet, undefined otherwise
 */
export function getHardwareWalletTypeForAddress(
  address: string,
): HardwareWalletType | undefined {
  if (isHardwareAccount(address, [ExtendedKeyringTypes.ledger])) {
    return HardwareWalletType.Ledger;
  }
  if (
    isHardwareAccount(address, [
      ExtendedKeyringTypes.qr,
      ExtendedKeyringTypes.oneKey,
    ])
  ) {
    return HardwareWalletType.Qr;
  }
  return undefined;
}

/**
 * Resolve the transport-specific device id for a hardware wallet address.
 *
 * Some hardware wallets, like Ledger over BLE, require a persisted device id
 * to reconnect. Others, like QR signers, do not.
 * @param address - The wallet address to get the device id for. It cannot be an empty string.
 */
export async function getDeviceIdForAddress(
  address: NoEmptyAddress<string>, // !This value cannot be an empty string.
): Promise<string | undefined> {
  const walletType = getHardwareWalletTypeForAddress(address);

  switch (walletType) {
    case HardwareWalletType.Ledger:
      try {
        return await withLedgerDeviceIdLookupTimeout(getDeviceId());
      } catch (error) {
        // On cold app start, keyring mutex contention can delay device-id lookup.
        // Falling back to undefined lets the readiness flow recover via scan/connect.
        if (isLedgerDeviceIdLookupTimeoutError(error)) {
          return undefined;
        }
        throw error;
      }
    default:
      return undefined;
  }
}

/**
 * Whether signing this transaction needs blind signing on the device.
 *
 * `simpleSend` is typed by recipient, not calldata, so it can still carry
 * data; batches have no `TransactionMeta` of their own. Both, plus every
 * non-`simpleSend` type, sign content the device cannot show natively.
 */
export function requiresBlindSigningForTransaction(
  transaction?: Pick<
    TransactionMeta,
    'type' | 'txParams' | 'batchTransactions'
  >,
): boolean {
  if (!transaction) {
    return true;
  }

  const { type, txParams, batchTransactions } = transaction;

  if (batchTransactions?.length) {
    return true;
  }
  if (type !== TransactionType.simpleSend) {
    return true;
  }
  return Boolean(txParams?.data && txParams.data !== '0x');
}

/**
 * Returns i18n keys for connection tips based on the wallet type.
 */
export function getConnectionTipsForWalletType(
  walletType: HardwareWalletType | null,
): string[] {
  switch (walletType) {
    case HardwareWalletType.Ledger:
      return [
        'hardware_wallet.connecting.tip_unlock',
        'hardware_wallet.connecting.tip_open_app',
        'hardware_wallet.connecting.tip_enable_bluetooth',
      ];
    case HardwareWalletType.Qr:
      return [
        'hardware_wallet.connecting.qr_tip_scan',
        'hardware_wallet.connecting.qr_tip_align',
        'hardware_wallet.connecting.qr_tip_lighting',
      ];
    default:
      return [];
  }
}
