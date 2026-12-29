import StorageWrapper from '../../../store/storage-wrapper';
import {
  hashRecoverySecret,
  storageRecoverySecretHashStore,
} from './recovery-secret-hash-store';

jest.mock('../../../store/storage-wrapper', () => ({
  __esModule: true,
  default: { getItem: jest.fn(), setItem: jest.fn() },
}));

const mockStorage = jest.mocked(StorageWrapper);

describe('storageRecoverySecretHashStore', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('saves the hash under a key for the wallet address', async () => {
    await storageRecoverySecretHashStore.save('0xAbC', 'hash');

    expect(mockStorage.setItem).toHaveBeenCalledWith(
      'MFA_RECOVERY_SECRET_HASH:0xabc',
      'hash',
    );
  });

  it('reads the hash regardless of address casing', async () => {
    mockStorage.getItem.mockResolvedValueOnce('hash');

    await expect(storageRecoverySecretHashStore.get('0xABC')).resolves.toBe(
      'hash',
    );
    expect(mockStorage.getItem).toHaveBeenCalledWith(
      'MFA_RECOVERY_SECRET_HASH:0xabc',
    );
  });

  it('returns undefined when no hash was saved', async () => {
    mockStorage.getItem.mockResolvedValueOnce(null);

    await expect(
      storageRecoverySecretHashStore.get('0xabc'),
    ).resolves.toBeUndefined();
  });
});

describe('hashRecoverySecret', () => {
  it('returns the SHA-256 of the secret as hex', async () => {
    await expect(hashRecoverySecret(new Uint8Array(0))).resolves.toBe(
      '0xe3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });

  it('differs for different secrets', async () => {
    expect(await hashRecoverySecret(new Uint8Array(32).fill(1))).not.toBe(
      await hashRecoverySecret(new Uint8Array(32).fill(2)),
    );
  });
});
