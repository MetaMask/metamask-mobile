import { MockCollectiblesSocialApiClient } from '../clients/MockCollectiblesSocialApiClient';
import { buildCollectiblesSocialApiDataHarness } from '../../../../../../tests/integration/harnesses/collectibles-discovery/social-data-services';
import { buildPackPartnerIntegrationHarness } from '../../testUtils/packPartnerWorkflow';
import { buildCollectiblesPersistenceHarness } from '../../testUtils/collectiblesStorage';

describe('Collectibles data infrastructure', () => {
  it('creates and resets the workflow without calling the partner or the Snap', () => {
    const harness = buildPackPartnerIntegrationHarness();

    try {
      harness.resetWallet();

      expect(harness.fetchMock).not.toHaveBeenCalled();
      expect(harness.snapMock).not.toHaveBeenCalled();
    } finally {
      harness.cleanup();
    }
  });

  it('clears only Collectibles storage on wallet reset', async () => {
    const harness = buildCollectiblesPersistenceHarness();
    const key = 'snapshot';

    try {
      await harness.storage.setItem(harness.service.name, key, 'old wallet');
      await harness.storage.setItem('AnotherService', key, 'keep');

      await harness.service.clearCache();

      await expect(
        harness.storage.getItem(harness.service.name, key),
      ).resolves.toEqual({});
      await expect(
        harness.storage.getItem('AnotherService', key),
      ).resolves.toEqual({ result: 'keep' });
    } finally {
      harness.cleanup();
    }
  });

  it('connects the Social query bridge without fetching on startup', () => {
    const harness = buildCollectiblesSocialApiDataHarness(
      new MockCollectiblesSocialApiClient(),
    );

    try {
      expect(harness.ui.isFetching()).toBe(0);
      expect(harness.service.name).toBe('CollectiblesSocialApiDataService');
    } finally {
      harness.destroy();
    }
  });
});
