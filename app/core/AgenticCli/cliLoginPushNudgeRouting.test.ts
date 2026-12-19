import { shouldShowCliLoginPushNudge } from './cliLoginPushNudgeRouting';

describe('cliLoginPushNudgeRouting', () => {
  describe('shouldShowCliLoginPushNudge', () => {
    it('returns true when permission was revoked after registration', () => {
      expect(
        shouldShowCliLoginPushNudge({
          isDevicePushRegistered: true,
          nativePushStatus: 'denied',
        }),
      ).toBe(true);
    });

    it('returns true when native push is not granted', () => {
      expect(
        shouldShowCliLoginPushNudge({
          isDevicePushRegistered: true,
          nativePushStatus: 'promptable',
        }),
      ).toBe(true);
    });

    it('returns true when push is not registered in the controller', () => {
      expect(
        shouldShowCliLoginPushNudge({
          isDevicePushRegistered: false,
          nativePushStatus: 'granted',
        }),
      ).toBe(true);
    });

    it('returns false when in-app, native, and push registration are all enabled', () => {
      expect(
        shouldShowCliLoginPushNudge({
          isDevicePushRegistered: true,
          nativePushStatus: 'granted',
        }),
      ).toBe(false);
    });
  });
});
