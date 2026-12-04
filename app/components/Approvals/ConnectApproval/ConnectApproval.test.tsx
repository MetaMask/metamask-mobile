import React from 'react';
import useApprovalRequest from '../../Views/confirmations/hooks/useApprovalRequest';
import renderWithProvider from '../../../util/test/renderWithProvider';
import { backgroundState } from '../../../util/test/initial-root-state';
import { ApprovalTypes } from '../../../core/RPCMethods/RPCMethodMiddleware';
import { ApprovalRequest } from '@metamask/approval-controller';
import ConnectApproval from './ConnectApproval';
import NotificationManager from '../../../core/NotificationManager';

jest.mock('../../Views/confirmations/hooks/useApprovalRequest');

const mockAccountApprovalProps: {
  onScheduleWalletConnectNotification?: (notification: {
    status: string;
    duration: number;
    title: string;
    description: string;
  }) => void;
} = {};

// Mock AccountApproval to avoid deep render tree accessing Engine.context
jest.mock('../../UI/AccountApproval', () => {
  const MockReact = jest.requireActual<typeof import('react')>('react');
  return {
    __esModule: true,
    default: (props: {
      onScheduleWalletConnectNotification?: (notification: {
        status: string;
        duration: number;
        title: string;
        description: string;
      }) => void;
    }) => {
      mockAccountApprovalProps.onScheduleWalletConnectNotification =
        props.onScheduleWalletConnectNotification;
      return MockReact.createElement(MockReact.Fragment, null);
    },
  };
});

const mockApprovalModalHide: { current?: () => void } = {};

jest.mock('react-native-modal', () => {
  const MockReact = jest.requireActual<typeof import('react')>('react');

  function MockReactNativeModal({
    children,
    isVisible,
    onModalHide,
  }: {
    children: React.ReactNode;
    isVisible: boolean;
    onModalHide?: () => void;
  }) {
    const wasVisibleRef = MockReact.useRef(false);
    mockApprovalModalHide.current = onModalHide;
    MockReact.useEffect(() => {
      if (wasVisibleRef.current && !isVisible) {
        onModalHide?.();
      }
      wasVisibleRef.current = isVisible;
    }, [isVisible, onModalHide]);
    return isVisible
      ? MockReact.createElement(MockReact.Fragment, null, children)
      : null;
  }

  return {
    __esModule: true,
    default: MockReactNativeModal,
  };
});

jest.mock('../../../core/NotificationManager', () => ({
  __esModule: true,
  default: {
    showSimpleNotification: jest.fn(),
  },
}));

// TODO: Replace "any" with type
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mockApprovalRequest = (approvalRequest?: ApprovalRequest<any>) => {
  (
    useApprovalRequest as jest.MockedFn<typeof useApprovalRequest>
  ).mockReturnValue({
    approvalRequest,
    pageMeta: {},
    onConfirm: jest.fn(),
    onReject: jest.fn(),
    // TODO: Replace "any" with type
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any);
};

describe('ConnectApproval', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('sets isVisible to false if no approval request', () => {
    mockApprovalRequest(undefined);

    const { toJSON } = renderWithProvider(<ConnectApproval navigation={{}} />, {
      state: { engine: { backgroundState } },
    });
    expect(toJSON()).toBeNull();
  });

  it('sets isVisible to false if incorrect approval request type', () => {
    // TODO: Replace "any" with type
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    mockApprovalRequest({ type: ApprovalTypes.ADD_ETHEREUM_CHAIN } as any);

    const { toJSON } = renderWithProvider(<ConnectApproval navigation={{}} />, {
      state: { engine: { backgroundState } },
    });
    expect(toJSON()).toBeNull();
  });

  it('shows the wallet connect notification after the approval modal hides', () => {
    const notification = {
      status: 'simple_notification',
      duration: 5000,
      title: 'Connected',
      description: 'Done',
    };
    mockApprovalRequest({
      type: ApprovalTypes.CONNECT_ACCOUNTS,
    } as never);
    const { rerender } = renderWithProvider(
      <ConnectApproval navigation={{}} />,
      {
        state: { engine: { backgroundState } },
      },
    );

    mockAccountApprovalProps.onScheduleWalletConnectNotification?.(
      notification,
    );
    expect(
      jest.mocked(NotificationManager.showSimpleNotification),
    ).not.toHaveBeenCalled();

    mockApprovalRequest(undefined);
    rerender(<ConnectApproval navigation={{}} />);

    expect(
      jest.mocked(NotificationManager.showSimpleNotification),
    ).toHaveBeenCalledWith(notification);
  });

  it('does not show the wallet connect notification when the screen unmounts first', () => {
    mockApprovalRequest({
      type: ApprovalTypes.CONNECT_ACCOUNTS,
    } as never);
    const { unmount } = renderWithProvider(
      <ConnectApproval navigation={{}} />,
      {
        state: { engine: { backgroundState } },
      },
    );
    mockAccountApprovalProps.onScheduleWalletConnectNotification?.({
      status: 'simple_notification',
      duration: 5000,
      title: 'Connected',
      description: 'Done',
    });
    const hide = mockApprovalModalHide.current;

    unmount();
    hide?.();

    expect(
      jest.mocked(NotificationManager.showSimpleNotification),
    ).not.toHaveBeenCalled();
  });
});
