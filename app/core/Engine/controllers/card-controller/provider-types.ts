import type { CaipChainId } from '@metamask/utils';
import type { Json } from '@metamask/type-utils';
import type { ImmersveFundingSourceType } from '../../../../selectors/featureFlagController/card/types';
import {
  CardStatus,
  CardType,
  CardWalletExternalPriorityResponse,
  DelegationSettingsResponse,
  type UserResponse,
} from '../../../../components/UI/Card/types';

import type {
  ConfirmedMoneyAccountApproval,
  MoneyAccountAllowanceReading,
  MoneyAccountApprovalTarget,
} from './utils/moneyAccountVaultApprovals';

export { CardStatus, CardType };
export type { UserResponse };
export type {
  ConfirmedMoneyAccountApproval,
  MoneyAccountAllowanceReading,
  MoneyAccountApprovalTarget,
};

// -- Provider Errors --

export enum CardProviderErrorCode {
  InvalidCredentials = 'invalid_credentials',
  AccountDisabled = 'account_disabled',
  InvalidOtp = 'invalid_otp',
  Conflict = 'conflict',
  Forbidden = 'forbidden',
  NotFound = 'not_found',
  NoCard = 'no_card',
  InvalidRequest = 'invalid_request',
  ServerError = 'server_error',
  Timeout = 'timeout',
  Network = 'network',
  Unknown = 'unknown',
  /** Full phone or email did not match a verified MFA option. */
  MfaDestinationMismatch = 'mfa_destination_mismatch',
  /** Login challenge or MFA code can no longer continue. Start sign-in again. */
  AuthRestartRequired = 'auth_restart_required',
}

export class CardProviderError extends Error {
  readonly code: CardProviderErrorCode;
  readonly statusCode?: number;
  readonly errorCode?: string;

  constructor(
    code: CardProviderErrorCode,
    message: string,
    statusCode?: number,
    errorCode?: string,
  ) {
    super(message);
    this.name = 'CardProviderError';
    this.code = code;
    this.statusCode = statusCode;
    this.errorCode = errorCode;
  }
}

export function isCardAuthTokenError(error: unknown): boolean {
  const statusCode = (error as { statusCode?: unknown }).statusCode;
  return error instanceof Error && statusCode === 401;
}

export class CardLinkageInProgressError extends Error {
  constructor(
    message = 'A Money Account to Card linkage is already in progress',
  ) {
    super(message);
    this.name = 'CardLinkageInProgressError';
  }
}

export class CardRedeemWithdrawalInProgressError extends Error {
  constructor(message = 'A Card redeem withdrawal is already in progress') {
    super(message);
    this.name = 'CardRedeemWithdrawalInProgressError';
  }
}

/** Shared redeemable wallet response (credit refund balance / mUSD Back). */
export type RedeemWalletMode = 'credit' | 'cashback';

export interface RedeemWalletResponse {
  id: string;
  balance: string;
  currency: string;
  isWithdrawable: boolean;
  type: string;
}

export interface RedeemWithdrawEstimationResponse {
  wei: string;
  eth: string;
  price: string;
  network: string;
}

export interface RedeemWithdrawParams {
  amount: string;
}

export interface RedeemWithdrawResponse {
  txHash: string;
}

// -- Provider Identity --

export const CardProviderIds = {
  Baanx: 'baanx',
  Immersve: 'immersve',
} as const;

export type CardProviderId =
  (typeof CardProviderIds)[keyof typeof CardProviderIds];

export type CardAuthMethod = 'email_password' | 'siwe';

export type CardAccountLookupResult = 'found' | 'not_found' | 'unknown';

export interface CardSignInOption {
  providerId: CardProviderId;
  method: CardAuthMethod;
}

export type CardSignInLinkStatus = 'started' | 'completed' | 'linked';

export type CardSignInLinkStage = 'identity' | 'spending';

export interface CardSignInLink {
  providerId: CardProviderId;
  status: CardSignInLinkStatus;
  address: string;
  providerUserId?: string;
  stage?: CardSignInLinkStage;
  updatedAt: number;
}

