import {
  startSpan as sentryStartSpan,
  startSpanManual,
  setMeasurement,
} from '@sentry/react-native';
import {
  type StartSpanOptions,
  type Span,
  withIsolationScope,
  startNewTrace,
  SPAN_STATUS_ERROR,
  SPAN_STATUS_OK,
} from '@sentry/core';
import performance from 'react-native-performance';
import { createModuleLogger, createProjectLogger } from '@metamask/utils';
import { AGREED, METRICS_OPT_IN } from '../constants/storage';
import StorageWrapper from '../store/storage-wrapper';
import FilesystemStorage from 'redux-persist-filesystem-storage';
import type {
  SwapRelatedTraceName,
  SwapTraceRequest,
} from '@metamask/bridge-controller';

// Cannot create this 'sentry' logger in Sentry util file because of circular dependency
const projectLogger = createProjectLogger('sentry');
const log = createModuleLogger(projectLogger, 'trace');
/**
 * The supported trace names.
 */
export enum TraceName {
  DeveloperTest = 'Developer Test',
  Middleware = 'Middleware',
  NestedTest1 = 'Nested Test 1',
  NestedTest2 = 'Nested Test 2',
  NotificationDisplay = 'Notification Display',
  PPOMValidation = 'PPOM Validation',
  Signature = 'Signature',
  LoadScripts = 'Load Scripts',
  LoginUserInteraction = 'Login User Interaction',
  AuthenticateUser = 'Authenticate User',
  LoginBiometricAuthentication = 'Login Biometrics Authentication',
  AppStartBiometricAuthentication = 'App start Biometrics Authentication',
  EngineInitialization = 'Engine Initialization',
  UIStartup = 'UI Startup',
  /** Process start to the later of splash gone and the app waiting on the user. */
  StartupColdStartToUnlockReady = 'Cold Start To Unlock Ready',
  // Stages of Cold Start To Unlock Ready, see docs/performance/startup-telemetry.md
  StartupNativeLaunch = 'Startup - Native Launch',
  StartupHostSetup = 'Startup - Host Setup',
  StartupJsBundleLoad = 'Startup - JS Bundle Load',
  StartupPostBundleGap = 'Startup - Post Bundle Gap',
  StartupStoreInitialization = 'Startup - Store Initialization',
  StartupReduxPersistRehydration = 'Startup - Redux Persist Rehydration',
  StartupPostStoreGap = 'Startup - Post Store Gap',
  StartupNavigationInitialization = 'Startup - Navigation Initialization',
  StartupControllerStateRehydration = 'Startup - Controller State Rehydration',
  StartupEngineInitialization = 'Startup - Engine Initialization',
  StartupPostInitGap = 'Startup - Post Init Gap',
  StartupRootNavigatorFirstRender = 'Startup - Root Navigator First Render',
  StartupSplashRevealTax = 'Startup - Splash Reveal Tax',
  StartupUnlockPromptDelay = 'Startup - Unlock Prompt Delay',
  /** The unlock has its password, to the homepage showing usable content. */
  UnlockToHomepageReady = 'Unlock To Homepage Ready',
  // Stages of Unlock To Homepage Ready, see docs/performance/startup-telemetry.md
  UnlockSubmitToUnlock = 'Unlock - Submit To Unlock',
  UnlockCredentialDecrypt = 'Unlock - Credential Decrypt',
  UnlockSeedlessRehydrate = 'Unlock - Seedless Rehydrate',
  UnlockSeedlessPasswordCheck = 'Unlock - Seedless Password Check',
  UnlockSeedlessPasswordSync = 'Unlock - Seedless Password Sync',
  UnlockVaultUnlock = 'Unlock - Vault Unlock',
  UnlockFinalize = 'Unlock - Unlock Finalize',
  UnlockBeforeNavigate = 'Unlock - Before Navigate',
  UnlockHomeVisible = 'Unlock - Home Visible',
  UnlockHomepageContent = 'Unlock - Homepage Content',
  HomepageReady = 'Homepage Ready',
  UiSlotsLoad = 'UI Slots Load',
  DeeplinkProcessed = 'Deeplink Processed',
  DeeplinkNavigated = 'Deeplink Navigated',
  DeeplinkSignatureVerify = 'Deeplink Signature Verify',
  DeeplinkIntentPrepare = 'Deeplink Intent Prepare',
  NavInit = 'Navigation Initialization',
  Login = 'Login',
  NetworkSwitch = 'Network Switch',
  SwitchBuiltInNetwork = 'Switch to Built in Network',
  SwitchCustomNetwork = 'Switch to Custom Network',
  VaultCreation = 'Login Vault Creation',
  StoreInit = 'Store Initialization',
  Tokens = 'Tokens List',
  CreateHdAccount = 'Create HD Account',
  ImportEvmAccount = 'Import EVM Account',
  CreateSnapAccount = 'Create Snap Account',
  SelectAccount = 'Select Account',
  AddNetwork = 'Add Network',
  UpdateNetwork = 'Update Network',
  AssetDetails = 'Asset Details',
  ImportNfts = 'Import Nfts',
  ImportTokens = 'Import Tokens',
  RampQuoteLoading = 'Ramp Quote Loading',
  LoadRampExperience = 'Load Ramp Experience',
  LoadDepositExperience = 'Load Deposit Experience',
  DepositContinueFlow = 'Deposit Continue Flow',
  DepositInputOtp = 'Deposit Input OTP',
  RampBuyToOrderDetails = 'Ramp Buy To Order Details',
  RampBuyContinueToCheckout = 'Ramp Buy Continue To Checkout',
  RampBuyNativeToOrderCreated = 'Ramp Buy Native To Order Created',
  /** Buy quote fetch CUF; nests under RampBuyToOrderDetails when active. */
  RampBuyQuoteFetch = 'Ramp Buy Quote Fetch',
  RampScreenLoad = 'Ramp Screen Load',
  VbaScreenLoad = 'VBA Screen Load',
  KycScreenLoad = 'KYC Screen Load',
  KycProviderFlow = 'KYC Provider Flow',
  VbaToPixInstructions = 'VBA To Pix Instructions',
  VbaHydrate = 'VBA Hydrate',
  VbaAutorampSetup = 'VBA Autoramp Setup',
  VbaPixFetch = 'VBA Pix Fetch',
  RevealSrp = 'Reveal SRP',
  RevealPrivateKey = 'Reveal Private Key',
  EvmDiscoverAccounts = 'EVM Discover Accounts',
  SnapDiscoverAccounts = 'Snap Discover Accounts',
  FetchHistoricalPrices = 'Fetch Historical Prices',
  /** Token overview advanced chart: skeleton cleared after initial load / asset or currency change. */
  TokenOverviewAdvancedChartInitialVisible = 'Token Overview Advanced Chart Initial Visible',
  /** Token overview advanced chart: skeleton cleared after time range selector change only. */
  TokenOverviewAdvancedChartTimeRangeVisible = 'Token Overview Advanced Chart Time Range Visible',
  /** Transaction creation to the confirmation body's first paint. */
  TransactionConfirmationLoad = 'Transaction Confirmation Load',
  TransactionConfirmed = 'Transaction Confirmed',
  LoadCollectibles = 'Load Collectibles',
  DetectNfts = 'Detect Nfts',
  DisconnectAllAccountPermissions = 'Disconnect All Account Permissions',
  OnboardingCreateWallet = 'Onboarding Create Wallet',
  QRTabSwitcher = 'QR Tab Switcher',
  SampleFeatureListPetNames = 'Sample Feature List Pet Names',
  SampleFeatureAddPetName = 'Sample Feature Add Pet Name',
  OnboardingNewSocialAccountExists = 'Onboarding - New Social Account Exists',
  OnboardingNewSocialCreateWallet = 'Onboarding - New Social Create Wallet',
  OnboardingNewSrpCreateWallet = 'Onboarding - New SRP Create Wallet',
  OnboardingExistingSocialLogin = 'Onboarding - Existing Social Login',
  OnboardingExistingSocialAccountNotFound = 'Onboarding - Existing Social Account Not Found',
  OnboardingExistingSrpImport = 'Onboarding - Existing SRP Import',
  OnboardingJourneyOverall = 'Onboarding - Overall Journey',
  OnboardingSocialLoginAttempt = 'Onboarding - Social Login Attempt',
  OnboardingPasswordSetupAttempt = 'Onboarding - Password Setup Attempt',
  OnboardingPasswordLoginAttempt = 'Onboarding - Password Login Attempt',
  OnboardingResetPassword = 'Onboarding - Reset Password',
  OnboardingCreateKeyAndBackupSrp = 'Onboarding - Create Key and Backup SRP',
  OnboardingAddSrp = 'Onboarding - Add SRP',
  OnboardingFetchSrps = 'Onboarding - Fetch SRPs',
  OnboardingOAuthProviderLogin = 'Onboarding - OAuth Provider Login',
  OnboardingOAuthBYOAServerGetAuthTokens = 'Onboarding - OAuth BYOA Server Get Auth Tokens',
  OnboardingOAuthSeedlessAuthenticate = 'Onboarding - OAuth Seedless Authenticate',
  OnboardingSocialLoginError = 'Onboarding - Social Login Error',
  OnboardingPasswordSetupError = 'Onboarding - Password Setup Error',
  OnboardingPasswordLoginError = 'Onboarding - Password Login Error',
  OnboardingResetPasswordError = 'Onboarding - Reset Password Error',
  OnboardingCreateKeyAndBackupSrpError = 'Onboarding - Create Key and Backup SRP Error',
  OnboardingAddSrpError = 'Onboarding - Add SRP Error',
  OnboardingFetchSrpsError = 'Onboarding - Fetch SRPs Error',
  OnboardingOAuthProviderLoginError = 'Onboarding - OAuth Provider Login Error',
  OnboardingOAuthBYOAServerGetAuthTokensError = 'Onboarding - OAuth BYOA Server Get Auth Tokens Error',
  OnboardingOAuthSeedlessAuthenticateError = 'Onboarding - OAuth Seedless Authenticate Error',
  OnboardingSRPAccountCreationTime = 'Onboarding SRP Account Creation Time',
  OnboardingSRPAccountImportTime = 'Onboarding SRP Account Import Time',
  // Onboarding screen / Rive / navigation performance
  OnboardingScreenTimeToContent = 'Onboarding Screen Time To Content',
  OnboardingScreenFullyDisplayed = 'Onboarding Screen Fully Displayed',
  OnboardingScreenDataFetch = 'Onboarding Screen Data Fetch',
  OnboardingRiveReady = 'Onboarding Rive Ready',
  OnboardingCtaNavigation = 'Onboarding CTA Navigation',
  SwapViewLoaded = 'Swap View Loaded',
  BridgeBalancesUpdated = 'Bridge Balances Updated',
  BridgeTransactionApprovalCompleted = 'Bridge Transaction Approval Completed',
  BridgeTransactionCompleted = 'Bridge Transaction Completed',
  SwapOperationCompleted = 'Swap Operation Completed',
  SwapTransactionApprovalCompleted = 'Swap Transaction Approval Completed',
  SwapTransactionCompleted = 'Swap Transaction Completed',
  SwapQuoteFetch = 'Swap Quote Fetch',
  SwapTokenSearch = 'Swap Token Search',
  SwapPopularTokensFetch = 'Swap Popular Tokens Fetch',
  RecurringOrdersListReady = 'Recurring Orders List Ready',
  RecurringOrderCreate = 'Recurring Order Create',
  RecurringOrderCancel = 'Recurring Order Cancel',
  Card = 'Card',
  // Earn
  EarnDepositScreen = 'Earn Deposit Screen',
  EarnDepositSpendingCapScreen = 'Earn Deposit Spending Cap Screen',
  EarnDepositReviewScreen = 'Earn Deposit Review Screen',
  EarnDepositConfirmationScreen = 'Earn Deposit Confirmation Screen',
  EarnLendingDepositTxConfirmed = 'Earn Lending Deposit Tx Confirmed',
  EarnPooledStakingDepositTxConfirmed = 'Earn Pooled Staking Deposit Tx Confirmed',
  EarnWithdrawScreen = 'Earn Withdraw Screen',
  EarnWithdrawReviewScreen = 'Earn Withdraw Review Screen',
  EarnWithdrawConfirmationScreen = 'Earn Withdraw Confirmation Screen',
  EarnLendingWithdrawTxConfirmed = 'Earn Lending Withdraw Tx Confirmed',
  EarnPooledStakingWithdrawTxConfirmed = 'Earn Pooled Staking Withdraw Tx Confirmed',
  EarnEarnings = 'Earn Earnings',
  EarnFaq = 'Earn FAQ',
  EarnFaqApys = 'Earn FAQ APYs',
  EarnTokenList = 'Earn Token List',
  EarnClaimConfirmationScreen = 'Earn Claim Confirmation Screen',
  EarnPooledStakingClaimTxConfirmed = 'Earn Pooled Staking Claim Tx Confirmed',
  // Accounts
  CreateMultichainAccount = 'Create Multichain Account',
  DiscoverAccounts = 'Discover Accounts',
  ShowAccountAddressList = 'Show Account Address List',
  ShowAccountList = 'Show Account List',
  ShowAccountPrivateKeyList = 'Show Account Private Key List',
  // Perps
  PerpsOpenPosition = 'Perps Open Position',
  PerpsClosePosition = 'Perps Close Position',
  PerpsDeposit = 'Perps Deposit',
  PerpsWithdraw = 'Perps Withdraw',
  PerpsPlaceOrder = 'Perps Place Order',
  PerpsEditOrder = 'Perps Edit Order',
  PerpsCancelOrder = 'Perps Cancel Order',
  PerpsUpdateTPSL = 'Perps Update TP/SL',
  PerpsUpdateMargin = 'Perps Update Margin',
  PerpsFlipPosition = 'Perps Flip Position',
  PerpsOrderSubmissionToast = 'Perps Order Submission Toast',
  PerpsMarketDataUpdate = 'Perps Market Data Update',
  PerpsOrderView = 'Perps Order View',
  PerpsMarketListView = 'Perps Market List View',
  PerpsPositionDetailsView = 'Perps Position Details View',
  PerpsAdjustMarginView = 'Perps Adjust Margin View',
  PerpsOrderDetailsView = 'Perps Order Details View',
  PerpsOrderBookView = 'Perps Order Book View',
  PerpsFlipPositionSheet = 'Perps Flip Position Sheet',
  PerpsTransactionsView = 'Perps Transactions View',
  PerpsOrderFillsFetch = 'Perps Order Fills Fetch',
  PerpsOrdersFetch = 'Perps Orders Fetch',
  PerpsFundingFetch = 'Perps Funding Fetch',
  PerpsGetPositions = 'Perps Get Positions',
  PerpsGetAccountState = 'Perps Get Account State',
  PerpsGetHistoricalPortfolio = 'Perps Get Historical Portfolio',
  PerpsGetMarkets = 'Perps Get Markets',
  PerpsFetchHistoricalCandles = 'Perps Fetch Historical Candles',
  PerpsWebSocketConnected = 'Perps WebSocket Connected',
  PerpsWebSocketDisconnected = 'Perps WebSocket Disconnected',
  PerpsWebSocketFirstPositions = 'Perps WebSocket First Positions',
  PerpsWebSocketFirstOrders = 'Perps WebSocket First Orders',
  PerpsWebSocketFirstAccount = 'Perps WebSocket First Account',
  PerpsDataLakeReport = 'Perps Data Lake Report',
  PerpsRewardsAPICall = 'Perps Rewards API Call',
  PerpsClosePositionView = 'Perps Close Position View',
  PerpsWithdrawView = 'Perps Withdraw View',
  PerpsConnectionEstablishment = 'Perps Connection Establishment',
  PerpsAccountSwitchReconnection = 'Perps Account Switch Reconnection',
  PerpsMarketDataPreload = 'Perps Market Data Preload',
  PerpsUserDataPreload = 'Perps User Data Preload',
  PerpsLoadingSession = 'Perps Loading Session',
  /** Market-detail mount to section resolution offsets for one mode/context generation. */
  PerpsMarketDetailSession = 'Perps Market Detail Session',
  // Perps chart: first visible candle after the market detail chart mounts.
  PerpsChartFirstCandle = 'perps.chart.first_candle',
  // Perps chart: fullscreen chart visible after open.
  PerpsChartFullscreenOpen = 'perps.chart.full_screen_open',
  /** Perps advanced chart: skeleton cleared after initial load or symbol/interval change. */
  PerpsAdvancedChartInitialVisible = 'Perps Advanced Chart Initial Visible',
  /** Perps advanced chart: skeleton cleared after interval change only. */
  PerpsAdvancedChartIntervalVisible = 'Perps Advanced Chart Interval Visible',
  // Perps user-perceived CUF spans: gesture/open -> render with live data
  /** Tap/open -> Perps market list rendered with live prices. */
  PerpsEntryToLiveMarketList = 'Perps Entry To Live Market List',
  /** Market detail mount -> metadata + stats + price + account resolved. */
  PerpsMarketDetailLive = 'Perps Market Detail Live',
  /** Market detail -> order form ready with current price + account state. */
  PerpsTradePageRender = 'Perps Trade Page Render',
  /** Trade action -> bottom sheet content laid out and interactive. */
  PerpsTradeSheetInteractive = 'Perps Trade Sheet Interactive',
  /** Order submit tap -> matching position rendered from the live stream. */
  PerpsPlaceOrderToPositionRendered = 'Perps Place Order To Position Rendered',
  /** Limit order submit tap -> resting order rendered in the live orders stream. */
  PerpsPlaceLimitOrderToOrderRendered = 'Perps Place Limit Order To Order Rendered',
  /** Close confirm tap -> position absent/reduced in the live stream. */
  PerpsClosePositionToConfirmation = 'Perps Close Position To Confirmation',
  /** Cancel tap -> order absent from the live stream. */
  PerpsCancelOrderToConfirmation = 'Perps Cancel Order To Confirmation',
  /** Terminate tap -> TWAP schedule absent or terminal in reconciled data. */
  PerpsTerminateTwapToConfirmation = 'Perps Terminate TWAP To Confirmation',
  /** TP/SL submit -> updated values visible in the live stream. */
  PerpsUpdateTPSLToConfirmation = 'Perps Update TPSL To Confirmation',
  /** WebSocket price subscription -> first price delivered. */
  PerpsWebSocketFirstPrice = 'Perps WebSocket First Price',
  /** WebSocket top-of-book subscription -> first book delivered. */
  PerpsWebSocketFirstOrderBook = 'Perps WebSocket First Order Book',
  /** Reconnect start -> first fresh positions delivered. */
  PerpsWebSocketReconnectToFreshData = 'Perps WebSocket Reconnect To Fresh Data',
  // Predict
  PredictFeedView = 'Predict Feed View',
  PredictMarketDetailsView = 'Predict Market Details View',
  PredictBuyPreviewView = 'Predict Buy Preview View',
  PredictSellPreviewView = 'Predict Sell Preview View',
  PredictActivityDetailView = 'Predict Activity Detail View',
  PredictTransactionHistoryView = 'Predict Transaction History View',
  PredictAddFundsModal = 'Predict Add Funds Modal',
  PredictUnavailableModal = 'Predict Unavailable Modal',
  PredictOrderSubmissionToast = 'Predict Order Submission Toast',
  PredictOrderConfirmationToast = 'Predict Order Confirmation Toast',
  PredictCashoutSubmissionToast = 'Predict Cashout Submission Toast',
  PredictCashoutConfirmationToast = 'Predict Cashout Confirmation Toast',

