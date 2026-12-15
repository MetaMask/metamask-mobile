import React from 'react';
import { fireEvent, screen } from '@testing-library/react-native';
import renderWithProvider from '../../../../util/test/renderWithProvider';
import { strings } from '../../../../../locales/i18n';
import { NotificationSettingsViewSelectorsIDs } from './NotificationSettingsView.testIds';
import { PushPermissionWarning } from './PushPermissionWarning';
import { useOsPushPermissionMissing } from './hooks/useOsPushPermissionMissing';

jest.mock('./hooks/useOsPushPermissionMissing', () => ({
  useOsPushPermissionMissing: jest.fn(),
}));

const mockUseOsPushPermissionMissing = jest.mocked(useOsPushPermissionMissing);
const mockOpenPushPermissionSettings = jest.fn();

const arrangePermission = (isMissing: boolean) => {
  mockUseOsPushPermissionMissing.mockReturnValue({
    isMissing,
    openPushPermissionSettings: mockOpenPushPermissionSettings,
  });
};

describe('PushPermissionWarning', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    arrangePermission(true);
  });

  it('shows the warning copy and CTA when visible and permission is missing', () => {
    renderWithProvider(<PushPermissionWarning visible />);

    expect(
      screen.getByText(strings('app_settings.push_permission_denied')),
    ).toBeOnTheScreen();
    expect(
      screen.getByText(strings('app_settings.push_permission_open_settings')),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId(
        NotificationSettingsViewSelectorsIDs.PUSH_PERMISSION_WARNING,
      ),
    ).toBeOnTheScreen();
  });

  it('renders nothing when the push channel is off', () => {
    renderWithProvider(<PushPermissionWarning visible={false} />);

    expect(
      screen.queryByTestId(
        NotificationSettingsViewSelectorsIDs.PUSH_PERMISSION_WARNING,
      ),
    ).not.toBeOnTheScreen();
  });

  it('renders nothing when OS push permission is granted', () => {
    arrangePermission(false);

    renderWithProvider(<PushPermissionWarning visible />);

    expect(
      screen.queryByTestId(
        NotificationSettingsViewSelectorsIDs.PUSH_PERMISSION_WARNING,
      ),
    ).not.toBeOnTheScreen();
  });

  it('opens the recovery action from the CTA', () => {
    renderWithProvider(<PushPermissionWarning visible />);

    fireEvent.press(
      screen.getByTestId(
        NotificationSettingsViewSelectorsIDs.PUSH_PERMISSION_SETTINGS_BUTTON,
      ),
    );

    expect(mockOpenPushPermissionSettings).toHaveBeenCalledTimes(1);
  });

  it('accepts custom test IDs for callers that need their own selectors', () => {
    renderWithProvider(
      <PushPermissionWarning
        visible
        testID="custom-warning"
        actionButtonTestID="custom-warning-button"
      />,
    );

    expect(screen.getByTestId('custom-warning')).toBeOnTheScreen();
    expect(screen.getByTestId('custom-warning-button')).toBeOnTheScreen();
  });
});
