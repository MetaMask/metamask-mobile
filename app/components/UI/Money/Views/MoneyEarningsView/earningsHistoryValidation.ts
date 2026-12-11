import type {
  InterestHistoryBucket,
  InterestHistoryRange,
  InterestHistoryResponse,
  InterestHistoryRangeTotals,
} from '@metamask/money-account-api-data-service';
import { parseIsoTimestamp } from '../../utils/parseIsoTimestamp';

export const parseFiniteUsd = (value: unknown): number | undefined => {
  if (typeof value !== 'string' || value.trim() === '') {
    return undefined;
  }

  const amountUsd = Number(value);
  return Number.isFinite(amountUsd) ? amountUsd : undefined;
};

const isNullableFiniteUsd = (value: unknown): boolean =>
  value === null || parseFiniteUsd(value) !== undefined;

const hasFiniteEarningsAmounts = (value: InterestHistoryRangeTotals): boolean =>
  isNullableFiniteUsd(value.interest_earned_musd_assets) &&
  isNullableFiniteUsd(value.interest_earned_usd);

const hasOrderedTimestamps = (
  periodStart: unknown,
  periodEndExclusive: unknown,
): boolean => {
  const startTimestamp = parseIsoTimestamp(periodStart);
  const endTimestamp = parseIsoTimestamp(periodEndExclusive);
  return (
    startTimestamp !== undefined &&
    endTimestamp !== undefined &&
    endTimestamp > startTimestamp
  );
};

const isValidBucket = (value: InterestHistoryBucket): boolean =>
  hasOrderedTimestamps(value.start, value.end) &&
  hasFiniteEarningsAmounts(value) &&
  isNullableFiniteUsd(value.musd_price_usd) &&
  (value.price_as_of === null ||
    parseIsoTimestamp(value.price_as_of) !== undefined) &&
  value.by_vault.every(hasFiniteEarningsAmounts);

const isValidRange = (value: InterestHistoryRange): boolean =>
  hasOrderedTimestamps(value.range_start, value.range_end) &&
  hasFiniteEarningsAmounts(value.totals) &&
  value.buckets.every(isValidBucket);

/** Checks Earnings view constraints beyond the service's response schema. */
export const isValidInterestHistoryResponse = (
  value: InterestHistoryResponse | undefined,
): value is InterestHistoryResponse =>
  value !== undefined &&
  Number.isSafeInteger(value.chain_id) &&
  parseIsoTimestamp(value.updated_through) !== undefined &&
  parseIsoTimestamp(value.source_watermark.vault_accounting.block_timestamp) !==
    undefined &&
  value.denomination.decimals === 6 &&
  value.ranges.every(isValidRange);
