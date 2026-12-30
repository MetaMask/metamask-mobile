import { createSelector, createSelectorCreator, lruMemoize } from 'reselect';
import { deepEqual } from 'fast-equals';
import { type CaipChainId } from '@metamask/utils';
import { RootState } from '../reducers';
import {
  DEFAULT_CARD_PROVIDER_ID,
  type CardUnauthenticatedReason,
  type CardControllerState,
  type CardHomeDataError,
  type CardHomeDataStatus,
  type CardLink,
  type CardRedeemWithdrawal,
  type CardCashbackClaim,
} from '../core/Engine/controllers/card-controller/types';
import {
  CardProviderIds,
  FundingAssetStatus,
  type CardHomeData,
  type CardProviderId,
  type CardSignInLink,
} from '../core/Engine/controllers/card-controller/provider-types';
import {
  CardType,
  FundingStatus,
  type CardLocation,
  type CardFundingToken,
  type CardWalletExternalPriorityResponse,
  type DelegationSettingsResponse,
} from '../components/UI/Card/types';
import { toCardFundingToken } from '../components/UI/Card/util/toCardTokenAllowance';
import { buildDelegationTokenList } from '../components/UI/Card/util/buildTokenList';
import { collapseMoneyAccountEntries } from '../components/UI/Card/util/collapseMoneyAccountEntries';
import { isMoneyAccountEntry } from '../components/UI/Card/util/isMoneyAccountEntry';
import {
  isMoneyAccountPriorityEntry,
  resolveReceivingPriorityEntry,
} from '../components/UI/Card/util/redeemDestination';
import {
  getVedaTokenConfig,
  getVedaTokenConfigFromFeatureFlag,
  MONEY_ACCOUNT_DISPLAY_SYMBOL,
  type PremiumVaultTokenConfig,
  type VedaTokenConfig,
} from '../components/UI/Card/util/vedaToken';
import { selectSelectedInternalAccountByScope } from './multichainAccounts/accounts';
import {
  isMoneyAccountDelegatedForCard,
  isAnyMoneyAccountDelegatedForCard,
} from '../core/Engine/controllers/card-controller/utils/moneyAccountCardToken';
import { selectMoneyAccountPremiumVaultConfig } from './featureFlagController/moneyAccount';
import { selectPrimaryMoneyAccount } from './moneyAccountController';
import { selectRemoteFeatureFlags } from './featureFlagController';
import {
  isMoneyAccountFundingChannel,
  resolveImmersveFundingChannel,
  selectCardFeatureFlag,
  selectCardLinkApiEnabled,
  type CardRemoteFeatureFlags,
} from './featureFlagController/card';
import { pickRoutableCardLink } from '../core/Engine/controllers/card-controller/utils/cardLinks';
import { selectMoneyAccountGeoBlockedCountries } from '../components/UI/Money/selectors/featureFlags';
import {
  buildCardResidencyRegion,
  isCardResidencyInBlockedRegions,
} from '../components/UI/Card/util/residency';

/**
 * Selector creator that keeps the previous result reference when the new
 * result is deep-equal. Cheap for small card token lists; avoids cascading
 * re-renders when `cardHomeData` is reassigned with an identical payload.
 */
const createStableListSelector = createSelectorCreator(lruMemoize, {
  resultEqualityCheck: deepEqual,
});

const EMPTY_EXTERNAL_WALLET_PRIORITY: CardWalletExternalPriorityResponse[] = [];
const EMPTY_CARD_FUNDING_TOKENS: CardFundingToken[] = [];

const FUNDING_STATUS_ORDER: Record<FundingStatus, number> = {
  [FundingStatus.Enabled]: 0,
  [FundingStatus.Limited]: 1,
  [FundingStatus.NotEnabled]: 2,
};

/**
 * Deterministic ordering preserved from the previous server-sorted
 * `availableFundingAssets`: tokens with an explicit priority come first
 * (ascending), then everything else by status (Enabled → Limited → NotEnabled).
 */
