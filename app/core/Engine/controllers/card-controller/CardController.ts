import { BaseController, type StateMetadata } from '@metamask/base-controller';
import { parseCaipChainId } from '@metamask/utils';
import { bytesToHex, numberToHex, type Hex } from '@metamask/byte-utils';
import type { Json } from '@metamask/type-utils';
import { KeyringTypes } from '@metamask/keyring-controller';
import {
  TransactionType,
  type TransactionMeta,
} from '@metamask/transaction-controller';
import Logger from '../../../../util/Logger';
import {
  annotateTrace,
  trace,
  TraceName,
  TraceOperation,
} from '../../../../util/trace';
import { MetaMetricsEvents } from '../../../Analytics';
import { AnalyticsEventBuilder } from '../../../../util/analytics/AnalyticsEventBuilder';
import { analytics } from '../../../../util/analytics/analytics';
import type { IMetaMetricsEvent } from '../../../../util/analytics/analytics.types';
import ReduxService from '../../../redux';
import type { RootState } from '../../../../reducers';
import { getGasFeesSponsoredNetworkEnabled } from '../../../../selectors/featureFlagController/gasFeesSponsored';
import {
  selectMoneyAccountPremiumVaultConfig,
  selectMoneyAccountVaultConfig,
} from '../../../../selectors/featureFlagController/moneyAccount';
import {
  CARD_CONTROLLER_NAME,
  DEFAULT_CARD_PROVIDER_ID,
  type CardUnauthenticatedReason,
  type CardControllerMessenger,
  type CardControllerState,
  type CardHomeDataError,
  type CardHomeDataErrorReason,
  type CardRedeemWithdrawal,
  type CardRedeemWithdrawalError,
  type CardAccountLookupCacheEntry,
  type CardRedeemWithdrawalErrorReason,
  type CardLink,
  type CardLinkWriteBody,
  type CardLinkWriteStatus,
  type CardSha256,
  type FetchCardHomeDataOptions,
} from './types';
import type {
  CardLocation,
  CardNetwork,
} from '../../../../components/UI/Card/types';
import {
  CardLinkageInProgressError,
  CardRedeemWithdrawalInProgressError,
  CardProviderError,
  CardProviderErrorCode,
  CardStatus,
  emptyCardHomeData,
  type ApplePayProvisioningParams,
  type CardAuthSession,
  type CardAuthResult,
  type CardAuthStep,
  type CardAuthTokens,
  type CardCredentials,
  type CardContactDetails,
  type CardCreateResult,
  type CardDetails,
  type CardFundingAsset,
  type CardFundingSourceResult,
  type CardHomeData,
  type CardInitiateAuthOptions,
  type CardProviderCapabilities,
  type CardDetailsView,
  type CardSecureView,
  type CardSecureViewParams,
  type CardSensitiveDetails,
  type CardSignInLink,
  type CardSignInLinkStage,
  type CardSignInOption,
  type CardSignInResolution,
  type CardSpendingPrerequisitesParams,
  type CardSpendingPrerequisitesResult,
  type CashbackWalletResponse,
  type CashbackWithdrawEstimationResponse,
  type CashbackWithdrawParams,
  type CashbackWithdrawResponse,
  type CardTransactionDetails,
  type CardTransactionListParams,
  type CardTransactionPage,
  type CreditWalletResponse,
  type CreditWithdrawEstimationResponse,
  type CreditWithdrawParams,
  type CreditWithdrawResponse,
  type CompleteMoneyAccountLinkParams,
  type DelegationChallengeResponse,
  type FundingApprovalParams,
  type PrepareMoneyAccountLinkParams,
  type ICardProvider,
  isCardAuthTokenError,
  CardProviderIds,
  type CardProviderId,
  type RedeemWalletMode,
  type UserResponse,
} from './provider-types';
import { CardTokenStore } from './CardTokenStore';
import { CardOnboardingStore } from './CardOnboardingStore';
import { resetCardState } from '../../../redux/slices/card';
import { isEthAccount } from '../../../Multichain/utils';
import { pickPrimaryFromReordered, reorderAssets } from './utils/assetPriority';
import { latestByUpdatedAt, pickRoutableCardLink } from './utils/cardLinks';
import { encodeErc20ApproveCalldata } from './utils/encodeErc20ApproveCalldata';
import { resolveMoneyAccountCardToken } from './utils/moneyAccountCardToken';
import {
  BaanxVaultCurrency,
  receiptConfirmsApprovals,
  resolveBaanxVaultTokens,
} from './utils/baanxVaultTokens';
import {
  MoneyAccountVault,
  observeApprovalTransaction,
  partitionMoneyAccountApprovals,
  validateMoneyAccountApprovalTargets,
  type ConfirmedMoneyAccountApproval,
  type MoneyAccountApprovalTarget,
} from './utils/moneyAccountVaultApprovals';
import {
  awaitTransactionConfirmed,
  type AwaitTransactionConfirmedMessenger,
} from './utils/awaitTransactionConfirmed';
import {
  awaitExternalTransactionReceipt,
  ExternalTransactionMonitorCancelledError,
  ExternalTransactionReceiptTimeoutError,
  ExternalTransactionRevertedError,
} from './utils/awaitExternalTransactionReceipt';
import { capRedeemAmount } from './utils/redeemAmount';
import {
  areAddressesEqual,
  safeToChecksumAddress,
} from '../../../../util/address';
import { toTokenMinimalUnit } from '../../../../util/number/bigint';
import TransactionTypes from '../../../../core/TransactionTypes';
import {
  readCardLinkApiEnabled,
  readCardOrangeAdmission,
  readCardUkMigrationSignInRoutingEnabled,
  resolveCardProviderForCountry,
  FALLBACK_CARD_PROVIDER_ID,
} from '../../../../selectors/featureFlagController/card';
import {
  mayStartCardOrangeWork,
  type CardOrangeWork,
  type CardOrangeServerAdmission,
} from './cardOrangeWork';
import type { SubscriptionStatus } from '@metamask/subscription-controller';
import {
  ImmersveProvider,
  type CardResumeInfo,
} from './providers/ImmersveProvider';
import {
  CARD_LINK_CLIENT_NOT_ALLOWED,
  CardService,
  getCardApiErrorBodyCode,
  type CardFundingStatus,
} from './services/CardService';
import { CardApiError } from './services/BaanxService';
import type { CardApiSupportedRegionsResponse } from './services/card-supported-regions.types';
import { cardNetworkInfos } from '../../../../components/UI/Card/constants';
import { safeFormatChainIdToHex } from '../../../../components/UI/Card/util/safeFormatChainIdToHex';

const CARD_HOME_DATA_FRESH_MS = 1000 * 60;
const ACCOUNT_LOOKUP_MISS_TTL_MS = 24 * 60 * 60 * 1000;
const ACCOUNT_LOOKUP_TIMEOUT_MS = 2000;
const CARD_LINKS_FRESH_MS = 24 * 60 * 60 * 1000;
const CARD_LINKS_FETCH_ATTEMPTS = 3;
const CARD_LINK_FIELD_MAX_LENGTH = 128;

type RedeemFailureStage = 'estimation' | 'submit' | 'on_chain';

const bucketRedeemAmount = (amount: string): string => {
  const n = Number.parseFloat(amount);
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n < 1) return '<1';
  if (n < 10) return '1-10';
  if (n < 100) return '10-100';
  if (n < 1000) return '100-1000';
  return '1000+';
};

interface CardLinkWriteFields {
  address?: string;
  providerCardholderId?: string;
  promptWalletProof?: boolean;
}

const HARDWARE_KEYRING_TYPES = new Set<string>([
  'Ledger Hardware',
  'QR Hardware Wallet Device',
  'Trezor Hardware',
  'Lattice Hardware',
  'OneKey Hardware',
]);

function profileIdFromBearer(token: string): string | undefined {
  const segment = token.split('.')[1];
  if (!segment) return undefined;
  try {
    const json = JSON.parse(
      Buffer.from(segment, 'base64url').toString('utf8'),
    ) as { sub?: unknown };
    return typeof json.sub === 'string' && json.sub ? json.sub : undefined;
  } catch {
    return undefined;
  }
}

function cardLinkProofMessage(
  profileId: string,
  address: string,
  issuedAt: string,
): string {
  const bare = address.includes(':')
    ? address.slice(address.lastIndexOf(':') + 1)
    : address;
  return [
    'MetaMask Card link',
    `Profile: ${profileId.toLowerCase()}`,
    `Address: ${bare.toLowerCase()}`,
    `Issued at: ${issuedAt}`,
  ].join('\n');
}

const isValidCardLinkField = (value: string | undefined): value is string =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= CARD_LINK_FIELD_MAX_LENGTH;

const resolveRedeemPollingChainId = (network?: string): string | undefined => {
  const info = network ? cardNetworkInfos[network as CardNetwork] : undefined;
  return info?.caipChainId
    ? safeFormatChainIdToHex(info.caipChainId)
    : undefined;
};

const metadata: StateMetadata<CardControllerState> = {
  selectedCountry: {
    persist: true,
    includeInDebugSnapshot: true,
    includeInStateLogs: true,
    usedInUi: true,
  },
  activeProviderId: {
    persist: true,
    includeInDebugSnapshot: true,
    includeInStateLogs: true,
    usedInUi: true,
  },
  isAuthenticated: {
    persist: true,
    includeInDebugSnapshot: true,
    includeInStateLogs: true,
    usedInUi: true,
  },
  providerUserId: {
    persist: false,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: true,
  },
  lastUnauthenticatedReason: {
    persist: false,
    includeInDebugSnapshot: true,
    includeInStateLogs: true,
    usedInUi: true,
  },
  providerData: {
    persist: true,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: false,
  },
  cardHomeData: {
    persist: true,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: true,
  },
  cardHomeDataAddress: {
    persist: true,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: false,
  },
  cardHomeDataStatus: {
    persist: true,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: true,
  },
  cardHomeDataError: {
    persist: true,
    includeInDebugSnapshot: true,
    includeInStateLogs: true,
    usedInUi: true,
  },
  cardHomeDataFetchedThisSession: {
    persist: false,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: true,
  },
  moneyAccountCardLinkInProgress: {
    persist: false,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: true,
  },
  redeemWithdrawal: {
    persist: false,
    includeInDebugSnapshot: false,
    includeInStateLogs: true,
    usedInUi: true,
  },
  cashbackClaim: {
    persist: false,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: true,
  },
  signInLink: {
    persist: true,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: true,
  },
  accountLookupCache: {
    persist: true,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: false,
  },
  cardLinks: {
    persist: true,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: true,
  },
  cardLinksFetchedAt: {
    persist: true,
    includeInDebugSnapshot: true,
    includeInStateLogs: true,
    usedInUi: false,
  },
  cardLinkApiBlocked: {
    persist: false,
    includeInDebugSnapshot: true,
    includeInStateLogs: true,
    usedInUi: true,
  },
  premiumFirstReorderPending: {
    persist: true,
    includeInDebugSnapshot: false,
    includeInStateLogs: false,
    usedInUi: true,
  },
};

export const defaultCardControllerState: CardControllerState = {
  selectedCountry: null,
  activeProviderId: DEFAULT_CARD_PROVIDER_ID,
  isAuthenticated: false,
  providerUserId: null,
  lastUnauthenticatedReason: null,
  providerData: {},
  cardHomeData: null,
  cardHomeDataAddress: null,
  cardHomeDataStatus: 'idle',
  cardHomeDataError: null,
  cardHomeDataFetchedThisSession: false,
  moneyAccountCardLinkInProgress: false,
  redeemWithdrawal: null,
  cashbackClaim: null,
  signInLink: null,
  accountLookupCache: {},
  cardLinks: null,
  cardLinksFetchedAt: null,
  cardLinkApiBlocked: false,
  premiumFirstReorderPending: [],
};

/**
 * CardController manages the MetaMask Card feature state.
 *
 * This is a thin coordination layer that will eventually delegate
 * to provider implementations. For now it owns the persisted state
 * (country, provider, auth status) and syncs it to Redux via the
 * standard Engine batcher.
 */
export class CardController extends BaseController<
  typeof CARD_CONTROLLER_NAME,
  CardControllerState,
  CardControllerMessenger
