import { KeyringTypes } from '@metamask/keyring-controller';

enum ExtendedKeyringTypes {
  simple = 'Simple Key Pair',
  hd = 'HD Key Tree',
  qr = 'QR Hardware Wallet Device',
  ledger = 'Ledger Hardware',
  oneKey = 'OneKey Hardware',
  money = 'Money Keyring',
  mpcMoney = 'MPC Money Keyring',
}

export default ExtendedKeyringTypes;

/**
 * Keyring types whose accounts are Money Accounts.
 *
 * Both the SRP-derived (`Money Keyring`) and MPC (`MPC Money Keyring`)
 * variants implement message signing only — neither has `signTransaction`, so
 * their transactions must stay externally signed and publish through the
 * EIP-7702 sponsored relay.
 */
export const MONEY_KEYRING_TYPES: string[] = [
  ExtendedKeyringTypes.money,
  ExtendedKeyringTypes.mpcMoney,
];

/**
 * Keyring types whose signing requires multi-factor authentication. Must
 * match `KEYRING_TYPES_REQUIRING_MFA` in `@metamask/transaction-pay-controller`
 * (not exported). The SRP-derived `Money Keyring` signs locally, so is absent.
 */
export const KEYRING_TYPES_REQUIRING_MFA: string[] = [
  ExtendedKeyringTypes.mpcMoney,
];

export enum HardwareDeviceTypes {
  LEDGER = 'Ledger',
  QR = 'QR Hardware',
}

/**
 * Maps keyring `.type` strings stored in KeyringController state to the
 * analytics device labels used by MetaMetrics and Sentinel, and omits
 * non-hardware keyrings (`HD Key Tree`, `Simple Key Pair`, `Snap Keyring`, etc.).
 */
export const HARDWARE_KEYRING_DEVICE_PROPERTY_MAP: Record<string, string> = {
  [KeyringTypes.ledger]: HardwareDeviceTypes.LEDGER,
  [KeyringTypes.trezor]: 'Trezor',
  [KeyringTypes.oneKey]: 'OneKey',
  [KeyringTypes.lattice]: 'Lattice',
  [KeyringTypes.qr]: HardwareDeviceTypes.QR,
};
