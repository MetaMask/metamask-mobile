import type { Messenger } from '@metamask/messenger';
import type {
  ControllerGetStateAction,
  ControllerStateChangeEvent,
} from '@metamask/base-controller';
import type { Quote, QuoteResponse } from '@metamask/bridge-controller';
import type { RewardsMoneyControllerMethodActions } from './RewardsMoneyController-method-action-types';

export const REWARDS_MONEY_CONTROLLER_NAME = 'RewardsMoneyController' as const;

/** mUSD is fixed at 6 decimals. A constant, never part of the payload. */
export const MUSD_DECIMALS = 6;

/** A relationship the caller holds. Empty `roles` means none of these. */
export type ReferralRole =
  | 'REFERRER'
  | 'REFEREE'
  | 'CASHBACK_EXPERIMENT'
  | 'COPY_TRADING';

/**
 * The screen `roles` maps to. A referrer wins over a referee. An empty role
 * list is `NONE` unless the server flag forces `REFEREE`.
 */
export type ReferralVariant = 'REFERRER' | 'REFEREE' | 'NONE';

export type ReferralCodeStatus = 'ACTIVE' | 'PAUSED';

export type ReferralUserType = 'KOL' | 'REGULAR';

export type ReferralUserStatus = 'ACTIVE' | 'PAUSED';

export type EarningOriginType =
  | 'SWAPS_FEE_CASHBACK'
  | 'PERPS_FEE_CASHBACK'
  | 'PREDICT_FEE_CASHBACK'
  | 'REFERRAL_REV_SHARE'
  | 'SOCIAL_FOLLOW_TRADE';

/**
 * What one claim settles, and the key the summary groups by. Both cashback
 * mechanisms settle as one family, so they are one balance on a read surface.
 */
export type EarningClaimFamily =
  | 'REFERRAL_TRADE_FEE_CASHBACK'
  | 'REFERRAL_REV_SHARE'
  | 'SOCIAL_FOLLOW_TRADE';

export type ClaimBlockingReason =
  | 'SUSPENDED'
  | 'ADDRESS_BLOCKED'
  | 'NO_ELIGIBLE_BALANCE'
  | 'BELOW_MINIMUM'
  | 'VELOCITY_LIMIT_EXCEEDED'
  | 'SIGNER_UNAVAILABLE'
  | 'TAX_DETERMINATION_REQUIRED'
  | 'EARNING_ADDRESS_MISSING'
  | 'MECHANISM_NOT_CLAIMABLE'
  | 'VOIDED'
  | 'UNDER_REVIEW'
  | 'EARNING_ADDRESS_UNSCREENABLE';

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type ReferralCodeView = {
  code: string;
  kind: string;
  status: string;
  /** Null when `REFERRAL_SHARE_URL_TEMPLATE` is unset server-side. */
  share_url: string | null;
};

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type ReferredByView = {
  referral_code: string | null;
};

/** One product's rate in `earn_rates.revshare_by_product` / `cashback_by_product`. */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type ProductRate = {
  rate_bps: number;
  /** Null at 0 bps and for a cashback program rate (no row of the caller's). */
  source: 'OVERRIDE' | 'DEFAULT' | null;
};

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type EarnRatesView = {
  /**
   * The lowest over enabled products in `cashback_by_product`, 0 % included;
   * null when no product has a rate.
   *
   * @deprecated Summary only; use `cashback_by_product`.
   */
  cashback_rate_bps: number | null;
  /**
   * Window of the cashback row that pays the caller now. Follows the
   * product behind the lowest rate; null for a program rate or 0 %.
   */
  cashback_earning_start: string | null;
  cashback_earning_end: string | null;
  /**
   * The lowest over enabled products in `revshare_by_product`, 0 % included;
   * null when no row covers now.
   *
   * @deprecated Summary only; use `revshare_by_product`.
   */
  revshare_rate_bps: number | null;
  /**
   * Window of the revenue-share row that pays the caller now. Follows the
   * product behind the lowest rate; null when no row covers now or at 0 %.
   */
  revshare_earning_start: string | null;
  revshare_earning_end: string | null;
  /**
   * The caller's own revenue share rate per product; null where no row covers now.
   *
   * Optional: absent in a payload persisted before the backend change, or from an older backend.
   */
  revshare_by_product?: Record<
    'perps' | 'swaps' | 'predict',
    ProductRate | null
  >;
  /**
   * Cashback per product. A caller with any row sees only their rows, null on
   * the other products. A prospective referee (no referee row, not a KOL, never
   * in the cashback experiment) sees each product's program rate as the offer
   * (`source` null). Any other caller with no row gets null on every product
   * and a null `cashback_rate_bps`. `predict` is null while no policy pays it.
   *
   * Optional: absent in a payload persisted before the backend change, or from an older backend.
   */
  cashback_by_product?: Record<
    'perps' | 'swaps' | 'predict',
    ProductRate | null
  >;
  /**
   * Copy-trading commission per product, in bps; null where no period covers now.
   *
   * Optional: absent in a payload persisted before the backend change, or from an older backend.
   */
  copy_trading_by_product?: Record<'perps' | 'swaps', number | null>;
};

