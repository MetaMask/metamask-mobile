/* eslint-disable @typescript-eslint/no-shadow */
import {
  AppState,
  AppStateStatus,
  NativeEventSubscription,
} from 'react-native';
import { CodefiTokenPricesServiceV2 } from '@metamask/assets-controllers';
import { AccountsController } from '@metamask/accounts-controller';
import {
  KeyringController,
  KeyringControllerState,
} from '@metamask/keyring-controller';
import { NetworkState, NetworkStatus } from '@metamask/network-controller';
import { TransactionController } from '@metamask/transaction-controller';
import { GasFeeController } from '@metamask/gas-fee-controller';
import { AcceptOptions } from '@metamask/approval-controller';
import {
  type CaveatSpecificationConstraint,
  PermissionController,
  type PermissionSpecificationConstraint,
  SubjectMetadataController,
} from '@metamask/permission-controller';
import { isTestNet } from '../../util/networks';
import { deprecatedGetNetworkId } from '../../util/networks/engineNetworkUtils';
import AppConstants from '../AppConstants';
import { store } from '../../store';
import { selectBasicFunctionalityEnabled } from '../../selectors/settings';
import { setHasLinkedSocialLoginProfile } from '../../actions/settings';
import { registerLinkedSocialLoginProfileSync } from '../../util/basicFunctionality/linkedSocialLoginProfile';
import {
  renderFromTokenMinimalUnit,
  balanceToFiatNumber,
  weiToFiatNumber,
  toHexadecimal,
  hexToBN,
  renderFromWei,
} from '../../util/number';
import {
  buildAssetsBalanceUpdateFromPush,
  type BalanceUpdatedPushPayload,
} from './utils/buildAssetsBalanceUpdateFromPush';
import NotificationManager from '../NotificationManager';
import Logger from '../../util/Logger';
import { endpointMapService } from '../EndpointMap';
import { ensureError } from '../../util/errorUtils';
import { isZero } from '../../util/lodash';
import { initializeRpcProviderDomains } from '../../util/rpc-domain-utils';

import { notificationServicesControllerInit } from './controllers/notifications/notification-services-controller-init';
import { notificationServicesPushControllerInit } from './controllers/notifications/notification-services-push-controller-init';
import {
  backendWebSocketServiceInit,
  accountActivityServiceInit,
  ohlcvServiceInit,
} from './controllers/core-backend';
import { assetsControllerInit } from './controllers/assets-controller/assets-controller-init';
import { AppStateWebSocketManager } from '../AppStateWebSocketManager';
import { backupVault } from '../BackupVault';
import { Hex, Json } from '@metamask/utils';
import { providerErrors } from '@metamask/rpc-errors';
import { captureException } from '@sentry/react-native';

import {
  networkIdUpdated,
  networkIdWillUpdate,
} from '../../core/redux/slices/inpageProvider';
import type { SmartTransactionsController } from '@metamask/smart-transactions-controller';
import { zeroAddress } from 'ethereumjs-util';
import { toHex } from '@metamask/controller-utils';
import { removeAccountsFromPermissions } from '../Permissions';
import { multichainTransactionsControllerInit } from './controllers/multichain-transactions-controller/multichain-transactions-controller-init';
import { multichainAccountServiceInit } from './controllers/multichain-account-service/multichain-account-service-init';
import { snapAccountServiceInit } from './controllers/snap-account-service/snap-account-service-init';
import { SnapKeyring } from '@metamask/eth-snap-keyring';
import {
  cronjobControllerInit,
  executionServiceInit,
  snapControllerInit,
  snapInterfaceControllerInit,
  snapRegistryControllerInit,
} from './controllers/snaps';
import { RestrictedMethods } from '../Permissions/constants';
import {
  RootExtendedMessenger,
  EngineState,
  EngineContext,
  getRootExtendedMessenger,
  MessengerClientInitFunctionsByMessengerClientName,
} from './types';
import { STATELESS_NON_CONTROLLER_NAMES } from './constants';
import {
  getAccountTrackerControllerAccountsByChainId,
  getCurrencyRateControllerCurrencyRates,
  getCurrencyRateControllerCurrentCurrency,
  getTokenBalancesControllerTokenBalances,
  getTokenRatesControllerMarketData,
  getTokensControllerAllTokens,
} from '../../selectors/assets/assets-migration';
import { getGlobalChainId } from '../../util/networks/global-network';
import { logEngineCreation } from './utils/logger';
import { registerLegacyAssetControllerStateCompat } from './legacy-asset-state-compat';
import { initMessengerClients } from './utils';
import { accountTreeControllerInit } from '../../multichain-accounts/controllers/account-tree-controller';
import { bridgeControllerInit } from './controllers/bridge-controller/bridge-controller-init';
import { bridgeStatusControllerInit } from './controllers/bridge-status-controller/bridge-status-controller-init';
import { multichainNetworkControllerInit } from './controllers/multichain-network-controller/multichain-network-controller-init';
import { defiPositionsControllerInit } from './controllers/defi-positions-controller/defi-positions-controller-init';
import { defiPositionsControllerV2Init } from './controllers/defi-positions-controller-v2/defi-positions-controller-v2-init';
import { appMetadataControllerInit } from './controllers/app-metadata-controller';
import { InternalAccount } from '@metamask/keyring-internal-api';
import { toFormattedAddress } from '../../util/address';
import { WebSocketServiceInit } from './controllers/snaps/websocket-service-init';
import { scanCompleted, scanRequested } from '../redux/slices/qrKeyringScanner';
import { perpsControllerInit } from './controllers/perps-controller';
import { predictControllerInit } from './controllers/predict-controller';
import {
  collectiblesApiDataServiceInit,
  collectiblesSocialApiDataServiceInit,
} from '../../components/UI/Collectibles/services/data-services/collectibles-data-services-init';
import { collectiblesControllerInit } from './controllers/collectibles-controller';
import {
  predictLiveDataServiceInit,
  predictMarketDataServiceInit,
  predictOrderServiceInit,
  predictFundingServiceInit,
  predictPortfolioServiceInit,
} from './controllers/predict-service-init';
import { predictDeviceAuthServiceInit } from './controllers/predict-device-auth-service-init';
import { recurringOrdersDataServiceInit } from './controllers/recurring-orders-data-service-init';
import { limitOrdersDataServiceInit } from './controllers/limit-orders-data-service-init';
import { sentinelFeeTokensDataServiceInit } from './controllers/sentinel-fee-tokens-data-service-init';
import { rewardsControllerInit } from './controllers/rewards-controller';
import { rewardsMoneyControllerInit } from './controllers/rewards-money-controller';
import { GatorPermissionsControllerInit } from './controllers/gator-permissions-controller';
import type { GatorPermissionsController } from '@metamask/gator-permissions-controller';
import { DelegationControllerInit } from './controllers/delegation/delegation-controller-init';
import { PreferencesController } from '@metamask/preferences-controller';
import { preferencesControllerInit } from './controllers/preferences-controller-init';
import { TransactionPayControllerInit } from './controllers/transaction-pay-controller';
import { tokenSearchDiscoveryDataControllerInit } from './controllers/token-search-discovery-data-controller-init';
import { assetsContractControllerInit } from './controllers/assets-contract-controller-init';
import { nftControllerInit } from './controllers/nft-controller-init';
import { nftDetectionControllerInit } from './controllers/nft-detection-controller-init';
import { smartTransactionsControllerInit } from './controllers/smart-transactions-controller-init';
import { userStorageControllerInit } from './controllers/identity/user-storage-controller-init';
import { authenticationControllerInit } from './controllers/identity/authentication-controller-init';
import { earnControllerInit } from './controllers/earn-controller-init';
import { moneyAccountControllerInit } from './controllers/money-account-controller-init';
import { moneyAccountBalanceServiceInit } from './controllers/money-account-balance-service-init';
import { moneyAccountApiDataServiceInit } from './controllers/money-account-api-data-service-init';
import { sentinelApiServiceInit } from './controllers/sentinel-api-service-init';
import { rewardsDataServiceInit } from './controllers/rewards-data-service-init';
import { rewardsMoneyDataServiceInit } from './controllers/rewards-money-data-service-init';
import { type RemoteFeatureFlagControllerState } from '@metamask/remote-feature-flag-controller';
import { isRemoteFeatureFlagOverrideActivated } from './controllers/remote-feature-flag-controller';
import { phishingControllerInit } from './controllers/phishing-controller-init';
import { networkConnectionBannerControllerInit } from './controllers/network-connection-banner-controller/network-connection-banner-controller-init';
import { multichainRoutingServiceInit } from './controllers/multichain-routing-service-init.ts';
import { profileMetricsControllerInit } from './controllers/profile-metrics-controller-init';
import { profileMetricsServiceInit } from './controllers/profile-metrics-service-init';
import { proofOfOwnershipServiceInit } from './controllers/proof-of-ownership-service-init';
import { rampsServiceInit } from './controllers/ramps-controller/ramps-service-init';
import { rampsControllerInit } from './controllers/ramps-controller/ramps-controller-init';
import { aiDigestControllerInit } from './controllers/ai-digest-controller-init';
import { socialServiceInit } from './controllers/social-service-init';
import { socialRealtimeServiceInit } from './controllers/social-realtime-service-init';
import { authenticatedUserStorageServiceInit } from './controllers/authenticated-user-storage-service-init';
import { socialControllerInit } from './controllers/social-controller-init';
import { profileServiceInit } from './controllers/profile-service-init';
import { profileControllerInit } from './controllers/profile-controller-init';
import { cardControllerInit } from './controllers/card-controller';
import { uiSlotsControllerInit } from './controllers/ui-slots-controller';
import { predictVenueControllerInit } from './controllers/predict-venue-controller-init';
import { qrSyncControllerInit } from './controllers/qr-sync-controller-init';
import { qrSyncProvisioningServiceInit } from './controllers/qr-sync-provisioning-service-init';
import { transakServiceInit } from './controllers/ramps-controller/transak-service-init';
import { neoBankServiceInit } from './controllers/ramps-controller/neo-bank-service-init';
import { complianceServiceInit } from './controllers/compliance/compliance-service-init';
import { complianceControllerInit } from './controllers/compliance/compliance-controller-init';
import { kycServiceInit } from './controllers/kyc/kyc-service-init';
import { kycControllerInit } from './controllers/kyc/kyc-controller-init';
import { vendorOnboardingControllerInit } from './controllers/kyc/vendor-onboarding-controller-init';
import { chompApiServiceInit } from './controllers/chomp-api-service-init';
import { moneyAccountUpgradeControllerInit } from './controllers/money-account-upgrade-controller-init';
import { moneyAccountLifecycleControllerInit } from './controllers/money-account-lifecycle-controller-init';
import { mfaRecoveryControllerInit } from './controllers/mfa-recovery-controller';
import { initializeWallet } from './wallet-init/initialization';
import { qrKeyringBridge } from './wallet-init/keyrings';
import { Wallet } from '@metamask/wallet';
import { isOnboardingComplete } from './utils/ensureOnboardingComplete';

