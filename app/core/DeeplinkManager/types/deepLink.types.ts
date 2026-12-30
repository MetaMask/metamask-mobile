/**
 * General type definitions for deep link functionality
 */

import { ACTIONS } from '../../../constants/deeplinks';

/**
 * Deep link URL parameters interface
 * Contains all possible parameters that can be extracted from deep link URLs
 */
export interface DeeplinkUrlParams {
  uri: string;
  redirect: string;
  channelId: string;
  comm: string;
  pubkey: string;
  scheme?: string;
  v?: string;
  rpc?: string;
  sdkVersion?: string;
  message?: string;
  originatorInfo?: string;
  request?: string;
  attributionId?: string;
  attribution_id?: string;
  ref?: string; // Money referral code
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  account?: string; // This is the format => "address@chainId"
  hr: boolean; // Hide Return to App

  // Route-specific parameters for analytics
  // Common parameters
  from?: string;
  to?: string;
  amount?: string;
  asset?: string;

  // Market Swap-specific parameters
  slippage?: string;

  // Limit Order-specific parameters
  expiresInMinutes?: string;
  priceTolerance?: string;

  // Recurring Buy-specific parameters
  every?: string;
  unit?: string;
  repeatCount?: string;

  // Perps-specific parameters
  symbol?: string;
  screen?: string;
  tab?: string;

  // Deposit-specific parameters
  provider?: string;
  payment_method?: string;
  sub_payment_method?: string;
  fiat_currency?: string;
  fiat_quantity?: string;
  assetId?: string;

  // Transaction-specific parameters
  gas?: string;
  gasPrice?: string;

  // Buy-specific parameters
  crypto_currency?: string;
  crypto_amount?: string;

  // Privacy-specific parameters
  // Which privacy settings section to scroll to (e.g. 'metametrics',
  // 'data-collection')
  setting?: string;

  // Notification settings-specific parameters
  // Which notification preference section to open (e.g. 'wallet-activity',
  // 'price-alerts')
  section?: string;

  // What's Happening-specific parameters
  // Id of a market overview front-page item to render as the first, "outdated"
  // card of the What's Happening expanded view.
  id?: string;

  // Note: All properties are explicitly defined above
}

/**
 * Deep link modal link types
 */
export enum DeepLinkModalLinkType {
  PUBLIC = 'public',
  PRIVATE = 'private',
  INVALID = 'invalid',
  UNSUPPORTED = 'unsupported',
}

/**
 * Handler parameter interfaces for deep link URL processing
 */
export interface HandleRewardsUrlParams {
  rewardsPath: string;
}

export interface HandlePerpsUrlParams {
  perpsPath: string;
}

export interface HandleSwapUrlParams {
  swapPath: string;
}

/**
 * Navigation parameter interfaces for deep link routing
 */
export interface PerpsNavigationParams {
  screen?: 'tabs' | 'markets' | 'asset' | 'tutorial';
  symbol?: string;
  tab?: string; // For future tab selection within wallet home
  // Future extensibility - add new parameters here:
  // portfolio?: boolean;
  // position?: string;
  // timeframe?: string;
}

/**
 * Supported actions for universal links
 * Subset of ACTIONS that are allowed via universal links for security
 */
export const SUPPORTED_ACTIONS = [
  ACTIONS.DAPP,
  ACTIONS.BUY,
  ACTIONS.BUY_CRYPTO,
  ACTIONS.SELL,
  ACTIONS.SELL_CRYPTO,
  ACTIONS.HOME,
  ACTIONS.ASSET,
  ACTIONS.SWAP,
  ACTIONS.BATCH_SELL,
  ACTIONS.SEND,
  ACTIONS.CREATE_ACCOUNT,
  ACTIONS.PERPS,
  ACTIONS.PERPS_MARKETS,
  ACTIONS.PERPS_ASSET,
  ACTIONS.PERPS_OUTREACH,
  ACTIONS.REWARDS,
  ACTIONS.EARN_MUSD,
  ACTIONS.WC,
  ACTIONS.ONBOARDING,
  ACTIONS.PREDICT,
  ACTIONS.TRENDING,
  ACTIONS.WHATS_HAPPENING,
  ACTIONS.TOP_TRADERS,
  ACTIONS.SOCIAL,
  ACTIONS.SOCIAL_TRADER,
  ACTIONS.SOCIAL_TRADER_POSITION,
  ACTIONS.CARD_ONBOARDING,
  ACTIONS.CARD_HOME,
  ACTIONS.CARD_KYC_NOTIFICATION,
  ACTIONS.SHIELD,
  ACTIONS.NFT,
  ACTIONS.AGENTIC_CLI,
  ACTIONS.ON_RAMP,
  ACTIONS.PRIVACY,
  ACTIONS.NOTIFICATIONS_SETTINGS,
  // MetaMask SDK deeplinks (`@metamask/sdk` / sdk-communication-layer, a.k.a.
  // "SDKv1"; the `connect`/`mmsdk`/`bind` actions). Listed here so they resolve
  // to a SupportedAction and get a DeepLinkRoute (SDK_CONNECT / SDK_MMSDK) for
  // analytics; the connection is still handled by handleMetaMaskDeeplink.
  // Distinct from MetaMask Connect (a.k.a. "SDKv2" / MWP → MMC_MWP), which is
  // intercepted earlier and tracked separately.
  ACTIONS.CONNECT,
  ACTIONS.MMSDK,
  ACTIONS.ANDROID_SDK,
  ACTIONS.MONEY,
  ACTIONS.MONEY_ACCOUNT_DEPOSIT,
  ACTIONS.ORANGE,
  ACTIONS.KYC,
] as const satisfies readonly ACTIONS[];

export type SupportedAction = (typeof SUPPORTED_ACTIONS)[number];

/**
 * Helper to check if an action is supported
 * @param action - The action to check
 * @returns true if action is supported, false otherwise
 */
export const isSupportedAction = (action: string): action is SupportedAction =>
  SUPPORTED_ACTIONS.includes(action as SupportedAction);
