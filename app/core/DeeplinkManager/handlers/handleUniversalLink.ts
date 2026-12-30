import { ACTIONS, PROTOCOLS, PREFIXES } from '../../../constants/deeplinks';
import AppConstants from '../../AppConstants';
import DevLogger from '../../SDKConnect/utils/DevLogger';
import { DeeplinkManager } from '../DeeplinkManager';
import extractURLParams from '../utils/extractURLParams';
import {
  hasSignature,
  verifyDeeplinkSignature,
  INVALID,
  MISSING,
  VALID,
} from '../utils/verifySignature';
import {
  DeepLinkModalLinkType,
  type DeepLinkModalParams,
} from '../../../components/UI/DeepLinkModal';
import handleDeepLinkModalDisplay from '../utils/handleDeepLinkModalDisplay';
import { capturePendingMoneyReferralCode } from '../utils/capturePendingMoneyReferralCode';
import handleMetaMaskDeeplink from './handleMetaMaskDeeplink';
import { capitalize } from '../../../util/general';
import handleRampUrl from './legacy/handleRampUrl';
import handleRampReturnUrl from './legacy/handleRampReturnUrl';
import { navigateToHomeUrl } from './legacy/handleHomeUrl';
import {
  handleSwapUrl,
  createSwapDeeplinkIntent,
} from './intent/handleSwapUrl';
import { handleBatchSellUrl } from './legacy/handleBatchSellUrl';
import handleBrowserUrl from './intent/handleBrowserUrl';
import {
  createDappDeeplinkIntent,
  getDappUrlFromUniversalLink,
} from './intent/handleDappUrl';
import { handleCreateAccountUrl } from './legacy/handleCreateAccountUrl';
import {
  handlePerpsUrl,
  createPerpsDeeplinkIntent,
} from './intent/handlePerpsUrl';
import {
  handlePerpsOutreachUrl,
  createPerpsOutreachDeeplinkIntent,
} from './intent/handlePerpsOutreachUrl';
import {
  createRewardsDeeplinkIntent,
  handleRewardsUrl,
} from './intent/handleRewardsUrl';
import {
  handlePredictUrl,
  createPredictDeeplinkIntent,
} from './intent/handlePredictUrl';
import handleFastOnboarding from './legacy/handleFastOnboarding';
import { handleCardOnboarding } from './legacy/handleCardOnboarding';
import { handleCardHome } from './legacy/handleCardHome';
import { handleCardKycNotification } from './legacy/handleCardKycNotification';
import {
  handleTrendingUrl,
  createTrendingDeeplinkIntent,
} from './intent/handleTrendingUrl';
import { handleWhatsHappeningUrl } from './legacy/handleWhatsHappeningUrl';
import { handleSocialLeaderboardUrl } from './legacy/handleSocialLeaderboardUrl';
import { handleSocialTraderUrl } from './legacy/handleSocialTraderUrl';
import { handleSocialTraderPositionUrl } from './legacy/handleSocialTraderPositionUrl';
import { handleSocialUrl } from './legacy/handleSocialUrl';
import { handleEarnMusd } from './legacy/handleEarnMusd';
import { handleAssetUrl } from './legacy/handleAssetUrl';
import { handleNftUrl } from './legacy/handleNftUrl';
import { handleAgenticCliApproval } from './legacy/handleAgenticCliApproval';
import { handlePrivacyUrl } from './legacy/handlePrivacyUrl';
import {
  createNotificationsSettingsDeeplinkIntent,
  handleNotificationsSettingsUrl,
} from './intent/handleNotificationsSettingsUrl';
import {
  getDeeplinkProcessedTraceContext,
  markDeeplinkInterstitialShown,
  markDeeplinkInterstitialContinued,
} from '../../Performance/DeeplinkPerformance';
import { trace, TraceName, TraceOperation } from '../../../util/trace';
import { RampType } from '../../../reducers/fiatOrders/types';
import { SHIELD_WEBSITE_URL } from '../../../constants/shield';
import {
  createDeepLinkUsedEventBuilder,
  mapSupportedActionToRoute,
} from '../util/deeplinks/deepLinkAnalytics';
import {
  isMetaMaskSDKDeeplinkAction,
  isMetaMaskUniversalLink,
} from '../util/deeplinks';
import {
  DeepLinkAnalyticsContext,
  SignatureStatus,
  InterstitialState,
  BranchParams,
  DeepLinkRoute,
} from '../types/deepLinkAnalytics.types';
import { isSupportedAction } from '../types/deepLink.types';
import { resolveSocialDeeplinkTarget } from '../util/deeplinks/socialDeeplinkPath';
import { selectDeepLinkModalDisabled } from '../../../selectors/settings';
import ReduxService from '../../redux';
import { analytics } from '../../../util/analytics/analytics';
import branch from 'react-native-branch';
import Logger from '../../../util/Logger';
import type { DeeplinkParseMode } from '../utils/parseDeeplink';
import type { DeeplinkIntent } from '../types/DeeplinkIntent';
import { handleMoney } from './legacy/handleMoney';
import {
  createMoneyDepositDeeplinkIntent,
  handleMoneyDeposit,
} from './intent/handleMoneyDeposit';

