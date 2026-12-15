import type {
  AddressTotalsDto,
  ClaimDto,
  CommissionEntryView,
  EarningsSummaryDto,
  LedgerEarningEntryDto,
  LedgerEntryDto,
  ReferralFunnelDto,
  ReferralLocalizedText,
  ReferralMeDto,
  SummaryTotalsDto,
} from '../../../app/core/Engine/controllers/rewards-money-controller/types';
import { initialState as pointsRewardsInitialState } from '../../../app/reducers/rewards';
import { initialState as rewardsMoneyInitialState } from '../../../app/reducers/rewardsMoney';
import type { MoneyDashboardPersona } from '../../../app/reducers/rewardsMoney/selectors';
import {
  SOCIAL_V1_AB_KEY,
  SocialV1Variant,
} from '../../../app/constants/socialV1';
import { createStateFixture } from '../stateFixture';
import {
  MONAD_MAINNET_CHAIN_ID,
  MONAD_VAULT,
  MONEY_TEST_ACCOUNT_ADDRESS,
  MONEY_TEST_KEYRING_ID,
  moneyAccount,
  withMoneyAccountOverrides,
} from './moneyAccount';

export const REWARDS_MONEY_PROFILE_ID = 'profile-a';
export const REWARDS_MONEY_KEYRING_ID = MONEY_TEST_KEYRING_ID;
export const REWARDS_MONEY_ACCOUNT_ADDRESS = MONEY_TEST_ACCOUNT_ADDRESS;
export { MONAD_MAINNET_CHAIN_ID };

/**
 * Every Contentful key the tip serves. Asserted copy uses the renamed keys
 * (`recordedEarnings`, not the retired total-earnings label).
 */
