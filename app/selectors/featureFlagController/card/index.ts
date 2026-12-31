import { createSelector } from 'reselect';
import { Platform } from 'react-native';
import { selectRemoteFeatureFlags } from '..';
import { validatedVersionGatedFeatureFlag } from '../../../util/remoteFeatureFlag';
import {
  CardProviderIds,
  type CardProviderId,
} from '../../../core/Engine/controllers/card-controller/provider-types';
import {
  NO_PROVISIONING_WALLETS,
  readCardApplePayUnavailableCountries,
  readCardFeatureFlag,
  readCardLinkApiEnabled,
  readCardOrangeAdmission,
  findImmersveFundingChannelById,
  readCardProviderConfig,
  readCardProviderCountries,
  readCardProviderEnabled,
  readCardImmersveMfaEnabled,
  readImmersveCountryFunding,
  resolveCardProvisioningWallets,
  resolveCardUkMigrationState,
  resolveCardUsMigrationState,
  type CardRemoteFeatureFlags,
} from './read';
import type {
  CardProvisioningFacts,
  CardUkMigrationState,
  GateVersionedFeatureFlag,
  ImmersveFundingChannel,
  ImmersveProgramConfig,
  ProvisioningPlatform,
  ResolvedProvisioningWallet,
} from './types';

export {
  defaultCardFeatureFlag,
  defaultCardUkMigrationFlag,
  defaultCardUsMigrationFlag,
} from './defaults';
export * from './types';
export {
  CARD_PROVIDER_FLAGS,
  CARD_UK_MIGRATION_COUNTRY_CODE,
  CARD_UK_MIGRATION_UPDATE_BADGE_WARNING_DAYS,
  FALLBACK_CARD_PROVIDER_ID,
  getCardUkMigrationUpdateBadgeSeverity,
  isCardUkMigrationEligible,
  isCardUsMigrationEligible,
  readCardFeatureFlag,
  readCardLinkApiEnabled,
  readCardOrangeAdmission,
  CARD_ORANGE_ENABLED_FLAG_KEY,
  readCardApplePayUnavailableCountries,
  findImmersveFundingChannelById,
  isMoneyAccountFundingChannel,
  readCardProviderChains,
  readCardProviderConfig,
  readCardProviderCountries,
  readCardProviderEnabled,
  CARD_PROVISIONING_FLAG_KEYS,
  IMPLEMENTED_PROVISIONING_WALLETS,
  NO_PROVISIONING_WALLETS,
  readCardUkMigrationFlag,
  readCardUsMigrationFlag,
  readCardImmersveMfaEnabled,
  readCardUkMigrationSignInRoutingEnabled,
  readImmersveCountryFunding,
  readImmersveFundingChannels,
  resolveCardProviderForCountry,
  resolveCardProvisioningWallets,
  immersveFundingChannelForCountry,
  resolveImmersveFundingChannel,
  resolveCardUkMigrationState,
  resolveCardUsMigrationState,
  CARD_US_MIGRATION_COUNTRY_CODE,
  type CardRemoteFeatureFlags,
  type CardUkMigrationUpdateBadgeSeverity,
} from './read';

export const selectCardFeatureFlag = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) =>
    readCardFeatureFlag(remoteFeatureFlags as CardRemoteFeatureFlags),
);

/** ISO 3166-1 alpha-2 codes where Apple Pay is not available for Card. */
export const selectCardApplePayUnavailableCountries = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags): string[] =>
    readCardApplePayUnavailableCountries(
      remoteFeatureFlags as CardRemoteFeatureFlags,
    ),
);

/** Used when `cardFeature.constants.applePayLearnMoreUrl` is missing or blank. */
export const DEFAULT_APPLE_PAY_LEARN_MORE_URL = 'https://metamask.io/card';

export const selectApplePayLearnMoreUrl = createSelector(
  selectCardFeatureFlag,
  (cardFeatureFlag): string => {
    const url = cardFeatureFlag.constants?.applePayLearnMoreUrl;
    return typeof url === 'string' && url.trim().length > 0
      ? url
      : DEFAULT_APPLE_PAY_LEARN_MORE_URL;
  },
);