/**
 * Copy keys the server resolves from Contentful for the referral screens.
 *
 * Mirrors `REFERRAL_CONTENTFUL_STRING_KEYS` in va-mmcx-rewards-money. The
 * server fills any key Contentful is missing from its own English defaults, so
 * every key is always present — never optional.
 */
export type ReferralLocalizedTextKey =
  | 'waysToEarn'
  | 'nextSteps'
  | 'overviewTab'
  | 'earningsTab'
  | 'performanceTitle'
  | 'earnEligibleFees'
  | 'earnEligibleFeesDescription'
  | 'referFriends'
  | 'tradeAndEarn'
  | 'postTrades'
  | 'yourReferralCode'
  | 'share'
  | 'referrals'
  | 'tradeCommissions'
  | 'recordedEarnings'
  | 'availableToClaim'
  | 'availableToClaimSubtext'
  | 'claim'
  | 'claimed'
  | 'held'
  | 'heldSubtext'
  | 'blocked'
  | 'voided'
  | 'pending'
  | 'pendingSubtext'
  | 'claimSuccessToast'
  | 'claimPartialSuccessToast'
  | 'claimFailureToast'
  | 'claimFailureRetryToast'
  | 'claimFailureWaitToast'
  | 'claimFailureWaitMinutesToast'
  | 'claimFailureMinimumToast'
  | 'claimFailureAddressBlockedToast'
  | 'claimFailureTooLargeToast'
  | 'claimFailureNoEligibleBalanceToast'
  | 'claimFailureUnavailableToast'
  | 'claimFailureContactSupportToast'
  | 'claimFailurePayoutMigratedToast'
  | 'earnedOnOtherAccounts'
  | 'historyClaimPending'
  | 'last7Days'
  | 'totalEarningsLabel'
  | 'breakdown'
  | 'yourEarnings'
  | 'breakdownTrading'
  | 'breakdownTradingDescription'
  | 'breakdownReferralsDescription'
  | 'breakdownSocialDescription'
  | 'tradingRebates'
  | 'history'
  | 'historyReferrals'
  | 'historyCommission'
  | 'historyRebate'
  | 'historyClaimed'
  | 'historyPromo'
  | 'shareCode'
  | 'shareVia'
  | 'copyLink'
  | 'messages'
  | 'telegram'
  | 'updatedDaily'
  | 'eligibleFees'
  | 'funnelCodeUses'
  | 'funnelCodeUsesDescription'
  | 'funnelConfirmed'
  | 'funnelConfirmedDescription'
  | 'funnelActive'
  | 'funnelActiveDescription'
  | 'funnelFeeGenerating'
  | 'funnelFeeGeneratingDescription'
  | 'tradingCommissionsSection'
  | 'copyTradingEmptyDescription'
  | 'copyTradingEmptyAction'
  | 'copyTradingInfoDescription'
  | 'copyTradingDescription'
  | 'tradingActivityEmptyDescription'
  | 'tradingActivityEmptyAction'
  | 'copiedOnce'
  | 'copiedTimes'
  | 'rebatePerpsVolume'
  | 'rebatePerps'
  | 'rebateSwapsVolume'
  | 'rebatePredictions'
  | 'rebateSwaps'
  | 'inviteTitle'
  | 'inviteIllustrationLabel'
  | 'inviteMessageBody'
  | 'inviteReferralCode'
  | 'inviteDecline'
  | 'inviteAccept'
  | 'inviteTermsLearnMore'
  | 'inviteTermsUrl'
  | 'inviteAcceptedEyebrow'
  | 'inviteAcceptedTitle'
  | 'inviteAcceptedBody'
  | 'inviteAcceptedCloseA11y'
  | 'inviteAcceptedViewRewards'
  | 'inviteAcceptedStartTrading'
  | 'invitedBenefitTitle'
  | 'invitedBenefitDescription'
  | 'offerEndsIn'
  | 'offerDurationDay'
  | 'offerDurationDays'
  | 'offerDurationHour'
  | 'offerDurationHours'
  | 'invitedReferredBy'
  | 'invitedOptInTitle'
  | 'invitedOptInDescription'
  | 'invitedOptInAction'
  | 'invitedOptInSuccessToast'
  | 'invitedOptInLegal'
  | 'termsTitle'
  | 'termsDescription'
  | 'termsLearnMore'
  | 'termsUrl'
  | 'balance'
  | 'balanceSubtext'
  | 'mUSD'
  | 'paused'
  | 'claimsPausedTitle'
  | 'claimsPausedDescription'
  | 'rewardsPausedTitle'
  | 'rewardsPausedDescription'
  | 'rewardsPausedBanner'
  | 'rewardsPausedLearnMore'
  | 'rewardsHeldTitle'
  | 'rewardsHeldDescription'
  | 'rewardsHeldBanner'
  | 'rewardsHeldLearnMore'
  | 'settingsReferralTitle'
  | 'settingsReferralLinkedDescription'
  | 'settingsReferralNotLinkedDescription'
  | 'settingsReferralPlaceholder'
  | 'settingsReferralApply'
  | 'taxAttestationTitle'
  | 'taxAttestationDescription'
  | 'taxRenewalAttestationDescription'
  | 'taxAttestationExpiredDescription'
  | 'taxUsActivityTitle'
  | 'taxUsActivityDescription'
  | 'taxAnswerYes'
  | 'taxAnswerNo'
  | 'taxOpenFormTitle'
  | 'taxFormRequiredDescription'
  | 'taxFormFixDescription'
  | 'taxFormUnsupportedDescription'
  | 'taxTinMismatchDescription'
  | 'taxFormExpiredDescription'
  | 'taxRenewalFormDescription'
  | 'taxOpenFormButton'
  | 'taxNotNowButton'
  | 'taxChangeAnswerButton'
  | 'taxContactUsTitle'
  | 'taxUsActivityBlockedDescription'
  | 'taxContactSupportButton'
  | 'taxFormPendingTitle'
  | 'taxFormPendingDescription'
  | 'taxDeterminationTitle'
  | 'taxDeterminationDescription'
  | 'taxAnswerSavedToast'
  | 'taxNotNeededToast'
  | 'taxFormRateLimitedToast'
  | 'taxErrorToast'
  | 'taxFormUrl';

