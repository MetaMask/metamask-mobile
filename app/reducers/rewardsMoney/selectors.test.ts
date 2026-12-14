import type { RootState } from '..';
import { earnRatesFixture } from '../../../tests/component-view/presets/rewardsMoney';
import type {
  ClaimDto,
  EarningsSummaryDto,
  LedgerEarningEntryDto,
  ReferralMeDto,
  ReferralRole,
} from '../../core/Engine/controllers/rewards-money-controller/types';
import { selectRewardsMoneyControllerEnabled } from '../../selectors/featureFlagController/rewardsMoneyController';
import { selectSessionProfileId } from '../../selectors/identity';
import { selectBasicFunctionalityEnabled } from '../../selectors/settings';
import initialRootState from '../../util/test/initial-root-state';
import type { EarningsSummaryEntry, ReferralMeEntry } from '.';
import {
  canAcceptMoneyReferralInvite,
  isCopyTradingOnly,
  usesCopyTradingEmptyActivity,
  moneyDashboardPersona,
  moneyEarnSections,
  moneyReferralInviteRefusal,
  refereeMoneySections,
  selectCashbackLedger,
  selectClaimLock,
  selectReferralEarningsLedger,
  selectClaimWaitingUntil,
  selectCommissionMechanisms,
  selectCommissions,
  selectEarningsHistory,
  selectEarningsSummaryEntry,
  selectInFlightClaims,
  selectMoneyDashboardPersona,
  selectIsReferralLinkPending,
  selectMoneyReferralAllowedForGeo,
  selectPendingMoneyReferralCode,
  selectReferralFunnelEntry,
  selectReferralMeEntry,
  selectReferralMeLocalizedText,
  selectSettingsReferralAvailable,
} from './selectors';

jest.mock('../../selectors/settings', () => ({
  selectBasicFunctionalityEnabled: jest.fn(),
}));

jest.mock(
  '../../selectors/featureFlagController/rewardsMoneyController',
  () => ({
    selectRewardsMoneyControllerEnabled: jest.fn(),
  }),
);

jest.mock('../../selectors/identity', () => ({
  selectSessionProfileId: jest.fn(),
}));

const PROFILE_A = 'profile-a';
const PROFILE_B = 'profile-b';

const mockLocalizedText = {
  waysToEarn: 'Ways to earn',
} as ReferralMeDto['localized_text'];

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
  localized_text: mockLocalizedText,
  invite_hero: null,
  excluded_regions: [],
};

const settledEntry: ReferralMeEntry = {
  loading: false,
  error: false,
  data: mockReferralMe,
};