const selectBasicFunctionalityForCardLink = (state: {
  settings?: { basicFunctionalityEnabled?: boolean } | null;
}): boolean => {
  if (!('settings' in state) || state.settings == null) return true;
  return Boolean(state.settings.basicFunctionalityEnabled);
};

export const selectCardOrangeEnabledByProvider = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags): Record<CardProviderId, boolean> => {
    const flags = remoteFeatureFlags as CardRemoteFeatureFlags;
    return {
      [CardProviderIds.Immersve]: readCardOrangeAdmission(
        flags,
        CardProviderIds.Immersve,
      ),
      [CardProviderIds.Baanx]: readCardOrangeAdmission(
        flags,
        CardProviderIds.Baanx,
      ),
    };
  },
);

export const selectCardLinkApiEnabled = createSelector(
  selectRemoteFeatureFlags,
  selectBasicFunctionalityForCardLink,
  (remoteFeatureFlags, basicFunctionalityEnabled) =>
    basicFunctionalityEnabled &&
    readCardLinkApiEnabled(remoteFeatureFlags as CardRemoteFeatureFlags),
);

// -- Immersve provider flags --

export const selectCardImmersveEnabled = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) =>
    readCardProviderEnabled(
      remoteFeatureFlags as CardRemoteFeatureFlags,
      CardProviderIds.Immersve,
    ),
);

/** @deprecated Alias of {@link selectCardImmersveEnabled}. */
export const selectImmersveOnboardingEnabled = selectCardImmersveEnabled;

export const selectCardImmersveConfig = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags): ImmersveProgramConfig =>
    readCardProviderConfig<ImmersveProgramConfig>(
      remoteFeatureFlags as CardRemoteFeatureFlags,
      CardProviderIds.Immersve,
    ),
);

export const selectCardImmersveCountries = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags): string[] =>
    readCardProviderCountries(
      remoteFeatureFlags as CardRemoteFeatureFlags,
      CardProviderIds.Immersve,
    ),
);

/** ISO country code -> resolved Immersve funding channel, from `cardImmersveCountries`. */
export const selectCardImmersveCountryFunding = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags): Record<string, ImmersveFundingChannel> =>
    readImmersveCountryFunding(remoteFeatureFlags as CardRemoteFeatureFlags),
);

// -- Baanx-only sub-feature flags (renamed in the Baanx migration) --

export const selectMetalCardCheckoutFeatureFlag = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const remoteFlag =
      remoteFeatureFlags?.metalCardCheckoutEnabled as unknown as GateVersionedFeatureFlag;

    return validatedVersionGatedFeatureFlag(remoteFlag) ?? false;
  },
);

/** Kill-switch for the card arrival reveal. Defaults to ON. */
export const selectCardArrivalAnimationEnabledFlag = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const remoteFlag =
      remoteFeatureFlags?.cardArrivalAnimationEnabled as unknown as GateVersionedFeatureFlag;
    const local = process.env.MM_CARD_ARRIVAL_ANIMATION_ENABLED !== 'false';

    return validatedVersionGatedFeatureFlag(remoteFlag) ?? local;
  },
);

type PushProvisioningWallet = 'apple_wallet' | 'google_wallet';

type CardProvisioningSelectorFacts = Pick<
  CardProvisioningFacts,
  'countryCode' | 'cardProcessor'
>;

const provisioningPlatform = (): ProvisioningPlatform | null => {
  if (Platform.OS === 'ios' || Platform.OS === 'android') {
    return Platform.OS;
  }
  return null;
};

/**
 * Wallets the nested provisioning flag offers for this device. The empty
 * result is {@link NO_PROVISIONING_WALLETS}.
 */
export function selectCardProvisioningWallets(
  state: Parameters<typeof selectRemoteFeatureFlags>[0],
  providerId: string | null | undefined,
  facts: CardProvisioningSelectorFacts,
): readonly ResolvedProvisioningWallet[] {
  const platform = provisioningPlatform();
  if (!platform || !providerId) {
    return NO_PROVISIONING_WALLETS;
  }
  return resolveCardProvisioningWallets(
    selectRemoteFeatureFlags(state) as CardRemoteFeatureFlags,
    providerId,
    {
      platform,
      countryCode: facts.countryCode,
      cardProcessor: facts.cardProcessor,
    },
  );
}

