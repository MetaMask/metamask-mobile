/**
 * Utility functions for consolidated deep link analytics
 * Implements app installation detection and property extraction
 */

import branch from 'react-native-branch';
import Logger from '../../../../util/Logger';
import {
  InterstitialState,
  SignatureStatus,
  DeepLinkRoute,
  DeepLinkAnalyticsContext,
  BranchParams,
} from '../../types/deepLinkAnalytics.types';
import { AnalyticsEventBuilder } from '../../../../util/analytics/AnalyticsEventBuilder';
import { MetaMetricsEvents } from '../../../Analytics/MetaMetrics.events';
import { SupportedAction } from '../../types/deepLink.types';
import { ACTIONS } from '../../../../constants/deeplinks';
import { resolveSocialDeeplinkTarget } from './socialDeeplinkPath';
import { parseMoneyReferralCode } from '../../../../components/UI/Rewards/utils/moneyReferralCode';

/**
 * Type for URL parameters that can contain string or boolean values
 */
type UrlParamValues = Record<string, string | boolean>;

/**
 * Determine app installation status from Branch.io parameters
 * This is the core logic we validated in testing
 * @param params - Branch.io parameters object
 * @returns boolean - true if app was already installed, false for deferred deep link
 */
export const determineAppInstallationStatus = (params: unknown): boolean => {
  try {
    if (!params) {
      return true; // Default to app installed if no params
    }

    // Type-safe access to Branch.io parameters
    const branchParams = params as Record<string, unknown>;
    const isFirstSession = branchParams['+is_first_session'] as
      | boolean
      | undefined;
    const clickedBranchLink = branchParams['+clicked_branch_link'] as
      | boolean
      | undefined;

    // Logic based on Branch.io documentation:
    // - +is_first_session: true = install, false = open
    // - +clicked_branch_link: true = came from Branch link

    if (clickedBranchLink === true) {
      // User came from a Branch link
      if (isFirstSession === true) {
        // First session = app was installed via Branch.io (deferred deep link)
        return false; // was_app_installed = false
      }
      // Not first session = app was already installed
      return true; // was_app_installed = true
    }
    // User did not come from a Branch link (direct app launch)
    return true; // was_app_installed = true
  } catch (error) {
    Logger.error(
      error as Error,
      'DeepLinkAnalytics: Error determining app installation status',
    );
    return true; // Safe default: assume app was installed
  }
};

/**
 * Detect if the app was installed based on Branch.io parameters
 * @param branchParams - Optional Branch.io parameters to reuse (avoids duplicate API calls)
 * @returns Promise<boolean> - true if app was already installed, false for deferred deep link
 */
export const detectAppInstallation = async (
  branchParams?: BranchParams,
): Promise<boolean> => {
  // Use provided params if available, otherwise fetch
  if (branchParams) {
    return determineAppInstallationStatus(branchParams);
  }

  try {
    const latestParams = await branch.getLatestReferringParams();
    return determineAppInstallationStatus(latestParams);
  } catch (error) {
    Logger.error(
      error as Error,
      'DeepLinkAnalytics: Error accessing Branch.io parameters',
    );
    // Default to app installed if we can't access Branch.io parameters
    return true;
  }
};

/**
 * Helper function to safely extract string values from URL parameters
 * @param urlParams - URL parameters object
 * @param key - The key to extract
 * @returns string | undefined - The extracted value or undefined
 */
const getStringValue = (
  urlParams: UrlParamValues,
  key: string,
): string | undefined => {
  const value = urlParams[key];
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
};

/**
 * Helper function to conditionally add properties to sensitive props object
 * @param sensitiveProps - The object to add properties to
 * @param key - The property key
 * @param value - The property value (only added if truthy)
 */
const addPropertyIfExists = (
  sensitiveProps: Record<string, string>,
  key: string,
  value: string | undefined,
): void => {
  if (value) {
    sensitiveProps[key] = value;
  }
};

/**
 * Extract properties for common fields (from, to, amount, asset)
 * @param urlParams - URL parameters
 * @param sensitiveProps - Object to add properties to
 */
