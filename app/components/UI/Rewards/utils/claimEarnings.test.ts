import { ethers } from 'ethers';
import { base58 } from 'ethers/lib/utils';
import { SolScope } from '@metamask/keyring-api';
import { KeyringTypes } from '@metamask/keyring-controller';
import ExtendedKeyringTypes from '../../../../constants/keyringTypes';
import { ORIGIN_METAMASK } from '@metamask/controller-utils';
import { TransactionType } from '@metamask/transaction-controller';
import type { Hex } from '@metamask/utils';
import { RewardsMoneyClaimRefusalError } from '../../../../core/Engine/controllers/rewards-money-controller/services/rewards-money-data-service';
import type {
  ClaimDto,
  ClaimInitiateDto,
  ClaimVoucherDto,
  EarningsSummaryDto,
  InitiateClaimResult,
  LedgerClaimEntryDto,
  LedgerEarningEntryDto,
} from '../../../../core/Engine/controllers/rewards-money-controller/types';
import Engine from '../../../../core/Engine';
import { byAddressRowFixture } from '../../../../../tests/component-view/presets/rewardsMoney';
import { addTransactionBatch } from '../../../../util/transaction-controller';
import { isMonadMainnetChainId } from '../../../../util/networks';
import { getProviderByChainId } from '../../../../util/notifications/methods/common';
import type { MoneyAccountVaultConfig } from '../../../../selectors/featureFlagController/moneyAccount';
import {
  buildMoneyAccountDepositBatch,
  getMoneyAccountDepositAssetAddress,
} from '../../Money/utils/moneyAccountTransactions';
import {
  buildReceiveWithAuthorizationData,
  canClaimEarnings,
  cashbackMeetsClaimMinimum,
  claimBlockedOnThisDevice,
  claimHasUnsignableAddress,
  claimWaitCaption,
  claimWaitMinutesRemaining,
  displayClaimTotals,
  familyDisplayTotals,
  claimRouteOptions,
  showEarningsIndicator,
  claimRoutesForSummary,
  routesSignableOnDevice,
  selectClaimRoutes,
  canSignEarningAddress,
  evmAddressFromEarningAddress,
  bitcoinAddressFromEarningAddress,
  bitcoinProofHex,
  solanaAddressFromEarningAddress,
  stellarAddressFromEarningAddress,
  signSolanaClaimMessage,
  signStellarClaimMessage,
  claimFailureReason,
  claimOutcomeIsPartial,
  claimToastKey,
  claimToastText,
  claimTypeForRoute,
  isClaimSubmittable,
  isTaxDeterminationRefusal,
  isPendingClaimRow,
  mergeInFlightClaims,
  runEarningsClaim,
  submitClaimVoucher,
  type ClaimRouteOutcome,
} from './claimEarnings';

jest.mock('@metamask/eth-snap-keyring/v2', () => ({
  isSnapKeyring: (keyring: { submitRequest?: unknown }) =>
    typeof keyring?.submitRequest === 'function',
}));

jest.mock('../../../../core/Engine', () => ({
  __esModule: true,
  default: {
    context: {
      NetworkController: { findNetworkClientIdByChainId: jest.fn() },
      KeyringController: { withKeyringV2: jest.fn(), state: { keyrings: [] } },
    },
    controllerMessenger: {
      subscribe: jest.fn(),
      unsubscribe: jest.fn(),
    },
  },
}));
jest.mock('../../../../util/transaction-controller', () => ({
  __esModule: true,
  addTransactionBatch: jest.fn(),
}));
jest.mock('../../../../util/networks', () => ({
  isMonadMainnetChainId: jest.fn(),
}));
jest.mock('../../../../util/notifications/methods/common', () => ({
  getProviderByChainId: jest.fn(),
}));
jest.mock('../../Money/utils/moneyAccountTransactions', () => ({
  buildMoneyAccountDepositBatch: jest.fn(),
  getMoneyAccountDepositAssetAddress: jest.fn(),
}));

const mockAddTransactionBatch = jest.mocked(addTransactionBatch);
const mockIsMonadMainnetChainId = jest.mocked(isMonadMainnetChainId);
const mockGetProviderByChainId = jest.mocked(getProviderByChainId);
const mockBuildDepositBatch = jest.mocked(buildMoneyAccountDepositBatch);
const mockGetDepositAssetAddress = jest.mocked(
  getMoneyAccountDepositAssetAddress,
);
const mockFindNetworkClientIdByChainId = jest.mocked(
  Engine.context.NetworkController.findNetworkClientIdByChainId,
);
const mockSubscribe = jest.mocked(Engine.controllerMessenger.subscribe);

const ONE_DOLLAR = '1000000';
const UNDER_DOLLAR = '999999';

const voucher: ClaimVoucherDto = {
  claim_id: 'claim-1',
  from: '0x1111111111111111111111111111111111111111',
  to: '0x2222222222222222222222222222222222222222',
  value: ONE_DOLLAR,
  valid_after: 0,
  valid_before: 60,
  nonce: '0x' + '11'.repeat(32),
  signature: '0x' + '22'.repeat(65),
};

const opened = (id = 'claim-1'): ClaimInitiateDto => ({
  claim: { id } as ClaimInitiateDto['claim'],
  voucher,
  excluded: [],
  status: 'OPENED',
});

function summary(options: {
  claimable: string;
  cashback?: string;
  revShare?: string;
  followTrade?: string;
  minimum?: string;
}): EarningsSummaryDto {
  return {
    lifetime_total: '0',
    window: null,
    claimable: options.claimable,
    pending: '0',
    claimed: '0',
    voided: '0',
    minimum_musd_base_units: options.minimum ?? ONE_DOLLAR,
    pairing_pending: false,
    self_earned: {
      lifetime: '0',
      pending: '0',
      claimed: '0',
      voided: '0',
      by_claim_family: {
        REFERRAL_TRADE_FEE_CASHBACK: {
          lifetime: '0',
          claimable: options.cashback,
          pending: '0',
          claimed: '0',
          voided: '0',
          by_address: [],
        },
      },
    },
    earned_by_others: {
      lifetime: '0',
      pending: '0',
      claimed: '0',
      voided: '0',
      by_claim_family: {
        REFERRAL_REV_SHARE: {
          lifetime: '0',
          claimable: options.revShare,
          pending: '0',
          claimed: '0',
          voided: '0',
        },
        SOCIAL_FOLLOW_TRADE: {
          lifetime: '0',
          claimable: options.followTrade,
          pending: '0',
          claimed: '0',
          voided: '0',
        },
      },
    },
  };
}

describe('cashbackMeetsClaimMinimum', () => {
  it('is true at the summary minimum', () => {
    expect(
      cashbackMeetsClaimMinimum(
        summary({ claimable: ONE_DOLLAR, cashback: ONE_DOLLAR }),
      ),
    ).toBe(true);
  });

  it('is false below the minimum', () => {
    expect(
      cashbackMeetsClaimMinimum(
        summary({ claimable: UNDER_DOLLAR, cashback: UNDER_DOLLAR }),
      ),
    ).toBe(false);
  });

  it('is false when cashback is absent', () => {
    expect(
      cashbackMeetsClaimMinimum(summary({ claimable: '0', cashback: '0' })),
    ).toBe(false);
  });

  it('is false when the summary is missing', () => {
    expect(cashbackMeetsClaimMinimum(null)).toBe(false);
    expect(cashbackMeetsClaimMinimum(undefined)).toBe(false);
  });
});

describe('displayClaimTotals', () => {
  it('keeps a route at the minimum available', () => {
    expect(
      displayClaimTotals(
        summary({ claimable: ONE_DOLLAR, cashback: ONE_DOLLAR }),
      ),
    ).toEqual({ claimable: ONE_DOLLAR, pending: '0' });
  });

  it('moves a route under the minimum into pending', () => {
    expect(
      displayClaimTotals(
        summary({ claimable: UNDER_DOLLAR, cashback: UNDER_DOLLAR }),
      ),
    ).toEqual({ claimable: '0', pending: UNDER_DOLLAR });
  });

  it('keeps cashback available and moves revenue share under the minimum', () => {
    const mixed = summary({
      claimable: '1400000',
      cashback: ONE_DOLLAR,
      revShare: '400000',
    });
    mixed.pending = '250000';

    expect(displayClaimTotals(mixed)).toEqual({
      claimable: ONE_DOLLAR,
      pending: '650000',
    });
  });

  it('adds delay pending to a route under the minimum', () => {
    const below = summary({
      claimable: UNDER_DOLLAR,
      cashback: UNDER_DOLLAR,
    });
    below.pending = '100000';

    expect(displayClaimTotals(below)).toEqual({
      claimable: '0',
      pending: '1099999',
    });
  });

  it('leaves a route in claimable when the minimum is missing', () => {
    const missing = summary({
      claimable: UNDER_DOLLAR,
      cashback: UNDER_DOLLAR,
      minimum: '',
    });

    expect(displayClaimTotals(missing)).toEqual({
      claimable: UNDER_DOLLAR,
      pending: '0',
    });
  });

  it('leaves a route in claimable when the minimum is unreadable', () => {
    const unreadable = summary({
      claimable: UNDER_DOLLAR,
      cashback: UNDER_DOLLAR,
      minimum: 'abc',
    });

    expect(displayClaimTotals(unreadable)).toEqual({
      claimable: UNDER_DOLLAR,
      pending: '0',
    });
  });

  it('leaves a server-closed route in blocked and a tax hold in held', () => {
    const closed = summary({
      claimable: ONE_DOLLAR,
      cashback: ONE_DOLLAR,
      revShare: '0',
    });
    closed.held = '2000000';
    closed.blocked = '400000';

    expect(displayClaimTotals(closed)).toEqual({
      claimable: ONE_DOLLAR,
      pending: '0',
    });
    expect(closed.held).toBe('2000000');
    expect(closed.blocked).toBe('400000');
  });

  it('keeps root claimable that no family accounts for', () => {
    expect(
      displayClaimTotals(summary({ claimable: '500000', cashback: '0' })),
    ).toEqual({ claimable: '500000', pending: '0' });
  });
});