> {
  private readonly providers: Partial<Record<CardProviderId, ICardProvider>>;
  private readonly cardService: CardService;
  private currentSession: CardAuthSession | null = null;
  private refreshPromise: Promise<CardAuthTokens | null> | null = null;
  private fetchCardHomeDataPromise: Promise<void> | null = null;
  private fetchGeneration = 0;
  private redeemGeneration = 0;
  private previousEvmAddress: string | null = null;
  private resetInProgress = false;
  #migrationInProgress = false;
  #lastFetchedAt = 0;
  /** In-flight fetch is a silent revalidation. Instance state, not a local, so a joined forced call can clear it. */
  #silentRevalidation = false;
  readonly #sha256: CardSha256;
  readonly #isBasicFunctionalityEnabled: () => boolean;
  #cardLinksFetchPromise: Promise<void> | null = null;
  #cardLinkBackfillPromise: Promise<void> | null = null;
  /** Providers whose backfill was rejected this session. A failure stays out, so the next trigger retries. */
  #cardLinkBackfillAttempted = new Set<CardProviderId>();
  #cardLinksGeneration = 0;
  #cardLinksWriteRevision = 0;
  #cardLinkWriteQueues: Partial<Record<CardProviderId, Promise<unknown>>> = {};

  constructor({
    messenger,
    state,
    providers,
    cardService,
    sha256,
    isBasicFunctionalityEnabled,
  }: {
    messenger: CardControllerMessenger;
    state?: Partial<CardControllerState>;
    providers: Partial<Record<CardProviderId, ICardProvider>>;
    cardService: CardService;
    sha256: CardSha256;
    isBasicFunctionalityEnabled: () => boolean;
  }) {
    super({
      name: CARD_CONTROLLER_NAME,
      messenger,
      metadata,
      state: {
        ...defaultCardControllerState,
        ...state,
      },
    });
    this.providers = providers;
    this.cardService = cardService;
    this.#sha256 = sha256;
    this.#isBasicFunctionalityEnabled = isBasicFunctionalityEnabled;
    // The logged-out dashboard used to persist an on-chain snapshot. Drop it
    // on the first start after that screen is gone, and on every later start
    // while signed out so a restored cache cannot render a balance.
    this.#clearLoggedOutCardHomeSnapshot();
    try {
      this.previousEvmAddress = this.#getSelectedEvmAddress();
      this.#discardCardHomeDataFromOtherAccount(this.previousEvmAddress);
    } catch {
      this.previousEvmAddress = null;
    }
    this.#subscribeToEvents();
  }

  #clearLoggedOutCardHomeSnapshot(): void {
    if (this.state.isAuthenticated) return;
    if (
      this.state.cardHomeData === null &&
      this.state.cardHomeDataAddress === null &&
      this.state.cardHomeDataError === null &&
      this.state.cardHomeDataStatus === 'idle'
    ) {
      return;
    }

    this.update((s) => {
      s.cardHomeData = null;
      s.cardHomeDataAddress = null;
      s.cardHomeDataError = null;
      s.cardHomeDataStatus = 'idle';
    });
  }

  /**
   * A cold start under a different account never looks like a switch, since
   * `previousEvmAddress` is seeded from it — and a non-cardholder never fetches
   * either, so nothing else would clear the restored cache.
   *
   * Only a known mismatch is discarded: a cache predating this field has no
   * address and cannot revalidate silently, so a visible fetch replaces it.
   */
  #discardCardHomeDataFromOtherAccount(selectedAddress: string | null): void {
    if (this.state.cardHomeData === null) return;

    const { cardHomeDataAddress } = this.state;
    if (cardHomeDataAddress === null) return;

    const belongsToSelectedAccount =
      selectedAddress !== null &&
      areAddressesEqual(cardHomeDataAddress, selectedAddress);
    if (belongsToSelectedAccount) return;

    this.update((s) => {
      s.cardHomeData = null;
      s.cardHomeDataAddress = null;
      s.cardHomeDataStatus = 'idle';
      s.cardHomeDataError = null;
    });
  }

  #subscribeToEvents(): void {
    this.messenger.subscribe('AuthenticationController:profileSignIn', () => {
      if (this.resetInProgress) return;
      // Pairing can change the canonical profile, so a cached read is stale.
      this.#fetchCardLinksWithLogging('#onProfileSignIn/fetchCardLinks', {
        force: true,
      });
    });

    // isSignedIn is persisted, so this runs on the change to signed in: the
    // first sign-in after an SRP import, or a sign-in after a sign-out.
    // Forced, because a wallet reset can leave the previous wallet's cached
    // links behind when its Card cleanup does not run.
    this.messenger.subscribe(
      'AuthenticationController:stateChange',
      (isSignedIn: boolean) => {
        if (isSignedIn && !this.resetInProgress) {
          this.#fetchCardLinksWithLogging('#onSignIn/fetchCardLinks', {
            force: true,
          });
        }
      },
      (state) => state.isSignedIn,
    );

    this.messenger.subscribe('KeyringController:unlock', () => {
      if (this.resetInProgress) return;
      // Restore publishes unlock before the new keyrings are in state, and
      // the bearer token cannot be resolved until an HD keyring is there.
      if (this.#hasHdKeyring()) {
        this.#fetchCardLinksWithLogging('#onUnlock/fetchCardLinks');
      }
      this.validateAndRefreshSession()
        .then(({ isAuthenticated }) => {
          if (isAuthenticated && !this.resetInProgress) {
            this.#fetchCardHomeDataWithLogging('#onUnlock/fetchCardHomeData');
          }
        })
        .catch((error) =>
          Logger.error(error as Error, {
            tags: { feature: 'card' },
            context: { name: 'CardController', data: { method: '#onUnlock' } },
          }),
        );
    });

    // Account added or removed, or the selected group changed. Membership
    // alone misses a pure selection switch.
    this.messenger.subscribe(
      'AccountTreeController:stateChange',
      (_key: string) => {
        if (this.resetInProgress) return;
        this.#handleAccountSwitch();
        this.#invalidateNotFoundLookupCache();
      },
      (state) =>
        [
          state.selectedAccountGroup ?? '',
          Object.values(state.accountTree?.wallets ?? {})
            .flatMap((wallet) =>
              Object.values(wallet.groups ?? {}).flatMap(
                (group) => group.accounts ?? [],
              ),
            )
            .sort((left, right) => left.localeCompare(right))
            .join(','),
        ].join('|'),
    );

    this.messenger.subscribe(
      'RemoteFeatureFlagController:stateChange',
      (_cardFeatureKey: string) => {
        if (this.resetInProgress) return;
        this.#handleCardFeatureFlagChange();
      },
      (state) => JSON.stringify(state.remoteFeatureFlags?.cardFeature ?? {}),
    );

    this.messenger.subscribe(
      'RemoteFeatureFlagController:stateChange',
      (_cardLinkApiKey: string) => {
        // Keyrings are empty while locked and before onboarding, so the
        // bearer token cannot be resolved yet. The next unlock or sign-in reads.
        if (this.resetInProgress || !this.#hasHdKeyring()) return;
        this.#fetchCardLinksWithLogging('#onCardLinkApiFlagChange');
      },
      (state) => JSON.stringify(state.remoteFeatureFlags?.cardLinkApi ?? null),
    );
  }

  #fetchCardHomeDataWithLogging(
    method: string,
    options: FetchCardHomeDataOptions = {},
  ): void {
    this.fetchCardHomeData(options).catch((error) =>
      Logger.error(error as Error, {
        tags: { feature: 'card' },
        context: {
          name: 'CardController',
          data: { method },
        },
      }),
    );
  }

  #invalidateAndClear(): void {
    this.invalidateFetch();
    this.update((s) => {
      s.cardHomeData = null;
      s.cardHomeDataAddress = null;
      s.cardHomeDataStatus = 'idle';
      s.cardHomeDataError = null;
    });
  }

  #handleAccountSwitch(): void {
    const currentAddress = this.#getSelectedEvmAddress();

    if (currentAddress !== this.previousEvmAddress) {
      this.previousEvmAddress = currentAddress;
      this.#invalidateAndClear();
    }
  }

  #handleCardFeatureFlagChange(): void {
    const currentAddress = this.#getSelectedEvmAddress();
    if (!currentAddress) return;

    this.#invalidateAndClear();
  }

  /**
   * Records the user's pre-authentication location selection.
   * Written to providerData[activeProviderId].location — the same field
   * selectCardUserLocation reads, validateAndRefreshSession() overwrites
   * from tokens on unlock, and logout() clears.
   */
  setUserLocation(location: CardLocation): void {
    const pid = this.state.activeProviderId;
    if (!pid) return;
    this.update((s) => {
      (s.providerData as unknown as Record<string, Record<string, string>>)[
        pid
      ] = {
        ...((
          s.providerData as unknown as Record<string, Record<string, string>>
        )[pid] ?? {}),
        location,
      };
    });
  }

  setSelectedCountry(country: string): void {
    const providerId = this.#resolveProviderForCountry(country);
    const providerChanged =
      Boolean(providerId) && providerId !== this.state.activeProviderId;

    this.update((s) => {
      s.selectedCountry = country;
      if (providerId) {
        s.activeProviderId = providerId;
      }
    });

    if (providerChanged) {
      this.#invalidateAndClear();
    }
  }

  #resolveProviderForCountry(country: string): CardProviderId {
    const featureState = this.messenger.call(
      'RemoteFeatureFlagController:getState',
    );

    return resolveCardProviderForCountry(
      featureState.remoteFeatureFlags,
      country,
    );
  }

  // -- Card links --

  /**
   * Rechecks remote flags, Basic Functionality, and card-api before new
   * Orange work. A closed flag or disabled Basic Functionality skips the
   * network. Card Links keeps its own switch. An unavailable or malformed
   * admission defers the work. Standard links do not call this.
   */
  async resolveCardOrangeWork(params: {
    work: CardOrangeWork;
    subscriptionStatus?: SubscriptionStatus;
  }): Promise<boolean> {
    const providerId = this.state.activeProviderId;
    if (!providerId) {
      return false;
    }
    try {
      const { remoteFeatureFlags } = this.messenger.call(
        'RemoteFeatureFlagController:getState',
      );
      if (!readCardOrangeAdmission(remoteFeatureFlags, providerId)) {
        return false;
      }
      if (!this.#isBasicFunctionalityEnabled()) {
        return false;
      }
      const server: CardOrangeServerAdmission = await this.#withCardLinkBearer(
        async (token) => this.cardService.getOrangeAdmission(providerId, token),
      );
      return mayStartCardOrangeWork({
        work: params.work,
        subscriptionStatus: params.subscriptionStatus,
        server,
      });
    } catch {
      return false;
    }
  }

  #isCardLinkApiEnabled(): boolean {
    if (this.state.cardLinkApiBlocked) return false;
    try {
      if (!this.#isBasicFunctionalityEnabled()) return false;
      const { remoteFeatureFlags } = this.messenger.call(
        'RemoteFeatureFlagController:getState',
      );
      return readCardLinkApiEnabled(remoteFeatureFlags);
    } catch {
      return false;
    }
  }

  async #withCardLinkBearer<T>(
    call: (bearerToken: string) => Promise<T>,
  ): Promise<T> {
    // No argument: an entropy-source ID returns another profile's token.
    const getToken = () =>
      this.messenger.call('AuthenticationController:getBearerToken');
    const token = await getToken();
    try {
      return await call(token);
    } catch (error) {
      if (!(error instanceof CardApiError) || error.statusCode !== 401) {
        throw error;
      }
      // getBearerToken returns the cached session until it is near expiry, so a
      // rejected token comes back unchanged unless the session is invalidated.
      let next = await getToken();
      if (next === token) {
        await this.messenger.call(
          'AuthenticationController:refreshCanonicalProfileId',
        );
        next = await getToken();
      }
      return await call(next);
    }
  }

  #handleCardLinkError(error: unknown, method: string): void {
    if (
      error instanceof CardApiError &&
      error.statusCode === 403 &&
      getCardApiErrorBodyCode(error) === CARD_LINK_CLIENT_NOT_ALLOWED
    ) {
      this.update((s) => {
        s.cardLinkApiBlocked = true;
      });
      return;
    }
    // Offline and timeouts are expected at this volume; not worth a Sentry event.
    if (
      error instanceof CardApiError &&
      (error.statusCode === 0 || error.statusCode === 408)
    ) {
      return;
    }
    Logger.error(error as Error, {
      tags: { feature: 'card', operation: 'cardLinks' },
      context: {
        name: 'CardController',
        data: {
          method,
          statusCode: error instanceof CardApiError ? error.statusCode : null,
        },
      },
    });
  }

  #fetchCardLinksWithLogging(
    method: string,
    options?: { force?: boolean },
  ): void {
    this.fetchCardLinks(options).catch((error) =>
      Logger.error(error as Error, {
        tags: { feature: 'card' },
        context: { name: 'CardController', data: { method } },
      }),
    );
  }

  #hasHdKeyring(): boolean {
    try {
      const { keyrings } = this.messenger.call('KeyringController:getState');
      return keyrings.some((keyring) => keyring.type === KeyringTypes.hd);
    } catch {
      return false;
    }
  }

  /**
   * Reference card-api issues for a new Baanx registration, sent as
   * `userExternalId` at email verification. Undefined on any failure: the
   * caller then sends no `userExternalId`.
   */
  async getBaanxRegistrationReference(): Promise<string | undefined> {
    if (!this.#isCardLinkApiEnabled()) return undefined;
    try {
      return await this.#withCardLinkBearer(async (token) =>
        this.cardService.postBaanxRegistration(token),
      );
    } catch (error) {
      this.#handleCardLinkError(error, 'getBaanxRegistrationReference');
      return undefined;
    }
  }

  /**
   * The server's view of whether this card has landed on its vault.
   * Null when the read fails, so the home screen stays quiet.
   */
  async getCardFundingStatus(): Promise<CardFundingStatus | null> {
    try {
      return await this.#withCardLinkBearer(async (token) => {
        const status = await this.cardService.getCardFunding(token);
        return status;
      });
    } catch {
      return null;
    }
  }

  /**
   * Asks the server to try a switch that has not landed. Null on failure.
   * The caller does not surface that failure.
   */
  async syncCardFunding(): Promise<CardFundingStatus | null> {
    try {
      return await this.#withCardLinkBearer(async (token) => {
        const status = await this.cardService.syncCardFunding(token);
        return status;
      });
    } catch {
      return null;
    }
  }

  async fetchCardLinks({
    force = false,
  }: { force?: boolean } = {}): Promise<void> {
    if (!this.#isCardLinkApiEnabled()) return;

    const { cardLinks, cardLinksFetchedAt } = this.state;
    const isFresh =
      cardLinks !== null &&
      cardLinksFetchedAt !== null &&
      Date.now() - cardLinksFetchedAt < CARD_LINKS_FRESH_MS;
    if (isFresh && !force) {
      await this.#backfillSessionCardLink();
      return;
    }

    // A forced read must not join one that started earlier: that result can
    // belong to the previous profile. Wait for it, then read again. Two forced
    // callers still share the second read.
    if (force && this.#cardLinksFetchPromise) {
      await this.#cardLinksFetchPromise.catch(() => undefined);
    }

    if (!this.#cardLinksFetchPromise) {
      const read = this.#doFetchCardLinks().finally(() => {
        if (this.#cardLinksFetchPromise === read) {
          this.#cardLinksFetchPromise = null;
        }
      });
      this.#cardLinksFetchPromise = read;
    }
    await this.#cardLinksFetchPromise;
  }

  async #doFetchCardLinks(attempt = 0): Promise<void> {
    const generation = this.#cardLinksGeneration;
    const writeRevision = this.#cardLinksWriteRevision;
    let links: CardLink[] | null;
    try {
      links = await this.#withCardLinkBearer((token) =>
        this.cardService.getCardLinks(token),
      );
    } catch (error) {
      this.#handleCardLinkError(error, 'fetchCardLinks');
      return;
    }
    if (generation !== this.#cardLinksGeneration) return;
    if (writeRevision !== this.#cardLinksWriteRevision) {
      // This GET started before a write, so its body is the pre-write list.
      // Applying it would replace the write and start the 24h freshness window.
      if (attempt + 1 < CARD_LINKS_FETCH_ATTEMPTS) {
        await this.#doFetchCardLinks(attempt + 1);
      }
      return;
    }

    this.update((s) => {
      s.cardLinks = links;
      s.cardLinksFetchedAt = Date.now();
    });
    await this.#backfillSessionCardLink();
  }

  #clearCardLinkBackfill(): void {
    this.#cardLinkBackfillAttempted.clear();
    this.#cardLinkBackfillPromise = null;
  }

  /**
   * A restored provider session never passes through login, so it never writes
   * a card link. Once this session has both a fresh link read and card home
   * data, create the missing row or move an onboarding row to active. A closed
   * row is the server's decision and is left alone. One backfill runs at a time.
   */
  async #backfillSessionCardLink(): Promise<void> {
    if (!this.#cardLinkBackfillPromise) {
      const run = this.#doBackfillSessionCardLink().finally(() => {
        if (this.#cardLinkBackfillPromise === run) {
          this.#cardLinkBackfillPromise = null;
        }
      });
      this.#cardLinkBackfillPromise = run;
    }
    await this.#cardLinkBackfillPromise;
  }

  async #doBackfillSessionCardLink(): Promise<void> {
    try {
      if (!this.#isCardLinkApiEnabled()) return;

      const {
        isAuthenticated,
        activeProviderId,
        cardLinks,
        cardLinksFetchedAt,
        cardHomeData,
        cardHomeDataStatus,
        cardHomeDataFetchedThisSession,
      } = this.state;
      const readIsFresh =
        cardLinksFetchedAt !== null &&
        Date.now() - cardLinksFetchedAt < CARD_LINKS_FRESH_MS;
      if (
        !isAuthenticated ||
        !activeProviderId ||
        !readIsFresh ||
        cardLinks === null ||
        cardHomeDataStatus !== 'success' ||
        !cardHomeDataFetchedThisSession ||
        this.#cardLinkBackfillAttempted.has(activeProviderId)
      ) {
        return;
      }

      const home = cardHomeData as {
        card?: unknown;
        account?: { verificationStatus?: string };
        primaryFundingAsset?: { walletAddress?: string };
      } | null;
      const status: CardLinkWriteStatus =
        home?.card != null || home?.account?.verificationStatus === 'VERIFIED'
          ? 'active'
          : 'onboarding';
      const existing = latestByUpdatedAt(
        cardLinks.filter((link) => link.provider === activeProviderId),
      );
      // Status only moves forward. An active row is already current, and an
      // onboarding row stays until the provider reports a card.
      if (existing?.status === 'closed') return;
      if (
        existing &&
        (existing.status === 'active' || status === 'onboarding')
      ) {
        return;
      }

      // A row that already names an account keeps that ref. Sending another
      // address would replace it and ask for a signature.
      const address = existing?.linkedAccountRef
        ? undefined
        : await this.#backfillLinkedAccountAddress(
            activeProviderId,
            home?.primaryFundingAsset?.walletAddress,
          );
      const providerCardholderId =
        await this.#storedCardholderId(activeProviderId);

      if (!this.state.isAuthenticated) return;
      if (this.#cardLinkBackfillAttempted.has(activeProviderId)) return;

      const outcome = await this.#writeCardLink(
        activeProviderId,
        status,
        {
          address,
          providerCardholderId,
          promptWalletProof: false,
        },
        '#backfillSessionCardLink',
      );
      if (outcome === 'rejected') {
        this.#cardLinkBackfillAttempted.add(activeProviderId);
      }
      if (outcome !== 'skipped') {
        this.#trackCardLinkEvent(MetaMetricsEvents.CARD_LINK_SEEDED, {
          provider: activeProviderId,
          outcome,
          source: 'session',
          change: existing ? 'upgraded' : 'created',
        });
      }
    } catch (error) {
      Logger.error(error as Error, {
        tags: { feature: 'card' },
        context: {
          name: 'CardController',
          data: { method: '#backfillSessionCardLink' },
        },
      });
    }
  }

  async #backfillLinkedAccountAddress(
    provider: CardProviderId,
    baanxWalletAddress: string | undefined,
  ): Promise<string | undefined> {
    let candidate = baanxWalletAddress;
    if (provider === CardProviderIds.Immersve) {
      try {
        candidate = (await CardTokenStore.get(provider))?.accountAddress;
      } catch {
        return undefined;
      }
    }
    if (!candidate) return undefined;
    return this.#ownedEvmAddress(candidate) ?? undefined;
  }

  #ownedEvmAddress(address: string): string | null {
    const bare = (
      address.includes(':')
        ? address.slice(address.lastIndexOf(':') + 1)
        : address
    ).toLowerCase();
    if (!bare) return null;
    const accounts = Object.values(
      this.messenger.call('AccountsController:getState').internalAccounts
        .accounts,
    );
    return (
      accounts.find(
        (account) =>
          isEthAccount(account) && account.address.toLowerCase() === bare,
      )?.address ?? null
    );
  }

  #trackCardLinkEvent(
    event: IMetaMetricsEvent,
    properties: Record<string, string>,
  ): void {
    try {
      analytics.trackEvent(
        AnalyticsEventBuilder.createEventBuilder(event)
          .addProperties(properties)
          .build(),
      );
    } catch (error) {
      Logger.error(error as Error, {
        tags: { feature: 'card' },
        context: {
          name: 'CardController',
          data: { method: '#trackCardLinkEvent' },
        },
      });
    }
  }

  #getLinkedCardProviderId(): CardProviderId | null {
    if (!this.#isCardLinkApiEnabled()) return null;
    return pickRoutableCardLink(this.state.cardLinks)?.provider ?? null;
  }

  /** The account whose hash matches the routable link's `linkedAccountRef`. */
  async findLinkedAccountAddress(addresses?: string[]): Promise<string | null> {
    if (!this.#isCardLinkApiEnabled()) return null;
    const ref = pickRoutableCardLink(this.state.cardLinks)?.linkedAccountRef;
    if (!ref) return null;

    const candidates =
      addresses ??
      Object.values(
        this.messenger.call('AccountsController:getState').internalAccounts
          .accounts,
      )
        .filter((account) => isEthAccount(account))
        .map((account) => account.address);

    for (const address of candidates) {
      if ((await this.#computeLinkedAccountRef(address)) === ref) {
        return address;
      }
    }
    return null;
  }

  async #resolveSignInForLinkedProvider(
    providerId: CardProviderId,
    deviceAddresses: string[],
  ): Promise<CardSignInResolution | null> {
    const provider = this.providers[providerId];
    if (!provider) return null;

    const option: CardSignInOption = {
      providerId,
      method: provider.capabilities.authMethod,
    };
    // Only SIWE links pin a wallet. Email providers fall through so the
    // country's claimed provider and its auth method decide the sign-in.
    if (option.method !== 'siwe') {
      return null;
    }

    const address = await this.findLinkedAccountAddress(deviceAddresses);
    return address
      ? { kind: 'wallet', option, address, source: 'card_link' }
      : null;
  }

  async recordProviderOnboardingStarted({
    provider,
    address,
    providerCardholderId,
  }: {
    provider: CardProviderId;
    address: string;
    providerCardholderId?: string;
  }): Promise<void> {
    await this.#recordProviderMilestone(
      provider,
      'onboarding',
      { address, providerCardholderId },
      'recordProviderOnboardingStarted',
    );
  }

  async recordCardActivated({
    provider,
    address,
    providerCardholderId,
  }: {
    provider: CardProviderId;
    address?: string;
    providerCardholderId?: string;
  }): Promise<void> {
    await this.#recordProviderMilestone(
      provider,
      'active',
      { address, providerCardholderId },
      'recordCardActivated',
    );
  }

  async #recordProviderMilestone(
    provider: CardProviderId,
    status: CardLinkWriteStatus,
    { address, providerCardholderId }: CardLinkWriteFields,
    method: string,
  ): Promise<void> {
    const cardholderId =
      providerCardholderId ?? (await this.#storedCardholderId(provider));
    await this.#writeCardLink(
      provider,
      status,
      {
        address,
        providerCardholderId: cardholderId,
        promptWalletProof: true,
      },
      method,
    );
  }

  /** Profile the card-link bearer names now; undefined when there is no bearer. */
  async #currentProfileId(): Promise<string | undefined> {
    try {
      return profileIdFromBearer(
        await this.messenger.call('AuthenticationController:getBearerToken'),
      );
    } catch {
      return undefined;
    }
  }

  /** True when the provider session was signed in under the current profile. */
  async #sessionIsCurrentProfile(provider: CardProviderId): Promise<boolean> {
    try {
      const [tokens, profileId] = await Promise.all([
        CardTokenStore.get(provider),
        this.#currentProfileId(),
      ]);
      return Boolean(profileId) && tokens?.profileId === profileId;
    } catch {
      return false;
    }
  }

  async #storedCardholderId(
    provider: CardProviderId,
  ): Promise<string | undefined> {
    try {
      return (await CardTokenStore.get(provider))?.cardholderAccountId;
    } catch {
      return undefined;
    }
  }

  async recordProviderLogin({
    provider,
    phase,
    address,
  }: {
    provider: CardProviderId;
    phase: CardLinkWriteStatus;
    address?: string | null;
  }): Promise<void> {
    await this.#writeCardLink(
      provider,
      phase,
      { address: address ?? undefined },
      'recordProviderLogin',
    );
  }

  #recordProviderLoginWithLogging(
    provider: CardProviderId,
    phase: CardLinkWriteStatus,
  ): void {
    // Resolved when the queued write runs, so a write ahead of it is visible.
    this.#writeCardLink(
      provider,
      phase,
      () => ({
        address: this.#loginAccountForLinkedRef(provider) ?? undefined,
      }),
      'recordProviderLogin',
    ).catch((error) =>
      Logger.error(error as Error, {
        tags: { feature: 'card', provider },
        context: {
          name: 'CardController',
          data: { method: 'recordProviderLogin' },
        },
      }),
    );
  }

  // Writes for one provider run in order, so a slow `onboarding` PUT cannot
  // land after `active` and replace the stored row with the older state.
  // card-api replaces linkedAccountRef on every write that carries one, so a
  // login sends the selected account only when the stored link has no ref yet.
  #loginAccountForLinkedRef(provider: CardProviderId): string | null {
    const selected = this.#getSelectedEvmAddress();
    if (!selected) return null;
    const { cardLinks, cardLinksFetchedAt } = this.state;
    const linksAreFresh =
      cardLinks !== null &&
      cardLinksFetchedAt !== null &&
      Date.now() - cardLinksFetchedAt < CARD_LINKS_FRESH_MS;
    if (!linksAreFresh) return null;
    const existing = latestByUpdatedAt(
      cardLinks.filter((l) => l.provider === provider),
    );
    return existing?.linkedAccountRef ? null : selected;
  }

  #writeCardLink(
    provider: CardProviderId,
    status: CardLinkWriteStatus,
    fields: CardLinkWriteFields | (() => CardLinkWriteFields),
    method: string,
  ): Promise<'written' | 'rejected' | 'failed' | 'skipped'> {
    const generation = this.#cardLinksGeneration;
    const run = () =>
      this.#doWriteCardLink(provider, status, fields, method, generation);
    const queued = (
      this.#cardLinkWriteQueues[provider] ?? Promise.resolve()
    ).then(run, run);
    this.#cardLinkWriteQueues[provider] = queued;
    return queued;
  }

  async #doWriteCardLink(
    provider: CardProviderId,
    status: CardLinkWriteStatus,
    fields: CardLinkWriteFields | (() => CardLinkWriteFields),
    method: string,
    generation: number,
  ): Promise<'written' | 'rejected' | 'failed' | 'skipped'> {
    try {
      if (generation !== this.#cardLinksGeneration) return 'skipped';
      if (!this.#isCardLinkApiEnabled()) return 'skipped';

      const { address, providerCardholderId, promptWalletProof } =
        typeof fields === 'function' ? fields() : fields;
      const body: CardLinkWriteBody = { status };
      if (isValidCardLinkField(providerCardholderId)) {
        body.providerCardholderId = providerCardholderId;
      }
      const linkedAccountRef = address
        ? await this.#computeLinkedAccountRef(address)
        : undefined;
      if (isValidCardLinkField(linkedAccountRef)) {
        body.linkedAccountRef = linkedAccountRef;
      }
      if (provider === CardProviderIds.Immersve && address) {
        const walletProof = await this.#cardLinkWalletProof(
          address,
          promptWalletProof === true,
        );
        if (walletProof) {
          body.walletProof = walletProof;
        }
      }
      // The provider session is per device, not per profile: after a wallet
      // reset it can outlive the profile it was signed in under. Send its
      // cardholder id only with a wallet proof or for that same profile.
      const sessionIsThisProfile =
        body.providerCardholderId !== undefined &&
        (await this.#sessionIsCurrentProfile(provider));
      if (!body.walletProof && !sessionIsThisProfile) {
        delete body.providerCardholderId;
      }

      const put = (payload: CardLinkWriteBody) =>
        this.#withCardLinkBearer((token) =>
          this.cardService.putCardLink(provider, payload, token),
        );
      let link;
      try {
        link = await put(body);
      } catch (error) {
        if (
          !body.walletProof ||
          !(error instanceof CardApiError) ||
          error.statusCode !== 400
        ) {
          throw error;
        }
        const { walletProof: _walletProof, ...unverified } = body;
        if (!sessionIsThisProfile) {
          delete unverified.providerCardholderId;
        }
        link = await put(unverified);
      }
      if (generation === this.#cardLinksGeneration) {
        this.update((s) => {
          s.cardLinks = [
            ...(s.cardLinks ?? []).filter((l) => l.provider !== link.provider),
            link,
          ];
        });
        this.#cardLinksWriteRevision += 1;
      }
      return 'written';
    } catch (error) {
      this.#handleCardLinkError(error, method);
      return error instanceof CardApiError && error.statusCode === 400
        ? 'rejected'
        : 'failed';
    }
  }

  async #cardLinkWalletProof(
    address: string,
    prompt: boolean,
  ): Promise<{ message: string; signature: string } | undefined> {
    if (!prompt) {
      try {
        if (this.#isHardwareAddress(address)) return undefined;
      } catch {
        return undefined;
      }
    }

    let token: string;
    try {
      token = await this.messenger.call(
        'AuthenticationController:getBearerToken',
      );
    } catch {
      return undefined;
    }
    const profileId = profileIdFromBearer(token);
    const bare = address.includes(':')
      ? address.slice(address.lastIndexOf(':') + 1)
      : address;
    if (!profileId || !bare) return undefined;

    const message = cardLinkProofMessage(
      profileId,
      bare,
      new Date().toISOString(),
    );
    try {
      const signature = await this.messenger.call(
        'KeyringController:signPersonalMessage',
        {
          data: `0x${Buffer.from(message, 'utf8').toString('hex')}`,
          from: bare,
        },
      );
      return /^0x[0-9a-fA-F]{130}$/.test(signature)
        ? { message, signature }
        : undefined;
    } catch {
      return undefined;
    }
  }

  #isHardwareAddress(address: string): boolean {
    const bare = (
      address.includes(':')
        ? address.slice(address.lastIndexOf(':') + 1)
        : address
    ).toLowerCase();
    const { keyrings } = this.messenger.call('KeyringController:getState');
    return keyrings.some(
      (keyring) =>
        HARDWARE_KEYRING_TYPES.has(keyring.type) &&
        keyring.accounts.some((account) => account.toLowerCase() === bare),
    );
  }

  async #computeLinkedAccountRef(address: string): Promise<string | undefined> {
    const bare = address.includes(':')
      ? address.slice(address.lastIndexOf(':') + 1)
      : address;
    if (!bare) return undefined;
    return bytesToHex(await this.#sha256(bare.toLowerCase()));
  }

  private getActiveProvider(): ICardProvider {
    const pid = this.state.activeProviderId;
    const provider = pid ? this.providers[pid] : undefined;
    if (!provider) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        `No active provider: ${pid}`,
      );
    }
    return provider;
  }

  private markUnauthenticated(
    reason: CardUnauthenticatedReason | null = null,
  ): void {
    this.update((s) => {
      s.isAuthenticated = false;
      s.providerUserId = null;
      s.lastUnauthenticatedReason = reason;
    });
  }

  clearLastUnauthenticatedReason(): void {
    if (!this.state.lastUnauthenticatedReason) return;

    this.update((s) => {
      s.lastUnauthenticatedReason = null;
    });
  }

  // -- cardHomeData fetch --

  /**
   * Fetches card home data for the currently selected EVM account and stores
   * it in controller state. Concurrent callers share the same in-flight
   * request (same ??= pattern as refreshPromise). A generation counter
   * ensures stale responses (from a previous account or session) are dropped.
   */
  async fetchCardHomeData(
    options: FetchCardHomeDataOptions = {},
  ): Promise<void> {
    const { force = false } = options;
    if (
      !force &&
      this.#lastFetchedAt > 0 &&
      Date.now() - this.#lastFetchedAt < CARD_HOME_DATA_FRESH_MS
    ) {
      return;
    }
    // `??=` would let a forced call inherit an in-flight revalidation's
    // silence; promote it so the user sees the refresh they asked for.
    if (force && this.#silentRevalidation) {
      this.#silentRevalidation = false;
      this.update((s) => {
        s.cardHomeDataStatus = 'loading';
      });
    }

    this.fetchCardHomeDataPromise ??= this.#doFetchCardHomeData(
      this.fetchGeneration,
      force,
    ).finally(() => {
      this.fetchCardHomeDataPromise = null;
      this.#silentRevalidation = false;
    });
    return this.fetchCardHomeDataPromise;
  }

  async #doFetchCardHomeData(
    generation: number,
    force: boolean,
  ): Promise<void> {
    // Revalidating restored data must not move the status:
    // `selectIsCardStateResolved` gates on 'success', so a blip would blank the
    // card persistence just restored. Requires 'success' specifically — a
    // 'loading' persisted by a process death has to stay clearable.
    const hasRestoredCardHomeData =
      !force &&
      !this.state.cardHomeDataFetchedThisSession &&
      this.state.cardHomeData !== null &&
      this.state.cardHomeDataStatus === 'success';

    const address = this.#getSelectedEvmAddress();
    if (!address) {
      // Accounts may not be ready yet, so this must not record a completed
      // fetch: doing so stops `useCardHomeData` retrying once an address
      // exists, stranding restored data until a forced refresh.
      if (!hasRestoredCardHomeData) {
        const cardHomeDataError =
          this.#buildCardHomeDataError('no_evm_address');
        Logger.error(new Error('CardHomeData fetch aborted: no EVM address'), {
          tags: { feature: 'card', reason: 'no_evm_address' },
          context: {
            name: 'CardController',
            data: { method: 'fetchCardHomeData' },
          },
        });
        this.update((s) => {
          s.cardHomeDataStatus = 'error';
          (s as unknown as CardControllerState).cardHomeDataError =
            cardHomeDataError as unknown as Record<string, Json>;
        });
      }
      return;
    }

    // Revalidating another account's data silently would leave the wrong card
    // on screen for the whole request.
    const { cardHomeDataAddress } = this.state;
    const restoredDataBelongsToAddress =
      cardHomeDataAddress !== null &&
      areAddressesEqual(cardHomeDataAddress, address);

    this.#silentRevalidation =
      hasRestoredCardHomeData && restoredDataBelongsToAddress;

    // Marked before the request resolves, not after: the flag exists to stop
    // `useCardHomeData` re-triggering while this fetch is still in flight.
    this.update((s) => {
      if (!this.#silentRevalidation) {
        s.cardHomeDataStatus = 'loading';
      }
      s.cardHomeDataFetchedThisSession = true;
    });
    try {
      const data = await this.#tracedGetCardHomeData(address);
      if (generation === this.fetchGeneration) {
        this.update((s) => {
          (s as unknown as CardControllerState).cardHomeData =
            data as unknown as Record<string, Json>;
          s.cardHomeDataAddress = address;
          s.cardHomeDataStatus = 'success';
          s.cardHomeDataError = null;
        });
        this.#lastFetchedAt = Date.now();
        await this.#backfillSessionCardLink();
      }
    } catch (error) {
      if (generation === this.fetchGeneration) {
        const cardHomeDataError = this.#classifyCardHomeError(error);
        Logger.error(error as Error, {
          tags: {
            feature: 'card',
            reason: cardHomeDataError.reason,
          },
          context: {
            name: 'CardController',
            data: {
              method: 'fetchCardHomeData',
              code: cardHomeDataError.code,
              statusCode: cardHomeDataError.statusCode,
            },
          },
        });
        // Read at completion so a joined forced call's failure stays visible.
        const recordsFailure = !this.#silentRevalidation;
        this.update((s) => {
          if (recordsFailure) {
            s.cardHomeDataStatus = 'error';
            (s as unknown as CardControllerState).cardHomeDataError =
              cardHomeDataError as unknown as Record<string, Json>;
          }
        });
        // A swallowed failure leaves restored data on screen with no error to
        // retry from, so the freshness window must not suppress the next fetch.
        if (recordsFailure) {
          this.#lastFetchedAt = Date.now();
        }
      }
    }
  }

  /**
   * Sentry span for the card home request. `is_authenticated` separates a
   * signed-in provider call from the empty result returned with no session.
   */
  async #tracedGetCardHomeData(address: string): Promise<CardHomeData> {
    return await trace(
      {
        name: TraceName.CardHomeDataFetch,
        op: TraceOperation.CardDataFetch,
        tags: { is_authenticated: this.state.isAuthenticated },
      },
      async (context) => {
        try {
          const data = await this.getCardHomeData(address);
          annotateTrace(context, { success: true });
          return data;
        } catch (error) {
          const classified = this.#classifyCardHomeError(error);
          annotateTrace(context, {
            success: false,
            error_name: (error as Error)?.name ?? 'unknown',
            reason: classified.reason,
            ...(typeof classified.statusCode === 'number'
              ? { statusCode: classified.statusCode }
              : {}),
            ...(typeof classified.code === 'string'
              ? { code: classified.code }
              : {}),
          });
          throw error;
        }
      },
    );
  }

  #buildCardHomeDataError(
    reason: CardHomeDataErrorReason,
    extras: { code?: string; statusCode?: number } = {},
  ): CardHomeDataError {
    return {
      reason,
      code: extras.code ?? null,
      statusCode: extras.statusCode ?? null,
      at: Date.now(),
    };
  }

  #getCardHomeErrorStatusCode(error: unknown): number | undefined {
    if (error instanceof CardProviderError || error instanceof CardApiError) {
      return error.statusCode;
    }
    const statusCode = (error as { statusCode?: unknown })?.statusCode;
    return typeof statusCode === 'number' ? statusCode : undefined;
  }

  #getCardHomeErrorCode(error: unknown): string | undefined {
    if (error instanceof CardProviderError) {
      return error.code;
    }
    if (error instanceof CardApiError) {
      return error.errorCode;
    }
    return undefined;
  }

  #classifyCardHomeErrorReason(
    error: unknown,
    statusCode: number | undefined,
  ): CardHomeDataErrorReason {
    const providerCode =
      error instanceof CardProviderError ? error.code : undefined;

    if (
      error instanceof CardProviderError &&
      error.message.startsWith('No active provider')
    ) {
      return 'no_active_provider';
    }
    if (
      statusCode === 401 ||
      providerCode === CardProviderErrorCode.InvalidCredentials
    ) {
      return 'auth_expired';
    }
    if (statusCode === 429) {
      return 'rate_limited';
    }
    if (
      statusCode === 0 ||
      statusCode === 408 ||
      providerCode === CardProviderErrorCode.Network ||
      providerCode === CardProviderErrorCode.Timeout
    ) {
      return 'network';
    }
    if (
      (statusCode !== undefined && statusCode >= 500) ||
      providerCode === CardProviderErrorCode.ServerError
    ) {
      return 'server_error';
    }
    return 'unknown';
  }

  #classifyCardHomeError(error: unknown): CardHomeDataError {
    const statusCode = this.#getCardHomeErrorStatusCode(error);
    const code = this.#getCardHomeErrorCode(error);
    return this.#buildCardHomeDataError(
      this.#classifyCardHomeErrorReason(error, statusCode),
      {
        ...(code !== undefined ? { code } : {}),
        ...(statusCode !== undefined ? { statusCode } : {}),
      },
    );
  }

  /**
   * Increments the generation counter (dropping any in-flight response) and
   * clears the deduplication promise so the next fetchCardHomeData() starts
   * a fresh request. Call this before logout or account-switch state clears.
   */
  private invalidateFetch(): void {
    this.fetchGeneration++;
    this.fetchCardHomeDataPromise = null;
    this.#lastFetchedAt = 0;
  }

  /**
   * Increments the redeem generation, which stops an in-flight withdrawal
   * monitor from polling and blocks it from writing state. Call this before
   * clearing the redeem slice so an abandoned withdrawal cannot resurrect it.
   */
  #invalidateRedeemWithdrawal(): void {
    this.redeemGeneration++;
  }

  #getSelectedEvmAddress(): string | null {
    const { internalAccounts } = this.messenger.call(
      'AccountsController:getState',
    );

    try {
      const groupAccount = this.messenger.call(
        'AccountTreeController:getAccountFromSelectedAccountGroup',
      );
      if (groupAccount && isEthAccount(groupAccount)) {
        return groupAccount.address;
      }
    } catch {
      // Fall through to the legacy selectedAccount pointer.
    }

    const selected =
      internalAccounts.accounts[internalAccounts.selectedAccount];
    if (!selected || !isEthAccount(selected)) return null;
    return selected.address;
  }

  private async clearTokens(): Promise<void> {
    const pid = this.state.activeProviderId;
    if (pid) {
      await CardTokenStore.remove(pid);
    }
  }

  async initiateAuth(
    country: string,
    address?: string,
    options?: Pick<CardInitiateAuthOptions, 'autoSignup'>,
  ): Promise<void> {
    this.currentSession = await this.getActiveProvider().initiateAuth(country, {
      ...(address ? { address } : {}),
      ...(options?.autoSignup !== undefined
        ? { autoSignup: options.autoSignup }
        : {}),
    });
  }

  getCurrentAuthStep(): CardAuthStep | null {
    return this.currentSession?.currentStep ?? null;
  }

  getSignInLink(): CardSignInLink | null {
    return (this.state.signInLink as unknown as CardSignInLink | null) ?? null;
  }

  beginMigration(): void {
    this.#migrationInProgress = true;
  }

  cancelMigration(): void {
    this.#migrationInProgress = false;
  }

  setSignInLinkStage(stage: CardSignInLinkStage): void {
    const current = this.getSignInLink();
    if (!current || current.status !== 'started') return;
    this.update((s) => {
      (s as unknown as CardControllerState).signInLink = {
        ...current,
        stage,
        updatedAt: Date.now(),
      } as unknown as Record<string, Json>;
    });
  }

  async markMigrationCompleted(): Promise<void> {
    const current = this.getSignInLink();
    if (!current || current.status !== 'started') return;

    this.update((s) => {
      (s as unknown as CardControllerState).signInLink = {
        ...current,
        status: 'completed',
        stage: undefined,
        updatedAt: Date.now(),
      } as unknown as Record<string, Json>;
    });
    this.#migrationInProgress = false;

    const previousProviderId = FALLBACK_CARD_PROVIDER_ID;
    if (previousProviderId !== this.state.activeProviderId) {
      await this.logoutProvider(previousProviderId);
    }
  }

  async logoutProvider(providerId: CardProviderId): Promise<void> {
    const provider = this.providers[providerId];
    const tokens = await CardTokenStore.get(providerId);
    if (tokens && provider) {
      try {
        await provider.logout(tokens);
      } catch (error) {
        Logger.error(error as Error, {
          tags: { feature: 'card', provider: providerId },
          context: {
            name: 'CardController',
            data: { method: 'logoutProvider' },
          },
        });
      }
    }
    await CardTokenStore.remove(providerId);
    this.update((s) => {
      (s.providerData as unknown as Record<string, Record<string, string>>)[
        providerId
      ] = {};
    });
  }

  /**
   * Best-effort signal to Baanx (Exodus) that a UK migration user started
   * Immersve onboarding. Targets the fallback provider directly because the
   * active provider may already be Immersve. Failures are logged and never
   * thrown — the user proceeds with sign-up either way.
   */
  async requestLegacyAccountClosure(): Promise<void> {
    const provider = this.providers[FALLBACK_CARD_PROVIDER_ID];
    if (!provider?.requestAccountClosure) {
      return;
    }

    const tokens = await CardTokenStore.get(FALLBACK_CARD_PROVIDER_ID);
    if (!tokens || provider.validateTokens(tokens) === 'expired') {
      return;
    }

    try {
      await provider.requestAccountClosure(tokens);
    } catch (error) {
      Logger.error(error as Error, {
        tags: { feature: 'card', provider: FALLBACK_CARD_PROVIDER_ID },
        context: {
          name: 'CardController',
          data: { method: 'requestLegacyAccountClosure' },
        },
      });
    }
  }

  getSignInOptions(country: string): CardSignInOption[] {
    const featureState = this.messenger.call(
      'RemoteFeatureFlagController:getState',
    );
    const claimed = resolveCardProviderForCountry(
      featureState.remoteFeatureFlags,
      country,
    );
    const options: CardSignInOption[] = [];

    const claimedProvider = this.providers[claimed];
    if (claimedProvider) {
      options.push({
        providerId: claimed,
        method: claimedProvider.capabilities.authMethod,
      });
    }

    if (
      claimed !== FALLBACK_CARD_PROVIDER_ID &&
      claimedProvider?.lookupAccount != null
    ) {
      const fallback = this.providers[FALLBACK_CARD_PROVIDER_ID];
      if (fallback) {
        options.push({
          providerId: FALLBACK_CARD_PROVIDER_ID,
          method: fallback.capabilities.authMethod,
        });
      }
    }

    return options;
  }

  selectSignInOption(option: CardSignInOption, country: string): void {
    const providerChanged = option.providerId !== this.state.activeProviderId;
    this.update((s) => {
      s.selectedCountry = country;
      s.activeProviderId = option.providerId;
    });
    if (providerChanged) {
      this.#invalidateAndClear();
    }
  }

  #resolveSignInFromRecord(
    record: CardSignInLink,
    walletOption: CardSignInOption,
    deviceAddresses: string[],
  ): CardSignInResolution | null {
    if (!this.#isAddressInList(record.address, deviceAddresses)) {
      return {
        kind: 'wallet_account_missing',
        option: walletOption,
        address: record.address,
      };
    }
    if (record.status === 'completed' || record.status === 'linked') {
      return {
        kind: 'wallet',
        option: walletOption,
        address: record.address,
        source: 'record',
      };
    }
    if (record.status === 'started') {
      return {
        kind: 'resume',
        option: walletOption,
        address: record.address,
        stage: record.stage ?? null,
      };
    }
    return null;
  }

  async resolveSignIn({
    country,
    candidateAddresses,
    deviceAddresses,
  }: {
    country: string;
    candidateAddresses: string[];
    deviceAddresses: string[];
  }): Promise<CardSignInResolution> {
    const options = this.getSignInOptions(country);
    const featureState = this.messenger.call(
      'RemoteFeatureFlagController:getState',
    );
    const routingEnabled = readCardUkMigrationSignInRoutingEnabled(
      featureState.remoteFeatureFlags,
    );

    const record = this.getSignInLink();
    const walletOption = options.find((o) => o.method === 'siwe');
    const emailOption = options.find((o) => o.method === 'email_password');

    if (routingEnabled && record && walletOption) {
      const fromRecord = this.#resolveSignInFromRecord(
        record,
        walletOption,
        deviceAddresses,
      );
      if (fromRecord) return fromRecord;
    }

    const linkedProviderId = this.#getLinkedCardProviderId();
    if (
      linkedProviderId &&
      options.some((option) => option.providerId === linkedProviderId)
    ) {
      const linkedResolution = await this.#resolveSignInForLinkedProvider(
        linkedProviderId,
        deviceAddresses,
      );
      if (linkedResolution) return linkedResolution;
    }

    if (options.length === 1 && emailOption) {
      return { kind: 'email', option: emailOption };
    }

    if (!routingEnabled || !walletOption) {
      return {
        kind: 'unresolved',
        options,
        reason: 'no_match',
      };
    }

    const lookupProvider = this.providers[walletOption.providerId];
    if (!lookupProvider?.lookupAccount) {
      return { kind: 'unresolved', options, reason: 'check_failed' };
    }

    const candidates = candidateAddresses.slice(0, 3);
    if (candidates.length === 0) {
      return { kind: 'unresolved', options, reason: 'no_match' };
    }

    const lookupResult = await this.#lookupAccountsWithTimeout(
      walletOption.providerId,
      candidates,
      lookupProvider.lookupAccount.bind(lookupProvider),
    );

    if (lookupResult.hitAddress) {
      this.#writeSignInLink({
        providerId: walletOption.providerId,
        status: 'linked',
        address: lookupResult.hitAddress,
        updatedAt: Date.now(),
      });
      return {
        kind: 'wallet',
        option: walletOption,
        address: lookupResult.hitAddress,
        source: 'lookup',
      };
    }

    return {
      kind: 'unresolved',
      options,
      reason:
        lookupResult.unknownCount > 0 || lookupResult.timedOut
          ? 'check_failed'
          : 'no_match',
    };
  }

  async verifyAccountForSignIn(
    address: string,
    option: CardSignInOption,
  ): Promise<'found' | 'not_found' | 'unknown'> {
    const provider = this.providers[option.providerId];
    if (!provider?.lookupAccount) {
      return 'unknown';
    }

    const cached = this.#readLookupCache(option.providerId, address);
    if (cached) {
      return cached;
    }

    const result = await provider.lookupAccount(address);
    if (result === 'found' || result === 'not_found') {
      this.#writeLookupCache(option.providerId, address, result);
    }
    return result;
  }

  async authenticateWithWallet({
    option,
    address,
    country,
    autoSignup = false,
  }: {
    option: CardSignInOption;
    address: string;
    country: string;
    autoSignup?: boolean;
  }): Promise<CardAuthResult> {
    this.selectSignInOption(option, country);

    await this.initiateAuth(country, address, { autoSignup });

    const step = this.getCurrentAuthStep();
    if (!step || step.type !== 'siwe') {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Expected a SIWE challenge from the provider',
      );
    }

    const signature = await this.messenger.call(
      'KeyringController:signPersonalMessage',
      {
        data: `0x${Buffer.from(step.message, 'utf8').toString('hex')}`,
        from: address,
      },
    );

    return this.submitCredentials({
      type: 'siwe',
      signature,
    });
  }

  /**
   * Drops an in-progress login, including a half-finished MFA challenge,
   * without clearing stored tokens. Also drops a migration that was waiting
   * on that login, so the next ordinary sign-in does not write a started link.
   */
  abandonAuth(): void {
    this.currentSession = null;
    this.#migrationInProgress = false;
  }

  #linkWalletSignInIfMissing(
    providerId: NonNullable<CardControllerState['activeProviderId']>,
    address: string | null | undefined,
    tokenSet: CardAuthTokens,
  ): void {
    if (!address || this.getSignInLink()) {
      return;
    }
    this.#writeSignInLink({
      providerId,
      status: 'linked',
      address,
      providerUserId: tokenSet.providerUserId ?? tokenSet.cardholderAccountId,
      updatedAt: Date.now(),
    });
  }

  #writeSignInLink(link: CardSignInLink): void {
    this.update((s) => {
      (s as unknown as CardControllerState).signInLink =
        link as unknown as Record<string, Json>;
    });
  }

  #lookupCacheKey(providerId: string, address: string): string {
    return `${providerId}:${address.toLowerCase()}`;
  }

  #readLookupCache(
    providerId: string,
    address: string,
  ): 'found' | 'not_found' | null {
    const key = this.#lookupCacheKey(providerId, address);
    const entry = this.state.accountLookupCache[key] as unknown as
      | CardAccountLookupCacheEntry
      | undefined;
    if (!entry) return null;
    if (entry.result === 'found') return 'found';
    if (Date.now() - entry.checkedAt > ACCOUNT_LOOKUP_MISS_TTL_MS) {
      return null;
    }
    return 'not_found';
  }

  #writeLookupCache(
    providerId: string,
    address: string,
    result: 'found' | 'not_found',
  ): void {
    const key = this.#lookupCacheKey(providerId, address);
    const entry = {
      result,
      checkedAt: Date.now(),
    } as unknown as Json;
    this.update((draft) => {
      const s = draft as unknown as CardControllerState;
      s.accountLookupCache = Object.assign({}, s.accountLookupCache, {
        [key]: entry,
      });
    });
  }

  #invalidateNotFoundLookupCache(): void {
    const cache = this.state.accountLookupCache;
    const keys = Object.keys(cache);
    if (!keys.length) return;

    const keysToDelete: string[] = [];
    for (const key of keys) {
      const entry = cache[key] as unknown as CardAccountLookupCacheEntry;
      if (entry.result === 'not_found') {
        keysToDelete.push(key);
      }
    }
    if (!keysToDelete.length) return;

    this.update((draft) => {
      const s = draft as unknown as CardControllerState;
      const next = Object.assign({}, s.accountLookupCache);
      for (const key of keysToDelete) {
        delete next[key];
      }
      s.accountLookupCache = next;
    });
  }

  #isAddressInList(address: string, list: string[]): boolean {
    const lower = address.toLowerCase();
    return list.some((a) => a.toLowerCase() === lower);
  }

  async #lookupAccountsWithTimeout(
    providerId: string,
    candidates: string[],
    lookup: (address: string) => Promise<'found' | 'not_found' | 'unknown'>,
  ): Promise<{
    hitAddress: string | null;
    unknownCount: number;
    timedOut: boolean;
  }> {
    let unknownCount = 0;
    let timedOut = false;
    let hitAddress: string | null = null;
    let hitIndex = Number.POSITIVE_INFINITY;

    const run = async () => {
      await Promise.all(
        candidates.map(async (address, index) => {
          try {
            const cached = this.#readLookupCache(providerId, address);
            const result = cached ?? (await lookup(address));
            if (!cached && result !== 'unknown') {
              this.#writeLookupCache(providerId, address, result);
            }
            if (result === 'unknown') {
              unknownCount += 1;
            } else if (result === 'found' && index < hitIndex) {
              hitIndex = index;
              hitAddress = address;
            }
          } catch {
            unknownCount += 1;
          }
        }),
      );
    };

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        run(),
        new Promise<void>((resolve) => {
          timer = setTimeout(() => {
            timedOut = true;
            resolve();
          }, ACCOUNT_LOOKUP_TIMEOUT_MS);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }

    return { hitAddress, unknownCount, timedOut };
  }

  async submitCredentials(
    credentials: CardCredentials,
  ): Promise<CardAuthResult> {
    if (!this.currentSession) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'submitCredentials: no active auth session',
      );
    }

    const provider = this.getActiveProvider();
    const pid = this.state.activeProviderId;
    if (!pid) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'submitCredentials: no active provider',
      );
    }
    const sessionAddress =
      typeof this.currentSession._metadata?.address === 'string'
        ? this.currentSession._metadata.address
        : undefined;

    let result: CardAuthResult;
    try {
      result = await provider.submitCredentials(
        this.currentSession,
        credentials,
      );
    } catch (error) {
      if (
        error instanceof CardProviderError &&
        error.code === CardProviderErrorCode.AuthRestartRequired
      ) {
        this.currentSession = null;
      }
      throw error;
    }

    if (result.nextStep) {
      this.currentSession = {
        ...this.currentSession,
        id: result.nextSessionId ?? this.currentSession.id,
        currentStep: result.nextStep,
      };
    } else {
      this.currentSession = null;
    }

    if (result.done && result.tokenSet) {
      const { tokenSet } = result;
      const profileId = await this.#currentProfileId();

      const stored = await CardTokenStore.set(
        pid,
        profileId ? { ...tokenSet, profileId } : tokenSet,
      );
      if (!stored) {
        Logger.error(new Error('Token store write failed after auth'), {
          tags: { feature: 'card', provider: pid },
          context: {
            name: 'CardController',
            data: { method: 'submitCredentials' },
          },
        });
      }
      this.update((s) => {
        s.isAuthenticated = true;
        s.providerUserId =
          tokenSet.providerUserId ?? tokenSet.cardholderAccountId ?? null;
        s.lastUnauthenticatedReason = null;
        s.cardHomeData = null;
        s.cardHomeDataAddress = null;
        s.cardHomeDataStatus = 'idle';
        s.cardHomeDataError = null;
        (s.providerData as unknown as Record<string, Record<string, string>>)[
          pid
        ] = { location: tokenSet.location };
      });

      const completesWalletSignIn =
        credentials.type === 'siwe' || credentials.type === 'mfa_code';
      const linkAddress = completesWalletSignIn
        ? (sessionAddress ??
          tokenSet.accountAddress ??
          this.#getSelectedEvmAddress())
        : undefined;

      if (this.#migrationInProgress) {
        this.#migrationInProgress = false;
        if (completesWalletSignIn && linkAddress) {
          this.#writeSignInLink({
            providerId: pid,
            status: 'started',
            address: linkAddress,
            providerUserId:
              tokenSet.providerUserId ?? tokenSet.cardholderAccountId,
            stage: 'identity',
            updatedAt: Date.now(),
          });
        }
      } else if (completesWalletSignIn) {
        this.#linkWalletSignInIfMissing(pid, linkAddress, tokenSet);
      }

      if (this.#isCardLinkApiEnabled() && this.state.cardLinks?.length === 0) {
        this.#trackCardLinkEvent(MetaMetricsEvents.CARD_LINK_MISSED_AT_LOGIN, {
          provider: pid,
        });
      }
      if (pid === CardProviderIds.Baanx) {
        this.#recordProviderLoginWithLogging(pid, 'active');
      }

      this.invalidateFetch();
      this.#fetchCardHomeDataWithLogging('submitCredentials/fetchCardHomeData');
    } else if (result.onboardingRequired && pid === CardProviderIds.Baanx) {
      this.#recordProviderLoginWithLogging(pid, 'onboarding');
    }

    return result;
  }

  async executeStepAction(): Promise<void> {
    if (!this.currentSession) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'executeStepAction: no active auth session',
      );
    }
    const provider = this.getActiveProvider();
    await provider.executeStepAction?.(this.currentSession);
  }

  async requestEmailLoginCode(email: string): Promise<void> {
    if (!this.currentSession) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'requestEmailLoginCode: no active auth session',
      );
    }
    const provider = this.getActiveProvider();
    if (!provider.requestEmailLoginCode) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'requestEmailLoginCode: provider does not support email codes',
      );
    }
    await provider.requestEmailLoginCode(email);
  }

  async logout(): Promise<void> {
    const pid = this.state.activeProviderId;
    if (!pid) return;
    const tokens = await CardTokenStore.get(pid);

    if (tokens) {
      try {
        await this.getActiveProvider().logout(tokens);
      } catch (error) {
        Logger.error(error as Error, {
          tags: { feature: 'card', provider: pid },
          context: { name: 'CardController', data: { method: 'logout' } },
        });
      }
    }

    await this.#clearLocalSession();
  }

  /**
   * Local session teardown shared by logout() and #handleSessionExpired().
   * Clears stored tokens, drops in-flight fetches, and resets auth state.
   * Does NOT call the provider's remote logout endpoint.
   */
  async #clearLocalSession(
    reason: CardUnauthenticatedReason | null = null,
  ): Promise<void> {
    const pid = this.state.activeProviderId;
    this.currentSession = null;
    await this.clearTokens();
    this.invalidateFetch();
    this.#invalidateRedeemWithdrawal();
    this.#clearCardLinkBackfill();
    this.update((s) => {
      s.isAuthenticated = false;
      s.providerUserId = null;
      s.lastUnauthenticatedReason = reason;
      s.cardHomeData = null;
      s.cardHomeDataAddress = null;
      s.cardHomeDataStatus = 'idle';
      s.cardHomeDataError = null;
      s.redeemWithdrawal = null;
      if (pid) {
        (s.providerData as unknown as Record<string, Record<string, string>>)[
          pid
        ] = {};
      }
    });
  }

  /**
   * Forced logout for an unrecoverable session.
   */
  async #handleSessionExpired(
    reason: CardUnauthenticatedReason | null = null,
  ): Promise<void> {
    await this.#clearLocalSession(reason);
    this.#fetchCardHomeDataWithLogging('#handleSessionExpired');
  }

  /**
   * Toggles reset mode. While enabled, the controller ignores its reactive
   * triggers.
   * @param value - Whether to set reset in progress
   */
  setResetInProgress(value: boolean): void {
    this.resetInProgress = value;
  }

  /**
   * Wipes all Card data, returning it to a fresh-install state. Used by the
   * app reset / delete-wallet flow (see Authentication.resetWalletState).
   * @returns {Promise<void>}
   */
  async resetAll(): Promise<void> {
    try {
      const providerIds = Object.keys(this.providers) as CardProviderId[];
      for (const pid of providerIds) {
        try {
          const tokens = await CardTokenStore.get(pid);
          if (tokens) {
            try {
              await this.providers[pid]?.logout(tokens);
            } catch (error) {
              Logger.error(error as Error, {
                tags: { feature: 'card', provider: pid },
                context: {
                  name: 'CardController',
                  data: { method: 'resetAll/providerLogout' },
                },
              });
            }
          }
          await CardTokenStore.remove(pid);
          await CardOnboardingStore.remove(pid);
        } catch (error) {
          Logger.error(error as Error, {
            tags: { feature: 'card', provider: pid },
            context: {
              name: 'CardController',
              data: { method: 'resetAll/providerCleanup' },
            },
          });
        }
      }

      this.currentSession = null;
      this.refreshPromise = null;
      this.invalidateFetch();
      this.#invalidateRedeemWithdrawal();
      this.#cardLinksGeneration += 1;
      this.#cardLinksFetchPromise = null;
      this.#cardLinkWriteQueues = {};
      this.#clearCardLinkBackfill();
      this.update(() => ({ ...defaultCardControllerState }));

      ReduxService.store.dispatch(resetCardState());
    } catch (error) {
      Logger.error(error as Error, {
        tags: { feature: 'card' },
        context: { name: 'CardController', data: { method: 'resetAll' } },
      });
    }
  }

  async validateAndRefreshSession(): Promise<{
    isAuthenticated: boolean;
    location?: string;
  }> {
    const tokens = await this.getValidTokens();

    if (!tokens) return { isAuthenticated: false };
    return { isAuthenticated: true, location: tokens.location };
  }

  /**
   * Post-auth sync for tokens written outside `submitCredentials` (e.g. onboarding vault write).
   * Clears stale card home data and force-refetches authenticated home data.
   */
  async syncSessionAfterExternalAuth(): Promise<void> {
    const { isAuthenticated } = await this.validateAndRefreshSession();
    if (!isAuthenticated) return;
    this.#invalidateAndClear();
    await this.fetchCardHomeData({ force: true });
    const home = this.state.cardHomeData as {
      account?: { verificationStatus?: string };
    } | null;
    this.#recordProviderLoginWithLogging(
      CardProviderIds.Baanx,
      home?.account?.verificationStatus === 'VERIFIED'
        ? 'active'
        : 'onboarding',
    );
  }

  // -- Token helpers --

  /**
   * Returns valid auth tokens, refreshing if needed.
   * Returns null if no tokens exist or refresh fails (marks unauthenticated).
   * Concurrent callers share the same in-flight refresh to avoid token races.
   */
  private async getValidTokens(): Promise<CardAuthTokens | null> {
    const pid = this.state.activeProviderId;
    if (!pid) return null;

    const tokens = await CardTokenStore.get(pid);
    if (!tokens) {
      this.markUnauthenticated(this.state.lastUnauthenticatedReason);
      return null;
    }

    const provider = this.getActiveProvider();
    const validity = provider.validateTokens(tokens);

    if (validity === 'valid') {
      this.#markAuthenticatedWithLocation(
        pid,
        tokens.location,
        tokens.providerUserId ?? tokens.cardholderAccountId ?? null,
      );
      return tokens;
    }

    if (validity === 'needs_refresh') {
      this.refreshPromise ??= this.#doRefresh(pid, tokens).finally(() => {
        this.refreshPromise = null;
      });
      return this.refreshPromise;
    }

    // expired
    await this.clearTokens();
    this.markUnauthenticated(null);
    return null;
  }

  private async requireValidTokens(): Promise<CardAuthTokens> {
    const tokens = await this.getValidTokens();
    if (!tokens) {
      throw new CardProviderError(
        CardProviderErrorCode.InvalidCredentials,
        'Not authenticated',
      );
    }
    return tokens;
  }

  async #doRefresh(
    pid: string,
    tokens: CardAuthTokens,
  ): Promise<CardAuthTokens | null> {
    try {
      const refreshed = await this.getActiveProvider().refreshTokens(tokens);
      const fresh: CardAuthTokens = {
        ...refreshed,
        providerUserId:
          refreshed.providerUserId ??
          tokens.providerUserId ??
          tokens.cardholderAccountId,
        profileId: tokens.profileId,
      };
      await CardTokenStore.set(pid, fresh);
      this.#markAuthenticatedWithLocation(
        pid,
        fresh.location,
        fresh.providerUserId ?? fresh.cardholderAccountId ?? null,
      );
      return fresh;
    } catch (error) {
      Logger.error(error as Error, {
        tags: { feature: 'card', provider: pid },
        context: { name: 'CardController', data: { method: '#doRefresh' } },
      });
      if (
        error instanceof CardProviderError &&
        error.code === CardProviderErrorCode.InvalidCredentials
      ) {
        await this.#handleSessionExpired();
      }
      return null;
    }
  }

  /**
   * Forces a token refresh regardless of local clock validity.
   */
  async #forceRefresh(
    rejected: CardAuthTokens,
  ): Promise<CardAuthTokens | null> {
    const pid = this.state.activeProviderId;
    if (!pid) return null;

    const tokens = await CardTokenStore.get(pid);
    if (!tokens) {
      this.markUnauthenticated(this.state.lastUnauthenticatedReason);
      return null;
    }

    // Another caller may have refreshed while this request was in flight.
    if (tokens.accessToken !== rejected.accessToken) {
      return tokens;
    }

    if (!tokens.refreshToken) {
      // 401 with no refresh token to fall back on — session unrecoverable.
      await this.#handleSessionExpired('onboarding_token_revoked');
      return null;
    }

    this.refreshPromise ??= this.#doRefresh(pid, tokens).finally(() => {
      this.refreshPromise = null;
    });
    return this.refreshPromise;
  }

  /**
   * Runs an authenticated provider operation with a single 401-retry.
   */
  async #executeWithAuthRetry<T>(
    tokens: CardAuthTokens,
    operation: (validTokens: CardAuthTokens) => Promise<T>,
  ): Promise<T> {
    try {
      return await operation(tokens);
    } catch (error) {
      if (!isCardAuthTokenError(error)) throw error;

      const fresh = await this.#forceRefresh(tokens);
      if (!fresh) throw error;

      try {
        return await operation(fresh);
      } catch (retryError) {
        if (isCardAuthTokenError(retryError)) {
          await this.#handleSessionExpired();
        }
        throw retryError;
      }
    }
  }

  /**
   * requireValidTokens + #executeWithAuthRetry: the standard wrapper for
   * every authenticated provider pass-through.
   */
  async #withAuthRetry<T>(
    operation: (validTokens: CardAuthTokens) => Promise<T>,
  ): Promise<T> {
    const tokens = await this.requireValidTokens();
    return this.#executeWithAuthRetry(tokens, operation);
  }

  #markAuthenticatedWithLocation(
    pid: string,
    location: string,
    providerUserId: string | null,
  ): void {
    this.update((s) => {
      s.isAuthenticated = true;
      s.providerUserId = providerUserId;
      s.lastUnauthenticatedReason = null;
      (s.providerData as unknown as Record<string, Record<string, string>>)[
        pid
      ] = {
        ...((
          s.providerData as unknown as Record<string, Record<string, string>>
        )[pid] ?? {}),
        location,
      };
    });
  }

  // -- Data pass-throughs --

  getCapabilities(providerId?: CardProviderId): CardProviderCapabilities {
    const provider = providerId
      ? this.providers[providerId]
      : this.getActiveProvider();
    if (!provider) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        `No provider: ${providerId}`,
      );
    }
    return provider.capabilities;
  }

  async getCardHomeData(address: string): Promise<CardHomeData> {
    const tokens = await this.getValidTokens();
    const provider = this.getActiveProvider();
    if (tokens) {
      return this.#executeWithAuthRetry(tokens, (validTokens) =>
        provider.getCardHomeData(address, validTokens),
      );
    }

    return emptyCardHomeData();
  }

  #restoreCardHomeDataAfterOptimisticFailure(
    previous: CardHomeData | null,
  ): void {
    if (!this.state.isAuthenticated) return;

    this.update((s) => {
      (s as unknown as CardControllerState).cardHomeData =
        previous as unknown as Record<string, Json>;
    });
  }

  // Refetches the whole home data, not just the card: providers derive
  // `actions` (e.g. Add funds) from the card status.
  async #refreshCardAfterStatusChange(method: string): Promise<void> {
    const address = this.#getSelectedEvmAddress();
    if (!address) {
      return;
    }
    const generation = this.fetchGeneration;
    try {
      const freshData = await this.#withAuthRetry((tokens) =>
        this.getActiveProvider().getCardHomeData(address, tokens),
      );
      if (generation === this.fetchGeneration && this.state.cardHomeData) {
        this.update((s) => {
          (s as unknown as CardControllerState).cardHomeData =
            freshData as unknown as Record<string, Json>;
          s.cardHomeDataAddress = address;
        });
        this.#lastFetchedAt = Date.now();
      }
    } catch (refreshError) {
      if (!this.state.isAuthenticated) {
        throw refreshError;
      }

      Logger.error(refreshError as Error, {
        tags: { feature: 'card' },
        context: {
          name: 'CardController',
          data: { method },
        },
      });
    }
  }

  async freezeCard(cardId: string): Promise<void> {
    const previous = this.state.cardHomeData as unknown as CardHomeData | null;
    if (previous?.card) {
      this.update((s) => {
        (s as unknown as CardControllerState).cardHomeData = {
          ...previous,
          card: { ...previous.card, status: CardStatus.FROZEN } as CardDetails,
        } as unknown as Record<string, Json>;
      });
    }
    try {
      await this.#withAuthRetry((tokens) =>
        this.getActiveProvider().freezeCard(cardId, tokens),
      );
      await this.#refreshCardAfterStatusChange('freezeCard/refresh');
    } catch (error) {
      this.#restoreCardHomeDataAfterOptimisticFailure(previous);
      throw error;
    }
  }

  async unfreezeCard(cardId: string): Promise<void> {
    const previous = this.state.cardHomeData as unknown as CardHomeData | null;
    if (previous?.card) {
      this.update((s) => {
        (s as unknown as CardControllerState).cardHomeData = {
          ...previous,
          card: { ...previous.card, status: CardStatus.ACTIVE } as CardDetails,
        } as unknown as Record<string, Json>;
      });
    }
    try {
      await this.#withAuthRetry((tokens) =>
        this.getActiveProvider().unfreezeCard(cardId, tokens),
      );
      await this.#refreshCardAfterStatusChange('unfreezeCard/refresh');
    } catch (error) {
      this.#restoreCardHomeDataAfterOptimisticFailure(previous);
      throw error;
    }
  }

  async refreshCardStatus(): Promise<CardDetails | null> {
    try {
      return await this.#withAuthRetry((tokens) =>
        this.getActiveProvider().getCardDetails(tokens),
      );
    } catch {
      return null;
    }
  }

  async getCardDetailsView(
    params: CardSecureViewParams,
  ): Promise<CardDetailsView> {
    const provider = this.getActiveProvider();
    const getCardDetailsView = provider.getCardDetailsView?.bind(provider);
    if (!getCardDetailsView) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Card details view not supported',
      );
    }
    return this.#withAuthRetry((tokens) => getCardDetailsView(tokens, params));
  }

  async getCardPinView(params: CardSecureViewParams): Promise<CardSecureView> {
    const provider = this.getActiveProvider();
    const getCardPinView = provider.getCardPinView?.bind(provider);
    if (!getCardPinView) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Card PIN view not supported',
      );
    }
    return this.#withAuthRetry((tokens) => getCardPinView(tokens, params));
  }

  async setCardPin(cardId: string, newPin: string): Promise<void> {
    const provider = this.getActiveProvider();
    const setCardPin = provider.setCardPin?.bind(provider);
    if (!setCardPin) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Card PIN set not supported',
      );
    }
    return this.#withAuthRetry((tokens) => setCardPin(cardId, newPin, tokens));
  }

  async getCardSensitiveDetails(): Promise<CardSensitiveDetails> {
    const provider = this.getActiveProvider();
    const getCardSensitiveDetails =
      provider.getCardSensitiveDetails?.bind(provider);
    if (!getCardSensitiveDetails) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Card sensitive details not supported',
      );
    }
    return this.#withAuthRetry((tokens) => getCardSensitiveDetails(tokens));
  }

  /**
   * Funding source id for this Money account address on the active provider's
   * channel. Reuses a matching source, or creates one.
   */
  async resolveMoneyAccountFundingSourceId(
    moneyAccountAddress: string,
    options?: {
      existingId?: string;
      fundingChannelId?: string;
      explicitVault?: boolean;
      fundedVault?: 'standard' | 'premium';
      reuseOnly?: boolean;
    },
  ): Promise<string> {
    const provider = this.getActiveProvider();
    const resolveMoneyAccountFundingSource =
      provider.resolveMoneyAccountFundingSource?.bind(provider);
    if (!resolveMoneyAccountFundingSource) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Money account funding source resolution not supported',
      );
    }
    const source = await this.#withAuthRetry((tokens) =>
      options
        ? resolveMoneyAccountFundingSource(moneyAccountAddress, tokens, options)
        : resolveMoneyAccountFundingSource(moneyAccountAddress, tokens),
    );
    return source.id;
  }

  async createFundingSource(): Promise<CardFundingSourceResult> {
    const provider = this.getActiveProvider();
    const createFundingSource = provider.createFundingSource?.bind(provider);
    if (!createFundingSource) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Funding source creation not supported',
      );
    }
    return this.#withAuthRetry((tokens) => createFundingSource(tokens));
  }

  async getFundingSources(): Promise<CardFundingSourceResult[]> {
    const provider = this.getActiveProvider();
    const getFundingSources = provider.getFundingSources?.bind(provider);
    if (!getFundingSources) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Listing funding sources not supported',
      );
    }
    return this.#withAuthRetry((tokens) => getFundingSources(tokens));
  }

  async getResumeCardInfo(): Promise<CardResumeInfo | null> {
    const provider = this.providers[CardProviderIds.Immersve];
    if (!(provider instanceof ImmersveProvider)) {
      return null;
    }
    return this.#withAuthRetry((tokens) => provider.getResumeCardInfo(tokens));
  }

  /**
   * Fetches supported regions + legal documents via MetaMask Card API.
   * Unauthenticated; usable during SignUp before provider SIWE/login.
   */
  async getSupportedRegions(
    providerId: CardProviderId,
  ): Promise<CardApiSupportedRegionsResponse> {
    try {
      return await this.cardService.getSupportedRegions(providerId);
    } catch (error) {
      if (error instanceof CardApiError && error.statusCode === 502) {
        throw new CardProviderError(
          CardProviderErrorCode.ServerError,
          'Supported regions are temporarily unavailable',
          502,
        );
      }
      if (error instanceof CardApiError) {
        throw new CardProviderError(
          error.statusCode === 0
            ? CardProviderErrorCode.Network
            : CardProviderErrorCode.Unknown,
          error.message,
          error.statusCode,
        );
      }
      throw error;
    }
  }

  async getSpendingPrerequisites(
    fundingSourceId: string,
    params: CardSpendingPrerequisitesParams,
  ): Promise<CardSpendingPrerequisitesResult> {
    const provider = this.getActiveProvider();
    const getSpendingPrerequisites =
      provider.getSpendingPrerequisites?.bind(provider);
    if (!getSpendingPrerequisites) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Spending prerequisites not supported',
      );
    }
    return this.#withAuthRetry((tokens) =>
      getSpendingPrerequisites(fundingSourceId, params, tokens),
    );
  }

  async createCard(fundingSourceId: string): Promise<CardCreateResult> {
    const provider = this.getActiveProvider();
    const createCard = provider.createCard?.bind(provider);
    if (!createCard) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Card creation not supported',
      );
    }
    const pid = this.state.activeProviderId;
    try {
      const result = await this.#withAuthRetry((tokens) =>
        createCard(fundingSourceId, tokens),
      );
      this.#recordCreatedCard(pid);
      return result;
    } catch (error) {
      if (
        error instanceof CardProviderError &&
        error.code === CardProviderErrorCode.Conflict
      ) {
        this.#recordCreatedCard(pid);
      }
      throw error;
    }
  }

  /**
   * The card now exists at the provider. Record it active without an address,
   * so an existing account ref stays put and no wallet is asked to sign.
   */
  #recordCreatedCard(provider: CardProviderId | null): void {
    if (!provider) return;
    this.#recordProviderMilestone(provider, 'active', {}, 'createCard').catch(
      () => undefined,
    );
  }

  async getContactDetails(): Promise<CardContactDetails> {
    const provider = this.getActiveProvider();
    const getContactDetails = provider.getContactDetails?.bind(provider);
    if (!getContactDetails) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Contact details retrieval not supported',
      );
    }
    return this.#withAuthRetry((tokens) => getContactDetails(tokens));
  }

  async patchContactDetails(details: CardContactDetails): Promise<void> {
    const provider = this.getActiveProvider();
    const patchContactDetails = provider.patchContactDetails?.bind(provider);
    if (!patchContactDetails) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Contact details update not supported',
      );
    }
    return this.#withAuthRetry((tokens) =>
      patchContactDetails(details, tokens),
    );
  }

  async getUserDetails(): Promise<UserResponse> {
    const provider = this.getActiveProvider();
    const getUserDetails = provider.getUserDetails?.bind(provider);
    if (!getUserDetails) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'User details not supported',
      );
    }
    return this.#withAuthRetry((tokens) => getUserDetails(tokens));
  }

  async updateAssetPriority(
    asset: CardFundingAsset,
    allAssets: CardFundingAsset[],
  ): Promise<void> {
    const previous = this.state.cardHomeData as unknown as CardHomeData | null;
    if (previous) {
      const reordered = reorderAssets(asset, allAssets);
      const newPrimary = pickPrimaryFromReordered(reordered);
      const reorderedSupported = reorderAssets(
        asset,
        previous.availableFundingAssets,
      );
      this.update((s) => {
        (s as unknown as CardControllerState).cardHomeData = {
          ...previous,
          fundingAssets: reordered,
          primaryFundingAsset: newPrimary,
          availableFundingAssets: reorderedSupported,
        } as unknown as Record<string, Json>;
      });
    }
    try {
      const provider = this.getActiveProvider();
      const updateAssetPriority = provider.updateAssetPriority?.bind(provider);
      if (!updateAssetPriority) {
        throw new CardProviderError(
          CardProviderErrorCode.Unknown,
          'Asset priority not supported',
        );
      }
      await this.#withAuthRetry((tokens) =>
        updateAssetPriority(asset, allAssets, tokens),
      );
    } catch (error) {
      this.#restoreCardHomeDataAfterOptimisticFailure(previous);
      throw error;
    }
  }

  async approveFunding(params: FundingApprovalParams): Promise<void> {
    const provider = this.getActiveProvider();
    const approveFunding = provider.approveFunding?.bind(provider);
    if (!approveFunding) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Funding approval not supported',
      );
    }
    return this.#withAuthRetry((tokens) => approveFunding(params, tokens));
  }

  async fetchDelegationChallenge(params: {
    network: string;
    address: string;
    faucet?: boolean;
  }): Promise<DelegationChallengeResponse> {
    const provider = this.getActiveProvider();
    const fetchDelegationChallenge =
      provider.fetchDelegationChallenge?.bind(provider);
    if (!fetchDelegationChallenge) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Delegation challenge not supported',
      );
    }
    return this.#withAuthRetry((tokens) =>
      fetchDelegationChallenge(params, tokens),
    );
  }

  /**
   * Builds the provider-specific SIWE message used to prove address ownership
   * before a Card delegation approval. Active provider owns wording,
   * chain-id mapping, and any EVM/Solana variants.
   */
  generateCardDelegationSignatureMessage(params: {
    network: string;
    address: string;
    nonce: string;
    caipChainId?: string;
  }): string {
    const provider = this.getActiveProvider();
    if (!provider.generateCardDelegationSignatureMessage) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Card delegation signature message not supported',
      );
    }
    return provider.generateCardDelegationSignatureMessage(params);
  }

  /**
   * Links a primary Money account to Card by approving the provider's spender
   * from the Money account and completing that provider's funding flow.
   *
   * Provider-specific work (Baanx delegation challenge and post-approval,
   * Immersve funding source and card creation) lives in
   * `prepareMoneyAccountLink` / `completeMoneyAccountLink`. The approval
   * itself is always a gas-sponsored ERC-20 approve via
   * `TransactionController:addTransactionBatch` with `requireApproval: false`
   * and `isGasFeeSponsored: true`, so it never opens the Confirmations modal.
   *
   * Pre-flight enforces one invariant before any provider call: Monad gas
   * sponsorship must be enabled.
   *
   * EIP-7702 upgrade is handled atomically by `Delegation7702PublishHook`
   * when the Money account has no existing delegation.
   *
   * @param params.moneyAccountAddress - The primary Money account address.
   * @param params.delegationAmountHuman - Allowance in human-readable units.
   * Pass `"0"` to revoke.
   * @param params.approveBothVaults - Submit the provider's second vault
   * approval when it returns one. A revoke never uses this.
   * @param params.fundedVault - Initial funding source for a dual approval.
   * @param params.linkedCard - The card was linked before its owner joined
   * Orange. Only the missing premium approval is sent, and nothing is sent
   * when it is already on-chain.
   */
  async linkMoneyAccountCard(params: {
    moneyAccountAddress: string;
    delegationAmountHuman: string;
    approveBothVaults?: boolean;
    fundedVault?: 'standard' | 'premium';
    linkedCard?: boolean;
  }): Promise<void> {
    if (this.state.moneyAccountCardLinkInProgress) {
      throw new CardLinkageInProgressError();
    }
    this.update((state) => {
      state.moneyAccountCardLinkInProgress = true;
    });
    try {
      await this.#linkMoneyAccountCardUnsafe(params);
    } finally {
      this.update((state) => {
        state.moneyAccountCardLinkInProgress = false;
      });
    }
  }

  isLinkageInProgress(): boolean {
    return this.state.moneyAccountCardLinkInProgress;
  }

  /** True when this Money account still owes a premium-first spending order. */
  isPremiumFirstReorderPending(address: string): boolean {
    const key = address.toLowerCase();
    return (this.state.premiumFirstReorderPending ?? []).some(
      (item) => item.toLowerCase() === key,
    );
  }

  /** Remember that this Money account still owes a premium-first order. */
  markPremiumFirstReorderPending(address: string): void {
    const key = address.toLowerCase();
    if (this.isPremiumFirstReorderPending(key)) {
      return;
    }
    this.update((state) => {
      state.premiumFirstReorderPending = [
        ...(state.premiumFirstReorderPending ?? []),
        key,
      ];
    });
  }

  /** The premium-first order landed, or the member chose their own order. */
  clearPremiumFirstReorderPending(address: string): void {
    const key = address.toLowerCase();
    if (!this.isPremiumFirstReorderPending(key)) {
      return;
    }
    this.update((state) => {
      state.premiumFirstReorderPending = (
        state.premiumFirstReorderPending ?? []
      ).filter((item) => item.toLowerCase() !== key);
    });
  }

  async #linkMoneyAccountCardUnsafe(params: {
    moneyAccountAddress: string;
    delegationAmountHuman: string;
    approveBothVaults?: boolean;
    fundedVault?: 'standard' | 'premium';
    linkedCard?: boolean;
  }): Promise<void> {
    const {
      moneyAccountAddress,
      delegationAmountHuman,
      approveBothVaults,
      fundedVault,
      linkedCard,
    } = params;

    let fromAddress: string;
    try {
      const checksummed = safeToChecksumAddress(moneyAccountAddress);
      if (!checksummed) throw new Error();
      fromAddress = checksummed;
    } catch {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Invalid Money account address',
      );
    }

    if (!delegationAmountHuman) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Delegation amount is required',
      );
    }

    // Fail fast before any transaction work when there is no usable session.
    await this.requireValidTokens();
    const provider = this.getActiveProvider();
    const prepare = provider.prepareMoneyAccountLink?.bind(provider);
    const complete = provider.completeMoneyAccountLink?.bind(provider);
    if (!prepare || !complete) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Money account card delegation is not supported for this provider',
      );
    }

    const reduxState = ReduxService.store.getState();
    const standardVault = selectMoneyAccountVaultConfig(reduxState);
    const premiumVault = selectMoneyAccountPremiumVaultConfig(reduxState);
    const expectedVaultTokens = {
      standard: standardVault?.boringVault,
      premium: premiumVault?.boringVault,
      ...(standardVault?.chainId ? { chainId: standardVault.chainId } : {}),
      ...(premiumVault?.chainId
        ? { premiumChainId: premiumVault.chainId }
        : {}),
    };
    let delegationSettings =
      await this.#resolveMoneyAccountDelegationSettingsOrRefetch();
    if (
      approveBothVaults &&
      provider.capabilities.usesMoneyAccountDelegationSettings &&
      !resolveBaanxVaultTokens(delegationSettings, expectedVaultTokens).ok
    ) {
      await this.fetchCardHomeData({ force: true });
      delegationSettings =
        (this.state.cardHomeData as unknown as CardHomeData | null)
          ?.delegationSettings ?? null;
    }
    const preparation = await this.#withAuthRetry((tokens) =>
      prepare(
        {
          moneyAccountAddress: fromAddress,
          amountHuman: delegationAmountHuman,
          delegationSettings,
          ...(approveBothVaults
            ? {
                approveBothVaults,
                fundedVault,
                expectedVaultTokens,
                ...(linkedCard ? { linkedCard } : {}),
              }
            : {}),
        } satisfies PrepareMoneyAccountLinkParams,
        tokens,
      ),
    );

    const chainNumber = Number(
      parseCaipChainId(preparation.caipChainId).reference,
    );
    this.#assertGasSponsorship(chainNumber);

    const signDelegationMessage = async (message: string): Promise<string> =>
      this.messenger.call('KeyringController:signPersonalMessage', {
        data: `0x${Buffer.from(message, 'utf8').toString('hex')}`,
        from: fromAddress,
      });
    const signatureMessage = preparation.context.signatureMessage;
    const sigHash = signatureMessage
      ? await signDelegationMessage(signatureMessage)
      : undefined;

    const dualTargets =
      parseFloat(delegationAmountHuman) !== 0 &&
      preparation.approvals &&
      preparation.approvals.length > 1
        ? preparation.approvals
        : null;
    let txHash = '';
    let confirmedApprovals: ConfirmedMoneyAccountApproval[] | undefined;
    if (dualTargets) {
      confirmedApprovals = await this.#confirmDualMoneyAccountApprovals({
        fromAddress,
        amountHuman: delegationAmountHuman,
        targets: dualTargets,
        batch: preparation.approvalBatch ?? 'sequential',
        premiumOnly: linkedCard === true,
      });
      txHash =
        confirmedApprovals.find((approval) => approval.vault === fundedVault)
          ?.txHash ??
        confirmedApprovals.find((approval) => approval.txHash)?.txHash ??
        '';
    } else {
      const amountInMinimalUnits = toTokenMinimalUnit(
        delegationAmountHuman,
        preparation.decimals,
      ).toString();
      const data = encodeErc20ApproveCalldata(
        preparation.spender,
        amountInMinimalUnits,
      );
      const hexChainId = numberToHex(chainNumber) as Hex;
      const networkClientId = this.messenger.call(
        'NetworkController:findNetworkClientIdByChainId',
        hexChainId,
      );
      const tokenAddress = preparation.tokenAddress;

      const { transactionMeta: confirmedMeta } =
        await awaitTransactionConfirmed({
          messenger: this
            .messenger as unknown as AwaitTransactionConfirmedMessenger,
          submit: async () => {
            const { batchId } = await this.messenger.call(
              'TransactionController:addTransactionBatch',
              {
                from: fromAddress as Hex,
                networkClientId,
                origin: TransactionTypes.MMM_CARD,
                requireApproval: false,
                disableHook: true,
                disableSequential: true,
                isGasFeeSponsored: true,
                transactions: [
                  {
                    params: {
                      to: tokenAddress as Hex,
                      data: data as Hex,
                      value: '0x0' as Hex,
                    },
                    type: TransactionType.tokenMethodApprove,
                  },
                ],
              },
            );

            const innerTx = await this.#findInnerTxForBatch(batchId);
            return {
              result: Promise.resolve(''),
              transactionMeta: innerTx,
            };
          },
        });
      txHash = confirmedMeta.hash ?? '';
    }

    await this.#withAuthRetry((tokens) =>
      complete(
        {
          moneyAccountAddress: fromAddress,
          amountHuman: delegationAmountHuman,
          txHash,
          sigHash,
          context: preparation.context,
          ...(confirmedApprovals ? { confirmedApprovals } : {}),
          signMessage: signDelegationMessage,
        } satisfies CompleteMoneyAccountLinkParams,
        tokens,
      ),
    );

    try {
      await this.fetchCardHomeData({ force: true });
    } catch (error) {
      Logger.error(
        error instanceof Error ? error : new Error(String(error)),
        'CardController.linkMoneyAccountCard: post-link refresh failed',
      );
    }
  }

  async #confirmDualMoneyAccountApprovals(params: {
    fromAddress: string;
    amountHuman: string;
    targets: MoneyAccountApprovalTarget[];
    batch: 'sequential' | 'atomic';
    premiumOnly: boolean;
  }): Promise<ConfirmedMoneyAccountApproval[]> {
    const invalid = validateMoneyAccountApprovalTargets(params.targets);
    if (invalid) {
      throw new CardProviderError(CardProviderErrorCode.Unknown, invalid);
    }
    for (const target of params.targets) {
      this.#assertGasSponsorship(
        Number(parseCaipChainId(target.caipChainId).reference),
      );
    }
    const readAllowances =
      this.getActiveProvider().readMoneyAccountApprovalAllowances?.bind(
        this.getActiveProvider(),
      );
    if (!readAllowances) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Money Account allowance read is unavailable',
      );
    }
    const allowances = await readAllowances(params.fromAddress, params.targets);
    const requestedByToken: Record<string, bigint> = {};
    for (const target of params.targets) {
      requestedByToken[target.tokenAddress.toLowerCase()] = BigInt(
        toTokenMinimalUnit(params.amountHuman, target.decimals).toString(),
      );
    }
    let submit: MoneyAccountApprovalTarget[];
    let satisfied: MoneyAccountApprovalTarget[];
    try {
      const partitioned = partitionMoneyAccountApprovals({
        targets: params.targets,
        allowances,
        requestedByToken,
      });
      submit = params.premiumOnly
        ? partitioned.submit.filter(
            (target) => target.vault === MoneyAccountVault.Premium,
          )
        : partitioned.submit;
      satisfied = partitioned.satisfied;
    } catch (error) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        error instanceof Error
          ? error.message
          : 'Money Account allowance read is unavailable',
      );
    }

    const hashless = satisfied.filter(
      (target) => !this.#confirmedApprovalHash(params.fromAddress, target),
    );
    const unlisted =
      hashless.length > 0
        ? await this.#unlistedMoneyAccountVaults(params.fromAddress, hashless)
        : null;
    const remembered: ConfirmedMoneyAccountApproval[] = [];
    const resend: MoneyAccountApprovalTarget[] = [];
    for (const target of satisfied) {
      const txHash = this.#confirmedApprovalHash(params.fromAddress, target);
      if (txHash) {
        remembered.push({
          vault: target.vault,
          tokenAddress: target.tokenAddress,
          txHash,
        });
        continue;
      }
      const key = target.tokenAddress.toLowerCase();
      if (unlisted?.has(key)) {
        resend.push(target);
        continue;
      }
      if (unlisted) {
        continue;
      }
      remembered.push({
        vault: target.vault,
        tokenAddress: target.tokenAddress,
        txHash: '',
      });
    }
    const forceAddresses = new Set(
      resend.map((target) => target.tokenAddress.toLowerCase()),
    );
    submit = [...submit, ...resend];
    if (params.batch === 'atomic' && submit.length > 1) {
      const submitted = await this.#confirmAtomicMoneyAccountApprovals(
        params.fromAddress,
        params.amountHuman,
        submit,
        forceAddresses,
      );
      return [...remembered, ...submitted];
    }

    const confirmed: ConfirmedMoneyAccountApproval[] = [];
    for (const target of submit) {
      const txHash = await this.#confirmOneMoneyAccountApproval(
        params.fromAddress,
        target,
        params.amountHuman,
        forceAddresses.has(target.tokenAddress.toLowerCase()),
      );
      confirmed.push({
        vault: target.vault,
        tokenAddress: target.tokenAddress,
        txHash,
      });
    }
    return params.batch === 'atomic'
      ? [...remembered, ...confirmed]
      : confirmed;
  }

  /**
   * Token addresses Exodus does not list for this account. Null when the
   * provider has no Exodus registry, so the caller keeps the previous path.
   */
  async #unlistedMoneyAccountVaults(
    address: string,
    targets: MoneyAccountApprovalTarget[],
  ): Promise<Set<string> | null> {
    const list = this.getActiveProvider().listedMoneyAccountAllowances?.bind(
      this.getActiveProvider(),
    );
    if (!list) {
      return null;
    }
    const rows = await this.#withAuthRetry(async (tokens) =>
      list(address, tokens),
    );
    const listed = new Set(
      rows
        .filter((row) => {
          const value = Number(row.allowance ?? '0');
          return Number.isFinite(value) && value > 0;
        })
        .map((row) => row.currency.toLowerCase()),
    );
    const unlisted = new Set<string>();
    for (const target of targets) {
      const currency =
        target.vault === 'premium'
          ? BaanxVaultCurrency.Pvmusd
          : BaanxVaultCurrency.Veda;
      if (!listed.has(currency)) {
        unlisted.add(target.tokenAddress.toLowerCase());
      }
    }
    return unlisted;
  }

  #confirmedApprovalHash(
    fromAddress: string,
    target: MoneyAccountApprovalTarget,
  ): string {
    const chainNumber = Number(parseCaipChainId(target.caipChainId).reference);
    const observation = observeApprovalTransaction(
      this.#observedApprovalTransactions(),
      {
        tokenAddress: target.tokenAddress,
        spender: target.spender,
        from: fromAddress,
        chainId: numberToHex(chainNumber),
      },
    );
    return observation.kind === 'confirmed' ? observation.hash : '';
  }

  async #confirmAtomicMoneyAccountApprovals(
    fromAddress: string,
    amountHuman: string,
    targets: MoneyAccountApprovalTarget[],
    forceAddresses?: ReadonlySet<string>,
  ): Promise<ConfirmedMoneyAccountApproval[]> {
    const [first] = targets;
    if (!first) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Money Account approval targets are missing',
      );
    }
    const chainNumber = Number(parseCaipChainId(first.caipChainId).reference);
    const hexChainId = numberToHex(chainNumber);
    const resendAddresses = forceAddresses ?? new Set<string>();
    const pendingIds = targets.map((target) => {
      const requestedAmount = toTokenMinimalUnit(
        amountHuman,
        target.decimals,
      ).toString();
      const observation = observeApprovalTransaction(
        this.#observedApprovalTransactions(),
        {
          tokenAddress: target.tokenAddress,
          spender: target.spender,
          from: fromAddress,
          chainId: hexChainId,
        },
      );
      const resend = resendAddresses.has(target.tokenAddress.toLowerCase());
      if (observation.kind === 'unknown' && !resend) {
        throw new CardProviderError(
          CardProviderErrorCode.Unknown,
          `Money Account approval ${target.tokenAddress} is unresolved`,
        );
      }
      if (
        observation.kind === 'pending' &&
        observation.amount !== requestedAmount
      ) {
        throw new CardProviderError(
          CardProviderErrorCode.Unknown,
          `Money Account approval ${target.tokenAddress} conflicts with pending work`,
        );
      }
      return observation.kind === 'pending' ? observation.id : null;
    });
    const pendingId = pendingIds.find((id) => id);
    if (pendingId && pendingIds.some((id) => id !== pendingId)) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Money Account approval conflicts with pending work',
      );
    }
    const networkClientId = this.messenger.call(
      'NetworkController:findNetworkClientIdByChainId',
      hexChainId,
    );
    const from = this.#requireApprovalHex(fromAddress, 'from');
    const { transactionMeta } = await awaitTransactionConfirmed({
      messenger: this.messenger,
      submit: async () => {
        if (pendingId) {
          const existing = this.#observedApprovalTransactions().find(
            (transaction) => transaction.id === pendingId,
          );
          if (!existing) {
            throw new CardProviderError(
              CardProviderErrorCode.Unknown,
              `Money Account approval ${pendingId} disappeared`,
            );
          }
          return {
            result: Promise.resolve(''),
            transactionMeta: existing as unknown as TransactionMeta,
          };
        }
        const { batchId } = await this.messenger.call(
          'TransactionController:addTransactionBatch',
          {
            from,
            networkClientId,
            origin: TransactionTypes.MMM_CARD,
            requireApproval: false,
            disableHook: true,
            disableSequential: true,
            atomic: true,
            isGasFeeSponsored: true,
            transactions: targets.map((target) => ({
              params: {
                to: this.#requireApprovalHex(target.tokenAddress, 'to'),
                data: this.#requireApprovalHex(
                  encodeErc20ApproveCalldata(
                    target.spender,
                    toTokenMinimalUnit(amountHuman, target.decimals).toString(),
                  ),
                  'data',
                ),
                value: '0x0',
              },
              type: TransactionType.tokenMethodApprove,
            })),
          },
        );
        return {
          result: Promise.resolve(''),
          transactionMeta: await this.#findInnerTxForBatch(batchId),
        };
      },
    });
    const txHash = transactionMeta.hash ?? '';
    if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Money Account approval proof is unavailable',
      );
    }
    const networkClient = this.messenger.call(
      'NetworkController:getNetworkClientById',
      networkClientId,
    );
    const receipt = await networkClient?.provider?.request({
      method: 'eth_getTransactionReceipt',
      params: [txHash],
    });
    const confirmed = receiptConfirmsApprovals(receipt, {
      owner: fromAddress,
      approvals: targets.map((target) => ({
        tokenAddress: target.tokenAddress,
        spender: target.spender,
        amount: toTokenMinimalUnit(amountHuman, target.decimals).toString(),
      })),
    });
    if (!confirmed) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Batch receipt is missing an Approval event',
      );
    }
    return targets.map((target) => ({
      vault: target.vault,
      tokenAddress: target.tokenAddress,
      txHash,
    }));
  }

  async #confirmOneMoneyAccountApproval(
    fromAddress: string,
    target: MoneyAccountApprovalTarget,
    amountHuman: string,
    force = false,
  ): Promise<string> {
    const requestedAmount = toTokenMinimalUnit(
      amountHuman,
      target.decimals,
    ).toString();
    const chainNumber = Number(parseCaipChainId(target.caipChainId).reference);
    const hexChainId = numberToHex(chainNumber);
    const observation = observeApprovalTransaction(
      this.#observedApprovalTransactions(),
      {
        tokenAddress: target.tokenAddress,
        spender: target.spender,
        from: fromAddress,
        chainId: hexChainId,
      },
    );
    if (observation.kind === 'unknown' && !force) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        `Money Account approval ${target.tokenAddress} is unresolved`,
      );
    }
    if (
      observation.kind === 'pending' &&
      observation.amount !== requestedAmount
    ) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        `Money Account approval ${target.tokenAddress} conflicts with pending work`,
      );
    }
    if (!force && observation.kind !== 'pending') {
      const current = await this.#currentApprovalAllowance(fromAddress, target);
      if (current !== null && current > 0n) {
        if (observation.kind === 'confirmed') {
          return observation.hash;
        }
        throw new CardProviderError(
          CardProviderErrorCode.Unknown,
          `Money Account approval ${target.tokenAddress} has an allowance with no confirmed hash`,
        );
      }
    }
    const networkClientId = this.messenger.call(
      'NetworkController:findNetworkClientIdByChainId',
      hexChainId,
    );
    const data = this.#requireApprovalHex(
      encodeErc20ApproveCalldata(target.spender, requestedAmount),
      'data',
    );
    const from = this.#requireApprovalHex(fromAddress, 'from');
    const to = this.#requireApprovalHex(target.tokenAddress, 'to');
    const { transactionMeta } = await awaitTransactionConfirmed({
      messenger: this.messenger,
      submit: async () => {
        if (observation.kind === 'pending') {
          const existing = this.#observedApprovalTransactions().find(
            (transaction) => transaction.id === observation.id,
          );
          if (!existing) {
            throw new CardProviderError(
              CardProviderErrorCode.Unknown,
              `Money Account approval ${observation.id} disappeared`,
            );
          }
          return {
            result: Promise.resolve(''),
            transactionMeta: existing as unknown as TransactionMeta,
          };
        }
        const { batchId } = await this.messenger.call(
          'TransactionController:addTransactionBatch',
          {
            from,
            networkClientId,
            origin: TransactionTypes.MMM_CARD,
            requireApproval: false,
            disableHook: true,
            disableSequential: true,
            isGasFeeSponsored: true,
            transactions: [
              {
                params: {
                  to,
                  data,
                  value: '0x0',
                },
                type: TransactionType.tokenMethodApprove,
              },
            ],
          },
        );
        return {
          result: Promise.resolve(''),
          transactionMeta: await this.#findInnerTxForBatch(batchId),
        };
      },
    });
    return transactionMeta.hash ?? '';
  }

  #isApprovalHex(value: string): value is Hex {
    return /^0x[0-9a-fA-F]*$/.test(value);
  }

  #requireApprovalHex(value: string, label: string): Hex {
    if (!this.#isApprovalHex(value)) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        `Money Account approval ${label} is not hex`,
      );
    }
    return value;
  }

  async #currentApprovalAllowance(
    owner: string,
    target: MoneyAccountApprovalTarget,
  ): Promise<bigint | null> {
    const readAllowances =
      this.getActiveProvider().readMoneyAccountApprovalAllowances?.bind(
        this.getActiveProvider(),
      );
    if (!readAllowances) {
      return null;
    }
    const readings = await readAllowances(owner, [target]);
    const reading = readings.find(
      (item) =>
        item.tokenAddress.toLowerCase() === target.tokenAddress.toLowerCase() &&
        item.spender.toLowerCase() === target.spender.toLowerCase(),
    );
    return reading && /^\d+$/.test(reading.allowance)
      ? BigInt(reading.allowance)
      : null;
  }

  #observedApprovalTransactions(): {
    id: string;
    status: string;
    hash?: string;
    chainId?: string;
    to?: string;
    from?: string;
    data?: string;
    nestedTransactions?: { to?: string; data?: string }[];
  }[] {
    const state = this.messenger.call('TransactionController:getState') as {
      transactions?: {
        id: string;
        status?: string;
        hash?: string;
        chainId?: string;
        txParams?: {
          to?: string;
          from?: string;
          data?: string;
          nestedTransactions?: { to?: string; data?: string }[];
        };
        nestedTransactions?: { to?: string; data?: string }[];
      }[];
    };
    return (state.transactions ?? []).map((transaction) => {
      const nested =
        transaction.nestedTransactions ??
        transaction.txParams?.nestedTransactions;
      return {
        id: transaction.id,
        status: transaction.status ?? '',
        ...(transaction.hash ? { hash: transaction.hash } : {}),
        ...(transaction.chainId ? { chainId: transaction.chainId } : {}),
        ...(transaction.txParams?.to ? { to: transaction.txParams.to } : {}),
        ...(transaction.txParams?.from
          ? { from: transaction.txParams.from }
          : {}),
        ...(transaction.txParams?.data
          ? { data: transaction.txParams.data }
          : {}),
        ...(nested ? { nestedTransactions: nested } : {}),
      };
    });
  }

  #assertGasSponsorship(chainNumber: number): void {
    const hexChainId = numberToHex(chainNumber) as Hex;
    const isEnabled = getGasFeesSponsoredNetworkEnabled(
      ReduxService.store.getState() as RootState,
    )(hexChainId);
    if (!isEnabled) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        `Gas sponsorship unavailable for chain ${chainNumber}`,
      );
    }
  }

  async #resolveMoneyAccountDelegationSettingsOrRefetch() {
    const fromState = () => {
      const data = this.state.cardHomeData as unknown as CardHomeData | null;
      return data?.delegationSettings ?? null;
    };
    const settings = fromState();

    // Only providers that spend the Veda token need these settings. A
    // persisted object without Monad/Veda is stale and has to be refreshed.
    // Other providers ignore the settings, and a home-data fetch must not
    // block their link.
    if (
      !this.getActiveProvider().capabilities.usesMoneyAccountDelegationSettings
    ) {
      return settings;
    }

    if (resolveMoneyAccountCardToken(settings)) {
      return settings;
    }

    await this.fetchCardHomeData({ force: true });
    return fromState();
  }

  /**
   * Resolves the inner `TransactionMeta` created by `addTransactionBatch` for
   * a given `batchId`. `addTransactionBatch` returns only the batch id, but
   * `awaitTransactionConfirmed` needs the inner transaction id to match the
   * `transactionConfirmed` event. Polls the TransactionController state with
   * a small bounded retry — the inner tx is emitted into state synchronously
   * during the batch add path, so this almost always resolves on the first
   * read; the retry exists purely to absorb micro-task ordering with the
   * batch-id resolution.
   */
  async #findInnerTxForBatch(batchId: string): Promise<TransactionMeta> {
    const MAX_RETRIES = 5;
    const RETRY_DELAY_MS = 50;
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      const { transactions } = this.messenger.call(
        'TransactionController:getState',
      );
      const match = transactions.find((tx) => tx.batchId === batchId);
      if (match) return match;
      if (attempt < MAX_RETRIES - 1) {
        await new Promise<void>((resolve) =>
          setTimeout(resolve, RETRY_DELAY_MS),
        );
      }
    }
    throw new CardProviderError(
      CardProviderErrorCode.Unknown,
      `Could not find inner transaction for batch ${batchId}`,
    );
  }

  // -- Push Provisioning --

  async createGoogleWalletProvisioningRequest(): Promise<{
    opaquePaymentCard: string;
  }> {
    const provider = this.getActiveProvider();
    const createGoogleWalletProvisioningRequest =
      provider.createGoogleWalletProvisioningRequest?.bind(provider);
    if (!createGoogleWalletProvisioningRequest) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Google Wallet provisioning not supported',
      );
    }
    return this.#withAuthRetry((tokens) =>
      createGoogleWalletProvisioningRequest(tokens),
    );
  }

  async createApplePayProvisioningRequest(
    params: ApplePayProvisioningParams,
  ): Promise<{
    encryptedPassData: string;
    activationData: string;
    ephemeralPublicKey: string;
  }> {
    const provider = this.getActiveProvider();
    const createApplePayProvisioningRequest =
      provider.createApplePayProvisioningRequest?.bind(provider);
    if (!createApplePayProvisioningRequest) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Apple Pay provisioning not supported',
      );
    }
    return this.#withAuthRetry((tokens) =>
      createApplePayProvisioningRequest(params, tokens),
    );
  }

  // -- Cashback --

  async getCashbackWallet(): Promise<CashbackWalletResponse> {
    try {
      const provider = this.getActiveProvider();
      const getCashbackWallet = provider.getCashbackWallet?.bind(provider);
      if (!getCashbackWallet) {
        throw new CardProviderError(
          CardProviderErrorCode.Unknown,
          'Cashback not supported',
        );
      }
      return await this.#withAuthRetry((tokens) => getCashbackWallet(tokens));
    } catch (error) {
      this.#logRedeemError(error, {
        method: 'getCashbackWallet',
        mode: 'cashback',
        step: 'wallet_fetch',
      });
      throw error;
    }
  }

  async getCashbackWithdrawEstimation(): Promise<CashbackWithdrawEstimationResponse> {
    try {
      const provider = this.getActiveProvider();
      const getCashbackWithdrawEstimation =
        provider.getCashbackWithdrawEstimation?.bind(provider);
      if (!getCashbackWithdrawEstimation) {
        throw new CardProviderError(
          CardProviderErrorCode.Unknown,
          'Cashback not supported',
        );
      }
      return await this.#withAuthRetry((tokens) =>
        getCashbackWithdrawEstimation(tokens),
      );
    } catch (error) {
      this.#logRedeemError(error, {
        method: 'getCashbackWithdrawEstimation',
        mode: 'cashback',
        step: 'estimation',
      });
      throw error;
    }
  }

  async withdrawCashback(
    params: CashbackWithdrawParams,
  ): Promise<CashbackWithdrawResponse> {
    return this.withdrawRedeemable({ mode: 'cashback', amount: params.amount });
  }

  // -- Credit --

  async getCreditWallet(): Promise<CreditWalletResponse> {
    try {
      const provider = this.getActiveProvider();
      const getCreditWallet = provider.getCreditWallet?.bind(provider);
      if (!getCreditWallet) {
        throw new CardProviderError(
          CardProviderErrorCode.Unknown,
          'Credit not supported',
        );
      }
      return await this.#withAuthRetry((tokens) => getCreditWallet(tokens));
    } catch (error) {
      this.#logRedeemError(error, {
        method: 'getCreditWallet',
        mode: 'credit',
        step: 'wallet_fetch',
      });
      throw error;
    }
  }

  async getCreditWithdrawEstimation(): Promise<CreditWithdrawEstimationResponse> {
    try {
      const provider = this.getActiveProvider();
      const getCreditWithdrawEstimation =
        provider.getCreditWithdrawEstimation?.bind(provider);
      if (!getCreditWithdrawEstimation) {
        throw new CardProviderError(
          CardProviderErrorCode.Unknown,
          'Credit not supported',
        );
      }
      return await this.#withAuthRetry((tokens) =>
        getCreditWithdrawEstimation(tokens),
      );
    } catch (error) {
      this.#logRedeemError(error, {
        method: 'getCreditWithdrawEstimation',
        mode: 'credit',
        step: 'estimation',
      });
      throw error;
    }
  }

  async withdrawCredit(
    params: CreditWithdrawParams,
  ): Promise<CreditWithdrawResponse> {
    return this.withdrawRedeemable({ mode: 'credit', amount: params.amount });
  }

  /**
   * Emitted here rather than from the redeem screen because monitoring runs for
   * up to three minutes and survives the user navigating away, so a view-side
   * emit would drop exactly the slow failures worth measuring.
   */
  #trackRedeemEvent(
    event: IMetaMetricsEvent,
    properties: Record<string, string | number | null>,
  ): void {
    try {
      analytics.trackEvent(
        AnalyticsEventBuilder.createEventBuilder(event)
          .addProperties({
            provider: this.state.activeProviderId,
            ...properties,
          })
          .build(),
      );
    } catch (error) {
      Logger.error(error as Error, {
        tags: { feature: 'card' },
        context: {
          name: 'CardController',
          data: { method: '#trackRedeemEvent' },
        },
      });
    }
  }

  /**
   * Submits a credit / mUSD Back withdrawal and monitors the returned txHash
   * until confirmed or failed. State lives on the controller so navigating
   * away from the redeem screen does not lose the outcome.
   */
  async withdrawRedeemable(params: {
    mode: RedeemWalletMode;
    amount: string;
    moneyAccountAddress?: string;
  }): Promise<CreditWithdrawResponse | CashbackWithdrawResponse> {
    const { mode } = params;
    const amount = capRedeemAmount(params.amount);
    const existing = this.#getRedeemWithdrawal();
    // Terminal states are stale once the user leaves the redeem UI — allow a
    // fresh submit. The view keeps the button locked through `success` while
    // still mounted for the toast/navigation gap.
    if (existing?.status === 'success' || existing?.status === 'failed') {
      this.clearRedeemWithdrawal();
    } else if (
      existing &&
      (existing.status === 'submitting' || existing.status === 'monitoring')
    ) {
      throw new CardRedeemWithdrawalInProgressError();
    }

    const submittedAt = Date.now();
    const generation = ++this.redeemGeneration;
    const amountBucket = bucketRedeemAmount(amount);
    const moneyAccountAddress = params.moneyAccountAddress;
    if (mode === 'cashback' && moneyAccountAddress) {
      this.update((state) => {
        state.cashbackClaim = {
          status: 'pending',
          amount,
          moneyAddress: moneyAccountAddress,
          submittedAt,
          txHash: null,
        };
      });
    }
    this.#setRedeemWithdrawal(
      {
        mode,
        status: 'submitting',
        txHash: null,
        chainId: null,
        submittedAt,
        error: null,
      },
      generation,
    );

    this.#trackRedeemEvent(MetaMetricsEvents.CARD_REDEEM_PROCESS_STARTED, {
      mode,
      amount_bucket: amountBucket,
    });

    let stage: RedeemFailureStage = 'estimation';
    let pollingChainId: string | null = null;

    return await trace(
      {
        name: TraceName.CardRedeemWithdraw,
        op: TraceOperation.CardDataFetch,
        tags: { mode },
      },
      async (context) => {
        try {
          const estimation =
            mode === 'credit'
              ? await this.getCreditWithdrawEstimation()
              : await this.getCashbackWithdrawEstimation();
          const chainId = resolveRedeemPollingChainId(estimation.network);
          if (!chainId) {
            const error = new CardProviderError(
              CardProviderErrorCode.Unknown,
              'Unable to resolve withdrawal network for monitoring',
            );
            Logger.error(error, {
              tags: { feature: 'card', mode },
              context: {
                name: 'CardController',
                data: {
                  method: 'withdrawRedeemable',
                  step: 'no_polling_chain',
                  estimationNetwork: estimation.network ?? null,
                  hasEstimation: true,
                },
              },
            });
            this.#failRedeemWithdrawal('no_polling_chain', error, generation);
            annotateTrace(context, {
              success: false,
              reason: 'no_polling_chain',
            });
            throw error;
          }

          pollingChainId = chainId;
          stage = 'submit';

          const submitResult =
            mode === 'credit'
              ? await this.#submitCreditWithdraw({ amount })
              : await this.#submitCashbackWithdraw({ amount });

          Logger.log('Card redeem withdraw submitted', {
            mode,
            network: estimation.network,
            amountBucket,
            chainId,
          });

          stage = 'on_chain';

          this.#setRedeemWithdrawal(
            {
              mode,
              status: 'monitoring',
              txHash: submitResult.txHash,
              chainId,
              submittedAt,
              error: null,
            },
            generation,
          );

          await this.#monitorRedeemTx({
            mode,
            txHash: submitResult.txHash,
            chainId,
            generation,
          });

          this.#setRedeemWithdrawal(
            {
              mode,
              status: 'success',
              txHash: submitResult.txHash,
              chainId,
              submittedAt,
              error: null,
            },
            generation,
          );

          this.#trackRedeemEvent(
            MetaMetricsEvents.CARD_REDEEM_PROCESS_COMPLETED,
            {
              mode,
              amount_bucket: amountBucket,
              chain_id: chainId,
              duration_ms: Date.now() - submittedAt,
            },
          );

          // Refresh card home so headline balance / credit banner update.
          if (generation === this.redeemGeneration) {
            this.fetchCardHomeData({ force: true }).catch((refreshError) => {
              Logger.error(refreshError as Error, {
                tags: { feature: 'card', mode },
                context: {
                  name: 'CardController',
                  data: {
                    method: 'withdrawRedeemable',
                    step: 'post_withdraw_refresh',
                  },
                },
              });
            });
          }

          annotateTrace(context, { success: true });
          return submitResult;
        } catch (error) {
          if (error instanceof ExternalTransactionMonitorCancelledError) {
            // Abandoned, not failed — the outcome is unknowable, so it must not
            // count against the failure rate.
            annotateTrace(context, { success: false, reason: 'cancelled' });
            throw error;
          }
          if (
            !(
              this.#getRedeemWithdrawal()?.status === 'failed' &&
              this.#getRedeemWithdrawal()?.error
            )
          ) {
            const reason = this.#classifyRedeemError(error);
            this.#failRedeemWithdrawal(reason, error, generation);
          }
          const classified = this.#getRedeemWithdrawal()?.error;
          annotateTrace(context, {
            success: false,
            error_name: (error as Error)?.name ?? 'unknown',
            reason: classified?.reason ?? 'unknown',
            code: classified?.code != null ? classified.code : 'none',
            statusCode:
              classified?.statusCode != null ? classified.statusCode : -1,
          });
          this.#trackRedeemEvent(MetaMetricsEvents.CARD_REDEEM_PROCESS_FAILED, {
            mode,
            amount_bucket: amountBucket,
            chain_id: pollingChainId,
            duration_ms: Date.now() - submittedAt,
            stage,
            reason: classified?.reason ?? 'unknown',
            error_name: (error as Error)?.name ?? 'unknown',
            error_code: classified?.code ?? null,
            status_code: classified?.statusCode ?? null,
          });
          throw error;
        }
      },
    );
  }

  clearRedeemWithdrawal(): void {
    this.#invalidateRedeemWithdrawal();
    this.update((state) => {
      state.redeemWithdrawal = null;
    });
  }

  clearCashbackClaim(): void {
    this.update((state) => {
      state.cashbackClaim = null;
    });
  }

  #getRedeemWithdrawal(): CardRedeemWithdrawal | null {
    return this.state.redeemWithdrawal as CardRedeemWithdrawal | null;
  }

  /** No-ops when the withdrawal was cleared or superseded while awaiting. */
  #setRedeemWithdrawal(value: CardRedeemWithdrawal, generation: number): void {
    if (generation !== this.redeemGeneration) return;
    const existingClaim = this.state.cashbackClaim;
    const claim =
      value.mode === 'cashback' &&
      existingClaim?.submittedAt === value.submittedAt
        ? {
            ...existingClaim,
            status: value.status === 'failed' ? 'failed' : 'pending',
            txHash: value.txHash,
          }
        : existingClaim;
    this.update((s) => {
      (s as unknown as CardControllerState).redeemWithdrawal =
        value as unknown as CardControllerState['redeemWithdrawal'];
      if (claim) {
        (s as unknown as CardControllerState).cashbackClaim = claim;
      }
    });
  }

  #failRedeemWithdrawal(
    reason: CardRedeemWithdrawalErrorReason,
    error: unknown,
    generation: number,
  ): void {
    if (generation !== this.redeemGeneration) return;
    const current = this.#getRedeemWithdrawal();
    let code: string | null;
    if (error instanceof CardProviderError) {
      code = error.code;
    } else if (error instanceof CardApiError) {
      code = error.errorCode ?? null;
    } else {
      code = (error as Error)?.name ?? null;
    }
    const mapped: CardRedeemWithdrawalError = {
      reason,
      code,
      statusCode:
        error instanceof CardProviderError || error instanceof CardApiError
          ? (error.statusCode ?? null)
          : null,
    };
    this.#setRedeemWithdrawal(
      {
        mode: current?.mode ?? 'cashback',
        status: 'failed',
        txHash: current?.txHash ?? null,
        chainId: current?.chainId ?? null,
        submittedAt: current?.submittedAt ?? Date.now(),
        error: mapped,
      },
      generation,
    );
  }

  #classifyRedeemError(error: unknown): CardRedeemWithdrawalErrorReason {
    if (error instanceof CardRedeemWithdrawalInProgressError) {
      return 'in_progress';
    }
    if (error instanceof ExternalTransactionRevertedError) {
      return 'tx_reverted';
    }
    if (error instanceof ExternalTransactionReceiptTimeoutError) {
      return 'tx_timeout';
    }
    if (error instanceof CardProviderError) {
      if (error.code === CardProviderErrorCode.Network) return 'network';
      if (error.code === CardProviderErrorCode.ServerError)
        return 'server_error';
      return 'submit_failed';
    }
    if (error instanceof CardApiError) {
      if (error.statusCode === 0) return 'network';
      if (error.statusCode >= 500) return 'server_error';
      return 'submit_failed';
    }
    return 'unknown';
  }

  #logRedeemError(
    error: unknown,
    data: {
      method: string;
      mode: RedeemWalletMode;
      step: string;
    },
  ): void {
    if (isCardAuthTokenError(error)) return;
    let code: string | null;
    if (error instanceof CardProviderError) {
      code = error.code;
    } else if (error instanceof CardApiError) {
      code = error.errorCode ?? null;
    } else {
      code = null;
    }
    const statusCode =
      error instanceof CardProviderError || error instanceof CardApiError
        ? (error.statusCode ?? null)
        : null;
    Logger.error(error as Error, {
      tags: {
        feature: 'card',
        mode: data.mode,
        provider: this.state.activeProviderId ?? undefined,
      },
      context: {
        name: 'CardController',
        data: {
          method: data.method,
          step: data.step,
          code,
          statusCode,
        },
      },
    });
  }

  async #submitCashbackWithdraw(
    params: CashbackWithdrawParams,
  ): Promise<CashbackWithdrawResponse> {
    try {
      const provider = this.getActiveProvider();
      const withdrawCashback = provider.withdrawCashback?.bind(provider);
      if (!withdrawCashback) {
        throw new CardProviderError(
          CardProviderErrorCode.Unknown,
          'Cashback withdrawal not supported',
        );
      }
      return await this.#withAuthRetry((tokens) =>
        withdrawCashback(params, tokens),
      );
    } catch (error) {
      this.#logRedeemError(error, {
        method: 'withdrawCashback',
        mode: 'cashback',
        step: 'submit',
      });
      throw error;
    }
  }

  async #submitCreditWithdraw(
    params: CreditWithdrawParams,
  ): Promise<CreditWithdrawResponse> {
    try {
      const provider = this.getActiveProvider();
      const withdrawCredit = provider.withdrawCredit?.bind(provider);
      if (!withdrawCredit) {
        throw new CardProviderError(
          CardProviderErrorCode.Unknown,
          'Credit withdrawal not supported',
        );
      }
      return await this.#withAuthRetry((tokens) =>
        withdrawCredit(params, tokens),
      );
    } catch (error) {
      this.#logRedeemError(error, {
        method: 'withdrawCredit',
        mode: 'credit',
        step: 'submit',
      });
      throw error;
    }
  }

  async #monitorRedeemTx(params: {
    mode: RedeemWalletMode;
    txHash: string;
    chainId: string;
    generation: number;
  }): Promise<void> {
    const { mode, txHash, chainId, generation } = params;
    try {
      const networkClientId = this.messenger.call(
        'NetworkController:findNetworkClientIdByChainId',
        chainId as `0x${string}`,
      );
      const networkClient = this.messenger.call(
        'NetworkController:getNetworkClientById',
        networkClientId,
      );
      const provider = networkClient?.provider;
      if (!provider) {
        throw new CardProviderError(
          CardProviderErrorCode.Network,
          'No network provider for redeem monitoring',
        );
      }

      const result = await awaitExternalTransactionReceipt({
        txHash,
        shouldContinue: () => generation === this.redeemGeneration,
        getReceipt: async () => {
          const receipt = (await provider.request({
            method: 'eth_getTransactionReceipt',
            params: [txHash],
          })) as { status?: string | number } | null;
          return receipt;
        },
      });

      Logger.log('Card redeem withdraw confirmed', {
        mode,
        chainId,
        elapsedMs: result.elapsedMs,
        pollAttempts: result.pollAttempts,
      });
    } catch (error) {
      if (error instanceof ExternalTransactionMonitorCancelledError) {
        Logger.log('Card redeem monitoring abandoned', { mode, chainId });
        throw error;
      }
      if (error instanceof ExternalTransactionRevertedError) {
        Logger.error(error, {
          tags: { feature: 'card', mode },
          context: {
            name: 'CardController',
            data: {
              method: 'withdrawRedeemable',
              step: 'tx_reverted',
              chainId,
              // txHash is on-chain public data; truncate for log volume.
              txHashPrefix: txHash.slice(0, 10),
            },
          },
        });
        this.#failRedeemWithdrawal('tx_reverted', error, generation);
        throw error;
      }
      if (error instanceof ExternalTransactionReceiptTimeoutError) {
        Logger.error(error, {
          tags: { feature: 'card', mode },
          context: {
            name: 'CardController',
            data: {
              method: 'withdrawRedeemable',
              step: 'tx_timeout',
              chainId,
              pollAttempts: error.pollAttempts,
              lastPollErrorCode: error.lastPollErrorCode,
              elapsedMs: error.elapsedMs,
            },
          },
        });
        this.#failRedeemWithdrawal('tx_timeout', error, generation);
        throw error;
      }
      this.#logRedeemError(error, {
        method: 'withdrawRedeemable',
        mode,
        step: 'monitor',
      });
      throw error;
    }
  }

  // -- Transactions --

  /**
   * Lists card transactions from the active provider, newest first. Results
   * are not stored in controller state — callers (React Query hooks) own
   * caching. Pass `cursor` from the previous page's `nextCursor` to paginate.
   */
  async listTransactions(
    params: CardTransactionListParams = {},
  ): Promise<CardTransactionPage> {
    const provider = this.getActiveProvider();
    const listTransactions = provider.listTransactions?.bind(provider);
    if (!listTransactions) {
      throw new CardProviderError(
        CardProviderErrorCode.Unknown,
        'Transaction history not supported',
      );
    }
    return this.#withAuthRetry((tokens) => listTransactions(params, tokens));
  }

  async getCardTransaction(id: string): Promise<CardTransactionDetails> {
    const provider = this.getActiveProvider();
    const getTransaction = provider.getTransaction?.bind(provider);
    if (getTransaction) {
      return this.#withAuthRetry((tokens) => getTransaction(id, tokens));
    }

    const page = await this.listTransactions({ limit: 50 });
    const match = page.items.find((tx) => tx.id === id);
    if (!match) {
      throw new CardProviderError(
        CardProviderErrorCode.NotFound,
        `Transaction not found: ${id}`,
        404,
      );
    }
    return match;
  }
}
