import { shouldShowFeatureNotificationNudge } from './shouldShowFeatureNotificationNudge';

const mockGetPreferences = jest.fn();
const mockPermissionGranted = jest.fn();
jest.mock('../../../actions/notification/helpers', () => ({
  getNotificationPreferences: () => mockGetPreferences(),
}));
jest.mock('../services/NotificationService', () => ({
  isPushPermissionGranted: () => mockPermissionGranted(),
}));

describe('shouldShowFeatureNotificationNudge', () => {
  // Both feature sections have the same rules. The caller tests verify
  // selection with conflicting settings between Perps and Agent wallet.
  const feature = 'perps';

  beforeEach(() => {
    jest.clearAllMocks();
    mockPermissionGranted.mockResolvedValue(true);
  });

  it.each([
    { push: false, inApp: false, expected: true },
    { push: false, inApp: true, expected: false },
    { push: true, inApp: false, expected: false },
    { push: true, inApp: true, expected: false },
  ])(
    'checks the saved channels on a ready device: %o',
    async ({ push, inApp, expected }) => {
      mockGetPreferences.mockResolvedValue({
        [feature]: {
          pushNotificationsEnabled: push,
          inAppNotificationsEnabled: inApp,
        },
      });

      const show = await shouldShowFeatureNotificationNudge(feature, true);

      expect(show).toBe(expected);
    },
  );

  it.each([
    { registered: false, granted: true },
    { registered: true, granted: false },
  ])(
    'does not need an AUS read for incomplete device setup: %o',
    async ({ registered, granted }) => {
      mockPermissionGranted.mockResolvedValue(granted);

      const show = await shouldShowFeatureNotificationNudge(
        feature,
        registered,
      );

      expect(show).toBe(true);
      expect(mockGetPreferences).not.toHaveBeenCalled();
    },
  );

  it('offers setup when no preferences exist yet', async () => {
    mockGetPreferences.mockResolvedValue(null);

    const show = await shouldShowFeatureNotificationNudge(feature, true);

    expect(show).toBe(true);
  });
});
