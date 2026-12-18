import { createSelector } from 'reselect';
import { CHAIN_IDS } from '@metamask/transaction-controller';
import { selectRemoteFeatureFlags } from '../../../../selectors/featureFlagController';
import {
  validatedVersionGatedFeatureFlag,
  parseBlockedCountriesEnv,
  VersionGatedFeatureFlag,
} from '../../../../util/remoteFeatureFlag';
import {
  isMoneyAccountEnabled,
  isMoneyMfaEnabled,
} from '../../../../lib/Money/feature-flags';
import {
  MUSD_TOKEN_ADDRESS,
  getTokenDisplaySymbol,
} from '../../Earn/constants/musd';
import { WildcardTokenList } from '../../Earn/utils/wildcardTokenList';
import {
  Erc20TokenAddressList,
  getErc20TokenAddressListFromConfig,
} from '../utils/erc20TokenAddressList';
import {
  MONEY_NO_FEE_TOKENS_FALLBACK,
  ensureMonadMusdListed,
} from '../utils/depositFaqTokens';
import { getRelayFixedSpreadRoutesWithSymbols } from '../../../Views/confirmations/utils/relayFixedSpread';
import { parseNonNegativeFinite } from '../utils/number';
import Logger from '../../../../util/Logger';
import {
  MoneyEarningsTabVisibility,
  MoneyEarningsTabVisibilityConfig,
  MoneyVaultApyRemoteConfig,
} from './featureFlags.types';
import { DEFAULT_MONEY_CARD_ACTIVITY_CASHBACK_MULTISEND_CONTRACTS } from '../utils/accountsApi';
/**
 * Selects whether the Money activity detail view is enabled.
 * When off, clicking on an activity list item does nothing instead of opening
 * the detail view.
 */
export const selectMoneyEnableActivityDetailsFlag = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const localFlag = process.env.MM_MONEY_ENABLE_ACTIVITY_DETAILS === 'true';
    const remoteFlag =
      remoteFeatureFlags?.moneyEnableActivityDetails as unknown as VersionGatedFeatureFlag;
    return validatedVersionGatedFeatureFlag(remoteFlag) ?? localFlag;
  },
);

export const selectMoneyEnableCardActivityEnrichmentFlag = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const localFlag =
      process.env.MM_MONEY_ENABLE_CARD_ACTIVITY_ENRICHMENT === 'true';
    const remoteFlag =
      remoteFeatureFlags?.moneyEnableCardActivityEnrichment as unknown as VersionGatedFeatureFlag;
    return validatedVersionGatedFeatureFlag(remoteFlag) ?? localFlag;
  },
);

export const selectMoneyEnableHistoricalVaultShareValuationsFlag =
  createSelector(selectRemoteFeatureFlags, (remoteFeatureFlags) => {
    const localFlag =
      process.env.MM_MONEY_ENABLE_HISTORICAL_VAULT_SHARE_VALUATIONS === 'true';
    const remoteFlag =
      remoteFeatureFlags?.moneyEnableHistoricalVaultShareValuations as unknown as VersionGatedFeatureFlag;
    return validatedVersionGatedFeatureFlag(remoteFlag) ?? localFlag;
  });

/**
 * Selects whether the tilt-driven parallax animation is shown on the Money
 * onboarding "Next Best Action" card. Defaults to off (opt-in) so the feature
 * stays disabled unless the remote flag or MM_MONEY_PARALLAX_ANIMATION_ENABLED
 * turns it on; the static image is used otherwise, when reduce-motion is
 * enabled, or when Rive fails to load.
 */
export const selectMoneyParallaxAnimationEnabledFlag = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const remoteFlag =
      remoteFeatureFlags?.earnMoneyParallaxAnimationEnabled as unknown as VersionGatedFeatureFlag;
    const local = process.env.MM_MONEY_PARALLAX_ANIMATION_ENABLED === 'true';
    return validatedVersionGatedFeatureFlag(remoteFlag) ?? local;
  },
);

/**
 * Selects whether the block explorer link is shown in Money activity detail
 * views. When off, the "View on block explorer" button is hidden.
 */