export const REFERRAL_LOCALIZED_TEXT: ReferralLocalizedText = {
  waysToEarn: 'Ways to earn',
  nextSteps: 'Next steps',
  overviewTab: 'Overview',
  earningsTab: 'Earn',
  performanceTitle: 'Performance',
  earnEligibleFees: 'Earn eligible fees',
  earnEligibleFeesDescription:
    'When friends join with your code and trade, you earn a share of their trading fees.',
  referFriends: 'Refer friends',
  tradeAndEarn: 'Trade and earn',
  postTrades: 'Post trades',
  yourReferralCode: 'Your referral code',
  share: 'Share',
  referrals: 'Referrals',
  tradeCommissions: 'Trade commissions',
  recordedEarnings: 'Recorded earnings',
  availableToClaim: 'Available to claim',
  availableToClaimSubtext: 'mUSD paid into your Money account',
  claim: 'Claim',
  claimed: 'Claimed',
  held: 'Held',
  heldSubtext:
    'mUSD available to claim once tax determination is cleared and hold is removed',
  blocked: 'Blocked',
  voided: 'Voided',
  pending: 'Pending',
  pendingSubtext:
    'mUSD available to claim once pending is cleared and {minimum} is met',
  claimSuccessToast: 'Claim sent',
  claimPartialSuccessToast: 'Part of your claim was sent',
  claimFailureToast: 'Claim failed',
  claimFailureRetryToast: 'Try the claim again',
  claimFailureWaitToast: 'Claim again later',
  claimFailureWaitMinutesToast: 'Claim again in a few minutes',
  claimFailureMinimumToast: 'Claim at least $1',
  claimFailureAddressBlockedToast: 'This address cannot claim',
  claimFailureTooLargeToast: 'Claim is too large',
  claimFailureNoEligibleBalanceToast: 'Nothing eligible to claim',
  claimFailureUnavailableToast: 'Claims are unavailable',
  claimFailureContactSupportToast: 'Contact support',
  claimFailurePayoutMigratedToast: 'Set up 2-step verification to claim',
  earnedOnOtherAccounts:
    'Some earnings belong to accounts not on this device. Import the wallet to claim.',
  historyClaimPending: 'Claim pending',
  last7Days: 'Last 7 days',
  totalEarningsLabel: 'Total earnings',
  breakdown: 'Breakdown',
  yourEarnings: 'Your earnings',
  breakdownTrading: 'Trading',
  breakdownTradingDescription: 'Trading description',
  breakdownReferralsDescription: 'Referrals description',
  breakdownSocialDescription: 'Social description',
  tradingRebates: 'Trading rebates',
  history: 'History',
  historyReferrals: 'Referral earning',
  historyCommission: 'Commission',
  historyRebate: 'Rebate',
  historyClaimed: 'Claimed',
  historyPromo: 'Promo',
  shareCode: 'Share code',
  shareVia: 'Share via',
  copyLink: 'Copy link',
  messages: 'Messages',
  telegram: 'Telegram',
  updatedDaily: 'Updated daily',
  eligibleFees: 'Eligible fees',
  funnelCodeUses: 'Code uses',
  funnelCodeUsesDescription: 'Code uses description',
  funnelConfirmed: 'Confirmed referrals',
  funnelConfirmedDescription: 'People who confirmed your code',
  funnelActive: 'Active referrals',
  funnelActiveDescription: 'Active referrals description',
  funnelFeeGenerating: 'Fee-generating referrals',
  funnelFeeGeneratingDescription: 'Referrals that generated fees',
  tradingCommissionsSection: 'Trading commissions',
  copyTradingEmptyDescription:
    'You can earn rewards from sharing a trade. Start sharing to earn today!',
  copyTradingEmptyAction: 'Post a trade',
  copyTradingInfoDescription:
    'Earn 15% from fees when someone copies your trade',
  copyTradingDescription:
    'Post a trade with a take. When others copy it, you earn a share of their trading fees.',
  tradingActivityEmptyDescription:
    'Your activity is empty now. Start trading to earn today!',
  tradingActivityEmptyAction: 'Start trading',
  copiedOnce: 'Copied 1 time',
  copiedTimes: 'Copied {count} times',
  rebatePerpsVolume: 'Perps volume',
  rebatePerps: 'Perps',
  rebateSwapsVolume: 'Swaps volume',
  rebatePredictions: 'Predictions',
  rebateSwaps: 'Swaps',
  inviteTitle: 'Invite',
  inviteIllustrationLabel: 'Invite illustration',
  inviteMessageBody: 'Invite body',
  inviteReferralCode: 'Referral code',
  inviteDecline: 'Decline',
  inviteAccept: 'Accept',
  inviteTermsLearnMore: 'Learn more',
  inviteTermsUrl: 'https://example.com/terms',
  inviteAcceptedEyebrow: 'You are in',
  inviteAcceptedTitle: 'Invite accepted',
  inviteAcceptedBody: 'Invite accepted body',
  inviteAcceptedCloseA11y: 'Close',
  inviteAcceptedViewRewards: 'View rewards',
  inviteAcceptedStartTrading: 'Start trading',
  invitedBenefitTitle: 'Invited benefit',
  invitedBenefitDescription:
    'Every eligible trade you make returns 10% of its trading fee to your rewards balance.',
  offerEndsIn: 'Offer ends in',
  offerDurationDay: 'day',
  offerDurationDays: 'days',
  offerDurationHour: 'hour',
  offerDurationHours: 'hours',
  invitedReferredBy: 'Referred by',
  invitedOptInTitle: 'Opt in title',
  invitedOptInDescription: 'Opt in description',
  invitedOptInAction: 'Opt in',
  invitedOptInSuccessToast: 'Opted in',
  invitedOptInLegal: 'Legal',
  termsTitle: 'Terms',
  termsDescription: 'Terms description',
  termsLearnMore: 'Learn more',
  termsUrl: 'https://example.com/terms',
  balance: 'Balance',
  balanceSubtext: 'mUSD in total earnings',
  mUSD: 'mUSD',
  paused: 'Paused',
  claimsPausedTitle: 'Claims paused',
  claimsPausedDescription: 'You cannot claim rewards right now.',
  rewardsPausedTitle: 'Rewards paused',
  rewardsPausedDescription: 'These rewards are paused while they are reviewed.',
  rewardsPausedBanner: '{amount} of rewards paused.',
  rewardsPausedLearnMore: 'Learn more',
  rewardsHeldTitle: 'Rewards held',
  rewardsHeldDescription:
    'These rewards are held until your tax determination is cleared.',
  rewardsHeldBanner: '{heldAmount} of rewards held.',
  rewardsHeldLearnMore: 'Learn more',
  settingsReferralTitle: 'Referral Code',
  settingsReferralLinkedDescription:
    'You are all set. Start trading to earn rewards.',
  settingsReferralNotLinkedDescription:
    'Have a referral code? Enter it below and you will be linked.',
  settingsReferralPlaceholder: 'Enter referral code',
  settingsReferralApply: 'Apply',
  taxAttestationTitle: 'Confirm your tax status',
  taxAttestationDescription:
    'Are you a US person for tax purposes, or did you earn any of these rewards through activity in the United States?',
  taxRenewalAttestationDescription:
    'Your answer is about to expire. Are you a US person for tax purposes, or did you earn any of these rewards through activity in the United States?',
  taxAttestationExpiredDescription:
    'Your answer has expired. Are you a US person for tax purposes, or did you earn any of these rewards through activity in the United States?',
  taxUsActivityTitle: 'Confirm your US activity',
  taxUsActivityDescription: 'Did you perform any of this activity in the US?',
  taxAnswerYes: 'Yes',
  taxAnswerNo: 'No',
  taxOpenFormTitle: 'Tax form required to claim',
  taxFormRequiredDescription:
    'US law requires a tax form before you can claim these rewards. Complete it through our partner to continue.',
  taxFormFixDescription:
    'Your tax form needs attention before you can claim these rewards. Refile it through our partner to continue.',
  taxFormUnsupportedDescription:
    "The tax form on file can't be used to claim these rewards. Complete a new one through our partner to continue.",
  taxTinMismatchDescription:
    "The tax number on your form didn't match our records. Correct it through our partner to continue.",
  taxFormExpiredDescription:
    'Your tax form has expired. US law requires a current one before you can claim these rewards. Renew it through our partner to continue.',
  taxRenewalFormDescription:
    'Your tax form is about to expire. Renew it through our partner to keep claiming without interruption.',
  taxOpenFormButton: 'Continue',
  taxNotNowButton: 'Not now',
  taxChangeAnswerButton: 'Change my answer',
  taxContactUsTitle: 'Contact us',
  taxUsActivityBlockedDescription:
    'We need to review your account before you can claim these rewards. Contact us to get started.',
  taxContactSupportButton: 'Contact support',
  taxFormPendingTitle: 'Pending review',
  taxFormPendingDescription:
    'Your tax information is being reviewed. You can claim your mUSD once the review is complete.',
  taxDeterminationTitle: 'Tax determination needed',
  taxDeterminationDescription:
    "We can't determine your tax status right now. Your earnings stay in your balance.",
  taxAnswerSavedToast: 'Your answer was saved.',
  taxNotNeededToast: 'No tax information is needed right now.',
  taxFormRateLimitedToast:
    'You can open the tax form again in {minutes} minutes.',
  taxErrorToast: 'Something went wrong. Your earnings stay in your balance.',
  taxFormUrl: 'https://tax-form.test/form',
};

