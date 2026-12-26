import QuickCrypto from 'react-native-quick-crypto';
import { ACTIONS, PROTOCOLS, PREFIXES } from '../../../../constants/deeplinks';
import Routes from '../../../../constants/navigation/Routes';
import AppConstants from '../../../AppConstants';
import SDKConnect from '../../../SDKConnect/SDKConnect';
import DevLogger from '../../../SDKConnect/utils/DevLogger';
import WC2Manager from '../../../WalletConnect/WalletConnectV2';
import { DeeplinkManager } from '../../DeeplinkManager';
import extractURLParams from '../../utils/extractURLParams';
import handleUniversalLink from '../handleUniversalLink';
import handleDeepLinkModalDisplay from '../../utils/handleDeepLinkModalDisplay';
import handleBrowserUrl from '../intent/handleBrowserUrl';
import { createDappDeeplinkIntent } from '../intent/handleDappUrl';
import { DeepLinkModalLinkType } from '../../../../components/UI/DeepLinkModal';
import handleMetaMaskDeeplink from '../handleMetaMaskDeeplink';
import Logger from '../../../../util/Logger';
import handleRampReturnUrl from '../legacy/handleRampReturnUrl';
import { navigateToHomeUrl } from '../legacy/handleHomeUrl';
import { SHIELD_WEBSITE_URL } from '../../../../constants/shield';
import { handleSocialLeaderboardUrl } from '../legacy/handleSocialLeaderboardUrl';
import { handleSocialPostPageUrl } from '../legacy/handleSocialPostPageUrl';
import { handleSocialTraderUrl } from '../legacy/handleSocialTraderUrl';
import { handleSocialTraderPositionUrl } from '../legacy/handleSocialTraderPositionUrl';
import { handleWhatsHappeningUrl } from '../legacy/handleWhatsHappeningUrl';
import { handleSwapUrl } from '../intent/handleSwapUrl';
import { handleBatchSellUrl } from '../legacy/handleBatchSellUrl';
import { handleAssetUrl } from '../legacy/handleAssetUrl';
import { handlePrivacyUrl } from '../legacy/handlePrivacyUrl';
import { handleMoney } from '../legacy/handleMoney';
import { handleOrangeUrl } from '../legacy/handleOrangeUrl';
import {
  createMoneyDepositDeeplinkIntent,
  handleMoneyDeposit,
} from '../intent/handleMoneyDeposit';
import {
  handlePerpsUrl,
  createPerpsDeeplinkIntent,
} from '../intent/handlePerpsUrl';
import {
  handlePerpsOutreachUrl,
  createPerpsOutreachDeeplinkIntent,
} from '../intent/handlePerpsOutreachUrl';
import {
  createNotificationsSettingsDeeplinkIntent,
  handleNotificationsSettingsUrl,
} from '../intent/handleNotificationsSettingsUrl';
import {
  createRewardsDeeplinkIntent,
  handleRewardsUrl,
} from '../intent/handleRewardsUrl';
import {
  handlePredictUrl,
  createPredictDeeplinkIntent,
} from '../intent/handlePredictUrl';
import type { DeeplinkIntent } from '../../types/DeeplinkIntent';
import { setPendingReferralCode } from '../../../../reducers/rewardsMoney';
// eslint-disable-next-line import-x/no-namespace
import * as signatureUtils from '../../utils/verifySignature';
import {
  SignatureStatus,
  InterstitialState,
  DeepLinkRoute,
  type DeepLinkAnalyticsContext,
} from '../../types/deepLinkAnalytics.types';
// eslint-disable-next-line import-x/no-namespace
import * as deepLinkTypes from '../../types/deepLink.types';

jest.mock('../handleMetaMaskDeeplink');
jest.mock('../../../SDKConnect/handlers/handleDeeplink');
jest.mock('../../../AppConstants');
jest.mock('../../../SDKConnect/SDKConnect');
jest.mock('../../../WalletConnect/WalletConnectV2');
jest.mock('../../../NativeModules', () => ({
  Minimizer: {
    goBack: jest.fn(),
  },
}));
jest.mock('../../utils/handleDeepLinkModalDisplay');
jest.mock('../legacy/handleRampUrl');
jest.mock('../legacy/handleRampReturnUrl');
jest.mock('../legacy/handleHomeUrl');
jest.mock('../intent/handleSwapUrl');
jest.mock('../legacy/handleBatchSellUrl');
jest.mock('../legacy/handleAssetUrl');
jest.mock('../legacy/handlePrivacyUrl');
jest.mock('../legacy/handleMoney');
jest.mock('../legacy/handleOrangeUrl');
jest.mock('../intent/handleMoneyDeposit');
jest.mock('../intent/handleNotificationsSettingsUrl');
jest.mock('../intent/handleBrowserUrl');
jest.mock('../intent/handleDappUrl', () => {
  const actual = jest.requireActual('../intent/handleDappUrl');
  return {
    __esModule: true,
    ...actual,
    createDappDeeplinkIntent: jest.fn(),
  };
});
jest.mock('../legacy/handleCreateAccountUrl');
jest.mock('../intent/handlePerpsUrl');
jest.mock('../intent/handlePerpsOutreachUrl');
jest.mock('../intent/handleRewardsUrl');
jest.mock('../intent/handlePredictUrl');
jest.mock('../legacy/handleFastOnboarding');
jest.mock('../intent/handleTrendingUrl');
jest.mock('../legacy/handleWhatsHappeningUrl');
jest.mock('../legacy/handleSocialLeaderboardUrl');
jest.mock('../legacy/handleSocialPostPageUrl', () => ({
  handleSocialPostPageUrl: jest.fn(),
}));
jest.mock('../legacy/handleSocialTraderUrl');
jest.mock('../legacy/handleSocialTraderPositionUrl');
jest.mock('../../../redux', () => ({
  __esModule: true,
  default: {
    store: {
      getState: jest.fn(() => ({
        settings: {
          deepLinkModalDisabled: false,
        },
      })),
      dispatch: jest.fn(),
    },
  },
}));
jest.mock('react-native-quick-crypto', () => ({
  subtle: {
    importKey: jest.fn(),
    verify: jest.fn(),
  },
}));
jest.mock('../../../../util/analytics/analytics', () => ({
  analytics: {
    trackEvent: jest.fn(),
  },
}));
jest.mock('../../util/deeplinks/deepLinkAnalytics', () => ({
  createDeepLinkUsedEventBuilder: jest.fn(() =>
    Promise.resolve({
      addProperties: jest.fn().mockReturnThis(),
      addSensitiveProperties: jest.fn().mockReturnThis(),
      build: jest.fn().mockReturnValue({}),
    }),
  ),
  mapSupportedActionToRoute: jest.fn(() => 'test-route'),
}));
jest.mock('react-native-branch', () => ({
  getLatestReferringParams: jest.fn(),
}));

const mockSubtle = QuickCrypto.subtle as jest.Mocked<
  typeof QuickCrypto.subtle
> & {
  verify: jest.Mock<Promise<boolean>>;
};