const extractCommonProperties = (
  urlParams: UrlParamValues,
  sensitiveProps: Record<string, string>,
): void => {
  addPropertyIfExists(
    sensitiveProps,
    'from',
    getStringValue(urlParams, 'from'),
  );
  addPropertyIfExists(sensitiveProps, 'to', getStringValue(urlParams, 'to'));
  addPropertyIfExists(
    sensitiveProps,
    'amount',
    getStringValue(urlParams, 'amount'),
  );
  addPropertyIfExists(
    sensitiveProps,
    'asset',
    getStringValue(urlParams, 'asset'),
  );
};

/**
 * Extract properties specific to SWAP route
 * @param urlParams - URL parameters
 * @param sensitiveProps - Object to add properties to
 */
const extractSwapProperties = (
  urlParams: UrlParamValues,
  sensitiveProps: Record<string, string>,
): void => {
  extractCommonProperties(urlParams, sensitiveProps);
  addPropertyIfExists(
    sensitiveProps,
    'slippage',
    getStringValue(urlParams, 'slippage'),
  );
};

/**
 * Extract properties specific to PERPS route
 * @param urlParams - URL parameters
 * @param sensitiveProps - Object to add properties to
 */
const extractPerpsProperties = (
  urlParams: UrlParamValues,
  sensitiveProps: Record<string, string>,
): void => {
  extractCommonProperties(urlParams, sensitiveProps);
  addPropertyIfExists(
    sensitiveProps,
    'symbol',
    getStringValue(urlParams, 'symbol'),
  );
  addPropertyIfExists(
    sensitiveProps,
    'screen',
    getStringValue(urlParams, 'screen'),
  );
  addPropertyIfExists(sensitiveProps, 'tab', getStringValue(urlParams, 'tab'));
};

/**
 * Extract properties specific to TRANSACTION route
 * @param urlParams - URL parameters
 * @param sensitiveProps - Object to add properties to
 */
const extractTransactionProperties = (
  urlParams: UrlParamValues,
  sensitiveProps: Record<string, string>,
): void => {
  extractCommonProperties(urlParams, sensitiveProps);
  addPropertyIfExists(sensitiveProps, 'gas', getStringValue(urlParams, 'gas'));
  addPropertyIfExists(
    sensitiveProps,
    'gasPrice',
    getStringValue(urlParams, 'gasPrice'),
  );
};

/**
 * Extract properties specific to BUY route
 * @param urlParams - URL parameters
 * @param sensitiveProps - Object to add properties to
 */
const extractBuyProperties = (
  urlParams: UrlParamValues,
  sensitiveProps: Record<string, string>,
): void => {
  extractCommonProperties(urlParams, sensitiveProps);
  addPropertyIfExists(
    sensitiveProps,
    'crypto_currency',
    getStringValue(urlParams, 'crypto_currency'),
  );
  addPropertyIfExists(
    sensitiveProps,
    'crypto_amount',
    getStringValue(urlParams, 'crypto_amount'),
  );
};

/**
 * Extract properties specific to SELL route
 * @param urlParams - URL parameters
 * @param sensitiveProps - Object to add properties to
 */
const extractSellProperties = (
  urlParams: UrlParamValues,
  sensitiveProps: Record<string, string>,
): void => {
  extractCommonProperties(urlParams, sensitiveProps);
  addPropertyIfExists(
    sensitiveProps,
    'crypto_currency',
    getStringValue(urlParams, 'crypto_currency'),
  );
  addPropertyIfExists(
    sensitiveProps,
    'crypto_amount',
    getStringValue(urlParams, 'crypto_amount'),
  );
};

/**
 * Extract properties specific to ASSET route
 * @param urlParams - URL parameters
 * @param sensitiveProps - Object to add properties to
 */
const extractAssetProperties = (
  urlParams: UrlParamValues,
  sensitiveProps: Record<string, string>,
): void => {
  const assetValue = getStringValue(urlParams, 'assetId');
  addPropertyIfExists(sensitiveProps, 'asset', assetValue);
};

/**
 * Extract properties for DAPP route
 * DAPP routes may contain sensitive URLs, so we don't extract them
 * @param urlParams - URL parameters
 * @param sensitiveProps - Object to add properties to
 */