/**
 * Funnel labels the referrer tab must not render. Not Contentful keys, so
 * they stay out of {@link REFERRAL_LOCALIZED_TEXT}.
 */
export const RETIRED_FUNNEL_COPY = {
  last30DaysUpdatedDaily: 'Last 30 days · Updated daily',
} as const;

function totals(
  lifetime: string,
  overrides: Partial<SummaryTotalsDto> = {},
): SummaryTotalsDto {
  return {
    lifetime,
    claimable: '0',
    held: '0',
    blocked: '0',
    voided: '0',
    pending: '0',
    claimed: '0',
    ...overrides,
  };
}

/**
 * One `by_address` row of a claim family. `address` is the full
 * `namespace:address` form the backend returns, such as `eip155:0x…`.
 */
export function byAddressRowFixture(
  address: string,
  claimable = '1000000',
): AddressTotalsDto {
  return {
    address,
    lifetime: claimable,
    claimable,
    pending: '0',
    claimed: '0',
    voided: '0',
  };
}

export interface EarningsSummaryFixtureOptions {
  lifetimeTotal?: string;
  claimable?: string;
  held?: string;
  blocked?: string;
  claimed?: string;
  pending?: string;
  cashbackClaimable?: string;
  cashbackBlocked?: string;
  cashbackHeld?: string;
  cashbackBlockingReason?: SummaryTotalsDto['blocking_reason'];
  revShareLifetime?: string;
  /** Follow-trade claimable base units. Omitted leaves that family out. */
  followTradeClaimable?: string;
  /** Follow-trade held base units, with the reason the family reports. */
  followTradeHeld?: string;
  followTradeBlockingReason?: SummaryTotalsDto['blocking_reason'];
}

