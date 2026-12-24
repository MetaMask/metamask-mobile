import { noop } from 'lodash';
import {
  getAccountTreeControllerInitMessenger,
  getAccountTreeControllerMessenger,
} from '../../../multichain-accounts/messengers/account-tree-controller-messenger';
import { getMultichainNetworkControllerMessenger } from './multichain-network-controller-messenger/multichain-network-controller-messenger';
import { getAppMetadataControllerMessenger } from './app-metadata-controller-messenger';
import {
  getDeFiPositionsControllerInitMessenger,
  getDeFiPositionsControllerMessenger,
} from './defi-positions-controller-messenger/defi-positions-controller-messenger';
import {
  getDeFiPositionsControllerV2InitMessenger,
  getDeFiPositionsControllerV2Messenger,
} from './defi-positions-controller-v2-messenger/defi-positions-controller-v2-messenger';
import {
  getBackendWebSocketServiceMessenger,
  getBackendWebSocketServiceInitMessenger,
  getAccountActivityServiceMessenger,
  getOHLCVServiceMessenger,
  getLaunchpadTokenDetailsServiceMessenger,
} from './core-backend';
import {
  getCronjobControllerMessenger,
  getExecutionServiceMessenger,
  getSnapControllerInitMessenger,
  getSnapControllerMessenger,
  getSnapInterfaceControllerMessenger,
  getSnapRegistryControllerMessenger,
  getWebSocketServiceMessenger,
} from './snaps';
import { getMultichainTransactionsControllerMessenger } from './multichain-transactions-controller-messenger/multichain-transactions-controller-messenger';
import { getSnapAccountServiceMessenger } from './snap-account-service-messenger/snap-account-service-messenger';
import { getNotificationServicesControllerMessenger } from './notifications/notification-services-controller-messenger';
import { getNotificationServicesPushControllerMessenger } from './notifications/notification-services-push-controller-messenger';
import type { SamplePetnamesControllerMessenger } from '@metamask/sample-controllers';
import { getPerpsControllerMessenger } from './perps-controller-messenger';
import { getPredictControllerMessenger } from './predict-controller-messenger';
import {
  getCollectiblesApiDataServiceMessenger,
  getCollectiblesSocialApiDataServiceMessenger,
} from './collectibles-data-services-messenger';
import { getCollectiblesControllerMessenger } from './collectibles-controller-messenger';
import {
  getPredictMarketDataServiceMessenger,
  getPredictMarketDataServiceInitMessenger,
} from './predict-market-data-service-messenger';
import {
  getPredictLiveDataServiceMessenger,
  getPredictLiveDataServiceInitMessenger,
} from './predict-live-data-service-messenger';
import {
  getPredictPortfolioServiceInitMessenger,
  getPredictPortfolioServiceMessenger,
} from './predict-portfolio-service-messenger';
import { getRecurringOrdersDataServiceMessenger } from './recurring-orders-data-service-messenger';
import { getLimitOrdersDataServiceMessenger } from './limit-orders-data-service-messenger';
import { getSentinelFeeTokensDataServiceMessenger } from './sentinel-fee-tokens-data-service-messenger';
import {
  getPredictOrderServiceInitMessenger,
  getPredictOrderServiceMessenger,
} from './predict-order-service-messenger';
import {
  getPredictFundingServiceInitMessenger,
  getPredictFundingServiceMessenger,
} from './predict-funding-service-messenger';
import { getPredictVenueControllerMessenger } from './predict-venue-controller-messenger';
import {
  getPredictDeviceAuthServiceInitMessenger,
  getPredictDeviceAuthServiceMessenger,
} from './predict-device-auth-service-messenger';
import {
  getBridgeControllerMessenger,
  getBridgeControllerInitMessenger,
} from './bridge-controller-messenger';
import { getBridgeStatusControllerMessenger } from './bridge-status-controller-messenger';
import {
  getMultichainAccountServiceInitMessenger,
  getMultichainAccountServiceMessenger,
} from './multichain-account-service-messenger/multichain-account-service-messenger';
import { getRewardsControllerMessenger } from './rewards-controller-messenger';
import { getRewardsMoneyControllerMessenger } from './rewards-money-controller-messenger';
import { getGatorPermissionsControllerMessenger } from './gator-permissions-controller-messenger';
import { getPreferencesControllerMessenger } from './preferences-controller-messenger';
import { getTokenSearchDiscoveryDataControllerMessenger } from './token-search-discovery-data-controller-messenger';
import { getAssetsContractControllerMessenger } from './assets-contract-controller-messenger';
import {
  getAssetsControllerMessenger,
  getAssetsControllerInitMessenger,
} from './assets-controller';
import { getNftControllerMessenger } from './nft-controller-messenger';
import { getNftDetectionControllerMessenger } from './nft-detection-controller-messenger';
import {
  getSmartTransactionsControllerMessenger,
  getSmartTransactionsControllerInitMessenger,
} from './smart-transactions-controller-messenger';
import {
  getUserStorageControllerMessenger,
  getUserStorageControllerInitMessenger,
} from './identity/user-storage-controller-messenger';
import { getAuthenticationControllerMessenger } from './identity/authentication-controller-messenger';
import { getEarnControllerMessenger } from './earn-controller-messenger';
import {
  getMoneyAccountControllerInitMessenger,
  getMoneyAccountControllerMessenger,
} from './money-account-controller-messenger';
import { getMoneyAccountBalanceServiceMessenger } from './money-account-balance-service-messenger';
import { getMoneyAccountApiDataServiceMessenger } from './money-account-api-data-service-messenger';
import { getSentinelApiServiceMessenger } from './sentinel-api-service-messenger';
import { getRewardsDataServiceMessenger } from './rewards-data-service-messenger';
import { getRewardsMoneyDataServiceMessenger } from './rewards-money-data-service-messenger';
import { getDelegationControllerMessenger } from './delegation/delegation-controller-messenger';
import {
  getRampsControllerMessenger,
  getRampsControllerInitMessenger,
} from './ramps-controller-messenger';
import { getRampsServiceMessenger } from './ramps-service-messenger';
import {
  getTransakServiceInitMessenger,
  getTransakServiceMessenger,
} from './transak-service-messenger/transak-service-messenger';
import { getNeoBankServiceMessenger } from './neo-bank-service-messenger/neo-bank-service-messenger';
import { getPhishingControllerMessenger } from './phishing-controller-messenger';
import { getNetworkConnectionBannerControllerMessenger } from './network-connection-banner-controller-messenger';
import {
  getMultichainRoutingServiceInitMessenger,
  getMultichainRoutingServiceMessenger,
} from './multichain-routing-service-messenger.ts';
import {
  getTransactionPayControllerInitMessenger,
  getTransactionPayControllerMessenger,
} from './transaction-pay-controller-messenger';
import {
  getProfileMetricsControllerMessenger,
  getProfileMetricsControllerInitMessenger,
} from './profile-metrics-controller-messenger';
import { getProfileMetricsServiceMessenger } from './profile-metrics-service-messenger';
import { getProofOfOwnershipServiceMessenger } from './proof-of-ownership-service-messenger';
import { getAiDigestControllerMessenger } from './ai-digest-controller-messenger';
import { getSocialServiceMessenger } from './social-service-messenger';
import { getSocialDataServiceMessenger } from './social-data-service-messenger';
import { getSocialRealtimeServiceMessenger } from './social-realtime-service-messenger';
import { getSocialControllerMessenger } from './social-controller-messenger';
import { getProfileServiceMessenger } from './profile-service-messenger';
import { getProfileControllerMessenger } from './profile-controller-messenger';
import { getAuthenticatedUserStorageServiceMessenger } from './authenticated-user-storage-service-messenger';
import { getCardControllerMessenger } from './card-controller-messenger';
import { getUiSlotsControllerMessenger } from './ui-slots-controller-messenger';
import { getQrSyncControllerMessenger } from './qr-sync-controller-messenger';
import { getQrSyncProvisioningServiceMessenger } from './qr-sync-provisioning-service-messenger';
import { getComplianceServiceMessenger } from './compliance/compliance-service-messenger';
import { getComplianceControllerMessenger } from './compliance/compliance-controller-messenger';
import { getKycServiceMessenger } from './kyc/kyc-service-messenger';
import { getKycControllerMessenger } from './kyc/kyc-controller-messenger';
import { getVendorOnboardingControllerMessenger } from './kyc/vendor-onboarding-controller-messenger';
import {
  getChompApiServiceMessenger,
  getChompApiServiceInitMessenger,
} from './chomp-api-service-messenger';
import { getMoneyAccountUpgradeControllerMessenger } from './money-account-upgrade-controller-messenger';
import {
  getMoneyAccountLifecycleControllerInitMessenger,
  getMoneyAccountLifecycleControllerMessenger,
} from './money-account-lifecycle-controller-messenger';
import {
  getMfaRecoveryControllerMessenger,
  getMfaRecoveryControllerInitMessenger,
} from './mfa-recovery-controller-messenger';
import { getWatchOnlyAccountServiceMessenger } from './watch-only-account-service-messenger/watch-only-account-service-messenger';