export const selectMoneyEnableActivityDetailsBlockexplorerLinkFlag =
  createSelector(selectRemoteFeatureFlags, (remoteFeatureFlags) => {
    const localFlag =
      process.env.MM_MONEY_ENABLE_ACTIVITY_DETAILS_BLOCKEXPLORER_LINK ===
      'true';
    const remoteFlag =
      remoteFeatureFlags?.moneyEnableActivityDetailsBlockexplorerLink as unknown as VersionGatedFeatureFlag;
    return validatedVersionGatedFeatureFlag(remoteFlag) ?? localFlag;
  });

/**
 * Baanx card-cashback multisend contract addresses used to classify unlabeled
 * Accounts API rows as cashback. Remote flag takes precedence; falls back to
 * the built-in default list when absent or invalid.
 */
export const selectMoneyCardActivityCashbackMultisendContracts = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags): string[] => {
    const remote =
      remoteFeatureFlags?.moneyCardActivityCashbackMultisendContracts;
    if (
      Array.isArray(remote) &&
      remote.every((item): item is string => typeof item === 'string')
    ) {
      return remote;
    }
    return [...DEFAULT_MONEY_CARD_ACTIVITY_CASHBACK_MULTISEND_CONTRACTS];
  },
);

/** Dedicated opt-in gate for pending VBA activity from NeoBankService. */
export const selectMoneyVbaPendingActivityEnabled = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const remoteFlag =
      remoteFeatureFlags?.moneyVbaPendingActivityEnabled as unknown as VersionGatedFeatureFlag;
    const localFlag =
      process.env.MM_MONEY_VBA_PENDING_ACTIVITY_ENABLED === 'true';
    return validatedVersionGatedFeatureFlag(remoteFlag) ?? localFlag;
  },
);

/** Dedicated opt-in gate for completed VBA activity from Money Account API. */
export const selectMoneyVbaCompletedActivityEnabled = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const remoteFlag =
      remoteFeatureFlags?.moneyVbaCompletedActivityEnabled as unknown as VersionGatedFeatureFlag;
    const localFlag =
      process.env.MM_MONEY_VBA_COMPLETED_ACTIVITY_ENABLED === 'true';
    return validatedVersionGatedFeatureFlag(remoteFlag) ?? localFlag;
  },
);

/**
 * Selects whether the Money account status debug page is enabled. Typically
 * targeted at individual users by serving a
 * threshold array whose entries list `metaMetricsIds`.
 */
export const selectMoneyAccountDebugEnabledFlag = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const localFlag = process.env.MM_MONEY_ACCOUNT_DEBUG_ENABLED === 'true';
    const remoteFlag =
      remoteFeatureFlags?.moneyAccountDebugEnabled as unknown as VersionGatedFeatureFlag;
    return validatedVersionGatedFeatureFlag(remoteFlag) ?? localFlag;
  },
);

export const selectMoneyEnableMoneyAccountFlag = createSelector(
  selectRemoteFeatureFlags,
  isMoneyAccountEnabled,
);

export const selectMoneyAccountStatusPageEnabled = createSelector(
  selectMoneyEnableMoneyAccountFlag,
  selectMoneyAccountDebugEnabledFlag,
  (isMoneyEnabled, isDebugEnabled) => isMoneyEnabled && isDebugEnabled,
);

/**
 * Selects whether Money MFA (MPC-backed 2FA) is enabled. Independent of
 * `moneyEnableMoneyAccount` so MFA can be rolled out or killed without
 * disabling the rest of Money. Remote flag: `isMoneyMfaEnabled`.
 */
export const selectMoneyEnableMfaFlag = createSelector(
  selectRemoteFeatureFlags,
  isMoneyMfaEnabled,
);

/**
 * Selects whether Money account deposit CTAs can be displayed in token-list
 * rows. The Money account feature must be enabled before this CTA can appear.
 */
export const selectIsMoneyTokenListItemCtaEnabledFlag = createSelector(
  selectRemoteFeatureFlags,
  selectMoneyEnableMoneyAccountFlag,
  (remoteFeatureFlags, isMoneyAccountFeatureEnabled) => {
    if (!isMoneyAccountFeatureEnabled) {
      return false;
    }

    const localFlag = process.env.MM_MONEY_TOKEN_LIST_ITEM_CTA === 'true';
    const remoteFlag =
      remoteFeatureFlags?.earnMoneyTokenListItemCtaEnabled as unknown as VersionGatedFeatureFlag;

    return validatedVersionGatedFeatureFlag(remoteFlag) ?? localFlag;
  },
);

