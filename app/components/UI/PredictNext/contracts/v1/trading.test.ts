import {
  parsePredictOrderPreview,
  parsePredictOrderReceipt,
  parsePredictUnresolvedOrdersPage,
} from './trading';

const validPreview = {
  previewId: 'b3c2a1d0-1111-4222-8333-444455556666',
  venueId: 'kalshi',
  marketId: 'KXTEST-26-A',
  side: 'yes',
  action: 'buy',
  requestedAmount: '4.00',
  orderAmount: '4.00',
  estimatedContracts: 10,
  averagePrice: '0.4000',
  limitPrice: '0.4100',
  fee: '0.20',
  feeBreakdown: [
    { source: 'venue', amount: '0.10' },
    { source: 'metamask', amount: '0.10' },
  ],
  totalDebit: '4.20',
  potentialPayout: '10.00',
  potentialProfit: '5.80',
  expiresAt: '2026-03-01T12:00:30.000Z',
};

const validSellPreview = {
  previewId: 'b3c2a1d0-1111-4222-8333-444455556666',
  venueId: 'kalshi',
  marketId: 'KXTEST-26-A',
  side: 'yes',
  action: 'sell',
  requestedContracts: 75,
  estimatedContracts: 70,
  averagePrice: '0.4800',
  limitPrice: '0.4000',
  fee: '0.34',
  feeBreakdown: [
    { source: 'venue', amount: '0.17' },
    { source: 'metamask', amount: '0.17' },
  ],
  estimatedProceeds: '33.60',
  estimatedNetProceeds: '33.26',
  expiresAt: '2026-03-01T12:00:30.000Z',
};