const sortCardFundingTokens = (
  tokens: CardFundingToken[],
): CardFundingToken[] =>
  [...tokens].sort((a, b) => {
    const aHasPriority = typeof a.priority === 'number' && a.priority > 0;
    const bHasPriority = typeof b.priority === 'number' && b.priority > 0;
    if (aHasPriority && bHasPriority) {
      return (a.priority as number) - (b.priority as number);
    }
    if (aHasPriority) return -1;
    if (bHasPriority) return 1;
    return (
      (FUNDING_STATUS_ORDER[a.fundingStatus] ?? 2) -
      (FUNDING_STATUS_ORDER[b.fundingStatus] ?? 2)
    );
  });

const selectCardControllerState = (state: RootState) =>
  state.engine?.backgroundState?.CardController;

export const selectCardSelectedCountry = createSelector(
  selectCardControllerState,
  (cardState: CardControllerState | undefined) =>
    cardState?.selectedCountry ?? null,
);

export const selectPremiumFirstReorderPending = createSelector(
  selectCardControllerState,
  (cardState: CardControllerState | undefined): string[] =>
    cardState?.premiumFirstReorderPending ?? [],
);

export const selectCardActiveProviderId = createSelector(
  selectCardControllerState,
  (cardState: CardControllerState | undefined) =>
    cardState?.activeProviderId ?? null,
);

/**
 * Funding channel for the selected country. Null when that country is not
 * claimed by Immersve, or its channel does not resolve.
 */
export const selectImmersveFundingChannelForSelectedCountry = createSelector(
  selectRemoteFeatureFlags,
  selectCardSelectedCountry,
  (flags, country) =>
    resolveImmersveFundingChannel(flags as CardRemoteFeatureFlags, country),
);

/**
 * True when the active card provider is Immersve and the selected country's
 * funding channel spends from the Money account.
 */
export const selectImmersveMoneyAccountMode = createSelector(
  selectCardActiveProviderId,
  selectImmersveFundingChannelForSelectedCountry,
  (providerId, channel): boolean =>
    providerId === CardProviderIds.Immersve &&
    isMoneyAccountFundingChannel(channel),
);

export const selectIsCardAuthenticated = createSelector(
  selectCardControllerState,
  (cardState: CardControllerState | undefined) =>
    cardState?.isAuthenticated ?? false,
);

export const selectCardSignInLink = createSelector(
  selectCardControllerState,
  (cardState: CardControllerState | undefined): CardSignInLink | null =>
    (cardState?.signInLink as unknown as CardSignInLink | null) ?? null,
);

export const selectHasCardSignInLink = createSelector(
  selectCardSignInLink,
  (link) => link !== null,
);

export const selectHasCompletedCardMigration = createSelector(
  selectCardSignInLink,
  (link) => link?.status === 'completed',
);

export const selectCardProviderUserId = createSelector(
  selectCardControllerState,
  (cardState: CardControllerState | undefined) =>
    cardState?.providerUserId ?? null,
);

export const selectCardLastUnauthenticatedReason = createSelector(
  selectCardControllerState,
  (
    cardState: CardControllerState | undefined,
  ): CardUnauthenticatedReason | null =>
    cardState?.lastUnauthenticatedReason ?? null,
);

export const selectIsMoneyAccountCardLinkInProgress = createSelector(
  selectCardControllerState,
  (cardState: CardControllerState | undefined) =>
    cardState?.moneyAccountCardLinkInProgress ?? false,
);

export const selectCardRedeemWithdrawal = createSelector(
  selectCardControllerState,
  (cardState: CardControllerState | undefined) =>
    (cardState?.redeemWithdrawal as CardRedeemWithdrawal | null) ?? null,
);

export const selectCardCashbackClaim = createSelector(
  selectCardControllerState,
  (cardState: CardControllerState | undefined) =>
    (cardState?.cashbackClaim as CardCashbackClaim | null) ?? null,
);