  // Predict Operations
  PredictPlaceOrder = 'Predict Place Order',
  PredictOrderPreview = 'Predict Order Preview',
  PredictClaim = 'Predict Claim',
  PredictDeposit = 'Predict Deposit',
  PredictWithdraw = 'Predict Withdraw',

  // Predict Data Fetches
  PredictGetMarkets = 'Predict Get Markets',
  PredictListMarkets = 'Predict List Markets',
  PredictListFilterOptions = 'Predict List Filter Options',
  PredictGetMarket = 'Predict Get Market',
  PredictGetPositions = 'Predict Get Positions',
  PredictGetActivity = 'Predict Get Activity',
  PredictGetBalance = 'Predict Get Balance',
  PredictGetAccountState = 'Predict Get Account State',
  PredictGetPriceHistory = 'Predict Get Price History',
  PredictGetCryptoPriceHistory = 'Predict Get Crypto Price History',
  PredictGetPrices = 'Predict Get Prices',
  PredictGetUnrealizedPnL = 'Predict Get Unrealized PnL',
  PredictGetCryptoTargetPrice = 'Predict Get Crypto Target Price',
  // PredictNext
  PredictNextHomeView = 'PredictNext Home View',
  PredictNextFeedView = 'PredictNext Feed View',
  PredictNextEventView = 'PredictNext Event View',
  PredictNextPortfolioView = 'PredictNext Portfolio View',
  PredictNextGetBalance = 'PredictNext Get Balance',
  PredictNextGetPositions = 'PredictNext Get Positions',
  PredictNextGetActivity = 'PredictNext Get Activity',
  PredictNextGetPortfolioSummary = 'PredictNext Get Portfolio Summary',
  PredictNextGetVenueStatus = 'PredictNext Get Venue Status',
  PredictNextGetFeed = 'PredictNext Get Feed',
  PredictNextGetEvent = 'PredictNext Get Event',
  PredictNextGetMarketHistory = 'PredictNext Get Market History',
  PredictNextSearchEvents = 'PredictNext Search Events',
  PredictNextOrderPreview = 'PredictNext Order Preview',
  PredictNextOrderCommit = 'PredictNext Order Commit',
  PredictNextWithdrawPreview = 'PredictNext Withdraw Preview',
  PredictNextWithdrawCommit = 'PredictNext Withdraw Commit',
  PredictNextLiveDataConnect = 'PredictNext Live Data Connect',
  // mUSD Conversion
  MusdConversionNavigation = 'mUSD Conversion Navigation',
  MusdConversionQuote = 'mUSD Conversion Quote',
  MusdConversionConfirm = 'mUSD Conversion Confirm',
  // Market Insights
  MarketInsightsFetch = 'Market Insights Fetch',
  MarketInsightsEntryCardLoad = 'Market Insights Entry Card Load',
  MarketInsightsViewLoad = 'Market Insights View Load',
  MarketInsightsViewportTracking = 'Market Insights Viewport Tracking',
  WhatsHappeningFetch = "What's Happening Fetch",
  WhatsHappeningFrontPageFetch = "What's Happening Front Page Fetch",
  WhatsHappeningCarouselLoad = "What's Happening Carousel Load",
  WhatsHappeningViewLoad = "What's Happening View Load",
  // Homepage Section Performance
  HomepageSectionTimeToContent = 'Homepage Section Time To Content',
  HomepageSectionDataFetch = 'Homepage Section Data Fetch',
  // Explore Search Performance
  ExploreSearchQuery = 'Explore Search Query',
  // Money Home Performance
  MoneyHomeTimeToContent = 'Money Home Time To Content',
  MoneyHomeBalanceTimeToContent = 'Money Home Balance Time To Content',
  MoneyHomeActivityTimeToContent = 'Money Home Activity Time To Content',
  MoneyHomeHistoricalActivityTimeToContent = 'Money Home Historical Activity Time To Content',
  MoneyHomeEarningsTimeToContent = 'Money Home Earnings Time To Content',
  MoneyHomeApyTimeToContent = 'Money Home APY Time To Content',
  // Money Home Data Fetches
  MoneyActivityFetch = 'Money Activity Fetch',
  MoneyActivityVaultShareValuationsFetch = 'Money Activity Vault Share Valuations Fetch',
  // Money 2-step verification setup
  MoneyMfaSetup = 'Money MFA Setup',
  MoneyMfaMigrationStart = 'Money MFA Migration Start',
  MoneyMfaMigrationTransfer = 'Money MFA Migration Transfer',
  CardHomeDataFetch = 'Card Home Data Fetch',
  CardRedeemWithdraw = 'Card Redeem Withdraw',
  // Rewards
  /** Tap Rewards tab → onboarding content or enrolled dashboard shell. */
  RewardsTabTimeToContent = 'Rewards Tab Time To Content',
  // Notifications & Braze Performance
  NotificationListTimeToContent = 'Notification List Time To Content',
  BrazeBannerTimeToContent = 'Braze Banner Time To Content',
  // Social V1 Performance
  SocialTabTimeToContent = 'Social Tab Time To Content',
  SocialTabDataFetch = 'Social Tab Data Fetch',
  /** Pre-unlock startup child spans (spec-008). */
  PreUnlockPersistGather = 'Pre-unlock Persist Gather',
  PreUnlockPersistControllerLoad = 'Pre-unlock Persist Controller Load',
  PreUnlockEngineInitFunction = 'Pre-unlock Engine Init Function',
  PreUnlockWalletInit = 'Pre-unlock Wallet Init',
  PreUnlockEngineSubscriptions = 'Pre-unlock Engine Subscriptions',
  PreUnlockControllersGate = 'Pre-unlock Controllers Gate',
  PreUnlockLoginVisible = 'Pre-unlock Login Visible',
}