/** Resolved for the request's `Accept-Language`; defaults fill missing keys. */
export type ReferralLocalizedText = {
  [key in ReferralLocalizedTextKey]: string;
};

/**
 * `GET /tax/me` state. A string the client does not know yet still arrives;
 * the sheet map treats that as the determination info sheet.
 */
export type TaxDocumentationState =
  | 'COMPLETE_OR_VERIFIED'
  | 'RENEWAL_REQUIRED'
  | 'ACTION_REQUIRED'
  | 'UNDER_REVIEW'
  | (string & {});

/** What the payee can do next. An unknown action uses the same fallback. */
export type TaxNextAction =
  | 'NONE'
  | 'ANSWER_ATTESTATION'
  | 'ANSWER_US_ACTIVITY'
  | 'OPEN_FORM'
  | (string & {});

/** Why that action is next. Null when the state carries no reason. */
export type TaxDocumentationReason =
  | 'NO_ATTESTATION'
  | 'ATTESTATION_EXPIRED'
  | 'US_ACTIVITY_ANSWER_REQUIRED'
  | 'NO_FORM'
  | 'FORM_INVALID'
  | 'NEEDS_RESUBMISSION'
  | 'OPEN_ISSUE'
  | 'UNSUPPORTED_FORM'
  | 'TIN_NOT_MATCHED'
  | 'FORM_EXPIRED'
  | 'FORM_PENDING'
  | 'REVIEW_PENDING'
  | 'EXPIRY_UNKNOWN'
  | 'FORM_NOT_AVAILABLE'
  | 'US_ACTIVITY_BLOCKED'
  | 'GATE_OFF'
  | (string & {});

