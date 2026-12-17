// eslint-disable-next-line import-x/no-nodejs-modules
import path from 'path';
import { test as appiumTest } from '../../../framework/fixtures/playwright/index.js';
import { SmokeBrowser } from '../../../tags.js';
import { loginToAppPlaywright } from '../../../flows/wallet.flow.js';
import { navigateToBrowserView } from '../../../flows/browser.flow.js';
import FixtureBuilder from '../../../framework/fixtures/FixtureBuilder.js';
import { withFixtures } from '../../../framework/fixtures/FixtureHelper.js';
import {
  getDappUrl,
  getMockServerPort,
  getMockServerPortForFixture,
} from '../../../framework/fixtures/FixtureUtils.js';
import { DappVariants } from '../../../framework/Constants.js';
import Browser from '../../../page-objects/Browser/BrowserView.js';
import EnsWebsite from '../../../page-objects/Browser/ExternalWebsites/EnsWebsite.js';
import RedirectWebsite from '../../../page-objects/Browser/ExternalWebsites/RedirectWebsite.js';
import { Utilities } from '../../../framework/index.js';
import { PlatformDetector } from '../../../framework/PlatformLocator.js';
import { TestSpecificMock } from '../../../framework/types.js';
import { setupMockRequest } from '../../../api-mocking/helpers/mockHelpers.js';
import {
  ENS_IPFS_CID_V0,
  ensResolutionMock,
} from '../../../api-mocking/mock-responses/ens-resolution-mocks.js';

const INVALID_URL = 'https://quackquakc.easq';

/**
 * Mocks the invalid URL request so it doesn't trigger the unmocked-request guard.
 * Also provides a catch-all for background HyperLiquid API calls not covered by defaults.
 */
const invalidUrlMock: TestSpecificMock = async (mockServer) => {
  await setupMockRequest(mockServer, {
    requestMethod: 'GET',
    url: INVALID_URL,
    response: '',
    responseCode: 404,
  });

  await setupMockRequest(mockServer, {
    requestMethod: 'POST',
    url: 'https://api.hyperliquid.xyz/info',
    response: {},
    responseCode: 200,
  });
};

const NAVIGATION_FIXTURES_PATH = path.resolve(
  __dirname,
  '../../../fixtures/navigation',
);

/**
 * Extract the origin from a URL string.
 * Falls back to a regex approach for invalid URLs.
 */
const getOriginFromURL = (url: string): string => {
  try {
    const urlObj = new URL(url);
    return urlObj.origin;
  } catch {
    const match = url.match(/^(?:https?:\/\/)?([^/]+)/i);
    return match ? match[1] : url;
  }
};

/** WebView URL after ENS resolves through the mock IPFS gateway. */
const getEnsFixturePageUrl = (): string => {
  const port = PlatformDetector.isAndroid()
    ? getMockServerPortForFixture()
    : getMockServerPort();
  return `http://localhost:${port}/ipfs/${ENS_IPFS_CID_V0}/`;
};