/** Unwindowed summary. Cashback claimable is what `canClaimEarnings` reads. */
export function earningsSummaryFixture(
  options: EarningsSummaryFixtureOptions = {},
): EarningsSummaryDto {
  const claimable = options.claimable ?? '0';
  const cashbackClaimable = options.cashbackClaimable ?? claimable;
  const revShareLifetime = options.revShareLifetime ?? '0';
  const followTradeClaimable = options.followTradeClaimable;

  return {
    lifetime_total: options.lifetimeTotal ?? '58500000',
    window: null,
    claimable,
    held: options.held ?? '0',
    blocked: options.blocked ?? '0',
    voided: '0',
    pending: options.pending ?? '0',
    claimed: options.claimed ?? '0',
    minimum_musd_base_units: '1000000',
    pairing_pending: false,
    self_earned: {
      ...totals('7650000'),
      by_claim_family: {
        REFERRAL_TRADE_FEE_CASHBACK: {
          ...totals('7650000', {
            claimable: cashbackClaimable,
            ...(options.cashbackBlocked === undefined
              ? {}
              : { blocked: options.cashbackBlocked }),
            ...(options.cashbackHeld === undefined
              ? {}
              : { held: options.cashbackHeld }),
            ...(options.cashbackBlockingReason === undefined
              ? {}
              : { blocking_reason: options.cashbackBlockingReason }),
          }),
          by_address: [],
        },
      },
    },
    earned_by_others: {
      ...totals(revShareLifetime),
      by_claim_family: {
        REFERRAL_REV_SHARE: totals(revShareLifetime),
        ...(followTradeClaimable === undefined
          ? {}
          : {
              SOCIAL_FOLLOW_TRADE: totals(followTradeClaimable, {
                claimable: followTradeClaimable,
                ...(options.followTradeHeld === undefined
                  ? {}
                  : { held: options.followTradeHeld }),
                ...(options.followTradeBlockingReason === undefined
                  ? {}
                  : { blocking_reason: options.followTradeBlockingReason }),
              }),
            }),
      },
    },
  };
}

/** $5 of cashback. Above the $1 minimum, so a referee can claim it. */
export const CLAIMABLE_EARNINGS_SUMMARY = earningsSummaryFixture({
  lifetimeTotal: '5000000',
  claimable: '5000000',
  cashbackClaimable: '5000000',
});

/** Exactly $1 of cashback, the claim minimum. */
export const EXACT_DOLLAR_EARNINGS_SUMMARY = earningsSummaryFixture({
  lifetimeTotal: '1000000',
  claimable: '1000000',
  cashbackClaimable: '1000000',
});

/** Under $1, with held and blocked money, so the card shows Paused. */
export const PAUSED_EARNINGS_SUMMARY = earningsSummaryFixture({
  lifetimeTotal: '112500000',
  claimable: '500000',
  held: '100000000',
  blocked: '12000000',
  cashbackClaimable: '0',
});

/** Nothing left to claim. The card shows a disabled Claimed button. */
export const CLAIMED_EARNINGS_SUMMARY = earningsSummaryFixture({
  lifetimeTotal: '2500000',
  claimable: '0',
  claimed: '2500000',
  cashbackClaimable: '0',
});

/** Referrer funnel reads rev-share lifetime as eligible fees ($41.75). */
export const REFERRER_FUNNEL_SUMMARY = earningsSummaryFixture({
  revShareLifetime: '41750000',
  lifetimeTotal: '41750000',
});

/**
 * Blocked cashback whose family reason is UNDER_REVIEW. The history screen
 * turns this into the paused banner.
 */