/**
 * `GET /tax/me`. The controller keeps this for five minutes per profile.
 * A tax POST drops that entry. A read after the form, or after a claim
 * refusal, passes `forceFresh`.
 */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type TaxMeDto = {
  state: TaxDocumentationState;
  next_action: TaxNextAction;
  reason: TaxDocumentationReason | null;
  clears_until: string | null;
  cleared: boolean;
  can_change_answer: boolean;
  /**
   * When the current determination was stored, or null when no form is
   * stored. Absent on a response from an API that predates the field.
   */
  stored_at?: string | null;
};

/**
 * The `GET /tax/me` snapshot remembered when the form page reports success.
 * Claim keeps showing "submitted, checking" while a later read still matches
 * it. A webhook that changes the snapshot drops the marker.
 */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type TaxFormSubmittedSnapshot = {
  state: TaxDocumentationState;
  next_action: TaxNextAction;
  reason: TaxDocumentationReason | null;
  /**
   * `stored_at` from the read remembered at submit. Null when that read had
   * no stored form. A missing value is a snapshot written before the field.
   */
  stored_at?: string | null;
  /**
   * False when both status reads failed at submit, so this marker is not a
   * `stored_at` baseline. Absent on a snapshot taken from a successful read.
   */
  confirmed?: boolean;
};

/** `POST /wr/tax/attestation` and `POST /wr/tax/w8-us-activity`. */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type TaxAnswerResultDto = {
  review: 'NONE' | 'PENDING' | (string & {});
};

/** `POST /wr/tax/form-token`. Held in memory for the WebView, never in state. */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type TaxFormTokenDto = {
  token: string;
  expires_at: string;
};

/** Light/dark Contentful asset URLs. Type alias (not interface) for Json/StateConstraint. */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type ThemeImage = {
  lightModeUrl: string;
  darkModeUrl: string;
};

/** `GET /referral/me` — the single call that decides which screen renders. */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type ReferralMeDto = {
  /** Every relationship the caller holds, in server order. Empty for none. */
  roles: ReferralRole[];
  ui_variant: ReferralVariant;
  user_type: ReferralUserType;
  status: ReferralUserStatus;
  referral_code: ReferralCodeView | null;
  /**
   * Status of the referrer's own code. Unlike `referral_code`, a paused user
   * still reports it. Null when the caller holds no non-revoked code.
   */
  referral_code_status: ReferralCodeStatus | null;
  referred_by: ReferredByView | null;
  earn_rates: EarnRatesView;
  localized_text: ReferralLocalizedText;
  /** Null when Contentful has no invite hero synced. */
  invite_hero: ThemeImage | null;
  /**
   * Program-scoped ISO 3166-1 alpha-2 codes excluded from accepting an invite.
   * Always present from the API; treat missing as `[]` for older cached payloads.
   */
  excluded_regions: string[];
};

/** `GET /referral/me/funnel` */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type ReferralFunnelDto = {
  enrolled: number;
  earning_generating: number;
};

/** One code from `GET /referral/me/referral-code`. */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type OwnReferralCodeDto = {
  code: string;
  kind: string;
  status: string;
  active_from: string | null;
  active_until: string | null;
};

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type OwnReferralCodesDto = {
  codes: OwnReferralCodeDto[];
};

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type ReadWindowDto = {
  from: string | null;
  to: string | null;
};

/**
 * Totals at one level of `GET /earnings/summary`.
 *
 * Every amount is an mUSD base-unit integer string. At the root of the
 * summary, `lifetime_total` is this same `lifetime`.
 */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type SummaryTotalsDto = {
  /**
   * Everything at this level. It currently partitions exactly as
   * `claimed + pending + claimable + held + blocked + voided`. An upcoming
   * change will remove `voided` from `lifetime`. The client treats this
   * backend figure as the source of truth and does not subtract `voided`.
   */
  lifetime: string;
  /**
   * Exact base units a claim over this slice would pay now. Absent when
   * claimability was not requested; absent is not zero.
   */
  claimable?: string;
  /**
   * Base units the income threshold is holding, or, while the account is
   * suspended, everything that was otherwise payable. Valued at what a claim
   * would release.
   */
  held?: string;
  /**
   * Base units a durable reason excluded: the mechanism is closed, the
   * accrual has no producing address, the address cannot be screened, or an
   * operator hold is under review. A suspension does not move this money.
   * Voided money is not included.
   */
  blocked?: string;
  /**
   * Base units cancelled and never payable. Final, and separate from
   * `blocked`. Absent when claimability was not requested.
   */
  voided?: string;
  /**
   * Earned but not claimable yet, including an open trading day and cashback
   * still inside its claim delay.
   */
  pending: string;
  /** Already paid out. */
  claimed: string;
  /**
   * Why this level pays nothing. Null only when `claimable` is non-zero. On
   * a family it is that family's claim reason. On a branch it is set only
   * when every family shares the same reason. It names the durable `blocked`
   * state, except `VOIDED`, which is used only when `blocked` and `held` are
   * zero and `voided` is not. A suspension reports `SUSPENDED` even though
   * that money sits in `held`.
   */
  blocking_reason?: ClaimBlockingReason | null;
};

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type AddressTotalsDto = {
  address: string;
  lifetime: string;
  claimable?: string;
  held?: string;
  blocked?: string;
  /** Absent when the caller opted out of claimability. */
  voided?: string;
  pending: string;
  claimed: string;
};

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type SelfEarnedFamilyTotalsDto = SummaryTotalsDto & {
  by_address: AddressTotalsDto[];
};

