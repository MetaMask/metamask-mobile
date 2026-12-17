/* eslint-disable @typescript-eslint/no-explicit-any */
import { earnRatesFixture } from '../../../../../tests/component-view/presets/rewardsMoney';
import {
  RewardsMoneyController,
  getRewardsMoneyControllerDefaultState,
  originTypeScopeKey,
  summaryScopeKey,
  ledgerScopeKey,
  commissionsScopeKey,
  profileCacheKey,
  REFERRAL_ME_CACHE_THRESHOLD_MS,
  EARNINGS_SUMMARY_CACHE_THRESHOLD_MS,
  TAX_ME_CACHE_THRESHOLD_MS,
} from './RewardsMoneyController';
import type { RewardsMoneyControllerMessenger } from '../../messengers/rewards-money-controller-messenger';
import { RewardsMoneyRebateQuoteError } from './services/rewards-money-data-service';
import type {
  ClaimDto,
  ClaimHistoryPageDto,
  EarningsLedgerPageDto,
  EarningsSummaryDto,
  OwnReferralCodesDto,
  CommissionsPageDto,
  PerpsRebateTrade,
  ReferralFunnelDto,
  ReferralLocalizedText,
  ReferralMeDto,
  RewardsMoneyControllerState,
  TaxMeDto,
} from './types';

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
  // No assertion reads copy keys; the server always sends all of them.
  localized_text: {} as ReferralLocalizedText,
  invite_hero: null,
  excluded_regions: [],
};

const mockFunnel: ReferralFunnelDto = {
  enrolled: 3,
  earning_generating: 1,
};

const mockCodes: OwnReferralCodesDto = {
  codes: [
    {
      code: 'KOL1',
      kind: 'PRIMARY',
      status: 'ACTIVE',
      active_from: null,
      active_until: null,
    },
  ],
};

const mockSummary: EarningsSummaryDto = {
  lifetime_total: '100',
  window: null,
  claimable: '50',
  held: '0',
  blocked: '0',
  pending: '0',
  claimed: '50',
  voided: '0',
  pairing_pending: false,
  minimum_musd_base_units: '1000000',
  self_earned: {
    lifetime: '100',
    pending: '0',
    claimed: '50',
    voided: '0',
    by_claim_family: {},
  },
  earned_by_others: {
    lifetime: '0',
    pending: '0',
    claimed: '0',
    voided: '0',
    by_claim_family: {},
  },
};

const mockLedgerPage: EarningsLedgerPageDto = {
  results: [
    {
      type: 'earning',
      id: 'earn-1',
      earning_origin_type: 'SWAPS_FEE_CASHBACK',
      musd_amount: '10',
      voided_musd_amount: '0',
      fee_amount_usd: '1',
      entry_count: 1,
      transaction_hash: null,
      chain_id: null,
      ledger_timestamp: '2026-09-10T00:00:00.000Z',
      claim_status: 'UNCLAIMED',
      claimable_at: '2026-09-10T00:00:00.000Z',
      swaps_source: null,
      perps_source: null,
      predict_source: null,
    },
    {
      type: 'claim',
      id: 'claim-settled-1',
      route: 'REFERRAL_TRADE_FEE_CASHBACK',
      gross_amount: '50',
      net_amount: '50',
      withholding_rate_bps: 0,
      status: 'SETTLED',
      ledger_timestamp: '2026-09-08T14:22:00.000Z',
      settled_at: '2026-09-08T15:00:00.000Z',
      payout_method: 'VOUCHER',
    },
  ],
  has_more: false,
  cursor: null,
  window: null,
};

const mockClaimHistory: ClaimHistoryPageDto = {
  results: [],
  has_more: false,
  cursor: null,
};

