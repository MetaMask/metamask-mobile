import { TransactionType } from '@metamask/transaction-controller';
import { MonetizedPrimitive } from '../../MetaMetrics.types';
import { getMonetizedPrimitive } from './utils';

describe('getMonetizedPrimitive', () => {
  it.each([
    [TransactionType.predictDeposit, MonetizedPrimitive.Predict],
    [TransactionType.predictKalshiDeposit, MonetizedPrimitive.Predict],
    [TransactionType.predictWithdraw, MonetizedPrimitive.Predict],
    [TransactionType.predictClaim, MonetizedPrimitive.Predict],
    [TransactionType.perpsDeposit, MonetizedPrimitive.Perps],
    [TransactionType.moneyAccountDeposit, MonetizedPrimitive.MoneyAccount],
    [TransactionType.swap, MonetizedPrimitive.Swaps],
    [TransactionType.simpleSend, undefined],
  ])('returns %s primitive for %s', (transactionType, expected) => {
    const result = getMonetizedPrimitive(transactionType);

    expect(result).toBe(expected);
  });
});