const SUPPORTED_ACTIONS = {
  DAPP: ACTIONS.DAPP,
  BUY: ACTIONS.BUY,
  BUY_CRYPTO: ACTIONS.BUY_CRYPTO,
  SELL: ACTIONS.SELL,
  SELL_CRYPTO: ACTIONS.SELL_CRYPTO,
  HOME: ACTIONS.HOME,
  ASSET: ACTIONS.ASSET,
  SWAP: ACTIONS.SWAP,
  BATCH_SELL: ACTIONS.BATCH_SELL,
  SEND: ACTIONS.SEND,
  CREATE_ACCOUNT: ACTIONS.CREATE_ACCOUNT,
  PERPS: ACTIONS.PERPS,
  PERPS_MARKETS: ACTIONS.PERPS_MARKETS,
  PERPS_ASSET: ACTIONS.PERPS_ASSET,
  PERPS_OUTREACH: ACTIONS.PERPS_OUTREACH,
  REWARDS: ACTIONS.REWARDS,
  PREDICT: ACTIONS.PREDICT,
  WC: ACTIONS.WC,
  ONBOARDING: ACTIONS.ONBOARDING,
  CARD_ONBOARDING: ACTIONS.CARD_ONBOARDING,
  CARD_HOME: ACTIONS.CARD_HOME,
  CARD_KYC_NOTIFICATION: ACTIONS.CARD_KYC_NOTIFICATION,
  TRENDING: ACTIONS.TRENDING,
  WHATS_HAPPENING: ACTIONS.WHATS_HAPPENING,
  TOP_TRADERS: ACTIONS.TOP_TRADERS,
  SOCIAL: ACTIONS.SOCIAL,
  SOCIAL_TRADER: ACTIONS.SOCIAL_TRADER,
  SOCIAL_TRADER_POSITION: ACTIONS.SOCIAL_TRADER_POSITION,
  SHIELD: ACTIONS.SHIELD,
  EARN_MUSD: ACTIONS.EARN_MUSD,
  NFT: ACTIONS.NFT,
  AGENTIC_CLI: ACTIONS.AGENTIC_CLI,
  ON_RAMP: ACTIONS.ON_RAMP,
  PRIVACY: ACTIONS.PRIVACY,
  NOTIFICATIONS_SETTINGS: ACTIONS.NOTIFICATIONS_SETTINGS,
  MONEY_ACCOUNT_DEPOSIT: ACTIONS.MONEY_ACCOUNT_DEPOSIT,
  KYC: ACTIONS.KYC,
  // MetaMask SDK specific actions
  ANDROID_SDK: ACTIONS.ANDROID_SDK,
  CONNECT: ACTIONS.CONNECT,
  MMSDK: ACTIONS.MMSDK,
  MONEY: ACTIONS.MONEY,
} as const;

type SUPPORTED_ACTIONS =
  (typeof SUPPORTED_ACTIONS)[keyof typeof SUPPORTED_ACTIONS];

/**
 * Actions that should not show the deep link INTERSTITIAL modal
 */
const WHITELISTED_ACTIONS: SUPPORTED_ACTIONS[] = [
  SUPPORTED_ACTIONS.HOME,
  SUPPORTED_ACTIONS.DAPP,
  SUPPORTED_ACTIONS.SWAP,
  SUPPORTED_ACTIONS.BATCH_SELL,
  SUPPORTED_ACTIONS.WC,
  SUPPORTED_ACTIONS.CARD_ONBOARDING,
  SUPPORTED_ACTIONS.CARD_HOME,
  SUPPORTED_ACTIONS.CARD_KYC_NOTIFICATION,
  SUPPORTED_ACTIONS.PERPS,
  SUPPORTED_ACTIONS.PERPS_MARKETS,
  SUPPORTED_ACTIONS.PERPS_ASSET,
  SUPPORTED_ACTIONS.PERPS_OUTREACH,
  SUPPORTED_ACTIONS.REWARDS,
  SUPPORTED_ACTIONS.PREDICT,
  SUPPORTED_ACTIONS.BUY,
  SUPPORTED_ACTIONS.BUY_CRYPTO,
  SUPPORTED_ACTIONS.SELL,
  SUPPORTED_ACTIONS.SELL_CRYPTO,
  SUPPORTED_ACTIONS.TRENDING,
  SUPPORTED_ACTIONS.WHATS_HAPPENING,
  SUPPORTED_ACTIONS.TOP_TRADERS,
  SUPPORTED_ACTIONS.SOCIAL,
  SUPPORTED_ACTIONS.SOCIAL_TRADER,
  SUPPORTED_ACTIONS.SOCIAL_TRADER_POSITION,
  SUPPORTED_ACTIONS.SHIELD,
  SUPPORTED_ACTIONS.EARN_MUSD,
  SUPPORTED_ACTIONS.AGENTIC_CLI,
  SUPPORTED_ACTIONS.ON_RAMP,
  SUPPORTED_ACTIONS.MONEY,
  SUPPORTED_ACTIONS.MONEY_ACCOUNT_DEPOSIT,
  SUPPORTED_ACTIONS.KYC,
  SUPPORTED_ACTIONS.ASSET,
  SUPPORTED_ACTIONS.NOTIFICATIONS_SETTINGS,
];