describe('parsePredictOrderPreview', () => {
  it('accepts a complete buy Order Preview', () => {
    const preview = parsePredictOrderPreview(validPreview);

    expect(preview).toMatchObject({
      action: 'buy',
      marketId: 'KXTEST-26-A',
      side: 'yes',
      estimatedContracts: 10,
      totalDebit: '4.20',
      potentialProfit: '5.80',
    });
  });

  it('accepts a complete sell Order Preview', () => {
    const preview = parsePredictOrderPreview(validSellPreview);

    expect(preview).toMatchObject({
      action: 'sell',
      marketId: 'KXTEST-26-A',
      side: 'yes',
      requestedContracts: 75,
      estimatedContracts: 70,
      limitPrice: '0.4000',
      estimatedProceeds: '33.60',
      estimatedNetProceeds: '33.26',
    });
  });

  it('defaults an absent action to the buy variant and normalizes it', () => {
    const { action: _action, ...withoutAction } = validPreview;

    const preview = parsePredictOrderPreview(withoutAction);

    expect(preview).toMatchObject({
      action: 'buy',
      marketId: 'KXTEST-26-A',
      estimatedContracts: 10,
      totalDebit: '4.20',
    });
  });

  it('rejects a buy response with an absent action carrying sell-only fields', () => {
    const { action: _action, ...withoutAction } = validPreview;

    expect(() =>
      parsePredictOrderPreview({
        ...withoutAction,
        estimatedProceeds: '33.60',
      }),
    ).toThrow();
  });

  it('parses the deployed buy shape: absent action with limitPrice', () => {
    // The deployed backend includes limitPrice (the worst ask) on buy
    // Previews. It is a shared field — the quote walked it on
    // the buy leg too — so the parsed buy variant carries it: the commit
    // signs its yes-leg form.
    const { action: _action, ...withoutAction } = validPreview;

    const preview = parsePredictOrderPreview({
      ...withoutAction,
      limitPrice: '0.4000',
    });

    expect(preview).toMatchObject({
      action: 'buy',
      ...withoutAction,
      limitPrice: '0.4000',
    });
    expect(preview.limitPrice).toBe('0.4000');
  });

  it('rejects an unknown action', () => {
    expect(() =>
      parsePredictOrderPreview({ ...validPreview, action: 'swap' }),
    ).toThrow();
  });

  it('rejects a sell Preview carrying buy-only fields', () => {
    expect(() =>
      parsePredictOrderPreview({
        ...validSellPreview,
        totalDebit: '4.20',
      }),
    ).toThrow();
    expect(() =>
      parsePredictOrderPreview({
        ...validSellPreview,
        potentialPayout: null,
      }),
    ).toThrow();
  });

  it('rejects a buy Preview carrying sell-only fields', () => {
    expect(() =>
      parsePredictOrderPreview({
        ...validPreview,
        estimatedProceeds: '33.60',
      }),
    ).toThrow();
    expect(() =>
      parsePredictOrderPreview({
        ...validPreview,
        requestedContracts: null,
      }),
    ).toThrow();
  });

  it('rejects a venue mismatch', () => {
    expect(() =>
      parsePredictOrderPreview({ ...validPreview, venueId: 'polymarket' }),
    ).toThrow();
    expect(() =>
      parsePredictOrderPreview({ ...validSellPreview, venueId: 'polymarket' }),
    ).toThrow();
  });

  it('accepts a buy contract count in hundredths', () => {
    const preview = parsePredictOrderPreview({
      ...validPreview,
      estimatedContracts: 12.5,
    });

    expect(preview.estimatedContracts).toBe(12.5);
  });

  it('accepts a buy contract count whose float product is inexact', () => {
    // 0.29 * 100 is 28.999999999999996 in IEEE-754.
    const preview = parsePredictOrderPreview({
      ...validPreview,
      estimatedContracts: 0.29,
    });

    expect(preview.estimatedContracts).toBe(0.29);
  });

  it('rejects a buy contract count with more than two decimals', () => {
    expect(() =>
      parsePredictOrderPreview({ ...validPreview, estimatedContracts: 12.505 }),
    ).toThrow();
  });

  it('rejects a non-positive buy contract count', () => {
    expect(() =>
      parsePredictOrderPreview({ ...validPreview, estimatedContracts: 0 }),
    ).toThrow();
    expect(() =>
      parsePredictOrderPreview({ ...validPreview, estimatedContracts: -1.5 }),
    ).toThrow();
  });

  it('accepts fractional sell counts in hundredths (PRED-1664)', () => {
    expect(
      parsePredictOrderPreview({
        ...validSellPreview,
        requestedContracts: 0.45,
        estimatedContracts: 0.45,
      }),
    ).toMatchObject({ requestedContracts: 0.45, estimatedContracts: 0.45 });
  });

  it('rejects a non-positive sell contract count or one finer than hundredths', () => {
    expect(() =>
      parsePredictOrderPreview({ ...validSellPreview, requestedContracts: 0 }),
    ).toThrow();
    expect(() =>
      parsePredictOrderPreview({
        ...validSellPreview,
        requestedContracts: 7.555,
      }),
    ).toThrow();
    expect(() =>
      parsePredictOrderPreview({
        ...validSellPreview,
        estimatedContracts: 70.005,
      }),
    ).toThrow();
  });

  it('rejects an out-of-range average price', () => {
    expect(() =>
      parsePredictOrderPreview({ ...validPreview, averagePrice: '1.2' }),
    ).toThrow();
    expect(() =>
      parsePredictOrderPreview({ ...validSellPreview, limitPrice: '1.2' }),
    ).toThrow();
  });

  it('accepts a negative potential profit', () => {
    const preview = parsePredictOrderPreview({
      ...validPreview,
      potentialProfit: '-0.10',
    });

    expect(preview).toMatchObject({ potentialProfit: '-0.10' });
  });

  it('rejects an empty fee breakdown', () => {
    expect(() =>
      parsePredictOrderPreview({ ...validPreview, feeBreakdown: [] }),
    ).toThrow();
    expect(() =>
      parsePredictOrderPreview({ ...validSellPreview, feeBreakdown: [] }),
    ).toThrow();
  });

  it('discards unknown fields', () => {
    const preview = parsePredictOrderPreview({
      ...validPreview,
      venueTicker: 'KXTEST-26-A',
    });

    expect(Object.hasOwn(preview, 'venueTicker')).toBe(false);
  });
});

const validReceipt = {
  operationId: 'd8f1c0aa-2222-4333-9444-555566667777',
  previewId: 'b3c2a1d0-1111-4222-8333-444455556666',
  venueId: 'kalshi',
  marketId: 'KXTEST-26-A',
  side: 'yes',
  action: 'buy',
  status: 'filled',
  requestedMaxSpend: '4.00',
  quotedContracts: 10,
  venueOrderId: 'synthetic-venue-order-1',
  filledContracts: '10',
  actualSpend: '4.20',
  averageFillPrice: '0.4200',
  fee: '0.20',
  payoutExposure: '10.00',
};

const validSellReceipt = {
  operationId: 'd8f1c0aa-2222-4333-9444-555566667777',
  previewId: 'b3c2a1d0-1111-4222-8333-444455556666',
  venueId: 'kalshi',
  marketId: 'KXTEST-26-A',
  side: 'yes',
  action: 'sell',
  status: 'filled',
  quotedContracts: 70,
  venueOrderId: 'synthetic-venue-order-1',
  filledContracts: '70.00',
  averageFillPrice: '0.4800',
  fee: '0.34',
  actualProceeds: '33.60',
  netProceeds: '33.26',
};

