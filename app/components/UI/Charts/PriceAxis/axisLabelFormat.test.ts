import { subscriptDigitsForStep, trimTrailingZeros } from './axisLabelFormat';

describe('trimTrailingZeros', () => {
  it.each([
    ['$1,710.00', '$1,710'],
    ['$100.50', '$100.5'],
    ['$0.995', '$0.995'],
    ['$1.005', '$1.005'],
    ['€100.00', '€100'],
    ['100.00 PLN', '100 PLN'],
    ['$1.20M', '$1.2M'],
    ['$2.00B', '$2B'],
    ['$1,710', '$1,710'],
  ])('trims %s to %s', (label, expected) => {
    const result = trimTrailingZeros(label);

    expect(result).toBe(expected);
  });

  it('trims zeros after the subscript digits only', () => {
    const result = trimTrailingZeros('$0.0₅3450');

    expect(result).toBe('$0.0₅345');
  });

  it('keeps a subscript label without trailing zeros unchanged', () => {
    const result = trimTrailingZeros('$0.0₅34502');

    expect(result).toBe('$0.0₅34502');
  });
});

describe('subscriptDigitsForStep', () => {
  it('returns the default tail for a regular sub-cent step', () => {
    const result = subscriptDigitsForStep(0.00000345, 8);

    expect(result).toBe(4);
  });

  it('returns a longer tail when the step needs more digits', () => {
    const result = subscriptDigitsForStep(0.0000034502, 10);

    expect(result).toBe(5);
  });
});