export type EarnedByOthersFamilyTotalsDto = SummaryTotalsDto & {
  /**
   * Present for follow trading. Those accruals carry the caller's own social
   * address, the key a claim is signed with. Revenue share has no address
   * list: naming one would identify a referee.
   */
  by_address?: AddressTotalsDto[];
};

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type BranchViewDto<F extends SummaryTotalsDto> = SummaryTotalsDto & {
  by_claim_family: { [family: string]: F };
};

/** `GET /earnings/summary` — live backend SummaryView shape. */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type EarningsSummaryDto = {
  /**
   * The root `lifetime`: everything in this summary. It currently includes
   * `voided`. An upcoming change will remove `voided` from it. Read this
   * figure as returned.
   */
  lifetime_total: string;
  window: ReadWindowDto | null;
  claimable?: string;
  held?: string;
  blocked?: string;
  /** Absent when the caller opted out of claimability. */
  voided?: string;
  pending: string;
  claimed: string;
  /**
   * Server claim minimum, `claimMinimumMusdBaseUnits`, as mUSD base units.
   * A claimable balance below this is not offered as Claim.
   */
  minimum_musd_base_units: string;
  self_earned: BranchViewDto<SelfEarnedFamilyTotalsDto>;
  earned_by_others: BranchViewDto<EarnedByOthersFamilyTotalsDto>;
  /**
   * True while part of this profile's money is still keyed on a profile merged
   * into it and has not moved yet. The figures then cover only what has
   * arrived. Always present.
   */
  pairing_pending: boolean;
};

/** `GET /earnings/card/summary` — flat card cashback summary. */
export interface CardEarningsSummaryDto {
  /** Total card cashback in mUSD base units, including `voided`. */
  lifetime_total: string;
  claimable: string;
  held: string;
  blocked: string;
  voided: string;
  pending: string;
  claimed: string;
  minimum_musd_base_units: string;
  blocking_reason: ClaimBlockingReason | null;
  pairing_pending: boolean;
}

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type LedgerSwapsSourceView = {
  quote_id: string;
  src_asset_symbol: string | null;
  dest_asset_symbol: string | null;
  src_tx_hash: string | null;
  dest_tx_hash: string | null;
};

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type LedgerPerpsSourceView = {
  coin: string;
  trade_id: string;
  tx_hash: string | null;
};

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type LedgerPredictSourceView = {
  condition_id: string;
  token_id: string;
  side: string;
  tx_hash: string | null;
};

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type LedgerEarningEntryDto = {
  type: 'earning';
  id: string;
  earning_origin_type: EarningOriginType;
  musd_amount: string;
  /** The part of `musd_amount` that is voided. `"0"` when nothing is. */
  voided_musd_amount: string;
  fee_amount_usd: string;
  entry_count: number;
  transaction_hash: string | null;
  chain_id: string | null;
  ledger_timestamp: string;
  claim_status: string;
  /**
   * When this entry stops being pending. Never null: a cashback entry carries
   * the end of its claim delay, and a day entry carries its UTC day's close.
   */
  claimable_at: string;
  swaps_source: LedgerSwapsSourceView | null;
  perps_source: LedgerPerpsSourceView | null;
  predict_source: LedgerPredictSourceView | null;
};

/**
 * Settled payout row from `GET /earnings/ledger?include_claims=true`.
 * In-flight claims stay on `GET /earnings/claim/me` — they are not in this feed.
 */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type LedgerClaimEntryDto = {
  type: 'claim';
  id: string;
  route: string;
  gross_amount: string;
  net_amount: string;
  withholding_rate_bps: number;
  status: string;
  ledger_timestamp: string;
  settled_at: string | null;
  /** `VOUCHER` for an in-app claim; `MANUAL` for a recorded payout. */
  payout_method: string;
};