export type CardSignInResolution =
  | {
      kind: 'wallet';
      option: CardSignInOption;
      address: string;
      source: 'record' | 'lookup' | 'card_link';
    }
  | {
      kind: 'wallet_account_missing';
      option: CardSignInOption;
      address: string;
    }
  | {
      kind: 'resume';
      option: CardSignInOption;
      address: string;
      stage: CardSignInLinkStage | null;
    }
  | { kind: 'email'; option: CardSignInOption }
  | {
      kind: 'unresolved';
      options: CardSignInOption[];
      reason: 'no_match' | 'check_failed';
    };

export interface CardInitiateAuthOptions {
  address?: string;
  autoSignup?: boolean;
}

// -- Auth Tokens --

export interface CardAuthTokens {
  accessToken: string;
  refreshToken?: string;
  accessTokenExpiresAt: number;
  refreshTokenExpiresAt?: number;
  location: string;
  /** Stable user identifier issued by the active card provider. */
  providerUserId?: string;
  cardholderAccountId?: string;
  accountAddress?: string;
  keyringId?: string;
  /** MetaMask profile the session was signed in under (card-link bearer `sub`). */
  profileId?: string;
}

export type AuthTokenValidity = 'valid' | 'needs_refresh' | 'expired';

export interface CardAuthResult {
  done: boolean;
  tokenSet?: CardAuthTokens;
  nextStep?: CardAuthStep;
  /**
   * Login id from an MFA step response. The controller uses it for the next
   * post when the provider issues a new id per step.
   */
  nextSessionId?: string;
  onboardingRequired?: {
    sessionId: string;
    phase: string;
  };
}

// -- Auth Flow --

export type CardOtpMode = 'SMS' | 'TOTP';

export type CardMfaMethod = 'phone' | 'email';

export interface CardMfaOption {
  method: CardMfaMethod;
  /** Provider-masked contact, for example "+64 *****1234" or "j***@example.com". */
  maskedDestination: string;
}

export type CardAuthStep =
  | { type: 'email_password' }
  | { type: 'otp'; destination: string; mode?: CardOtpMode }
  | { type: 'siwe'; message: string }
  | { type: 'mfa_select'; options: CardMfaOption[] }
  | {
      type: 'mfa_code';
      method: CardMfaMethod;
      maskedDestination: string;
      /** Epoch ms when the one-time code expires, or null when the provider omits it. */
      expiresAt: number | null;
    }
  | { type: 'complete' };

export interface CardAuthSession {
  id: string;
  currentStep: CardAuthStep;
  _metadata: Record<string, unknown>;
}

export type CardCredentials =
  | {
      type: 'email_password';
      email: string;
      password: string;
      otpCode?: string;
    }
  | {
      type: 'email_code';
      email: string;
      code: string;
      otpCode?: string;
    }
  | { type: 'siwe'; signature: string }
  | { type: 'mfa_method'; method: CardMfaMethod; destination: string }
  | { type: 'mfa_code'; code: string };

// -- Capabilities --

export type CardOnboardingCapability =
  | { type: 'steps'; steps: string[]; kycProvider: string | null }
  | { type: 'webview'; url: string }
  | { type: 'none' };

export interface CardProviderCapabilities {
  authMethod: CardAuthMethod;
  supportsOTP: boolean;
  supportsFundingApproval: boolean;
  supportsFundingLimits: boolean;
  fundingChains: CaipChainId[];
  supportsFreeze: boolean;
  pushProvisioning: { applePay: boolean; googlePay: boolean };
  onboarding: CardOnboardingCapability;
  supportsPinView: boolean;
  supportsPinSet: boolean;
  supportsCashback: boolean;
  supportsCredit: boolean;
  supportsSensitiveDetailsView: boolean;
  supportsTravel: boolean;
  supportsTransactionHistory: boolean;
  supportsContactDetails: boolean;
  supportsMoneyAccountLinking: boolean;
  /**
   * True when linking a Money account spends the Veda token described by
   * persisted delegation settings. Baanx refetches those settings when the
   * token is missing. Providers that ignore them leave this false so a
   * home-data fetch cannot block the link.
   */
  usesMoneyAccountDelegationSettings: boolean;
  /**
   * True when card home data includes a Baanx-style `verificationStatus`.
   * Providers that verify through their own flow (Immersve spending
   * prerequisites) leave this false.
   */
  reportsVerificationStatus: boolean;
}

