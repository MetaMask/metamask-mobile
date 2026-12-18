import { createDeferredPromise } from '@metamask/utils';
import { ControllerStorage } from '#app/store/persistConfig';
import StorageWrapper from '#app/store/storage-wrapper';
import { cleanupLegacySocialCaches } from './legacyCacheCleanup';
import { clearSocialTestSession, setupSocialTestSession } from '../testUtils';

jest.mock('#app/store/persistConfig', () => ({
  ControllerStorage: { getItem: jest.fn(), removeItem: jest.fn() },
}));
jest.mock('#app/store/storage-wrapper', () => ({
  __esModule: true,
  default: { getAllKeys: jest.fn(), getItem: jest.fn(), removeItem: jest.fn() },
}));
jest.mock('#app/core/Engine', () => ({
  __esModule: true,
  default: { context: {} },
}));
jest.mock('#app/core/ReactQueryService', () => ({
  __esModule: true,
  default: {},
}));

const controller = 'persist:SocialController';
const snapshot = '@MetaMask:socialLeaderboardSnapshot:weekly';
const otherSnapshot = '@MetaMask:socialLeaderboardSnapshot:monthly';

describe('legacy Social cache cleanup', () => {
  const files = new Map<string, string>();
  const mmkv = new Map<string, string>();

  beforeEach(() => {
    jest.resetAllMocks();
    files.clear();
    mmkv.clear();
    jest
      .mocked(ControllerStorage.removeItem)
      .mockImplementation(async (key): Promise<undefined> => {
        files.delete(key);
      });
    jest
      .mocked(StorageWrapper.getAllKeys)
      .mockImplementation(async () => [...mmkv.keys()]);
    jest.mocked(StorageWrapper.removeItem).mockImplementation(async (key) => {
      mmkv.delete(key);
    });
  });

  afterEach(clearSocialTestSession);

  it('removes only legacy caches without reading malformed data', async () => {
    files.set(controller, '{"following":');
    files.set(`${controller}Backup`, '{}');
    mmkv.set(snapshot, 'not JSON');
    mmkv.set(otherSnapshot, '{}');
    mmkv.set('@MetaMask:socialLeaderboardSnapshotBackup:weekly', '{}');
    mmkv.set('@MetaMask:socialTermsAccepted', 'true');
    mmkv.set('@MetaMask:socialLastTradeAt', '123');

    await cleanupLegacySocialCaches();

    expect([...files.keys()]).toEqual([`${controller}Backup`]);
    expect([...mmkv.keys()]).toEqual([
      '@MetaMask:socialLeaderboardSnapshotBackup:weekly',
      '@MetaMask:socialTermsAccepted',
      '@MetaMask:socialLastTradeAt',
    ]);
    expect(ControllerStorage.getItem).not.toHaveBeenCalled();
    expect(StorageWrapper.getItem).not.toHaveBeenCalled();
  });

  it('leaves unrelated state intact on repeated cleanup', async () => {
    files.set(controller, '{}');
    mmkv.set(snapshot, '{}');
    mmkv.set('@MetaMask:socialTermsAccepted', 'true');
    await cleanupLegacySocialCaches();

    await cleanupLegacySocialCaches();

    expect(files.size).toBe(0);
    expect([...mmkv.keys()]).toEqual(['@MetaMask:socialTermsAccepted']);
  });

  it('removes caches recreated by a rollback', async () => {
    await cleanupLegacySocialCaches();
    files.set(controller, '{"following":[]}');
    mmkv.set(otherSnapshot, '{}');

    await cleanupLegacySocialCaches();

    expect(files.size).toBe(0);
    expect(mmkv.size).toBe(0);
  });

  it('removes the controller file when MMKV enumeration fails', async () => {
    files.set(controller, '{}');
    jest.mocked(StorageWrapper.getAllKeys).mockRejectedValueOnce(new Error());

    await cleanupLegacySocialCaches();

    expect(files.size).toBe(0);
  });

  it('continues deleting snapshots after independent storage failures', async () => {
    mmkv.set(snapshot, '{}');
    mmkv.set(otherSnapshot, '{}');
    jest
      .mocked(ControllerStorage.removeItem)
      .mockRejectedValueOnce(new Error());
    jest.mocked(StorageWrapper.removeItem).mockRejectedValueOnce(new Error());

    await cleanupLegacySocialCaches();

    expect([...mmkv.keys()]).toEqual([snapshot]);
  });

  it('starts the session without waiting for the controller deletion', async () => {
    const pending = createDeferredPromise<undefined>();
    jest
      .mocked(ControllerStorage.removeItem)
      .mockReturnValueOnce(pending.promise);

    await setupSocialTestSession();

    expect(ControllerStorage.removeItem).toHaveBeenCalledWith(controller);
    pending.resolve(undefined);
  });
});
