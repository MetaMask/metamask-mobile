import { Action } from '@reduxjs/toolkit';
import { earnRatesFixture } from '../../../tests/component-view/presets/rewardsMoney';
import type {
  ClaimDto,
  EarningsSummaryDto,
  ReferralMeDto,
} from '../../core/Engine/controllers/rewards-money-controller/types';
import initialRootState from '../../util/test/initial-root-state';
import rewardsMoneyReducer, {
  clearPendingReferralCode,
  releaseAnsweredReferralCode,
  resetRewardsMoneyState,
  setPendingReferralCode,
  setReferralLinkPending,
  setCashbackLedger,
  setReferralEarningsLedger,
  setCommissionMechanisms,
  setCommissions,
  setEarningsHistory,
  setClaimLock,
  setClaimWaitingUntil,
  setInFlightClaims,
  setEarningsSummary,
  setEarningsSummaryError,
  setEarningsSummaryLoading,
  setReferralFunnel,
  setReferralMe,
  setReferralMeError,
  setReferralMeLoading,
  type RewardsMoneyState,
} from '.';

const PROFILE_A = 'profile-a';
const PROFILE_B = 'profile-b';

const mockReferralMe: ReferralMeDto = {
  roles: ['REFERRER'],
  ui_variant: 'REFERRER',
  user_type: 'KOL',
  status: 'ACTIVE',
  referral_code: {
    code: 'KOL1',
    kind: 'PRIMARY',
    status: 'ACTIVE',
    share_url: null,
  },
  referral_code_status: 'ACTIVE',
  referred_by: null,
  earn_rates: earnRatesFixture({
    revshare_rate_bps: 1000,
    revshare_by_product: {
      perps: { rate_bps: 1000, source: 'DEFAULT' },
      swaps: { rate_bps: 1000, source: 'DEFAULT' },
      predict: null,
    },
  }),
  localized_text: {} as ReferralMeDto['localized_text'],
  invite_hero: null,
  excluded_regions: [],
};

const mockEarningsSummary = {
  lifetime_total: '41750000',
  window: null,
  pending: '0',
  claimed: '0',
  voided: '0',
  pairing_pending: false,
  minimum_musd_base_units: '1000000',
  self_earned: {
    lifetime: '0',
    pending: '0',
    claimed: '0',
    voided: '0',
    by_claim_family: {},
  },
  earned_by_others: {
    lifetime: '41750000',
    pending: '0',
    claimed: '0',
    voided: '0',
    by_claim_family: {},
  },
} as EarningsSummaryDto;

const initialState: RewardsMoneyState = rewardsMoneyReducer(undefined, {
  type: 'unknown',
} as Action);