describe('selectClaimRoutes', () => {
  const routes = [
    'referral-trade-fee-cashback',
    'referral-rev-share',
    'social-follow-trade',
  ] as const;

  it('keeps every route when tax does not narrow the press', () => {
    expect(selectClaimRoutes([...routes])).toEqual([...routes]);
  });

  it('keeps cashback only', () => {
    expect(selectClaimRoutes([...routes], { cashbackOnly: true })).toEqual([
      'referral-trade-fee-cashback',
    ]);
  });

  it('drops revenue share and follow-trade when income is omitted', () => {
    expect(selectClaimRoutes([...routes], { omitIncome: true })).toEqual([
      'referral-trade-fee-cashback',
    ]);
  });

  it('returns no routes when income is omitted from an income-only list', () => {
    expect(
      selectClaimRoutes(['referral-rev-share', 'social-follow-trade'], {
        omitIncome: true,
      }),
    ).toEqual([]);
  });

  it('cashback-only wins when both flags are set', () => {
    expect(
      selectClaimRoutes([...routes], { cashbackOnly: true, omitIncome: true }),
    ).toEqual(['referral-trade-fee-cashback']);
  });
});

const ON_DEVICE = 'eip155:0x1111111111111111111111111111111111111111';
const ELSEWHERE = 'eip155:0x3333333333333333333333333333333333333333';

describe('claimWaitCaption', () => {
  const text = {
    claimFailureWaitMinutesToast: 'Try again in {minutes} minutes.',
    claimFailureWaitToast: 'Try again later.',
  };

  it('counts whole minutes still left, and at least one while the wait is running', () => {
    expect(claimWaitMinutesRemaining(90_000, 0)).toBe(2);
    expect(claimWaitMinutesRemaining(1_000, 0)).toBe(1);
    expect(claimWaitMinutesRemaining(0, 1)).toBe(0);
  });

  it('fills the minutes in the wait sentence', () => {
    expect(claimWaitCaption(text, 120_000, 0)).toBe('Try again in 2 minutes.');
  });

  it('uses the later sentence when the template has no minutes placeholder', () => {
    expect(
      claimWaitCaption(
        { ...text, claimFailureWaitMinutesToast: 'Wait a bit' },
        120_000,
        0,
      ),
    ).toBe('Try again later.');
  });
});

describe('routesSignableOnDevice', () => {
  const canSign = (address: string) => address === ON_DEVICE;

  it('keeps a route whose claimable addresses are not listed', () => {
    const cashback = summary({
      claimable: ONE_DOLLAR,
      cashback: ONE_DOLLAR,
    });

    expect(
      routesSignableOnDevice(
        cashback,
        ['referral-trade-fee-cashback'],
        canSign,
      ),
    ).toEqual(['referral-trade-fee-cashback']);
    expect(claimBlockedOnThisDevice(cashback, undefined, canSign)).toBe(false);
    expect(claimHasUnsignableAddress(cashback, undefined, canSign)).toBe(false);
  });

  it('drops a cashback or follow-trade route when none of its claimable addresses can be signed here', () => {
    const cashback = summary({
      claimable: ONE_DOLLAR,
      cashback: ONE_DOLLAR,
    });
    cashback.self_earned.by_claim_family.REFERRAL_TRADE_FEE_CASHBACK.by_address =
      [byAddressRowFixture(ELSEWHERE, ONE_DOLLAR)];
    const follow = summary({
      claimable: ONE_DOLLAR,
      followTrade: ONE_DOLLAR,
      cashback: '0',
    });
    follow.earned_by_others.by_claim_family.SOCIAL_FOLLOW_TRADE.by_address = [
      byAddressRowFixture(ELSEWHERE, ONE_DOLLAR),
    ];

    expect(
      routesSignableOnDevice(
        cashback,
        ['referral-trade-fee-cashback'],
        canSign,
      ),
    ).toEqual([]);
    expect(
      routesSignableOnDevice(follow, ['social-follow-trade'], canSign),
    ).toEqual([]);
    expect(claimBlockedOnThisDevice(cashback, undefined, canSign)).toBe(true);
    expect(claimHasUnsignableAddress(cashback, undefined, canSign)).toBe(true);
    expect(
      claimBlockedOnThisDevice(follow, { includeFollowTrade: true }, canSign),
    ).toBe(true);
    expect(
      claimHasUnsignableAddress(follow, { includeFollowTrade: true }, canSign),
    ).toBe(true);
  });

  it('keeps the route when one claimable address can be signed here', () => {
    const cashback = summary({
      claimable: ONE_DOLLAR,
      cashback: ONE_DOLLAR,
    });
    cashback.self_earned.by_claim_family.REFERRAL_TRADE_FEE_CASHBACK.by_address =
      [
        byAddressRowFixture(ELSEWHERE, ONE_DOLLAR),
        byAddressRowFixture(ON_DEVICE, ONE_DOLLAR),
      ];

    expect(
      routesSignableOnDevice(
        cashback,
        ['referral-trade-fee-cashback'],
        canSign,
      ),
    ).toEqual(['referral-trade-fee-cashback']);
    expect(claimBlockedOnThisDevice(cashback, undefined, canSign)).toBe(false);
    expect(claimHasUnsignableAddress(cashback, undefined, canSign)).toBe(true);
  });

  it('leaves revenue share alone, since it has no address list', () => {
    const revShare = summary({
      claimable: ONE_DOLLAR,
      revShare: ONE_DOLLAR,
      cashback: '0',
    });

    expect(
      routesSignableOnDevice(revShare, ['referral-rev-share'], canSign),
    ).toEqual(['referral-rev-share']);
    expect(
      claimBlockedOnThisDevice(revShare, { includeRevShare: true }, canSign),
    ).toBe(false);
  });

  it('does not block a tax-only claim, which opens documentation rather than a proof', () => {
    const held = summary({ claimable: '0', cashback: '0' });

    expect(claimBlockedOnThisDevice(held, undefined, canSign)).toBe(false);
    expect(claimHasUnsignableAddress(held, undefined, canSign)).toBe(false);
  });
});

describe('claimRoutesForSummary', () => {
  it('posts cashback only when that family is at least $1', () => {
    expect(
      claimRoutesForSummary(
        summary({
          claimable: '2000000',
          cashback: ONE_DOLLAR,
          revShare: ONE_DOLLAR,
        }),
      ),
    ).toEqual(['referral-trade-fee-cashback']);

    expect(
      claimRoutesForSummary(
        summary({
          claimable: ONE_DOLLAR,
          cashback: UNDER_DOLLAR,
          revShare: ONE_DOLLAR,
        }),
      ),
    ).toEqual([]);
  });

  it('leaves the route off when cashback is under $1', () => {
    const split = summary({
      claimable: '1200000',
      cashback: '600000',
      revShare: '600000',
    });
    expect(canClaimEarnings(split)).toBe(false);
    expect(claimRoutesForSummary(split)).toEqual([]);
  });

  it('treats exactly $1 of cashback as claimable from the family balance', () => {
    const atMinimum = summary({
      claimable: ONE_DOLLAR,
      cashback: ONE_DOLLAR,
      revShare: ONE_DOLLAR,
    });

    expect(claimRoutesForSummary(atMinimum)).toEqual([
      'referral-trade-fee-cashback',
    ]);
    expect(canClaimEarnings(atMinimum)).toBe(true);
    expect(claimRoutesForSummary(atMinimum, { includeRevShare: true })).toEqual(
      ['referral-trade-fee-cashback', 'referral-rev-share'],
    );
  });

  it('lights the indicator when an open income route is held for tax', () => {
    const held = summary({ claimable: '0', cashback: '0', revShare: '0' });
    held.held = ONE_DOLLAR;
    const revShare = held.earned_by_others.by_claim_family.REFERRAL_REV_SHARE;
    if (revShare) {
      revShare.held = ONE_DOLLAR;
      revShare.blocking_reason = 'TAX_DETERMINATION_REQUIRED';
    }

    expect(showEarningsIndicator(held, { includeRevShare: true })).toBe(true);
    expect(showEarningsIndicator(held)).toBe(false);
    expect(
      showEarningsIndicator(
        { ...held, blocked: ONE_DOLLAR },
        { includeRevShare: true },
      ),
    ).toBe(true);
  });

  it('leaves revenue share off while that claim route is closed', () => {
    const revShare = summary({
      claimable: ONE_DOLLAR,
      cashback: '0',
      revShare: ONE_DOLLAR,
    });

    expect(claimRoutesForSummary(revShare)).toEqual([]);
    expect(canClaimEarnings(revShare)).toBe(false);
    expect(claimRoutesForSummary(revShare, { includeRevShare: true })).toEqual([
      'referral-rev-share',
    ]);
  });

  it('uses the summary minimum instead of a fixed $1', () => {
    const underRaisedMinimum = summary({
      claimable: ONE_DOLLAR,
      cashback: ONE_DOLLAR,
      minimum: '5000000',
    });
    expect(canClaimEarnings(underRaisedMinimum)).toBe(false);
    expect(claimRoutesForSummary(underRaisedMinimum)).toEqual([]);

    const aboveLoweredMinimum = summary({
      claimable: UNDER_DOLLAR,
      cashback: UNDER_DOLLAR,
      minimum: '500000',
    });
    expect(canClaimEarnings(aboveLoweredMinimum)).toBe(true);
    expect(claimRoutesForSummary(aboveLoweredMinimum)).toEqual([
      'referral-trade-fee-cashback',
    ]);
  });

  it('claims cashback then follow-trade when both families meet the minimum', () => {
    const both = summary({
      claimable: '2000000',
      cashback: ONE_DOLLAR,
      followTrade: ONE_DOLLAR,
    });

    expect(claimRoutesForSummary(both, { includeFollowTrade: true })).toEqual([
      'referral-trade-fee-cashback',
      'social-follow-trade',
    ]);
    expect(canClaimEarnings(both, { includeFollowTrade: true })).toBe(true);
    expect(claimRoutesForSummary(both)).toEqual([
      'referral-trade-fee-cashback',
    ]);
  });

  it('claims only follow-trade when cashback is empty and revenue share is closed', () => {
    const followTrade = summary({
      claimable: ONE_DOLLAR,
      cashback: '0',
      revShare: ONE_DOLLAR,
      followTrade: ONE_DOLLAR,
    });

    expect(
      claimRoutesForSummary(followTrade, {
        includeFollowTrade: true,
      }),
    ).toEqual(['social-follow-trade']);
    expect(claimRoutesForSummary(followTrade)).toEqual([]);
    expect(
      claimRoutesForSummary(followTrade, {
        includeFollowTrade: false,
      }),
    ).toEqual([]);
    expect(canClaimEarnings(followTrade, { includeFollowTrade: false })).toBe(
      false,
    );
    expect(canClaimEarnings(followTrade, { includeFollowTrade: true })).toBe(
      true,
    );
    expect(canClaimEarnings(followTrade)).toBe(false);
  });

  it('leaves follow-trade off below the minimum or when the family is absent', () => {
    const below = summary({
      claimable: UNDER_DOLLAR,
      followTrade: UNDER_DOLLAR,
    });
    const absent = summary({
      claimable: ONE_DOLLAR,
      cashback: ONE_DOLLAR,
    });

    expect(claimRoutesForSummary(below)).toEqual([]);
    expect(claimRoutesForSummary(below, { includeFollowTrade: true })).toEqual(
      [],
    );
    expect(canClaimEarnings(below)).toBe(false);
    expect(claimRoutesForSummary(absent)).toEqual([
      'referral-trade-fee-cashback',
    ]);
    expect(canClaimEarnings(absent)).toBe(true);
  });

  it('does not claim when the summary minimum is missing', () => {
    const noMinimum = summary({
      claimable: ONE_DOLLAR,
      cashback: ONE_DOLLAR,
      minimum: '',
    });
    expect(canClaimEarnings(noMinimum)).toBe(false);
    expect(claimRoutesForSummary(null)).toEqual([]);
  });

  it('adds follow-trade only when the route is open and that family meets the minimum', () => {
    const followTrade = summary({
      claimable: '0',
      followTrade: ONE_DOLLAR,
    });
    const open = { includeFollowTrade: true };

    expect(claimRoutesForSummary(followTrade, open)).toEqual([
      'social-follow-trade',
    ]);
    expect(claimRoutesForSummary(followTrade)).toEqual([]);
    expect(canClaimEarnings(followTrade)).toBe(false);
    expect(canClaimEarnings(followTrade, open)).toBe(true);
    const formUrl = 'https://tax.example/form';
    expect(claimRouteOptions(formUrl, true).includeFollowTrade).toBe(true);
    expect(claimRouteOptions(formUrl, false).includeFollowTrade).toBe(false);
    expect(claimRouteOptions(formUrl, undefined).includeFollowTrade).toBe(
      false,
    );
    expect(claimRouteOptions('', true).includeFollowTrade).toBe(false);
    expect(claimRouteOptions(undefined, true).includeFollowTrade).toBe(false);
  });
});