export const UNDER_REVIEW_EARNINGS_SUMMARY = earningsSummaryFixture({
  lifetimeTotal: '12000000',
  claimable: '0',
  blocked: '12000000',
  cashbackClaimable: '0',
  cashbackBlocked: '12000000',
  cashbackBlockingReason: 'UNDER_REVIEW',
});

/**
 * $9.15 of follow-trade income held for tax, while cashback and revenue share
 * hold nothing. Only the copy-trading family reads `TAX_DETERMINATION_REQUIRED`.
 */
export const TAX_HELD_EARNINGS_SUMMARY = earningsSummaryFixture({
  lifetimeTotal: '9150000',
  claimable: '0',
  held: '9150000',
  cashbackClaimable: '0',
  followTradeClaimable: '0',
  followTradeHeld: '9150000',
  followTradeBlockingReason: 'TAX_DETERMINATION_REQUIRED',
});

/** Summary a refusal refresh returns, with the hold that opens the sheet. */
export const REFUSAL_REFRESH_SUMMARY = earningsSummaryFixture({
  lifetimeTotal: '58500000',
  claimable: '0',
  held: '12000000',
  cashbackClaimable: '0',
});

/**
 * Windowed last-7 read. `claimable` is omitted so it cannot overwrite the
 * unwindowed balance cached for the claim card.
 */
export function windowedEarningsSummary(
  summary: EarningsSummaryDto,
  from: string,
  to: string | undefined,
): EarningsSummaryDto {
  return {
    ...summary,
    window: { from, to: to ?? null },
    claimable: undefined,
  };
}

export const REFERRAL_FUNNEL_FIXTURE: ReferralFunnelDto = {
  enrolled: 12,
  earning_generating: 5,
};

export function earningRow(index: number): LedgerEarningEntryDto {
  return {
    type: 'earning',
    id: `earn-${index}`,
    earning_origin_type: 'SWAPS_FEE_CASHBACK',
    musd_amount: '1000000',
    voided_musd_amount: '0',
    fee_amount_usd: '1',
    entry_count: 1,
    transaction_hash: null,
    chain_id: null,
    ledger_timestamp: '2026-09-01T00:00:00.000Z',
    claim_status: 'unclaimed',
    claimable_at: '2026-09-02T00:00:00.000Z',
    swaps_source: null,
    perps_source: null,
    predict_source: null,
  };
}

export function referralEarningRow(index: number): LedgerEarningEntryDto {
  return {
    ...earningRow(index),
    earning_origin_type: 'REFERRAL_REV_SHARE',
  };
}

export const EARNINGS_HISTORY_ROW: LedgerEntryDto = earningRow(0);

export const CASHBACK_LEDGER_FIXTURE: LedgerEarningEntryDto[] = Array.from(
  { length: 8 },
  (_, index) => earningRow(index),
);

export const COMMISSIONS_FIXTURE: CommissionEntryView[] = [
  {
    id: 'commission-1',
    earning_origin_type: 'SOCIAL_FOLLOW_TRADE',
    day: '2026-09-01',
    token: { key: 'SWAPS:eip155:1/slip44:60', symbol: 'ETH', source: 'SWAPS' },
    musd_amount: '1000000',
    fee_amount_usd: '1.00',
    fill_count: 1,
    copied_times: 2,
  },
];

export const PENDING_CLAIM_FIXTURE: ClaimDto = {
  id: 'claim-pending-1',
  beneficiary_profile_id: REWARDS_MONEY_PROFILE_ID,
  money_account_address: REWARDS_MONEY_ACCOUNT_ADDRESS,
  earning_origin_types: ['SWAPS_FEE_CASHBACK'],
  gross_amount: '2500000',
  withheld_amount: '0',
  net_amount: '2500000',
  withholding_rate_bps: 0,
  nonce: null,
  signature: null,
  valid_before: null,
  settled_block: null,
  settled_tx_hash: null,
  settled_at: null,
  released_at: null,
  status: 'PENDING_SIGNATURE',
  route: 'referral-trade-fee-cashback',
  payout_method: 'VOUCHER',
  created_at: '2026-09-01T00:00:00.000Z',
  updated_at: '2026-09-01T00:00:00.000Z',
};

const EMPTY_REVSHARE_BY_PRODUCT: NonNullable<
  ReferralMeDto['earn_rates']['revshare_by_product']