const extractDappProperties = (
  _urlParams: UrlParamValues,
  _sensitiveProps: Record<string, string>,
): void => {
  // DAPP URLs may contain sensitive information, so we don't extract them
  // to prevent leaking full URLs in analytics
};

/**
 * Extract properties for WC route
 * WC routes contain sensitive WalletConnect session URIs, so we don't extract them
 * @param urlParams - URL parameters
 * @param sensitiveProps - Object to add properties to
 */
const extractWcProperties = (
  _urlParams: UrlParamValues,
  _sensitiveProps: Record<string, string>,
): void => {
  // WC URIs contain sensitive WalletConnect session information
  // We don't extract them to prevent leaking session URIs in analytics
};

/**
 * Extract properties for REWARDS route
 * @param urlParams - URL parameters
 * @param sensitiveProps - Object to add properties to
 */
const extractRewardsProperties = (
  _urlParams: UrlParamValues,
  _sensitiveProps: Record<string, string>,
): void => {
  // REWARDS route has no sensitive query parameters to extract.
  // Money referral codes use `ref` → `referral_code` on the main event.
};

/**
 * Extract properties for CREATE_ACCOUNT route
 * @param urlParams - URL parameters
 * @param sensitiveProps - Object to add properties to
 */
const extractCreateAccountProperties = (
  _urlParams: UrlParamValues,
  _sensitiveProps: Record<string, string>,
): void => {
  // CREATE_ACCOUNT route doesn't have sensitive parameters to extract
};

/**
 * Extract properties for ONBOARDING route
 * @param urlParams - URL parameters
 * @param sensitiveProps - Object to add properties to
 */
const extractOnboardingProperties = (
  _urlParams: UrlParamValues,
  _sensitiveProps: Record<string, string>,
): void => {
  // ONBOARDING route doesn't have sensitive parameters to extract
};

/**
 * Extract properties for PREDICT route
 * @param urlParams - URL parameters
 * @param sensitiveProps - Object to add properties to
 */
const extractPredictProperties = (
  _urlParams: UrlParamValues,
  _sensitiveProps: Record<string, string>,
): void => {
  // PREDICT route doesn't have sensitive parameters to extract
};

/**
 * Extract properties for TRENDING route
 * @param urlParams - URL parameters
 * @param sensitiveProps - Object to add properties to
 */
const extractTrendingProperties = (
  _urlParams: UrlParamValues,
  _sensitiveProps: Record<string, string>,
): void => {
  // TRENDING route doesn't have sensitive parameters to extract
};

/**
 * Extract properties for WHATS_HAPPENING route
 * @param urlParams - URL parameters
 * @param sensitiveProps - Object to add properties to
 */
const extractWhatsHappeningProperties = (
  _urlParams: UrlParamValues,
  _sensitiveProps: Record<string, string>,
): void => {
  // WHATS_HAPPENING route doesn't have sensitive parameters to extract
};

/**
 * Extract properties for CARD_ONBOARDING route
 * @param urlParams - URL parameters
 * @param sensitiveProps - Object to add properties to
 */
const extractCardOnboardingProperties = (
  _urlParams: UrlParamValues,
  _sensitiveProps: Record<string, string>,
): void => {
  // CARD_ONBOARDING route doesn't have sensitive parameters to extract
};

/**
 * Extract properties for CARD_HOME route
 * @param urlParams - URL parameters
 * @param sensitiveProps - Object to add properties to
 */
const extractCardHomeProperties = (
  _urlParams: UrlParamValues,
  _sensitiveProps: Record<string, string>,
): void => {
  // CARD_HOME route doesn't have sensitive parameters to extract
};

/**
 * Extract properties for SHIELD route
 * @param urlParams - URL parameters
 * @param sensitiveProps - Object to add properties to
 */
const extractShieldProperties = (
  _urlParams: UrlParamValues,
  _sensitiveProps: Record<string, string>,
): void => {
  // SHIELD route doesn't have sensitive parameters to extract
};

/**
 * Extract properties for NFT route
 * @param urlParams - URL parameters
 * @param sensitiveProps - Object to add properties to
 */
const extractNftProperties = (
  _urlParams: UrlParamValues,
  _sensitiveProps: Record<string, string>,
): void => {
  // NFT route doesn't have sensitive parameters to extract
};

