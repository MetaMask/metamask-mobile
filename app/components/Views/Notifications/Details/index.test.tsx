import React from 'react';
import { NavigationProp, ParamListBase } from '@react-navigation/native';
import { Platform, StyleSheet } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { fireEvent, render } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import configureMockStore from 'redux-mock-store';
import {
  type INotification,
  processNotification,
  TRIGGER_TYPES,
} from '@metamask/notification-services-controller/notification-services';
import NotificationsDetails from './index';
import { NotificationDetailsViewSelectorsIDs } from './NotificationDetailsView.testIds';
import { toLocaleDate } from '../../../../util/date';
import { backgroundState } from '../../../../util/test/initial-root-state';
import MOCK_NOTIFICATIONS, {
  createMockNotificationERC20Received,
  createMockNotificationERC20Sent,
  createMockNotificationEthReceived,
  createMockNotificationEthSent,
} from '../../../../components/UI/Notification/__mocks__/mock_notifications';
// eslint-disable-next-line import-x/no-namespace
import * as UseNotificationsModule from '../../../../util/notifications/hooks/useNotifications';
import { AvatarAccountType } from '../../../../component-library/components/Avatars/Avatar';

jest.mock('../../../../util/notifications/constants/config', () => ({
  ...jest.requireActual('../../../../util/notifications/constants/config'),
  isNotificationsFeatureEnabled: () => true,
}));

const mockInitialState = {
  settings: {
    avatarAccountType: AvatarAccountType.Maskicon,
  },
  engine: {
    backgroundState,
  },
};

jest.mock('../../../../actions/alert', () => ({
  showAlert: jest.fn(),
}));

const mockUseBottomSafeAreaInset = jest.fn(() => 0);
jest.mock('../../../hooks/useBottomSafeAreaInset', () => ({
  useBottomSafeAreaInset: () => mockUseBottomSafeAreaInset(),
}));

jest.mock('@react-navigation/native');
describe('NotificationsDetails', () => {
  const mockStore = configureMockStore();
  const store = mockStore(mockInitialState);
  const queryClient = new QueryClient();

  let navigation: NavigationProp<ParamListBase>;

  beforeEach(() => {
    navigation = {
      navigate: jest.fn(),
      goBack: jest.fn(),
      setOptions: jest.fn(),
    } as unknown as NavigationProp<ParamListBase>;
    mockUseBottomSafeAreaInset.mockReturnValue(0);

    jest
      .spyOn(UseNotificationsModule, 'useMarkNotificationAsRead')
      .mockReturnValue({ markNotificationAsRead: jest.fn(), loading: false });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const renderDetailsPage = (notification: INotification) =>
    render(
      <Provider store={store}>
        <QueryClientProvider client={queryClient}>
          <NotificationsDetails
            navigation={navigation}
            route={{ params: { notification } }}
          />
        </QueryClientProvider>
      </Provider>,
    );

  it('shows the details page with valid notification', () => {
    const { getByTestId } = renderDetailsPage(MOCK_NOTIFICATIONS[1]);

    expect(getByTestId('notification-details')).toBeOnTheScreen();
  });

  it('renders the notification title and date in the header', () => {
    const announcement = MOCK_NOTIFICATIONS.find(
      (n) => n.type === TRIGGER_TYPES.FEATURES_ANNOUNCEMENT,
    ) as INotification & { data: { title: string } };
    const { getByTestId, getByText } = renderDetailsPage(announcement);

    expect(
      getByTestId(NotificationDetailsViewSelectorsIDs.TITLE),
    ).toHaveTextContent(announcement.data.title);
    expect(getByText(toLocaleDate(announcement.createdAt))).toBeOnTheScreen();
  });

  it('shows the date as the header title when the notification has no title', () => {
    const notification = MOCK_NOTIFICATIONS[1];
    const { getByTestId } = renderDetailsPage(notification);

    expect(
      getByTestId(NotificationDetailsViewSelectorsIDs.TITLE),
    ).toHaveTextContent(toLocaleDate(notification.createdAt));
  });

  it('navigates back when the header back button is pressed', () => {
    const { getByTestId } = renderDetailsPage(MOCK_NOTIFICATIONS[1]);

    fireEvent.press(
      getByTestId(NotificationDetailsViewSelectorsIDs.BACK_BUTTON),
    );

    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });

  describe('CTA bottom spacing', () => {
    let platform: jest.ReplaceProperty<typeof Platform.OS> | undefined;

    const getContentPaddingBottom = () => {
      const result = renderDetailsPage(MOCK_NOTIFICATIONS[1]);
      return StyleSheet.flatten(
        result.UNSAFE_getByType(ScrollView).props.contentContainerStyle,
      ).paddingBottom;
    };

    afterEach(() => {
      platform?.restore();
    });

    it('keeps the fixed bottom spacing on iOS', () => {
      platform = jest.replaceProperty(Platform, 'OS', 'ios');
      mockUseBottomSafeAreaInset.mockReturnValue(34);

      expect(getContentPaddingBottom()).toBe(40);
    });

    it('clears a three-button Android navigation bar', () => {
      platform = jest.replaceProperty(Platform, 'OS', 'android');
      mockUseBottomSafeAreaInset.mockReturnValue(48);

      expect(getContentPaddingBottom()).toBe(72);
    });
  });

  const nullTests = [
    { type: 'Invalid-Notification' } as unknown as INotification,
    ...[
      processNotification(createMockNotificationEthSent()),
      processNotification(createMockNotificationEthReceived()),
      processNotification(createMockNotificationERC20Sent()),
      processNotification(createMockNotificationERC20Received()),
    ].map((n) => {
      if (
        n.type === TRIGGER_TYPES.ETH_SENT ||
        n.type === TRIGGER_TYPES.ETH_RECEIVED ||
        n.type === TRIGGER_TYPES.ERC20_SENT ||
        n.type === TRIGGER_TYPES.ERC20_RECEIVED
      ) {
        return { ...n, payload: undefined } as unknown as INotification; // delete payload
      }
      return n;
    }),
  ];

  it.each(nullTests)(
    'returns null on invalid notifications - $type',
    (notification) => {
      const result = renderDetailsPage(notification);

      expect(result.toJSON()).toBe(null);
    },
  );
});
