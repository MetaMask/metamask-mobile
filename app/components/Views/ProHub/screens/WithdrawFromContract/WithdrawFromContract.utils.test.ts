import {
  formatEligibilityAmount,
  formatRefundAmount,
  formatRefundReference,
  formatWithdrawalDate,
  getSubscribedOnDate,
} from './WithdrawFromContract.utils';

describe('formatRefundReference', () => {
  it('returns a short ID in full', () => {
    expect(formatRefundReference('abcd1234efgh')).toBe('abcd1234efgh');
  });

  it('masks the middle of a long ID', () => {
    expect(formatRefundReference('3f1c2d4e-5a6b-4c7d-8e9f-0123456789ab')).toBe(
      '3f1c***89ab',
    );
  });

  it('masks an ID that is one character over the limit', () => {
    expect(formatRefundReference('abcd12345efgh')).toBe('abcd***efgh');
  });
});

describe('refund amount formatting', () => {
  it('formats a stored refund', () => {
    expect(
      formatRefundAmount({
        unitAmount: 4999,
        unitDecimals: 2,
        currency: 'usd',
      }),
    ).toBe('$49.99');
  });

  it('formats an eligibility preview', () => {
    expect(
      formatEligibilityAmount({
        unitAmount: 500,
        unitDecimals: 2,
        currency: 'usd',
      }),
    ).toBe('$5.00');
  });

  it('returns undefined when the amount is not known', () => {
    expect(
      formatEligibilityAmount({
        unitAmount: null,
        unitDecimals: 2,
        currency: null,
      }),
    ).toBeUndefined();
  });
});

describe('getSubscribedOnDate', () => {
  it('prefers createdAt', () => {
    expect(
      getSubscribedOnDate({
        createdAt: '2027-11-12T00:00:00.000Z',
        currentPeriodStart: '2027-11-20T00:00:00.000Z',
      }),
    ).toBe('2027-11-12T00:00:00.000Z');
  });

  it('falls back to the period start', () => {
    expect(
      getSubscribedOnDate({ currentPeriodStart: '2027-11-20T00:00:00.000Z' }),
    ).toBe('2027-11-20T00:00:00.000Z');
  });

  it('returns undefined without a subscription', () => {
    expect(getSubscribedOnDate(undefined)).toBeUndefined();
  });
});

describe('formatWithdrawalDate', () => {
  it('formats a date', () => {
    expect(formatWithdrawalDate('2027-12-02T12:00:00.000Z')).toBe(
      'Dec 2, 2027',
    );
  });

  it('adds the time when asked', () => {
    expect(formatWithdrawalDate(new Date(2027, 11, 2, 15, 6), true)).toMatch(
      /Dec 2, 2027.*3:06\s?PM/u,
    );
  });

  it('returns undefined for a missing or invalid value', () => {
    expect(formatWithdrawalDate(undefined)).toBeUndefined();
    expect(formatWithdrawalDate('not a date')).toBeUndefined();
  });
});