> = { perps: null, swaps: null, predict: null };

const EMPTY_CASHBACK_BY_PRODUCT: NonNullable<
  ReferralMeDto['earn_rates']['cashback_by_product']
> = { perps: null, swaps: null, predict: null };

const EMPTY_COPY_TRADING_BY_PRODUCT: NonNullable<
  ReferralMeDto['earn_rates']['copy_trading_by_product']
> = { perps: null, swaps: null };

/**
 * Earn rates with every field null, including the per-product maps.
 * The next DTO field belongs here so unit tests do not each rewrite the shape.
 */
export const EMPTY_EARN_RATES: ReferralMeDto['earn_rates'] = {
  cashback_rate_bps: null,
  cashback_earning_start: null,
  cashback_earning_end: null,
  revshare_rate_bps: null,
  revshare_earning_start: null,
  revshare_earning_end: null,
  revshare_by_product: EMPTY_REVSHARE_BY_PRODUCT,
  cashback_by_product: EMPTY_CASHBACK_BY_PRODUCT,
  copy_trading_by_product: EMPTY_COPY_TRADING_BY_PRODUCT,
};

/**
 * A fresh earn-rates object. Pass only the rates a test asserts; a product
 * map replaces that map wholesale.
 *
 * @param overrides - Fields that replace the empty rates.
 * @returns Earn rates, with the empty product maps copied.
 */
export function earnRatesFixture(
  overrides: Partial<ReferralMeDto['earn_rates']> = {},
): ReferralMeDto['earn_rates'] {
  return {
    ...EMPTY_EARN_RATES,
    revshare_by_product: { ...EMPTY_REVSHARE_BY_PRODUCT },
    cashback_by_product: { ...EMPTY_CASHBACK_BY_PRODUCT },
    copy_trading_by_product: { ...EMPTY_COPY_TRADING_BY_PRODUCT },
    ...overrides,
  };
}

/**
 * What a test changes on a persona's referral-me. Fields replace the persona's
 * value. `localizedText` merges key by key into `localized_text`, and a key set to `undefined`
 * stands for a payload cached before the server added it.
 */
export type ReferralMeOverrides = Partial<
  Omit<ReferralMeDto, 'localized_text'>
> & {
  localizedText?: { [Key in keyof ReferralLocalizedText]?: string };
};

export function referralMeFixture(
  persona: MoneyDashboardPersona,
  overrides: ReferralMeOverrides = {},
): ReferralMeDto {
  const referrer = persona === 'referrer';
  const referee = persona === 'referee';
  const { localizedText, ...fields } = overrides;

  return {
    roles: referrer ? ['REFERRER'] : referee ? ['REFEREE'] : [],
    ui_variant: referrer ? 'REFERRER' : referee ? 'REFEREE' : 'NONE',
    user_type: 'REGULAR',
    status: 'ACTIVE',
    referral_code: referrer
      ? {
          code: 'SOPHIE',
          kind: 'standard',
          status: 'ACTIVE',
          share_url: 'https://link.metamask.io/invite?code=SOPHIE',
        }
      : null,
    referral_code_status: referrer ? 'ACTIVE' : null,
    referred_by: referee ? { referral_code: 'SOPHIE' } : null,
    earn_rates: earnRatesFixture(),
    localized_text: { ...REFERRAL_LOCALIZED_TEXT, ...localizedText },
    invite_hero: null,
    excluded_regions: [],
    ...fields,
  };
}

export const REFEREE_INVITED_BENEFIT_TITLE = '30% on Perps';

export function referralMeWithInvitedBenefit(
  invitedBenefitTitle: string = REFEREE_INVITED_BENEFIT_TITLE,
): ReferralMeDto {
  return referralMeFixture('referee', {
    localizedText: { invitedBenefitTitle },
  });
}

/**
 * The three gates a claim checks before it asks for a voucher. An omitted
 * gate follows `claimReady`.
 */
export interface ClaimSubmissionGates {
  /** `moneyAccountVaultConfig` for Monad mainnet. */
  monadVault?: boolean;
  /** Gas sponsorship for the vault chain. */
  gasSponsorship?: boolean;
  /** Primary Money account the voucher pays into. */
  moneyAccount?: boolean;
}