// -- Funding Asset (provider-agnostic) --

export enum FundingAssetStatus {
  Active = 'active',
  Limited = 'limited',
  Inactive = 'inactive',
}

export interface CardFundingAsset {
  symbol: string;
  name: string;
  address: string;
  walletAddress: string;
  decimals: number;
  chainId: CaipChainId;
  spendableBalance: string;
  spendingCap: string;
  originalSpendingCap?: string;
  priority: number;
  status: FundingAssetStatus;
  stagingTokenAddress?: string;
  externalId?: number;
  delegationContract?: string;
  assumeUsdParity?: boolean;
  /**
   * Immersve funding channel source. Set only by ImmersveProvider, from the
   * channel that matches the funding source's own id.
   */
  fundingSourceType?: ImmersveFundingSourceType;
}

// -- Card Details --

export interface CardDetails {
  id: string;
  status: CardStatus;
  type: CardType;
  lastFour: string;
  holderName?: string;
  isFreezable?: boolean;
  /** ISO region code from Immersve LIST/detail (e.g. "GB"). */
  regionCode?: string;
  /** False when the card is issued without a PIN, e.g. Baanx virtual cards outside the US. */
  hasPin?: boolean;
}

export interface CardSecureViewParams {
  customCss?: Record<string, string>;
}

export interface CardSecureView {
  url: string;
  token: string;
}

/**
 * Result of POST /v1/card/details/token.
 * `hostedPageUrl` and `imageUrl` share one single-use token when both are set,
 * so callers open only the hosted page.
 */
export interface CardDetailsView {
  token: string;
  imageUrl?: string;
  hostedPageUrl?: string;
}

export interface CardSensitiveDetails {
  pan: string;
  cvv2: string;
  expiry: string;
  embossedName: string;
}

// -- Account --

export interface CardShippingAddress {
  line1: string;
  line2?: string;
  city: string;
  state?: string;
  postalCode: string;
  country: string;
}

export interface CardAccountStatus {
  verificationStatus: string | null;
  holderName: string | null;
  shippingAddress: CardShippingAddress | null;
  countryOfResidence: string | null;
  usState: string | null;
  createdAt: string | null;
}

// -- Alerts & Actions --

export type CardAlertType =
  | 'kyc_pending'
  | 'card_provisioning'
  /** Cardholder zeroed their on-chain allowance; the card needs re-approval. */
  | 'allowance_revoked'
  /** Cardholder has a card, but Immersve asks them to verify their identity again. */
  | 'kyc_action_required'
  | 'close_to_spending_limit'
  | 'limited_allowance';

export interface CardAlertAction {
  type: 'navigate';
  route: string;
  params?: Record<string, Json>;
}

export interface CardAlert {
  type: CardAlertType;
  dismissable: boolean;
  action?: CardAlertAction;
}

export type CardAction =
  | { type: 'add_funds'; enabled: boolean }
  | { type: 'enable_card' };

// -- Card Home Data --

export interface CardWalletProvisioningInfo {
  eligible: boolean;
  cardholderName: string;
  lastFour: string;
  network: 'MASTERCARD';
  /** Opaque issuer id. Immersve seriesId. Absent for Baanx. */
  primaryAccountIdentifier?: string;
  /** ISO 3166-1 alpha-2 country the provisioning flag is resolved against. */
  countryCode?: string;
  /**
   * Baanx `UserResponse.cardProvider`. Not a persisted field of its own:
   * it rides on the home payload and is re-read on the next Card Home fetch.
   * Absent for Immersve and when the user response omits it.
   */
  cardProcessor?: string;
}

