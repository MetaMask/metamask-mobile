import type {
  PredictBuyOrderPreview,
  PredictOrderPreviewParams,
  PredictSellOrderPreview,
} from '../../types';
import { renderRequest } from '../../auth/signing/profileTemplates';
import { loadVenueProfile } from '../../auth/venueSigningProfiles';
import {
  kalshiOrderSigningInput,
  loadFeeCeilingCentsPerContract,
  loadMinimumOrderContracts,
} from './kalshiOrderSigning';
import { installVenueProfileFixture } from '../../../../../../tests/helpers/predict/venueProfile';
import { TEST_VENUE_PROFILE_V2_RAW } from '../../../../../../tests/fixtures/predict/venueProfiles';

beforeEach(() => {
  installVenueProfileFixture();
});

const FEE_CEILING_CENTS = 2;

type BuyParams = Extract<PredictOrderPreviewParams, { action: 'buy' }>;
type SellParams = Extract<PredictOrderPreviewParams, { action: 'sell' }>;

const buyParams = (overrides: Partial<BuyParams> = {}) =>
  ({
    marketId: 'MKT-1',
    side: 'yes',
    action: 'buy',
    amount: '5',
    idempotencyKey: 'a1b2c3d4-1111-4222-8333-444455556666',
    ...overrides,
  }) as BuyParams;

const buyPreview = (
  overrides: Partial<PredictBuyOrderPreview> = {},
): PredictBuyOrderPreview =>
  ({
    previewId: 'preview-1',
    venueId: 'kalshi',
    marketId: 'MKT-1',
    side: 'yes',
    action: 'buy',
    estimatedContracts: 10,
    averagePrice: '0.45',
    limitPrice: '0.4600',
    fee: '0.10',
    feeBreakdown: [{ source: 'venue', amount: '0.10' }],
    expiresAt: '2026-11-12T12:00:00.000Z',
    requestedAmount: '5.00',
    orderAmount: '4.50',
    totalDebit: '4.60',
    potentialPayout: '10.00',
    potentialProfit: '5.40',
    ...overrides,
  }) as PredictBuyOrderPreview;

const sellParams = (overrides: Partial<SellParams> = {}) =>
  ({
    marketId: 'MKT-1',
    side: 'yes',
    action: 'sell',
    contracts: '7',
    idempotencyKey: 'a1b2c3d4-1111-4222-8333-444455556666',
    ...overrides,
  }) as SellParams;

const sellPreview = (
  overrides: Partial<PredictSellOrderPreview> = {},
): PredictSellOrderPreview =>
  ({
    previewId: 'preview-sell-1',
    venueId: 'kalshi',
    marketId: 'MKT-1',
    side: 'yes',
    action: 'sell',
    requestedContracts: 7,
    estimatedContracts: 3,
    averagePrice: '0.54',
    limitPrice: '0.5300',
    fee: '0.10',
    feeBreakdown: [{ source: 'venue', amount: '0.10' }],
    expiresAt: '2026-11-12T12:00:00.000Z',
    estimatedProceeds: '1.62',
    estimatedNetProceeds: '1.52',
    ...overrides,
  }) as PredictSellOrderPreview;

