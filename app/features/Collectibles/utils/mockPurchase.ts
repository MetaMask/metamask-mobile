import StorageWrapper from '#app/store/storage-wrapper';

export type MockPurchaseMode = 'off' | 'success' | 'failure';

export const mockPurchaseModes: readonly MockPurchaseMode[] = [
  'off',
  'success',
  'failure',
];

const mockPurchaseStorageKey = 'collectibles_dev_mock_purchase_mode';

export const mockPurchaseDelayMs = 1000;

export function isCollectiblesDevOptionsEnabled() {
  return process.env.MM_ENABLE_SETTINGS_PAGE_DEV_OPTIONS === 'true';
}

function isMockPurchaseMode(value: string | null): value is MockPurchaseMode {
  return value === 'off' || value === 'success' || value === 'failure';
}

export function getCollectiblesMockPurchaseMode() {
  if (!isCollectiblesDevOptionsEnabled()) {
    return 'off' as const;
  }

  const stored = StorageWrapper.getItemSync(mockPurchaseStorageKey);
  return isMockPurchaseMode(stored) ? stored : ('off' as const);
}

export async function setCollectiblesMockPurchaseMode(mode: MockPurchaseMode) {
  if (!isCollectiblesDevOptionsEnabled()) {
    return;
  }

  if (mode === 'off') {
    await StorageWrapper.removeItem(mockPurchaseStorageKey);
    return;
  }

  await StorageWrapper.setItem(mockPurchaseStorageKey, mode);
}