const interstitialWhitelistUrls = [] as const;

// Deeplinks from these sources are sent by MetaMask and won't show the interstitial modal
const trustedInAppSources = [
  AppConstants.DEEPLINKS.ORIGIN_CAROUSEL,
  AppConstants.DEEPLINKS.ORIGIN_NOTIFICATION,
  AppConstants.DEEPLINKS.ORIGIN_PUSH_NOTIFICATION,
  AppConstants.DEEPLINKS.ORIGIN_BRAZE,
  AppConstants.DEEPLINKS.ORIGIN_PERPS_OUTREACH,
] as string[];

/**
 * Helper function to track deep link analytics asynchronously without blocking
 * @param analyticsContext - The deep link analytics context
 */
const trackDeepLinkAnalytics = (
  analyticsContext: DeepLinkAnalyticsContext,
): void => {
  createDeepLinkUsedEventBuilder(analyticsContext)
    .then((eventBuilder) => {
      const event = eventBuilder.build();
      analytics.trackEvent(event);
      DevLogger.log(
        'DeepLinkAnalytics: Tracked consolidated deep link event:',
        event,
      );
    })
    .catch((error) => {
      DevLogger.log('DeepLinkAnalytics: Failed to track analytics:', error);
    });
};

interface UniversalLinkActionHandlerContext {
  actionBasedRampPath: string;
  baseUrlAction: string;
  browserCallBack?: (url: string) => void;
  urlObj: ReturnType<typeof extractURLParams>['urlObj'];
  source: string;
}

interface UniversalLinkActionHandler {
  execute: (context: UniversalLinkActionHandlerContext) => void | Promise<void>;
  resolve?: (
    context: UniversalLinkActionHandlerContext,
  ) => DeeplinkIntent | Promise<DeeplinkIntent> | null;
}

// perps-asset URLs carry just '?symbol=X' (and optionally '&mode=pro'), so
// inject screen=asset to reuse the unified perps handler/intent builder. Any
// other query params (e.g. `mode=pro` to open the market in Pro mode, which
// defaults to BTC when `symbol` is omitted) are forwarded through as-is.
const getPerpsAssetPath = (actionBasedRampPath: string): string =>
  `perps?screen=asset${actionBasedRampPath.replace('?', '&')}`;

const UNIVERSAL_LINK_ACTION_HANDLERS: Partial<
  Record<SUPPORTED_ACTIONS, UniversalLinkActionHandler>
