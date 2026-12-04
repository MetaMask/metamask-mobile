import { TransactionType } from '@metamask/transaction-controller';
import type { PredictVenueId } from '../../types';
import {
  findPayDepositVenue,
  isPayDepositTransactionType,
} from './payDepositVenues';

describe('findPayDepositVenue', () => {
  it('answers the Kalshi deposit config', () => {
    expect(findPayDepositVenue('kalshi' as PredictVenueId)).toStrictEqual({
      transactionType: TransactionType.predictKalshiDeposit,
      isTrueExactOutput: true,
    });
  });

  it.each(['polymarket', 'toString', '__proto__', 'constructor'])(
    'answers nothing for %s',
    (venueId) => {
      expect(findPayDepositVenue(venueId as PredictVenueId)).toBeUndefined();
    },
  );
});

describe('isPayDepositTransactionType', () => {
  it.each([
    [TransactionType.predictKalshiDeposit, true],
    [TransactionType.tokenMethodTransfer, false],
    [undefined, false],
  ])('answers %s as %s', (type, expected) => {
    expect(isPayDepositTransactionType(type)).toBe(expected);
  });
});
