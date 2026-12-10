import type { PredictMarket, PredictOutcome } from '../../types';
import { parsePredictDecimal } from './formatting';

/**
 * Whether an Outcome can start the Order flow right now. A Market must be
 * active, the Outcome must have an Ask Price, and the price must be positive.
 * A missing Ask Price means no current buy quote; a zero or negative price
 * means the Outcome cannot be bought.
 */
export const isOutcomeTradeable = (
  market: PredictMarket,
  outcome: PredictOutcome,
): boolean =>
  market.status === 'active' &&
  Boolean(parsePredictDecimal(outcome.askPrice)?.gt(0));
