import type { PredictDecimal } from '../../../types';
import { parseAskPrice } from './parseAskPrice';

describe('parseAskPrice', () => {
  it('parses a decimal Ask Price', () => {
    expect(parseAskPrice('0.42' as PredictDecimal)?.toString()).toBe('0.42');
  });

  it('keeps zero, which the formatters display', () => {
    expect(parseAskPrice('0' as PredictDecimal)?.toString()).toBe('0');
  });

  it('keeps real sub-cent and near-one Ask Prices', () => {
    expect(parseAskPrice('0.003' as PredictDecimal)?.toString()).toBe('0.003');
    expect(parseAskPrice('0.999' as PredictDecimal)?.toString()).toBe('0.999');
  });

  it.each(['1', '1.0', '1.0000', '1.5'])(
    'omits the non-quote Ask Price %s',
    (askPrice) => {
      expect(parseAskPrice(askPrice as PredictDecimal)).toBeUndefined();
    },
  );

  it('omits missing, negative and non-finite values', () => {
    expect(parseAskPrice()).toBeUndefined();
    expect(parseAskPrice('-0.42' as PredictDecimal)).toBeUndefined();
    expect(parseAskPrice('Infinity' as PredictDecimal)).toBeUndefined();
  });
});