export enum TraceOperation {
  LoadScripts = 'load.scripts',
  BiometricAuthentication = 'biometrics.authentication',
  AuthenticateUser = 'authenticate.user',
  EngineInitialization = 'engine.initialization',
  StorageRehydration = 'storage.rehydration',
  UIStartup = 'ui.startup',
  StartupColdStart = 'startup.cold_start',
  StartupStage = 'startup.stage',
  UnlockHomepageReady = 'unlock.homepage_ready',
  UnlockStage = 'unlock.stage',
  HomepagePerformance = 'homepage.performance',
  DeeplinkPerformance = 'deeplink.performance',
  NavInit = 'navigation.initialization',
  NetworkSwitch = 'network.switch',
  SwitchBuiltInNetwork = 'switch.to.built.in.network',
  SwitchCustomNetwork = 'switch.to.custom.network',
  VaultCreation = 'login.vault.creation',
  AccountList = 'account.list',
  StoreInit = 'store.initialization',
  Login = 'login',
  ImportAccount = 'import.account',
  CreateAccount = 'create.account',
  CreateSnapAccount = 'create.snap.account',
  RevealPrivateCredential = 'reveal.private.credential',
  DiscoverAccounts = 'discover.accounts',
  SampleFeatureListPetNames = 'sample.feature.list.pet.names',
  SampleFeatureAddPetName = 'sample.feature.add.pet.name',
  CardGetSupportedTokensAllowances = 'card.get.supported.tokens.allowances',
  CardGetPriorityToken = 'card.get.priority.token',
  CardIdentifyCardholder = 'card.identify.cardholder',
  CardDataFetch = 'card.data_fetch',
  OnboardingUserJourney = 'onboarding.user_journey',
  OnboardingSecurityOp = 'onboarding.security_operation',
  OnboardingError = 'onboarding.error',
  OnboardingScreenPerformance = 'onboarding.screen.performance',
  OnboardingRivePerformance = 'onboarding.rive.performance',
  OnboardingNavigationPerformance = 'onboarding.navigation.performance',
  // Swap/Bridge
  BridgeScreenPerformance = 'bridge.screen.performance',
  BridgeDataFetch = 'bridge.data_fetch',
  BridgeExecution = 'bridge.execution',
  // Accounts
  AccountCreate = 'account.create',
  AccountDiscover = 'account.discover',
  AccountUi = 'account.ui',
  // Perps
  PerpsOperation = 'perps.operation',
  PerpsLoading = 'perps.loading',
  PerpsMarketData = 'perps.market_data',
  PerpsOrderSubmission = 'perps.order_submission',
  PerpsPositionManagement = 'perps.position_management',
  // Perps chart rollout performance.
  PerpsChart = 'perps.chart',
  /** Perps advanced chart: initial load or symbol/interval change */
  PerpsAdvancedChart = 'perps.advanced_chart',
  /** Perps advanced chart: interval change only */
  PerpsAdvancedChartInterval = 'perps.advanced_chart_interval',
  // Predict
  PredictOperation = 'predict.operation',
  PredictOrderSubmission = 'predict.order_submission',
  PredictDataFetch = 'predict.data_fetch',
  // mUSD Conversion
  MusdConversionOperation = 'musd.conversion.operation',
  MusdConversionDataFetch = 'musd.conversion.data_fetch',
  // Market Insights
  MarketInsightsFetch = 'market_insights.fetch',
  MarketInsightsLoad = 'market_insights.load',
  MarketInsightsViewportTracking = 'market_insights.viewport_tracking',
  WhatsHappeningFetch = 'whats_happening.fetch',
  WhatsHappeningLoad = 'whats_happening.load',
  // Homepage Section Performance
  HomepageSectionPerformance = 'homepage.section.performance',
  // Explore Search Performance
  ExploreSearch = 'explore.search',
  // Money Home Performance
  MoneyHomePerformance = 'money.home.performance',
  MoneyAccountDataFetch = 'money.account.data_fetch',
  MoneyMfaSetup = 'money.mfa.setup',
  // Rewards
  RewardsPerformance = 'rewards.performance',
  // Notifications & Braze Performance
  NotificationPerformance = 'notification.performance',
  BrazeBannerPerformance = 'braze_banner.performance',
  SocialPerformance = 'social.performance',
  SocialDataFetch = 'social.data_fetch',
  RampOperation = 'ramp.operation',
  VbaOperation = 'vba.operation',
  KycOperation = 'kyc.operation',
  /** Token overview OHLCV WebView: initial load or asset/currency change */
  TokenOverviewAdvancedChart = 'token_overview.advanced_chart',
  /** Token overview OHLCV WebView: time range change only */
  TokenOverviewAdvancedChartTimeRange = 'token_overview.advanced_chart_time_range',
  PreUnlockPersistGather = 'persist.gather',
  PreUnlockPersistControllerLoad = 'persist.controller_load',
  PreUnlockEngineInitFunction = 'engine.init_function',
  PreUnlockWalletInit = 'wallet.init',
  PreUnlockEngineSubscriptions = 'engine.subscriptions',
  PreUnlockControllersGate = 'pre_unlock.controllers_gate',
  PreUnlockLoginVisible = 'pre_unlock.login_visible',
}

