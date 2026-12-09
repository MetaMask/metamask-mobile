import React from 'react';
import { hasPushPrePromptBeenAnswered } from '../../../../util/notifications/constants/notification-storage-keys';
jest.mock(
  '../../../../util/notifications/constants/notification-storage-keys',
  () => ({
    hasPushPrePromptBeenAnswered: jest.fn(() => false),
  }),
);
import { render } from '@testing-library/react-native';
import PushNotificationPermissionFallback from './PushNotificationPermissionFallback';
import {
  usePushPrePromptVariant,
  type PushPrePromptVariant,
} from '../../../../util/notifications/hooks/usePushPrePromptVariant';
import { useEnableNotifications } from '../../../../util/notifications/hooks/useNotifications';

jest.mock(
  '../../../../util/notifications/hooks/usePushPrePromptVariant',
  () => ({
    usePushPrePromptVariant: jest.fn(),
  }),
);

jest.mock('../../../../util/notifications/hooks/useNotifications', () => ({
  useEnableNotifications: jest.fn(),
}));

const mockShouldShowWalletHomeOnboardingSteps = jest.fn();

jest.mock('react-redux', () => ({
  useSelector: (selector: unknown) => (selector as () => boolean)(),
}));

jest.mock('../../../../selectors/onboarding', () => ({
  selectShouldShowWalletHomeOnboardingSteps: () =>
    mockShouldShowWalletHomeOnboardingSteps(),
}));

const mockUsePushPrePromptVariant = jest.mocked(usePushPrePromptVariant);
const mockUseEnableNotifications = jest.mocked(useEnableNotifications);

const mockEnableNotifications = jest.fn().mockResolvedValue(undefined);

const mockVariant = (
  variant: PushPrePromptVariant,
  shouldAutoEnableNotifications = false,
) => {
  mockUsePushPrePromptVariant.mockReturnValue({
    dismiss: jest.fn(),
    isResolving: false,
    isHomeUnobstructed: true,
    markAnswered: jest.fn().mockResolvedValue(undefined),
    nativeOsPermissionEnabled: null,
    shouldAutoEnableNotifications,
    variant,
  });
};

describe('PushNotificationPermissionFallback', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(hasPushPrePromptBeenAnswered).mockReturnValue(false);
    mockShouldShowWalletHomeOnboardingSteps.mockReturnValue(false);
    mockUseEnableNotifications.mockReturnValue({
      enableNotifications: mockEnableNotifications,
      isEnablingNotifications: false,
      isEnablingPushNotifications: false,
      loading: false,
      error: null,
      data: false,
    });
    mockVariant(null);
  });

  it('suppresses the fallback after onboarding even with a stale eligible variant', () => {
    mockVariant('push_permission');
    jest.mocked(hasPushPrePromptBeenAnswered).mockReturnValue(true);

    render(<PushNotificationPermissionFallback />);

    expect(mockEnableNotifications).not.toHaveBeenCalled();
  });

  it('renders nothing', () => {
    const { toJSON } = render(<PushNotificationPermissionFallback />);
    expect(toJSON()).toBeNull();
  });

  it('calls enableNotifications when the variant is push_permission', () => {
    mockVariant('push_permission');
    render(<PushNotificationPermissionFallback />);
    expect(mockUseEnableNotifications).toHaveBeenCalledWith({
      pushPromptMode: 'dialog-only',
    });
    expect(mockEnableNotifications).toHaveBeenCalled();
  });

  it('calls enableNotifications only once for repeated re-renders with same variant', () => {
    mockVariant('push_permission');
    const initialCallCount = mockEnableNotifications.mock.calls.length;

    const { rerender } = render(<PushNotificationPermissionFallback />);
    const callsAfterMount = mockEnableNotifications.mock.calls.length;

    rerender(<PushNotificationPermissionFallback />);
    rerender(<PushNotificationPermissionFallback />);

    // No new calls should occur after the initial mount
    expect(mockEnableNotifications.mock.calls.length).toBe(callsAfterMount);
    expect(callsAfterMount).toBeGreaterThan(initialCallCount);
  });

  it('does not call enableNotifications when the variant is marketing_consent', () => {
    mockVariant('marketing_consent');
    render(<PushNotificationPermissionFallback />);
    expect(mockEnableNotifications).not.toHaveBeenCalled();
  });

  it('does not call enableNotifications when the variant is null', () => {
    mockVariant(null);
    render(<PushNotificationPermissionFallback />);
    expect(mockEnableNotifications).not.toHaveBeenCalled();
  });

  it('auto-enables notifications when shouldAutoEnableNotifications is true', () => {
    mockVariant(null, true);
    render(<PushNotificationPermissionFallback />);
    expect(mockEnableNotifications).toHaveBeenCalledTimes(1);
  });

  it('holds off the OS request while the wallet home onboarding checklist is active', () => {
    mockVariant('push_permission');
    mockShouldShowWalletHomeOnboardingSteps.mockReturnValue(true);

    render(<PushNotificationPermissionFallback />);

    expect(mockEnableNotifications).not.toHaveBeenCalled();
  });

  it('requests once the checklist is no longer active', () => {
    mockVariant('push_permission');
    mockShouldShowWalletHomeOnboardingSteps.mockReturnValue(true);

    const { rerender } = render(<PushNotificationPermissionFallback />);
    expect(mockEnableNotifications).not.toHaveBeenCalled();

    mockShouldShowWalletHomeOnboardingSteps.mockReturnValue(false);
    rerender(<PushNotificationPermissionFallback />);

    expect(mockEnableNotifications).toHaveBeenCalledTimes(1);
  });
});
