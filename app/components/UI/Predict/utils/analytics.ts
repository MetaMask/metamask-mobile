import { errorCodes } from '@metamask/rpc-errors';
import {
  PredictEventValues,
  type PredictFailureCategoryValue,
  type PredictFailureStageValue,
} from '../constants/eventNames';
import { PREDICT_ERROR_CODES } from '../constants/errors';
import type {
  PredictMarket,
  PredictOutcome,
  PredictOutcomeToken,
} from '../types';
import type { PredictEntryPoint } from '../types/navigation';
import { getPredictOutcomeVersion } from './marketVersion';
import { getDisplayBuyPrice } from './prices';

const MAX_FAILURE_REASON_LENGTH = 255;
const REDACTED_VALUE = '[redacted]';

export interface PredictBuyFailureDetails {
  failureCategory: PredictFailureCategoryValue;
  failureReason: string;
  failureStage: PredictFailureStageValue;
  isUserRejected: boolean;
  isRetryable: boolean;
}

export function parseAnalyticsProperties(
  market: PredictMarket | undefined,
  outcomeToken: PredictOutcomeToken | undefined,
  entryPoint: PredictEntryPoint | undefined,
  predictFeedTab?: string,
  predictScreen?: string,
  outcome?: Pick<PredictOutcome, 'version'>,
) {
  const outcomeVersion = getPredictOutcomeVersion(outcome);

  return {
    marketId: market?.id,
    marketTitle: market?.title,
    marketCategory: market?.category,
    marketTags: market?.tags,
    entryPoint: entryPoint || PredictEventValues.ENTRY_POINT.PREDICT_FEED,
    ...(predictFeedTab ? { predictFeedTab } : {}),
    ...(predictScreen ? { predictScreen } : {}),
    transactionType: PredictEventValues.TRANSACTION_TYPE.MM_PREDICT_BUY,
    liquidity: market?.liquidity,
    volume: market?.volume,
    sharePrice: getDisplayBuyPrice(outcomeToken),
    marketType:
      market?.outcomes?.length === 1
        ? PredictEventValues.MARKET_TYPE.BINARY
        : PredictEventValues.MARKET_TYPE.MULTI_OUTCOME,
    outcome: outcomeToken?.title?.toLowerCase(),
    ...(outcomeVersion ? { outcomeVersion } : {}),
    marketSlug: market?.slug,
    gameId: market?.game?.id,
    gameStartTime: market?.game?.startTime,
    gameLeague: market?.game?.league,
    gameStatus: market?.game?.status,
    gamePeriod: market?.game?.period,
    gameClock: market?.game?.elapsed,
  };
}

/**
 * Returns the message of a claim error that is an `Error` or a string, or an
 * empty string otherwise. Both the `failure_reason` classifier and the
 * `error_message` property read from this, so they always see the same input.
 */
export function getClaimErrorMessage(error?: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return typeof error === 'string' ? error : '';
}

/**
 * Classifies a claim error into a stable `failure_reason` value for the
 * `mm_predict_claim` analytics event. Resolution-lag is the dominant failure
 * mode (PRED-963), so it is checked first.
 *
 * `gas_fee_token_unavailable` covers the transaction controller's
 * "Gas fee token not found and insufficient native balance" error and is
 * checked before `insufficient_gas`. Claims send zero value, so any
 * "insufficient funds" error is a gas shortage; other "insufficient" errors
 * (e.g. allowance) map to `unknown`.
 */
export function mapClaimFailureReason(error?: unknown): string {
  const { CLAIM_FAILURE_REASON } = PredictEventValues;

  const normalized = getClaimErrorMessage(error).toLowerCase();

  if (
    normalized.includes(PREDICT_ERROR_CODES.MARKET_UNAVAILABLE.toLowerCase())
  ) {
    return CLAIM_FAILURE_REASON.MARKET_UNAVAILABLE;
  }

  if (
    normalized.includes(
      PREDICT_ERROR_CODES.MARKET_PENDING_RESOLUTION.toLowerCase(),
    ) ||
    normalized.includes('pending resolution') ||
    normalized.includes('no claimable positions') ||
    normalized.includes('no positions were won') ||
    normalized.includes('no positions won')
  ) {
    return CLAIM_FAILURE_REASON.PENDING_RESOLUTION;
  }

  if (
    normalized.includes('user denied') ||
    normalized.includes('user rejected') ||
    normalized.includes('user cancelled') ||
    normalized.includes('user canceled')
  ) {
    return CLAIM_FAILURE_REASON.USER_REJECTED;
  }

  if (normalized.includes('gas fee token not found')) {
    return CLAIM_FAILURE_REASON.GAS_FEE_TOKEN_UNAVAILABLE;
  }

  if (
    normalized.includes('insufficient funds') ||
    normalized.includes('insufficientfunds') ||
    normalized.includes('insufficient gas') ||
    normalized.includes('out of gas') ||
    normalized.includes('gas required') ||
    normalized.includes('intrinsic gas')
  ) {
    return CLAIM_FAILURE_REASON.INSUFFICIENT_GAS;
  }

  if (
    normalized.includes('network') ||
    normalized.includes('timeout') ||
    normalized.includes('timed out') ||
    normalized.includes('connection') ||
    normalized.includes('fetch')
  ) {
    return CLAIM_FAILURE_REASON.NETWORK_ERROR;
  }

  return CLAIM_FAILURE_REASON.UNKNOWN;
}