> = {
  // Actions listed here can opt into startup intent resolution while still
  // sharing the signature, interstitial, and analytics flow above.
  [SUPPORTED_ACTIONS.DAPP]: {
    execute: ({ baseUrlAction, browserCallBack, urlObj }) => {
      const deeplinkUrl = getDappUrlFromUniversalLink({
        baseUrlAction,
        urlObj,
      });
      if (!deeplinkUrl) {
        return;
      }
      handleBrowserUrl({
        url: deeplinkUrl,
        callback: browserCallBack,
      });
    },
    resolve: ({ baseUrlAction, urlObj }) => {
      const deeplinkUrl = getDappUrlFromUniversalLink({
        baseUrlAction,
        urlObj,
      });
      return deeplinkUrl
        ? createDappDeeplinkIntent({ url: deeplinkUrl })
        : null;
    },
  },
  [SUPPORTED_ACTIONS.REWARDS]: {
    execute: ({ actionBasedRampPath }) =>
      handleRewardsUrl({
        rewardsPath: actionBasedRampPath,
      }),
    resolve: ({ actionBasedRampPath }) =>
      createRewardsDeeplinkIntent({
        rewardsPath: actionBasedRampPath,
      }),
  },
  [SUPPORTED_ACTIONS.PERPS]: {
    execute: ({ actionBasedRampPath }) =>
      handlePerpsUrl({ perpsPath: actionBasedRampPath }),
    resolve: ({ actionBasedRampPath }) =>
      createPerpsDeeplinkIntent({ perpsPath: actionBasedRampPath }),
  },
  [SUPPORTED_ACTIONS.PERPS_MARKETS]: {
    execute: ({ actionBasedRampPath }) =>
      handlePerpsUrl({ perpsPath: actionBasedRampPath }),
    resolve: ({ actionBasedRampPath }) =>
      createPerpsDeeplinkIntent({ perpsPath: actionBasedRampPath }),
  },
  [SUPPORTED_ACTIONS.PERPS_ASSET]: {
    // perps-asset URLs need screen=asset injected since actionBasedRampPath is
    // just '?symbol=X'
    execute: ({ actionBasedRampPath }) =>
      handlePerpsUrl({ perpsPath: getPerpsAssetPath(actionBasedRampPath) }),
    resolve: ({ actionBasedRampPath }) =>
      createPerpsDeeplinkIntent({
        perpsPath: getPerpsAssetPath(actionBasedRampPath),
      }),
  },
  [SUPPORTED_ACTIONS.PERPS_OUTREACH]: {
    execute: () => handlePerpsOutreachUrl(),
    resolve: () => createPerpsOutreachDeeplinkIntent(),
  },
  [SUPPORTED_ACTIONS.SWAP]: {
    execute: ({ actionBasedRampPath }) =>
      handleSwapUrl({ swapPath: actionBasedRampPath }),
    resolve: ({ actionBasedRampPath }) =>
      createSwapDeeplinkIntent({ swapPath: actionBasedRampPath }),
  },
  [SUPPORTED_ACTIONS.PREDICT]: {
    execute: ({ actionBasedRampPath, source }) =>
      handlePredictUrl({ predictPath: actionBasedRampPath, origin: source }),
    resolve: ({ actionBasedRampPath, source }) =>
      createPredictDeeplinkIntent({
        predictPath: actionBasedRampPath,
        origin: source,
      }),
  },
  [SUPPORTED_ACTIONS.TRENDING]: {
    execute: ({ actionBasedRampPath }) =>
      handleTrendingUrl({ actionPath: actionBasedRampPath }),
    resolve: ({ actionBasedRampPath }) =>
      createTrendingDeeplinkIntent({ actionPath: actionBasedRampPath }),
  },
  [SUPPORTED_ACTIONS.NOTIFICATIONS_SETTINGS]: {
    execute: ({ actionBasedRampPath }) =>
      handleNotificationsSettingsUrl({
        notificationsSettingsPath: actionBasedRampPath,
      }),
    resolve: ({ actionBasedRampPath }) =>
      createNotificationsSettingsDeeplinkIntent({
        notificationsSettingsPath: actionBasedRampPath,
      }),
  },
  [SUPPORTED_ACTIONS.MONEY_ACCOUNT_DEPOSIT]: {
    execute: ({ actionBasedRampPath }) =>
      handleMoneyDeposit({ moneyDepositPath: actionBasedRampPath }),
    resolve: ({ actionBasedRampPath }) =>
      createMoneyDepositDeeplinkIntent({
        moneyDepositPath: actionBasedRampPath,
      }),
  },
};

/**
 * Actions whose universal-link handler can resolve to a deeplink intent
 * without navigating. The resolve-mode contract suite uses this list to guard
 * URI fixture coverage.
 */
export const RESOLVE_CAPABLE_ACTIONS: readonly string[] = Object.entries(
  UNIVERSAL_LINK_ACTION_HANDLERS,
)
  .filter(([, handler]) => typeof handler?.resolve === 'function')
  .map(([action]) => action);

const resolveUniversalLinkRoute = (
  action: string,
  pathname: string,
): DeepLinkRoute => {
  if (action === ACTIONS.SOCIAL) {
    switch (resolveSocialDeeplinkTarget(pathname)) {
      case 'position':
        return DeepLinkRoute.SOCIAL_TRADER_POSITION;
      case 'trader':
        return DeepLinkRoute.SOCIAL_TRADER;
      case 'post-page':
        return DeepLinkRoute.SOCIAL_POST_PAGE;
      default:
        return DeepLinkRoute.TOP_TRADERS;
    }
  }

  return isSupportedAction(action)
    ? mapSupportedActionToRoute(action)
    : DeepLinkRoute.INVALID;
};

