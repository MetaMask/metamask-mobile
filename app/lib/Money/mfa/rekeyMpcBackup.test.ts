import Engine from '../../../core/Engine';
import StorageWrapper from '../../../store/storage-wrapper';
import { isRealMpcMoneyKeyringBuildEnabled } from '../../../constants/featureFlags';
import { MpcMoneyKeyring } from '../../../core/MpcMoneyKeyring/MpcMoneyKeyring';
import {
  MPC_BACKUP_REKEYED_STORAGE_KEY,
  clearMpcBackupRekeyed,
  markMpcBackupRekeyed,
  rekeyMpcBackup,
} from './rekeyMpcBackup';

jest.mock('../../../store/storage-wrapper', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(),
    setItem: jest.fn(async () => Promise.resolve()),
    removeItem: jest.fn(async () => Promise.resolve()),
  },
}));

jest.mock('../../../constants/featureFlags', () => ({
  isRealMpcMoneyKeyringBuildEnabled: jest.fn(),
}));

const mockRotateKeyShares = jest.fn();

jest.mock('../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      KeyringController: {
        state: { keyrings: [] },
        withKeyring: jest.fn(),
      },
    },
  },
}));

const { KeyringController } = Engine.context as unknown as {
  KeyringController: {
    state: { keyrings: { type: string; accounts: string[] }[] };
    withKeyring: jest.Mock;
  };
};

const setKeyrings = (keyrings: { type: string; accounts: string[] }[]) => {
  KeyringController.state.keyrings = keyrings;
};

describe('rekeyMpcBackup', () => {
  beforeEach(() => {
    jest.mocked(isRealMpcMoneyKeyringBuildEnabled).mockReturnValue(true);
    jest.mocked(StorageWrapper.getItem).mockResolvedValue(null);
    setKeyrings([{ type: MpcMoneyKeyring.type, accounts: ['0x1'] }]);
    mockRotateKeyShares.mockResolvedValue(undefined);
    KeyringController.withKeyring.mockImplementation(
      async (_selector, operation) =>
        operation({ keyring: { rotateKeyShares: mockRotateKeyShares } }),
    );
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('rotates the MPC key shares once and remembers it', async () => {
    await rekeyMpcBackup();

    expect(KeyringController.withKeyring).toHaveBeenCalledWith(
      { type: MpcMoneyKeyring.type },
      expect.any(Function),
    );
    expect(mockRotateKeyShares).toHaveBeenCalledTimes(1);
    expect(StorageWrapper.setItem).toHaveBeenCalledWith(
      MPC_BACKUP_REKEYED_STORAGE_KEY,
      'true',
    );
  });

  it('skips accounts already on the current backup key', async () => {
    jest.mocked(StorageWrapper.getItem).mockResolvedValue('true');

    await rekeyMpcBackup();

    expect(mockRotateKeyShares).not.toHaveBeenCalled();
  });

  it('skips wallets without an MPC Money account', async () => {
    setKeyrings([{ type: MpcMoneyKeyring.type, accounts: [] }]);

    await rekeyMpcBackup();

    expect(KeyringController.withKeyring).not.toHaveBeenCalled();
  });

  it('skips builds without the real MPC keyring', async () => {
    jest.mocked(isRealMpcMoneyKeyringBuildEnabled).mockReturnValue(false);

    await rekeyMpcBackup();

    expect(KeyringController.withKeyring).not.toHaveBeenCalled();
  });

  it('tries again next time when the rotation fails', async () => {
    mockRotateKeyShares.mockRejectedValue(new Error('cancelled'));

    await expect(rekeyMpcBackup()).rejects.toThrow('cancelled');

    expect(StorageWrapper.setItem).not.toHaveBeenCalled();
  });

  it('runs one rotation for overlapping calls', async () => {
    await Promise.all([rekeyMpcBackup(), rekeyMpcBackup()]);

    expect(mockRotateKeyShares).toHaveBeenCalledTimes(1);
  });

  it('marks and clears the rotation state', async () => {
    await markMpcBackupRekeyed();
    await clearMpcBackupRekeyed();

    expect(StorageWrapper.setItem).toHaveBeenCalledWith(
      MPC_BACKUP_REKEYED_STORAGE_KEY,
      'true',
    );
    expect(StorageWrapper.removeItem).toHaveBeenCalledWith(
      MPC_BACKUP_REKEYED_STORAGE_KEY,
    );
  });
});