export interface CardHomeData {
  primaryFundingAsset: CardFundingAsset | null;
  fundingAssets: CardFundingAsset[];
  availableFundingAssets: CardFundingAsset[];
  card: CardDetails | null;
  account: CardAccountStatus | null;
  walletProvisioning: CardWalletProvisioningInfo | null;
  alerts: CardAlert[];
  actions: CardAction[];
  delegationSettings: DelegationSettingsResponse | null;
  externalWalletPriority?: CardWalletExternalPriorityResponse[];
  /** Region for support routing. Not account.countryOfResidence, which drives residency geo-blocking. */
  supportRegion?: string | null;
}

export function emptyCardHomeData(): CardHomeData {
  return {
    primaryFundingAsset: null,
    fundingAssets: [],
    availableFundingAssets: [],
    card: null,
    account: null,
    walletProvisioning: null,
    alerts: [],
    actions: [],
    delegationSettings: null,
    supportRegion: null,
  };
}

// -- Funding --

export interface FundingApprovalParams {
  address: string;
  amount: string;
  currency: string;
  network: string;
  txHash: string;
  sigHash: string;
  sigMessage: string;
  token: string;
}

/** Response from initiating a delegation session (GET `/v1/delegation/token`). */
export interface DelegationChallengeResponse {
  delegationToken: string;
  nonce: string;
  expiresAt: string;
}

/**
 * Provider-specific bag carried from {@link ICardProvider.prepareMoneyAccountLink}
 * to {@link ICardProvider.completeMoneyAccountLink}. When `signatureMessage`
 * is set, the controller SIWE-signs it before the approve and passes `sigHash`
 * back on completion.
 */
export interface MoneyAccountLinkContext {
  signatureMessage?: string;
  delegationToken?: string;
  network?: string;
  currency?: string;
  fundingSourceId?: string;
  /** Currencies that may be reported. Post order is veda, then pvmusd. */
  approvalTokens?: {
    currency: 'veda' | 'pvmusd';
    tokenAddress: string;
    vault: 'standard' | 'premium';
  }[];
  fundedVault?: 'standard' | 'premium';
  /**
   * The card was linked before Orange. Only the premium approval is required.
   */
  linkedCard?: boolean;
}

export interface MoneyAccountLinkPreparation {
  tokenAddress: string;
  spender: string;
  decimals: number;
  caipChainId: CaipChainId;
  context: MoneyAccountLinkContext;
  /**
   * Both vault approvals. Absent means the single token above, which is the
   * existing Baanx and Immersve link.
   */
  approvals?: MoneyAccountApprovalTarget[];
  /**
   * `atomic` sends every still-missing approval in one sponsored transaction.
   * Absent or `sequential` submits one approval at a time.
   */
  approvalBatch?: 'sequential' | 'atomic';
}

export interface PrepareMoneyAccountLinkParams {
  moneyAccountAddress: string;
  amountHuman: string;
  delegationSettings?: DelegationSettingsResponse | null;
  /**
   * Configured vault tokens. A missing address, a mismatch, or a different
   * chain defers a dual approval.
   */
  expectedVaultTokens?: {
    standard?: string;
    premium?: string;
    chainId?: string;
    premiumChainId?: string;
  };
  /** Ask for both vault approvals. Providers without a second token ignore it. */
  approveBothVaults?: boolean;
  /** Vault that should become the card's initial funding source. */
  fundedVault?: 'standard' | 'premium';
  /** The card is already linked. Its funding source and card stay as they are. */
  linkedCard?: boolean;
}

export interface CompleteMoneyAccountLinkParams {
  moneyAccountAddress: string;
  amountHuman: string;
  txHash: string;
  sigHash?: string;
  context: MoneyAccountLinkContext;
  confirmedApprovals?: ConfirmedMoneyAccountApproval[];
  /** Signs a fresh delegation message. Dual reports need one signature each. */
  signMessage?: (message: string) => Promise<string>;
}

// -- Cashback --

export type CashbackWalletResponse = RedeemWalletResponse;

export type CashbackWithdrawEstimationResponse =
  RedeemWithdrawEstimationResponse;

export type CashbackWithdrawParams = RedeemWithdrawParams;

export type CashbackWithdrawResponse = RedeemWithdrawResponse;

// -- Credit --

export type CreditWalletResponse = RedeemWalletResponse;

export type CreditWithdrawEstimationResponse = RedeemWithdrawEstimationResponse;