const extractMmcMwpProperties = (
  _urlParams: UrlParamValues,
  _sensitiveProps: Record<string, string>,
): void => {
  // MMC MWP deeplinks carry their payload in a compressed `p` param;
  // no route-level sensitive properties to extract here.
};

/**
 * Extract properties for INVALID route
 * No properties to extract, this function is a placeholder
 * to satisfy the type checker
 * @param urlParams - URL parameters
 * @param sensitiveProps - Object to add properties to
 */
const extractInvalidProperties = (
  _urlParams: UrlParamValues,
  _sensitiveProps: Record<string, string>,
): void => {
  // No properties to extract for invalid routes
};

/**
 * Route-specific property extractor functions mapping
 */
const routeExtractors: Record<
  DeepLinkRoute,
  (urlParams: UrlParamValues, sensitiveProps: Record<string, string>) => void
> = {
  [DeepLinkRoute.SWAP]: extractSwapProperties,
  [DeepLinkRoute.BATCH_SELL]: extractInvalidProperties,
  [DeepLinkRoute.PERPS]: extractPerpsProperties,
  [DeepLinkRoute.TRANSACTION]: extractTransactionProperties,
  [DeepLinkRoute.BUY]: extractBuyProperties,
  [DeepLinkRoute.SELL]: extractSellProperties,
  [DeepLinkRoute.HOME]: extractInvalidProperties,
  [DeepLinkRoute.ASSET]: extractAssetProperties,
  [DeepLinkRoute.DAPP]: extractDappProperties,
  [DeepLinkRoute.WC]: extractWcProperties,
  [DeepLinkRoute.REWARDS]: extractRewardsProperties,
  [DeepLinkRoute.CREATE_ACCOUNT]: extractCreateAccountProperties,
  [DeepLinkRoute.ONBOARDING]: extractOnboardingProperties,
  [DeepLinkRoute.PREDICT]: extractPredictProperties,
  [DeepLinkRoute.SHIELD]: extractShieldProperties,
  [DeepLinkRoute.TRENDING]: extractTrendingProperties,
  [DeepLinkRoute.WHATS_HAPPENING]: extractWhatsHappeningProperties,
  [DeepLinkRoute.TOP_TRADERS]: extractInvalidProperties,
  [DeepLinkRoute.SOCIAL_TRADER]: extractInvalidProperties,
  [DeepLinkRoute.SOCIAL_TRADER_POSITION]: extractInvalidProperties,
  [DeepLinkRoute.SOCIAL_POST]: extractInvalidProperties,
  [DeepLinkRoute.SOCIAL_POST_PAGE]: extractInvalidProperties,
  [DeepLinkRoute.SOCIAL_POST_DECISION]: extractInvalidProperties,
  [DeepLinkRoute.CARD_ONBOARDING]: extractCardOnboardingProperties,
  [DeepLinkRoute.CARD_HOME]: extractCardHomeProperties,
  [DeepLinkRoute.NFT]: extractNftProperties,
  [DeepLinkRoute.MMC_MWP]: extractMmcMwpProperties,
  [DeepLinkRoute.AGENTIC_CLI]: extractInvalidProperties,
  [DeepLinkRoute.SDK_CONNECT]: extractInvalidProperties,
  [DeepLinkRoute.SDK_MMSDK]: extractInvalidProperties,
  [DeepLinkRoute.INVALID]: extractInvalidProperties,
  [DeepLinkRoute.MONEY]: extractInvalidProperties,
  [DeepLinkRoute.MONEY_ACCOUNT_DEPOSIT]: extractInvalidProperties,
  [DeepLinkRoute.ORANGE]: extractInvalidProperties,
  [DeepLinkRoute.PRIVACY]: extractInvalidProperties,
  [DeepLinkRoute.NOTIFICATIONS_SETTINGS]: extractInvalidProperties,
};

/**
 * Extract sensitive properties based on route type
 * Only includes relevant parameters for each route
 * @param route - The deep link route type
 * @param urlParams - URL parameters from the deep link
 * @returns Record<string, string> - Route-specific sensitive parameters
 */