/**
 * The messenger factories for the messenger clients that have been modularized.
 */
export const MESSENGER_FACTORIES = {
  AccountTreeController: {
    getMessenger: getAccountTreeControllerMessenger,
    getInitMessenger: getAccountTreeControllerInitMessenger,
  },
  NetworkConnectionBannerController: {
    getMessenger: getNetworkConnectionBannerControllerMessenger,
    getInitMessenger: noop,
  },
  AssetsContractController: {
    getMessenger: getAssetsContractControllerMessenger,
    getInitMessenger: noop,
  },
  AssetsController: {
    getMessenger: getAssetsControllerMessenger,
    getInitMessenger: getAssetsControllerInitMessenger,
  },
  EarnController: {
    getMessenger: getEarnControllerMessenger,
    getInitMessenger: noop,
  },
  SentinelApiService: {
    getMessenger: getSentinelApiServiceMessenger,
    getInitMessenger: noop,
  },
  TransactionPayController: {
    getMessenger: getTransactionPayControllerMessenger,
    getInitMessenger: getTransactionPayControllerInitMessenger,
  },
  MultichainNetworkController: {
    getMessenger: getMultichainNetworkControllerMessenger,
    getInitMessenger: noop,
  },
  NftController: {
    getMessenger: getNftControllerMessenger,
    getInitMessenger: noop,
  },
  NftDetectionController: {
    getMessenger: getNftDetectionControllerMessenger,
    getInitMessenger: noop,
  },
  AppMetadataController: {
    getMessenger: getAppMetadataControllerMessenger,
    getInitMessenger: noop,
  },
  PreferencesController: {
    getMessenger: getPreferencesControllerMessenger,
    getInitMessenger: noop,
  },
  DeFiPositionsController: {
    getMessenger: getDeFiPositionsControllerMessenger,
    getInitMessenger: getDeFiPositionsControllerInitMessenger,
  },
  DeFiPositionsControllerV2: {
    getMessenger: getDeFiPositionsControllerV2Messenger,
    getInitMessenger: getDeFiPositionsControllerV2InitMessenger,
  },
  AuthenticationController: {
    getMessenger: getAuthenticationControllerMessenger,
    getInitMessenger: noop,
  },
  CronjobController: {
    getMessenger: getCronjobControllerMessenger,
    getInitMessenger: noop,
  },
  ExecutionService: {
    getMessenger: getExecutionServiceMessenger,
    getInitMessenger: noop,
  },
  SnapController: {
    getMessenger: getSnapControllerMessenger,
    getInitMessenger: getSnapControllerInitMessenger,
  },
  SnapInterfaceController: {
    getMessenger: getSnapInterfaceControllerMessenger,
    getInitMessenger: noop,
  },
  SnapRegistryController: {
    getMessenger: getSnapRegistryControllerMessenger,
    getInitMessenger: noop,
  },
  NotificationServicesController: {
    getMessenger: getNotificationServicesControllerMessenger,
    getInitMessenger: noop,
  },
  NotificationServicesPushController: {
    getMessenger: getNotificationServicesPushControllerMessenger,
    getInitMessenger: noop,
  },
  UserStorageController: {
    getMessenger: getUserStorageControllerMessenger,
    getInitMessenger: getUserStorageControllerInitMessenger,
  },
  WebSocketService: {
    getMessenger: getWebSocketServiceMessenger,
    getInitMessenger: noop,
  },
  MultichainRoutingService: {
    getMessenger: getMultichainRoutingServiceMessenger,
    getInitMessenger: getMultichainRoutingServiceInitMessenger,
  },
  MoneyAccountController: {
    getMessenger: getMoneyAccountControllerMessenger,
    getInitMessenger: getMoneyAccountControllerInitMessenger,
  },
  MultichainTransactionsController: {
    getMessenger: getMultichainTransactionsControllerMessenger,
    getInitMessenger: noop,
  },
  SnapAccountService: {
    getMessenger: getSnapAccountServiceMessenger,
    getInitMessenger: noop,
  },
  SamplePetnamesController: {
    // Only construct the (parented) messenger when the feature is actually
    // enabled. `initMessengerClients` calls `getMessenger` unconditionally
    // for every entry in `initFunctions`, so creating a real child messenger
    // here even when `samplePetnamesControllerInit` is a no-op would
    // register it with the root messenger without ever tearing it down.
    getMessenger:
      process.env.INCLUDE_SAMPLE_FEATURE === 'true'
        ? // eslint-disable-next-line @typescript-eslint/no-require-imports, global-require -- intentional dead-code-eliminated lazy load; keeps the sample feature out of prod bundles
          require('../../../features/SampleFeature/controllers/sample-petnames-controller-messenger')
            .getSamplePetnamesControllerMessenger
        : (noop as () => SamplePetnamesControllerMessenger),
    getInitMessenger: noop,
  },
  SmartTransactionsController: {
    getMessenger: getSmartTransactionsControllerMessenger,
    getInitMessenger: getSmartTransactionsControllerInitMessenger,
  },
  PerpsController: {
    getMessenger: getPerpsControllerMessenger,
    getInitMessenger: noop,
  },
  PredictController: {
    getMessenger: getPredictControllerMessenger,
    getInitMessenger: noop,
  },
  CollectiblesApiDataService: {
    getMessenger: getCollectiblesApiDataServiceMessenger,
    getInitMessenger: noop,
  },
  CollectiblesSocialApiDataService: {
    getMessenger: getCollectiblesSocialApiDataServiceMessenger,
    getInitMessenger: noop,
  },
  CollectiblesController: {
    getMessenger: getCollectiblesControllerMessenger,
    getInitMessenger: noop,
  },
  PredictMarketDataService: {
    getMessenger: getPredictMarketDataServiceMessenger,
    getInitMessenger: getPredictMarketDataServiceInitMessenger,
  },
  PredictLiveDataService: {
    getMessenger: getPredictLiveDataServiceMessenger,
    getInitMessenger: getPredictLiveDataServiceInitMessenger,
  },
  PredictPortfolioService: {
    getMessenger: getPredictPortfolioServiceMessenger,
    getInitMessenger: getPredictPortfolioServiceInitMessenger,
  },
  PredictDeviceAuthService: {
    getMessenger: getPredictDeviceAuthServiceMessenger,
    getInitMessenger: getPredictDeviceAuthServiceInitMessenger,
  },
  PredictOrderService: {
    getMessenger: getPredictOrderServiceMessenger,
    getInitMessenger: getPredictOrderServiceInitMessenger,
  },
  PredictFundingService: {
    getMessenger: getPredictFundingServiceMessenger,
    getInitMessenger: getPredictFundingServiceInitMessenger,
  },
  PredictVenueController: {
    getMessenger: getPredictVenueControllerMessenger,
    getInitMessenger: noop,
  },
  RecurringOrdersDataService: {
    getMessenger: getRecurringOrdersDataServiceMessenger,
    getInitMessenger: noop,
  },
  LimitOrdersDataService: {
    getMessenger: getLimitOrdersDataServiceMessenger,
    getInitMessenger: noop,
  },
  SentinelFeeTokensDataService: {
    getMessenger: getSentinelFeeTokensDataServiceMessenger,
    getInitMessenger: noop,
  },
  BridgeController: {
    getMessenger: getBridgeControllerMessenger,
    getInitMessenger: getBridgeControllerInitMessenger,
  },
  BridgeStatusController: {
    getMessenger: getBridgeStatusControllerMessenger,
    getInitMessenger: noop,
  },
  MultichainAccountService: {
    getMessenger: getMultichainAccountServiceMessenger,
    getInitMessenger: getMultichainAccountServiceInitMessenger,
  },
  PhishingController: {
    getMessenger: getPhishingControllerMessenger,
    getInitMessenger: noop,
  },
  RewardsController: {
    getMessenger: getRewardsControllerMessenger,
    getInitMessenger: noop,
  },
  RewardsDataService: {
    getMessenger: getRewardsDataServiceMessenger,
    getInitMessenger: noop,
  },
  RewardsMoneyController: {
    getMessenger: getRewardsMoneyControllerMessenger,
    getInitMessenger: noop,
  },
  RewardsMoneyDataService: {
    getMessenger: getRewardsMoneyDataServiceMessenger,
    getInitMessenger: noop,
  },
  RampsController: {
    getMessenger: getRampsControllerMessenger,
    getInitMessenger: getRampsControllerInitMessenger,
  },
  RampsService: {
    getMessenger: getRampsServiceMessenger,
    getInitMessenger: noop,
  },
  TransakService: {
    getMessenger: getTransakServiceMessenger,
    getInitMessenger: getTransakServiceInitMessenger,
  },
  NeoBankService: {
    getMessenger: getNeoBankServiceMessenger,
    getInitMessenger: noop,
  },
  TokenSearchDiscoveryDataController: {
    getMessenger: getTokenSearchDiscoveryDataControllerMessenger,
    getInitMessenger: noop,
  },
  GatorPermissionsController: {
    getMessenger: getGatorPermissionsControllerMessenger,
    getInitMessenger: noop,
  },
  DelegationController: {
    getMessenger: getDelegationControllerMessenger,
    getInitMessenger: noop,
  },
  BackendWebSocketService: {
    getMessenger: getBackendWebSocketServiceMessenger,
    getInitMessenger: getBackendWebSocketServiceInitMessenger,
  },
  AccountActivityService: {
    getMessenger: getAccountActivityServiceMessenger,
    getInitMessenger: noop,
  },
  OHLCVService: {
    getMessenger: getOHLCVServiceMessenger,
    getInitMessenger: noop,
  },
  LaunchpadTokenDetailsService: {
    getMessenger: getLaunchpadTokenDetailsServiceMessenger,
    getInitMessenger: noop,
  },
  ProfileMetricsController: {
    getMessenger: getProfileMetricsControllerMessenger,
    getInitMessenger: getProfileMetricsControllerInitMessenger,
  },
  ProfileMetricsService: {
    getMessenger: getProfileMetricsServiceMessenger,
    getInitMessenger: noop,
  },
  ProofOfOwnershipService: {
    getMessenger: getProofOfOwnershipServiceMessenger,
    getInitMessenger: noop,
  },
  AiDigestController: {
    getMessenger: getAiDigestControllerMessenger,
    getInitMessenger: noop,
  },
  MoneyAccountBalanceService: {
    getMessenger: getMoneyAccountBalanceServiceMessenger,
    getInitMessenger: noop,
  },
  MoneyAccountApiDataService: {
    getMessenger: getMoneyAccountApiDataServiceMessenger,
    getInitMessenger: noop,
  },
  SocialService: {
    getMessenger: getSocialServiceMessenger,
    getInitMessenger: noop,
  },
  SocialDataService: {
    getMessenger: getSocialDataServiceMessenger,
    getInitMessenger: noop,
  },
  SocialRealtimeService: {
    getMessenger: getSocialRealtimeServiceMessenger,
    getInitMessenger: noop,
  },
  SocialController: {
    getMessenger: getSocialControllerMessenger,
    getInitMessenger: noop,
  },
  ProfileService: {
    getMessenger: getProfileServiceMessenger,
    getInitMessenger: noop,
  },
  ProfileController: {
    getMessenger: getProfileControllerMessenger,
    getInitMessenger: noop,
  },
  AuthenticatedUserStorageService: {
    getMessenger: getAuthenticatedUserStorageServiceMessenger,
    getInitMessenger: noop,
  },
  CardController: {
    getMessenger: getCardControllerMessenger,
    getInitMessenger: noop,
  },
  UiSlotsController: {
    getMessenger: getUiSlotsControllerMessenger,
    getInitMessenger: noop,
  },
  QrSyncController: {
    getMessenger: getQrSyncControllerMessenger,
    getInitMessenger: noop,
  },
  QrSyncProvisioningService: {
    getMessenger: getQrSyncProvisioningServiceMessenger,
    getInitMessenger: noop,
  },
  ComplianceService: {
    getMessenger: getComplianceServiceMessenger,
    getInitMessenger: noop,
  },
  ComplianceController: {
    getMessenger: getComplianceControllerMessenger,
    getInitMessenger: noop,
  },
  KycService: {
    getMessenger: getKycServiceMessenger,
    getInitMessenger: noop,
  },
  KycController: {
    getMessenger: getKycControllerMessenger,
    getInitMessenger: noop,
  },
  VendorOnboardingController: {
    getMessenger: getVendorOnboardingControllerMessenger,
    getInitMessenger: noop,
  },
  ChompApiService: {
    getMessenger: getChompApiServiceMessenger,
    getInitMessenger: getChompApiServiceInitMessenger,
  },
  MoneyAccountUpgradeController: {
    getMessenger: getMoneyAccountUpgradeControllerMessenger,
    getInitMessenger: noop,
  },
  MoneyAccountLifecycleController: {
    getMessenger: getMoneyAccountLifecycleControllerMessenger,
    getInitMessenger: getMoneyAccountLifecycleControllerInitMessenger,
  },
  MfaRecoveryController: {
    getMessenger: getMfaRecoveryControllerMessenger,
    getInitMessenger: getMfaRecoveryControllerInitMessenger,
  },
  WatchOnlyAccountService: {
    getMessenger: getWatchOnlyAccountServiceMessenger,
    getInitMessenger: noop,
  },
} as const;