export type CreditWithdrawParams = RedeemWithdrawParams;

export type CreditWithdrawResponse = RedeemWithdrawResponse;

// -- Push Provisioning --

export interface GoogleWalletProvisioningResponse {
  opaquePaymentCard: string;
}

export interface ApplePayProvisioningParams {
  /** Base64, as delivered by PassKit. */
  nonce: string;
  /** Base64. */
  nonceSignature: string;
  /** Base64 certificate chain, leaf first. */
  certificates: string[];
}

export interface ApplePayProvisioningResponse {
  encryptedPassData: string;
  activationData: string;
  ephemeralPublicKey: string;
}

// -- Onboarding --

export interface OnboardingStep {
  type: string;
  data: Record<string, unknown>;
  country: string;
  sessionId?: string;
}

export interface OnboardingStepResult {
  success: boolean;
  data?: Record<string, unknown>;
  error?: string;
}

export interface RegistrationSettings {
  countries: string[];
  data: Record<string, unknown>;
}

export interface RegistrationStatus {
  status: string;
  verificationState?: string;
  data?: Record<string, unknown>;
}

export interface CardContactDetails {
  email?: string;
  phone?: string;
}

export interface CardFundingSourceResult {
  id: string;
  network?: string;
  balance?: string;
  balanceCurrency?: string;
  fundingChannelId?: string;
  /** On-chain address Immersve debits, when the provider reports one. */
  fundingAddress?: string;
}

export type CardPrerequisiteStage = 'funding' | 'kyc' | 'aml';
export type CardPrerequisiteStatus =
  | 'action-required'
  | 'pending'
  | 'ok'
  | 'blocked';

export type CardKycCtaHint =
  | 'KYC_NOT_STARTED'
  | 'KYC_NOT_COMPLETED'
  | 'KYC_INFORMATION_NEEDED'
  | 'KYC_EXPIRING';

export interface CardSmartContractWriteParams {
  abi: unknown[];
  contractAddress: string;
  method: string;
  params: Record<string, string>;
}

export interface CardSpendingPrerequisite {
  stage: CardPrerequisiteStage;
  status: CardPrerequisiteStatus;
  actionType?: string;
  type?: string;
  ctaHint?: CardKycCtaHint;
  params?: Record<string, unknown>;
}

export interface CardSpendingPrerequisitesResult {
  prerequisites: CardSpendingPrerequisite[];
}

export interface CardSpendingPrerequisitesParams {
  kycRegion?: string;
  kycRedirectUrl?: string;
}

export interface CardCreateResult {
  cardId: string;
}

// -- Transactions --

export enum CardTransactionStatus {
  Pending = 'pending',
  Completed = 'completed',
  Failed = 'failed',
  Reversed = 'reversed',
}

export enum CardTransactionType {
  Purchase = 'purchase',
  Refund = 'refund',
  Withdrawal = 'withdrawal',
  Deposit = 'deposit',
  Transfer = 'transfer',
  Adjustment = 'adjustment',
}

export enum CardMerchantCategory {
  Subscriptions = 'subscriptions',
  Food = 'food',
  Travel = 'travel',
  Entertainment = 'entertainment',
  Health = 'health',
  Atm = 'atm',
  Utilities = 'utilities',
  Misc = 'misc',
}

export interface CardTransactionAmount {
  /** Decimal string, e.g. "0.79". */
  value: string;
  /** ISO currency code, e.g. "EUR". */
  currency: string;
}

export interface CardTransactionMerchant {
  name: string;
  city?: string;
  countryCode?: string;
  id?: string;
  mcc?: string;
  category?: CardMerchantCategory;
}

/**
 * A crypto wallet debit that funded (settled) a card transaction. `txHash`
 * is the on-chain settlement hash, present for successful transactions —
 * consumers can use it to match/enrich Accounts API rows.
 */
export interface CardTransactionFundingSource {
  txHash?: string;
  /** Wallet address that funded the transaction. */
  walletAddress?: string;
  network?: string;
  chainId?: CaipChainId;
  amount?: string;
  currency?: string;
  fees?: string;
  swapFee?: string;
}