appiumTest.describe(SmokeBrowser('Browser Navigation'), () => {
  // Login + Explore entry + ENS/IPFS resolve can approach 150s on Android CI
  // when tab-bar taps or WebView CDP settle slowly (same class as L26/L52).
  appiumTest.describe.configure({ timeout: 240000 });

  // Skipped on Android (flaky on main): test times out after 150s.
  // Tracked in MMQA-2674 (https://consensyssoftware.atlassian.net/browse/MMQA-2674).
  appiumTest(
    'navigates back home after visiting an invalid URL',
    async ({ driver: _driver, currentDeviceDetails }) => {
      appiumTest.skip(
        PlatformDetector.isAndroid(),
        'Flaky on main (Android): test times out; tracked in MMQA-2674',
      );

      await withFixtures(
        {
          fixture: new FixtureBuilder().build(),
          restartDevice: true,
          currentDeviceDetails,
          testSpecificMock: invalidUrlMock,
        },
        async () => {
          await loginToAppPlaywright({ scenarioType: 'e2e' });
          await navigateToBrowserView();
          await Browser.tapBottomSearchBar();
          await Browser.navigateToURL(INVALID_URL);
          await Browser.tapReturnHomeButton();
          await Browser.expectUrlNotEqualTo(getOriginFromURL(INVALID_URL));
        },
      );
    },
  );

  appiumTest(
    'resolves and displays ENS website (vitalik.eth)',
    async ({ driver: _driver, currentDeviceDetails }) => {
      const ensTestMock: TestSpecificMock = async (mockServer) => {
        await ensResolutionMock(mockServer);
        await setupMockRequest(mockServer, {
          requestMethod: 'POST',
          url: 'https://api.hyperliquid.xyz/info',
          response: {},
          responseCode: 200,
        });
      };

      // Point ipfsGateway at the mock server so the WebView loads our
      // fixture HTML instead of fetching from the real dweb.link gateway.
      // The port 8000 placeholder is replaced with the actual mock server
      // port at runtime by updateMockServerUrlsInFixture (iOS).
      const mockGateway = `http://localhost:${getMockServerPortForFixture()}/ipfs/`;

      await withFixtures(
        {
          fixture: new FixtureBuilder()
            .withPreferencesController({ ipfsGateway: mockGateway })
            .build(),
          restartDevice: true,
          currentDeviceDetails,
          testSpecificMock: ensTestMock,
        },
        async () => {
          await loginToAppPlaywright({ scenarioType: 'e2e' });
          await navigateToBrowserView();
          // Bare ENS names must go through the URL bar (not dapp:// deeplink).
          // Do not assert the URL bar text: BrowserTab only updates it when
          // unfocused, and even then it shows the origin — not the IPFS path
          // (same class of issue as MCWP-540). Success = page content loads.
          await Browser.navigateToURL('vitalik.eth');
          await Utilities.executeWithRetry(
            async () => {
              await EnsWebsite.tapGeneralButton(getEnsFixturePageUrl());
            },
            {
              description: 'wait for ENS page to load and tap General link',
              // ENS resolve + IPFS fixture + CDP clickById need more than the
              // default 15s outer budget (L9); clickById alone waits up to 30s.
              timeout: 60_000,
              maxRetries: 3,
            },
          );
        },
      );
    },
  );

  appiumTest(
    'displays redirected URL after cross-origin redirect',
    async ({ driver: _driver, currentDeviceDetails }) => {
      await withFixtures(
        {
          dapps: [
            {
              dappVariant: DappVariants.TEST_DAPP,
              dappPath: NAVIGATION_FIXTURES_PATH,
            },
            {
              dappVariant: DappVariants.TEST_DAPP,
              dappPath: NAVIGATION_FIXTURES_PATH,
            },
          ],
          fixture: new FixtureBuilder().build(),
          restartDevice: true,
          currentDeviceDetails,
        },
        async () => {
          await loginToAppPlaywright({ scenarioType: 'e2e' });
          await navigateToBrowserView();

          // serve-handler cleanUrls maps redirect.html → /redirect and drops
          // query strings, so pass the target into the WebView from the test.
          const startUrl = `${getDappUrl(0)}/redirect.html`;
          const webViewUrl = `${getDappUrl(0)}/redirect`;
          const targetUrl = `${getDappUrl(1)}/redirect-target.html`;

          await Browser.tapUrlInputBox();
          await Browser.navigateToURL(startUrl);
          await Browser.expectUrlToContain(
            getOriginFromURL(getDappUrl(0)),
            'URL bar shows the origin of the initial redirect page',
          );

          await RedirectWebsite.redirectToTarget(webViewUrl, targetUrl);
          await Browser.expectUrlToContain(
            getOriginFromURL(getDappUrl(1)),
            'URL bar shows the origin of the redirect target page',
          );
        },
      );
    },
  );
});