describe('kalshiOrderSigningInput', () => {
  it('renders a buy from its quoted count and pinned spend without granting approval', () => {
    const params = buyParams();
    const preview = buyPreview();

    const result = kalshiOrderSigningInput(params, preview, FEE_CEILING_CENTS);

    expect(result).toEqual({
      inputs: {
        marketId: 'MKT-1',
        idempotencyKey: params.idempotencyKey,
        action: 'buy',
        outcome: 'yes',
        amountCents: 500,
      },
      values: { count: '10.00', price: '0.4600' },
    });
    expect(result).not.toHaveProperty('confirmed');
  });

  it('signs the contracts the spend covers at the limit plus the fee ceiling, not the average-price estimate', () => {
    const params = buyParams({ amount: '20' as BuyParams['amount'] });
    const preview = buyPreview({
      estimatedContracts: 43,
      averagePrice: '0.4651' as PredictBuyOrderPreview['averagePrice'],
      limitPrice: '0.4700' as PredictBuyOrderPreview['limitPrice'],
      requestedAmount: '20.00' as PredictBuyOrderPreview['requestedAmount'],
    });

    const result = kalshiOrderSigningInput(params, preview, FEE_CEILING_CENTS);

    // 43 x (47 + 2) cents is 21.07 and overspends 20.00. 40 x 49 is 19.60.
    expect(result?.values).toEqual({ count: '40.00', price: '0.4700' });
    expect(result?.inputs).toMatchObject({ amountCents: 2000 });
  });

  it('renders under the registry profile invariant for an ordinary buy', async () => {
    const feeCeiling = await loadFeeCeilingCentsPerContract();
    const profile = await loadVenueProfile();
    const payload = profile?.payloads.create_order;
    if (payload?.kind !== 'http-rfc9421' || !payload.body) {
      throw new Error('create_order is not a bodied http-rfc9421 payload');
    }
    const params = buyParams({ amount: '20' as BuyParams['amount'] });
    const preview = buyPreview({
      estimatedContracts: 43,
      limitPrice: '0.4700' as PredictBuyOrderPreview['limitPrice'],
      requestedAmount: '20.00' as PredictBuyOrderPreview['requestedAmount'],
    });
    const signing = kalshiOrderSigningInput(params, preview, feeCeiling);
    if (!signing) {
      throw new Error('expected a signing input');
    }

    const rendered = renderRequest(
      'create_order',
      {
        class: 'mutation',
        method: payload.method,
        path: payload.path,
        body: payload.body,
        idempotencyKey: payload.idempotencyKey,
        invariants: payload.invariants,
      },
      { ...signing, nowMs: 1_700_000_000_000 },
    );

    expect(feeCeiling).toBe(2);
    expect(rendered.display?.maxCost).toBe('19.60');
  });

  it('downloads the first profile before sizing a buy', async () => {
    const getSigningProfile = jest.fn(async () => ({
      id: 'kalshi-demo-signing',
      version: 1,
    }));
    installVenueProfileFixture({ cached: false, getSigningProfile });

    const feeCeiling = await loadFeeCeilingCentsPerContract();
    const signing = kalshiOrderSigningInput(
      buyParams(),
      buyPreview(),
      feeCeiling,
    );

    expect(signing?.values).toEqual({ count: '10.00', price: '0.4600' });
    expect(getSigningProfile).toHaveBeenCalledTimes(1);
  });

  it('prices a NO buy against the NO limit when sizing', () => {
    const params = buyParams({
      side: 'no',
      amount: '5' as BuyParams['amount'],
    });
    const preview = buyPreview({
      side: 'no',
      estimatedContracts: 11,
      limitPrice: '0.4400' as PredictBuyOrderPreview['limitPrice'],
    });

    const result = kalshiOrderSigningInput(params, preview, FEE_CEILING_CENTS);

    // 500 cents covers 10 contracts at 44 + 2 cents (4.60), not 11 (5.06).
    expect(result?.values).toEqual({ count: '10.00', price: '0.5600' });
  });

  it('never signs more contracts than the quote offered', () => {
    const params = buyParams({ amount: '50' as BuyParams['amount'] });
    const preview = buyPreview({
      requestedAmount: '50.00' as PredictBuyOrderPreview['requestedAmount'],
    });

    const result = kalshiOrderSigningInput(params, preview, FEE_CEILING_CENTS);

    expect(result?.values.count).toBe('10.00');
  });

  describe('on a Market with fractional trading enabled', () => {
    it('signs an affordable quoted count unchanged, even below what the spend covers', () => {
      const params = buyParams({
        amount: '20' as BuyParams['amount'],
        fractionalTradingEnabled: true,
      });
      // The backend's cent-rounded fees step 40.81 down to 40.80.
      const preview = buyPreview({
        estimatedContracts: 40.8,
        limitPrice: '0.4700' as PredictBuyOrderPreview['limitPrice'],
        requestedAmount: '20.00' as PredictBuyOrderPreview['requestedAmount'],
      });

      const result = kalshiOrderSigningInput(
        params,
        preview,
        FEE_CEILING_CENTS,
      );

      // The phone's bound allows 40.81; the commit route requires the
      // signed count to equal the quoted 40.80.
      expect(result?.values).toEqual({ count: '40.80', price: '0.4700' });
    });

    it('caps an over-quote at the local affordable bound, in hundredths', () => {
      // Not normal server output: the commit route refuses this signature,
      // because it no longer equals the quoted 43.
      const params = buyParams({
        amount: '20' as BuyParams['amount'],
        fractionalTradingEnabled: true,
      });
      const preview = buyPreview({
        estimatedContracts: 43,
        limitPrice: '0.4700' as PredictBuyOrderPreview['limitPrice'],
        requestedAmount: '20.00' as PredictBuyOrderPreview['requestedAmount'],
      });

      const result = kalshiOrderSigningInput(
        params,
        preview,
        FEE_CEILING_CENTS,
      );

      // 2000 cents / 49 cents per contract is 40.816..., floored to 40.81.
      expect(result?.values).toEqual({ count: '40.81', price: '0.4700' });
    });

    it('signs a fractional quoted count the spend covers', () => {
      const params = buyParams({
        amount: '50' as BuyParams['amount'],
        fractionalTradingEnabled: true,
      });
      const preview = buyPreview({
        estimatedContracts: 12.5,
        requestedAmount: '50.00' as PredictBuyOrderPreview['requestedAmount'],
      });

      const result = kalshiOrderSigningInput(
        params,
        preview,
        FEE_CEILING_CENTS,
      );

      expect(result?.values.count).toBe('12.50');
    });

    it('signs a quoted count whose float product is inexact without drift', () => {
      // 1.29 * 100 is 129.00000000000003 in IEEE-754.
      const params = buyParams({
        amount: '50' as BuyParams['amount'],
        fractionalTradingEnabled: true,
      });
      const preview = buyPreview({
        estimatedContracts: 1.29,
        requestedAmount: '50.00' as PredictBuyOrderPreview['requestedAmount'],
      });

      const result = kalshiOrderSigningInput(
        params,
        preview,
        FEE_CEILING_CENTS,
      );

      expect(result?.values.count).toBe('1.29');
    });

    it('refuses a buy the spend covers for less than one contract', () => {
      const params = buyParams({
        amount: '0.40' as BuyParams['amount'],
        fractionalTradingEnabled: true,
      });
      const preview = buyPreview({
        requestedAmount: '0.40' as PredictBuyOrderPreview['requestedAmount'],
      });

      const result = kalshiOrderSigningInput(
        params,
        preview,
        FEE_CEILING_CENTS,
      );

      expect(result).toBeUndefined();
    });

    it('renders under the registry profile invariant', async () => {
      const feeCeiling = await loadFeeCeilingCentsPerContract();
      const profile = await loadVenueProfile();
      const payload = profile?.payloads.create_order;
      if (payload?.kind !== 'http-rfc9421' || !payload.body) {
        throw new Error('create_order is not a bodied http-rfc9421 payload');
      }
      const params = buyParams({
        amount: '20' as BuyParams['amount'],
        fractionalTradingEnabled: true,
      });
      const preview = buyPreview({
        estimatedContracts: 40.8,
        limitPrice: '0.4700' as PredictBuyOrderPreview['limitPrice'],
        requestedAmount: '20.00' as PredictBuyOrderPreview['requestedAmount'],
      });
      const signing = kalshiOrderSigningInput(params, preview, feeCeiling);
      if (!signing) {
        throw new Error('expected a signing input');
      }

      const rendered = renderRequest(
        'create_order',
        {
          class: 'mutation',
          method: payload.method,
          path: payload.path,
          body: payload.body,
          idempotencyKey: payload.idempotencyKey,
          invariants: payload.invariants,
        },
        { ...signing, nowMs: 1_700_000_000_000 },
      );

      // 40.80 x 0.49 is 19.992, which the display rounds up to 20.00.
      expect(rendered.display?.contracts).toBe('40.80');
      expect(rendered.display?.maxCost).toBe('20.00');
    });
  });

  it('floors a fractional quote to whole contracts on a whole-only Market', () => {
    const params = buyParams({ amount: '50' as BuyParams['amount'] });
    const preview = buyPreview({
      estimatedContracts: 12.5,
      requestedAmount: '50.00' as PredictBuyOrderPreview['requestedAmount'],
    });

    const result = kalshiOrderSigningInput(params, preview, FEE_CEILING_CENTS);

    expect(result?.values.count).toBe('12.00');
  });

  it('signs a whole quoted count unchanged when fractional trading is disabled', () => {
    const params = buyParams({
      amount: '20' as BuyParams['amount'],
      fractionalTradingEnabled: false,
    });
    const preview = buyPreview({
      estimatedContracts: 40,
      limitPrice: '0.4700' as PredictBuyOrderPreview['limitPrice'],
      requestedAmount: '20.00' as PredictBuyOrderPreview['requestedAmount'],
    });

    const result = kalshiOrderSigningInput(params, preview, FEE_CEILING_CENTS);

    expect(result?.values.count).toBe('40.00');
  });

  it('refuses a buy the fee ceiling is unknown for, or the spend cannot cover one contract', () => {
    const params = buyParams({ amount: '0.40' as BuyParams['amount'] });
    const preview = buyPreview({
      requestedAmount: '0.40' as PredictBuyOrderPreview['requestedAmount'],
    });

    expect(kalshiOrderSigningInput(buyParams(), buyPreview())).toBeUndefined();
    expect(
      kalshiOrderSigningInput(params, preview, FEE_CEILING_CENTS),
    ).toBeUndefined();
  });

  it('signs offered sell contracts, not the partial-fill estimate', () => {
    const params = sellParams();
    const preview = sellPreview();

    const result = kalshiOrderSigningInput(params, preview);

    expect(result).toEqual({
      inputs: {
        marketId: 'MKT-1',
        idempotencyKey: params.idempotencyKey,
        action: 'sell',
        outcome: 'yes',
        contracts: '7',
      },
      values: { count: '7.00', price: '0.5300' },
    });
  });

  it.each([
    ['yes', '0', '0.0000'],
    ['no', '0', '1.0000'],
    ['yes', '1.0000', '1.0000'],
    ['no', '1.0000', '0.0000'],
    ['yes', '0.46', '0.4600'],
    ['no', '0.46', '0.5400'],
    ['no', '0.9999', '0.0001'],
  ] as const)(
    'converts %s outcome price %s to YES price %s',
    (side, limitPrice, price) => {
      const params = buyParams({ side });
      const preview = buyPreview({
        side,
        limitPrice: limitPrice as PredictBuyOrderPreview['limitPrice'],
      });

      const result = kalshiOrderSigningInput(
        params,
        preview,
        FEE_CEILING_CENTS,
      );

      expect(result?.values.price).toBe(price);
    },
  );

  it.each(['NaN', '-0.1', '1.2', '0.12345', '1e-2', '00.50'])(
    'refuses price %s rather than rounding or coercing it',
    (limitPrice) => {
      const params = buyParams();
      const preview = buyPreview({
        limitPrice: limitPrice as PredictBuyOrderPreview['limitPrice'],
      });

      const result = kalshiOrderSigningInput(
        params,
        preview,
        FEE_CEILING_CENTS,
      );

      expect(result).toBeUndefined();
    },
  );

  it.each([0, -1, 0.5, 1.555, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
    'refuses quoted contract count %s',
    (estimatedContracts) => {
      const params = buyParams({ fractionalTradingEnabled: true });
      const preview = buyPreview({ estimatedContracts });

      const result = kalshiOrderSigningInput(
        params,
        preview,
        FEE_CEILING_CENTS,
      );

      expect(result).toBeUndefined();
    },
  );

  it.each(['', '-1', '1.234', '1e2', '9007199254740992'])(
    'refuses pinned spend %s that cannot be represented in whole safe cents',
    (amount) => {
      const params = buyParams({ amount: amount as BuyParams['amount'] });

      const result = kalshiOrderSigningInput(
        params,
        buyPreview(),
        FEE_CEILING_CENTS,
      );

      expect(result).toBeUndefined();
    },
  );

  it('refuses spend drift from the canonical quoted amount', () => {
    const params = buyParams({ amount: '6' as BuyParams['amount'] });

    const result = kalshiOrderSigningInput(
      params,
      buyPreview(),
      FEE_CEILING_CENTS,
    );

    expect(result).toBeUndefined();
  });

  it.each([
    ['6.45', 6.45, '6.45'],
    ['0.45', 0.45, '0.45'],
    ['0.5', 0.5, '0.50'],
    ['7.0', 7, '7.00'],
  ])(
    'signs the offered fractional count %s in hundredths (PRED-1664)',
    (contracts, requestedContracts, count) => {
      const result = kalshiOrderSigningInput(
        sellParams({ contracts: contracts as SellParams['contracts'] }),
        sellPreview({ requestedContracts }),
      );

      expect(result?.inputs.contracts).toBe(contracts);
      expect(result?.values.count).toBe(count);
    },
  );

  it.each(['6', '6.9', '0', '0.001', '07', 'NaN'])(
    'refuses offered contracts %s that differ from the quote or the hundredths shape',
    (contracts) => {
      const params = sellParams({
        contracts: contracts as SellParams['contracts'],
      });

      const result = kalshiOrderSigningInput(params, sellPreview());

      expect(result).toBeUndefined();
    },
  );

  it.each([
    ['market', { marketId: 'OTHER' }],
    ['outcome', { side: 'no' }],
  ] as const)('refuses a quote for another %s', (_label, drift) => {
    const params = buyParams();
    const preview = buyPreview(drift as Partial<PredictBuyOrderPreview>);

    const result = kalshiOrderSigningInput(params, preview, FEE_CEILING_CENTS);

    expect(result).toBeUndefined();
  });

  it('refuses a sell quote for a buy input snapshot', () => {
    const params = buyParams();
    const preview = sellPreview();

    const result = kalshiOrderSigningInput(params, preview, FEE_CEILING_CENTS);

    expect(result).toBeUndefined();
  });
});

describe('loadMinimumOrderContracts', () => {
  it("reads one whole contract from profile v1's count minimum", async () => {
    await expect(loadMinimumOrderContracts()).resolves.toBe('1');
  });

  it('reads 0.01 from a profile whose count minimum is the venue granularity', async () => {
    installVenueProfileFixture({ profileRaw: TEST_VENUE_PROFILE_V2_RAW });

    await expect(loadMinimumOrderContracts()).resolves.toBe('0.01');
  });

  it('answers undefined when no profile can be acquired', async () => {
    installVenueProfileFixture({
      cached: false,
      getSigningProfile: async () => {
        throw new Error('offline');
      },
    });

    await expect(loadMinimumOrderContracts()).resolves.toBeUndefined();
  });
});
