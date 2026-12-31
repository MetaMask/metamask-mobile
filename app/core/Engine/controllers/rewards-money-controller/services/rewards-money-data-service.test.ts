import { getVersion } from 'react-native-device-info';
import { earnRatesFixture } from '../../../../../../tests/component-view/presets/rewardsMoney';
import {
  RewardsMoneyDataService,
  RewardsMoneyAuthorizationError,
  RewardsMoneyRebateQuoteError,
  RewardsMoneyHttpError,
  RewardsMoneyClaimRefusalError,
  RewardsMoneyTaxError,
  taxErrorCode,
  buildEarningsSummaryQuery,
  buildOriginTypeQuery,
  type RewardsMoneyDataServiceMessenger,
} from './rewards-money-data-service';
import {
  canChangeRewardsMoneyEnvUrl,
  getDefaultRewardsMoneyApiBaseUrlForMetaMaskEnv,
} from '../utils/rewards-money-api-url';
import AppConstants from '../../../../AppConstants';
import Logger from '../../../../../util/Logger';

jest.mock('../../../../AppConstants', () => ({
  REWARDS_MONEY_API_URL: {
    DEV: 'https://dev.rewards-money.test',
    UAT: 'https://uat.rewards-money.test',
    PRD: 'https://prd.rewards-money.test',
  },
}));
jest.mock('react-native-device-info', () => ({
  getVersion: jest.fn().mockReturnValue('7.50.1'),
}));
jest.mock('../../../../../util/Logger', () => ({
  __esModule: true,
  default: { log: jest.fn() },
}));
jest.mock('../utils/rewards-money-api-url', () => ({
  ...jest.requireActual('../utils/rewards-money-api-url'),
  canChangeRewardsMoneyEnvUrl: jest.fn(),
  getDefaultRewardsMoneyApiBaseUrlForMetaMaskEnv: jest.fn(),
}));

const mockCanChange = canChangeRewardsMoneyEnvUrl as jest.MockedFunction<
  typeof canChangeRewardsMoneyEnvUrl
>;
const mockGetDefault =
  getDefaultRewardsMoneyApiBaseUrlForMetaMaskEnv as jest.MockedFunction<
    typeof getDefaultRewardsMoneyApiBaseUrlForMetaMaskEnv
  >;
const mockGetVersion = getVersion as jest.MockedFunction<typeof getVersion>;

const okJson = <T>(body: T): Response =>
  ({
    ok: true,
    status: 200,
    json: async () => body,
  }) as Response;

const notOk = (status: number, bodyText: string = ''): Response =>
  ({
    ok: false,
    status,
    text: async () => bodyText,
  }) as Response;

