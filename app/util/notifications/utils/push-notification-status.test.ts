import {
  isPushPermissionGranted,
  isPushPermissionPromptable,
} from '../services/NotificationService';
import { resolveNativePushPermissionStatus } from './push-notification-status';

jest.mock('../services/NotificationService', () => ({
  isPushPermissionGranted: jest.fn(),
  isPushPermissionPromptable: jest.fn(),
}));

const mockIsPushPermissionGranted = jest.mocked(isPushPermissionGranted);
const mockIsPushPermissionPromptable = jest.mocked(isPushPermissionPromptable);

describe('push-notification-status', () => {
  beforeEach(() => {
    mockIsPushPermissionGranted.mockReset();
    mockIsPushPermissionPromptable.mockReset();
  });

  it('resolves granted status without checking promptability', async () => {
    mockIsPushPermissionGranted.mockResolvedValue(true);

    const nativePushPermissionStatus =
      await resolveNativePushPermissionStatus();

    expect(nativePushPermissionStatus).toEqual({
      nativeOsPermissionEnabled: true,
      nativeOsPermissionPromptable: false,
    });
    expect(mockIsPushPermissionPromptable).not.toHaveBeenCalled();
  });

  it('resolves promptable native push permission status when not granted', async () => {
    mockIsPushPermissionGranted.mockResolvedValue(false);
    mockIsPushPermissionPromptable.mockResolvedValue(true);

    const nativePushPermissionStatus =
      await resolveNativePushPermissionStatus();

    expect(nativePushPermissionStatus).toEqual({
      nativeOsPermissionEnabled: false,
      nativeOsPermissionPromptable: true,
    });
  });

  it('treats native permission errors as disabled and not promptable', async () => {
    mockIsPushPermissionGranted.mockRejectedValue(new Error('nope'));
    mockIsPushPermissionPromptable.mockRejectedValue(new Error('nope'));

    const nativePushPermissionStatus =
      await resolveNativePushPermissionStatus();

    expect(nativePushPermissionStatus).toEqual({
      nativeOsPermissionEnabled: false,
      nativeOsPermissionPromptable: false,
    });
  });
});