const ID_DEFAULT = 'default';
const OP_DEFAULT = 'custom';
export const TRACES_CLEANUP_INTERVAL = 5 * 60 * 1000; // 5 minutes

const tracesByKey: Map<string, PendingTrace> = new Map();

const localBufferedTraces: BufferedTrace[] = [];

/**
 * Track and group under which traces appear in a React Native DevTools
 * Performance recording (or any Chrome trace of the app), next to React's own
 * Scheduler and Components tracks.
 */
const TIMELINE_TRACK = 'Traces';
const TIMELINE_TRACK_GROUP = 'MetaMask';

/** Manual traces never ended are dropped from the timeline oldest first past this many. */
const TIMELINE_MAX_OPEN_TRACES = 100;

/** Start of each open manual trace on the runtime's clock, by trace key. */
const timelineStartByKey: Map<string, number> = new Map();

/**
 * `console.timeStamp` with the extended arguments of the Chrome DevTools
 * extensibility API, which React Native's runtime console implements.
 */
interface TimelineConsole {
  timeStamp(
    label: string,
    start: number,
    end: number,
    trackName: string,
    trackGroup: string,
    color: string,
  ): void;
}

/**
 * Summed machine/app wait time on `Onboarding - Overall Journey`, excluding human
 * interaction (browser OAuth, password typing). See `MACHINE_TIME_TRACE_NAMES`.
 */
export const ONBOARDING_MACHINE_TIME_ATTRIBUTE = 'onboarding.machine.ms';

/**
 * Disjoint machine-time spans summed into `onboarding.machine.ms`. Must not overlap.
 * Retries of the same span key (name + id) keep only the latest successful duration
 * so multiple social-login attempts in one journey are not added together.
 *
 * `OnboardingCreateKeyAndBackupSrp` is deliberately excluded: it nests inside
 * `OnboardingSRPAccountCreationTime` on the SRP-create-wallet path
 * (ChoosePassword -> Authentication.newWalletAndKeychain ->
 * createAndBackupSeedPhrase), so summing both would double-count the overlap.
 */
const MACHINE_TIME_TRACE_NAMES: ReadonlySet<TraceName> = new Set([
  TraceName.OnboardingScreenTimeToContent,
  TraceName.OnboardingOAuthBYOAServerGetAuthTokens,
  TraceName.OnboardingOAuthSeedlessAuthenticate,
  TraceName.OnboardingSRPAccountCreationTime,
  TraceName.OnboardingSRPAccountImportTime,
  TraceName.OnboardingFetchSrps,
  TraceName.OnboardingAddSrp,
  TraceName.OnboardingResetPassword,
]);

/** Latest successful duration per machine-time span key (`name:id`). */
let onboardingMachineTimeByKey = new Map<string, number>();
/** Harvested from buffered spans on social opt-in discard; applied on journey start/reuse. */
let pendingOnboardingMachineTimeByKey = new Map<string, number>();

