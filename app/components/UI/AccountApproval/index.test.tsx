import React from 'react';
import { Linking } from 'react-native';
import { fireEvent, waitFor } from '@testing-library/react-native';
import { RequestSourceFlow } from '@metamask/phishing-controller';
import AccountApproval from '.';
import { backgroundState } from '../../../util/test/initial-root-state';
import renderWithProvider from '../../../util/test/renderWithProvider';
import { MOCK_ACCOUNTS_CONTROLLER_STATE } from '../../../util/test/accountsControllerTestUtils';
import { MetaMetricsEvents } from '../../../core/Analytics';
import { AccountApprovalSelectorsIDs } from './AccountApproval.testIds';
import { CommonSelectorsIDs } from '../../../util/Common.testIds';
import { CONNECTING_TO_A_DECEPTIVE_SITE } from '../../../constants/urls';
import createStyles from './styles';
import { mockTheme } from '../../../util/theme';

const mockTrackEvent = jest.fn();
jest.mock('../../../util/analytics/analytics', () => ({
  analytics: {
    trackEvent: (...args: unknown[]) => mockTrackEvent(...args),
    isEnabled: jest.fn().mockReturnValue(true),
  },
}));

jest.mock('../../../util/analytics/AnalyticsEventBuilder', () => {
  const createEventBuilder = (eventName: string) => {
    const builder = {
      addProperties: jest.fn(),
      addSensitiveProperties: jest.fn(),
      build: jest.fn(() => ({ name: eventName })),
    };
    builder.addProperties.mockReturnValue(builder);
    builder.addSensitiveProperties.mockReturnValue(builder);
    return builder;
  };
  return {
    AnalyticsEventBuilder: { createEventBuilder },
  };
});

const mockGetPhishingTestResultAsync = jest.fn().mockResolvedValue({
  result: false,
});
jest.mock('../../../util/phishingDetection', () => ({
  getPhishingTestResultAsync: (origin: string, flow: RequestSourceFlow) =>
    mockGetPhishingTestResultAsync(origin, flow),
}));

// Linking.openURL is already globally mocked in testSetup.js

const mockRemoveChannel = jest.fn();
jest.mock('../../../core/SDKConnect/SDKConnect', () => ({
  __esModule: true,
  default: {
    getInstance: () => ({
      removeChannel: mockRemoveChannel,
      invalidateChannel: jest.fn(),
    }),
  },
}));

jest.mock('../AccountInfoCard', () => {
  const ReactActual = jest.requireActual<typeof import('react')>('react');
  const { Text } =
    jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    default: function MockAccountInfoCard() {
      return ReactActual.createElement(Text, null, 'Mock Account Info');
    },
  };
});

jest.mock('../../../core/Engine', () => {
  const { MOCK_ACCOUNTS_CONTROLLER_STATE: mockAccountsControllerState } =
    jest.requireActual('../../../util/test/accountsControllerTestUtils');
  return {
    context: {
      PhishingController: {
        maybeUpdateState: jest.fn(),
        test: jest.fn((url: string) => {
          if (url === 'phishing.com') return { result: true };
          return { result: false };
        }),
        scanUrl: jest.fn((url: string) => {
          if (url === 'phishing.com') return { recommendedAction: 'BLOCK' };
          return { recommendedAction: 'NONE' };
        }),
      },
      KeyringController: {
        getAccountKeyringType: () => Promise.resolve('HD Key Tree'),
        state: {
          keyrings: [
            {
              accounts: ['0xC4966c0D659D99699BFD7EB54D8fafEE40e4a756'],
              metadata: {
                id: '01JNG71B7GTWH0J1TSJY9891S0',
                name: '',
              },
            },
          ],
        },
      },
      AccountsController: {
        ...mockAccountsControllerState,
        state: mockAccountsControllerState,
      },
    },
  };
});

const mockInitialState = {
  engine: {
    backgroundState: {
      ...backgroundState,
      AccountsController: {
        ...MOCK_ACCOUNTS_CONTROLLER_STATE,
        accounts: {
          '0xC4966c0D659D99699BFD7EB54D8fafEE40e4a756': {
            balance: '0x0',
            name: 'Account 1',
            address: '0xC4966c0D659D99699BFD7EB54D8fafEE40e4a756',
          },
        },
      },
      TokensController: {
        allTokens: {
          '0x1': {
            '0xc4966c0d659d99699bfd7eb54d8fafee40e4a756': [],
          },
        },
      },
    },
  },
};

