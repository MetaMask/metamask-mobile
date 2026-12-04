import type {
  NavigationProp,
  NavigationState,
  NavigatorScreenParams,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { Position } from '@metamask/social-controllers';
import type { SocialPostComposerViewParams } from '../../components/Views/SocialLeaderboard/SocialPostComposerView/SocialPostComposerView.types';
import type { SocialPostAppealViewParams } from '../../components/Views/SocialLeaderboard/SocialPostAppealView/SocialPostAppealView.types';
import type { SocialPostDecisionViewParams } from '../../components/Views/SocialLeaderboard/SocialPostDecisionView/SocialPostDecisionView.types';
import type { SocialShellTab } from '../../components/Views/SocialLeaderboard/shell/types';
import type { SocialOnboardingTrigger } from '../../components/Views/SocialLeaderboard/analytics/socialEvents';
import type { NavigationAnalyticsRouteParams } from '../../util/analytics/navigationAnalyticsAttribution';

// ============================================================================
// Import types from their source files
// ============================================================================

// Ledger modal params
import type { LedgerMessageSignModalParams } from '../../components/UI/LedgerModals/LedgerMessageSignModal';
import type { LedgerTransactionModalParams } from '../../components/UI/LedgerModals/LedgerTransactionModal';

// MFA params
import type { MfaMethodDetailsParams } from '../../components/Views/Mfa/MfaMethodDetails/MfaMethodDetails';

// Browser params
import type { BrowserParams } from '../../components/Views/Browser/Browser.types';
import type { ActivityDetailsParams } from '../../components/Views/ActivityDetails/ActivityDetails.types';
import type {
  ConfirmationParams,
  FullScreenConfirmationParams,
} from '../../components/Views/confirmations/components/confirm/confirm-component';
import type { PayWithModalParams } from '../../components/Views/confirmations/components/modals/pay-with-modal/pay-with-modal';
import type {
  AssetStackParamList,
  HomeTabsParamList,
  RewardsHomeParamList,
  ImportPrivateKeyStackParamList,
  MainStackParamList,
  SocialLeaderboardTabParams,
  SettingsStackParamList,
  SetPasswordFlowParamList,
  WalletTabStackParamList,
  WebviewStackParamList,
} from '../../components/Nav/Main/types/navigation';
import type { Collectible } from '../../components/UI/CollectibleMedia/CollectibleMedia.types';
import type { ConfirmTurnOnBackupAndSyncModalNavigateParams } from '../../components/UI/Identity/BackupAndSyncToggle/BackupAndSyncToggle';
import type { Nft } from '@metamask/assets-controllers';
import type { FundActionMenuParams } from '../../components/UI/FundActionMenu/FundActionMenu.types';
import type { DeFiProtocolPositionDetailsParams } from '../../components/UI/DeFiPositions/DeFiProtocolPositionDetails';

// Bridge params
import type {
  BridgeModalsNavigationParamList,
  BridgeScreensStackParamList,
} from '../../components/UI/Bridge/types/navigation';
import type { BridgeTransactionDetailsParams } from '../../components/UI/Bridge/Bridge.types';
import type { SetPayTokenRequest } from '../../components/Views/confirmations/hooks/pay/useAutomaticTransactionPayToken';

// Manual backup params
import type {
  ManualBackupStep1Params,
  ManualBackupStep2Params,
} from '../../components/Views/ManualBackupStep1/ManualBackupStep1.types';

// View params from source files
import type { TooltipModalRouteParams } from '../../components/Views/TooltipModal/ToolTipModal.types';
import type { ChoosePasswordRouteParams } from '../../components/Views/ChoosePassword/ChoosePassword.types';
import type { AccountSelectorParams } from '../../components/Views/AccountSelector/AccountSelector.types';
import type { ManageAccountsParams } from '../../components/Views/ManageAccounts/ManageAccounts.types';
import type { AddressSelectorParams } from '../../components/Views/AddressSelector/AddressSelector.types';
import type { AccountConnectParams } from '../../components/Views/MultichainAccounts/shared/AccountConnect.types';
import type { ShowTokenIdSheetParams } from '../../components/Views/ShowTokenIdSheet/ShowTokenIdSheet.types';
import type { ShowIpfsGatewaySheetParams } from '../../components/Views/ShowIpfsGatewaySheet/ShowIpfsGatewaySheet.types';
import type { SuccessErrorSheetParams } from '../../components/Views/SuccessErrorSheet/interface';
// Modal params
import type { DeepLinkModalParams } from '../../components/UI/DeepLinkModal/types';
import type { DeleteWalletModalParams } from '../../components/UI/DeleteWalletModal/DeleteWalletModal.types';
import type { OptinMetricsRouteParams } from '../../components/UI/OptinMetrics/OptinMetrics.types';
import type { OnboardingInterestQuestionnaireRouteParams } from '../../components/Views/OnboardingInterestQuestionnaire/OnboardingInterestQuestionnaire.types.ts';
import type { OnboardingNotificationPermissionRouteParams } from '../../components/Views/OnboardingNotificationPermission/OnboardingNotificationPermission.types.ts';
import type { OnboardingCryptoExperienceQuestionnaireRouteParams } from '../../components/Views/OnboardingCryptoExperienceQuestionnaire/OnboardingCryptoExperienceQuestionnaire.types.ts';
import type { QRTabSwitcherParams } from '../../components/Views/QRTabSwitcher/QRTabSwitcher';
import type {
  ManageProfileFieldParams,
  ManageProfileParams,
} from '../../components/Views/SocialProfile/ManageProfile/ManageProfileField.types';

// Perps navigation params
import type {
  PerpsNavigationParamList,
  PerpsOrderRouteParams,
  PerpsStackParamList,
} from '../../components/UI/Perps/types/navigation';
import type {
  MoneyNavigationParamList,
  MoneyScreensStackParamList,
  MoneyModalsNavigationParamList,
  MoneyConfirmationsNavigationParamList,
} from '../../components/UI/Money/types/navigation';
import type {
  VbaOnboardingParamList,
  VbaOnboardingRootParams,
} from '../../components/UI/Ramp/Views/VirtualBankAccount/routes';
import type {
  CardModalsNavigationParamList,
  CardOnboardingStackParamList,
  CardRootEntryParams,
  CardScreensStackParamList,
} from '../../components/UI/Card/types/navigation';
import type { TrendingTokensFullViewParams } from '../../components/UI/Trending/Views/TrendingTokensFullView/TrendingTokensFullView';
import type { MarketInsightsRouteParams } from '../../components/UI/MarketInsights/Views/MarketInsightsView/MarketInsightsView';
import type { MoreTokenActionsMenuParams } from '../../components/UI/TokenDetails/components/MoreTokenActionsMenu';
import type { SecurityBadgeBottomSheetParams } from '../../components/UI/TokenDetails/components/SecurityBadgeBottomSheet';
import type { MAPickerSheetParams } from '../../components/UI/Charts/AdvancedChart/MAPickerSheet';
import type { FeatureNotificationsGateSheetParams } from '../../components/Views/Settings/NotificationsSettings/FeatureNotificationsGateSheet';
import type { AgenticCliApprovalParams } from '../../components/Views/AgenticCliApproval/types';
import type { AgenticCliDashboardWebviewParams } from '../../components/Views/AgenticCliDashboardWebview/types';
import type { MoneyDeeplinkModalParams } from '../../components/UI/Money/components/MoneyDeeplinkModal/MoneyDeeplinkModal';
import type { TradingSignalsSetupParams } from '../../components/Views/SocialLeaderboard/components/TradingSignalsSetupBottomSheet/TradingSignalsSetupBottomSheet';
import type { PositionDetailsSheetParams } from '../../components/Views/SocialLeaderboard/PositionDetailsSheet/PositionDetailsSheet.types';
import type { SocialMarkersBottomSheetParams } from '../../components/UI/Charts/socialMarkers/SocialMarkersBottomSheet/SocialMarkersBottomSheet.types';
import type { ExploreSearchRouteParams } from '../../components/Views/TrendingView/Views/ExploreSearchScreen/ExploreSearchScreen.types';
import type { ExploreFeedRouteParams } from '../../components/Views/TrendingView/TrendingView';

// QR Scanner params
import type { QRScannerParams } from '../../components/Views/QRScanner/QRScanner.types';

// Ramp params
import type {
  RampBuySellParams,
  RampOrderDetailsParams,
  RampAggregatorBuildQuoteParams,
  SimpleRampBuildQuoteParams,
  WebviewModalParams,
  KycWebviewModalParams,
} from '../../components/UI/Ramp/Aggregator/types/navigation';
import type {
  RampNavigationParamList,
  RampModalsNavigationParamList,
  RampScreensStackParamList,
  RampTokenListRootParamList,
} from '../../components/UI/Ramp/types/navigation';
import type { DepositNavigationParams } from '../../components/UI/Ramp/types/depositNavigationParams';

// Transactions params
import type {
  TransactionsViewParams,
  TransactionDetailsParams,
} from '../../components/Views/TransactionsView/TransactionsView.types';
import type { ActivityTypeFilterSheetParams } from '../../components/Views/ActivityScreen/components/ActivityTypeFilterSheet';
import type { PerpsActivityFilterSheetParams } from '../../components/Views/ActivityScreen/components/PerpsActivityFilterSheet';
import type { ActivityNetworkFilterSheetParams } from '../../components/Views/ActivityScreen/components/ActivityNetworkFilterSheet';

// Asset params
import type {
  AssetLoaderParams,
  AssetViewParams,
} from '../../components/Views/Asset/Asset.types';
import type { NftDetailsParams } from '../../components/Views/NftDetails/NftDetails.types';

// Stake params
import type {
  StakeParams,
  UnstakeParams,
  ClaimParams,
} from '../../components/UI/Stake/Views/StakeInputView/StakeInputView.types';
import type { TokenI } from '../../components/UI/Tokens/types';

// Send flow params
import type {
  SendFlowParams,
  SendAmountParams,
  SendConfirmParams,
} from '../../components/Views/SendFlow/SendFlow.types';
import type { SendStackParamList } from '../../components/Views/confirmations/components/send/types/navigation';

// Predict params
import type { PredictAppRouteParamList } from '../../components/UI/PredictNext';

// Account status params
import type { AccountStatusParams } from '../../components/Views/AccountStatus/types';
import type { WalletCreationErrorParams } from '../../components/Views/WalletCreationError';

// Add asset params
import type { AddAssetParams } from '../../components/Views/AddAsset/AddAsset';
import type { AddTokenListResult } from '../../components/Views/AddAsset/AddTokenListResult';
import type { ImportAsset } from '../../components/Views/AddAsset/utils/utils';

// Contact form params
import type { ContactFormParams } from '../../components/Views/Settings/Contacts/ContactForm.types';
import type { NetworkDetailsViewParams } from '../../components/Views/NetworksManagement/NetworkDetailsView/NetworkDetailsView.types';
import type { NotificationSettingsSectionProps } from '../../components/Views/Settings/NotificationsSettings/NotificationSettingsSection';

// SDK params
import type {
  SDKLoadingParams,
  SDKFeedbackParams,
  SDKDisconnectParams,
  SDKSessionsManagerParams,
  SDKManageConnectionsParams,
  ReturnToDappNotificationParams,
} from '../../components/Views/SDK/SDK.types';
import type { SDKConnectV2OtpModalParams } from '../../components/Views/SDK/SDKConnectV2OtpModal';
import type { TradeWalletActionsParams } from '../../components/Views/TradeWalletActions/TradeWalletActions';

// Notification params
import type { NotificationDetailsParams } from '../../components/Views/Notifications/Notifications.types';

// Network params
import type {
  NetworkSelectorParams,
  AddNetworkParams,
  EditNetworkParams,
} from '../../components/Views/NetworkSelector/NetworkSelector.types';

// Account backup params
import type {
  AccountBackupParams,
  ManualBackupStep3Params,
} from '../../components/Views/AccountBackup/AccountBackup.types';

// Reveal credential params
import type {
  RevealPrivateCredentialParams,
  RevealSRPCredentialParams,
  SRPRevealQuizParams,
} from '../../components/Views/RevealPrivateCredential/RevealPrivateCredential.types';

// Card params
// Account actions params
import type {
  AccountActionsParams,
  AccountPermissionsParams,
  RevokeAllAccountPermissionsParams,
  ConnectionDetailsParams,
  AddAccountParams,
  AmbiguousAddressParams,
} from '../../components/Views/AccountActions/AccountActions.types';
import type {
  OnboardingOAuthRehydrateParams,
  RehydrateParams,
} from '../../components/Views/OAuthRehydration/OAuthRehydration.types';

// Multichain accounts params
import type {
  MultichainAccountDetailActionsParams,
  MultichainTransactionDetailsParams,
  MultichainAccountActionsParams,
  EditAccountNameParams,
  EditWalletNameParams,
  ShareAddressParams,
  ShareAddressQRParams,
  DeleteAccountParams,
  RemoveAccountParams,
  SmartAccountParams,
  MultichainAccountDetailsParams,
  MultichainAccountGroupDetailsParams,
  MultichainWalletDetailsParams,
  MultichainAddressListParams,
  PrivateKeyListParams,
} from '../../components/Views/MultichainAccounts/MultichainAccounts.types';

// Earn params
import type {
  StakeConfirmationParams,
  UnstakeConfirmationParams,
  LearnMoreModalParams,
  MaxInputModalParams,
  GasImpactModalParams,
} from '../../components/UI/Earn/Earn.types';
import type {
  EarnModalsNavigationParamList,
  EarnScreensStackParamList,
} from '../../components/UI/Earn/types/navigation';
import type {
  EarnTokenListParams,
  StakeModalsNavigationParamList,
  StakeScreensStackParamList,
} from '../../components/UI/Stake/types/navigation';

// Modal params
import type {
  ModalConfirmationParams,
  ModalMandatoryParams,
  OptionsSheetParams,
  SelectSRPParams,
  SeedphraseModalParams,
  ShowNftDisplayMediaParams,
  OriginSpamModalParams,
  RegionSelectorParams,
  FoxLoaderParams,
  SnapSettingsParams,
} from '../../components/Views/Modals/Modals.types';

// Rewards params
import { BenefitFullViewRouteParams } from '../../components/UI/Rewards/Views/BenefitFullView.types.ts';
import type {
  RewardsNavigationParamList,
  RewardsStackParamList,
} from '../../components/UI/Rewards/types/navigation';

import type { WhatsHappeningSourceValue } from '../../components/UI/WhatsHappening/constants';

/**
 * Generic type for nested navigation params.
 * Used when navigating to a screen within a nested navigator.
 */
export interface NestedNavigationParams {
  screen?: string;
  params?: object;
  [key: string]: unknown;
}

/** Add bookmark screen params. */
interface AddBookmarkParams {
  title: string;
  url: string;
  onAddBookmark: (params: { name: string; url: string }) => Promise<void>;
}

interface OnboardingSuccessFlowParamList {
  OnboardingSuccess: undefined;
  DefaultSettings: undefined;
  GeneralSettings: undefined;
  AssetsSettings: undefined;
  SecuritySettings: undefined;
}

/** Import SRP screen params from onboarding entry points. */
interface ImportFromSecretRecoveryPhraseParams {
  previous_screen?: string;
  initialStep?: number;
  qrSyncImport?: boolean;
}

/** Confirm-add-asset screen params (includes callback for token list refresh). */
interface ConfirmAddAssetParams {
  selectedAsset: ImportAsset[];
  addTokenList: () => Promise<AddTokenListResult | void>;
}

type TraderPositionViewParams =
  | {
      traderId: string;
      tokenSymbol: string;
      /** Fast path: passed from TraderProfileView row-tap. No fetch fires. */
      position: Position;
      positionId?: string;
      /** Optional — fetched via useTraderProfile when absent. */
      traderName?: string;
      /** Optional — fetched via useTraderProfile when absent. */
      traderImageUrl?: string;
      /** Wallet address; forwarded for QuickBuy analytics. */
      traderAddress?: string;
      /** Analytics entry-point that opened the position view. Narrowed at the
       * receiver into the QuickBuy / FollowTradingToken source enums. */
      source?: string;
      /** Upstream journey attribution for Quick Buy when opened from the trade screen. */
      originalEntryPoint?: string;
      /** Whether the tapped position came from the closed list. Authoritative
       * closed/open signal (more reliable than re-deriving from fields). */
      isClosed?: boolean;
      /** Notification subtype forwarded from the social-trader-position
       * deeplink (e.g. `follow_newtrade_perp_long`). Attached to the
       * destination screen's analytics event for click attribution. */
      notificationSubtype?: string;
      /** Whether this position was opened from the Social V1 surface. */
      isSocialV1?: boolean;
    }
  | {
      /** Deep-link path: triggers useTraderPosition to fetch by UUID. */
      positionId: string;
      traderId: string;
      tokenSymbol?: never;
      traderName?: never;
      traderImageUrl?: never;
      position?: never;
      /** Wallet address; forwarded for QuickBuy analytics. */
      traderAddress?: string;
      /** Analytics entry-point that opened the position view. Narrowed at the
       * receiver into the QuickBuy / FollowTradingToken source enums. */
      source?: string;
      /** Upstream journey attribution for Quick Buy when opened from the trade screen. */
      originalEntryPoint?: string;
      /** Deep links have no list context; resolved heuristically downstream. */
      isClosed?: never;
      /** Notification subtype forwarded from the social-trader-position
       * deeplink (e.g. `follow_newtrade_perp_long`). Attached to the
       * destination screen's analytics event for click attribution. */
      notificationSubtype?: string;
      /** Whether this position was opened from the Social V1 surface. */
      isSocialV1?: boolean;
    };

/**
 * Screens registered inside App's `RootModalFlow` stack.
 * Param shapes match the flat RootStack leaf entries for those routes.
 */
// ParamListBase requires `type`; `interface` cannot satisfy it.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type RootModalFlowParamList = {
  WalletActions: undefined;
  TradeWalletActions: TradeWalletActionsParams | undefined;
  FundActionMenu: FundActionMenuParams | undefined;
  MoreTokenActionsMenu: MoreTokenActionsMenuParams;
  MAPicker: MAPickerSheetParams | undefined;
  SecurityBadgeBottomSheet: SecurityBadgeBottomSheetParams;
  DeleteWalletModal: DeleteWalletModalParams | undefined;
  ModalConfirmation: ModalConfirmationParams | undefined;
  ModalMandatory: ModalMandatoryParams | undefined;
  SeedphraseModal: SeedphraseModalParams | undefined;
  SkipAccountSecurityModal: undefined;
  SuccessErrorSheet: SuccessErrorSheetParams | undefined;
  EligibilityFailedModal: undefined;
  UnsupportedRegionModal: undefined;
  RampsServiceDisruptionModal: undefined;
  AccountSelector: AccountSelectorParams | undefined;
  AddWallet: undefined;
  AddressSelector: AddressSelectorParams | undefined;
  SDKLoading: SDKLoadingParams | undefined;
  SDKFeedback: SDKFeedbackParams | undefined;
  SDKConnectV2Otp: SDKConnectV2OtpModalParams;
  SDKManageConnections: SDKManageConnectionsParams | undefined;
  ExperienceEnhancer: undefined;
  FeatureNotificationsGate: FeatureNotificationsGateSheetParams;
  DataCollection: undefined;
  SDKDisconnect: SDKDisconnectParams | undefined;
  AccountConnect: AccountConnectParams | undefined;
  AccountPermissions: AccountPermissionsParams | undefined;
  RevokeAllAccountPermissions: RevokeAllAccountPermissionsParams | undefined;
  ConnectionDetails: ConnectionDetailsParams | undefined;
  PermittedNetworksInfoSheet: undefined;
  NetworkSelector: NetworkSelectorParams | undefined;
  TokenSort: undefined;
  ActivityTypeFilter: ActivityTypeFilterSheetParams;
  ActivityPerpsFilter: PerpsActivityFilterSheetParams;
  ActivityNetworkFilter: ActivityNetworkFilterSheetParams;
  NetworkManager: undefined;
  BasicFunctionality: { caller?: string } | undefined;
  BasicFunctionalityMigration: undefined;
  ConfirmTurnOnBackupAndSync:
    | ConfirmTurnOnBackupAndSyncModalNavigateParams
    | undefined;
  AmbiguousAddress: AmbiguousAddressParams | undefined;
  TurnOffRememberMeModal: undefined;
  AssetHideConfirmation: { onConfirm: () => void } | undefined;
  // Caller (NftDetails) forwards a raw `Nft`; the NftOptions component reads
  // only fields common to both, so accept either shape.
  NftOptions: { collectible: Collectible | Nft } | undefined;
  UpdateNeededModal: undefined;
  OTAUpdatesModal: undefined;
  SelectSRP: SelectSRPParams | undefined;
  AddDeviceVerificationCode: undefined;
  SRPRevealQuiz: SRPRevealQuizParams | undefined;
  AccountActions: AccountActionsParams;
  SettingsAdvancedFiatOnTestnetsFriction: undefined;
  ShowIpfs: ShowIpfsGatewaySheetParams | undefined;
  ShowNftDisplayMedia: ShowNftDisplayMediaParams | undefined;
  NFTAutoDetectionModal: undefined;
  MultiRPcMigrationModal: undefined;
  ShowTokenId: ShowTokenIdSheetParams | undefined;
  OriginSpamModal: OriginSpamModalParams | undefined;
  ChangeInSimulationModal: undefined;
  tooltipModal: TooltipModalRouteParams | undefined;
  DeepLinkModal: DeepLinkModalParams | undefined;
  MultichainAccountsIntroModal: undefined;
  MultichainAccountsLearnMoreBottomSheet: undefined;
  Pna25BottomSheet: undefined;
  ReturnToDappToast: ReturnToDappNotificationParams | undefined;
  MultichainTransactionDetails: MultichainTransactionDetailsParams | undefined;
  ImportWalletTipSheet: undefined;
  SimpleWebview: WebviewStackParamList['SimpleWebview'];
};