const ACCOUNT_TYPE_ATTRIBUTE = 'account_type';
const ONBOARDING_OP_PREFIX = 'onboarding.';

/** Journey account type inherited by onboarding child spans (see `rememberOnboardingAccountType`). */
let onboardingAccountType: string | undefined;

/**
 * Record the journey's account type when the given tags carry one.
 *
 * @param tags - Tags from a journey trace request or annotation.
 */
function rememberOnboardingAccountType(
  tags?: Record<string, TraceValue>,
): void {
  const accountType = tags?.[ACCOUNT_TYPE_ATTRIBUTE];

  if (typeof accountType === 'string') {
    onboardingAccountType = accountType;
  }
}

/**
 * Resolve the attributes a span starts with. Tags are mirrored into attributes,
 * with data taking precedence, and onboarding spans inherit the journey's account
 * type when they do not set one of their own.
 *
 * @param request - The trace request being started.
 * @returns The attributes to open the span with.
 */
function getSpanAttributes(
  request: TraceRequest,
): Record<string, TraceValue> | undefined {
  const { data, op, tags } = request;
  const attributes =
    data || tags
      ? {
          ...tags,
          ...data,
        }
      : undefined;

  if (
    !op?.startsWith(ONBOARDING_OP_PREFIX) ||
    onboardingAccountType === undefined ||
    attributes?.[ACCOUNT_TYPE_ATTRIBUTE] !== undefined
  ) {
    return attributes;
  }

  return {
    ...attributes,
    [ACCOUNT_TYPE_ATTRIBUTE]: onboardingAccountType,
  };
}

export interface PendingTrace {
  end: (timestamp?: number) => void;
  maxLifetimeMs: number;
  request: TraceRequest;
  startTime: number;
  timeoutId: NodeJS.Timeout;
  span?: Span;
}
/**
 * A context object to associate traces with each other and generate nested traces.
 * When trace() is called without a callback, it returns a Span that can be manually ended.
 */
export type TraceContext = Span | undefined;
/**
 * A callback function that can be traced.
 */
export type TraceCallback<T> = (context?: TraceContext) => T;

/**
 * Type alias for trace attribute values.
 */
export type TraceValue = number | string | boolean;

/**
 * A request to create a new trace.
 */
export interface TraceRequest {
  /**
   * Custom data to associate with the trace.
   */
  data?: Record<string, TraceValue>;

  /**
   * A unique identifier when not tracing a callback.
   * Defaults to 'default' if not provided.
   */
  id?: string;

  /**
   * The name of the trace.
   */
  name: TraceName;

  /**
   * The parent context of the trace.
   * If provided, the trace will be nested under the parent trace.
   */
  parentContext?: Span;

  /**
   * Fallback parent trace name used to reconnect buffered child spans to their
   * parent when {@link flushBufferedTraces} replays spans captured before
   * metrics consent resolved (when `parentContext` was `undefined`).
   */
  parentTraceName?: TraceName;

  /** Root transaction; without parentContext also starts a fresh Sentry trace ID. */
  forceTransaction?: boolean;

  /**
   * Override the start time of the trace.
   * Must come from {@link getPerformanceTimestamp} so start and end share one
   * clock. `Date.now()` mixed with the performance stamp used by `endTrace`
   * can produce invalid durations that Sentry silently drops.
   */
  startTime?: number;

  /**
   * Custom tags to associate with the trace.
   */
  tags?: Record<string, TraceValue>;
  /**
   * Custom operation name to associate with the trace.
   */
  op?: string;

  /**
   * Maximum lifetime for a manually-ended trace.
   * Defaults to {@link TRACES_CLEANUP_INTERVAL}.
   */
  maxLifetimeMs?: number;
}
/**
 * A request to end a pending trace.
 */
export interface EndTraceRequest {
  /**
   * The unique identifier of the trace.
   * Defaults to 'default' if not provided.
   */
  id?: string;

  /**
   * The name of the trace.
   */
  name: TraceName;

  /**
   * Override the end time of the trace.
   */
  timestamp?: number;

  /**
   * Final status to record on the span.
   */
  status?: 'ok' | 'error' | 'cancelled';

  /**
   * Custom data to associate with the trace when ending it.
   * These will be set as attributes on the span.
   */
  data?: Record<string, TraceValue>;
}

interface SentrySpanWithName extends Span {
  _name?: string;
}

interface BufferedTrace<T = TraceRequest | EndTraceRequest> {
  type: 'start' | 'end';
  request: T;
  parentTraceName?: string; // Track parent trace name for reconnecting during flush
  measurements?: {
    name: string;
    value: number;
    unit: Parameters<typeof setMeasurement>[2];
  }[];
}

type GenericTraceName = TraceRequest['name'];

/**
 * Overloads the {@link TraceRequest} type for swap-related trace names.
 * The {@link SwapTraceRequest} type defines required properties for swap-related traces
 */
type TraceRequestFor<TName extends GenericTraceName> = [TName] extends [
  SwapRelatedTraceName<TraceName>,
]
  ? Omit<SwapTraceRequest<TName>, 'op'> & { op?: TraceOperation }
  : Omit<TraceRequest, 'name'> & { name: TName };

export function trace<ResultType, TName extends GenericTraceName>(
  request: TraceRequestFor<TName>,
  fn: TraceCallback<ResultType>,
): ResultType;

export function trace<TName extends GenericTraceName>(
  request: TraceRequestFor<TName>,
): TraceContext;

/**
 * Create a Sentry transaction to analyse the duration of a code flow.
 * If a callback is provided, the transaction will be automatically ended when the callback completes.
 * If the callback returns a promise, the transaction will be ended when the promise resolves or rejects.
 * If no callback is provided, the transaction must be manually ended using `endTrace`.
 *
 * @param request - The data associated with the trace, such as the name and tags.
 * @param fn - The optional callback to record the duration of.
 * @returns The context of the trace, or the result of the callback if provided.
 */
export function trace<T>(
  request: TraceRequest,
  fn?: TraceCallback<T>,
): T | TraceContext {
  if (!fn) {
    startTimelineEntry(request);
    return startTrace(request);
  }

  const timelineStart = getTimelineNow();
  if (timelineStart === undefined) {
    return traceCallback(request, fn);
  }

  let failed = false;
  return tryCatchMaybePromise(
    () => traceCallback(request, fn),
    (error) => {
      failed = true;
      throw error;
    },
    () => addTimelineEntry(request.name, timelineStart, failed),
  ) as T;
}

interface EffectiveEndTime {
  endTime: number;
  timedOut: boolean;
}

/**
 * Mark a span as timed out so `excludeEvents` drops it instead of recording a
 * capped maximum-lifetime duration as a real metric.
 *
 * @param span - The Sentry span to flag, if available.
 */
function markSpanTimedOut(span?: Span): void {
  span?.setStatus?.({
    code: SPAN_STATUS_ERROR,
    message: 'deadline_exceeded',
  });
  span?.setAttribute?.('trace.timed_out', true);
}

/**
 * Compute the effective end timestamp for a pending trace, capped at the
 * trace's maximum lifetime (startTime + maxLifetimeMs), and whether the trace
 * reached or exceeded that maximum lifetime.
 *
 * JavaScript timers can execute hours late when the app is backgrounded, and
 * endTrace can likewise be invoked long after the app returns to the
 * foreground. Capping the end timestamp guarantees a manual trace governed by
 * the cleanup interval is never recorded with a duration exceeding it, and
 * flagging timed-out spans ensures capped traces are dropped consistently with
 * timer-based cleanups.
 *
 * @param pendingTrace - The pending trace being finished.
 * @param requestedEndTime - The requested end timestamp, if any.
 * @returns The capped end timestamp and whether the maximum lifetime was reached.
 */
function getEffectiveEndTime(
  pendingTrace: PendingTrace,
  requestedEndTime?: number,
): EffectiveEndTime {
  const maximumEndTime = pendingTrace.startTime + pendingTrace.maxLifetimeMs;
  const endTime = requestedEndTime ?? getPerformanceTimestamp();

  // Guard against non-finite timestamps (e.g. environments without a
  // performance implementation) so NaN never propagates into span.end().
  if (!Number.isFinite(maximumEndTime)) {
    return { endTime, timedOut: false };
  }
  if (!Number.isFinite(endTime)) {
    return { endTime: maximumEndTime, timedOut: false };
  }

  if (endTime >= maximumEndTime) {
    return { endTime: maximumEndTime, timedOut: true };
  }

  return { endTime, timedOut: false };
}