const selectSelectedEvmAccount = (state: RootState) =>
  selectSelectedInternalAccountByScope(state)('eip155:0');

/** `null` while card links are off (flag, or a 403 from Card API). */
export const selectCardLinks = createSelector(
  selectCardControllerState,
  selectCardLinkApiEnabled,
  (
    cardState: CardControllerState | undefined,
    cardLinkApiEnabled,
  ): CardLink[] | null =>
    cardLinkApiEnabled && !cardState?.cardLinkApiBlocked
      ? (cardState?.cardLinks ?? null)
      : null,
);

/** `active` wins over `onboarding`; `closed` rows are ignored; ties go to the newest row. */
const selectRoutableCardLink = createSelector(
  selectCardLinks,
  (links): CardLink | null => pickRoutableCardLink(links),
);

export const selectLinkedCardProvider = createSelector(
  selectRoutableCardLink,
  (link): CardProviderId | null => link?.provider ?? null,
);

/** A routable stored link. Off, blocked, or not yet fetched means no card. */
export const selectHasCard = createSelector(
  selectRoutableCardLink,
  (link) => link !== null,
);

export const selectCardUserLocation = createSelector(
  selectCardControllerState,
  (cardState: CardControllerState | undefined): CardLocation | null => {
    const pid = cardState?.activeProviderId ?? DEFAULT_CARD_PROVIDER_ID;
    const provData = cardState?.providerData?.[pid] as
      | { location?: string }
      | undefined;
    return (provData?.location as CardLocation) ?? null;
  },
);

export const selectCardHomeData = createSelector(
  selectCardControllerState,
  (cardState: CardControllerState | undefined): CardHomeData | null =>
    (cardState?.cardHomeData as unknown as CardHomeData | null) ?? null,
);

export const selectCardVerificationStatus = createSelector(
  selectCardHomeData,
  (data): string | null => data?.account?.verificationStatus ?? null,
);

export const selectIsCardVerified = createSelector(
  selectCardVerificationStatus,
  (status) => status === 'VERIFIED',
);

export const selectCardHomeDataStatus = createSelector(
  selectCardControllerState,
  (cardState: CardControllerState | undefined): CardHomeDataStatus =>
    cardState?.cardHomeDataStatus ?? 'idle',
);

export const selectCardHomeDataError = createSelector(
  selectCardControllerState,
  (cardState: CardControllerState | undefined): CardHomeDataError | null =>
    (cardState?.cardHomeDataError as CardHomeDataError | null) ?? null,
);

export const selectCardHomeDataFetchedThisSession = createSelector(
  selectCardControllerState,
  (cardState: CardControllerState | undefined): boolean =>
    cardState?.cardHomeDataFetchedThisSession ?? false,
);

/**
 * Card home data has settled, or this user never fetches it. Logged-out users
 * do not fetch: the dashboard requires a provider session. Verification
 * status is a separate wait: some providers do not report one.
 */
export const selectIsCardHomeDataResolved = createSelector(
  selectCardHomeDataStatus,
  selectCardHomeData,
  selectIsCardAuthenticated,
  (status, cardHomeData, isAuthenticated) =>
    status === 'success' || cardHomeData !== null || !isAuthenticated,
);

export const selectIsCardStateResolved = createSelector(
  selectIsCardHomeDataResolved,
  selectCardVerificationStatus,
  selectIsCardAuthenticated,
  selectHasCard,
  (homeDataResolved, verificationStatus, isAuthenticated, hasCard) =>
    (homeDataResolved && (!isAuthenticated || verificationStatus !== null)) ||
    (!isAuthenticated && !hasCard),
);

