import type { IndexedPayment } from '../../services/clients/CollectiblesApi.types';

/** A sold tile displays its receipt, never the card's insured appraisal. */
export const saleReceiptUsd = (pack: {
  buyback: Pick<IndexedPayment, 'amountUsd'> | null;
}): number | null => {
  const value = pack.buyback?.amountUsd;
  if (value === null || value === undefined || !/^\d+$/u.test(value))
    return null;
  const amount = Number(value) / 1_000_000;
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
};
