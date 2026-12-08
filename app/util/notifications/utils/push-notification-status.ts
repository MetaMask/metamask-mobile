import {
  isPushPermissionGranted,
  isPushPermissionPromptable,
} from '../services/NotificationService';

export interface NativePushPermissionStatus {
  nativeOsPermissionEnabled: boolean;
  nativeOsPermissionPromptable: boolean;
}

export const resolveNativePushPermissionStatus =
  async (): Promise<NativePushPermissionStatus> => {
    const nativeOsPermissionEnabled = await isPushPermissionGranted().catch(
      () => false,
    );

    if (nativeOsPermissionEnabled) {
      return {
        nativeOsPermissionEnabled,
        nativeOsPermissionPromptable: false,
      };
    }

    const nativeOsPermissionPromptable =
      await isPushPermissionPromptable().catch(() => false);

    return {
      nativeOsPermissionEnabled,
      nativeOsPermissionPromptable,
    };
  };