describe('claimRouteOptions', () => {
  const formUrl = 'https://tax.example/form';

  it('includes follow-trade only when the tax form and claim route are both open', () => {
    expect(claimRouteOptions(formUrl, true)).toEqual({
      includeFollowTrade: true,
      includeRevShare: false,
    });
    expect(claimRouteOptions(formUrl, false).includeFollowTrade).toBe(false);
    expect(claimRouteOptions(formUrl, undefined).includeFollowTrade).toBe(
      false,
    );
    expect(claimRouteOptions('', true).includeFollowTrade).toBe(false);
    expect(claimRouteOptions(undefined, true).includeFollowTrade).toBe(false);
  });

  it('includes revenue share only when the tax form and claim route are both open', () => {
    expect(claimRouteOptions(formUrl, false, true)).toEqual({
      includeFollowTrade: false,
      includeRevShare: true,
    });
    expect(claimRouteOptions(formUrl, true, true)).toEqual({
      includeFollowTrade: true,
      includeRevShare: true,
    });
    expect(claimRouteOptions(formUrl, true, false).includeRevShare).toBe(false);
    expect(claimRouteOptions(formUrl, true, undefined).includeRevShare).toBe(
      false,
    );
    expect(claimRouteOptions('', false, true).includeRevShare).toBe(false);
    expect(claimRouteOptions(undefined, false, true).includeRevShare).toBe(
      false,
    );
  });
});

describe('isClaimSubmittable', () => {
  const ready = {
    moneyAccountAddress: '0xabc',
    chainId: '0x8f',
    isMonadMainnet: true,
    isSponsored: true,
  };

  it('allows a sponsored Monad money account', () => {
    expect(isClaimSubmittable(ready)).toBe(true);
  });

  it('refuses when the account, chain, or sponsorship is missing', () => {
    expect(
      isClaimSubmittable({ ...ready, moneyAccountAddress: undefined }),
    ).toBe(false);
    expect(isClaimSubmittable({ ...ready, chainId: undefined })).toBe(false);
    expect(isClaimSubmittable({ ...ready, isMonadMainnet: false })).toBe(false);
    expect(isClaimSubmittable({ ...ready, isSponsored: false })).toBe(false);
  });
});

describe('claimToastKey', () => {
  it('uses the partial sentence when a paid claim deferred the rest', () => {
    expect(
      claimToastKey([
        {
          route: 'referral-trade-fee-cashback',
          submitted: true,
          opened: true,
          excludedReasons: ['VELOCITY_LIMIT_DEFERRED'],
        },
      ]),
    ).toBe('claimPartialSuccessToast');
  });

  it('uses success when any voucher was submitted', () => {
    expect(
      claimToastKey([
        {
          route: 'referral-trade-fee-cashback',
          submitted: true,
          opened: true,
        },
        {
          route: 'referral-rev-share',
          submitted: false,
          opened: false,
          reason: 'UNDER_REVIEW',
        },
      ]),
    ).toBe('claimSuccessToast');
  });

  it('keeps a suspension, a hold, and a void off the retry toast', () => {
    for (const reason of ['SUSPENDED', 'UNDER_REVIEW', 'VOIDED']) {
      expect(
        claimToastKey([
          {
            route: 'referral-trade-fee-cashback',
            submitted: false,
            opened: false,
            reason,
          },
        ]),
      ).toBe('claimFailureToast');
    }
  });

  it('tells a short hourly budget to wait', () => {
    expect(
      claimToastKey([
        {
          route: 'referral-trade-fee-cashback',
          submitted: false,
          opened: false,
          reason: 'VELOCITY_LIMIT_EXCEEDED',
        },
      ]),
    ).toBe('claimFailureWaitToast');
  });

  it('tells a rate limit and a lapse cooldown to wait', () => {
    for (const reason of ['RATE_LIMITED', 'CLAIM_COOLDOWN']) {
      expect(
        claimToastKey([
          {
            route: 'referral-trade-fee-cashback',
            submitted: false,
            opened: false,
            reason,
          },
        ]),
      ).toBe('claimFailureWaitToast');
    }
  });

  it('picks the actionable sentence when the routes disagree', () => {
    expect(
      claimToastKey([
        {
          route: 'referral-trade-fee-cashback',
          submitted: false,
          opened: false,
          reason: 'UNDER_REVIEW',
        },
        {
          route: 'referral-rev-share',
          submitted: false,
          opened: false,
          reason: 'AWAITING_RELEASE',
        },
      ]),
    ).toBe('claimFailureWaitToast');

    expect(
      claimToastKey([
        {
          route: 'referral-trade-fee-cashback',
          submitted: false,
          opened: false,
          reason: 'BELOW_MINIMUM',
        },
      ]),
    ).toBe('claimFailureMinimumToast');
  });

  it('uses the retry sentence when the batch never submits', () => {
    expect(
      claimToastKey([
        {
          route: 'referral-trade-fee-cashback',
          submitted: false,
          opened: true,
          reason: 'BATCH_NOT_SUBMITTED',
        },
      ]),
    ).toBe('claimFailureRetryToast');
  });

  it('uses the retry sentence when login keys are unavailable', () => {
    expect(
      claimToastKey([
        {
          route: 'referral-trade-fee-cashback',
          submitted: false,
          opened: false,
          reason: 'JWKS_UNAVAILABLE',
        },
      ]),
    ).toBe('claimFailureRetryToast');
  });

  it('uses the retry sentence when the Money Account check does not answer', () => {
    expect(
      claimToastKey([
        {
          route: 'referral-trade-fee-cashback',
          submitted: false,
          opened: false,
          reason: 'MONEY_ACCOUNT_CHECK_UNAVAILABLE',
        },
      ]),
    ).toBe('claimFailureRetryToast');
  });

  it.each([
    ['NO_ELIGIBLE_BALANCE', 'claimFailureNoEligibleBalanceToast'],
    ['EARNING_ADDRESS_UNSCREENABLE', 'claimFailureUnavailableToast'],
    ['UNSUPPORTED_EARNING_ADDRESS', 'claimFailureUnavailableToast'],
    ['EARNING_ADDRESS_MISSING', 'claimFailureContactSupportToast'],
    ['TAX_DETERMINATION_REQUIRED', 'claimFailureUnavailableToast'],
    ['PAYOUT_ADDRESS_NOT_MONEY_ACCOUNT', 'claimFailureUnavailableToast'],
  ] as const)(
    'uses the %s sentence when the claim pays nothing',
    (reason, toast) => {
      expect(
        claimToastKey([
          {
            route: 'referral-trade-fee-cashback',
            submitted: false,
            opened: false,
            reason,
          },
        ]),
      ).toBe(toast);
    },
  );

  it('uses the too-large sentence when a day cannot fit any claim', () => {
    expect(
      claimToastKey([
        {
          route: 'referral-trade-fee-cashback',
          submitted: false,
          opened: false,
          reason: 'CLAIM_TOO_LARGE',
        },
      ]),
    ).toBe('claimFailureTooLargeToast');
  });

  it('uses the partial sentence before the too-large one when both groups were left', () => {
    expect(
      claimToastKey([
        {
          route: 'referral-trade-fee-cashback',
          submitted: true,
          opened: true,
          excludedReasons: ['CLAIM_TOO_LARGE', 'VELOCITY_LIMIT_DEFERRED'],
        },
      ]),
    ).toBe('claimPartialSuccessToast');
  });

  it('uses success when a paid claim also left an unpayable group', () => {
    for (const reason of [
      'CLAIM_TOO_LARGE',
      'EARNING_ADDRESS_MISSING',
      'EARNING_ADDRESS_UNSCREENABLE',
      'TAX_DETERMINATION_REQUIRED',
    ]) {
      expect(
        claimToastKey([
          {
            route: 'referral-trade-fee-cashback',
            submitted: true,
            opened: true,
            excludedReasons: [reason],
          },
        ]),
      ).toBe('claimSuccessToast');
    }
  });
});