/**
 * Flattened param list for React Navigation compatibility.
 * Maps actual route name strings to their parameter types.
 * This provides TypeScript autocomplete and error checking for navigation.
 */
/**
 * Social V1 profile screen. Empty / omitted params open the signed-in owner.
 * `traderId` opens another user when it is not the owner.
 */
export interface SocialV1ProfileViewParams {
  traderId?: string;
  traderName?: string;
  traderAddress?: string;
  /** List/feed snapshot; live `profile.imageUrl` wins once the profile loads. */
  traderAvatarUri?: string;
  source?: string;
  traderRank?: number;
}

// Declared as a `type` (not `interface`) so it gains an *implicit* index
// signature and therefore satisfies React Navigation's `ParamListBase`
// constraint (used by `RouteProp`/`StackNavigationProp`), while `keyof`
// stays a strict union of literal route names (no real index signature).
// The repo's `consistent-type-definitions` rule prefers `interface`, but an
// interface would NOT get the implicit index signature and would break the
// `ParamListBase` constraint, so this declaration must stay a `type`.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type RootStackParamList = {
  // Top-level routes
  ReviewModal: undefined;
  WalletView: undefined;
  BrowserTabHome: HomeTabsParamList['BrowserTabHome'];
  BrowserView: BrowserParams | undefined;
  AddBookmarkView: AddBookmarkParams;
  SettingsView: NavigatorScreenParams<SettingsStackParamList> | undefined;
  AccountHubView: undefined;
  ManageAccountsView: ManageAccountsParams | undefined;
  DeprecatedNetworkDetails: undefined;

  // Ramp routes
  Ramp: undefined;
  RampBuy: RampBuySellParams | undefined;
  RampSell: RampBuySellParams | undefined;
  RampTokenSelection:
    | NavigatorScreenParams<RampTokenListRootParamList>
    | undefined;
  RampHeadlessEntry:
    | NavigatorScreenParams<RampTokenListRootParamList>
    | undefined;
  GetStarted: undefined;
  /**
   * BuildQuote route is shared between:
   * - Ramp Aggregator: uses RampAggregatorBuildQuoteParams (showBack, assetId, amount, currency)
   * - Unified buy (Ramp): uses SimpleRampBuildQuoteParams
   */
  BuildQuote:
    | RampAggregatorBuildQuoteParams
    | SimpleRampBuildQuoteParams
    | undefined;
  BuildQuoteHasStarted: undefined;
  Quotes: undefined;
  Checkout: undefined;
  OrderDetails: RampOrderDetailsParams | undefined;
  /** Aggregator sell flow — send crypto for an off-ramp order. */
  SendTransaction: { orderId?: string } | undefined;
  RampSettings: undefined;
  RampActivationKeyForm: undefined;
  RampHeadlessPlayground: undefined;
  RampAmountInput: RampNavigationParamList['RampAmountInput'];

  RampModals: NavigatorScreenParams<RampModalsNavigationParamList> | undefined;
  RampTokenSelectorModal: RampModalsNavigationParamList['RampTokenSelectorModal'];
  RampFiatSelectorModal: RampModalsNavigationParamList['RampFiatSelectorModal'];
  RampIncompatibleAccountTokenModal: RampModalsNavigationParamList['RampIncompatibleAccountTokenModal'];
  RampRegionSelectorModal: RampModalsNavigationParamList['RampRegionSelectorModal'];
  RampPhoneCountrySelectorModal: RampModalsNavigationParamList['RampPhoneCountrySelectorModal'];
  RampUnsupportedRegionModal: RampModalsNavigationParamList['RampUnsupportedRegionModal'];
  RampUnsupportedTokenModal: RampModalsNavigationParamList['RampUnsupportedTokenModal'];
  RampPaymentMethodSelectorModal: RampModalsNavigationParamList['RampPaymentMethodSelectorModal'];
  RampSettingsModal: RampModalsNavigationParamList['RampSettingsModal'];
  RampBuildQuoteSettingsModal: RampModalsNavigationParamList['RampBuildQuoteSettingsModal'];

  // Ramp native (V2) flow screens + modals — see RampNavigationParamList.
  RampTokenSelectionRoot:
    | NavigatorScreenParams<RampScreensStackParamList>
    | undefined;
  RampsOrderDetails: RampNavigationParamList['RampsOrderDetails'];
  RampHeadlessHost: RampNavigationParamList['RampHeadlessHost'];
  RampEnterEmail: RampNavigationParamList['RampEnterEmail'];
  RampOtpCode: RampNavigationParamList['RampOtpCode'];
  RampBasicInfo: RampNavigationParamList['RampBasicInfo'];
  RampEnterAddress: RampNavigationParamList['RampEnterAddress'];
  RampVerifyIdentity: RampNavigationParamList['RampVerifyIdentity'];
  RampBankDetails: RampNavigationParamList['RampBankDetails'];
  RampBankDetailsStandalone: RampNavigationParamList['RampBankDetailsStandalone'];
  RampOrderProcessing: RampNavigationParamList['RampOrderProcessing'];
  RampKycProcessing: RampNavigationParamList['RampKycProcessing'];
  RampAdditionalVerification: RampNavigationParamList['RampAdditionalVerification'];
  RampKycWebview: RampNavigationParamList['RampKycWebview'];
  RampMicaConsent: RampNavigationParamList['RampMicaConsent'];
  RampSourceOfIncome: RampNavigationParamList['RampSourceOfIncome'];
  RampAdditionalDetailsNationality: RampNavigationParamList['RampAdditionalDetailsNationality'];
  RampPaymentSelectionModal: RampNavigationParamList['RampPaymentSelectionModal'];
  RampTokenNotAvailableModal: RampNavigationParamList['RampTokenNotAvailableModal'];
  RampProviderSelectionModal: RampNavigationParamList['RampProviderSelectionModal'];
  RampErrorDetailsModal: RampNavigationParamList['RampErrorDetailsModal'];
  RampProcessingInfoModal: RampNavigationParamList['RampProcessingInfoModal'];
  RampSsnInfoModal: RampNavigationParamList['RampSsnInfoModal'];
  RampStateSelectorModal: RampNavigationParamList['RampStateSelectorModal'];
  RampUnsupportedStateModal: RampNavigationParamList['RampUnsupportedStateModal'];
  RampOptionSelectorModal: RampNavigationParamList['RampOptionSelectorModal'];
  RampsServiceDisruptionModal: undefined;

  // Virtual Bank Account (Brazil neobank MVP) flow — Iron KYC, not Transak.
  RampVbaOnboarding:
    | (NavigatorScreenParams<VbaOnboardingParamList> & VbaOnboardingRootParams)
    | VbaOnboardingRootParams
    | undefined;
  RampVbaDetails: undefined;

  // Deposit routes
  Deposit: DepositNavigationParams | undefined;
  DepositRoot: DepositNavigationParams | undefined;
  EnterEmail: undefined;
  OtpCode: undefined;
  VerifyIdentity: undefined;
  BasicInfo: undefined;
  EnterAddress: Record<string, unknown> | undefined;
  KycProcessing: undefined;
  OrderProcessing: undefined;
  DepositOrderDetails: undefined;
  BankDetails: undefined;
  AdditionalVerification: undefined;
  DepositModals: undefined;
  DepositTokenSelectorModal: undefined;
  DepositRegionSelectorModal: undefined;
  DepositPaymentMethodSelectorModal: undefined;
  DepositUnsupportedRegionModal: undefined;
  DepositUnsupportedStateModal: undefined;
  DepositStateSelectorModal: undefined;
  DepositWebviewModal: WebviewModalParams | undefined;
  DepositKycWebviewModal: KycWebviewModalParams | undefined;
  IncompatibleAccountTokenModal: undefined;
  SsnInfoModal: undefined;
  DepositConfigurationModal: undefined;
  DepositErrorDetailsModal: undefined;

  // Hardware wallet routes
  ConnectHardwareWalletFlow: undefined;
  SelectHardwareWallet: undefined;
  ConnectQRHardwareFlow: { hideMarketingContent?: boolean } | undefined;
  ConnectLedgerFlow: undefined;
  LedgerConnect: undefined;
  LedgerMessageSignModal: LedgerMessageSignModalParams | undefined;
  LedgerTransactionModal: LedgerTransactionModalParams | undefined;
  QRSigningTransactionModal: undefined;
  QRTabSwitcher: QRTabSwitcherParams | undefined;

  // Misc top-level routes
  OptionsSheet: OptionsSheetParams | undefined;
  QRScanner: QRScannerParams;
  /**
   * Flat params (`redirectToOrders`, etc.) or nested navigator params when
   * opened as the activity / orders stack (e.g. Ramp → OrderDetails).
   */
  TransactionsView: TransactionsViewParams | NestedNavigationParams | undefined;
  TransactionDetails: TransactionDetailsParams | undefined;
  ActivityDetails: ActivityDetailsParams;
  RewardsView: NavigatorScreenParams<RewardsHomeParamList> | undefined;
  RewardsFlow: NavigatorScreenParams<RewardsStackParamList> | undefined;
  RewardsSettingsView: undefined;
  RewardsDashboard: undefined;
  TrendingView: ExploreFeedRouteParams | undefined;
  WhatsHappeningDetailView:
    | { initialIndex?: number; source: WhatsHappeningSourceValue }
    | undefined;
  SitesFullView: { mode?: 'favorites' } | undefined;
  MarketInsightsView: MarketInsightsRouteParams;
  ExploreSearch: ExploreSearchRouteParams | undefined;
  BenefitFullView: BenefitFullViewRouteParams;
  BenefitsFullView: undefined;

  // Rewards stack screens (registered in RewardsNavigator, navigated flat at runtime)
  RewardsVipSplashView: RewardsNavigationParamList['RewardsVipSplashView'];
  RewardsVipView: RewardsNavigationParamList['RewardsVipView'];
  RewardsVipTiersView: RewardsNavigationParamList['RewardsVipTiersView'];
  RewardsVipRefereeSplashView: RewardsNavigationParamList['RewardsVipRefereeSplashView'];
  RewardsVipRefereeView: RewardsNavigationParamList['RewardsVipRefereeView'];
  RewardsCampaignsView: RewardsNavigationParamList['RewardsCampaignsView'];
  RewardsCampaignTourStep: RewardsNavigationParamList['RewardsCampaignTourStep'];
  RewardsCampaignDetails: RewardsNavigationParamList['RewardsCampaignDetails'];
  RewardsOndoCampaignWinning: RewardsNavigationParamList['RewardsOndoCampaignWinning'];
  RewardsSeasonOneCampaignDetails: RewardsNavigationParamList['RewardsSeasonOneCampaignDetails'];
  RewardsCampaignMechanics: RewardsNavigationParamList['RewardsCampaignMechanics'];
  RewardsOndoCampaignLeaderboard: RewardsNavigationParamList['RewardsOndoCampaignLeaderboard'];
  RewardsOndoRwaAssetSelector: RewardsNavigationParamList['RewardsOndoRwaAssetSelector'];
  RewardsOndoCampaignPortfolioView: RewardsNavigationParamList['RewardsOndoCampaignPortfolioView'];
  RewardsOndoCampaignStats: RewardsNavigationParamList['RewardsOndoCampaignStats'];
  RewardsPerpsTradingCampaignDetails: RewardsNavigationParamList['RewardsPerpsTradingCampaignDetails'];
  RewardsPerpsTradingCampaignLeaderboard: RewardsNavigationParamList['RewardsPerpsTradingCampaignLeaderboard'];
  RewardsPerpsTradingCampaignStats: RewardsNavigationParamList['RewardsPerpsTradingCampaignStats'];
  RewardsPerpsTradingCampaignWinning: RewardsNavigationParamList['RewardsPerpsTradingCampaignWinning'];
  RewardsPredictThePitchCampaignDetails: RewardsNavigationParamList['RewardsPredictThePitchCampaignDetails'];
  RewardsPredictThePitchCampaignLeaderboard: RewardsNavigationParamList['RewardsPredictThePitchCampaignLeaderboard'];
  RewardsPredictThePitchCampaignPortfolioView: RewardsNavigationParamList['RewardsPredictThePitchCampaignPortfolioView'];
  RewardsPredictThePitchCampaignWinning: RewardsNavigationParamList['RewardsPredictThePitchCampaignWinning'];
  RewardsPredictThePitchCampaignStats: RewardsNavigationParamList['RewardsPredictThePitchCampaignStats'];
  RewardsSelectSheet: RewardsNavigationParamList['RewardsSelectSheet'];

  // Modal routes
  DeleteWalletModal: DeleteWalletModalParams | undefined;
  RootModalFlow: NavigatorScreenParams<RootModalFlowParamList> | undefined;
  ModalConfirmation: ModalConfirmationParams | undefined;
  ModalMandatory: ModalMandatoryParams | undefined;
  TurnOffRememberMeModal: undefined;
  UpdateNeededModal: undefined;
  SRPRevealQuiz: SRPRevealQuizParams | undefined;
  WalletActions: undefined;
  TradeWalletActions: TradeWalletActionsParams | undefined;
  FundActionMenu: FundActionMenuParams | undefined;
  NFTAutoDetectionModal: undefined;
  MultiRPcMigrationModal: undefined;
  MaxBrowserTabsModal: undefined;
  DeepLinkModal: DeepLinkModalParams | undefined;
  MultichainAccountDetailActions:
    | MultichainAccountDetailActionsParams
    | undefined;
  MultichainAccountsIntroModal: undefined;
  MultichainAccountsLearnMoreBottomSheet: undefined;
  Pna25BottomSheet: undefined;
  RewardsInfoSheetModal:
    | RewardsNavigationParamList['RewardsInfoSheetModal']
    | undefined;
  RewardsMoneyClaimsPausedModal:
    | RewardsNavigationParamList['RewardsMoneyClaimsPausedModal']
    | undefined;
  RewardsClaimBottomSheetModal:
    | RewardsNavigationParamList['RewardsClaimBottomSheetModal']
    | undefined;
  RewardOptInAccountGroupModal:
    | RewardsNavigationParamList['RewardOptInAccountGroupModal']
    | undefined;
  RewardsReferralBottomSheetModal: undefined;
  OTAUpdatesModal: undefined;
  EndOfSeasonClaimBottomSheet:
    | RewardsNavigationParamList['EndOfSeasonClaimBottomSheet']
    | undefined;
  RewardsMoneyInviteSheet:
    | RewardsNavigationParamList['RewardsMoneyInviteSheet']
    | undefined;
  RewardsTaxQuestionSheet: RewardsNavigationParamList['RewardsTaxQuestionSheet'];
  RewardsTaxOpenFormSheet: RewardsNavigationParamList['RewardsTaxOpenFormSheet'];
  RewardsTaxContactSheet: RewardsNavigationParamList['RewardsTaxContactSheet'];
  RewardsTaxFormView: RewardsNavigationParamList['RewardsTaxFormView'];
  /**
   * Post-accept confirmation. Registered on the root stack so it can fade
   * over the Money dashboard after the invite sheet dismisses.
   */
  RewardsMoneyReferralAcceptedSplashView: undefined;

  // Onboarding routes
  OnboardingRootNav: undefined;
  OnboardingSuccessFlow:
    | NavigatorScreenParams<OnboardingSuccessFlowParamList>
    | undefined;
  OnboardingSuccess: undefined;
  DefaultSettings: undefined;
  GeneralSettings: undefined;
  AssetsSettings: undefined;
  SecuritySettings: undefined;
  HomeNav: NavigatorScreenParams<MainStackParamList> | undefined;
  Home: NavigatorScreenParams<HomeTabsParamList> | undefined;
  Onboarding: undefined;
  Login:
    | {
        locked?: boolean;
        /**
         * Resume authentication failed. Login covers the screen the user left.
         * Unlock dismisses it instead of navigating Home.
         */
        resumeOverlay?: boolean;
      }
    | undefined;
  OnboardingNav: undefined;
  ManualBackupStep1: ManualBackupStep1Params | undefined;
  ManualBackupStep2: ManualBackupStep2Params | undefined;
  ManualBackupStep3: ManualBackupStep3Params;
  ImportFromSecretRecoveryPhrase:
    | ImportFromSecretRecoveryPhraseParams
    | undefined;
  ChoosePassword: ChoosePasswordRouteParams | undefined;
  OptinMetrics: OptinMetricsRouteParams | undefined;
  OnboardingNotificationPermission: OnboardingNotificationPermissionRouteParams;
  OnboardingInterestQuestionnaire: OnboardingInterestQuestionnaireRouteParams;
  OnboardingCryptoExperienceQuestionnaire: OnboardingCryptoExperienceQuestionnaireRouteParams;
  AccountAlreadyExists: AccountStatusParams | undefined;
  AccountNotFound: AccountStatusParams | undefined;
  /** OAuth unlock screen nested in OnboardingNav (see Routes.ONBOARDING.ONBOARDING_OAUTH_REHYDRATE). */
  OnboardingOAuthRehydrate: OnboardingOAuthRehydrateParams | undefined;
  Rehydrate: RehydrateParams | undefined;
  WalletCreationError: WalletCreationErrorParams | undefined;
  AddDeviceToWallet: undefined;
  AddDeviceVerificationCode: undefined;
  ImportPrivateKeyView:
    | NavigatorScreenParams<ImportPrivateKeyStackParamList>
    | undefined;

  // Send flow routes
  SendTo: SendFlowParams | undefined;
  Amount: SendAmountParams | SendStackParamList['Amount'];
  Confirm: SendConfirmParams | undefined;

  // Account backup routes
  AccountBackupStep1B: AccountBackupParams | undefined;

  // Settings routes
  Settings: undefined;
  ContactsSettings: undefined;
  CompanySettings: undefined;
  AdvancedSettings: SettingsStackParamList['AdvancedSettings'];
  ResetPassword: undefined;
  ContactForm: ContactFormParams | undefined;
  DeveloperOptions: undefined;
  ExperimentalSettings: undefined;
  AesCryptoTestForm: undefined;
  WalletRecovery: undefined;
  EnterPasswordSimple:
    | {
        onPasswordSet: (password: string) => void | Promise<void>;
        onCancel?: () => void;
      }
    | undefined;
  NotificationsSettings: { section?: string } | undefined;
  NotificationSettingsSection: NotificationSettingsSectionProps['route']['params'];
  RevealPrivateCredentialView: RevealPrivateCredentialParams | undefined;
  SDKSessionsManager: SDKSessionsManagerParams | undefined;
  NetworksManagement: undefined;
  NetworkDetails: NetworkDetailsViewParams | undefined;
  BackupAndSyncSettings: undefined;
  SettingsRegionSelector: RegionSelectorParams | undefined;
  ProfileDrawer: undefined;
  ManageProfile: ManageProfileParams | undefined;
  ManageProfileField: ManageProfileFieldParams;
  ManageProfileXAccount: undefined;
  LinkedSocialAccount: undefined;

  // Sheet routes
  AccountSelector: AccountSelectorParams | undefined;
  AddressSelector: AddressSelectorParams | undefined;
  AddAccount: AddAccountParams | undefined;
  AddWallet: undefined;
  AmbiguousAddress: AmbiguousAddressParams | undefined;
  BasicFunctionality: { caller?: string } | undefined;
  BasicFunctionalityMigration: undefined;
  ConfirmTurnOnBackupAndSync:
    | ConfirmTurnOnBackupAndSyncModalNavigateParams
    | undefined;
  SDKLoading: SDKLoadingParams | undefined;
  SDKFeedback: SDKFeedbackParams | undefined;
  SDKConnectV2Otp: SDKConnectV2OtpModalParams;
  DataCollection: undefined;
  ExperienceEnhancer: undefined;
  SDKManageConnections: SDKManageConnectionsParams | undefined;
  SDKDisconnect: SDKDisconnectParams | undefined;
  AccountConnect: AccountConnectParams | undefined;
  AccountPermissions: AccountPermissionsParams | undefined;
  RevokeAllAccountPermissions: RevokeAllAccountPermissionsParams | undefined;
  ConnectionDetails: ConnectionDetailsParams | undefined;
  PermittedNetworksInfoSheet: undefined;
  NetworkSelector: NetworkSelectorParams | undefined;
  AccountActions: AccountActionsParams;
  AccountsMenuView: undefined;
  SettingsAdvancedFiatOnTestnetsFriction: undefined;
  ShowIpfs: ShowIpfsGatewaySheetParams | undefined;
  ShowNftDisplayMedia: ShowNftDisplayMediaParams | undefined;
  ShowTokenId: ShowTokenIdSheetParams | undefined;
  OriginSpamModal: OriginSpamModalParams | undefined;
  tooltipModal: TooltipModalRouteParams | undefined;
  TokenSort: undefined;
  ActivityTypeFilter: ActivityTypeFilterSheetParams;
  ActivityPerpsFilter: PerpsActivityFilterSheetParams;
  ActivityNetworkFilter: ActivityNetworkFilterSheetParams;
  NetworkManager: undefined;
  ChangeInSimulationModal: undefined;
  SelectSRP: SelectSRPParams | undefined;
  ImportWalletTipSheet: undefined;
  MAPicker: MAPickerSheetParams | undefined;
  SeedphraseModal: SeedphraseModalParams | undefined;
  SkipAccountSecurityModal: undefined;
  SuccessErrorSheet: SuccessErrorSheetParams | undefined;
  EligibilityFailedModal: undefined;
  UnsupportedRegionModal: undefined;
  MultichainTransactionDetails: MultichainTransactionDetailsParams | undefined;

  // Multichain account details sheet routes
  MultichainAccountActions: MultichainAccountActionsParams | undefined;
  EditMultichainAccountName: EditAccountNameParams | undefined;
  LegacyEditMultichainAccountName: EditAccountNameParams | undefined;
  EditWalletName: EditWalletNameParams | undefined;
  ShareAddress: ShareAddressParams | undefined;
  ShareAddressQR: ShareAddressQRParams | undefined;
  DeleteAccount: DeleteAccountParams | undefined;
  RemoveAccount: RemoveAccountParams | undefined;
  RevealPrivateCredential: RevealPrivateCredentialParams | undefined;
  RevealSRPCredential: RevealSRPCredentialParams | undefined;
  SRPRevealQuizInMultichainAccountDetails: SRPRevealQuizParams | undefined;
  SmartAccount: SmartAccountParams | undefined;

  // Browser routes
  AssetLoader: AssetLoaderParams | undefined;
  AssetView: AssetViewParams | undefined;

  // Webview routes
  Webview: NavigatorScreenParams<WebviewStackParamList> | undefined;
  SimpleWebview: WebviewStackParamList['SimpleWebview'];

  // Wallet routes
  WalletTabHome: HomeTabsParamList['WalletTabHome'];
  WalletTabStackFlow:
    | NavigatorScreenParams<WalletTabStackParamList>
    | undefined;
  WalletConnectSessionsView: undefined;
  DeFiFullView: NavigationAnalyticsRouteParams | undefined;
  NftFullView: undefined;
  TokensFullView: NavigationAnalyticsRouteParams | undefined;
  CashTokensFullView: undefined;
  WatchlistFullView: undefined;

  // Money routes — `MoneyScreens`/`MoneyModals`/`MoneyConfirmations` are nested
  // navigators; their screens are enumerated in `MoneyNavigationParamList`.
  MoneyScreens: NavigatorScreenParams<MoneyScreensStackParamList> | undefined;
  MoneyModals:
    | NavigatorScreenParams<MoneyModalsNavigationParamList>
    | undefined;
  MoneyConfirmations:
    | NavigatorScreenParams<MoneyConfirmationsNavigationParamList>
    | undefined;
  MoneyHome: MoneyNavigationParamList['MoneyHome'];
  MoneyActivity: MoneyNavigationParamList['MoneyActivity'];
  MoneyHowItWorks: MoneyNavigationParamList['MoneyHowItWorks'];
  MoneySplash: MoneyNavigationParamList['MoneySplash'];
  MoneyFirstTimeDeposit: MoneyNavigationParamList['MoneyFirstTimeDeposit'];
  MoneyEarnings: MoneyNavigationParamList['MoneyEarnings'];
  MoneyMfaIntro: MoneyNavigationParamList['MoneyMfaIntro'];
  MoneyPotentialEarnings: MoneyNavigationParamList['MoneyPotentialEarnings'];
  MoneyTransactionDetails: MoneyNavigationParamList['MoneyTransactionDetails'];
  MoneyCardTransactionDetails: MoneyNavigationParamList['MoneyCardTransactionDetails'];
  MoneyDepositDeeplink: MoneyNavigationParamList['MoneyDepositDeeplink'];
  MoneyAccountStatus: MoneyNavigationParamList['MoneyAccountStatus'];
  MoneyAddMoneySheet: MoneyNavigationParamList['MoneyAddMoneySheet'];
  MoneyMoreSheet: MoneyNavigationParamList['MoneyMoreSheet'];
  MoneyTransferSheet: MoneyNavigationParamList['MoneyTransferSheet'];
  MoneyMusdRescueSend: MoneyNavigationParamList['MoneyMusdRescueSend'];
  MoneyMusdRescueRecipient: MoneyNavigationParamList['MoneyMusdRescueRecipient'];
  MoneyApyInfoSheet: MoneyNavigationParamList['MoneyApyInfoSheet'];
  MoneyEstimatedBalanceSheet: MoneyNavigationParamList['MoneyEstimatedBalanceSheet'];
  MoneyEarningsInfoSheet: MoneyNavigationParamList['MoneyEarningsInfoSheet'];
  MoneyBalanceInfoSheet: MoneyNavigationParamList['MoneyBalanceInfoSheet'];
  MoneyLinkCardSheet: MoneyNavigationParamList['MoneyLinkCardSheet'];
  MoneyEarnCryptoInfoSheet: MoneyNavigationParamList['MoneyEarnCryptoInfoSheet'];
  MoneyGeoBlockSheet: MoneyNavigationParamList['MoneyGeoBlockSheet'];
  MoneyDeeplinkModal: MoneyDeeplinkModalParams | undefined;
  TrendingTokensFullView: TrendingTokensFullViewParams | undefined;
  RWATokensFullView: undefined;

  // Vault recovery routes
  RestoreWallet: undefined;
  WalletRestored: undefined;
  WalletResetNeeded: undefined;

  // Network routes
  AddNetwork: AddNetworkParams | undefined;
  EditNetwork: EditNetworkParams | undefined;

  // Bridge routes
  Bridge: NavigatorScreenParams<BridgeScreensStackParamList> | undefined;
  BridgeView: BridgeScreensStackParamList['BridgeView'];
  BridgeTokenSelector: BridgeScreensStackParamList['BridgeTokenSelector'];
  BatchSellTokenSelect: BridgeScreensStackParamList['BatchSellTokenSelect'];
  BatchSellReview: BridgeScreensStackParamList['BatchSellReview'];
  QuoteSelectorView: BridgeScreensStackParamList['QuoteSelectorView'];
  RecurringOrderDetails: BridgeScreensStackParamList['RecurringOrderDetails'];
  RecurringSwapDetails: BridgeScreensStackParamList['RecurringSwapDetails'];
  SwapsLimitOrderActivity: BridgeScreensStackParamList['SwapsLimitOrderActivity'];
  HwQrScanner: BridgeScreensStackParamList['HwQrScanner'];
  HardwareWalletsSwaps: BridgeScreensStackParamList['HardwareWalletsSwaps'];
  BridgeModals:
    | NavigatorScreenParams<BridgeModalsNavigationParamList>
    | undefined;
  MarketClosedModal: BridgeModalsNavigationParamList['MarketClosedModal'];
  NetworkListModal: BridgeModalsNavigationParamList['NetworkListModal'];
  PriceImpactModal: BridgeModalsNavigationParamList['PriceImpactModal'];
  MissingPriceModal: BridgeModalsNavigationParamList['MissingPriceModal'];
  TokenWarningModal: BridgeModalsNavigationParamList['TokenWarningModal'];
  HighRateAlertModal: BridgeModalsNavigationParamList['HighRateAlertModal'];
  PostTradeModal: BridgeModalsNavigationParamList['PostTradeModal'];
  BatchSellPriceImpactInfoModal: BridgeModalsNavigationParamList['BatchSellPriceImpactInfoModal'];
  SwapDefaultSlippageModal: BridgeModalsNavigationParamList['SwapDefaultSlippageModal'];
  SwapCustomSlippageModal: BridgeModalsNavigationParamList['SwapCustomSlippageModal'];
  BatchSellDefaultSlippageModal: BridgeModalsNavigationParamList['BatchSellDefaultSlippageModal'];
  BatchSellCustomSlippageModal: BridgeModalsNavigationParamList['BatchSellCustomSlippageModal'];
  TransactionDetailsBlockExplorer: BridgeModalsNavigationParamList['TransactionDetailsBlockExplorer'];
  BlockaidModal: BridgeModalsNavigationParamList['BlockaidModal'];
  RecipientSelectorModal: BridgeModalsNavigationParamList['RecipientSelectorModal'];
  BatchSellDestinationTokenSelectorModal: BridgeModalsNavigationParamList['BatchSellDestinationTokenSelectorModal'];
  BatchSellQuoteDetailsModal: BridgeModalsNavigationParamList['BatchSellQuoteDetailsModal'];
  BatchSellFinalReviewModal: BridgeModalsNavigationParamList['BatchSellFinalReviewModal'];
  BatchSellNetworkFeeInfoModal: BridgeModalsNavigationParamList['BatchSellNetworkFeeInfoModal'];
  BatchSellMinimumReceivedInfoModal: BridgeModalsNavigationParamList['BatchSellMinimumReceivedInfoModal'];
  SwapsLimitOrderExpirationModal: BridgeModalsNavigationParamList['SwapsLimitOrderExpirationModal'];
  RecurringDefaultPriceToleranceModal: BridgeModalsNavigationParamList['RecurringDefaultPriceToleranceModal'];
  RecurringCustomPriceToleranceModal: BridgeModalsNavigationParamList['RecurringCustomPriceToleranceModal'];
  RecurringConfirmOrderModal: BridgeModalsNavigationParamList['RecurringConfirmOrderModal'];
  BridgeTransactionDetails:
    | BridgeTransactionDetailsParams
    | BridgeModalsNavigationParamList['TransactionDetailsBlockExplorer'];

  // Perps routes - use PerpsNavigationParamList for type-safe perps navigation.
  // The `Perps` root is a nested stack navigator, so it also accepts the
  // `{ screen, params }` form for cross-stack navigation (e.g. from the social
  // leaderboard into PerpsMarketDetails).
  Perps: NavigatorScreenParams<PerpsStackParamList> | undefined;
  PerpsTradingView: PerpsNavigationParamList['PerpsTradingView'];
  PerpsOrderRedirect: PerpsNavigationParamList['PerpsOrderRedirect'];
  PerpsBalanceOrder: PerpsNavigationParamList['PerpsBalanceOrder'];
  PerpsWithdraw: PerpsNavigationParamList['PerpsWithdraw'];
  PerpsPositions: PerpsNavigationParamList['PerpsPositions'];
  PerpsMarketListView: PerpsNavigationParamList['PerpsMarketListView'];
  PerpsMarketDetails: PerpsNavigationParamList['PerpsMarketDetails'];
  PerpsTrendingView: PerpsNavigationParamList['PerpsMarketListView'];
  PerpsTutorial: PerpsNavigationParamList['PerpsTutorial'] | undefined;
  PerpsClosePosition: PerpsNavigationParamList['PerpsClosePosition'];
  PerpsHIP3Debug: undefined;
  PerpsTPSL: PerpsNavigationParamList['PerpsTPSL'];
  PerpsAdjustMargin: PerpsNavigationParamList['PerpsAdjustMargin'];
  PerpsSelectModifyAction: PerpsNavigationParamList['PerpsSelectModifyAction'];
  PerpsSelectAdjustMarginAction: PerpsNavigationParamList['PerpsSelectAdjustMarginAction'];
  PerpsSelectOrderType: PerpsNavigationParamList['PerpsSelectOrderType'];
  PerpsOrderDetailsView: PerpsNavigationParamList['PerpsOrderDetails'];
  PerpsPnlHeroCard: PerpsNavigationParamList['PerpsPnlHeroCard'];
  PerpsActivity: PerpsNavigationParamList['PerpsActivity'];
  PerpsOrderBook: PerpsNavigationParamList['PerpsOrderBook'];
  PerpsSettings: PerpsNavigationParamList['PerpsSettings'];
  PerpsModals: PerpsNavigationParamList['PerpsModals'];
  PerpsClosePositionModals: PerpsNavigationParamList['PerpsClosePositionModals'];
  PerpsQuoteExpiredModal: undefined;
  PerpsGTMModal: undefined;
  PerpsCloseAllPositions: undefined;
  PerpsCancelAllOrders: undefined;
  PerpsTooltip: undefined;
  PerpsCrossMarginWarning: undefined;
  PerpsPositionTransaction: PerpsNavigationParamList['PerpsPositionTransaction'];
  PerpsOrderTransaction: PerpsNavigationParamList['PerpsOrderTransaction'];
  PerpsFundingTransaction: PerpsNavigationParamList['PerpsFundingTransaction'];
  PerpsPriceAlerts: PerpsStackParamList['PerpsPriceAlerts'];
  PerpsCreatePriceAlert: PerpsStackParamList['PerpsCreatePriceAlert'];

  // Predict routes, owned by PredictNext — `Predict` is a nested stack navigator.
  Predict: PredictAppRouteParamList['Predict'];
  PredictMarketList: PredictAppRouteParamList['PredictMarketList'];
  PredictFeed: PredictAppRouteParamList['PredictFeed'];
  PredictMarketDetails: PredictAppRouteParamList['PredictMarketDetails'];
  PredictPositions: PredictAppRouteParamList['PredictPositions'];
  PredictActivityDetail: PredictAppRouteParamList['PredictActivityDetail'];
  PredictModals: PredictAppRouteParamList['PredictModals'];
  PredictBuyPreview: PredictAppRouteParamList['PredictBuyPreview'];
  PredictSellPreview: PredictAppRouteParamList['PredictSellPreview'];
  PredictUnavailable: PredictAppRouteParamList['PredictUnavailable'];
  PredictMarketUnavailable: PredictAppRouteParamList['PredictMarketUnavailable'];
  PredictAddFundsSheet: PredictAppRouteParamList['PredictAddFundsSheet'];

  // Social Leaderboard routes
  SocialV0View:
    | {
        /** Analytics entry-point that opened the leaderboard. Narrowed at the
         * receiver to LeaderboardScreenViewedSource. */
        source?: string;
        /** Set by onboarding when the user tapped "Allow notifications" but the
         * OS denied permission. Shows a one-shot, auto-dismissing nudge banner
         * on the leaderboard with a CTA to open device settings. */
        showNotificationsBanner?: boolean;
        /** Tab the Follow Trading surface should open on. Set by the homepage
         * Top Traders entry points from the TSA-1042 landing A/B test; absent
         * for every other entry point, which keeps the leaderboard landing. */
        landingTab?: 'leaderboard' | 'feed';
        /** Audience preselected on the Feed tab when `landingTab` is `feed`. */
        landingFeedAudience?: 'all' | 'following';
      }
    | undefined;
  /**
   * Social tab root (SOCIAL.TAB). Mounts SocialV1View or SocialV0View from
   * TSA-1122, matching `getFollowTradingHomeRoute()`. Params are the V0
   * shape plus `initialTab`; V1 reads `source` / `showNotificationsBanner` /
   * `initialTab`.
   */
  SocialLeaderboardTab: SocialLeaderboardTabParams | undefined;
  SocialV1View:
    | {
        source?: string;
        showNotificationsBanner?: boolean;
        initialTab?: SocialShellTab;
      }
    | undefined;
  SocialPostComposerView: SocialPostComposerViewParams | undefined;
  SocialPostDecisionView: SocialPostDecisionViewParams;
  SocialPostAppealView: SocialPostAppealViewParams;
  SocialProfileOnboardingView:
    | {
        /** Opens only the terms sheet for users with an existing profile. */
        termsOnly?: boolean;
        /**
         * The gated action that opened onboarding. Analytics only: it is sent
         * as `onboarding_trigger` and never changes the flow.
         */
        trigger?: SocialOnboardingTrigger;
        /**
         * Set when the contextual gate sheet (TSA-1925, Variant B) sent the
         * user here. `path` is the choice made on the sheet: onboarding opens
         * on the username step, or starts X sign-in straight away. Going back
         * from X returns to the sheet.
         */
        entry?: 'gate_sheet';
        path?: 'manual' | 'x';
        /** The trader the tapped action targets, to reopen the sheet. */
        targetUsername?: string;
      }
    | undefined;
  SocialProfileGateSheet: {
    trigger: SocialOnboardingTrigger;
    /** Handle without the `@`. Worded generically when absent. */
    targetUsername?: string;
  };
  MyProfileView: SocialV1ProfileViewParams | undefined;
  SocialV1ProfileView: SocialV1ProfileViewParams | undefined;
  FollowConnectionsView: {
    initialTab: 'followers' | 'following' | 'mutuals';
    /** When set, load that trader's lists instead of `/users/me`. */
    addressOrId?: string;
  };
  ProfilesToFollowView: undefined;
  TraderSearchView: undefined;
  ManageProfileView: undefined;
  ManageProfileTextEditorView: {
    field: 'displayName' | 'handle' | 'bio' | 'socials';
  };
  ManageProfileTradingActivityView: undefined;
  ManageProfileLinkedAccountView: undefined;
  EditProfileAvatarView: undefined;
  TraderProfileView: {
    traderId: string;
    traderName: string;
    /** Wallet address (LeaderboardEntry.addresses[0]); used as analytics key. */
    traderAddress?: string;
    /** Analytics entry-point that opened the profile. Narrowed at the
     * receiver to TraderProfileScreenViewedSource. */
    source?: string;
    /** Leaderboard rank when arriving from leaderboard / home carousel. */
    traderRank?: number;
  };
  TraderPositionView: TraderPositionViewParams;
  SocialPositionDetailsSheet: PositionDetailsSheetParams;
  TradingSignalsSetupBottomSheet: TradingSignalsSetupParams | undefined;
  SocialTraderPreviewSheet: { traderId: string; positionId?: string };
  SocialChartMarkersSheet: SocialMarkersBottomSheetParams;

  // Misc routes
  MoreTokenActionsMenu: MoreTokenActionsMenuParams;
  SecurityBadgeBottomSheet: SecurityBadgeBottomSheetParams;
  AgenticCliApprovalConfirm: AgenticCliApprovalParams;
  AgenticCliDashboardConfirmation: AgenticCliDashboardWebviewParams;
  ConfirmationRequestModal: ConfirmationParams | undefined;
  ConfirmationSwitchAccountType:
    | NavigatorScreenParams<{
        ConfirmationSwitchAccountType: { address?: string } | undefined;
      }>
    | undefined;
  ConfirmationPayWithModal: PayWithModalParams | undefined;
  ConfirmationPayWithBottomSheet:
    | { preferredPaymentToken?: SetPayTokenRequest }
    | undefined;
  ConfirmationPayWithNetworkModal: undefined;
  SmartAccountOptIn: undefined;
  MfaFlow: undefined;
  MfaSettings: undefined;
  MfaPasskeys: undefined;
  MfaMethodDetails: MfaMethodDetailsParams;
  ProSubscription: { source?: string; initialPlan?: string } | undefined;
  ProHub: { source?: string } | undefined;
  ProHubMembership: undefined;
  ProHubEarned: undefined;
  /** Money sheets over Pro Hub. Same gateway as `MoneyModals`, at the root. */
  ProHubMoneyModals:
    | NavigatorScreenParams<MoneyModalsNavigationParamList>
    | undefined;
  ProHubCancelMembership: undefined;
  ProHubMembershipValue: undefined;
  ProHubMoneyEarnings: undefined;
  ProHubCardEarnings: undefined;
  ProHubSwapsEarnings: undefined;
  ProHubPredictEarnings: undefined;
  ProHubPerpsEarnings: undefined;
  ProHubPrioritySupport: undefined;
  ProHubTransactionProtection: undefined;

  // Notification routes
  NotificationsView: undefined;
  NotificationsDetails: NotificationDetailsParams | undefined;

  // Staking routes
  StakeScreens: NavigatorScreenParams<StakeScreensStackParamList> | undefined;
  StakeModals:
    | NavigatorScreenParams<StakeModalsNavigationParamList>
    | undefined;
  Stake: StakeParams | undefined;
  StakeConfirmation: StakeConfirmationParams | undefined;
  Unstake: UnstakeParams | undefined;
  UnstakeConfirmation: UnstakeConfirmationParams | undefined;
  EarningsHistory: { asset: TokenI };
  Claim: ClaimParams | undefined;
  LearnMore: LearnMoreModalParams | undefined;
  TrxLearnMore: undefined;
  MaxInput: MaxInputModalParams;
  GasImpact: GasImpactModalParams;
  EarnTokenList: EarnTokenListParams | undefined;

  // Earn routes
  EarnScreens: NavigatorScreenParams<EarnScreensStackParamList> | undefined;
  EarnSearchList: EarnScreensStackParamList['EarnSearchList'];
  EarnLendingDepositConfirmation: EarnScreensStackParamList['EarnLendingDepositConfirmation'];
  EarnLendingWithdrawalConfirmation: EarnScreensStackParamList['EarnLendingWithdrawalConfirmation'];
  EarnMusdConversionEducation: EarnScreensStackParamList['EarnMusdConversionEducation'];
  EarnStrategySelectionModal: EarnModalsNavigationParamList['EarnStrategySelectionModal'];
  EarnModals: NavigatorScreenParams<EarnModalsNavigationParamList> | undefined;
  EarnLendingMaxWithdrawalModal: EarnModalsNavigationParamList['EarnLendingMaxWithdrawalModal'];
  EarnLendingLearnMoreModal: EarnModalsNavigationParamList['EarnLendingLearnMoreModal'];

  // Full screen confirmation routes
  // FullScreenConfirmationParams covers confirmation entry points; Partial<PerpsOrderRouteParams>
  // covers Perps deposit+order navigation that reuses the same root route key.
  Confirmations:
    | FullScreenConfirmationParams
    | Partial<PerpsOrderRouteParams>
    | undefined;
  NoHeaderConfirmations: FullScreenConfirmationParams | undefined;

  // Identity routes
  TurnOnBackupAndSync: undefined;

  // Multi SRP routes
  ImportSRPView: undefined;

  // Multichain accounts routes
  MultichainAccountDetails: MultichainAccountDetailsParams | undefined;
  MultichainAccountGroupDetails:
    | MultichainAccountGroupDetailsParams
    | undefined;
  MultichainWalletDetails: MultichainWalletDetailsParams | undefined;
  MultichainAddressList: MultichainAddressListParams | undefined;
  MultichainPrivateKeyList: PrivateKeyListParams | undefined;
  MultichainAccountsExplorerWebview: WebviewStackParamList['SimpleWebview'];
  SmartAccountDetails: SmartAccountParams | undefined;

  // Snaps routes
  SnapsSettingsList: undefined;
  SnapSettings: SnapSettingsParams | undefined;

  // Misc routes
  FoxLoader: FoxLoaderParams | undefined;
  SetPasswordFlow: NavigatorScreenParams<SetPasswordFlowParamList> | undefined;
  EditAccountName: EditAccountNameParams | undefined;

  // Sample feature
  SampleFeature: undefined;

  // Card routes
  CardScreens: CardRootEntryParams | undefined;
  CardHome: CardScreensStackParamList['CardHome'];
  CardApplePaySplash: CardScreensStackParamList['CardApplePaySplash'];
  CardApplePayConfirmation: CardScreensStackParamList['CardApplePayConfirmation'];
  CardWelcome: CardScreensStackParamList['CardWelcome'];
  CardAuthentication: CardScreensStackParamList['CardAuthentication'];
  CardMfaMethod: CardScreensStackParamList['CardMfaMethod'];
  CardMfaCode: CardScreensStackParamList['CardMfaCode'];
  CardSpendingLimit: CardScreensStackParamList['CardSpendingLimit'];
  ChooseYourCard: CardScreensStackParamList['ChooseYourCard'];
  CardCashback: CardScreensStackParamList['CardCashback'];
  CardCreditRedeem: CardScreensStackParamList['CardCreditRedeem'];
  CardTransactionHistory: CardScreensStackParamList['CardTransactionHistory'];
  CardTransactionDetails: CardScreensStackParamList['CardTransactionDetails'];
  CardReportTransaction: CardScreensStackParamList['CardReportTransaction'];
  CardContactDetails: CardScreensStackParamList['CardContactDetails'];
  CardSetPin: CardScreensStackParamList['CardSetPin'];
  CardConfirmPin: CardScreensStackParamList['CardConfirmPin'];
  ReviewOrder: CardScreensStackParamList['ReviewOrder'];
  OrderCompleted: CardScreensStackParamList['OrderCompleted'];
  CardOnboarding: CardScreensStackParamList['CardOnboarding'];
  CardOnboardingSignUp: CardOnboardingStackParamList['CardOnboardingSignUp'];
  CardOnboardingConfirmEmail: CardOnboardingStackParamList['CardOnboardingConfirmEmail'];
  CardOnboardingSetPhoneNumber: CardOnboardingStackParamList['CardOnboardingSetPhoneNumber'];
  CardOnboardingConfirmPhoneNumber: CardOnboardingStackParamList['CardOnboardingConfirmPhoneNumber'];
  CardOnboardingVerifyIdentity: CardOnboardingStackParamList['CardOnboardingVerifyIdentity'];
  CardOnboardingVerifyingVeriffKYC: CardOnboardingStackParamList['CardOnboardingVerifyingVeriffKYC'];
  CardOnboardingPersonalDetails: CardOnboardingStackParamList['CardOnboardingPersonalDetails'];
  CardOnboardingPhysicalAddress: CardOnboardingStackParamList['CardOnboardingPhysicalAddress'];
  CardOnboardingComplete: CardOnboardingStackParamList['CardOnboardingComplete'];
  CardOnboardingKYCFailed: CardOnboardingStackParamList['CardOnboardingKYCFailed'];
  CardOnboardingImmersveKYC: CardOnboardingStackParamList['CardOnboardingImmersveKYC'];
  CardOnboardingKYCProcessing: CardScreensStackParamList['CardOnboardingKYCProcessing'];
  CardOnboardingFundingApproval: CardScreensStackParamList['CardOnboardingFundingApproval'];
  CardModals: NavigatorScreenParams<CardModalsNavigationParamList> | undefined;
  CardAddFundsModal: CardModalsNavigationParamList['CardAddFundsModal'];
  CardAssetSelectionModal: CardModalsNavigationParamList['CardAssetSelectionModal'];
  CardRegionSelectionModal: CardModalsNavigationParamList['CardRegionSelectionModal'];
  CardConfirmModal: CardModalsNavigationParamList['CardConfirmModal'];
  CardPasswordModal: CardModalsNavigationParamList['CardPasswordModal'];
  CardRecurringFeeModal: CardModalsNavigationParamList['CardRecurringFeeModal'];
  CardDaimoPayModal: CardModalsNavigationParamList['CardDaimoPayModal'];
  CardViewPinModal: CardModalsNavigationParamList['CardViewPinModal'];
  CardSpendingLimitOptionsModal: CardModalsNavigationParamList['CardSpendingLimitOptionsModal'];
  CardWaitlistFormModal: CardModalsNavigationParamList['CardWaitlistFormModal'];
  CardForgotPasswordModal: CardModalsNavigationParamList['CardForgotPasswordModal'];
  CardCreditBalanceTooltipModal: CardModalsNavigationParamList['CardCreditBalanceTooltipModal'];
  CardCreditRefundTooltipModal: CardModalsNavigationParamList['CardCreditRefundTooltipModal'];
  CardUnlinkMoneyAccountSheet: CardModalsNavigationParamList['CardUnlinkMoneyAccountSheet'];
  CardDigitalWalletInstructionsModal: CardModalsNavigationParamList['CardDigitalWalletInstructionsModal'];
  CardApplePayUsageSheet: CardModalsNavigationParamList['CardApplePayUsageSheet'];
  CardRevokeAllowanceSheet: CardModalsNavigationParamList['CardRevokeAllowanceSheet'];

  // Send routes
  Recipient: SendStackParamList['Recipient'];
  Asset: AssetViewParams | SendStackParamList['Asset'];
  Send: NavigatorScreenParams<SendStackParamList> | undefined;

  // Add asset routes
  AddAsset: AddAssetParams | undefined;
  AddCustomToken: undefined;
  HiddenTokens: undefined;
  ConfirmAddAsset: ConfirmAddAssetParams | undefined;

  // Asset detail stack routes (siblings of `Asset` inside `AssetStackFlow`)
  SecurityTrust: AssetStackParamList['SecurityTrust'];
  ContractSecurity: AssetStackParamList['ContractSecurity'];
  CreatePriceAlert: AssetStackParamList['CreatePriceAlert'];
  ManagePriceAlerts: AssetStackParamList['ManagePriceAlerts'];

  // NFT detail routes
  NftDetails: NftDetailsParams;
  NftDetailsFullImage: NftDetailsParams;
  DeFiProtocolPositionDetails: DeFiProtocolPositionDetailsParams | undefined;

  // SDK routes
  ReturnToDappToast: ReturnToDappNotificationParams | undefined;

  // Feature flag route
  FeatureFlagOverride: undefined;
};