export const selectMoneyAccountVedaTokenConfig = createSelector(
  selectCardFeatureFlag,
  selectImmersveMoneyAccountMode,
  selectImmersveFundingChannelForSelectedCountry,
  (
    cardFeatureFlag,
    isImmersveMoneyAccountMode,
    channel,
  ): VedaTokenConfig | null => {
    if (isImmersveMoneyAccountMode && isMoneyAccountFundingChannel(channel)) {
      return {
        caipChainId: channel.caipChainId,
        address: channel.tokenAddress,
        decimals: channel.decimals,
        delegationContract: channel.spenderAddress,
      };
    }
    return getVedaTokenConfigFromFeatureFlag(cardFeatureFlag?.chains);
  },
);

/** Premium vault share token (pvmUSD), from the premium vault remote flag. */
export const selectMoneyAccountPremiumTokenConfig = createSelector(
  selectMoneyAccountPremiumVaultConfig,
  (vault): PremiumVaultTokenConfig | null => {
    if (!vault?.boringVault || !vault.chainId) {
      return null;
    }
    try {
      return {
        address: vault.boringVault,
        caipChainId: `eip155:${BigInt(vault.chainId).toString()}`,
      };
    } catch {
      return null;
    }
  },
);

export const selectCardCountryOfResidence = createSelector(
  selectCardHomeData,
  (data): string | null => data?.account?.countryOfResidence ?? null,
);

export const selectCardSupportRegion = createSelector(
  selectCardHomeData,
  selectCardCountryOfResidence,
  (data, countryOfResidence): string | null =>
    countryOfResidence ?? data?.supportRegion ?? null,
);

export const selectCardUsState = createSelector(
  selectCardHomeData,
  (data): string | null => data?.account?.usState ?? null,
);

export const selectCardResidencyRegion = createSelector(
  selectCardCountryOfResidence,
  selectCardUsState,
  (countryOfResidence, usState): string | null =>
    buildCardResidencyRegion(countryOfResidence, usState),
);

const selectCardResidencyBlockedRegions = (state: RootState): string[] =>
  selectMoneyAccountGeoBlockedCountries(state);

export const selectIsCardResidencyBlocked = createSelector(
  selectCardResidencyRegion,
  selectCardResidencyBlockedRegions,
  (residencyRegion, blockedRegions): boolean =>
    isCardResidencyInBlockedRegions(residencyRegion, blockedRegions),
);

const toFundingTokenWithVaultContext = (
  asset: Parameters<typeof toCardFundingToken>[0],
  vedaConfig: VedaTokenConfig | null,
  premiumConfig: PremiumVaultTokenConfig | null,
): CardFundingToken => {
  const isMoneyAccount =
    asset.fundingSourceType === 'moneyAccount' ||
    isMoneyAccountEntry(
      {
        address: asset.address,
        stagingTokenAddress: asset.stagingTokenAddress,
        caipChainId: asset.chainId,
        symbol: asset.symbol,
      },
      vedaConfig,
      premiumConfig,
    );
  return toCardFundingToken(
    asset,
    isMoneyAccount,
    isMoneyAccount ? MONEY_ACCOUNT_DISPLAY_SYMBOL : undefined,
  );
};

export const selectHasMetalCard = createSelector(
  selectCardHomeData,
  (data): boolean => data?.card?.type === CardType.METAL,
);

export const selectCardPrimaryToken = createStableListSelector(
  selectCardHomeData,
  selectMoneyAccountVedaTokenConfig,
  selectMoneyAccountPremiumTokenConfig,
  (data, vedaConfig, premiumConfig): CardFundingToken | null =>
    data?.primaryFundingAsset
      ? toFundingTokenWithVaultContext(
          data.primaryFundingAsset,
          vedaConfig,
          premiumConfig,
        )
      : null,
);

/**
 * Card tokens visible to the user, scoped to the currently selected EVM
 * account. Inactive placeholders are synthesized at projection time from
 * `delegationSettings`, which is why account switches do not require a refetch.
 */
