import { maybePromptPushPermissionAfterCliLogin } from './promptPushNotificationPermission';

const mockIsNotificationsFeatureEnabled = jest.fn();
const mockGetPushPermissionStatus = jest.fn();
const mockEmit = jest.fn();
const mockGetState = jest.fn();

jest.mock('../../util/notifications/constants', () => ({
  isNotificationsFeatureEnabled: () => mockIsNotificationsFeatureEnabled(),
}));

jest.mock('../../util/notifications/services/NotificationService', () => ({
  getPushPermissionStatus: () => mockGetPushPermissionStatus(),
}));

jest.mock('../../store', () => ({
  store: {
    getState: () => mockGetState(),
  },
}));

jest.mock('./cliLoginPushNudgeSignal', () => ({
  emitCliLoginPushNudge: () => mockEmit(),
}));

jest.mock('../SDKConnectV2/services/logger', () => ({
  __esModule: true,
  default: { warn: jest.fn() },
}));

describe('maybePromptPushPermissionAfterCliLogin', () => {
  const registrationState = (master: boolean, fcmToken: string) => ({
    engine: {
      backgroundState: {
        NotificationServicesController: {
          isNotificationServicesEnabled: master,
        },
        NotificationServicesPushController: { isPushEnabled: true, fcmToken },
      },
    },
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockIsNotificationsFeatureEnabled.mockReturnValue(true);
    mockGetPushPermissionStatus.mockResolvedValue('promptable');
    mockGetState.mockReturnValue(registrationState(true, 'test-token'));
  });

  it('bails when the notifications feature is disabled', async () => {
    mockIsNotificationsFeatureEnabled.mockReturnValue(false);

    await maybePromptPushPermissionAfterCliLogin();

    expect(mockGetPushPermissionStatus).not.toHaveBeenCalled();
    expect(mockEmit).not.toHaveBeenCalled();
  });

  it('does nothing when in-app, native, and push registration are all enabled', async () => {
    mockGetPushPermissionStatus.mockResolvedValue('granted');

    await maybePromptPushPermissionAfterCliLogin();

    expect(mockEmit).not.toHaveBeenCalled();
  });

  it.each([
    { master: false, token: 'test-token' },
    { master: true, token: '' },
  ])(
    'nudges with OS permission but incomplete registration: %o',
    async ({ master, token }) => {
      mockGetPushPermissionStatus.mockResolvedValue('granted');
      mockGetState.mockReturnValue(registrationState(master, token));

      await maybePromptPushPermissionAfterCliLogin();

      expect(mockEmit).toHaveBeenCalledTimes(1);
    },
  );

  it('emits the nudge signal when native push is promptable', async () => {
    mockGetPushPermissionStatus.mockResolvedValue('promptable');

    await maybePromptPushPermissionAfterCliLogin();

    expect(mockEmit).toHaveBeenCalledTimes(1);
  });

  it('emits the nudge signal when native permission was previously denied', async () => {
    mockGetPushPermissionStatus.mockResolvedValue('denied');

    await maybePromptPushPermissionAfterCliLogin();

    expect(mockEmit).toHaveBeenCalledTimes(1);
  });

  it('re-emits the nudge on every eligible CLI login', async () => {
    mockGetPushPermissionStatus.mockResolvedValue('promptable');

    await maybePromptPushPermissionAfterCliLogin();
    await maybePromptPushPermissionAfterCliLogin();

    expect(mockEmit).toHaveBeenCalledTimes(2);
  });

  it('never rejects when the permission status lookup throws', async () => {
    mockGetPushPermissionStatus.mockRejectedValue(new Error('status boom'));

    await expect(
      maybePromptPushPermissionAfterCliLogin(),
    ).resolves.toBeUndefined();
    expect(mockEmit).not.toHaveBeenCalled();
  });
});