describe('isTaxDeterminationRefusal', () => {
  it('is true only when nothing was submitted and a route needs tax documentation', () => {
    expect(
      isTaxDeterminationRefusal([
        {
          route: 'referral-trade-fee-cashback',
          submitted: false,
          opened: false,
          reason: 'TAX_DETERMINATION_REQUIRED',
        },
      ]),
    ).toBe(true);
    expect(
      isTaxDeterminationRefusal([
        {
          route: 'referral-trade-fee-cashback',
          submitted: true,
          opened: true,
          reason: 'TAX_DETERMINATION_REQUIRED',
        },
      ]),
    ).toBe(false);
    expect(
      isTaxDeterminationRefusal([
        {
          route: 'referral-trade-fee-cashback',
          submitted: false,
          opened: false,
          reason: 'UNDER_REVIEW',
        },
      ]),
    ).toBe(false);
  });
});

describe('canSignEarningAddress', () => {
  const ACCOUNT = '0x1111111111111111111111111111111111111111';
  const OTHER = '0x2222222222222222222222222222222222222222';
  const setKeyrings = (keyrings: { type: string; accounts: string[] }[]) => {
    (
      Engine.context.KeyringController as unknown as {
        state: { keyrings: unknown[] };
      }
    ).state = { keyrings };
  };

  afterEach(() => {
    setKeyrings([]);
  });

  it('signs for an EVM software key this phone holds', () => {
    setKeyrings([{ type: ExtendedKeyringTypes.hd, accounts: [ACCOUNT] }]);

    expect(canSignEarningAddress(`eip155:${ACCOUNT}`)).toBe(true);
  });

  it('does not sign for a hardware account this phone lists', () => {
    setKeyrings([{ type: ExtendedKeyringTypes.ledger, accounts: [ACCOUNT] }]);

    expect(canSignEarningAddress(`eip155:${ACCOUNT}`)).toBe(false);
  });

  it('does not sign for a snap account this phone lists', () => {
    setKeyrings([{ type: KeyringTypes.snap, accounts: [ACCOUNT] }]);

    expect(canSignEarningAddress(`eip155:${ACCOUNT}`)).toBe(false);
  });

  it('does not sign for an address no keyring on this phone holds', () => {
    setKeyrings([{ type: ExtendedKeyringTypes.hd, accounts: [OTHER] }]);

    expect(canSignEarningAddress(`eip155:${ACCOUNT}`)).toBe(false);
  });
});

describe('evmAddressFromEarningAddress', () => {
  it('reads the address after the first colon', () => {
    expect(
      evmAddressFromEarningAddress(
        'eip155:0x1111111111111111111111111111111111111111',
      ),
    ).toBe('0x1111111111111111111111111111111111111111');
  });

  it('does not strip a chain reference that slipped into the key', () => {
    expect(
      evmAddressFromEarningAddress(
        'eip155:1:0x1111111111111111111111111111111111111111',
      ),
    ).toBeNull();
  });

  it('returns null for a non-EVM namespace or a missing address', () => {
    expect(evmAddressFromEarningAddress('bip122:bc1qabc')).toBeNull();
    expect(evmAddressFromEarningAddress('eip155:')).toBeNull();
    expect(evmAddressFromEarningAddress('not-caip')).toBeNull();
  });
});

describe('bitcoinAddressFromEarningAddress', () => {
  const p2wpkh = `bc1q${'q'.repeat(38)}`;
  const p2tr = `bc1p${'p'.repeat(58)}`;

  it('reads a mainnet bc1q or bc1p address', () => {
    expect(bitcoinAddressFromEarningAddress(`bip122:${p2wpkh}`)).toBe(p2wpkh);
    expect(bitcoinAddressFromEarningAddress(`bip122:${p2tr}`)).toBe(p2tr);
  });

  it('returns null for a short, legacy, or testnet address', () => {
    expect(bitcoinAddressFromEarningAddress('bip122:bc1qexample')).toBeNull();
    expect(
      bitcoinAddressFromEarningAddress(
        'bip122:1BgGZ9tcN4rm9KBzDn7KprQz87SZ26SAMH',
      ),
    ).toBeNull();
    expect(
      bitcoinAddressFromEarningAddress(`bip122:tb1q${'q'.repeat(38)}`),
    ).toBeNull();
    expect(bitcoinAddressFromEarningAddress('eip155:0xabc')).toBeNull();
  });
});

describe('bitcoinProofHex', () => {
  it('decodes the snap base64 witness to 0x hex', () => {
    expect(bitcoinProofHex(Buffer.from([1, 2, 3]).toString('base64'))).toBe(
      '0x010203',
    );
  });

  it('keeps an already hex signature', () => {
    expect(bitcoinProofHex('0x010203')).toBe('0x010203');
  });

  it('returns null for an empty or odd-length signature', () => {
    expect(bitcoinProofHex('')).toBeNull();
    expect(bitcoinProofHex('0x0')).toBeNull();
  });
});

const STELLAR_ADDRESS =
  'GDVEU3DD4KOFECV66VIHWEZOYX4ZKR3WV27L464SIIPOU2IUI3JCZA57';
const SOLANA_ADDRESS = 'So11111111111111111111111111111111111111112';

describe('solanaAddressFromEarningAddress', () => {
  it('keeps the base58 case', () => {
    expect(solanaAddressFromEarningAddress(`solana:${SOLANA_ADDRESS}`)).toBe(
      SOLANA_ADDRESS,
    );
    expect(
      solanaAddressFromEarningAddress(`solana:${SOLANA_ADDRESS.toLowerCase()}`),
    ).toBe(SOLANA_ADDRESS.toLowerCase());
    expect(SOLANA_ADDRESS.toLowerCase()).not.toBe(SOLANA_ADDRESS);
  });
});

describe('stellarAddressFromEarningAddress', () => {
  it('keeps a G address and refuses a lowercase copy', () => {
    expect(stellarAddressFromEarningAddress(`stellar:${STELLAR_ADDRESS}`)).toBe(
      STELLAR_ADDRESS,
    );
    expect(
      stellarAddressFromEarningAddress(
        `stellar:${STELLAR_ADDRESS.toLowerCase()}`,
      ),
    ).toBeNull();
  });
});

describe('signSolanaClaimMessage', () => {
  const withKeyringV2 = Engine.context.KeyringController
    .withKeyringV2 as jest.Mock;
  const signatureBytes = Buffer.alloc(64, 7);

  function keyringReturning(result: unknown) {
    const submitRequest = jest.fn().mockResolvedValue(result);
    withKeyringV2.mockImplementation(
      async (
        _filter: unknown,
        operation: (args: {
          keyring: { submitRequest: jest.Mock };
        }) => Promise<unknown>,
      ) => operation({ keyring: { submitRequest } }),
    );
    return submitRequest;
  }

  it('sends the base64 challenge and returns the base58 reply as 0x hex', async () => {
    const submitRequest = keyringReturning({
      signature: base58.encode(signatureBytes),
    });

    const signature = await signSolanaClaimMessage(
      'sol-account',
      SOLANA_ADDRESS,
      'solana challenge',
    );

    expect(submitRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: SolScope.Mainnet,
        account: 'sol-account',
        request: {
          method: 'signMessage',
          params: {
            account: { address: SOLANA_ADDRESS },
            message: Buffer.from('solana challenge', 'utf8').toString('base64'),
          },
        },
      }),
    );
    expect(signature).toBe(`0x${signatureBytes.toString('hex')}`);
  });

  it('fails with SIGN_FAILED when the reply is not a 64-byte signature', async () => {
    keyringReturning({ signature: base58.encode(Buffer.from([1, 2, 3])) });

    await expect(
      signSolanaClaimMessage('sol-account', SOLANA_ADDRESS, 'challenge'),
    ).rejects.toThrow('SIGN_FAILED');
  });
});

