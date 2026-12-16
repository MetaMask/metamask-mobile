import type { AccountTreeControllerInitMessenger } from '../../../../multichain-accounts/messengers/account-tree-controller-messenger';
import { getAccountTreeControllerInstanceOptions } from './account-tree-controller';
import { AnalyticsEventBuilder } from '../../../../util/analytics/AnalyticsEventBuilder';
import { MetaMetricsEvents } from '../../../Analytics';

jest.mock('../../../../util/analytics/AnalyticsEventBuilder');

describe('getAccountTreeControllerInstanceOptions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (AnalyticsEventBuilder.createEventBuilder as jest.Mock).mockReturnValue({
      addProperties: jest.fn().mockReturnThis(),
      build: jest.fn().mockReturnValue({
        name: MetaMetricsEvents.PROFILE_ACTIVITY_UPDATED.category,
        properties: { action: 'Backup Completed' },
      }),
    });
  });

  describe('onBackupAndSyncEvent', () => {
    it('calls AnalyticsController:trackEvent via initMessenger', () => {
      const call = jest.fn();
      const options = getAccountTreeControllerInstanceOptions({
        call,
      } as unknown as AccountTreeControllerInitMessenger);
      const onBackupAndSyncEvent = options.backupAndSync?.onBackupAndSyncEvent;

      onBackupAndSyncEvent?.({
        action: 'Backup Completed',
      } as unknown as Parameters<NonNullable<typeof onBackupAndSyncEvent>>[0]);

      expect(AnalyticsEventBuilder.createEventBuilder).toHaveBeenCalledWith(
        MetaMetricsEvents.PROFILE_ACTIVITY_UPDATED.category,
      );
      expect(call).toHaveBeenCalledWith(
        'AnalyticsController:trackEvent',
        expect.objectContaining({
          name: MetaMetricsEvents.PROFILE_ACTIVITY_UPDATED.category,
          properties: { action: 'Backup Completed' },
        }),
      );
    });
  });
});