export const extractSensitiveProperties = (
  route: DeepLinkRoute,
  urlParams: UrlParamValues,
): Record<string, string> => {
  try {
    const sensitiveProps: Record<string, string> = {};

    // Get the appropriate extractor function for the route
    const extractor =
      routeExtractors[route] || routeExtractors[DeepLinkRoute.INVALID];

    // Extract properties using the route-specific extractor
    extractor(urlParams, sensitiveProps);

    return sensitiveProps;
  } catch (error) {
    Logger.error(
      error as Error,
      'DeepLinkAnalytics: Error extracting sensitive properties',
    );
    return {}; // Return empty object on error
  }
};

/**
 * Determine interstitial state based on context
 * @param context - Deep link analytics context
 * @returns InterstitialState - The determined interstitial state
 */
export const determineInterstitialState = (
  context: DeepLinkAnalyticsContext,
): InterstitialState => {
  const { interstitialShown, interstitialAction } = context;

  // Check user action first - if user took action, report it
  if (interstitialAction === InterstitialState.ACCEPTED) {
    return InterstitialState.ACCEPTED;
  }
  if (interstitialAction === InterstitialState.REJECTED) {
    return InterstitialState.REJECTED;
  }

  // No action taken - check visibility
  if (!interstitialShown) {
    // Check for deferred deep link scenario
    if (
      context.branchParams?.['+clicked_branch_link'] &&
      context.branchParams?.['+is_first_session']
    ) {
      return InterstitialState.NOT_SHOWN;
    }
    return InterstitialState.NOT_SHOWN;
  }

  // Modal shown but no action (edge case)
  return InterstitialState.NOT_SHOWN;
};

/**
 * Determine signature status from validation result
 */
export const determineSignatureStatus = (
  signatureResult: string,
): SignatureStatus => {
  switch (signatureResult) {
    case 'valid':
      return SignatureStatus.VALID;
    case 'invalid':
      return SignatureStatus.INVALID;
    case 'missing':
    default:
      return SignatureStatus.MISSING;
  }
};

const SUPPORTED_ACTION_TO_ROUTE: Partial<
  Record<SupportedAction, DeepLinkRoute>
> = {
  [ACTIONS.SWAP]: DeepLinkRoute.SWAP,
  [ACTIONS.BATCH_SELL]: DeepLinkRoute.BATCH_SELL,
  [ACTIONS.PERPS]: DeepLinkRoute.PERPS,
  [ACTIONS.PERPS_MARKETS]: DeepLinkRoute.PERPS,
  [ACTIONS.PERPS_ASSET]: DeepLinkRoute.PERPS,
  [ACTIONS.PERPS_OUTREACH]: DeepLinkRoute.PERPS,
  [ACTIONS.SEND]: DeepLinkRoute.TRANSACTION,
  [ACTIONS.BUY]: DeepLinkRoute.BUY,
  [ACTIONS.BUY_CRYPTO]: DeepLinkRoute.BUY,
  [ACTIONS.ON_RAMP]: DeepLinkRoute.BUY,
  [ACTIONS.SELL]: DeepLinkRoute.SELL,
  [ACTIONS.SELL_CRYPTO]: DeepLinkRoute.SELL,
  [ACTIONS.HOME]: DeepLinkRoute.HOME,
  [ACTIONS.ASSET]: DeepLinkRoute.ASSET,
  [ACTIONS.DAPP]: DeepLinkRoute.DAPP,
  [ACTIONS.WC]: DeepLinkRoute.WC,
  [ACTIONS.REWARDS]: DeepLinkRoute.REWARDS,
  [ACTIONS.CREATE_ACCOUNT]: DeepLinkRoute.CREATE_ACCOUNT,
  [ACTIONS.ONBOARDING]: DeepLinkRoute.ONBOARDING,
  [ACTIONS.PREDICT]: DeepLinkRoute.PREDICT,
  [ACTIONS.SHIELD]: DeepLinkRoute.SHIELD,
  [ACTIONS.TRENDING]: DeepLinkRoute.TRENDING,
  [ACTIONS.WHATS_HAPPENING]: DeepLinkRoute.WHATS_HAPPENING,
  [ACTIONS.TOP_TRADERS]: DeepLinkRoute.TOP_TRADERS,
  [ACTIONS.SOCIAL]: DeepLinkRoute.TOP_TRADERS,
  [ACTIONS.SOCIAL_TRADER]: DeepLinkRoute.SOCIAL_TRADER,
  [ACTIONS.SOCIAL_TRADER_POSITION]: DeepLinkRoute.SOCIAL_TRADER_POSITION,
  [ACTIONS.CARD_ONBOARDING]: DeepLinkRoute.CARD_ONBOARDING,
  [ACTIONS.CARD_HOME]: DeepLinkRoute.CARD_HOME,
  [ACTIONS.NFT]: DeepLinkRoute.NFT,
  [ACTIONS.AGENTIC_CLI]: DeepLinkRoute.AGENTIC_CLI,
  // MetaMask SDK connection deeplinks (`@metamask/sdk` / sdk-communication-
  // layer, a.k.a. "SDKv1"). `connect` (iOS/universal) and `bind`
  // (ACTIONS.ANDROID_SDK) are the same connect surface, so both map to
  // SDK_CONNECT; `mmsdk` is the separate RPC message channel. This is NOT
  // MetaMask Connect (a.k.a. "SDKv2" / SDKConnectV2): MMC arrives over MWP and
  // is tracked as MMC_MWP in handleDeeplink.ts, intercepted before this path.
  [ACTIONS.CONNECT]: DeepLinkRoute.SDK_CONNECT,
  [ACTIONS.ANDROID_SDK]: DeepLinkRoute.SDK_CONNECT,
  [ACTIONS.MMSDK]: DeepLinkRoute.SDK_MMSDK,
  [ACTIONS.KYC]: DeepLinkRoute.MONEY,
  [ACTIONS.MONEY]: DeepLinkRoute.MONEY,
  [ACTIONS.MONEY_ACCOUNT_DEPOSIT]: DeepLinkRoute.MONEY_ACCOUNT_DEPOSIT,
  [ACTIONS.ORANGE]: DeepLinkRoute.ORANGE,
  [ACTIONS.PRIVACY]: DeepLinkRoute.PRIVACY,
  [ACTIONS.NOTIFICATIONS_SETTINGS]: DeepLinkRoute.NOTIFICATIONS_SETTINGS,
};