const loadingEntry: ReferralMeEntry = {
  loading: true,
  error: false,
  data: null,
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

const settledSummaryEntry: EarningsSummaryEntry = {
  loading: false,
  error: false,
  data: mockEarningsSummary,
};

const buildState = (
  referralMe: Record<string, ReferralMeEntry> = {},
  earningsSummary: Record<string, EarningsSummaryEntry> = {},
): RootState =>
  ({
    ...initialRootState,
    rewardsMoney: {
      ...initialRootState.rewardsMoney,
      referralMe,
      earningsSummary,
    },
  }) as RootState;

const withDeviceGeo = (state: RootState, location: string | null): RootState =>
  ({
    ...state,
    engine: {
      ...state.engine,
      backgroundState: {
        ...state.engine?.backgroundState,
        GeolocationController: location
          ? { location, status: 'complete' }
          : { status: 'idle' },
      },
    },
  }) as RootState;

describe('rewardsMoney selectors', () => {
  describe('selectReferralMeEntry', () => {
    it('returns undefined when there is no profile id', () => {
      const state = buildState({ [PROFILE_A]: settledEntry });

      expect(selectReferralMeEntry(state, undefined)).toBeUndefined();
    });

    it('returns undefined when the profile has no entry yet', () => {
      const state = buildState({ [PROFILE_A]: settledEntry });

      expect(selectReferralMeEntry(state, PROFILE_B)).toBeUndefined();
    });

    it('returns the entry for the given profile', () => {
      const state = buildState({
        [PROFILE_A]: settledEntry,
        [PROFILE_B]: loadingEntry,
      });

      expect(selectReferralMeEntry(state, PROFILE_A)).toEqual(settledEntry);
      expect(selectReferralMeEntry(state, PROFILE_B)).toEqual(loadingEntry);
    });
  });

  describe('moneyDashboardPersona', () => {
    it('treats a referrer who was also referred as the referee persona', () => {
      expect(moneyDashboardPersona({ roles: ['REFERRER', 'REFEREE'] })).toBe(
        'referee',
      );
    });

    it('treats a referrer who also copy trades as the referrer persona', () => {
      expect(
        moneyDashboardPersona({ roles: ['REFERRER', 'COPY_TRADING'] }),
      ).toBe('referrer');
    });

    it('treats a referrer in the cashback experiment as the referrer persona', () => {
      expect(
        moneyDashboardPersona({ roles: ['REFERRER', 'CASHBACK_EXPERIMENT'] }),
      ).toBe('referrer');
    });

    it('treats a referrer with no referee role as the referrer persona', () => {
      expect(moneyDashboardPersona({ roles: ['REFERRER'] })).toBe('referrer');
    });

    it.each(['REFEREE', 'CASHBACK_EXPERIMENT', 'COPY_TRADING'] as const)(
      'treats %s as the referee persona',
      (role) => {
        expect(moneyDashboardPersona({ roles: [role] })).toBe('referee');
      },
    );

    it('treats an empty role list as plain', () => {
      expect(moneyDashboardPersona({ roles: [] })).toBe('plain');
    });

    it('treats a cashback-experiment member who also shares copy trades as a referee', () => {
      expect(
        moneyDashboardPersona({
          roles: ['CASHBACK_EXPERIMENT', 'COPY_TRADING'],
        }),
      ).toBe('referee');
    });

    it('treats null or missing referral me as plain', () => {
      expect(moneyDashboardPersona(null)).toBe('plain');
      expect(moneyDashboardPersona(undefined)).toBe('plain');
    });
  });

  describe('isCopyTradingOnly', () => {
    it('keeps the cashback identity for a member who is also a copy-trading sharer', () => {
      expect(isCopyTradingOnly(['CASHBACK_EXPERIMENT', 'COPY_TRADING'])).toBe(
        false,
      );
      expect(isCopyTradingOnly(['REFEREE', 'COPY_TRADING'])).toBe(false);
    });

    it('drops the cashback identity only for a copy-trading sharer with no rebates', () => {
      expect(isCopyTradingOnly(['COPY_TRADING'])).toBe(true);
      expect(isCopyTradingOnly(['CASHBACK_EXPERIMENT'])).toBe(false);
      expect(isCopyTradingOnly(['REFERRER'])).toBe(false);
      expect(isCopyTradingOnly([])).toBe(false);
    });
  });

  describe('usesCopyTradingEmptyActivity', () => {
    it('returns true for copy-trading-only sharers and plain users when Social V1 is on', () => {
      expect(usesCopyTradingEmptyActivity(['COPY_TRADING'], true)).toBe(true);
      expect(usesCopyTradingEmptyActivity(['COPY_TRADING'], false)).toBe(true);
      expect(usesCopyTradingEmptyActivity([], true)).toBe(true);
    });

    it('returns false for plain users when Social V1 is off', () => {
      expect(usesCopyTradingEmptyActivity([], false)).toBe(false);
    });

    it('returns false when roles are missing or include trading rebates or referrer', () => {
      expect(usesCopyTradingEmptyActivity(undefined, true)).toBe(false);
      expect(usesCopyTradingEmptyActivity(null, true)).toBe(false);
      expect(usesCopyTradingEmptyActivity(['REFEREE'], true)).toBe(false);
      expect(usesCopyTradingEmptyActivity(['CASHBACK_EXPERIMENT'], true)).toBe(
        false,
      );
      expect(
        usesCopyTradingEmptyActivity(
          ['CASHBACK_EXPERIMENT', 'COPY_TRADING'],
          true,
        ),
      ).toBe(false);
      expect(usesCopyTradingEmptyActivity(['REFERRER'], true)).toBe(false);
    });
  });

  describe('refereeMoneySections', () => {
    it.each([
      [undefined, true, true],
      [['REFEREE'], true, true],
      [['CASHBACK_EXPERIMENT'], false, true],
      [['COPY_TRADING'], true, false],
      [['REFEREE', 'COPY_TRADING'], true, true],
      [['CASHBACK_EXPERIMENT', 'COPY_TRADING'], true, true],
      [['REFERRER'], false, false],
    ] as const)(
      'maps %j to social %s and rebates %s',
      (roles, social, rebates) => {
        expect(refereeMoneySections(roles)).toEqual({
          socialRewards: social,
          tradingRebates: rebates,
        });
      },
    );
  });

  describe('moneyReferralInviteRefusal', () => {
    it.each<[string, ReferralMeDto['roles'], ReferralMeDto['user_type']]>([
      ['a plain user', [], 'REGULAR'],
      ['a cashback-experiment member', ['CASHBACK_EXPERIMENT'], 'REGULAR'],
      ['a regular referrer', ['REFERRER'], 'REGULAR'],
    ])('is null for %s', (_label, roles, user_type) => {
      expect(moneyReferralInviteRefusal({ roles, user_type })).toBeNull();
    });

    it.each<
      [string, ReferralMeDto['roles'], ReferralMeDto['user_type'], string]
    >([
      ['a referee', ['REFEREE'], 'REGULAR', 'already_referred'],
      [
        'a dual-role regular user',
        ['REFERRER', 'REFEREE'],
        'REGULAR',
        'already_referred',
      ],
      ['a KOL referrer', ['REFERRER'], 'KOL', 'kol_referrer'],
      [
        'a referrer with no user_type, which fails closed',
        ['REFERRER'],
        undefined as unknown as ReferralMeDto['user_type'],
        'kol_referrer',
      ],
    ])('is the reason for %s', (_label, roles, user_type, expected) => {
      expect(moneyReferralInviteRefusal({ roles, user_type })).toBe(expected);
    });
  });

  describe('moneyEarnSections', () => {
    it('turns referrals on only for a referrer', () => {
      expect(moneyEarnSections(['REFERRER'])).toEqual({
        referrals: true,
        socialRewards: false,
        tradingRebates: false,
      });
      expect(moneyEarnSections(['REFEREE']).referrals).toBe(false);
    });

    it('matches refereeMoneySections for the rebate and social sections', () => {
      const roles: ReferralRole[] = ['REFERRER', 'CASHBACK_EXPERIMENT'];

      expect(moneyEarnSections(roles)).toEqual({
        referrals: true,
        ...refereeMoneySections(roles),
      });
    });

    it('shows no referrals row for missing roles', () => {
      expect(moneyEarnSections(undefined).referrals).toBe(false);
    });
  });

  describe('canAcceptMoneyReferralInvite', () => {
    it.each<[string, ReferralMeDto['roles'], ReferralMeDto['user_type']]>([
      ['a plain user', [], 'REGULAR'],
      ['a cashback-experiment member', ['CASHBACK_EXPERIMENT'], 'REGULAR'],
      ['a plain KOL', [], 'KOL'],
    ])('accepts an invite for %s', (_label, roles, user_type) => {
      expect(canAcceptMoneyReferralInvite({ roles, user_type })).toBe(true);
    });

    it('accepts an invite for a regular referrer', () => {
      expect(
        canAcceptMoneyReferralInvite({
          roles: ['REFERRER'],
          user_type: 'REGULAR',
        }),
      ).toBe(true);
    });

    it.each<[string, ReferralMeDto['roles'], ReferralMeDto['user_type']]>([
      ['a KOL referrer', ['REFERRER'], 'KOL'],
      ['a referee', ['REFEREE'], 'REGULAR'],
      ['a dual-role regular user', ['REFERRER', 'REFEREE'], 'REGULAR'],
      ['a dual-role KOL', ['REFERRER', 'REFEREE'], 'KOL'],
    ])('refuses an invite for %s', (_label, roles, user_type) => {
      expect(canAcceptMoneyReferralInvite({ roles, user_type })).toBe(false);
    });
  });

  describe('selectMoneyDashboardPersona', () => {
    it('returns the persona of the entry data', () => {
      const state = buildState({ [PROFILE_A]: settledEntry });

      expect(selectMoneyDashboardPersona(state, PROFILE_A)).toBe('referrer');
    });

    it('returns undefined when the entry has no data', () => {
      const state = buildState({ [PROFILE_A]: loadingEntry });

      expect(selectMoneyDashboardPersona(state, PROFILE_A)).toBeUndefined();
    });

    it('returns undefined when there is no profile id', () => {
      const state = buildState({ [PROFILE_A]: settledEntry });

      expect(selectMoneyDashboardPersona(state, undefined)).toBeUndefined();
    });
  });

  describe('selectReferralMeLocalizedText', () => {
    it('returns the localized text of the entry data', () => {
      const state = buildState({ [PROFILE_A]: settledEntry });

      expect(selectReferralMeLocalizedText(state, PROFILE_A)).toEqual(
        mockLocalizedText,
      );
    });

    it('returns undefined when the entry has no data', () => {
      const state = buildState({ [PROFILE_A]: loadingEntry });

      expect(selectReferralMeLocalizedText(state, PROFILE_A)).toBeUndefined();
    });
  });

  describe('selectMoneyReferralAllowedForGeo', () => {
    it('refuses when the device country is on excluded_regions', () => {
      const state = withDeviceGeo(
        buildState({
          [PROFILE_A]: {
            loading: false,
            error: false,
            data: { ...mockReferralMe, excluded_regions: ['GB'] },
          },
        }),
        'GB',
      );

      expect(selectMoneyReferralAllowedForGeo(state, PROFILE_A)).toBe(false);
    });

    it('allows when geo is unknown', () => {
      const state = withDeviceGeo(
        buildState({
          [PROFILE_A]: {
            loading: false,
            error: false,
            data: { ...mockReferralMe, excluded_regions: ['GB'] },
          },
        }),
        null,
      );

      expect(selectMoneyReferralAllowedForGeo(state, PROFILE_A)).toBe(true);
    });

    it('flips when the device location changes and the exclusion list stays', () => {
      const base = buildState({
        [PROFILE_A]: {
          loading: false,
          error: false,
          data: { ...mockReferralMe, excluded_regions: ['GB'] },
        },
      });

      expect(
        selectMoneyReferralAllowedForGeo(withDeviceGeo(base, 'US'), PROFILE_A),
      ).toBe(true);
      expect(
        selectMoneyReferralAllowedForGeo(withDeviceGeo(base, 'GB'), PROFILE_A),
      ).toBe(false);
    });
  });

  describe('selectIsReferralLinkPending', () => {
    it('returns false when no referral link is being handled', () => {
      const state = buildState();

      expect(selectIsReferralLinkPending(state)).toBe(false);
    });

    it('returns true while a referral link is being handled', () => {
      const state = {
        ...initialRootState,
        rewardsMoney: {
          ...initialRootState.rewardsMoney,
          isReferralLinkPending: true,
        },
      } as RootState;

      expect(selectIsReferralLinkPending(state)).toBe(true);
    });
  });

  describe('selectPendingMoneyReferralCode', () => {
    it('returns null when no deeplink left a code', () => {
      const state = buildState();

      expect(selectPendingMoneyReferralCode(state)).toBeNull();
    });

    it('returns the code a deeplink left behind', () => {
      const state = {
        ...initialRootState,
        rewardsMoney: {
          ...initialRootState.rewardsMoney,
          pendingReferralCode: 'KOL1',
        },
      } as RootState;

      expect(selectPendingMoneyReferralCode(state)).toBe('KOL1');
    });
  });

  describe('selectEarningsSummaryEntry', () => {
    it('returns the entry for the given profile', () => {
      const state = buildState({}, { [PROFILE_A]: settledSummaryEntry });

      expect(selectEarningsSummaryEntry(state, PROFILE_A)).toEqual(
        settledSummaryEntry,
      );
    });

    it('returns undefined for another profile, so a late write cannot be read as this one', () => {
      const state = buildState({}, { [PROFILE_A]: settledSummaryEntry });

      expect(selectEarningsSummaryEntry(state, PROFILE_B)).toBeUndefined();
    });

    it('returns undefined when there is no profile id', () => {
      const state = buildState({}, { [PROFILE_A]: settledSummaryEntry });

      expect(selectEarningsSummaryEntry(state, undefined)).toBeUndefined();
    });
  });

  describe('selectReferralEarningsLedger', () => {
    it('returns the cached first page for the profile', () => {
      const items: LedgerEarningEntryDto[] = [
        {
          type: 'earning',
          id: 'earn-ref-1',
          earning_origin_type: 'REFERRAL_REV_SHARE',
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
      const state = {
        ...initialRootState,
        rewardsMoney: {
          ...initialRootState.rewardsMoney,
          referralEarningsLedger: { [PROFILE_A]: items },
        },
      } as RootState;

      expect(selectReferralEarningsLedger(state, PROFILE_A)).toEqual(items);
      expect(selectReferralEarningsLedger(state, PROFILE_B)).toBeUndefined();
      expect(selectReferralEarningsLedger(state, undefined)).toBeUndefined();
    });
  });

  describe('selectInFlightClaims', () => {
    it('returns the open claims stored for the profile', () => {
      const claims = [{ id: 'claim-open' }] as ClaimDto[];
      const state = {
        ...initialRootState,
        rewardsMoney: {
          ...initialRootState.rewardsMoney,
          inFlightClaims: { [PROFILE_A]: claims },
        },
      } as RootState;

      expect(selectInFlightClaims(state, PROFILE_A)).toEqual(claims);
    });

    it('returns undefined when a restored slice is missing the map', () => {
      const state = {
        ...initialRootState,
        rewardsMoney: {},
      } as RootState;

      expect(selectReferralMeEntry(state, PROFILE_A)).toBeUndefined();
      expect(selectEarningsSummaryEntry(state, PROFILE_A)).toBeUndefined();
      expect(selectReferralFunnelEntry(state, PROFILE_A)).toBeUndefined();
      expect(selectCommissions(state, PROFILE_A)).toBeUndefined();
      expect(selectCommissionMechanisms(state, PROFILE_A)).toBeUndefined();
      expect(selectCashbackLedger(state, PROFILE_A)).toBeUndefined();
      expect(selectReferralEarningsLedger(state, PROFILE_A)).toBeUndefined();
      expect(selectEarningsHistory(state, PROFILE_A)).toBeUndefined();
      expect(selectInFlightClaims(state, PROFILE_A)).toBeUndefined();
      expect(selectClaimWaitingUntil(state, PROFILE_A)).toBeUndefined();
    });

    it('returns undefined when the profile or the page is missing', () => {
      const state = buildState();

      expect(selectInFlightClaims(state, undefined)).toBeUndefined();
      expect(selectInFlightClaims(state, PROFILE_A)).toBeUndefined();
      expect(selectInFlightClaims(state, PROFILE_B)).toBeUndefined();
    });
  });

  describe('selectClaimWaitingUntil', () => {
    it('returns the stored wait for the profile', () => {
      const state = {
        ...initialRootState,
        rewardsMoney: {
          ...initialRootState.rewardsMoney,
          claimWaitingUntil: { [PROFILE_A]: 1_800_000_000_000 },
        },
      };

      expect(selectClaimWaitingUntil(state, PROFILE_A)).toBe(1_800_000_000_000);
      expect(selectClaimWaitingUntil(state, PROFILE_B)).toBeUndefined();
      expect(selectClaimWaitingUntil(state, undefined)).toBeUndefined();
    });
  });

  describe('selectClaimLock', () => {
    it('returns the session lock for the profile', () => {
      const lock = {
        status: 'in_progress' as const,
        summaryKey: '1000000',
      };
      const state = {
        ...initialRootState,
        rewardsMoney: {
          ...initialRootState.rewardsMoney,
          claimLocks: { [PROFILE_A]: lock },
        },
      };

      expect(selectClaimLock(state, PROFILE_A)).toEqual(lock);
      expect(selectClaimLock(state, PROFILE_B)).toBeUndefined();
      expect(selectClaimLock(state, undefined)).toBeUndefined();
    });
  });

  describe('selectSettingsReferralAvailable', () => {
    const plainReferralMe: ReferralMeDto = {
      ...mockReferralMe,
      roles: [],
      ui_variant: 'NONE',
    };
    const plainEntry: ReferralMeEntry = {
      loading: false,
      error: false,
      data: plainReferralMe,
    };

    beforeEach(() => {
      jest.mocked(selectBasicFunctionalityEnabled).mockReturnValue(true);
      jest.mocked(selectRewardsMoneyControllerEnabled).mockReturnValue(true);
      jest.mocked(selectSessionProfileId).mockReturnValue(PROFILE_A);
    });

    it('is available when the controller is on and referral me is cached', () => {
      const state = buildState({ [PROFILE_A]: plainEntry });

      expect(selectSettingsReferralAvailable(state)).toBe(true);
    });

    it('stays available when a refresh fails but the cached payload remains', () => {
      const state = buildState({
        [PROFILE_A]: { loading: false, error: true, data: plainReferralMe },
      });

      expect(selectSettingsReferralAvailable(state)).toBe(true);
    });

    it('stays available for a referee', () => {
      const state = buildState({
        [PROFILE_A]: {
          loading: false,
          error: false,
          data: {
            ...mockReferralMe,
            roles: ['REFEREE'],
            ui_variant: 'REFEREE',
          },
        },
      });

      expect(selectSettingsReferralAvailable(state)).toBe(true);
    });

    it('is unavailable when the cached payload is a referrer', () => {
      const state = buildState({ [PROFILE_A]: settledEntry });

      expect(selectSettingsReferralAvailable(state)).toBe(false);
    });

    const stateFor = (
      roles: ReferralMeDto['roles'],
      user_type: ReferralMeDto['user_type'],
    ): ReturnType<typeof buildState> =>
      buildState({
        [PROFILE_A]: {
          loading: false,
          error: false,
          data: { ...plainReferralMe, roles, user_type },
        },
      });

    it.each<[string, ReferralMeDto['roles'], ReferralMeDto['user_type']]>([
      ['a regular referrer, for the entry field', ['REFERRER'], 'REGULAR'],
      [
        'a dual-role regular user, for the read-only code',
        ['REFERRER', 'REFEREE'],
        'REGULAR',
      ],
      [
        'a dual-role KOL, for the read-only code',
        ['REFERRER', 'REFEREE'],
        'KOL',
      ],
    ])('is available for %s', (_label, roles, user_type) => {
      expect(selectSettingsReferralAvailable(stateFor(roles, user_type))).toBe(
        true,
      );
    });

    it('is unavailable for a KOL referrer', () => {
      expect(
        selectSettingsReferralAvailable(stateFor(['REFERRER'], 'KOL')),
      ).toBe(false);
    });

    it('is unavailable when the device country is excluded', () => {
      const state = withDeviceGeo(
        buildState({
          [PROFILE_A]: {
            ...plainEntry,
            data: { ...plainReferralMe, excluded_regions: ['GB'] },
          },
        }),
        'GB',
      );

      expect(selectSettingsReferralAvailable(state)).toBe(false);
    });

    it('stays available when geo is unknown', () => {
      const state = withDeviceGeo(
        buildState({
          [PROFILE_A]: {
            ...plainEntry,
            data: { ...plainReferralMe, excluded_regions: ['GB'] },
          },
        }),
        null,
      );

      expect(selectSettingsReferralAvailable(state)).toBe(true);
    });

    it('is unavailable when basic functionality is off', () => {
      jest.mocked(selectBasicFunctionalityEnabled).mockReturnValue(false);
      const state = buildState({ [PROFILE_A]: plainEntry });

      expect(selectSettingsReferralAvailable(state)).toBe(false);
    });

    it('is unavailable when the rewards money controller flag is off', () => {
      jest.mocked(selectRewardsMoneyControllerEnabled).mockReturnValue(false);
      const state = buildState({ [PROFILE_A]: plainEntry });

      expect(selectSettingsReferralAvailable(state)).toBe(false);
    });

    it('is unavailable when referral me has no cached payload', () => {
      const state = buildState({
        [PROFILE_A]: { loading: false, error: true, data: null },
      });

      expect(selectSettingsReferralAvailable(state)).toBe(false);
    });

    it('is unavailable while the first referral me read has not landed', () => {
      const state = buildState({ [PROFILE_A]: loadingEntry });

      expect(selectSettingsReferralAvailable(state)).toBe(false);
    });
  });
});