const mockClaim: ClaimDto = {
  id: 'claim-1',
  beneficiary_profile_id: 'profile-1',
  money_account_address: '0xabc',
  earning_origin_types: ['SWAPS_FEE_CASHBACK'],
  gross_amount: '50',
  withheld_amount: '0',
  net_amount: '50',
  withholding_rate_bps: 0,
  nonce: null,
  signature: null,
  valid_before: null,
  settled_block: null,
  settled_tx_hash: null,
  settled_at: null,
  released_at: null,
  status: 'AUTHORIZED',
  route: 'SELF',
  payout_method: 'VOUCHER',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

const PROFILE_A = 'profile-a';
const PROFILE_B = 'profile-b';

const sessionProfile = (profileId: string) =>
  Promise.resolve({
    profileId,
    identifierId: 'id',
    canonicalProfileId: profileId,
    metaMetricsId: 'mm',
  });

const dataServiceCalls = (mock: jest.MockedFunction<any>) =>
  mock.mock.calls.filter((call: unknown[]) =>
    String(call[0]).startsWith('RewardsMoneyDataService:'),
  );

describe('originTypeScopeKey', () => {
  it('returns all for empty or missing', () => {
    expect(originTypeScopeKey()).toBe('all');
    expect(originTypeScopeKey([])).toBe('all');
  });

  it('sorts origin types so order does not matter', () => {
    expect(
      originTypeScopeKey(['PERPS_FEE_CASHBACK', 'SWAPS_FEE_CASHBACK']),
    ).toBe(originTypeScopeKey(['SWAPS_FEE_CASHBACK', 'PERPS_FEE_CASHBACK']));
  });
});

describe('summaryScopeKey', () => {
  it('keeps the default call on the origin-type key', () => {
    expect(summaryScopeKey()).toBe('all');
    expect(summaryScopeKey(undefined, { includeClaimable: true })).toBe('all');
  });

  it('gives a window its own bucket that cannot overwrite claimable', () => {
    expect(
      summaryScopeKey(undefined, {
        from: '2026-09-22',
        to: '2026-09-28',
        includeClaimable: false,
      }),
    ).toBe('all|window:2026-09-22..2026-09-28|claimable:0');
    expect(
      summaryScopeKey(['SWAPS_FEE_CASHBACK'], {
        from: '2026-09-22',
        to: '2026-09-28',
        includeClaimable: false,
      }),
    ).not.toBe(summaryScopeKey(['SWAPS_FEE_CASHBACK']));
  });
});

describe('ledgerScopeKey', () => {
  it('includes the includeClaims flag so cache buckets do not collide', () => {
    expect(ledgerScopeKey(undefined, true)).toBe('all|claims:1');
    expect(ledgerScopeKey(undefined, false)).toBe('all|claims:0');
    expect(ledgerScopeKey(['SWAPS_FEE_CASHBACK'], true)).toBe(
      'SWAPS_FEE_CASHBACK|claims:1',
    );
  });
});

describe('commissionsScopeKey', () => {
  it('separates mechanisms and windows into distinct buckets', () => {
    expect(commissionsScopeKey()).toBe('all|from:default');
    expect(commissionsScopeKey('REFERRAL_REV_SHARE')).toBe(
      'REFERRAL_REV_SHARE|from:default',
    );
    expect(commissionsScopeKey(undefined, '2026-09-01')).toBe(
      'all|from:2026-09-01',
    );
    expect(commissionsScopeKey('SOCIAL_FOLLOW_TRADE', '2026-09-01')).not.toBe(
      commissionsScopeKey('SOCIAL_FOLLOW_TRADE', '2026-08-01'),
    );
  });
});

describe('RewardsMoneyController', () => {
  let mockMessenger: jest.Mocked<RewardsMoneyControllerMessenger>;
  let controller: RewardsMoneyController;
  let isDisabled: jest.MockedFunction<() => boolean>;

  beforeEach(() => {
    jest.useFakeTimers();
    isDisabled = jest.fn().mockReturnValue(false);

    mockMessenger = {
      subscribe: jest.fn(),
      call: jest.fn(),
      registerActionHandler: jest.fn(),
      registerMethodActionHandlers: jest.fn(),
      unregisterActionHandler: jest.fn(),
      publish: jest.fn(),
      clearEventSubscriptions: jest.fn(),
      registerInitialEventPayload: jest.fn(),
      unsubscribe: jest.fn(),
    } as unknown as jest.Mocked<RewardsMoneyControllerMessenger>;

    mockMessenger.call.mockImplementation((action, ..._args): any => {
      if (action === 'AuthenticationController:getSessionProfile') {
        return sessionProfile(PROFILE_A);
      }
      return undefined;
    });

    controller = new RewardsMoneyController({
      messenger: mockMessenger,
      isDisabled,
    });

    mockMessenger.call.mockClear();
    mockMessenger.call.mockImplementation((action, ..._args): any => {
      if (action === 'AuthenticationController:getSessionProfile') {
        return sessionProfile(PROFILE_A);
      }
      return undefined;
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.resetAllMocks();
  });

  describe('initialization', () => {
    it('initializes with default state', () => {
      expect(controller.state).toEqual(getRewardsMoneyControllerDefaultState());
    });

    it('keeps default cache maps an older persisted state omits', () => {
      const restored = new RewardsMoneyController({
        messenger: mockMessenger,
        state: { referralMe: {} },
      });

      expect(restored.state).toEqual(getRewardsMoneyControllerDefaultState());
    });

    it('registers messenger method handlers', () => {
      expect(mockMessenger.registerMethodActionHandlers).toHaveBeenCalledWith(
        controller,
        expect.arrayContaining([
          'getReferralMe',
          'getReferralFunnel',
          'getReferralCodes',
          'validateReferralCode',
          'registerReferee',
          'getEarningsSummary',
          'getEarningsLedger',
          'getClaimHistory',
          'getClaimById',
          'getSwapsRebateQuote',
          'getPerpsRebateQuote',
          'isRewardsMoneyFeatureEnabled',
          'getTaxMe',
          'submitTaxAttestation',
          'submitTaxUsActivity',
          'mintTaxFormToken',
          'setRewardsMoneyEnvUrl',
        ]),
      );
    });
  });

  describe('profile-keyed cache isolation', () => {
    it('keeps a write under the profile that started the read', async () => {
      let resolveFetch: ((value: ReferralMeDto) => void) | undefined;
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getReferralMe') {
          return new Promise<ReferralMeDto>((resolve) => {
            resolveFetch = resolve;
          });
        }
        return undefined;
      });

      const pending = controller.getReferralMe({ forceFresh: true });
      // getSessionProfile then getReferralMe — flush until the deferred is set.
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      expect(resolveFetch).toBeDefined();

      resolveFetch?.(mockReferralMe);
      await expect(pending).resolves.toEqual(mockReferralMe);
      expect(controller.state.referralMe[PROFILE_A]?.payload).toEqual(
        mockReferralMe,
      );

      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_B);
        }
        if (action === 'RewardsMoneyDataService:getReferralMe') {
          return Promise.resolve({
            ...mockReferralMe,
            roles: [],
            ui_variant: 'NONE',
            referral_code_status: null,
          });
        }
        return undefined;
      });

      const forB = await controller.getReferralMe();
      expect(forB.roles).toEqual([]);
      expect(forB.ui_variant).toBe('NONE');
      expect(controller.state.referralMe[PROFILE_B]?.payload.ui_variant).toBe(
        'NONE',
      );
      expect(controller.state.referralMe[PROFILE_A]?.payload).toEqual(
        mockReferralMe,
      );
    });
  });

  describe('isDisabled gate', () => {
    beforeEach(() => {
      isDisabled.mockReturnValue(true);
      controller = new RewardsMoneyController({
        messenger: mockMessenger,
        isDisabled,
        state: {
          referralMe: {
            [PROFILE_A]: { payload: mockReferralMe, lastFetched: Date.now() },
          },
          earningsSummary: {
            [`${PROFILE_A}:all`]: {
              payload: mockSummary,
              lastFetched: Date.now(),
            },
          },
        },
      });
      mockMessenger.call.mockClear();
    });

    it('does not call data service when flag is off for getReferralMe', async () => {
      await expect(controller.getReferralMe()).rejects.toThrow(
        'Rewards Money is disabled',
      );
      expect(mockMessenger.call).not.toHaveBeenCalledWith(
        expect.stringMatching(/^RewardsMoneyDataService:/),
      );
    });

    it('does not call data service when flag is off for rebate quotes', async () => {
      await expect(
        controller.getSwapsRebateQuote({
          feeData: { metabridge: [] },
        }),
      ).rejects.toThrow('Rewards Money is disabled');
      await expect(controller.getPerpsRebateQuote()).rejects.toThrow(
        'Rewards Money is disabled',
      );
      expect(mockMessenger.call).not.toHaveBeenCalledWith(
        expect.stringMatching(/^RewardsMoneyDataService:/),
      );
    });

    it('does not return persisted cache when flag is off', async () => {
      await expect(controller.getEarningsSummary()).rejects.toThrow(
        'Rewards Money is disabled',
      );
      expect(mockMessenger.call).not.toHaveBeenCalledWith(
        expect.stringMatching(/^RewardsMoneyDataService:/),
      );
    });

    it('throws for card reads when disabled', async () => {
      await expect(controller.getCardSummary()).rejects.toThrow(
        'Rewards Money is disabled',
      );
      await expect(controller.getCardLedger()).rejects.toThrow(
        'Rewards Money is disabled',
      );
      await expect(controller.getCardClaimHistory()).rejects.toThrow(
        'Rewards Money is disabled',
      );
      await expect(controller.getCardClaim('claim-1')).rejects.toThrow(
        'Rewards Money is disabled',
      );
      expect(mockMessenger.call).not.toHaveBeenCalledWith(
        expect.stringMatching(/^RewardsMoneyDataService:/),
      );
    });

    it('throws for list reads when disabled', async () => {
      await expect(controller.getEarningsLedger()).rejects.toThrow(
        'Rewards Money is disabled',
      );
      await expect(controller.getClaimHistory()).rejects.toThrow(
        'Rewards Money is disabled',
      );
      await expect(controller.getReferralCodes()).rejects.toThrow(
        'Rewards Money is disabled',
      );
      await expect(controller.getReferralFunnel()).rejects.toThrow(
        'Rewards Money is disabled',
      );
      await expect(controller.getCommissions()).rejects.toThrow(
        'Rewards Money is disabled',
      );
      await expect(controller.getCardEarningsSummary()).rejects.toThrow(
        'Rewards Money is disabled',
      );
      expect(mockMessenger.call).not.toHaveBeenCalledWith(
        expect.stringMatching(/^RewardsMoneyDataService:/),
      );
    });

    it('does not call data service when flag is off for initiateClaim', async () => {
      await expect(
        controller.initiateClaim('referral-trade-fee-cashback', {
          money_account_address: '0xmoney',
        }),
      ).rejects.toThrow('Rewards Money is disabled');
      expect(mockMessenger.call).not.toHaveBeenCalledWith(
        expect.stringMatching(/^RewardsMoneyDataService:/),
      );
    });

    it('does not call data service when flag is off for registerReferee', async () => {
      await expect(controller.registerReferee({ code: 'ABC' })).rejects.toThrow(
        'Rewards Money is disabled',
      );
      expect(mockMessenger.call).not.toHaveBeenCalledWith(
        expect.stringMatching(/^RewardsMoneyDataService:/),
      );
    });

    it('reports feature disabled via isRewardsMoneyFeatureEnabled', () => {
      expect(controller.isRewardsMoneyFeatureEnabled()).toBe(false);
    });
  });

  describe('caching', () => {
    const withProfileAndData = (dataAction: string, value: unknown) => {
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === dataAction) {
          return Promise.resolve(value);
        }
        return undefined;
      });
    };

    it('caches getReferralMe within TTL', async () => {
      withProfileAndData(
        'RewardsMoneyDataService:getReferralMe',
        mockReferralMe,
      );

      const first = await controller.getReferralMe();
      const second = await controller.getReferralMe();

      expect(first).toEqual(mockReferralMe);
      expect(second).toEqual(mockReferralMe);
      expect(dataServiceCalls(mockMessenger.call)).toHaveLength(1);
      expect(controller.state.referralMe[PROFILE_A]?.payload).toEqual(
        mockReferralMe,
      );
    });

    it('refetches getReferralMe after TTL', async () => {
      withProfileAndData(
        'RewardsMoneyDataService:getReferralMe',
        mockReferralMe,
      );

      await controller.getReferralMe();
      jest.advanceTimersByTime(REFERRAL_ME_CACHE_THRESHOLD_MS + 1);
      await controller.getReferralMe();

      expect(dataServiceCalls(mockMessenger.call)).toHaveLength(2);
    });

    it('forceFresh bypasses TTL', async () => {
      withProfileAndData(
        'RewardsMoneyDataService:getReferralMe',
        mockReferralMe,
      );

      await controller.getReferralMe();
      await controller.getReferralMe({ forceFresh: true });

      expect(dataServiceCalls(mockMessenger.call)).toHaveLength(2);
    });

    it('keeps the later forceFresh result when an older normal fetch resolves last', async () => {
      const requestResolvers: ((value: ReferralMeDto) => void)[] = [];
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getReferralMe') {
          return new Promise<ReferralMeDto>((resolve) => {
            requestResolvers.push(resolve);
          });
        }
        return undefined;
      });
      const none: ReferralMeDto = {
        ...mockReferralMe,
        roles: [],
        ui_variant: 'NONE',
        referral_code_status: null,
      };
      const referee: ReferralMeDto = {
        ...mockReferralMe,
        roles: ['REFEREE'],
        ui_variant: 'REFEREE',
        referral_code_status: null,
      };

      const normal = controller.getReferralMe();
      await Promise.resolve();
      await Promise.resolve();
      const forceFresh = controller.getReferralMe({ forceFresh: true });
      await Promise.resolve();
      await Promise.resolve();
      expect(requestResolvers).toHaveLength(2);

      requestResolvers[1](referee);
      await expect(forceFresh).resolves.toEqual(referee);
      requestResolvers[0](none);
      await expect(normal).resolves.toEqual(none);

      expect(controller.state.referralMe[PROFILE_A]?.payload).toEqual(referee);
    });

    it('shares one in-flight referral me per profile', async () => {
      let resolveReferral: (value: ReferralMeDto) => void = () => undefined;
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getReferralMe') {
          return new Promise<ReferralMeDto>((resolve) => {
            resolveReferral = resolve;
          });
        }
        return undefined;
      });

      const first = controller.getReferralMe();
      const second = controller.getReferralMe();
      await jest.advanceTimersByTimeAsync(0);

      expect(
        dataServiceCalls(mockMessenger.call).filter(
          (call: unknown[]) =>
            call[0] === 'RewardsMoneyDataService:getReferralMe',
        ),
      ).toHaveLength(1);

      resolveReferral(mockReferralMe);
      await jest.advanceTimersByTimeAsync(0);

      await expect(first).resolves.toEqual(mockReferralMe);
      await expect(second).resolves.toEqual(mockReferralMe);
      expect(controller.state.referralMe[PROFILE_A]?.payload).toEqual(
        mockReferralMe,
      );
    });

    it('fetches again after a shared in-flight referral me rejects', async () => {
      let rejectReferral: (error: Error) => void = () => undefined;
      let referralReads = 0;
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getReferralMe') {
          referralReads += 1;
          if (referralReads === 1) {
            return new Promise<ReferralMeDto>((_resolve, reject) => {
              rejectReferral = reject;
            });
          }
          return Promise.resolve(mockReferralMe);
        }
        return undefined;
      });

      const first = controller.getReferralMe();
      const second = controller.getReferralMe();
      await jest.advanceTimersByTimeAsync(0);

      const referralCalls = () =>
        dataServiceCalls(mockMessenger.call).filter(
          (call: unknown[]) =>
            call[0] === 'RewardsMoneyDataService:getReferralMe',
        );
      expect(referralCalls()).toHaveLength(1);

      const rejectionOf = (pending: Promise<unknown>) =>
        pending.then(
          () => {
            throw new Error('expected referral read to reject');
          },
          (error: unknown) => error,
        );
      const firstRejection = rejectionOf(first);
      const secondRejection = rejectionOf(second);
      rejectReferral(new Error('busy'));
      await jest.advanceTimersByTimeAsync(0);
      await expect(firstRejection).resolves.toEqual(
        expect.objectContaining({ message: 'busy' }),
      );
      await expect(secondRejection).resolves.toEqual(
        expect.objectContaining({ message: 'busy' }),
      );

      await expect(controller.getReferralMe()).resolves.toBeDefined();
      expect(referralCalls()).toHaveLength(2);
    });

    it.each([
      [
        'RewardsMoneyDataService:getCardSummary',
        async () => controller.getCardSummary(),
        [],
        { claimable: '30000' },
      ],
      [
        'RewardsMoneyDataService:getCardLedger',
        async () => controller.getCardLedger('cursor-1', 10),
        ['cursor-1', 10],
        { results: [] },
      ],
      [
        'RewardsMoneyDataService:getCardClaimHistory',
        async () => controller.getCardClaimHistory(null, 5),
        [null, 5],
        { results: [], cursor: null },
      ],
      [
        'RewardsMoneyDataService:getCardClaim',
        async () => controller.getCardClaim('claim-1'),
        ['claim-1'],
        { id: 'claim-1' },
      ],
    ])(
      'forwards %s to the data service',
      async (action, read, args, result) => {
        mockMessenger.call.mockImplementation((called, ..._args): any =>
          called === action ? result : undefined,
        );

        await expect(read()).resolves.toEqual(result);
        expect(mockMessenger.call).toHaveBeenCalledWith(action, ...args);
      },
    );

    it('caches earnings summary by origin-type scope', async () => {
      withProfileAndData(
        'RewardsMoneyDataService:getEarningsSummary',
        mockSummary,
      );

      await controller.getEarningsSummary({
        originTypes: ['SWAPS_FEE_CASHBACK', 'PERPS_FEE_CASHBACK'],
      });
      await controller.getEarningsSummary({
        originTypes: ['PERPS_FEE_CASHBACK', 'SWAPS_FEE_CASHBACK'],
      });

      expect(dataServiceCalls(mockMessenger.call)).toHaveLength(1);
      const key = profileCacheKey(
        PROFILE_A,
        originTypeScopeKey(['SWAPS_FEE_CASHBACK', 'PERPS_FEE_CASHBACK']),
      );
      expect(controller.state.earningsSummary[key]?.payload).toEqual(
        mockSummary,
      );
    });

    it('caches a windowed summary apart from the claimable one', async () => {
      const windowed = {
        ...mockSummary,
        lifetime_total: '1000000',
        claimable: undefined,
      };
      mockMessenger.call.mockImplementation((action, ...args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getEarningsSummary') {
          const request = args[1] as { includeClaimable?: boolean } | undefined;
          return Promise.resolve(
            request?.includeClaimable === false ? windowed : mockSummary,
          );
        }
        return undefined;
      });

      await controller.getEarningsSummary();
      await controller.getEarningsSummary({
        from: '2026-09-22',
        to: '2026-09-28',
        includeClaimable: false,
      });

      expect(dataServiceCalls(mockMessenger.call)).toHaveLength(2);
      expect(mockMessenger.call).toHaveBeenCalledWith(
        'RewardsMoneyDataService:getEarningsSummary',
        undefined,
        {
          from: '2026-09-22',
          to: '2026-09-28',
          includeClaimable: false,
        },
      );
      const claimableKey = profileCacheKey(PROFILE_A, summaryScopeKey());
      const windowKey = profileCacheKey(
        PROFILE_A,
        summaryScopeKey(undefined, {
          from: '2026-09-22',
          to: '2026-09-28',
          includeClaimable: false,
        }),
      );
      expect(controller.state.earningsSummary[claimableKey]?.payload).toEqual(
        mockSummary,
      );
      expect(controller.state.earningsSummary[windowKey]?.payload).toEqual(
        windowed,
      );
    });

    it('does not persist ledger cursor pages', async () => {
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getEarningsLedger') {
          return Promise.resolve({
            ...mockLedgerPage,
            cursor: 'next',
            has_more: true,
          });
        }
        return undefined;
      });

      await controller.getEarningsLedger({ cursor: 'page-2' });

      expect(controller.state.earningsLedgerFirstPage).toEqual({});
      expect(mockMessenger.call).toHaveBeenCalledWith(
        'RewardsMoneyDataService:getEarningsLedger',
        undefined,
        'page-2',
        undefined,
        true,
      );
    });

    it('caches ledger first page under the unified-history key', async () => {
      withProfileAndData(
        'RewardsMoneyDataService:getEarningsLedger',
        mockLedgerPage,
      );

      await controller.getEarningsLedger();
      await controller.getEarningsLedger();

      expect(dataServiceCalls(mockMessenger.call)).toHaveLength(1);
      const key = profileCacheKey(PROFILE_A, ledgerScopeKey(undefined, true));
      expect(controller.state.earningsLedgerFirstPage[key]?.payload).toEqual(
        mockLedgerPage,
      );
    });

    it('caches accrual-only ledger separately when includeClaims is false', async () => {
      withProfileAndData('RewardsMoneyDataService:getEarningsLedger', {
        ...mockLedgerPage,
        results: mockLedgerPage.results.filter((row) => row.type === 'earning'),
      });

      await controller.getEarningsLedger({ includeClaims: false });

      expect(mockMessenger.call).toHaveBeenCalledWith(
        'RewardsMoneyDataService:getEarningsLedger',
        undefined,
        null,
        undefined,
        false,
      );
      const key = profileCacheKey(PROFILE_A, ledgerScopeKey(undefined, false));
      expect(
        controller.state.earningsLedgerFirstPage[key]?.payload.results,
      ).toHaveLength(1);
    });

    it('shares one in-flight first-page ledger read per scope', async () => {
      let resolveLedger: (value: typeof mockLedgerPage) => void = () =>
        undefined;
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getEarningsLedger') {
          return new Promise<typeof mockLedgerPage>((resolve) => {
            resolveLedger = resolve;
          });
        }
        return undefined;
      });

      const first = controller.getEarningsLedger({ includeClaims: false });
      const second = controller.getEarningsLedger({ includeClaims: false });
      await jest.advanceTimersByTimeAsync(0);

      expect(dataServiceCalls(mockMessenger.call)).toHaveLength(1);

      resolveLedger(mockLedgerPage);
      await jest.advanceTimersByTimeAsync(0);

      await expect(first).resolves.toEqual(mockLedgerPage);
      await expect(second).resolves.toEqual(mockLedgerPage);
      const key = profileCacheKey(PROFILE_A, ledgerScopeKey(undefined, false));
      expect(controller.state.earningsLedgerFirstPage[key]?.payload).toEqual(
        mockLedgerPage,
      );
    });

    it('refetches the first-page ledger on forceFresh inside the TTL', async () => {
      withProfileAndData(
        'RewardsMoneyDataService:getEarningsLedger',
        mockLedgerPage,
      );

      await controller.getEarningsLedger();
      await controller.getEarningsLedger({ forceFresh: true });

      expect(dataServiceCalls(mockMessenger.call)).toHaveLength(2);
    });

    it('does not persist claim history cursor pages', async () => {
      withProfileAndData(
        'RewardsMoneyDataService:getClaimHistory',
        mockClaimHistory,
      );

      await controller.getClaimHistory({ cursor: 'page-2' });

      expect(controller.state.claimHistoryFirstPage).toEqual({});
    });

    it('keeps the newer claim history page when an older fetch answers last', async () => {
      const pending: ((page: ClaimHistoryPageDto) => void)[] = [];
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getClaimHistory') {
          return new Promise((resolve) => pending.push(resolve));
        }
        return Promise.resolve(undefined);
      });
      const olderPage = { ...mockClaimHistory, results: [mockClaim] };
      const newerPage = {
        ...mockClaimHistory,
        results: [mockClaim, { ...mockClaim, id: 'claim-2' }],
      };

      const older = controller.getClaimHistory({ forceFresh: true });
      const newer = controller.getClaimHistory({ forceFresh: true });
      await jest.advanceTimersByTimeAsync(0);
      pending[1](newerPage);
      await newer;
      pending[0](olderPage);
      await older;

      expect(controller.state.claimHistoryFirstPage[PROFILE_A]?.payload).toBe(
        newerPage,
      );
    });

    it('shares one in-flight claim history read per profile', async () => {
      let resolveHistory: (page: ClaimHistoryPageDto) => void = () => undefined;
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getClaimHistory') {
          return new Promise((resolve) => {
            resolveHistory = resolve;
          });
        }
        return undefined;
      });

      const first = controller.getClaimHistory();
      const second = controller.getClaimHistory();
      await jest.advanceTimersByTimeAsync(0);

      expect(
        dataServiceCalls(mockMessenger.call).filter(
          (call: unknown[]) =>
            call[0] === 'RewardsMoneyDataService:getClaimHistory',
        ),
      ).toHaveLength(1);

      resolveHistory(mockClaimHistory);
      await expect(first).resolves.toEqual(mockClaimHistory);
      await expect(second).resolves.toEqual(mockClaimHistory);
    });

    it('leaves the cache empty when an older claim history read finishes after a newer one has started', async () => {
      const pending: ((page: ClaimHistoryPageDto) => void)[] = [];
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getClaimHistory') {
          return new Promise((resolve) => pending.push(resolve));
        }
        return undefined;
      });
      const olderPage = { ...mockClaimHistory, results: [mockClaim] };
      const newerPage = {
        ...mockClaimHistory,
        results: [mockClaim, { ...mockClaim, id: 'claim-2' }],
      };

      const older = controller.getClaimHistory({ forceFresh: true });
      const newer = controller.getClaimHistory({ forceFresh: true });
      await jest.advanceTimersByTimeAsync(0);
      pending[0](olderPage);
      await older;

      expect(controller.state.claimHistoryFirstPage[PROFILE_A]).toBeUndefined();

      pending[1](newerPage);
      await newer;
      expect(controller.state.claimHistoryFirstPage[PROFILE_A]?.payload).toBe(
        newerPage,
      );
    });

    it('caches claim by id and caps the map', async () => {
      mockMessenger.call.mockImplementation((action, ...args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getClaimById') {
          const claimId = args[0] as string;
          return Promise.resolve({ ...mockClaim, id: claimId });
        }
        return Promise.resolve(undefined);
      });

      for (let i = 0; i < 25; i++) {
        await controller.getClaimById({ claimId: `claim-${i}` });
        jest.advanceTimersByTime(1);
      }

      expect(
        Object.keys(controller.state.claimById).length,
      ).toBeLessThanOrEqual(20);
    });

    it('shares one in-flight earnings summary per profile', async () => {
      let resolveSummary: (value: typeof mockSummary) => void = () => undefined;
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getEarningsSummary') {
          return new Promise((resolve) => {
            resolveSummary = resolve;
          });
        }
        return undefined;
      });

      const first = controller.getEarningsSummary({ forceFresh: true });
      const second = controller.getEarningsSummary({ forceFresh: true });
      await jest.advanceTimersByTimeAsync(0);
      resolveSummary(mockSummary);
      await jest.advanceTimersByTimeAsync(0);

      await expect(first).resolves.toEqual(mockSummary);
      await expect(second).resolves.toEqual(mockSummary);
      expect(
        dataServiceCalls(mockMessenger.call).filter(
          (call: unknown[]) =>
            call[0] === 'RewardsMoneyDataService:getEarningsSummary',
        ),
      ).toHaveLength(1);
    });

    it('refetches earnings summary after money TTL', async () => {
      withProfileAndData(
        'RewardsMoneyDataService:getEarningsSummary',
        mockSummary,
      );

      await controller.getEarningsSummary();
      jest.advanceTimersByTime(EARNINGS_SUMMARY_CACHE_THRESHOLD_MS + 1);
      await controller.getEarningsSummary();

      expect(dataServiceCalls(mockMessenger.call)).toHaveLength(2);
    });

    const taxMe = (cleared: boolean): TaxMeDto => ({
      state: cleared ? 'COMPLETE_OR_VERIFIED' : 'ACTION_REQUIRED',
      next_action: cleared ? 'NONE' : 'ANSWER_ATTESTATION',
      reason: cleared ? null : 'NO_ATTESTATION',
      clears_until: null,
      cleared,
      can_change_answer: false,
    });

    it('caches getTaxMe for five minutes', async () => {
      withProfileAndData('RewardsMoneyDataService:getTaxMe', taxMe(false));

      const first = await controller.getTaxMe();
      const second = await controller.getTaxMe();

      expect(first).toEqual(taxMe(false));
      expect(second).toEqual(taxMe(false));
      expect(dataServiceCalls(mockMessenger.call)).toHaveLength(1);
      expect(controller.state.taxMe[PROFILE_A]?.payload).toEqual(taxMe(false));
    });

    it('refetches getTaxMe after the tax TTL', async () => {
      withProfileAndData('RewardsMoneyDataService:getTaxMe', taxMe(false));

      await controller.getTaxMe();
      jest.advanceTimersByTime(TAX_ME_CACHE_THRESHOLD_MS + 1);
      await controller.getTaxMe();

      expect(dataServiceCalls(mockMessenger.call)).toHaveLength(2);
    });

    it('remembers a form submission per profile and drops it when cleared', async () => {
      const snapshot = {
        state: 'ACTION_REQUIRED' as const,
        next_action: 'OPEN_FORM' as const,
        reason: 'NO_FORM' as const,
      };

      expect(await controller.getTaxFormSubmitted()).toBeNull();

      await controller.noteTaxFormSubmitted(snapshot);

      expect(await controller.getTaxFormSubmitted()).toEqual(snapshot);
      expect(controller.state.taxFormSubmitted[PROFILE_A]).toEqual(snapshot);

      await controller.clearTaxFormSubmitted();

      expect(await controller.getTaxFormSubmitted()).toBeNull();
      expect(controller.state.taxFormSubmitted[PROFILE_A]).toBeUndefined();
    });

    it('keeps a form submission from an older state that omitted the map', async () => {
      const restored = new RewardsMoneyController({
        messenger: mockMessenger,
        state: { referralMe: {} },
      });

      expect(await restored.getTaxFormSubmitted()).toBeNull();
    });

    it('forceFresh bypasses the tax cache', async () => {
      withProfileAndData('RewardsMoneyDataService:getTaxMe', taxMe(false));

      await controller.getTaxMe();
      await controller.getTaxMe({ forceFresh: true });

      expect(dataServiceCalls(mockMessenger.call)).toHaveLength(2);
    });

    it('drops the tax cache after an attestation so the next read fetches', async () => {
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getTaxMe') {
          return Promise.resolve(taxMe(false));
        }
        if (action === 'RewardsMoneyDataService:submitTaxAttestation') {
          return Promise.resolve({ review: 'NOT_NEEDED' });
        }
        return undefined;
      });

      await controller.getTaxMe();
      await controller.submitTaxAttestation(false);
      expect(controller.state.taxMe[PROFILE_A]).toBeUndefined();

      await controller.getTaxMe();

      expect(
        dataServiceCalls(mockMessenger.call).filter(
          (call: unknown[]) => call[0] === 'RewardsMoneyDataService:getTaxMe',
        ),
      ).toHaveLength(2);
    });

    it('does not let a read that started before the attestation refill the cache', async () => {
      let resolveRead: (value: TaxMeDto) => void = () => undefined;
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getTaxMe') {
          return new Promise<TaxMeDto>((resolve) => {
            resolveRead = resolve;
          });
        }
        if (action === 'RewardsMoneyDataService:submitTaxAttestation') {
          return Promise.resolve({ review: 'NOT_NEEDED' });
        }
        return undefined;
      });

      const pending = controller.getTaxMe();
      await Promise.resolve();
      await controller.submitTaxAttestation(false);
      resolveRead(taxMe(false));
      await expect(pending).resolves.toEqual(taxMe(false));

      expect(controller.state.taxMe[PROFILE_A]).toBeUndefined();
    });
  });

  describe('validateReferralCode', () => {
    it('forwards to data service when enabled', async () => {
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:validateReferralCode') {
          return Promise.resolve({ success: true });
        }
        return undefined;
      });

      await expect(controller.validateReferralCode('ABC')).resolves.toEqual({
        success: true,
      });
      expect(mockMessenger.call).toHaveBeenCalledWith(
        'RewardsMoneyDataService:validateReferralCode',
        'ABC',
      );
    });
  });

  describe('initiateClaim', () => {
    it('forwards the route and body when enabled', async () => {
      const authorized = {
        kind: 'authorized' as const,
        body: {
          claim: { id: 'claim-1' },
          voucher: null,
          excluded: [],
          status: 'OPENED' as const,
        },
      };
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:initiateClaim') {
          return authorized;
        }
        return undefined;
      });

      await expect(
        controller.initiateClaim('referral-rev-share', {
          money_account_address: '0xmoney',
        }),
      ).resolves.toBe(authorized);

      expect(mockMessenger.call).toHaveBeenCalledWith(
        'RewardsMoneyDataService:initiateClaim',
        'referral-rev-share',
        { money_account_address: '0xmoney' },
      );
    });

    it('drops the claim history cache after an opened claim', async () => {
      let historyReads = 0;
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getClaimHistory') {
          historyReads += 1;
          return Promise.resolve(mockClaimHistory);
        }
        if (action === 'RewardsMoneyDataService:initiateClaim') {
          return Promise.resolve({
            kind: 'authorized',
            body: {
              claim: { id: 'claim-1' },
              voucher: null,
              excluded: [],
              status: 'OPENED',
            },
          });
        }
        return undefined;
      });

      await controller.getClaimHistory();
      await controller.initiateClaim('referral-rev-share', {
        money_account_address: '0xmoney',
      });

      expect(controller.state.claimHistoryFirstPage[PROFILE_A]).toBeUndefined();
      await controller.getClaimHistory();
      expect(historyReads).toBe(2);
    });

    it('keeps the claim history cache when the open asks for a proof', async () => {
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getClaimHistory') {
          return Promise.resolve(mockClaimHistory);
        }
        if (action === 'RewardsMoneyDataService:initiateClaim') {
          return Promise.resolve({
            kind: 'proof_required',
            body: {
              reason: 'PROOF_REQUIRED',
              claim_intent_id: 'intent-1',
              expires_at: '2026-01-01T00:00:00.000Z',
              challenges: [],
            },
          });
        }
        return undefined;
      });

      await controller.getClaimHistory();
      await controller.initiateClaim('referral-rev-share', {
        money_account_address: '0xmoney',
      });
      await controller.getClaimHistory();

      expect(
        controller.state.claimHistoryFirstPage[PROFILE_A]?.payload,
      ).toEqual(mockClaimHistory);
      expect(
        dataServiceCalls(mockMessenger.call).filter(
          (call: unknown[]) =>
            call[0] === 'RewardsMoneyDataService:getClaimHistory',
        ),
      ).toHaveLength(1);
    });

    it('does not let a pre-open claim history read refill the cache', async () => {
      let resolveFirstRead: (page: ClaimHistoryPageDto) => void = () =>
        undefined;
      let historyReads = 0;
      const afterOpen = {
        ...mockClaimHistory,
        results: [mockClaim, { ...mockClaim, id: 'claim-2' }],
      };
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getClaimHistory') {
          historyReads += 1;
          if (historyReads === 1) {
            return new Promise<ClaimHistoryPageDto>((resolve) => {
              resolveFirstRead = resolve;
            });
          }
          return Promise.resolve(afterOpen);
        }
        if (action === 'RewardsMoneyDataService:initiateClaim') {
          return Promise.resolve({
            kind: 'authorized',
            body: {
              claim: { id: 'claim-2' },
              voucher: null,
              excluded: [],
              status: 'OPENED',
            },
          });
        }
        return undefined;
      });

      const pendingRead = controller.getClaimHistory();
      await Promise.resolve();
      await Promise.resolve();
      await controller.initiateClaim('referral-rev-share', {
        money_account_address: '0xmoney',
      });
      resolveFirstRead(mockClaimHistory);
      await pendingRead;

      expect(controller.state.claimHistoryFirstPage[PROFILE_A]).toBeUndefined();
      await expect(controller.getClaimHistory()).resolves.toEqual(afterOpen);
      expect(historyReads).toBe(2);
    });
  });

  describe('registerReferee', () => {
    it('forwards the code to the data service when enabled', async () => {
      const registerReferee = jest.fn().mockResolvedValue(undefined);
      mockMessenger.call.mockImplementation((action, ...args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:registerReferee') {
          return registerReferee(args[0]);
        }
        return undefined;
      });

      await expect(
        controller.registerReferee({ code: 'KOL1' }),
      ).resolves.toBeUndefined();

      expect(registerReferee).toHaveBeenCalledWith({ code: 'KOL1' });
      expect(mockMessenger.call).toHaveBeenCalledWith(
        'RewardsMoneyDataService:registerReferee',
        { code: 'KOL1' },
      );
    });

    it('does not write any controller cache for a register', async () => {
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        return undefined;
      });

      await controller.registerReferee({ code: 'KOL1' });

      expect(controller.state).toEqual(getRewardsMoneyControllerDefaultState());
    });

    it('drops the cached referral me after a successful registration', async () => {
      const beforeRegistration: ReferralMeDto = {
        ...mockReferralMe,
        roles: [],
        ui_variant: 'NONE',
        referral_code_status: null,
      };
      const afterRegistration: ReferralMeDto = {
        ...mockReferralMe,
        roles: ['REFEREE'],
        ui_variant: 'REFEREE',
        referral_code_status: null,
      };
      let referralReads = 0;
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getReferralMe') {
          referralReads += 1;
          return Promise.resolve(
            referralReads === 1 ? beforeRegistration : afterRegistration,
          );
        }
        if (action === 'RewardsMoneyDataService:registerReferee') {
          return Promise.resolve(undefined);
        }
        return undefined;
      });

      await controller.getReferralMe();
      await controller.registerReferee({ code: 'KOL1' });

      expect(controller.state.referralMe[PROFILE_A]).toBeUndefined();
      await expect(controller.getReferralMe()).resolves.toEqual(
        afterRegistration,
      );
      expect(referralReads).toBe(2);
    });

    it('keeps the cached referral me when registration fails', async () => {
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getReferralMe') {
          return Promise.resolve(mockReferralMe);
        }
        if (action === 'RewardsMoneyDataService:registerReferee') {
          return Promise.reject(new Error('registration failed'));
        }
        return undefined;
      });

      await controller.getReferralMe();
      await expect(
        controller.registerReferee({ code: 'KOL1' }),
      ).rejects.toThrow('registration failed');

      await expect(controller.getReferralMe()).resolves.toEqual(mockReferralMe);
      expect(
        dataServiceCalls(mockMessenger.call).filter(
          (call: unknown[]) =>
            call[0] === 'RewardsMoneyDataService:getReferralMe',
        ),
      ).toHaveLength(1);
    });

    it('does not let a pre-registration read refill the referral me cache', async () => {
      let resolveFirstRead: (value: ReferralMeDto) => void = () => undefined;
      const afterRegistration: ReferralMeDto = {
        ...mockReferralMe,
        roles: ['REFEREE'],
        ui_variant: 'REFEREE',
        referral_code_status: null,
      };
      let referralReads = 0;
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getReferralMe') {
          referralReads += 1;
          if (referralReads === 1) {
            return new Promise<ReferralMeDto>((resolve) => {
              resolveFirstRead = resolve;
            });
          }
          return Promise.resolve(afterRegistration);
        }
        if (action === 'RewardsMoneyDataService:registerReferee') {
          return Promise.resolve(undefined);
        }
        return undefined;
      });

      const pendingRead = controller.getReferralMe();
      await Promise.resolve();
      await Promise.resolve();
      await controller.registerReferee({ code: 'KOL1' });
      resolveFirstRead({
        ...mockReferralMe,
        roles: [],
        ui_variant: 'NONE',
        referral_code_status: null,
      });
      await pendingRead;

      expect(controller.state.referralMe[PROFILE_A]).toBeUndefined();
      await expect(controller.getReferralMe()).resolves.toEqual(
        afterRegistration,
      );
      expect(referralReads).toBe(2);
    });
  });

  describe('env URL', () => {
    it('persists override and invalidates cache when canChange is true', async () => {
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:canChangeRewardsMoneyEnvUrl') {
          return true;
        }
        if (action === 'RewardsMoneyDataService:setRewardsMoneyEnvUrl') {
          return undefined;
        }
        return undefined;
      });

      controller = new RewardsMoneyController({
        messenger: mockMessenger,
        isDisabled,
        state: {
          referralMe: {
            [PROFILE_A]: { payload: mockReferralMe, lastFetched: Date.now() },
          },
        } as Partial<RewardsMoneyControllerState>,
      });

      await controller.setRewardsMoneyEnvUrl('https://custom.example');

      expect(controller.state.rewardsMoneyEnvUrl).toBe(
        'https://custom.example',
      );
      expect(controller.state.referralMe).toEqual({});
      expect(mockMessenger.call).toHaveBeenCalledWith(
        'RewardsMoneyDataService:setRewardsMoneyEnvUrl',
        'https://custom.example',
      );
    });

    it('ignores set when canChange is false', async () => {
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'RewardsMoneyDataService:canChangeRewardsMoneyEnvUrl') {
          return false;
        }
        return undefined;
      });

      await controller.setRewardsMoneyEnvUrl('https://custom.example');

      expect(controller.state.rewardsMoneyEnvUrl).toBeNull();
      expect(mockMessenger.call).not.toHaveBeenCalledWith(
        'RewardsMoneyDataService:setRewardsMoneyEnvUrl',
        expect.anything(),
      );
    });
  });

  describe('getCommissions', () => {
    const mockCommissions: CommissionsPageDto = {
      results: [
        {
          id: 'commission-1',
          earning_origin_type: 'REFERRAL_REV_SHARE',
          day: '2026-09-16',
          token: { key: 'perps:BTC', symbol: 'BTC', source: 'PERPS' },
          musd_amount: '1000000',
          fee_amount_usd: '12.34567890',
          fill_count: 4,
          copied_times: 3,
        },
      ],
      mechanisms: {
        REFERRAL_REV_SHARE: { claim_open: true, reason: null },
        SOCIAL_FOLLOW_TRADE: {
          claim_open: false,
          reason: 'MECHANISM_NOT_CLAIMABLE',
        },
      },
      has_more: true,
      cursor: 'next-commissions',
    };

    beforeEach(() => {
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getCommissions') {
          return Promise.resolve(mockCommissions);
        }
        return undefined;
      });
    });

    it('caches the first page under the profile and scope key', async () => {
      await expect(
        controller.getCommissions({ originType: 'REFERRAL_REV_SHARE' }),
      ).resolves.toEqual(mockCommissions);

      const key = `${PROFILE_A}:${commissionsScopeKey('REFERRAL_REV_SHARE')}`;
      expect(controller.state.commissionsFirstPage[key].payload).toEqual(
        mockCommissions,
      );
    });

    it('serves a repeat read from cache without refetching', async () => {
      await controller.getCommissions();
      await controller.getCommissions();

      expect(
        dataServiceCalls(mockMessenger.call).filter(
          (call: unknown[]) =>
            call[0] === 'RewardsMoneyDataService:getCommissions',
        ),
      ).toHaveLength(1);
    });

    it('shares one request between concurrent reads of the same scope', async () => {
      let resolveRead: (page: CommissionsPageDto) => void = () => undefined;
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getCommissions') {
          return new Promise<CommissionsPageDto>((resolve) => {
            resolveRead = resolve;
          });
        }
        return undefined;
      });

      const reads = Promise.all([
        controller.getCommissions({ originType: 'SOCIAL_FOLLOW_TRADE' }),
        controller.getCommissions({ originType: 'SOCIAL_FOLLOW_TRADE' }),
        controller.getCommissions({ originType: 'SOCIAL_FOLLOW_TRADE' }),
      ]);
      await jest.advanceTimersByTimeAsync(0);
      resolveRead(mockCommissions);

      await expect(reads).resolves.toEqual([
        mockCommissions,
        mockCommissions,
        mockCommissions,
      ]);
      expect(
        dataServiceCalls(mockMessenger.call).filter(
          (call: unknown[]) =>
            call[0] === 'RewardsMoneyDataService:getCommissions',
        ),
      ).toHaveLength(1);
    });

    it('does not share a rejected read with a later call', async () => {
      let calls = 0;
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getCommissions') {
          calls += 1;
          return calls === 1
            ? Promise.reject(new Error('commissions down'))
            : Promise.resolve(mockCommissions);
        }
        return undefined;
      });

      await expect(controller.getCommissions()).rejects.toThrow(
        'commissions down',
      );
      await expect(controller.getCommissions()).resolves.toEqual(
        mockCommissions,
      );
      expect(calls).toBe(2);
    });

    it('fetches again for forceFresh while a normal read is in flight', async () => {
      const resolvers: ((page: CommissionsPageDto) => void)[] = [];
      mockMessenger.call.mockImplementation((action, ..._args): any => {
        if (action === 'AuthenticationController:getSessionProfile') {
          return sessionProfile(PROFILE_A);
        }
        if (action === 'RewardsMoneyDataService:getCommissions') {
          return new Promise<CommissionsPageDto>((resolve) => {
            resolvers.push(resolve);
          });
        }
        return undefined;
      });

      const reads = Promise.all([
        controller.getCommissions(),
        controller.getCommissions({ forceFresh: true }),
      ]);
      await jest.advanceTimersByTimeAsync(0);
      expect(resolvers).toHaveLength(2);
      resolvers.forEach((resolve) => resolve(mockCommissions));

      await expect(reads).resolves.toHaveLength(2);
    });

    it('keeps separate mechanisms in separate buckets', async () => {
      await controller.getCommissions({ originType: 'REFERRAL_REV_SHARE' });
      await controller.getCommissions({ originType: 'SOCIAL_FOLLOW_TRADE' });

      expect(Object.keys(controller.state.commissionsFirstPage)).toHaveLength(
        2,
      );
    });

    it('does not cache cursor pages', async () => {
      await controller.getCommissions({ cursor: 'next-commissions' });

      expect(controller.state.commissionsFirstPage).toEqual({});
      expect(mockMessenger.call).toHaveBeenCalledWith(
        'RewardsMoneyDataService:getCommissions',
        undefined,
        'next-commissions',
        undefined,
        undefined,
      );
    });

    it('throws when disabled instead of returning a closed empty page', async () => {
      isDisabled.mockReturnValue(true);

      await expect(controller.getCommissions()).rejects.toThrow(
        'Rewards Money is disabled',
      );
      expect(
        dataServiceCalls(mockMessenger.call).filter(
          (call: unknown[]) =>
            call[0] === 'RewardsMoneyDataService:getCommissions',
        ),
      ).toHaveLength(0);
    });
  });

  describe('rebate quotes', () => {
    const metabridge = {
      amount: '875000',
      asset: {
        chainId: 1,
        address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        assetId:
          'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' as const,
        symbol: 'USDC',
        name: 'USD Coin',
        decimals: 6,
      },
      quoteBpsFee: 87.5,
      baseBpsFee: 87.5,
    };
    const swapsQuote = {
      requestId: 'request-1',
      srcChainId: 1,
      destChainId: 1,
      feeData: { metabridge },
    };
    const swapsResponse = {
      product: 'swaps' as const,
      eligible: true,
      rebateBips: 2000,
      reason: null,
    };
    const perpsResponse = {
      product: 'perps' as const,
      eligible: false,
      rebateBips: 0,
      reason: 'NO_REBATE' as const,
    };

    beforeEach(() => {
      mockMessenger.call.mockImplementation((action, ...args): any => {
        if (action === 'RewardsMoneyDataService:getRebateQuote') {
          const body = args[0] as { product: string };
          return Promise.resolve(
            body.product === 'swaps' ? swapsResponse : perpsResponse,
          );
        }
        return undefined;
      });
    });

    it('sends only the MetaMask fee leg of the bridge quote', async () => {
      await expect(controller.getSwapsRebateQuote(swapsQuote)).resolves.toEqual(
        swapsResponse,
      );
      expect(mockMessenger.call).toHaveBeenCalledWith(
        'RewardsMoneyDataService:getRebateQuote',
        { product: 'swaps', quote: { feeData: { metabridge } } },
      );
    });

    it('sends a V2 bridge quote fee leg list as it is', async () => {
      const metabridgeV2 = [
        {
          amount: '875000',
          asset: {
            assetId:
              'eip155:1/erc20:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' as const,
            symbol: 'USDC',
            name: 'USD Coin',
            decimals: 6,
          },
          usd: '0.87',
        },
      ];

      await controller.getSwapsRebateQuote({
        feeData: { metabridge: metabridgeV2 },
      });

      expect(mockMessenger.call).toHaveBeenCalledWith(
        'RewardsMoneyDataService:getRebateQuote',
        { product: 'swaps', quote: { feeData: { metabridge: metabridgeV2 } } },
      );
    });

    it('sends a perps rebate quote without a trade unless one is given', async () => {
      const trade = { coin: 'BTC', side: 'BUY' as const, notionalUsd: '100' };

      await expect(controller.getPerpsRebateQuote()).resolves.toEqual(
        perpsResponse,
      );
      await expect(controller.getPerpsRebateQuote(trade)).resolves.toEqual(
        perpsResponse,
      );

      expect(mockMessenger.call).toHaveBeenNthCalledWith(
        1,
        'RewardsMoneyDataService:getRebateQuote',
        { product: 'perps' },
      );
      expect(mockMessenger.call).toHaveBeenNthCalledWith(
        2,
        'RewardsMoneyDataService:getRebateQuote',
        { product: 'perps', trade },
      );
    });

    it('sends a builder-deployed perp and a precise notional', async () => {
      const trade = {
        coin: 'xyz:TSLA',
        side: 'SELL' as const,
        notionalUsd: '123456789012345.123456789012345678',
      };

      await controller.getPerpsRebateQuote(trade);

      expect(mockMessenger.call).toHaveBeenCalledWith(
        'RewardsMoneyDataService:getRebateQuote',
        { product: 'perps', trade },
      );
    });

    it('sends only the trade fields the server accepts', async () => {
      const trade = {
        coin: 'ETH',
        side: 'BUY' as const,
        notionalUsd: '50',
        leverage: 5,
      };

      await controller.getPerpsRebateQuote(trade);

      expect(mockMessenger.call).toHaveBeenCalledWith(
        'RewardsMoneyDataService:getRebateQuote',
        {
          product: 'perps',
          trade: { coin: 'ETH', side: 'BUY', notionalUsd: '50' },
        },
      );
    });

    it.each<[string, PerpsRebateTrade]>([
      ['a spot coin', { coin: '@107', side: 'BUY', notionalUsd: '100' }],
      [
        'an upper-case dex prefix',
        { coin: 'XYZ:TSLA', side: 'BUY', notionalUsd: '100' },
      ],
      ['an empty coin', { coin: '', side: 'BUY', notionalUsd: '100' }],
      [
        'an exponent notional',
        { coin: 'BTC', side: 'BUY', notionalUsd: '1e21' },
      ],
      ['a negative notional', { coin: 'BTC', side: 'BUY', notionalUsd: '-1' }],
      [
        'a notional with 19 decimals',
        { coin: 'BTC', side: 'BUY', notionalUsd: '1.1234567890123456789' },
      ],
      [
        'a notional with 16 integer digits',
        { coin: 'BTC', side: 'BUY', notionalUsd: '1234567890123456' },
      ],
    ])('leaves out a trade with %s', async (_label, trade) => {
      await controller.getPerpsRebateQuote(trade);

      expect(mockMessenger.call).toHaveBeenCalledWith(
        'RewardsMoneyDataService:getRebateQuote',
        { product: 'perps' },
      );
    });

    it('surfaces a quote refusal without wrapping it', async () => {
      const refusal = new RewardsMoneyRebateQuoteError(
        429,
        'RATE_LIMITED',
        'Too many requests',
        12,
      );
      mockMessenger.call.mockRejectedValue(refusal);

      await expect(controller.getSwapsRebateQuote(swapsQuote)).rejects.toBe(
        refusal,
      );
      await expect(controller.getPerpsRebateQuote()).rejects.toBe(refusal);
    });
  });

  describe('getCardEarningsSummary', () => {
    it('returns the card earnings summary from the data service', async () => {
      const cardSummary = {
        lifetime_total: '12500000',
        claimable: '5000000',
        held: '0',
        blocked: '0',
        voided: '0',
        pending: '0',
        claimed: '7500000',
        minimum_musd_base_units: '10000',
        blocking_reason: null,
        pairing_pending: false,
      };
      mockMessenger.call.mockResolvedValue(cardSummary);

      const result = await controller.getCardEarningsSummary();

      expect(result).toEqual(cardSummary);
      expect(mockMessenger.call).toHaveBeenCalledWith(
        'RewardsMoneyDataService:getCardEarningsSummary',
      );
    });
  });
});