describe('signStellarClaimMessage', () => {
  const withKeyringV2 = Engine.context.KeyringController
    .withKeyringV2 as jest.Mock;

  it('sends the raw challenge and returns signedMessage as 0x hex', async () => {
    const submitRequest = jest.fn().mockResolvedValue({
      signedMessage: Buffer.from([1, 2, 3]).toString('base64'),
      signerAddress: STELLAR_ADDRESS,
    });
    withKeyringV2.mockImplementation(
      async (
        _filter: unknown,
        operation: (args: {
          keyring: { submitRequest: jest.Mock };
        }) => Promise<unknown>,
      ) => operation({ keyring: { submitRequest } }),
    );

    const signature = await signStellarClaimMessage(
      'xlm-account',
      'sign the claim',
    );

    expect(submitRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: 'stellar:pubnet',
        account: 'xlm-account',
        request: {
          method: 'signMessage',
          params: { message: 'sign the claim' },
        },
      }),
    );
    expect(signature).toBe('0x010203');
  });

  it('fails with SIGN_FAILED when the snap returns signature instead of signedMessage', async () => {
    withKeyringV2.mockImplementation(
      async (
        _filter: unknown,
        operation: (args: {
          keyring: { submitRequest: jest.Mock };
        }) => Promise<unknown>,
      ) =>
        operation({
          keyring: {
            submitRequest: jest.fn().mockResolvedValue({
              signature: Buffer.from([1, 2, 3]).toString('base64'),
            }),
          },
        }),
    );

    await expect(
      signStellarClaimMessage('xlm-account', 'challenge'),
    ).rejects.toThrow('SIGN_FAILED');
  });

  it('fails with SIGN_FAILED when signedMessage is not base64', async () => {
    withKeyringV2.mockImplementation(
      async (
        _filter: unknown,
        operation: (args: {
          keyring: { submitRequest: jest.Mock };
        }) => Promise<unknown>,
      ) =>
        operation({
          keyring: {
            submitRequest: jest
              .fn()
              .mockResolvedValue({ signedMessage: '!!!' }),
          },
        }),
    );

    await expect(
      signStellarClaimMessage('xlm-account', 'challenge'),
    ).rejects.toThrow('SIGN_FAILED');
  });
});

describe('runEarningsClaim', () => {
  it('signs a 428 and retries the same route with the proofs', async () => {
    const calls: unknown[] = [];
    const initiateClaim = jest.fn(
      async (_route, body): Promise<InitiateClaimResult> => {
        calls.push(body);
        if (!body.claim_intent_id) {
          return {
            kind: 'proof_required',
            body: {
              reason: 'PROOF_REQUIRED',
              claim_intent_id: 'intent-1',
              expires_at: '2026-09-29T00:00:00.000Z',
              challenges: [
                {
                  earning_address: 'eip155:0xabc',
                  amount_musd_base_units: ONE_DOLLAR,
                  message: 'sign me',
                },
              ],
            },
          };
        }
        return { kind: 'authorized', body: opened() };
      },
    );
    const signMessage = jest.fn().mockResolvedValue('0xsig');
    const submitVoucher = jest.fn().mockResolvedValue(undefined);

    const outcomes = await runEarningsClaim({
      moneyAccountAddress: '0xmoney',
      routes: ['referral-trade-fee-cashback'],
      initiateClaim,
      canSignEarningAddress: () => true,
      signMessage,
      getMoneyAccountAddress: () => undefined,
      submitVoucher,
    });

    expect(signMessage).toHaveBeenCalledWith('sign me', 'eip155:0xabc');
    expect(calls[1]).toEqual({
      money_account_address: '0xmoney',
      claim_intent_id: 'intent-1',
      proofs: [{ earning_address: 'eip155:0xabc', signature: '0xsig' }],
    });
    expect(submitVoucher).toHaveBeenCalledWith(voucher, '0xmoney');
    expect(outcomes).toEqual([
      {
        route: 'referral-trade-fee-cashback',
        submitted: true,
        opened: true,
      },
    ]);
  });

  it('keeps a deferred group on a claim that paid in part', async () => {
    const partial = opened();
    partial.excluded = [
      { type: 'SWAPS_FEE_CASHBACK', reason: 'VELOCITY_LIMIT_DEFERRED' },
    ];

    const outcomes = await runEarningsClaim({
      moneyAccountAddress: '0xmoney',
      routes: ['referral-trade-fee-cashback'],
      initiateClaim: async () => ({ kind: 'authorized', body: partial }),
      canSignEarningAddress: () => true,
      signMessage: jest.fn(),
      getMoneyAccountAddress: () => undefined,
      submitVoucher: jest.fn().mockResolvedValue(undefined),
    });

    expect(outcomes).toEqual([
      {
        route: 'referral-trade-fee-cashback',
        submitted: true,
        opened: true,
        excludedReasons: ['VELOCITY_LIMIT_DEFERRED'],
      },
    ]);
    expect(claimToastKey(outcomes)).toBe('claimPartialSuccessToast');
  });

  it('re-requests only the addresses this device can sign', async () => {
    const calls: unknown[] = [];
    const initiateClaim = jest.fn(
      async (_route, body): Promise<InitiateClaimResult> => {
        calls.push(body);
        if (body.proofs) {
          return { kind: 'authorized', body: opened() };
        }
        if (body.earning_addresses) {
          return {
            kind: 'proof_required',
            body: {
              reason: 'PROOF_REQUIRED',
              claim_intent_id: 'intent-narrow',
              expires_at: '2026-09-29T00:00:00.000Z',
              challenges: [
                {
                  earning_address: 'eip155:0xabc',
                  amount_musd_base_units: ONE_DOLLAR,
                  message: 'sign the evm one',
                },
              ],
            },
          };
        }
        return {
          kind: 'proof_required',
          body: {
            reason: 'PROOF_REQUIRED',
            claim_intent_id: 'intent-all',
            expires_at: '2026-09-29T00:00:00.000Z',
            challenges: [
              {
                earning_address: 'eip155:0xabc',
                amount_musd_base_units: ONE_DOLLAR,
                message: 'sign everything',
              },
              {
                earning_address: 'bip122:bc1qexample',
                amount_musd_base_units: ONE_DOLLAR,
                message: 'bip-322',
              },
              {
                earning_address: 'solana:not-on-this-phone',
                amount_musd_base_units: ONE_DOLLAR,
                message: 'cannot sign',
              },
            ],
          },
        };
      },
    );
    const signMessage = jest.fn().mockResolvedValue('0xsig');

    const outcomes = await runEarningsClaim({
      moneyAccountAddress: '0xmoney',
      routes: ['referral-trade-fee-cashback'],
      initiateClaim,
      canSignEarningAddress: (earningAddress) =>
        earningAddress === 'eip155:0xabc',
      signMessage,
      getMoneyAccountAddress: () => undefined,
      submitVoucher: jest.fn().mockResolvedValue(undefined),
    });

    expect(calls[0]).toEqual({ money_account_address: '0xmoney' });
    expect(calls[1]).toEqual({
      money_account_address: '0xmoney',
      earning_addresses: ['eip155:0xabc'],
    });
    expect(signMessage).toHaveBeenCalledTimes(1);
    expect(signMessage).toHaveBeenCalledWith(
      'sign the evm one',
      'eip155:0xabc',
    );
    expect(calls[2]).toEqual({
      money_account_address: '0xmoney',
      earning_addresses: ['eip155:0xabc'],
      claim_intent_id: 'intent-narrow',
      proofs: [{ earning_address: 'eip155:0xabc', signature: '0xsig' }],
    });
    expect(outcomes[0]).toMatchObject({ submitted: true, opened: true });
  });

  it('does not retry a Bitcoin address this phone cannot sign', async () => {
    const bitcoin = `bip122:bc1q${'q'.repeat(38)}`;
    const initiateClaim = jest.fn(
      async (): Promise<InitiateClaimResult> => ({
        kind: 'proof_required',
        body: {
          reason: 'PROOF_REQUIRED',
          claim_intent_id: 'intent-btc',
          expires_at: '2026-09-29T00:00:00.000Z',
          challenges: [
            {
              earning_address: bitcoin,
              amount_musd_base_units: ONE_DOLLAR,
              message: 'bip-322',
            },
          ],
        },
      }),
    );
    const signMessage = jest.fn();

    const outcomes = await runEarningsClaim({
      moneyAccountAddress: '0xmoney',
      routes: ['referral-trade-fee-cashback'],
      initiateClaim,
      canSignEarningAddress: (earningAddress) =>
        evmAddressFromEarningAddress(earningAddress) !== null,
      signMessage,
      getMoneyAccountAddress: () => undefined,
      submitVoucher: jest.fn(),
    });

    expect(initiateClaim).toHaveBeenCalledTimes(1);
    expect(signMessage).not.toHaveBeenCalled();
    expect(outcomes[0]).toMatchObject({
      submitted: false,
      opened: false,
      reason: 'UNSUPPORTED_EARNING_ADDRESS',
    });
    expect(claimToastKey(outcomes)).toBe('claimFailureUnavailableToast');
  });

  it('signs a Bitcoin challenge when this phone can', async () => {
    const bitcoin = `bip122:bc1q${'q'.repeat(38)}`;
    const calls: unknown[] = [];
    const initiateClaim = jest.fn(
      async (_route, body): Promise<InitiateClaimResult> => {
        calls.push(body);
        if (body.proofs) {
          return { kind: 'authorized', body: opened() };
        }
        return {
          kind: 'proof_required',
          body: {
            reason: 'PROOF_REQUIRED',
            claim_intent_id: 'intent-btc',
            expires_at: '2026-09-29T00:00:00.000Z',
            challenges: [
              {
                earning_address: bitcoin,
                amount_musd_base_units: ONE_DOLLAR,
                message: 'bip-322',
              },
            ],
          },
        };
      },
    );
    const signMessage = jest.fn().mockResolvedValue('0x010203');

    const outcomes = await runEarningsClaim({
      moneyAccountAddress: '0xmoney',
      routes: ['referral-trade-fee-cashback'],
      initiateClaim,
      canSignEarningAddress: (earningAddress) => earningAddress === bitcoin,
      signMessage,
      getMoneyAccountAddress: () => undefined,
      submitVoucher: jest.fn().mockResolvedValue(undefined),
    });

    expect(signMessage).toHaveBeenCalledWith('bip-322', bitcoin);
    expect(calls[1]).toEqual({
      money_account_address: '0xmoney',
      claim_intent_id: 'intent-btc',
      proofs: [{ earning_address: bitcoin, signature: '0x010203' }],
    });
    expect(outcomes[0]).toMatchObject({ submitted: true, opened: true });
  });

  it('keeps an unsigned EVM challenge on the retry list', async () => {
    const initiateClaim = jest.fn(
      async (): Promise<InitiateClaimResult> => ({
        kind: 'proof_required',
        body: {
          reason: 'PROOF_REQUIRED',
          claim_intent_id: 'intent-all',
          expires_at: '2026-09-29T00:00:00.000Z',
          challenges: [
            {
              earning_address: 'eip155:0xabc',
              amount_musd_base_units: ONE_DOLLAR,
              message: 'cannot sign',
            },
          ],
        },
      }),
    );
    const signMessage = jest.fn();

    const outcomes = await runEarningsClaim({
      moneyAccountAddress: '0xmoney',
      routes: ['referral-trade-fee-cashback'],
      initiateClaim,
      canSignEarningAddress: () => false,
      signMessage,
      getMoneyAccountAddress: () => undefined,
      submitVoucher: jest.fn(),
    });

    expect(initiateClaim).toHaveBeenCalledTimes(1);
    expect(signMessage).not.toHaveBeenCalled();
    expect(outcomes[0]).toMatchObject({
      submitted: false,
      opened: false,
      reason: 'SIGN_FAILED',
    });
  });

  it('refuses a short hourly budget before any signature', async () => {
    const signMessage = jest.fn();
    const outcomes = await runEarningsClaim({
      moneyAccountAddress: '0xmoney',
      routes: ['referral-trade-fee-cashback'],
      initiateClaim: async () => {
        throw new RewardsMoneyClaimRefusalError(409, 'VELOCITY_LIMIT_EXCEEDED');
      },
      canSignEarningAddress: () => true,
      signMessage,
      getMoneyAccountAddress: () => undefined,
      submitVoucher: jest.fn(),
    });

    expect(signMessage).not.toHaveBeenCalled();
    expect(outcomes[0]).toMatchObject({
      submitted: false,
      opened: false,
      reason: 'VELOCITY_LIMIT_EXCEEDED',
    });
    expect(claimToastKey(outcomes)).toBe('claimFailureWaitToast');
  });

  it('names the wait in minutes when a signature refusal carries Retry-After', () => {
    const template =
      "You can't claim just yet. Try again in {minutes} minutes.";
    const localizedText = {
      claimFailureWaitToast: 'Try again later',
      claimFailureWaitMinutesToast: template,
    } as Parameters<typeof claimToastText>[0];

    for (const [reason, seconds, minutes] of [
      ['VELOCITY_LIMIT_EXCEEDED', 61, '2'],
      ['SIGNATURE_RESERVE', 15, '1'],
      ['VELOCITY_LIMIT_EXCEEDED', 135, '3'],
    ] as const) {
      const outcomes = [
        {
          route: 'referral-trade-fee-cashback' as const,
          submitted: false,
          opened: false,
          reason,
          retryAfterSeconds: seconds,
        },
      ];

      expect(claimToastKey(outcomes)).toBe('claimFailureWaitMinutesToast');
      expect(claimToastText(localizedText, outcomes)).toBe(
        template.replace('{minutes}', minutes),
      );
    }
  });

  it('leaves a signature refusal for the user to retry', async () => {
    const initiateClaim = jest
      .fn()
      .mockRejectedValue(
        new RewardsMoneyClaimRefusalError(409, 'SIGNATURE_RESERVE', 15),
      );

    const outcomes = await runEarningsClaim({
      moneyAccountAddress: '0xmoney',
      routes: ['referral-trade-fee-cashback'],
      initiateClaim,
      canSignEarningAddress: () => true,
      signMessage: jest.fn(),
      getMoneyAccountAddress: () => undefined,
      submitVoucher: jest.fn(),
    });

    expect(initiateClaim).toHaveBeenCalledTimes(1);
    expect(outcomes[0]).toMatchObject({
      submitted: false,
      reason: 'SIGNATURE_RESERVE',
      retryAfterSeconds: 15,
    });
  });

  it('records a refusal without submitting', async () => {
    const outcomes = await runEarningsClaim({
      moneyAccountAddress: '0xmoney',
      routes: ['referral-rev-share'],
      initiateClaim: async () => {
        throw new RewardsMoneyClaimRefusalError(422, 'UNDER_REVIEW');
      },
      canSignEarningAddress: () => true,
      signMessage: jest.fn(),
      getMoneyAccountAddress: () => undefined,
      submitVoucher: jest.fn(),
    });

    expect(outcomes[0]).toMatchObject({
      submitted: false,
      opened: false,
      reason: 'UNDER_REVIEW',
      retryAfterSeconds: undefined,
    });
    expect(claimToastKey(outcomes)).toBe('claimFailureToast');
  });

  it('keeps Retry-After on a rate-limited refusal', async () => {
    const outcomes = await runEarningsClaim({
      moneyAccountAddress: '0xmoney',
      routes: ['referral-trade-fee-cashback'],
      initiateClaim: async () => {
        throw new RewardsMoneyClaimRefusalError(429, 'RATE_LIMITED', 240);
      },
      canSignEarningAddress: () => true,
      signMessage: jest.fn(),
      getMoneyAccountAddress: () => undefined,
      submitVoucher: jest.fn(),
    });

    expect(outcomes[0]).toMatchObject({
      reason: 'RATE_LIMITED',
      retryAfterSeconds: 240,
    });
    expect(claimToastKey(outcomes)).toBe('claimFailureWaitMinutesToast');
    expect(
      claimToastText(
        {
          claimFailureWaitToast: 'Try again later',
          claimFailureWaitMinutesToast:
            "You can't claim just yet. Try again in {minutes} minutes.",
        } as Parameters<typeof claimToastText>[0],
        outcomes,
      ),
    ).toBe("You can't claim just yet. Try again in 4 minutes.");
  });

  it('leaves an opened claim pending when the batch is not sent', async () => {
    const outcomes = await runEarningsClaim({
      moneyAccountAddress: '0xmoney',
      routes: ['referral-trade-fee-cashback'],
      initiateClaim: async () => ({ kind: 'authorized', body: opened() }),
      canSignEarningAddress: () => true,
      signMessage: jest.fn(),
      getMoneyAccountAddress: () => undefined,
      submitVoucher: async () => {
        throw new Error('rejected');
      },
    });

    expect(outcomes).toEqual([
      {
        route: 'referral-trade-fee-cashback',
        submitted: false,
        opened: true,
        reason: 'BATCH_NOT_SUBMITTED',
      },
    ]);
    expect(claimToastKey(outcomes)).toBe('claimFailureRetryToast');
  });

  it('calls onSubmitVoucherError with the caught error and reason', async () => {
    const submitError = new Error('rejected');
    const onSubmitVoucherError = jest.fn();

    await runEarningsClaim({
      moneyAccountAddress: '0xmoney',
      routes: ['referral-trade-fee-cashback'],
      initiateClaim: async () => ({ kind: 'authorized', body: opened() }),
      canSignEarningAddress: () => true,
      signMessage: jest.fn(),
      getMoneyAccountAddress: () => undefined,
      submitVoucher: async () => {
        throw submitError;
      },
      onSubmitVoucherError,
    });

    expect(onSubmitVoucherError).toHaveBeenCalledTimes(1);
    expect(onSubmitVoucherError).toHaveBeenCalledWith({
      error: submitError,
      route: 'referral-trade-fee-cashback',
      reason: 'BATCH_NOT_SUBMITTED',
    });
  });
});