/**
 * Finish a pending trace and remove it from the pending map.
 * The recorded end timestamp is capped at the trace's maximum lifetime; spans
 * that reach or exceed that limit are marked timed out before ending so they
 * are dropped consistently with timer-based cleanup.
 *
 * @param key - The trace key in the pending map.
 * @param pendingTrace - The pending trace to finish.
 * @param effectiveEnd - Pre-resolved effective end time, if already computed.
 * @returns The effective (capped) end timestamp that was recorded.
 */
function finishPendingTrace(
  key: string,
  pendingTrace: PendingTrace,
  effectiveEnd: EffectiveEndTime = getEffectiveEndTime(pendingTrace),
): number {
  if (effectiveEnd.timedOut) {
    markSpanTimedOut(pendingTrace.span);
  }

  pendingTrace.end(effectiveEnd.endTime);
  clearTimeout(pendingTrace.timeoutId);
  tracesByKey.delete(key);

  return effectiveEnd.endTime;
}

/**
 * End a pending trace that was started without a callback.
 * Does nothing if the pending trace cannot be found.
 *
 * @param request - The data necessary to identify and end the pending trace.
 */
/**
 * Return the in-flight span for a pending manual trace, if any.
 * Used to nest a child span under an already-open parent span without
 * threading the span through route params (perf_fix: trace-registry-v1).
 *
 * Onboarding screens call this with `TraceName.OnboardingJourneyOverall` to
 * fetch the parent context instead of receiving it as a non-serializable
 * React Navigation route param.
 */
export function getTraceContext(
  request: Pick<TraceRequest, 'name' | 'id'>,
): TraceContext {
  return tracesByKey.get(getTraceKey(request))?.span;
}

function getBufferedStart(
  request: Pick<TraceRequest, 'name' | 'id'>,
): BufferedTrace<TraceRequest> | undefined {
  const traceKey = getTraceKey(request);
  for (let index = localBufferedTraces.length - 1; index >= 0; index -= 1) {
    const bufferedTrace = localBufferedTraces[index];
    if (getTraceKey(bufferedTrace.request) !== traceKey) {
      continue;
    }

    return bufferedTrace.type === 'start'
      ? (bufferedTrace as BufferedTrace<TraceRequest>)
      : undefined;
  }
  return undefined;
}

/** Write a measurement to an explicit pending trace, buffering until consent. */
export function setTraceMeasurement(
  request: Pick<TraceRequest, 'name' | 'id'>,
  name: string,
  value: number,
  unit: Parameters<typeof setMeasurement>[2],
): void {
  const span = getTraceContext(request);
  if (span) {
    setMeasurement(name, value, unit, span);
    return;
  }

  const bufferedStart = getBufferedStart(request);
  if (!bufferedStart) {
    return;
  }

  const measurements = bufferedStart.measurements ?? [];
  const existing = measurements.find(
    (measurement) => measurement.name === name,
  );
  if (existing) {
    existing.value = value;
    existing.unit = unit;
  } else {
    measurements.push({ name, value, unit });
  }
  bufferedStart.measurements = measurements;
}

/** Attach attributes to an explicit pending trace, buffering until consent. */
export function annotateTraceByRequest(
  request: Pick<TraceRequest, 'name' | 'id'>,
  attributes: Record<string, TraceValue>,
): void {
  const span = getTraceContext(request);
  if (span) {
    annotateTrace(span, attributes);
    return;
  }

  const bufferedStart = getBufferedStart(request);
  if (!bufferedStart) {
    return;
  }

  bufferedStart.request.data = {
    ...bufferedStart.request.data,
    ...attributes,
  };
}

/**
 * Attach tags/attributes to an already-started span (e.g. set
 * `onboarding.method` on the Overall Journey once the user picks a path).
 * No-ops when context is undefined (buffered/consent-disabled).
 */
export function annotateTrace(
  context: TraceContext,
  tags: Record<string, TraceValue>,
): void {
  if (!context) {
    return;
  }

  rememberOnboardingAccountType(tags);

  for (const [key, value] of Object.entries(tags)) {
    context.setAttribute(key, value);
  }
}

function sumOnboardingMachineTime(byKey: Map<string, number>): number {
  let total = 0;

  for (const duration of byKey.values()) {
    total += duration;
  }

  return total;
}

function recordOnboardingMachineTime(
  request: { name: TraceName; id?: string },
  duration: number,
  target: Map<string, number> = onboardingMachineTimeByKey,
): void {
  target.set(getTraceKey(request), Math.max(duration, 0));
}

function mergeOnboardingMachineTime(
  target: Map<string, number>,
  source: Map<string, number>,
): void {
  for (const [key, duration] of source) {
    target.set(key, duration);
  }
}

/** Skip failed spans; capped unmount durations are not real user waits. */
function addOnboardingMachineTime(
  request: EndTraceRequest,
  duration: number,
): void {
  if (!MACHINE_TIME_TRACE_NAMES.has(request.name)) {
    return;
  }

  if (request.data?.success === false || !Number.isFinite(duration)) {
    return;
  }

  recordOnboardingMachineTime(request, duration);
}

/** Credit open machine-time spans on successful journey end (e.g. SRP create path). */
function addOpenOnboardingMachineTime(
  request: EndTraceRequest,
  journeyEndTime: number,
): void {
  if (request.data?.success === false) {
    return;
  }

  for (const pendingTrace of tracesByKey.values()) {
    if (!MACHINE_TIME_TRACE_NAMES.has(pendingTrace.request.name)) {
      continue;
    }

    const { startTime } = pendingTrace;
    const cappedEndTime = Math.min(
      journeyEndTime,
      startTime + TRACES_CLEANUP_INTERVAL,
    );

    if (!Number.isFinite(cappedEndTime - startTime)) {
      continue;
    }

    recordOnboardingMachineTime(
      pendingTrace.request,
      cappedEndTime - startTime,
    );
  }
}

/** Write `onboarding.machine.ms` before the journey span finishes. */
function finalizeOnboardingMachineTime(span?: Span): void {
  // Mirrors the guard around span.end(): the tracing layer must never throw into
  // an onboarding flow because a span implementation is incomplete.
  if (span?.setAttribute !== undefined) {
    span.setAttribute(
      ONBOARDING_MACHINE_TIME_ATTRIBUTE,
      Math.round(sumOnboardingMachineTime(onboardingMachineTimeByKey)),
    );
  }

  onboardingMachineTimeByKey = new Map();
}

export function endTrace(request: EndTraceRequest): void {
  endTimelineEntry(request);
  endSentryTrace(request);
}

function endSentryTrace(request: EndTraceRequest): void {
  const { name, timestamp } = request;
  const id = getTraceId(request);
  const key = getTraceKey(request);
  const pendingTrace = tracesByKey.get(key);

  // An active span (started while consent was enabled) must remain closable
  // even if the cached consent changes afterwards, so check the pending map
  // before consulting consent. Only buffer the end request when there is no
  // active trace to finish.
  if (!pendingTrace) {
    if (getCachedConsent() !== true) {
      bufferTraceEndCallLocal(request);
      return;
    }

    log('No pending trace found', name, id);
    return;
  }

  if (request.data && pendingTrace.span) {
    const span = pendingTrace.span as Span;
    for (const [attrKey, attrValue] of Object.entries(request.data)) {
      span.setAttribute(attrKey, attrValue);
    }
  }

  if (request.status && pendingTrace.span) {
    if (request.status === 'ok') {
      pendingTrace.span.setStatus({ code: SPAN_STATUS_OK });
    } else if (request.status === 'cancelled') {
      pendingTrace.span.setStatus({
        code: SPAN_STATUS_ERROR,
        message: 'cancelled',
      });
    } else {
      pendingTrace.span.setStatus({ code: SPAN_STATUS_ERROR });
    }
  }

  const effectiveEnd = getEffectiveEndTime(pendingTrace, timestamp);

  if (name === TraceName.OnboardingJourneyOverall) {
    // Resolved before finishing because the machine-time total needs the
    // journey's capped end time before the span is closed.
    addOpenOnboardingMachineTime(request, effectiveEnd.endTime);
    finalizeOnboardingMachineTime(pendingTrace.span);
  }

  const endTime = finishPendingTrace(key, pendingTrace, effectiveEnd);

  const { request: pendingRequest, startTime } = pendingTrace;
  const duration = endTime - startTime;

  addOnboardingMachineTime(request, duration);

  log('Finished trace', name, id, duration, { request: pendingRequest });
}