export const selectCardAvailableTokens = createStableListSelector(
  selectCardHomeData,
  selectSelectedEvmAccount,
  selectCardFeatureFlag,
  selectMoneyAccountVedaTokenConfig,
  selectMoneyAccountPremiumTokenConfig,
  selectIsCardResidencyBlocked,
  (
    data,
    selectedAccount,
    cardFeatureFlag,
    vedaConfig,
    premiumConfig,
    isResidencyBlocked,
  ): CardFundingToken[] => {
    const currentAddress = selectedAccount?.address;
    const currentAddressLower = currentAddress?.toLowerCase();
    const fundingAssets = data?.fundingAssets ?? [];
    const delegationSettings = data?.delegationSettings ?? null;

    const realEntries = fundingAssets
      .filter((asset) => {
        if (!currentAddressLower) return true;
        // Active/Limited: shown for any linked wallet.
        if (
          asset.status === FundingAssetStatus.Active ||
          asset.status === FundingAssetStatus.Limited
        ) {
          return true;
        }
        // Inactive: only shown for the current wallet to avoid duplicate rows.
        const assetWallet = asset.walletAddress?.toLowerCase();
        return !assetWallet || assetWallet === currentAddressLower;
      })
      .map((asset) =>
        toFundingTokenWithVaultContext(asset, vedaConfig, premiumConfig),
      );

    if (!currentAddress) {
      return realEntries.length === 0
        ? EMPTY_CARD_FUNDING_TOKENS
        : collapseMoneyAccountEntries(realEntries);
    }

    const currentWalletTokenKeys = new Set(
      realEntries
        .filter((t) => t.walletAddress?.toLowerCase() === currentAddressLower)
        .map((t) => `${t.address?.toLowerCase()}-${t.caipChainId}`),
    );

    const placeholders = buildDelegationTokenList({
      delegationSettings,
      enforceSupportList: true,
      getSupportedTokensByChainId: (chainId) =>
        (cardFeatureFlag?.chains?.[chainId]?.tokens ?? [])
          .filter((t) => t?.enabled !== false)
          .map((t) => ({
            address: t.address ?? undefined,
            symbol: t.symbol ?? undefined,
            name: t.name ?? undefined,
          })),
    })
      .filter(
        (placeholder) =>
          !currentWalletTokenKeys.has(
            `${placeholder.address?.toLowerCase()}-${placeholder.caipChainId}`,
          ),
      )
      .map((placeholder) => ({
        ...placeholder,
        walletAddress: currentAddress,
        isMoneyAccountEntry: isMoneyAccountEntry(
          placeholder,
          vedaConfig,
          premiumConfig,
        ),
      }))
      .filter(
        (placeholder) =>
          !isResidencyBlocked || !placeholder.isMoneyAccountEntry,
      );

    const combined = [...realEntries, ...placeholders];
    if (combined.length === 0) {
      return EMPTY_CARD_FUNDING_TOKENS;
    }
    return collapseMoneyAccountEntries(sortCardFundingTokens(combined));
  },
);

export const selectCardFundingTokens = createStableListSelector(
  selectCardHomeData,
  selectMoneyAccountVedaTokenConfig,
  selectMoneyAccountPremiumTokenConfig,
  (data, vedaConfig, premiumConfig): CardFundingToken[] => {
    const assets = data?.fundingAssets ?? [];
    if (assets.length === 0) {
      return EMPTY_CARD_FUNDING_TOKENS;
    }
    return assets.map((asset) =>
      toFundingTokenWithVaultContext(asset, vedaConfig, premiumConfig),
    );
  },
);

export const selectCardExternalWalletPriority = createSelector(
  selectCardHomeData,
  (data): CardWalletExternalPriorityResponse[] =>
    data?.externalWalletPriority ?? EMPTY_EXTERNAL_WALLET_PRIORITY,
);

export const selectCardDelegationSettings = createSelector(
  selectCardHomeData,
  (data): DelegationSettingsResponse | null => data?.delegationSettings ?? null,
);