/**
 * Selects whether the Money deposit CTA replaces Asset Overview footer
 * actions. The Money account feature must be enabled before this CTA appears.
 */
export const selectIsMoneyAssetOverviewFooterCtaEnabledFlag = createSelector(
  selectRemoteFeatureFlags,
  selectMoneyEnableMoneyAccountFlag,
  (remoteFeatureFlags, isMoneyAccountFeatureEnabled) => {
    if (!isMoneyAccountFeatureEnabled) {
      return false;
    }

    const localFlag =
      process.env.MM_MONEY_ASSET_OVERVIEW_FOOTER_CTA_ENABLED === 'true';
    const remoteFlag =
      remoteFeatureFlags?.earnMoneyAssetOverviewFooterCtaEnabled as unknown as VersionGatedFeatureFlag;

    return validatedVersionGatedFeatureFlag(remoteFlag) ?? localFlag;
  },
);

/**
 * Selects whether the Money deposit CTA is displayed in Asset Overview's
 * balance section. The Money account feature must be enabled before it appears.
 */
export const selectIsMoneyAssetOverviewBalanceCtaEnabledFlag = createSelector(
  selectRemoteFeatureFlags,
  selectMoneyEnableMoneyAccountFlag,
  (remoteFeatureFlags, isMoneyAccountFeatureEnabled) => {
    if (!isMoneyAccountFeatureEnabled) {
      return false;
    }

    const localFlag =
      process.env.MM_MONEY_ASSET_OVERVIEW_BALANCE_CTA_ENABLED === 'true';
    const remoteFlag =
      remoteFeatureFlags?.earnMoneyAssetOverviewBalanceCtaEnabled as unknown as VersionGatedFeatureFlag;

    return validatedVersionGatedFeatureFlag(remoteFlag) ?? localFlag;
  },
);

/**
 * Selects the explicit EVM token contracts that can display Money account
 * deposit CTAs.
 *
 * Remote config takes precedence over the local environment override.
 */
export const selectMoneyDepositCtaTokenAddresses = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags): Erc20TokenAddressList =>
    getErc20TokenAddressListFromConfig(
      remoteFeatureFlags?.earnMoneyDepositCtaTokenAddresses,
      'earnMoneyDepositCtaTokenAddresses',
      process.env.MM_MONEY_DEPOSIT_CTA_TOKEN_ADDRESSES,
      'MM_MONEY_DEPOSIT_CTA_TOKEN_ADDRESSES',
    ),
);

export const selectMoneyHubEnabledFlag = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const localFlag = process.env.MM_MONEY_HUB_ENABLED === 'true';
    const remoteFlag =
      remoteFeatureFlags?.earnMoneyHubEnabled as unknown as VersionGatedFeatureFlag;

    return validatedVersionGatedFeatureFlag(remoteFlag) ?? localFlag;
  },
);

/**
 * Selects whether the realized earnings section is shown on Money Home.
 * The remote version-gated flag takes precedence over the local environment
 * fallback.
 */
export const selectMoneyEarningSectionEnabledFlag = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const localFlag = process.env.MM_MONEY_EARNING_SECTION_ENABLED === 'true';
    const remoteFlag =
      remoteFeatureFlags?.earnMoneyEarningSectionEnabled as unknown as VersionGatedFeatureFlag;

    return validatedVersionGatedFeatureFlag(remoteFlag) ?? localFlag;
  },
);

export const selectIsMoneySrpBackUpBannerEnabled = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const localFlag = process.env.MM_MONEY_SRP_BACKUP_BANNER_ENABLED === 'true';
    const remoteFlag =
      remoteFeatureFlags?.moneyAccountMoneySrpBackUpBannerEnabled as unknown as VersionGatedFeatureFlag;

    return validatedVersionGatedFeatureFlag(remoteFlag) ?? localFlag;
  },
);

