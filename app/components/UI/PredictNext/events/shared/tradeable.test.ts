import type {
  PredictDecimal,
  PredictEntityId,
  PredictMarket,
  PredictOutcome,
} from '../../types';
import { isOutcomeTradeable } from './tradeable';

const outcome = (askPrice?: string): PredictOutcome => ({
  id: 'outcome-1' as PredictEntityId,
  side: 'yes',
  label: 'Yes',
  askPrice: askPrice as PredictDecimal | undefined,
});

const market = (status: PredictMarket['status'] = 'active'): PredictMarket => ({
  id: 'market-1' as PredictEntityId,
  question: 'Question',
  status,
  outcomes: [outcome(), outcome()],
});

describe('isOutcomeTradeable', () => {
  it('accepts an active Market with a real sub-1 Ask Price', () => {
    expect(isOutcomeTradeable(market(), outcome('0.42'))).toBe(true);
    expect(isOutcomeTradeable(market(), outcome('0.003'))).toBe(true);
    expect(isOutcomeTradeable(market(), outcome('0.999'))).toBe(true);
  });

  it.each([undefined, '0', '-0.1', '1', '1.5'])(
    'rejects an Outcome with Ask Price %p',
    (askPrice) => {
      expect(isOutcomeTradeable(market(), outcome(askPrice))).toBe(false);
    },
  );

  it('rejects an inactive Market even with a price', () => {
    expect(isOutcomeTradeable(market('closed'), outcome('0.42'))).toBe(false);
  });
});