export interface RewardsMoneyViewStateOptions {
  persona?: MoneyDashboardPersona;
  summary?: EarningsSummaryDto | null;
  /**
   * Cached `GET /referral/me`. Omitted uses the persona fixture. The Settings
   * gear and referral field read this cache, the `REFERRER` role, and geo.
   */
  referralMe?: ReferralMeDto;
  /** When false, referral me is loaded by the screen instead of the preset. */
  seedReferralMe?: boolean;
  /** Points subscription. Null leaves Rewards Settings on the referral field. */
  subscriptionId?: string | null;
  /** The subscription lookup has not settled, so `subscriptionId` reads as null. */
  subscriptionLookupPending?: boolean;
  /** Device country. Null fails open for a Money referral. */
  geoLocation?: string | null;
  /**
   * GeolocationController status. Defaults to `complete` when a location is
   * set. Set this without a location to seed an unresolved lookup.
   */
  geoStatus?: 'idle' | 'loading' | 'complete' | 'error';
  /** Remote `rewardsMoneyControllerEnabled`. The referral section needs it. */
  moneyControllerEnabled?: boolean;
  /** Session-only deeplink state for the invite-sheet lifecycle. */
  pendingReferralCode?: string | null;
  answeredReferralCode?: string | null;
  isReferralLinkPending?: boolean;
  /** Remote `glassHeaders`: the header floats over the content on glass. */
  glassHeaders?: boolean;
  /**
   * Remote `vipProgramEnabled`. With it on, the header shows the VIP icon for a
   * subscription that has VIP (see `vipSubscription`).
   */
  vipProgramEnabled?: boolean;
  /**
   * The active subscription has VIP features. Needs `subscriptionId`. Without
   * it the subscription is not VIP and the hidden title taps can unlock it.
   */
  vipSubscription?: boolean;
  /**
   * Social V1 on: the leaderboard flag and the A/B treatment that gate trading
   * commissions on the hero cards, the Earnings breakdown and the Performance
   * tab. Defaults on, so the Money screens show commissions as they always did.
   */
  socialV1?: boolean;
  /**
   * Turns on the Money account flag so Earn rewards can render. When
   * `geoLocation` is omitted, the location defaults to US.
   */
  showEarnRewards?: boolean;
  /**
   * A saved support preference, so Contact support opens the WebView without
   * the consent sheet.
   */
  supportPreferenceSaved?: boolean;
  /**
   * Monad Money account plus the vault and gas-sponsorship flags a claim
   * batch checks before it asks for a voucher.
   */
  claimReady?: boolean;
  /**
   * Turns one claim gate off while the others stay ready. Unset fields
   * follow `claimReady`.
   */
  claimGates?: ClaimSubmissionGates;
  /**
   * Epoch ms until Claim is enabled again. Set when a refusal's Retry-After
   * is still running.
   */
  claimWaitUntil?: number;
  /** Cached `GET /earnings/ledger` referral earnings first page. */
  referralEarningsLedger?: LedgerEarningEntryDto[];
}

/**
 * Redux for a Money screen. Spreads `rewardsMoneyInitialState` so later
 * slices (history, in-flight claims, claim locks) are present.
 */