export const selectIsMoneyEarningsHistoryEnabledFlag = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const localFlag = process.env.MM_MONEY_EARNING_HISTORY_ENABLED === 'true';
    const remoteFlag =
      remoteFeatureFlags?.earnMoneyEarningHistoryEnabled as unknown as VersionGatedFeatureFlag;

    return validatedVersionGatedFeatureFlag(remoteFlag) ?? localFlag;
  },
);

/**
 * Selects whether the Money deposit Braze campaign can emit its trigger event.
 */
export const selectIsMoneyDepositBrazeCampaignEnabledFlag = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const remoteFlag =
      remoteFeatureFlags?.earnMoneyDepositBrazeCampaignEnabled as unknown as VersionGatedFeatureFlag;

    return validatedVersionGatedFeatureFlag(remoteFlag) ?? false;
  },
);

/**
 * Kill-switch for the first-time deposit Rive animation.
 * Defaults to ON (true).
 */
export const selectMoneyFirstTimeDepositAnimationEnabledFlag = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const remoteFlag =
      remoteFeatureFlags?.earnMoneyFirstTimeDepositAnimationEnabled as unknown as VersionGatedFeatureFlag;
    const local =
      process.env.MM_MONEY_FIRST_TIME_DEPOSIT_ANIMATION_ENABLED !== 'false';
    return validatedVersionGatedFeatureFlag(remoteFlag) ?? local;
  },
);

/**
 * Kill-switch for the link-card sheet Rive card flip animation.
 * Defaults to ON (true).
 */
export const selectMoneyCardFlipAnimationEnabledFlag = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const remoteFlag =
      remoteFeatureFlags?.earnMoneyCardFlipAnimationEnabled as unknown as VersionGatedFeatureFlag;
    const local = process.env.MM_MONEY_CARD_FLIP_ANIMATION_ENABLED !== 'false';
    return validatedVersionGatedFeatureFlag(remoteFlag) ?? local;
  },
);

/**
 * Kill-switch for the tilt-driven Rive card thumbnail animation.
 * Defaults to ON (true).
 */
export const selectMoneyCardTiltAnimationEnabledFlag = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const remoteFlag =
      remoteFeatureFlags?.earnMoneyCardTiltAnimationEnabled as unknown as VersionGatedFeatureFlag;
    const local = process.env.MM_MONEY_CARD_TILT_ANIMATION_ENABLED !== 'false';
    return validatedVersionGatedFeatureFlag(remoteFlag) ?? local;
  },
);

const FALLBACK_MONEY_DEPOSIT_MIN_BALANCE = 0.01; // 1 cent

/**
 * Selects the minimum fiat balance (in the user's selected currency) a token
 * must have to appear in Money deposit surfaces.
 *
 * Prevents dust tokens from cluttering the deposit token list.
 *
 * Accepts a number or numeric string from the remote flag.
 * Remote flag takes precedence over local env var.
 * Fallback: $0.01 (1 cent).
 */
export const selectMoneyDepositMinBalance = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags): number => {
    const localValue = parseNonNegativeFinite(
      process.env.MM_MONEY_DEPOSIT_MIN_ASSET_BALANCE,
    );
    const remoteValue = parseNonNegativeFinite(
      remoteFeatureFlags?.earnMoneyDepositMinAssetBalance,
    );

    return remoteValue ?? localValue ?? FALLBACK_MONEY_DEPOSIT_MIN_BALANCE;
  },
);

export const DEFAULT_MONEY_EARNINGS_TAB_VISIBILITY_CONFIG: MoneyEarningsTabVisibilityConfig =
  {
    standard: {
      earnings: true,
      apy: true,
      allocation: true,
    },
    premium: {
      earnings: true,
      apy: true,
      allocation: true,
    },
  };

const isMoneyEarningsTabVisibility = (
  value: unknown,
): value is MoneyEarningsTabVisibility => {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const visibility = value as Record<string, unknown>;
  return (
    typeof visibility.earnings === 'boolean' &&
    typeof visibility.apy === 'boolean' &&
    typeof visibility.allocation === 'boolean' &&
    Boolean(visibility.earnings || visibility.apy || visibility.allocation)
  );
};