describe('AccountApproval', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetPhishingTestResultAsync.mockResolvedValue({ result: false });
  });

  it('uses a 16 horizontal gutter for the sheet content and actions', () => {
    const styles = createStyles(mockTheme.colors, mockTheme.typography);

    expect(styles.accountCardWrapper.paddingHorizontal).toBe(16);
    expect(styles.warning.paddingHorizontal).toBe(16);
    expect(styles.actionContainer.paddingHorizontal).toBe(16);
    expect(styles.bottom.marginHorizontal).toBe(16);
    expect(styles.intro_reconnect.marginLeft).toBe(16);
    expect(styles.intro_reconnect.marginRight).toBe(16);
    expect(styles.touchableOption.marginLeft).toBe(16);
    expect(styles.touchableOption.marginRight).toBe(16);
    expect(styles.rememberme.marginLeft).toBe(16);
  });

  it('renders correctly', () => {
    const { toJSON } = renderWithProvider(
      <AccountApproval
        currentPageInformation={{ icon: '', url: '', title: '' }}
      />,
      { state: mockInitialState },
    );

    expect(toJSON()).not.toBeNull();
  });

  it('tracks CONNECT_REQUEST_STARTED on mount', () => {
    renderWithProvider(
      <AccountApproval
        currentPageInformation={{
          icon: '',
          url: 'https://example.com',
          title: '',
        }}
      />,
      { state: mockInitialState },
    );

    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEvents.CONNECT_REQUEST_STARTED,
      }),
    );
  });

  it('tracks CONNECT_REQUEST_CANCELLED when cancel is pressed', () => {
    const onCancel = jest.fn();
    const { getByTestId } = renderWithProvider(
      <AccountApproval
        currentPageInformation={{ icon: '', url: '', title: '' }}
        onCancel={onCancel}
      />,
      { state: mockInitialState },
    );

    mockTrackEvent.mockClear();
    fireEvent.press(getByTestId(CommonSelectorsIDs.CANCEL_BUTTON));

    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEvents.CONNECT_REQUEST_CANCELLED,
      }),
    );
    expect(onCancel).toHaveBeenCalled();
  });

  it('tracks CONNECT_REQUEST_COMPLETED when connect is pressed', () => {
    const onConfirm = jest.fn();
    const { getByTestId } = renderWithProvider(
      <AccountApproval
        currentPageInformation={{ icon: '', url: '', title: '' }}
        onConfirm={onConfirm}
      />,
      { state: mockInitialState },
    );

    mockTrackEvent.mockClear();
    fireEvent.press(getByTestId(CommonSelectorsIDs.CONNECT_BUTTON));

    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEvents.CONNECT_REQUEST_COMPLETED,
      }),
    );
    expect(onConfirm).toHaveBeenCalled();
  });

  it('forwards the full URL including path to the scanner', async () => {
    renderWithProvider(
      <AccountApproval
        currentPageInformation={{
          icon: '',
          url: 'https://shared-host.example/view/test-path',
          title: '',
        }}
      />,
      { state: mockInitialState },
    );

    // The full URL (with path) must be forwarded to the scanner, not the hostname.
    await waitFor(() => {
      expect(mockGetPhishingTestResultAsync).toHaveBeenCalledWith(
        'https://shared-host.example/view/test-path',
        RequestSourceFlow.DappConnection,
      );
      expect(mockGetPhishingTestResultAsync).not.toHaveBeenCalledWith(
        'shared-host.example',
        expect.anything(),
      );
    });
  });

  it('renders warning banner when hostname is flagged as phishing', async () => {
    mockGetPhishingTestResultAsync.mockResolvedValueOnce({ result: true });

    const { findByText } = renderWithProvider(
      <AccountApproval
        currentPageInformation={{ icon: '', url: 'phishing.com', title: '' }}
      />,
      { state: mockInitialState },
    );

    const warningText = await findByText('Deceptive site ahead');
    expect(warningText).toBeOnTheScreen();
  });

  it('tracks EXTERNAL_LINK_CLICKED and opens URL when Learn more is pressed in phishing banner', async () => {
    mockGetPhishingTestResultAsync.mockResolvedValueOnce({ result: true });

    const { findByText } = renderWithProvider(
      <AccountApproval
        currentPageInformation={{ icon: '', url: 'phishing.com', title: '' }}
      />,
      { state: mockInitialState },
    );

    const learnMore = await findByText('Learn more');
    mockTrackEvent.mockClear();
    fireEvent.press(learnMore);

    expect(Linking.openURL).toHaveBeenCalledWith(
      CONNECTING_TO_A_DECEPTIVE_SITE,
    );
    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEvents.EXTERNAL_LINK_CLICKED,
      }),
    );
  });

  it('schedules a wallet connect notification when the connection is confirmed', () => {
    const onScheduleWalletConnectNotification = jest.fn();
    const { getByTestId } = renderWithProvider(
      <AccountApproval
        currentPageInformation={{ icon: '', url: '', title: 'Example' }}
        onConfirm={jest.fn()}
        walletConnectRequest
        onScheduleWalletConnectNotification={
          onScheduleWalletConnectNotification
        }
      />,
      { state: mockInitialState },
    );

    fireEvent.press(getByTestId(CommonSelectorsIDs.CONNECT_BUTTON));

    expect(onScheduleWalletConnectNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'simple_notification',
        duration: 5000,
      }),
    );
  });

  it('schedules a rejected wallet connect notification when the connection is cancelled', () => {
    const onScheduleWalletConnectNotification = jest.fn();
    const { getByTestId } = renderWithProvider(
      <AccountApproval
        currentPageInformation={{ icon: '', url: '', title: 'Example' }}
        onCancel={jest.fn()}
        walletConnectRequest
        onScheduleWalletConnectNotification={
          onScheduleWalletConnectNotification
        }
      />,
      { state: mockInitialState },
    );

    fireEvent.press(getByTestId(CommonSelectorsIDs.CANCEL_BUTTON));

    expect(onScheduleWalletConnectNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'simple_notification_rejected',
        duration: 5000,
      }),
    );
  });

  it('does not schedule a wallet connect notification for a regular connection', () => {
    const onScheduleWalletConnectNotification = jest.fn();
    const { getByTestId } = renderWithProvider(
      <AccountApproval
        currentPageInformation={{ icon: '', url: '', title: 'Example' }}
        onConfirm={jest.fn()}
        onScheduleWalletConnectNotification={
          onScheduleWalletConnectNotification
        }
      />,
      { state: mockInitialState },
    );

    fireEvent.press(getByTestId(CommonSelectorsIDs.CONNECT_BUTTON));

    expect(onScheduleWalletConnectNotification).not.toHaveBeenCalled();
  });

  it('tracks CONNECT_REQUEST_OTPFAILURE when connect is pressed with wrong OTP selected', () => {
    const onCancel = jest.fn();
    const mockNavigate = jest.fn();
    const currentPageInformation = {
      icon: '',
      url: 'https://example.com',
      title: '',
      origin: 'qr-code',
      reconnect: true,
      apiVersion: 'v1',
      otps: ['first', 'second'],
      channelId: 'test-channel-id',
    };

    const { getByTestId } = renderWithProvider(
      <AccountApproval
        currentPageInformation={currentPageInformation}
        onCancel={onCancel}
        navigation={{ navigate: mockNavigate }}
      />,
      { state: mockInitialState },
    );

    mockTrackEvent.mockClear();
    fireEvent.press(
      getByTestId(AccountApprovalSelectorsIDs.getOtpOption('second')),
    );
    fireEvent.press(getByTestId(CommonSelectorsIDs.CONNECT_BUTTON));

    expect(mockTrackEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        name: MetaMetricsEvents.CONNECT_REQUEST_OTPFAILURE,
      }),
    );
    expect(onCancel).toHaveBeenCalled();
    expect(mockRemoveChannel).toHaveBeenCalledWith('test-channel-id', true);
  });
});