function getPredictErrorMessage(error?: unknown): string {
  if (error instanceof Error) {
    return getPredictErrorMessage(error.message);
  }

  if (typeof error === 'string') {
    const trimmed = error.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        const parsedMessage = (
          parsed as { message?: unknown; error?: unknown } | null
        )?.message;
        const parsedError = (
          parsed as { message?: unknown; error?: unknown } | null
        )?.error;

        if (typeof parsedMessage === 'string') {
          return parsedMessage;
        }
        if (typeof parsedError === 'string') {
          return parsedError;
        }
        return PREDICT_ERROR_CODES.UNKNOWN_ERROR;
      } catch {
        return PREDICT_ERROR_CODES.UNKNOWN_ERROR;
      }
    }

    return trimmed;
  }

  const message = (error as { message?: unknown } | null | undefined)?.message;
  return typeof message === 'string'
    ? getPredictErrorMessage(message)
    : PREDICT_ERROR_CODES.UNKNOWN_ERROR;
}

const AMOUNT_PATTERN =
  '(?:0x[0-9a-f]+|\\d+(?:,\\d{3})*(?:\\.\\d+)?(?:e[+-]?\\d+)?n?)\\b(?:\\s*(?:eth|wei|gwei|usdc(?:\\.e)?|usdt|pol|matic|usd)\\b)?';
const HAVE_WANT_AMOUNT_REGEX = new RegExp(
  `\\b(have\\s+)${AMOUNT_PATTERN}(\\s+want\\s+)${AMOUNT_PATTERN}`,
  'gi',
);
const LABELED_AMOUNT_REGEX = new RegExp(
  `\\b(balance|required|available|allowance|needed|cost|overshot)(\\s*[:=]\\s*|\\s+)${AMOUNT_PATTERN}`,
  'gi',
);

/**
 * Produces a bounded failure reason that is safe to send as a regular
 * analytics property: strips HTML and redacts URLs, long hex values
 * (addresses, hashes, calldata), credentials, and wallet amounts such as
 * `have X want Y` or `balance: X`. `cost` and `overshot` are redacted too,
 * because Geth reports `balance X, tx cost Y, overshot Z` and the balance
 * equals `Y - Z`.
 */
export function sanitizePredictFailureReason(error?: unknown): string {
  return getPredictErrorMessage(error)
    .replace(/<[^>]*>/g, ' ')
    .replace(/https?:\/\/\S+/gi, REDACTED_VALUE)
    .replace(/0x[a-f0-9]{40,}\b/gi, REDACTED_VALUE)
    .replace(HAVE_WANT_AMOUNT_REGEX, `$1${REDACTED_VALUE}$2${REDACTED_VALUE}`)
    .replace(LABELED_AMOUNT_REGEX, `$1$2${REDACTED_VALUE}`)
    .replace(/\bBearer\s+\S+/gi, `Bearer ${REDACTED_VALUE}`)
    .replace(
      /\b(api[_-]?key|token|authorization|password)\s*[:=]\s*[^\s,;]+/gi,
      `$1=${REDACTED_VALUE}`,
    )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_FAILURE_REASON_LENGTH);
}

export function classifyPredictBuyFailure(
  error: unknown,
  failureStage: PredictFailureStageValue,
): PredictBuyFailureDetails {
  const { FAILURE_CATEGORY } = PredictEventValues;
  const errorCode = (error as { code?: unknown } | null | undefined)?.code;
  const failureReason = sanitizePredictFailureReason(error);
  const normalized = failureReason.toLowerCase();

  let failureCategory: PredictFailureCategoryValue = FAILURE_CATEGORY.OTHER;

  if (
    errorCode === errorCodes.provider.userRejectedRequest ||
    normalized.includes('user denied') ||
    normalized.includes('user rejected') ||
    normalized.includes('user cancelled') ||
    normalized.includes('user canceled')
  ) {
    failureCategory = FAILURE_CATEGORY.USER_REJECTED;
  } else if (
    normalized.includes('gas limit') ||
    normalized.includes('out of gas') ||
    normalized.includes('gas required') ||
    normalized.includes('intrinsic gas')
  ) {
    failureCategory = FAILURE_CATEGORY.GAS_LIMIT;
  } else if (
    normalized.includes('insufficient balance') ||
    normalized.includes('insufficient funds') ||
    normalized.includes('not enough balance')
  ) {
    failureCategory = FAILURE_CATEGORY.INSUFFICIENT_BALANCE;
  } else if (
    normalized.includes(PREDICT_ERROR_CODES.NOT_ELIGIBLE.toLowerCase()) ||
    normalized.includes('not eligible')
  ) {
    failureCategory = FAILURE_CATEGORY.NOT_ELIGIBLE;
  } else if (
    normalized.includes(
      PREDICT_ERROR_CODES.BUY_ORDER_NOT_FULLY_FILLED.toLowerCase(),
    ) ||
    normalized.includes(
      PREDICT_ERROR_CODES.ORDER_NOT_FULLY_FILLED.toLowerCase(),
    ) ||
    normalized.includes(
      PREDICT_ERROR_CODES.PREVIEW_NO_ORDER_MATCH_BUY.toLowerCase(),
    ) ||
    normalized.includes('not fully filled') ||
    normalized.includes('no match')
  ) {
    failureCategory = FAILURE_CATEGORY.NO_MATCH;
  } else if (normalized.includes('relayer')) {
    failureCategory = FAILURE_CATEGORY.RELAYER;
  } else if (
    normalized.includes('network') ||
    normalized.includes('timeout') ||
    normalized.includes('timed out') ||
    normalized.includes('connection') ||
    normalized.includes('fetch') ||
    normalized.includes('rpc')
  ) {
    failureCategory = FAILURE_CATEGORY.NETWORK;
  }

  return {
    failureCategory,
    failureReason,
    failureStage,
    isUserRejected: failureCategory === FAILURE_CATEGORY.USER_REJECTED,
    isRetryable: failureCategory === FAILURE_CATEGORY.NO_MATCH,
  };
}