const isMoneyEarningsTabVisibilityConfig = (
  value: unknown,
): value is MoneyEarningsTabVisibilityConfig => {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const config = value as Record<string, unknown>;
  return (
    isMoneyEarningsTabVisibility(config.standard) &&
    isMoneyEarningsTabVisibility(config.premium)
  );
};

/**
 * Selects per-vault Money Earnings tab visibility from remote config.
 *
 * This config intentionally has no minimum-version requirement. Missing
 * config preserves the current all-visible experience. Malformed supplied
 * config also falls back to all visible and reports the configuration error.
 */
export const selectMoneyEarningsTabVisibilityConfig = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags): MoneyEarningsTabVisibilityConfig => {
    const raw = remoteFeatureFlags?.earnMoneyEarningsTabVisibility;

    if (raw === undefined) {
      return DEFAULT_MONEY_EARNINGS_TAB_VISIBILITY_CONFIG;
    }

    if (isMoneyEarningsTabVisibilityConfig(raw)) {
      return raw;
    }

    Logger.error(
      new Error(
        'Invalid earnMoneyEarningsTabVisibility remote feature flag config',
      ),
    );
    return DEFAULT_MONEY_EARNINGS_TAB_VISIBILITY_CONFIG;
  },
);

export const selectMoneyVaultApyRemoteConfig = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags): MoneyVaultApyRemoteConfig => {
    const raw = remoteFeatureFlags?.earnMoneyVaultApyControl as
      | Record<string, unknown>
      | undefined;

    const vaultApyFallback = parseNonNegativeFinite(raw?.vaultApyFallback);
    const vaultApyOverride = parseNonNegativeFinite(raw?.vaultApyOverride);

    const premiumVaultApyFallback = parseNonNegativeFinite(
      raw?.premiumVaultApyFallback,
    );
    const premiumVaultApyOverride = parseNonNegativeFinite(
      raw?.premiumVaultApyOverride,
    );

    return {
      vaultApyFallback,
      vaultApyOverride,
      premiumVaultApyFallback,
      premiumVaultApyOverride,
    };
  },
);

/**
 * Aave-wrapped token aliases present in the confirmations_relay_fixed_spread
 * flag. Each maps to a mixed-case display symbol ("aUSDC", not "AUSDC").
 * Extend this set when new aave tokens are added to the flag — do not rely on
 * a regex heuristic, as other tokens starting with "a" (e.g. ATOM, AVAX) would
 * be incorrectly cased.
 */
const AAVE_TOKEN_ALIASES = new Set(['ausdc', 'ausdt', 'adai', 'ausdcn']);

/**
 * Converts a raw token alias (e.g. "eth_usdc", "eth_ausdc", "musd") to its
 * display symbol:
 * - Strip the chain prefix ("eth_usdc" → "usdc")
 * - Known aave tokens (see AAVE_TOKEN_ALIASES): "ausdc" → "aUSDC"
 * - All others: full uppercase ("usdc" → "USDC")
 *
 * mUSD casing is handled by address via getTokenDisplaySymbol at the call
 * site, not by alias here.
 */
const normalizeTokenSymbol = (tokenAlias: string): string => {
  const underscoreIdx = tokenAlias.indexOf('_');
  const raw =
    underscoreIdx >= 0 ? tokenAlias.slice(underscoreIdx + 1) : tokenAlias;
  if (AAVE_TOKEN_ALIASES.has(raw.toLowerCase())) {
    return 'a' + raw.slice(1).toUpperCase();
  }
  return raw.toUpperCase();
};

/**
 * Derives the no-fee deposit token catalog from the `confirmations_relay_fixed_spread`
 * remote feature flag, scoped to Money account deposits (output = Monad mUSD).
 *
 * Filters routes where the destination is Monad mUSD, then maps each input
 * (chainId, tokenAlias) to a display symbol, emitting a WildcardTokenList
 * (hex chainId → [SYMBOL, ...]) compatible with formatNoFeeTokenBullets in
 * depositFaqTokens.ts.
 *
 * Falls back to MONEY_NO_FEE_TOKENS_FALLBACK when the flag is absent or
 * structurally invalid, preserving current FAQ behaviour.
 *
 * Uses getRelayFixedSpreadRoutesWithSymbols (the alias-preserving parser) rather
 * than selectRelayFixedSpread, because the parsed RelayFixedSpreadConfig drops
 * the token alias keys that carry the symbols the FAQ renders.
 */