// TODO: Replace "any" with type
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let currentChainId: any;

/**
 * Initializes the `SamplePetnamesController`. Only enabled when bundled with
 * `INCLUDE_SAMPLE_FEATURE=true` (a local opt-in; no build in builds.yml sets it); otherwise this is a no-op so
 * `@metamask/sample-controllers` and `app/features/SampleFeature/` are
 * dead-code-eliminated out of production bundles.
 */
const samplePetnamesControllerInit: MessengerClientInitFunctionsByMessengerClientName['SamplePetnamesController'] =
  process.env.INCLUDE_SAMPLE_FEATURE === 'true'
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports, global-require -- intentional dead-code-eliminated lazy load; keeps sample feature dev tooling out of prod bundles
      require('../../features/SampleFeature/controllers/sample-petnames-controller-init')
        .samplePetnamesControllerInit
    : () => ({ controller: undefined });

/**
 * Initializes the dev-only `WatchOnlyAccountService`. The literal env checks
 * (the same gate as `isWatchOnlyAccountsBuildEnabled`) let Metro fold the
 * condition, so release bundles do not include
 * `@metamask/watch-only-account-service`.
 */
const watchOnlyAccountServiceInit: MessengerClientInitFunctionsByMessengerClientName['WatchOnlyAccountService'] =
  process.env.METAMASK_ENVIRONMENT === 'dev' &&
  process.env.MM_WATCH_ONLY_ACCOUNTS_ENABLED === 'true'
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports, global-require -- intentional dead-code-eliminated lazy load; keeps the dev-only service out of prod bundles
      require('./controllers/watch-only-account-service/watch-only-account-service-init')
        .watchOnlyAccountServiceInit
    : () => ({ controller: undefined });

/**
 * Core controller responsible for composing other metamask controllers together
 * and exposing convenience methods for common wallet operations.
 */
export class Engine {
  /**
   * The global Engine singleton
   */
  static instance: Engine | null;
  /**
   * Flag to disable automatic vault backups (used during wallet reset)
   */
  static disableAutomaticVaultBackup = false;
  /**
   * A collection of all controller instances
   */
  context: EngineContext;
  /**
   * The global controller messenger.
   */
  controllerMessenger: RootExtendedMessenger;

  /**
   * Object containing the info for the latest incoming tx block
   * for each address and network
   */
  // TODO: Replace "any" with type
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  lastIncomingTxBlockInfo: any;

  /**
   * The app state event listener.
   * Keeps ClientController's isUiOpen in sync and handles app state changes in
   * snaps lifecycle hooks.
   */
  appStateListener: NativeEventSubscription;

  /**
   * Unsubscribes from endpoint map switches (default <-> China).
   */
  endpointMapUnsubscribe?: () => void;

  subjectMetadataController: SubjectMetadataController;

  /**
   * The app state WebSocket manager.
   * This is used to handle WebSocket lifecycle based on app state.
   */
  appStateWebSocketManager: AppStateWebSocketManager;

  accountsController: AccountsController;
  gasFeeController: GasFeeController;
  gatorPermissionsController: GatorPermissionsController;
  keyringController: KeyringController;
  smartTransactionsController: SmartTransactionsController;
  transactionController: TransactionController;
  preferencesController: PreferencesController;

  permissionController: PermissionController<
    PermissionSpecificationConstraint,
    CaveatSpecificationConstraint
  >;

  #wallet: Wallet;