/**
 * Create a buffered trace object for start trace requests
 */
function createBufferedStartTrace(
  request: TraceRequest,
  parentTraceName?: string,
): BufferedTrace {
  return {
    type: 'start',
    request: {
      ...request,
      parentContext: undefined, // Remove original parentContext to avoid invalid references
      startTime: request.startTime ?? getPerformanceTimestamp(),
    },
    parentTraceName,
  } as BufferedTrace;
}

/**
 * Create a buffered trace object for end trace requests
 */
function createBufferedEndTrace(request: EndTraceRequest): BufferedTrace {
  return {
    type: 'end',
    request: {
      ...request,
      timestamp: request.timestamp ?? getPerformanceTimestamp(),
    },
  } as BufferedTrace;
}

/**
 * Buffer a trace start call in local memory
 */
export function bufferTraceStartCallLocal(
  request: TraceRequest,
  parentTraceName?: string,
) {
  localBufferedTraces.push(createBufferedStartTrace(request, parentTraceName));
}

/**
 * Buffer a trace end call in local memory
 */
export function bufferTraceEndCallLocal(request: EndTraceRequest) {
  localBufferedTraces.push(createBufferedEndTrace(request));
}

/**
 * Flushes buffered traces to Sentry when consent is given
 */
export async function flushBufferedTraces() {
  const localBufferedTracesCopy = [...localBufferedTraces];

  if (localBufferedTracesCopy.length === 0) {
    return;
  }

  localBufferedTraces.length = 0;
  const activeSpans = new Map<string, Span>();

  for (const bufferedItem of localBufferedTracesCopy) {
    if (bufferedItem.type === 'start') {
      const traceKey = getTraceKey(bufferedItem.request);

      // Get parent if applicable
      let parentSpan: Span | undefined;
      if (bufferedItem.parentTraceName) {
        // Find parent span by iterating through active spans with matching name
        for (const [key, span] of activeSpans.entries()) {
          const [spanName] = key.split(':');
          if (spanName === bufferedItem.parentTraceName) {
            parentSpan = span;
            break;
          }
        }
        parentSpan ??= getTraceContext({
          name: bufferedItem.parentTraceName as TraceName,
        });
      }

      // Replays skip the timeline: it already has these traces at their real times.
      const span = startTrace({
        ...bufferedItem.request,
        parentContext: parentSpan,
      }) as Span;

      if (span) {
        bufferedItem.measurements?.forEach((measurement) => {
          setMeasurement(
            measurement.name,
            measurement.value,
            measurement.unit,
            span,
          );
        });
        activeSpans.set(traceKey, span);
      }
    } else if (bufferedItem.type === 'end') {
      endSentryTrace(bufferedItem.request);
      const traceKey = getTraceKey(bufferedItem.request);
      activeSpans.delete(traceKey);
    }
  }
}

// Cache consent state to avoid async checks in trace functions
// Default to null to indicate not yet loaded (traces will be buffered)
let cachedConsent: boolean | null = null;

/**
 * Check if user has given consent for metrics (for Sentry init).
 * Reads from AnalyticsController's persisted state in FilesystemStorage.
 *
 * This bypasses Engine/Redux because Sentry initializes in index.js before they're available.
 * Follows the same pattern as ControllerStorage.getAllPersistedState() in persistConfig.
 */
export async function hasMetricsConsent(): Promise<boolean> {
  try {
    // Read directly from AnalyticsController's persisted state (same as ControllerStorage does)
    const persistedData = await FilesystemStorage.getItem(
      'persist:AnalyticsController',
    );
    if (persistedData) {
      const parsed = JSON.parse(persistedData);
      // Remove redux-persist metadata and get controller state
      const { _persist, ...controllerState } = parsed;
      if (typeof controllerState?.optedIn === 'boolean') {
        cachedConsent = controllerState.optedIn;
        return controllerState.optedIn;
      }
    }
  } catch {
    // Fall through to legacy storage
  }

  // Fallback: legacy METRICS_OPT_IN (migration 108, may be stale)
  const metricsOptIn = await StorageWrapper.getItem(METRICS_OPT_IN);
  const hasConsent = metricsOptIn === AGREED;
  cachedConsent = hasConsent;
  return hasConsent;
}

/**
 * Get cached consent state synchronously
 * Note: When null, traces are buffered to ensure we don't accidentally send data before consent is checked
 */
export function getCachedConsent(): boolean | null {
  return cachedConsent;
}

/**
 * Update cached consent state
 * @param {boolean} consent - new consent state
 */
export function updateCachedConsent(consent: boolean) {
  cachedConsent = consent;
}

/** Pair buffered start/end machine-time spans before social opt-in discard. */
function harvestBufferedOnboardingMachineTime(): Map<string, number> {
  const openStartsByKey = new Map<string, number>();
  const harvestedByKey = new Map<string, number>();

  for (const bufferedItem of localBufferedTraces) {
    if (bufferedItem.type === 'start') {
      const request = bufferedItem.request as TraceRequest;
      if (!MACHINE_TIME_TRACE_NAMES.has(request.name)) {
        continue;
      }

      openStartsByKey.set(
        getTraceKey(request),
        request.startTime ?? Date.now(),
      );
      continue;
    }

    if (bufferedItem.type !== 'end') {
      continue;
    }

    const request = bufferedItem.request as EndTraceRequest;
    const { timestamp, data } = request;
    if (
      !MACHINE_TIME_TRACE_NAMES.has(request.name) ||
      data?.success === false
    ) {
      continue;
    }

    const key = getTraceKey(request);
    const startTime = openStartsByKey.get(key);
    if (startTime === undefined) {
      continue;
    }

    const duration = (timestamp ?? Date.now()) - startTime;
    openStartsByKey.delete(key);

    if (Number.isFinite(duration)) {
      recordOnboardingMachineTime(request, duration, harvestedByKey);
    }
  }

  return harvestedByKey;
}

/** Apply pending machine time when the journey span is reused after social opt-in. */
export function applyPendingOnboardingMachineTime(): void {
  mergeOnboardingMachineTime(
    onboardingMachineTimeByKey,
    pendingOnboardingMachineTimeByKey,
  );
  pendingOnboardingMachineTimeByKey = new Map();
}

export function _resetOnboardingMachineTimeForTesting(): void {
  onboardingMachineTimeByKey = new Map();
  pendingOnboardingMachineTimeByKey = new Map();
}

export function discardBufferedTraces() {
  mergeOnboardingMachineTime(
    pendingOnboardingMachineTimeByKey,
    harvestBufferedOnboardingMachineTime(),
  );
  localBufferedTraces.length = 0;
}

function getBufferedParentTraceName(request: TraceRequest): string | undefined {
  if (request.parentTraceName) {
    return request.parentTraceName;
  }

  if (request.parentContext && typeof request.parentContext === 'object') {
    const parentSpan = request.parentContext as SentrySpanWithName;
    return parentSpan._name;
  }

  return undefined;
}

function traceCallback<T>(request: TraceRequest, fn: TraceCallback<T>): T {
  const { name } = request;

  if (getCachedConsent() !== true) {
    bufferTraceStartCallLocal(request, getBufferedParentTraceName(request));
    const result = fn(undefined);
    bufferTraceEndCallLocal({
      name: request.name,
      id: request.id,
    });
    return result;
  }

  const callback = (span: Span | undefined) => {
    log('Starting trace', name, request);

    const start = Date.now();
    let error: unknown;

    if (span) {
      initSpan(span, request);
    }

    return tryCatchMaybePromise<T>(
      () => fn(span),
      (currentError) => {
        error = currentError;
        throw currentError;
      },
      () => {
        const end = Date.now();
        const duration = end - start;

        log('Finished trace', name, duration, { error, request });
      },
    ) as T;
  };

  return startSpan(request, (spanOptions) =>
    sentryStartSpan(spanOptions, callback),
  );
}