/** Discriminated ledger row; branch on `type`. */
export type LedgerEntryDto = LedgerEarningEntryDto | LedgerClaimEntryDto;

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type EarningsLedgerPageDto = {
  results: LedgerEntryDto[];
  has_more: boolean;
  cursor: string | null;
  window: ReadWindowDto | null;
};

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type ClaimEarningDto = {
  id: string;
  type: string;
  day: string;
  musd_amount_unfloored: string;
};

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type ClaimDto = {
  id: string;
  beneficiary_profile_id: string;
  money_account_address: string;
  earning_origin_types: string[];
  gross_amount: string;
  withheld_amount: string;
  net_amount: string;
  withholding_rate_bps: number;
  nonce: string | null;
  signature: string | null;
  valid_before: string | null;
  settled_block: string | null;
  settled_tx_hash: string | null;
  settled_at: string | null;
  released_at: string | null;
  status: string;
  route: string;
  /** `VOUCHER` for an in-app claim; `MANUAL` for a recorded payout. */
  payout_method: string;
  created_at: string;
  updated_at: string;
  earnings?: ClaimEarningDto[];
};

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type ClaimHistoryPageDto = {
  results: ClaimDto[];
  has_more: boolean;
  cursor: string | null;
};

/** Last path segment of `POST /wr/earnings/claim/<slug>`. */
export type ClaimRouteSlug =
  | 'referral-trade-fee-cashback'
  | 'referral-rev-share'
  | 'social-follow-trade'
  | 'card-cashback';

/** `GET /earnings/card/summary`. Amounts are mUSD base units (6 decimals). */
export interface CardSummaryResponse {
  lifetime_total: string;
  claimable: string;
  held: string;
  blocked: string;
  voided: string;
  pending: string;
  claimed: string;
  minimum_musd_base_units: string;
  /** A value this build does not know is shown as a generic sentence. */
  blocking_reason: ClaimBlockingReason | null;
  pairing_pending: boolean;
}

export interface CardLedgerEntry {
  type: 'earning' | 'claim';
  id: string;
  musd_amount?: string;
  card_source?: {
    spend_usd: string;
    rate_bps: number;
    occurred_at: string;
  };
}

export interface CardLedgerPage {
  results: CardLedgerEntry[];
  has_more: boolean;
  cursor: string | null;
}

export interface ClaimVoucherDto {
  claim_id: string;
  from: string;
  to: string;
  value: string;
  valid_after: number;
  valid_before: number;
  nonce: string;
  signature: string;
}

export interface ClaimExcludedDto {
  type: string;
  reason: string;
}

export interface ClaimInitiateDto {
  claim: ClaimDto;
  voucher: ClaimVoucherDto | null;
  excluded: ClaimExcludedDto[];
  status: 'LIVE_VOUCHER' | 'AWAITING_RELEASE' | 'OPENED';
}

export interface ClaimProofChallengeDto {
  earning_address: string;
  amount_musd_base_units: string;
  message: string;
}

export interface ClaimProofRequiredDto {
  reason: 'PROOF_REQUIRED';
  claim_intent_id: string;
  expires_at: string;
  challenges: ClaimProofChallengeDto[];
}

export interface ClaimProofSubmissionDto {
  earning_address: string;
  signature: string;
}

export interface InitiateClaimBody {
  money_account_address: string;
  /**
   * Earning-address keys this handset can sign. Omitting it asks for every
   * address with eligible cashback. An empty array is refused.
   */
  earning_addresses?: string[];
  claim_intent_id?: string;
  proofs?: ClaimProofSubmissionDto[];
}

export type InitiateClaimResult =
  | { kind: 'authorized'; body: ClaimInitiateDto }
  | { kind: 'proof_required'; body: ClaimProofRequiredDto };

/**
 * The mechanisms `GET /referral/me/commissions` serves.
 *
 * Deliberately narrower than `EarningOriginType`: the server rejects any other
 * value with a 400 rather than returning an empty page.
 */
export type ReferrerOriginType = 'REFERRAL_REV_SHARE' | 'SOCIAL_FOLLOW_TRADE';

