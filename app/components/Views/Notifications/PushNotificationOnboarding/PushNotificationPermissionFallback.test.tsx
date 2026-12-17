import React from 'react';
import { hasPushPrePromptBeenAnswered } from '../../../../util/notifications/constants/notification-storage-keys';
jest.mock(
  '../../../../util/notifications/constants/notification-storage-keys',
  () => ({
    hasPushPrePromptBeenAnswered: jest.fn(() => false),
  }),
);
import { act, render, waitFor } from '@testing-library/react-native';
import { flushPromises } from '../../../../util/test/utils';
import { resolveOsPushPermissionAction } from '../../../../util/notifications/utils/promptOsPushPermission';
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
const mockHasRequestedOsPrompt = jest.fn();

jest.mock(
  '../../../../util/notifications/utils/promptOsPushPermission',
  () => ({
    resolveOsPushPermissionAction: jest.fn(),
  }),
);

jest.mock('react-redux', () => ({
  useSelector: (selector: unknown) => (selector as () => boolean)(),
}));

jest.mock('../../../../selectors/onboarding', () => ({
  selectPushNotificationOsPromptRequested: () => mockHasRequestedOsPrompt(),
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
    mockHasRequestedOsPrompt.mockReturnValue(false);
    jest.mocked(resolveOsPushPermissionAction).mockResolvedValue('dialog');
    mockUseEnableNotifications.mockReturnValue({
      enableNotifications: mockEnableNotifications,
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

  it('does not silently enable notifications when the OS cannot ask again', async () => {
    mockVariant('push_permission');
    mockHasRequestedOsPrompt.mockReturnValue(true);
    jest.mocked(resolveOsPushPermissionAction).mockResolvedValue('settings');

    render(<PushNotificationPermissionFallback />);
    await act(flushPromises);

    expect(resolveOsPushPermissionAction).toHaveBeenCalledWith(true);
    expect(mockEnableNotifications).not.toHaveBeenCalled();
  });

  it('does not re-enable the master switch when already enabled', () => {
    mockVariant(null, true);
    mockUseEnableNotifications.mockReturnValue({
      ...mockUseEnableNotifications(),
      data: true,
    });

    render(<PushNotificationPermissionFallback />);

    expect(mockEnableNotifications).not.toHaveBeenCalled();
  });

  it('calls enableNotifications when the variant is push_permission and the OS can ask', async () => {
    mockVariant('push_permission');
    render(<PushNotificationPermissionFallback />);
    expect(mockUseEnableNotifications).toHaveBeenCalledWith({
      pushPromptMode: 'dialog-only',
    });
    await waitFor(() =>
      expect(mockEnableNotifications).toHaveBeenCalledWith('dialog'),
    );
  });

  it('calls enableNotifications only once for repeated re-renders with same variant', async () => {
    mockVariant('push_permission');

    const { rerender } = render(<PushNotificationPermissionFallback />);
    await waitFor(() =>
      expect(mockEnableNotifications).toHaveBeenCalledTimes(1),
    );

    rerender(<PushNotificationPermissionFallback />);
    rerender(<PushNotificationPermissionFallback />);

    expect(mockEnableNotifications).toHaveBeenCalledTimes(1);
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

  it('auto-enables notifications with an existing OS grant when eligible', async () => {
    mockVariant(null, true);
    jest.mocked(resolveOsPushPermissionAction).mockResolvedValue('granted');

    render(<PushNotificationPermissionFallback />);

    await waitFor(() =>
      expect(mockEnableNotifications).toHaveBeenCalledWith('granted'),
    );
  });

  it('holds off the OS request while the wallet home onboarding checklist is active', () => {
    mockVariant('push_permission');
    mockShouldShowWalletHomeOnboardingSteps.mockReturnValue(true);

    render(<PushNotificationPermissionFallback />);

    expect(mockEnableNotifications).not.toHaveBeenCalled();
  });

  it('requests once the checklist is no longer active', async () => {
    mockVariant('push_permission');
    mockShouldShowWalletHomeOnboardingSteps.mockReturnValue(true);

    const { rerender } = render(<PushNotificationPermissionFallback />);
    expect(mockEnableNotifications).not.toHaveBeenCalled();

    mockShouldShowWalletHomeOnboardingSteps.mockReturnValue(false);
    rerender(<PushNotificationPermissionFallback />);

    await waitFor(() =>
      expect(mockEnableNotifications).toHaveBeenCalledTimes(1),
    );
  });
});