describe('parsePredictOrderReceipt', () => {
  it('accepts a complete filled buy Order Receipt', () => {
    const receipt = parsePredictOrderReceipt(validReceipt);

    expect(receipt).toMatchObject({
      action: 'buy',
      operationId: 'd8f1c0aa-2222-4333-9444-555566667777',
      previewId: 'b3c2a1d0-1111-4222-8333-444455556666',
      marketId: 'KXTEST-26-A',
      side: 'yes',
      status: 'filled',
      requestedMaxSpend: '4.00',
      quotedContracts: 10,
      venueOrderId: 'synthetic-venue-order-1',
      filledContracts: '10',
      actualSpend: '4.20',
      averageFillPrice: '0.4200',
      fee: '0.20',
      payoutExposure: '10.00',
    });
  });

  it('preserves a charged fee without adding an absent debit to a buy receipt', () => {
    const receipt = parsePredictOrderReceipt({
      ...validReceipt,
      chargedFee: '0.07',
    });

    expect(receipt).toMatchObject({ action: 'buy', chargedFee: '0.07' });
    expect(receipt).not.toHaveProperty('actualDebit');
  });

  it('defaults an absent action to the buy variant and normalizes it', () => {
    const { action: _action, ...withoutAction } = validReceipt;

    const receipt = parsePredictOrderReceipt(withoutAction);

    expect(receipt).toMatchObject({
      action: 'buy',
      status: 'filled',
      requestedMaxSpend: '4.00',
      payoutExposure: '10.00',
    });
  });

  it('rejects a receipt with an absent action carrying sell-only fields', () => {
    const { action: _action, ...withoutAction } = validReceipt;

    expect(() =>
      parsePredictOrderReceipt({ ...withoutAction, netProceeds: '33.26' }),
    ).toThrow();
  });

  it('accepts a complete filled sell Order Receipt', () => {
    const receipt = parsePredictOrderReceipt(validSellReceipt);

    expect(receipt).toMatchObject({
      action: 'sell',
      previewId: 'b3c2a1d0-1111-4222-8333-444455556666',
      status: 'filled',
      quotedContracts: 70,
      filledContracts: '70.00',
      averageFillPrice: '0.4800',
      fee: '0.34',
      actualProceeds: '33.60',
      netProceeds: '33.26',
    });
  });

  it.each([
    'pending',
    'submitted',
    'filled',
    'partially_filled',
    'not_filled',
    'rejected',
    'reconciliation_required',
  ])('accepts the %s status', (status) => {
    const receipt = parsePredictOrderReceipt({ ...validReceipt, status });

    expect(receipt.status).toBe(status);
    const sellReceipt = parsePredictOrderReceipt({
      ...validSellReceipt,
      status,
    });

    expect(sellReceipt.status).toBe(status);
  });

  it('accepts an in-progress receipt with null fill and spend fields', () => {
    const receipt = parsePredictOrderReceipt({
      ...validReceipt,
      status: 'submitted',
      venueOrderId: null,
      filledContracts: null,
      actualSpend: null,
      averageFillPrice: null,
      fee: null,
      payoutExposure: null,
    });

    expect(receipt).toMatchObject({
      venueOrderId: null,
      filledContracts: null,
      actualSpend: null,
      averageFillPrice: null,
      fee: null,
      payoutExposure: null,
    });
  });

  it('accepts an in-progress sell receipt with null fill and proceeds fields', () => {
    const receipt = parsePredictOrderReceipt({
      ...validSellReceipt,
      status: 'submitted',
      venueOrderId: null,
      filledContracts: null,
      averageFillPrice: null,
      fee: null,
      actualProceeds: null,
      netProceeds: null,
    });

    expect(receipt).toMatchObject({
      venueOrderId: null,
      filledContracts: null,
      actualProceeds: null,
      netProceeds: null,
    });
  });

  it('rejects a missing status', () => {
    const { status: _status, ...withoutStatus } = validReceipt;

    expect(() => parsePredictOrderReceipt(withoutStatus)).toThrow();
  });

  it('rejects a missing fill field that the backend must send explicitly', () => {
    const { filledContracts: _filledContracts, ...withoutFills } = validReceipt;

    expect(() => parsePredictOrderReceipt(withoutFills)).toThrow();
    const { filledContracts: _sellFilledContracts, ...withoutSellFills } =
      validSellReceipt;

    expect(() => parsePredictOrderReceipt(withoutSellFills)).toThrow();
  });

  it('rejects a sell Receipt carrying buy-only fields', () => {
    expect(() =>
      parsePredictOrderReceipt({
        ...validSellReceipt,
        requestedMaxSpend: '4.00',
      }),
    ).toThrow();
    expect(() =>
      parsePredictOrderReceipt({ ...validSellReceipt, payoutExposure: null }),
    ).toThrow();
  });

  it('rejects a buy Receipt carrying sell-only fields', () => {
    expect(() =>
      parsePredictOrderReceipt({ ...validReceipt, netProceeds: '33.26' }),
    ).toThrow();
    expect(() =>
      parsePredictOrderReceipt({ ...validReceipt, actualProceeds: null }),
    ).toThrow();
  });

  const rejectedReceipt = {
    ...validReceipt,
    status: 'rejected',
    venueOrderId: null,
    averageFillPrice: null,
    fee: null,
    filledContracts: null,
    actualSpend: null,
    payoutExposure: null,
  };

  const rejectedSellReceipt = {
    ...validSellReceipt,
    status: 'rejected',
    venueOrderId: null,
    averageFillPrice: null,
    fee: null,
    filledContracts: null,
    actualProceeds: null,
    netProceeds: null,
  };

  it.each([
    ['buy', rejectedReceipt],
    ['sell', rejectedSellReceipt],
  ] as const)(
    'accepts a rejected %s receipt that names the venue reason',
    (_action, fixture) => {
      const receipt = parsePredictOrderReceipt({
        ...fixture,
        rejectionCode: 'insufficient_balance',
      });

      expect(receipt).toMatchObject({
        status: 'rejected',
        rejectionCode: 'insufficient_balance',
      });
    },
  );

  it('accepts a rejection code on a receipt that is not rejected', () => {
    const receipt = parsePredictOrderReceipt({
      ...rejectedReceipt,
      status: 'needs_manual_review',
      rejectionCode: 'insufficient_balance',
    });

    expect(receipt).toMatchObject({
      status: 'needs_manual_review',
      rejectionCode: 'insufficient_balance',
    });
  });

  it('rejects a rejection code the venue does not define', () => {
    expect(() =>
      parsePredictOrderReceipt({
        ...rejectedReceipt,
        rejectionCode: 'unexpected_refusal',
      }),
    ).toThrow();
  });

  it('rejects an unknown status', () => {
    expect(() =>
      parsePredictOrderReceipt({ ...validReceipt, status: 'cancelled' }),
    ).toThrow();
  });

  it('rejects a venue mismatch', () => {
    expect(() =>
      parsePredictOrderReceipt({ ...validReceipt, venueId: 'polymarket' }),
    ).toThrow();
    expect(() =>
      parsePredictOrderReceipt({ ...validSellReceipt, venueId: 'polymarket' }),
    ).toThrow();
  });

  it('accepts a quoted contract count in hundredths', () => {
    const receipt = parsePredictOrderReceipt({
      ...validReceipt,
      quotedContracts: 12.5,
    });

    expect(receipt.quotedContracts).toBe(12.5);
  });

  it('accepts a quoted contract count whose float product is inexact', () => {
    // 0.29 * 100 is 28.999999999999996 in IEEE-754.
    const receipt = parsePredictOrderReceipt({
      ...validReceipt,
      quotedContracts: 0.29,
    });

    expect(receipt.quotedContracts).toBe(0.29);
  });

  it('rejects a quoted contract count with more than two decimals', () => {
    expect(() =>
      parsePredictOrderReceipt({ ...validReceipt, quotedContracts: 2.555 }),
    ).toThrow();
  });

  it('rejects a non-positive or non-finite quoted contract count', () => {
    expect(() =>
      parsePredictOrderReceipt({ ...validReceipt, quotedContracts: 0 }),
    ).toThrow();
    expect(() =>
      parsePredictOrderReceipt({ ...validSellReceipt, quotedContracts: 0 }),
    ).toThrow();
    expect(() =>
      parsePredictOrderReceipt({ ...validReceipt, quotedContracts: Infinity }),
    ).toThrow();
  });

  it('parses a sell fill count projected as a fixed-point decimal string', () => {
    // Backend evidence: order-commit projects filledContracts as
    // toFixed(2) strings for both actions.
    const receipt = parsePredictOrderReceipt({
      ...validSellReceipt,
      filledContracts: '7.00',
    });

    expect(receipt).toMatchObject({ action: 'sell', filledContracts: '7.00' });
  });

  it('rejects a sell fill count sent as a number', () => {
    expect(() =>
      parsePredictOrderReceipt({ ...validSellReceipt, filledContracts: 70 }),
    ).toThrow();
    expect(() =>
      parsePredictOrderReceipt({ ...validSellReceipt, filledContracts: 7.5 }),
    ).toThrow();
  });

  it('rejects a negative sell fill count string', () => {
    expect(() =>
      parsePredictOrderReceipt({ ...validSellReceipt, filledContracts: '-1' }),
    ).toThrow();
  });

  it('accepts a reported zero sell fill count', () => {
    const receipt = parsePredictOrderReceipt({
      ...validSellReceipt,
      status: 'not_filled',
      venueOrderId: null,
      filledContracts: '0.00',
      averageFillPrice: null,
      fee: null,
      actualProceeds: '0.00',
      netProceeds: '0.00',
    });

    expect(receipt).toMatchObject({ filledContracts: '0.00' });
  });

  it('rejects malformed amounts', () => {
    expect(() =>
      parsePredictOrderReceipt({
        ...validReceipt,
        requestedMaxSpend: '-4.00',
      }),
    ).toThrow();
    expect(() =>
      parsePredictOrderReceipt({ ...validReceipt, filledContracts: 'ten' }),
    ).toThrow();
    expect(() =>
      parsePredictOrderReceipt({ ...validReceipt, actualSpend: '4.2.0' }),
    ).toThrow();
    expect(() =>
      parsePredictOrderReceipt({ ...validSellReceipt, netProceeds: '4.2.0' }),
    ).toThrow();
  });

  it('rejects an out-of-range average fill price', () => {
    expect(() =>
      parsePredictOrderReceipt({ ...validReceipt, averageFillPrice: '1.2' }),
    ).toThrow();
    expect(() =>
      parsePredictOrderReceipt({
        ...validSellReceipt,
        averageFillPrice: '1.2',
      }),
    ).toThrow();
  });

  it('rejects an empty or non-string venue order identifier', () => {
    expect(() =>
      parsePredictOrderReceipt({ ...validReceipt, venueOrderId: '' }),
    ).toThrow();
    expect(() =>
      parsePredictOrderReceipt({ ...validReceipt, venueOrderId: 42 }),
    ).toThrow();
  });

  it('discards unknown fields', () => {
    const receipt = parsePredictOrderReceipt({
      ...validReceipt,
      venueTicker: 'KXTEST-26-A',
    });

    expect(Object.hasOwn(receipt, 'venueTicker')).toBe(false);
  });
});