  /**
   * Wires the wallet, Mobile controllers and their subscriptions. Keeping this
   * private makes callers use {@link Engine.getOrCreate}, so a new Engine always
   * runs its startup sequence after the controller messengers are registered.
   */
  private constructor(
    analyticsId: string,
    initialState: Partial<EngineState> = {},
    initialKeyringState?: KeyringControllerState,
  ) {
    logEngineCreation(initialState, initialKeyringState);

    this.controllerMessenger = getRootExtendedMessenger();
    registerLegacyAssetControllerStateCompat(this.controllerMessenger);

    const mergedInitialState = {
      ...initialState,
      KeyringController: initialKeyringState ?? initialState.KeyringController,
    };

    this.#wallet = initializeWallet({
      messenger: this.controllerMessenger,
      state: mergedInitialState,
      analyticsId,
    });

    const codefiTokenApiV2 = new CodefiTokenPricesServiceV2();

    const initRequest = {
      getState: () => store.getState(),
      getGlobalChainId: () => currentChainId,
      removeAccount: this.removeAccount.bind(this),
      analyticsId,
      codefiTokenApiV2,
    };
    const { messengerClientsByName } = initMessengerClients({
      wallet: this.#wallet,
      initFunctions: {
        PreferencesController: preferencesControllerInit,
        AccountTreeController: accountTreeControllerInit,
        AppMetadataController: appMetadataControllerInit,
        AssetsContractController: assetsContractControllerInit,
        GatorPermissionsController: GatorPermissionsControllerInit,
        SmartTransactionsController: smartTransactionsControllerInit,
        TransactionPayController: TransactionPayControllerInit,
        EarnController: earnControllerInit,
        MoneyAccountController: moneyAccountControllerInit,
        MoneyAccountBalanceService: moneyAccountBalanceServiceInit,
        MoneyAccountApiDataService: moneyAccountApiDataServiceInit,
        SentinelApiService: sentinelApiServiceInit,
        PredictVenueController: predictVenueControllerInit,
        MultichainNetworkController: multichainNetworkControllerInit,
        TokenSearchDiscoveryDataController:
          tokenSearchDiscoveryDataControllerInit,
        DeFiPositionsController: defiPositionsControllerInit,
        DeFiPositionsControllerV2: defiPositionsControllerV2Init,
        BridgeController: bridgeControllerInit,
        BridgeStatusController: bridgeStatusControllerInit,
        NftController: nftControllerInit,
        NftDetectionController: nftDetectionControllerInit,
        ExecutionService: executionServiceInit,
        CronjobController: cronjobControllerInit,
        SnapRegistryController: snapRegistryControllerInit,
        SnapController: snapControllerInit,
        SnapInterfaceController: snapInterfaceControllerInit,
        NotificationServicesController: notificationServicesControllerInit,
        NotificationServicesPushController:
          notificationServicesPushControllerInit,
        WebSocketService: WebSocketServiceInit,
        AuthenticationController: authenticationControllerInit,
        UserStorageController: userStorageControllerInit,
        BackendWebSocketService: backendWebSocketServiceInit,
        AccountActivityService: accountActivityServiceInit,
        OHLCVService: ohlcvServiceInit,
        SnapAccountService: snapAccountServiceInit,
        MultichainRoutingService: multichainRoutingServiceInit,
        MultichainTransactionsController: multichainTransactionsControllerInit,
        MultichainAccountService: multichainAccountServiceInit,
        SamplePetnamesController: samplePetnamesControllerInit,
        PerpsController: perpsControllerInit,
        AssetsController: assetsControllerInit,
        PhishingController: phishingControllerInit,
        PredictController: predictControllerInit,
        CollectiblesApiDataService: collectiblesApiDataServiceInit,
        CollectiblesSocialApiDataService: collectiblesSocialApiDataServiceInit,
        CollectiblesController: collectiblesControllerInit,
        PredictMarketDataService: predictMarketDataServiceInit,
        PredictLiveDataService: predictLiveDataServiceInit,
        PredictPortfolioService: predictPortfolioServiceInit,
        PredictOrderService: predictOrderServiceInit,
        PredictFundingService: predictFundingServiceInit,
        PredictDeviceAuthService: predictDeviceAuthServiceInit,
        RecurringOrdersDataService: recurringOrdersDataServiceInit,
        LimitOrdersDataService: limitOrdersDataServiceInit,
        SentinelFeeTokensDataService: sentinelFeeTokensDataServiceInit,
        RewardsController: rewardsControllerInit,
        RewardsDataService: rewardsDataServiceInit,
        RewardsMoneyController: rewardsMoneyControllerInit,
        RewardsMoneyDataService: rewardsMoneyDataServiceInit,
        DelegationController: DelegationControllerInit,
        NetworkConnectionBannerController:
          networkConnectionBannerControllerInit,
        ProfileMetricsController: profileMetricsControllerInit,
        ProfileMetricsService: profileMetricsServiceInit,
        ProofOfOwnershipService: proofOfOwnershipServiceInit,
        RampsService: rampsServiceInit,
        TransakService: transakServiceInit,
        NeoBankService: neoBankServiceInit,
        RampsController: rampsControllerInit,
        AiDigestController: aiDigestControllerInit,
        SocialService: socialServiceInit,
        SocialRealtimeService: socialRealtimeServiceInit,
        SocialController: socialControllerInit,
        ProfileService: profileServiceInit,
        ProfileController: profileControllerInit,
        AuthenticatedUserStorageService: authenticatedUserStorageServiceInit,
        CardController: cardControllerInit,
        UiSlotsController: uiSlotsControllerInit,
        QrSyncController: qrSyncControllerInit,
        QrSyncProvisioningService: qrSyncProvisioningServiceInit,
        ComplianceService: complianceServiceInit,
        ComplianceController: complianceControllerInit,
        KycService: kycServiceInit,
        KycController: kycControllerInit,
        VendorOnboardingController: vendorOnboardingControllerInit,
        ChompApiService: chompApiServiceInit,
        MoneyAccountUpgradeController: moneyAccountUpgradeControllerInit,
        MoneyAccountLifecycleController: moneyAccountLifecycleControllerInit,
        MfaRecoveryController: mfaRecoveryControllerInit,
        WatchOnlyAccountService: watchOnlyAccountServiceInit,
      },
      persistedState: initialState as EngineState,
      baseControllerMessenger: this.controllerMessenger,
      ...initRequest,
    });

    const analyticsController = this.#wallet.getInstance('AnalyticsController');
    const loggingController = this.#wallet.getInstance('LoggingController');
    const remoteFeatureFlagController = this.#wallet.getInstance(
      'RemoteFeatureFlagController',
    );
    const accountsController = this.#wallet.getInstance('AccountsController');
    const accountTreeController = messengerClientsByName.AccountTreeController;
    const approvalController = this.#wallet.getInstance('ApprovalController');
    const assetsContractController =
      messengerClientsByName.AssetsContractController;
    const gasFeeController = this.#wallet.getInstance('GasFeeController');
    const signatureController = this.#wallet.getInstance('SignatureController');
    const smartTransactionsController =
      messengerClientsByName.SmartTransactionsController;
    const transactionController = this.#wallet.getInstance(
      'TransactionController',
    );
    const seedlessOnboardingController = this.#wallet.getInstance(
      'SeedlessOnboardingController',
    );
    const geolocationController = this.#wallet.getInstance(
      'GeolocationController',
    );
    const perpsController = messengerClientsByName.PerpsController;
    const phishingController = messengerClientsByName.PhishingController;
    const predictController = messengerClientsByName.PredictController;
    const collectiblesController =
      messengerClientsByName.CollectiblesController;
    const rewardsController = messengerClientsByName.RewardsController;
    const rewardsMoneyController =
      messengerClientsByName.RewardsMoneyController;
    const gatorPermissionsController =
      messengerClientsByName.GatorPermissionsController;
    const selectedNetworkController = this.#wallet.getInstance(
      'SelectedNetworkController',
    );
    const preferencesController = messengerClientsByName.PreferencesController;
    const delegationController = messengerClientsByName.DelegationController;
    const addressBookController = this.#wallet.getInstance(
      'AddressBookController',
    );
    const connectivityController = this.#wallet.getInstance(
      'ConnectivityController',
    );
    const networkConnectionBannerController =
      messengerClientsByName.NetworkConnectionBannerController;
    const subscriptionController = this.#wallet.getInstance(
      'SubscriptionController',
    );
    const subscriptionDelegationService = this.#wallet.getInstance(
      'SubscriptionDelegationService',
    );
    const subscriptionService = this.#wallet.getInstance('SubscriptionService');
    const shieldController = this.#wallet.getInstance('ShieldController');
    const claimsController = this.#wallet.getInstance('ClaimsController');
    const configRegistryController = this.#wallet.getInstance(
      'ConfigRegistryController',
    );
    const configRegistryApiService = this.#wallet.getInstance(
      'ConfigRegistryApiService',
    );
    const profileMetricsController =
      messengerClientsByName.ProfileMetricsController;
    const profileMetricsService = messengerClientsByName.ProfileMetricsService;
    const proofOfOwnershipService =
      messengerClientsByName.ProofOfOwnershipService;
    const rampsService = messengerClientsByName.RampsService;
    const transakService = messengerClientsByName.TransakService;
    const neoBankService = messengerClientsByName.NeoBankService;
    const rampsController = messengerClientsByName.RampsController;
    const aiDigestController = messengerClientsByName.AiDigestController;
    const socialService = messengerClientsByName.SocialService;
    const socialController = messengerClientsByName.SocialController;
    const authenticatedUserStorageService =
      messengerClientsByName.AuthenticatedUserStorageService;
    const cardController = messengerClientsByName.CardController;
    const uiSlotsController = messengerClientsByName.UiSlotsController;
    const clientController = this.#wallet.getInstance('ClientController');
    const complianceService = messengerClientsByName.ComplianceService;
    const complianceController = messengerClientsByName.ComplianceController;
    const kycService = messengerClientsByName.KycService;
    const kycController = messengerClientsByName.KycController;
    const vendorOnboardingController =
      messengerClientsByName.VendorOnboardingController;
    const qrSyncProvisioningService =
      messengerClientsByName.QrSyncProvisioningService;

    // Backwards compatibility for existing references
    this.accountsController = accountsController;
    this.gasFeeController = gasFeeController;
    this.gatorPermissionsController = gatorPermissionsController;
    this.transactionController = transactionController;
    this.smartTransactionsController = smartTransactionsController;
    this.permissionController = this.#wallet.getInstance(
      'PermissionController',
    );
    this.preferencesController = preferencesController;
    this.keyringController = this.#wallet.getInstance('KeyringController');

    const multichainNetworkController =
      messengerClientsByName.MultichainNetworkController;
    const earnController = messengerClientsByName.EarnController;
    const moneyAccountController =
      messengerClientsByName.MoneyAccountController;
    const tokenSearchDiscoveryDataController =
      messengerClientsByName.TokenSearchDiscoveryDataController;
    const bridgeController = messengerClientsByName.BridgeController;
    const nftController = messengerClientsByName.NftController;
    const nftDetectionController =
      messengerClientsByName.NftDetectionController;
    const networkController = this.#wallet.getInstance('NetworkController');

    const cronjobController = messengerClientsByName.CronjobController;
    const executionService = messengerClientsByName.ExecutionService;
    const snapController = messengerClientsByName.SnapController;
    const snapInterfaceController =
      messengerClientsByName.SnapInterfaceController;
    const snapRegistryController =
      messengerClientsByName.SnapRegistryController;
    const webSocketService = messengerClientsByName.WebSocketService;
    const notificationServicesController =
      messengerClientsByName.NotificationServicesController;
    const notificationServicesPushController =
      messengerClientsByName.NotificationServicesPushController;
    this.subjectMetadataController = this.#wallet.getInstance(
      'SubjectMetadataController',
    );
    const authenticationController =
      messengerClientsByName.AuthenticationController;
    const userStorageController = messengerClientsByName.UserStorageController;

    // Initialize BackendWebSocketService lifecycle management
    const backendWebSocketService =
      messengerClientsByName.BackendWebSocketService;
    this.appStateWebSocketManager = new AppStateWebSocketManager(
      backendWebSocketService,
    );
    const accountActivityService =
      messengerClientsByName.AccountActivityService;
    const ohlcvService = messengerClientsByName.OHLCVService;

    const multichainTransactionsController =
      messengerClientsByName.MultichainTransactionsController;
    const multichainAccountService =
      messengerClientsByName.MultichainAccountService;
    const snapAccountService = messengerClientsByName.SnapAccountService;

    const networkEnablementController = this.#wallet.getInstance(
      'NetworkEnablementController',
    );

    const moneyAccountUpgradeController =
      messengerClientsByName.MoneyAccountUpgradeController;

    // The wallet constructs AccountsController; emit the startup breadcrumb
    // (account counts) that the deleted local init used to log.
    Logger.log('AccountsController initialized', {
      hasSelectedAccount:
        !!accountsController.state.internalAccounts.selectedAccount,
      accountsCount: Object.keys(
        accountsController.state.internalAccounts.accounts,
      ).length,
    });

    this.context = {
      AnalyticsController: analyticsController,
      KeyringController: this.keyringController,
      AccountTreeController: accountTreeController,
      AddressBookController: addressBookController,
      AppMetadataController: messengerClientsByName.AppMetadataController,
      ConnectivityController: connectivityController,
      NetworkConnectionBannerController: networkConnectionBannerController,
      ConfigRegistryController: configRegistryController,
      ConfigRegistryApiService: configRegistryApiService,
      SentinelApiService: messengerClientsByName.SentinelApiService,
      AssetsContractController: assetsContractController,
      AssetsController: messengerClientsByName.AssetsController,
      NftController: nftController,
      NftDetectionController: nftDetectionController,
      NetworkController: networkController,
      PhishingController: phishingController,
      PreferencesController: preferencesController,
      TransactionController: this.transactionController,
      TransactionPayController: messengerClientsByName.TransactionPayController,
      SmartTransactionsController: this.smartTransactionsController,
      SubscriptionController: subscriptionController,
      SubscriptionDelegationService: subscriptionDelegationService,
      SubscriptionService: subscriptionService,
      ShieldController: shieldController,
      ClaimsController: claimsController,
      GasFeeController: this.gasFeeController,
      GatorPermissionsController: gatorPermissionsController,
      ApprovalController: approvalController,
      PermissionController: this.permissionController,
      RemoteFeatureFlagController: remoteFeatureFlagController,
      SelectedNetworkController: selectedNetworkController,
      SignatureController: signatureController,
      LoggingController: loggingController,
      CronjobController: cronjobController,
      ExecutionService: executionService,
      SnapController: snapController,
      SnapInterfaceController: snapInterfaceController,
      SnapRegistryController: snapRegistryController,
      SubjectMetadataController: this.subjectMetadataController,
      AuthenticationController: authenticationController,
      UserStorageController: userStorageController,
      WebSocketService: webSocketService,
      NotificationServicesController: notificationServicesController,
      NotificationServicesPushController: notificationServicesPushController,
      BackendWebSocketService: backendWebSocketService,
      AccountActivityService: accountActivityService,
      OHLCVService: ohlcvService,
      AccountsController: accountsController,
      MultichainTransactionsController: multichainTransactionsController,
      MultichainAccountService: multichainAccountService,
      SnapAccountService: snapAccountService,
      TokenSearchDiscoveryDataController: tokenSearchDiscoveryDataController,
      MultichainNetworkController: multichainNetworkController,
      BridgeController: bridgeController,
      BridgeStatusController: messengerClientsByName.BridgeStatusController,
      EarnController: earnController,
      MoneyAccountController: moneyAccountController,
      MoneyAccountBalanceService:
        messengerClientsByName.MoneyAccountBalanceService,
      MoneyAccountApiDataService:
        messengerClientsByName.MoneyAccountApiDataService,
      GeolocationController: geolocationController,
      DeFiPositionsController: messengerClientsByName.DeFiPositionsController,
      DeFiPositionsControllerV2:
        messengerClientsByName.DeFiPositionsControllerV2,
      SeedlessOnboardingController: seedlessOnboardingController,
      // Omitted entirely unless INCLUDE_SAMPLE_FEATURE=true, so code iterating
      // the context never sees an `undefined` controller.
      ...(messengerClientsByName.SamplePetnamesController && {
        SamplePetnamesController:
          messengerClientsByName.SamplePetnamesController,
      }),
      NetworkEnablementController: networkEnablementController,
      PerpsController: perpsController,
      PredictController: predictController,
      CollectiblesApiDataService:
        messengerClientsByName.CollectiblesApiDataService,
      CollectiblesSocialApiDataService:
        messengerClientsByName.CollectiblesSocialApiDataService,
      CollectiblesController: collectiblesController,
      PredictMarketDataService: messengerClientsByName.PredictMarketDataService,
      PredictLiveDataService: messengerClientsByName.PredictLiveDataService,
      PredictPortfolioService: messengerClientsByName.PredictPortfolioService,
      PredictOrderService: messengerClientsByName.PredictOrderService,
      PredictFundingService: messengerClientsByName.PredictFundingService,
      PredictDeviceAuthService: messengerClientsByName.PredictDeviceAuthService,
      PredictVenueController: messengerClientsByName.PredictVenueController,
      RecurringOrdersDataService:
        messengerClientsByName.RecurringOrdersDataService,
      LimitOrdersDataService: messengerClientsByName.LimitOrdersDataService,
      SentinelFeeTokensDataService:
        messengerClientsByName.SentinelFeeTokensDataService,
      RewardsController: rewardsController,
      RewardsMoneyController: rewardsMoneyController,
      DelegationController: delegationController,
      ProfileMetricsController: profileMetricsController,
      ProfileMetricsService: profileMetricsService,
      ProofOfOwnershipService: proofOfOwnershipService,
      RampsService: rampsService,
      TransakService: transakService,
      NeoBankService: neoBankService,
      RampsController: rampsController,
      AiDigestController: aiDigestController,
      SocialService: socialService,
      SocialRealtimeService: messengerClientsByName.SocialRealtimeService,
      SocialController: socialController,
      ProfileService: messengerClientsByName.ProfileService,
      ProfileController: messengerClientsByName.ProfileController,
      AuthenticatedUserStorageService: authenticatedUserStorageService,
      CardController: cardController,
      UiSlotsController: uiSlotsController,
      QrSyncController: messengerClientsByName.QrSyncController,
      QrSyncProvisioningService: qrSyncProvisioningService,
      ClientController: clientController,
      ComplianceService: complianceService,
      ComplianceController: complianceController,
      KycService: kycService,
      KycController: kycController,
      VendorOnboardingController: vendorOnboardingController,
      ChompApiService: messengerClientsByName.ChompApiService,
      MoneyAccountUpgradeController: moneyAccountUpgradeController,
      MoneyAccountLifecycleController:
        messengerClientsByName.MoneyAccountLifecycleController,
      MfaRecoveryController: messengerClientsByName.MfaRecoveryController,
      // Only constructed in dev builds with the watch-only gate on.
      ...(messengerClientsByName.WatchOnlyAccountService
        ? {
            WatchOnlyAccountService:
              messengerClientsByName.WatchOnlyAccountService,
          }
        : {}),
    };

    const childControllers = Object.assign({}, this.context);
    STATELESS_NON_CONTROLLER_NAMES.forEach((name) => {
      if (name in childControllers && childControllers[name]) {
        delete childControllers[name];
      }
    });

    this.controllerMessenger.subscribe(
      AppConstants.NETWORK_STATE_CHANGE_EVENT,
      (state: NetworkState) => {
        if (
          state.networksMetadata[state.selectedNetworkClientId].status ===
            NetworkStatus.Available &&
          getGlobalChainId(networkController) !== currentChainId
        ) {
          // We should add a state or event emitter saying the provider changed
          setTimeout(() => {
            this.configureControllersOnNetworkChange();
            currentChainId = getGlobalChainId(networkController);
          }, 500);
        }
      },
    );

    this.controllerMessenger.subscribe(
      AppConstants.NETWORK_STATE_CHANGE_EVENT,
      async () => {
        try {
          const networkId = await deprecatedGetNetworkId();
          store.dispatch(networkIdUpdated(networkId));
        } catch (error) {
          console.error(
            error,
            `Network ID not changed, current chainId: ${getGlobalChainId(
              networkController,
            )}`,
          );
        }
      },
    );

    this.controllerMessenger.subscribe(
      `${networkController.name}:networkWillChange`,
      () => {
        store.dispatch(networkIdWillUpdate());
      },
    );

    this.controllerMessenger.subscribe(
      `${snapController.name}:snapTerminated`,
      (truncatedSnap) => {
        const pendingApprovals = this.controllerMessenger.call(
          'ApprovalController:getState',
        ).pendingApprovals;
        const approvals = Object.values(pendingApprovals).filter(
          (approval) =>
            approval.origin === truncatedSnap.id &&
            approval.type.startsWith(RestrictedMethods.snap_dialog),
        );
        for (const approval of approvals) {
          this.controllerMessenger.call<'ApprovalController:rejectRequest'>(
            'ApprovalController:rejectRequest',
            approval.id,
            new Error('Snap was terminated.'),
          );
        }
      },
    );

    // Forward real-time websocket balance pushes into the AssetsController.
    // `AccountActivityService` and the controller's own websocket data source
    // subscribe to the same channel, but the backend only delivers to one of
    // them, and it is `AccountActivityService`. Forward its updates into
    // `AssetsController` so balances don't wait for the 30s poll.
    this.controllerMessenger.subscribe(
      'AccountActivityService:balanceUpdated',
      (payload: BalanceUpdatedPushPayload) => {
        try {
          const account = this.context.AccountsController.getAccountByAddress(
            payload.address,
          );
          const accountId = account?.id;
          if (!accountId) {
            return;
          }

          const response = buildAssetsBalanceUpdateFromPush(payload, accountId);
          if (!response) {
            return;
          }

          // eslint-disable-next-line @typescript-eslint/no-floating-promises
          Promise.resolve(
            (
              this.context.AssetsController as unknown as {
                handleAssetsUpdate: (
                  response: unknown,
                  sourceId: string,
                ) => Promise<void>;
              }
            ).handleAssetsUpdate(response, 'BackendWebsocketDataSource'),
          ).catch(() => {
            // Best-effort real-time refresh; the periodic poll remains a fallback.
          });
        } catch (error) {
          console.error(
            'Error forwarding AccountActivityService:balanceUpdated to AssetsController:',
            error,
          );
        }
      },
    );

    // Seed ClientController with the current foreground state; the listener
    // below only fires on changes and the app launches already active.
    this.controllerMessenger.call(
      'ClientController:setUiOpen',
      AppState.currentState === 'active',
    );

    this.appStateListener = AppState.addEventListener(
      'change',
      (state: AppStateStatus) => {
        if (state !== 'active' && state !== 'background') {
          return;
        }

        // Keep ClientController's isUiOpen in sync with the app being in the
        // foreground, so controllers gating on it (e.g.
        // NetworkConnectionBannerController) only run while a user is
        // looking at the wallet.
        this.controllerMessenger.call(
          'ClientController:setUiOpen',
          state === 'active',
        );

        const { isUnlocked } = this.controllerMessenger.call(
          'KeyringController:getState',
        );

        // Notifies Snaps that the app may be in the background.
        // This is best effort as we cannot guarantee the messages are received in time.
        if (isUnlocked) {
          this.controllerMessenger.call(
            'SnapController:setClientActive',
            state === 'active',
          );

          if (state === 'active' && isOnboardingComplete()) {
            // If the client is active and unlocked, request a periodic update
            // of the Snaps registry.
            this.controllerMessenger
              .call('SnapRegistryController:requestPeriodicUpdate')
              .catch((error) => {
                captureException(error);
              });
          }
        }
      },
    );

    // Requests that failed while the endpoint map was switching (default <->
    // China) can leave RPC connectivity marked unavailable. Re-check the
    // selected network once the new map is active.
    this.endpointMapUnsubscribe?.();
    this.endpointMapUnsubscribe = endpointMapService.onMapChange(() => {
      networkController.lookupNetwork().catch((error) => {
        Logger.log('Network lookup after endpoint map switch failed: ', error);
      });
    });

    // Keep the runtime China endpoint map in sync with periodic
    // ConfigRegistryController refreshes (post-unlock Client Config API polls).
    let lastSyncedChinaEndpointMap =
      configRegistryController.state.configs?.chinaEndpointMap ?? null;
    if (lastSyncedChinaEndpointMap) {
      endpointMapService.applyRemoteMap(lastSyncedChinaEndpointMap, {
        etag: configRegistryController.state.chinaEndpointMapEtag ?? null,
        persist: true,
      });
    }
    this.controllerMessenger.subscribe(
      'ConfigRegistryController:stateChanged',
      (state) => {
        const nextChinaMap = state.configs?.chinaEndpointMap ?? null;
        if (nextChinaMap && nextChinaMap !== lastSyncedChinaEndpointMap) {
          lastSyncedChinaEndpointMap = nextChinaMap;
          endpointMapService.applyRemoteMap(nextChinaMap, {
            etag: state.chinaEndpointMapEtag ?? null,
            persist: true,
          });
        }
      },
    );

    this.configureControllersOnNetworkChange();
    this.handleVaultBackup();

    const clearRemoteFeatureFlags = () => {
      // @ts-expect-error TS2589 - BaseController.update causes deep type recursion.
      remoteFeatureFlagController.update(
        (state: RemoteFeatureFlagControllerState) => ({
          ...state,
          remoteFeatureFlags: {},
          rawRemoteFeatureFlags: {},
          cacheTimestamp: 0,
        }),
      );
    };

    const syncWithBasicFunctionality = (enabled: boolean) => {
      if (enabled) {
        remoteFeatureFlagController.enable();
        remoteFeatureFlagController
          .updateRemoteFeatureFlags()
          .catch((error) => Logger.log('Feature flags update failed: ', error));
      } else {
        remoteFeatureFlagController.disable();
        clearRemoteFeatureFlags();
      }
    };

    // The wallet constructs RemoteFeatureFlagController but does not trigger the
    // initial fetch; that stays client-side.
    const isBasicFunctionalityEnabled = selectBasicFunctionalityEnabled(
      store.getState(),
    );
    if (!isBasicFunctionalityEnabled) {
      clearRemoteFeatureFlags();
      Logger.log('Feature flag controller disabled.');
    } else if (isRemoteFeatureFlagOverrideActivated) {
      Logger.log('Remote feature flags override activated.');
    } else {
      remoteFeatureFlagController
        .updateRemoteFeatureFlags()
        .then(() => {
          Logger.log('Feature flags updated');
        })
        .catch((error) => Logger.log('Feature flags update failed: ', error));
    }

    let previousBasicFunctionalityEnabled = isBasicFunctionalityEnabled;
    store.subscribe(() => {
      const currentBasicFunctionalityEnabled = selectBasicFunctionalityEnabled(
        store.getState(),
      );

      if (
        currentBasicFunctionalityEnabled === previousBasicFunctionalityEnabled
      ) {
        return;
      }

      previousBasicFunctionalityEnabled = currentBasicFunctionalityEnabled;
      syncWithBasicFunctionality(currentBasicFunctionalityEnabled);
    });

    // Force-refresh flags when a canonical profile id first becomes available
    let previousCanonicalProfileId =
      Object.entries(
        this.controllerMessenger.call('AuthenticationController:getState')
          .srpSessionData ?? {},
      )?.[0]?.[1]?.profile?.canonicalProfileId ?? '';

    this.controllerMessenger.subscribe(
      'AuthenticationController:stateChange',
      ({ srpSessionData }) => {
        const canonicalProfileId =
          Object.entries(srpSessionData ?? {})?.[0]?.[1]?.profile
            ?.canonicalProfileId ?? '';
        if (canonicalProfileId === previousCanonicalProfileId) {
          return;
        }

        previousCanonicalProfileId = canonicalProfileId;
        remoteFeatureFlagController
          .updateRemoteFeatureFlags(true)
          .catch((error) => Logger.log('Feature flags update failed: ', error));
      },
    );

    // Only persist the signal here. Consolidation itself stays with
    // useBasicFunctionalityConsolidation, which already waits for an unlocked
    // wallet past onboarding, so a sign-in mid-onboarding cannot migrate a new
    // wallet as an existing one.
    registerLinkedSocialLoginProfileSync(this.controllerMessenger, () => {
      if (store.getState().settings?.hasLinkedSocialLoginProfile !== true) {
        store.dispatch(setHasLinkedSocialLoginProfile(true));
      }
    });
  }

  /**
   * Returns the shared Engine. Start Mobile controllers here once their
   * dependencies are registered. Network enablement, the RPC domain cache and
   * Snaps initialize asynchronously. Callers receive the Engine without waiting
   * for them, so onboarding can proceed even when Snaps depend on its completion.
   *
   * @param analyticsId - The wallet's analytics ID.
   * @param initialState - Persisted controller state to restore on creation.
   * @param initialKeyringState - Keyring state to restore on creation, if provided.
   * @returns The shared Engine.
   */
  static getOrCreate(
    analyticsId: string,
    initialState: Partial<EngineState>,
    initialKeyringState?: KeyringControllerState,
  ): Engine {
    if (Engine.instance) {
      return Engine.instance;
    }

    const engine = new Engine(analyticsId, initialState, initialKeyringState);
    // Wallet.init() runs network enablement before Mobile registers
    // MultichainNetworkController. Re-read its state now that it is available.
    engine.context.NetworkEnablementController.init().catch((error) => {
      captureException(error);
    });
    initializeRpcProviderDomains().catch((error) => {
      captureException(error);
    });
    engine.context.SnapController.init().catch((error) => {
      captureException(error);
    });
    engine.context.CronjobController.init();
    engine.context.NotificationServicesController.init();

    Engine.instance = engine;
    return engine;
  }

  handleVaultBackup() {
    // Coalesces the burst of identical-vault stateChange events
    // KeyringController fires during a single unlock into one backup
    // attempt. Reset on lock so the *next* unlock still performs a fresh
    // keychain check (needed to self-heal an Android Keystore-invalidated
    // backup), and reset on a failed attempt so a later stateChange for the
    // same vault can retry instead of waiting for the next lock/unlock
    // — see Engine.test.ts for the regression tests.
    let lastVault: string | undefined;

    this.controllerMessenger.subscribe('KeyringController:lock', () => {
      lastVault = undefined;
    });

    this.controllerMessenger.subscribe(
      AppConstants.KEYRING_STATE_CHANGE_EVENT,
      (state: KeyringControllerState) => {
        // Check if automatic backups are disabled (during wallet reset)
        if (Engine.disableAutomaticVaultBackup) {
          return;
        }

        if (!state.vault) {
          return;
        }

        if (state.vault === lastVault) {
          return;
        }

        const vaultBeingBackedUp = state.vault;
        lastVault = vaultBeingBackedUp;
        backupVault(state)
          .then((result) => {
            if (!result.success) {
              throw new Error(result.error ?? 'Vault backup failed');
            }
            Logger.log(
              'Engine',
              result.skipped
                ? `Vault back up skipped (${result.skipReason})`
                : 'Vault back up successful',
            );
          })
          .catch((error) => {
            Logger.error(error, 'Engine Vault backup failed');
            // Don't let a failed attempt block retries until the next
            // lock/unlock — allow the next stateChange for this vault to
            // try again. Guarded so we don't clobber a newer attempt that
            // may have already claimed lastVault while this one was
            // in flight.
            if (lastVault === vaultBeingBackedUp) {
              lastVault = undefined;
            }
          });
      },
    );
  }

  configureControllersOnNetworkChange() {
    const { NetworkController } = this.context;
    const { provider } = NetworkController.getProviderAndBlockTracker();

    // Skip configuration if this is called before the provider is initialized
    if (!provider) {
      return;
    }
    provider.sendAsync = provider.sendAsync.bind(provider);
  }

  getTotalEvmFiatAccountBalance = (
    account?: InternalAccount,
  ): {
    ethFiat: number;
    tokenFiat: number;
    tokenFiat1dAgo: number;
    ethFiat1dAgo: number;
    totalNativeTokenBalance: string;
    ticker: string;
  } => {
    const { AccountsController, NetworkController } = this.context;

    const selectedInternalAccount =
      account ??
      AccountsController.getAccount(
        AccountsController.state.internalAccounts.selectedAccount,
      );

    if (!selectedInternalAccount) {
      return {
        ethFiat: 0,
        tokenFiat: 0,
        ethFiat1dAgo: 0,
        tokenFiat1dAgo: 0,
        totalNativeTokenBalance: '0',
        ticker: '',
      };
    }

    const selectedInternalAccountFormattedAddress = toFormattedAddress(
      selectedInternalAccount.address,
    );
    const state = store.getState();
    const currentCurrency = getCurrencyRateControllerCurrentCurrency(state);
    const { settings: { showFiatOnTestnets } = {} } = state;

    const accountsByChainId =
      getAccountTrackerControllerAccountsByChainId(state);
    const marketData = getTokenRatesControllerMarketData(state);
    const currencyRates = getCurrencyRateControllerCurrencyRates(state);

    let totalEthFiat = 0;
    let totalEthFiat1dAgo = 0;
    let totalTokenFiat = 0;
    let totalTokenFiat1dAgo = 0;
    let aggregatedNativeTokenBalance = '0';
    let primaryTicker = '';

    const decimalsToShow = (currentCurrency === 'usd' && 2) || undefined;

    const networkConfigurations = Object.values(
      NetworkController.state.networkConfigurationsByChainId || {},
    );

    networkConfigurations.forEach((networkConfig) => {
      const { chainId } = networkConfig;
      const chainIdHex = toHexadecimal(chainId);

      if (isTestNet(chainId) && !showFiatOnTestnets) {
        return;
      }

      let ticker = '';
      try {
        const networkClientId =
          NetworkController.findNetworkClientIdByChainId(chainId);
        if (networkClientId) {
          const networkClient =
            NetworkController.getNetworkClientById(networkClientId);
          ticker = networkClient.configuration.ticker;
        }
      } catch (error) {
        return;
      }

      const conversionRate = currencyRates?.[ticker]?.conversionRate ?? 0;

      if (conversionRate === 0) {
        return;
      }

      if (!primaryTicker) {
        primaryTicker = ticker;
      }

      const accountData =
        accountsByChainId?.[chainIdHex]?.[
          selectedInternalAccountFormattedAddress
        ];
      if (accountData) {
        const balanceHex = accountData.balance;
        const balanceBN = hexToBN(balanceHex);

        const stakedBalanceBN = hexToBN(accountData.stakedBalance || '0x00');
        const totalAccountBalance = balanceBN
          .add(stakedBalanceBN)
          .toString('hex');

        const chainEthFiat = weiToFiatNumber(
          totalAccountBalance,
          conversionRate,
          decimalsToShow,
        );

        // Avoid NaN and Infinity values
        if (isFinite(chainEthFiat)) {
          totalEthFiat += chainEthFiat;
        }

        const tokenExchangeRates = marketData?.[chainIdHex];
        const ethPricePercentChange1d =
          tokenExchangeRates?.[zeroAddress() as Hex]?.pricePercentChange1d;

        let chainEthFiat1dAgo = chainEthFiat;
        if (
          ethPricePercentChange1d !== undefined &&
          isFinite(ethPricePercentChange1d) &&
          ethPricePercentChange1d !== -100
        ) {
          chainEthFiat1dAgo =
            chainEthFiat / (1 + ethPricePercentChange1d / 100);
        }

        if (isFinite(chainEthFiat1dAgo)) {
          totalEthFiat1dAgo += chainEthFiat1dAgo;
        }

        const chainNativeBalance = renderFromWei(balanceHex);
        if (chainNativeBalance && parseFloat(chainNativeBalance) > 0) {
          const currentAggregated = parseFloat(
            aggregatedNativeTokenBalance || '0',
          );
          aggregatedNativeTokenBalance = (
            currentAggregated + parseFloat(chainNativeBalance)
          ).toString();
        }
      }

      const tokens =
        getTokensControllerAllTokens(state)?.[chainIdHex]?.[
          selectedInternalAccount.address
        ] || [];
      const tokenExchangeRates = marketData?.[chainIdHex];

      if (tokens.length > 0) {
        const allTokenBalances = getTokenBalancesControllerTokenBalances(state);
        const tokenBalances =
          allTokenBalances?.[selectedInternalAccount.address as Hex]?.[
            chainId
          ] ?? {};

        tokens.forEach(
          (item: { address: string; balance?: string; decimals: number }) => {
            const exchangeRate =
              tokenExchangeRates?.[item.address as Hex]?.price;

            if (!exchangeRate || !isFinite(exchangeRate)) {
              return;
            }

            const tokenBalance =
              item.balance ||
              (item.address in tokenBalances
                ? renderFromTokenMinimalUnit(
                    tokenBalances[item.address as Hex],
                    item.decimals,
                  )
                : undefined);

            if (!tokenBalance) {
              return;
            }

            const tokenBalanceFiat = balanceToFiatNumber(
              tokenBalance,
              conversionRate,
              exchangeRate,
              decimalsToShow,
            );

            if (isFinite(tokenBalanceFiat)) {
              totalTokenFiat += tokenBalanceFiat;
            }

            const tokenPricePercentChange1d =
              tokenExchangeRates?.[item.address as Hex]?.pricePercentChange1d;
            let tokenBalance1dAgo = tokenBalanceFiat;

            if (
              tokenPricePercentChange1d !== undefined &&
              isFinite(tokenPricePercentChange1d) &&
              tokenPricePercentChange1d !== -100
            ) {
              tokenBalance1dAgo =
                tokenBalanceFiat / (1 + tokenPricePercentChange1d / 100);
            }

            if (isFinite(tokenBalance1dAgo)) {
              totalTokenFiat1dAgo += tokenBalance1dAgo;
            }
          },
        );
      }
    });

    return {
      ethFiat: totalEthFiat ?? 0,
      ethFiat1dAgo: totalEthFiat1dAgo ?? 0,
      tokenFiat: totalTokenFiat ?? 0,
      tokenFiat1dAgo: totalTokenFiat1dAgo ?? 0,
      totalNativeTokenBalance: aggregatedNativeTokenBalance ?? '0',
      ticker: primaryTicker,
    };
  };

  /**
   * Gets a subset of preferences from the PreferencesController to pass to a snap.
   */
  getPreferences = () => {
    const {
      securityAlertsEnabled,
      useTransactionSimulations,
      useTokenDetection,
      privacyMode,
      useNftDetection,
      displayNftMedia,
      isMultiAccountBalancesEnabled,
      showTestNetworks,
    } = this.context.PreferencesController.state;

    return {
      securityAlertsEnabled,
      useTransactionSimulations,
      useTokenDetection,
      privacyMode,
      useNftDetection,
      displayNftMedia,
      isMultiAccountBalancesEnabled,
      showTestNetworks,
    };
  };

  /**
   * Removes an account from state / storage.
   *
   * @param {string} address - A hex address
   */
  removeAccount = async (address: string) => {
    const addressHex = toHex(address);
    // Remove all associated permissions
    await removeAccountsFromPermissions([addressHex]);
    // Remove account from the keyring
    await this.keyringController.removeAccount(addressHex);
  };

  /**
   * Returns true or false whether the user has funds or not
   */
  hasFunds = () => {
    try {
      const state = store.getState();
      const {
        engine: { backgroundState },
      } = state;
      // TODO: Check `allNfts[currentChainId]` property instead
      // @ts-expect-error This property does not exist
      const nfts = backgroundState.NftController.nfts;

      const tokenBalances = getTokenBalancesControllerTokenBalances(state);

      const hasNonZeroTokenBalance = (): boolean => {
        for (const chains of Object.values(tokenBalances)) {
          for (const tokens of Object.values(chains)) {
            for (const balance of Object.values(tokens)) {
              if (!isZero(balance)) {
                return true;
              }
            }
          }
        }
        return false;
      };

      const tokenFound = hasNonZeroTokenBalance();

      const fiatBalance = this.getTotalEvmFiatAccountBalance() || 0;
      const totalFiatBalance = fiatBalance.ethFiat + fiatBalance.ethFiat;

      return totalFiatBalance > 0 || tokenFound || nfts.length > 0;
    } catch (e) {
      Logger.log('Error while getting user funds', e);
    }
  };

  resetState = async () => {
    // Whenever we are gonna start a new wallet
    // either imported or created, we need to
    // get rid of the old data from state
    const {
      TransactionController,
      NftController,
      PermissionController,
      // SelectedNetworkController,
      SnapController,
      LoggingController,
      MoneyAccountController,
      MoneyAccountLifecycleController,
      SubscriptionController,
      ShieldController,
      ClaimsController,
      KycController,
      VendorOnboardingController,
      ProfileMetricsController,
      ProfileMetricsService,
      PredictOrderService,
      PredictFundingService,
      PredictPortfolioService,
      PredictDeviceAuthService,
      PredictVenueController,
      CollectiblesController,
    } = this.context;

    // Wait for any in-flight profile metrics poll before clearing its state
    // and resetting the circuit breakers for the next wallet.
    await ProfileMetricsController.clearState();
    ProfileMetricsService.resetCircuitBreakers();

    // Remove all permissions.
    PermissionController?.clearState?.();
    await SnapController.clearState();

    // Clear selected network
    // TODO implement this method on SelectedNetworkController
    // SelectedNetworkController.unsetAllDomains()

    // Clear assets info
    NftController.resetState();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (TransactionController as any).update(() => ({
      methodData: {},
      transactions: [],
      transactionBatches: [],
      batchTransactionCounts: {},
      lastFetchedBlockNumbers: {},
      submitHistory: [],
    }));

    LoggingController.clear();

    // Accounts:
    MoneyAccountController.clearState();
    MoneyAccountLifecycleController.clearState();

    // Subscriptions:
    SubscriptionController.stopAllPolling();
    SubscriptionController.clearState();

    // Shield:
    ShieldController.clearState();

    // Claims:
    ClaimsController.clearState();

    // KYC:
    KycController.clearState();
    VendorOnboardingController.reset();

    // PredictNext account state. A wallet reset replaces the Predict User
    // within one process, so the previous person's account reads, their
    // Order and Withdrawal observations and the deposits the funding service
    // remembers must not outlive it. Commits are abandoned before the reads
    // are dropped, so no receipt can refill the cache afterwards. The reset
    // then clears the durable dispatch journal, so the previous person's
    // unresolved references cannot be rediscovered by a later session. The
    // Venue-scoped market-data and live-data caches carry public data and
    // stay.
    try {
      await PredictOrderService.reset();
    } catch (error) {
      // reset() fences observation before it rethrows, so a journal that cannot
      // be cleared must never skip dropping the account reads below.
      Logger.error(
        ensureError(error, 'Engine.resetState'),
        'Engine: failed to clear the PredictNext order dispatch journal',
      );
    }
    try {
      PredictFundingService.clearState();
      await PredictPortfolioService.clearAccountData();
    } catch (error) {
      // Housekeeping a replaced person must never break the reset itself.
      Logger.error(
        ensureError(error, 'Engine.resetState'),
        'Engine: failed to clear cached PredictNext account data',
      );
    }

    await PredictDeviceAuthService.reset();
    // The Venue Selection Preference and the last Active Venue are device
    // Venue history, not the next person's choice.
    PredictVenueController.clearState();

    // Collectibles: attempt both cleanups even if either one fails.
    try {
      CollectiblesController.clearState();
    } catch (error) {
      Logger.error(
        ensureError(error, 'Engine.resetState'),
        'Engine: failed to clear Collectibles state',
      );
    }
    try {
      // Uses the injected StorageService directly, including after service teardown.
      await this.context.CollectiblesApiDataService.clearCache();
    } catch (error) {
      // A Collectibles cleanup failure must not block wallet reset.
      Logger.error(
        ensureError(error, 'Engine.resetState'),
        'Engine: failed to clear Collectibles cache',
      );
    }
  };

  removeAllListeners() {
    this.controllerMessenger.clearSubscriptions();

    this.appStateListener?.remove();
    this.endpointMapUnsubscribe?.();

    // Cleanup AppStateWebSocketManager
    this.appStateWebSocketManager.cleanup();
  }

  async destroyEngineInstance() {
    // TODO: Replace "any" with type
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    Object.values(this.context).forEach((controller: any) => {
      if (controller.destroy) {
        controller.destroy();
      }
    });
    this.removeAllListeners();
    await this.resetState();

    Engine.instance = null;
  }

  rejectPendingApproval(
    id: string,
    reason: Error = providerErrors.userRejectedRequest(),
    opts: { ignoreMissing?: boolean; logErrors?: boolean } = {},
  ) {
    const { ApprovalController } = this.context;

    if (opts.ignoreMissing && !ApprovalController.hasRequest({ id })) {
      return;
    }

    try {
      ApprovalController.rejectRequest(id, reason);
      // TODO: Replace "any" with type
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (error: any) {
      if (opts.logErrors !== false) {
        Logger.error(
          error,
          'Reject while rejecting pending connection request',
        );
      }
    }
  }

  async acceptPendingApproval(
    id: string,
    requestData?: Record<string, Json>,
    opts: AcceptOptions & { handleErrors?: boolean } = {
      waitForResult: false,
      deleteAfterResult: false,
      handleErrors: true,
    },
  ) {
    const { ApprovalController } = this.context;

    try {
      return await ApprovalController.acceptRequest(id, requestData, {
        waitForResult: opts.waitForResult,
        deleteAfterResult: opts.deleteAfterResult,
      });
    } catch (err) {
      if (opts.handleErrors === false) {
        throw err;
      }
    }
  }

  /**
   * Method to set the selected account in the accounts-controller.
   *
   * @deprecated The accounts-controller should not be used anymore. Use the
   * account-tree-controller instead.
   * @param address - Account address
   */
  setSelectedAccount(address: string) {
    const { AccountsController } = this.context;
    const account = AccountsController.getAccountByAddress(address);
    if (account) {
      AccountsController.setSelectedAccount(account.id);
    } else {
      throw new Error(`No account found for address: ${address}`);
    }
  }

  /**
   * This should be used instead of directly calling PreferencesController.setAccountLabel or AccountsController.setAccountName in order to keep the names in sync
   * We are currently incrementally migrating the accounts data to the AccountsController so we must keep these values
   * in sync until the migration is complete.
   */
  setAccountLabel(address: string, label: string) {
    const { AccountsController } = this.context;
    const accountToBeNamed = AccountsController.getAccountByAddress(address);
    if (accountToBeNamed === undefined) {
      throw new Error(`No account found for address: ${address}`);
    }
    AccountsController.setAccountName(accountToBeNamed.id, label);
  }
}