export function rewardsMoneyViewState({
  persona = 'referee',
  summary = CLAIMABLE_EARNINGS_SUMMARY,
  claimReady = false,
  claimGates,
  claimWaitUntil,
  referralMe: referralMeOverride,
  seedReferralMe = true,
  subscriptionId = null,
  showEarnRewards = false,
  subscriptionLookupPending = false,
  geoLocation = showEarnRewards ? 'US' : null,
  geoStatus,
  moneyControllerEnabled = false,
  pendingReferralCode = null,
  answeredReferralCode = null,
  isReferralLinkPending = false,
  glassHeaders = false,
  vipProgramEnabled = false,
  vipSubscription = false,
  socialV1 = true,
  supportPreferenceSaved = false,
  referralEarningsLedger,
}: RewardsMoneyViewStateOptions = {}) {
  const profileId = REWARDS_MONEY_PROFILE_ID;
  const referralMe = seedReferralMe
    ? (referralMeOverride ?? referralMeFixture(persona))
    : undefined;
  const account = moneyAccount();
  const monadVault = claimGates?.monadVault ?? claimReady;
  const gasSponsorship = claimGates?.gasSponsorship ?? claimReady;
  const includeMoneyAccount = claimGates?.moneyAccount ?? claimReady;
  const remoteFeatureFlags: Record<string, unknown> = {};
  if (monadVault) {
    remoteFeatureFlags.moneyAccountVaultConfig = MONAD_VAULT;
  }
  if (gasSponsorship) {
    remoteFeatureFlags.gasFeesSponsoredNetwork = {
      [MONAD_MAINNET_CHAIN_ID]: true,
    };
  }
  if (moneyControllerEnabled) {
    remoteFeatureFlags.rewardsMoneyControllerEnabled = {
      enabled: true,
      minimumVersion: '1.0.0',
    };
  }
  if (glassHeaders) {
    remoteFeatureFlags.glassHeaders = {
      enabled: true,
      minimumVersion: '1.0.0',
    };
  }
  if (vipProgramEnabled) {
    remoteFeatureFlags.vipProgramEnabled = {
      enabled: true,
      minimumVersion: '1.0.0',
    };
  }
  if (showEarnRewards) {
    remoteFeatureFlags.moneyEnableMoneyAccount = {
      enabled: true,
      minimumVersion: '0.0.0',
    };
  }
  if (socialV1) {
    remoteFeatureFlags.aiSocialLeaderboardEnabled = {
      enabled: true,
      minimumVersion: '1.0.0',
    };
    remoteFeatureFlags[SOCIAL_V1_AB_KEY] = SocialV1Variant.Treatment;
  }

  return createStateFixture()
    .withMinimalAccounts()
    .withMinimalMainnetNetwork()
    .withMinimalKeyringController()
    .withMinimalAnalyticsController()
    .withAccountTreeForSelectedAccount()
    .withRemoteFeatureFlags(remoteFeatureFlags)
    .withOverrides({
      rewards: {
        ...pointsRewardsInitialState,
        candidateSubscriptionId: subscriptionLookupPending
          ? 'pending'
          : subscriptionId,
      },
      ...(supportPreferenceSaved
        ? {
            security: {
              shouldShowConsentSheet: false,
              dataSharingPreference: false,
            },
          }
        : {}),
      rewardsMoney: {
        ...rewardsMoneyInitialState,
        referralMe: referralMe
          ? {
              [profileId]: { loading: false, error: false, data: referralMe },
            }
          : {},
        earningsSummary: {
          [profileId]: {
            loading: false,
            error: false,
            data: summary,
          },
        },
        pendingReferralCode,
        answeredReferralCode,
        isReferralLinkPending,
        ...(referralEarningsLedger === undefined
          ? {}
          : {
              referralEarningsLedger: {
                [profileId]: referralEarningsLedger,
              },
            }),
        ...(claimWaitUntil === undefined
          ? {}
          : {
              claimWaitingUntil: {
                [profileId]: claimWaitUntil,
              },
            }),
      },
      engine: {
        backgroundState: {
          ...withMoneyAccountOverrides(account, { includeMoneyAccount }).engine
            .backgroundState,
          AuthenticationController: {
            srpSessionData: {
              [REWARDS_MONEY_KEYRING_ID]: {
                profile: { profileId },
              },
            },
          },
          ...(geoLocation != null || geoStatus
            ? {
                GeolocationController: {
                  ...(geoLocation != null ? { location: geoLocation } : {}),
                  status: geoStatus ?? 'complete',
                },
              }
            : {}),
          ...(subscriptionId
            ? {
                RewardsController: {
                  activeAccount: {
                    account: `eip155:1:${REWARDS_MONEY_ACCOUNT_ADDRESS}`,
                    subscriptionId,
                    perpsFeeDiscount: null,
                    lastPerpsDiscountRateFetched: null,
                  },
                  ...(vipSubscription
                    ? {
                        subscriptions: {
                          [subscriptionId]: {
                            id: subscriptionId,
                            features: { vip: { enabled: true } },
                          },
                        },
                      }
                    : {}),
                },
              }
            : {}),
        },
      },
    })
    .build();
}
