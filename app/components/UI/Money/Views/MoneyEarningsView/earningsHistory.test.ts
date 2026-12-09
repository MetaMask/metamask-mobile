import type { InterestHistoryResponse } from '@metamask/money-account-api-data-service';
import {
  createInterestHistoryBucket,
  createInterestHistoryRange,
  createInterestHistoryResponse,
} from '../../__fixtures__/moneyInterestHistory';
import {
  EARNINGS_RANGES,
  getAuthoritativeRangeTotalUsd,
  getBucketDisplayDateRange,
  getBucketPoints,
  getLatestAvailableBucketIndex,
  getSelectedRange,
  type EarningsRange,
} from './earningsHistory';
import {
  isValidInterestHistoryResponse,
  parseFiniteUsd,
} from './earningsHistoryValidation';

const createResponse = (
  ranges: InterestHistoryResponse['ranges'] = [
    createInterestHistoryRange({
      range: '7d',
      buckets: [
        createInterestHistoryBucket({
          start: '2026-11-09T00:00:00.000Z',
          end: '2026-11-10T00:00:00.000Z',
        }),
      ],
    }),
  ],
): InterestHistoryResponse => createInterestHistoryResponse({ ranges });

describe('earningsHistory', () => {
  it('keeps compact ranges from shortest to longest', () => {
    const expectedRanges = [
      '1W',
      '30D',
      '3M',
      '6M',
      '1Y',
    ] satisfies readonly EarningsRange[];

    expect(EARNINGS_RANGES).toEqual(expectedRanges);
  });

  it('selects the API range without inferring dates or granularity', () => {
    const response = createResponse([
      createInterestHistoryRange({
        range: '30d',
        buckets: [
          createInterestHistoryBucket({
            start: '2026-10-17T00:00:00.000Z',
            end: '2026-10-19T00:00:00.000Z',
          }),
        ],
        total: '2.664489',
      }),
    ]);

    const result = getSelectedRange(response, '30D');

    expect(result?.granularity).toBe('week');
    expect(result?.range_start).toBe('2026-10-17T00:00:00.000Z');
    expect(result?.range_end).toBe('2026-10-19T00:00:00.000Z');
  });

  it('preserves every bucket, including zero and unavailable buckets', () => {
    const range = createInterestHistoryRange({
      range: '7d',
      buckets: [
        createInterestHistoryBucket({
          start: '2026-11-09T00:00:00.000Z',
          end: '2026-11-10T00:00:00.000Z',
          interestEarnedUsd: '0',
        }),
        createInterestHistoryBucket({
          start: '2026-11-10T00:00:00.000Z',
          end: '2026-11-11T00:00:00.000Z',
          interestEarnedUsd: null,
          availability: {
            earnings: 'not_applicable',
            usd_pricing: 'not_applicable',
          },
        }),
        createInterestHistoryBucket({
          start: '2026-11-11T00:00:00.000Z',
          end: '2026-11-12T00:00:00.000Z',
          interestEarnedUsd: '2.5',
        }),
      ],
    });

    const result = getBucketPoints(range);

    expect(result).toHaveLength(3);
    expect(result.map(({ amountUsd }) => amountUsd)).toEqual([0, null, 2.5]);
    expect(result.map(({ start }) => start)).toEqual(
      range.buckets.map(({ start }) => start),
    );
  });

  it('parses only finite, non-empty USD strings', () => {
    expect(parseFiniteUsd('0')).toBe(0);
    expect(parseFiniteUsd('-1.25')).toBe(-1.25);
    expect(parseFiniteUsd('')).toBeUndefined();
    expect(parseFiniteUsd('NaN')).toBeUndefined();
    expect(parseFiniteUsd('Infinity')).toBeUndefined();
    expect(parseFiniteUsd(null)).toBeUndefined();
  });

  it('uses the authoritative range total instead of summing buckets', () => {
    const range = createInterestHistoryRange({
      range: '30d',
      buckets: [
        createInterestHistoryBucket({
          start: '2026-11-09T00:00:00.000Z',
          end: '2026-11-16T00:00:00.000Z',
          interestEarnedUsd: '2',
        }),
      ],
      total: '99',
    });

    expect(getAuthoritativeRangeTotalUsd(range)).toBe(99);
  });

  it('finds the latest available bucket while keeping zero available', () => {
    const range = createInterestHistoryRange({
      range: '7d',
      buckets: [
        createInterestHistoryBucket({
          start: '2026-11-09T00:00:00.000Z',
          end: '2026-11-10T00:00:00.000Z',
          interestEarnedUsd: '0',
        }),
        createInterestHistoryBucket({
          start: '2026-11-10T00:00:00.000Z',
          end: '2026-11-11T00:00:00.000Z',
          interestEarnedUsd: null,
          availability: {
            earnings: 'unavailable',
            usd_pricing: 'unavailable',
          },
        }),
      ],
    });

    expect(getLatestAvailableBucketIndex(getBucketPoints(range))).toBe(0);
  });

  it('converts exclusive bucket ends into display boundaries', () => {
    const point = {
      start: '2026-11-09T00:00:00.000Z',
      periodEndExclusive: '2026-11-16T00:00:00.000Z',
    };

    expect(getBucketDisplayDateRange(point)).toEqual({
      displayStart: '2026-11-09T00:00:00.000Z',
      displayEnd: '2026-11-15T23:59:59.999Z',
    });
  });

  it('accepts a complete full-contract response', () => {
    expect(isValidInterestHistoryResponse(createResponse())).toBe(true);
  });

  it('accepts new unavailable reason codes at every level', () => {
    const response = createResponse();
    const [range] = response.ranges;
    const [bucket] = range.buckets;
    const reasons = ['future_unavailable_reason'];
    range.unavailable_reasons = reasons;
    bucket.unavailable_reasons = reasons;
    bucket.by_vault = [
      {
        vault_key: 'standard',
        vault_address: response.address,
        period_status: bucket.period_status,
        availability: bucket.availability,
        unavailable_reasons: reasons,
        interest_earned_musd_assets: null,
        interest_earned_usd: null,
      },
    ];

    expect(isValidInterestHistoryResponse(response)).toBe(true);
  });

  it.each([
    'invalid updated_through',
    'invalid bucket amount',
    'invalid bucket boundary',
    'out-of-order bucket boundaries',
  ])('rejects malformed response: %s', (caseName) => {
    const response = createResponse();

    if (caseName === 'invalid updated_through') {
      response.updated_through = 'not-a-date';
    }
    if (caseName === 'invalid bucket amount') {
      response.ranges[0].buckets[0].interest_earned_usd = 'Infinity';
    }
    if (caseName === 'invalid bucket boundary') {
      response.ranges[0].buckets[0].end = 'not-a-date';
    }
    if (caseName === 'out-of-order bucket boundaries') {
      response.ranges[0].buckets[0].end = '2026-11-08T00:00:00.000Z';
    }

    expect(isValidInterestHistoryResponse(response)).toBe(false);
  });

  it('rejects a response with an unsupported denomination precision', () => {
    const response = createResponse();

    expect(
      isValidInterestHistoryResponse({
        ...response,
        denomination: { ...response.denomination, decimals: 18 },
      }),
    ).toBe(false);
  });
});
