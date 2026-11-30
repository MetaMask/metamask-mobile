import { sha256 } from '@noble/hashes/sha2';
import { base64ToBytes, type Json } from '@metamask/utils';

// Temporary: restores dev backups encrypted before the SRP-derived backup key, then rotates them to it. Remove with rekeyMpcBackup.

const AES_GCM_IV_LENGTH = 12;

interface LegacyImportKeyring {
  deserialize: (state: Json) => Promise<void>;
  rotateKeyShares: () => Promise<void>;
}

interface LegacyImportOptions {
  keyring: LegacyImportKeyring;
  cloudURL: string;
  getTwoFactorProfileToken: () => Promise<string>;
  getBearerToken: () => Promise<string>;
}

// JWT segments are base64url; the React Native `buffer` polyfill only decodes base64.
const getProfileId = (token: string): string => {
  const payload = token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/');
  return (
    JSON.parse(Buffer.from(payload, 'base64').toString('utf8')) as {
      sub: string;
    }
  ).sub;
};

export const getLegacyBackupKey = (bearerToken: string): Uint8Array =>
  sha256(
    new TextEncoder().encode(
      `mm-mobile-dev-backup:${getProfileId(bearerToken)}`,
    ),
  );

const request = async <Response>(
  url: string,
  token: string,
  body?: object,
): Promise<Response | undefined> => {
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) {
    throw new Error(`Legacy MPC backup import failed: ${response.status}`);
  }
  const text = await response.text();
  return text ? (JSON.parse(text) as Response) : undefined;
};

/** Loads a backup encrypted with the old dev key into the keyring, then rotates it to the current key. */
export const importLegacyBackup = async ({
  keyring,
  cloudURL,
  getTwoFactorProfileToken,
  getBearerToken,
}: LegacyImportOptions): Promise<void> => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { decrypt } = require('@metamask/cryptography/aes-gcm');
  const { createIdentity, CentrifugeIdentitySerializer } =
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('@metamask/mfa-wallet-network');

  const token = await getTwoFactorProfileToken();
  const net = await request<{ netId: string }>(`${cloudURL}/net-id`, token, {});
  const backup = await request<{ encryptedKeyShare: string; epoch: number }>(
    `${cloudURL}/load-key-share-backup`,
    token,
  );
  if (!net?.netId || !backup) {
    throw new Error('Legacy MPC backup import failed: missing backup');
  }
  const payload = base64ToBytes(backup.encryptedKeyShare);
  const plaintext: Uint8Array = await decrypt(
    getLegacyBackupKey(await getBearerToken()),
    payload.slice(0, AES_GCM_IV_LENGTH),
    payload.slice(AES_GCM_IV_LENGTH),
  );
  const keyShare = JSON.parse(new TextDecoder().decode(plaintext)) as Json;

  const identity = await createIdentity();
  await request(`${cloudURL}/register-client`, token, {
    clientNetId: identity.partyId,
  });
  await keyring.deserialize({
    netCreds: new CentrifugeIdentitySerializer().toJson(identity),
    keyShare,
    serverNetId: net.netId,
    shareEpoch: backup.epoch,
    tssSetup: null,
  });
  await keyring.rotateKeyShares();
};