/**
 * Assert that the given Engine instance has been initialized
 *
 * @param instance - Either an Engine instance, or null
 */
function assertEngineExists(
  instance: Engine | null,
): asserts instance is Engine {
  if (!instance) {
    throw new Error('Engine does not exist');
  }
}

let instance: Engine | null;

export default {
  get context() {
    assertEngineExists(instance);
    return instance.context;
  },

  get controllerMessenger() {
    assertEngineExists(instance);
    return instance.controllerMessenger;
  },

  get state() {
    assertEngineExists(instance);
    const {
      SamplePetnamesController,
      AccountsController,
      AccountTreeController,
      AddressBookController,
      AppMetadataController,
      AnalyticsController,
      ApprovalController,
      BridgeController,
      BridgeStatusController,
      CardController,
      UiSlotsController,
      PredictVenueController,
      ConfigRegistryController,
      ConnectivityController,
      NetworkConnectionBannerController,
      DeFiPositionsController,
      DeFiPositionsControllerV2,
      DelegationController,
      EarnController,
      GasFeeController,
      GeolocationController,
      GatorPermissionsController,
      KeyringController,
      LoggingController,
      MultichainNetworkController,
      NetworkController,
      NetworkEnablementController,
      NftController,
      PermissionController,
      PerpsController,
      PhishingController,
      PredictController,
      CollectiblesController,
      PreferencesController,
      RemoteFeatureFlagController,
      RewardsController,
      RewardsMoneyController,
      SeedlessOnboardingController,
      SelectedNetworkController,
      SignatureController,
      SmartTransactionsController,
      SubscriptionController,
      ShieldController,
      ClaimsController,
      TokenSearchDiscoveryDataController,
      TransactionController,
      TransactionPayController,
      RampsController,
      AiDigestController,
      ClientController,
      SocialController,
      ProfileController,
      ComplianceController,
      KycController,
      VendorOnboardingController,
      AuthenticationController,
      CronjobController,
      NotificationServicesController,
      NotificationServicesPushController,
      SnapController,
      SnapInterfaceController,
      SnapRegistryController,
      SubjectMetadataController,
      UserStorageController,
      MultichainTransactionsController,
      ProfileMetricsController,
      MoneyAccountController,
      MoneyAccountUpgradeController,
      MoneyAccountLifecycleController,
      MfaRecoveryController,
      QrSyncController,
    } = instance.context;

    return {
      // Omitted entirely (rather than set to `undefined`) unless
      // INCLUDE_SAMPLE_FEATURE=true, so consumers can rely on `in`/property
      // presence checks matching production, where the controller never exists.
      ...(SamplePetnamesController && {
        SamplePetnamesController: SamplePetnamesController.state,
      }),
      AccountsController: AccountsController.state,
      AccountTreeController: AccountTreeController.state,
      AddressBookController: AddressBookController.state,
      AppMetadataController: AppMetadataController.state,
      AnalyticsController: AnalyticsController.state,
      ApprovalController: ApprovalController.state,
      AssetsController: instance.context.AssetsController.state,
      BridgeController: BridgeController.state,
      BridgeStatusController: BridgeStatusController.state,
      ConfigRegistryController: ConfigRegistryController.state,
      ConnectivityController: ConnectivityController.state,
      NetworkConnectionBannerController:
        NetworkConnectionBannerController.state,
      DeFiPositionsController: DeFiPositionsController.state,
      DeFiPositionsControllerV2: DeFiPositionsControllerV2.state,
      DelegationController: DelegationController.state,
      EarnController: EarnController.state,
      GasFeeController: GasFeeController.state,
      GeolocationController: GeolocationController.state,
      GatorPermissionsController: GatorPermissionsController.state,
      KeyringController: KeyringController.state,
      LoggingController: LoggingController.state,
      MultichainNetworkController: MultichainNetworkController.state,
      NetworkController: NetworkController.state,
      NetworkEnablementController: NetworkEnablementController.state,
      NftController: NftController.state,
      PermissionController: PermissionController.state,
      PerpsController: PerpsController.state,
      PhishingController: PhishingController.state,
      PredictController: PredictController.state,
      CollectiblesController: CollectiblesController.state,
      PreferencesController: PreferencesController.state,
      RemoteFeatureFlagController: RemoteFeatureFlagController.state,
      RewardsController: RewardsController.state,
      RewardsMoneyController: RewardsMoneyController.state,
      SeedlessOnboardingController: SeedlessOnboardingController.state,
      SelectedNetworkController: SelectedNetworkController.state,
      SignatureController: SignatureController.state,
      SmartTransactionsController: SmartTransactionsController.state,
      SubscriptionController: SubscriptionController.state,
      ShieldController: ShieldController.state,
      ClaimsController: ClaimsController.state,
      TokenSearchDiscoveryDataController:
        TokenSearchDiscoveryDataController.state,
      TransactionController: TransactionController.state,
      TransactionPayController: TransactionPayController.state,
      RampsController: RampsController.state,
      AiDigestController: AiDigestController.state,
      SocialController: SocialController.state,
      ProfileController: ProfileController.state,
      CardController: CardController.state,
      UiSlotsController: UiSlotsController.state,
      PredictVenueController: PredictVenueController.state,
      ClientController: ClientController.state,
      ComplianceController: ComplianceController.state,
      KycController: KycController.state,
      VendorOnboardingController: VendorOnboardingController.state,
      AuthenticationController: AuthenticationController.state,
      CronjobController: CronjobController.state,
      NotificationServicesController: NotificationServicesController.state,
      NotificationServicesPushController:
        NotificationServicesPushController.state,
      SnapController: SnapController.state,
      SnapInterfaceController: SnapInterfaceController.state,
      SnapRegistryController: SnapRegistryController.state,
      SubjectMetadataController: SubjectMetadataController.state,
      UserStorageController: UserStorageController.state,
      MultichainTransactionsController: MultichainTransactionsController.state,
      ProfileMetricsController: ProfileMetricsController.state,
      MoneyAccountController: MoneyAccountController.state,
      MoneyAccountUpgradeController: MoneyAccountUpgradeController.state,
      MoneyAccountLifecycleController: MoneyAccountLifecycleController.state,
      MfaRecoveryController: MfaRecoveryController.state,
      QrSyncController: QrSyncController.state,
    };
  },

  getTotalEvmFiatAccountBalance(account?: InternalAccount) {
    assertEngineExists(instance);
    return instance.getTotalEvmFiatAccountBalance(account);
  },

  hasFunds() {
    assertEngineExists(instance);
    return instance.hasFunds();
  },

  resetState() {
    assertEngineExists(instance);
    return instance.resetState();
  },

  destroyEngine: async () => {
    await instance?.destroyEngineInstance();
    instance = null;
  },

  init(
    analyticsId: string,
    state: Partial<EngineState> | undefined = {},
    keyringState?: KeyringControllerState,
  ) {
    instance = Engine.getOrCreate(analyticsId, state, keyringState);
    Object.freeze(instance);
    return instance;
  },

  acceptPendingApproval: async (
    id: string,
    requestData?: Record<string, Json>,
    opts?: AcceptOptions & { handleErrors?: boolean },
  ) => instance?.acceptPendingApproval(id, requestData, opts),

  rejectPendingApproval: (
    id: string,
    reason: Error,
    opts: {
      ignoreMissing?: boolean;
      logErrors?: boolean;
    } = {},
  ) => instance?.rejectPendingApproval(id, reason, opts),

  setSelectedAddress: (address: string) => {
    assertEngineExists(instance);
    instance.setSelectedAccount(address);
  },

  setAccountLabel: (address: string, label: string) => {
    assertEngineExists(instance);
    instance.setAccountLabel(address, label);
  },

  // TODO: Use the KeyringController to find the appropriate QR keyring bridge instead of using a global.
  getQrKeyringScanner: () => qrKeyringBridge,

  removeAccount: async (address: string) => {
    assertEngineExists(instance);
    return await instance.removeAccount(address);
  },
};