export interface CardTransaction {
  id: string;
  providerId: CardProviderId;
  /** Epoch ms. */
  timestamp: number;
  /** Epoch ms when the provider finished processing, when available. */
  processedAt?: number;
  status: CardTransactionStatus;
  type: CardTransactionType;
  isDebit: boolean;
  /** Amount charged to the card, in the card's currency. */
  billingAmount: CardTransactionAmount;
  /** Merchant-side amount when it differs from the billing currency. */
  originalAmount?: CardTransactionAmount;
  feeAmount?: CardTransactionAmount;
  conversionRate?: string;
  merchant?: CardTransactionMerchant;
  /** Raw provider description (e.g. unparsed merchant name + location). */
  description?: string;
  /** Provider-side transaction reference. */
  reference?: string;
  cardLastFour?: string;
  declineReason?: { code?: string; message?: string };
  fundingSources: CardTransactionFundingSource[];
}

export interface CardTransactionDetails extends CardTransaction {
  cardFirstSix?: string;
  securityChallengeOutcome?: string;
  relatedTransactionId?: string;
}

/** Opaque pagination cursor; only meaningful to the provider that issued it. */
export type CardTransactionCursor = string;

export interface CardTransactionListParams {
  limit?: number;
  cursor?: CardTransactionCursor;
  /** Epoch ms. Must be paired with `toDate`. */
  fromDate?: number;
  /** Epoch ms. Must be paired with `fromDate`. */
  toDate?: number;
}

export interface CardTransactionPage {
  items: CardTransaction[];
  /** Absent when there are no further pages. */
  nextCursor?: CardTransactionCursor;
}

// -- Provider Interface --

export interface ICardProvider {
  readonly id: CardProviderId;
  readonly capabilities: CardProviderCapabilities;

  initiateAuth(
    country: string,
    options?: CardInitiateAuthOptions,
  ): Promise<CardAuthSession>;
  lookupAccount?(address: string): Promise<CardAccountLookupResult>;
  submitCredentials(
    session: CardAuthSession,
    credentials: CardCredentials,
  ): Promise<CardAuthResult>;
  requestEmailLoginCode?(email: string): Promise<void>;
  executeStepAction?(session: CardAuthSession): Promise<void>;
  refreshTokens(tokens: CardAuthTokens): Promise<CardAuthTokens>;
  validateTokens(tokens: CardAuthTokens): AuthTokenValidity;
  logout(tokens: CardAuthTokens): Promise<void>;
  getCardHomeData(
    address: string,
    tokens: CardAuthTokens,
  ): Promise<CardHomeData>;

  getCardDetails(tokens: CardAuthTokens): Promise<CardDetails>;
  freezeCard(cardId: string, tokens: CardAuthTokens): Promise<void>;
  unfreezeCard(cardId: string, tokens: CardAuthTokens): Promise<void>;
  getCardDetailsView?(
    tokens: CardAuthTokens,
    params: CardSecureViewParams,
  ): Promise<CardDetailsView>;
  getCardPinView?(
    tokens: CardAuthTokens,
    params: CardSecureViewParams,
  ): Promise<CardSecureView>;
  setCardPin?(
    cardId: string,
    newPin: string,
    tokens: CardAuthTokens,
  ): Promise<void>;
  getCardSensitiveDetails?(
    tokens: CardAuthTokens,
  ): Promise<CardSensitiveDetails>;

  updateAssetPriority?(
    asset: CardFundingAsset,
    allAssets: CardFundingAsset[],
    tokens: CardAuthTokens,
  ): Promise<void>;
  fetchDelegationChallenge?(
    params: { network: string; address: string; faucet?: boolean },
    tokens: CardAuthTokens,
  ): Promise<DelegationChallengeResponse>;
  generateCardDelegationSignatureMessage?(params: {
    network: string;
    address: string;
    nonce: string;
    caipChainId?: string;
  }): string;
  approveFunding?(
    params: FundingApprovalParams,
    tokens: CardAuthTokens,
  ): Promise<void>;
  /**
   * Resolves the token, spender, and chain for a Money account card link,
   * plus any provider work that must happen before the sponsored approve.
   */
  prepareMoneyAccountLink?(
    params: PrepareMoneyAccountLinkParams,
    tokens: CardAuthTokens,
  ): Promise<MoneyAccountLinkPreparation>;
  /** Registers the confirmed approve with the provider (and creates a card when ready). */
  completeMoneyAccountLink?(
    params: CompleteMoneyAccountLinkParams,
    tokens: CardAuthTokens,
  ): Promise<void>;