export const selectMoneyNoFeeDepositTokens = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags): WildcardTokenList => {
    const routes = getRelayFixedSpreadRoutesWithSymbols(
      remoteFeatureFlags?.confirmations_relay_fixed_spread,
      'confirmations_relay_fixed_spread',
    );

    const monadHex = CHAIN_IDS.MONAD.toLowerCase();
    const musdAddress = MUSD_TOKEN_ADDRESS.toLowerCase();

    const catalog: Record<string, string[]> = {};

    for (const route of routes) {
      // Only deposit routes: output must resolve to Monad mUSD
      if (
        route.targetChain.toLowerCase() !== monadHex ||
        route.targetToken.toLowerCase() !== musdAddress
      ) {
        continue;
      }

      const srcChainHex = route.sourceChain.toLowerCase();
      const normalized = normalizeTokenSymbol(route.sourceTokenAlias);
      const symbol =
        getTokenDisplaySymbol(route.sourceToken, normalized) ?? normalized;

      if (!catalog[srcChainHex]) catalog[srcChainHex] = [];
      if (!catalog[srcChainHex].includes(symbol)) {
        catalog[srcChainHex].push(symbol);
      }
    }

    const result =
      Object.keys(catalog).length > 0 ? catalog : MONEY_NO_FEE_TOKENS_FALLBACK;

    return ensureMonadMusdListed(result);
  },
);

/**
 * Selects whether the "Earn with Money account" banner can be displayed on
 * token detail pages. The Money account feature must be enabled before the
 * banner can appear.
 */
export const selectIsMoneyEarnBannerEnabledFlag = createSelector(
  selectRemoteFeatureFlags,
  selectMoneyEnableMoneyAccountFlag,
  (remoteFeatureFlags, isMoneyAccountFeatureEnabled) => {
    if (!isMoneyAccountFeatureEnabled) {
      return false;
    }

    const localFlag = process.env.MM_MONEY_EARN_BANNER_ENABLED === 'true';
    const remoteFlag =
      remoteFeatureFlags?.earnMoneyEarnBannerEnabled as unknown as VersionGatedFeatureFlag;

    return validatedVersionGatedFeatureFlag(remoteFlag) ?? localFlag;
  },
);

/** Default blocked countries for Money account when no remote flag is configured. */
export const DEFAULT_MONEY_ACCOUNT_BLOCKED_COUNTRIES = ['GB'];

/**
 * Selects the geo-blocked countries for the Money account from remote config or local fallback.
 * Returns an array of ISO 3166-1 alpha-2 country codes (e.g., ['GB', 'US']).
 *
 * The Ramps geolocation API returns country codes like "GB" or "US-CA" (country-region).
 * Matching uses startsWith to handle both country-only and country-region formats.
 *
 * Remote flag takes precedence over local env var.
 *
 * Examples:
 * - Remote: { "blockedRegions": ["GB"] }      - Block users in Great Britain
 * - Remote: { "blockedRegions": ["GB", "US"] } - Block users in GB and US
 * - Local env: "GB,US,FR"                        - Block users in GB, US, and FR
 *
 * If both remote and local are unavailable or invalid, defaults to blocking Great Britain.
 */
export const selectMoneyAccountGeoBlockedCountries = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags): string[] => {
    // Try remote flag first (takes precedence)
    const remoteFlag = remoteFeatureFlags?.moneyAccountGeoBlockedCountries as
      | { blockedRegions?: string[] }
      | undefined;

    if (Array.isArray(remoteFlag?.blockedRegions)) {
      return remoteFlag.blockedRegions;
    }

    // Fallback to local env var
    const envBlockedCountries = parseBlockedCountriesEnv(
      process.env.MM_MONEY_ACCOUNT_GEO_BLOCKED_COUNTRIES,
    );

    // If env var is also empty, use default blocked countries
    return envBlockedCountries.length > 0
      ? envBlockedCountries
      : DEFAULT_MONEY_ACCOUNT_BLOCKED_COUNTRIES;
  },
);