const httpError = (
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response =>
  ({
    ok: false,
    status,
    headers: {
      get: (name: string) => headers[name.toLowerCase()] ?? null,
    },
    text: async () => JSON.stringify(body),
  }) as Response;

/** A `503` whose `Retry-After` is omitted when `retryAfter` is absent. */
const busyReferralMe = (retryAfter?: string): Response =>
  ({
    ok: false,
    status: 503,
    headers: {
      get: (name: string) =>
        name.toLowerCase() === 'retry-after' ? (retryAfter ?? null) : null,
    },
  }) as Response;

describe('RewardsMoneyDataService', () => {
  const originalEnv = process.env;
  let mockMessenger: jest.Mocked<RewardsMoneyDataServiceMessenger>;
  let mockFetch: jest.MockedFunction<typeof fetch>;
  let getBearerToken: jest.MockedFunction<() => Promise<string | undefined>>;
  let service: RewardsMoneyDataService;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.REWARDS_MONEY_API_URL;
    mockGetVersion.mockReturnValue('7.50.1');

    mockGetDefault.mockReturnValue([
      AppConstants.REWARDS_MONEY_API_URL.DEV,
      true,
    ]);
    mockCanChange.mockReturnValue(true);

    mockMessenger = {
      registerActionHandler: jest.fn(),
      call: jest.fn(),
    } as unknown as jest.Mocked<RewardsMoneyDataServiceMessenger>;

    mockFetch = jest.fn();
    getBearerToken = jest.fn().mockResolvedValue('hydra-token');

    service = new RewardsMoneyDataService({
      messenger: mockMessenger,
      fetch: mockFetch,
      getBearerToken,
      appType: 'mobile',
      locale: 'en-US',
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.useRealTimers();
  });

  describe('initialization', () => {
    it('registers all action handlers', () => {
      const expected = [
        'getReferralMe',
        'getReferralFunnel',
        'getReferralCodes',
        'validateReferralCode',
        'registerReferee',
        'getEarningsSummary',
        'getCardEarningsSummary',
        'getEarningsLedger',
        'getCardSummary',
        'getCardLedger',
        'getCardClaimHistory',
        'getCardClaim',
        'getClaimHistory',
        'getCommissions',
        'getClaimById',
        'getRebateQuote',
        'initiateClaim',
        'getTaxMe',
        'submitTaxAttestation',
        'submitTaxUsActivity',
        'mintTaxFormToken',
        'getRewardsMoneyEnvUrl',
        'canChangeRewardsMoneyEnvUrl',
        'setRewardsMoneyEnvUrl',
        'getDefaultRewardsMoneyEnvUrl',
      ];
      for (const method of expected) {
        expect(mockMessenger.registerActionHandler).toHaveBeenCalledWith(
          `RewardsMoneyDataService:${method}`,
          expect.any(Function),
        );
      }
    });
  });

  describe('card cashback reads', () => {
    it('reads the card summary, ledger and claim from the card routes', async () => {
      const summary = {
        lifetime_total: '1000000',
        claimable: '30000',
        held: '0',
        blocked: '0',
        voided: '0',
        pending: '0',
        claimed: '0',
        minimum_musd_base_units: '10000',
        blocking_reason: null,
        pairing_pending: false,
      };
      mockFetch.mockResolvedValue(okJson(summary));

      await expect(service.getCardSummary()).resolves.toEqual(summary);
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/earnings/card/summary'),
        expect.any(Object),
      );

      mockFetch.mockResolvedValue(
        okJson({ results: [], has_more: false, cursor: null }),
      );
      await service.getCardLedger('cursor-1');
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/earnings/card/ledger?'),
        expect.any(Object),
      );
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('cursor=cursor-1'),
        expect.any(Object),
      );

      mockFetch.mockResolvedValue(okJson({ id: 'claim-1' }));
      await service.getCardClaim('claim-1');
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/earnings/card/claim/claim-1'),
        expect.any(Object),
      );
    });

    it('omits the cursor on the first ledger page', async () => {
      mockFetch.mockResolvedValue(
        okJson({ results: [], has_more: false, cursor: null }),
      );

      await service.getCardLedger();

      const [url] = mockFetch.mock.calls[0];
      expect(url).toContain('/earnings/card/ledger?');
      expect(url).not.toContain('cursor=');
    });

    it('omits the cursor on the first claim-history page', async () => {
      mockFetch.mockResolvedValue(
        okJson({ results: [], has_more: false, cursor: null }),
      );

      await service.getCardClaimHistory();

      const [url] = mockFetch.mock.calls[0];
      expect(url).toContain('/earnings/card/claim/me?');
      expect(url).not.toContain('cursor=');
    });

    it('sends the claim-history cursor', async () => {
      mockFetch.mockResolvedValue(
        okJson({ results: [], has_more: false, cursor: null }),
      );

      await service.getCardClaimHistory('cursor-2');

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('cursor=cursor-2'),
        expect.any(Object),
      );
    });

    it.each([
      [
        'card summary',
        async () => service.getCardSummary(),
        'Get card summary failed: 500',
      ],
      [
        'card ledger',
        async () => service.getCardLedger(),
        'Get card ledger failed: 500',
      ],
      [
        'card claim history',
        async () => service.getCardClaimHistory(),
        'Get card claim history failed: 500',
      ],
      [
        'card claim',
        async () => service.getCardClaim('claim/1'),
        'Get card claim failed: 500',
      ],
    ])('throws when the %s read fails', async (_label, read, message) => {
      mockFetch.mockResolvedValue(notOk(500));

      await expect(read()).rejects.toThrow(message);
    });
  });

  describe('authentication', () => {
    it('attaches Authorization Bearer for authenticated reads', async () => {
      mockFetch.mockResolvedValue(
        okJson({
          roles: [],
          ui_variant: 'NONE',
          user_type: 'REGULAR',
          status: 'ACTIVE',
          referral_code: null,
          referral_code_status: null,
          referred_by: null,
          earn_rates: earnRatesFixture(),
        }),
      );

      await service.getReferralMe();

      expect(getBearerToken).toHaveBeenCalled();
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/referral/me'),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer hydra-token',
            'rewards-client-id': 'mobile-7.50.1',
            'Accept-Language': 'en-US',
          }),
        }),
      );
    });

    it('throws RewardsMoneyAuthorizationError when bearer is missing', async () => {
      getBearerToken.mockResolvedValue(undefined);

      await expect(service.getReferralMe()).rejects.toBeInstanceOf(
        RewardsMoneyAuthorizationError,
      );
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it('throws RewardsMoneyAuthorizationError on 401', async () => {
      mockFetch.mockResolvedValue(notOk(401));

      await expect(service.getReferralMe()).rejects.toBeInstanceOf(
        RewardsMoneyAuthorizationError,
      );
    });

    it('does not treat authenticated 403 as an authorization failure', async () => {
      mockFetch.mockResolvedValue(notOk(403));

      await expect(service.getEarningsSummary()).rejects.not.toBeInstanceOf(
        RewardsMoneyAuthorizationError,
      );
      await expect(service.getEarningsSummary()).rejects.toThrow(
        'Get earnings summary failed: 403',
      );
    });

    it('does not attach Authorization for validateReferralCode', async () => {
      mockFetch.mockResolvedValue(okJson({ success: true }));

      await service.validateReferralCode('ABC123');

      expect(getBearerToken).not.toHaveBeenCalled();
      const [, options] = mockFetch.mock.calls[0];
      expect(
        (options?.headers as Record<string, string>).Authorization,
      ).toBeUndefined();
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/referral/validate?code=ABC123'),
        expect.any(Object),
      );
    });

    it('continues when getVersion throws', async () => {
      mockGetVersion.mockImplementation(() => {
        throw new Error('version unavailable');
      });
      mockFetch.mockResolvedValue(okJson({ success: true }));

      await service.validateReferralCode('ABC123');

      expect(Logger.log).toHaveBeenCalledWith(
        'RewardsMoneyDataService: failed to read app version',
        'version unavailable',
      );
      const [, options] = mockFetch.mock.calls[0];
      expect(
        (options?.headers as Record<string, string>)['rewards-client-id'],
      ).toBeUndefined();
    });

    it('maps AbortError to a timeout Error', async () => {
      const abortError = new Error('aborted');
      abortError.name = 'AbortError';
      mockFetch.mockRejectedValue(abortError);

      await expect(service.getReferralMe()).rejects.toThrow(
        'Request timeout after 10000ms',
      );
    });

    it('rethrows non-abort fetch failures', async () => {
      mockFetch.mockRejectedValue(new Error('Network down'));

      await expect(service.getReferralMe()).rejects.toThrow('Network down');
    });

    it('strips trailing slashes from the base URL', async () => {
      service.setRewardsMoneyEnvUrl('https://dev.rewards-money.test///');
      mockFetch.mockResolvedValue(okJson({ success: true }));

      await service.validateReferralCode('XYZ');

      expect(mockFetch).toHaveBeenCalledWith(
        'https://dev.rewards-money.test/referral/validate?code=XYZ',
        expect.any(Object),
      );
    });
  });

  describe('reads', () => {
    it('fetches referral funnel', async () => {
      const body = { enrolled: 3, earning_generating: 1 };
      mockFetch.mockResolvedValue(okJson(body));

      await expect(service.getReferralFunnel()).resolves.toEqual(body);
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/referral/me/funnel'),
        expect.any(Object),
      );
    });

    it('throws when referral funnel fails', async () => {
      mockFetch.mockResolvedValue(notOk(500));
      await expect(service.getReferralFunnel()).rejects.toThrow(
        'Get referral funnel failed: 500',
      );
    });

    it('fetches referral codes', async () => {
      const body = { codes: [{ code: 'ABC' }] };
      mockFetch.mockResolvedValue(okJson(body));

      await expect(service.getReferralCodes()).resolves.toEqual(body);
    });

    it('throws when referral codes fail', async () => {
      mockFetch.mockResolvedValue(notOk(502));
      await expect(service.getReferralCodes()).rejects.toThrow(
        'Get referral codes failed: 502',
      );
    });

    it('throws when validate referral code fails', async () => {
      mockFetch.mockResolvedValue(notOk(400));
      await expect(service.validateReferralCode('BAD')).rejects.toThrow(
        'Validate referral code failed: 400',
      );
    });

    it('retries a short 503 from referral validate once without Authorization', async () => {
      jest.useFakeTimers();
      try {
        mockFetch
          .mockResolvedValueOnce(busyReferralMe('2'))
          .mockResolvedValueOnce(okJson({ success: true }));

        const pending = service.validateReferralCode('ABC123');
        await jest.advanceTimersByTimeAsync(3000);

        await expect(pending).resolves.toEqual({ success: true });
        expect(mockFetch).toHaveBeenCalledTimes(2);
        expect(getBearerToken).not.toHaveBeenCalled();
        for (const [, options] of mockFetch.mock.calls) {
          expect(
            (options?.headers as Record<string, string>).Authorization,
          ).toBeUndefined();
          expect(options).toEqual(
            expect.objectContaining({
              method: 'GET',
            }),
          );
        }
      } finally {
        jest.useRealTimers();
      }
    });

    it('throws when the referral validate retry is still a 503', async () => {
      jest.useFakeTimers();
      try {
        const busy = busyReferralMe('2');
        mockFetch.mockResolvedValueOnce(busy).mockResolvedValueOnce(busy);

        const pending = service
          .validateReferralCode('ABC123')
          .catch((error: unknown) => error);
        await jest.advanceTimersByTimeAsync(3000);

        await expect(pending).resolves.toMatchObject({
          name: 'RewardsMoneyHttpError',
          status: 503,
          message: 'Validate referral code failed: 503',
        });
        expect(mockFetch).toHaveBeenCalledTimes(2);
        expect(getBearerToken).not.toHaveBeenCalled();
      } finally {
        jest.useRealTimers();
      }
    });

    it('copies Retry-After onto a 429 from referral validate', async () => {
      mockFetch.mockResolvedValue(
        httpError(
          429,
          { statusCode: 429, reason: 'RATE_LIMITED' },
          { 'retry-after': '12' },
        ),
      );

      await expect(service.validateReferralCode('MISS')).rejects.toMatchObject({
        name: 'RewardsMoneyHttpError',
        status: 429,
        retryAfterSeconds: 12,
      });
    });

    it('throws when referral me fails with a non-auth status', async () => {
      mockFetch.mockResolvedValue(notOk(500));
      await expect(service.getReferralMe()).rejects.toThrow(
        'Get referral me failed: 500',
      );
    });

    it('retries a busy referral me once and returns the next 200', async () => {
      jest.useFakeTimers();
      try {
        const referralMe = { roles: [], ui_variant: 'NONE' };
        mockFetch
          .mockResolvedValueOnce(busyReferralMe('2'))
          .mockResolvedValueOnce(okJson(referralMe));

        const pending = service.getReferralMe();
        await jest.advanceTimersByTimeAsync(3000);

        await expect(pending).resolves.toEqual(referralMe);
        expect(mockFetch).toHaveBeenCalledTimes(2);
      } finally {
        jest.useRealTimers();
      }
    });

    it('throws when the referral me retry is still a 503', async () => {
      jest.useFakeTimers();
      try {
        const busy = busyReferralMe('2');
        mockFetch.mockResolvedValueOnce(busy).mockResolvedValueOnce(busy);

        const pending = service
          .getReferralMe()
          .catch((error: unknown) => error);
        await jest.advanceTimersByTimeAsync(3000);

        await expect(pending).resolves.toMatchObject({
          name: 'RewardsMoneyHttpError',
          status: 503,
          message: 'Get referral me failed: 503',
        });
        expect(mockFetch).toHaveBeenCalledTimes(2);
      } finally {
        jest.useRealTimers();
      }
    });

    it('does not retry a 503 referral me that has no Retry-After', async () => {
      mockFetch.mockResolvedValueOnce(busyReferralMe());

      await expect(service.getReferralMe()).rejects.toThrow(
        'Get referral me failed: 503',
      );
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('retries a busy earnings summary once and returns the next 200', async () => {
      jest.useFakeTimers();
      try {
        const summary = { lifetime_total: '0' };
        mockFetch
          .mockResolvedValueOnce(busyReferralMe('2'))
          .mockResolvedValueOnce(okJson(summary));

        const pending = service.getEarningsSummary();
        await jest.advanceTimersByTimeAsync(3000);

        await expect(pending).resolves.toEqual(summary);
        expect(mockFetch).toHaveBeenCalledTimes(2);
        expect(mockFetch.mock.calls[1][0]).toEqual(
          expect.stringContaining('/earnings/summary'),
        );
      } finally {
        jest.useRealTimers();
      }
    });

    it('retries a short 429 on the ledger once', async () => {
      jest.useFakeTimers();
      try {
        const limited = httpError(
          429,
          { statusCode: 429, reason: 'RATE_LIMITED' },
          { 'retry-after': '2' },
        );
        mockFetch.mockResolvedValueOnce(limited).mockResolvedValueOnce(
          okJson({
            results: [],
            has_more: false,
            cursor: null,
            window: null,
          }),
        );

        const pending = service.getEarningsLedger();
        await jest.advanceTimersByTimeAsync(3000);

        await expect(pending).resolves.toEqual({
          results: [],
          has_more: false,
          cursor: null,
          window: null,
        });
        expect(mockFetch).toHaveBeenCalledTimes(2);
      } finally {
        jest.useRealTimers();
      }
    });

    it('does not retry a 429 whose Retry-After is over 5 seconds', async () => {
      mockFetch.mockResolvedValueOnce(
        httpError(
          429,
          { statusCode: 429, reason: 'RATE_LIMITED' },
          { 'retry-after': '6' },
        ),
      );

      await expect(service.getEarningsLedger()).rejects.toMatchObject({
        name: 'RewardsMoneyHttpError',
        status: 429,
        retryAfterSeconds: 6,
        alreadyRetried: false,
      });
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('marks the error from the busy retry as already retried', async () => {
      jest.useFakeTimers();
      try {
        const busy = busyReferralMe('2');
        mockFetch.mockResolvedValueOnce(busy).mockResolvedValueOnce(busy);

        const pending = service
          .getEarningsLedger()
          .catch((error: unknown) => error);
        await jest.advanceTimersByTimeAsync(4000);

        await expect(pending).resolves.toMatchObject({
          name: 'RewardsMoneyHttpError',
          status: 503,
          retryAfterSeconds: 2,
          alreadyRetried: true,
        });
        expect(mockFetch).toHaveBeenCalledTimes(2);
      } finally {
        jest.useRealTimers();
      }
    });

    it('waits a 503 Retry-After plus up to that much again before the busy retry', async () => {
      jest.useFakeTimers();
      const randomSpy = jest
        .spyOn(globalThis.crypto, 'getRandomValues')
        .mockImplementation((array) => {
          if (array instanceof Uint32Array) {
            array[0] = 2000;
          }
          return array;
        });
      try {
        mockFetch
          .mockResolvedValueOnce(busyReferralMe('2'))
          .mockResolvedValueOnce(okJson({ success: true }));

        const pending = service.getReferralMe();
        await jest.advanceTimersByTimeAsync(3999);
        expect(mockFetch).toHaveBeenCalledTimes(1);

        await jest.advanceTimersByTimeAsync(1);
        await expect(pending).resolves.toEqual({ success: true });
        expect(mockFetch).toHaveBeenCalledTimes(2);
      } finally {
        randomSpy.mockRestore();
        jest.useRealTimers();
      }
    });

    it('does not retry a 503 whose Retry-After is over 5 seconds', async () => {
      mockFetch.mockResolvedValueOnce(busyReferralMe('6'));

      await expect(service.getClaimById('claim-1')).rejects.toThrow(
        'Get claim by id failed: 503',
      );
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('fetches earnings summary with origin-type query', async () => {
      mockFetch.mockResolvedValue(
        okJson({
          lifetime_total: '0',
          window: null,
          pending: '0',
          claimed: '0',
          voided: '0',
          pairing_pending: false,
          minimum_musd_base_units: '0',
          self_earned: {
            lifetime: '0',
            pending: '0',
            claimed: '0',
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
        }),
      );

      await service.getEarningsSummary([
        'SWAPS_FEE_CASHBACK',
        'PERPS_FEE_CASHBACK',
      ]);

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining(
          'earning_origin_type=SWAPS_FEE_CASHBACK&earning_origin_type=PERPS_FEE_CASHBACK',
        ),
        expect.any(Object),
      );
    });

    it('sends a window only with claimability turned off', async () => {
      mockFetch.mockResolvedValue(
        okJson({
          lifetime_total: '0',
          window: { from: '2026-09-22', to: '2026-09-28' },
          pending: '0',
          claimed: '0',
          forfeited: '0',
          minimum_musd_base_units: '0',
          self_earned: {
            lifetime: '0',
            pending: '0',
            claimed: '0',
            forfeited: '0',
            by_claim_family: {},
          },
          earned_by_others: {
            lifetime: '0',
            pending: '0',
            claimed: '0',
            forfeited: '0',
            by_claim_family: {},
          },
        }),
      );

      await service.getEarningsSummary(undefined, {
        from: '2026-09-22',
        to: '2026-09-28',
        includeClaimable: false,
      });

      const [url] = mockFetch.mock.calls[0];
      expect(url).toContain('from=2026-09-22');
      expect(url).toContain('to=2026-09-28');
      expect(url).toContain('include_claimable=false');
      expect(url).not.toContain('earning_origin_type');
    });

    it('throws when earnings summary fails', async () => {
      mockFetch.mockResolvedValue(notOk(503));
      await expect(service.getEarningsSummary()).rejects.toThrow(
        'Get earnings summary failed: 503',
      );
    });

    it('fetches card earnings summary from /earnings/card/summary', async () => {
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
      mockFetch.mockResolvedValue(okJson(cardSummary));

      const result = await service.getCardEarningsSummary();

      expect(result).toEqual(cardSummary);
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringMatching(/\/earnings\/card\/summary$/),
        expect.any(Object),
      );
    });

    it('throws when card earnings summary fails', async () => {
      mockFetch.mockResolvedValue(notOk(503));
      await expect(service.getCardEarningsSummary()).rejects.toThrow(
        'Get card earnings summary failed: 503',
      );
    });

    it('sends origin types on ledger page 1', async () => {
      mockFetch.mockResolvedValue(
        okJson({
          results: [],
          has_more: false,
          cursor: null,
          window: null,
        }),
      );

      await service.getEarningsLedger(['SWAPS_FEE_CASHBACK']);

      const [url] = mockFetch.mock.calls[0];
      expect(url).toContain('earning_origin_type=SWAPS_FEE_CASHBACK');
      expect(url).toContain('limit=20');
      expect(url).toContain('include_claims=true');
      expect(url).not.toContain('cursor=');
    });

    it('resends origin types alongside the cursor', async () => {
      mockFetch.mockResolvedValue(
        okJson({
          results: [],
          has_more: false,
          cursor: null,
          window: null,
        }),
      );

      await service.getEarningsLedger(['SWAPS_FEE_CASHBACK'], 'cursor-1');

      const [url] = mockFetch.mock.calls[0];
      expect(url).toContain('cursor=cursor-1');
      expect(url).toContain('include_claims=true');
      expect(url).toContain('earning_origin_type=SWAPS_FEE_CASHBACK');
    });

    it('can request accrual-only ledger pages', async () => {
      mockFetch.mockResolvedValue(
        okJson({
          results: [],
          has_more: false,
          cursor: null,
          window: null,
        }),
      );

      await service.getEarningsLedger(undefined, null, 20, false);

      const [url] = mockFetch.mock.calls[0];
      expect(url).toContain('include_claims=false');
    });

    it('throws when earnings ledger fails', async () => {
      mockFetch.mockResolvedValue(notOk(500));
      await expect(service.getEarningsLedger()).rejects.toThrow(
        'Get earnings ledger failed: 500',
      );
    });

    it('fetches claim history with optional cursor', async () => {
      const body = { results: [], has_more: false, cursor: null };
      mockFetch.mockResolvedValue(okJson(body));

      await expect(service.getClaimHistory('next-page')).resolves.toEqual(body);
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/earnings/claim/me?limit=20&cursor=next-page'),
        expect.any(Object),
      );
    });

    it('throws when claim history fails', async () => {
      mockFetch.mockResolvedValue(notOk(404));
      await expect(service.getClaimHistory()).rejects.toThrow(
        'Get claim history failed: 404',
      );
    });

    it('fetches commissions with no filter', async () => {
      const body = {
        results: [],
        mechanisms: {
          REFERRAL_REV_SHARE: { claim_open: true, reason: null },
          SOCIAL_FOLLOW_TRADE: {
            claim_open: false,
            reason: 'MECHANISM_NOT_CLAIMABLE',
          },
        },
        has_more: false,
        cursor: null,
      };
      mockFetch.mockResolvedValue(okJson(body));

      await expect(service.getCommissions()).resolves.toEqual(body);

      const [url] = mockFetch.mock.calls[0];
      expect(url).toContain('/referral/me/commissions?');
      expect(url).toContain('limit=20');
      expect(url).not.toContain('earning_origin_type');
      expect(url).not.toContain('cursor=');
      expect(url).not.toContain('from_day');
    });

    it('sends a single mechanism filter', async () => {
      mockFetch.mockResolvedValue(
        okJson({ results: [], mechanisms: {}, has_more: false, cursor: null }),
      );

      await service.getCommissions('REFERRAL_REV_SHARE');

      const [url] = mockFetch.mock.calls[0];
      expect(url).toContain('earning_origin_type=REFERRAL_REV_SHARE');
    });

    // The commissions cursor stamps the filter and the server 400s when the
    // request omits it.
    it('resends the mechanism filter alongside the cursor', async () => {
      mockFetch.mockResolvedValue(
        okJson({ results: [], mechanisms: {}, has_more: false, cursor: null }),
      );

      await service.getCommissions(
        'SOCIAL_FOLLOW_TRADE',
        'commissions-cursor-1',
      );

      const [url] = mockFetch.mock.calls[0];
      expect(url).toContain('cursor=commissions-cursor-1');
      expect(url).toContain('earning_origin_type=SOCIAL_FOLLOW_TRADE');
    });

    it('sends from_day only when not paging', async () => {
      mockFetch.mockResolvedValue(
        okJson({ results: [], mechanisms: {}, has_more: false, cursor: null }),
      );

      await service.getCommissions(undefined, null, 50, '2026-09-01');

      const [url] = mockFetch.mock.calls[0];
      expect(url).toContain('from_day=2026-09-01');
      expect(url).toContain('limit=50');

      mockFetch.mockClear();
      await service.getCommissions(undefined, 'next', 50, '2026-09-01');

      const [pagedUrl] = mockFetch.mock.calls[0];
      expect(pagedUrl).toContain('cursor=next');
      expect(pagedUrl).not.toContain('from_day');
    });

    it('throws when commissions fails', async () => {
      mockFetch.mockResolvedValue(notOk(400));
      await expect(service.getCommissions()).rejects.toThrow(
        'Get commissions failed: 400',
      );
    });

    it('fetches claim by id', async () => {
      const body = { id: 'claim-1', status: 'PENDING' };
      mockFetch.mockResolvedValue(okJson(body));

      await expect(service.getClaimById('claim-1')).resolves.toEqual(body);
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/earnings/claim/claim-1'),
        expect.any(Object),
      );
    });

    it('throws when claim by id fails', async () => {
      mockFetch.mockResolvedValue(notOk(404));
      await expect(service.getClaimById('missing')).rejects.toThrow(
        'Get claim by id failed: 404',
      );
    });

    describe('busy retry jitter', () => {
      let randomSpy: jest.SpyInstance;

      beforeEach(() => {
        jest.useFakeTimers();
        randomSpy = jest
          .spyOn(globalThis.crypto, 'getRandomValues')
          .mockImplementation((array) => {
            if (array instanceof Uint32Array) {
              array[0] = 2000;
            }
            return array;
          });
      });

      afterEach(() => {
        randomSpy.mockRestore();
        jest.useRealTimers();
      });

      it('keeps a 429 retry within Retry-After plus 1 second', async () => {
        mockFetch
          .mockResolvedValueOnce(
            httpError(
              429,
              { statusCode: 429, reason: 'RATE_LIMITED' },
              { 'retry-after': '2' },
            ),
          )
          .mockResolvedValueOnce(okJson({ success: true }));

        const pending = service.getReferralMe();
        await jest.advanceTimersByTimeAsync(2998);
        expect(mockFetch).toHaveBeenCalledTimes(1);

        await jest.advanceTimersByTimeAsync(1);
        await expect(pending).resolves.toEqual({ success: true });
        expect(mockFetch).toHaveBeenCalledTimes(2);
      });

      it('waits at most 1 second for a 503 with no Retry-After', async () => {
        mockFetch
          .mockResolvedValueOnce(
            httpError(503, { statusCode: 503, reason: 'SERVER_BUSY' }),
          )
          .mockResolvedValueOnce(okJson({}));

        const pending = service.registerReferee({ code: 'ABC123' });
        await jest.advanceTimersByTimeAsync(998);
        expect(mockFetch).toHaveBeenCalledTimes(1);

        await jest.advanceTimersByTimeAsync(1);
        await expect(pending).resolves.toBeUndefined();
        expect(mockFetch).toHaveBeenCalledTimes(2);
      });
    });
  });

  describe('registerReferee', () => {
    it('POSTs the code alone to the referee route', async () => {
      mockFetch.mockResolvedValue(okJson({}));

      await service.registerReferee({ code: 'ABC123' });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/wr/referral/referee'),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ code: 'ABC123' }),
        }),
      );
      const [, options] = mockFetch.mock.calls[0];
      expect(
        (options?.headers as Record<string, string>).Authorization,
      ).toMatch(/^Bearer /u);
      expect(options?.body).not.toContain('profile_id');
    });

    it('copies Retry-After onto a 429 from register', async () => {
      mockFetch.mockResolvedValue(
        httpError(
          429,
          {
            statusCode: 429,
            reason: 'RATE_LIMITED',
            message: 'Too many requests',
          },
          { 'retry-after': '8' },
        ),
      );

      await expect(
        service.registerReferee({ code: 'X' }),
      ).rejects.toMatchObject({
        name: 'RewardsMoneyHttpError',
        status: 429,
        retryAfterSeconds: 8,
      });
    });

    it('throws RewardsMoneyHttpError carrying the status and body on 409', async () => {
      mockFetch.mockResolvedValue(notOk(409, 'Already referred'));

      await expect(
        service.registerReferee({ code: 'X' }),
      ).rejects.toMatchObject({
        name: 'RewardsMoneyHttpError',
        status: 409,
        bodyText: 'Already referred',
      });
    });

    it('throws RewardsMoneyHttpError rather than an auth error on 403', async () => {
      mockFetch.mockResolvedValue(
        notOk(403, 'Cannot use your own referral code'),
      );

      const error = await service
        .registerReferee({ code: 'SELF' })
        .catch((thrown: unknown) => thrown);

      expect(error).toBeInstanceOf(RewardsMoneyHttpError);
      expect(error).not.toBeInstanceOf(RewardsMoneyAuthorizationError);
      expect((error as RewardsMoneyHttpError).status).toBe(403);
      expect((error as RewardsMoneyHttpError).bodyText).toBe(
        'Cannot use your own referral code',
      );
    });

    it('retries a 503 SERVER_BUSY once', async () => {
      jest.useFakeTimers();
      try {
        mockFetch
          .mockResolvedValueOnce(
            httpError(
              503,
              { statusCode: 503, reason: 'SERVER_BUSY' },
              { 'retry-after': '2' },
            ),
          )
          .mockResolvedValueOnce(okJson({}));

        const pending = service.registerReferee({ code: 'ABC123' });
        await jest.advanceTimersByTimeAsync(3000);

        await expect(pending).resolves.toBeUndefined();
        expect(mockFetch).toHaveBeenCalledTimes(2);
      } finally {
        jest.useRealTimers();
      }
    });

    it('does not retry a 503 whose body is not SERVER_BUSY', async () => {
      mockFetch.mockResolvedValueOnce(
        httpError(503, { statusCode: 503, reason: 'JWKS_UNAVAILABLE' }),
      );

      await expect(
        service.registerReferee({ code: 'ABC123' }),
      ).rejects.toMatchObject({
        name: 'RewardsMoneyHttpError',
        status: 503,
      });
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('still throws an authorization error on 401', async () => {
      mockFetch.mockResolvedValue(notOk(401));

      await expect(
        service.registerReferee({ code: 'ABC123' }),
      ).rejects.toBeInstanceOf(RewardsMoneyAuthorizationError);
    });
  });

  describe('env URL', () => {
    it('returns override when canChange is true', () => {
      service.setRewardsMoneyEnvUrl('https://custom.example');
      expect(service.getRewardsMoneyEnvUrl()).toBe('https://custom.example');
      expect(Logger.log).toHaveBeenCalledWith(
        'RewardsMoneyDataService: env switched to https://custom.example',
      );
    });

    it('ignores set when canChange is false', () => {
      mockCanChange.mockReturnValue(false);
      mockGetDefault.mockReturnValue([
        AppConstants.REWARDS_MONEY_API_URL.PRD,
        false,
      ]);

      service.setRewardsMoneyEnvUrl('https://custom.example');
      expect(service.getRewardsMoneyEnvUrl()).toBe(
        AppConstants.REWARDS_MONEY_API_URL.PRD,
      );
    });

    it('exposes canChange and default URL helpers', () => {
      expect(service.canChangeRewardsMoneyEnvUrl()).toBe(true);
      expect(service.getDefaultRewardsMoneyEnvUrl()).toBe(
        AppConstants.REWARDS_MONEY_API_URL.DEV,
      );
    });

    it('returns the default URL when no override is set', () => {
      expect(service.getRewardsMoneyEnvUrl()).toBe(
        AppConstants.REWARDS_MONEY_API_URL.DEV,
      );
    });
  });

  describe('buildOriginTypeQuery', () => {
    it('returns empty string for no types', () => {
      expect(buildOriginTypeQuery()).toBe('');
      expect(buildOriginTypeQuery([])).toBe('');
    });

    it('builds repeatable query params', () => {
      expect(buildOriginTypeQuery(['REFERRAL_REV_SHARE'])).toBe(
        '?earning_origin_type=REFERRAL_REV_SHARE',
      );
    });
  });

  describe('getRebateQuote', () => {
    const quote = {
      feeData: {
        metabridge: {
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
        },
      },
    };
    const response = {
      product: 'swaps' as const,
      eligible: true,
      rebateBips: 2000,
      reason: null,
    };

    const jsonError = (
      status: number,
      body: unknown,
      headers: Record<string, string> = {},
    ): Response =>
      ({
        ok: false,
        status,
        headers: {
          get: (name: string) => headers[name.toLowerCase()] ?? null,
        },
        text: async () => JSON.stringify(body),
      }) as Response;

    it('POSTs the body to the rebate quote route with the bearer token', async () => {
      mockFetch.mockResolvedValue(okJson(response));

      await expect(
        service.getRebateQuote({ product: 'swaps', quote }),
      ).resolves.toEqual(response);

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/earnings/rebate/quote'),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ product: 'swaps', quote }),
          headers: expect.objectContaining({
            Authorization: 'Bearer hydra-token',
          }),
        }),
      );
    });

    it('keeps a validation failure, a rate limit, a shed, and any other failure distinct', async () => {
      mockFetch.mockResolvedValueOnce(
        jsonError(400, {
          statusCode: 400,
          message: ['trade is only accepted for perps and predict'],
          error: 'Bad Request',
        }),
      );
      mockFetch.mockResolvedValueOnce(
        jsonError(
          429,
          {
            statusCode: 429,
            reason: 'RATE_LIMITED',
            message: 'Too many requests',
          },
          { 'retry-after': '12' },
        ),
      );
      const busyQuote = jsonError(
        503,
        {
          statusCode: 503,
          reason: 'SERVER_BUSY',
          message: 'Server busy, retry shortly',
        },
        { 'retry-after': '2' },
      );
      mockFetch.mockResolvedValueOnce(busyQuote);
      mockFetch.mockResolvedValueOnce(busyQuote);
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
        headers: { get: () => null },
        text: async () => 'boom',
      } as unknown as Response);

      await expect(
        service.getRebateQuote({ product: 'swaps', quote }),
      ).rejects.toMatchObject({
        name: 'RewardsMoneyRebateQuoteError',
        status: 400,
        failure: 'INVALID_REQUEST',
        detail: 'trade is only accepted for perps and predict',
      });
      await expect(
        service.getRebateQuote({ product: 'perps' }),
      ).rejects.toMatchObject({
        status: 429,
        failure: 'RATE_LIMITED',
        detail: 'Too many requests',
        retryAfterSeconds: 12,
      });
      jest.useFakeTimers();
      try {
        const busyQuotePending = service
          .getRebateQuote({ product: 'perps' })
          .catch((error: unknown) => error);
        await jest.advanceTimersByTimeAsync(3000);
        await expect(busyQuotePending).resolves.toMatchObject({
          status: 503,
          failure: 'UNAVAILABLE',
          detail: 'Server busy, retry shortly',
          retryAfterSeconds: 2,
        });
      } finally {
        jest.useRealTimers();
      }
      const failed = await service
        .getRebateQuote({ product: 'perps' })
        .catch((thrown: unknown) => thrown);
      expect(failed).toBeInstanceOf(RewardsMoneyRebateQuoteError);
      expect(failed).toMatchObject({
        status: 500,
        failure: 'FAILED',
        detail: undefined,
      });
    });

    it('leaves a 401 as an authorization error', async () => {
      mockFetch.mockResolvedValue(notOk(401));

      await expect(
        service.getRebateQuote({ product: 'perps' }),
      ).rejects.toBeInstanceOf(RewardsMoneyAuthorizationError);
    });

    it('reads a Retry-After given as an HTTP date', async () => {
      jest.useFakeTimers({ now: new Date('2026-10-07T12:00:00Z') });
      mockFetch.mockResolvedValue(
        jsonError(
          429,
          { statusCode: 429, reason: 'RATE_LIMITED' },
          { 'retry-after': 'Wed, 07 Oct 2026 12:00:30 GMT' },
        ),
      );

      try {
        await expect(
          service.getRebateQuote({ product: 'perps' }),
        ).rejects.toMatchObject({
          failure: 'RATE_LIMITED',
          retryAfterSeconds: 30,
        });
      } finally {
        jest.useRealTimers();
      }
    });

    it('ignores a Retry-After that is neither seconds nor a date', async () => {
      mockFetch.mockResolvedValue(
        jsonError(429, { statusCode: 429 }, { 'retry-after': 'soon' }),
      );

      await expect(
        service.getRebateQuote({ product: 'perps' }),
      ).rejects.toMatchObject({
        failure: 'RATE_LIMITED',
        retryAfterSeconds: undefined,
      });
    });

    it('falls back to the body reason when there is no message', async () => {
      mockFetch.mockResolvedValue(
        jsonError(429, { statusCode: 429, reason: 'RATE_LIMITED' }),
      );

      await expect(
        service.getRebateQuote({ product: 'perps' }),
      ).rejects.toMatchObject({
        failure: 'RATE_LIMITED',
        detail: 'RATE_LIMITED',
        message: 'RATE_LIMITED',
      });
    });

    it('keeps the status when the error body is empty', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 503,
        headers: { get: () => null },
        text: async () => '',
      } as unknown as Response);

      await expect(
        service.getRebateQuote({ product: 'perps' }),
      ).rejects.toMatchObject({
        failure: 'UNAVAILABLE',
        detail: undefined,
        message: 'Get rebate quote failed: 503',
      });
    });

    it('keeps the status when the error body cannot be read', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 400,
        headers: { get: () => null },
        text: async () => {
          throw new Error('stream closed');
        },
      } as unknown as Response);

      await expect(
        service.getRebateQuote({ product: 'perps' }),
      ).rejects.toMatchObject({
        failure: 'INVALID_REQUEST',
        detail: undefined,
      });
    });

    it.each([
      ['an array body', []],
      [
        'a missing rebateBips',
        { product: 'perps', eligible: false, reason: null },
      ],
      [
        'a string rebateBips',
        { product: 'perps', eligible: true, rebateBips: '2000', reason: null },
      ],
      [
        'a non-boolean eligible',
        { product: 'perps', eligible: 'yes', rebateBips: 2000, reason: null },
      ],
      [
        'a numeric reason',
        { product: 'perps', eligible: false, rebateBips: 0, reason: 1 },
      ],
    ])('refuses %s in a 200 as a FAILED quote', async (_label, body) => {
      mockFetch.mockResolvedValue(okJson(body));

      await expect(
        service.getRebateQuote({ product: 'perps' }),
      ).rejects.toMatchObject({
        name: 'RewardsMoneyRebateQuoteError',
        status: 200,
        failure: 'FAILED',
      });
    });

    it('refuses a 200 whose body is not JSON as a FAILED quote', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => {
          throw new SyntaxError('Unexpected token');
        },
      } as unknown as Response);

      await expect(
        service.getRebateQuote({ product: 'perps' }),
      ).rejects.toMatchObject({ status: 200, failure: 'FAILED' });
    });
  });

  describe('buildEarningsSummaryQuery', () => {
    it('matches the origin-type query when claimability stays on', () => {
      expect(buildEarningsSummaryQuery()).toBe('');
      expect(buildEarningsSummaryQuery(['REFERRAL_REV_SHARE'])).toBe(
        '?earning_origin_type=REFERRAL_REV_SHARE',
      );
      expect(
        buildEarningsSummaryQuery(undefined, { includeClaimable: true }),
      ).toBe('');
    });

    it('appends the window and include_claimable=false together', () => {
      expect(
        buildEarningsSummaryQuery(['SWAPS_FEE_CASHBACK'], {
          from: '2026-09-22',
          to: '2026-09-28',
          includeClaimable: false,
        }),
      ).toBe(
        '?earning_origin_type=SWAPS_FEE_CASHBACK&from=2026-09-22&to=2026-09-28&include_claimable=false',
      );
    });
  });

  describe('initiateClaim', () => {
    const textResponse = (
      status: number,
      body: unknown,
      headers: Record<string, string> = {},
    ): Response =>
      ({
        ok: status >= 200 && status < 300,
        status,
        headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
        text: async () => JSON.stringify(body),
      }) as Response;

    it('returns an authorized claim and voucher for a 200', async () => {
      const body = {
        claim: { id: 'claim-1' },
        voucher: {
          claim_id: 'claim-1',
          from: '0xfrom',
          to: '0xmoney',
          value: '1000000',
          valid_after: 0,
          valid_before: 60,
          nonce: '0x11',
          signature: '0x22',
        },
        excluded: [],
        status: 'OPENED',
      };
      mockFetch.mockResolvedValue(textResponse(200, body));

      await expect(
        service.initiateClaim('referral-trade-fee-cashback', {
          money_account_address: '0xmoney',
        }),
      ).resolves.toEqual({ kind: 'authorized', body });

      const [url, init] = mockFetch.mock.calls[0];
      expect(url).toContain('/wr/earnings/claim/referral-trade-fee-cashback');
      expect(init).toEqual(
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ money_account_address: '0xmoney' }),
        }),
      );
    });

    it('returns a 428 challenge instead of throwing', async () => {
      const challenge = {
        reason: 'PROOF_REQUIRED',
        claim_intent_id: 'intent-1',
        expires_at: '2026-09-29T00:00:00.000Z',
        challenges: [
          {
            earning_address: 'eip155:1:0xabc',
            amount_musd_base_units: '1000000',
            message: 'sign me',
          },
        ],
      };
      mockFetch.mockResolvedValue(textResponse(428, challenge));

      await expect(
        service.initiateClaim('referral-trade-fee-cashback', {
          money_account_address: '0xmoney',
        }),
      ).resolves.toEqual({ kind: 'proof_required', body: challenge });

      const [url, init] = mockFetch.mock.calls[0];
      expect(url).toContain('/wr/earnings/claim/referral-trade-fee-cashback');
      expect(init).toEqual(
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ money_account_address: '0xmoney' }),
        }),
      );
    });

    it('throws a typed refusal for a 422', async () => {
      mockFetch.mockResolvedValue(
        textResponse(422, { message: 'UNDER_REVIEW' }),
      );

      await expect(
        service.initiateClaim('referral-rev-share', {
          money_account_address: '0xmoney',
        }),
      ).rejects.toBeInstanceOf(RewardsMoneyClaimRefusalError);

      await expect(
        service.initiateClaim('referral-rev-share', {
          money_account_address: '0xmoney',
        }),
      ).rejects.toMatchObject({ reason: 'UNDER_REVIEW', status: 422 });
    });

    it('retries a 503 SERVER_BUSY once', async () => {
      jest.useFakeTimers();
      try {
        const voucher = { claim_id: 'claim-1' };
        mockFetch
          .mockResolvedValueOnce(
            textResponse(
              503,
              { statusCode: 503, reason: 'SERVER_BUSY' },
              { 'retry-after': '2' },
            ),
          )
          .mockResolvedValueOnce(textResponse(200, voucher));

        const pending = service.initiateClaim('referral-trade-fee-cashback', {
          money_account_address: '0xmoney',
        });
        await jest.advanceTimersByTimeAsync(3000);

        await expect(pending).resolves.toEqual({
          kind: 'authorized',
          body: voucher,
        });
        expect(mockFetch).toHaveBeenCalledTimes(2);
      } finally {
        jest.useRealTimers();
      }
    });

    it('does not retry a 503 whose body is not SERVER_BUSY', async () => {
      mockFetch.mockResolvedValue(
        textResponse(503, { statusCode: 503, reason: 'JWKS_UNAVAILABLE' }),
      );

      await expect(
        service.initiateClaim('referral-trade-fee-cashback', {
          money_account_address: '0xmoney',
        }),
      ).rejects.toMatchObject({ status: 503, reason: 'JWKS_UNAVAILABLE' });
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('does not retry a 409', async () => {
      mockFetch.mockResolvedValue(
        textResponse(409, { reason: 'CLAIM_IN_PROGRESS' }),
      );

      await expect(
        service.initiateClaim('referral-trade-fee-cashback', {
          money_account_address: '0xmoney',
        }),
      ).rejects.toMatchObject({ status: 409, reason: 'CLAIM_IN_PROGRESS' });
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('refuses a 428 whose body is not JSON', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 428,
        headers: { get: () => null },
        text: async () => 'not-json',
      } as unknown as Response);

      await expect(
        service.initiateClaim('referral-trade-fee-cashback', {
          money_account_address: '0xmoney',
        }),
      ).rejects.toMatchObject({
        name: 'RewardsMoneyClaimRefusalError',
        status: 428,
        reason: 'UNKNOWN',
      });
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('keeps Retry-After and SIGNATURE_RESERVE on a held-back partial claim', async () => {
      mockFetch.mockResolvedValue(
        textResponse(
          409,
          {
            statusCode: 409,
            message: 'VELOCITY_LIMIT_EXCEEDED',
            error: 'Conflict',
            reason: 'SIGNATURE_RESERVE',
          },
          { 'retry-after': '61' },
        ),
      );

      await expect(
        service.initiateClaim('referral-trade-fee-cashback', {
          money_account_address: '0xmoney',
        }),
      ).rejects.toMatchObject({
        status: 409,
        reason: 'SIGNATURE_RESERVE',
        retryAfterSeconds: 61,
      });
    });

    it('keeps Retry-After on a rate-limited refusal', async () => {
      mockFetch.mockResolvedValue(
        textResponse(
          429,
          { reason: 'RATE_LIMITED', message: 'Too many requests' },
          { 'retry-after': '240' },
        ),
      );

      await expect(
        service.initiateClaim('referral-trade-fee-cashback', {
          money_account_address: '0xmoney',
        }),
      ).rejects.toMatchObject({
        status: 429,
        reason: 'RATE_LIMITED',
        retryAfterSeconds: 240,
      });
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('tax documentation', () => {
    const cleared = {
      state: 'COMPLETE_OR_VERIFIED',
      next_action: 'NONE',
      reason: null,
      clears_until: null,
      cleared: true,
      can_change_answer: false,
    };

    it('reads the refusal code from message, not reason', () => {
      expect(
        taxErrorCode(
          JSON.stringify({ reason: 'SERVER_BUSY', message: 'ANSWER_ON_FILE' }),
        ),
      ).toBe('ANSWER_ON_FILE');
    });

    it('returns GET /tax/me', async () => {
      mockFetch.mockResolvedValue(okJson(cleared));

      await expect(service.getTaxMe()).resolves.toEqual(cleared);
      expect(String(mockFetch.mock.calls[0][0])).toContain('/tax/me');
    });

    it('throws the message code when GET /tax/me refuses', async () => {
      mockFetch.mockResolvedValue(
        httpError(409, { reason: 'IGNORED', message: 'REVIEW_PENDING' }),
      );

      await expect(service.getTaxMe()).rejects.toEqual(
        expect.any(RewardsMoneyTaxError),
      );
      await expect(service.getTaxMe()).rejects.toMatchObject({
        status: 409,
        code: 'REVIEW_PENDING',
      });
    });

    it('retries an answer once when the lock is busy', async () => {
      jest.useFakeTimers();
      try {
        mockFetch
          .mockResolvedValueOnce(
            httpError(
              503,
              { reason: 'IGNORED', message: 'SERVER_BUSY' },
              { 'retry-after': '2' },
            ),
          )
          .mockResolvedValueOnce({
            ok: true,
            status: 200,
            headers: { get: () => null },
            text: async () => JSON.stringify({ review: 'NONE' }),
          } as unknown as Response);

        const pending = service.submitTaxAttestation(false);
        await jest.advanceTimersByTimeAsync(3000);

        await expect(pending).resolves.toEqual({ review: 'NONE' });
        expect(mockFetch).toHaveBeenCalledTimes(2);
        expect(String(mockFetch.mock.calls[0][0])).toContain(
          '/wr/tax/attestation',
        );
        expect(mockFetch.mock.calls[0][1]).toEqual(
          expect.objectContaining({
            method: 'POST',
            body: JSON.stringify({ us_person_or_activity: false }),
          }),
        );
      } finally {
        jest.useRealTimers();
      }
    });

    it('does not retry a provider 503 on an answer', async () => {
      mockFetch.mockResolvedValue(
        httpError(503, { message: 'TAX_PROVIDER_UNAVAILABLE' }),
      );

      await expect(service.submitTaxUsActivity(true)).rejects.toMatchObject({
        status: 503,
        code: 'TAX_PROVIDER_UNAVAILABLE',
      });
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('mints once and keeps Retry-After on a 429', async () => {
      mockFetch.mockResolvedValue(
        httpError(429, { message: 'RATE_LIMITED' }, { 'retry-after': '120' }),
      );

      await expect(service.mintTaxFormToken()).rejects.toMatchObject({
        status: 429,
        code: 'RATE_LIMITED',
        retryAfterSeconds: 120,
      });
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(String(mockFetch.mock.calls[0][0])).toContain(
        '/wr/tax/form-token',
      );
    });

    it('does not retry a provider 503 and drops Retry-After', async () => {
      mockFetch.mockResolvedValue(
        httpError(
          503,
          { message: 'TAX_PROVIDER_UNCONFIGURED' },
          { 'retry-after': '30' },
        ),
      );

      await expect(service.mintTaxFormToken()).rejects.toMatchObject({
        status: 503,
        code: 'TAX_PROVIDER_UNCONFIGURED',
        retryAfterSeconds: undefined,
      });
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });
  });
});