export function selectPushProvisioningEnabled(
  state: Parameters<typeof selectRemoteFeatureFlags>[0],
  providerId: string | null | undefined,
  walletType: PushProvisioningWallet,
  facts: CardProvisioningSelectorFacts,
): boolean {
  return selectCardProvisioningWallets(state, providerId, facts).some(
    (resolved) => resolved.wallet === walletType,
  );
}

export const selectCardForgotPasswordFeatureEnabled = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const remoteFlag =
      remoteFeatureFlags?.cardForgotPasswordFeature as unknown as GateVersionedFeatureFlag;

    return validatedVersionGatedFeatureFlag(remoteFlag) ?? false;
  },
);

/** Selects the Baanx email-code sign-in flow. Off keeps email and password. */
export const selectCardBaanxPasswordlessLoginEnabled = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const localFlag =
      process.env.MM_CARD_BAANX_PASSWORDLESS_LOGIN_ENABLED === 'true';
    const remoteFlag =
      remoteFeatureFlags?.cardBaanxPasswordlessLogin as unknown as GateVersionedFeatureFlag;

    return validatedVersionGatedFeatureFlag(remoteFlag) ?? localFlag;
  },
);

export const selectCardFiatCreditFeatureEnabled = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const remoteFlag =
      remoteFeatureFlags?.cardFiatCreditFeature as unknown as GateVersionedFeatureFlag;

    return validatedVersionGatedFeatureFlag(remoteFlag) ?? false;
  },
);

export const selectCardTransactionHistoryEnabled = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const localFlag =
      process.env.MM_CARD_TRANSACTION_HISTORY_ENABLED === 'true';
    const remoteFlag =
      remoteFeatureFlags?.cardTransactionHistory as unknown as GateVersionedFeatureFlag;

    return validatedVersionGatedFeatureFlag(remoteFlag) ?? localFlag;
  },
);

/**
 * Snapshot of UK migration state at the last remote-flag bag change.
 * Soft vs forced depends on `Date.now()` inside `resolveCardUkMigrationState`,
 * so this stays frozen across `endDate` until flags change. Card Home should
 * use `useCardUkMigrationState` to re-evaluate on focus / pull-to-refresh.
 */
export const selectCardUkMigrationState = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags): CardUkMigrationState =>
    resolveCardUkMigrationState(remoteFeatureFlags as CardRemoteFeatureFlags),
);

/**
 * Snapshot of US migration state at the last remote-flag bag change.
 * Card Home should use `useCardUsMigrationState` so `endDate` is re-read
 * on focus. The production flag is off.
 */
export const selectCardUsMigrationState = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags): CardUkMigrationState =>
    resolveCardUsMigrationState(remoteFeatureFlags as CardRemoteFeatureFlags),
);

export const selectCardImmersveMfaEnabled = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) =>
    readCardImmersveMfaEnabled(remoteFeatureFlags as CardRemoteFeatureFlags),
);

export const selectCardIntercomSupportEnabled = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const localFlag = process.env.MM_CARD_INTERCOM_SUPPORT_ENABLED === 'true';
    const remoteFlag =
      remoteFeatureFlags?.cardIntercomSupport as unknown as GateVersionedFeatureFlag;

    return validatedVersionGatedFeatureFlag(remoteFlag) ?? localFlag;
  },
);

/** Shows the MetaMask travel row on Card home. Off unless enabled. */
export const selectCardTravelEnabled = createSelector(
  selectRemoteFeatureFlags,
  (remoteFeatureFlags) => {
    const localFlag = process.env.MM_CARD_TRAVEL_ENABLED === 'true';
    const remoteFlag =
      remoteFeatureFlags?.cardTravelEnabled as unknown as GateVersionedFeatureFlag;

    return validatedVersionGatedFeatureFlag(remoteFlag) ?? localFlag;
  },
);