describe('rewardsMoneyReducer', () => {
  it('returns empty profile maps as initial state', () => {
    const state = rewardsMoneyReducer(undefined, {
      type: 'unknown',
    } as Action);

    expect(state).toEqual({
      referralMe: {},
      earningsSummary: {},
      referralFunnel: {},
      commissions: {},
      commissionMechanisms: {},
      cashbackLedger: {},
      referralEarningsLedger: {},
      earningsHistory: {},
      inFlightClaims: {},
      claimWaitingUntil: {},
      claimLocks: {},
      pendingReferralCode: null,
      answeredReferralCode: null,
      isReferralLinkPending: false,
    });
  });

  it('seeds initialRootState with empty rewardsMoney slice', () => {
    expect(initialRootState.rewardsMoney).toEqual({
      referralMe: {},
      earningsSummary: {},
      referralFunnel: {},
      commissions: {},
      commissionMechanisms: {},
      cashbackLedger: {},
      referralEarningsLedger: {},
      earningsHistory: {},
      inFlightClaims: {},
      claimWaitingUntil: {},
      claimLocks: {},
      pendingReferralCode: null,
      answeredReferralCode: null,
      isReferralLinkPending: false,
    });
  });

  describe('setReferralMeLoading', () => {
    it('sets loading for one profile and creates a default entry', () => {
      const state = rewardsMoneyReducer(
        initialState,
        setReferralMeLoading({ profileId: PROFILE_A, loading: true }),
      );

      expect(state.referralMe[PROFILE_A]).toEqual({
        loading: true,
        error: false,
        data: null,
      });
    });
  });

  describe('setReferralMeError', () => {
    it('sets error for one profile and creates a default entry', () => {
      const state = rewardsMoneyReducer(
        initialState,
        setReferralMeError({ profileId: PROFILE_A, error: true }),
      );

      expect(state.referralMe[PROFILE_A]).toEqual({
        loading: false,
        error: true,
        data: null,
      });
    });
  });

  describe('setReferralMe', () => {
    it('sets data and clears loading and error for that profile', () => {
      const loadingState = rewardsMoneyReducer(
        initialState,
        setReferralMeLoading({ profileId: PROFILE_A, loading: true }),
      );
      const errorState = rewardsMoneyReducer(
        loadingState,
        setReferralMeError({ profileId: PROFILE_A, error: true }),
      );

      const state = rewardsMoneyReducer(
        errorState,
        setReferralMe({ profileId: PROFILE_A, data: mockReferralMe }),
      );

      expect(state.referralMe[PROFILE_A]).toEqual({
        loading: false,
        error: false,
        data: mockReferralMe,
      });
    });
  });

  describe('earnings summary', () => {
    it('sets loading for one profile and creates a default entry', () => {
      const state = rewardsMoneyReducer(
        initialState,
        setEarningsSummaryLoading({ profileId: PROFILE_A, loading: true }),
      );

      expect(state.earningsSummary[PROFILE_A]).toEqual({
        loading: true,
        error: false,
        data: null,
      });
    });

    it('sets data and clears error for that profile', () => {
      const errorState = rewardsMoneyReducer(
        initialState,
        setEarningsSummaryError({ profileId: PROFILE_A, error: true }),
      );

      const state = rewardsMoneyReducer(
        errorState,
        setEarningsSummary({
          profileId: PROFILE_A,
          data: mockEarningsSummary,
        }),
      );

      expect(state.earningsSummary[PROFILE_A]).toEqual({
        loading: false,
        error: false,
        data: mockEarningsSummary,
      });
    });

    it('keeps the summary of another profile untouched', () => {
      const withProfileB = rewardsMoneyReducer(
        initialState,
        setEarningsSummary({
          profileId: PROFILE_B,
          data: mockEarningsSummary,
        }),
      );

      const state = rewardsMoneyReducer(
        withProfileB,
        setEarningsSummaryError({ profileId: PROFILE_A, error: true }),
      );

      expect(state.earningsSummary[PROFILE_B]?.data).toEqual(
        mockEarningsSummary,
      );
      expect(state.earningsSummary[PROFILE_A]?.error).toBe(true);
    });

    it('does not share an entry with referral me for the same profile', () => {
      const state = rewardsMoneyReducer(
        initialState,
        setEarningsSummaryLoading({ profileId: PROFILE_A, loading: true }),
      );

      expect(state.referralMe[PROFILE_A]).toBeUndefined();
    });
  });

  describe('profile isolation', () => {
    it('does not clobber another profile when writing loading, error, or data', () => {
      const withProfileB = rewardsMoneyReducer(
        initialState,
        setReferralMe({ profileId: PROFILE_B, data: mockReferralMe }),
      );

      const afterLoading = rewardsMoneyReducer(
        withProfileB,
        setReferralMeLoading({ profileId: PROFILE_A, loading: true }),
      );
      const afterError = rewardsMoneyReducer(
        afterLoading,
        setReferralMeError({ profileId: PROFILE_A, error: true }),
      );
      const afterData = rewardsMoneyReducer(
        afterError,
        setReferralMe({
          profileId: PROFILE_A,
          data: { ...mockReferralMe, ui_variant: 'NONE', roles: [] },
        }),
      );

      expect(afterData.referralMe[PROFILE_B]).toEqual({
        loading: false,
        error: false,
        data: mockReferralMe,
      });
      expect(afterData.referralMe[PROFILE_A]?.data?.ui_variant).toBe('NONE');
    });
  });

  describe('persist/REHYDRATE', () => {
    it('keeps cached data and clears loading and error', () => {
      const persisted: RewardsMoneyState = {
        referralMe: {
          [PROFILE_A]: {
            loading: true,
            error: true,
            data: mockReferralMe,
          },
        },
        earningsSummary: {
          [PROFILE_A]: {
            loading: true,
            error: true,
            data: mockEarningsSummary,
          },
        },
        referralFunnel: {
          [PROFILE_A]: {
            loading: true,
            error: true,
            data: { enrolled: 12, earning_generating: 5 },
          },
        },
        commissionMechanisms: {
          [PROFILE_A]: {
            REFERRAL_REV_SHARE: {
              claim_open: false,
              reason: 'MECHANISM_NOT_CLAIMABLE',
            },
            SOCIAL_FOLLOW_TRADE: { claim_open: true, reason: null },
          },
        },
        commissions: {
          [PROFILE_A]: [
            {
              id: 'SOCIAL_FOLLOW_TRADE:2026-09-01:perps:BTC',
              earning_origin_type: 'SOCIAL_FOLLOW_TRADE',
              day: '2026-09-01',
              token: {
                key: 'perps:BTC',
                symbol: 'BTC',
                source: 'PERPS',
              },
              musd_amount: '2500000',
              fee_amount_usd: '10.00000000',
              fill_count: 3,
              copied_times: 2,
            },
          ],
        },
        cashbackLedger: {
          [PROFILE_A]: [
            {
              type: 'earning',
              id: 'earn-1',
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
            },
          ],
        },
        referralEarningsLedger: {},
        earningsHistory: {
          [PROFILE_A]: [
            {
              type: 'earning' as const,
              id: 'earn-1',
              earning_origin_type: 'SWAPS_FEE_CASHBACK' as const,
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
            },
          ],
        },
        inFlightClaims: {
          [PROFILE_A]: [
            {
              id: 'claim-open',
              status: 'AUTHORIZED',
            },
          ] as ClaimDto[],
        },
        claimWaitingUntil: {
          [PROFILE_A]: 1_800_000_000_000,
        },
        claimLocks: {
          [PROFILE_A]: {
            status: 'in_progress' as const,
            summaryKey: 'stale',
          },
        },
        pendingReferralCode: null,
        answeredReferralCode: null,
        isReferralLinkPending: false,
      };

      const state = rewardsMoneyReducer(initialState, {
        type: 'persist/REHYDRATE',
        payload: { rewardsMoney: persisted },
      } as Action);

      expect(state.referralMe[PROFILE_A]).toEqual({
        loading: false,
        error: false,
        data: mockReferralMe,
      });
      expect(state.earningsSummary[PROFILE_A]).toEqual({
        loading: false,
        error: false,
        data: mockEarningsSummary,
      });
      expect(state.referralFunnel[PROFILE_A]).toEqual({
        loading: false,
        error: false,
        data: { enrolled: 12, earning_generating: 5 },
      });
      expect(state.commissions[PROFILE_A]).toEqual(
        persisted.commissions[PROFILE_A],
      );
      expect(state.cashbackLedger[PROFILE_A]).toEqual(
        persisted.cashbackLedger[PROFILE_A],
      );
      expect(state.earningsHistory[PROFILE_A]).toEqual(
        persisted.earningsHistory[PROFILE_A],
      );
      expect(state.inFlightClaims[PROFILE_A]).toEqual(
        persisted.inFlightClaims[PROFILE_A],
      );
      expect(state.claimWaitingUntil[PROFILE_A]).toBe(
        persisted.claimWaitingUntil[PROFILE_A],
      );
      expect(state.claimLocks).toEqual({});
      expect(state.commissionMechanisms).toEqual({});
    });

    it('keeps the referral earnings ledger rows across rehydrate', () => {
      const persisted = {
        ...initialState,
        referralEarningsLedger: {
          [PROFILE_A]: [
            {
              type: 'earning' as const,
              id: 'earn-ref-1',
              earning_origin_type: 'REFERRAL_REV_SHARE' as const,
              musd_amount: '500000',
              voided_musd_amount: '0',
              fee_amount_usd: '0.5',
              entry_count: 1,
              transaction_hash: null,
              chain_id: null,
              ledger_timestamp: '2026-09-01T00:00:00.000Z',
              claim_status: 'unclaimed',
              claimable_at: '2026-09-02T00:00:00.000Z',
              swaps_source: null,
              perps_source: null,
              predict_source: null,
            },
          ],
        },
      };

      const state = rewardsMoneyReducer(initialState, {
        type: 'persist/REHYDRATE',
        payload: { rewardsMoney: persisted },
      });

      expect(state.referralEarningsLedger[PROFILE_A]).toEqual(
        persisted.referralEarningsLedger[PROFILE_A],
      );
    });

    it('drops a pending referral code so a link from an earlier session cannot prompt', () => {
      const persisted = {
        ...initialState,
        pendingReferralCode: 'KOL1',
        answeredReferralCode: 'KOL0',
        isReferralLinkPending: true,
      };

      const state = rewardsMoneyReducer(initialState, {
        type: 'persist/REHYDRATE',
        payload: { rewardsMoney: persisted },
      } as Action);

      expect(state.pendingReferralCode).toBeNull();
      expect(state.answeredReferralCode).toBeNull();
      expect(state.isReferralLinkPending).toBe(false);
    });

    it('drops a last profile id left by an older persisted slice', () => {
      const persisted = {
        referralMe: {},
        earningsSummary: {},
        lastResolvedProfileId: PROFILE_A,
      };

      const state = rewardsMoneyReducer(initialState, {
        type: 'persist/REHYDRATE',
        payload: { rewardsMoney: persisted },
      } as Action);

      expect(state).toEqual({
        referralMe: {},
        earningsSummary: {},
        referralFunnel: {},
        commissions: {},
        commissionMechanisms: {},
        cashbackLedger: {},
        referralEarningsLedger: {},
        earningsHistory: {},
        inFlightClaims: {},
        claimWaitingUntil: {},
        claimLocks: {},
        pendingReferralCode: null,
        answeredReferralCode: null,
        isReferralLinkPending: false,
      });
    });
  });

  describe('referral link pending', () => {
    it('marks a referral link as being handled', () => {
      const state = rewardsMoneyReducer(
        initialState,
        setReferralLinkPending(true),
      );

      expect(state.isReferralLinkPending).toBe(true);
    });

    it('clears the mark once the link is handled', () => {
      const pending = rewardsMoneyReducer(
        initialState,
        setReferralLinkPending(true),
      );

      const state = rewardsMoneyReducer(pending, setReferralLinkPending(false));

      expect(state.isReferralLinkPending).toBe(false);
    });
  });

  describe('pending referral code', () => {
    it('stores the code a deeplink left behind', () => {
      const state = rewardsMoneyReducer(
        initialState,
        setPendingReferralCode('KOL1'),
      );

      expect(state.pendingReferralCode).toBe('KOL1');
    });

    it('replaces an older code with the newer link', () => {
      const withCode = rewardsMoneyReducer(
        initialState,
        setPendingReferralCode('KOL1'),
      );

      const state = rewardsMoneyReducer(
        withCode,
        setPendingReferralCode('KOL2'),
      );

      expect(state.pendingReferralCode).toBe('KOL2');
    });

    it('clears the code once it is answered', () => {
      const withCode = rewardsMoneyReducer(
        initialState,
        setPendingReferralCode('KOL1'),
      );

      const state = rewardsMoneyReducer(withCode, clearPendingReferralCode());

      expect(state.pendingReferralCode).toBeNull();
    });

    it('ignores the same code once it was answered', () => {
      const answered = rewardsMoneyReducer(
        rewardsMoneyReducer(initialState, setPendingReferralCode('KOL1')),
        clearPendingReferralCode(),
      );

      const state = rewardsMoneyReducer(
        answered,
        setPendingReferralCode('KOL1'),
      );

      expect(state.pendingReferralCode).toBeNull();
      expect(state.answeredReferralCode).toBe('KOL1');
    });

    it('still stores a different code after one was answered', () => {
      const answered = rewardsMoneyReducer(
        rewardsMoneyReducer(initialState, setPendingReferralCode('KOL1')),
        clearPendingReferralCode(),
      );

      const state = rewardsMoneyReducer(
        answered,
        setPendingReferralCode('KOL2'),
      );

      expect(state.pendingReferralCode).toBe('KOL2');
    });

    it('keeps a newer code pending when the older one it replaced is answered', () => {
      const replaced = rewardsMoneyReducer(
        rewardsMoneyReducer(initialState, setPendingReferralCode('KOL1')),
        setPendingReferralCode('KOL2'),
      );

      const state = rewardsMoneyReducer(
        replaced,
        clearPendingReferralCode('KOL1'),
      );

      expect(state.pendingReferralCode).toBe('KOL2');
      expect(state.answeredReferralCode).toBe('KOL1');
    });

    it('clears the pending code when that code is answered', () => {
      const withCode = rewardsMoneyReducer(
        initialState,
        setPendingReferralCode('KOL1'),
      );

      const state = rewardsMoneyReducer(
        withCode,
        clearPendingReferralCode('KOL1'),
      );

      expect(state.pendingReferralCode).toBeNull();
      expect(state.answeredReferralCode).toBe('KOL1');
    });

    it('keeps the answered code when clearing with nothing pending', () => {
      const answered = rewardsMoneyReducer(
        rewardsMoneyReducer(initialState, setPendingReferralCode('KOL1')),
        clearPendingReferralCode(),
      );

      const state = rewardsMoneyReducer(answered, clearPendingReferralCode());

      expect(state.answeredReferralCode).toBe('KOL1');
    });

    it('lets a released code be stored again', () => {
      const answered = rewardsMoneyReducer(
        rewardsMoneyReducer(initialState, setPendingReferralCode('KOL1')),
        clearPendingReferralCode(),
      );

      const released = rewardsMoneyReducer(
        answered,
        releaseAnsweredReferralCode('KOL1'),
      );
      const state = rewardsMoneyReducer(
        released,
        setPendingReferralCode('KOL1'),
      );

      expect(released.answeredReferralCode).toBeNull();
      expect(state.pendingReferralCode).toBe('KOL1');
    });

    it('keeps a different answered code when releasing', () => {
      const answered = rewardsMoneyReducer(
        rewardsMoneyReducer(initialState, setPendingReferralCode('KOL1')),
        clearPendingReferralCode(),
      );

      const state = rewardsMoneyReducer(
        answered,
        releaseAnsweredReferralCode('KOL2'),
      );

      expect(state.answeredReferralCode).toBe('KOL1');
    });
  });

  describe('resetRewardsMoneyState', () => {
    it('clears every profile-keyed cache so a new API host cannot read the old one', () => {
      const withData = rewardsMoneyReducer(
        initialState,
        setReferralMe({ profileId: PROFILE_A, data: mockReferralMe }),
      );
      const withSummary = rewardsMoneyReducer(
        withData,
        setEarningsSummary({
          profileId: PROFILE_A,
          data: mockEarningsSummary,
        }),
      );

      const state = rewardsMoneyReducer(withSummary, resetRewardsMoneyState());

      expect(state).toEqual({
        referralMe: {},
        earningsSummary: {},
        referralFunnel: {},
        commissions: {},
        commissionMechanisms: {},
        cashbackLedger: {},
        referralEarningsLedger: {},
        earningsHistory: {},
        inFlightClaims: {},
        claimWaitingUntil: {},
        claimLocks: {},
        pendingReferralCode: null,
        answeredReferralCode: null,
        isReferralLinkPending: false,
      });
    });
  });

  describe('performance caches', () => {
    it('writes funnel data under the asked-for profile', () => {
      const state = rewardsMoneyReducer(
        initialState,
        setReferralFunnel({
          profileId: PROFILE_A,
          data: { enrolled: 12, earning_generating: 5 },
        }),
      );

      expect(state.referralFunnel[PROFILE_A]?.data).toEqual({
        enrolled: 12,
        earning_generating: 5,
      });
    });

    it('caches the first commissions page by profile', () => {
      const items = [
        {
          id: 'SOCIAL_FOLLOW_TRADE:2026-09-01:perps:BTC',
          earning_origin_type: 'SOCIAL_FOLLOW_TRADE' as const,
          day: '2026-09-01',
          token: { key: 'perps:BTC', symbol: 'BTC', source: 'PERPS' as const },
          musd_amount: '2500000',
          fee_amount_usd: '10.00000000',
          fill_count: 3,
          copied_times: 2,
        },
      ];

      const state = rewardsMoneyReducer(
        initialState,
        setCommissions({ profileId: PROFILE_A, items }),
      );

      expect(state.commissions[PROFILE_A]).toEqual(items);
    });

    it('stores commission mechanisms and drops them on rehydrate', () => {
      const mechanisms = {
        REFERRAL_REV_SHARE: {
          claim_open: false,
          reason: 'MECHANISM_NOT_CLAIMABLE' as const,
        },
        SOCIAL_FOLLOW_TRADE: {
          claim_open: true,
          reason: null,
        },
      };
      const stored = rewardsMoneyReducer(
        initialState,
        setCommissionMechanisms({ profileId: PROFILE_A, mechanisms }),
      );

      expect(stored.commissionMechanisms[PROFILE_A]).toEqual(mechanisms);

      const state = rewardsMoneyReducer(initialState, {
        type: 'persist/REHYDRATE',
        payload: {
          rewardsMoney: {
            ...stored,
            commissionMechanisms: {
              [PROFILE_A]: mechanisms,
            },
          },
        },
      } as Action);

      expect(state.commissionMechanisms).toEqual({});
    });

    it('caches cashback ledger rows by profile', () => {
      const items = [
        {
          type: 'earning' as const,
          id: 'earn-1',
          earning_origin_type: 'SWAPS_FEE_CASHBACK' as const,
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
        },
      ];

      const state = rewardsMoneyReducer(
        initialState,
        setCashbackLedger({ profileId: PROFILE_A, items }),
      );

      expect(state.cashbackLedger[PROFILE_A]).toEqual(items);
    });

    it('caches referral earnings ledger rows by profile', () => {
      const items = [
        {
          type: 'earning' as const,
          id: 'earn-ref-1',
          earning_origin_type: 'REFERRAL_REV_SHARE' as const,
          musd_amount: '500000',
          voided_musd_amount: '0',
          fee_amount_usd: '0.5',
          entry_count: 1,
          transaction_hash: null,
          chain_id: null,
          ledger_timestamp: '2026-09-01T00:00:00.000Z',
          claim_status: 'unclaimed',
          claimable_at: '2026-09-02T00:00:00.000Z',
          swaps_source: null,
          perps_source: null,
          predict_source: null,
        },
      ];

      const state = rewardsMoneyReducer(
        initialState,
        setReferralEarningsLedger({ profileId: PROFILE_A, items }),
      );

      expect(state.referralEarningsLedger[PROFILE_A]).toEqual(items);
      expect(state.referralEarningsLedger[PROFILE_B]).toBeUndefined();
    });

    it('caches unified earnings history by profile', () => {
      const items = [
        {
          type: 'earning' as const,
          id: 'earn-1',
          earning_origin_type: 'SWAPS_FEE_CASHBACK' as const,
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
        },
        {
          type: 'claim' as const,
          id: 'claim-1',
          route: 'REFERRAL_TRADE_FEE_CASHBACK',
          gross_amount: '1000000',
          net_amount: '1000000',
          withholding_rate_bps: 0,
          status: 'SETTLED',
          ledger_timestamp: '2026-09-02T00:00:00.000Z',
          settled_at: '2026-09-02T00:00:00.000Z',
          payout_method: 'VOUCHER',
        },
      ];

      const state = rewardsMoneyReducer(
        initialState,
        setEarningsHistory({ profileId: PROFILE_A, items }),
      );

      expect(state.earningsHistory[PROFILE_A]).toEqual(items);
    });

    it('caches open claims by profile', () => {
      const claims = [
        {
          id: 'claim-open',
          status: 'AUTHORIZED' as const,
        },
      ] as ClaimDto[];

      const state = rewardsMoneyReducer(
        initialState,
        setInFlightClaims({ profileId: PROFILE_A, claims }),
      );

      expect(state.inFlightClaims[PROFILE_A]).toEqual(claims);
    });

    it('keeps a claim wait by profile and clears it', () => {
      const waiting = rewardsMoneyReducer(
        initialState,
        setClaimWaitingUntil({
          profileId: PROFILE_A,
          until: 1_800_000_000_000,
        }),
      );

      expect(waiting.claimWaitingUntil[PROFILE_A]).toBe(1_800_000_000_000);

      const cleared = rewardsMoneyReducer(
        waiting,
        setClaimWaitingUntil({ profileId: PROFILE_A, until: null }),
      );

      expect(cleared.claimWaitingUntil[PROFILE_A]).toBeUndefined();
    });

    it('keeps a claim lock by profile and clears it', () => {
      const locked = rewardsMoneyReducer(
        initialState,
        setClaimLock({
          profileId: PROFILE_A,
          lock: { status: 'awaiting_fresh_summary', summaryKey: 'before' },
        }),
      );

      expect(locked.claimLocks[PROFILE_A]).toEqual({
        status: 'awaiting_fresh_summary',
        summaryKey: 'before',
      });

      const cleared = rewardsMoneyReducer(
        locked,
        setClaimLock({ profileId: PROFILE_A, lock: null }),
      );

      expect(cleared.claimLocks[PROFILE_A]).toBeUndefined();
    });
  });
});