function startTrace(request: TraceRequest): TraceContext {
  const { name, startTime: requestStartTime } = request;
  const startTime = requestStartTime ?? getPerformanceTimestamp();
  const id = getTraceId(request);

  if (name === TraceName.OnboardingJourneyOverall) {
    onboardingMachineTimeByKey = new Map(pendingOnboardingMachineTimeByKey);
    pendingOnboardingMachineTimeByKey = new Map();
    onboardingAccountType = undefined;
    rememberOnboardingAccountType(request.tags);
    rememberOnboardingAccountType(request.data);
  }

  if (getCachedConsent() !== true) {
    bufferTraceStartCallLocal(request, getBufferedParentTraceName(request));
    return undefined;
  }

  const callback = (span: Span | undefined) => {
    const end = (timestamp?: number) => {
      if (span?.end !== undefined) {
        span?.end(timestamp ?? getPerformanceTimestamp());
      }
    };

    if (span) {
      initSpan(span, request);
    }

    const key = getTraceKey(request);

    // Duplicate key: safely finish the previous span with a capped timestamp
    // and clear its timeout before registering the new trace, so the previous
    // cleanup timer can never delete or interfere with the newer trace.
    const previousTrace = tracesByKey.get(key);
    if (previousTrace) {
      log('Replacing pending trace with duplicate key', name, id);
      finishPendingTrace(key, previousTrace);
    }

    const maxLifetimeMs = request.maxLifetimeMs ?? TRACES_CLEANUP_INTERVAL;
    const timeoutId = setTimeout(() => {
      // Defensive identity check: a stale timer must never touch a newer
      // trace registered under the same key.
      if (tracesByKey.get(key)?.end !== end) {
        return;
      }

      log('Trace cleanup due to timeout', name, id);
      markSpanTimedOut(span);
      // The timer only fires at or after the maximum lifetime (possibly hours
      // late when the app was backgrounded), so record the capped timestamp
      // rather than the current time.
      end(startTime + maxLifetimeMs);
      tracesByKey.delete(key);
    }, maxLifetimeMs);

    const pendingTrace: PendingTrace = {
      end,
      maxLifetimeMs,
      request,
      startTime,
      timeoutId,
      span,
    };

    tracesByKey.set(key, pendingTrace);

    log('Started trace', name, id, request);

    return span;
  };

  // Pass the resolved epoch-ms startTime so start/end share one clock. Omitting
  // it lets Sentry pick wall-clock start while endTrace still passes our
  // performance-based stamp — when timeOrigin is broken that pair is invalid
  // and Sentry silently drops the transaction.
  return startSpan({ ...request, startTime }, (spanOptions) =>
    startSpanManual(spanOptions, callback),
  );
}

function startSpan<T>(
  request: TraceRequest,
  callback: (spanOptions: StartSpanOptions) => T,
) {
  const { name, parentContext, startTime, op, forceTransaction } = request;
  const parentSpan = (parentContext ?? null) as Span | null;

  const spanOptions: StartSpanOptions = {
    attributes: getSpanAttributes(request),
    name,
    op: op || OP_DEFAULT,
    parentSpan,
    startTime,
    forceTransaction,
  };

  return withIsolationScope(() => {
    if (forceTransaction && !parentSpan) {
      return startNewTrace(() => callback(spanOptions));
    }

    return callback(spanOptions);
  }) as T;
}

function getTraceId(request: TraceRequest | EndTraceRequest) {
  return request.id ?? ID_DEFAULT;
}

function getTraceKey(request: TraceRequest | EndTraceRequest) {
  const { name } = request;
  const id = getTraceId(request);

  return [name, id].join(':');
}

/**
 * Initialise the Sentry span created for each trace.
 * Includes setting all numeric tags as measurements so they can be queried numerically in Sentry.
 *
 * @param _span - The Sentry span to initialise.
 * @param request - The trace request.
 */
function initSpan(_span: Span, request: TraceRequest) {
  const tags = request.tags ?? {};

  for (const [key, value] of Object.entries(tags)) {
    if (typeof value === 'number') {
      setMeasurement(key, value, 'none');
    }
  }
}

/**
 * Absolute timestamp in milliseconds since the Unix epoch.
 *
 * Used as Sentry `startTime` / `span.end(timestamp)`. The SDK converts values
 * `> 9999999999` from ms → seconds; smaller values are treated as seconds as-is.
 * On some React Native Android builds `performance.timeOrigin` is `0`, so
 * `timeOrigin + now` is only a few million (uptime ms) and gets misread as
 * "seconds since 1970" — Sentry then silently drops the transaction. Fall back
 * to `Date.now()` whenever the performance clock is not a plausible epoch ms.
 *
 * Callers that pass `startTime` into {@link trace} must use this function so
 * start and end share one clock.
 */
export function getPerformanceTimestamp(): number {
  const performanceMs = performance.timeOrigin + performance.now();
  // Any real epoch-ms timestamp for MetaMask is well above 1e11 (≈ 1973).
  if (!Number.isFinite(performanceMs) || performanceMs < 1e11) {
    return Date.now();
  }
  return performanceMs;
}

/**
 * Offset that converts a raw `performance.now()` mark into the clock
 * {@link getPerformanceTimestamp} returns: `mark + offset`.
 *
 * Read it when the span is created and reuse the converted values for its
 * children. The monotonic clock stops while the device sleeps, so an offset
 * read earlier can be off by the whole sleep.
 */
export function getPerformanceTimestampOffset(): number {
  return getPerformanceTimestamp() - performance.now();
}

/**
 * Current time on the runtime's own performance clock, or `undefined` when the
 * runtime cannot add entries to its performance timeline.
 *
 * Uses the global `performance` and `console` rather than
 * `react-native-performance`, whose marks stay in JS and never reach React
 * Native's tracer.
 */
function getTimelineNow(): number | undefined {
  try {
    if (typeof globalThis.console?.timeStamp !== 'function') {
      return undefined;
    }
    const now = globalThis.performance?.now();
    return Number.isFinite(now) ? now : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Add a finished trace to the performance timeline, named by its trace name,
 * on the "MetaMask › Traces" track. `console.timeStamp` returns at once unless
 * a performance recording is running and keeps nothing in memory. Never
 * throws, so the timeline can never break a trace.
 *
 * The entry spans the calls themselves; a `startTime` or `timestamp` override
 * applies to Sentry only.
 *
 * @param name - The trace name, used as the entry's label.
 * @param start - When the trace started, from {@link getTimelineNow}.
 * @param failed - Whether the trace ended in an error.
 */
function addTimelineEntry(name: TraceName, start: number, failed: boolean) {
  try {
    const end = globalThis.performance.now();
    (globalThis.console as unknown as TimelineConsole).timeStamp(
      name,
      start,
      end,
      TIMELINE_TRACK,
      TIMELINE_TRACK_GROUP,
      failed ? 'error' : 'tertiary',
    );
  } catch {
    // The timeline is a development aid; a failure here must not reach the caller.
  }
}

/**
 * Remember when a manual trace started, for its timeline entry. A trace
 * started again under the same key ends the previous entry, as it does the
 * previous span.
 *
 * @param request - The trace request being started.
 */
function startTimelineEntry(request: TraceRequest) {
  const start = getTimelineNow();
  if (start === undefined) {
    return;
  }

  const key = getTraceKey(request);
  const previousStart = timelineStartByKey.get(key);
  if (previousStart !== undefined) {
    timelineStartByKey.delete(key);
    addTimelineEntry(request.name, previousStart, false);
  }

  timelineStartByKey.set(key, start);
  if (timelineStartByKey.size > TIMELINE_MAX_OPEN_TRACES) {
    const oldestKey = timelineStartByKey.keys().next().value;
    if (oldestKey !== undefined) {
      timelineStartByKey.delete(oldestKey);
    }
  }
}

/**
 * Add a manual trace to the timeline as it ends.
 *
 * @param request - The request ending the trace.
 */
function endTimelineEntry(request: EndTraceRequest) {
  const key = getTraceKey(request);
  const start = timelineStartByKey.get(key);
  if (start === undefined) {
    return;
  }

  timelineStartByKey.delete(key);
  addTimelineEntry(request.name, start, request.status === 'error');
}

function tryCatchMaybePromise<T>(
  tryFn: () => T,
  catchFn: (error: unknown) => void,
  finallyFn: () => void,
): T | undefined {
  let isPromise = false;

  try {
    const result = tryFn() as T;

    if (result instanceof Promise) {
      isPromise = true;
      return result.catch(catchFn).finally(finallyFn) as T;
    }

    return result;
  } catch (error) {
    if (!isPromise) {
      catchFn(error);
    }
  } finally {
    if (!isPromise) {
      finallyFn();
    }
  }

  return undefined;
}
