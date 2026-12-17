import { test as appiumTest } from '../../framework/fixtures/playwright/index.js';
import NotificationDetailsView from '../../page-objects/Notifications/NotificationDetailsView.js';
import NotificationMenuView from '../../page-objects/Notifications/NotificationMenuView.js';
import { SmokeWalletPlatform } from '../../tags.js';
import Assertions from '../../framework/Assertions.js';
import { loginToAppPlaywright } from '../../flows/wallet.flow.js';
import {
  getMockFeatureAnnouncementItemId,
  getMockWalletNotificationItemIds,
} from './utils/mocks.js';
import { withFixtures } from '../../framework/fixtures/FixtureHelper.js';
import FixtureBuilder from '../../framework/fixtures/FixtureBuilder.js';
import TabBarComponent from '../../page-objects/wallet/TabBarComponent.js';
import AccountMenu from '../../page-objects/AccountMenu/AccountMenu.js';

// Device smoke: verify the seeded wallet refreshes its inbox on launch,
// locates both notification types in the native list, and opens real details.
appiumTest.describe(SmokeWalletPlatform('Notification Inbox'), () => {
  appiumTest.describe.configure({ timeout: 240000 });

  appiumTest(
    'opens a feature announcement and a wallet notification from the inbox',
    async ({ driver: _driver, currentDeviceDetails }) => {
      // Seed NotificationServicesController enabled so startup refreshes and lists
      // notifications directly without relying on background auto-enable.
      await withFixtures(
        {
          fixture: new FixtureBuilder()
            .withDefaultFixture()
            .withNotificationsEnabled()
            .build(),
          restartDevice: true,
          permissions: {
            notifications: 'YES',
          },
          currentDeviceDetails,
        },
        async () => {
          await loginToAppPlaywright({ scenarioType: 'e2e' });
          // Notifications accessed via AccountsMenu (bell icon moved to hamburger menu)
          await TabBarComponent.tapAccountsMenu();
          await AccountMenu.tapNotifications();

          const featureAnnouncementItemId = getMockFeatureAnnouncementItemId();
          const [walletNotificationItemId] = getMockWalletNotificationItemIds();

          await Assertions.expectElementToBeVisible(NotificationMenuView.title);
          await NotificationMenuView.waitForListReady();
          // FlatList virtualizes off-screen rows. A bare hierarchy existence
          // check for a wallet item can time out even after mocks merge — scroll
          // into view instead (bounded) to prove wallet rows are loaded.
          await NotificationMenuView.waitForNotificationItem(
            walletNotificationItemId,
            { direction: 'down' },
          );
          // Feature announcements sit above wallet rows; after scrolling down,
          // seek the announcement upward.
          await NotificationMenuView.scrollToNotificationItem(
            featureAnnouncementItemId,
            { direction: 'up' },
          );
          await Assertions.expectElementToBeVisible(
            NotificationMenuView.selectNotificationItem(
              featureAnnouncementItemId,
            ),
            {
              description: 'Feature Announcement Item',
            },
          );

          // Feature Announcement Details
          await NotificationMenuView.tapOnNotificationItem(
            featureAnnouncementItemId,
          );
          await Assertions.expectElementToBeVisible(
            NotificationDetailsView.title,
            {
              description: 'Feature Announcement Details',
            },
          );
          await NotificationDetailsView.tapOnBackButton();
          await NotificationMenuView.waitForListReady();
          await NotificationMenuView.waitForNotificationItem(
            walletNotificationItemId,
            { direction: 'down' },
          );

          // NotificationsView.view.test.tsx covers complete list membership.
          await NotificationMenuView.tapOnNotificationItem(
            walletNotificationItemId,
          );
          await Assertions.expectElementToBeVisible(
            NotificationDetailsView.title,
            { description: 'Wallet Notification Details' },
          );
          await NotificationDetailsView.tapOnBackButton();
          await NotificationMenuView.waitForListReady();
        },
      );
    },
  );
});