async function handleUniversalLink({
  instance,
  handled,
  urlObj,
  browserCallBack,
  url,
  source,
  isColdStart,
  mode = 'execute',
}: {
  instance: DeeplinkManager;
  handled: () => void;
  urlObj: ReturnType<typeof extractURLParams>['urlObj'];
  browserCallBack?: (url: string) => void;
  url: string;
  source: string;
  isColdStart?: boolean;
  mode?: DeeplinkParseMode;
}): Promise<boolean | DeeplinkIntent | null | void> {
  const validatedUrl = new URL(url);

  if (
    !validatedUrl.hostname ||
    validatedUrl.hostname.includes('?') ||
    validatedUrl.hostname.includes('&')
  ) {
    throw new Error('Invalid hostname');
  }

  const action:
    | SUPPORTED_ACTIONS
    | ACTIONS.OAUTH_REDIRECT
    | ACTIONS.X_OAUTH_REDIRECT = validatedUrl.pathname.split('/')[1] as
    | SUPPORTED_ACTIONS
    | ACTIONS.OAUTH_REDIRECT
    | ACTIONS.X_OAUTH_REDIRECT;

  // Skip handling deeplinks that do not have a pathname or query
  // Skip handling oauth-login universal links (it is handled by the OAuthService)
  // Skip handling the X OAuth relay link (it is handled by XAuthService while
  // its connect flow is in flight).
  // Ex. It's common for third party apps to open MetaMask using only the scheme (metamask://)
  if (
    (!validatedUrl.pathname.replace('/', '') && !validatedUrl.search) ||
    action === ACTIONS.OAUTH_REDIRECT ||
    action === ACTIONS.X_OAUTH_REDIRECT
  ) {
    handled();
    return;
  }

  let isPrivateLink = false;
  let isInvalidLink = false;

  const isSupportedDomain = isMetaMaskUniversalLink(urlObj.href);
  const isActionSupported = Object.values(SUPPORTED_ACTIONS).includes(action);
  const universalLinkActionHandler = isActionSupported
    ? UNIVERSAL_LINK_ACTION_HANDLERS[action]
    : undefined;

  if (
    mode === 'resolve' &&
    (!isSupportedDomain ||
      !isActionSupported ||
      !universalLinkActionHandler?.resolve)
  ) {
    handled();
    return null;
  }

  // Intercept SDK actions and handle them in handleMetaMaskDeeplink
  if (isMetaMaskSDKDeeplinkAction(action)) {
    const mappedUrl = url.replace(
      `${PROTOCOLS.HTTPS}://${validatedUrl.hostname}/`,
      `${PROTOCOLS.METAMASK}://`,
    );
    const { urlObj: mappedUrlObj, params } = extractURLParams(mappedUrl);
    const wcURL = params?.uri || mappedUrlObj.href;

    // Fire DEEP_LINK_USED for SDK deeplinks (they previously bypassed all analytics)
    const sdkRoute = isSupportedAction(action)
      ? mapSupportedActionToRoute(action)
      : DeepLinkRoute.INVALID;

    trackDeepLinkAnalytics({
      url,
      route: sdkRoute,
      urlParams: params || {},
      branchParams: {},
      signatureStatus: SignatureStatus.MISSING,
      interstitialShown: false,
      interstitialDisabled: false,
      interstitialAction: InterstitialState.NOT_SHOWN,
    });

    // `handleMetaMaskDeeplink` is async. We deliberately don't await it here;
    // the call is fire-and-forget from the deeplink pipeline's perspective,
    // but we must still surface rejections (including the synchronous
    // `INTERNAL_ORIGINS` security throw) so they don't become silent
    // unhandled promise rejections.
    handleMetaMaskDeeplink({
      handled,
      wcURL,
      origin: source,
      params,
      url: mappedUrl,
    }).catch((err) => {
      Logger.error(
        err as Error,
        'DeepLinkManager: handleMetaMaskDeeplink failed',
      );
    });
    return;
  }

  if (!isSupportedDomain) {
    isInvalidLink = true;
  }
  if (hasSignature(validatedUrl) && isSupportedDomain) {
    try {
      const processedTraceContext = getDeeplinkProcessedTraceContext();
      const signatureResult = processedTraceContext
        ? await trace(
            {
              name: TraceName.DeeplinkSignatureVerify,
              op: TraceOperation.DeeplinkPerformance,
              parentContext: processedTraceContext,
            },
            () => verifyDeeplinkSignature(validatedUrl),
          )
        : await verifyDeeplinkSignature(validatedUrl);
      switch (signatureResult) {
        case VALID:
          DevLogger.log(
            'DeepLinkManager:parse Verified signature for deeplink',
            url,
          );
          isPrivateLink = true;
          break;
        case INVALID:
        case MISSING:
          DevLogger.log(
            'DeepLinkManager:parse Invalid/Missing signature, ignoring deeplink',
            url,
          );
          isPrivateLink = false;
          break;
        default:
          isPrivateLink = false;
          break;
      }
    } catch (error) {
      isPrivateLink = false;
    }
  }

  const linkType = () => {
    // Invalid domain
    if (isInvalidLink) {
      return DeepLinkModalLinkType.INVALID;
    }

    // Unsupported action with valid signature
    if (!isActionSupported && isPrivateLink) {
      return DeepLinkModalLinkType.UNSUPPORTED;
    }

    // Unsupported action without valid signature
    if (!isActionSupported) {
      return DeepLinkModalLinkType.INVALID;
    }

    // Supported action with valid signature
    if (isPrivateLink) {
      return DeepLinkModalLinkType.PRIVATE;
    }

    // Supported action without signature
    return DeepLinkModalLinkType.PUBLIC;
  };

  // Extract URL params once (will be used for analytics)
  const { params } = extractURLParams(url);

  /**
   * Fire-and-forget Branch.io params fetch. Resolves to the params if Branch
   * returns valid data within 500 ms, or `undefined` otherwise (timeout /
   * error / empty response). Passed as a promise into the analytics context
   * so the interstitial / handler flow is not blocked on Branch; only
   * `trackDeepLinkAnalytics` (itself fire-and-forget) awaits the result.
   * Timeout and error paths are logged so we retain observability on Branch
   * being slow or broken.
   */
  const branchParamsPromise: Promise<BranchParams | undefined> = Promise.race([
    // Promise.resolve tolerates mocks that return a non-Promise synchronously.
    Promise.resolve(branch.getLatestReferringParams()).then((rawParams) =>
      rawParams &&
      typeof rawParams === 'object' &&
      Object.keys(rawParams).length > 0
        ? (rawParams as BranchParams)
        : undefined,
    ),
    new Promise<never>((_, reject) =>
      setTimeout(
        () => reject(new Error('Branch.io params fetch timeout')),
        500,
      ),
    ),
  ]).catch((error) => {
    Logger.error(
      error as Error,
      'DeepLinkManager: Error getting Branch.io params',
    );
    return undefined;
  });

  // Build analytics context - determine signature status
  // Check if signature parameter exists and has a value
  const sigParam = validatedUrl.searchParams.get('sig');
  const hasValidSignature = sigParam && sigParam.trim() !== '';
  let signatureStatus: SignatureStatus;
  if (isPrivateLink && hasValidSignature) {
    signatureStatus = SignatureStatus.VALID;
  } else if (hasValidSignature) {
    signatureStatus = SignatureStatus.INVALID;
  } else {
    signatureStatus = SignatureStatus.MISSING;
  }

  // Type guard to ensure action is a SupportedAction before mapping
  const route = resolveUniversalLinkRoute(action, validatedUrl.pathname);

  // Get interstitial disabled state safely
  let interstitialDisabled = false;
  try {
    interstitialDisabled = selectDeepLinkModalDisabled(
      ReduxService.store.getState(),
    );
  } catch (error) {
    // Fallback if Redux store is not available (e.g., in tests)
    DevLogger.log(
      'DeepLinkManager: Error getting interstitial disabled state:',
      error,
    );
  }

  // Track analytics for whitelisted actions (they skip the modal)
  if (WHITELISTED_ACTIONS.includes(action)) {
    const analyticsContext: DeepLinkAnalyticsContext = {
      url,
      route,
      urlParams: params || {},
      branchParamsPromise,
      signatureStatus,
      interstitialShown: false,
      interstitialDisabled,
      interstitialAction: InterstitialState.ACCEPTED,
    };

    // Track analytics asynchronously without blocking
    trackDeepLinkAnalytics(analyticsContext);
  }

  const shouldProceed =
    WHITELISTED_ACTIONS.includes(action) ||
    (await new Promise<boolean>((resolve) => {
      // async because app may wait for user to dismiss modal
      const [, actionName] = validatedUrl.pathname.split('/');
      const sanitizedAction = actionName?.replace(/-/g, ' ');
      const pageTitle: string =
        capitalize(sanitizedAction?.toLowerCase()) || '';

      const validatedUrlString = validatedUrl.toString();
      const isWhitelistedUrl = interstitialWhitelistUrls.some((u) =>
        validatedUrlString.startsWith(u),
      );
      const linkInstanceType = linkType();
      const isTrustedInAppSource =
        trustedInAppSources.includes(source) &&
        (linkInstanceType === DeepLinkModalLinkType.PRIVATE ||
          linkInstanceType === DeepLinkModalLinkType.PUBLIC);

      // Build analytics context - interstitialShown starts as false, set to true when modal is actually shown
      // interstitialAction will be set when user takes action
      const analyticsContext: DeepLinkAnalyticsContext = {
        url,
        route,
        urlParams: params || {},
        branchParamsPromise,
        signatureStatus,
        interstitialShown: false, // Initially false, will be set to true when modal is shown
        interstitialDisabled,
        // interstitialAction is undefined initially, set when user takes action
      };

      // Track analytics for skipped cases (whitelisted URLs or trusted in-app sources)
      if (isWhitelistedUrl || isTrustedInAppSource) {
        analyticsContext.interstitialAction = InterstitialState.ACCEPTED;
        // Track analytics asynchronously without blocking
        trackDeepLinkAnalytics(analyticsContext);
        resolve(true);
        return;
      }

      // Show modal and track analytics based on user action
      // For invalid/unsupported links, pass onBack and onContinue callbacks
      if (
        linkInstanceType === DeepLinkModalLinkType.INVALID ||
        linkInstanceType === DeepLinkModalLinkType.UNSUPPORTED
      ) {
        const modalParams: DeepLinkModalParams = {
          linkType: linkInstanceType,
          onContinue: () => {
            // Modal was shown and user accepted (invalid/unsupported links always show modal)
            analyticsContext.interstitialShown = true;
            analyticsContext.interstitialAction = InterstitialState.ACCEPTED;
            // Track analytics before early return
            trackDeepLinkAnalytics(analyticsContext);
            resolve(false); // Still resolve false since we're not proceeding with the link
          },
          onBack: () => {
            // Modal was shown and user rejected
            analyticsContext.interstitialShown = true;
            analyticsContext.interstitialAction = InterstitialState.REJECTED;
            // Track analytics before early return
            trackDeepLinkAnalytics(analyticsContext);
            resolve(false);
          },
        } as DeepLinkModalParams;

        // Modal is always shown for invalid/unsupported links; pause the Processed span
        // so modal dwell time is excluded from app-work measurement (same as public/private).
        markDeeplinkInterstitialShown();
        // Pass modal params for display
        handleDeepLinkModalDisplay(modalParams);
        return;
      }

      // PUBLIC links always show the modal; PRIVATE links show it unless the
      // interstitial is disabled. When it will be shown, stop the Deeplink
      // Processed span here — time on the modal is not app work.
      if (
        linkInstanceType === DeepLinkModalLinkType.PUBLIC ||
        !interstitialDisabled
      ) {
        markDeeplinkInterstitialShown();
      }

      // For public/private links, pass pageTitle and onContinue.
      const modalParams: DeepLinkModalParams = {
        linkType: linkInstanceType,
        pageTitle,
        onContinue: () => {
          markDeeplinkInterstitialContinued();
          // Determine if modal was actually shown or auto-accepted due to disabled setting
          // PUBLIC links always show modal (security requirement), so if we reach onContinue,
          // the modal was shown regardless of interstitialDisabled setting
          // PRIVATE links can be auto-accepted (skipped) if interstitialDisabled is true
          if (linkInstanceType === DeepLinkModalLinkType.PUBLIC) {
            // PUBLIC links always show modal - modal was shown and user accepted
            analyticsContext.interstitialShown = true;
            analyticsContext.interstitialAction = InterstitialState.ACCEPTED;
          } else if (
            linkInstanceType === DeepLinkModalLinkType.PRIVATE &&
            interstitialDisabled
          ) {
            // PRIVATE link with disabled setting - modal was skipped (auto-accepted)
            analyticsContext.interstitialShown = false;
            analyticsContext.interstitialAction = InterstitialState.ACCEPTED;
          } else {
            // PRIVATE link without disabled setting - modal was shown and user accepted
            analyticsContext.interstitialShown = true;
            analyticsContext.interstitialAction = InterstitialState.ACCEPTED;
          }
          // Track analytics asynchronously without blocking
          trackDeepLinkAnalytics(analyticsContext);
          resolve(true);
        },
        onBack: () => {
          // Modal was shown and user rejected (onBack only called when modal is shown)
          analyticsContext.interstitialShown = true;
          analyticsContext.interstitialAction = InterstitialState.REJECTED;
          // Track analytics before early return
          trackDeepLinkAnalytics(analyticsContext);
          resolve(false);
        },
      } as DeepLinkModalParams;

      // Pass modal params for display
      handleDeepLinkModalDisplay(modalParams);
    }));

  // Universal links
  handled();

  if (!shouldProceed) {
    return false;
  }

  capturePendingMoneyReferralCode(validatedUrl);

  const BASE_URL_ACTION = `${PROTOCOLS.HTTPS}://${urlObj.hostname}/${action}`;
  const actionBasedRampPath = urlObj.href.replace(BASE_URL_ACTION, '');
  const universalLinkActionHandlerContext: UniversalLinkActionHandlerContext = {
    actionBasedRampPath,
    baseUrlAction: BASE_URL_ACTION,
    browserCallBack,
    urlObj,
    source,
  };

  if (mode === 'resolve') {
    return (
      universalLinkActionHandler?.resolve?.(
        universalLinkActionHandlerContext,
      ) ?? null
    );
  }

  if (universalLinkActionHandler) {
    await universalLinkActionHandler.execute(universalLinkActionHandlerContext);
    return;
  }

  switch (action) {
    case SUPPORTED_ACTIONS.BUY_CRYPTO:
    case SUPPORTED_ACTIONS.BUY:
    case SUPPORTED_ACTIONS.SELL_CRYPTO:
    case SUPPORTED_ACTIONS.SELL: {
      const rampType =
        action === SUPPORTED_ACTIONS.BUY_CRYPTO ||
        action === SUPPORTED_ACTIONS.BUY
          ? RampType.BUY
          : RampType.SELL;
      handleRampUrl({
        rampPath: actionBasedRampPath,
        rampType,
      });
      break;
    }
    case SUPPORTED_ACTIONS.ON_RAMP: {
      handleRampReturnUrl({ rampReturnPath: actionBasedRampPath });
      break;
    }
    case SUPPORTED_ACTIONS.HOME:
      navigateToHomeUrl({ homePath: actionBasedRampPath });
      return;
    case SUPPORTED_ACTIONS.ASSET: {
      handleAssetUrl({
        assetPath: actionBasedRampPath,
      });
      break;
    }
    case SUPPORTED_ACTIONS.BATCH_SELL: {
      handleBatchSellUrl();
      break;
    }
    case SUPPORTED_ACTIONS.SEND: {
      const deeplinkUrl = urlObj.href
        .replace(`${BASE_URL_ACTION}/`, PREFIXES[ACTIONS.SEND])
        .replace(BASE_URL_ACTION, PREFIXES[ACTIONS.SEND]);
      // loops back to open the link with the right protocol
      instance.parse(deeplinkUrl, { origin: source });
      return;
    }
    case SUPPORTED_ACTIONS.CREATE_ACCOUNT: {
      handleCreateAccountUrl({
        path: actionBasedRampPath,
      });
      return;
    }
    case SUPPORTED_ACTIONS.SHIELD: {
      // shield is only available on extension for now, open shield website from in app browser
      handleBrowserUrl({
        url: SHIELD_WEBSITE_URL,
        callback: browserCallBack,
      });
      return;
    }
    case SUPPORTED_ACTIONS.WC: {
      const { params: wcParams } = extractURLParams(urlObj.href);
      const wcURL = wcParams?.uri;

      if (wcURL) {
        instance.parse(wcURL, { origin: source });
      }
      return;
    }
    case SUPPORTED_ACTIONS.ONBOARDING: {
      handleFastOnboarding({ onboardingPath: actionBasedRampPath });
      break;
    }
    case SUPPORTED_ACTIONS.CARD_ONBOARDING: {
      handleCardOnboarding();
      break;
    }
    case SUPPORTED_ACTIONS.CARD_HOME: {
      handleCardHome();
      break;
    }
    case SUPPORTED_ACTIONS.CARD_KYC_NOTIFICATION: {
      handleCardKycNotification();
      break;
    }
    case SUPPORTED_ACTIONS.WHATS_HAPPENING: {
      const { params: whatsHappeningParams } = extractURLParams(urlObj.href);
      handleWhatsHappeningUrl({ id: whatsHappeningParams?.id });
      break;
    }
    case SUPPORTED_ACTIONS.TOP_TRADERS: {
      handleSocialLeaderboardUrl({
        actionPath: actionBasedRampPath,
      });
      break;
    }
    case SUPPORTED_ACTIONS.SOCIAL: {
      handleSocialUrl({
        actionPath: actionBasedRampPath,
        isColdStart,
      });
      break;
    }
    case SUPPORTED_ACTIONS.SOCIAL_TRADER: {
      handleSocialTraderUrl({
        actionPath: actionBasedRampPath,
      });
      break;
    }
    case SUPPORTED_ACTIONS.SOCIAL_TRADER_POSITION: {
      handleSocialTraderPositionUrl({
        actionPath: actionBasedRampPath,
      });
      break;
    }
    case SUPPORTED_ACTIONS.EARN_MUSD: {
      handleEarnMusd();
      break;
    }
    case SUPPORTED_ACTIONS.NFT: {
      handleNftUrl();
      break;
    }
    case SUPPORTED_ACTIONS.AGENTIC_CLI: {
      handleAgenticCliApproval({ actionPath: actionBasedRampPath });
      break;
    }
    case SUPPORTED_ACTIONS.MONEY: {
      handleMoney({ moneyPath: actionBasedRampPath });
      break;
    }
    case SUPPORTED_ACTIONS.KYC: {
      // The session id is not read yet. The Money account screen resumes the
      // latest Iron KYC session.
      handleMoney({ moneyPath: '?screen=account' });
      break;
    }
    case SUPPORTED_ACTIONS.PRIVACY: {
      handlePrivacyUrl({ privacyPath: actionBasedRampPath });
      break;
    }
  }
}

export default handleUniversalLink;
