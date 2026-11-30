import { decrypt } from '@metamask/cryptography/aes-gcm';
import { bytesToBase64 } from '@metamask/utils';
import { sha256 } from '@noble/hashes/sha2';
import { getLegacyBackupKey, importLegacyBackup } from './legacy-backup-import';

jest.mock('@metamask/cryptography/aes-gcm', () => ({
  decrypt: jest.fn(),
}));

jest.mock('@metamask/mfa-wallet-network', () => ({
  createIdentity: jest.fn(async () => ({ partyId: 'client-net-id' })),
  CentrifugeIdentitySerializer: class {
    toJson(identity: { partyId: string }) {
      return { partyId: identity.partyId, secret: 'x' };
    }
  },
}));

const toBase64Url = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');
const BEARER_TOKEN = `${toBase64Url({ alg: 'RS256' })}.${toBase64Url({ sub: 'profile-1' })}.sig`;
const CLOUD_URL = 'https://mpc.example/v1';
const KEY_SHARE = { share: 'json' };
const PAYLOAD = new Uint8Array([...new Array(12).fill(7), 1, 2, 3]);

const jsonResponse = (body?: object, status = 200) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => (body ? JSON.stringify(body) : ''),
  }) as Response;

describe('getLegacyBackupKey', () => {
  it('derives the old dev backup key from the profile id', () => {
    expect(getLegacyBackupKey(BEARER_TOKEN)).toStrictEqual(
      sha256(new TextEncoder().encode('mm-mobile-dev-backup:profile-1')),
    );
  });
});

describe('importLegacyBackup', () => {
  const keyring = {
    deserialize: jest.fn(async () => undefined),
    rotateKeyShares: jest.fn(async () => undefined),
  };
  const fetchMock = jest.fn();

  beforeEach(() => {
    global.fetch = fetchMock;
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/net-id')) {
        return jsonResponse({ netId: 'server-net-id' });
      }
      if (url.endsWith('/load-key-share-backup')) {
        return jsonResponse({
          encryptedKeyShare: bytesToBase64(PAYLOAD),
          epoch: 3,
        });
      }
      return jsonResponse(undefined, 204);
    });
    jest
      .mocked(decrypt)
      .mockResolvedValue(new TextEncoder().encode(JSON.stringify(KEY_SHARE)));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  const run = async () =>
    importLegacyBackup({
      keyring,
      cloudURL: CLOUD_URL,
      getTwoFactorProfileToken: jest.fn().mockResolvedValue('aal2-token'),
      getBearerToken: jest.fn().mockResolvedValue(BEARER_TOKEN),
    });

  it('decrypts the backup with the old key, registers this device and loads the share', async () => {
    await run();

    expect(decrypt).toHaveBeenCalledWith(
      getLegacyBackupKey(BEARER_TOKEN),
      PAYLOAD.slice(0, 12),
      PAYLOAD.slice(12),
    );
    expect(fetchMock).toHaveBeenCalledWith(`${CLOUD_URL}/register-client`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer aal2-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ clientNetId: 'client-net-id' }),
    });
    expect(keyring.deserialize).toHaveBeenCalledWith({
      netCreds: { partyId: 'client-net-id', secret: 'x' },
      keyShare: KEY_SHARE,
      serverNetId: 'server-net-id',
      shareEpoch: 3,
      tssSetup: null,
    });
  });

  it('rotates the loaded share so its backup moves to the current key', async () => {
    await run();

    expect(keyring.rotateKeyShares).toHaveBeenCalledTimes(1);
  });

  it('throws without registering this device when the old key does not decrypt the backup', async () => {
    jest.mocked(decrypt).mockRejectedValue(new Error('bad tag'));

    await expect(run()).rejects.toThrow('bad tag');

    expect(fetchMock).not.toHaveBeenCalledWith(
      `${CLOUD_URL}/register-client`,
      expect.anything(),
    );
    expect(keyring.deserialize).not.toHaveBeenCalled();
  });

  it('throws when the MPC service has no backup', async () => {
    fetchMock.mockResolvedValue(jsonResponse(undefined, 404));

    await expect(run()).rejects.toThrow('Legacy MPC backup import failed: 404');
  });
});