/** Which fill table produced a token. Namespaces `TokenView.key`. */
export type TokenSource = 'PERPS' | 'SWAPS';

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type TokenView = {
  /**
   * `${source}:${identifier}` — a perps market name or a CAIP-19 asset id.
   * The grouping identity; `symbol` is not.
   */
  key: string;
  /** Display only, and nullable. Never group or match on this. */
  symbol: string | null;
  source: TokenSource;
};

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type CommissionEntryView = {
  id: string;
  earning_origin_type: ReferrerOriginType;
  day: string;
  token: TokenView;
  musd_amount: string;
  /** 8dp normally; 2dp when `copied_times` is null. */
  fee_amount_usd: string;
  /** Null whenever `copied_times` is null. */
  fill_count: number | null;
  /** Null when exactly one referee, so a single trader cannot be identified. */
  copied_times: number | null;
};

export type MechanismsView = {
  [K in ReferrerOriginType]: {
    claim_open: boolean;
    reason: 'MECHANISM_NOT_CLAIMABLE' | null;
  };
};

/** `GET /referral/me/commissions` — a breakdown, never a balance. */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type CommissionsPageDto = {
  results: CommissionEntryView[];
  mechanisms: MechanismsView;
  has_more: boolean;
  cursor: string | null;
};

// ─── Request DTOs ─────────────────────────────────────────────────────────────

export interface GetReferralMeDto {
  forceFresh?: boolean;
}

export interface GetTaxMeDto {
  forceFresh?: boolean;
}

export interface GetReferralFunnelDto {
  forceFresh?: boolean;
}

export interface GetReferralCodesDto {
  forceFresh?: boolean;
}

export interface RegisterRefereeDto {
  /** The referrer's code. The referee is the bearer token's own profile. */
  code: string;
}

/**
 * Optional narrowing for `GET /earnings/summary`.
 *
 * A window (`from`/`to`, UTC `YYYY-MM-DD`, closed on both ends) is only valid
 * with `includeClaimable: false`. Claimability is what a claim would pay right
 * now, so the server refuses it beside a window rather than mixing the two.
 */
export interface EarningsSummaryQuery {
  from?: string;
  to?: string;
  /**
   * When false, the response omits `claimable`, `held` and `blocked`.
   * Defaults to true, matching the server.
   */
  includeClaimable?: boolean;
}

export interface GetEarningsSummaryDto extends EarningsSummaryQuery {
  originTypes?: EarningOriginType[];
  forceFresh?: boolean;
}

export interface GetEarningsLedgerDto {
  originTypes?: EarningOriginType[];
  cursor?: string | null;
  forceFresh?: boolean;
  /**
   * Interleave settled payouts with accruals (server `include_claims`).
   * Defaults to true — the Earnings history surface wants the unified feed.
   * Pass false only for accrual-only consumers.
   */
  includeClaims?: boolean;
}

export interface GetClaimHistoryDto {
  cursor?: string | null;
  forceFresh?: boolean;
}

export interface GetClaimByIdDto {
  claimId: string;
  forceFresh?: boolean;
}

export interface GetCommissionsDto {
  /** Omit for both mechanisms — the server's default is already all of them. */
  originType?: ReferrerOriginType;
  cursor?: string | null;
  /** `YYYY-MM-DD`. Server defaults to 90 days ago; ignored once paging. */
  fromDay?: string;
  forceFresh?: boolean;
}

/**
 * Products this client asks `POST /earnings/rebate/quote` about. Predict is
 * accepted by the server and answers `PRODUCT_NOT_SUPPORTED`; it is not on
 * this surface.
 */
export type RebateQuoteProduct = 'swaps' | 'perps';

/** Why a quote shows no rebate row. Mirrors the money service. */
export type RebateQuoteReason =
  | 'NO_REBATE'
  | 'FEE_TOKEN_NOT_ELIGIBLE'
  | 'REGION_RESTRICTED'
  | 'PRODUCT_NOT_SUPPORTED';

/**
 * `POST /earnings/rebate/quote`. `rebateBips` is bips of the MetaMask fee:
 * 2000 is 20%.
 */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type RebateQuoteResponse = {
  product: RebateQuoteProduct;
  /** Always `rebateBips > 0`. */
  eligible: boolean;
  rebateBips: number;
  reason: RebateQuoteReason | null;
};

export type PerpsRebateTradeSide = 'BUY' | 'SELL';