/**
 * Map SupportedAction to DeepLinkRoute
 */
export const mapSupportedActionToRoute = (
  action: SupportedAction,
): DeepLinkRoute => SUPPORTED_ACTION_TO_ROUTE[action] ?? DeepLinkRoute.INVALID;

const mapSocialSegmentsToRoute = (pathSegments: string[]): DeepLinkRoute => {
  switch (resolveSocialDeeplinkTarget(pathSegments.join('/'))) {
    case 'position':
      return DeepLinkRoute.SOCIAL_TRADER_POSITION;
    case 'trader':
      return DeepLinkRoute.SOCIAL_TRADER;
    case 'post-decision':
      return DeepLinkRoute.SOCIAL_POST_DECISION;
    case 'post':
      return DeepLinkRoute.SOCIAL_POST;
    case 'post-page':
      return DeepLinkRoute.SOCIAL_POST_PAGE;
    default:
      return DeepLinkRoute.TOP_TRADERS;
  }
};

/**
 * Extract route from URL path
 */
export const extractRouteFromUrl = (url: string): DeepLinkRoute => {
  try {
    const urlObj = new URL(url);
    const pathSegments = urlObj.pathname.split('/').filter(Boolean);
    const route = pathSegments[0]?.toLowerCase();

    // Map URL paths to route enums
    switch (route) {
      case 'swap':
        return DeepLinkRoute.SWAP;
      case 'batch-sell':
        return DeepLinkRoute.BATCH_SELL;
      case 'perps':
        return DeepLinkRoute.PERPS;
      case 'deposit':
        return DeepLinkRoute.INVALID;
      case 'transaction':
        return DeepLinkRoute.TRANSACTION;
      case 'buy':
        return DeepLinkRoute.BUY;
      case 'sell':
        return DeepLinkRoute.SELL;
      case 'home':
        return DeepLinkRoute.HOME;
      case 'asset':
        return DeepLinkRoute.ASSET;
      case 'dapp':
        return DeepLinkRoute.DAPP;
      case 'wc':
        return DeepLinkRoute.WC;
      case 'rewards':
        return DeepLinkRoute.REWARDS;
      case 'create-account':
        return DeepLinkRoute.CREATE_ACCOUNT;
      case 'onboarding':
        return DeepLinkRoute.ONBOARDING;
      case 'predict':
        return DeepLinkRoute.PREDICT;
      case 'shield':
        return DeepLinkRoute.SHIELD;
      case 'trending':
        return DeepLinkRoute.TRENDING;
      case 'whats-happening':
        return DeepLinkRoute.WHATS_HAPPENING;
      case 'top-traders':
        return DeepLinkRoute.TOP_TRADERS;
      case 'social':
        return mapSocialSegmentsToRoute(pathSegments);
      case 'social-trader':
        return DeepLinkRoute.SOCIAL_TRADER;
      case 'social-trader-position':
        return DeepLinkRoute.SOCIAL_TRADER_POSITION;
      case 'card-onboarding':
        return DeepLinkRoute.CARD_ONBOARDING;
      case 'card-home':
        return DeepLinkRoute.CARD_HOME;
      case 'nft':
        return DeepLinkRoute.NFT;
      case 'agentic-cli':
        return DeepLinkRoute.AGENTIC_CLI;
      case 'kyc':
      case 'money':
        return DeepLinkRoute.MONEY;
      case 'money-account-deposit':
        return DeepLinkRoute.MONEY_ACCOUNT_DEPOSIT;
      case 'orange':
        return DeepLinkRoute.ORANGE;
      case 'privacy':
        return DeepLinkRoute.PRIVACY;
      case 'notifications-settings':
        return DeepLinkRoute.NOTIFICATIONS_SETTINGS;
      case undefined: // Empty path (no segments after filtering)
        return DeepLinkRoute.HOME;
      default:
        return DeepLinkRoute.INVALID;
    }
  } catch (error) {
    Logger.error(
      error as Error,
      'DeepLinkAnalytics: Error extracting route from URL',
    );
    return DeepLinkRoute.INVALID;
  }
};