export const selectCardRedemptionDestinationIsMoneyAccount = createSelector(
  selectCardExternalWalletPriority,
  selectMoneyAccountVedaTokenConfig,
  selectCardDelegationSettings,
  selectIsCardResidencyBlocked,
  selectPrimaryMoneyAccount,
  (
    priorities,
    vedaConfig,
    delegationSettings,
    isResidencyBlocked,
    primaryMoneyAccount,
  ): boolean => {
    const top = resolveReceivingPriorityEntry(priorities);
    const resolvedVedaConfig =
      vedaConfig ?? getVedaTokenConfig(delegationSettings);
    return top
      ? isMoneyAccountPriorityEntry(top, resolvedVedaConfig)
      : !isResidencyBlocked && Boolean(primaryMoneyAccount);
  },
);

export const selectCardDelegationToken = createSelector(
  [
    selectCardHomeData,
    selectSelectedEvmAccount,
    selectCardFeatureFlag,
    selectMoneyAccountVedaTokenConfig,
    selectMoneyAccountPremiumTokenConfig,
    (
      _state: RootState,
      params: { caipChainId?: CaipChainId; symbol?: string },
    ) => params.caipChainId,
    (
      _state: RootState,
      params: { caipChainId?: CaipChainId; symbol?: string },
    ) => params.symbol,
  ],
  (
    data,
    selectedAccount,
    cardFeatureFlag,
    vedaConfig,
    premiumConfig,
    caipChainId,
    symbol,
  ): CardFundingToken | null => {
    if (!caipChainId || !symbol) {
      return null;
    }
    const target = symbol.toUpperCase();

    const realAsset = (data?.fundingAssets ?? []).find(
      (asset) =>
        asset.chainId === caipChainId && asset.symbol?.toUpperCase() === target,
    );
    if (realAsset) {
      return toFundingTokenWithVaultContext(
        realAsset,
        vedaConfig,
        premiumConfig,
      );
    }

    const placeholder = buildDelegationTokenList({
      delegationSettings: data?.delegationSettings ?? null,
      getSupportedTokensByChainId: (chainId) =>
        (cardFeatureFlag?.chains?.[chainId]?.tokens ?? []).map((t) => ({
          address: t.address ?? undefined,
          symbol: t.symbol ?? undefined,
          name: t.name ?? undefined,
        })),
    }).find(
      (token) =>
        token.caipChainId === caipChainId &&
        token.symbol?.toUpperCase() === target,
    );

    if (!placeholder) return null;
    if (!selectedAccount?.address) return placeholder;

    return {
      ...placeholder,
      walletAddress: selectedAccount.address,
      isMoneyAccountEntry: isMoneyAccountEntry(
        placeholder,
        vedaConfig,
        premiumConfig,
      ),
    };
  },
);

/**
 * Returns `true` when the primary Money Account is already delegated for
 * card spending (Monad USDC funding row with allowance not `NotEnabled`).
 *
 * Source of truth for the "this Money Account is already linked to the
 * card" signal — used by the Money feature to suppress the "Link card"
 * CTA and by `useMoneyAccountCardLinkage` to make `canLink` fail closed
 * for already-delegated users.
 */
export const selectIsMoneyAccountDelegatedForCard = createSelector(
  selectCardFundingTokens,
  selectPrimaryMoneyAccount,
  selectMoneyAccountVedaTokenConfig,
  selectMoneyAccountPremiumTokenConfig,
  (fundingTokens, primaryMoneyAccount, vedaConfig, premiumConfig): boolean =>
    isMoneyAccountDelegatedForCard({
      fundingTokens,
      moneyAccountAddress: primaryMoneyAccount?.address,
      vedaConfig,
      premiumConfig,
    }),
);

export const selectIsAnyMoneyAccountDelegatedForCard = createSelector(
  selectCardFundingTokens,
  selectMoneyAccountVedaTokenConfig,
  selectMoneyAccountPremiumTokenConfig,
  (fundingTokens, vedaConfig, premiumConfig): boolean =>
    isAnyMoneyAccountDelegatedForCard({
      fundingTokens,
      vedaConfig,
      premiumConfig,
    }),
);
