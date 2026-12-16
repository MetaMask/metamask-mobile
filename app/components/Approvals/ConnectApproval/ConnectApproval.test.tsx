import React from 'react';
import { act } from '@testing-library/react-native';
import useApprovalRequest from '../../Views/confirmations/hooks/useApprovalRequest';
import renderWithProvider from '../../../util/test/renderWithProvider';
import { backgroundState } from '../../../util/test/initial-root-state';
import { ApprovalTypes } from '../../../core/RPCMethods/RPCMethodMiddleware';
import ConnectApproval from './ConnectApproval';
import NotificationManager from '../../../core/NotificationManager';

jest.mock('../../Views/confirmations/hooks/useApprovalRequest');

const notification = {
  status: 'simple_notification',
  duration: 5000,
  title: 'Connected',
  description: 'Done',
};
let mockSchedule: (payload: typeof notification) => void;
let mockOnModalHide: () => void;

jest.mock('../../UI/AccountApproval', () => {
  const { View } =
    jest.requireActual<typeof import('react-native')>('react-native');
  return function MockAccountApproval(props: {
    onScheduleWalletConnectNotification: typeof mockSchedule;
  }): React.ReactElement {
    mockSchedule = props.onScheduleWalletConnectNotification;
    return <View testID="account-approval" />;
  };
});

jest.mock(
  'react-native-modal',
  () =>
    function MockReactNativeModal(props: {
      children: React.ReactElement;
      isVisible: boolean;
      onModalHide: () => void;
    }): React.ReactElement | null {
      mockOnModalHide = props.onModalHide;
      return props.isVisible ? props.children : null;
    },
);

jest.mock('../../../core/NotificationManager', () => ({
  showSimpleNotification: jest.fn(),
}));

const mockApprovalRequest = (type?: string): void => {
  jest.mocked(useApprovalRequest).mockReturnValue({
    approvalRequest: type
      ? {
          type,
          id: 'request',
          origin: 'https://example.com',
          time: 0,
          requestData: {},
          requestState: {},
          expectsResult: false,
        }
      : undefined,
    pageMeta: {},
    onConfirm: jest.fn(),
    onReject: jest.fn(),
  });
};

describe('ConnectApproval', () => {
  const showToast = jest.mocked(NotificationManager.showSimpleNotification);
  const renderApproval = () =>
    renderWithProvider(<ConnectApproval navigation={{}} />, {
      state: { engine: { backgroundState } },
    });

  beforeEach(() => {
    jest.clearAllMocks();
    mockApprovalRequest(ApprovalTypes.CONNECT_ACCOUNTS);
  });

  it.each([undefined, ApprovalTypes.ADD_ETHEREUM_CHAIN])(
    'hides account approval for request type %s',
    (type) => {
      mockApprovalRequest(type);

      expect(renderApproval().queryByTestId('account-approval')).toBeNull();
    },
  );

  it.each(['simple_notification', 'simple_notification_rejected'])(
    'shows %s once after the native hide callback',
    (status) => {
      const { rerender, getByTestId } = renderApproval();
      expect(getByTestId('account-approval')).toBeOnTheScreen();

      const toast = { ...notification, status };
      act(() => mockSchedule(toast));
      mockApprovalRequest(undefined);
      rerender(<ConnectApproval navigation={{}} />);
      expect(showToast).not.toHaveBeenCalled();
      act(() => {
        mockOnModalHide();
        mockOnModalHide();
      });

      expect(showToast).toHaveBeenCalledTimes(1);
      expect(showToast).toHaveBeenCalledWith(toast);
    },
  );

  it('discards the notification on unmount', () => {
    const { unmount } = renderApproval();
    act(() => mockSchedule(notification));

    unmount();
    act(() => mockOnModalHide());

    expect(showToast).not.toHaveBeenCalled();
  });
});