/**
 * What the perps client is about to trade. The server validates this and
 * drops it: no rate depends on it today. The controller leaves out a trade
 * the server would refuse, so a bad one never costs the quote.
 */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type PerpsRebateTrade = {
  /**
   * A Hyperliquid perp name: `BTC`, or a builder-deployed `xyz:TSLA`. Spot
   * names such as `@107` are not perps.
   */
  coin: string;
  side: PerpsRebateTradeSide;
  /**
   * Size times price in USD, as a plain non-negative decimal string: up to
   * 15 integer digits and 18 decimals, no sign, no exponent.
   */
  notionalUsd: string;
};

/**
 * The swaps bridge quote a rebate quote is asked about: the `quote` of a
 * bridge `QuoteResponse` (either version), not the response itself. Only its
 * `feeData` matters; the server reads `feeData.metabridge` alone.
 */
export type SwapsRebateBridgeQuote =
  | Pick<Quote, 'feeData'>
  | Pick<QuoteResponse['quote'], 'feeData'>;

/**
 * Body of `POST /earnings/rebate/quote`. The controller sets `product`;
 * callers never do. Swaps send only the MetaMask fee leg of the quote.
 */
export type RebateQuoteBody =
  | {
      product: 'swaps';
      quote: {
        feeData: {
          metabridge: SwapsRebateBridgeQuote['feeData']['metabridge'];
        };
      };
    }
  | {
      product: 'perps';
      trade?: PerpsRebateTrade;
    };

// ─── Controller state ─────────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type CacheEntry<T> = {
  payload: T;
  lastFetched: number;
};

/** Soft cap on claim-by-id cache entries so the map cannot grow without bound. */
export const CLAIM_BY_ID_CACHE_MAX_ENTRIES = 20;

/**
 * Persisted Rewards Money state.
 *
 * Profile-scoped caches are keyed by Hydra `profileId` (and a scope suffix
 * where needed), matching RewardsController's `subscriptionId`-keyed maps so a
 * late write for profile A cannot be read as profile B.
 */
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type RewardsMoneyControllerState = {
  /** Keyed by Hydra profileId. */
  referralMe: { [profileId: string]: CacheEntry<ReferralMeDto> };
  /** Keyed by Hydra profileId. */
  referralCodes: { [profileId: string]: CacheEntry<OwnReferralCodesDto> };
  /** Keyed by Hydra profileId. */
  referralFunnel: { [profileId: string]: CacheEntry<ReferralFunnelDto> };
  /** Keyed by `${profileId}:${originTypeScope}`. */
  earningsSummary: { [scopeKey: string]: CacheEntry<EarningsSummaryDto> };
  /** Page 1 only. Keyed by `${profileId}:${ledgerScope}`. */
  earningsLedgerFirstPage: {
    [scopeKey: string]: CacheEntry<EarningsLedgerPageDto>;
  };
  /** Keyed by Hydra profileId. */
  claimHistoryFirstPage: {
    [profileId: string]: CacheEntry<ClaimHistoryPageDto>;
  };
  /** Page 1 only. Keyed by `${profileId}:${commissionsScope}`. */
  commissionsFirstPage: { [scopeKey: string]: CacheEntry<CommissionsPageDto> };
  /** Keyed by `${profileId}:${claimId}`. */
  claimById: { [scopeKey: string]: CacheEntry<ClaimDto> };
  /** Keyed by Hydra profileId. */
  taxMe: { [profileId: string]: CacheEntry<TaxMeDto> };
  /**
   * Keyed by Hydra profileId. Set when the form page reports success and the
   * stored determination is still the pre-webhook open-form read.
   */
  taxFormSubmitted: { [profileId: string]: TaxFormSubmittedSnapshot };
  /** Persisted env URL override (non-production builds only). */
  rewardsMoneyEnvUrl: string | null;
};

export type RewardsMoneyControllerGetStateAction = ControllerGetStateAction<
  typeof REWARDS_MONEY_CONTROLLER_NAME,
  RewardsMoneyControllerState
>;

export type RewardsMoneyControllerStateChangeEvent = ControllerStateChangeEvent<
  typeof REWARDS_MONEY_CONTROLLER_NAME,
  RewardsMoneyControllerState
>;

export type RewardsMoneyControllerActions =
  | RewardsMoneyControllerGetStateAction
  | RewardsMoneyControllerMethodActions;

export type RewardsMoneyControllerEvents =
  RewardsMoneyControllerStateChangeEvent;

export type RewardsMoneyControllerMessengerType = Messenger<
  typeof REWARDS_MONEY_CONTROLLER_NAME,
  RewardsMoneyControllerActions,
  RewardsMoneyControllerEvents
>;