describe('PAYOUT_ADDRESS_MIGRATED', () => {
  const migrated = () =>
    new RewardsMoneyClaimRefusalError(422, 'PAYOUT_ADDRESS_MIGRATED');
  const migratedOutcome: ClaimRouteOutcome = {
    route: 'referral-trade-fee-cashback',
    submitted: false,
    opened: false,
    reason: 'PAYOUT_ADDRESS_MIGRATED',
  };

  it('shows its own toast and reports its own failure bucket', () => {
    expect(claimToastKey([migratedOutcome])).toBe(
      'claimFailurePayoutMigratedToast',
    );
    expect(claimFailureReason('PAYOUT_ADDRESS_MIGRATED')).toBe(
      'payout_migrated',
    );
  });

  it('falls back to the generic sentence when the server does not send the key', () => {
    const localizedText = {
      claimFailureToast: 'Earnings could not be claimed.',
    } as unknown as Parameters<typeof claimToastText>[0];

    expect(claimToastText(localizedText, [migratedOutcome])).toBe(
      'Earnings could not be claimed.',
    );
  });

  it('retries the route once with the address the store now names', async () => {
    const initiateClaim = jest.fn(
      async (_route, body): Promise<InitiateClaimResult> => {
        if (body.money_account_address === '0xold') {
          throw migrated();
        }
        return { kind: 'authorized', body: opened() };
      },
    );
    const submitVoucher = jest.fn().mockResolvedValue(undefined);

    const outcomes = await runEarningsClaim({
      moneyAccountAddress: '0xold',
      routes: ['referral-trade-fee-cashback'],
      initiateClaim,
      canSignEarningAddress: () => true,
      signMessage: jest.fn(),
      getMoneyAccountAddress: () => '0xnew',
      submitVoucher,
    });

    expect(initiateClaim).toHaveBeenCalledTimes(2);
    expect(initiateClaim.mock.calls[1][1]).toEqual({
      money_account_address: '0xnew',
    });
    expect(submitVoucher).toHaveBeenCalledWith(voucher, '0xnew');
    expect(outcomes).toEqual([
      {
        route: 'referral-trade-fee-cashback',
        submitted: true,
        opened: true,
      },
    ]);
  });

  it('keeps the refusal when the store still names the same address', async () => {
    const initiateClaim = jest.fn(async (): Promise<InitiateClaimResult> => {
      throw migrated();
    });
    const submitVoucher = jest.fn();

    const outcomes = await runEarningsClaim({
      moneyAccountAddress: '0xOLD',
      routes: ['referral-trade-fee-cashback'],
      initiateClaim,
      canSignEarningAddress: () => true,
      signMessage: jest.fn(),
      getMoneyAccountAddress: () => '0xold',
      submitVoucher,
    });

    expect(initiateClaim).toHaveBeenCalledTimes(1);
    expect(submitVoucher).not.toHaveBeenCalled();
    expect(outcomes).toEqual([migratedOutcome]);
  });

  it('stops after one retry when the new address is refused too', async () => {
    const initiateClaim = jest.fn(async (): Promise<InitiateClaimResult> => {
      throw migrated();
    });
    const submitVoucher = jest.fn();

    const outcomes = await runEarningsClaim({
      moneyAccountAddress: '0xold',
      routes: ['referral-trade-fee-cashback'],
      initiateClaim,
      canSignEarningAddress: () => true,
      signMessage: jest.fn(),
      getMoneyAccountAddress: () => '0xnew',
      submitVoucher,
    });

    expect(initiateClaim).toHaveBeenCalledTimes(2);
    expect(submitVoucher).not.toHaveBeenCalled();
    expect(outcomes).toEqual([migratedOutcome]);
  });

  it('does not retry a route refused for another reason', async () => {
    const initiateClaim = jest.fn(async (): Promise<InitiateClaimResult> => {
      throw new RewardsMoneyClaimRefusalError(422, 'UNDER_REVIEW');
    });

    await runEarningsClaim({
      moneyAccountAddress: '0xold',
      routes: ['referral-trade-fee-cashback'],
      initiateClaim,
      canSignEarningAddress: () => true,
      signMessage: jest.fn(),
      getMoneyAccountAddress: () => '0xnew',
      submitVoucher: jest.fn(),
    });

    expect(initiateClaim).toHaveBeenCalledTimes(1);
  });
});