/**
 * Create the consolidated deep link analytics event
 * @param context - Deep link analytics context
 * @returns Promise<ReturnType<typeof AnalyticsEventBuilder.createEventBuilder>> - The event builder ready for additional properties and tracking
 */
export const createDeepLinkUsedEventBuilder = async (
  context: DeepLinkAnalyticsContext,
): Promise<ReturnType<typeof AnalyticsEventBuilder.createEventBuilder>> => {
  const { url, route, signatureStatus } = context;

  // Resolve the fire-and-forget Branch fetch lazily here so callers don't
  // block on it. `branchParams` takes precedence for paths (MWP, push) that
  // resolve it eagerly.
  const branchParams: BranchParams | undefined =
    context.branchParams ?? (await (context.branchParamsPromise ?? undefined));

  // Pass branchParams to avoid duplicate fetch
  const wasAppInstalled = await detectAppInstallation(branchParams);

  // Extract sensitive properties
  const sensitiveProperties = extractSensitiveProperties(
    route,
    context.urlParams,
  );

  // Use the resolved branchParams so `determineInterstitialState` sees the
  // same value it did under the previous eager-fetch implementation.
  const interstitial = determineInterstitialState({
    ...context,
    branchParams,
  });

  // Create the AnalyticsEventBuilder with all deep link properties
  const eventBuilder = AnalyticsEventBuilder.createEventBuilder(
    MetaMetricsEvents.DEEP_LINK_USED,
  )
    .addProperties({
      route: route.toString(),
      was_app_installed: wasAppInstalled,
      signature: signatureStatus,
      interstitial,
      attribution_id: context.urlParams.attributionId,
      utm_source: context.urlParams.utm_source,
      utm_medium: context.urlParams.utm_medium,
      utm_campaign: context.urlParams.utm_campaign,
      utm_term: context.urlParams.utm_term,
      utm_content: context.urlParams.utm_content,
      referral_code:
        route === DeepLinkRoute.DAPP
          ? undefined
          : (parseMoneyReferralCode(context.urlParams.ref) ?? undefined),
      target: route === DeepLinkRoute.INVALID ? url : undefined,
    })
    .addSensitiveProperties(sensitiveProperties);

  return eventBuilder;
};