// Registers `RootStackParamList` as React Navigation's global root param list,
// so bare `useNavigation()` / `useRoute()` are checked against the app's real
// route names and params. Adding a screen means adding it to
// `RootStackParamList`, otherwise navigating to it will not compile.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}

/**
 * Strict navigation prop for the app's root stack.
 *
 * Equivalent to bare `useNavigation()`, which is keyed to the same param list
 * through the `ReactNavigation.RootParamList` declaration above. Use this
 * explicitly when a component needs to name the type (e.g. props, helpers).
 *
 * `getState()` is widened to allow `undefined` (navigator not yet mounted) and
 * uses the unparameterized `NavigationState` to match @react-navigation/core.
 */
export type AppNavigationProp = Omit<
  NavigationProp<RootStackParamList>,
  'getState'
> & {
  getState(): NavigationState | undefined;
};

/**
 * Use when calling stack-only APIs (`replace`, `push`, `pop`, `popToTop`,
 * native-stack events like `transitionEnd`).
 * Mirrors {@link AppNavigationProp}'s `getState()` override, which accounts for
 * `getState()` potentially returning undefined when the navigator is not mounted.
 *
 * Keyed to the same route names and params as {@link AppNavigationProp}; prefer
 * that type unless you need the stack-only APIs.
 */
export type AppStackNavigationProp = Omit<
  NativeStackNavigationProp<RootStackParamList>,
  'getState'
> & {
  getState(): NavigationState<RootStackParamList> | undefined;
};