describe('buildReceiveWithAuthorizationData', () => {
  it('encodes the voucher as an EIP-3009 receiveWithAuthorization call', () => {
    const data = buildReceiveWithAuthorizationData(voucher);
    const iface = new ethers.utils.Interface([
      'function receiveWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, bytes signature)',
    ]);
    const decoded = iface.decodeFunctionData('receiveWithAuthorization', data);

    expect(data.startsWith(iface.getSighash('receiveWithAuthorization'))).toBe(
      true,
    );
    expect(decoded.from).toBe(voucher.from);
    expect(decoded.to).toBe(voucher.to);
    expect(decoded.value.toString()).toBe(voucher.value);
    expect(decoded.validAfter.toNumber()).toBe(voucher.valid_after);
    expect(decoded.validBefore.toNumber()).toBe(voucher.valid_before);
    expect(decoded.nonce).toBe(voucher.nonce);
    expect(decoded.signature).toBe(voucher.signature);
  });
});

describe('submitClaimVoucher', () => {
  const MUSD = '0x3333333333333333333333333333333333333333' as Hex;
  const vaultConfig: MoneyAccountVaultConfig = {
    chainId: '0x8f',
    boringVault: '0x4444444444444444444444444444444444444444',
    tellerAddress: '0x5555555555555555555555555555555555555555',
    accountantAddress: '0x6666666666666666666666666666666666666666',
    lensAddress: '0x7777777777777777777777777777777777777777',
  };
  const approveTx = {
    params: { to: MUSD, data: '0xapprove' as Hex, value: '0x0' as Hex },
    type: TransactionType.tokenMethodApprove,
  };
  const depositTx = {
    params: {
      to: vaultConfig.tellerAddress as Hex,
      data: '0xdeposit' as Hex,
      value: '0x0' as Hex,
    },
    type: TransactionType.moneyAccountDeposit,
  };
  const provider = {} as ethers.providers.Web3Provider;

  let onConfirmed: ((meta: { batchId?: string }) => void) | undefined;
  let onFailed:
    | ((payload: {
        error: string;
        transactionMeta: { batchId?: string };
      }) => void)
    | undefined;

  const submitLive = (
    overrides: Partial<Parameters<typeof submitClaimVoucher>[0]> = {},
  ) =>
    submitClaimVoucher({
      voucher,
      vaultConfig,
      moneyAccountAddress: voucher.to,
      now: () => 0,
      ...overrides,
    });

  beforeEach(() => {
    jest.clearAllMocks();
    onConfirmed = undefined;
    onFailed = undefined;
    mockGetProviderByChainId.mockReturnValue(provider);
    mockGetDepositAssetAddress.mockReturnValue(MUSD);
    mockBuildDepositBatch.mockResolvedValue({ approveTx, depositTx });
    mockFindNetworkClientIdByChainId.mockReturnValue('monad-mainnet');
    mockIsMonadMainnetChainId.mockReturnValue(true);
    mockSubscribe.mockImplementation((event, handler) => {
      if (String(event).endsWith('transactionConfirmed')) {
        onConfirmed = handler as typeof onConfirmed;
      }
      if (String(event).endsWith('transactionFailed')) {
        onFailed = handler as typeof onFailed;
      }
    });
    mockAddTransactionBatch.mockImplementation(async (request) => {
      const batchId = request.batchId;
      if (!batchId) {
        throw new Error('batchId is required');
      }
      onConfirmed?.({ batchId });
      return { batchId };
    });
  });

  it('submits the voucher, approve, and deposit as one sponsored batch', async () => {
    const onBatchSubmitted = jest.fn();
    await submitLive({ onBatchSubmitted });

    expect(mockBuildDepositBatch).toHaveBeenCalledWith({
      amount: BigInt(voucher.value),
      chainId: '0x8f',
      boringVault: vaultConfig.boringVault,
      tellerAddress: vaultConfig.tellerAddress,
      accountantAddress: vaultConfig.accountantAddress,
      lensAddress: vaultConfig.lensAddress,
      provider,
    });
    expect(mockAddTransactionBatch).toHaveBeenCalledTimes(1);

    const request = mockAddTransactionBatch.mock.calls[0][0];
    expect(request).toMatchObject({
      disableHook: true,
      disableSequential: true,
      disableUpgrade: true,
      from: voucher.to,
      requireApproval: false,
      isGasFeeSponsored: true,
      isInternal: true,
      networkClientId: 'monad-mainnet',
      origin: ORIGIN_METAMASK,
      skipInitialGasEstimate: true,
    });
    expect(request.batchId).toMatch(/^0x[0-9a-f]{32}$/u);
    expect(onBatchSubmitted).toHaveBeenCalledWith(request.batchId);
    expect(request.transactions).toEqual([
      {
        params: {
          to: MUSD,
          data: buildReceiveWithAuthorizationData(voucher),
          value: '0x0',
        },
        type: TransactionType.contractInteraction,
      },
      approveTx,
      { ...depositTx, type: TransactionType.contractInteraction },
    ]);
  });

  it('does not sponsor gas off Monad mainnet', async () => {
    mockIsMonadMainnetChainId.mockReturnValue(false);

    await submitLive();

    expect(mockAddTransactionBatch.mock.calls[0][0]).toMatchObject({
      isGasFeeSponsored: false,
    });
  });

  it('throws before building a batch when the chain has no provider', async () => {
    mockGetProviderByChainId.mockReturnValue(
      undefined as unknown as ReturnType<typeof getProviderByChainId>,
    );

    await expect(submitLive()).rejects.toThrow(
      'No provider available for chain 0x8f',
    );
    expect(mockBuildDepositBatch).not.toHaveBeenCalled();
    expect(mockAddTransactionBatch).not.toHaveBeenCalled();
  });

  it('throws before submitting when the chain has no network client', async () => {
    mockFindNetworkClientIdByChainId.mockReturnValue(
      undefined as unknown as string,
    );

    await expect(submitLive()).rejects.toThrow(
      'Network client not found for chain 0x8f',
    );
    expect(mockAddTransactionBatch).not.toHaveBeenCalled();
  });

  it('propagates a batch rejection so the claim stays pending', async () => {
    mockAddTransactionBatch.mockRejectedValue(new Error('User rejected'));

    await expect(submitLive()).rejects.toThrow('User rejected');
  });

  it('throws before building a batch when the voucher has expired', async () => {
    await expect(submitLive({ now: () => 60_000 })).rejects.toThrow(
      'VOUCHER_EXPIRED',
    );

    expect(mockBuildDepositBatch).not.toHaveBeenCalled();
    expect(mockAddTransactionBatch).not.toHaveBeenCalled();
  });

  it('throws before submitting when the voucher expires while the batch is built', async () => {
    let built = false;
    mockBuildDepositBatch.mockImplementation(async () => {
      built = true;
      return { approveTx, depositTx };
    });

    await expect(
      submitLive({ now: () => (built ? 60_000 : 0) }),
    ).rejects.toThrow('VOUCHER_EXPIRED');

    expect(mockAddTransactionBatch).not.toHaveBeenCalled();
  });

  it('rejects when the batch reverts instead of reporting success', async () => {
    mockAddTransactionBatch.mockImplementation(async (request) => {
      const batchId = request.batchId;
      if (!batchId) {
        throw new Error('batchId is required');
      }
      onFailed?.({
        error: 'reverted',
        transactionMeta: { batchId },
      });
      return { batchId };
    });

    await expect(submitLive()).rejects.toThrow('reverted');
  });

  it('rejects when the batch is still unconfirmed after the voucher window', async () => {
    jest.useFakeTimers();
    mockAddTransactionBatch.mockImplementation(async (request) => {
      const batchId = request.batchId;
      if (!batchId) {
        throw new Error('batchId is required');
      }
      return { batchId };
    });

    try {
      const pending = submitLive();
      const swallowed = pending.catch(() => undefined);
      await jest.advanceTimersByTimeAsync(90_000);
      await swallowed;
      await expect(pending).rejects.toThrow('CONFIRMATION_TIMEOUT');
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('mergeInFlightClaims', () => {
  const earning: LedgerEarningEntryDto = {
    type: 'earning',
    id: 'earn-1',
    earning_origin_type: 'SWAPS_FEE_CASHBACK',
    musd_amount: '1000000',
    fee_amount_usd: '1',
    entry_count: 1,
    transaction_hash: null,
    chain_id: null,
    ledger_timestamp: '2026-09-01T00:00:00.000Z',
    claim_status: 'unclaimed',
    voided_musd_amount: '0',
    claimable_at: '2026-09-02T00:00:00.000Z',
    swaps_source: null,
    perps_source: null,
    predict_source: null,
  };

  const settled: LedgerClaimEntryDto = {
    type: 'claim',
    id: 'claim-settled',
    route: 'REFERRAL_TRADE_FEE_CASHBACK',
    gross_amount: '1000000',
    net_amount: '1000000',
    withholding_rate_bps: 0,
    status: 'SETTLED',
    ledger_timestamp: '2026-09-02T00:00:00.000Z',
    settled_at: '2026-09-02T00:00:00.000Z',
    payout_method: 'VOUCHER',
  };

  function claim(overrides: Partial<ClaimDto>): ClaimDto {
    return {
      id: 'claim-open',
      beneficiary_profile_id: 'profile',
      money_account_address: '0xabc',
      earning_origin_types: ['SWAPS_FEE_CASHBACK'],
      gross_amount: '2500000',
      withheld_amount: '0',
      net_amount: '2500000',
      withholding_rate_bps: 0,
      nonce: '0x01',
      signature: '0x02',
      valid_before: null,
      settled_block: null,
      settled_tx_hash: null,
      settled_at: null,
      released_at: null,
      status: 'AUTHORIZED',
      route: 'REFERRAL_TRADE_FEE_CASHBACK',
      payout_method: 'VOUCHER',
      created_at: '2026-09-03T00:00:00.000Z',
      updated_at: '2026-09-03T00:00:00.000Z',
      ...overrides,
    };
  }

  it('prepends an authorized voucher and skips manual and settled rows', () => {
    const merged = mergeInFlightClaims(
      [earning, settled],
      [
        claim({ id: 'claim-open', status: 'AUTHORIZED' }),
        claim({ id: 'claim-signing', status: 'PENDING_SIGNATURE' }),
        claim({ id: 'claim-settled', status: 'AUTHORIZED' }),
        claim({ id: 'claim-manual', payout_method: 'MANUAL' }),
        claim({ id: 'claim-done', status: 'SETTLED' }),
      ],
    );

    expect(merged?.map((item) => item.id)).toEqual([
      'claim-open',
      'claim-signing',
      'earn-1',
      'claim-settled',
    ]);
  });

  it('builds a pending row from the claim id and net amount', () => {
    const merged = mergeInFlightClaims([], [claim({ net_amount: '42' })]);

    expect(merged).toEqual([
      { kind: 'pending-claim', id: 'claim-open', net_amount: '42' },
    ]);
  });

  it('returns the ledger untouched when nothing is in flight', () => {
    expect(mergeInFlightClaims([earning, settled], [])).toEqual([
      earning,
      settled,
    ]);
  });

  it('returns null while the ledger page is still loading', () => {
    expect(mergeInFlightClaims(null, [claim({})])).toBeNull();
  });
});

describe('claim metrics', () => {
  it.each([
    ['MECHANISM_NOT_CLAIMABLE', 'not_claimable'],
    ['SUSPENDED', 'paused'],
    ['UNDER_REVIEW', 'paused'],
    ['TAX_DETERMINATION_REQUIRED', 'paused'],
    ['EARNING_ADDRESS_UNSCREENABLE', 'paused'],
    ['EARNING_ADDRESS_MISSING', 'paused'],
    ['UNSUPPORTED_EARNING_ADDRESS', 'unsupported'],
    ['ADDRESS_BLOCKED', 'address_blocked'],
    ['BELOW_MINIMUM', 'below_minimum'],
    ['CLAIM_TOO_LARGE', 'too_large'],
    ['NO_ELIGIBLE_BALANCE', 'nothing_to_claim'],
    ['AWAITING_RELEASE', 'wait'],
    ['VELOCITY_LIMIT_EXCEEDED', 'wait'],
    ['SIGNATURE_RESERVE', 'wait'],
    ['RATE_LIMITED', 'wait'],
    ['CLAIM_COOLDOWN', 'wait'],
    ['SIGNER_UNAVAILABLE', 'retry'],
    ['SERVER_BUSY', 'retry'],
    ['PROOF_INVALID', 'retry'],
    ['JWKS_UNAVAILABLE', 'retry'],
    ['SIGN_FAILED', 'retry'],
    ['BATCH_NOT_SUBMITTED', 'retry'],
    ['VOUCHER_EXPIRED', 'retry'],
    ['CONFIRMATION_FAILED', 'retry'],
    ['CONFIRMATION_TIMEOUT', 'retry'],
    ['ADDRESS_SCREENING_UNAVAILABLE', 'retry'],
    ['PAIRING_PENDING', 'retry'],
    ['PROOF_UNAVAILABLE', 'retry'],
    ['MONEY_ACCOUNT_CHECK_UNAVAILABLE', 'retry'],
    ['VOIDED', 'other'],
    ['PAYOUT_ADDRESS_NOT_MONEY_ACCOUNT', 'other'],
    ['UNKNOWN', 'other'],
  ])('maps %s to %s', (reason, failureReason) => {
    expect(claimFailureReason(reason)).toBe(failureReason);
  });

  it('names the claim route', () => {
    expect(claimTypeForRoute('referral-trade-fee-cashback')).toBe('cashback');
    expect(claimTypeForRoute('referral-rev-share')).toBe('rev_share');
    expect(claimTypeForRoute('social-follow-trade')).toBe('follow_trade');
    expect(claimTypeForRoute('card-cashback')).toBe('card_cashback');
  });

  it('marks only a signing-budget deferral as partial', () => {
    const paid = {
      route: 'referral-trade-fee-cashback' as const,
      submitted: true,
      opened: true,
    };
    expect(
      claimOutcomeIsPartial({
        ...paid,
        excludedReasons: ['VELOCITY_LIMIT_DEFERRED'],
      }),
    ).toBe(true);
    expect(
      claimOutcomeIsPartial({
        ...paid,
        excludedReasons: ['UNDER_REVIEW'],
      }),
    ).toBe(false);
    expect(claimOutcomeIsPartial(paid)).toBe(false);
  });
});

describe('isPendingClaimRow', () => {
  it('tells a pending claim row apart from ledger entries', () => {
    expect(
      isPendingClaimRow({ kind: 'pending-claim', id: 'c', net_amount: '1' }),
    ).toBe(true);
    expect(
      isPendingClaimRow({
        type: 'claim',
        id: 'claim-settled',
        route: 'REFERRAL_TRADE_FEE_CASHBACK',
        gross_amount: '1',
        net_amount: '1',
        withholding_rate_bps: 0,
        status: 'SETTLED',
        ledger_timestamp: '2026-09-02T00:00:00.000Z',
        settled_at: '2026-09-02T00:00:00.000Z',
        payout_method: 'VOUCHER',
      }),
    ).toBe(false);
  });
});

describe('familyDisplayTotals', () => {
  const familySummary = (
    family: Record<string, string>,
    minimum = ONE_DOLLAR,
  ) =>
    ({
      minimum_musd_base_units: minimum,
      self_earned: { by_claim_family: {} },
      earned_by_others: {
        by_claim_family: { REFERRAL_REV_SHARE: family },
      },
    }) as unknown as EarningsSummaryDto;

  it('reads each field of the named family and branch', () => {
    expect(
      familyDisplayTotals(
        familySummary({
          claimable: '2000000',
          pending: '300000',
          held: '40',
          blocked: '5',
          voided: '6',
          claimed: '7000000',
        }),
        'earned_by_others',
        'REFERRAL_REV_SHARE',
      ),
    ).toEqual({
      claimable: '2000000',
      pending: '300000',
      held: '40',
      blocked: '5',
      voided: '6',
      claimed: '7000000',
    });
  });

  it('moves a claimable under the minimum into pending', () => {
    expect(
      familyDisplayTotals(
        familySummary({ claimable: UNDER_DOLLAR, pending: '100000' }),
        'earned_by_others',
        'REFERRAL_REV_SHARE',
      ),
    ).toMatchObject({ claimable: '0', pending: '1099999' });
  });

  it('keeps a claimable when the minimum is unknown', () => {
    const summaryWithoutMinimum = familySummary({ claimable: UNDER_DOLLAR });
    delete (summaryWithoutMinimum as Partial<EarningsSummaryDto>)
      .minimum_musd_base_units;

    expect(
      familyDisplayTotals(
        summaryWithoutMinimum,
        'earned_by_others',
        'REFERRAL_REV_SHARE',
      ),
    ).toMatchObject({ claimable: UNDER_DOLLAR, pending: '0' });
  });

  it('reads zero for a missing family or summary', () => {
    const zero = {
      claimable: '0',
      pending: '0',
      held: '0',
      blocked: '0',
      voided: '0',
      claimed: '0',
    };

    expect(
      familyDisplayTotals(
        familySummary({}),
        'self_earned',
        'REFERRAL_TRADE_FEE_CASHBACK',
      ),
    ).toEqual(zero);
    expect(
      familyDisplayTotals(null, 'earned_by_others', 'SOCIAL_FOLLOW_TRADE'),
    ).toEqual(zero);
  });
});
