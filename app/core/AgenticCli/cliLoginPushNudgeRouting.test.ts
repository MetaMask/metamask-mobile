import { shouldShowCliLoginPushNudge } from './cliLoginPushNudgeRouting';

describe('cliLoginPushNudgeRouting', () => {
  describe('shouldShowCliLoginPushNudge', () => {
    it('returns true when MetaMask in-app notifications are off', () => {
      expect(
        shouldShowCliLoginPushNudge({
          isMetamaskNotificationsEnabled: false,
          isDevicePushRegistered: true,
          nativePushStatus: 'granted',
        }),
      ).toBe(true);
    });

    it('returns true when native push is not granted', () => {
      expect(
        shouldShowCliLoginPushNudge({
          isMetamaskNotificationsEnabled: true,
          isDevicePushRegistered: true,
          nativePushStatus: 'promptable',
        }),
      ).toBe(true);
    });

    it('returns true when push is not registered in the controller', () => {
      expect(
        shouldShowCliLoginPushNudge({
          isMetamaskNotificationsEnabled: true,
          isDevicePushRegistered: false,
          nativePushStatus: 'granted',
        }),
      ).toBe(true);
    });

    it('returns false when in-app, native, and push registration are all enabled', () => {
      expect(
        shouldShowCliLoginPushNudge({
          isMetamaskNotificationsEnabled: true,
          isDevicePushRegistered: true,
          nativePushStatus: 'granted',
        }),
      ).toBe(false);
    });
  });
});