describe('parsePredictUnresolvedOrdersPage', () => {
  const entry = {
    previewId: validReceipt.previewId,
    receipt: { ...validReceipt, status: 'reconciliation_required' },
    createdAt: '2026-03-01T12:00:00.000Z',
    submittedAt: '2026-03-01T12:00:01.000Z',
  };

  it('parses paginated recovery references and masks credential/body additions', () => {
    const page = parsePredictUnresolvedOrdersPage({
      operations: [{ ...entry, token: 'discard', body: 'discard' }],
      nextCursor: 'opaque-next',
      authorization: 'discard',
    });
    expect(page).toEqual({ operations: [entry], nextCursor: 'opaque-next' });
    expect(JSON.stringify(page)).not.toContain('discard');
  });

  it('includes manual review without implying another scan or submission', () => {
    expect(
      parsePredictUnresolvedOrdersPage({
        operations: [
          {
            ...entry,
            submittedAt: null,
            receipt: { ...entry.receipt, status: 'needs_manual_review' },
          },
        ],
      }).operations[0].receipt.status,
    ).toBe('needs_manual_review');
  });

  it('accepts an empty intermediate discovery page with continuation', () => {
    expect(
      parsePredictUnresolvedOrdersPage({ operations: [], nextCursor: 'next' }),
    ).toEqual({ operations: [], nextCursor: 'next' });
  });

  it.each([
    { operations: [{ ...entry, previewId: 'other-preview' }] },
    { operations: [{ ...entry, createdAt: 'not-a-date' }] },
    { operations: [{ ...entry, submittedAt: undefined }] },
    {
      operations: [
        { ...entry, receipt: { ...entry.receipt, status: 'filled' } },
      ],
    },
    { operations: [entry, entry] },
    { operations: [entry], nextCursor: '' },
    { operations: [entry], nextCursor: 'x'.repeat(4097) },
    {
      operations: Array.from({ length: 101 }, (_, index) => ({
        ...entry,
        previewId: `preview-${index}`,
        receipt: { ...entry.receipt, previewId: `preview-${index}` },
      })),
    },
  ])('fails closed on malformed or terminal discovery data', (value) => {
    expect(() => parsePredictUnresolvedOrdersPage(value)).toThrow();
  });
});