  getCashbackWallet?(tokens: CardAuthTokens): Promise<CashbackWalletResponse>;
  getCashbackWithdrawEstimation?(
    tokens: CardAuthTokens,
  ): Promise<CashbackWithdrawEstimationResponse>;
  withdrawCashback?(
    params: CashbackWithdrawParams,
    tokens: CardAuthTokens,
  ): Promise<CashbackWithdrawResponse>;

  getCreditWallet?(tokens: CardAuthTokens): Promise<CreditWalletResponse>;
  getCreditWithdrawEstimation?(
    tokens: CardAuthTokens,
  ): Promise<CreditWithdrawEstimationResponse>;
  withdrawCredit?(
    params: CreditWithdrawParams,
    tokens: CardAuthTokens,
  ): Promise<CreditWithdrawResponse>;

  createGoogleWalletProvisioningRequest?(
    tokens: CardAuthTokens,
  ): Promise<GoogleWalletProvisioningResponse>;
  createApplePayProvisioningRequest?(
    params: ApplePayProvisioningParams,
    tokens: CardAuthTokens,
  ): Promise<ApplePayProvisioningResponse>;

  getRegistrationSettings?(country: string): Promise<RegistrationSettings>;
  getRegistrationStatus?(
    sessionId: string,
    country: string,
  ): Promise<RegistrationStatus>;
  submitOnboardingStep?(step: OnboardingStep): Promise<OnboardingStepResult>;

  /**
   * Finds or creates the funding source for a Money account address on the
   * provider's current channel.
   */
  resolveMoneyAccountFundingSource?(
    moneyAccountAddress: string,
    tokens: CardAuthTokens,
    options?: {
      existingId?: string;
      fundingChannelId?: string;
      explicitVault?: boolean;
      /** Creates or reuses this vault. A verified existing id still wins. */
      fundedVault?: 'standard' | 'premium';
      /** Reuse a verified or sole owned source. Never create one. */
      reuseOnly?: boolean;
    },
  ): Promise<CardFundingSourceResult>;
  readMoneyAccountApprovalAllowances?(
    owner: string,
    targets: MoneyAccountApprovalTarget[],
  ): Promise<MoneyAccountAllowanceReading[]>;
  /**
   * Allowances Exodus already lists for this Money Account address.
   * Other accounts that share a currency are not included.
   */
  listedMoneyAccountAllowances?(
    address: string,
    tokens: CardAuthTokens,
  ): Promise<{ currency: string; allowance: string }[]>;
  createFundingSource?(
    tokens: CardAuthTokens,
  ): Promise<CardFundingSourceResult>;
  getFundingSources?(
    tokens: CardAuthTokens,
  ): Promise<CardFundingSourceResult[]>;
  getContactDetails?(tokens: CardAuthTokens): Promise<CardContactDetails>;
  patchContactDetails?(
    details: CardContactDetails,
    tokens: CardAuthTokens,
  ): Promise<void>;
  getUserDetails?(tokens: CardAuthTokens): Promise<UserResponse>;
  requestAccountClosure?(tokens: CardAuthTokens): Promise<void>;
  getSpendingPrerequisites?(
    fundingSourceId: string,
    params: CardSpendingPrerequisitesParams,
    tokens: CardAuthTokens,
  ): Promise<CardSpendingPrerequisitesResult>;
  createCard?(
    fundingSourceId: string,
    tokens: CardAuthTokens,
  ): Promise<CardCreateResult>;

  listTransactions?(
    params: CardTransactionListParams,
    tokens: CardAuthTokens,
  ): Promise<CardTransactionPage>;
  getTransaction?(
    id: string,
    tokens: CardAuthTokens,
  ): Promise<CardTransactionDetails>;
}