describe('handleUniversalLink', () => {
  const mockParse = jest.fn();
  const mockNavigation = { navigate: jest.fn() };
  const mockHandleMetaMaskDeeplink =
    handleMetaMaskDeeplink as jest.MockedFunction<
      typeof handleMetaMaskDeeplink
    >;
  const mockSDKConnectGetInstance = SDKConnect.getInstance as jest.Mock;
  const mockWC2ManagerGetInstance = WC2Manager.getInstance as jest.Mock;

  const instance = {
    parse: mockParse,
    navigation: mockNavigation,
  } as unknown as DeeplinkManager;

  const handled = jest.fn();

  let urlObj = {} as ReturnType<typeof extractURLParams>['urlObj'];

  const mockBrowserCallBack = jest.fn();
  const mockHandleBrowserUrl = handleBrowserUrl as jest.MockedFunction<
    typeof handleBrowserUrl
  >;
  const mockNavigateToHomeUrl = navigateToHomeUrl as jest.MockedFunction<
    typeof navigateToHomeUrl
  >;
  const mockHandleMoneyDeposit = handleMoneyDeposit as jest.MockedFunction<
    typeof handleMoneyDeposit
  >;
  const mockHandleOrangeUrl = handleOrangeUrl as jest.MockedFunction<
    typeof handleOrangeUrl
  >;
  const mockCreateMoneyDepositDeeplinkIntent =
    createMoneyDepositDeeplinkIntent as jest.MockedFunction<
      typeof createMoneyDepositDeeplinkIntent
    >;
  const mockCreateDappDeeplinkIntent =
    createDappDeeplinkIntent as jest.MockedFunction<
      typeof createDappDeeplinkIntent
    >;
  let url = '';

  const mockHandleDeepLinkModalDisplay =
    handleDeepLinkModalDisplay as jest.MockedFunction<
      typeof handleDeepLinkModalDisplay
    >;

  const applyDefaultDeepLinkModalDisplay = () => {
    mockHandleDeepLinkModalDisplay.mockImplementation(
      async (callbackParams) => {
        if (
          callbackParams.linkType === 'invalid' ||
          callbackParams.linkType === 'unsupported'
        ) {
          callbackParams.onContinue?.();
        } else {
          callbackParams.onContinue();
        }
      },
    );
  };

  beforeEach(() => {
    jest.clearAllMocks();

    // `handleMetaMaskDeeplink` is async and its returned promise is
    // `.catch`ed by the call site. The auto-mock returns `undefined`, so
    // restore the async contract for all tests by default.
    mockHandleMetaMaskDeeplink.mockResolvedValue(undefined);

    mockSDKConnectGetInstance.mockImplementation(() => ({
      getConnections: jest.fn(),
      connectToChannel: jest.fn(),
      revalidateChannel: jest.fn(),
      reconnect: jest.fn(),
      bindAndroidSDK: jest.fn().mockResolvedValue(undefined),
    }));

    mockWC2ManagerGetInstance.mockResolvedValue({
      connect: jest.fn(),
    });

    applyDefaultDeepLinkModalDisplay();

    url = 'https://metamask.app.link';
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('SDK action analytics', () => {
    it('fires DEEP_LINK_USED for connect deeplink before handleMetaMaskDeeplink', async () => {
      const {
        createDeepLinkUsedEventBuilder: mockCreateBuilder,
        mapSupportedActionToRoute: mockMapRoute,
      } = jest.requireMock('../../util/deeplinks/deepLinkAnalytics') as {
        createDeepLinkUsedEventBuilder: jest.Mock;
        mapSupportedActionToRoute: jest.Mock;
      };

      const mockBuild = jest.fn().mockReturnValue({});
      const mockAddProperties = jest.fn().mockReturnThis();
      mockCreateBuilder.mockResolvedValueOnce({
        addProperties: mockAddProperties,
        addSensitiveProperties: jest.fn().mockReturnThis(),
        build: mockBuild,
      });
      mockMapRoute.mockReturnValueOnce(DeepLinkRoute.SDK_CONNECT);

      const url = `https://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.CONNECT}?channelId=test123&comm=deeplinking&pubkey=abc&scheme=testapp`;

      await handleUniversalLink({
        instance,
        handled: jest.fn(),
        urlObj: extractURLParams(url).urlObj,
        url,
        source: 'test',
      });

      expect(mockMapRoute).toHaveBeenCalledWith(ACTIONS.CONNECT);
      expect(mockCreateBuilder).toHaveBeenCalledWith(
        expect.objectContaining({
          route: DeepLinkRoute.SDK_CONNECT,
          signatureStatus: SignatureStatus.MISSING,
          interstitialShown: false,
          interstitialAction: InterstitialState.NOT_SHOWN,
        }),
      );
      expect(mockHandleMetaMaskDeeplink).toHaveBeenCalled();
    });

    it('fires DEEP_LINK_USED for MMSDK deeplink', async () => {
      const {
        createDeepLinkUsedEventBuilder: mockCreateBuilder,
        mapSupportedActionToRoute: mockMapRoute,
      } = jest.requireMock('../../util/deeplinks/deepLinkAnalytics') as {
        createDeepLinkUsedEventBuilder: jest.Mock;
        mapSupportedActionToRoute: jest.Mock;
      };

      const mockBuild = jest.fn().mockReturnValue({});
      const mockAddProperties = jest.fn().mockReturnThis();
      mockCreateBuilder.mockResolvedValueOnce({
        addProperties: mockAddProperties,
        addSensitiveProperties: jest.fn().mockReturnThis(),
        build: mockBuild,
      });
      mockMapRoute.mockReturnValueOnce(DeepLinkRoute.SDK_MMSDK);

      const mmsdkUrl = `https://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.MMSDK}?message=test&scheme=testapp`;

      await handleUniversalLink({
        instance,
        handled: jest.fn(),
        urlObj: extractURLParams(mmsdkUrl).urlObj,
        url: mmsdkUrl,
        source: 'test',
      });

      expect(mockMapRoute).toHaveBeenCalledWith(ACTIONS.MMSDK);
      expect(mockCreateBuilder).toHaveBeenCalledWith(
        expect.objectContaining({
          route: DeepLinkRoute.SDK_MMSDK,
          signatureStatus: SignatureStatus.MISSING,
          interstitialShown: false,
          interstitialAction: InterstitialState.NOT_SHOWN,
        }),
      );
    });

    it('fires DEEP_LINK_USED for ANDROID_SDK deeplink', async () => {
      const {
        createDeepLinkUsedEventBuilder: mockCreateBuilder,
        mapSupportedActionToRoute: mockMapRoute,
      } = jest.requireMock('../../util/deeplinks/deepLinkAnalytics') as {
        createDeepLinkUsedEventBuilder: jest.Mock;
        mapSupportedActionToRoute: jest.Mock;
      };

      const mockBuild = jest.fn().mockReturnValue({});
      const mockAddProperties = jest.fn().mockReturnThis();
      mockCreateBuilder.mockResolvedValueOnce({
        addProperties: mockAddProperties,
        addSensitiveProperties: jest.fn().mockReturnThis(),
        build: mockBuild,
      });
      mockMapRoute.mockReturnValueOnce(DeepLinkRoute.SDK_CONNECT);

      const androidSdkUrl = `https://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.ANDROID_SDK}?channelId=test&scheme=testapp`;

      await handleUniversalLink({
        instance,
        handled: jest.fn(),
        urlObj: extractURLParams(androidSdkUrl).urlObj,
        url: androidSdkUrl,
        source: 'test',
      });

      expect(mockMapRoute).toHaveBeenCalledWith(ACTIONS.ANDROID_SDK);
      expect(mockCreateBuilder).toHaveBeenCalledWith(
        expect.objectContaining({
          route: DeepLinkRoute.SDK_CONNECT,
          signatureStatus: SignatureStatus.MISSING,
          interstitialShown: false,
          interstitialAction: InterstitialState.NOT_SHOWN,
        }),
      );
    });

    it('falls back to INVALID route when an SDK action is not a SupportedAction', async () => {
      const {
        createDeepLinkUsedEventBuilder: mockCreateBuilder,
        mapSupportedActionToRoute: mockMapRoute,
      } = jest.requireMock('../../util/deeplinks/deepLinkAnalytics') as {
        createDeepLinkUsedEventBuilder: jest.Mock;
        mapSupportedActionToRoute: jest.Mock;
      };

      mockCreateBuilder.mockResolvedValueOnce({
        addProperties: jest.fn().mockReturnThis(),
        addSensitiveProperties: jest.fn().mockReturnThis(),
        build: jest.fn().mockReturnValue({}),
      });

      // Defensive guard: `isMetaMaskSDKDeeplinkAction` lets the action into the
      // SDK branch, but if it is somehow not a SupportedAction the route must
      // fall back to INVALID without calling `mapSupportedActionToRoute`.
      const isSupportedActionSpy = jest
        .spyOn(deepLinkTypes, 'isSupportedAction')
        .mockReturnValue(false);

      const connectUrl = `https://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.CONNECT}?channelId=test&scheme=testapp`;

      await handleUniversalLink({
        instance,
        handled: jest.fn(),
        urlObj: extractURLParams(connectUrl).urlObj,
        url: connectUrl,
        source: 'test',
      });

      expect(mockMapRoute).not.toHaveBeenCalled();
      expect(mockCreateBuilder).toHaveBeenCalledWith(
        expect.objectContaining({
          route: DeepLinkRoute.INVALID,
          signatureStatus: SignatureStatus.MISSING,
          interstitialShown: false,
          interstitialAction: InterstitialState.NOT_SHOWN,
        }),
      );
      expect(mockHandleMetaMaskDeeplink).toHaveBeenCalled();

      isSupportedActionSpy.mockRestore();
    });

    it('logs and swallows the failure when the analytics event builder rejects', async () => {
      const { createDeepLinkUsedEventBuilder: mockCreateBuilder } =
        jest.requireMock('../../util/deeplinks/deepLinkAnalytics') as {
          createDeepLinkUsedEventBuilder: jest.Mock;
        };
      DevLogger.log = jest.fn();
      mockCreateBuilder.mockRejectedValueOnce(
        new Error('event builder failed'),
      );

      const connectUrl = `https://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.CONNECT}?channelId=test&scheme=testapp`;

      await handleUniversalLink({
        instance,
        handled: jest.fn(),
        urlObj: extractURLParams(connectUrl).urlObj,
        url: connectUrl,
        source: 'test',
      });

      // Fire-and-forget: the rejection must not propagate to the caller.
      await new Promise(setImmediate);

      expect(DevLogger.log).toHaveBeenCalledWith(
        'DeepLinkAnalytics: Failed to track analytics:',
        expect.any(Error),
      );
    });
  });

  describe('SDK Actions', () => {
    const testCases = [
      { action: ACTIONS.CONNECT, host: 'link.metamask.io' },
      { action: ACTIONS.CONNECT, host: 'link.metamask.com' },
      { action: ACTIONS.MMSDK, host: 'link.metamask.io' },
      { action: ACTIONS.MMSDK, host: 'link.metamask.com' },
    ] as const;

    it.each(testCases)(
      'calls handleMetaMaskDeeplink when deeplink is https://$host/$action',
      async ({ action, host }) => {
        const testUrl = `https://${host}/${action}`;
        const expectedMappedUrl = `metamask://${action}`;
        const { urlObj: testUrlObj } = extractURLParams(testUrl);
        const { urlObj: mappedUrlObj, params: testParams } =
          extractURLParams(expectedMappedUrl);
        const wcURL = testParams?.uri || mappedUrlObj.href;

        await handleUniversalLink({
          instance,
          handled,
          urlObj: testUrlObj,
          browserCallBack: mockBrowserCallBack,
          url: testUrl,
          source: 'origin',
        });

        expect(mockHandleMetaMaskDeeplink).toHaveBeenCalledWith({
          handled,
          wcURL,
          origin: 'origin',
          params: testParams,
          url: expectedMappedUrl,
        });
      },
    );

    it.each(testCases)(
      'returns null in resolve mode without executing SDK action https://$host/$action',
      async ({ action, host }) => {
        const testUrl = `https://${host}/${action}`;
        const { urlObj: testUrlObj } = extractURLParams(testUrl);

        const result = await handleUniversalLink({
          instance,
          handled,
          urlObj: testUrlObj,
          browserCallBack: mockBrowserCallBack,
          url: testUrl,
          source: 'origin',
          mode: 'resolve',
        });

        expect(result).toBeNull();
        expect(handled).toHaveBeenCalled();
        expect(mockHandleMetaMaskDeeplink).not.toHaveBeenCalled();
      },
    );

    // `handleMetaMaskDeeplink` is async and deliberately not awaited here.
    // Make sure rejections are observed (logged) rather than surfacing as
    // unhandled promise rejections. This covers the synchronous security
    // throw for `INTERNAL_ORIGINS` and any async handler rejection.
    it('swallows and logs rejections from handleMetaMaskDeeplink', async () => {
      const loggerErrorSpy = jest
        .spyOn(Logger, 'error')
        .mockImplementation(() => undefined);
      const rejectionError = new Error(
        'External transactions cannot use internal origins',
      );
      mockHandleMetaMaskDeeplink.mockRejectedValueOnce(rejectionError);

      const testUrl = `https://link.metamask.io/${ACTIONS.CONNECT}`;
      const { urlObj: testUrlObj } = extractURLParams(testUrl);

      await expect(
        handleUniversalLink({
          instance,
          handled,
          urlObj: testUrlObj,
          browserCallBack: mockBrowserCallBack,
          url: testUrl,
          source: 'origin',
        }),
      ).resolves.not.toThrow();

      // Flush the promise attached via `.catch` at the call site.
      await Promise.resolve();

      expect(loggerErrorSpy).toHaveBeenCalledWith(
        rejectionError,
        'DeepLinkManager: handleMetaMaskDeeplink failed',
      );

      loggerErrorSpy.mockRestore();
    });
  });

  describe('ACTIONS.BUY_CRYPTO', () => {
    it('calls instance._handleBuyCrypto if action is ACTIONS.BUY_CRYPTO', async () => {
      urlObj = {
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        pathname: `/${ACTIONS.BUY_CRYPTO}/additional/path`,
        href: 'test-href',
      } as ReturnType<typeof extractURLParams>['urlObj'];

      url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.BUY_CRYPTO}/additional/path/additional/path`;

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(handled).toHaveBeenCalled();
    });
  });

  describe('ACTIONS.ON_RAMP', () => {
    it('calls handleRampReturnUrl with the path after the action', async () => {
      const onRampPath = '/return?orderId=order-99';
      url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.ON_RAMP}${onRampPath}`;
      urlObj = {
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        pathname: `/${ACTIONS.ON_RAMP}${onRampPath}`,
        href: url,
      } as ReturnType<typeof extractURLParams>['urlObj'];

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(handleRampReturnUrl).toHaveBeenCalledWith({
        rampReturnPath: onRampPath,
      });
      expect(handled).toHaveBeenCalled();
    });
  });

  describe('ACTIONS.ASSET', () => {
    it('calls handleAssetUrl with the path after the action', async () => {
      const assetPath = '?assetId=eip155:1/erc20:0xabc';
      const assetUrl = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.ASSET}${assetPath}`;
      const assetUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: assetUrl,
        pathname: `/${ACTIONS.ASSET}`,
        search: assetPath,
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: assetUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: assetUrl,
        source: 'test-source',
      });

      expect(handleAssetUrl).toHaveBeenCalledWith({
        assetPath,
      });
      expect(handled).toHaveBeenCalled();
    });

    it('does not show interstitial modal for ASSET action (whitelisted)', async () => {
      const assetPath = '?assetId=eip155:1/erc20:0xabc';
      const assetUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.ASSET}${assetPath}`;
      const assetUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
        href: assetUrl,
        pathname: `/${ACTIONS.ASSET}`,
        search: assetPath,
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: assetUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: assetUrl,
        source: 'test-source',
      });

      expect(mockHandleDeepLinkModalDisplay).not.toHaveBeenCalled();
      expect(handleAssetUrl).toHaveBeenCalledWith({
        assetPath,
      });
      expect(handled).toHaveBeenCalled();
    });
  });

  describe('ACTIONS.PRIVACY', () => {
    it('calls handlePrivacyUrl with the path after the action', async () => {
      const privacyPath = '?setting=data-collection';
      url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.PRIVACY}${privacyPath}`;
      urlObj = {
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        pathname: `/${ACTIONS.PRIVACY}`,
        href: url,
      } as ReturnType<typeof extractURLParams>['urlObj'];

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(handlePrivacyUrl).toHaveBeenCalledWith({ privacyPath });
      expect(handled).toHaveBeenCalled();
    });
  });

  describe('ACTIONS.MONEY', () => {
    it('calls handleMoney with the path after the action', async () => {
      const moneyPath = '?screen=account';
      url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.MONEY}${moneyPath}`;
      urlObj = {
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        pathname: `/${ACTIONS.MONEY}`,
        href: url,
      } as ReturnType<typeof extractURLParams>['urlObj'];

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(handleMoney).toHaveBeenCalledWith({ moneyPath });
      expect(handled).toHaveBeenCalled();
    });
  });

  describe('ACTIONS.KYC', () => {
    it('opens the Money account screen and ignores the session id query param', async () => {
      url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.KYC}?sessionId=fd45a61a-0795-454b-98ed-24d005dba30d`;
      urlObj = {
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        pathname: `/${ACTIONS.KYC}`,
        href: url,
      } as ReturnType<typeof extractURLParams>['urlObj'];

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(handleMoney).toHaveBeenCalledWith({
        moneyPath: '?screen=account',
      });
      expect(handled).toHaveBeenCalled();
    });
  });

  describe('ACTIONS.NOTIFICATIONS_SETTINGS', () => {
    it('calls handleNotificationsSettingsUrl with the path after the action', async () => {
      const notificationsSettingsPath = '?section=price-alerts';
      url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.NOTIFICATIONS_SETTINGS}${notificationsSettingsPath}`;
      urlObj = {
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        pathname: `/${ACTIONS.NOTIFICATIONS_SETTINGS}`,
        href: url,
      } as ReturnType<typeof extractURLParams>['urlObj'];

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(handleNotificationsSettingsUrl).toHaveBeenCalledWith({
        notificationsSettingsPath,
      });
      expect(handled).toHaveBeenCalled();
    });

    it('returns a startup intent in resolve mode without executing notification settings navigation', async () => {
      const notificationsSettingsPath = '?section=wallet-activity';
      url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.NOTIFICATIONS_SETTINGS}${notificationsSettingsPath}`;
      urlObj = {
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        pathname: `/${ACTIONS.NOTIFICATIONS_SETTINGS}`,
        href: url,
      } as ReturnType<typeof extractURLParams>['urlObj'];
      const intent: DeeplinkIntent = {
        target: {
          type: 'main-stack',
          routeName: 'SettingsView',
          params: {
            screen: 'NotificationsSettings',
            params: { section: 'wallet-activity' },
          },
        },
      };
      (
        createNotificationsSettingsDeeplinkIntent as jest.MockedFunction<
          typeof createNotificationsSettingsDeeplinkIntent
        >
      ).mockReturnValueOnce(intent);

      const result = await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
        mode: 'resolve',
      });

      expect(result).toBe(intent);
      expect(createNotificationsSettingsDeeplinkIntent).toHaveBeenCalledWith({
        notificationsSettingsPath,
      });
      expect(handleNotificationsSettingsUrl).not.toHaveBeenCalled();
      expect(handled).toHaveBeenCalled();
    });
  });

  describe('ACTIONS.SELL_CRYPTO', () => {
    it('calls instance._handleSellCrypto if action is ACTIONS.SELL_CRYPTO', async () => {
      urlObj = {
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        pathname: `/${ACTIONS.SELL_CRYPTO}/additional/path`,
        href: 'test-href',
      } as ReturnType<typeof extractURLParams>['urlObj'];

      url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.SELL_CRYPTO}/additional/path/additional/path`;

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(handled).toHaveBeenCalled();
    });
  });

  describe('deprecated deposit universal link', () => {
    it('treats deposit path as unsupported without signature', async () => {
      url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.DEPOSIT}?x=1`;
      urlObj = {
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        pathname: `/${ACTIONS.DEPOSIT}`,
        href: url,
      } as ReturnType<typeof extractURLParams>['urlObj'];

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith({
        linkType: DeepLinkModalLinkType.INVALID,
        onContinue: expect.any(Function),
        onBack: expect.any(Function),
      });
      expect(handled).toHaveBeenCalled();
    });
  });

  describe('MM_IO_UNIVERSAL_LINK_HOST actions', () => {
    beforeEach(() => {
      urlObj = {
        hostname: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
        href: 'test-href',
      } as ReturnType<typeof extractURLParams>['urlObj'];
    });

    describe('ACTIONS.HOME', () => {
      it('calls _handleOpenHome when action is HOME', async () => {
        const homeUrlObj = {
          ...urlObj,
          pathname: `/${ACTIONS.HOME}/additional/path`,
        };
        url = `https://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.HOME}/additional/path`;
        await handleUniversalLink({
          instance,
          handled,
          urlObj: homeUrlObj,
          browserCallBack: mockBrowserCallBack,
          url,
          source: 'test-source',
        });

        expect(handled).toHaveBeenCalled();
      });
    });

    describe('ACTIONS.SWAP', () => {
      it('calls handleSwapUrl with the full swapPath when action is SWAP', async () => {
        const swapQueryParams =
          '?from=eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48&to=eip155:137/erc20:0x2791bca1f2de4661ed88a30c99a7a9449aa84174&amount=1000000';
        const swapUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.SWAP}${swapQueryParams}`;
        const swapUrlObj = {
          ...urlObj,
          href: swapUrl,
          pathname: `/${ACTIONS.SWAP}`,
        };
        url = swapUrl;

        await handleUniversalLink({
          instance,
          handled,
          urlObj: swapUrlObj,
          browserCallBack: mockBrowserCallBack,
          url,
          source: 'test-source',
        });

        expect(handleSwapUrl).toHaveBeenCalledWith({
          swapPath: swapQueryParams,
        });
        expect(handled).toHaveBeenCalled();
      });
    });

    describe('ACTIONS.BUY and ACTIONS.BUY_CRYPTO', () => {
      it('calls _handleBuyCrypto with correct path of "buy" when action is BUY', async () => {
        const buyUrl = `${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.BUY}/some-buy-path`;
        const buyUrlObj = {
          ...urlObj,
          href: buyUrl,
          pathname: `/${ACTIONS.BUY}/some-buy-path`,
        };
        url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.BUY}/some-buy-path`;

        await handleUniversalLink({
          instance,
          handled,
          urlObj: buyUrlObj,
          browserCallBack: mockBrowserCallBack,
          url,
          source: 'test-source',
        });

        expect(handled).toHaveBeenCalled();
      });

      it('calls _handleBuyCrypto with correct path of "buy-crypto" when action is BUY_CRYPTO', async () => {
        const buyUrl = `${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.BUY_CRYPTO}/some-buy-path`;
        const buyUrlObj = {
          ...urlObj,
          href: buyUrl,
          pathname: `/${ACTIONS.BUY_CRYPTO}/some-buy-path`,
        };
        url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.BUY_CRYPTO}/some-buy-path`;

        await handleUniversalLink({
          instance,
          handled,
          urlObj: buyUrlObj,
          browserCallBack: mockBrowserCallBack,
          url,
          source: 'test-source',
        });

        expect(handled).toHaveBeenCalled();
      });
    });

    describe('ACTIONS.SEND', () => {
      const testCases = [
        {
          domain: AppConstants.MM_UNIVERSAL_LINK_HOST,
          description: 'old deeplink domain',
        },
        {
          domain: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
          description: 'new deeplink domain',
        },
        {
          domain: AppConstants.MM_IO_UNIVERSAL_LINK_TEST_HOST,
          description: 'test deeplink domain',
        },
        {
          domain: AppConstants.MM_COM_UNIVERSAL_LINK_TEST_HOST,
          description: 'com test deeplink domain',
        },
      ] as const;

      it.each(testCases)(
        'calls parse with new deeplinkUrl with $description',
        async ({ domain }) => {
          const sendUrl = `${PROTOCOLS.HTTPS}://${domain}/${ACTIONS.SEND}/send-path`;
          const origin = `${PROTOCOLS.HTTPS}://${domain}`;
          const sendUrlObj = {
            ...urlObj,
            hostname: domain,
            href: sendUrl,
            pathname: `/${ACTIONS.SEND}/send-path`,
            origin,
          };
          const newSendUrl = `${PREFIXES[ACTIONS.SEND]}send-path`;

          await handleUniversalLink({
            instance,
            handled,
            urlObj: sendUrlObj,
            browserCallBack: mockBrowserCallBack,
            url: sendUrl,
            source: 'test-source',
          });

          expect(handled).toHaveBeenCalled();
          expect(mockParse).toHaveBeenCalledWith(newSendUrl, {
            origin: 'test-source',
          });
        },
      );

      it.each(testCases)(
        'handles send URL without trailing slash with query parameters for $description',
        async ({ domain }) => {
          const sendUrl = `${PROTOCOLS.HTTPS}://${domain}/${ACTIONS.SEND}?value=123&to=0x123`;
          const origin = `${PROTOCOLS.HTTPS}://${domain}`;
          const sendUrlObj = {
            ...urlObj,
            hostname: domain,
            href: sendUrl,
            pathname: `/${ACTIONS.SEND}`,
            origin,
          };
          const newSendUrl = `${PREFIXES[ACTIONS.SEND]}?value=123&to=0x123`;

          await handleUniversalLink({
            instance,
            handled,
            urlObj: sendUrlObj,
            browserCallBack: mockBrowserCallBack,
            url: sendUrl,
            source: 'test-source',
          });

          expect(handled).toHaveBeenCalled();
          expect(mockParse).toHaveBeenCalledWith(newSendUrl, {
            origin: 'test-source',
          });
        },
      );
    });
  });

  describe('ACTIONS.DAPP', () => {
    const domains = [
      {
        domain: AppConstants.MM_UNIVERSAL_LINK_HOST,
        description: 'old deeplink domain',
      },
      {
        domain: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
        description: 'new deeplink domain',
      },
      {
        domain: AppConstants.MM_IO_UNIVERSAL_LINK_TEST_HOST,
        description: 'test deeplink domain',
      },
      {
        domain: AppConstants.MM_COM_UNIVERSAL_LINK_TEST_HOST,
        description: 'com test deeplink domain',
      },
    ] as const;

    // Verify the /dapp/ action routes correctly for each domain variant.
    it.each(domains)(
      'opens bare domain in browser for $description',
      async ({ domain }) => {
        const fullUrl = `${PROTOCOLS.HTTPS}://${domain}/${ACTIONS.DAPP}/example.com/path?param=value`;
        const dappUrlObj = {
          ...urlObj,
          hostname: domain,
          href: fullUrl,
          pathname: `/${ACTIONS.DAPP}/example.com/path`,
        };

        await handleUniversalLink({
          instance,
          handled,
          urlObj: dappUrlObj,
          browserCallBack: mockBrowserCallBack,
          url: fullUrl,
          source: 'test-source',
        });

        expect(mockHandleBrowserUrl).toHaveBeenCalledWith({
          url: 'https://example.com/path?param=value',
          callback: mockBrowserCallBack,
        });
      },
    );

    // URL-transformation cases are domain-agnostic; use one representative
    // domain so each case appears once instead of once-per-domain.
    const representativeDomain = AppConstants.MM_UNIVERSAL_LINK_HOST;
    const urlTransformCases = [
      {
        description: 'embedded https:// protocol (no doubling)',
        dappPath: 'https://payments.coinbase.com/sandbox/payments/123',
        expectedUrl: 'https://payments.coinbase.com/sandbox/payments/123',
      },
      {
        // url-parse normalizes .../dapp/https://x.com → .../dapp/https:/x.com
        description: 'embedded https:/ (single slash, url-parse normalized)',
        dappPath: 'https:/payments.coinbase.com/sandbox',
        expectedUrl: 'https://payments.coinbase.com/sandbox',
      },
      {
        description: 'embedded http:// protocol',
        dappPath: 'http://example.com/page',
        expectedUrl: 'http://example.com/page',
      },
      {
        description: 'query params preserved from embedded URL',
        dappPath: 'https://app.example.com/page?foo=bar&baz=qux',
        expectedUrl: 'https://app.example.com/page?foo=bar&baz=qux',
      },
    ] as const;

    it.each(urlTransformCases)(
      'URL transform: $description',
      async ({ dappPath, expectedUrl }) => {
        const fullUrl = `${PROTOCOLS.HTTPS}://${representativeDomain}/${ACTIONS.DAPP}/${dappPath}`;
        const dappUrlObj = {
          ...urlObj,
          hostname: representativeDomain,
          href: fullUrl,
        };

        await handleUniversalLink({
          instance,
          handled,
          urlObj: dappUrlObj,
          browserCallBack: mockBrowserCallBack,
          url: fullUrl,
          source: 'test-source',
        });

        expect(mockHandleBrowserUrl).toHaveBeenCalledWith({
          url: expectedUrl,
          callback: mockBrowserCallBack,
        });
      },
    );

    it('does NOT call handleBrowserUrl when no domain follows /dapp/', async () => {
      const fullUrl = `${PROTOCOLS.HTTPS}://${representativeDomain}/${ACTIONS.DAPP}/`;
      const dappUrlObj = {
        ...urlObj,
        hostname: representativeDomain,
        href: fullUrl,
        pathname: `/${ACTIONS.DAPP}/`,
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: dappUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: fullUrl,
        source: 'test-source',
      });

      expect(mockHandleBrowserUrl).not.toHaveBeenCalled();
    });

    it('returns a startup intent in resolve mode without executing browser navigation', async () => {
      const fullUrl = `${PROTOCOLS.HTTPS}://${representativeDomain}/${ACTIONS.DAPP}/example.com/path?param=value`;
      const dappUrlObj = {
        ...urlObj,
        hostname: representativeDomain,
        href: fullUrl,
        pathname: `/${ACTIONS.DAPP}/example.com/path`,
      };
      const intent: DeeplinkIntent = {
        target: {
          type: 'main-stack',
          routeName: 'BrowserTabHome',
        },
      };
      mockCreateDappDeeplinkIntent.mockReturnValueOnce(intent);

      const result = await handleUniversalLink({
        instance,
        handled,
        urlObj: dappUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: fullUrl,
        source: 'test-source',
        mode: 'resolve',
      });

      expect(result).toBe(intent);
      expect(mockCreateDappDeeplinkIntent).toHaveBeenCalledWith({
        url: 'https://example.com/path?param=value',
      });
      expect(handled).toHaveBeenCalled();
      expect(mockHandleBrowserUrl).not.toHaveBeenCalled();
      expect(mockHandleDeepLinkModalDisplay).not.toHaveBeenCalled();
    });
  });

  describe('ACTIONS.CREATE_ACCOUNT', () => {
    it('calls _handleCreateAccount when action is CREATE_ACCOUNT', async () => {
      const createAccountUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.CREATE_ACCOUNT}/some-account-path`;
      const createAccountUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: createAccountUrl,
        pathname: `/${ACTIONS.CREATE_ACCOUNT}/some-account-path`,
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: createAccountUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: createAccountUrl,
        source: 'test-source',
      });

      expect(handled).toHaveBeenCalled();
    });
  });

  describe('ACTIONS.PERPS', () => {
    it('calls _handlePerps when action is PERPS', async () => {
      const perpsUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.PERPS}/markets`;
      const perpsUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: perpsUrl,
        pathname: `/${ACTIONS.PERPS}/markets`,
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: perpsUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: perpsUrl,
        source: 'test-source',
      });

      expect(handled).toHaveBeenCalled();
    });

    it('calls _handlePerps when action is PERPS_MARKETS', async () => {
      const perpsMarketsUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.PERPS_MARKETS}`;
      const perpsMarketsUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: perpsMarketsUrl,
        pathname: `/${ACTIONS.PERPS_MARKETS}`,
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: perpsMarketsUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: perpsMarketsUrl,
        source: 'test-source',
      });

      expect(handled).toHaveBeenCalled();
    });

    it('injects screen=asset when action is PERPS_ASSET in execute mode', async () => {
      const perpsAssetUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.PERPS_ASSET}?symbol=ETH`;
      const perpsAssetUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: perpsAssetUrl,
        pathname: `/${ACTIONS.PERPS_ASSET}`,
        search: '?symbol=ETH',
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: perpsAssetUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: perpsAssetUrl,
        source: 'test-source',
      });

      expect(handlePerpsUrl).toHaveBeenCalledWith({
        perpsPath: 'perps?screen=asset&symbol=ETH',
      });
      expect(handled).toHaveBeenCalled();
    });

    it('returns a perps asset startup intent in resolve mode with screen=asset injected', async () => {
      const perpsAssetUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.PERPS_ASSET}?symbol=ETH`;
      const perpsAssetUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: perpsAssetUrl,
        pathname: `/${ACTIONS.PERPS_ASSET}`,
        search: '?symbol=ETH',
      };
      const intent: DeeplinkIntent = {
        target: {
          type: 'home-tab',
          routeName: 'PerpsView',
        },
      };
      (
        createPerpsDeeplinkIntent as jest.MockedFunction<
          typeof createPerpsDeeplinkIntent
        >
      ).mockResolvedValueOnce(intent);

      const result = await handleUniversalLink({
        instance,
        handled,
        urlObj: perpsAssetUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: perpsAssetUrl,
        source: 'test-source',
        mode: 'resolve',
      });

      expect(result).toBe(intent);
      expect(createPerpsDeeplinkIntent).toHaveBeenCalledWith({
        perpsPath: 'perps?screen=asset&symbol=ETH',
      });
      expect(handlePerpsUrl).not.toHaveBeenCalled();
    });

    it('forwards a mode=pro param on PERPS_ASSET through to the shared perps handler in execute mode', async () => {
      const perpsProUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.PERPS_ASSET}?symbol=ETH&mode=pro`;
      const perpsProUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: perpsProUrl,
        pathname: `/${ACTIONS.PERPS_ASSET}`,
        search: '?symbol=ETH&mode=pro',
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: perpsProUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: perpsProUrl,
        source: 'test-source',
      });

      expect(handlePerpsUrl).toHaveBeenCalledWith({
        perpsPath: 'perps?screen=asset&symbol=ETH&mode=pro',
      });
      expect(handled).toHaveBeenCalled();
    });

    it('forwards a mode=pro param with no symbol so the handler defaults to BTC', async () => {
      const perpsProUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.PERPS_ASSET}?mode=pro`;
      const perpsProUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: perpsProUrl,
        pathname: `/${ACTIONS.PERPS_ASSET}`,
        search: '?mode=pro',
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: perpsProUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: perpsProUrl,
        source: 'test-source',
      });

      expect(handlePerpsUrl).toHaveBeenCalledWith({
        perpsPath: 'perps?screen=asset&mode=pro',
      });
    });

    it('returns a perps asset startup intent in resolve mode with mode=pro forwarded', async () => {
      const perpsProUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.PERPS_ASSET}?symbol=BTC&mode=pro`;
      const perpsProUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: perpsProUrl,
        pathname: `/${ACTIONS.PERPS_ASSET}`,
        search: '?symbol=BTC&mode=pro',
      };
      const intent: DeeplinkIntent = {
        target: {
          type: 'main-stack',
          routeName: 'Perps',
        },
      };
      (
        createPerpsDeeplinkIntent as jest.MockedFunction<
          typeof createPerpsDeeplinkIntent
        >
      ).mockResolvedValueOnce(intent);

      const result = await handleUniversalLink({
        instance,
        handled,
        urlObj: perpsProUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: perpsProUrl,
        source: 'test-source',
        mode: 'resolve',
      });

      expect(result).toBe(intent);
      expect(createPerpsDeeplinkIntent).toHaveBeenCalledWith({
        perpsPath: 'perps?screen=asset&symbol=BTC&mode=pro',
      });
      expect(handlePerpsUrl).not.toHaveBeenCalled();
    });

    it('calls handlePerpsOutreachUrl when action is PERPS_OUTREACH in execute mode', async () => {
      const perpsOutreachUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.PERPS_OUTREACH}?campaign=test`;
      const perpsOutreachUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: perpsOutreachUrl,
        pathname: `/${ACTIONS.PERPS_OUTREACH}`,
        search: '?campaign=test',
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: perpsOutreachUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: perpsOutreachUrl,
        source: 'test-source',
      });

      expect(handlePerpsOutreachUrl).toHaveBeenCalledWith();
      expect(handled).toHaveBeenCalled();
    });

    it('returns a perps outreach startup intent in resolve mode', async () => {
      const perpsOutreachUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.PERPS_OUTREACH}`;
      const perpsOutreachUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: perpsOutreachUrl,
        pathname: `/${ACTIONS.PERPS_OUTREACH}`,
      };
      const intent: DeeplinkIntent = {
        target: {
          type: 'home-tab',
          routeName: 'PerpsView',
        },
      };
      (
        createPerpsOutreachDeeplinkIntent as jest.MockedFunction<
          typeof createPerpsOutreachDeeplinkIntent
        >
      ).mockReturnValueOnce(intent);

      const result = await handleUniversalLink({
        instance,
        handled,
        urlObj: perpsOutreachUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: perpsOutreachUrl,
        source: 'test-source',
        mode: 'resolve',
      });

      expect(result).toBe(intent);
      expect(createPerpsOutreachDeeplinkIntent).toHaveBeenCalledWith();
      expect(handlePerpsOutreachUrl).not.toHaveBeenCalled();
    });
  });

  describe('ACTIONS.REWARDS', () => {
    it('calls _handleRewards for a rewards link with no query', async () => {
      const rewardsUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.REWARDS}`;
      const rewardsUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: rewardsUrl,
        pathname: `/${ACTIONS.REWARDS}`,
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: rewardsUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: rewardsUrl,
        source: 'test-source',
      });

      expect(handled).toHaveBeenCalled();
    });

    it('calls _handleRewards when action is REWARDS with page=campaigns', async () => {
      const rewardsUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.REWARDS}?page=campaigns`;
      const rewardsUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: rewardsUrl,
        pathname: `/${ACTIONS.REWARDS}`,
        search: '?page=campaigns',
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: rewardsUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: rewardsUrl,
        source: 'test-source',
      });

      expect(handled).toHaveBeenCalled();
    });

    it('returns a startup intent in resolve mode without executing rewards navigation', async () => {
      const rewardsUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.REWARDS}?page=campaigns`;
      const rewardsUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: rewardsUrl,
        pathname: `/${ACTIONS.REWARDS}`,
        search: '?page=campaigns',
      };
      const intent: DeeplinkIntent = {
        target: {
          type: 'home-tab',
          routeName: 'RewardsView',
        },
      };
      (
        createRewardsDeeplinkIntent as jest.MockedFunction<
          typeof createRewardsDeeplinkIntent
        >
      ).mockReturnValueOnce(intent);

      const result = await handleUniversalLink({
        instance,
        handled,
        urlObj: rewardsUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: rewardsUrl,
        source: 'test-source',
        mode: 'resolve',
      });

      expect(result).toBe(intent);
      expect(createRewardsDeeplinkIntent).toHaveBeenCalledWith({
        rewardsPath: '?page=campaigns',
      });
      expect(handleRewardsUrl).not.toHaveBeenCalled();
      expect(mockHandleDeepLinkModalDisplay).not.toHaveBeenCalled();
      expect(handled).toHaveBeenCalled();
    });

    it('returns null in resolve mode for actions without a startup intent', async () => {
      const swapUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.SWAP}`;
      const swapUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: swapUrl,
        pathname: `/${ACTIONS.SWAP}`,
      };

      const result = await handleUniversalLink({
        instance,
        handled,
        urlObj: swapUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: swapUrl,
        source: 'test-source',
        mode: 'resolve',
      });

      expect(result).toBeNull();
      expect(handleSwapUrl).not.toHaveBeenCalled();
      expect(mockHandleDeepLinkModalDisplay).not.toHaveBeenCalled();
      expect(handled).toHaveBeenCalled();
    });
  });

  describe('ACTIONS.SHIELD', () => {
    it('calls _handleBrowserUrl when action is SHIELD', async () => {
      const shieldHandleBrowserUrl = handleBrowserUrl as jest.MockedFunction<
        typeof handleBrowserUrl
      >;
      const shieldUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.SHIELD}`;
      const shieldUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: shieldUrl,
        pathname: `/${ACTIONS.SHIELD}`,
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: shieldUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: shieldUrl,
        source: 'test-source',
      });

      expect(handled).toHaveBeenCalled();
      expect(shieldHandleBrowserUrl).toHaveBeenCalledWith({
        url: SHIELD_WEBSITE_URL,
        callback: mockBrowserCallBack,
      });
    });
  });

  describe('ACTIONS.PREDICT', () => {
    it('calls _handlePredict when action is PREDICT without market parameter', async () => {
      const predictUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.PREDICT}`;
      const predictUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: predictUrl,
        pathname: `/${ACTIONS.PREDICT}`,
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: predictUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: predictUrl,
        source: 'test-source',
      });

      expect(handled).toHaveBeenCalled();
    });

    it('calls _handlePredict when action is PREDICT with market parameter', async () => {
      const predictUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.PREDICT}?market=23246`;
      const predictUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: predictUrl,
        pathname: `/${ACTIONS.PREDICT}`,
        search: '?market=23246',
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: predictUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: predictUrl,
        source: 'test-source',
      });

      expect(handled).toHaveBeenCalled();
    });

    it('calls _handlePredict when action is PREDICT with marketId parameter', async () => {
      const predictUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.PREDICT}?marketId=12345`;
      const predictUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: predictUrl,
        pathname: `/${ACTIONS.PREDICT}`,
        search: '?marketId=12345',
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: predictUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: predictUrl,
        source: 'test-source',
      });

      expect(handled).toHaveBeenCalled();
    });

    it('calls _handlePredict with full query string when multiple parameters present', async () => {
      const predictUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.PREDICT}?market=23246&utm_source=campaign`;
      const predictUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: predictUrl,
        pathname: `/${ACTIONS.PREDICT}`,
        search: '?market=23246&utm_source=campaign',
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: predictUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: predictUrl,
        source: 'test-source',
      });

      expect(handled).toHaveBeenCalled();
    });

    it('returns a predict startup intent in resolve mode without executing predict navigation', async () => {
      const predictUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.PREDICT}?market=23246`;
      const predictUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: predictUrl,
        pathname: `/${ACTIONS.PREDICT}`,
        search: '?market=23246',
      };
      const intent: DeeplinkIntent = {
        target: {
          type: 'home-tab',
          routeName: 'PredictView',
        },
      };
      (
        createPredictDeeplinkIntent as jest.MockedFunction<
          typeof createPredictDeeplinkIntent
        >
      ).mockResolvedValueOnce(intent);

      const result = await handleUniversalLink({
        instance,
        handled,
        urlObj: predictUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: predictUrl,
        source: 'test-source',
        mode: 'resolve',
      });

      expect(result).toBe(intent);
      expect(createPredictDeeplinkIntent).toHaveBeenCalledWith({
        predictPath: '?market=23246',
        origin: 'test-source',
      });
      expect(handlePredictUrl).not.toHaveBeenCalled();
    });
  });

  describe('ACTIONS.TRENDING', () => {
    it('calls _handleTrending when action is TRENDING', async () => {
      const trendingUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.TRENDING}`;
      const trendingUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: trendingUrl,
        pathname: `/${ACTIONS.TRENDING}`,
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: trendingUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: trendingUrl,
        source: 'test-source',
      });

      expect(handled).toHaveBeenCalled();
    });

    it('calls _handleTrending with different deeplink domains', async () => {
      const testCases = [
        AppConstants.MM_UNIVERSAL_LINK_HOST,
        AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
        AppConstants.MM_IO_UNIVERSAL_LINK_TEST_HOST,
        AppConstants.MM_COM_UNIVERSAL_LINK_TEST_HOST,
      ];

      for (const domain of testCases) {
        jest.clearAllMocks();
        const trendingUrl = `${PROTOCOLS.HTTPS}://${domain}/${ACTIONS.TRENDING}`;
        const trendingUrlObj = {
          ...urlObj,
          hostname: domain,
          href: trendingUrl,
          pathname: `/${ACTIONS.TRENDING}`,
        };

        await handleUniversalLink({
          instance,
          handled,
          urlObj: trendingUrlObj,
          browserCallBack: mockBrowserCallBack,
          url: trendingUrl,
          source: 'test-source',
        });

        expect(handled).toHaveBeenCalled();
      }
    });
  });

  describe('ACTIONS.WHATS_HAPPENING', () => {
    it('calls _handleWhatsHappening without showing interstitial', async () => {
      const whatsHappeningUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.WHATS_HAPPENING}`;
      const whatsHappeningUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: whatsHappeningUrl,
        pathname: `/${ACTIONS.WHATS_HAPPENING}`,
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: whatsHappeningUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: whatsHappeningUrl,
        source: 'test-source',
      });

      expect(mockHandleDeepLinkModalDisplay).not.toHaveBeenCalled();
      expect(handleWhatsHappeningUrl).toHaveBeenCalledWith({ id: undefined });
      expect(handled).toHaveBeenCalled();
    });

    it('forwards the id query param to _handleWhatsHappening', async () => {
      const id = 'a3f1c2d4-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
      const whatsHappeningUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.WHATS_HAPPENING}?id=${id}`;
      const whatsHappeningUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: whatsHappeningUrl,
        pathname: `/${ACTIONS.WHATS_HAPPENING}`,
        search: `?id=${id}`,
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: whatsHappeningUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: whatsHappeningUrl,
        source: 'test-source',
      });

      expect(mockHandleDeepLinkModalDisplay).not.toHaveBeenCalled();
      expect(handleWhatsHappeningUrl).toHaveBeenCalledWith({ id });
      expect(handled).toHaveBeenCalled();
    });
  });

  describe('ACTIONS.SOCIAL_TRADER_POSITION', () => {
    it('calls _handleSocialTraderPosition when action is SOCIAL_TRADER_POSITION', async () => {
      const positionUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.SOCIAL_TRADER_POSITION}?positionId=position-1&traderId=trader-1&deduplication_id=dedup-1&notification_subtype=follow_newtrade_buy`;
      const positionUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: positionUrl,
        pathname: `/${ACTIONS.SOCIAL_TRADER_POSITION}`,
        search:
          '?positionId=position-1&traderId=trader-1&deduplication_id=dedup-1&notification_subtype=follow_newtrade_buy',
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: positionUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: positionUrl,
        source: 'test-source',
      });

      expect(mockHandleDeepLinkModalDisplay).not.toHaveBeenCalled();
      expect(handleSocialTraderPositionUrl).toHaveBeenCalledWith({
        actionPath:
          '?positionId=position-1&traderId=trader-1&deduplication_id=dedup-1&notification_subtype=follow_newtrade_buy',
      });
      expect(handled).toHaveBeenCalled();
    });
  });

  describe('ACTIONS.TOP_TRADERS', () => {
    it('navigates to top traders without showing interstitial', async () => {
      const leaderboardUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.TOP_TRADERS}?ignored=true`;
      const leaderboardUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: leaderboardUrl,
        pathname: `/${ACTIONS.TOP_TRADERS}`,
        search: '?ignored=true',
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: leaderboardUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: leaderboardUrl,
        source: 'test-source',
      });

      expect(mockHandleDeepLinkModalDisplay).not.toHaveBeenCalled();
      expect(handleSocialLeaderboardUrl).toHaveBeenCalledWith({
        actionPath: '?ignored=true',
      });
      expect(handled).toHaveBeenCalled();
    });
  });

  describe('ACTIONS.SOCIAL', () => {
    it('passes cold-start context to the shared post handler', async () => {
      const actionPath = '/post/81fe2047-87cc-460e-ad3e-d1768d34e165';
      const socialUrl = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/social${actionPath}`;

      await handleUniversalLink({
        instance,
        handled,
        urlObj: {
          ...urlObj,
          href: socialUrl,
          hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
          pathname: `/social${actionPath}`,
        },
        url: socialUrl,
        source: 'test-source',
        isColdStart: true,
      });

      expect(handleSocialPostPageUrl).toHaveBeenCalledWith({
        actionPath,
        isColdStart: true,
      });
    });

    it.each([
      ['?tab=following', handleSocialLeaderboardUrl],
      ['/profile?traderId=trader-1', handleSocialTraderUrl],
      [
        '/profile/position?positionId=position-1&traderId=trader-1',
        handleSocialTraderPositionUrl,
      ],
      ['/feed', handleSocialLeaderboardUrl],
    ])(
      'routes /social%s without showing the interstitial',
      async (actionPath, handler) => {
        const queryIndex = actionPath.indexOf('?');
        const path =
          queryIndex === -1 ? actionPath : actionPath.slice(0, queryIndex);
        const search = queryIndex === -1 ? '' : actionPath.slice(queryIndex);
        const socialUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.SOCIAL}${actionPath}`;
        const socialUrlObj = {
          ...urlObj,
          hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
          href: socialUrl,
          pathname: `/${ACTIONS.SOCIAL}${path}`,
          search,
        };

        await handleUniversalLink({
          instance,
          handled,
          urlObj: socialUrlObj,
          browserCallBack: mockBrowserCallBack,
          url: socialUrl,
          source: 'test-source',
        });

        expect(mockHandleDeepLinkModalDisplay).not.toHaveBeenCalled();
        expect(handler).toHaveBeenCalledWith({ actionPath });
        expect(handled).toHaveBeenCalled();
      },
    );
  });

  describe('ACTIONS.SOCIAL_TRADER', () => {
    it('opens a trader profile without showing the interstitial', async () => {
      const traderUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.SOCIAL_TRADER}?traderId=trader-1`;
      const traderUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        href: traderUrl,
        pathname: `/${ACTIONS.SOCIAL_TRADER}`,
        search: '?traderId=trader-1',
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: traderUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: traderUrl,
        source: 'test-source',
      });

      expect(mockHandleDeepLinkModalDisplay).not.toHaveBeenCalled();
      expect(handleSocialTraderUrl).toHaveBeenCalledWith({
        actionPath: '?traderId=trader-1',
      });
      expect(handled).toHaveBeenCalled();
    });
  });

  describe('ACTIONS.WC', () => {
    const testCases = [
      {
        domain: AppConstants.MM_UNIVERSAL_LINK_HOST,
        description: 'old deeplink domain',
      },
      {
        domain: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
        description: 'new deeplink domain',
      },
      {
        domain: AppConstants.MM_IO_UNIVERSAL_LINK_TEST_HOST,
        description: 'test deeplink domain',
      },
      {
        domain: AppConstants.MM_COM_UNIVERSAL_LINK_TEST_HOST,
        description: 'com test deeplink domain',
      },
    ] as const;

    it.each(testCases)(
      'calls parse with wc uri param for $description',
      async ({ domain }) => {
        const wcUri = 'wc:abc123@2?relay-protocol=irn&symKey=xyz';
        const encodedWcUri = encodeURIComponent(wcUri);
        const wcUrl = `${PROTOCOLS.HTTPS}://${domain}/${ACTIONS.WC}?uri=${encodedWcUri}`;
        const wcUrlObj = {
          ...urlObj,
          hostname: domain,
          href: wcUrl,
          pathname: `/${ACTIONS.WC}`,
        };

        await handleUniversalLink({
          instance,
          handled,
          urlObj: wcUrlObj,
          browserCallBack: mockBrowserCallBack,
          url: wcUrl,
          source: 'test-source',
        });

        expect(handled).toHaveBeenCalled();
        expect(mockParse).toHaveBeenCalledWith(wcUri, {
          origin: 'test-source',
        });
      },
    );

    it.each(testCases)(
      'does not call parse when wc uri param is missing for $description',
      async ({ domain }) => {
        const wcUrl = `${PROTOCOLS.HTTPS}://${domain}/${ACTIONS.WC}`;
        const wcUrlObj = {
          ...urlObj,
          hostname: domain,
          href: wcUrl,
          pathname: `/${ACTIONS.WC}`,
        } as ReturnType<typeof extractURLParams>['urlObj'];

        await handleUniversalLink({
          instance,
          handled,
          urlObj: wcUrlObj,
          browserCallBack: mockBrowserCallBack,
          url: wcUrl,
          source: 'test-source',
        });

        expect(handled).toHaveBeenCalled();
        expect(mockParse).not.toHaveBeenCalled();
      },
    );
  });

  describe('ACTIONS.ONBOARDING', () => {
    const testCases = [
      {
        domain: AppConstants.MM_UNIVERSAL_LINK_HOST,
        description: 'old deeplink domain',
      },
      {
        domain: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
        description: 'new deeplink domain',
      },
      {
        domain: AppConstants.MM_IO_UNIVERSAL_LINK_TEST_HOST,
        description: 'test deeplink domain',
      },
      {
        domain: AppConstants.MM_COM_UNIVERSAL_LINK_TEST_HOST,
        description: 'com test deeplink domain',
      },
    ] as const;

    it.each(testCases)(
      'calls _handleFastOnboarding with transformed URL for $description',
      async ({ domain }) => {
        const dappUrl = `${PROTOCOLS.HTTPS}://${domain}/${ACTIONS.ONBOARDING}?param=value`;
        const origin = `${PROTOCOLS.HTTPS}://${domain}`;
        const dappUrlObj = {
          ...urlObj,
          hostname: domain,
          href: dappUrl,
          pathname: `/${ACTIONS.ONBOARDING}`,
          origin,
        };

        await handleUniversalLink({
          instance,
          handled,
          urlObj: dappUrlObj,
          browserCallBack: mockBrowserCallBack,
          url: dappUrl,
          source: 'test-source',
        });

        expect(handled).toHaveBeenCalled();
      },
    );
  });

  describe('ACTIONS.MONEY_ACCOUNT_DEPOSIT', () => {
    it('dispatches to handleMoneyDeposit for the standard Money deposit deeplink', async () => {
      const depositUrl = `https://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.MONEY_ACCOUNT_DEPOSIT}`;
      const depositUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
        pathname: `/${ACTIONS.MONEY_ACCOUNT_DEPOSIT}`,
        href: depositUrl,
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: depositUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: depositUrl,
        source: 'test-source',
      });

      expect(mockHandleMoneyDeposit).toHaveBeenCalledWith({
        moneyDepositPath: '',
      });
      expect(handled).toHaveBeenCalled();
    });

    it('returns the Money deposit startup intent in resolve mode', async () => {
      const depositUrl = `https://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.MONEY_ACCOUNT_DEPOSIT}?tokenType=atoken&utm_source=braze`;
      const depositUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
        pathname: `/${ACTIONS.MONEY_ACCOUNT_DEPOSIT}`,
        href: depositUrl,
      };
      const intent: DeeplinkIntent = {
        target: {
          type: 'main-stack',
          routeName: Routes.MONEY.DEPOSIT_DEEPLINK,
        },
      };
      mockCreateMoneyDepositDeeplinkIntent.mockReturnValueOnce(intent);

      const result = await handleUniversalLink({
        instance,
        handled,
        urlObj: depositUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: depositUrl,
        source: 'test-source',
        mode: 'resolve',
      });

      expect(result).toBe(intent);
      expect(mockCreateMoneyDepositDeeplinkIntent).toHaveBeenCalledWith({
        moneyDepositPath: '?tokenType=atoken&utm_source=braze',
      });
      expect(mockHandleMoneyDeposit).not.toHaveBeenCalled();
      expect(handled).toHaveBeenCalled();
    });
  });

  describe('ACTIONS.ORANGE', () => {
    it('dispatches to handleOrangeUrl without showing the interstitial modal', async () => {
      const orangeUrl = `https://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.ORANGE}`;
      const orangeUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
        pathname: `/${ACTIONS.ORANGE}`,
        href: orangeUrl,
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: orangeUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: orangeUrl,
        source: 'test-source',
      });

      expect(mockHandleDeepLinkModalDisplay).not.toHaveBeenCalled();
      expect(mockHandleOrangeUrl).toHaveBeenCalledTimes(1);
      expect(handled).toHaveBeenCalled();
    });

    it('returns null in resolve mode', async () => {
      const orangeUrl = `https://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.ORANGE}`;
      const orangeUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
        pathname: `/${ACTIONS.ORANGE}`,
        href: orangeUrl,
      };

      const result = await handleUniversalLink({
        instance,
        handled,
        urlObj: orangeUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: orangeUrl,
        source: 'test-source',
        mode: 'resolve',
      });

      expect(result).toBeNull();
      expect(mockHandleOrangeUrl).not.toHaveBeenCalled();
      expect(handled).toHaveBeenCalled();
    });
  });

  describe('signature verification', () => {
    beforeEach(() => {
      DevLogger.log = jest.fn();
      mockSubtle.verify.mockResolvedValue(true);
    });

    it('should correctly identify a valid signature and call handleDeepLinkModalDisplay with correct params', async () => {
      const validSignature = Buffer.from(new Array(64).fill(0)).toString(
        'base64',
      );
      url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}?param1=value1&sig=${validSignature}`;
      urlObj = {
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        pathname: `/${ACTIONS.SEND}`,
        href: url,
      } as ReturnType<typeof extractURLParams>['urlObj'];

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(DevLogger.log).toHaveBeenCalledWith(
        'DeepLinkManager:parse Verified signature for deeplink',
        url,
      );
      expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith({
        linkType: DeepLinkModalLinkType.PRIVATE,
        pageTitle: 'Send',
        onContinue: expect.any(Function),
        onBack: expect.any(Function),
      });
      expect(handled).toHaveBeenCalled();
    });

    it('should correctly identify an invalid signature', async () => {
      url = `https://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}?param1=value1&sig=invalidSignature`;

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(DevLogger.log).toHaveBeenCalledWith(
        'DeepLinkManager:parse Invalid/Missing signature, ignoring deeplink',
        url,
      );
      expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith({
        linkType: DeepLinkModalLinkType.PUBLIC,
        pageTitle: 'Send',
        onContinue: expect.any(Function),
        onBack: expect.any(Function),
      });
      expect(handled).toHaveBeenCalled();
    });

    it('should correctly identify a link with missing signature', async () => {
      url = `https://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}?param1=value1&sig=`;

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(DevLogger.log).toHaveBeenCalledWith(
        'DeepLinkManager:parse Invalid/Missing signature, ignoring deeplink',
        url,
      );
      expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith({
        linkType: DeepLinkModalLinkType.PUBLIC,
        pageTitle: 'Send',
        onContinue: expect.any(Function),
        onBack: expect.any(Function),
      });
      expect(handled).toHaveBeenCalled();
    });

    it('should correctly identify a public link without signature', async () => {
      url = `https://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}`;

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(DevLogger.log).toHaveBeenCalledWith(
        'DeepLinkAnalytics: Tracked consolidated deep link event:',
        expect.any(Object),
      );
      expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith({
        linkType: DeepLinkModalLinkType.PUBLIC,
        pageTitle: 'Send',
        onContinue: expect.any(Function),
        onBack: expect.any(Function),
      });
      expect(handled).toHaveBeenCalled();
    });
  });

  describe('link type determination', () => {
    beforeEach(() => {
      DevLogger.log = jest.fn();
    });

    describe('when domain is invalid', () => {
      it('should return INVALID link type for unsupported domain', async () => {
        url = `https://invalid-domain.com/${ACTIONS.SEND}?param1=value1`;
        urlObj = {
          hostname: 'invalid-domain.com',
          pathname: `/${ACTIONS.SEND}`,
          href: url,
        } as ReturnType<typeof extractURLParams>['urlObj'];

        await handleUniversalLink({
          instance,
          handled,
          urlObj,
          browserCallBack: mockBrowserCallBack,
          url,
          source: 'test-source',
        });

        expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith({
          linkType: DeepLinkModalLinkType.INVALID,
          onContinue: expect.any(Function),
          onBack: expect.any(Function),
        });
      });
    });

    describe('when action is unsupported', () => {
      it('should return UNSUPPORTED link type for unsupported action with valid signature', async () => {
        mockSubtle.verify.mockResolvedValue(true);
        const validSignature = Buffer.from(new Array(64).fill(0)).toString(
          'base64',
        );
        const unsupportedAction = 'unsupported-action';
        url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${unsupportedAction}?param1=value1&sig=${validSignature}`;
        urlObj = {
          hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
          pathname: `/${unsupportedAction}`,
          href: url,
        } as ReturnType<typeof extractURLParams>['urlObj'];

        await handleUniversalLink({
          instance,
          handled,
          urlObj,
          browserCallBack: mockBrowserCallBack,
          url,
          source: 'test-source',
        });

        expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith({
          linkType: DeepLinkModalLinkType.UNSUPPORTED,
          onContinue: expect.any(Function),
          onBack: expect.any(Function),
        });
      });

      it('should return INVALID link type for unsupported action without valid signature', async () => {
        const unsupportedAction = 'unsupported-action';
        url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${unsupportedAction}?param1=value1`;
        urlObj = {
          hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
          pathname: `/${unsupportedAction}`,
          href: url,
        } as ReturnType<typeof extractURLParams>['urlObj'];

        await handleUniversalLink({
          instance,
          handled,
          urlObj,
          browserCallBack: mockBrowserCallBack,
          url,
          source: 'test-source',
        });

        expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith({
          linkType: DeepLinkModalLinkType.INVALID,
          onContinue: expect.any(Function),
          onBack: expect.any(Function),
        });
      });

      it('should return INVALID link type for unsupported action with invalid signature', async () => {
        mockSubtle.verify.mockResolvedValue(false);
        const invalidSignature = 'invalid-signature';
        const unsupportedAction = 'unsupported-action';
        url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${unsupportedAction}?param1=value1&sig=${invalidSignature}`;
        urlObj = {
          hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
          pathname: `/${unsupportedAction}`,
          href: url,
        } as ReturnType<typeof extractURLParams>['urlObj'];

        await handleUniversalLink({
          instance,
          handled,
          urlObj,
          browserCallBack: mockBrowserCallBack,
          url,
          source: 'test-source',
        });

        expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith({
          linkType: DeepLinkModalLinkType.INVALID,
          onContinue: expect.any(Function),
          onBack: expect.any(Function),
        });
      });
    });

    describe('when action is supported', () => {
      it('should return PRIVATE link type for supported action with valid signature', async () => {
        mockSubtle.verify.mockResolvedValue(true);
        const validSignature = Buffer.from(new Array(64).fill(0)).toString(
          'base64',
        );
        url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}?param1=value1&sig=${validSignature}`;
        urlObj = {
          hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
          pathname: `/${ACTIONS.SEND}`,
          href: url,
        } as ReturnType<typeof extractURLParams>['urlObj'];

        await handleUniversalLink({
          instance,
          handled,
          urlObj,
          browserCallBack: mockBrowserCallBack,
          url,
          source: 'test-source',
        });

        expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith({
          linkType: DeepLinkModalLinkType.PRIVATE,
          pageTitle: 'Send',
          onContinue: expect.any(Function),
          onBack: expect.any(Function),
        });
      });

      it('should return PUBLIC link type for supported action without signature', async () => {
        url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}?param1=value1`;
        urlObj = {
          hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
          pathname: `/${ACTIONS.SEND}`,
          href: url,
        } as ReturnType<typeof extractURLParams>['urlObj'];

        await handleUniversalLink({
          instance,
          handled,
          urlObj,
          browserCallBack: mockBrowserCallBack,
          url,
          source: 'test-source',
        });

        expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith({
          linkType: DeepLinkModalLinkType.PUBLIC,
          pageTitle: 'Send',
          onContinue: expect.any(Function),
          onBack: expect.any(Function),
        });
      });

      it('should return PUBLIC link type for supported action with invalid signature', async () => {
        mockSubtle.verify.mockResolvedValue(false);
        const invalidSignature = 'invalid-signature';
        url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}?param1=value1&sig=${invalidSignature}`;
        urlObj = {
          hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
          pathname: `/${ACTIONS.SEND}`,
          href: url,
        } as ReturnType<typeof extractURLParams>['urlObj'];

        await handleUniversalLink({
          instance,
          handled,
          urlObj,
          browserCallBack: mockBrowserCallBack,
          url,
          source: 'test-source',
        });

        expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith({
          linkType: DeepLinkModalLinkType.PUBLIC,
          pageTitle: 'Send',
          onContinue: expect.any(Function),
          onBack: expect.any(Function),
        });
      });

      it('should return PUBLIC link type for supported action with missing signature', async () => {
        url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}?param1=value1&sig=`;
        urlObj = {
          hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
          pathname: `/${ACTIONS.SEND}`,
          href: url,
        } as ReturnType<typeof extractURLParams>['urlObj'];

        await handleUniversalLink({
          instance,
          handled,
          urlObj,
          browserCallBack: mockBrowserCallBack,
          url,
          source: 'test-source',
        });

        expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith({
          linkType: DeepLinkModalLinkType.PUBLIC,
          pageTitle: 'Send',
          onContinue: expect.any(Function),
          onBack: expect.any(Function),
        });
      });
    });
  });

  describe('interstitial whitelist', () => {
    const whitelistedUrls = [
      'https://link.metamask.io/perps-asset?symbol=ETH',
    ] as const;

    it.each(whitelistedUrls)(
      'skips interstitial modal for whitelisted URL: %s',
      async (testUrl) => {
        const parsedUrl = new URL(testUrl);
        const testUrlObj = {
          ...urlObj,
          hostname: parsedUrl.hostname,
          href: testUrl,
          pathname: parsedUrl.pathname,
        };

        await handleUniversalLink({
          instance,
          handled,
          urlObj: testUrlObj,
          browserCallBack: mockBrowserCallBack,
          url: testUrl,
          source: 'test-source',
        });

        expect(mockHandleDeepLinkModalDisplay).not.toHaveBeenCalled();
        expect(handled).toHaveBeenCalled();
      },
    );

    it('does not show interstitial modal for WC action', async () => {
      const wcUri = 'wc:abc123@2?relay-protocol=irn&symKey=xyz';
      const encodedWcUri = encodeURIComponent(wcUri);
      const wcUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.WC}?uri=${encodedWcUri}`;
      const wcUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
        href: wcUrl,
        pathname: `/${ACTIONS.WC}`,
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: wcUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: wcUrl,
        source: 'test-source',
      });

      expect(mockHandleDeepLinkModalDisplay).not.toHaveBeenCalled();
      expect(handled).toHaveBeenCalled();
      expect(mockParse).toHaveBeenCalledWith(wcUri, {
        origin: 'test-source',
      });
    });

    it('does not show interstitial modal for DAPP action (whitelisted)', async () => {
      const dappUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.DAPP}/example.com`;
      const dappUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
        href: dappUrl,
        pathname: `/${ACTIONS.DAPP}/example.com`,
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: dappUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: dappUrl,
        source: 'test-source',
      });

      expect(mockHandleDeepLinkModalDisplay).not.toHaveBeenCalled();
      expect(handled).toHaveBeenCalled();
    });

    it('does not show interstitial modal for BATCH_SELL action', async () => {
      const batchSellUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.BATCH_SELL}`;
      const batchSellUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
        href: batchSellUrl,
        pathname: `/${ACTIONS.BATCH_SELL}`,
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: batchSellUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: batchSellUrl,
        source: 'test-source',
      });

      expect(mockHandleDeepLinkModalDisplay).not.toHaveBeenCalled();
      expect(handleBatchSellUrl).toHaveBeenCalled();
      expect(handled).toHaveBeenCalled();
    });

    it('does not show interstitial modal for HOME action (whitelisted)', async () => {
      const homeUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.HOME}`;
      const homeUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
        href: homeUrl,
        pathname: `/${ACTIONS.HOME}`,
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: homeUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: homeUrl,
        source: 'test-source',
      });

      expect(mockHandleDeepLinkModalDisplay).not.toHaveBeenCalled();
      expect(mockNavigateToHomeUrl).toHaveBeenCalledWith({ homePath: '' });
      expect(handled).toHaveBeenCalled();
    });

    it('shows interstitial modal for non-whitelisted URLs', async () => {
      const nonWhitelistedUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}`;
      const nonWhitelistedUrlObj = {
        ...urlObj,
        hostname: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
        href: nonWhitelistedUrl,
        pathname: `/${ACTIONS.SEND}`,
      };

      await handleUniversalLink({
        instance,
        handled,
        urlObj: nonWhitelistedUrlObj,
        browserCallBack: mockBrowserCallBack,
        url: nonWhitelistedUrl,
        source: 'test-source',
      });

      expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith({
        linkType: DeepLinkModalLinkType.PUBLIC,
        pageTitle: 'Send',
        onContinue: expect.any(Function),
        onBack: expect.any(Function),
      });
      expect(handled).toHaveBeenCalled();
    });

    describe('in-app link sources', () => {
      // Sources that are trusted and skip the interstitial
      const trustedInAppSources = [
        AppConstants.DEEPLINKS.ORIGIN_CAROUSEL,
        AppConstants.DEEPLINKS.ORIGIN_NOTIFICATION,
        AppConstants.DEEPLINKS.ORIGIN_PUSH_NOTIFICATION,
        AppConstants.DEEPLINKS.ORIGIN_BRAZE,
        AppConstants.DEEPLINKS.ORIGIN_PERPS_OUTREACH,
      ];

      // All in-app sources except the trusted ones (excluding ORIGIN_DEEPLINK which is external)
      const untrustedInAppSources = Object.values(
        AppConstants.DEEPLINKS,
      ).filter(
        (source) =>
          source !== AppConstants.DEEPLINKS.ORIGIN_DEEPLINK &&
          !trustedInAppSources.includes(
            source as (typeof trustedInAppSources)[number],
          ),
      );

      const validSignature = Buffer.from(new Array(64).fill(0)).toString(
        'base64',
      );

      beforeEach(() => {
        mockSubtle.verify.mockResolvedValue(true);
      });

      it.each(trustedInAppSources)(
        'skips modal when source is "%s" with signed (PRIVATE) link',
        async (testSource) => {
          const signedUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}?sig=${validSignature}`;
          const testUrlObj = {
            ...urlObj,
            hostname: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
            href: signedUrl,
            pathname: `/${ACTIONS.SEND}`,
          };

          await handleUniversalLink({
            instance,
            handled,
            urlObj: testUrlObj,
            browserCallBack: mockBrowserCallBack,
            url: signedUrl,
            source: testSource,
          });

          expect(mockHandleDeepLinkModalDisplay).not.toHaveBeenCalled();
          expect(handled).toHaveBeenCalled();
        },
      );

      it.each(trustedInAppSources)(
        'skips modal when source is "%s" with unsigned (PUBLIC) link',
        async (testSource) => {
          const unsignedUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}`;
          const testUrlObj = {
            ...urlObj,
            hostname: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
            href: unsignedUrl,
            pathname: `/${ACTIONS.SEND}`,
          };

          await handleUniversalLink({
            instance,
            handled,
            urlObj: testUrlObj,
            browserCallBack: mockBrowserCallBack,
            url: unsignedUrl,
            source: testSource,
          });

          expect(mockHandleDeepLinkModalDisplay).not.toHaveBeenCalled();
          expect(handled).toHaveBeenCalled();
        },
      );

      it.each(untrustedInAppSources)(
        'shows modal when source is "%s" with signed (PRIVATE) link',
        async (testSource) => {
          const signedUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}?sig=${validSignature}`;
          const testUrlObj = {
            ...urlObj,
            hostname: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
            href: signedUrl,
            pathname: `/${ACTIONS.SEND}`,
          };

          await handleUniversalLink({
            instance,
            handled,
            urlObj: testUrlObj,
            browserCallBack: mockBrowserCallBack,
            url: signedUrl,
            source: testSource,
          });

          expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith({
            linkType: 'private',
            onContinue: expect.any(Function),
            onBack: expect.any(Function),
            pageTitle: 'Send',
          });
          expect(handled).toHaveBeenCalled();
        },
      );

      it.each(untrustedInAppSources)(
        'shows modal when source is "%s" with unsigned (PUBLIC) link',
        async (testSource) => {
          const unsignedUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}`;
          const testUrlObj = {
            ...urlObj,
            hostname: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
            href: unsignedUrl,
            pathname: `/${ACTIONS.SEND}`,
          };

          await handleUniversalLink({
            instance,
            handled,
            urlObj: testUrlObj,
            browserCallBack: mockBrowserCallBack,
            url: unsignedUrl,
            source: testSource,
          });

          expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith({
            linkType: 'public',
            onContinue: expect.any(Function),
            onBack: expect.any(Function),
            pageTitle: 'Send',
          });
          expect(handled).toHaveBeenCalled();
        },
      );
    });

    describe('external sources always show redirect modal', () => {
      const sourcesRequiringModal = [AppConstants.DEEPLINKS.ORIGIN_DEEPLINK];

      const validSignature = Buffer.from(new Array(64).fill(0)).toString(
        'base64',
      );

      beforeEach(() => {
        mockSubtle.verify.mockResolvedValue(true);
      });

      it.each(sourcesRequiringModal)(
        'displays "Redirecting you to MetaMask" modal when source is "%s" with signed (PRIVATE) link',
        async (testSource) => {
          const signedUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}?sig=${validSignature}`;
          const testUrlObj = {
            ...urlObj,
            hostname: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
            href: signedUrl,
            pathname: `/${ACTIONS.SEND}`,
          };

          await handleUniversalLink({
            instance,
            handled,
            urlObj: testUrlObj,
            browserCallBack: mockBrowserCallBack,
            url: signedUrl,
            source: testSource,
          });

          expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith({
            linkType: DeepLinkModalLinkType.PRIVATE,
            pageTitle: 'Send',
            onContinue: expect.any(Function),
            onBack: expect.any(Function),
          });
          expect(handled).toHaveBeenCalled();
        },
      );

      it.each(sourcesRequiringModal)(
        'displays "Proceed with caution" modal when source is "%s" with unsigned (PUBLIC) link',
        async (testSource) => {
          const unsignedUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}`;
          const testUrlObj = {
            ...urlObj,
            hostname: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
            href: unsignedUrl,
            pathname: `/${ACTIONS.SEND}`,
          };

          await handleUniversalLink({
            instance,
            handled,
            urlObj: testUrlObj,
            browserCallBack: mockBrowserCallBack,
            url: unsignedUrl,
            source: testSource,
          });

          expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith({
            linkType: DeepLinkModalLinkType.PUBLIC,
            pageTitle: 'Send',
            onContinue: expect.any(Function),
            onBack: expect.any(Function),
          });
          expect(handled).toHaveBeenCalled();
        },
      );
    });

    describe('non-whitelisted sources', () => {
      it('displays interstitial modal when source is not whitelisted and URL is not whitelisted', async () => {
        const nonWhitelistedSource = 'external-browser';
        const nonWhitelistedUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}`;
        const testUrlObj = {
          ...urlObj,
          hostname: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
          href: nonWhitelistedUrl,
          pathname: `/${ACTIONS.SEND}`,
        };

        await handleUniversalLink({
          instance,
          handled,
          urlObj: testUrlObj,
          browserCallBack: mockBrowserCallBack,
          url: nonWhitelistedUrl,
          source: nonWhitelistedSource,
        });

        expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith({
          linkType: DeepLinkModalLinkType.PUBLIC,
          pageTitle: 'Send',
          onContinue: expect.any(Function),
          onBack: expect.any(Function),
        });
        expect(handled).toHaveBeenCalled();
      });
    });

    describe('external sources show modal regardless of signature status', () => {
      const sourcesRequiringModal = [AppConstants.DEEPLINKS.ORIGIN_DEEPLINK];

      const validSignature = Buffer.from(new Array(64).fill(0)).toString(
        'base64',
      );

      beforeEach(() => {
        mockSubtle.verify.mockResolvedValue(true);
      });

      it.each(sourcesRequiringModal)(
        'displays "Redirecting you to MetaMask" modal when source is "%s" with signed (PRIVATE) link',
        async (testSource) => {
          const signedUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}?sig=${validSignature}`;
          const testUrlObj = {
            ...urlObj,
            hostname: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
            href: signedUrl,
            pathname: `/${ACTIONS.SEND}`,
          };

          await handleUniversalLink({
            instance,
            handled,
            urlObj: testUrlObj,
            browserCallBack: mockBrowserCallBack,
            url: signedUrl,
            source: testSource,
          });

          expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith({
            linkType: DeepLinkModalLinkType.PRIVATE,
            pageTitle: 'Send',
            onContinue: expect.any(Function),
            onBack: expect.any(Function),
          });
          expect(handled).toHaveBeenCalled();
        },
      );

      it.each(sourcesRequiringModal)(
        'displays "Proceed with caution" modal when source is "%s" with unsigned (PUBLIC) link',
        async (testSource) => {
          const unsignedUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}`;
          const testUrlObj = {
            ...urlObj,
            hostname: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
            href: unsignedUrl,
            pathname: `/${ACTIONS.SEND}`,
          };

          await handleUniversalLink({
            instance,
            handled,
            urlObj: testUrlObj,
            browserCallBack: mockBrowserCallBack,
            url: unsignedUrl,
            source: testSource,
          });

          expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith({
            linkType: DeepLinkModalLinkType.PUBLIC,
            pageTitle: 'Send',
            onContinue: expect.any(Function),
            onBack: expect.any(Function),
          });
          expect(handled).toHaveBeenCalled();
        },
      );
    });

    describe('sources not in inAppLinkSources', () => {
      it('skips interstitial modal when URL is whitelisted even with non-whitelisted source', async () => {
        const nonWhitelistedSource = 'external-browser';
        const whitelistedUrl =
          'https://link.metamask.io/perps-asset?symbol=ETH';
        const parsedUrl = new URL(whitelistedUrl);
        const testUrlObj = {
          ...urlObj,
          hostname: parsedUrl.hostname,
          href: whitelistedUrl,
          pathname: parsedUrl.pathname,
        };

        await handleUniversalLink({
          instance,
          handled,
          urlObj: testUrlObj,
          browserCallBack: mockBrowserCallBack,
          url: whitelistedUrl,
          source: nonWhitelistedSource,
        });

        expect(mockHandleDeepLinkModalDisplay).not.toHaveBeenCalled();
        expect(handled).toHaveBeenCalled();
      });
    });
  });

  describe('skips handling deeplinks that should exit early', () => {
    // Link cases to test for skipping handling
    const testLinkCases = [
      {
        link: 'metamask://',
        shouldSkip: true,
      },
      {
        link: 'https://link.metamask.io/',
        shouldSkip: true,
      },
      {
        link: 'https://link.metamask.io',
        shouldSkip: true,
      },
      {
        link: 'https://link.metamask.io/action',
        shouldSkip: false,
      },
      {
        link: 'https://link.metamask.io/action?query=value',
        shouldSkip: false,
      },
      {
        link: 'metamask://action',
        shouldSkip: false,
      },
      {
        link: 'metamask://action?query=value',
        shouldSkip: false,
      },
      {
        link: `https://link.metamask.io/${ACTIONS.OAUTH_REDIRECT}`,
        shouldSkip: true,
      },
      {
        link: `https://link.metamask.io/${ACTIONS.OAUTH_REDIRECT}?code=test-code&state=test-state`,
        shouldSkip: true,
      },
      {
        link: `https://link.metamask.io/${ACTIONS.X_OAUTH_REDIRECT}`,
        shouldSkip: true,
      },
      {
        link: `https://link.metamask.io/${ACTIONS.X_OAUTH_REDIRECT}?code=test-code&state=test-state`,
        shouldSkip: true,
      },
    ];

    testLinkCases.forEach((testCase) => {
      it(`${testCase.shouldSkip ? 'skips' : 'does NOT skip'} handling ${testCase.link}`, async () => {
        const hasSignatureSpy = jest.spyOn(signatureUtils, 'hasSignature');

        const mappedUrl = testCase.link.replace(
          `${PROTOCOLS.METAMASK}://`,
          `${PROTOCOLS.HTTPS}://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/`,
        );
        const { urlObj: testUrlObj } = extractURLParams(mappedUrl);
        await handleUniversalLink({
          instance,
          handled,
          urlObj: testUrlObj,
          browserCallBack: mockBrowserCallBack,
          url: mappedUrl,
          source: 'origin',
        });

        if (testCase.shouldSkip) {
          expect(hasSignatureSpy).not.toHaveBeenCalled();
        } else {
          expect(hasSignatureSpy).toHaveBeenCalled();
        }
      });
    });
  });

  describe('async handleDeepLinkModalDisplay behavior', () => {
    it('waits for handleDeepLinkModalDisplay to complete before resolving interstitial action', async () => {
      let modalDisplayComplete = false;
      let callbackExecuted = false;

      mockHandleDeepLinkModalDisplay.mockImplementation(
        async (callbackParams) => {
          // Simulate async operations (like analytics tracking)
          await new Promise((resolve) => setTimeout(resolve, 100));
          modalDisplayComplete = true;

          if (callbackParams.linkType === 'public') {
            callbackParams.onContinue();
            callbackExecuted = true;
          }
        },
      );

      url = `https://${AppConstants.MM_IO_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}?param1=value1`;
      urlObj = {
        hostname: AppConstants.MM_IO_UNIVERSAL_LINK_HOST,
        pathname: `/${ACTIONS.SEND}`,
        href: url,
      } as ReturnType<typeof extractURLParams>['urlObj'];

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(modalDisplayComplete).toBe(true);
      expect(callbackExecuted).toBe(true);
      expect(handled).toHaveBeenCalled();
    });

    it('waits for handleDeepLinkModalDisplay to complete before handling rejection', async () => {
      let modalDisplayComplete = false;
      let callbackExecuted = false;

      mockHandleDeepLinkModalDisplay.mockImplementation(
        async (callbackParams) => {
          // Simulate async operations (like analytics tracking)
          await new Promise((resolve) => setTimeout(resolve, 100));
          modalDisplayComplete = true;

          if (callbackParams.linkType === 'invalid') {
            callbackParams.onBack();
            callbackExecuted = true;
          }
        },
      );

      url = 'https://invalid-domain.com/some-action';
      urlObj = {
        hostname: 'invalid-domain.com',
        pathname: '/some-action',
        href: url,
      } as ReturnType<typeof extractURLParams>['urlObj'];

      const result = await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(modalDisplayComplete).toBe(true);
      expect(callbackExecuted).toBe(true);
      expect(result).toBe(false);
      expect(handled).toHaveBeenCalled();
    });

    it('passes correct signature status to analytics context for valid signatures', async () => {
      mockHandleDeepLinkModalDisplay.mockImplementation(
        async (callbackParams) => {
          // Verify signature status is correct
          expect(callbackParams).toBeDefined();
          if (callbackParams.linkType === 'private') {
            callbackParams.onContinue();
          }
        },
      );

      mockSubtle.verify.mockResolvedValue(true);
      const validSignature = Buffer.from(new Array(64).fill(0)).toString(
        'base64',
      );
      url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}?param1=value1&sig=${validSignature}`;
      urlObj = {
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        pathname: `/${ACTIONS.SEND}`,
        href: url,
      } as ReturnType<typeof extractURLParams>['urlObj'];

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith(
        expect.objectContaining({
          linkType: DeepLinkModalLinkType.PRIVATE,
          pageTitle: 'Send',
        }),
      );
    });

    it('passes correct signature status to analytics context for invalid signatures', async () => {
      mockHandleDeepLinkModalDisplay.mockImplementation(
        async (callbackParams) => {
          if (callbackParams.linkType === 'public') {
            callbackParams.onContinue();
          }
        },
      );

      mockSubtle.verify.mockResolvedValue(false);
      url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}?param1=value1&sig=invalid`;
      urlObj = {
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        pathname: `/${ACTIONS.SEND}`,
        href: url,
      } as ReturnType<typeof extractURLParams>['urlObj'];

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith(
        expect.objectContaining({
          linkType: DeepLinkModalLinkType.PUBLIC,
          pageTitle: 'Send',
        }),
      );
    });

    it('passes correct signature status to analytics context when signature is missing', async () => {
      mockHandleDeepLinkModalDisplay.mockImplementation(
        async (callbackParams) => {
          if (callbackParams.linkType === 'public') {
            callbackParams.onContinue();
          }
        },
      );

      url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}?param1=value1`;
      urlObj = {
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        pathname: `/${ACTIONS.SEND}`,
        href: url,
      } as ReturnType<typeof extractURLParams>['urlObj'];

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(mockHandleDeepLinkModalDisplay).toHaveBeenCalledWith(
        expect.objectContaining({
          linkType: DeepLinkModalLinkType.PUBLIC,
          pageTitle: 'Send',
        }),
      );
    });
  });

  describe('consolidated analytics tracking', () => {
    interface MockMetricsInstance {
      trackEvent: jest.Mock;
    }

    interface MockEventBuilder {
      addProperties: jest.Mock;
      addSensitiveProperties: jest.Mock;
      build: jest.Mock;
    }

    let mockAnalytics: MockMetricsInstance;
    let mockCreateEventBuilder: jest.MockedFunction<
      (context: DeepLinkAnalyticsContext) => Promise<MockEventBuilder>
    >;
    const { analytics } = jest.requireMock(
      '../../../../util/analytics/analytics',
    );
    const { createDeepLinkUsedEventBuilder } = jest.requireMock(
      '../../util/deeplinks/deepLinkAnalytics',
    );
    const ReduxService = jest.requireMock('../../../redux') as {
      default: {
        store: {
          getState: jest.Mock;
          dispatch: jest.Mock;
        };
      };
    };

    beforeEach(() => {
      // Reset mock return value to default
      ReduxService.default.store.getState.mockReturnValue({
        settings: {
          deepLinkModalDisabled: false,
        },
      });
      mockAnalytics = {
        trackEvent: jest.fn(),
      };
      analytics.trackEvent = mockAnalytics.trackEvent;

      mockCreateEventBuilder = jest.fn((_context: DeepLinkAnalyticsContext) =>
        Promise.resolve({
          addProperties: jest.fn().mockReturnThis(),
          addSensitiveProperties: jest.fn().mockReturnThis(),
          build: jest.fn().mockReturnValue({ eventName: 'DEEP_LINK_USED' }),
        }),
      ) as typeof mockCreateEventBuilder;
      createDeepLinkUsedEventBuilder.mockImplementation(mockCreateEventBuilder);
    });

    it('tracks analytics for REJECTED interstitial before early return', async () => {
      mockHandleDeepLinkModalDisplay.mockImplementation(
        async (callbackParams) => {
          if (callbackParams.linkType === 'public') {
            callbackParams.onBack(); // User rejects
          }
        },
      );

      url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}`;
      urlObj = {
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        pathname: `/${ACTIONS.SEND}`,
        href: url,
      } as ReturnType<typeof extractURLParams>['urlObj'];

      const result = await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(result).toBe(false); // Early return happened
      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        expect.objectContaining({
          interstitialAction: 'rejected',
        }),
      );
      expect(mockAnalytics.trackEvent).toHaveBeenCalledWith({
        eventName: 'DEEP_LINK_USED',
      });
    });

    it('tracks analytics with wasInterstitialShown=false for whitelisted WC action', async () => {
      url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.WC}?uri=test`;
      urlObj = {
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        pathname: `/${ACTIONS.WC}`,
        href: url,
      } as ReturnType<typeof extractURLParams>['urlObj'];

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        expect.objectContaining({
          interstitialShown: false, // Whitelisted, modal not shown
          interstitialAction: 'accepted',
        }),
      );
      expect(mockAnalytics.trackEvent).toHaveBeenCalled();
    });

    it('tracks analytics with correct interstitialDisabled state', async () => {
      // Mock modal disabled state
      ReduxService.default.store.getState.mockReturnValue({
        settings: {
          deepLinkModalDisabled: true,
        },
      });

      mockHandleDeepLinkModalDisplay.mockImplementation(
        async (callbackParams) => {
          if (callbackParams.linkType === 'public') {
            callbackParams.onContinue();
          }
        },
      );

      url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}`;
      urlObj = {
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        pathname: `/${ACTIONS.SEND}`,
        href: url,
      } as ReturnType<typeof extractURLParams>['urlObj'];

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        expect.objectContaining({
          interstitialDisabled: true, // User has disabled modal
        }),
      );
      expect(mockAnalytics.trackEvent).toHaveBeenCalled();
    });

    it('tracks analytics with wasInterstitialShown=true when modal shown and user accepts', async () => {
      ReduxService.default.store.getState.mockReturnValue({
        settings: {
          deepLinkModalDisabled: false,
        },
      });

      mockHandleDeepLinkModalDisplay.mockImplementation(
        async (callbackParams) => {
          if (callbackParams.linkType === 'public') {
            callbackParams.onContinue(); // User accepts
          }
        },
      );

      url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}`;
      urlObj = {
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        pathname: `/${ACTIONS.SEND}`,
        href: url,
      } as ReturnType<typeof extractURLParams>['urlObj'];

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        expect.objectContaining({
          interstitialShown: true, // Modal was shown
          interstitialAction: 'accepted',
        }),
      );
      expect(mockAnalytics.trackEvent).toHaveBeenCalled();
    });

    it('tracks analytics only once per deep link', async () => {
      mockHandleDeepLinkModalDisplay.mockImplementation(
        async (callbackParams) => {
          if (callbackParams.linkType === 'public') {
            callbackParams.onContinue();
          }
        },
      );

      url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}`;
      urlObj = {
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        pathname: `/${ACTIONS.SEND}`,
        href: url,
      } as ReturnType<typeof extractURLParams>['urlObj'];

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      // Analytics should be tracked exactly once
      expect(mockAnalytics.trackEvent).toHaveBeenCalledTimes(1);
      expect(mockCreateEventBuilder).toHaveBeenCalledTimes(1);
    });

    it('tracks analytics with ACCEPTED for invalid link primary button action', async () => {
      ReduxService.default.store.getState.mockReturnValue({
        settings: {
          deepLinkModalDisabled: false,
        },
      });

      mockHandleDeepLinkModalDisplay.mockImplementation(
        async (callbackParams) => {
          if (callbackParams.linkType === 'invalid') {
            callbackParams.onContinue?.(); // Primary button (navigate to home)
          }
        },
      );

      url = 'https://invalid-domain.com/some-action';
      urlObj = {
        hostname: 'invalid-domain.com',
        pathname: '/some-action',
        href: url,
      } as ReturnType<typeof extractURLParams>['urlObj'];

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        expect.objectContaining({
          interstitialShown: true,
          interstitialAction: 'accepted',
        }),
      );
      expect(mockAnalytics.trackEvent).toHaveBeenCalled();
    });

    it('tracks analytics with REJECTED for invalid link close button action', async () => {
      ReduxService.default.store.getState.mockReturnValue({
        settings: {
          deepLinkModalDisabled: false,
        },
      });

      mockHandleDeepLinkModalDisplay.mockImplementation(
        async (callbackParams) => {
          if (callbackParams.linkType === 'invalid') {
            callbackParams.onBack(); // Close button (dismiss)
          }
        },
      );

      url = 'https://invalid-domain.com/some-action';
      urlObj = {
        hostname: 'invalid-domain.com',
        pathname: '/some-action',
        href: url,
      } as ReturnType<typeof extractURLParams>['urlObj'];

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        expect.objectContaining({
          interstitialShown: true,
          interstitialAction: 'rejected',
        }),
      );
      expect(mockAnalytics.trackEvent).toHaveBeenCalled();
    });

    it('tracks analytics with ACCEPTED for unsupported link primary button action', async () => {
      ReduxService.default.store.getState.mockReturnValue({
        settings: {
          deepLinkModalDisabled: false,
        },
      });

      mockSubtle.verify.mockResolvedValue(true);
      const validSignature = Buffer.from(new Array(64).fill(0)).toString(
        'base64',
      );
      const unsupportedAction = 'unsupported-action';

      mockHandleDeepLinkModalDisplay.mockImplementation(
        async (callbackParams) => {
          if (callbackParams.linkType === 'unsupported') {
            callbackParams.onContinue?.(); // Primary button (navigate to home)
          }
        },
      );

      url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${unsupportedAction}?param1=value1&sig=${validSignature}`;
      urlObj = {
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        pathname: `/${unsupportedAction}`,
        href: url,
      } as ReturnType<typeof extractURLParams>['urlObj'];

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        expect.objectContaining({
          interstitialShown: true,
          interstitialAction: 'accepted',
        }),
      );
      expect(mockAnalytics.trackEvent).toHaveBeenCalled();
    });

    it('tracks analytics with REJECTED for unsupported link close button action', async () => {
      ReduxService.default.store.getState.mockReturnValue({
        settings: {
          deepLinkModalDisabled: false,
        },
      });

      mockSubtle.verify.mockResolvedValue(true);
      const validSignature = Buffer.from(new Array(64).fill(0)).toString(
        'base64',
      );
      const unsupportedAction = 'unsupported-action';

      mockHandleDeepLinkModalDisplay.mockImplementation(
        async (callbackParams) => {
          if (callbackParams.linkType === 'unsupported') {
            callbackParams.onBack(); // Close button (dismiss)
          }
        },
      );

      url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${unsupportedAction}?param1=value1&sig=${validSignature}`;
      urlObj = {
        hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
        pathname: `/${unsupportedAction}`,
        href: url,
      } as ReturnType<typeof extractURLParams>['urlObj'];

      await handleUniversalLink({
        instance,
        handled,
        urlObj,
        browserCallBack: mockBrowserCallBack,
        url,
        source: 'test-source',
      });

      expect(mockCreateEventBuilder).toHaveBeenCalledWith(
        expect.objectContaining({
          interstitialShown: true,
          interstitialAction: 'rejected',
        }),
      );
      expect(mockAnalytics.trackEvent).toHaveBeenCalled();
    });

    describe('Branch.io params integration', () => {
      const branch = jest.requireMock('react-native-branch') as {
        getLatestReferringParams: jest.Mock;
      };

      // Pull the promise passed to createDeepLinkUsedEventBuilder and await
      // it so we can assert on the *resolved* value. The handler no longer
      // awaits the Branch fetch itself; it passes the Promise through to
      // analytics instead.
      const getResolvedBranchParams = async (): Promise<unknown> => {
        const lastCallContext = mockCreateEventBuilder.mock.calls.at(-1)?.[0];
        expect(lastCallContext?.branchParamsPromise).toBeInstanceOf(Promise);
        return await lastCallContext?.branchParamsPromise;
      };

      beforeEach(() => {
        jest.clearAllMocks();
        branch.getLatestReferringParams.mockClear();
      });

      it('forwards resolved Branch params to analytics for whitelisted actions', async () => {
        const mockBranchParams = {
          '+clicked_branch_link': true,
          '+is_first_session': false,
        };
        branch.getLatestReferringParams.mockResolvedValue(mockBranchParams);

        url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.WC}?uri=wc:test`;
        urlObj = {
          hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
          pathname: `/${ACTIONS.WC}`,
          href: url,
        } as ReturnType<typeof extractURLParams>['urlObj'];

        await handleUniversalLink({
          instance,
          handled,
          urlObj,
          browserCallBack: mockBrowserCallBack,
          url,
          source: 'test-source',
        });

        await expect(getResolvedBranchParams()).resolves.toEqual(
          mockBranchParams,
        );
      });

      it('forwards resolved Branch params to analytics for modal display path', async () => {
        const mockBranchParams = {
          '+clicked_branch_link': true,
          '+is_first_session': true,
        };
        branch.getLatestReferringParams.mockResolvedValue(mockBranchParams);

        mockHandleDeepLinkModalDisplay.mockImplementation(
          async (callbackParams) => {
            if (callbackParams.linkType === 'public') {
              callbackParams.onContinue();
            }
          },
        );

        url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.SEND}?from=ETH&to=USDC`;
        urlObj = {
          hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
          pathname: `/${ACTIONS.SEND}`,
          href: url,
        } as ReturnType<typeof extractURLParams>['urlObj'];

        await handleUniversalLink({
          instance,
          handled,
          urlObj,
          browserCallBack: mockBrowserCallBack,
          url,
          source: 'test-source',
        });

        await expect(getResolvedBranchParams()).resolves.toEqual(
          mockBranchParams,
        );
      });

      it('resolves Branch promise to undefined when Branch.io returns null', async () => {
        branch.getLatestReferringParams.mockResolvedValue(null);

        url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.WC}?uri=wc:test`;
        urlObj = {
          hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
          pathname: `/${ACTIONS.WC}`,
          href: url,
        } as ReturnType<typeof extractURLParams>['urlObj'];

        await handleUniversalLink({
          instance,
          handled,
          urlObj,
          browserCallBack: mockBrowserCallBack,
          url,
          source: 'test-source',
        });

        await expect(getResolvedBranchParams()).resolves.toBeUndefined();
      });

      it('resolves Branch promise to undefined when Branch.io returns empty object', async () => {
        branch.getLatestReferringParams.mockResolvedValue({});

        url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.WC}?uri=wc:test`;
        urlObj = {
          hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
          pathname: `/${ACTIONS.WC}`,
          href: url,
        } as ReturnType<typeof extractURLParams>['urlObj'];

        await handleUniversalLink({
          instance,
          handled,
          urlObj,
          browserCallBack: mockBrowserCallBack,
          url,
          source: 'test-source',
        });

        await expect(getResolvedBranchParams()).resolves.toBeUndefined();
      });

      it('resolves Branch promise to undefined when Branch.io fetch fails', async () => {
        branch.getLatestReferringParams.mockRejectedValue(
          new Error('Branch.io error'),
        );

        url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.WC}?uri=wc:test`;
        urlObj = {
          hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
          pathname: `/${ACTIONS.WC}`,
          href: url,
        } as ReturnType<typeof extractURLParams>['urlObj'];

        await handleUniversalLink({
          instance,
          handled,
          urlObj,
          browserCallBack: mockBrowserCallBack,
          url,
          source: 'test-source',
        });

        await expect(getResolvedBranchParams()).resolves.toBeUndefined();
      });

      it('resolves Branch promise to undefined when Branch.io fetch exceeds 500 ms', async () => {
        jest.useFakeTimers();
        try {
          branch.getLatestReferringParams.mockImplementation(
            () =>
              new Promise((resolve) => {
                setTimeout(() => resolve({}), 1000);
              }),
          );

          url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.WC}?uri=wc:test`;
          urlObj = {
            hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
            pathname: `/${ACTIONS.WC}`,
            href: url,
          } as ReturnType<typeof extractURLParams>['urlObj'];

          const handlerDone = handleUniversalLink({
            instance,
            handled,
            urlObj,
            browserCallBack: mockBrowserCallBack,
            url,
            source: 'test-source',
          });

          // Advance past the 500 ms timeout but not the 1000 ms Branch resolve.
          await jest.advanceTimersByTimeAsync(600);
          await handlerDone;

          await expect(getResolvedBranchParams()).resolves.toBeUndefined();
        } finally {
          jest.useRealTimers();
        }
      });

      it('does not block the handler path when Branch.io is slow (>500 ms)', async () => {
        // Slow Branch fetch (2 s) should NOT delay the analytics event
        // emission. Before the fire-and-forget refactor, this call would
        // await Branch inside `handleUniversalLink` and block modal/handler
        // for up to 500 ms. After the refactor, the event builder is called
        // synchronously within the same tick; only `trackDeepLinkAnalytics`
        // awaits the promise internally.
        branch.getLatestReferringParams.mockImplementation(
          () =>
            new Promise((resolve) => {
              setTimeout(() => resolve({ '+clicked_branch_link': true }), 2000);
            }),
        );

        url = `https://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${ACTIONS.WC}?uri=wc:test`;
        urlObj = {
          hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
          pathname: `/${ACTIONS.WC}`,
          href: url,
        } as ReturnType<typeof extractURLParams>['urlObj'];

        const start = Date.now();
        await handleUniversalLink({
          instance,
          handled,
          urlObj,
          browserCallBack: mockBrowserCallBack,
          url,
          source: 'test-source',
        });
        const elapsed = Date.now() - start;

        // Analytics was triggered synchronously relative to the handler flow.
        // Even though Branch itself will take 2 s to resolve, the event
        // builder was called without waiting.
        expect(mockCreateEventBuilder).toHaveBeenCalled();
        // Generous bound to avoid CI flakiness, tight enough to fail if we
        // regressed to awaiting Branch (which would push this >=500 ms).
        expect(elapsed).toBeLessThan(200);
      });
    });
  });

  describe('money referral code', () => {
    const mockDispatch = (
      jest.requireMock('../../../redux') as {
        default: { store: { dispatch: jest.Mock } };
      }
    ).default.store.dispatch;

    const buildLink = (action: string, search: string) => {
      const linkUrl = `${PROTOCOLS.HTTPS}://${AppConstants.MM_UNIVERSAL_LINK_HOST}/${action}${search}`;
      return {
        url: linkUrl,
        urlObj: {
          ...urlObj,
          hostname: AppConstants.MM_UNIVERSAL_LINK_HOST,
          href: linkUrl,
          pathname: `/${action}`,
          search,
        },
      };
    };

    it('stores the normalized code once the link proceeds', async () => {
      const link = buildLink(ACTIONS.REWARDS, '?ref=kol123');

      await handleUniversalLink({
        instance,
        handled,
        urlObj: link.urlObj,
        browserCallBack: mockBrowserCallBack,
        url: link.url,
        source: 'test-source',
      });

      expect(mockDispatch).toHaveBeenCalledWith(
        setPendingReferralCode('KOL123'),
      );
      expect(handleRewardsUrl).toHaveBeenCalled();
    });

    it.each(['execute', 'resolve'] as const)(
      'leaves ref with the dapp without storing a referral in %s mode',
      async (mode) => {
        const link = buildLink(
          `${ACTIONS.DAPP}/example.com/path`,
          '?ref=partner123',
        );

        await handleUniversalLink({
          instance,
          handled,
          ...link,
          browserCallBack: mockBrowserCallBack,
          source: 'test-source',
          mode,
        });

        const openDapp =
          mode === 'execute'
            ? mockHandleBrowserUrl
            : mockCreateDappDeeplinkIntent;
        expect(openDapp).toHaveBeenCalledWith(
          expect.objectContaining({
            url: 'https://example.com/path?ref=partner123',
          }),
        );
        expect(mockDispatch).not.toHaveBeenCalledWith(
          expect.objectContaining({ type: setPendingReferralCode.type }),
        );
      },
    );

    it('stores the code from a swap link and still opens the swap', async () => {
      const link = buildLink(ACTIONS.SWAP, '?ref=kol123');

      await handleUniversalLink({
        instance,
        handled,
        urlObj: link.urlObj,
        browserCallBack: mockBrowserCallBack,
        url: link.url,
        source: 'test-source',
      });

      expect(mockDispatch).toHaveBeenCalledWith(
        setPendingReferralCode('KOL123'),
      );
      expect(handleSwapUrl).toHaveBeenCalledWith({ swapPath: '?ref=kol123' });
      expect(mockHandleDeepLinkModalDisplay).not.toHaveBeenCalled();
    });

    it('stores the code for a whitelisted HOME link without an interstitial', async () => {
      const link = buildLink(ACTIONS.HOME, '?ref=kol123');

      await handleUniversalLink({
        instance,
        handled,
        urlObj: link.urlObj,
        browserCallBack: mockBrowserCallBack,
        url: link.url,
        source: 'test-source',
      });

      expect(mockHandleDeepLinkModalDisplay).not.toHaveBeenCalled();
      expect(mockDispatch).toHaveBeenCalledWith(
        setPendingReferralCode('KOL123'),
      );
      expect(mockNavigateToHomeUrl).toHaveBeenCalledWith({
        homePath: '?ref=kol123',
      });
    });

    it('stores the code in resolve mode before returning the startup intent', async () => {
      const link = buildLink(ACTIONS.REWARDS, '?ref=KOL1');
      const intent: DeeplinkIntent = {
        target: { type: 'home-tab', routeName: 'RewardsView' },
      };
      (
        createRewardsDeeplinkIntent as jest.MockedFunction<
          typeof createRewardsDeeplinkIntent
        >
      ).mockReturnValueOnce(intent);

      const result = await handleUniversalLink({
        instance,
        handled,
        urlObj: link.urlObj,
        browserCallBack: mockBrowserCallBack,
        url: link.url,
        source: 'test-source',
        mode: 'resolve',
      });

      expect(result).toBe(intent);
      expect(mockDispatch).toHaveBeenCalledWith(setPendingReferralCode('KOL1'));
    });

    it('does not store the code when the user rejects the interstitial', async () => {
      mockHandleDeepLinkModalDisplay.mockImplementation(async (params) => {
        params.onBack?.();
      });
      const link = buildLink(ACTIONS.SEND, '?ref=KOL1');

      await handleUniversalLink({
        instance,
        handled,
        urlObj: link.urlObj,
        browserCallBack: mockBrowserCallBack,
        url: link.url,
        source: 'test-source',
      });

      expect(mockDispatch).not.toHaveBeenCalledWith(
        setPendingReferralCode('KOL1'),
      );
    });

    it('discards a malformed code and still opens the destination', async () => {
      const link = buildLink(ACTIONS.REWARDS, '?ref=a');

      await handleUniversalLink({
        instance,
        handled,
        urlObj: link.urlObj,
        browserCallBack: mockBrowserCallBack,
        url: link.url,
        source: 'test-source',
      });

      expect(mockDispatch).not.toHaveBeenCalledWith(
        expect.objectContaining({ type: setPendingReferralCode.type }),
      );
      expect(handleRewardsUrl).toHaveBeenCalled();
    });
  });
});
