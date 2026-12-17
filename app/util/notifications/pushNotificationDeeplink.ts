import {
  KnownCaipNamespace,
  isStrictHexString,
  toCaipChainId,
  type CaipChainId,
  type Hex,
} from '@metamask/utils';

type UnknownRecord = Record<string, unknown>;
type PushNotificationData = Record<string, string | object>;

const WALLET_ACTIVITY_NOTIFICATION_TYPE = 'wallet_activity';

export const WALLET_ACTIVITY_DETAILS_HOST = 'activity-details';

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isPushNotificationData = (
  value: unknown,
): value is PushNotificationData =>
  isRecord(value) &&
  Object.values(value).every(
    (entry) =>
      typeof entry === 'string' ||
      (typeof entry === 'object' && entry !== null),
  );

const getDeeplink = (value: unknown): string | undefined =>
  isRecord(value) && typeof value.deeplink === 'string'
    ? value.deeplink
    : undefined;

export const extractPushNotificationData = (
  value: unknown,
): PushNotificationData | undefined => {
  if (!isPushNotificationData(value)) {
    return undefined;
  }

  if (typeof value.dataStr !== 'string') {
    return value;
  }

  try {
    const data = JSON.parse(value.dataStr);
    return isPushNotificationData(data) ? data : value;
  } catch {
    return value;
  }
};

const parseEvmChainId = (rawChainId: unknown): CaipChainId | undefined => {
  if (typeof rawChainId !== 'string' || !/^[1-9]\d*$/.test(rawChainId)) {
    return undefined;
  }

  const chainIdNumber = Number(rawChainId);
  if (!Number.isSafeInteger(chainIdNumber) || chainIdNumber <= 0) {
    return undefined;
  }

  return toCaipChainId(KnownCaipNamespace.Eip155, String(chainIdNumber));
};

export const parseHex = (value: unknown, length: number): Hex | undefined => {
  if (typeof value !== 'string') {
    return undefined;
  }

  const trimmed = value.trim();
  if (trimmed.length !== length || !isStrictHexString(trimmed)) {
    return undefined;
  }

  return trimmed.toLowerCase() as Hex;
};

const buildWalletActivityDeeplink = (
  data: PushNotificationData | undefined,
): string | undefined => {
  if (!data || data.notification_type !== WALLET_ACTIVITY_NOTIFICATION_TYPE) {
    return undefined;
  }

  const chainId = parseEvmChainId(data.chain_id);
  const txHash = parseHex(data.tx_hash, 66);
  const notifiedAddress = parseHex(data.notified_address, 42);

  if (!chainId || !txHash || !notifiedAddress) {
    return undefined;
  }

  return `metamask://${WALLET_ACTIVITY_DETAILS_HOST}?chainId=${encodeURIComponent(chainId)}&txHash=${encodeURIComponent(txHash)}&accountAddress=${encodeURIComponent(notifiedAddress)}`;
};

/**
 * Normalizes the payload shapes used by RNFirebase and locally displayed
 * Notifee notifications into one deeplink contract.
 */
export const extractPushNotificationDeeplink = (
  value: unknown,
): string | undefined => {
  const deeplink = getDeeplink(value);
  if (deeplink) {
    return deeplink;
  }

  const data = extractPushNotificationData(value);
  return getDeeplink(data) ?? buildWalletActivityDeeplink(data);
};
