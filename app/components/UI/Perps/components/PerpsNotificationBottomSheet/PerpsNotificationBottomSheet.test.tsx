import React from 'react';
import { fireEvent, waitFor } from '@testing-library/react-native';
import PerpsNotificationBottomSheet from './PerpsNotificationBottomSheet';
import renderWithProvider from '../../../../../util/test/renderWithProvider';
import { strings } from '../../../../../../locales/i18n';
import { toast } from '@metamask/design-system-react-native';
import { useEnableFeatureNotifications } from '../../../../Views/Settings/NotificationsSettings/hooks/useEnableFeatureNotifications';

jest.mock('@metamask/design-system-react-native', () => ({
  ...jest.requireActual('@metamask/design-system-react-native'),
  toast: jest.fn(),
}));

// Mock DevLogger
jest.mock('../../../../../core/SDKConnect/utils/DevLogger', () => ({
  DevLogger: {
    log: jest.fn(),
  },
}));

jest.mock(
  '../../../../Views/Settings/NotificationsSettings/hooks/useEnableFeatureNotifications',
  () => ({
    useEnableFeatureNotifications: jest.fn(),
  }),
);

const mockEnableNotifications = jest.fn().mockResolvedValue(undefined);
jest.mocked(useEnableFeatureNotifications).mockReturnValue({
  enableFeatureNotifications: mockEnableNotifications,
  isEnabling: false,
});

describe('PerpsNotificationBottomSheet', () => {
  const mockOnClose = jest.fn();
  const defaultProps = {
    isVisible: true,
    onClose: mockOnClose,
    testID: 'perps-notification-bottom-sheet',
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should not render when not visible', () => {
    const { queryByTestId } = renderWithProvider(
      <PerpsNotificationBottomSheet {...defaultProps} isVisible={false} />,
    );

    expect(queryByTestId('perps-notification-bottom-sheet')).toBeNull();
  });

  it('should render correctly when visible', () => {
    const { getByText } = renderWithProvider(
      <PerpsNotificationBottomSheet {...defaultProps} />,
    );

    expect(
      getByText(strings('perps.tooltips.notifications.title')),
    ).toBeOnTheScreen();
    expect(
      getByText(strings('perps.tooltips.notifications.turn_on_button')),
    ).toBeOnTheScreen();
  });

  it('enables the Perps section only after Turn on is pressed', async () => {
    const { getByText } = renderWithProvider(
      <PerpsNotificationBottomSheet {...defaultProps} />,
    );

    expect(useEnableFeatureNotifications).toHaveBeenCalledWith('perps');
    expect(mockEnableNotifications).not.toHaveBeenCalled();

    fireEvent.press(
      getByText(strings('perps.tooltips.notifications.turn_on_button')),
    );

    await waitFor(() => {
      expect(mockEnableNotifications).toHaveBeenCalledTimes(1);
    });
  });

  it('reports a failed save and leaves the sheet open for retry', async () => {
    const testError = new Error('Test error');
    mockEnableNotifications.mockRejectedValueOnce(testError);

    const { getByText } = renderWithProvider(
      <PerpsNotificationBottomSheet {...defaultProps} />,
    );

    fireEvent.press(
      getByText(strings('perps.tooltips.notifications.turn_on_button')),
    );

    await waitFor(() => {
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: strings('notifications.feature_gate.error'),
        }),
      );
    });
    expect(mockOnClose).not.toHaveBeenCalled();
  });

  it('should use custom testID for button when provided', () => {
    const customTestID = 'custom-bottom-sheet';
    const { getByTestId } = renderWithProvider(
      <PerpsNotificationBottomSheet {...defaultProps} testID={customTestID} />,
    );

    expect(getByTestId(`${customTestID}-turn-on-button`)).toBeOnTheScreen();
  });
});
